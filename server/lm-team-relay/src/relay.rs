#![forbid(unsafe_code)]

use std::collections::{HashMap, HashSet};
use std::net::{IpAddr, SocketAddr};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use bytes::{BufMut, Bytes, BytesMut};
use futures_util::{SinkExt, StreamExt};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::watch;
use tokio::task::JoinSet;
use tokio_tungstenite::WebSocketStream;
use tokio::net::{TcpListener, TcpStream};
use tokio_tungstenite::tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tokio_tungstenite::tungstenite::http::StatusCode;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::tungstenite::Message;

const MAX_CONNECTIONS: usize = 20_000;
const MAX_PER_IP: usize = 16;
const MAX_MESSAGE_BYTES: usize = 4096;
const MAX_POS_BYTES: usize = 512;
const MAX_ROOM_FIELD_UNITS: usize = 255;
const MAX_SPFX_BYTES: usize = 64;
/// Opcode 47 command 16 (#221): a Clan Warfare trophy report, at most one per connection in this time.
const CLAN_REPORT_MIN_GAP: Duration = Duration::from_millis(400);
// op 47 cmd 17 (Music FX visual levels, #243): one sample per MUSIC_FX_MIN_GAP per connection, at most
// MUSIC_FX_ROOM_SENDERS connections of a room sending at once (a sender counts while its last accepted
// sample is younger than MUSIC_FX_ACTIVE and it has not sent its stop)
const MUSIC_FX_MIN_GAP: Duration = Duration::from_millis(200);
const MUSIC_FX_ACTIVE: Duration = Duration::from_millis(2000);
const MUSIC_FX_ROOM_SENDERS: usize = 8;
const MUSIC_FX_STOP: &[u8] = b"100";
const MAX_ROOM_SNAPSHOT_PEERS: usize = 250;
// The current client supports 250 remote teammates; include the local member.
const MAX_ROOM_MEMBERS: usize = MAX_ROOM_SNAPSHOT_PEERS + 1;
const SEND_QUEUE_CAP: usize = 128;
// Legacy replay may enter server, then clan, then request promotion refresh.
// Reserve a bounded budget for these three complete snapshots, not a larger
// general-purpose live queue.
const MAX_SNAPSHOT_FRAMES: usize = MAX_ROOM_SNAPSHOT_PEERS * 4 * 3;
const CONTROL_TOKEN_RESERVE: f64 = 12.0;

#[path = "outbound.rs"]
mod outbound;
#[path = "voice.rs"]
mod voice;
use outbound::{OutboundTx, OutboundRx};
const IDLE_TIMEOUT: Duration = Duration::from_secs(75);
// Include negotiating/closing sockets and a small allowance for health requests.
const MAX_CONNECTION_TASKS: usize = MAX_CONNECTIONS + 256;
const HANDSHAKE_TIMEOUT: Duration = Duration::from_secs(10);
const WRITE_TIMEOUT: Duration = Duration::from_secs(5);
const CLOSE_TIMEOUT: Duration = Duration::from_secs(2);
const SHUTDOWN_DRAIN_TIMEOUT: Duration = Duration::from_secs(2);
const SHUTDOWN_TIMEOUT: Duration = Duration::from_secs(8);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(usize)]
enum ConnectionEnd {
    Health,
    HandshakeError,
    HandshakeTimeout,
    PeerClose,
    PeerEof,
    ReadError,
    Idle,
    WriteError,
    WriteTimeout,
    QueueClosed,
    Shutdown,
    Cancelled,
    TaskError,
}

const END_NAMES: [&str; 13] = [
    "health", "handshake_error", "handshake_timeout", "peer_close",
    "peer_eof", "read_error", "idle", "write_error", "write_timeout",
    "queue_closed", "shutdown", "cancelled", "task_error",
];
const TOKEN_BUCKET_CAP: f64 = 60.0;
const TOKEN_BUCKET_REFILL_PER_SEC: f64 = 35.0;

type RoomKey = (String, String);

struct RateBucket {
    tokens: f64,
    last_refill: Instant,
}

impl RateBucket {
    fn new(now: Instant) -> Self {
        Self {
            tokens: TOKEN_BUCKET_CAP,
            last_refill: now,
        }
    }

    fn take(&mut self, now: Instant, replaceable: bool) -> bool {
        let elapsed = now.saturating_duration_since(self.last_refill).as_secs_f64();
        self.tokens = (self.tokens + elapsed * TOKEN_BUCKET_REFILL_PER_SEC).min(TOKEN_BUCKET_CAP);
        self.last_refill = now;
        // Keep the existing aggregate budget. Routine position traffic cannot
        // consume the last part of the burst budget needed by control records.
        let floor = if replaceable { CONTROL_TOKEN_RESERVE } else { 0.0 };
        if self.tokens >= floor + 1.0 {
            self.tokens -= 1.0;
            true
        } else {
            false
        }
    }
}

struct ClientRecord {
    pid: u32,
    delta_pid: u32,
    tab_id: u16,
    ip: IpAddr,
    tx: OutboundTx,
    room: RoomKey,
    joined: bool,
    alive: bool,
    quadrant: Option<u8>,
    server_token: String,
    clan_tag: String,
    region: String,
    game_mode: String,
    party_token: String,
    nick: String,
    skin_url: String,
    p_skin: String,
    c_color: String,
    p_color: String,
    spfx: String,
    meta_packet: Option<Bytes>,
    pos_packet: Option<Bytes>,
    last_meta_req: Option<Instant>,
    last_clan_report: Option<Instant>,
    // the last accepted Music FX sample (op 47 cmd 17), None after its stop
    last_music_fx: Option<Instant>,
    rate: RateBucket,
    voice_mode: voice::VoiceMode,
    voice_pass_hash: [u8; 32],
    voice_relay_only: bool,
    voice_opaque_id: Option<String>,
    voice_rate: voice::VoiceRateBucket,
    /// #246: media this connection announced with `[48, 7, flags]` (bit 0: camera); shown in rosters as
    /// `video`. Connection scoped; a client that never sends it stays audio only.
    voice_caps: u8,
}

struct VoiceRoomState {
    meta: voice::VoiceEpoch,
    active: bool,
}

struct RelayInner {
    next_pid: u32,
    next_voice_seq: u64,
    active_connections: usize,
    rejected_per_ip: u64,
    rejected_capacity: u64,
    rejected_room_capacity: u64,
    rejected_rate: u64,
    dropped_outbound: u64,
    voice_signal_failures: u64,
    voice_cleanups: u64,
    voice_cleanup_ns_max: u64,
    termination_counts: [u64; END_NAMES.len()],
    clients: HashMap<u32, ClientRecord>,
    per_ip: HashMap<IpAddr, usize>,
    rooms: HashMap<RoomKey, HashSet<u32>>,
    servers: HashMap<String, HashSet<u32>>,
    voice_rooms: HashMap<voice::VoiceRoomKey, VoiceRoomState>,
    turn_provisioner: Option<voice::TurnProvisioner>,
}

const TIMING_SAMPLE_EVERY: u8 = 64;

thread_local! {
    static TIMING_TICK: std::cell::Cell<u8> = const { std::cell::Cell::new(0) };
}

#[derive(Default)]
struct TimingTotals {
    count: AtomicU64,
    total_ns: AtomicU64,
    max_ns: AtomicU64,
}

#[derive(Clone, Copy)]
pub struct TimingSnapshot {
    pub count: u64,
    pub total_ns: u64,
    pub max_ns: u64,
}

impl TimingTotals {
    fn record(&self, elapsed: Duration) {
        let ns = elapsed.as_nanos().min(u128::from(u64::MAX)) as u64;
        self.total_ns.fetch_add(ns, Ordering::Relaxed);
        self.max_ns.fetch_max(ns, Ordering::Relaxed);
        self.count.fetch_add(1, Ordering::Relaxed);
    }

    fn snapshot(&self) -> TimingSnapshot {
        TimingSnapshot {
            count: self.count.load(Ordering::Relaxed),
            total_ns: self.total_ns.load(Ordering::Relaxed),
            max_ns: self.max_ns.load(Ordering::Relaxed),
        }
    }
}

#[derive(Default)]
struct ProcessingDiagnostics {
    processing: TimingTotals,
    lock_wait: TimingTotals,
    lock_hold: TimingTotals,
}

impl ProcessingDiagnostics {
    fn sample(&self) -> Option<ProcessingSample<'_>> {
        // Per-worker sampling avoids an additional contended counter on every packet.
        let selected = TIMING_TICK.with(|tick| {
            let previous = tick.get();
            tick.set(previous.wrapping_add(1));
            previous % TIMING_SAMPLE_EVERY == 0
        });
        selected.then(|| ProcessingSample {
            diagnostics: self,
            started: Instant::now(),
        })
    }
}

struct ProcessingSample<'a> {
    diagnostics: &'a ProcessingDiagnostics,
    started: Instant,
}

impl<'a> ProcessingSample<'a> {
    fn lock(&self) -> LockSample<'a> {
        LockSample {
            diagnostics: self.diagnostics,
            waiting_since: Instant::now(),
            acquired_at: None,
        }
    }
}

impl Drop for ProcessingSample<'_> {
    fn drop(&mut self) {
        self.diagnostics.processing.record(self.started.elapsed());
    }
}

struct LockSample<'a> {
    diagnostics: &'a ProcessingDiagnostics,
    waiting_since: Instant,
    acquired_at: Option<Instant>,
}

impl LockSample<'_> {
    fn acquired(&mut self) {
        self.acquired_at = Some(Instant::now());
    }
}

impl Drop for LockSample<'_> {
    fn drop(&mut self) {
        if let Some(acquired) = self.acquired_at {
            let released = Instant::now();
            // The caller declares this timer before the mutex guard, so the guard
            // has already been released here, including on early returns.
            self.diagnostics.lock_wait.record(acquired.duration_since(self.waiting_since));
            self.diagnostics.lock_hold.record(released.duration_since(acquired));
        }
    }
}

pub struct RelayState {
    started_at: Instant,
    admin_key_hash: Option<[u8; 32]>,
    trusted_proxy_ip: Option<IpAddr>,
    inner: Mutex<RelayInner>,
    processing_diagnostics: ProcessingDiagnostics,
    queue_metrics: Arc<outbound::QueueMetrics>,
}

struct ClientGuard {
    state: Arc<RelayState>,
    pid: u32,
}

impl Drop for ClientGuard {
    fn drop(&mut self) {
        self.state.unregister_client(self.pid);
    }
}

#[derive(Clone)]
pub struct HealthSnapshot {
    pub connections: usize,
    pub rooms: usize,
    pub rejected_per_ip: u64,
    pub rejected_capacity: u64,
    pub rejected_room_capacity: u64,
    pub rejected_rate: u64,
    pub dropped_outbound: u64,
    pub voice_rooms: usize,
    pub voice_active_rooms: usize,
    pub voice_suspended_rooms: usize,
    pub voice_speakers: usize,
    pub voice_listeners: usize,
    pub voice_signal_failures: u64,
    pub voice_cleanups: u64,
    pub voice_cleanup_ns_max: u64,
    pub termination_counts: [u64; END_NAMES.len()],
    pub uptime_sec: u64,
    pub processing: TimingSnapshot,
    pub lock_wait: TimingSnapshot,
    pub lock_hold: TimingSnapshot,
    queue: outbound::QueueSnapshot,
}

impl RelayState {
    pub fn new() -> Self {
        let env_key = std::env::var("LM_MODERATION_KEY").ok();
        let mut state = Self::with_admin_key(env_key.as_deref());
        state.trusted_proxy_ip = std::env::var("LM_TRUSTED_PROXY_IP")
            .ok()
            .and_then(|value| value.trim().parse().ok());
        let turn_secret = std::env::var("LM_TURN_SECRET").ok();
        let turn_urls = std::env::var("LM_TURN_URLS").ok();
        if let (Some(sec), Some(urls)) = (turn_secret.as_deref(), turn_urls.as_deref()) {
            state.set_turn_config(sec, urls);
        }
        state
    }

    pub fn set_turn_config(&self, secret: &str, urls_csv: &str) {
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        g.turn_provisioner = voice::TurnProvisioner::from_raw(secret, urls_csv);
    }

    pub fn with_admin_key(admin_key: Option<&str>) -> Self {
        let admin_key_hash = admin_key
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .map(|s| sha256_bytes(s.as_bytes()));
        Self {
            started_at: Instant::now(),
            admin_key_hash,
            trusted_proxy_ip: None,
            processing_diagnostics: ProcessingDiagnostics::default(),
            queue_metrics: Arc::new(outbound::QueueMetrics::default()),
            inner: Mutex::new(RelayInner {
                next_pid: 1,
                next_voice_seq: 1,
                active_connections: 0,
                rejected_per_ip: 0,
                rejected_capacity: 0,
                rejected_room_capacity: 0,
                rejected_rate: 0,
                dropped_outbound: 0,
                voice_signal_failures: 0,
                voice_cleanups: 0,
                voice_cleanup_ns_max: 0,
                termination_counts: [0; END_NAMES.len()],
                clients: HashMap::new(),
                per_ip: HashMap::new(),
                rooms: HashMap::new(),
                servers: HashMap::new(),
                voice_rooms: HashMap::new(),
                turn_provisioner: None,
            }),
        }
    }

    pub fn health(&self) -> HealthSnapshot {
        let g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let voice_rooms = g.voice_rooms.len();
        let voice_active_rooms = g.voice_rooms.values().filter(|v| v.active).count();
        let voice_suspended_rooms = voice_rooms.saturating_sub(voice_active_rooms);
        let mut voice_speakers = 0usize;
        let mut voice_listeners = 0usize;
        for c in g.clients.values() {
            match c.voice_mode {
                voice::VoiceMode::Speak => voice_speakers += 1,
                voice::VoiceMode::Listen => voice_listeners += 1,
                voice::VoiceMode::Off => {}
            }
        }
        HealthSnapshot {
            connections: g.active_connections,
            rooms: g.rooms.len(),
            rejected_per_ip: g.rejected_per_ip,
            rejected_capacity: g.rejected_capacity,
            rejected_room_capacity: g.rejected_room_capacity,
            rejected_rate: g.rejected_rate,
            dropped_outbound: g.dropped_outbound,
            voice_rooms,
            voice_active_rooms,
            voice_suspended_rooms,
            voice_speakers,
            voice_listeners,
            voice_signal_failures: g.voice_signal_failures,
            voice_cleanups: g.voice_cleanups,
            voice_cleanup_ns_max: g.voice_cleanup_ns_max,
            termination_counts: g.termination_counts,
            uptime_sec: self.started_at.elapsed().as_secs(),
            processing: self.processing_diagnostics.processing.snapshot(),
            lock_wait: self.processing_diagnostics.lock_wait.snapshot(),
            lock_hold: self.processing_diagnostics.lock_hold.snapshot(),
            queue: self.queue_metrics.snapshot(),
        }
    }

    pub fn health_json(&self) -> String {
        let h = self.health();
        let endings = END_NAMES.iter()
            .zip(h.termination_counts)
            .map(|(name, count)| format!("\"{name}\":{count}"))
            .collect::<Vec<_>>()
            .join(",");
        format!(
            concat!(
                "{{\"ok\":true,\"service\":\"lm-team-relay\",\"connections\":{},\"rooms\":{},",
                "\"rejected_per_ip\":{},\"rejected_capacity\":{},\"rejected_room_capacity\":{},\"rejected_rate\":{},",
                "\"dropped_outbound\":{},\"voice_rooms\":{},\"voice_active_rooms\":{},\"voice_suspended_rooms\":{},",
                "\"voice_speakers\":{},\"voice_listeners\":{},\"voice_signal_failures\":{},",
                "\"voice_cleanups\":{},\"voice_cleanup_ns_max\":{},\"uptime_sec\":{},\"termination\":{{{}}},\"queue\":{},",
                "\"timing_sample_every\":{},",
                "\"processing_samples\":{},\"processing_ns_total\":{},\"processing_ns_max\":{},",
                "\"lock_wait_samples\":{},\"lock_wait_ns_total\":{},\"lock_wait_ns_max\":{},",
                "\"lock_hold_samples\":{},\"lock_hold_ns_total\":{},\"lock_hold_ns_max\":{}}}"
            ),
            h.connections,
            h.rooms,
            h.rejected_per_ip,
            h.rejected_capacity,
            h.rejected_room_capacity,
            h.rejected_rate,
            h.dropped_outbound,
            h.voice_rooms,
            h.voice_active_rooms,
            h.voice_suspended_rooms,
            h.voice_speakers,
            h.voice_listeners,
            h.voice_signal_failures,
            h.voice_cleanups,
            h.voice_cleanup_ns_max,
            h.uptime_sec,
            endings,
            h.queue.json(),
            TIMING_SAMPLE_EVERY,
            h.processing.count,
            h.processing.total_ns,
            h.processing.max_ns,
            h.lock_wait.count,
            h.lock_wait.total_ns,
            h.lock_wait.max_ns,
            h.lock_hold.count,
            h.lock_hold.total_ns,
            h.lock_hold.max_ns,
        )
    }

    fn record_termination(&self, reason: ConnectionEnd) {
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let count = &mut g.termination_counts[reason as usize];
        *count = count.saturating_add(1);
    }

    fn try_register(self: &Arc<Self>, ip: IpAddr, tx: OutboundTx) -> Result<ClientGuard, StatusCode> {
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        if g.active_connections >= MAX_CONNECTIONS {
            g.rejected_capacity += 1;
            return Err(StatusCode::SERVICE_UNAVAILABLE);
        }
        let ip_count = g.per_ip.get(&ip).copied().unwrap_or(0);
        if ip_count >= MAX_PER_IP {
            g.rejected_per_ip += 1;
            return Err(StatusCode::TOO_MANY_REQUESTS);
        }

        let Some(pid) = Self::alloc_pid(&mut g) else {
            g.rejected_capacity += 1;
            return Err(StatusCode::SERVICE_UNAVAILABLE);
        };

        g.active_connections += 1;
        g.per_ip.insert(ip, ip_count + 1);
        g.clients.insert(
            pid,
            ClientRecord {
                pid,
                delta_pid: 0,
                tab_id: 0,
                ip,
                tx,
                room: (String::new(), String::new()),
                joined: false,
                alive: false,
                quadrant: None,
                server_token: String::new(),
                clan_tag: String::new(),
                region: String::new(),
                game_mode: String::new(),
                party_token: String::new(),
                nick: String::new(),
                skin_url: String::new(),
                p_skin: String::new(),
                c_color: String::new(),
                p_color: String::new(),
                spfx: String::new(),
                meta_packet: None,
                pos_packet: None,
                last_meta_req: None,
                last_clan_report: None,
            last_music_fx: None,
                rate: RateBucket::new(Instant::now()),
                voice_mode: voice::VoiceMode::Off,
                voice_pass_hash: [0u8; 32],
                voice_relay_only: false,
                voice_opaque_id: None,
                voice_caps: 0,
                voice_rate: voice::VoiceRateBucket::new(Instant::now()),
            },
        );
        Ok(ClientGuard {
            state: Arc::clone(self),
            pid,
        })
    }

    fn alloc_pid(g: &mut RelayInner) -> Option<u32> {
        for _ in 0..65_535u32 {
            let candidate = g.next_pid;
            g.next_pid = if candidate >= 65_535 { 1 } else { candidate + 1 };
            if candidate != 0 && !g.clients.contains_key(&candidate) {
                return Some(candidate);
            }
        }
        None
    }

    fn unregister_client(&self, pid: u32) {
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let mut voice_outgoing: Vec<(OutboundTx, Message)> = Vec::new();
        let (leave_targets, leave_msg, srv_targets, spfx_clear_msg) = {
            let Some(rec) = g.clients.remove(&pid) else {
                return;
            };

            g.active_connections = g.active_connections.saturating_sub(1);
            if let Some(count) = g.per_ip.get_mut(&rec.ip) {
                if *count <= 1 {
                    g.per_ip.remove(&rec.ip);
                } else {
                    *count -= 1;
                }
            }

            if !rec.joined {
                (Vec::new(), None, Vec::new(), None)
            } else {
                let was_voice = rec.voice_mode != voice::VoiceMode::Off;
                let old_voice_key = (
                    rec.server_token.clone(),
                    rec.clan_tag.clone(),
                    rec.party_token.clone(),
                    rec.voice_pass_hash,
                );
                let inner = &mut *g;
                let peers =
                    Self::remove_from_room(&mut inner.rooms, &rec.room, pid, &inner.clients);
                let msg = build_opcode12(pid);
                let (s_peers, s_msg) = if !rec.server_token.is_empty() {
                    let sp = Self::remove_from_server(
                        &mut inner.servers,
                        &rec.server_token,
                        pid,
                        &inner.clients,
                    );
                    let cm = if !rec.spfx.is_empty() && !sp.is_empty() {
                        Some(build_opcode46(pid, rec.delta_pid, &rec.nick, ""))
                    } else {
                        None
                    };
                    (sp, cm)
                } else {
                    (Vec::new(), None)
                };
                if was_voice {
                    let cleanup_started = Instant::now();
                    Self::reconcile_voice_room(inner, &old_voice_key, None, &mut voice_outgoing);
                    Self::record_voice_cleanup(inner, cleanup_started);
                }
                (peers, Some(msg), s_peers, s_msg)
            }
        };

        if let Some(msg) = leave_msg {
            let dropped = send_to_many(&leave_targets, msg);
            g.dropped_outbound += dropped;
        }
        if let Some(msg) = spfx_clear_msg {
            let dropped = send_to_many(&srv_targets, msg);
            g.dropped_outbound += dropped;
        }
        if !voice_outgoing.is_empty() {
            g.dropped_outbound += send_outgoing(&voice_outgoing);
        }
    }

    fn remove_from_room(
        rooms: &mut HashMap<RoomKey, HashSet<u32>>,
        room: &RoomKey,
        pid: u32,
        clients: &HashMap<u32, ClientRecord>,
    ) -> Vec<OutboundTx> {
        let mut peers = Vec::new();
        let mut empty = false;
        if let Some(set) = rooms.get_mut(room) {
            set.remove(&pid);
            empty = set.is_empty();
            if !empty {
                peers.reserve(set.len());
                for peer_id in set.iter() {
                    if let Some(c) = clients.get(peer_id) {
                        peers.push(c.tx.clone());
                    }
                }
            }
        }
        if empty {
            rooms.remove(room);
        }
        peers
    }

    fn remove_from_server(
        servers: &mut HashMap<String, HashSet<u32>>,
        server_token: &str,
        pid: u32,
        clients: &HashMap<u32, ClientRecord>,
    ) -> Vec<OutboundTx> {
        let mut peers = Vec::new();
        let mut empty = false;
        if let Some(set) = servers.get_mut(server_token) {
            set.remove(&pid);
            empty = set.is_empty();
            if !empty {
                peers.reserve(set.len());
                for peer_id in set.iter() {
                    if let Some(c) = clients.get(peer_id) {
                        peers.push(c.tx.clone());
                    }
                }
            }
        }
        if empty {
            servers.remove(server_token);
        }
        peers
    }

