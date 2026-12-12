//! Password hashing, one-time codes, session tokens and the request guard.

use argon2::{
    Argon2, PasswordHash, PasswordHasher, PasswordVerifier,
    password_hash::{SaltString, rand_core::OsRng as ArgonRng},
};
use axum::{extract::FromRequestParts, http::request::Parts};
use chrono::Utc;
use rand::{Rng, RngCore, rngs::OsRng};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

use crate::{
    error::{AppError, AppResult},
    state::AppState,
};

pub async fn hash_password(password: String) -> AppResult<String> {
    tokio::task::spawn_blocking(move || {
        let salt = SaltString::generate(&mut ArgonRng);
        Argon2::default()
            .hash_password(password.as_bytes(), &salt)
            .map(|h| h.to_string())
            .map_err(|e| AppError::internal(format!("hash: {e}")))
    })
    .await
    .map_err(AppError::internal)?
}

pub async fn verify_password(password: String, hash: String) -> bool {
    tokio::task::spawn_blocking(move || {
        PasswordHash::new(&hash)
            .map(|parsed| Argon2::default().verify_password(password.as_bytes(), &parsed).is_ok())
            .unwrap_or(false)
    })
    .await
    .unwrap_or(false)
}

/// Six digits, uniformly random.
pub fn new_otp() -> String {
    format!("{:06}", OsRng.gen_range(0..1_000_000u32))
}

pub fn hash_otp(challenge_id: &str, code: &str) -> String {
    let mut h = Sha256::new();
    h.update(challenge_id.as_bytes());
    h.update(b":");
    h.update(code.as_bytes());
    hex::encode(h.finalize())
}

pub fn otp_matches(stored_hash: &str, challenge_id: &str, code: &str) -> bool {
    let candidate = hash_otp(challenge_id, code.trim());
    stored_hash.as_bytes().ct_eq(candidate.as_bytes()).into()
}

pub fn new_session_token() -> String {
    let mut bytes = [0u8; 32];
    OsRng.fill_bytes(&mut bytes);
    hex::encode(bytes)
}

pub fn hash_token(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

pub fn random_password() -> String {
    const ALPHABET: &[u8] = b"abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    (0..20).map(|_| ALPHABET[OsRng.gen_range(0..ALPHABET.len())] as char).collect()
}

/// The signed-in society, resolved from `Authorization: Bearer <token>`.
pub struct AuthSociety {
    pub id: String,
    pub name: String,
    pub email: String,
    pub token_hash: String,
}

impl FromRequestParts<AppState> for AuthSociety {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let header = parts
            .headers
            .get(axum::http::header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .ok_or(AppError::Unauthorized)?;
        let token = header.strip_prefix("Bearer ").ok_or(AppError::Unauthorized)?.trim();
        if token.len() != 64 || !token.bytes().all(|b| b.is_ascii_hexdigit()) {
            return Err(AppError::Unauthorized);
        }
        let token_hash = hash_token(token);
        let now = Utc::now().naive_utc();

        let row: Option<(String, String, String)> = sqlx::query_as(
            "SELECT s.id, s.name, s.email FROM sessions x \
             JOIN societies s ON s.id = x.society_id \
             WHERE x.token_hash = ? AND x.expires_at > ? AND s.active = 1",
        )
        .bind(&token_hash)
        .bind(now)
        .fetch_optional(&state.db)
        .await?;
        let (id, name, email) = row.ok_or(AppError::Unauthorized)?;

        // Best effort bookkeeping; a failure here must not block the request.
        let _ = sqlx::query("UPDATE sessions SET last_used_at = ? WHERE token_hash = ?")
            .bind(now)
            .bind(&token_hash)
            .execute(&state.db)
            .await;

        Ok(AuthSociety { id, name, email, token_hash })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn otp_shape() {
        for _ in 0..50 {
            let code = new_otp();
            assert_eq!(code.len(), 6);
            assert!(code.bytes().all(|b| b.is_ascii_digit()));
        }
    }

    #[test]
    fn otp_round_trip() {
        let stored = hash_otp("challenge-1", "123456");
        assert!(otp_matches(&stored, "challenge-1", "123456"));
        assert!(otp_matches(&stored, "challenge-1", " 123456 "));
        assert!(!otp_matches(&stored, "challenge-1", "123457"));
        assert!(!otp_matches(&stored, "challenge-2", "123456"));
    }

    #[test]
    fn tokens() {
        let a = new_session_token();
        assert_eq!(a.len(), 64);
        assert_ne!(a, new_session_token());
        assert_eq!(hash_token(&a).len(), 64);
        assert_ne!(hash_token(&a), a);
    }

    #[test]
    fn generated_password_is_strong_enough() {
        let p = random_password();
        assert!(crate::validate::check_password_strength(&p).is_ok());
    }

    #[tokio::test]
    async fn password_round_trip() {
        let hash = hash_password("a-long-test-password".into()).await.unwrap();
        assert!(verify_password("a-long-test-password".into(), hash.clone()).await);
        assert!(!verify_password("wrong-password-here".into(), hash).await);
        assert!(!verify_password("x".into(), "not-a-hash".into()).await);
    }
}
