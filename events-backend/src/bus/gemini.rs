//! Reads a picture of the bus timetable with Gemini and returns it as data.

use std::time::Duration;

use base64::{Engine, engine::general_purpose::STANDARD};
use chrono::NaiveDate;
use serde_json::{Value, json};

use super::model::RawSchedule;
use crate::config::GeminiConfig;

pub struct GeminiClient {
    http: reqwest::Client,
    cfg: GeminiConfig,
}

fn prompt(today: NaiveDate) -> String {
    format!(
        "This picture is the daily bus timetable for the FAST NUCES Islamabad campus (Pakistan). \
Read it and return the data as JSON that matches the given schema.\n\
\n\
Rules:\n\
- Today in Islamabad is {today}. If the picture shows a date, return it as schedule_date in YYYY-MM-DD form; otherwise return null.\n\
- A route is one bus line (for example \"Route 1\" or a destination name). Use the route's own name as written.\n\
- For each route, list its stops in order. For each stop, to_uni holds the times the bus REACHES that stop on the way TO the university (morning pick-ups).\n\
- Times the bus LEAVES the university to go back are the route's from_uni. Only put from_uni on a stop when the picture gives that stop its own return time.\n\
- Write every time in 24-hour HH:MM. Campus timetables often write afternoon times without AM or PM (for example 3:30 means 15:30, 5:00 means 17:00); morning pick-ups are normally between 05:30 and 10:00.\n\
- Put any note that applies to everything (for example \"buses are delayed today\") in notice, and any note about one route in that route's notice. Otherwise use null.\n\
- Copy only what is written. Never guess or invent a time, stop or route. If a cell is unreadable, leave it out.\n\
- Ignore logos, advertisements and anything that is not the timetable."
    )
}

fn response_schema() -> Value {
    let times = json!({ "type": "ARRAY", "items": { "type": "STRING" } });
    json!({
        "type": "OBJECT",
        "properties": {
            "schedule_date": { "type": "STRING", "nullable": true },
            "notice": { "type": "STRING", "nullable": true },
            "routes": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "name": { "type": "STRING" },
                        "notice": { "type": "STRING", "nullable": true },
                        "from_uni": times,
                        "stops": {
                            "type": "ARRAY",
                            "items": {
                                "type": "OBJECT",
                                "properties": {
                                    "name": { "type": "STRING" },
                                    "to_uni": times,
                                    "from_uni": times
                                },
                                "required": ["name", "to_uni"]
                            }
                        }
                    },
                    "required": ["name", "from_uni", "stops"]
                }
            }
        },
        "required": ["routes"]
    })
}

/// Pulls the schedule JSON out of a `generateContent` response body.
pub fn parse_response(body: &str) -> Result<RawSchedule, String> {
    let v: Value = serde_json::from_str(body).map_err(|e| format!("Gemini sent invalid JSON: {e}"))?;
    if let Some(reason) = v.pointer("/promptFeedback/blockReason").and_then(Value::as_str) {
        return Err(format!("Gemini blocked the picture ({reason})"));
    }
    let candidate = v.pointer("/candidates/0").ok_or("Gemini returned no answer")?;
    let text: String = candidate
        .pointer("/content/parts")
        .and_then(Value::as_array)
        .map(|parts| parts.iter().filter_map(|p| p.get("text").and_then(Value::as_str)).collect())
        .unwrap_or_default();
    if text.trim().is_empty() {
        let why = candidate.get("finishReason").and_then(Value::as_str).unwrap_or("unknown");
        return Err(format!("Gemini returned no text (finish reason {why})"));
    }
    // Models sometimes wrap JSON in a code fence even when asked not to.
    let text = text
        .trim()
        .trim_start_matches("```json")
        .trim_start_matches("```")
        .trim_end_matches("```")
        .trim();
    serde_json::from_str(text).map_err(|e| format!("Gemini's answer did not match the schedule format: {e}"))
}

impl GeminiClient {
    pub fn new(cfg: GeminiConfig, http: reqwest::Client) -> Self {
        GeminiClient { http, cfg }
    }

    pub async fn read_schedule(&self, image: &[u8], mime: &str, today: NaiveDate) -> Result<RawSchedule, String> {
        let url = format!("{}/v1beta/models/{}:generateContent", self.cfg.base_url, self.cfg.model);
        let body = json!({
            "contents": [{
                "parts": [
                    { "text": prompt(today) },
                    { "inline_data": { "mime_type": mime, "data": STANDARD.encode(image) } }
                ]
            }],
            "generationConfig": {
                "temperature": 0,
                "responseMimeType": "application/json",
                "responseSchema": response_schema()
            }
        });

        // The key goes in a header, never in the URL, so it cannot end up in logs.
        let response = self
            .http
            .post(url)
            .header("x-goog-api-key", &self.cfg.api_key)
            .timeout(Duration::from_secs(90))
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("could not reach Gemini: {}", e.without_url()))?;
        let status = response.status();
        let text = response.text().await.map_err(|e| format!("could not read Gemini's answer: {}", e.without_url()))?;
        if !status.is_success() {
            let snippet: String = text.chars().take(300).collect();
            return Err(format!("Gemini returned {status}: {snippet}"));
        }
        parse_response(&text)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{Json, Router, extract::State, http::HeaderMap, routing::post};
    use std::sync::{Arc, Mutex};