    fn send_greeting(&self, pid: u32) {
        let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(tx) = g.clients.get(&pid).map(|c| c.tx.clone()) {
            let mut hello = BytesMut::with_capacity(5);
            hello.put_u8(0);
            hello.put_u32_le(pid);
            let frames = [
                Message::Binary(hello.freeze()),
                Message::Binary(Bytes::from_static(&[1u8])),
            ];
            for msg in frames {
                if tx.try_send(msg).is_err() {
                    g.dropped_outbound += 1;
                }
            }
        }
    }

    fn handle_binary(&self, pid: u32, data: &[u8]) {
        if data.is_empty()
            || (data[0] != 48 && data.len() > MAX_MESSAGE_BYTES)
            || data.len() > voice::MAX_VOICE_SIGNAL_BYTES
        {
            return;
        }
        // Keepalive byte '1'
        if data == b"1" {
            return;
        }

        let processing_sample = self.processing_diagnostics.sample();
        let now = Instant::now();
        let mut outgoing: Vec<(OutboundTx, Message)> = Vec::new();

        {
            // Declared before the guard: timing is recorded after ordered admission and unlock.
            let mut lock_sample = processing_sample.as_ref().map(ProcessingSample::lock);
            let mut g = self.inner.lock().unwrap_or_else(|e| e.into_inner());
            if let Some(sample) = lock_sample.as_mut() {
                sample.acquired();
            }
            let op = data[0];
            if op == 48 && matches!(data.get(1).copied(), Some(4 | 6)) {
                let allowed_voice = g
                    .clients
                    .get_mut(&pid)
                    .map(|c| (c.voice_rate.take(now), c.tx.clone()));
                match allowed_voice {
                    Some((true, _)) => {}
                    Some((false, tx)) => {
                        g.rejected_rate += 1;
                        g.voice_signal_failures += 1;
                        outgoing.push((tx, Message::Binary(Bytes::from_static(&[48u8, 5, 4]))));
                        g.dropped_outbound += send_outgoing(&outgoing);
                        return;
                    }
                    None => return,
                }
            } else {
                // Ordinary position traffic, including periodic unit lists, shares
                // the gameplay budget. An explicit empty unit list is a clear and
                // must retain access to the bounded control reserve.
                let replaceable = op == 30
                    && (data.len() == 17 || (has_position_extension(data) && data[19] != 0));
                let Some(allowed) = g.clients.get_mut(&pid).map(|c| c.rate.take(now, replaceable)) else {
                    return;
                };
                if !allowed {
                    g.rejected_rate += 1;
                    if !replaceable {
                        // A lost ordered control record cannot be repaired by a
                        // later position. Let the existing reconnect replay state.
                        if let Some(c) = g.clients.get(&pid) {
                            c.tx.close();
                        }
                    }
                    return;
                }
            }
            match op {
                0 | 5 => {}
                1..=3 => {
                    if data.len() != 1 {
                        return;
                    }
                    let (clear, tx_ack) = {
                        let Some(c) = g.clients.get_mut(&pid) else { return; };
                        // A new life must not reuse a previous life's position, even on the
                        // same socket. Keep room membership and all identity/cosmetic fields.
                        let had_world = c.pos_packet.is_some() || c.quadrant.is_some();
                        c.alive = op == 1;
                        c.pos_packet = None;
                        c.quadrant = None;
                        c.last_meta_req = None;
                        let clear = if c.joined && had_world {
                            Some((c.room.clone(), build_world_clear_opcode16(c)))
                        } else {
                            None
                        };
                        (clear, if op == 1 { Some(c.tx.clone()) } else { None })
                    };
                    if let Some((room, pkt)) = clear {
                        Self::collect_room_peers(&g, &room, Some(pid), Message::Binary(pkt), &mut outgoing);
                    }
                    if let Some(tx) = tx_ack {
                        outgoing.push((tx, Message::Binary(Bytes::from_static(&[1u8]))));
                    }
                }
                4 => {
                    // Promotion and initial join share one snapshot contract.
                    let info = g.clients.get(&pid).and_then(|c| {
                        c.joined.then(|| (c.room.clone(), c.tx.clone()))
                    });
                    if let Some((room, self_tx)) = info {
                        let mut frames = Self::room_snapshot(&g, &room, pid);
                        Self::append_effect_snapshot(&g, &room.0, pid, &mut frames);
                        if let Some(c) = g.clients.get(&pid) {
                            Self::append_voice_availability(&g, c, &mut frames);
                        }
                        Self::enqueue_snapshot(&mut g, &self_tx, frames);
                    }
                }
                9 => {
                    if let Some([server_token, clan_tag, region, game_mode, party_token]) =
                        parse_write9(data)
                    {
                        let target_room = (server_token.clone(), clan_tag.clone());
                        let cap_reject = g.clients.get(&pid).and_then(|c| {
                            if c.joined
                                && c.room != target_room
                                && g.rooms
                                    .get(&target_room)
                                    .is_some_and(|members| members.len() >= MAX_ROOM_MEMBERS)
                            {
                                Some(c.tx.clone())
                            } else {
                                None
                            }
                        });
                        if let Some(self_tx) = cap_reject {
                            g.rejected_room_capacity += 1;
                            self_tx.close();
                            return;
                        }
                        let (was_joined, old_room, server_changed, party_changed, voice_room_changed) = g
                            .clients
                            .get(&pid)
                            .map(|c| (
                                c.joined,
                                c.room.clone(),
                                c.server_token != server_token,
                                c.party_token != party_token,
                                c.server_token != server_token
                                    || c.clan_tag != clan_tag
                                    || c.party_token != party_token,
                            ))
                            .unwrap_or((false, (String::new(), String::new()), false, false, false));
                        if voice_room_changed {
                            Self::exit_voice_locked(&mut g, pid, true, false, &mut outgoing);
                        }
                        if let Some(c) = g.clients.get_mut(&pid) {
                            c.server_token = server_token.clone();
                            c.clan_tag = clan_tag.clone();
                            c.region = region;
                            c.game_mode = game_mode;
                            c.party_token = party_token;
                        }
                        Self::switch_room(
                            &mut g,
                            pid,
                            target_room.clone(),
                            server_changed,
                            &mut outgoing,
                        );
                        if was_joined && old_room == target_room && party_changed {
                            Self::sync_same_room_party_voice_availability(&g, pid, &mut outgoing);
                        }
                    }
                }
                10..=18 => {
                    let Some(s) = decode_utf16le_tail(&data[1..]) else { return; };
                    if matches!(op, 11 | 15..=18) && s.encode_utf16().count() > MAX_ROOM_FIELD_UNITS {
                        return;
                    }
                    if matches!(op, 11 | 16) {
                        let cap_reject = g.clients.get(&pid).and_then(|c| {
                            if !c.joined {
                                return None;
                            }
                            let candidate = if op == 11 {
                                (c.server_token.clone(), s.clone())
                            } else {
                                (s.clone(), c.clan_tag.clone())
                            };
                            if c.room != candidate
                                && g.rooms
                                    .get(&candidate)
                                    .is_some_and(|members| members.len() >= MAX_ROOM_MEMBERS)
                            {
                                Some(c.tx.clone())
                            } else {
                                None
                            }
                        });
                        if let Some(self_tx) = cap_reject {
                            g.rejected_room_capacity += 1;
                            self_tx.close();
                            return;
                        }
                    }
                    let (was_joined, voice_field_changed) = g
                        .clients
                        .get(&pid)
                        .map(|c| {
                            let changed = match op {
                                11 => c.clan_tag != s,
                                15 => c.party_token != s,
                                16 => c.server_token != s,
                                _ => false,
                            };
                            (c.joined, changed)
                        })
                        .unwrap_or((false, false));
                    if voice_field_changed {
                        Self::exit_voice_locked(&mut g, pid, true, false, &mut outgoing);
                    }
                    let mut maybe_switch: Option<(RoomKey, bool)> = None;
                    let mut meta_update: Option<(RoomKey, Bytes)> = None;
                    let mut spfx_nick_update: Option<(String, Bytes)> = None;
                    if let Some(c) = g.clients.get_mut(&pid) {
                        // Full metadata and individual metadata writes update the same fields.
                        // Extras-only connections must not acquire a synthetic full player record.
                        let changed_meta = match op {
                            10 => c.nick != s,
                            12 => c.skin_url != s,
                            13 => c.c_color != s,
                            14 => c.p_color != s,
                            _ => false,
                        };
                        let rebuilt = if changed_meta && c.meta_packet.is_some() {
                            let fields = [
                                if op == 10 { s.as_str() } else { c.nick.as_str() },
                                if op == 12 { s.as_str() } else { c.skin_url.as_str() },
                                if op == 13 { s.as_str() } else { c.c_color.as_str() },
                                if op == 14 { s.as_str() } else { c.p_color.as_str() },
                            ];
                            let Some(pkt) = build_opcode20(pid, fields) else { return; };
                            Some(pkt)
                        } else { None };
                        match op {
                            10 => {
                                if c.nick != s {
                                    c.nick = s;
                                    if c.joined && !c.server_token.is_empty() && !c.spfx.is_empty() {
                                        spfx_nick_update = Some((
                                            c.server_token.clone(),
                                            build_opcode46(pid, c.delta_pid, &c.nick, &c.spfx),
                                        ));
                                    }
                                }
                            }
                            11 => {
                                c.clan_tag = s;
                                maybe_switch = Some((
                                    (c.server_token.clone(), c.clan_tag.clone()),
                                    false,
                                ));
                            }
                            12 => c.skin_url = s,
                            13 => c.c_color = s,
                            14 => c.p_color = s,
                            15 => {
                                c.party_token = s;
                            }
                            16 => {
                                let changed = c.server_token != s;
                                c.server_token = s;
                                maybe_switch = Some((
                                    (c.server_token.clone(), c.clan_tag.clone()),
                                    changed,
                                ));
                            }
                            17 => c.region = s,
                            18 => c.game_mode = s,
                            _ => {}
                        }
                        if let Some(pkt) = rebuilt {
                            c.meta_packet = Some(pkt.clone());
                            if c.joined {
                                meta_update = Some((c.room.clone(), pkt));
                            }
                        }
                    }
                    if let Some((room, pkt)) = meta_update {
                        Self::collect_room_peers(&g, &room, Some(pid), Message::Binary(pkt), &mut outgoing);
                    }
                    if let Some((srv, pkt)) = spfx_nick_update {
                        Self::collect_server_peers(&g, &srv, Some(pid), Message::Binary(pkt), &mut outgoing);
                    }
                    if let Some((new_room, server_changed)) = maybe_switch {
                        Self::switch_room(&mut g, pid, new_room, server_changed, &mut outgoing);
                    }
                    if op == 15 && was_joined && voice_field_changed {
                        Self::sync_same_room_party_voice_availability(&g, pid, &mut outgoing);
                    }
                }
                20 => {
                    let Some([parsed_nick, skin_url, c_color, p_color]) = parse_opcode20(data) else {
                        return;
                    };
                    let Some(pkt) = build_opcode20(pid, [&parsed_nick, &skin_url, &c_color, &p_color]) else {
                        return;
                    };
                    let (room_info, spfx_nick_update) = {
                        let Some(c) = g.clients.get_mut(&pid) else {
                            return;
                        };
                        c.meta_packet = Some(pkt.clone());
                        c.skin_url = skin_url;
                        c.c_color = c_color;
                        c.p_color = p_color;
                        c.last_meta_req = None;
                        let mut spfx_upd = None;
                        if c.nick != parsed_nick {
                            c.nick = parsed_nick;
                            if c.joined && !c.server_token.is_empty() && !c.spfx.is_empty() {
                                spfx_upd = Some((
                                    c.server_token.clone(),
                                    build_opcode46(pid, c.delta_pid, &c.nick, &c.spfx),
                                ));
                            }
                        }
                        let rm = if c.joined {
                            Some(c.room.clone())
                        } else {
                            None
                        };
                        (rm, spfx_upd)
                    };
                    if let Some((srv, spkt)) = spfx_nick_update {
                        Self::collect_server_peers(&g, &srv, Some(pid), Message::Binary(spkt), &mut outgoing);
                    }
                    if let Some(room) = room_info {
                        Self::collect_room_peers(&g, &room, Some(pid), Message::Binary(pkt), &mut outgoing);
                    }
                }
                30 => {
                    if !valid_position_packet(data) {
                        return;
                    }
                    let mut buf = BytesMut::from(data);
                    buf[1..5].copy_from_slice(&pid.to_le_bytes());
                    let pkt = buf.freeze();
                    let (room_info, meta_nudge) = {
                        let Some(c) = g.clients.get_mut(&pid) else {
                            return;
                        };
                        c.alive = true;
                        // A client sends the base position before its optional
                        // complete unit list. A snapshot between them must not
                        // lose the last known list or revert the base position.
                        c.pos_packet = Some(snapshot_position(c.pos_packet.as_ref(), &pkt));
                        let nudge = if c.meta_packet.is_none()
                            && c.last_meta_req
                                .map(|t| now.duration_since(t) >= Duration::from_secs(2))
                                .unwrap_or(true)
                        {
                            c.last_meta_req = Some(now);
                            Some(c.tx.clone())
                        } else {
                            None
                        };
                        let rm = if c.joined {
                            Some(c.room.clone())
                        } else {
                            None
                        };
                        (rm, nudge)
                    };
                    if let Some(tx) = meta_nudge {
                        outgoing.push((tx, Message::Binary(Bytes::from_static(&[1u8]))));
                    }
                    if let Some(room) = room_info {
                        Self::collect_room_peers(&g, &room, Some(pid), Message::Binary(pkt), &mut outgoing);
                    }
                }
                41 => {
                    if data.len() < 3 {
                        return;
                    }
                    let target_pid = u16::from_le_bytes([data[1], data[2]]) as u32;
                    if target_pid == 0 || target_pid == pid {
                        return;
                    }
                    if let (Some(sender), Some(target)) =
                        (g.clients.get(&pid), g.clients.get(&target_pid))
                    {
                        if sender.joined && target.joined && sender.room == target.room {
                            let mut out = BytesMut::with_capacity(3);
                            out.put_u8(41);
                            out.put_u16_le(pid as u16);
                            outgoing.push((target.tx.clone(), Message::Binary(out.freeze())));
                        }
                    }
                }
                42 => {
                    if data.len() < 6 {
                        return;
                    }
                    let target_pid = u16::from_le_bytes([data[3], data[4]]) as u32;
                    if target_pid == 0 {
                        return;
                    }
                    if let (Some(sender), Some(target)) =
                        (g.clients.get(&pid), g.clients.get(&target_pid))
                    {
                        if sender.joined && target.joined && sender.room == target.room {
                            let mut buf = BytesMut::from(data);
                            buf[1..3].copy_from_slice(&(pid as u16).to_le_bytes());
                            outgoing.push((target.tx.clone(), Message::Binary(buf.freeze())));
                        }
                    }
                }
                43 => {
                    // Extra v7-style teammate rotation quadrant sync:
                    // Client sends [43, quadrant] or [43, quadrant, u32 delta_pid LE].
                    // Relay emits [16, ..., 0, 0] (`top & 8` quadrant flag in ppv7 format).
                    if data.len() != 2 && data.len() != 6 {
                        return;
                    }
                    let q = data[1];
                    // Preserve the legacy convention that any value outside 0..=3 is invalid.
                    let provided_delta_pid = if data.len() == 6 {
                        Some(u32::from_le_bytes([data[2], data[3], data[4], data[5]]))
                    } else {
                        None
                    };
                    let (room_opt, _old_dpid, pkt_opt) = {
                        let Some(c) = g.clients.get_mut(&pid) else {
                            return;
                        };
                        let prev_dpid = c.delta_pid;
                        let mut cleared_dpid = 0u32;
                        if let Some(dpid) = provided_delta_pid {
                            if prev_dpid != 0 && dpid != prev_dpid {
                                cleared_dpid = prev_dpid;
                            }
                            c.delta_pid = dpid;
                        }
                        if q <= 3 {
                            c.quadrant = Some(q);
                        } else {
                            c.quadrant = None;
                        }
                        if c.joined {
                            (Some(c.room.clone()), cleared_dpid, build_rich_opcode16_flags(c, false, q > 3, false))
                        } else {
                            (None, 0, None)
                        }
                    };
                    if let Some(room) = room_opt {
                        // Alias retirement is communicated by the new canonical rich record,
                        // never by a room-leave notification for an unrelated numeric PID.
                        if let Some(pkt) = pkt_opt {
                            Self::collect_room_peers(&g, &room, Some(pid), Message::Binary(pkt), &mut outgoing);
                        }
                    }
                }
                44 => {
                    // Extra v7-style extended player metadata sync:
                    // Client sends [44][u32 delta_pid][u16 tab_id][u32 account_id (ignored)][u8 pSkin_len][UTF-16LE pSkin...]
                    // REL-09: explicit empty p_skin broadcasts down & 16 (len=0) when clearing an active skin.
                    // REL-10: client-supplied account_id is never trusted or rebroadcast.
                    if data.len() < 12 {
                        return;
                    }
                    let dpid = u32::from_le_bytes([data[1], data[2], data[3], data[4]]);
                    let tab_id = u16::from_le_bytes([data[5], data[6]]);
                    let p_skin_units = data[11] as usize;
                    let p_skin_bytes = p_skin_units.saturating_mul(2);
                    if 12 + p_skin_bytes != data.len() {
                        return;
                    }
                    let Some(p_skin) = decode_utf16le_units(&data[12..]) else { return; };
                    let (room_opt, _old_dpid, pkt_opt) = {
                        let Some(c) = g.clients.get_mut(&pid) else {
                            return;
                        };
                        let cleared_dpid = if c.delta_pid != 0 && dpid != c.delta_pid { c.delta_pid } else { 0 };
                        let cleared_skin = !c.p_skin.is_empty() && p_skin.is_empty();
                        c.delta_pid = dpid;
                        if tab_id != 0 {
                            c.tab_id = tab_id;
                        }
                        c.p_skin = p_skin;
                        if c.joined {
                            (Some(c.room.clone()), cleared_dpid, build_rich_opcode16_flags(c, cleared_skin, cleared_dpid != 0, false))
                        } else {
                            (None, 0, None)
                        }
                    };
                    if let Some(room) = room_opt {
                        if let Some(pkt) = pkt_opt {
                            Self::collect_room_peers(&g, &room, Some(pid), Message::Binary(pkt), &mut outgoing);
                        }
                    }
                }
                246 => {
                    // v7 binary ping [246][u32 ping_id] -> reply [247][u32 ping_id]
                    if data.len() >= 5 {
                        if let Some(c) = g.clients.get(&pid) {
                            let mut pong = BytesMut::with_capacity(5);
                            pong.put_u8(247);
                            pong.put_slice(&data[1..5]);
                            outgoing.push((c.tx.clone(), Message::Binary(pong.freeze())));
                        }
                    }
                }
                247 => {
                    // v7 pong accepted (resets idle timeout at WebSocket read loop)
                }
                45 => {
                    if data.len() != 14 || !(4..=11).contains(&data[5]) {
                        return;
                    }
                    let mut buf = BytesMut::from(data);
                    let pid16 = (pid as u16).to_le_bytes();
                    buf[1..3].copy_from_slice(&pid16);
                    buf[3..5].copy_from_slice(&pid16);
                    let pkt = buf.freeze();
                    if let Some(c) = g.clients.get(&pid) {
                        if c.joined {
                            Self::collect_room_peers(
                                &g,
                                &c.room,
                                None, // Include sender echo for wave confirmation
                                Message::Binary(pkt),
                                &mut outgoing,
                            );
                        }
                    }
                }
                46 => {
                    // Server-wide shop special-effect cosmetic state (#182 spfc migration):
                    // Client sends [46][u8 spfx_len (0..=64)][ASCII effect_id...]
                    // Exact packet length is 2 + spfx_len; spfx_len=0 is explicit Stop/clear.
                    if data.len() < 2 {
                        return;
                    }
                    let slen = data[1] as usize;
                    if slen > MAX_SPFX_BYTES || data.len() != 2 + slen {
                        return;
                    }
                    let new_spfx = if slen == 0 {
                        String::new()
                    } else {
                        let Ok(s) = std::str::from_utf8(&data[2..]) else {
                            return;
                        };
                        if !is_valid_spfx_id(s) {
                            return;
                        }
                        s.to_string()
                    };
                    let bcast = {
                        let Some(c) = g.clients.get_mut(&pid) else {
                            return;
                        };
                        c.spfx = new_spfx;
                        if c.joined && !c.server_token.is_empty() {
                            Some((
                                c.server_token.clone(),
                                build_opcode46(pid, c.delta_pid, &c.nick, &c.spfx),
                            ))
                        } else {
                            None
                        }
                    };
                    if let Some((srv, pkt)) = bcast {
                        Self::collect_server_peers(
                            &g,
                            &srv,
                            Some(pid),
                            Message::Binary(pkt),
                            &mut outgoing,
                        );
                    }
                }
                47 => {
                    // Clan-room agile tactical/admin/invite/media UI commands (#182, #193):
                    // Client sends [47][u8 cmd_type (1..=15)][u8 payload_len][UTF-8 payload]
                    // cmd_type 1..=5, 8 (tag), 14 (YouTube ID): max 64 bytes;
                    // cmd_type 9..=13 (invites & media image URL), 15 (minimap drawing, ASCII
                    // base64url digits validated by the receiving clients): max 255 bytes;
                    // cmd_type 6|7 (moderator notices): up to 255 bytes carrying "<region>\t<adminKey>"
                    // verified against LM_MODERATION_KEY and stripped before broadcast.
                    // cmd_type 16 (#221): a Clan Warfare trophy report, 1..=64 bytes, only in a room with
                    // both a server token and a clan tag, at most one per CLAN_REPORT_MIN_GAP per
                    // connection; the receiving clients validate its content (client claims, relayed
                    // with the relay-assigned sender PID like every other command).
                    // cmd_type 17 (#243): Music FX visual levels, 1..=64 printable ASCII bytes (the receiving
                    // clients validate the format), only in a joined room; a sample at most once per
                    // MUSIC_FX_MIN_GAP per connection and from at most MUSIC_FX_ROOM_SENDERS active senders
                    // of the room; the stop ("100") only after an accepted sample. Audio never passes here.
                    if data.len() < 3 {
                        return;
                    }
                    let cmd_type = data[1];
                    if !(1..=17).contains(&cmd_type) {
                        return;
                    }
                    let plen = data[2] as usize;
                    let max_plen = if (6..=7).contains(&cmd_type)
                        || (9..=13).contains(&cmd_type)
                        || cmd_type == 15
                    {
                        255
                    } else {
                        MAX_SPFX_BYTES
                    };
                    if plen > max_plen || data.len() != 3 + plen {
                        return;
                    }
                    if cmd_type == 16 {
                        if plen == 0 {
                            return;
                        }
                        let now = Instant::now();
                        let Some(c) = g.clients.get_mut(&pid) else {
                            return;
                        };
                        if !c.joined || c.room.0.is_empty() || c.room.1.is_empty() {
                            return;
                        }
                        if let Some(last) = c.last_clan_report {
                            if now.duration_since(last) < CLAN_REPORT_MIN_GAP {
                                return;
                            }
                        }
                        c.last_clan_report = Some(now);
                    }
                    if cmd_type == 17 && !Self::accept_music_fx(&mut g, pid, &data[3..]) {
                        return;
                    }
                    let Ok(raw_payload) = std::str::from_utf8(&data[3..]) else {
                        return;
                    };
                    let out_payload: &str = if cmd_type == 6 || cmd_type == 7 {
                        let Some(expected_hash) = self.admin_key_hash else {
                            return;
                        };
                        let Some((region, key)) = raw_payload.split_once('\t') else {
                            return;
                        };
                        if key.is_empty()
                            || !const_time_eq32(&sha256_bytes(key.as_bytes()), &expected_hash)
                        {
                            return;
                        }
                        if region.len() > MAX_SPFX_BYTES
                            || region.chars().any(|ch| ch.is_control())
                        {
                            return;
                        }
                        region
                    } else {
                        if raw_payload.chars().any(|ch| ch.is_control()) {
                            return;
                        }
                        raw_payload
                    };
                    if let Some(c) = g.clients.get(&pid) {
                        if c.joined && (!c.room.0.is_empty() || !c.room.1.is_empty()) {
                            let pkt =
                                build_opcode47(pid, c.delta_pid, cmd_type, &c.nick, out_payload);
                            Self::collect_room_peers(
                                &g,
                                &c.room,
                                Some(pid),
                                Message::Binary(pkt),
                                &mut outgoing,
                            );
                        }
                    }
                }
                48 => {
                    Self::handle_voice_opcode(&mut g, pid, data, &mut outgoing);
                }
                100 => {
                    if data.len() < 12 || (data.len() - 10) % 2 != 0 {
                        return;
                    }
                    let mut buf = BytesMut::from(data);
                    buf[2..6].copy_from_slice(&pid.to_le_bytes());
                    let target_pid = u32::from_le_bytes([buf[6], buf[7], buf[8], buf[9]]);
                    let pkt = buf.freeze();
                    if let Some(sender) = g.clients.get(&pid) {
                        if sender.joined {
                            if target_pid == 0 {
                                // Broadcast to room including sender echo
                                Self::collect_room_peers(
                                    &g,
                                    &sender.room,
                                    None,
                                    Message::Binary(pkt),
                                    &mut outgoing,
                                );
                            } else {
                                outgoing.push((sender.tx.clone(), Message::Binary(pkt.clone())));
                                if target_pid != pid {
                                    if let Some(target) = g.clients.get(&target_pid) {
                                        if target.joined && target.room == sender.room {
                                            outgoing.push((target.tx.clone(), Message::Binary(pkt)));
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                _ => {}
            }
            // Enqueue while the state transaction is still ordered. No socket
            // I/O or async waits occur under the relay mutex.
            g.dropped_outbound += send_outgoing(&outgoing);
        }
    }

    fn switch_room(
        g: &mut RelayInner,
        pid: u32,
        new_room: RoomKey,
        clear_world_state: bool,
        outgoing: &mut Vec<(OutboundTx, Message)>,
    ) {
        let (was_joined, old_room, self_tx, old_spfx, old_dpid, old_nick) = {
            let Some(c) = g.clients.get(&pid) else {
                return;
            };
            (
                c.joined,
                c.room.clone(),
                c.tx.clone(),
                c.spfx.clone(),
                c.delta_pid,
                c.nick.clone(),
            )
        };

        if was_joined && old_room == new_room {
            return;
        }
        // Never admit a peer to a roster the existing client cannot represent.
        // Preserve the old membership for the connection owner's cleanup.
        if g.rooms.get(&new_room).is_some_and(|members| members.len() >= MAX_ROOM_MEMBERS) {
            g.rejected_room_capacity += 1;
            if let Some(c) = g.clients.get_mut(&pid) {
                c.server_token = old_room.0.clone();
                c.clan_tag = old_room.1.clone();
            }
            self_tx.close();
            return;
        }

        // The switching recipient may already have old-room records in its
        // FIFO. Retire the old canonical identities *after* those records and
        // before any new snapshot. This also repairs optimistic client clears.
        let mut snapshot = Vec::new();
        if was_joined {
            Self::exit_voice_locked(g, pid, true, false, outgoing);
            Self::append_room_departures(g, &old_room, pid, &mut snapshot);
            if old_room.0 != new_room.0 {
                Self::append_effect_clears(g, &old_room.0, pid, &mut snapshot);
            }
            let inner = &mut *g;
            let old_peers = Self::remove_from_room(&mut inner.rooms, &old_room, pid, &inner.clients);
            if !old_peers.is_empty() {
                let leave = build_opcode12(pid);
                for peer_tx in old_peers {
                    outgoing.push((peer_tx, Message::Binary(leave.clone())));
                }
            }
            if !old_room.0.is_empty() && old_room.0 != new_room.0 {
                let old_srv_peers = Self::remove_from_server(
                    &mut inner.servers,
                    &old_room.0,
                    pid,
                    &inner.clients,
                );
                if !old_spfx.is_empty() && !old_srv_peers.is_empty() {
                    let clr = build_opcode46(pid, old_dpid, &old_nick, "");
                    for peer_tx in old_srv_peers {
                        outgoing.push((peer_tx, Message::Binary(clr.clone())));
                    }
                }
            }
        }

        let (cur_spfx, cur_dpid, cur_nick, cur_meta, cur_alive_pos, cur_extras) = {
            let Some(c) = g.clients.get_mut(&pid) else {
                return;
            };
            c.room = new_room.clone();
            c.joined = true;
            // a new room counts Music FX senders afresh (#243)
            c.last_music_fx = None;
            if clear_world_state {
                c.alive = false;
                c.pos_packet = None;
                c.quadrant = None;
                c.spfx.clear();
                c.last_meta_req = None;
            }
            let pos = if c.alive { c.pos_packet.clone() } else { None };
            (
                c.spfx.clone(),
                c.delta_pid,
                c.nick.clone(),
                c.meta_packet.clone(),
                pos,
                build_rich_opcode16(c, false),
            )
        };

        let server_key = new_room.0.clone();
        let entering_server = !server_key.is_empty() && (!was_joined || old_room.0 != server_key);

        let existing_peer_txs: Vec<OutboundTx> = {
            let set = g.rooms.entry(new_room.clone()).or_default();
            let peers = set.iter().filter(|&&id| id != pid)
                .filter_map(|id| g.clients.get(id).map(|c| c.tx.clone()))
                .collect();
            set.insert(pid);
            peers
        };
        snapshot.extend(Self::room_snapshot(g, &new_room, pid));
        if let Some(c) = g.clients.get(&pid) {
            Self::append_voice_availability(g, c, &mut snapshot);
        }
        if !was_joined {
            Self::append_voice_turn_config(g, pid, &mut snapshot);
        }

        if !existing_peer_txs.is_empty()
            && (cur_meta.is_some() || cur_alive_pos.is_some() || cur_extras.is_some())
        {
            for peer_tx in existing_peer_txs {
                if let Some(ref m) = cur_meta {
                    outgoing.push((peer_tx.clone(), Message::Binary(m.clone())));
                }
                if let Some(ref p) = cur_alive_pos {
                    outgoing.push((peer_tx.clone(), Message::Binary(p.clone())));
                }
                if let Some(ref q) = cur_extras {
                    outgoing.push((peer_tx, Message::Binary(q.clone())));
                }
            }
        }

        if entering_server {
            g.servers.entry(server_key.clone()).or_default().insert(pid);
            Self::append_effect_snapshot(g, &server_key, pid, &mut snapshot);
            if !cur_spfx.is_empty() {
                let announce = build_opcode46(pid, cur_dpid, &cur_nick, &cur_spfx);
                Self::collect_server_peers(
                    &g,
                    &server_key,
                    Some(pid),
                    Message::Binary(announce),
                    outgoing,
                );
            }
        }
        Self::enqueue_snapshot(g, &self_tx, snapshot);
    }

    fn append_room_departures(g: &RelayInner, room: &RoomKey, pid: u32, frames: &mut Vec<Message>) {
        let Some(set) = g.rooms.get(room) else { return; };
        let mut ids: Vec<_> = set.iter().copied().filter(|&id| id != pid).collect();
        ids.sort_unstable();
        // Existing opcode 12 is a zero-terminated list of u16 player IDs.
        // Include all old members, not just those selected for the initial snapshot.
        for chunk in ids.chunks((MAX_MESSAGE_BYTES - 3) / 2) {
            let mut leave = BytesMut::with_capacity(3 + chunk.len() * 2);
            leave.put_u8(12);
            for &id in chunk { leave.put_u16_le(id as u16); }
            leave.put_u16_le(0);
            frames.push(Message::Binary(leave.freeze()));
        }
    }

    fn append_effect_clears(g: &RelayInner, server: &str, pid: u32, frames: &mut Vec<Message>) {
        if server.is_empty() { return; }
        let Some(set) = g.servers.get(server) else { return; };
        let mut ids: Vec<_> = set.iter().copied().filter(|&id| id != pid).collect();
        ids.sort_unstable();
        for id in ids {
            let Some(peer) = g.clients.get(&id) else { continue; };
            if peer.spfx.is_empty() { continue; }
            frames.push(Message::Binary(build_opcode46(peer.pid, peer.delta_pid, &peer.nick, "")));
            // A batch larger than the total budget cannot be admitted. Stop
            // building it; enqueue_snapshot will request recovery atomically.
            if frames.len() > MAX_SNAPSHOT_FRAMES { break; }
        }
    }

    fn client_voice_key(c: &ClientRecord) -> voice::VoiceRoomKey {
        (
            c.server_token.clone(),
            c.clan_tag.clone(),
            c.party_token.clone(),
            c.voice_pass_hash,
        )
    }

    fn build_voice_roster_frame(
        epoch: &str,
        revision: u64,
        self_id: &str,
        phase: voice::VoicePhase,
        trusted: bool,
        peers: &[(&str, voice::VoiceMode, &str, bool)],
    ) -> Bytes {
        let json = voice::build_roster_json(epoch, revision, self_id, phase, trusted, peers);
        let mut b = BytesMut::with_capacity(2 + json.len());
        b.put_u8(48);
        b.put_u8(2);
        b.extend_from_slice(json.as_bytes());
        b.freeze()
    }

    fn build_voice_avail_frame(active: bool, count: usize, trusted: bool) -> Bytes {
        Bytes::copy_from_slice(&[
            48u8,
            3u8,
            if active { 1 } else { 0 },
            count.min(u8::MAX as usize) as u8,
            if trusted { 1 } else { 0 },
        ])
    }

    fn build_voice_turn_frame(g: &RelayInner, pid: u32) -> Option<Bytes> {
        let prov = g.turn_provisioner.as_ref()?;
        let now_secs = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        let json = prov.build_config_json(pid, now_secs);
        let mut b = BytesMut::with_capacity(2 + json.len());
        b.put_u8(48);
        b.put_u8(6);
        b.extend_from_slice(json.as_bytes());
        Some(b.freeze())
    }

    fn append_voice_turn_config(g: &RelayInner, pid: u32, frames: &mut Vec<Message>) {
        if let Some(pkt) = Self::build_voice_turn_frame(g, pid) {
            frames.push(Message::Binary(pkt));
        }
    }

    fn append_voice_availability(g: &RelayInner, c: &ClientRecord, frames: &mut Vec<Message>) {
        if !c.joined || c.voice_mode != voice::VoiceMode::Off {
            return;
        }
        let key = (
            c.server_token.clone(),
            c.clan_tag.clone(),
            c.party_token.clone(),
            [0u8; 32],
        );
        let Some(vr) = g.voice_rooms.get(&key) else {
            return;
        };
        if !vr.active {
            return;
        }
        let Some(room_ids) = g.rooms.get(&(key.0.clone(), key.1.clone())) else {
            return;
        };
        let count = room_ids
            .iter()
            .filter_map(|id| g.clients.get(id))
            .filter(|p| p.joined && p.party_token == key.2 && p.voice_pass_hash == [0u8; 32] && p.voice_mode != voice::VoiceMode::Off)
            .count();
        if count > 0 {
            frames.push(Message::Binary(Self::build_voice_avail_frame(
                true,
                count,
                voice::is_trusted_room(&key),
            )));
        }
    }

    fn sync_same_room_party_voice_availability(
        g: &RelayInner,
        pid: u32,
        outgoing: &mut Vec<(OutboundTx, Message)>,
    ) {
        let Some(c) = g.clients.get(&pid) else {
            return;
        };
        if !c.joined || c.voice_mode != voice::VoiceMode::Off {
            return;
        }
        let mut frames = Vec::new();
        Self::append_voice_availability(g, c, &mut frames);
        if frames.is_empty() {
            let key = (
                c.server_token.clone(),
                c.clan_tag.clone(),
                c.party_token.clone(),
                [0u8; 32],
            );
            frames.push(Message::Binary(Self::build_voice_avail_frame(
                false,
                0,
                voice::is_trusted_room(&key),
            )));
        }
        for f in frames {
            outgoing.push((c.tx.clone(), f));
        }
    }

    fn record_voice_cleanup(g: &mut RelayInner, started: Instant) {
        let elapsed = started.elapsed().as_nanos().min(u64::MAX as u128) as u64;
        g.voice_cleanups = g.voice_cleanups.saturating_add(1);
        g.voice_cleanup_ns_max = g.voice_cleanup_ns_max.max(elapsed);
    }

    fn exit_voice_locked(
        g: &mut RelayInner,
        pid: u32,
        notify_self: bool,
        notify_self_avail: bool,
        outgoing: &mut Vec<(OutboundTx, Message)>,
    ) {
        let (was_voice, old_key, self_tx) = {
            let Some(c) = g.clients.get_mut(&pid) else {
                return;
            };
            let was = c.voice_mode != voice::VoiceMode::Off;
            let key = Self::client_voice_key(c);
            let tx = c.tx.clone();
            c.voice_mode = voice::VoiceMode::Off;
            c.voice_opaque_id = None;
            c.voice_pass_hash = [0u8; 32];
            c.voice_relay_only = false;
            (was, key, tx)
        };
        if !was_voice {
            return;
        }
        let cleanup_started = Instant::now();
        if notify_self {
            let off_pkt = Self::build_voice_roster_frame(
                "",
                0,
                "",
                voice::VoicePhase::Empty,
                false,
                &[],
            );
            outgoing.push((self_tx, Message::Binary(off_pkt)));
        }
        let exclude = if notify_self_avail { None } else { Some(pid) };
        Self::reconcile_voice_room(g, &old_key, exclude, outgoing);
        Self::record_voice_cleanup(g, cleanup_started);
    }

    fn reconcile_voice_room(
        g: &mut RelayInner,
        key: &voice::VoiceRoomKey,
        exclude_avail_pid: Option<u32>,
        outgoing: &mut Vec<(OutboundTx, Message)>,
    ) {
        let mut voice_ids: Vec<u32> = Vec::new();
        let mut other_ids: Vec<u32> = Vec::new();
        if let Some(room_set) = g.rooms.get(&(key.0.clone(), key.1.clone())) {
            for &id in room_set {
                let Some(peer) = g.clients.get(&id) else {
                    continue;
                };
                if !peer.joined || peer.party_token != key.2 {
                    continue;
                }
                if peer.voice_mode != voice::VoiceMode::Off
                    && peer.voice_pass_hash == key.3
                    && peer.voice_opaque_id.is_some()
                {
                    voice_ids.push(id);
                } else if key.3 == [0u8; 32]
                    && peer.voice_mode == voice::VoiceMode::Off
                    && exclude_avail_pid != Some(id)
                {
                    other_ids.push(id);
                }
            }
        }
        voice_ids.sort_unstable();
        other_ids.sort_unstable();

        let phase = voice::voice_phase(
            voice_ids
                .iter()
                .filter_map(|id| g.clients.get(id).map(|c| c.voice_mode)),
        );
        let trusted = voice::is_trusted_room(key);

        if phase == voice::VoicePhase::Empty {
            let removed = g.voice_rooms.remove(key).is_some();
            if removed && key.3 == [0u8; 32] && !other_ids.is_empty() {
                let avail = Self::build_voice_avail_frame(false, 0, trusted);
                for id in other_ids {
                    if let Some(c) = g.clients.get(&id) {
                        outgoing.push((c.tx.clone(), Message::Binary(avail.clone())));
                    }
                }
            }
            return;
        }

        let (epoch, revision, active) = {
            if let Some(existing) = g.voice_rooms.get_mut(key) {
                let activating = !existing.active && phase == voice::VoicePhase::Active;
                if activating {
                    let seq = g.next_voice_seq;
                    g.next_voice_seq = g.next_voice_seq.saturating_add(1);
                    existing.meta.epoch = format!("v{seq}");
                }
                existing.meta.revision = existing.meta.revision.saturating_add(1);
                existing.active = phase == voice::VoicePhase::Active;
                (
                    existing.meta.epoch.clone(),
                    existing.meta.revision,
                    existing.active,
                )
            } else {
                let seq = g.next_voice_seq;
                g.next_voice_seq = g.next_voice_seq.saturating_add(1);
                let st = VoiceRoomState {
                    meta: voice::VoiceEpoch {
                        epoch: format!("v{seq}"),
                        revision: 1,
                    },
                    active: phase == voice::VoicePhase::Active,
                };
                let out = (st.meta.epoch.clone(), st.meta.revision, st.active);
                g.voice_rooms.insert(key.clone(), st);
                out
            }
        };

        let mut peer_rows: Vec<(String, voice::VoiceMode, String, bool)> =
            Vec::with_capacity(voice_ids.len());
        for &id in &voice_ids {
            if let Some(c) = g.clients.get(&id) {
                if let Some(ref oid) = c.voice_opaque_id {
                    peer_rows.push((oid.clone(), c.voice_mode, c.nick.clone(), c.voice_caps & voice::VOICE_CAP_VIDEO != 0));
                }
            }
        }
        let peer_refs: Vec<(&str, voice::VoiceMode, &str, bool)> = peer_rows
            .iter()
            .map(|(id, m, nick, video)| (id.as_str(), *m, nick.as_str(), *video))
            .collect();

        for (idx, &id) in voice_ids.iter().enumerate() {
            let Some(c) = g.clients.get(&id) else {
                continue;
            };
            let self_id = peer_rows[idx].0.as_str();
            let frame =
                Self::build_voice_roster_frame(&epoch, revision, self_id, phase, trusted, &peer_refs);
            outgoing.push((c.tx.clone(), Message::Binary(frame)));
        }

        if key.3 == [0u8; 32] && !other_ids.is_empty() {
            let avail = Self::build_voice_avail_frame(active, voice_ids.len(), trusted);
            for id in other_ids {
                if let Some(c) = g.clients.get(&id) {
                    outgoing.push((c.tx.clone(), Message::Binary(avail.clone())));
                }
            }
        }
    }

    fn handle_voice_opcode(
        g: &mut RelayInner,
        pid: u32,
        data: &[u8],
        outgoing: &mut Vec<(OutboundTx, Message)>,
    ) {
        if data.len() < 2 {
            return;
        }
        match data[1] {
            1 => {
                // [48, 1, mode_u8, relay_only_u8, pass_len_u8, ...pass_utf8]
                if data.len() < 5 {
                    return;
                }
                let mode = match data[2] {
                    0 => voice::VoiceMode::Off,
                    1 => voice::VoiceMode::Listen,
                    2 => voice::VoiceMode::Speak,
                    _ => return,
                };
                let relay_only = data[3] != 0;
                let pass_len = data[4] as usize;
                if pass_len > voice::MAX_VOICE_PASS_BYTES || 5 + pass_len != data.len() {
                    return;
                }
                let pass_hash = if pass_len > 0 {
                    sha256_bytes(&data[5..])
                } else {
                    [0u8; 32]
                };

                let (joined, self_tx, room, party_token, old_pass_hash, old_mode, caps) = {
                    let Some(c) = g.clients.get(&pid) else {
                        return;
                    };
                    (
                        c.joined,
                        c.tx.clone(),
                        c.room.clone(),
                        c.party_token.clone(),
                        c.voice_pass_hash,
                        c.voice_mode,
                        c.voice_caps,
                    )
                };
                if !joined {
                    g.voice_signal_failures += 1;
                    outgoing.push((self_tx, Message::Binary(Bytes::from_static(&[48u8, 5, 1]))));
                    return;
                }

                if mode == voice::VoiceMode::Off {
                    Self::exit_voice_locked(g, pid, true, true, outgoing);
                    return;
                }

                let target_key: voice::VoiceRoomKey =
                    (room.0.clone(), room.1.clone(), party_token, pass_hash);
                if let Err(voice::VoiceError::PrivacyRestricted) =
                    voice::check_room_privacy(&target_key, relay_only)
                {
                    g.voice_signal_failures += 1;
                    outgoing.push((self_tx, Message::Binary(Bytes::from_static(&[48u8, 5, 6]))));
                    return;
                }

                // Capability is a prerequisite for the dedicated camera room,
                // not evidence of publication consent or game ownership.
                if voice::is_camera_scope(&target_key) && caps & voice::VOICE_CAP_VIDEO == 0 {
                    g.voice_signal_failures += 1;
                    outgoing.push((self_tx, Message::Binary(Bytes::from_static(&[48u8, 5, 1]))));
                    return;
                }

                let mut members: Vec<voice::VoiceMember> = Vec::new();
                if let Some(room_set) = g.rooms.get(&room) {
                    for &other_id in room_set {
                        let Some(peer) = g.clients.get(&other_id) else {
                            continue;
                        };
                        if !peer.joined || peer.party_token != target_key.2 {
                            continue;
                        }
                        let m_id = if other_id == pid {
                            "self".to_string()
                        } else if peer.voice_mode != voice::VoiceMode::Off
                            && peer.voice_pass_hash == pass_hash
                        {
                            format!("u{other_id}")
                        } else {
                            continue;
                        };
                        let m_mode = if other_id == pid {
                            if old_pass_hash == pass_hash {
                                peer.voice_mode
                            } else {
                                voice::VoiceMode::Off
                            }
                        } else {
                            peer.voice_mode
                        };
                        members.push(voice::VoiceMember {
                            peer: m_id,
                            mode: m_mode,
                        });
                    }
                }
                if !members.iter().any(|m| m.peer == "self") {
                    members.push(voice::VoiceMember {
                        peer: "self".to_string(),
                        mode: voice::VoiceMode::Off,
                    });
                }

                let admission = if voice::is_camera_scope(&target_key) {
                    voice::change_mode_with_limit(&mut members, "self", mode,
                                                  voice::MAX_CAMERA_PARTICIPANTS)
                } else {
                    voice::change_mode(&mut members, "self", mode)
                };
                if let Err(err) = admission {
                    g.voice_signal_failures += 1;
                    let code = match err {
                        voice::VoiceError::NotMember => 1u8,
                        voice::VoiceError::RoomFull => 2u8,
                        voice::VoiceError::Inactive => 3u8,
                        voice::VoiceError::PrivacyRestricted => 6u8,
                    };
                    outgoing.push((
                        self_tx,
                        Message::Binary(Bytes::copy_from_slice(&[48u8, 5, code])),
                    ));
                    return;
                }

                // Exit the previous voice room only after target validation succeeds so a
                // failed room switch never evicts the client from its current voice room.
                if old_mode != voice::VoiceMode::Off && old_pass_hash != pass_hash {
                    Self::exit_voice_locked(g, pid, false, false, outgoing);
                }

                let seq = g.next_voice_seq;
                if let Some(c) = g.clients.get_mut(&pid) {
                    if c.voice_opaque_id.is_none() {
                        c.voice_opaque_id = Some(format!("p{pid}_{seq}"));
                        g.next_voice_seq = g.next_voice_seq.saturating_add(1);
                    }
                    c.voice_mode = mode;
                    c.voice_pass_hash = pass_hash;
                    c.voice_relay_only = relay_only;
                }
                Self::reconcile_voice_room(g, &target_key, None, outgoing);
            }
            4 => {
                // [48, 4, ...utf8_json]
                let Ok(raw) = std::str::from_utf8(&data[2..]) else {
                    g.voice_signal_failures += 1;
                    if let Some(c) = g.clients.get(&pid) {
                        outgoing.push((
                            c.tx.clone(),
                            Message::Binary(Bytes::from_static(&[48u8, 5, 7])),
                        ));
                    }
                    return;
                };
                let Some(parsed) = voice::parse_and_validate_signal(raw) else {
                    g.voice_signal_failures += 1;
                    if let Some(c) = g.clients.get(&pid) {
                        outgoing.push((
                            c.tx.clone(),
                            Message::Binary(Bytes::from_static(&[48u8, 5, 7])),
                        ));
                    }
                    return;
                };
                let (sender_tx, joined, sender_mode, sender_oid, key) = {
                    let Some(c) = g.clients.get(&pid) else {
                        return;
                    };
                    (
                        c.tx.clone(),
                        c.joined,
                        c.voice_mode,
                        c.voice_opaque_id.clone(),
                        Self::client_voice_key(c),
                    )
                };
                if !joined || sender_mode == voice::VoiceMode::Off {
                    g.voice_signal_failures += 1;
                    outgoing.push((sender_tx, Message::Binary(Bytes::from_static(&[48u8, 5, 1]))));
                    return;
                }
                let Some(sender_oid) = sender_oid else {
                    g.voice_signal_failures += 1;
                    outgoing.push((sender_tx, Message::Binary(Bytes::from_static(&[48u8, 5, 1]))));
                    return;
                };
                let Some(vr) = g.voice_rooms.get(&key) else {
                    g.voice_signal_failures += 1;
                    outgoing.push((sender_tx, Message::Binary(Bytes::from_static(&[48u8, 5, 3]))));
                    return;
                };
                let meta = vr.meta.clone();
                if meta.epoch != parsed.epoch {
                    g.voice_signal_failures += 1;
                    outgoing.push((sender_tx, Message::Binary(Bytes::from_static(&[48u8, 5, 5]))));
                    return;
                }

                let mut members: Vec<voice::VoiceMember> = Vec::new();
                let mut target_tx: Option<OutboundTx> = None;
                if let Some(room_set) = g.rooms.get(&(key.0.clone(), key.1.clone())) {
                    for &other_id in room_set {
                        let Some(peer) = g.clients.get(&other_id) else {
                            continue;
                        };
                        if !peer.joined
                            || peer.party_token != key.2
                            || peer.voice_pass_hash != key.3
                            || peer.voice_mode == voice::VoiceMode::Off
                        {
                            continue;
                        }
                        if let Some(ref oid) = peer.voice_opaque_id {
                            if oid == &parsed.peer {
                                target_tx = Some(peer.tx.clone());
                            }
                            members.push(voice::VoiceMember {
                                peer: oid.clone(),
                                mode: peer.voice_mode,
                            });
                        }
                    }
                }
                let current_roster = voice::roster(&members);
                if !voice::may_forward(
                    &meta,
                    &parsed.epoch,
                    &current_roster,
                    &sender_oid,
                    &parsed.peer,
                ) {
                    g.voice_signal_failures += 1;
                    outgoing.push((sender_tx, Message::Binary(Bytes::from_static(&[48u8, 5, 3]))));
                    return;
                }
                if let Some(tx) = target_tx {
                    let fwd = voice::build_forwarded_signal_json(&meta.epoch, &sender_oid, &parsed);
                    let mut out = BytesMut::with_capacity(2 + fwd.len());
                    out.put_u8(48);
                    out.put_u8(4);
                    out.extend_from_slice(fwd.as_bytes());
                    outgoing.push((tx, Message::Binary(out.freeze())));
                }
            }
            7 => {
                // [48, 7, flags] (#246): the media this connection supports (bit 0: camera). Unknown bits are
                // dropped. A change while in a voice room republishes its roster; otherwise it applies on join.
                if data.len() != 3 {
                    return;
                }
                let caps = data[2] & voice::VOICE_CAP_VIDEO;
                let (changed, in_voice, key) = {
                    let Some(c) = g.clients.get_mut(&pid) else {
                        return;
                    };
                    let changed = c.voice_caps != caps;
                    c.voice_caps = caps;
                    (changed, c.joined && c.voice_mode != voice::VoiceMode::Off, Self::client_voice_key(c))
                };
                if changed && in_voice {
                    if voice::is_camera_scope(&key) && caps == 0 {
                        // Retire this membership (including its opaque ID)
                        // using the canonical room cleanup path. Re-enabling
                        // capability must not silently restore membership.
                        Self::exit_voice_locked(g, pid, true, true, outgoing);
                    } else {
                        Self::reconcile_voice_room(g, &key, None, outgoing);
                    }
                }
            }
            6 => {
                // [48, 6] — explicit request/refresh for short-lived HMAC TURN credentials
                if data.len() != 2 {
                    return;
                }
                let (joined, self_tx) = {
                    let Some(c) = g.clients.get(&pid) else {
                        return;
                    };
                    (c.joined, c.tx.clone())
                };
                if !joined {
                    g.voice_signal_failures += 1;
                    outgoing.push((self_tx, Message::Binary(Bytes::from_static(&[48u8, 5, 1]))));
                    return;
                }
                if let Some(pkt) = Self::build_voice_turn_frame(g, pid) {
                    outgoing.push((self_tx, Message::Binary(pkt)));
                }
            }
            _ => {}
        }
    }

    fn room_snapshot(g: &RelayInner, room: &RoomKey, pid: u32) -> Vec<Message> {
        let mut frames = Vec::new();
        let Some(set) = g.rooms.get(room) else { return frames; };
        let mut ids: Vec<_> = set.iter().copied().filter(|&id| id != pid).collect();
        ids.sort_unstable();
        let mut included = 0;
        for id in ids {
            let Some(peer) = g.clients.get(&id) else { continue; };
            let extras = build_rich_opcode16(peer, false);
            if peer.meta_packet.is_none() && extras.is_none() {
                continue;
            }
            if included == MAX_ROOM_SNAPSHOT_PEERS { break; }
            included += 1;
            if let Some(meta) = &peer.meta_packet {
                frames.push(Message::Binary(meta.clone()));
                if peer.alive {
                    if let Some(pos) = &peer.pos_packet {
                        frames.push(Message::Binary(pos.clone()));
                    }
                }
                if let Some(extra) = extras {
                    frames.push(Message::Binary(extra));
                }
            } else if let Some(extra) = extras {
                // Extras-only peers have no opcode 20 yet. Keep their record,
                // before any alive position that depends on peer creation.
                frames.push(Message::Binary(extra));
                if peer.alive {
                    if let Some(pos) = &peer.pos_packet {
                        frames.push(Message::Binary(pos.clone()));
                    }
                }
            }
        }
        frames
    }

    fn append_effect_snapshot(g: &RelayInner, server: &str, pid: u32, frames: &mut Vec<Message>) {
        if server.is_empty() { return; }
        let Some(set) = g.servers.get(server) else { return; };
        let mut ids: Vec<_> = set.iter().copied().filter(|&id| id != pid).collect();
        ids.sort_unstable();
        // Effects span clan rooms. Do not silently truncate them at the team
        // roster limit; one extra frame signals the existing atomic recovery.
        for id in ids {
            if frames.len() > MAX_SNAPSHOT_FRAMES { break; }
            let Some(peer) = g.clients.get(&id) else { continue; };
            if peer.spfx.is_empty() { continue; }
            frames.push(Message::Binary(build_opcode46(peer.pid, peer.delta_pid, &peer.nick, &peer.spfx)));
        }
    }

    fn enqueue_snapshot(g: &mut RelayInner, tx: &OutboundTx, frames: Vec<Message>) {
        let count = frames.len();
        if tx.try_send_snapshot(frames).is_err() {
            g.dropped_outbound += count as u64;
        }
    }

    fn collect_server_peers(
        g: &RelayInner,
        server_token: &str,
        exclude_pid: Option<u32>,
        msg: Message,
        outgoing: &mut Vec<(OutboundTx, Message)>,
    ) {
        if server_token.is_empty() {
            return;
        }
        if let Some(set) = g.servers.get(server_token) {
            for &peer_id in set {
                if exclude_pid == Some(peer_id) {
                    continue;
                }
                if let Some(c) = g.clients.get(&peer_id) {
                    outgoing.push((c.tx.clone(), msg.clone()));
                }
            }
        }
    }

    /// op 47 cmd 17 (#243): the per-connection gap and the per-room sender cap; true when the packet
    /// may be relayed (and then records it).
    fn accept_music_fx(g: &mut RelayInner, pid: u32, payload: &[u8]) -> bool {
        if payload.is_empty() || !payload.iter().all(|b| (0x21..=0x7e).contains(b)) {
            return false;
        }
        let now = Instant::now();
        let active =
            |t: Option<Instant>| t.is_some_and(|t| now.duration_since(t) < MUSIC_FX_ACTIVE);
        let Some(c) = g.clients.get(&pid) else {
            return false;
        };
        if !c.joined || (c.room.0.is_empty() && c.room.1.is_empty()) {
            return false;
        }
        let me_active = active(c.last_music_fx);
        if payload == MUSIC_FX_STOP {
            if !me_active {
                return false;
            }
            if let Some(c) = g.clients.get_mut(&pid) {
                c.last_music_fx = None;
            }
            return true;
        }
        if let Some(last) = c.last_music_fx {
            if now.duration_since(last) < MUSIC_FX_MIN_GAP {
                return false;
            }
        }
        if !me_active {
            let others = g.rooms.get(&c.room).map_or(0, |set| {
                set.iter()
                    .filter(|&&peer| {
                        peer != pid
                            && g.clients.get(&peer).is_some_and(|p| active(p.last_music_fx))
                    })
                    .count()
            });
            if others >= MUSIC_FX_ROOM_SENDERS {
                return false;
            }
        }
        if let Some(c) = g.clients.get_mut(&pid) {
            c.last_music_fx = Some(now);
        }
        true
    }

    fn collect_room_peers(
        g: &RelayInner,
        room: &RoomKey,
        exclude_pid: Option<u32>,
        msg: Message,
        outgoing: &mut Vec<(OutboundTx, Message)>,
    ) {
        if let Some(set) = g.rooms.get(room) {
            for &peer_id in set {
                if exclude_pid == Some(peer_id) {
                    continue;
                }
                if let Some(c) = g.clients.get(&peer_id) {
                    outgoing.push((c.tx.clone(), msg.clone()));
                }
            }
        }
    }
}

fn send_to_many(targets: &[OutboundTx], msg: Bytes) -> u64 {
    let mut dropped = 0u64;
    let m = Message::Binary(msg);
    for tx in targets {
        if tx.try_send(m.clone()).is_err() {
            dropped += 1;
        }
    }
    dropped
}

fn send_outgoing(outgoing: &[(OutboundTx, Message)]) -> u64 {
    let mut dropped = 0u64;
    for (tx, msg) in outgoing {
        if tx.try_send(msg.clone()).is_err() {
            dropped += 1;
        }
    }
    dropped
}

fn has_position_extension(data: &[u8]) -> bool {
    data.len() >= 20 && data[0] == 30 && data[17] == 0x4c && data[18] == 1
}

fn snapshot_position(previous: Option<&Bytes>, latest: &Bytes) -> Bytes {
    if latest.len() == 17 {
        if let Some(old) = previous.filter(|old| has_position_extension(old)) {
            let mut merged = BytesMut::with_capacity(old.len());
            merged.put_slice(latest);
            merged.put_slice(&old[17..]);
            return merged.freeze();
        }
    }
    latest.clone()
}

fn build_opcode12(pid: u32) -> Bytes {
    let mut b = BytesMut::with_capacity(5);
    b.put_u8(12);
    b.put_u16_le(pid as u16);
    b.put_u16_le(0);
    b.freeze()
}

fn is_valid_spfx_id(s: &str) -> bool {
    if s.is_empty() || s.len() > MAX_SPFX_BYTES {
        return false;
    }
    let mut count = 0usize;
    for part in s.split(';') {
        count += 1;
        if count > 2 || part.is_empty() || part.len() > 32 {
            return false;
        }
        if !part.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_') {
            return false;
        }
    }
    true
}

fn clamp_utf8_len(s: &str, max_bytes: usize) -> &[u8] {
    if s.len() <= max_bytes {
        return s.as_bytes();
    }
    let mut end = max_bytes;
    while end > 0 && !s.is_char_boundary(end) {
        end -= 1;
    }
    &s.as_bytes()[..end]
}

fn build_opcode46(pid: u32, delta_pid: u32, nick: &str, spfx: &str) -> Bytes {
    let nick_bytes = clamp_utf8_len(nick, MAX_SPFX_BYTES);
    let spfx_bytes = clamp_utf8_len(spfx, MAX_SPFX_BYTES);
    let mut b = BytesMut::with_capacity(11 + nick_bytes.len() + spfx_bytes.len());
    b.put_u8(46);
    b.put_u32_le(pid);
    b.put_u32_le(delta_pid);
    b.put_u8(nick_bytes.len() as u8);
    b.put_slice(nick_bytes);
    b.put_u8(spfx_bytes.len() as u8);
    b.put_slice(spfx_bytes);
    b.freeze()
}

fn build_opcode47(
    pid: u32,
    delta_pid: u32,
    cmd_type: u8,
    nick: &str,
    payload: &str,
) -> Bytes {
    let nick_bytes = clamp_utf8_len(nick, MAX_SPFX_BYTES);
    let max_payload = if (9..=13).contains(&cmd_type) || cmd_type == 15 {
        255
    } else {
        MAX_SPFX_BYTES
    };
    let payload_bytes = clamp_utf8_len(payload, max_payload);
    let mut b = BytesMut::with_capacity(12 + nick_bytes.len() + payload_bytes.len());
    b.put_u8(47);
    b.put_u32_le(pid);
    b.put_u32_le(delta_pid);
    b.put_u8(cmd_type);
    b.put_u8(nick_bytes.len() as u8);
    b.put_slice(nick_bytes);
    b.put_u8(payload_bytes.len() as u8);
    b.put_slice(payload_bytes);
    b.freeze()
}

fn write_rich_opcode16_record(b: &mut BytesMut, rec_pid: u16, client: &ClientRecord, down: u8, top: u8) {
    b.put_u16_le(rec_pid);
    b.put_u8(top);
    if (top & 1) != 0 {
        b.put_u8(down);
        if (down & 1) != 0 {
            let cid = if client.tab_id != 0 {
                client.tab_id
            } else {
                (client.pid & 0xFFFF) as u16
            };
            b.put_u16_le(cid);
        }
        if (down & 16) != 0 {
            let units: Vec<u16> = client.p_skin.encode_utf16().take(255).collect();
            b.put_u8(units.len() as u8);
            for u in units {
                b.put_u16_le(u);
            }
        }
    }
    if (top & 4) != 0 {
        b.put_u8(0); // explicit not-alive; opcode 30 establishes a fresh position
    }
    if (top & 8) != 0 {
        b.put_u8(client.quadrant.unwrap_or(u8::MAX));
    }
}

fn build_rich_opcode16(client: &ClientRecord, force_clear_pskin: bool) -> Option<Bytes> {
    build_rich_opcode16_flags(client, force_clear_pskin, false, false)
}

fn build_world_clear_opcode16(client: &ClientRecord) -> Bytes {
    build_rich_opcode16_flags(client, false, true, true).expect("explicit world-clear record")
}

fn build_rich_opcode16_flags(client: &ClientRecord, force_clear_pskin: bool, force_quadrant: bool, dead: bool) -> Option<Bytes> {
    let mut down = 0u8;
    if client.tab_id != 0 {
        down |= 1;
    }
    if !client.p_skin.is_empty() || force_clear_pskin {
        down |= 1 | 16;
    }
    let top = (if down != 0 { 1 } else { 0 })
        | (if dead { 4 } else { 0 })
        | (if force_quadrant || client.quadrant.is_some() { 8 } else { 0 });
    if top == 0 {
        return None;
    }
    let pid16 = (client.pid & 0xFFFF) as u16;
    let d16 = (client.delta_pid & 0xFFFF) as u16;
    let has_delta_alias = client.delta_pid != 0 && client.delta_pid <= u16::MAX as u32;
    let mut b = BytesMut::with_capacity(32);
    b.put_u8(16);
    write_rich_opcode16_record(&mut b, pid16, client, down, top);
    if has_delta_alias {
        write_rich_opcode16_record(&mut b, d16, client, down, top);
    }
    b.put_u16_le(0);
    Some(b.freeze())
}

fn parse_write9(data: &[u8]) -> Option<[String; 5]> {
    let mut offset = 1usize;
    let mut fields: [String; 5] = Default::default();
    for field in &mut fields {
        if offset >= data.len() {
            return None;
        }
        let unit_count = data[offset] as usize;
        offset += 1;
        let byte_len = unit_count.saturating_mul(2);
        if offset + byte_len > data.len() {
            return None;
        }
        *field = decode_utf16le_units(&data[offset..offset + byte_len])?;
        offset += byte_len;
    }
    if offset != data.len() { return None; }
    Some(fields)
}

// Length-prefixed fields use the full u8 count of UTF-16 code units. A
// zero terminator is only meaningful in the legacy zero-terminated layouts.
fn decode_utf16le_units(slice: &[u8]) -> Option<String> {
    if slice.len() % 2 != 0 { return None; }
    let units: Vec<u16> = slice.chunks_exact(2)
        .map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
    if units.contains(&0) { return None; }
    String::from_utf16(&units).ok()
}

fn decode_utf16le_tail(slice: &[u8]) -> Option<String> {
    // Older individual-field writers sometimes include one terminal zero.
    let text = if slice.ends_with(&[0, 0]) && slice.len() % 2 == 0 {
        &slice[..slice.len() - 2]
    } else { slice };
    decode_utf16le_units(text)
}

fn parse_opcode20(data: &[u8]) -> Option<[String; 4]> {
    if data.len() < 13 || (data.len() - 5) % 2 != 0 { return None; }
    let mut fields: [String; 4] = Default::default();
    let mut offset = 5;
    for field in &mut fields {
        let start = offset;
        while offset + 1 < data.len() && data[offset..offset + 2] != [0, 0] {
            offset += 2;
        }
        if offset + 1 >= data.len() { return None; }
        *field = decode_utf16le_units(&data[start..offset])?;
        offset += 2;
    }
    if offset != data.len() { return None; }
    Some(fields)
}

fn build_opcode20(pid: u32, fields: [&str; 4]) -> Option<Bytes> {
    let size = 5 + fields.iter().map(|s| 2 * (s.encode_utf16().count() + 1)).sum::<usize>();
    if size > MAX_MESSAGE_BYTES { return None; }
    let mut b = BytesMut::with_capacity(size);
    b.put_u8(20);
    b.put_u32_le(pid);
    for field in fields {
        for unit in field.encode_utf16() { b.put_u16_le(unit); }
        b.put_u16_le(0);
    }
    Some(b.freeze())
}

// Plain Delta positions and the existing versioned Multibox extension
// share the same prefix; validate the entire extension before caching it.
fn valid_position_packet(data: &[u8]) -> bool {
    if data.len() == 17 { return true; }
    if data.len() < 20 || data.len() > MAX_POS_BYTES || data[17] != 0x4c || data[18] != 1 || data[19] > 5 {
        return false;
    }
    let mut offset = 20;
    for _ in 0..data[19] {
        if offset + 14 > data.len() { return false; }
        let units = data[offset + 13] as usize;
        if units > 15 || offset + 14 + units * 2 > data.len() { return false; }
        // Legacy nickname writers may split a surrogate at the 15-unit boundary.
        // Leave nickname interpretation to the existing client codec.
        offset += 14 + units * 2;
    }
    offset == data.len()
}

#[cfg(test)]
pub async fn serve_loop(listener: TcpListener, state: Arc<RelayState>) {
    serve_until(listener, state, std::future::pending()).await;
}

// One supervisor owns every accepted connection, including negotiation and close.
pub async fn serve_until(
    listener: TcpListener,
    state: Arc<RelayState>,
    shutdown: impl std::future::Future<Output = ()>,
) {
    let (stop, _) = watch::channel(false);
    let mut tasks = JoinSet::new();
    tokio::pin!(shutdown);
    loop {
        tokio::select! {
            biased;
            _ = &mut shutdown => break,
            result = tasks.join_next(), if !tasks.is_empty() => {
                if let Some(Err(error)) = result {
                    state.record_termination(if error.is_cancelled() {
                        ConnectionEnd::Cancelled
                    } else {
                        ConnectionEnd::TaskError
                    });
                }
            }
            accepted = listener.accept(), if tasks.len() < MAX_CONNECTION_TASKS => {
                match accepted {
                    Ok((stream, peer_addr)) => {
                        let st = Arc::clone(&state);
                        let stop_rx = stop.subscribe();
                        tasks.spawn(async move {
                            let reason = handle_tcp_connection(stream, peer_addr, &st, stop_rx).await;
                            st.record_termination(reason);
                        });
                    }
                    Err(_) => tokio::time::sleep(Duration::from_millis(25)).await,
                }
            }
        }
    }

    // Close the listening socket before notifying and draining current owners.
    drop(listener);
    let _ = stop.send(true);
    let drain = async {
        while let Some(result) = tasks.join_next().await {
            if let Err(error) = result {
                state.record_termination(if error.is_cancelled() {
                    ConnectionEnd::Cancelled
                } else {
                    ConnectionEnd::TaskError
                });
            }
        }
    };
    if tokio::time::timeout(SHUTDOWN_TIMEOUT, drain).await.is_err() {
        tasks.abort_all();
        while let Some(result) = tasks.join_next().await {
            if let Err(error) = result {
                state.record_termination(if error.is_cancelled() {
                    ConnectionEnd::Cancelled
                } else {
                    ConnectionEnd::TaskError
                });
            }
        }
    }
}

async fn shutdown_requested(stop: &mut watch::Receiver<bool>) {
    let _ = stop.wait_for(|requested| *requested).await;
}

type ConnectionError = Box<dyn std::error::Error + Send + Sync>;

// Peek without consuming the request; a fragmented health request remains
// distinguishable from a WebSocket upgrade. The caller bounds negotiation.
async fn health_request_len(stream: &TcpStream) -> std::io::Result<Option<usize>> {
    let mut buf = [0u8; 4096];
    loop {
        let n = stream.peek(&mut buf).await?;
        if n == 0 {
            return Ok(None);
        }
        let head = &buf[..n];
        if !b"GET ".starts_with(head) && !head.starts_with(b"GET ") {
            return Ok(None);
        }
        if let Some(line_end) = head.windows(2).position(|w| w == b"\r\n") {
            let line = std::str::from_utf8(&head[..line_end]).unwrap_or("");
            let mut fields = line.split_ascii_whitespace();
            let method = fields.next();
            let path = fields.next().and_then(|target| target.split('?').next());
            if method != Some("GET")
                || !matches!(path, Some("/health" | "/team-ws/health"))
            {
                return Ok(None);
            }
            if let Some(end) = head.windows(4).position(|w| w == b"\r\n\r\n") {
                let headers = String::from_utf8_lossy(&head[line_end + 2..end + 2]);
                let is_ws = headers.lines().any(|line| {
                    line.split_once(':').is_some_and(|(key, value)| {
                        key.trim().eq_ignore_ascii_case("upgrade")
                            && value.split(',').any(|v| v.trim().eq_ignore_ascii_case("websocket"))
                    })
                });
                return Ok(if is_ws { None } else { Some(end + 4) });
            }
        }
        if n == buf.len() {
            return Ok(None);
        }
        // Peek does not consume partial bytes, so avoid a readiness busy-loop.
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
}

async fn accept_connection(
    mut stream: TcpStream,
    peer_addr: SocketAddr,
    state: &Arc<RelayState>,
    tx: &OutboundTx,
) -> Result<Option<(WebSocketStream<TcpStream>, ClientGuard)>, ConnectionError> {
    if let Some(header_len) = health_request_len(&stream).await? {
        // Consume the already-peeked HTTP header before closing the TCP stream.
        let mut header = vec![0; header_len];
        stream.read_exact(&mut header).await?;
        let body = state.health_json();
        let resp = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{}",
            body.len(),
            body
        );
        tokio::time::timeout(WRITE_TIMEOUT, stream.write_all(resp.as_bytes())).await??;
        let _ = tokio::time::timeout(CLOSE_TIMEOUT, stream.shutdown()).await;
        return Ok(None);
    }

    let mut registration = None;
    let mut ws_config = WebSocketConfig::default();
    ws_config.max_message_size = Some(voice::MAX_VOICE_WS_BYTES);
    ws_config.max_frame_size = Some(voice::MAX_VOICE_WS_BYTES);

    let ws_stream = tokio_tungstenite::accept_hdr_async_with_config(
        stream,
        |req: &Request, mut resp: Response| -> Result<Response, ErrorResponse> {
            let client_ip = extract_client_ip(req, peer_addr.ip(), state.trusted_proxy_ip);
            match state.try_register(client_ip, tx.clone()) {
                Ok(guard) => {
                    // Establish the cleanup owner before negotiation can yield or fail.
                    registration = Some(guard);
                    // Preserve existing browser/Delta subprotocol negotiation.
                    if let Some(proto_hdr) = req.headers().get("sec-websocket-protocol") {
                        if let Ok(proto_str) = proto_hdr.to_str() {
                            if let Some(first) =
                                proto_str.split(',').map(str::trim).find(|s| !s.is_empty())
                            {
                                if let Ok(val) = first.parse() {
                                    resp.headers_mut().insert("sec-websocket-protocol", val);
                                }
                            }
                        }
                    }
                    Ok(resp)
                }
                Err(status) => {
                    let mut err = ErrorResponse::new(Some("Connection limit reached".to_string()));
                    *err.status_mut() = status;
                    Err(err)
                }
            }
        },
        Some(ws_config),
    )
    .await?;

    let guard = registration.ok_or_else(|| std::io::Error::new(std::io::ErrorKind::Other, "missing registration"))?;
    Ok(Some((ws_stream, guard)))
}

async fn write_messages<S>(
    sink: &mut S,
    rx: &mut OutboundRx,
    deadline: Duration,
) -> ConnectionEnd
where
    S: futures_util::Sink<Message, Error = tokio_tungstenite::tungstenite::Error> + Unpin,
{
    while let Some(msg) = rx.recv().await {
        match tokio::time::timeout(deadline, sink.send(msg)).await {
            Ok(Ok(())) => {}
            Ok(Err(_)) => return ConnectionEnd::WriteError,
            Err(_) => return ConnectionEnd::WriteTimeout,
        }
    }
    ConnectionEnd::QueueClosed
}

async fn handle_tcp_connection(
    stream: TcpStream,
    peer_addr: SocketAddr,
    state: &Arc<RelayState>,
    mut stop: watch::Receiver<bool>,
) -> ConnectionEnd {
    let _ = stream.set_nodelay(true);
    let (tx, mut rx) = outbound::channel_with_metrics(
        SEND_QUEUE_CAP, MAX_SNAPSHOT_FRAMES, Arc::clone(&state.queue_metrics),
    );

    let (ws_stream, guard) = tokio::select! {
        biased;
        _ = shutdown_requested(&mut stop) => return ConnectionEnd::Shutdown,
        result = tokio::time::timeout(
            HANDSHAKE_TIMEOUT,
            accept_connection(stream, peer_addr, state, &tx),
        ) => match result {
            Ok(Ok(Some(registered))) => registered,
            Ok(Ok(None)) => return ConnectionEnd::Health,
            Ok(Err(_)) => return ConnectionEnd::HandshakeError,
            Err(_) => return ConnectionEnd::HandshakeTimeout,
        }
    };
    let pid = guard.pid;
    state.send_greeting(pid);

    let (mut ws_sink, mut ws_source) = ws_stream.split();

    // The writer is owned by this connection. Recovery wakes the supervisor
    // even if the writer is currently blocked in a bounded socket write.
    let (reason, drained) = {
        let reader = async {
            loop {
                match tokio::time::timeout(IDLE_TIMEOUT, ws_source.next()).await {
                    Ok(Some(Ok(msg))) => match msg {
                        Message::Binary(bytes) => state.handle_binary(pid, &bytes),
                        Message::Text(_) => {}
                        Message::Ping(payload) => {
                            let _ = tx.try_send(Message::Pong(payload));
                        }
                        Message::Pong(_) => {}
                        Message::Close(_) => return ConnectionEnd::PeerClose,
                        _ => {}
                    },
                    Ok(Some(Err(_))) => return ConnectionEnd::ReadError,
                    Ok(None) => return ConnectionEnd::PeerEof,
                    Err(_) => return ConnectionEnd::Idle,
                }
            }
        };
        let writer = write_messages(&mut ws_sink, &mut rx, WRITE_TIMEOUT);
        tokio::pin!(writer);
        let reason = tokio::select! {
            _ = shutdown_requested(&mut stop) => ConnectionEnd::Shutdown,
            _ = tx.wait_closed() => ConnectionEnd::QueueClosed,
            reason = reader => reason,
            reason = &mut writer => reason,
        };
        // Shutdown seals admission without discarding queued records. Continue
        // the SAME writer future so an in-flight send is not cancelled/replayed.
        // Forced delivery recovery remains a separate discard-and-close path.
        let drained = if reason == ConnectionEnd::Shutdown {
            tx.seal();
            matches!(tokio::time::timeout(SHUTDOWN_DRAIN_TIMEOUT, &mut writer).await,
                Ok(ConnectionEnd::QueueClosed))
        } else {
            true
        };
        (reason, drained)
    };
    tx.close();
    // A broken or timed-out write must not be retried on an uncertain stream.
    // Graceful paths flush close and allow a bounded peer acknowledgment.
    if drained && matches!(reason, ConnectionEnd::PeerClose | ConnectionEnd::Idle
        | ConnectionEnd::Shutdown)
    {
        let _ = tokio::time::timeout(CLOSE_TIMEOUT, async {
            if ws_sink.close().await.is_ok() && reason != ConnectionEnd::PeerClose {
                while let Some(Ok(msg)) = ws_source.next().await {
                    if msg.is_close() {
                        break;
                    }
                }
            }
        }).await;
    }
    drop(guard);
    reason
}

fn extract_client_ip(req: &Request, peer_ip: IpAddr, trusted_proxy: Option<IpAddr>) -> IpAddr {
    if !peer_ip.is_loopback() && trusted_proxy != Some(peer_ip) {
        return peer_ip;
    }
    if let Some(val) = req.headers().get("x-real-ip").and_then(|v| v.to_str().ok()) {
        if let Ok(ip) = val.trim().parse::<IpAddr>() {
            return ip;
        }
    }
    if let Some(val) = req
        .headers()
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
    {
        if let Some(last) = val.rsplit(',').next() {
            if let Ok(ip) = last.trim().parse::<IpAddr>() {
                return ip;
            }
        }
    }
    peer_ip
}

fn const_time_eq32(a: &[u8; 32], b: &[u8; 32]) -> bool {
    use subtle::ConstantTimeEq;
    bool::from(a.as_slice().ct_eq(b.as_slice()))
}

fn sha256_bytes(input: &[u8]) -> [u8; 32] {
    use sha2::{Digest, Sha256};
    Sha256::digest(input).into()
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio_tungstenite::connect_async;
    use tokio_tungstenite::tungstenite::client::IntoClientRequest;

    async fn spawn_test_server() -> (SocketAddr, Arc<RelayState>) {
        spawn_test_server_with_admin(None).await
    }

    async fn spawn_test_server_with_admin(admin_key: Option<&str>) -> (SocketAddr, Arc<RelayState>) {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let state = Arc::new(RelayState::with_admin_key(admin_key));
        let st = Arc::clone(&state);
        tokio::spawn(async move {
            serve_loop(listener, st).await;
        });
        (addr, state)
    }

    fn build_write9(server: &str, tag: &str) -> Vec<u8> {
        let mut out = vec![9u8];
        for s in [server, tag, "EU", "FFA", "party"] {
            let units: Vec<u16> = s.encode_utf16().collect();
            out.push(units.len() as u8);
            for u in units {
                out.extend_from_slice(&u.to_le_bytes());
            }
        }
        out
    }

    fn build_utf16z(s: &str, buf: &mut Vec<u8>) {
        for u in s.encode_utf16() {
            buf.extend_from_slice(&u.to_le_bytes());
        }
        buf.extend_from_slice(&0u16.to_le_bytes());
    }

    fn build_op20(spoof_pid: u32, nick: &str) -> Vec<u8> {
        let mut out = vec![20u8];
        out.extend_from_slice(&spoof_pid.to_le_bytes());
        build_utf16z(nick, &mut out);
        build_utf16z("", &mut out);
        build_utf16z("#ff0000", &mut out);
        build_utf16z("#00ff00", &mut out);
        out
    }

    fn build_op30(spoof_pid: u32, x: i32, y: i32, mass: u32) -> Vec<u8> {
        let mut out = vec![30u8];
        out.extend_from_slice(&spoof_pid.to_le_bytes());
        out.extend_from_slice(&x.to_le_bytes());
        out.extend_from_slice(&y.to_le_bytes());
        out.extend_from_slice(&mass.to_le_bytes());
        out
    }

    fn build_op100(spoof_pid: u32, target: u32, text: &str) -> Vec<u8> {
        let mut out = vec![100u8, 1u8];
        out.extend_from_slice(&spoof_pid.to_le_bytes());
        out.extend_from_slice(&target.to_le_bytes());
        for u in text.encode_utf16() {
            out.extend_from_slice(&u.to_le_bytes());
        }
        out.extend_from_slice(&0u16.to_le_bytes());
        out
    }

    async fn read_bin<S>(ws: &mut S) -> Vec<u8>
    where
        S: StreamExt<Item = Result<Message, tokio_tungstenite::tungstenite::Error>> + Unpin,
    {
        loop {
            let msg = tokio::time::timeout(Duration::from_secs(3), ws.next())
                .await
                .expect("timed out waiting for frame")
                .expect("stream closed")
                .expect("ws error");
            if let Message::Binary(b) = msg {
                return b.to_vec();
            }
        }
    }

    #[test]
    fn ingress_preserves_control_reserve() {
        let now = Instant::now();
        let mut rate = RateBucket::new(now);
        while rate.take(now, true) {}
        assert!(rate.take(now, false));
        while rate.take(now, false) {}
        assert!(!rate.take(now, false));
        assert!(rate.take(now + Duration::from_secs(1), true));
    }

    #[tokio::test]
    async fn greeting_subprotocol_and_health_endpoint() {
        let (addr, _state) = spawn_test_server().await;

        let mut req = format!("ws://{addr}/team-ws").into_client_request().unwrap();
        req.headers_mut()
            .insert("sec-websocket-protocol", "lm-proto-v1".parse().unwrap());

        let (mut ws, resp) = connect_async(req).await.unwrap();
        assert_eq!(
            resp.headers()
                .get("sec-websocket-protocol")
                .and_then(|v| v.to_str().ok()),
            Some("lm-proto-v1")
        );

        let f0 = read_bin(&mut ws).await;
        assert_eq!(f0.len(), 5);
        assert_eq!(f0[0], 0);
        let pid = u32::from_le_bytes([f0[1], f0[2], f0[3], f0[4]]);
        assert!(pid >= 1);

        let f1 = read_bin(&mut ws).await;
        assert_eq!(f1, vec![1]);

        ws.send(Message::Ping(Bytes::from_static(b"ping"))).await.unwrap();
        let pong = tokio::time::timeout(Duration::from_secs(3), ws.next())
            .await.unwrap().unwrap().unwrap();
        assert_eq!(pong, Message::Pong(Bytes::from_static(b"ping")));

        let mut tcp = TcpStream::connect(addr).await.unwrap();
        tcp.write_all(b"GET /he").await.unwrap();
        tcp.write_all(b"alth HTTP/1.1\r\nHost: localhost\r\n\r\n")
            .await
            .unwrap();
        let mut raw = Vec::new();
        tcp.read_to_end(&mut raw).await.unwrap();
        let txt = String::from_utf8_lossy(&raw);
        assert!(txt.contains("HTTP/1.1 200 OK"), "unexpected health: {txt}");
        assert!(txt.contains("\"connections\":1"), "unexpected body: {txt}");
        assert!(txt.contains("\"termination\":{"), "missing termination counters");
    }

    #[tokio::test]
    async fn room_isolation_spoof_rewrite_chat_wave_quadrant_and_leave() {
        let (addr, _state) = spawn_test_server().await;
        let url = format!("ws://{addr}/team-ws");

        let (mut a, _) = connect_async(&url).await.unwrap();
        let (mut b, _) = connect_async(&url).await.unwrap();
        let (mut c, _) = connect_async(&url).await.unwrap();

        let a_f0 = read_bin(&mut a).await;
        let a_pid = u32::from_le_bytes([a_f0[1], a_f0[2], a_f0[3], a_f0[4]]);
        assert_eq!(read_bin(&mut a).await, vec![1]);

        let b_f0 = read_bin(&mut b).await;
        let b_pid = u32::from_le_bytes([b_f0[1], b_f0[2], b_f0[3], b_f0[4]]);
        assert_eq!(read_bin(&mut b).await, vec![1]);

        let c_f0 = read_bin(&mut c).await;
        let c_pid = u32::from_le_bytes([c_f0[1], c_f0[2], c_f0[3], c_f0[4]]);
        assert_eq!(read_bin(&mut c).await, vec![1]);

        // A and B join room R1; C joins R2
        a.send(Message::Binary(build_write9("srv1", "TAG1").into()))
            .await
            .unwrap();
        b.send(Message::Binary(build_write9("srv1", "TAG1").into()))
            .await
            .unwrap();
        c.send(Message::Binary(build_write9("srv1", "TAG2").into()))
            .await
            .unwrap();

        tokio::time::sleep(Duration::from_millis(30)).await;

        // A sends meta (spoofing 99999), pos (spoofing 88888), chat (spoofing 77777), quadrant 2
        a.send(Message::Binary(build_op20(99_999, "Alice").into()))
            .await
            .unwrap();
        a.send(Message::Binary(build_op30(88_888, -120, 450, 2500).into()))
            .await
            .unwrap();
        a.send(Message::Binary(build_op100(77_777, 0, "hello team").into()))
            .await
            .unwrap();
        a.send(Message::Binary(vec![43u8, 2u8].into())).await.unwrap();

        // A must receive ONLY own op100 broadcast echo with rewritten PID
        let a_echo = read_bin(&mut a).await;
        assert_eq!(a_echo[0], 100);
        assert_eq!(
            u32::from_le_bytes([a_echo[2], a_echo[3], a_echo[4], a_echo[5]]),
            a_pid
        );

        // B must receive 20, 30, 100, and 16 (quadrant 2), all stamped with a_pid
        let b20 = read_bin(&mut b).await;
        assert_eq!(b20[0], 20);
        assert_eq!(u32::from_le_bytes([b20[1], b20[2], b20[3], b20[4]]), a_pid);

        let b30 = read_bin(&mut b).await;
        assert_eq!(b30[0], 30);
        assert_eq!(u32::from_le_bytes([b30[1], b30[2], b30[3], b30[4]]), a_pid);

        let b100 = read_bin(&mut b).await;
        assert_eq!(b100[0], 100);
        assert_eq!(
            u32::from_le_bytes([b100[2], b100[3], b100[4], b100[5]]),
            a_pid
        );

        let b16 = read_bin(&mut b).await;
        assert_eq!(b16[0], 16);
        assert_eq!(u16::from_le_bytes([b16[1], b16[2]]), a_pid as u16);
        assert_eq!(b16[3], 8);
        assert_eq!(b16[4], 2);

        // C in TAG2 must not receive anything
        let c_res = tokio::time::timeout(Duration::from_millis(80), c.next()).await;
        assert!(c_res.is_err(), "C in TAG2 leaked TAG1 traffic");

        // Targeted DM A -> B
        a.send(Message::Binary(build_op100(999, b_pid, "secret").into()))
            .await
            .unwrap();
        let a_dm = read_bin(&mut a).await;
        let b_dm = read_bin(&mut b).await;
        assert_eq!(a_dm[0], 100);
        assert_eq!(b_dm[0], 100);

        // A switching recipient must retire the old room's identities before
        // applying the new snapshot, even if its own UI cleared optimistically.
        c.send(Message::Binary(build_write9("srv1", "TAG1").into())).await.unwrap();
        assert_eq!(read_bin(&mut c).await[0], 20);
        assert_eq!(read_bin(&mut c).await[0], 30);
        assert_eq!(read_bin(&mut c).await[0], 16);
        c.send(Message::Binary(build_write9("srv1", "TAG2").into())).await.unwrap();
        let departed = read_bin(&mut c).await;
        assert_eq!(departed[0], 12);
        assert_eq!(u16::from_le_bytes([departed[1], departed[2]]), a_pid as u16);
        assert_eq!(u16::from_le_bytes([departed[3], departed[4]]), b_pid as u16);
        assert_eq!(&departed[5..], &[0, 0]);
        assert_eq!(read_bin(&mut a).await, build_opcode12(c_pid).to_vec());
        assert_eq!(read_bin(&mut b).await, build_opcode12(c_pid).to_vec());

        // A disconnects -> B receives opcode 12 leave
        drop(a);
        let b12 = read_bin(&mut b).await;
        assert_eq!(b12[0], 12);
        assert_eq!(u16::from_le_bytes([b12[1], b12[2]]), a_pid as u16);
    }

    #[tokio::test]
    async fn late_joiner_receives_delta_alias_quadrant_snapshot() {
        let unicode_tag = format!("{}\u{1f600}", "界".repeat(253));
        assert_eq!(unicode_tag.encode_utf16().count(), 255);
        assert_eq!(parse_write9(&build_write9("srv", &unicode_tag)).unwrap()[1], unicode_tag);
        let (addr, _state) = spawn_test_server().await;
        let url = format!("ws://{addr}/team-ws");

        let (mut a, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut a).await;
        let _ = read_bin(&mut a).await;
        a.send(Message::Binary(build_write9("srv", "TAG").into()))
            .await
            .unwrap();

        // A sends extra opcode 43 with delta_pid = 4321
        let mut op43 = vec![43u8, 3u8];
        op43.extend_from_slice(&4321u32.to_le_bytes());
        a.send(Message::Binary(op43.into())).await.unwrap();
        tokio::time::sleep(Duration::from_millis(25)).await;

        let (mut b, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut b).await;
        let _ = read_bin(&mut b).await;
        b.send(Message::Binary(build_write9("srv", "TAG").into()))
            .await
            .unwrap();

        let snap = read_bin(&mut b).await;
        assert_eq!(snap[0], 16);
        assert_eq!(snap.len(), 11);
        assert_eq!(u16::from_le_bytes([snap[5], snap[6]]), 4321u16);
        assert_eq!(snap[7], 8);
        assert_eq!(snap[8], 3);
    }

    #[tokio::test]
    async fn opcode4_refreshes_room_peer_snapshot_on_promotion() {
        let (addr, _state) = spawn_test_server().await;
        let url = format!("ws://{addr}/team-ws");

        let (mut a, _) = connect_async(&url).await.unwrap();
        let a_f0 = read_bin(&mut a).await;
        let a_pid = u32::from_le_bytes([a_f0[1], a_f0[2], a_f0[3], a_f0[4]]);
        assert_eq!(read_bin(&mut a).await, vec![1]);

        let (mut b, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut b).await;
        assert_eq!(read_bin(&mut b).await, vec![1]);

        a.send(Message::Binary(build_write9("srv", "PROMO").into()))
            .await
            .unwrap();
        b.send(Message::Binary(build_write9("srv", "PROMO").into()))
            .await
            .unwrap();
        tokio::time::sleep(Duration::from_millis(25)).await;

        a.send(Message::Binary(build_op20(99, "Alice").into()))
            .await
            .unwrap();
        a.send(Message::Binary(build_op30(99, 100, -200, 1500).into()))
            .await
            .unwrap();
        a.send(Message::Binary(vec![43u8, 2u8].into())).await.unwrap();

        // Drain initial frames on B (simulating extras-only client that dropped 20/30 before promotion)
        let _ = read_bin(&mut b).await; // 20
        let _ = read_bin(&mut b).await; // 30
        let _ = read_bin(&mut b).await; // 16

        // B sends opcode 4 on promotion -> must receive A's fresh 20, 30, 16 again
        b.send(Message::Binary(vec![4u8].into())).await.unwrap();
        let r20 = read_bin(&mut b).await;
        let r30 = read_bin(&mut b).await;
        let r16 = read_bin(&mut b).await;
        assert_eq!(r20[0], 20);
        assert_eq!(u32::from_le_bytes([r20[1], r20[2], r20[3], r20[4]]), a_pid);
        assert_eq!(r30[0], 30);
        assert_eq!(u32::from_le_bytes([r30[1], r30[2], r30[3], r30[4]]), a_pid);
        assert_eq!(r16[0], 16);
        assert_eq!(r16[4], 2);

        // A refresh between a base update and the next extended update must
        // retain the explicit empty unit list while using the newest base.
        let mut clear = build_op30(99, 100, -200, 1500);
        clear.extend_from_slice(&[0x4c, 1, 0]);
        a.send(Message::Binary(clear.into())).await.unwrap();
        assert_eq!(read_bin(&mut b).await.len(), 20);
        a.send(Message::Binary(build_op30(99, 900, -200, 1500).into()))
            .await.unwrap();
        assert_eq!(read_bin(&mut b).await.len(), 17);
        b.send(Message::Binary(vec![4u8].into())).await.unwrap();
        assert_eq!(read_bin(&mut b).await[0], 20);
        let fresh = read_bin(&mut b).await;
        assert_eq!(fresh.len(), 20);
        assert_eq!(i32::from_le_bytes(fresh[5..9].try_into().unwrap()), 900);
        assert_eq!(&fresh[17..], &[0x4c, 1, 0]);
        assert_eq!(read_bin(&mut b).await[0], 16);
    }

    #[tokio::test]
    async fn opcode44_rich_extras_and_246_ping_pong_work() {
        let (addr, _state) = spawn_test_server().await;
        let url = format!("ws://{addr}/team-ws");

        let (mut a, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut a).await;
        assert_eq!(read_bin(&mut a).await, vec![1]);

        let (mut b, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut b).await;
        assert_eq!(read_bin(&mut b).await, vec![1]);

        a.send(Message::Binary(build_write9("srv", "EXT").into()))
            .await
            .unwrap();
        b.send(Message::Binary(build_write9("srv", "EXT").into()))
            .await
            .unwrap();
        tokio::time::sleep(Duration::from_millis(25)).await;

        // Ping 246 -> Pong 247
        a.send(Message::Binary(vec![246u8, 0x78, 0x56, 0x34, 0x12].into()))
            .await
            .unwrap();
        let pong = read_bin(&mut a).await;
        assert_eq!(pong, vec![247u8, 0x78, 0x56, 0x34, 0x12]);

        // Send quadrant with deltaPid=4242 then clear obsolete alias with deltaPid=0
        a.send(Message::Binary(vec![43u8, 1u8, 0x92, 0x10, 0x00, 0x00].into()))
            .await
            .unwrap();
        let r16_alias = read_bin(&mut b).await;
        assert!(r16_alias.len() > 7, "expected delta alias record");

        a.send(Message::Binary(vec![43u8, 1u8, 0, 0, 0, 0].into()))
            .await
            .unwrap();
        let r16_cleared = read_bin(&mut b).await;
        assert_eq!(r16_cleared.len(), 7, "obsolete delta alias should be cleared when deltaPid=0");

        // Extras opcode 44: deltaPid=4242, tabId=77, accountId=998877 (REL-10 ignored), pSkin="%doge"
        let pskin: Vec<u16> = "%doge".encode_utf16().collect();
        let mut op44 = vec![44u8];
        op44.extend_from_slice(&4242u32.to_le_bytes());
        op44.extend_from_slice(&77u16.to_le_bytes());
        op44.extend_from_slice(&998_877u32.to_le_bytes());
        op44.push(pskin.len() as u8);
        for u in pskin {
            op44.extend_from_slice(&u.to_le_bytes());
        }
        a.send(Message::Binary(op44.into())).await.unwrap();

        let r16 = read_bin(&mut b).await;
        assert_eq!(r16[0], 16);
        assert_eq!(r16[3], 1 | 8); // top: extras (1) + quadrant (8)
        assert_eq!(r16[4], 1 | 16); // down = clientID | pSkin (REL-10: unauthenticated accountId omitted)
        assert_eq!(u16::from_le_bytes([r16[5], r16[6]]), 77);
        assert_eq!(r16[7], 5); // "%doge" UTF-16 len

        // REL-09: clearing native skin (len=0) explicitly emits down & 16 with len=0 so peers clear _lmGameSkin
        let mut op44_clear = vec![44u8];
        op44_clear.extend_from_slice(&4242u32.to_le_bytes());
        op44_clear.extend_from_slice(&77u16.to_le_bytes());
        op44_clear.extend_from_slice(&0u32.to_le_bytes());
        op44_clear.push(0u8);
        a.send(Message::Binary(op44_clear.into())).await.unwrap();

        let r16_clear_skin = read_bin(&mut b).await;
        assert_eq!(r16_clear_skin[0], 16);
        assert_eq!(r16_clear_skin[4], 1 | 16);
        assert_eq!(r16_clear_skin[7], 0, "cleared pSkin must transmit empty length 0 explicitly");
    }

    #[tokio::test]
    async fn opcode46_server_scoped_spfx_sync_clear_snapshot_and_isolation() {
        let (addr, _state) = spawn_test_server().await;
        let url = format!("ws://{addr}/team-ws");

        let (mut a, _) = connect_async(&url).await.unwrap();
        let a_f0 = read_bin(&mut a).await;
        let a_pid = u32::from_le_bytes([a_f0[1], a_f0[2], a_f0[3], a_f0[4]]);
        assert_eq!(read_bin(&mut a).await, vec![1]);

        let (mut b, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut b).await;
        assert_eq!(read_bin(&mut b).await, vec![1]);

        let (mut other_srv, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut other_srv).await;
        assert_eq!(read_bin(&mut other_srv).await, vec![1]);

        // A on (srv1, TAG1) with nick Alice; B on same server srv1 but different clan TAG2; other_srv on srv2
        a.send(Message::Binary(build_write9("srv1", "TAG1").into()))
            .await
            .unwrap();
        let mut op10 = vec![10u8];
        for u in "Alice".encode_utf16() {
            op10.extend_from_slice(&u.to_le_bytes());
        }
        a.send(Message::Binary(op10.into())).await.unwrap();
        b.send(Message::Binary(build_write9("srv1", "TAG2").into()))
            .await
            .unwrap();
        other_srv
            .send(Message::Binary(build_write9("srv2", "TAG1").into()))
            .await
            .unwrap();
        tokio::time::sleep(Duration::from_millis(30)).await;

        // Malformed opcode 46 (length mismatch / bad URL) is rejected without broadcast
        let mut bad_url = vec![46u8, 13u8];
        bad_url.extend_from_slice(b"https://x.com");
        a.send(Message::Binary(bad_url.into())).await.unwrap();
        a.send(Message::Binary(vec![46u8, 5u8, b'H', b'a', b't'].into()))
            .await
            .unwrap();

        // Valid opcode 46 ("Hat") reaches B across clan tags on srv1, NOT other_srv on srv2
        let mut spfx = vec![46u8, 3u8];
        spfx.extend_from_slice(b"Hat");
        a.send(Message::Binary(spfx.into())).await.unwrap();

        let b46 = read_bin(&mut b).await;
        assert_eq!(b46[0], 46);
        assert_eq!(u32::from_le_bytes([b46[1], b46[2], b46[3], b46[4]]), a_pid);
        let nlen = b46[9] as usize;
        assert_eq!(&b46[10..10 + nlen], b"Alice");
        let elen = b46[10 + nlen] as usize;
        assert_eq!(10 + nlen + 1 + elen, b46.len());
        assert_eq!(&b46[11 + nlen..], b"Hat");

        let os_res = tokio::time::timeout(Duration::from_millis(80), other_srv.next()).await;
        assert!(os_res.is_err(), "srv2 must not receive srv1 op46");

        // Late joiner C in a third clan TAG3 on srv1 gets active snapshot of A's spfx
        let (mut c, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut c).await;
        assert_eq!(read_bin(&mut c).await, vec![1]);
        c.send(Message::Binary(build_write9("srv1", "TAG3").into()))
            .await
            .unwrap();
        let c46 = read_bin(&mut c).await;
        assert_eq!(c46[0], 46);
        assert_eq!(u32::from_le_bytes([c46[1], c46[2], c46[3], c46[4]]), a_pid);

        // The switching recipient must explicitly retire old-server effects
        // that may have been queued before its local server-key change.
        c.send(Message::Binary(build_write9("srv2", "TAG3").into())).await.unwrap();
        let old_effect = read_bin(&mut c).await;
        assert_eq!(old_effect[0], 46);
        assert_eq!(u32::from_le_bytes(old_effect[1..5].try_into().unwrap()), a_pid);
        assert_eq!(old_effect[10 + old_effect[9] as usize], 0);

        // Stop [46, 0] still broadcasts clear to the original server.
        a.send(Message::Binary(vec![46u8, 0u8].into()))
            .await
            .unwrap();
        let b_clr = read_bin(&mut b).await;
        assert_eq!(b_clr[0], 46);
        let cnlen = b_clr[9] as usize;
        assert_eq!(b_clr[10 + cnlen], 0, "Stop must emit spfx_len = 0");
        drop(c);
    }

    #[tokio::test]
    async fn opcode47_room_scoped_command_dispatch_and_validation() {
        let (addr, _state) = spawn_test_server_with_admin(Some("test-admin-secret")).await;
        let url = format!("ws://{addr}/team-ws");

        let (mut a, _) = connect_async(&url).await.unwrap();
        let a_f0 = read_bin(&mut a).await;
        let a_pid = u32::from_le_bytes([a_f0[1], a_f0[2], a_f0[3], a_f0[4]]);
        assert_eq!(read_bin(&mut a).await, vec![1]);

        let (mut b, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut b).await;
        assert_eq!(read_bin(&mut b).await, vec![1]);

        let (mut other_tag, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut other_tag).await;
        assert_eq!(read_bin(&mut other_tag).await, vec![1]);

        // A and B in (srv1, TAG1); other_tag in (srv1, TAG2)
        a.send(Message::Binary(build_write9("srv1", "TAG1").into()))
            .await
            .unwrap();
        let mut op10 = vec![10u8];
        for u in "Leader".encode_utf16() {
            op10.extend_from_slice(&u.to_le_bytes());
        }
        a.send(Message::Binary(op10.into())).await.unwrap();
        b.send(Message::Binary(build_write9("srv1", "TAG1").into()))
            .await
            .unwrap();
        other_tag
            .send(Message::Binary(build_write9("srv1", "TAG2").into()))
            .await
            .unwrap();
        tokio::time::sleep(Duration::from_millis(30)).await;

        // Invalid cmd_type (0 or 17), an empty report 16, bad length, oversized tag (8 > 64B), control bytes, or unauthenticated/wrong-key cmd 6|7 are dropped
        a.send(Message::Binary(vec![47u8, 0u8, 0u8].into()))
            .await
            .unwrap();
        a.send(Message::Binary(vec![47u8, 16u8, 0u8].into()))
            .await
            .unwrap();
        a.send(Message::Binary(vec![47u8, 17u8, 0u8].into()))
            .await
            .unwrap();
        let mut oversized_tag = vec![47u8, 8u8, 65u8];
        oversized_tag.extend_from_slice(&[b'T'; 65]);
        a.send(Message::Binary(oversized_tag.into())).await.unwrap();
        a.send(Message::Binary(vec![47u8, 1u8, 2u8, b'a'].into()))
            .await
            .unwrap();
        a.send(Message::Binary(vec![47u8, 2u8, 2u8, b'a', 0x0a].into()))
            .await
            .unwrap();
        let mut unauth_adm = vec![47u8, 6u8, 9u8];
        unauth_adm.extend_from_slice(b"EU-London");
        b.send(Message::Binary(unauth_adm.into())).await.unwrap();
        let mut wrong_key_adm = vec![47u8, 7u8, 19u8];
        wrong_key_adm.extend_from_slice(b"RU-Russia\twrongkey");
        b.send(Message::Binary(wrong_key_adm.into())).await.unwrap();
        let a_unauth = tokio::time::timeout(Duration::from_millis(60), a.next()).await;
        assert!(a_unauth.is_err(), "unauthenticated/wrong-key cmd 6|7 must be rejected");

        // Regular peer command 1 (Hello) broadcasts clean nick without secret
        a.send(Message::Binary(vec![47u8, 1u8, 0u8].into())).await.unwrap();
        let b_hello = read_bin(&mut b).await;
        assert_eq!(b_hello[0], 47);
        assert_eq!(b_hello[9], 1);

        // Authorized admin command 6 ("EU-London\ttest-admin-secret") reaches B only and strips the admin secret
        let raw_cmd = b"EU-London\ttest-admin-secret";
        let mut cmd = vec![47u8, 6u8, raw_cmd.len() as u8];
        cmd.extend_from_slice(raw_cmd);
        a.send(Message::Binary(cmd.into())).await.unwrap();

        let b47 = read_bin(&mut b).await;
        assert_eq!(b47[0], 47);
        assert_eq!(u32::from_le_bytes([b47[1], b47[2], b47[3], b47[4]]), a_pid);
        assert_eq!(b47[9], 6);
        let nlen = b47[10] as usize;
        assert_eq!(&b47[11..11 + nlen], b"Leader");
        let plen = b47[11 + nlen] as usize;
        assert_eq!(11 + nlen + 1 + plen, b47.len());
        assert_eq!(&b47[12 + nlen..], b"EU-London");

        let a_res = tokio::time::timeout(Duration::from_millis(60), a.next()).await;
        assert!(a_res.is_err(), "sender A must not receive its own op47");
        let ot_res = tokio::time::timeout(Duration::from_millis(60), other_tag.next()).await;
        assert!(ot_res.is_err(), "TAG2 must not receive TAG1 op47");

        // Structured invitation commands 8..=12 (tag <=64B, url/yut/discord/srv <=255B) broadcast in-room without admin key
        let invite_url = format!("https://example.com/{}", "a".repeat(80));
        let mut inv9 = vec![47u8, 9u8, invite_url.len() as u8];
        inv9.extend_from_slice(invite_url.as_bytes());
        a.send(Message::Binary(inv9.into())).await.unwrap();
        let b_inv9 = read_bin(&mut b).await;
        assert_eq!(b_inv9[0], 47);
        assert_eq!(b_inv9[9], 9);
        let inlen = b_inv9[10] as usize;
        let iplen = b_inv9[11 + inlen] as usize;
        assert_eq!(&b_inv9[12 + inlen..12 + inlen + iplen], invite_url.as_bytes());

        // Structured media commands 13..=14 (img <=255B, yt <=64B) broadcast in-room without truncation
        let media_img = format!("https://i.imgur.com/{}.png", "a".repeat(120));
        let mut med13 = vec![47u8, 13u8, media_img.len() as u8];
        med13.extend_from_slice(media_img.as_bytes());
        a.send(Message::Binary(med13.into())).await.unwrap();
        let b_med13 = read_bin(&mut b).await;
        assert_eq!(b_med13[0], 47);
        assert_eq!(b_med13[9], 13);
        let mnlen = b_med13[10] as usize;
        let mplen = b_med13[11 + mnlen] as usize;
        assert_eq!(&b_med13[12 + mnlen..12 + mnlen + mplen], media_img.as_bytes());

        let mut med14 = vec![47u8, 14u8, 11u8];
        med14.extend_from_slice(b"dQw4w9WgXcQ");
        a.send(Message::Binary(med14.into())).await.unwrap();
        let b_med14 = read_bin(&mut b).await;
        assert_eq!(b_med14[0], 47);
        assert_eq!(b_med14[9], 14);
        let mn14 = b_med14[10] as usize;
        let mp14 = b_med14[11 + mn14] as usize;
        assert_eq!(&b_med14[12 + mn14..12 + mn14 + mp14], b"dQw4w9WgXcQ");

        let mut inv8 = vec![47u8, 8u8, 4u8];
        inv8.extend_from_slice(b"ALLY");
        a.send(Message::Binary(inv8.into())).await.unwrap();
        let b_inv8 = read_bin(&mut b).await;
        assert_eq!(b_inv8[0], 47);
        assert_eq!(b_inv8[9], 8);

        // Minimap drawing 15 (<=255B ASCII) broadcast in-room without truncation
        let drawing = format!("B{}", "A".repeat(4 + 24 * 6));
        let mut draw15 = vec![47u8, 15u8, drawing.len() as u8];
        draw15.extend_from_slice(drawing.as_bytes());
        a.send(Message::Binary(draw15.into())).await.unwrap();
        let b_draw15 = read_bin(&mut b).await;
        assert_eq!(b_draw15[0], 47);
        assert_eq!(b_draw15[9], 15);
        let dn15 = b_draw15[10] as usize;
        let dp15 = b_draw15[11 + dn15] as usize;
        assert_eq!(&b_draw15[12 + dn15..12 + dn15 + dp15], drawing.as_bytes());
    }

    #[tokio::test]
    async fn opcode47_clan_report_room_and_rate_bounds() {
        let (addr, _state) = spawn_test_server().await;
        let url = format!("ws://{addr}/team-ws");
        let (mut a, _) = connect_async(&url).await.unwrap();
        let a_f0 = read_bin(&mut a).await;
        let a_pid = u32::from_le_bytes([a_f0[1], a_f0[2], a_f0[3], a_f0[4]]);
        assert_eq!(read_bin(&mut a).await, vec![1]);
        let (mut b, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut b).await;
        assert_eq!(read_bin(&mut b).await, vec![1]);
        let (mut c, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut c).await;
        assert_eq!(read_bin(&mut c).await, vec![1]);
        let report = b"c1.0123abcd.0123456789abcdef.1.1.7.ab.0.0";
        let mut r16 = vec![47u8, 16u8, report.len() as u8];
        r16.extend_from_slice(report);

        // A and B in (srv1, TAG1): A's report reaches B with A's relay PID, not A itself
        a.send(Message::Binary(build_write9("srv1", "TAG1").into())).await.unwrap();
        b.send(Message::Binary(build_write9("srv1", "TAG1").into())).await.unwrap();
        // C in a room without a clan tag: its reports are dropped
        c.send(Message::Binary(build_write9("srv1", "").into())).await.unwrap();
        tokio::time::sleep(Duration::from_millis(30)).await;
        a.send(Message::Binary(r16.clone().into())).await.unwrap();
        let got = read_bin(&mut b).await;
        assert_eq!(got[0], 47);
        assert_eq!(u32::from_le_bytes([got[1], got[2], got[3], got[4]]), a_pid);
        assert_eq!(got[9], 16);
        let nlen = got[10] as usize;
        let plen = got[11 + nlen] as usize;
        assert_eq!(&got[12 + nlen..12 + nlen + plen], &report[..]);
        assert!(tokio::time::timeout(Duration::from_millis(60), a.next()).await.is_err(), "no echo of a report");

        // A second report sooner than CLAN_REPORT_MIN_GAP is dropped, a later one passes
        a.send(Message::Binary(r16.clone().into())).await.unwrap();
        assert!(tokio::time::timeout(Duration::from_millis(100), b.next()).await.is_err(), "a report burst must be dropped");
        tokio::time::sleep(CLAN_REPORT_MIN_GAP).await;
        a.send(Message::Binary(r16.clone().into())).await.unwrap();
        assert_eq!(read_bin(&mut b).await[9], 16);

        // Oversized (65 bytes) and tagless-room reports are dropped
        let mut big = vec![47u8, 16u8, 65u8];
        big.extend_from_slice(&[b'c'; 65]);
        tokio::time::sleep(CLAN_REPORT_MIN_GAP).await;
        a.send(Message::Binary(big.into())).await.unwrap();
        c.send(Message::Binary(r16.into())).await.unwrap();
        assert!(tokio::time::timeout(Duration::from_millis(100), b.next()).await.is_err(), "oversized or tagless reports must be dropped");
    }

    /// The next op 47 cmd 17 frame a socket receives within `ms`, its (sender PID, payload); other frames
    /// (rosters, positions) are skipped.
    async fn next_music_fx<S>(ws: &mut S, ms: u64) -> Option<(u32, Vec<u8>)>
    where
        S: StreamExt<Item = Result<Message, tokio_tungstenite::tungstenite::Error>> + Unpin,
    {
        let until = tokio::time::Instant::now() + Duration::from_millis(ms);
        loop {
            let left = until.checked_duration_since(tokio::time::Instant::now())?;
            let msg = tokio::time::timeout(left, ws.next()).await.ok()??.ok()?;
            if let Message::Binary(b) = msg {
                if b.len() > 11 && b[0] == 47 && b[9] == 17 {
                    let nlen = b[10] as usize;
                    let plen = b[11 + nlen] as usize;
                    let pid = u32::from_le_bytes([b[1], b[2], b[3], b[4]]);
                    return Some((pid, b[12 + nlen..12 + nlen + plen].to_vec()));
                }
            }
        }
    }

    fn music_fx_cmd(payload: &[u8]) -> Vec<u8> {
        let mut v = vec![47u8, 17u8, payload.len() as u8];
        v.extend_from_slice(payload);
        v
    }

    #[tokio::test]
    async fn opcode47_music_fx_gap_stop_and_room_sender_cap() {
        let (addr, _state) = spawn_test_server().await;
        let url = format!("ws://{addr}/team-ws");
        let sample: &[u8] = b"11Sff4fd8b3000000000000000000000";
        let (mut a, _) = connect_async(&url).await.unwrap();
        let a_f0 = read_bin(&mut a).await;
        let a_pid = u32::from_le_bytes([a_f0[1], a_f0[2], a_f0[3], a_f0[4]]);
        let (mut b, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut b).await;
        let (mut c, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut c).await;
        a.send(Message::Binary(build_write9("srv1", "TAG1").into())).await.unwrap();
        b.send(Message::Binary(build_write9("srv1", "TAG1").into())).await.unwrap();
        tokio::time::sleep(Duration::from_millis(30)).await;

        // A's sample reaches B with A's relay PID, unchanged, and is not echoed to A
        a.send(Message::Binary(music_fx_cmd(sample).into())).await.unwrap();
        assert_eq!(next_music_fx(&mut b, 1000).await, Some((a_pid, sample.to_vec())));
        assert!(next_music_fx(&mut a, 60).await.is_none(), "no echo of a sample");
        // a second sample sooner than MUSIC_FX_MIN_GAP is dropped, a later one passes
        a.send(Message::Binary(music_fx_cmd(sample).into())).await.unwrap();
        assert!(next_music_fx(&mut b, 100).await.is_none(), "a sample burst must be dropped");
        tokio::time::sleep(MUSIC_FX_MIN_GAP).await;
        a.send(Message::Binary(music_fx_cmd(sample).into())).await.unwrap();
        assert!(next_music_fx(&mut b, 1000).await.is_some());
        // a space, a control character, an empty or a 65-byte payload is dropped
        for bad in [&b"11S ff4fd8"[..], &b"11S\x01ff4fd8"[..], &b""[..], &[b'a'; 65][..]] {
            tokio::time::sleep(MUSIC_FX_MIN_GAP).await;
            a.send(Message::Binary(music_fx_cmd(bad).into())).await.unwrap();
        }
        assert!(next_music_fx(&mut b, 100).await.is_none(), "malformed samples must be dropped");
        // the stop passes once after an accepted sample, not again; C, not joined, sends nothing
        a.send(Message::Binary(music_fx_cmd(MUSIC_FX_STOP).into())).await.unwrap();
        assert_eq!(next_music_fx(&mut b, 1000).await, Some((a_pid, MUSIC_FX_STOP.to_vec())));
        a.send(Message::Binary(music_fx_cmd(MUSIC_FX_STOP).into())).await.unwrap();
        c.send(Message::Binary(music_fx_cmd(sample).into())).await.unwrap();
        assert!(next_music_fx(&mut b, 100).await.is_none(), "a second stop or an unjoined sender must be dropped");

        // room (srv2, TAG2): MUSIC_FX_ROOM_SENDERS senders pass, one more is dropped until one stops
        let (mut r, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut r).await;
        r.send(Message::Binary(build_write9("srv2", "TAG2").into())).await.unwrap();
        let mut senders = Vec::new();
        for _ in 0..=MUSIC_FX_ROOM_SENDERS {
            let (mut s, _) = connect_async(&url).await.unwrap();
            let f0 = read_bin(&mut s).await;
            let pid = u32::from_le_bytes([f0[1], f0[2], f0[3], f0[4]]);
            s.send(Message::Binary(build_write9("srv2", "TAG2").into())).await.unwrap();
            senders.push((pid, s));
        }
        tokio::time::sleep(Duration::from_millis(30)).await;
        for (pid, s) in senders.iter_mut().take(MUSIC_FX_ROOM_SENDERS) {
            s.send(Message::Binary(music_fx_cmd(sample).into())).await.unwrap();
            assert_eq!(next_music_fx(&mut r, 1000).await.map(|x| x.0), Some(*pid));
        }
        let (extra_pid, extra) = senders.last_mut().map(|(p, s)| (*p, s)).unwrap();
        extra.send(Message::Binary(music_fx_cmd(sample).into())).await.unwrap();
        assert!(next_music_fx(&mut r, 100).await.is_none(), "a sender past the room cap must be dropped");
        let first = senders[0].0;
        senders[0].1.send(Message::Binary(music_fx_cmd(MUSIC_FX_STOP).into())).await.unwrap();
        assert_eq!(next_music_fx(&mut r, 1000).await.map(|x| x.0), Some(first));
        let extra = &mut senders.last_mut().unwrap().1;
        extra.send(Message::Binary(music_fx_cmd(sample).into())).await.unwrap();
        assert_eq!(next_music_fx(&mut r, 1000).await.map(|x| x.0), Some(extra_pid));
    }

    #[tokio::test]
    async fn per_ip_cap_enforced_cleanly() {
        let (addr, state) = spawn_test_server().await;
        let url = format!("ws://{addr}/team-ws");
        let mut conns = Vec::new();
        for _ in 0..MAX_PER_IP {
            let (ws, _) = connect_async(&url).await.unwrap();
            conns.push(ws);
        }
        let extra = connect_async(&url).await;
        assert!(extra.is_err(), "17th same-IP connection should be rejected");
        assert!(state.health().rejected_per_ip >= 1);

        // A normally closed connection releases its admission slot.
        let mut closed = conns.pop().unwrap();
        closed.close(None).await.unwrap();
        tokio::time::timeout(Duration::from_secs(3), async {
            while state.health().connections != MAX_PER_IP - 1 {
                tokio::task::yield_now().await;
            }
        }).await.unwrap();
        let (replacement, _) = connect_async(&url).await.unwrap();
        conns.push(replacement);
        assert_eq!(state.health().connections, MAX_PER_IP);
        drop(conns);
        tokio::time::timeout(Duration::from_secs(3), async {
            while state.health().connections != 0 {
                tokio::task::yield_now().await;
            }
        }).await.unwrap();
        let g = state.inner.lock().unwrap();
        assert!(g.clients.is_empty() && g.per_ip.is_empty());
    }

    #[tokio::test]
    async fn writer_returns_on_error_or_deadline() {
        use tokio_tungstenite::tungstenite::Error;

        let (tx, mut rx) = outbound::channel(1, 1);
        tx.try_send(Message::Binary(Bytes::from_static(&[1]))).unwrap();
        let mut stalled = Box::pin(futures_util::sink::unfold((), |(), _msg: Message| {
            std::future::pending::<Result<(), Error>>()
        }));
        assert_eq!(
            write_messages(&mut stalled, &mut rx, Duration::from_millis(20)).await,
            ConnectionEnd::WriteTimeout
        );

        tx.try_send(Message::Binary(Bytes::from_static(&[1]))).unwrap();
        let mut broken = Box::pin(futures_util::sink::unfold((), |(), _msg: Message| async {
            Err::<(), Error>(Error::ConnectionClosed)
        }));
        assert_eq!(
            write_messages(&mut broken, &mut rx, Duration::from_secs(1)).await,
            ConnectionEnd::WriteError
        );
    }

    #[tokio::test]
    async fn registration_owner_releases_indexes_on_cancel() {
        let state = Arc::new(RelayState::with_admin_key(None));
        let st = Arc::clone(&state);
        let (ready_tx, ready_rx) = tokio::sync::oneshot::channel();
        let task = tokio::spawn(async move {
            let (tx, _rx) = outbound::channel(SEND_QUEUE_CAP, MAX_SNAPSHOT_FRAMES);
            let guard = st.try_register("127.0.0.1".parse().unwrap(), tx).unwrap();
            st.handle_binary(guard.pid, &build_write9("srv", "cancel"));
            ready_tx.send(()).unwrap();
            std::future::pending::<()>().await;
            drop(guard);
        });
        tokio::time::timeout(Duration::from_secs(3), ready_rx).await.unwrap().unwrap();
        assert_eq!(state.health().connections, 1);
        assert_eq!(state.health().rooms, 1);
        task.abort();
        assert!(task.await.unwrap_err().is_cancelled());
        let g = state.inner.lock().unwrap();
        assert_eq!(g.active_connections, 0);
        assert!(g.clients.is_empty() && g.per_ip.is_empty());
        assert!(g.rooms.is_empty() && g.servers.is_empty());
    }

    #[tokio::test]
    async fn graceful_shutdown_releases_connections_and_indexes() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let state = Arc::new(RelayState::with_admin_key(None));
        let st = Arc::clone(&state);
        let (stop_tx, stop_rx) = tokio::sync::oneshot::channel();
        let server = tokio::spawn(serve_until(listener, st, async {
            let _ = stop_rx.await;
        }));

        let (mut ws, _) = connect_async(format!("ws://{addr}/team-ws")).await.unwrap();
        assert_eq!(read_bin(&mut ws).await[0], 0);
        assert_eq!(read_bin(&mut ws).await, vec![1]);
        ws.send(Message::Binary(build_write9("srv", "shutdown").into()))
            .await.unwrap();
        ws.send(Message::Binary(vec![246, 1, 0, 0, 0].into())).await.unwrap();
        assert_eq!(read_bin(&mut ws).await, vec![247, 1, 0, 0, 0]);
        assert_eq!(state.health().rooms, 1);

        stop_tx.send(()).unwrap();
        let close = tokio::time::timeout(Duration::from_secs(3), ws.next())
            .await.unwrap().unwrap().unwrap();
        assert!(close.is_close());
        // Flush the protocol's automatic close response.
        let _ = ws.flush().await;
        tokio::time::timeout(SHUTDOWN_TIMEOUT + Duration::from_secs(1), server)
            .await.unwrap().unwrap();

        {
            let g = state.inner.lock().unwrap();
            assert_eq!(g.active_connections, 0);
            assert!(g.clients.is_empty() && g.per_ip.is_empty());
            assert!(g.rooms.is_empty() && g.servers.is_empty());
            assert_eq!(g.termination_counts[ConnectionEnd::Shutdown as usize], 1);
        }
        drop(ws);

        // A restarted relay accepts a fresh connection and emits the same
        // greeting. On Unix verify reuse of the same listening address.
        let listener = if cfg!(unix) {
            TcpListener::bind(addr).await.unwrap()
        } else {
            TcpListener::bind("127.0.0.1:0").await.unwrap()
        };
        let addr = listener.local_addr().unwrap();
        let restarted = Arc::new(RelayState::with_admin_key(None));
        let st = Arc::clone(&restarted);
        let (stop_tx, stop_rx) = tokio::sync::oneshot::channel();
        let server = tokio::spawn(serve_until(listener, st, async {
            let _ = stop_rx.await;
        }));
        let (mut ws, _) = connect_async(format!("ws://{addr}/team-ws")).await.unwrap();
        assert_eq!(read_bin(&mut ws).await[0], 0);
        assert_eq!(read_bin(&mut ws).await, vec![1]);
        ws.send(Message::Binary(build_write9("srv", "shutdown").into()))
            .await.unwrap();
        ws.send(Message::Binary(vec![246, 2, 0, 0, 0].into())).await.unwrap();
        assert_eq!(read_bin(&mut ws).await, vec![247, 2, 0, 0, 0]);
        assert_eq!(restarted.health().connections, 1);
        assert_eq!(restarted.health().rooms, 1);
        drop(ws);
        stop_tx.send(()).unwrap();
        tokio::time::timeout(SHUTDOWN_TIMEOUT + Duration::from_secs(1), server)
            .await.unwrap().unwrap();
        assert_eq!(restarted.health().connections, 0);
        assert_eq!(restarted.health().rooms, 0);
    }

    #[tokio::test]
    async fn issue187_spawn_before_after_connect_spectator_and_room_switch_sync() {
        let (addr, _state) = spawn_test_server().await;
        let url = format!("ws://{addr}/team-ws");

        // Player A and Spectator B connect BEFORE A spawns
        let (mut player, _) = connect_async(&url).await.unwrap();
        let p_f0 = read_bin(&mut player).await;
        let p_pid = u32::from_le_bytes([p_f0[1], p_f0[2], p_f0[3], p_f0[4]]);
        assert_eq!(read_bin(&mut player).await, vec![1]);

        let (mut spec, _) = connect_async(&url).await.unwrap();
        let s_f0 = read_bin(&mut spec).await;
        let s_pid = u32::from_le_bytes([s_f0[1], s_f0[2], s_f0[3], s_f0[4]]);
        assert_ne!(p_pid, s_pid);
        assert_eq!(read_bin(&mut spec).await, vec![1]);

        player
            .send(Message::Binary(build_write9("srv187", "TAG").into()))
            .await
            .unwrap();
        spec.send(Message::Binary(build_write9("srv187", "TAG").into()))
            .await
            .unwrap();
        spec.send(Message::Binary(vec![3u8].into())).await.unwrap();
        tokio::time::sleep(Duration::from_millis(25)).await;

        // Player spawns AFTER connecting -> sends opcode 1 and must receive opcode [1] ack requesting op 20
        player.send(Message::Binary(vec![1u8].into())).await.unwrap();
        let ack = read_bin(&mut player).await;
        assert_eq!(ack, vec![1u8], "relay must answer incoming spawn opcode 1 with [1] metadata request");

        // Player sends op 20 then op 30 -> Spectator immediately receives 20 then 30 stamped with p_pid
        player
            .send(Message::Binary(build_op20(0, "Hero").into()))
            .await
            .unwrap();
        player
            .send(Message::Binary(build_op30(0, 1200, -800, 60).into()))
            .await
            .unwrap();

        let s20 = read_bin(&mut spec).await;
        assert_eq!(s20[0], 20);
        assert_eq!(u32::from_le_bytes([s20[1], s20[2], s20[3], s20[4]]), p_pid);
        let s30 = read_bin(&mut spec).await;
        assert_eq!(s30[0], 30);
        assert_eq!(u32::from_le_bytes([s30[1], s30[2], s30[3], s30[4]]), p_pid);
        assert_eq!(u32::from_le_bytes([s30[13], s30[14], s30[15], s30[16]]), 60);

        // An individual metadata update must also refresh the serialized snapshot.
        let mut skin_update = vec![12u8];
        for unit in "https://example.invalid/skin.png".encode_utf16() {
            skin_update.extend_from_slice(&unit.to_le_bytes());
        }
        player.send(Message::Binary(skin_update.into())).await.unwrap();
        let refreshed = read_bin(&mut spec).await;
        assert_eq!(parse_opcode20(&refreshed).unwrap()[1], "https://example.invalid/skin.png");

        // Late spectator C joins AFTER A already spawned -> receives snapshot (op 20 + alive op 30) and never spawns itself
        let (mut late, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut late).await;
        assert_eq!(read_bin(&mut late).await, vec![1]);
        late.send(Message::Binary(build_write9("srv187", "TAG").into()))
            .await
            .unwrap();
        late.send(Message::Binary(vec![3u8].into())).await.unwrap();
        let l20 = read_bin(&mut late).await;
        assert_eq!(l20[0], 20);
        assert_eq!(u32::from_le_bytes([l20[1], l20[2], l20[3], l20[4]]), p_pid);
        assert_eq!(parse_opcode20(&l20).unwrap()[1], "https://example.invalid/skin.png");
        let l30 = read_bin(&mut late).await;
        assert_eq!(l30[0], 30);
        assert_eq!(u32::from_le_bytes([l30[13], l30[14], l30[15], l30[16]]), 60);

        // Same-nick second player gets an independent PID in the same room
        let (mut dupe, _) = connect_async(&url).await.unwrap();
        let d_f0 = read_bin(&mut dupe).await;
        let d_pid = u32::from_le_bytes([d_f0[1], d_f0[2], d_f0[3], d_f0[4]]);
        assert_ne!(d_pid, p_pid);
        assert_eq!(read_bin(&mut dupe).await, vec![1]);
        dupe.send(Message::Binary(build_write9("srv187", "TAG").into()))
            .await
            .unwrap();
        let _ = read_bin(&mut dupe).await; // p's 20
        let _ = read_bin(&mut dupe).await; // p's 30
        dupe.send(Message::Binary(vec![1u8].into())).await.unwrap();
        assert_eq!(read_bin(&mut dupe).await, vec![1u8]);
        dupe.send(Message::Binary(build_op20(0, "Hero").into()))
            .await
            .unwrap();
        let s_d20 = read_bin(&mut spec).await;
        assert_eq!(s_d20[0], 20);
        assert_eq!(u32::from_le_bytes([s_d20[1], s_d20[2], s_d20[3], s_d20[4]]), d_pid);
        let p_d20 = read_bin(&mut player).await;
        assert_eq!(p_d20[0], 20);

        // Player dies (op 2) then respawns (op 1) -> late joiner sees cleared pos while dead; respawn triggers fresh [1] ack
        player.send(Message::Binary(vec![2u8].into())).await.unwrap();
        let cleared = read_bin(&mut spec).await;
        assert_eq!(cleared[0], 16);
        assert_eq!(u16::from_le_bytes([cleared[1], cleared[2]]), p_pid as u16);
        assert_eq!(&cleared[3..], &[12, 0, 255, 0, 0]); // dead, orientation invalid
        let (mut mid_spec, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut mid_spec).await;
        assert_eq!(read_bin(&mut mid_spec).await, vec![1]);
        mid_spec
            .send(Message::Binary(build_write9("srv187", "TAG").into()))
            .await
            .unwrap();
        let m20_1 = read_bin(&mut mid_spec).await;
        assert_eq!(m20_1[0], 20);
        let m20_2 = read_bin(&mut mid_spec).await;
        assert_eq!(m20_2[0], 20);
        let m_no_pos = tokio::time::timeout(Duration::from_millis(60), mid_spec.next()).await;
        assert!(m_no_pos.is_err(), "dead player must not emit cached alive position to late joiner");

        player.send(Message::Binary(vec![1u8].into())).await.unwrap();
        assert_eq!(read_bin(&mut player).await, vec![1u8]);
    }

    #[test]
    fn sampled_timing_is_recorded_on_early_returns() {
        let state = Arc::new(RelayState::with_admin_key(None));
        let (tx, _rx) = outbound::channel_with_metrics(SEND_QUEUE_CAP, MAX_SNAPSHOT_FRAMES, Arc::clone(&state.queue_metrics));
        let guard = state.try_register("127.0.0.1".parse().unwrap(), tx).unwrap();
        // Exercise both the normal handler and its existing rate-rejection return.
        // No real sockets or external service are involved.
        for _ in 0..(usize::from(TIMING_SAMPLE_EVERY) * 2) {
            state.handle_binary(guard.pid, &[1]);
        }
        let h = state.health();
        assert_eq!(h.processing.count, 2);
        assert_eq!(h.processing.count, h.lock_wait.count);
        assert_eq!(h.processing.count, h.lock_hold.count);
        assert!(h.processing.total_ns >= h.processing.max_ns);
        assert!(h.lock_wait.total_ns >= h.lock_wait.max_ns);
        assert!(h.lock_hold.total_ns >= h.lock_hold.max_ns);
        assert!(state.health_json().contains("\"timing_sample_every\":64"));
    }

    #[test]
    fn moderation_digest_known_answer() {
        let expected = [
            0xba, 0x78, 0x16, 0xbf, 0x8f, 0x01, 0xcf, 0xea,
            0x41, 0x41, 0x40, 0xde, 0x5d, 0xae, 0x22, 0x23,
            0xb0, 0x03, 0x61, 0xa3, 0x96, 0x17, 0x7a, 0x9c,
            0xb4, 0x10, 0xff, 0x61, 0xf2, 0x00, 0x15, 0xad,
        ];
        assert!(const_time_eq32(&sha256_bytes(b"abc"), &expected));
        assert!(!const_time_eq32(&sha256_bytes(b"abcd"), &expected));
    }

    fn build_voice_join(mode: u8, relay_only: bool, pass: &str) -> Vec<u8> {
        let mut out = vec![48u8, 1u8, mode, if relay_only { 1 } else { 0 }, pass.len() as u8];
        out.extend_from_slice(pass.as_bytes());
        out
    }

    fn build_voice_signal(epoch: &str, peer: &str, sdp: &str) -> Vec<u8> {
        let mut out = vec![48u8, 4u8];
        let json = format!(
            "{{\"epoch\":\"{epoch}\",\"peer\":\"{peer}\",\"description\":{{\"type\":\"offer\",\"sdp\":\"{sdp}\"}}}}"
        );
        out.extend_from_slice(json.as_bytes());
        out
    }

    fn parse_voice_roster(frame: &[u8]) -> (String, String, bool, String, Vec<String>) {
        assert_eq!(&frame[..2], &[48, 2]);
        let s = std::str::from_utf8(&frame[2..]).unwrap();
        let grab = |key: &str| -> String {
            let pat = format!("\"{key}\":\"");
            let idx = s.find(&pat).unwrap() + pat.len();
            let end = s[idx..].find('"').unwrap();
            s[idx..idx + end].to_string()
        };
        let active = s.contains("\"active\":true");
        let p_idx = s.find("\"peers\":[").unwrap() + 9;
        let p_end = s[p_idx..].find(']').unwrap();
        let mut peers = Vec::new();
        let mut rest = &s[p_idx..p_idx + p_end];
        while let Some(i) = rest.find("\"id\":\"") {
            let start = i + 6;
            let len = rest[start..].find('"').unwrap();
            peers.push(rest[start..start + len].to_string());
            rest = &rest[start + len + 1..];
        }
        (grab("epoch"), grab("self"), active, grab("phase"), peers)
    }

    #[tokio::test]
    async fn voice_on_demand_privacy_isolation_and_ordered_signaling() {
        let (addr, state) = spawn_test_server().await;
        let url = format!("ws://{addr}/team-ws");

        let (mut a, _) = connect_async(&url).await.unwrap();
        let (mut b, _) = connect_async(&url).await.unwrap();
        let (mut c, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut a).await;
        assert_eq!(read_bin(&mut a).await, vec![1]);
        let _ = read_bin(&mut b).await;
        assert_eq!(read_bin(&mut b).await, vec![1]);
        let _ = read_bin(&mut c).await;
        assert_eq!(read_bin(&mut c).await, vec![1]);

        // Public empty-tag room rejects direct P2P ([48, 5, 6]); joining chat allocates zero voice rooms
        a.send(Message::Binary(build_write9("srv_pub", "").into())).await.unwrap();
        b.send(Message::Binary(build_write9("srv_pub", "").into())).await.unwrap();
        tokio::time::sleep(Duration::from_millis(20)).await;
        assert!(state.inner.lock().unwrap().voice_rooms.is_empty());

        a.send(Message::Binary(build_voice_join(2, false, "").into())).await.unwrap();
        assert_eq!(read_bin(&mut a).await, vec![48, 5, 6]);

        // Move A, B, C to private tag TAG1 (C after they already settle; consume A's leave on B/C? B moved right after A so drain any op12 leave)
        a.send(Message::Binary(build_write9("srv1", "TAG1").into())).await.unwrap();
        b.send(Message::Binary(build_write9("srv1", "TAG1").into())).await.unwrap();
        c.send(Message::Binary(build_write9("srv1", "TAG1").into())).await.unwrap();
        tokio::time::sleep(Duration::from_millis(30)).await;
        // Consume the old-room departure frames from moving off ("srv_pub", "")
        while let Ok(Some(_)) = tokio::time::timeout(Duration::from_millis(20), b.next()).await {}
        while let Ok(Some(_)) = tokio::time::timeout(Duration::from_millis(20), c.next()).await {}
        while let Ok(Some(_)) = tokio::time::timeout(Duration::from_millis(20), a.next()).await {}

        // Listener cannot activate an inactive room
        b.send(Message::Binary(build_voice_join(1, false, "").into())).await.unwrap();
        assert_eq!(read_bin(&mut b).await, vec![48, 5, 3]);

        // A activates voice -> B sees availability [48, 3, 1, 1, 1]
        a.send(Message::Binary(build_voice_join(2, false, "").into())).await.unwrap();
        let (epoch1, a_id, active1, phase1, peers1) = parse_voice_roster(&read_bin(&mut a).await);
        assert!(active1 && phase1 == "active" && peers1 == vec![a_id.clone()]);
        assert_eq!(read_bin(&mut b).await, vec![48, 3, 1, 1, 1]);
        assert_eq!(read_bin(&mut c).await, vec![48, 3, 1, 1, 1]);

        // C joins with a separate passphrase -> isolated voice room!
        c.send(Message::Binary(build_voice_join(2, false, "secret123").into())).await.unwrap();
        let (c_ep, _c_id, c_act, _, c_peers) = parse_voice_roster(&read_bin(&mut c).await);
        assert!(c_act && c_ep != epoch1 && c_peers.len() == 1);

        // B joins listen-only -> A and B both get roster snapshot BEFORE signaling
        b.send(Message::Binary(build_voice_join(1, false, "").into())).await.unwrap();
        let (_, _, _, _, peers_a2) = parse_voice_roster(&read_bin(&mut a).await);
        let (b_ep, b_id, b_act, _, peers_b2) = parse_voice_roster(&read_bin(&mut b).await);
        assert!(b_act && b_ep == epoch1 && peers_a2.len() == 2 && peers_b2.len() == 2);

        // A sends large >4096B SDP signal to B (without inflating non-voice gameplay cap)
        let big_sdp = "v=0\\r\\n".to_string() + &"a=fmtp:111 minptime=10\\r\\n".repeat(220);
        assert!(big_sdp.len() > MAX_MESSAGE_BYTES);
        a.send(Message::Binary(build_voice_signal(&epoch1, &b_id, &big_sdp).into())).await.unwrap();
        let b_sig = read_bin(&mut b).await;
        assert_eq!(&b_sig[..2], &[48, 4]);
        let b_sig_str = std::str::from_utf8(&b_sig[2..]).unwrap();
        assert!(b_sig_str.contains(&format!("\"peer\":\"{a_id}\"")) && b_sig_str.contains(&big_sdp));

        // C in different passphrase room cannot signal A
        c.send(Message::Binary(build_voice_signal(&epoch1, &a_id, "v=0").into())).await.unwrap();
        assert_eq!(read_bin(&mut c).await, vec![48, 5, 5]);

        // A stops speaking while listener B remains -> phase Suspended; then B leaves -> voice_rooms cleaned up
        a.send(Message::Binary(build_voice_join(0, false, "").into())).await.unwrap();
        let (ep_susp, _, act_susp, phase_susp, peers_susp) = parse_voice_roster(&read_bin(&mut b).await);
        assert!(!act_susp && ep_susp == epoch1 && phase_susp == "suspended" && peers_susp == vec![b_id.clone()]);
        assert_eq!(&read_bin(&mut a).await[..2], &[48, 2]);
        assert_eq!(read_bin(&mut a).await, vec![48, 3, 0, 1, 1]);

        b.send(Message::Binary(build_voice_join(0, false, "").into())).await.unwrap();
        let _ = read_bin(&mut b).await;
        assert_eq!(read_bin(&mut a).await, vec![48, 3, 0, 0, 1]);

        drop(c);
        tokio::time::sleep(Duration::from_millis(30)).await;
        assert!(state.inner.lock().unwrap().voice_rooms.is_empty());
    }

    #[tokio::test]
    async fn voice_room_switch_and_disconnect_cleanup() {
        let (addr, state) = spawn_test_server().await;
        let url = format!("ws://{addr}/team-ws");

        let (mut a, _) = connect_async(&url).await.unwrap();
        let (mut b, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut a).await;
        assert_eq!(read_bin(&mut a).await, vec![1]);
        let _ = read_bin(&mut b).await;
        assert_eq!(read_bin(&mut b).await, vec![1]);

        a.send(Message::Binary(build_write9("srv", "CLAN1").into())).await.unwrap();
        b.send(Message::Binary(build_write9("srv", "CLAN1").into())).await.unwrap();
        tokio::time::sleep(Duration::from_millis(20)).await;

        a.send(Message::Binary(build_voice_join(2, false, "").into())).await.unwrap();
        let (ep1, _, _, _, _) = parse_voice_roster(&read_bin(&mut a).await);
        assert_eq!(read_bin(&mut b).await, vec![48, 3, 1, 1, 1]);

        b.send(Message::Binary(build_voice_join(2, false, "").into())).await.unwrap();
        let _ = parse_voice_roster(&read_bin(&mut a).await);
        let _ = parse_voice_roster(&read_bin(&mut b).await);

        // A switches clan tag -> A retires old room ([12, b_pid, 0, 0]) and leaves old voice room ([48, 2]); B gets updated roster then leave
        a.send(Message::Binary(build_write9("srv", "CLAN2").into())).await.unwrap();
        let dep12 = read_bin(&mut a).await;
        assert_eq!(dep12[0], 12);
        let (_, self_after_switch, act_after, phase_after, peers_after) =
            parse_voice_roster(&read_bin(&mut a).await);
        assert!(self_after_switch.is_empty() && !act_after && phase_after == "off" && peers_after.is_empty());
        let (b_ep2, b_id, b_act, _, b_peers) = parse_voice_roster(&read_bin(&mut b).await);
        assert_eq!(b_ep2, ep1);
        assert!(b_act && b_peers == vec![b_id]);
        assert_eq!(read_bin(&mut b).await[0], 12);

        // B disconnects -> voice_rooms becomes completely empty
        drop(b);
        tokio::time::sleep(Duration::from_millis(30)).await;
        assert!(state.inner.lock().unwrap().voice_rooms.is_empty());
    }

    #[tokio::test]
    async fn voice_caps_announce_camera_in_roster() {
        // #246: [48, 7, flags] marks a camera-capable connection; rosters name it with "video":true, an
        // audio-only peer keeps its old record, a change while in voice republishes, unknown bits are dropped.
        let (addr, state) = spawn_test_server().await;
        let url = format!("ws://{addr}/team-ws");
        let (mut a, _) = connect_async(&url).await.unwrap();
        let (mut b, _) = connect_async(&url).await.unwrap();
        let _ = read_bin(&mut a).await;
        assert_eq!(read_bin(&mut a).await, vec![1]);
        let _ = read_bin(&mut b).await;
        assert_eq!(read_bin(&mut b).await, vec![1]);
        a.send(Message::Binary(build_write9("srv", "CAM1").into())).await.unwrap();
        b.send(Message::Binary(build_write9("srv", "CAM1").into())).await.unwrap();
        tokio::time::sleep(Duration::from_millis(20)).await;

        // Caps before joining: no frame back, nothing allocated.
        a.send(Message::Binary(vec![48u8, 7, 1].into())).await.unwrap();
        tokio::time::sleep(Duration::from_millis(20)).await;
        assert!(state.inner.lock().unwrap().voice_rooms.is_empty());
        a.send(Message::Binary(build_voice_join(2, false, "").into())).await.unwrap();
        let ra = read_bin(&mut a).await;
        let sa = std::str::from_utf8(&ra[2..]).unwrap().to_string();
        assert!(sa.contains("\"video\":true"), "{sa}");
        assert_eq!(read_bin(&mut b).await, vec![48, 3, 1, 1, 1]);

        b.send(Message::Binary(build_voice_join(2, false, "").into())).await.unwrap();
        let _ = read_bin(&mut a).await;
        let rb = read_bin(&mut b).await;
        let sb = std::str::from_utf8(&rb[2..]).unwrap().to_string();
        assert_eq!(sb.matches("\"video\":true").count(), 1, "{sb}");
        assert!(state.inner.lock().unwrap().clients.values().any(|c| c.voice_caps == 0 && c.voice_mode == voice::VoiceMode::Speak));

        // B announces the camera while in voice: both get a newer roster naming two cameras.
        b.send(Message::Binary(vec![48u8, 7, 0xFF].into())).await.unwrap();
        let ra2 = read_bin(&mut a).await;
        let rb2 = read_bin(&mut b).await;
        for r in [&ra2, &rb2] {
            assert_eq!(&r[..2], &[48, 2]);
            assert_eq!(std::str::from_utf8(&r[2..]).unwrap().matches("\"video\":true").count(), 2);
        }
        assert!(state.inner.lock().unwrap().clients.values().all(|c| c.voice_caps == voice::VOICE_CAP_VIDEO));
        // The same caps again: no republish. A malformed frame is ignored.
        b.send(Message::Binary(vec![48u8, 7, 1].into())).await.unwrap();
        b.send(Message::Binary(vec![48u8, 7].into())).await.unwrap();
        assert!(tokio::time::timeout(Duration::from_millis(60), a.next()).await.is_err());
    }

    #[test]
    fn camera_scope_admission_is_bounded_and_relay_only() {
        let state = Arc::new(RelayState::with_admin_key(None));
        let mut guards = Vec::new();
        let mut rxs = Vec::new();
        let scope = std::str::from_utf8(voice::CAMERA_SCOPE).unwrap();
        for i in 0..7u32 {
            let ip: IpAddr = format!("10.1.0.{}", i + 1).parse().unwrap();
            let (tx, rx) = outbound::channel_with_metrics(
                SEND_QUEUE_CAP, MAX_SNAPSHOT_FRAMES, Arc::clone(&state.queue_metrics),
            );
            let g = state.try_register(ip, tx).unwrap();
            state.handle_binary(g.pid, &build_write9("camera_test", ""));
            guards.push(g);
            rxs.push(rx);
        }
        state.handle_binary(guards[0].pid, &build_voice_join(2, true, scope));
        assert_eq!(state.inner.lock().unwrap().clients[&guards[0].pid].voice_mode,
                   voice::VoiceMode::Off);
        for g in &guards {
            state.handle_binary(g.pid, &[48, 7, voice::VOICE_CAP_VIDEO]);
        }
        state.handle_binary(guards[0].pid, &build_voice_join(2, false, scope));
        assert_eq!(state.inner.lock().unwrap().clients[&guards[0].pid].voice_mode,
                   voice::VoiceMode::Off);
        for g in &guards {
            state.handle_binary(g.pid, &build_voice_join(2, true, scope));
        }
        {
            let inner = state.inner.lock().unwrap();
            assert_eq!(guards.iter().filter(|g|
                inner.clients[&g.pid].voice_mode != voice::VoiceMode::Off).count(), 6);
            assert_eq!(inner.clients[&guards[6].pid].voice_mode, voice::VoiceMode::Off);
        }
        let retired = state.inner.lock().unwrap().clients[&guards[0].pid]
            .voice_opaque_id.clone().unwrap();
        state.handle_binary(guards[0].pid, &[48, 7, 0]);
        {
            let inner = state.inner.lock().unwrap();
            let c = &inner.clients[&guards[0].pid];
            assert_eq!(c.voice_mode, voice::VoiceMode::Off);
            assert!(c.voice_opaque_id.is_none());
            assert!(!c.voice_relay_only);
        }
        state.handle_binary(guards[0].pid, &[48, 7, voice::VOICE_CAP_VIDEO]);
        assert_eq!(state.inner.lock().unwrap().clients[&guards[0].pid].voice_mode,
                   voice::VoiceMode::Off);
        state.handle_binary(guards[0].pid, &build_voice_join(2, true, scope));
        {
            let inner = state.inner.lock().unwrap();
            let c = &inner.clients[&guards[0].pid];
            assert_eq!(c.voice_mode, voice::VoiceMode::Speak);
            assert_ne!(c.voice_opaque_id.as_deref().unwrap(), retired.as_str());
        }
        state.handle_binary(guards[0].pid, &build_voice_join(0, false, scope));
        state.handle_binary(guards[6].pid, &build_voice_join(2, true, scope));
        assert_eq!(state.inner.lock().unwrap().clients[&guards[6].pid].voice_mode,
                   voice::VoiceMode::Speak);
        for g in &guards {
            state.handle_binary(g.pid, &build_voice_join(0, false, scope));
        }
        assert!(state.inner.lock().unwrap().voice_rooms.is_empty());
    }

    #[test]
    fn voice_fifty_rooms_lifecycle_and_burst_isolation() {
        let state = Arc::new(RelayState::with_admin_key(None));
        let mut guards = Vec::new();
        let mut rxs = Vec::new();

        for r in 0..50u32 {
            let tag = format!("VROOM_{r}");
            let mut peer_ids: Vec<(u32, String)> = Vec::new();
            for p in 0..20u32 {
                let ip: IpAddr = format!("10.0.{}.{}", r, p + 1).parse().unwrap();
                let (tx, rx) = outbound::channel_with_metrics(
                    SEND_QUEUE_CAP,
                    MAX_SNAPSHOT_FRAMES,
                    Arc::clone(&state.queue_metrics),
                );
                let g = state.try_register(ip, tx).unwrap();
                let pid = g.pid;
                state.handle_binary(pid, &build_write9("sim_srv", &tag));
                let mode = if p == 0 { 2 } else { 1 };
                state.handle_binary(pid, &build_voice_join(mode, false, ""));
                peer_ids.push((pid, String::new()));
                guards.push(g);
                rxs.push(rx);
            }
            let inner = state.inner.lock().unwrap();
            let key = ("sim_srv".to_string(), tag, "party".to_string(), [0u8; 32]);
            assert!(inner.voice_rooms.get(&key).map(|v| v.active).unwrap_or(false));
            let active_count = peer_ids
                .iter()
                .filter(|(pid, _)| inner.clients[pid].voice_mode != voice::VoiceMode::Off)
                .count();
            assert_eq!(active_count, 20);
        }

        assert_eq!(state.inner.lock().unwrap().voice_rooms.len(), 50);
        let snap_active = state.health();
        assert_eq!(snap_active.voice_rooms, 50);
        assert_eq!(snap_active.voice_active_rooms, 50);
        assert_eq!(snap_active.voice_suspended_rooms, 0);
        assert_eq!(snap_active.voice_speakers, 50);
        assert_eq!(snap_active.voice_listeners, 950);

        // Leave all voice participants across all 50 rooms and verify zero leaked metadata
        for g in &guards {
            state.handle_binary(g.pid, &build_voice_join(0, false, ""));
        }
        assert!(state.inner.lock().unwrap().voice_rooms.is_empty());
        let snap_after = state.health();
        assert_eq!(snap_after.voice_rooms, 0);
        assert_eq!(snap_after.voice_speakers, 0);
        assert_eq!(snap_after.voice_listeners, 0);
        assert_eq!(snap_after.voice_cleanups, 1000);
        assert!(snap_after.voice_cleanup_ns_max > 0);
        drop(guards);
        assert!(state.inner.lock().unwrap().clients.is_empty());
    }

    #[test]
    fn bounded_room_admission_and_server_effect_snapshot() {
        let state = Arc::new(RelayState::with_admin_key(None));
        let room = ("srv".to_string(), "FULL".to_string());
        let other = ("srv".to_string(), "OTHER".to_string());
        let mut guards = Vec::new();
        let mut receivers = Vec::new();
        for i in 0..MAX_ROOM_MEMBERS {
            let (tx, rx) = outbound::channel(SEND_QUEUE_CAP, MAX_SNAPSHOT_FRAMES);
            let ip = IpAddr::from([127, 0, (i / 16) as u8, 1]);
            let guard = state.try_register(ip, tx).unwrap();
            state.handle_binary(guard.pid, &build_write9("srv", "FULL"));
            guards.push(guard);
            receivers.push(rx);
        }
        let (tx, rx) = outbound::channel(SEND_QUEUE_CAP, MAX_SNAPSHOT_FRAMES);
        let newcomer = state.try_register("127.0.255.1".parse().unwrap(), tx.clone()).unwrap();
        state.handle_binary(newcomer.pid, &build_write9("srv", "OTHER"));
        {
            let mut g = state.inner.lock().unwrap();
            for guard in &guards {
                g.clients.get_mut(&guard.pid).unwrap().spfx = "example".into();
            }
            let mut effects = Vec::new();
            RelayState::append_effect_snapshot(&g, "srv", newcomer.pid, &mut effects);
            assert_eq!(effects.len(), MAX_ROOM_MEMBERS);
            assert_eq!(g.rooms[&room].len(), MAX_ROOM_MEMBERS);
        }
        state.handle_binary(newcomer.pid, &build_write9("srv", "FULL"));
        assert_eq!(state.health().rejected_room_capacity, 1);
        assert!(tx.try_send(Message::Binary(Bytes::from_static(&[1]))).is_err());
        {
            let g = state.inner.lock().unwrap();
            assert!(g.rooms[&other].contains(&newcomer.pid));
            assert_eq!(g.rooms[&room].len(), MAX_ROOM_MEMBERS);
            assert_eq!(g.clients[&newcomer.pid].room, other);
        }
        drop(newcomer);
        drop(rx);
        assert_eq!(state.health().rooms, 1);
        drop(guards.pop());
        let (tx, _rx) = outbound::channel(SEND_QUEUE_CAP, MAX_SNAPSHOT_FRAMES);
        let next = state.try_register("127.0.255.2".parse().unwrap(), tx).unwrap();
        state.handle_binary(next.pid, &build_write9("srv", "FULL"));
        assert_eq!(state.inner.lock().unwrap().rooms[&room].len(), MAX_ROOM_MEMBERS);
        drop(receivers);
    }

    #[tokio::test]
    async fn failed_voice_passphrase_switch_keeps_existing_room() {
        let (addr, state) = spawn_test_server().await;
        let url = format!("ws://{addr}/team-ws");

        let (mut a, _) = connect_async(&url).await.unwrap();
        let (mut b, _) = connect_async(&url).await.unwrap();
        let a_init = read_bin(&mut a).await;
        let a_pid = u32::from_le_bytes(a_init[1..5].try_into().unwrap());
        assert_eq!(read_bin(&mut a).await, vec![1]);
        let _ = read_bin(&mut b).await;
        assert_eq!(read_bin(&mut b).await, vec![1]);

        a.send(Message::Binary(build_write9("srv", "TAG").into())).await.unwrap();
        b.send(Message::Binary(build_write9("srv", "TAG").into())).await.unwrap();
        tokio::time::sleep(Duration::from_millis(20)).await;

        a.send(Message::Binary(build_voice_join(2, false, "alpha").into())).await.unwrap();
        let _ = parse_voice_roster(&read_bin(&mut a).await);
        b.send(Message::Binary(build_voice_join(1, false, "alpha").into())).await.unwrap();
        let _ = parse_voice_roster(&read_bin(&mut a).await);
        let _ = parse_voice_roster(&read_bin(&mut b).await);

        let prev_hash = state.inner.lock().unwrap().clients[&a_pid].voice_pass_hash;
        a.send(Message::Binary(build_voice_join(1, false, "beta").into())).await.unwrap();
        assert_eq!(read_bin(&mut a).await, vec![48, 5, 3]);

        let g = state.inner.lock().unwrap();
        assert_eq!(g.clients[&a_pid].voice_mode, voice::VoiceMode::Speak);
        assert_eq!(g.clients[&a_pid].voice_pass_hash, prev_hash);
    }

    #[tokio::test]
    async fn room_and_party_switch_does_not_leak_old_voice_availability_and_preserves_fields_on_cap_reject() {
        async fn drain_bin(rx: &mut outbound::OutboundRx) -> Vec<Bytes> {
            let mut out = Vec::new();
            while let Ok(Some(Message::Binary(b))) =
                tokio::time::timeout(Duration::from_millis(5), rx.recv()).await
            {
                out.push(b);
            }
            out
        }

        let state = Arc::new(RelayState::with_admin_key(None));
        let mut guards = Vec::new();
        let mut rxs = Vec::new();
        let full_room: RoomKey = ("srv_full".into(), "FULL".into());
        for i in 0..MAX_ROOM_MEMBERS {
            let ip: IpAddr = format!("10.9.{}.{}", i / 200, (i % 200) + 1).parse().unwrap();
            let (tx, rx) = outbound::channel(SEND_QUEUE_CAP, MAX_SNAPSHOT_FRAMES);
            let g = state.try_register(ip, tx).unwrap();
            state.handle_binary(g.pid, &build_write9("srv_full", "FULL"));
            guards.push(g);
            rxs.push(rx);
        }
        let room_a: RoomKey = ("srv_a".into(), "CLANA".into());
        let (tx_host, mut rx_host) = outbound::channel(SEND_QUEUE_CAP, MAX_SNAPSHOT_FRAMES);
        let g_host = state.try_register("10.10.0.1".parse().unwrap(), tx_host).unwrap();
        state.handle_binary(g_host.pid, &build_write9("srv_a", "CLANA"));
        state.handle_binary(g_host.pid, &build_voice_join(2, false, ""));

        let (tx_b, mut rx_b) = outbound::channel(SEND_QUEUE_CAP, MAX_SNAPSHOT_FRAMES);
        let g_b = state.try_register("10.10.0.2".parse().unwrap(), tx_b).unwrap();
        state.handle_binary(g_b.pid, &build_write9("srv_a", "CLANA"));
        state.handle_binary(g_b.pid, &build_voice_join(2, false, ""));
        // Drain initial frames on B.
        let _ = drain_bin(&mut rx_b).await;
        let _ = drain_bin(&mut rx_host).await;

        // 1. Capacity rejection via opcode 9 keeps client's voice active and preserves region/game_mode/party_token.
        let (tx_cap, _rx_cap) = outbound::channel(SEND_QUEUE_CAP, MAX_SNAPSHOT_FRAMES);
        let g_cap = state.try_register("10.10.0.3".parse().unwrap(), tx_cap).unwrap();
        state.handle_binary(g_cap.pid, &build_write9("srv_a", "CLANA"));
        state.handle_binary(g_cap.pid, &build_voice_join(2, false, ""));
        let mut pkt9_full = Vec::new();
        pkt9_full.push(9u8);
        for field in ["srv_full", "FULL", "RU-Moscow", ":teams", "party_rejected"] {
            let units: Vec<u16> = field.encode_utf16().collect();
            pkt9_full.push(units.len() as u8);
            for u in units {
                pkt9_full.extend_from_slice(&u.to_le_bytes());
            }
        }
        state.handle_binary(g_cap.pid, &pkt9_full);
        assert_eq!(state.health().rejected_room_capacity, 1);
        {
            let g = state.inner.lock().unwrap();
            let rec = &g.clients[&g_cap.pid];
            assert_eq!(rec.room, room_a);
            assert_eq!(rec.party_token, "party");
            assert_eq!(rec.voice_mode, voice::VoiceMode::Speak);
            assert_eq!(g.rooms[&full_room].len(), MAX_ROOM_MEMBERS);
        }
        drop(g_cap);

        // 2. Switching from open voice in "party" to passphrase room does NOT send stale open [48, 3] to B.
        state.handle_binary(g_b.pid, &build_voice_join(2, false, "sec"));
        let frames_sec = drain_bin(&mut rx_b).await;
        assert!(!frames_sec.iter().any(|b| b.starts_with(&[48, 3])));

        // 3. Rejoin open voice in "party", then switch party_token via opcode 15 -> B gets [48, 2] off + [48, 3, 0, 0, _] (never old [48, 3, 1, ...]).
        state.handle_binary(g_b.pid, &build_voice_join(2, false, ""));
        let _ = drain_bin(&mut rx_b).await;
        let mut pkt15 = vec![15u8];
        for u in "NEWPARTY".encode_utf16() {
            pkt15.extend_from_slice(&u.to_le_bytes());
        }
        state.handle_binary(g_b.pid, &pkt15);
        let frames = drain_bin(&mut rx_b).await;
        assert!(frames.iter().any(|b| b.starts_with(&[48, 2])));
        assert!(!frames.iter().any(|b| b.len() >= 3 && b[0] == 48 && b[1] == 3 && b[2] == 1));
        assert!(frames.iter().any(|b| b.len() >= 3 && b[0] == 48 && b[1] == 3 && b[2] == 0));

        // 4. Switching party_token back to "party" (where g_host has open voice active) pushes [48, 3, 1, 1, _].
        let mut pkt15_back = vec![15u8];
        for u in "party".encode_utf16() {
            pkt15_back.extend_from_slice(&u.to_le_bytes());
        }
        state.handle_binary(g_b.pid, &pkt15_back);
        let avail_back = drain_bin(&mut rx_b).await;
        assert!(avail_back.iter().any(|b| b.len() >= 4 && b[0] == 48 && b[1] == 3 && b[2] == 1 && b[3] == 1));

        drop((guards, rxs, g_host, g_b));
    }

    #[tokio::test]
    async fn turn_config_pushed_on_join_and_refreshed_on_request() {
        let (addr, state) = spawn_test_server().await;
        state.set_turn_config(
            "test-turn-secret",
            "turns:api.legendmod.ml:5349?transport=tcp,turn:api.legendmod.ml:3478?transport=udp",
        );
        let url = format!("ws://{addr}/team-ws");
        let (mut c, _) = connect_async(&url).await.unwrap();
        let hello = read_bin(&mut c).await;
        assert_eq!(hello[0], 0);
        let pid = u32::from_le_bytes([hello[1], hello[2], hello[3], hello[4]]);
        assert_eq!(read_bin(&mut c).await, vec![1]);

        // Unjoined client requesting [48, 6] gets [48, 5, 1].
        c.send(Message::Binary(vec![48, 6].into())).await.unwrap();
        assert_eq!(read_bin(&mut c).await, vec![48, 5, 1]);

        // Initial room join pushes [48, 6, ...json] with HMAC credentials for pid.
        c.send(Message::Binary(build_write9("srv_turn", "").into()))
            .await
            .unwrap();
        let mut got_turn = Vec::new();
        for _ in 0..8 {
            if let Ok(Some(Ok(Message::Binary(b)))) =
                tokio::time::timeout(Duration::from_millis(200), c.next()).await
            {
                if b.starts_with(&[48, 6]) {
                    got_turn = b.to_vec();
                    break;
                }
            } else {
                break;
            }
        }
        assert!(got_turn.len() > 10, "expected server [48, 6] push on room join");
        let body = std::str::from_utf8(&got_turn[2..]).expect("utf8 turn json");
        assert!(body.contains("\"urls\":[\"turns:api.legendmod.ml:5349?transport=tcp\",\"turn:api.legendmod.ml:3478?transport=udp\"]"));
        assert!(body.contains(&format!(":lm{pid}\"")));
        assert!(body.contains("\"credential\":\""));

        // Explicit [48, 6] while joined returns fresh credentials.
        c.send(Message::Binary(vec![48, 6].into())).await.unwrap();
        let refreshed = read_bin(&mut c).await;
        assert!(refreshed.starts_with(&[48, 6]));
    }
}
