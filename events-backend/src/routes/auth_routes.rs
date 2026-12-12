//! Two-step sign-in: password, then a code emailed to the society.

use axum::{Json, extract::State};
use chrono::{Duration, Utc};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{
    auth::{self, AuthSociety},
    error::{AppError, AppResult},
    state::AppState,
    validate,
};

const MAX_FAILED_LOGINS: i32 = 5;
const LOCKOUT_MINUTES: i64 = 15;
const MAX_CODE_ATTEMPTS: i32 = 5;
const MIN_SECONDS_BETWEEN_CODES: i64 = 60;

#[derive(Deserialize)]
pub struct LoginBody {
    email: String,
    password: String,
}

#[derive(sqlx::FromRow)]
struct SocietyAuthRow {
    id: String,
    name: String,
    password_hash: String,
    active: bool,
    locked_until: Option<chrono::NaiveDateTime>,
}

fn mask_email(email: &str) -> String {
    match email.split_once('@') {
        Some((local, domain)) => {
            let first: String = local.chars().take(1).collect();
            format!("{first}***@{domain}")
        }
        None => "***".into(),
    }
}

pub async fn login(State(st): State<AppState>, Json(body): Json<LoginBody>) -> AppResult<Json<Value>> {
    let email = validate::normalize_email(&body.email);
    if body.password.is_empty() || body.password.len() > 200 || !validate::valid_email(&email) {
        return Err(AppError::BadCredentials);
    }
    let now = Utc::now().naive_utc();

    let row: Option<SocietyAuthRow> = sqlx::query_as(
        "SELECT id, name, password_hash, active, locked_until FROM societies WHERE email = ?",
    )
    .bind(&email)
    .fetch_optional(&st.db)
    .await?;

    let Some(society) = row else {
        // Spend the same time as a real check, then give the same answer.
        let _ = auth::verify_password(body.password, st.dummy_hash.to_string()).await;
        return Err(AppError::BadCredentials);
    };

    if let Some(until) = society.locked_until {
        if until > now {
            return Err(AppError::TooManyRequests(
                "Too many failed attempts. Try again in a few minutes.".into(),
            ));
        }
    }

    let ok = auth::verify_password(body.password, society.password_hash.clone()).await;
    if !ok || !society.active {
        if !ok {
            // One statement so concurrent guesses cannot slip past the counter.
            sqlx::query(
                // MySQL applies SET assignments left to right, so locked_until
                // must come first: it needs the counter's value from before this try.
                "UPDATE societies SET \
                   locked_until = IF(failed_logins + 1 >= ?, ?, locked_until), \
                   failed_logins = IF(failed_logins + 1 >= ?, 0, failed_logins + 1), \
                   updated_at = ? \
                 WHERE id = ?",
            )
            .bind(MAX_FAILED_LOGINS)
            .bind(now + Duration::minutes(LOCKOUT_MINUTES))
            .bind(MAX_FAILED_LOGINS)
            .bind(now)
            .bind(&society.id)
            .execute(&st.db)
            .await?;
        }
        return Err(AppError::BadCredentials);
    }

    sqlx::query("UPDATE societies SET failed_logins = 0, locked_until = NULL WHERE id = ?")
        .bind(&society.id)
        .execute(&st.db)
        .await?;

    // Do not let the login form be used to flood a society's inbox.
    let latest: Option<(chrono::NaiveDateTime,)> = sqlx::query_as(
        "SELECT created_at FROM login_challenges WHERE society_id = ? ORDER BY created_at DESC LIMIT 1",
    )
    .bind(&society.id)
    .fetch_optional(&st.db)
    .await?;
    if let Some((created,)) = latest {
        if (now - created).num_seconds() < MIN_SECONDS_BETWEEN_CODES {
            return Err(AppError::TooManyRequests(
                "A code was just sent. Wait a minute before asking for another.".into(),
            ));
        }
    }

    let challenge_id = Uuid::new_v4().to_string();
    let code = auth::new_otp();
    let expires = now + Duration::minutes(st.cfg.otp_ttl_minutes);

    // Only the newest code is valid.
    sqlx::query("DELETE FROM login_challenges WHERE society_id = ?")
        .bind(&society.id)
        .execute(&st.db)
        .await?;
    sqlx::query(
        "INSERT INTO login_challenges (id, society_id, code_hash, attempts, expires_at, created_at) \
         VALUES (?, ?, ?, 0, ?, ?)",
    )
    .bind(&challenge_id)
    .bind(&society.id)
    .bind(auth::hash_otp(&challenge_id, &code))
    .bind(expires)
    .bind(now)
    .execute(&st.db)
    .await?;

    if let Err(err) =
        st.mailer.send_login_code(&email, &society.name, &code, st.cfg.otp_ttl_minutes).await
    {
        // A code nobody received is useless; drop it so the user can retry.
        let _ = sqlx::query("DELETE FROM login_challenges WHERE id = ?")
            .bind(&challenge_id)
            .execute(&st.db)
            .await;
        return Err(err);
    }

    Ok(Json(json!({
        "challenge_id": challenge_id,
        "email_hint": mask_email(&email),
        "expires_in_seconds": st.cfg.otp_ttl_minutes * 60,
    })))
}

