use std::{env, net::SocketAddr, path::PathBuf};

#[derive(Clone, Debug)]
pub struct SmtpConfig {
    pub host: String,
    pub port: u16,
    pub username: String,
    pub password: String,
    pub from: String,
}

#[derive(Clone, Debug)]
pub struct GeminiConfig {
    pub api_key: String,
    pub model: String,
    pub base_url: String,
}

#[derive(Clone, Debug)]
pub struct WhatsappConfig {
    /// The string typed into Meta's "verify token" box when adding the webhook.
    pub verify_token: String,
    /// Used to check that each webhook call really comes from Meta.
    pub app_secret: String,
    /// Needed to download the pictures people send.
    pub access_token: Option<String>,
    /// Only these phone numbers (digits only) may post schedules.
    pub allowed_senders: Vec<String>,
    pub graph_base_url: String,
    pub graph_version: String,
}

#[derive(Clone, Debug)]
pub struct BusConfig {
    pub admin_token: Option<String>,
    pub gemini: Option<GeminiConfig>,
    pub whatsapp: Option<WhatsappConfig>,
}

#[derive(Clone, Debug)]
pub struct Config {
    pub database_url: String,
    pub bind_addr: SocketAddr,
    pub public_base_url: String,
    pub upload_dir: PathBuf,
    pub portal_origins: Vec<String>,
    pub smtp: Option<SmtpConfig>,
    pub dev_log_otp: bool,
    pub session_ttl_hours: i64,
    pub otp_ttl_minutes: i64,
    pub bus: BusConfig,
}

fn var(name: &str) -> Option<String> {
    env::var(name).ok().map(|v| v.trim().to_string()).filter(|v| !v.is_empty())
}

fn parse<T: std::str::FromStr>(name: &str, default: T) -> Result<T, String> {
    match var(name) {
        None => Ok(default),
        Some(v) => v.parse().map_err(|_| format!("{name} has an invalid value")),
    }
}

impl Config {
    /// The API cannot sign anyone in without a way to deliver codes. Admin
    /// commands do not send email, so only `serve` calls this.
    pub fn require_mail(&self) -> Result<(), String> {
        if self.smtp.is_none() && !self.dev_log_otp {
            return Err(
                "Set SMTP_* so login codes can be emailed (or DEV_LOG_OTP=true for local development only)"
                    .into(),
            );
        }
        Ok(())
    }

    pub fn from_env() -> Result<Self, String> {
        let database_url = var("DATABASE_URL").ok_or("DATABASE_URL is required")?;
        let bind_addr = parse("BIND_ADDR", "0.0.0.0:8080".parse().unwrap())?;
        let public_base_url = var("PUBLIC_BASE_URL")
            .unwrap_or_else(|| "http://localhost:8080".into())
            .trim_end_matches('/')
            .to_string();
        let upload_dir = PathBuf::from(var("UPLOAD_DIR").unwrap_or_else(|| "./uploads".into()));
        let portal_origins: Vec<String> = var("PORTAL_ORIGINS")
            .unwrap_or_default()
            .split(',')
            .map(|o| o.trim().trim_end_matches('/').to_string())
            .filter(|o| !o.is_empty())
            .collect();
        let dev_log_otp = parse("DEV_LOG_OTP", false)?;

        let smtp = match var("SMTP_HOST") {
            None => None,
            Some(host) => Some(SmtpConfig {
                host,
                port: parse("SMTP_PORT", 587)?,
                username: var("SMTP_USERNAME").ok_or("SMTP_USERNAME is required with SMTP_HOST")?,
                password: var("SMTP_PASSWORD").ok_or("SMTP_PASSWORD is required with SMTP_HOST")?,
                from: var("SMTP_FROM").ok_or("SMTP_FROM is required with SMTP_HOST")?,
            }),
        };
        let bus = BusConfig {
            admin_token: match var("BUS_ADMIN_TOKEN") {
                None => None,
                Some(t) if t.len() >= 32 => Some(t),
                Some(_) => return Err("BUS_ADMIN_TOKEN must be at least 32 characters".into()),
            },
            gemini: var("GEMINI_API_KEY").map(|api_key| GeminiConfig {
                api_key,
                model: var("GEMINI_MODEL").unwrap_or_else(|| "gemini-2.5-flash".into()),
                base_url: var("GEMINI_BASE_URL")
                    .unwrap_or_else(|| "https://generativelanguage.googleapis.com".into())
                    .trim_end_matches('/')
                    .to_string(),
            }),
            whatsapp: match (var("WHATSAPP_VERIFY_TOKEN"), var("WHATSAPP_APP_SECRET")) {
                (Some(verify_token), Some(app_secret)) => Some(WhatsappConfig {
                    verify_token,
                    app_secret,
                    access_token: var("WHATSAPP_ACCESS_TOKEN"),
                    allowed_senders: var("WHATSAPP_ALLOWED_SENDERS")
                        .unwrap_or_default()
                        .split(',')
                        .map(|n| n.chars().filter(char::is_ascii_digit).collect::<String>())
                        .filter(|n| !n.is_empty())
                        .collect(),
                    graph_base_url: var("GRAPH_BASE_URL")
                        .unwrap_or_else(|| "https://graph.facebook.com".into())
                        .trim_end_matches('/')
                        .to_string(),
                    graph_version: var("GRAPH_API_VERSION").unwrap_or_else(|| "v21.0".into()),
                }),
                (None, None) => None,
                _ => {
                    return Err(
                        "Set both WHATSAPP_VERIFY_TOKEN and WHATSAPP_APP_SECRET to enable the WhatsApp webhook"
                            .into(),
                    );
                }
            },
        };

        Ok(Config {
            database_url,
            bind_addr,
            public_base_url,
            upload_dir,
            portal_origins,
            smtp,
            dev_log_otp,
            session_ttl_hours: parse("SESSION_TTL_HOURS", 12)?,
            otp_ttl_minutes: parse("OTP_TTL_MINUTES", 10)?,
            bus,
        })
    }
}
