//! Bus schedules. A picture of the daily timetable arrives (from WhatsApp, or
//! uploaded by an admin), Gemini reads it, and the result is cleaned, stored and
//! served to VTable at `GET /api/bus`.

pub mod gemini;
pub mod model;
pub mod store;
pub mod whatsapp;

use axum::{
    Json,
    extract::{FromRequestParts, Multipart, Query, State},
    http::{HeaderMap, HeaderValue, StatusCode, header, request::Parts},
    response::{IntoResponse, Response},
};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

use self::model::{RawSchedule, Schedule};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
    validate,
};

/// Most pictures read per hour, across everyone. Keeps a leaked token or a
/// message flood from running up the Gemini bill.
const MAX_INGESTS_PER_HOUR: i64 = 30;

// ── Public ───────────────────────────────────────────────────────────────

/// Today's schedule in the shape the VTable My bus screen reads. With nothing
/// stored yet it returns no routes, which the app shows as "coming soon".
pub async fn public_bus(State(st): State<AppState>) -> AppResult<Response> {
    let stored = store::recent_schedules(&st.db).await?;
    let dates: Vec<_> = stored.iter().map(|(d, _, _)| *d).collect();

    let body = match model::pick_schedule(&dates, model::campus_today()) {
        Some(i) => {
            let (_, data, created_at) = &stored[i];
            let schedule: Schedule = serde_json::from_str(data).map_err(AppError::internal)?;
            let mut value = serde_json::to_value(schedule).map_err(AppError::internal)?;
            value["updated_at"] = json!(created_at.and_utc().to_rfc3339_opts(chrono::SecondsFormat::Millis, true));
            value
        }
        None => json!({ "date": null, "updated_at": null, "routes": [] }),
    };

    let mut response = Json(body).into_response();
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("public, max-age=30"));
    Ok(response)
}

// ── Reading a picture ────────────────────────────────────────────────────

/// Runs one picture through Gemini and stores the result. `Err` is a short,
/// safe description of what went wrong.
async fn process_picture(st: &AppState, ingest_id: &str, bytes: &[u8], source: &str, source_ref: &str) -> Result<Schedule, String> {
    let outcome = read_and_store(st, bytes, source, source_ref).await;
    match &outcome {
        Ok((_, schedule_id)) => store::finish_ingest(&st.db, ingest_id, Ok(schedule_id)).await,
        Err(message) => store::finish_ingest(&st.db, ingest_id, Err(message)).await,
    }
    outcome.map(|(schedule, _)| schedule)
}

async fn read_and_store(st: &AppState, bytes: &[u8], source: &str, source_ref: &str) -> Result<(Schedule, String), String> {
    let gemini = st.gemini.as_ref().ok_or("reading pictures is not set up (no Gemini key)")?;
    let ext = validate::sniff_image(bytes).ok_or("the file is not a PNG, JPEG or WebP picture")?;
    let mime = match ext {
        "png" => "image/png",
        "webp" => "image/webp",
        _ => "image/jpeg",
    };

    let today = model::campus_today();
    let raw = gemini.read_schedule(bytes, mime, today).await.map_err(|e| {
        tracing::warn!("reading the picture failed: {e}");
        e
    })?;
    let schedule = model::normalize(raw, today)?;
    let id = store::save_schedule(&st.db, &schedule, source, source_ref)
        .await
        .map_err(|e| format!("could not save the schedule: {e}"))?;
    Ok((schedule, id))
}

async fn check_rate(st: &AppState) -> AppResult<()> {
    if store::ingests_last_hour(&st.db).await? >= MAX_INGESTS_PER_HOUR {
        return Err(AppError::TooManyRequests("Too many pictures were processed in the last hour.".into()));
    }
    Ok(())
}

// ── WhatsApp webhook ─────────────────────────────────────────────────────

#[derive(Deserialize)]
pub struct VerifyQuery {
    #[serde(rename = "hub.mode")]
    mode: Option<String>,
    #[serde(rename = "hub.verify_token")]
    verify_token: Option<String>,
    #[serde(rename = "hub.challenge")]
    challenge: Option<String>,
}

fn same_secret(a: &str, b: &str) -> bool {
    // Hash first so the comparison does not depend on the lengths.
    Sha256::digest(a.as_bytes()).ct_eq(&Sha256::digest(b.as_bytes())).into()
}

/// Meta calls this once when the webhook is added, to prove the URL is ours.
pub async fn whatsapp_verify(State(st): State<AppState>, Query(q): Query<VerifyQuery>) -> Response {
    let Some(wa) = st.cfg.bus.whatsapp.as_ref() else {
        return StatusCode::NOT_FOUND.into_response();
    };
    match (q.mode.as_deref(), q.verify_token.as_deref(), q.challenge) {
        (Some("subscribe"), Some(token), Some(challenge)) if same_secret(token, &wa.verify_token) => {
            // Only echo something that looks like Meta's numeric challenge.
            if challenge.len() <= 64 && challenge.bytes().all(|b| b.is_ascii_alphanumeric()) {
                return (StatusCode::OK, challenge).into_response();
            }
            StatusCode::BAD_REQUEST.into_response()
        }
        _ => StatusCode::FORBIDDEN.into_response(),
    }
}