    fn wrap(text: &str) -> String {
        json!({ "candidates": [{ "content": { "parts": [{ "text": text }] }, "finishReason": "STOP" }] }).to_string()
    }

    #[test]
    fn parses_a_normal_answer() {
        let raw = parse_response(&wrap(
            r#"{"schedule_date":null,"routes":[{"name":"R1","from_uni":["15:30"],"stops":[{"name":"S","to_uni":["07:00"]}]}]}"#,
        ))
        .unwrap();
        assert_eq!(raw.routes.len(), 1);
        assert_eq!(raw.routes[0].stops[0].to_uni, vec!["07:00"]);
    }

    #[test]
    fn tolerates_a_code_fence() {
        let fenced = format!("```json\n{}\n```", r#"{"routes":[]}"#);
        assert!(parse_response(&wrap(&fenced)).unwrap().routes.is_empty());
    }

    #[test]
    fn reports_blocks_and_empty_answers() {
        let blocked = json!({ "promptFeedback": { "blockReason": "SAFETY" } }).to_string();
        assert!(parse_response(&blocked).unwrap_err().contains("blocked"));
        let empty = json!({ "candidates": [{ "finishReason": "MAX_TOKENS" }] }).to_string();
        assert!(parse_response(&empty).unwrap_err().contains("MAX_TOKENS"));
        assert!(parse_response("not json").is_err());
        assert!(parse_response(&wrap("hello")).is_err());
    }

    #[test]
    fn schema_is_well_formed() {
        let s = response_schema();
        assert_eq!(s["properties"]["routes"]["items"]["properties"]["stops"]["type"], "ARRAY");
    }

    /// Runs the real HTTP path against a local stand-in for Gemini.
    #[tokio::test]
    async fn sends_the_picture_and_key_the_right_way() {
        type Seen = Arc<Mutex<Option<(String, Value)>>>;
        let seen: Seen = Arc::default();
        async fn handler(State(seen): State<Seen>, headers: HeaderMap, Json(body): Json<Value>) -> String {
            let key = headers.get("x-goog-api-key").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
            *seen.lock().unwrap() = Some((key, body));
            wrap(r#"{"routes":[{"name":"R1","from_uni":[],"stops":[{"name":"S","to_uni":["07:00"]}]}]}"#)
        }
        let app = Router::new()
            .route("/v1beta/models/test-model:generateContent", post(handler))
            .with_state(seen.clone());
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });

        let client = GeminiClient::new(
            GeminiConfig { api_key: "secret-key".into(), model: "test-model".into(), base_url: base },
            reqwest::Client::new(),
        );
        let today = NaiveDate::from_ymd_opt(2026, 12, 14).unwrap();
        let raw = client.read_schedule(&[1, 2, 3], "image/jpeg", today).await.unwrap();
        assert_eq!(raw.routes[0].name.as_deref(), Some("R1"));

        let (key, body) = seen.lock().unwrap().take().unwrap();
        assert_eq!(key, "secret-key");
        assert_eq!(body["contents"][0]["parts"][1]["inline_data"]["mime_type"], "image/jpeg");
        assert_eq!(body["contents"][0]["parts"][1]["inline_data"]["data"], STANDARD.encode([1, 2, 3]));
        assert_eq!(body["generationConfig"]["responseMimeType"], "application/json");
        assert!(body["contents"][0]["parts"][0]["text"].as_str().unwrap().contains("2026-12-14"));
    }

    #[tokio::test]
    async fn surfaces_http_errors_without_the_key() {
        let app = Router::new().route(
            "/v1beta/models/m:generateContent",
            post(|| async { (axum::http::StatusCode::TOO_MANY_REQUESTS, "quota exceeded") }),
        );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        let client = GeminiClient::new(
            GeminiConfig { api_key: "secret-key".into(), model: "m".into(), base_url: base },
            reqwest::Client::new(),
        );
        let err = client
            .read_schedule(&[1], "image/png", NaiveDate::from_ymd_opt(2026, 12, 14).unwrap())
            .await
            .unwrap_err();
        assert!(err.contains("429"));
        assert!(!err.contains("secret-key"));
    }
}
