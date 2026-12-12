use std::sync::Arc;

use sqlx::MySqlPool;

use crate::{
    bus::{gemini::GeminiClient, whatsapp::GraphClient},
    config::Config,
    mailer::Mailer,
};

#[derive(Clone)]
pub struct AppState {
    pub db: MySqlPool,
    pub cfg: Arc<Config>,
    pub mailer: Arc<Mailer>,
    /// A valid hash checked when the email is unknown, so unknown and known
    /// accounts take about the same time to reject.
    pub dummy_hash: Arc<String>,
    pub gemini: Option<Arc<GeminiClient>>,
    pub graph: Option<Arc<GraphClient>>,
}