#[derive(Deserialize)]
pub struct VerifyBody {
    challenge_id: String,
    code: String,
}

pub async fn verify(State(st): State<AppState>, Json(body): Json<VerifyBody>) -> AppResult<Json<Value>> {
    let now = Utc::now().naive_utc();
    let code = body.code.trim();
    if Uuid::parse_str(&body.challenge_id).is_err()
        || code.len() != 6
        || !code.bytes().all(|b| b.is_ascii_digit())
    {
        return Err(AppError::BadCredentials);
    }

    let row: Option<(String, String, i32, chrono::NaiveDateTime)> = sqlx::query_as(
        "SELECT society_id, code_hash, attempts, expires_at FROM login_challenges WHERE id = ?",
    )
    .bind(&body.challenge_id)
    .fetch_optional(&st.db)
    .await?;
    let Some((society_id, code_hash, attempts, expires_at)) = row else {
        return Err(AppError::BadCredentials);
    };

    if expires_at <= now || attempts >= MAX_CODE_ATTEMPTS {
        sqlx::query("DELETE FROM login_challenges WHERE id = ?")
            .bind(&body.challenge_id)
            .execute(&st.db)
            .await?;
        return Err(AppError::BadCredentials);
    }

    // Count the try before comparing, so a wrong guess can never be free.
    sqlx::query("UPDATE login_challenges SET attempts = attempts + 1 WHERE id = ?")
        .bind(&body.challenge_id)
        .execute(&st.db)
        .await?;

    if !auth::otp_matches(&code_hash, &body.challenge_id, code) {
        return Err(AppError::BadCredentials);
    }

    // Consume it: one code, one session. Losing this race means someone else used it.
    let consumed = sqlx::query("DELETE FROM login_challenges WHERE id = ?")
        .bind(&body.challenge_id)
        .execute(&st.db)
        .await?;
    if consumed.rows_affected() != 1 {
        return Err(AppError::BadCredentials);
    }

    let society: Option<(String, String, String)> =
        sqlx::query_as("SELECT id, name, email FROM societies WHERE id = ? AND active = 1")
            .bind(&society_id)
            .fetch_optional(&st.db)
            .await?;
    let (id, name, email) = society.ok_or(AppError::BadCredentials)?;

    let token = auth::new_session_token();
    let expires = now + Duration::hours(st.cfg.session_ttl_hours);
    sqlx::query(
        "INSERT INTO sessions (token_hash, society_id, expires_at, created_at, last_used_at) \
         VALUES (?, ?, ?, ?, ?)",
    )
    .bind(auth::hash_token(&token))
    .bind(&id)
    .bind(expires)
    .bind(now)
    .bind(now)
    .execute(&st.db)
    .await?;

    Ok(Json(json!({
        "token": token,
        "expires_at": expires.and_utc().to_rfc3339(),
        "society": { "id": id, "name": name, "email": email },
    })))
}

pub async fn logout(State(st): State<AppState>, who: AuthSociety) -> AppResult<Json<Value>> {
    sqlx::query("DELETE FROM sessions WHERE token_hash = ?")
        .bind(&who.token_hash)
        .execute(&st.db)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn me(who: AuthSociety) -> Json<Value> {
    Json(json!({ "society": { "id": who.id, "name": who.name, "email": who.email } }))
}

#[cfg(test)]
mod tests {
    use super::mask_email;

    #[test]
    fn masks() {
        assert_eq!(mask_email("gdsc@nu.edu.pk"), "g***@nu.edu.pk");
        assert_eq!(mask_email("nonsense"), "***");
    }
}
