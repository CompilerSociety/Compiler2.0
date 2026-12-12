mod auth_routes;
mod events;
mod public;

use std::time::Duration;

use axum::{
    Router,
    extract::DefaultBodyLimit,
    http::{HeaderName, HeaderValue, Method, header},
    routing::{get, post},
};
use tower_http::{
    cors::{Any, CorsLayer},
    services::ServeDir,
    set_header::SetResponseHeaderLayer,
    trace::TraceLayer,
};

use crate::{state::AppState, validate::MAX_POSTER_BYTES};

pub fn router(state: AppState) -> Router {
    // Anyone (VTable included) may read public data from any origin.
    let public_cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods([Method::GET, Method::OPTIONS])
        .max_age(Duration::from_secs(3600));

    // Only the separately hosted portal may use the signed-in endpoints.
    let origins: Vec<HeaderValue> =
        state.cfg.portal_origins.iter().filter_map(|o| o.parse().ok()).collect();
    let portal_cors = CorsLayer::new()
        .allow_origin(origins)
        .allow_methods([Method::GET, Method::POST, Method::PUT, Method::DELETE, Method::OPTIONS])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE])
        .max_age(Duration::from_secs(3600));

    let public = Router::new()
        .route("/api/health", get(public::health))
        .route("/api/events", get(public::list))
        .route("/api/events/{id}", get(public::detail))
        .layer(public_cors.clone());

    let posters = Router::new()
        .nest_service("/posters", ServeDir::new(&state.cfg.upload_dir))
        .layer(SetResponseHeaderLayer::overriding(
            HeaderName::from_static("x-content-type-options"),
            HeaderValue::from_static("nosniff"),
        ))
        .layer(SetResponseHeaderLayer::overriding(
            header::CACHE_CONTROL,
            HeaderValue::from_static("public, max-age=31536000, immutable"),
        ))
        .layer(public_cors);

    let society = Router::new()
        .route("/api/auth/login", post(auth_routes::login))
        .route("/api/auth/verify", post(auth_routes::verify))
        .route("/api/auth/logout", post(auth_routes::logout))
        .route("/api/me", get(auth_routes::me))
        .route("/api/society/events", get(events::list_mine).post(events::create))
        .route(
            "/api/society/events/{id}",
            get(events::get_mine).put(events::update).delete(events::remove),
        )
        .route(
            "/api/society/events/{id}/poster",
            post(events::upload_poster)
                .delete(events::remove_poster)
                .layer(DefaultBodyLimit::max(MAX_POSTER_BYTES + 64 * 1024)),
        )
        .layer(portal_cors);

    Router::new()
        .merge(public)
        .merge(posters)
        .merge(society)
        .layer(DefaultBodyLimit::max(64 * 1024))
        .layer(SetResponseHeaderLayer::if_not_present(
            HeaderName::from_static("x-content-type-options"),
            HeaderValue::from_static("nosniff"),
        ))
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}
