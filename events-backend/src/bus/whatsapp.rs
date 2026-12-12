//! WhatsApp Cloud API: checking that a webhook call is really from Meta,
//! finding the pictures in it, and downloading them.

use std::time::Duration;

use hmac::{Hmac, Mac};
use serde::Deserialize;
use sha2::Sha256;

use crate::config::WhatsappConfig;

pub const MAX_IMAGE_BYTES: usize = 8 * 1024 * 1024;

/// Checks Meta's `X-Hub-Signature-256` header (`sha256=<hex>`) against the raw body.
pub fn verify_signature(app_secret: &str, body: &[u8], header: &str) -> bool {
    let Some(hex_sig) = header.trim().strip_prefix("sha256=") else {
        return false;
    };
    let Ok(expected) = hex::decode(hex_sig) else {
        return false;
    };
    let Ok(mut mac) = Hmac::<Sha256>::new_from_slice(app_secret.as_bytes()) else {
        return false;
    };
    mac.update(body);
    // verify_slice compares in constant time.
    mac.verify_slice(&expected).is_ok()
}

#[derive(Debug, PartialEq)]
pub struct IncomingImage {
    pub message_id: String,
    /// Sender's WhatsApp number, digits only.
    pub from: String,
    pub media_id: String,
}

#[derive(Deserialize, Default)]
struct Payload {
    #[serde(default)]
    entry: Vec<Entry>,
}
#[derive(Deserialize, Default)]
struct Entry {
    #[serde(default)]
    changes: Vec<Change>,
}
#[derive(Deserialize, Default)]
struct Change {
    #[serde(default)]
    value: Value,
}
#[derive(Deserialize, Default)]
struct Value {
    #[serde(default)]
    messages: Vec<Message>,
}
#[derive(Deserialize)]
struct Message {
    #[serde(default)]
    id: String,
    #[serde(default)]
    from: String,
    #[serde(default, rename = "type")]
    kind: String,
    image: Option<Media>,
    document: Option<Media>,
}
#[derive(Deserialize)]
struct Media {
    #[serde(default)]
    id: String,
    #[serde(default)]
    mime_type: String,
}

/// The pictures in a webhook body. Text, voice notes and other message types are skipped.
pub fn parse_images(body: &[u8]) -> Vec<IncomingImage> {
    let Ok(payload) = serde_json::from_slice::<Payload>(body) else {
        return Vec::new();
    };
    let mut found = Vec::new();
    for message in payload.entry.into_iter().flat_map(|e| e.changes).flat_map(|c| c.value.messages) {
        let media = match message.kind.as_str() {
            "image" => message.image,
            // Sending a photo "as a file" arrives as a document.
            "document" => message.document.filter(|d| d.mime_type.starts_with("image/")),
            _ => None,
        };
        let Some(media) = media else { continue };
        let from: String = message.from.chars().filter(char::is_ascii_digit).collect();
        if message.id.is_empty() || media.id.is_empty() || from.is_empty() {
            continue;
        }
        found.push(IncomingImage { message_id: message.id, from, media_id: media.id });
    }
    found
}

pub fn sender_allowed(allowed: &[String], from: &str) -> bool {
    !from.is_empty() && allowed.iter().any(|a| a == from)
}

/// Meta's download links live on its own domains. Anything else is refused
/// (the link comes from a response, so never fetch it blindly).
fn media_url_allowed(url: &str, graph_base_url: &str) -> bool {
    let host_of = |u: &str| {
        u.split_once("://").map(|(scheme, rest)| (scheme.to_string(), rest.split(['/', '?', '#']).next().unwrap_or("").to_string()))
    };
    let (Some((scheme, host)), Some((_, base_host))) = (host_of(url), host_of(graph_base_url)) else {
        return false;
    };
    let host = host.split(':').next().unwrap_or("").to_ascii_lowercase();
    if host.contains('@') || host.is_empty() {
        return false;
    }
    if host == base_host.split(':').next().unwrap_or("").to_ascii_lowercase() {
        return true;
    }
    scheme == "https"
        && ["fbsbx.com", "fbcdn.net", "whatsapp.net", "facebook.com"]
            .iter()
            .any(|d| host == *d || host.ends_with(&format!(".{d}")))
}

