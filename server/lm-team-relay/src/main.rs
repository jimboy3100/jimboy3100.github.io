#![forbid(unsafe_code)]

mod relay;

use std::env;
use std::net::SocketAddr;
use std::sync::Arc;
use tokio::net::TcpListener;
use tokio::signal;

#[tokio::main]
async fn main() {
    let host = env::var("HOST").unwrap_or_else(|_| "127.0.0.1".to_string());
    let port: u16 = env::var("PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(63053);

    let addr: SocketAddr = if let Ok(ip) = host.parse::<std::net::IpAddr>() {
        SocketAddr::new(ip, port)
    } else {
        format!("{host}:{port}")
            .parse()
            .expect("invalid HOST:PORT bind address")
    };

    let listener = TcpListener::bind(addr)
        .await
        .expect("failed to bind lm-team-relay listener");

    let state = Arc::new(relay::RelayState::new());
    eprintln!("lm-team-relay listening on ws://{addr}");

    let shutdown = async {
        let ctrl_c = async {
            let _ = signal::ctrl_c().await;
        };
        #[cfg(unix)]
        let terminate = async {
            if let Ok(mut sig) =
                signal::unix::signal(signal::unix::SignalKind::terminate())
            {
                sig.recv().await;
            }
        };
        #[cfg(not(unix))]
        let terminate = std::future::pending::<()>();

        tokio::select! {
            _ = ctrl_c => {},
            _ = terminate => {},
        }
    };

    relay::serve_until(listener, state, shutdown).await;
    eprintln!("lm-team-relay shutdown complete");
}
