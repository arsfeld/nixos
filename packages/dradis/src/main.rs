//! dradis: galactica's dashboard. `dradis serve` is the unprivileged web daemon;
//! `dradis collect <fast|backups>` is the root oneshot that feeds it (see root.rs).
mod collect;
mod config;
mod model;
mod parse;
mod problems;
mod root;

use std::convert::Infallible;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{Context, bail};
use axum::extract::State;
use axum::http::{HeaderValue, header};
use axum::response::IntoResponse;
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::routing::get;
use futures::StreamExt;
use tokio::sync::{Notify, watch};
use tokio_stream::wrappers::WatchStream;
use tower_http::services::ServeDir;
use tower_http::set_header::SetResponseHeaderLayer;

use crate::config::Config;
use crate::model::Snapshot;

pub struct App {
    pub cfg: Arc<Config>,
    pub http: reqwest::Client,
    /// For service checks: follows nothing, accepts self-signed backends.
    pub probe: reqwest::Client,
    pub tautulli_key: Option<String>,
    pub jellyfin_key: Option<String>,
    snapshot: Mutex<Snapshot>,
    changed: Notify,
    arrived: Notify,
    /// The rendered snapshot. Its receivers are the open pages.
    out: watch::Sender<Arc<str>>,
}

impl App {
    pub fn update(&self, f: impl FnOnce(&mut Snapshot)) {
        f(&mut self.snapshot.lock().unwrap());
        self.changed.notify_one();
    }

    /// Sleeps for `period`, and on until a page is open.
    pub async fn wait_for_viewer(&self, period: Duration) {
        tokio::time::sleep(period).await;
        while self.out.receiver_count() == 0 {
            // The timeout covers a page that opens between the check and the wait.
            let _ = tokio::time::timeout(Duration::from_secs(5), self.arrived.notified()).await;
        }
    }

    fn render(&self) -> Arc<str> {
        let mut s = self.snapshot.lock().unwrap();
        s.now = chrono::Utc::now().timestamp();
        s.problems = problems::find(&s);
        serde_json::to_string(&*s).expect("snapshot is plain data").into()
    }
}

/// One render per burst of changes.
async fn publish(app: Arc<App>) {
    loop {
        app.changed.notified().await;
        tokio::time::sleep(Duration::from_millis(200)).await;
        app.out.send_replace(app.render());
    }
}

async fn events(State(app): State<Arc<App>>) -> impl IntoResponse {
    let stream = WatchStream::new(app.out.subscribe())
        .filter(|s| std::future::ready(!s.is_empty()))
        .map(|s| Ok::<_, Infallible>(Event::default().data(&*s)));
    app.arrived.notify_waiters();
    Sse::new(stream).keep_alive(KeepAlive::default())
}

async fn snapshot(State(app): State<Arc<App>>) -> impl IntoResponse {
    ([(header::CONTENT_TYPE, "application/json")], app.render().to_string())
}

async fn serve(cfg: Config) -> anyhow::Result<()> {
    let bind = std::env::var("DRADIS_BIND").unwrap_or("127.0.0.1:8593".into());
    let ui = std::env::var("DRADIS_UI").context("DRADIS_UI is not set")?;
    let client = || reqwest::Client::builder().user_agent("dradis").timeout(Duration::from_secs(10));
    let app = Arc::new(App {
        http: client().build()?,
        probe: client().redirect(reqwest::redirect::Policy::none()).danger_accept_invalid_certs(true).build()?,
        tautulli_key: credential("tautulli-config").and_then(|t| ini_value(&t, "api_key")),
        jellyfin_key: credential("jellyfin-key"),
        snapshot: Mutex::new(Snapshot { host: cfg.host.clone(), ..Default::default() }),
        changed: Notify::new(),
        arrived: Notify::new(),
        out: watch::channel("".into()).0,
        cfg: Arc::new(cfg),
    });
    tokio::spawn(publish(app.clone()));
    collect::spawn(app.clone());

    // index.html names hashed assets, so it alone must never be cached.
    let no_cache = SetResponseHeaderLayer::if_not_present(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    let router = axum::Router::new()
        .route("/api/events", get(events))
        .route("/api/snapshot", get(snapshot))
        .fallback_service(ServeDir::new(ui))
        .layer(no_cache)
        .with_state(app);
    let listener = tokio::net::TcpListener::bind(&bind).await.with_context(|| bind.clone())?;
    tracing::info!("listening on {bind}");
    axum::serve(listener, router).await?;
    Ok(())
}

/// A systemd credential. Without one, only the card that needs it goes without.
fn credential(name: &str) -> Option<String> {
    let dir = std::env::var_os("CREDENTIALS_DIRECTORY")?;
    let text = std::fs::read_to_string(std::path::Path::new(&dir).join(name)).ok()?;
    Some(text.trim().to_string()).filter(|t| !t.is_empty())
}

/// Tautulli's config quotes some values and not others.
fn ini_value(text: &str, key: &str) -> Option<String> {
    let line = text.lines().filter_map(|l| l.split_once('=')).find(|(k, _)| k.trim() == key)?;
    Some(line.1.trim().trim_matches('"').to_string())
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .without_time()
        .init();
    let args: Vec<String> = std::env::args().skip(1).collect();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    match args[..] {
        ["serve"] => serve(Config::load()?).await,
        ["collect", what] => root::collect(&Config::load()?, what),
        _ => bail!("usage: dradis serve | dradis collect <fast|backups>"),
    }
}

#[cfg(test)]
mod tests {
    use super::ini_value;

    #[test]
    fn ini_values_lose_their_quotes() {
        let text = "[General]\napi_key = abc\nhttp_root = \"\"\nname = \"x\"\n";
        assert_eq!(ini_value(text, "api_key").as_deref(), Some("abc"));
        assert_eq!(ini_value(text, "name").as_deref(), Some("x"));
        assert_eq!(ini_value(text, "nope"), None);
    }
}
