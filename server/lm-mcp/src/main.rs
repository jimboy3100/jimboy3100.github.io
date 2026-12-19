//! Legend Mod MCP server: a read-only Model Context Protocol endpoint (Streamable HTTP) that lets
//! any assistant answer player and developer questions from the live Legend Mod code.
//!
//! Environment:
//!   LM_MCP_REPO          clone of the public repository (default /opt/lm-mcp/repo)
//!   LM_MCP_BIND          listen address (default 127.0.0.1:63070)
//!   LM_MCP_HOSTS         accepted Host names, comma separated (default api.legendmod.ml,localhost,127.0.0.1)
//!   LM_MCP_REFRESH_SECS  seconds between `git pull --ff-only` runs (default 300; 0 = never pull)
//!   LM_MCP_GITHUB_REPO   owner/name for the issues tool (default jimboy3100/jimboy3100.github.io)
//!   LM_MCP_HEALTH_URL    localhost-only aggregate port of the diagnostics service (default http://127.0.0.1:63064)

mod github;
mod health;
mod index;
mod player;
mod repo;
mod search;
mod server;

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};

use rmcp::transport::streamable_http_server::{session::local::LocalSessionManager, StreamableHttpServerConfig, StreamableHttpService};

pub struct App {
    pub root: PathBuf,
    snap: RwLock<Arc<index::Snapshot>>,
    pub gh: github::Cache,
    pub health: health::Cache,
    pub heavy: tokio::sync::Semaphore,
}

impl App {
    pub fn snap(&self) -> Arc<index::Snapshot> {
        self.snap.read().unwrap().clone()
    }
}

fn env(name: &str, default: &str) -> String {
    std::env::var(name).ok().filter(|v| !v.trim().is_empty()).unwrap_or_else(|| default.to_string())
}

/// Gives freed index-building memory back to the system (glibc keeps it otherwise).
fn trim_heap() {
    #[cfg(all(target_os = "linux", target_env = "gnu"))]
    {
        extern "C" {
            fn malloc_trim(pad: usize) -> i32;
        }
        unsafe {
            malloc_trim(0);
        }
    }
}

fn head(root: &std::path::Path) -> String {
    repo::git(root, &["rev-parse", "HEAD"]).map(|s| s.trim().to_string()).unwrap_or_else(|_| "unknown".into())
}

fn build(root: &std::path::Path) -> Arc<index::Snapshot> {
    let t = Instant::now();
    let snap = index::build(root, head(root));
    eprintln!(
        "index {}: {} files, {} symbols, {} call edges, {} UI texts, settings {:?}, hotkeys {:?} in {:.1}s",
        &snap.head[..snap.head.len().min(10)],
        snap.files.len(),
        snap.syms.len(),
        snap.edge_count(),
        snap.en.len(),
        snap.settings_file,
        snap.hotkeys_file,
        t.elapsed().as_secs_f32()
    );
    Arc::new(snap)
}

/// Pulls master every `secs` seconds and rebuilds the index when HEAD moves.
/// A build that panics keeps the previous index and is tried again on the next pull,
/// so one bad commit cannot stop the refreshes for the life of the process.
fn refresher(app: Arc<App>, secs: u64) {
    loop {
        std::thread::sleep(Duration::from_secs(secs));
        if let Err(e) = repo::git(&app.root, &["pull", "--ff-only", "-q"]) {
            eprintln!("git pull failed: {e}");
            continue;
        }
        if head(&app.root) == app.snap().head {
            continue;
        }
        match std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| build(&app.root))) {
            Ok(snap) => *app.snap.write().unwrap_or_else(|e| e.into_inner()) = snap,
            Err(_) => eprintln!("index build panicked; keeping the previous index"),
        }
        trim_heap();
    }
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let root = PathBuf::from(env("LM_MCP_REPO", "/opt/lm-mcp/repo")).canonicalize()?;
    let bind: SocketAddr = env("LM_MCP_BIND", "127.0.0.1:63070").parse()?;
    let hosts: Vec<String> = env("LM_MCP_HOSTS", "api.legendmod.ml,localhost,127.0.0.1").split(',').map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect();
    let refresh: u64 = env("LM_MCP_REFRESH_SECS", "300").parse()?;

    let snap = build(&root);
    trim_heap();
    let app = Arc::new(App {
        root,
        snap: RwLock::new(snap),
        gh: github::Cache::new(env("LM_MCP_GITHUB_REPO", "jimboy3100/jimboy3100.github.io")),
        health: health::Cache::new(env("LM_MCP_HEALTH_URL", "http://127.0.0.1:63064")),
        heavy: tokio::sync::Semaphore::new(4),
    });
    if refresh > 0 {
        let a = app.clone();
        std::thread::Builder::new().name("refresh".into()).spawn(move || refresher(a, refresh))?;
    }

    let rt = tokio::runtime::Builder::new_multi_thread().worker_threads(2).max_blocking_threads(8).enable_all().build()?;
    rt.block_on(async move {
        let template = server::LmMcp::new(app);
        let config = StreamableHttpServerConfig::default()
            .with_legacy_session_mode(false)
            .with_json_response(true)
            .with_sse_keep_alive(None)
            .with_allowed_hosts(hosts)
            .with_max_request_body_bytes(64 * 1024);
        let service = StreamableHttpService::new(move || Ok(template.clone()), Arc::new(LocalSessionManager::default()), config);
        let router = axum::Router::new()
            .route_service("/mcp", service)
            .route("/healthz", axum::routing::get(|| async { "ok" }));
        let listener = tokio::net::TcpListener::bind(bind).await?;
        eprintln!("legend mod mcp listening on http://{bind}/mcp");
        axum::serve(listener, router)
            .with_graceful_shutdown(async {
                let mut term = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()).expect("signal");
                tokio::select! {
                    _ = tokio::signal::ctrl_c() => {},
                    _ = term.recv() => {},
                }
            })
            .await?;
        Ok::<(), Box<dyn std::error::Error>>(())
    })?;
    Ok(())
}