pub struct GraphClient {
    http: reqwest::Client,
    base_url: String,
    version: String,
    token: String,
}

#[derive(Deserialize)]
struct MediaInfo {
    url: String,
    #[serde(default)]
    file_size: Option<u64>,
}

impl GraphClient {
    pub fn new(cfg: &WhatsappConfig, http: reqwest::Client) -> Option<Self> {
        Some(GraphClient {
            http,
            base_url: cfg.graph_base_url.clone(),
            version: cfg.graph_version.clone(),
            token: cfg.access_token.clone()?,
        })
    }

    /// Two steps, as the Cloud API requires: look up the media's temporary
    /// link, then download it with the same token.
    pub async fn download_image(&self, media_id: &str) -> Result<Vec<u8>, String> {
        if !media_id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-') {
            return Err("invalid media id".into());
        }
        let info_url = format!("{}/{}/{media_id}", self.base_url, self.version);
        let response = self
            .http
            .get(info_url)
            .bearer_auth(&self.token)
            .timeout(Duration::from_secs(30))
            .send()
            .await
            .map_err(|e| format!("could not reach WhatsApp: {}", e.without_url()))?;
        if !response.status().is_success() {
            return Err(format!("WhatsApp media lookup returned {}", response.status()));
        }
        let info: MediaInfo = response.json().await.map_err(|e| format!("bad media lookup answer: {}", e.without_url()))?;
        if info.file_size.is_some_and(|n| n as usize > MAX_IMAGE_BYTES) {
            return Err("the picture is too large".into());
        }
        if !media_url_allowed(&info.url, &self.base_url) {
            return Err("WhatsApp returned a download link on an unexpected host".into());
        }

        let download = self
            .http
            .get(&info.url)
            .bearer_auth(&self.token)
            .timeout(Duration::from_secs(60))
            .send()
            .await
            .map_err(|e| format!("could not download the picture: {}", e.without_url()))?;
        if !download.status().is_success() {
            return Err(format!("picture download returned {}", download.status()));
        }
        if download.content_length().is_some_and(|n| n as usize > MAX_IMAGE_BYTES) {
            return Err("the picture is too large".into());
        }
        let bytes = download.bytes().await.map_err(|e| format!("could not read the picture: {}", e.without_url()))?;
        if bytes.len() > MAX_IMAGE_BYTES {
            return Err("the picture is too large".into());
        }
        Ok(bytes.to_vec())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{Json, Router, extract::Path, http::HeaderMap, routing::get};
    use serde_json::json;

    fn sign(secret: &str, body: &[u8]) -> String {
        let mut mac = Hmac::<Sha256>::new_from_slice(secret.as_bytes()).unwrap();
        mac.update(body);
        format!("sha256={}", hex::encode(mac.finalize().into_bytes()))
    }

    #[test]
    fn signatures() {
        let body = br#"{"entry":[]}"#;
        let good = sign("app-secret", body);
        assert!(verify_signature("app-secret", body, &good));
        assert!(!verify_signature("other-secret", body, &good));
        assert!(!verify_signature("app-secret", b"tampered", &good));
        assert!(!verify_signature("app-secret", body, "sha256=zz"));
        assert!(!verify_signature("app-secret", body, "deadbeef"));
        assert!(!verify_signature("app-secret", body, ""));
    }

    fn webhook(messages: serde_json::Value) -> Vec<u8> {
        json!({ "object": "whatsapp_business_account",
                "entry": [{ "id": "1", "changes": [{ "field": "messages", "value": { "messages": messages } }] }] })
        .to_string()
        .into_bytes()
    }

