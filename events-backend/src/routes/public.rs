//! Read-only endpoints VTable (and anyone else) can call without signing in.

use axum::{
    Json,
    extract::{Path, Query, State},
    http::{HeaderValue, header},
    response::{IntoResponse, Response},
};
use chrono::Utc;
use serde::Deserialize;
use serde_json::json;
use uuid::Uuid;

use super::events::{EVENT_SELECT, EventRow};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};

pub async fn health(State(st): State<AppState>) -> AppResult<Json<serde_json::Value>> {
    sqlx::query("SELECT 1").execute(&st.db).await?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct ListQuery {
    limit: Option<i64>,
    /// Only one society's events.
    society_id: Option<String>,
}

/// Upcoming and in-progress events, soonest first. Cancelled events are kept
/// (with `status: "cancelled"`) so the app can say so instead of silently dropping them.
pub async fn list(State(st): State<AppState>, Query(q): Query<ListQuery>) -> AppResult<Response> {
    let limit = q.limit.unwrap_or(50).clamp(1, 100);
    let now = Utc::now().naive_utc();

    let mut sql = format!(
        "{EVENT_SELECT} WHERE s.active = 1 \
         AND COALESCE(e.ends_at, DATE_ADD(e.starts_at, INTERVAL 3 HOUR)) >= ?"
    );
    let society = match q.society_id.as_deref() {
        Some(raw) => Some(Uuid::parse_str(raw).map_err(|_| AppError::BadRequest("Invalid society_id.".into()))?.to_string()),
        None => None,
    };
    if society.is_some() {
        sql.push_str(" AND e.society_id = ?");
    }
    sql.push_str(" ORDER BY e.starts_at ASC LIMIT ?");

    let mut query = sqlx::query_as::<_, EventRow>(&sql).bind(now);
    if let Some(id) = &society {
        query = query.bind(id);
    }
    let rows = query.bind(limit).fetch_all(&st.db).await?;

    let events: Vec<_> = rows.into_iter().map(|r| r.into_out(&st.cfg.public_base_url)).collect();
    let mut response = Json(json!({ "events": events, "generated_at": now.and_utc().to_rfc3339() })).into_response();
    // Short cache: the app polls this, and a new event should appear within a minute or so.
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("public, max-age=30"));
    Ok(response)
}

pub async fn detail(State(st): State<AppState>, Path(id): Path<String>) -> AppResult<Json<super::events::EventOut>> {
    let id = Uuid::parse_str(&id).map_err(|_| AppError::NotFound)?.to_string();
    let sql = format!("{EVENT_SELECT} WHERE e.id = ? AND s.active = 1");
    let row = sqlx::query_as::<_, EventRow>(&sql)
        .bind(&id)
        .fetch_optional(&st.db)
        .await?
        .ok_or(AppError::NotFound)?;
    Ok(Json(row.into_out(&st.cfg.public_base_url)))
}
