mod auth;
mod bus;
mod cli;
mod config;
mod error;
mod mailer;
mod routes;
mod state;
mod validate;

use std::{sync::Arc, time::Duration};

use chrono::Utc;
use clap::Parser;
use sqlx::mysql::MySqlPoolOptions;
use tracing_subscriber::EnvFilter;

use crate::{cli::Cli, config::Config, mailer::Mailer, state::AppState};

#[tokio::main]
async fn main() {
    let _ = dotenvy::dotenv();
    tracing_subscriber::fmt()
        .with_env_filter(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")))
        .init();

    if let Err(err) = run().await {
        eprintln!("error: {err}");
        std::process::exit(1);
    }
}

async fn run() -> Result<(), String> {
    let args = Cli::parse();
    let cfg = Config::from_env()?;
    let serving = matches!(args.command, None | Some(cli::Command::Serve));
    if serving {
        cfg.require_mail()?;
    }

    let db = MySqlPoolOptions::new()
        .max_connections(10)
        .acquire_timeout(Duration::from_secs(10))
        .connect(&cfg.database_url)
        .await
        .map_err(|e| format!("cannot connect to MySQL: {e}"))?;
    sqlx::migrate!("./migrations")
        .run(&db)
        .await
        .map_err(|e| format!("migration failed: {e}"))?;

    match args.command {
        None | Some(cli::Command::Serve) => serve(cfg, db).await,
        Some(command) => cli::run(&db, command).await,
    }
}

async fn serve(cfg: Config, db: sqlx::MySqlPool) -> Result<(), String> {
    if cfg.dev_log_otp {
        tracing::warn!("DEV_LOG_OTP is on: login codes are written to the log. Never use this in production.");
    }
    if cfg.portal_origins.is_empty() {
        tracing::warn!("PORTAL_ORIGINS is empty: browsers will not be able to call the signed-in endpoints.");
    }
    tokio::fs::create_dir_all(&cfg.upload_dir)
        .await
        .map_err(|e| format!("cannot create UPLOAD_DIR: {e}"))?;

    let dummy_hash = auth::hash_password(auth::random_password()).await.map_err(|e| e.to_string())?;
    let mailer = Mailer::new(&cfg)?;
    let bind_addr = cfg.bind_addr;
    let http = reqwest::Client::builder()
        .user_agent("vtable-events-api")
        .build()
        .map_err(|e| format!("cannot build the HTTP client: {e}"))?;
    let gemini = cfg
        .bus
        .gemini
        .clone()
        .map(|g| Arc::new(bus::gemini::GeminiClient::new(g, http.clone())));
    let graph = cfg
        .bus
        .whatsapp
        .as_ref()
        .and_then(|w| bus::whatsapp::GraphClient::new(w, http.clone()))
        .map(Arc::new);
    if cfg.bus.whatsapp.is_some() && graph.is_none() {
        tracing::warn!("WhatsApp webhook is on but WHATSAPP_ACCESS_TOKEN is not set: pictures cannot be downloaded.");
    }
    if cfg.bus.whatsapp.as_ref().is_some_and(|w| w.allowed_senders.is_empty()) {
        tracing::warn!("WHATSAPP_ALLOWED_SENDERS is empty: every WhatsApp message will be ignored.");
    }
    if cfg.bus.whatsapp.is_some() && gemini.is_none() {
        tracing::warn!("GEMINI_API_KEY is not set: pictures cannot be read.");
    }
    let state = AppState {
        db: db.clone(),
        cfg: Arc::new(cfg),
        mailer: Arc::new(mailer),
        dummy_hash: Arc::new(dummy_hash),
        gemini,
        graph,
    };

    tokio::spawn(cleanup_loop(db));

    let listener = tokio::net::TcpListener::bind(bind_addr)
        .await
        .map_err(|e| format!("cannot listen on {bind_addr}: {e}"))?;
    tracing::info!("listening on http://{bind_addr}");
    axum::serve(listener, routes::router(state))
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await
        .map_err(|e| e.to_string())
}

/// Hourly: forget expired sessions and login codes.
async fn cleanup_loop(db: sqlx::MySqlPool) {
    let mut tick = tokio::time::interval(Duration::from_secs(3600));
    loop {
        tick.tick().await;
        let now = Utc::now().naive_utc();
        for sql in [
            "DELETE FROM sessions WHERE expires_at < ?",
            "DELETE FROM login_challenges WHERE expires_at < ?",
        ] {
            if let Err(e) = sqlx::query(sql).bind(now).execute(&db).await {
                tracing::warn!("cleanup failed: {e}");
            }
        }
        bus::store::prune_old(&db).await;
    }
}
