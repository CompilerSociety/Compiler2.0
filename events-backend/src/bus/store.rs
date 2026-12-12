use chrono::{NaiveDate, NaiveDateTime, Utc};
use serde::Serialize;
use sqlx::MySqlPool;
use uuid::Uuid;

use super::model::Schedule;
use crate::error::{AppError, AppResult};

/// Newest schedules first: by day, then by upload time, so a re-posted
/// correction for the same day comes before the original.
pub async fn recent_schedules(db: &MySqlPool) -> AppResult<Vec<(NaiveDate, String, NaiveDateTime)>> {
    Ok(sqlx::query_as(
        "SELECT schedule_date, data, created_at FROM bus_schedules \
         ORDER BY schedule_date DESC, created_at DESC LIMIT 30",
    )
    .fetch_all(db)
    .await?)
}

pub async fn save_schedule(db: &MySqlPool, schedule: &Schedule, source: &str, source_ref: &str) -> AppResult<String> {
    let id = Uuid::new_v4().to_string();
    let date = NaiveDate::parse_from_str(&schedule.date, "%Y-%m-%d").map_err(AppError::internal)?;
    let data = serde_json::to_string(schedule).map_err(AppError::internal)?;
    sqlx::query(
        "INSERT INTO bus_schedules (id, schedule_date, data, source, source_ref, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(&id)
    .bind(date)
    .bind(data)
    .bind(source)
    .bind(source_ref.chars().take(120).collect::<String>())
    .bind(Utc::now().naive_utc())
    .execute(db)
    .await?;
    Ok(id)
}

/// Records a picture as received. Returns false if this message was already
/// seen (WhatsApp redelivers webhooks), so it is not processed twice.
pub async fn start_ingest(db: &MySqlPool, message_id: &str, source: &str, sender_hint: Option<&str>) -> AppResult<Option<String>> {
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().naive_utc();
    let result = sqlx::query(
        "INSERT IGNORE INTO bus_ingests (id, message_id, source, sender_hint, status, created_at, updated_at) \
         VALUES (?, ?, ?, ?, 'received', ?, ?)",
    )
    .bind(&id)
    .bind(message_id.chars().take(190).collect::<String>())
    .bind(source)
    .bind(sender_hint)
    .bind(now)
    .bind(now)
    .execute(db)
    .await?;
    Ok((result.rows_affected() == 1).then_some(id))
}

pub async fn finish_ingest(db: &MySqlPool, id: &str, outcome: Result<&str, &str>) {
    let (status, error, schedule_id) = match outcome {
        Ok(schedule_id) => ("done", None, Some(schedule_id)),
        Err(message) => ("failed", Some(message.chars().take(300).collect::<String>()), None),
    };
    let result = sqlx::query("UPDATE bus_ingests SET status = ?, error = ?, schedule_id = ?, updated_at = ? WHERE id = ?")
        .bind(status)
        .bind(error)
        .bind(schedule_id)
        .bind(Utc::now().naive_utc())
        .bind(id)
        .execute(db)
        .await;
    if let Err(e) = result {
        tracing::warn!("could not record ingest result: {e}");
    }
}

/// Pictures handled in the last hour, used to cap how fast the AI can be called.
pub async fn ingests_last_hour(db: &MySqlPool) -> AppResult<i64> {
    let since = Utc::now().naive_utc() - chrono::Duration::hours(1);
    let (n,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM bus_ingests WHERE created_at >= ?")
        .bind(since)
        .fetch_one(db)
        .await?;
    Ok(n)
}

#[derive(Serialize, sqlx::FromRow)]
pub struct IngestRow {
    pub id: String,
    pub source: String,
    pub sender_hint: Option<String>,
    pub status: String,
    pub error: Option<String>,
    pub schedule_id: Option<String>,
    pub created_at: NaiveDateTime,
}

pub async fn recent_ingests(db: &MySqlPool) -> AppResult<Vec<IngestRow>> {
    Ok(sqlx::query_as(
        "SELECT id, source, sender_hint, status, error, schedule_id, created_at \
         FROM bus_ingests ORDER BY created_at DESC LIMIT 50",
    )
    .fetch_all(db)
    .await?)
}

pub async fn prune_old(db: &MySqlPool) {
    let cutoff = Utc::now().naive_utc() - chrono::Duration::days(60);
    for sql in [
        "DELETE FROM bus_schedules WHERE created_at < ?",
        "DELETE FROM bus_ingests WHERE created_at < ?",
    ] {
        if let Err(e) = sqlx::query(sql).bind(cutoff).execute(db).await {
            tracing::warn!("bus cleanup failed: {e}");
        }
    }
}
