//! Events and posters, for the signed-in society only. Every query is scoped
//! to the caller's society id, so one society can never touch another's events.

use axum::{
    Json,
    extract::{Multipart, Path, State},
    http::StatusCode,
};
use chrono::{DateTime, Duration, NaiveDateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::{
    auth::AuthSociety,
    error::{AppError, AppResult},
    state::AppState,
    validate::{self, MAX_POSTER_BYTES},
};

const MAX_UPCOMING_PER_SOCIETY: i64 = 100;

pub const EVENT_SELECT: &str = "SELECT e.id, e.society_id, s.name AS society_name, e.title, \
    e.description, e.venue, e.starts_at, e.ends_at, e.registration_url, e.poster_file, \
    CAST(e.status AS CHAR) AS status, e.created_at, e.updated_at \
    FROM events e JOIN societies s ON s.id = e.society_id";

#[derive(sqlx::FromRow)]
pub struct EventRow {
    id: String,
    society_id: String,
    society_name: String,
    title: String,
    description: String,
    venue: String,
    starts_at: NaiveDateTime,
    ends_at: Option<NaiveDateTime>,
    registration_url: Option<String>,
    poster_file: Option<String>,
    status: String,
    created_at: NaiveDateTime,
    updated_at: NaiveDateTime,
}

#[derive(Serialize)]
pub struct SocietyOut {
    id: String,
    name: String,
}

#[derive(Serialize)]
pub struct EventOut {
    id: String,
    title: String,
    description: String,
    venue: String,
    starts_at: String,
    ends_at: Option<String>,
    registration_url: Option<String>,
    poster_url: Option<String>,
    status: String,
    society: SocietyOut,
    created_at: String,
    updated_at: String,
}

fn rfc3339(t: NaiveDateTime) -> String {
    t.and_utc().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

impl EventRow {
    pub fn into_out(self, public_base_url: &str) -> EventOut {
        EventOut {
            poster_url: self.poster_file.as_ref().map(|f| format!("{public_base_url}/posters/{f}")),
            society: SocietyOut { id: self.society_id, name: self.society_name },
            id: self.id,
            title: self.title,
            description: self.description,
            venue: self.venue,
            starts_at: rfc3339(self.starts_at),
            ends_at: self.ends_at.map(rfc3339),
            registration_url: self.registration_url,
            status: self.status,
            created_at: rfc3339(self.created_at),
            updated_at: rfc3339(self.updated_at),
        }
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EventInput {
    title: String,
    #[serde(default)]
    description: String,
    venue: String,
    /// RFC 3339 with offset, e.g. `2026-12-20T18:00:00+05:00`.
    starts_at: DateTime<Utc>,
    ends_at: Option<DateTime<Utc>>,
    registration_url: Option<String>,
    /// `published` (default) or `cancelled`.
    status: Option<String>,
}

struct CleanEvent {
    title: String,
    description: String,
    venue: String,
    starts_at: NaiveDateTime,
    ends_at: Option<NaiveDateTime>,
    registration_url: Option<String>,
    status: &'static str,
}

fn clean(input: EventInput, allow_past: bool) -> AppResult<CleanEvent> {
    let title = validate::text("Title", &input.title, 3, 160)?;
    let description = validate::text("Description", &input.description, 0, 4000)?;
    let venue = validate::text("Venue", &input.venue, 2, 160)?;
    let registration_url = validate::optional_http_url("Registration link", input.registration_url.as_deref())?;

    let now = Utc::now();
    if !allow_past && input.starts_at < now - Duration::hours(1) {
        return Err(AppError::BadRequest("The start time is in the past.".into()));
    }
    if input.starts_at > now + Duration::days(730) {
        return Err(AppError::BadRequest("The start time is too far ahead.".into()));
    }
    if let Some(end) = input.ends_at {
        if end <= input.starts_at {
            return Err(AppError::BadRequest("The end time must be after the start time.".into()));
        }
        if end > input.starts_at + Duration::days(14) {
            return Err(AppError::BadRequest("An event cannot last longer than 14 days.".into()));
        }
    }
    let status = match input.status.as_deref().map(str::trim) {
        None | Some("") | Some("published") => "published",
        Some("cancelled") => "cancelled",
        Some(_) => return Err(AppError::BadRequest("Status must be published or cancelled.".into())),
    };

    Ok(CleanEvent {
        title,
        description,
        venue,
        starts_at: input.starts_at.naive_utc(),
        ends_at: input.ends_at.map(|t| t.naive_utc()),
        registration_url,
        status,
    })
}

fn parse_id(id: &str) -> AppResult<String> {
    Uuid::parse_str(id).map(|u| u.to_string()).map_err(|_| AppError::NotFound)
}

async fn fetch_mine(st: &AppState, society_id: &str, id: &str) -> AppResult<EventRow> {
    let sql = format!("{EVENT_SELECT} WHERE e.id = ? AND e.society_id = ?");
    sqlx::query_as::<_, EventRow>(&sql)
        .bind(id)
        .bind(society_id)
        .fetch_optional(&st.db)
        .await?
        .ok_or(AppError::NotFound)
}

pub async fn list_mine(State(st): State<AppState>, who: AuthSociety) -> AppResult<Json<Vec<EventOut>>> {
    let sql = format!("{EVENT_SELECT} WHERE e.society_id = ? ORDER BY e.starts_at DESC LIMIT 500");
    let rows = sqlx::query_as::<_, EventRow>(&sql).bind(&who.id).fetch_all(&st.db).await?;
    Ok(Json(rows.into_iter().map(|r| r.into_out(&st.cfg.public_base_url)).collect()))
}

pub async fn get_mine(
    State(st): State<AppState>,
    who: AuthSociety,
    Path(id): Path<String>,
) -> AppResult<Json<EventOut>> {
    let row = fetch_mine(&st, &who.id, &parse_id(&id)?).await?;
    Ok(Json(row.into_out(&st.cfg.public_base_url)))
}

pub async fn create(
    State(st): State<AppState>,
    who: AuthSociety,
    Json(input): Json<EventInput>,
) -> AppResult<(StatusCode, Json<EventOut>)> {
    let ev = clean(input, false)?;
    let now = Utc::now().naive_utc();

    let (upcoming,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM events WHERE society_id = ? AND starts_at >= ?")
            .bind(&who.id)
            .bind(now)
            .fetch_one(&st.db)
            .await?;
    if upcoming >= MAX_UPCOMING_PER_SOCIETY {
        return Err(AppError::BadRequest(format!(
            "You already have {MAX_UPCOMING_PER_SOCIETY} upcoming events. Remove some first."
        )));
    }

    let id = Uuid::new_v4().to_string();
    sqlx::query(
        "INSERT INTO events (id, society_id, title, description, venue, starts_at, ends_at, \
         registration_url, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(&who.id)
    .bind(&ev.title)
    .bind(&ev.description)
    .bind(&ev.venue)
    .bind(ev.starts_at)
    .bind(ev.ends_at)
    .bind(&ev.registration_url)
    .bind(ev.status)
    .bind(now)
    .bind(now)
    .execute(&st.db)
    .await?;

    let row = fetch_mine(&st, &who.id, &id).await?;
    Ok((StatusCode::CREATED, Json(row.into_out(&st.cfg.public_base_url))))
}

pub async fn update(
    State(st): State<AppState>,
    who: AuthSociety,
    Path(id): Path<String>,
    Json(input): Json<EventInput>,
) -> AppResult<Json<EventOut>> {
    let id = parse_id(&id)?;
    let ev = clean(input, true)?;
    sqlx::query(
        "UPDATE events SET title = ?, description = ?, venue = ?, starts_at = ?, ends_at = ?, \
         registration_url = ?, status = ?, updated_at = ? WHERE id = ? AND society_id = ?",
    )
    .bind(&ev.title)
    .bind(&ev.description)
    .bind(&ev.venue)
    .bind(ev.starts_at)
    .bind(ev.ends_at)
    .bind(&ev.registration_url)
    .bind(ev.status)
    .bind(Utc::now().naive_utc())
    .bind(&id)
    .bind(&who.id)
    .execute(&st.db)
    .await?;
    // rows_affected is 0 both for "no such event" and "nothing changed", so look it up.
    let row = fetch_mine(&st, &who.id, &id).await?;
    Ok(Json(row.into_out(&st.cfg.public_base_url)))
}

pub async fn remove(
    State(st): State<AppState>,
    who: AuthSociety,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let id = parse_id(&id)?;
    let row = fetch_mine(&st, &who.id, &id).await?;
    sqlx::query("DELETE FROM events WHERE id = ? AND society_id = ?")
        .bind(&id)
        .bind(&who.id)
        .execute(&st.db)
        .await?;
    if let Some(file) = row.poster_file {
        delete_poster_file(&st, &file).await;
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn delete_poster_file(st: &AppState, file: &str) {
    // The name is generated by us, but never join an unchecked name onto a path.
    if file.len() <= 80 && file.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'.') {
        let _ = tokio::fs::remove_file(st.cfg.upload_dir.join(file)).await;
    }
}

pub async fn upload_poster(
    State(st): State<AppState>,
    who: AuthSociety,
    Path(id): Path<String>,
    mut multipart: Multipart,
) -> AppResult<Json<EventOut>> {
    let id = parse_id(&id)?;
    let existing = fetch_mine(&st, &who.id, &id).await?;

    let mut bytes = None;
    while let Some(field) = multipart.next_field().await.map_err(multipart_error)? {
        if field.name() == Some("poster") {
            let data = field.bytes().await.map_err(multipart_error)?;
            bytes = Some(data);
            break;
        }
    }
    let bytes = bytes.ok_or_else(|| AppError::BadRequest("Attach the image in a field named \"poster\".".into()))?;
    if bytes.is_empty() {
        return Err(AppError::BadRequest("The poster file is empty.".into()));
    }
    if bytes.len() > MAX_POSTER_BYTES {
        return Err(AppError::PayloadTooLarge("Posters can be at most 5 MB.".into()));
    }
    let ext = validate::sniff_image(&bytes)
        .ok_or_else(|| AppError::BadRequest("The poster must be a PNG, JPEG or WebP image.".into()))?;

    let file = format!("{}.{ext}", Uuid::new_v4());
    tokio::fs::create_dir_all(&st.cfg.upload_dir).await.map_err(AppError::internal)?;
    tokio::fs::write(st.cfg.upload_dir.join(&file), &bytes).await.map_err(AppError::internal)?;

    let updated = sqlx::query(
        "UPDATE events SET poster_file = ?, updated_at = ? WHERE id = ? AND society_id = ?",
    )
    .bind(&file)
    .bind(Utc::now().naive_utc())
    .bind(&id)
    .bind(&who.id)
    .execute(&st.db)
    .await;
    if let Err(err) = updated {
        delete_poster_file(&st, &file).await;
        return Err(err.into());
    }

    if let Some(old) = existing.poster_file {
        delete_poster_file(&st, &old).await;
    }
    let row = fetch_mine(&st, &who.id, &id).await?;
    Ok(Json(row.into_out(&st.cfg.public_base_url)))
}

pub async fn remove_poster(
    State(st): State<AppState>,
    who: AuthSociety,
    Path(id): Path<String>,
) -> AppResult<Json<EventOut>> {
    let id = parse_id(&id)?;
    let existing = fetch_mine(&st, &who.id, &id).await?;
    sqlx::query("UPDATE events SET poster_file = NULL, updated_at = ? WHERE id = ? AND society_id = ?")
        .bind(Utc::now().naive_utc())
        .bind(&id)
        .bind(&who.id)
        .execute(&st.db)
        .await?;
    if let Some(old) = existing.poster_file {
        delete_poster_file(&st, &old).await;
    }
    let row = fetch_mine(&st, &who.id, &id).await?;
    Ok(Json(row.into_out(&st.cfg.public_base_url)))
}

fn multipart_error(err: axum::extract::multipart::MultipartError) -> AppError {
    if err.status() == StatusCode::PAYLOAD_TOO_LARGE {
        AppError::PayloadTooLarge("Posters can be at most 5 MB.".into())
    } else {
        AppError::BadRequest("The upload could not be read.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(start_in_hours: i64) -> EventInput {
        EventInput {
            title: "Hack Night".into(),
            description: String::new(),
            venue: "Auditorium".into(),
            starts_at: Utc::now() + Duration::hours(start_in_hours),
            ends_at: None,
            registration_url: None,
            status: None,
        }
    }

    #[test]
    fn accepts_a_normal_event() {
        let ev = clean(input(48), false).unwrap();
        assert_eq!(ev.status, "published");
    }

    #[test]
    fn rejects_past_on_create_but_not_on_edit() {
        assert!(clean(input(-48), false).is_err());
        assert!(clean(input(-48), true).is_ok());
    }

    #[test]
    fn rejects_bad_end_and_status() {
        let mut i = input(48);
        i.ends_at = Some(i.starts_at - Duration::hours(1));
        assert!(clean(i, false).is_err());
        let mut i = input(48);
        i.status = Some("deleted".into());
        assert!(clean(i, false).is_err());
        let mut i = input(48);
        i.ends_at = Some(i.starts_at + Duration::days(30));
        assert!(clean(i, false).is_err());
    }

    #[test]
    fn rejects_far_future_and_bad_links() {
        assert!(clean(input(24 * 800), false).is_err());
        let mut i = input(48);
        i.registration_url = Some("javascript:alert(1)".into());
        assert!(clean(i, false).is_err());
    }

    #[test]
    fn ids_must_be_uuids() {
        assert!(parse_id("../../etc/passwd").is_err());
        assert!(parse_id(&Uuid::new_v4().to_string()).is_ok());
    }
}