    #[test]
    fn finds_only_pictures() {
        let body = webhook(json!([
            { "from": "923001234567", "id": "wamid.1", "type": "image", "image": { "id": "M1", "mime_type": "image/jpeg" } },
            { "from": "923001234567", "id": "wamid.2", "type": "text", "text": { "body": "hello" } },
            { "from": "+92 300 1234567", "id": "wamid.3", "type": "document", "document": { "id": "M3", "mime_type": "image/png" } },
            { "from": "923001234567", "id": "wamid.4", "type": "document", "document": { "id": "M4", "mime_type": "application/pdf" } },
            { "from": "923001234567", "id": "", "type": "image", "image": { "id": "M5", "mime_type": "image/jpeg" } }
        ]));
        let found = parse_images(&body);
        assert_eq!(
            found,
            vec![
                IncomingImage { message_id: "wamid.1".into(), from: "923001234567".into(), media_id: "M1".into() },
                IncomingImage { message_id: "wamid.3".into(), from: "923001234567".into(), media_id: "M3".into() },
            ]
        );
        assert!(parse_images(b"not json").is_empty());
        assert!(parse_images(br#"{"entry":[{"changes":[{"value":{"statuses":[{}]}}]}]}"#).is_empty());
    }

    #[test]
    fn allow_list() {
        let allowed = vec!["923001234567".to_string()];
        assert!(sender_allowed(&allowed, "923001234567"));
        assert!(!sender_allowed(&allowed, "923009999999"));
        assert!(!sender_allowed(&[], "923001234567"));
        assert!(!sender_allowed(&allowed, ""));
    }

    #[test]
    fn download_hosts() {
        let base = "https://graph.facebook.com";
        assert!(media_url_allowed("https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1", base));
        assert!(media_url_allowed("https://scontent.xx.fbcdn.net/a.jpg", base));
        assert!(media_url_allowed("https://graph.facebook.com/x", base));
        assert!(!media_url_allowed("http://lookaside.fbsbx.com/x", base));
        assert!(!media_url_allowed("https://evil.example.com/x", base));
        assert!(!media_url_allowed("https://fbsbx.com.evil.example.com/x", base));
        assert!(!media_url_allowed("https://user@evil.example.com/x", base));
        assert!(!media_url_allowed("file:///etc/passwd", base));
    }

    async fn serve(app: Router) -> String {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        base
    }

    fn client(base: &str) -> GraphClient {
        let cfg = WhatsappConfig {
            verify_token: "v".into(),
            app_secret: "s".into(),
            access_token: Some("graph-token".into()),
            allowed_senders: vec![],
            graph_base_url: base.to_string(),
            graph_version: "v21.0".into(),
        };
        GraphClient::new(&cfg, reqwest::Client::new()).unwrap()
    }

    /// Two-step download against a local stand-in for the Cloud API.
    #[tokio::test]
    async fn downloads_a_picture_with_the_token() {
        // The stand-in's own address is only known once it is listening, so it
        // hands out relative-to-self links through a shared cell.
        let base_cell = std::sync::Arc::new(std::sync::OnceLock::<String>::new());
        let cell = base_cell.clone();
        let app = Router::new()
            .route(
                "/v21.0/{id}",
                get(move |Path(id): Path<String>, headers: HeaderMap| {
                    let cell = cell.clone();
                    async move {
                        assert_eq!(headers.get("authorization").unwrap(), "Bearer graph-token");
                        Json(json!({ "url": format!("{}/files/{id}", cell.get().unwrap()), "file_size": 4 }))
                    }
                }),
            )
            .route(
                "/files/{id}",
                get(|headers: HeaderMap| async move {
                    assert_eq!(headers.get("authorization").unwrap(), "Bearer graph-token");
                    vec![0x89u8, b'P', b'N', b'G']
                }),
            );
        let base = serve(app).await;
        base_cell.set(base.clone()).unwrap();

        let bytes = client(&base).download_image("MEDIA123").await.unwrap();
        assert_eq!(bytes, vec![0x89, b'P', b'N', b'G']);
    }

    #[tokio::test]
    async fn refuses_oversized_and_foreign_links() {
        let app = Router::new().route(
            "/v21.0/{id}",
            get(|Path(id): Path<String>| async move {
                if id == "BIG" {
                    Json(json!({ "url": "https://lookaside.fbsbx.com/x", "file_size": 99_000_000u64 }))
                } else {
                    Json(json!({ "url": "https://evil.example.com/x", "file_size": 10 }))
                }
            }),
        );
        let base = serve(app).await;
        let c = client(&base);
        assert!(c.download_image("BIG").await.unwrap_err().contains("too large"));
        assert!(c.download_image("OTHER").await.unwrap_err().contains("unexpected host"));
        assert!(c.download_image("../etc").await.is_err());
    }
}