/// Messages from WhatsApp. Always answers quickly; the picture is read in the background.
pub async fn whatsapp_receive(State(st): State<AppState>, headers: HeaderMap, body: axum::body::Bytes) -> StatusCode {
    let Some(wa) = st.cfg.bus.whatsapp.as_ref() else {
        return StatusCode::NOT_FOUND;
    };
    let signature = headers.get("x-hub-signature-256").and_then(|v| v.to_str().ok()).unwrap_or("");
    if !whatsapp::verify_signature(&wa.app_secret, &body, signature) {
        tracing::warn!("WhatsApp webhook rejected: bad signature");
        return StatusCode::FORBIDDEN;
    }

    for image in whatsapp::parse_images(&body) {
        if !whatsapp::sender_allowed(&wa.allowed_senders, &image.from) {
            tracing::warn!("ignored a picture from a number that is not on WHATSAPP_ALLOWED_SENDERS");
            continue;
        }
        let hint = format!("…{}", &image.from[image.from.len().saturating_sub(4)..]);
        let ingest = match store::start_ingest(&st.db, &image.message_id, "whatsapp", Some(&hint)).await {
            Ok(Some(id)) => id,
            Ok(None) => continue, // a redelivery
            Err(e) => {
                tracing::error!("could not record the incoming picture: {e}");
                // Ask Meta to retry later.
                return StatusCode::INTERNAL_SERVER_ERROR;
            }
        };
        let st = st.clone();
        tokio::spawn(async move {
            if let Err(e) = handle_whatsapp_picture(&st, &ingest, &image.media_id, &image.message_id).await {
                tracing::warn!("WhatsApp picture {} failed: {e}", image.message_id);
            }
        });
    }
    StatusCode::OK
}

async fn handle_whatsapp_picture(st: &AppState, ingest: &str, media_id: &str, message_id: &str) -> Result<(), String> {
    let result = async {
        if check_rate(st).await.is_err() {
            return Err("too many pictures in the last hour".to_string());
        }
        let graph = st.graph.as_ref().ok_or("WHATSAPP_ACCESS_TOKEN is not set, so pictures cannot be downloaded")?;
        let bytes = graph.download_image(media_id).await?;
        process_picture(st, ingest, &bytes, "whatsapp", message_id).await.map(|_| ())
    }
    .await;
    if let Err(message) = &result {
        // process_picture records its own failures; this covers the steps before it.
        store::finish_ingest(&st.db, ingest, Err(message)).await;
    }
    result
}

// ── Admin ────────────────────────────────────────────────────────────────

/// `Authorization: Bearer <BUS_ADMIN_TOKEN>`. The endpoints do not exist at all
/// until the token is configured.
pub struct BusAdmin;

impl FromRequestParts<AppState> for BusAdmin {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, AppError> {
        let Some(expected) = state.cfg.bus.admin_token.as_deref() else {
            return Err(AppError::NotFound);
        };
        let given = parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.strip_prefix("Bearer "))
            .ok_or(AppError::Unauthorized)?;
        if same_secret(given.trim(), expected) { Ok(BusAdmin) } else { Err(AppError::Unauthorized) }
    }
}

/// Upload the timetable picture by hand (same path as a WhatsApp picture).
/// Multipart, image in the field `image`.
pub async fn admin_upload(State(st): State<AppState>, _admin: BusAdmin, mut multipart: Multipart) -> AppResult<Json<Value>> {
    check_rate(&st).await?;
    let mut bytes = None;
    while let Some(field) = multipart.next_field().await.map_err(|_| AppError::BadRequest("The upload could not be read.".into()))? {
        if field.name() == Some("image") {
            let data = field.bytes().await.map_err(|_| AppError::PayloadTooLarge("The picture is too large.".into()))?;
            bytes = Some(data);
            break;
        }
    }
    let bytes = bytes.ok_or_else(|| AppError::BadRequest("Attach the picture in a field named \"image\".".into()))?;
    if bytes.len() > whatsapp::MAX_IMAGE_BYTES {
        return Err(AppError::PayloadTooLarge("The picture is too large.".into()));
    }

    let message_id = format!("admin-{}", uuid::Uuid::new_v4());
    let ingest = store::start_ingest(&st.db, &message_id, "admin", None)
        .await?
        .ok_or_else(|| AppError::internal("duplicate admin ingest id"))?;
    let schedule = process_picture(&st, &ingest, &bytes, "admin", &message_id)
        .await
        .map_err(|message| AppError::BadRequest(format!("Could not read the schedule: {message}")))?;
    Ok(Json(json!({ "saved": true, "schedule": schedule })))
}

/// Post a schedule as JSON when the picture cannot be read (same cleaning rules).
pub async fn admin_manual(State(st): State<AppState>, _admin: BusAdmin, Json(raw): Json<RawSchedule>) -> AppResult<Json<Value>> {
    let schedule = model::normalize(raw, model::campus_today()).map_err(AppError::BadRequest)?;
    store::save_schedule(&st.db, &schedule, "admin", "manual").await?;
    Ok(Json(json!({ "saved": true, "schedule": schedule })))
}

/// The last 50 pictures received and what happened to each.
pub async fn admin_ingests(State(st): State<AppState>, _admin: BusAdmin) -> AppResult<Json<Value>> {
    Ok(Json(json!({ "ingests": store::recent_ingests(&st.db).await? })))
}
