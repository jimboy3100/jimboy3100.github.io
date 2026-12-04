/**
 * Legend Mod Server — replaces both SNEZ services:
 *
 *   1. Settings KV Store  (HTTP on port 63052)
 *      - POST /  with headers username + password → save JSON body
 *      - GET  /  with headers username + password → read JSON body
 *      Drop-in replacement for the PHP lmsettings endpoint.
 *
 *   2. Player Tracker  (WebSocket on port 63051)
 *      JSON protocol compatible with the SNEZ client in LMexpress.js:
 *        Client → Server:
 *          { type: "update_details", id: "...", data: { nickname, server, tag, ... } }
 *          { type: "pong" }
 *          { type: "search", data: "searchString" }      ← from getSNEZServers()
 *        Server → Client:
 *          { type: "ping" }
 *          { type: "players_list", data: [ ...players ] } ← response to search
 *
 * Database: SQLite via better-sqlite3
 *   - kv_store:  username/password-hashed key-value pairs
 *   - players:   currently connected players with their state
 *
 * Ports:
 *   63051 — WebSocket player tracker
 *   63052 — HTTP settings KV store
 */

'use strict';

const http = require('http');
const crypto = require('crypto');
const { WebSocketServer, WebSocket } = require('ws');
const Database = require('better-sqlite3');
const path = require('path');
const geoip = require('geoip-lite');

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const WS_PORT = 63051;
const HTTP_PORT = 63052;
const DB_PATH = path.join(__dirname, 'lm.db');
const SALT = 'legendmod_kv_salt_2024';  // replaces "someSecretSalt"
const PING_INTERVAL_MS = 30000;
const PLAYER_STALE_MS = 60000;  // remove players not seen for 60s
const MAX_BODY_SIZE = 1 * 1024 * 1024;  // 1MB
const RATE_LIMIT_WINDOW_MS = 600000;  // 10 minutes
const RATE_LIMIT_MAX = 60;

// /stats and /history return names, agar.io IDs and IP history: only for the
// monitor pages, which send this key (systemd EnvironmentFile, never in the repo).
const MONITOR_KEY = process.env.MONITOR_KEY || '';
function monitorAuthorized(req) {
  if (!MONITOR_KEY) return false;
  const given = Buffer.from(String(req.headers['x-monitor-key'] || ''));
  const want = Buffer.from(MONITOR_KEY);
  return given.length === want.length && crypto.timingSafeEqual(given, want);
}

// The clan tag is the team password. Legend Mod sends "h:" + FNV-1a 32 of its
// UTF-8 bytes; older clients still send it raw, so hash those the same way.
function tagHash(raw) {
  const tag = String(raw == null ? '' : raw).substring(0, 200);
  if (!tag || tag.startsWith('h:')) return sanitize(tag, 50);
  const bytes = Buffer.from(tag, 'utf8');
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return 'h:' + ('0000000' + h.toString(16)).slice(-8);
}

// The tag itself (owner's choice, 2026-11-27): Legend Mod sends it in tagPlain
// next to the hash; older clients send it raw in tag. Stored in tag_plain and
// returned only by /stats and /history (monitor key), never in players_list.
function tagPlain(data) {
  if (typeof data.tagPlain === 'string') return sanitize(data.tagPlain, 50);
  const raw = String(data.tag == null ? '' : data.tag);
  return raw.startsWith('h:') ? '' : sanitize(raw, 50);
}

// ---------------------------------------------------------------------------
// Database Setup
// ---------------------------------------------------------------------------

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

db.exec(`
  CREATE TABLE IF NOT EXISTS kv_store (
    key_hash TEXT PRIMARY KEY,
    data     TEXT NOT NULL,
    updated  INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE TABLE IF NOT EXISTS players (
    session_id TEXT PRIMARY KEY,
    nickname   TEXT,
    server     TEXT,
    tag        TEXT,
    aid        TEXT,
    hidecountry INTEGER DEFAULT 0,
    userfirstname TEXT,
    userlastname  TEXT,
    agario_uid TEXT,
    agario_level TEXT,
    ip_address TEXT,
    country    TEXT DEFAULT 'un',
    is_playing INTEGER DEFAULT 0,
    skin_url   TEXT DEFAULT '',
    game_build TEXT NOT NULL DEFAULT '',
    loader_version TEXT NOT NULL DEFAULT '',
    updated    INTEGER NOT NULL DEFAULT (unixepoch())
  );

  CREATE INDEX IF NOT EXISTS idx_players_updated ON players(updated);
  CREATE INDEX IF NOT EXISTS idx_players_nickname ON players(nickname);
  CREATE INDEX IF NOT EXISTS idx_players_server ON players(server);

  -- ===== HISTORY TABLES =====

  -- One row per unique player (identified by agarioUID or fallback localStorage ID)
  CREATE TABLE IF NOT EXISTS player_profiles (
    player_id      TEXT PRIMARY KEY,
    agario_uid     TEXT,
    aid            TEXT,
    first_name     TEXT,
    last_name      TEXT,
    first_nickname TEXT,
    first_seen     INTEGER NOT NULL DEFAULT (unixepoch()),
    last_seen      INTEGER NOT NULL DEFAULT (unixepoch()),
    total_play_secs INTEGER DEFAULT 0,
    total_sessions  INTEGER DEFAULT 0
  );

  -- One row per WebSocket connection
  CREATE TABLE IF NOT EXISTS player_sessions (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id      TEXT,
    ws_session_id  TEXT,
    connected_at   INTEGER NOT NULL DEFAULT (unixepoch()),
    disconnected_at INTEGER,
    ip_address     TEXT,
    country        TEXT,
    last_nickname  TEXT,
    last_server    TEXT,
    play_seconds   INTEGER DEFAULT 0
  );

  -- One row per state change (the main history log)
  CREATE TABLE IF NOT EXISTS player_events (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id   TEXT,
    session_id  INTEGER,
    event_type  TEXT,
    timestamp   INTEGER NOT NULL DEFAULT (unixepoch()),
    nickname    TEXT,
    tag         TEXT,
    server      TEXT,
    region      TEXT,
    mode        TEXT,
    is_playing  INTEGER,
    agario_level TEXT,
    country     TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_profiles_uid ON player_profiles(agario_uid);
  CREATE INDEX IF NOT EXISTS idx_profiles_last_seen ON player_profiles(last_seen);
  CREATE INDEX IF NOT EXISTS idx_sessions_player ON player_sessions(player_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_player_connected ON player_sessions(player_id, connected_at);
  CREATE INDEX IF NOT EXISTS idx_sessions_connected ON player_sessions(connected_at);
  CREATE INDEX IF NOT EXISTS idx_sessions_disconnected ON player_sessions(disconnected_at);
  CREATE INDEX IF NOT EXISTS idx_events_player ON player_events(player_id);
  CREATE INDEX IF NOT EXISTS idx_events_timestamp ON player_events(timestamp);
  CREATE INDEX IF NOT EXISTS idx_events_nickname ON player_events(nickname);
  CREATE INDEX IF NOT EXISTS idx_events_region ON player_events(region);
  CREATE INDEX IF NOT EXISTS idx_events_type ON player_events(event_type);
`);

for (const table of ['players', 'player_events']) {
  if (!db.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === 'tag_plain')) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN tag_plain TEXT`);
  }
}

// Add skin_url column to existing players table (2026-11-28)
if (!db.prepare(`PRAGMA table_info(players)`).all().some(c => c.name === 'skin_url')) {
  db.exec(`ALTER TABLE players ADD COLUMN skin_url TEXT DEFAULT ''`);
}

// Optional release labels; legacy clients retain an explicit unknown version.
for (const column of ['game_build', 'loader_version']) {
  if (!db.prepare('PRAGMA table_info(players)').all().some(c => c.name === column)) {
    db.exec("ALTER TABLE players ADD COLUMN " + column + " TEXT NOT NULL DEFAULT ''");
  }
}

// Clients without tagPlain (older Legend Mod builds still cached in a browser)
// send only the hash. Everyone with the same clan tag has the same hash, so the
// tag is learned from any row that sent both and filled in for the others, both
// when a row is written and when /stats or /history return it.
const tagKnown = new Map();
for (const table of ['players', 'player_events']) {
  for (const r of db.prepare(`SELECT tag, tag_plain FROM ${table} WHERE tag LIKE 'h:%' AND tag_plain IS NOT NULL AND tag_plain != '' GROUP BY tag`).all()) {
    if (tagHash(r.tag_plain) === r.tag) tagKnown.set(r.tag, r.tag_plain);
  }
}
function tagPlainFor(data, hash) {
  const plain = tagPlain(data);
  if (plain && hash && hash.startsWith('h:') && tagHash(plain) === hash) tagKnown.set(hash, plain);
  return plain || (hash && tagKnown.get(hash)) || '';
}
function tagFill(v, depth) {
  if (!v || typeof v !== 'object' || (depth | 0) > 3) return v;
  if (Array.isArray(v)) { for (const x of v) tagFill(x, (depth | 0) + 1); return v; }
  if (typeof v.tag === 'string' && v.tag.startsWith('h:')) {
    const known = tagKnown.get(v.tag);
    if (known) {
      if ('tagPlain' in v && !v.tagPlain) v.tagPlain = known;
      if ('tag_plain' in v && !v.tag_plain) v.tag_plain = known;
    }
  }
  for (const k in v) if (v[k] && typeof v[k] === 'object') tagFill(v[k], (depth | 0) + 1);
  return v;
}
// /history/ip-info looks sessions up by IP (monitor flag popover)
db.exec('CREATE INDEX IF NOT EXISTS idx_sessions_ip ON player_sessions(ip_address)');

// (KV store is now handled by PHP — see /opt/lm-settings/index.php)

const stmtUpsertPlayer = db.prepare(`
  INSERT INTO players (session_id, nickname, server, tag, tag_plain, aid, hidecountry,
                       userfirstname, userlastname, agario_uid, agario_level,
                       ip_address, country, is_playing, skin_url, game_build, loader_version, updated)
  VALUES (@session_id, @nickname, @server, @tag, @tag_plain, @aid, @hidecountry,
          @userfirstname, @userlastname, @agario_uid, @agario_level,
          @ip_address, @country, @is_playing, @skin_url, @game_build, @loader_version, unixepoch())
  ON CONFLICT(session_id) DO UPDATE SET
    nickname = excluded.nickname,
    server = excluded.server,
    tag = excluded.tag,
    tag_plain = excluded.tag_plain,
    aid = excluded.aid,
    hidecountry = excluded.hidecountry,
    userfirstname = excluded.userfirstname,
    userlastname = excluded.userlastname,
    agario_uid = excluded.agario_uid,
    agario_level = excluded.agario_level,
    ip_address = excluded.ip_address,
    country = excluded.country,
    is_playing = excluded.is_playing,
    skin_url = excluded.skin_url,
    game_build = excluded.game_build,
    loader_version = excluded.loader_version,
    updated = unixepoch()
`);

const stmtDeletePlayer = db.prepare(`
  DELETE FROM players WHERE session_id = ?
`);

const stmtSearchPlayers = db.prepare(`
  SELECT nickname, server, tag, agario_level, country, is_playing, updated, hidecountry FROM players
  WHERE updated > unixepoch() - 120
  ORDER BY updated DESC
  LIMIT 500
`);

const stmtCleanStale = db.prepare(`
  DELETE FROM players WHERE updated < unixepoch() - ?
`);

// ---------------------------------------------------------------------------
// History Prepared Statements
// ---------------------------------------------------------------------------

const stmtUpsertProfile = db.prepare(`
  INSERT INTO player_profiles (player_id, agario_uid, aid, first_name, last_name, first_nickname, first_seen, last_seen, total_sessions)
  VALUES (@player_id, @agario_uid, @aid, @first_name, @last_name, @first_nickname, unixepoch(), unixepoch(), 0)
  ON CONFLICT(player_id) DO UPDATE SET
    agario_uid = COALESCE(NULLIF(excluded.agario_uid, ''), player_profiles.agario_uid),
    aid = COALESCE(NULLIF(excluded.aid, ''), player_profiles.aid),
    first_name = COALESCE(NULLIF(excluded.first_name, ''), player_profiles.first_name),
    last_name = COALESCE(NULLIF(excluded.last_name, ''), player_profiles.last_name),
    last_seen = unixepoch()
`);

const stmtCreateSession = db.prepare(`
  INSERT INTO player_sessions (player_id, ws_session_id, connected_at, ip_address, country)
  VALUES (@player_id, @ws_session_id, unixepoch(), @ip_address, @country)
`);

const stmtCloseSession = db.prepare(`
  UPDATE player_sessions
  SET disconnected_at = unixepoch(),
      last_nickname = @last_nickname,
      last_server = @last_server,
      play_seconds = @play_seconds
  WHERE id = @id AND disconnected_at IS NULL
`);

const stmtInsertEvent = db.prepare(`
  INSERT INTO player_events (player_id, session_id, event_type, timestamp, nickname, tag, tag_plain, server, region, mode, is_playing, agario_level, country)
  VALUES (@player_id, @session_id, @event_type, unixepoch(), @nickname, @tag, @tag_plain, @server, @region, @mode, @is_playing, @agario_level, @country)
`);

const stmtAddPlayTime = db.prepare(`
  UPDATE player_profiles SET total_play_secs = total_play_secs + ? WHERE player_id = ?
`);

const stmtRefreshSessionCount = db.prepare(`
  UPDATE player_profiles SET total_sessions = (SELECT COUNT(*) FROM player_sessions WHERE player_id = @pid) WHERE player_id = @pid
`);

// History query statements
const stmtSearchProfiles = db.prepare(`
  SELECT * FROM player_profiles
  WHERE agario_uid LIKE @q OR aid LIKE @q OR first_name LIKE @q OR last_name LIKE @q OR first_nickname LIKE @q
  ORDER BY last_seen DESC LIMIT 50
`);

const stmtPlayerEvents = db.prepare(`
  SELECT * FROM player_events WHERE player_id = @pid ORDER BY timestamp DESC LIMIT @limit OFFSET @offset
`);

const stmtPlayerSessions = db.prepare(`
  SELECT * FROM player_sessions WHERE player_id = @pid ORDER BY connected_at DESC LIMIT 50
`);

const stmtTimelineQuery = db.prepare(`
  SELECT DISTINCT player_id, nickname, tag, tag_plain AS tagPlain, server, region, mode, is_playing, agario_level, country, timestamp
  FROM player_events
  WHERE timestamp >= @from AND timestamp <= @to
    AND (@region = '' OR region LIKE @region)
    AND (@playing = -1 OR is_playing = @playing)
  ORDER BY timestamp DESC LIMIT 500
`);

const stmtNicknameSearch = db.prepare(`
  SELECT e.player_id, e.nickname, e.tag, e.tag_plain AS tagPlain, e.country, e.agario_level,
         MAX(e.timestamp) as last_seen,
         p.agario_uid, p.aid, p.first_name, p.last_name,
         p.total_play_secs, p.first_seen as profile_first_seen, p.total_sessions
  FROM player_events e
  LEFT JOIN player_profiles p ON e.player_id = p.player_id
  WHERE e.nickname LIKE @q OR p.agario_uid LIKE @q OR p.aid LIKE @q
  GROUP BY e.player_id
  ORDER BY last_seen DESC LIMIT 50
`);

const stmtHistoryStats = db.prepare(`
  SELECT
    (SELECT COUNT(*) FROM player_profiles) as total_players,
    (SELECT COUNT(*) FROM player_sessions) as total_sessions,
    (SELECT COUNT(*) FROM player_events) as total_events,
    (SELECT SUM(total_play_secs) FROM player_profiles) as total_play_secs
`);

function buildPopulationAnalytics(rows, from, to, earliest, excludedOpen) {
    const coverage = Number.isSafeInteger(earliest) ? Math.min(to, Math.max(from, earliest)) : to;
    const deltas = new Map(), identities = new Set(), daily = new Map();
    let sessions = 0;
    for (const row of rows) {
        if (!Number.isSafeInteger(row.connected_at) || !Number.isSafeInteger(row.disconnected_at) ||
            row.disconnected_at <= row.connected_at) continue;
        const start = Math.max(coverage, row.connected_at), end = Math.min(to, row.disconnected_at);
        if (end <= start) continue;
        ++sessions;
        deltas.set(start, (deltas.get(start) || 0) + 1);
        deltas.set(end, (deltas.get(end) || 0) - 1);
        if (typeof row.player_id === 'string' && row.player_id) {
            identities.add(row.player_id);
            for (let day = Math.floor(start / 86400) * 86400; day < end; day += 86400) {
                let ids = daily.get(day);
                if (!ids) { ids = new Set(); daily.set(day, ids); }
                ids.add(row.player_id);
            }
        }
    }
    const events = [...deltas].sort((a,b) => a[0]-b[0]);
    const hours = [], heat = Array.from({length:168}, () => ({seconds:0, connectionSeconds:0}));
    let cursor = coverage, eventIndex = 0, concurrent = 0, peak = 0, connectionSeconds = 0;
    for (let hour = Math.floor(from / 3600) * 3600; hour < to; hour += 3600) {
        const start = Math.max(hour, coverage), end = Math.min(hour + 3600, to);
        if (end <= start) { hours.push({start:hour, seconds:0, peak:null, connectionSeconds:0}); continue; }
        let hourPeak = 0, integral = 0;
        cursor = start;
        while (eventIndex < events.length && events[eventIndex][0] <= start)
            concurrent += events[eventIndex++][1];
        while (eventIndex < events.length && events[eventIndex][0] < end) {
            const [at, delta] = events[eventIndex++];
            if (at > cursor) { integral += concurrent * (at - cursor); hourPeak = Math.max(hourPeak, concurrent); }
            concurrent += delta;
            cursor = at;
        }
        if (end > cursor) { integral += concurrent * (end - cursor); hourPeak = Math.max(hourPeak, concurrent); }
        peak = Math.max(peak, hourPeak);
        connectionSeconds += integral;
        const d = new Date(hour * 1000), index = ((d.getUTCDay()+6)%7)*24+d.getUTCHours();
        heat[index].seconds += end-start; heat[index].connectionSeconds += integral;
        hours.push({start:hour,seconds:end-start,peak:hourPeak,connectionSeconds:integral});
    }
    const days = [];
    for (let day = Math.floor(from / 86400)*86400; day < to; day += 86400) {
        const covered = Math.max(0, Math.min(day+86400,to)-Math.max(day,coverage));
        days.push({start:day,seconds:covered,unique:covered ? (daily.get(day)?.size || 0) : null});
    }
    return {schema:1,from,to,coverageFrom:coverage,sessions,unique:identities.size,peak:coverage<to?peak:null,
        connectionSeconds,excludedOpen,hours,days,heat};
}

// Aggregate history only; never use the capped /timeline event listing as a population sample.
const stmtPopulationClosed = db.prepare(
  'SELECT player_id, connected_at, disconnected_at FROM player_sessions WHERE connected_at < @to AND disconnected_at > @from AND disconnected_at > connected_at LIMIT 50001'
);
const stmtPopulationOpen = db.prepare(
  'SELECT player_id, connected_at FROM player_sessions WHERE id = ? AND disconnected_at IS NULL'
);
const stmtPopulationFirst = db.prepare('SELECT MIN(connected_at) AS first FROM player_sessions');
const stmtPopulationOpenCount = db.prepare('SELECT COUNT(*) AS count FROM player_sessions WHERE disconnected_at IS NULL AND connected_at < ?');
function buildRetentionAnalytics(rows,from,to,coverageFrom=from) {
    // All metrics use recorded connection starts, not active gameplay or verified people.
    const dayOf=ts=>Math.floor(ts/86400)*86400;
    const identities=new Map(), ephemeral=new Set();
    for(const row of rows){
        const id=row.player_id, at=row.connected_at, first=row.first_connected;
        if(typeof id!=='string'||!id||!Number.isSafeInteger(at)||at<from||at>=to) continue;
        if(id.startsWith('ws:')){ephemeral.add(id);continue;}
        if(!Number.isSafeInteger(first)||first<0||first>at) continue;
        let item=identities.get(id);
        if(!item){item={first,days:new Set()};identities.set(id,item);}
        item.first=Math.min(item.first,first);
        item.days.add(dayOf(at));
    }
    const daily=new Map(), cohorts=new Map();
    const coverage=Math.min(to,Math.max(from,coverageFrom));
    const completeStart=Math.ceil(coverage/86400)*86400, completeEnd=dayOf(to);
    let newIds=0,returningIds=0;
    for(const item of identities.values()){
        if(item.first>=from) ++newIds;
        else ++returningIds;
        const firstDay=dayOf(item.first);
        for(const day of item.days){
            let bucket=daily.get(day);
            if(!bucket){bucket={newIds:0,returningIds:0};daily.set(day,bucket);}
            if(day===firstDay) ++bucket.newIds;
            else ++bucket.returningIds;
        }
        // Exclude the partial starting day and the still-in-progress UTC day.
        if(firstDay<completeStart||firstDay>=completeEnd) continue;
        let cohort=cohorts.get(firstDay);
        if(!cohort){cohort={start:firstDay,size:0,d1:0,d7:0};cohorts.set(firstDay,cohort);}
        ++cohort.size;
        if(item.days.has(firstDay+86400)) ++cohort.d1;
        if(item.days.has(firstDay+7*86400)) ++cohort.d7;
    }
    const days=[];
    for(let day=dayOf(from);day<to;day+=86400){
        const bucket=daily.get(day)||{newIds:0,returningIds:0};
        days.push({start:day,available:day+86400>coverage&&coverage<to,partial:day<completeStart||day>=completeEnd,...bucket});
    }
    const cohortRows=[...cohorts.values()].sort((a,b)=>a.start-b.start).map(c=>({
        start:c.start,size:c.size,d1:c.start+2*86400<=completeEnd?c.d1:null,
        d7:c.start+8*86400<=completeEnd?c.d7:null
    }));
    const summary={d1:{eligible:0,returned:0},d7:{eligible:0,returned:0}};
    for(const c of cohortRows) for(const key of ['d1','d7']){
        if(c[key]===null) continue;
        summary[key].eligible+=c.size;summary[key].returned+=c[key];
    }
    return {schema:1,newIds,returningIds,excludedEphemeral:ephemeral.size,days,cohorts:cohortRows,...summary};
}

// Reuse existing identifiers. No IP, nickname, new fingerprint or identity fields leave the server.
const stmtRetentionStarts = db.prepare(
  'SELECT s.player_id, s.connected_at, (SELECT MIN(p.connected_at) FROM player_sessions p WHERE p.player_id = s.player_id) AS first_connected FROM player_sessions s WHERE s.connected_at >= @from AND s.connected_at < @to AND s.player_id IS NOT NULL AND s.player_id != \'\' LIMIT 50001'
);
function readRetentionAnalytics(from,to,coverageFrom) {
  const starts=stmtRetentionStarts.all({from,to});
  return starts.length>50000?{schema:1,error:'range_too_large'}:buildRetentionAnalytics(starts,from,to,coverageFrom);
}
const populationCache = new Map();
function readPopulationAnalytics(days) {
  const now = Math.floor(Date.now()/1000);
  const cached = populationCache.get(days);
  if (cached && now >= cached.to && now - cached.to < 60) return cached;
  const from = now-days*86400;
  const rows = stmtPopulationClosed.all({from,to:now});
  if (rows.length > 50000) return {schema:1,error:'range_too_large'};
  const active = new Set();
  for (const [ws, info] of clients) {
    if (ws.readyState !== 1 || !info.historySessionId || active.has(info.historySessionId)) continue;
    const row = stmtPopulationOpen.get(info.historySessionId);
    if (!row || row.connected_at >= now) continue;
    active.add(info.historySessionId);
    rows.push({...row,disconnected_at:now});
    if (rows.length > 50000) return {schema:1,error:'range_too_large'};
  }
  const first = stmtPopulationFirst.get().first;
  const excluded = Math.max(0,stmtPopulationOpenCount.get(now).count-active.size);
  const result = buildPopulationAnalytics(rows,from,now,first,excluded);
  result.retention = readRetentionAnalytics(from,now,result.coverageFrom);
  result.versionHistory = readVersionHistory(from,now);
  populationCache.set(days,result);
  return result;
}

// Helper: parse server string to extract region and mode
function parseServerString(raw) {
  if (!raw || raw.length < 5) return { region: '', mode: '' };
  let region = '', mode = '';
  const rMatch = raw.match(/[&?]r=([^&]+)/);
  if (rMatch) region = rMatch[1];
  const mMatch = raw.match(/[&?]m=:?([^&]+)/);
  if (mMatch) mode = mMatch[1];
  return { region, mode };
}

// Build play sessions from events: pairs play_start with next play_stop/disconnect
function getPlaySessions(playerIdFilter, fromTs, toTs, regionFilter, limit) {
  limit = limit || 200;
  let query = `
    SELECT e.*, p.aid, p.first_name, p.last_name, p.first_nickname
    FROM player_events e
    LEFT JOIN player_profiles p ON e.player_id = p.player_id
    WHERE e.event_type IN ('play_start', 'play_stop', 'disconnect', 'connect', 'server_change')
  `;
  const params = {};
  if (playerIdFilter) {
    query += ' AND e.player_id = @pid';
    params.pid = playerIdFilter;
  }
  if (fromTs) {
    query += ' AND e.timestamp >= @from';
    params.from = fromTs;
  }
  if (toTs) {
    query += ' AND e.timestamp <= @to';
    params.to = toTs;
  }
  if (regionFilter) {
    query += ' AND e.region LIKE @region';
    params.region = '%' + regionFilter + '%';
  }
  query += ' ORDER BY e.timestamp ASC, e.id ASC LIMIT 5000';

  const events = db.prepare(query).all(params);

  // Never pair events across separate connections or trust an unknown historical end.
  const bySession = new Map();
  for (const ev of events) {
    if (ev.session_id == null) continue;
    const key = JSON.stringify([ev.player_id, ev.session_id]);
    if (!bySession.has(key)) bySession.set(key, []);
    bySession.get(key).push(ev);
  }
  const active = new Map();
  for (const info of clients.values()) {
    if (info.lastIsPlaying && info.historySessionId != null && info.playStartTime != null) active.set(JSON.stringify([info.playerId, info.historySessionId]), Math.floor(info.playStartTime / 1000));
  }
  const sessions = [];
  for (const [key, evts] of bySession) {
    const pid = evts[0].player_id;
    let currentStart = null;
    for (const ev of evts) {
      if (ev.event_type === 'play_start' || (ev.event_type === 'connect' && ev.is_playing === 1)) {
        currentStart = ev;
      } else if ((ev.event_type === 'play_stop' || ev.event_type === 'disconnect') && currentStart) {
        const duration = Math.max(0, ev.timestamp - currentStart.timestamp);
        sessions.push({
          player_id: pid,
          nickname: currentStart.nickname || ev.nickname,
          aid: ev.aid || '',
          name: [ev.first_name, ev.last_name].filter(Boolean).join(' '),
          server: currentStart.server,
          region: currentStart.region,
          mode: currentStart.mode,
          country: currentStart.country,
          agario_level: currentStart.agario_level,
          session_id: currentStart.session_id,
          started_at: currentStart.timestamp,
          ended_at: ev.timestamp,
          duration_secs: duration
        });
        currentStart = null;
      }
    }
    // A missing end can also mean a crash, a filtered range or a truncated query.
    if (currentStart) {
      const now = Math.floor(Date.now() / 1000);
      const ongoing = active.get(key) === currentStart.timestamp && (!toTs || toTs >= now);
      sessions.push({
        player_id: pid,
        nickname: currentStart.nickname,
        aid: currentStart.aid || '',
        name: [currentStart.first_name, currentStart.last_name].filter(Boolean).join(' '),
        server: currentStart.server,
        region: currentStart.region,
        mode: currentStart.mode,
        country: currentStart.country,
        agario_level: currentStart.agario_level,
        session_id: currentStart.session_id,
        started_at: currentStart.timestamp,
        ended_at: null,
        duration_secs: ongoing ? Math.max(0, now - currentStart.timestamp) : null,
        ongoing,
        incomplete: !ongoing
      });
    }
  }

  // Sort by start time descending and limit
  sessions.sort((a, b) => b.started_at - a.started_at);
  return sessions.slice(0, limit);
}

// Helper: determine a stable player_id from available data
function resolvePlayerId(data, wsSessionId) {
  // Prefer agarioUID (agar.io account), fall back to client session ID, then WS session
  if (data.agarioUID && data.agarioUID.length > 0) return data.agarioUID;
  if (data.AID && data.AID.length > 0) return 'aid:' + data.AID;
  return 'ws:' + wsSessionId;
}

// ---------------------------------------------------------------------------
// Rate Limiter (in-memory, per IP)
// ---------------------------------------------------------------------------

const rateLimitMap = new Map();

function checkRateLimit(ip) {
  const now = Date.now();
  let entry = rateLimitMap.get(ip);
  if (!entry || now - entry.start > RATE_LIMIT_WINDOW_MS) {
    entry = { start: now, count: 0 };
    rateLimitMap.set(ip, entry);
  }
  entry.count++;
  return entry.count <= RATE_LIMIT_MAX;
}

// Periodic cleanup of stale rate limit entries
setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of rateLimitMap) {
    if (now - entry.start > RATE_LIMIT_WINDOW_MS) {
      rateLimitMap.delete(ip);
    }
  }
}, 60000);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// hashKey not needed — KV store handled by PHP

function sanitize(val, maxLen = 200) {
  if (val == null) return '';
  return String(val).replace(/[\x00-\x1f\x7f]/g, '').trim().substring(0, maxLen);
}

function getClientIP(req) {
  // Support Cloudflare, nginx proxy, or direct
  return req.headers['cf-connecting-ip']
    || req.headers['x-real-ip']
    || req.headers['x-forwarded-for']?.split(',')[0]?.trim()
    || req.socket.remoteAddress;
}

function geolocateCountry(ip) {
  try {
    // Strip IPv6 prefix if present
    const cleanIP = ip.replace(/^::ffff:/, '');
    const geo = geoip.lookup(cleanIP);
    return geo && geo.country ? geo.country.toLowerCase() : 'un';
  } catch (e) {
    return 'un';
  }
}

function buildGeoIpCities(rows, lookup) {
  const groups = new Map();
  const cache = new Map();
  for (const row of rows) {
    if (row.hidecountry || typeof row.ip !== 'string' || !row.ip || !row.playerId) continue;
    const ip = row.ip.replace(/^::ffff:/, '');
    let geo = cache.get(ip);
    if (!cache.has(ip)) {
      try { geo = lookup(ip) || null; } catch (_) { geo = null; }
      cache.set(ip, geo);
    }
    if (!geo || !Array.isArray(geo.ll) || geo.ll.length !== 2) continue;
    const country = typeof geo.country === 'string' ? geo.country.toLowerCase() : '';
    if (!/^[a-z]{2}$/.test(country) || country === 'un' || country !== row.country) continue;
    const city = typeof geo.city === 'string' ? geo.city.trim().slice(0, 100) : '';
    const region = typeof geo.region === 'string' ? geo.region.trim().slice(0, 40) : '';
    const [lat, lon] = geo.ll;
    const accuracy = Number(geo.area);
    if (!city || !Number.isFinite(lat) || lat < -60 || lat > 85 ||
        !Number.isFinite(lon) || lon < -180 || lon > 180 ||
        !Number.isFinite(accuracy) || accuracy <= 0 || accuracy > 100) continue;
    // Coarse grid center, not an individual device's coordinates.
    const latitude = Math.round(lat * 2) / 2;
    const longitude = Math.round(lon * 2) / 2;
    const key = JSON.stringify([country, region, city, latitude, longitude]);
    let group = groups.get(key);
    if (!group) {
      group = { country, region, city, latitude, longitude, ips: new Set(), ids: new Set() };
      groups.set(key, group);
    }
    group.ips.add(ip);
    group.ids.add(row.playerId);
  }
  // Suppress sparse clusters and repeated connections from one identity/IP.
  // This is a minimum group size safeguard, not a guarantee of anonymity.
  return [...groups.values()].filter(g => g.ips.size >= 5 && g.ids.size >= 5)
    .map(g => ({ country: g.country, region: g.region, city: g.city,
      latitude: g.latitude, longitude: g.longitude, count: g.ids.size }))
    .sort((a, b) => b.count - a.count || a.country.localeCompare(b.country) ||
      a.city.localeCompare(b.city) || a.region.localeCompare(b.region) ||
      a.latitude - b.latitude || a.longitude - b.longitude);
}

// Local geoip-lite data only (no outside service): country, region, city, timezone.
function geolocateDetails(ip) {
  try {
    const geo = geoip.lookup(String(ip || '').replace(/^::ffff:/, ''));
    if (!geo) return null;
    return {
      country: (geo.country || '').toLowerCase(),
      region: geo.region || '',
      city: geo.city || '',
      timezone: geo.timezone || '',
      eu: geo.eu === '1',
      accuracy_km: geo.area || 0
    };
  } catch (e) {
    return null;
  }
}

// ---------------------------------------------------------------------------
// HTTP Server — Settings KV Store (replaces lmsettings.snez.org PHP)
// ---------------------------------------------------------------------------

const stmtAllPlayers = db.prepare(`
  SELECT session_id, nickname, server, tag, tag_plain, aid, hidecountry, userfirstname, userlastname,
         agario_uid, agario_level, ip_address, country, is_playing, skin_url, updated
  FROM players
  WHERE updated > unixepoch() - 120
  ORDER BY updated DESC
  LIMIT 500
`);

const stmtPlayerCount = db.prepare(`
  SELECT COUNT(*) as count FROM players WHERE updated > unixepoch() - 120
`);

function normalizeVersion(value) {
  const version = typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value)) ? String(value) : '';
  return /^\d{1,5}(?:\.\d{1,5}){1,3}$/.test(version) ? version : '';
}

// Aggregate release labels only. The live table's 500-row cap does not affect these counts.
const stmtVersionTotals = db.prepare(
  "SELECT COUNT(*) AS total, COUNT(NULLIF(game_build,'')) AS builds, COUNT(NULLIF(loader_version,'')) AS loaders FROM players WHERE updated > @cutoff"
);
const stmtGameBuilds = db.prepare(
  "SELECT game_build AS version, COUNT(*) AS count FROM players WHERE updated > @cutoff AND game_build != '' GROUP BY game_build ORDER BY count DESC, version ASC LIMIT 20"
);
const stmtLoaderVersions = db.prepare(
  "SELECT loader_version AS version, COUNT(*) AS count FROM players WHERE updated > @cutoff AND loader_version != '' GROUP BY loader_version ORDER BY count DESC, version ASC LIMIT 20"
);
function readVersionAnalytics(now) {
  const args = {cutoff:now-120};
  const totals = stmtVersionTotals.get(args);
  return {schema:1,total:totals.total,build:{known:totals.builds,versions:stmtGameBuilds.all(args)},
    loader:{known:totals.loaders,versions:stmtLoaderVersions.all(args)}};
}

function summarizeVersionSamples(rows,from,to) {
  const day=86400, days=new Map(), buckets=new Set();
  for(const row of rows){
    if(!Number.isSafeInteger(row.captured_at)||row.captured_at<from||row.captured_at>=to)continue;
    const bucket=Math.floor(row.captured_at/900);
    if(buckets.has(bucket))continue;
    let snapshot;
    try{snapshot=JSON.parse(row.payload)}catch(_){continue}
    const validCount=n=>Number.isSafeInteger(n)&&n>=0;
    if(!snapshot||snapshot.schema!==1||!validCount(snapshot.total))continue;
    const groups=[];
    for(const key of ['build','loader']){
      const g=snapshot[key];
      if(!g||!validCount(g.known)||g.known>snapshot.total||!Array.isArray(g.versions)||g.versions.length>20)break;
      const seen=new Set();let sum=0;
      for(const v of g.versions){
        if(!v||typeof v.version!=='string'||!/^\d{1,5}(?:\.\d{1,5}){1,3}$/.test(v.version)||!validCount(v.count)||v.count===0||seen.has(v.version)){sum=-1;break}
        seen.add(v.version);sum+=v.count;
      }
      if(sum<0||sum>g.known)break;
      groups.push({known:g.known,versions:g.versions,complete:sum===g.known});
    }
    if(groups.length!==2)continue;
    buckets.add(bucket);
    const start=Math.floor(row.captured_at/day)*day;
    let item=days.get(start);
    if(!item){item={start,samples:0,total:0,buildKnown:0,loaderKnown:0,buildComplete:true,loaderComplete:true,build:new Map(),loader:new Map()};days.set(start,item)}
    ++item.samples;item.total+=snapshot.total;
    for(const [i,key] of ['build','loader'].entries()){
      const g=groups[i];item[key+'Known']+=g.known;item[key+'Complete']=item[key+'Complete']&&g.complete;
      for(const v of g.versions)item[key].set(v.version,(item[key].get(v.version)||0)+v.count);
    }
  }
  const compact=map=>[...map].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,50).map(([version,count])=>({version,count}));
  const result=[];
  for(let start=Math.floor(from/day)*day;start<to;start+=day){
    const x=days.get(start);
    const expected=Math.max(0,Math.ceil(Math.min(start+day,to)/900)-Math.floor(Math.max(start,from)/900));
    if(!x){result.push({start,expected,samples:0,total:0,buildKnown:0,loaderKnown:0,buildComplete:true,loaderComplete:true,build:[],loader:[]});continue;}
    result.push({...x,expected,buildComplete:x.buildComplete&&x.build.size<=50,loaderComplete:x.loaderComplete&&x.loader.size<=50,build:compact(x.build),loader:compact(x.loader)});
  }
  return {schema:1,from,to,interval:900,days:result};
}

// Aggregate observations, not individual history. One row per UTC 15-minute bucket.
db.exec('CREATE TABLE IF NOT EXISTS monitor_version_samples (bucket INTEGER PRIMARY KEY, captured_at INTEGER NOT NULL, payload TEXT NOT NULL)');
const stmtVersionSampleInsert=db.prepare('INSERT OR IGNORE INTO monitor_version_samples(bucket,captured_at,payload) VALUES (?,?,?)');
const stmtVersionSamplePrune=db.prepare('DELETE FROM monitor_version_samples WHERE bucket < ?');
const stmtVersionSampleRead=db.prepare('SELECT captured_at,payload FROM monitor_version_samples WHERE bucket >= @first AND bucket <= @last AND captured_at >= @from AND captured_at < @to ORDER BY bucket');
let lastVersionSampleBucket=-1;
const recordVersionSample=db.transaction(now=>{
  const bucket=Math.floor(now/900)*900;
  stmtVersionSampleInsert.run(bucket,now,JSON.stringify({...readVersionAnalytics(now),operations:readOperationalSample()}));
  stmtVersionSamplePrune.run(bucket-90*86400);
});
function sampleVersions(){
  try{
    const now=Math.floor(Date.now()/1000),bucket=Math.floor(now/900)*900;
    if(bucket===lastVersionSampleBucket)return;
    recordVersionSample(now);
    lastVersionSampleBucket=bucket;
  }catch(err){console.error('[Version samples] error:',err.message);}
}
function summarizeOperationalSamples(rows,from,to) {
  const keys=['statsOk','statsFailed','processingMicros','heartbeatTimeouts','dbWriteErrors','pressureRejects'];
  const days=new Map(), samples=new Map();
  const whole=v=>Number.isSafeInteger(v)&&v>=0;
  for(const row of rows){
    if(!whole(row.captured_at)||row.captured_at>=to||row.captured_at<from-1800)continue;
    let data;
    try{data=JSON.parse(row.payload)?.operations}catch(_){continue}
    if(!data||data.schema!==1||typeof data.run!=='string'||!data.run||data.run.length>64||
      !whole(data.sockets)||!whole(data.uptime)||!keys.every(k=>whole(data[k])))continue;
    const bucket=Math.floor(row.captured_at/900)*900;
    if(!samples.has(bucket))samples.set(bucket,{at:row.captured_at,bucket,...data});
  }
  const getDay=start=>{
    if(!days.has(start))days.set(start,{start,samples:0,expected:0,socketSum:0,peakSockets:null,intervals:0,observedSeconds:0,statsOk:0,statsFailed:0,processingMicros:0,heartbeatTimeouts:0,dbWriteErrors:0,pressureRejects:0,restarts:0});
    return days.get(start);
  };
  let previous=null;
  for(const curr of [...samples.values()].sort((a,b)=>a.at-b.at)){
    const start=Math.floor(curr.at/86400)*86400;
    if(curr.at>=from){
      const day=getDay(start);
      ++day.samples;day.socketSum+=curr.sockets;day.peakSockets=Math.max(day.peakSockets??0,curr.sockets);
      // Attribute only fully contained, adjacent observations to a UTC day. Never
      // subtract counters across process generations, missing buckets or clock jumps.
      if(previous&&previous.at>=from){
        if(previous.run!==curr.run)++day.restarts;
        const elapsed=curr.at-previous.at, up=curr.uptime-previous.uptime;
        if(previous.run===curr.run&&curr.bucket-previous.bucket===900&&elapsed>0&&elapsed<=1200&&
          up>=0&&Math.abs(up-elapsed)<=5&&Math.floor(previous.at/86400)*86400===start&&keys.every(k=>curr[k]>=previous[k])){
          ++day.intervals;day.observedSeconds+=elapsed;
          for(const k of keys)day[k]+=curr[k]-previous[k];
        }
      }
    }
    previous=curr;
  }
  const result=[];
  for(let start=Math.floor(from/86400)*86400;start<to;start+=86400){
    const d=getDay(start);
    d.expected=Math.max(0,Math.ceil(Math.min(start+86400,to)/900)-Math.floor(Math.max(start,from)/900));
    result.push(d);
  }
  return {schema:1,from,to,interval:900,days:result};
}
function readVersionHistory(from,to){
  const rows=stmtVersionSampleRead.all({first:Math.floor(from/900)*900,last:Math.floor(to/900)*900,from,to});
  return {...summarizeVersionSamples(rows,from,to),operations:summarizeOperationalSamples(rows,from,to)};
}

function historyInteger(value, fallback, min, max) {
  if (value == null || value === '') return fallback;
  const n = Number(value);
  return Number.isSafeInteger(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

// Process-local operational counters; no identity or network-address logging.
const monitorHealth = {statsOk:0,statsFailed:0,processingMicros:0,accepted:0,closed:0,capacityRejected:0,heartbeatTimeouts:0,dbWriteErrors:0,lastHeartbeatUptime:null,budgetRejected:0,globalSearchRejected:0,queueRejected:0,sendErrors:0,socketErrors:0};
// Process-only random generation marker. It is not a player identifier and is
// used solely to prevent invalid subtraction of counters across server restarts.
const monitorProcessRun=crypto.randomUUID();
function readOperationalSample(){
  const m=monitorHealth;
  return {schema:1,run:monitorProcessRun,uptime:Math.floor(process.uptime()),sockets:clients.size,
    statsOk:m.statsOk,statsFailed:m.statsFailed,processingMicros:m.processingMicros,
    heartbeatTimeouts:m.heartbeatTimeouts,dbWriteErrors:m.dbWriteErrors,
    pressureRejects:m.capacityRejected+m.budgetRejected+m.globalSearchRejected+m.queueRejected};
}
let monitorStorageSample=null;
function readMonitorStorage(uptime) {
  if (monitorStorageSample && uptime-monitorStorageSample.sampledAt<60) return monitorStorageSample;
  let databaseBytes=null;
  try {
    const pages=db.pragma('page_count',{simple:true}), pageSize=db.pragma('page_size',{simple:true});
    const bytes=pages*pageSize;
    if(Number.isSafeInteger(bytes)&&bytes>=0) databaseBytes=bytes;
  } catch (_) { /* Optional metadata must not fail the live stats endpoint. */ }
  monitorStorageSample={sampledAt:uptime,databaseBytes};
  return monitorStorageSample;
}
function readMonitorHealth(started) {
  const uptime=Math.floor(process.uptime());
  return {schema:1,uptime,processingMs:Math.round(Number(process.hrtime.bigint()-started)/1e6*10)/10,
    databaseRead:'ok',statsOk:monitorHealth.statsOk,statsFailed:monitorHealth.statsFailed,
    sockets:clients.size,accepted:monitorHealth.accepted,closed:monitorHealth.closed,
    capacityRejected:monitorHealth.capacityRejected,heartbeatTimeouts:monitorHealth.heartbeatTimeouts,
    dbWriteErrors:monitorHealth.dbWriteErrors,pressure:{budgetRejected:monitorHealth.budgetRejected,globalSearchRejected:monitorHealth.globalSearchRejected,
      queueRejected:monitorHealth.queueRejected,sendErrors:monitorHealth.sendErrors,socketErrors:monitorHealth.socketErrors,capacity:WS_MAX_CONNECTIONS||null},
    storage:readMonitorStorage(uptime),heartbeatAge:monitorHealth.lastHeartbeatUptime===null?null:Math.max(0,uptime-monitorHealth.lastHeartbeatUptime)};
}
const httpServer = http.createServer((req, res) => {
  // CORS headers for cross-origin requests from agar.io
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'username, password, content-type, x-monitor-key');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const clientIP = getClientIP(req);
  let parsedUrl;
  try { parsedUrl = new URL(req.url, 'http://localhost'); }
  catch (err) { res.writeHead(400); res.end('Invalid request'); return; }
  const pathname = parsedUrl.pathname;
  if (pathname === '/stats' || pathname.startsWith('/history')) res.setHeader('Cache-Control', 'no-store');

  if ((pathname === '/stats' || pathname.startsWith('/history')) && !monitorAuthorized(req)) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'unauthorized' }));
    return;
  }

  // --- /stats endpoint (JSON) ---
  if (pathname === '/stats') {
    const started = process.hrtime.bigint();
    try {
      const players = stmtAllPlayers.all().map(p => ({
        nickname: p.nickname,
        server: p.server,
        tag: p.tag,
        tagPlain: p.tag_plain || tagKnown.get(p.tag) || '',
        aid: p.aid || '',
        name: [p.userfirstname, p.userlastname].filter(Boolean).join(' '),
        agario_uid: p.agario_uid || '',
        agario_level: p.agario_level || '',
        country: (p.hidecountry ? 'un' : p.country) || 'un',
        hidecountry: p.hidecountry === 1,
        ip: p.ip_address || '',
        playerId: resolvePlayerId({ agarioUID: p.agario_uid, AID: p.aid }, p.session_id),
        isPlaying: p.is_playing === 1,
        skinURL: p.skin_url || '',
        updated: p.updated
      }));
      const count = stmtPlayerCount.get().count;
      const wsClients = wss ? wss.clients.size : 0;
      const geoipCities = buildGeoIpCities(players, ip => geoip.lookup(ip));
      const versionAnalytics = readVersionAnalytics(Math.floor(Date.now()/1000));
      const health = readMonitorHealth(started);
      const body = JSON.stringify({ online: count, ws_connections: wsClients, players, geoipCities, versionAnalytics,
        health: {...health,statsOk:health.statsOk+1} });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(body);
      ++monitorHealth.statsOk;
      monitorHealth.processingMicros += Math.round(health.processingMs*1000);
    } catch (err) {
      ++monitorHealth.statsFailed;
      console.error('[Stats] error:', err.message);
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Internal error');
    }
    return;
  }

  // --- /history/* endpoints (JSON) ---
  if (pathname.startsWith('/history')) {
    const histPath = pathname.replace('/history', '') || '/';
    const params = parsedUrl.searchParams;

    try {
      let result;

      if (histPath === '/search' || histPath === '/search/') {
        // Search by nickname: GET /history/search?q=DZIEBRY
        const q = params.get('q') || '';
        result = stmtNicknameSearch.all({ q: '%' + q + '%' });

      } else if (histPath === '/player' || histPath === '/player/') {
        // Player profile + events: GET /history/player?id=PLAYER_ID&limit=100&offset=0
        const id = params.get('id') || '';
        const limit = historyInteger(params.get('limit'), 100, 1, 500);
        const offset = historyInteger(params.get('offset'), 0, 0, 100000);
        if (!id) { result = { error: 'Missing ?id= parameter' }; }
        else {
          const profile = db.prepare('SELECT * FROM player_profiles WHERE player_id = ? OR agario_uid = ?').get(id, id);
          const events = stmtPlayerEvents.all({ pid: id, limit, offset });
          const sessions = stmtPlayerSessions.all({ pid: id });
          const nicknames = db.prepare(
            "SELECT DISTINCT nickname FROM player_events WHERE player_id = @pid AND nickname != '' ORDER BY timestamp DESC LIMIT 500"
          ).all({ pid: id }).map(r => r.nickname);
          result = { profile, nicknames, sessions, events };
        }

      } else if (histPath === '/timeline' || histPath === '/timeline/') {
        // Who was online during a time window: GET /history/timeline?from=UNIX&to=UNIX&region=EU&playing=1
        const from = parseInt(params.get('from')) || (Math.floor(Date.now()/1000) - 86400);
        const to = parseInt(params.get('to')) || Math.floor(Date.now()/1000);
        const region = params.get('region') || '';
        const playing = params.has('playing') ? parseInt(params.get('playing')) : -1;
        result = stmtTimelineQuery.all({
          from, to,
          region: region ? '%' + region + '%' : '',
          playing
        });

      } else if (histPath === '/profiles' || histPath === '/profiles/') {
        // Search profiles: GET /history/profiles?q=SEARCH
        const q = params.get('q') || '';
        result = stmtSearchProfiles.all({ q: '%' + q + '%' });

      } else if (histPath === '/play-sessions' || histPath === '/play-sessions/') {
        // Play sessions: GET /history/play-sessions?player=ID&from=UNIX&to=UNIX&region=EU
        const playerId = params.get('player') || null;
        const from = parseInt(params.get('from')) || null;
        const to = parseInt(params.get('to')) || null;
        const region = params.get('region') || null;
        result = getPlaySessions(playerId, from, to, region, 200);

      } else if (histPath === '/ip-info' || histPath === '/ip-info/') {
        // Connection facts for the monitor flag popover:
        // GET /history/ip-info?ip=IP&player=PLAYER_ID&session=SESSION_ROW_ID (each optional, one needed)
        const pid = params.get('player') || '';
        const sid = parseInt(params.get('session')) || 0;
        let ip = sanitize(params.get('ip'), 64);
        if (!ip && sid) {
          const row = db.prepare('SELECT ip_address FROM player_sessions WHERE id = ?').get(sid);
          ip = (row && row.ip_address) || '';
        }
        if (!ip && pid) {
          const row = db.prepare('SELECT ip_address FROM player_sessions WHERE player_id = ? ORDER BY connected_at DESC LIMIT 1').get(pid);
          ip = (row && row.ip_address) || '';
        }
        result = { ip, geo: ip ? geolocateDetails(ip) : null, ip_summary: null, ip_players: [], player: null, player_ips: [] };
        if (ip) {
          result.ip_summary = db.prepare(
            'SELECT COUNT(*) AS sessions, COUNT(DISTINCT player_id) AS players, MIN(connected_at) AS first_seen, MAX(connected_at) AS last_seen FROM player_sessions WHERE ip_address = ?'
          ).get(ip);
          result.ip_players = db.prepare(`
            SELECT s.player_id, p.first_nickname AS nickname, COUNT(*) AS sessions, MAX(s.connected_at) AS last_seen
            FROM player_sessions s LEFT JOIN player_profiles p ON p.player_id = s.player_id
            WHERE s.ip_address = ? GROUP BY s.player_id ORDER BY last_seen DESC LIMIT 20
          `).all(ip);
        }
        if (pid) {
          result.player = db.prepare(
            // Count session rows, including profiles not yet refreshed since upgrade.
            'SELECT player_id, first_nickname, first_seen, last_seen, total_play_secs, (SELECT COUNT(*) FROM player_sessions WHERE player_id = @pid) AS total_sessions FROM player_profiles WHERE player_id = @pid'
          ).get({ pid }) || null;
          result.player_ips = db.prepare(`
            SELECT ip_address AS ip, MAX(country) AS country, COUNT(*) AS sessions, MIN(connected_at) AS first_seen, MAX(connected_at) AS last_seen
            FROM player_sessions WHERE player_id = ? AND ip_address IS NOT NULL AND ip_address != ''
            GROUP BY ip_address ORDER BY last_seen DESC LIMIT 20
          `).all(pid);
        }

      } else if (histPath === '/population' || histPath === '/population/') {
        const days = Number(params.get('days') || '7');
        if (![1,7,30].includes(days)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Supported windows: 1, 7 or 30 days' }));
          return;
        }
        result = readPopulationAnalytics(days);

      } else if (histPath === '/stats' || histPath === '/stats/') {
        // Aggregate stats
        result = stmtHistoryStats.get();
        const topPlayers = db.prepare(
          'SELECT player_id, first_nickname, first_name, last_name, total_play_secs, total_sessions, last_seen FROM player_profiles ORDER BY total_play_secs DESC LIMIT 20'
        ).all();
        result.top_players = topPlayers;

      } else {
        result = {
          endpoints: [
            'GET /history/search?q=NICKNAME',
            'GET /history/player?id=PLAYER_ID_OR_UID',
            'GET /history/timeline?from=UNIX&to=UNIX&region=EU&playing=1',
            'GET /history/profiles?q=SEARCH',
            'GET /history/ip-info?ip=IP&player=PLAYER_ID&session=SESSION_ID',
            'GET /history/population?days=7',
            'GET /history/stats'
          ]
        };
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(tagFill(result), null, 2));
    } catch (err) {
      console.error('[History API] error:', err.message);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Internal error' }));
    }
    return;
  }

  // All other requests → 404 (KV store is now handled by PHP)
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not Found');
});

// ---------------------------------------------------------------------------
// WebSocket Server — Player Tracker (replaces agar.snez.org:63051)
// ---------------------------------------------------------------------------

// Relay JSON contains only short presence/search fields; no uploads use this socket.
const WS_MAX_MESSAGE_BYTES = 64 * 1024;
const WS_MAX_QUEUED_BYTES = 2 * 1024 * 1024;
const WS_MESSAGE_BURST = 40;
const WS_MESSAGE_REFILL_PER_SECOND = 10;
const WS_SEARCH_COST = 8;
// Optional process-wide limits: configure from measured capacity before deployment.
const WS_MAX_CONNECTIONS = relayLimit(process.env.LM_RELAY_MAX_CONNECTIONS);
const WS_GLOBAL_SEARCH_RATE = relayLimit(process.env.LM_RELAY_GLOBAL_SEARCH_RATE);
const globalSearchBudget = { messageBudget: WS_GLOBAL_SEARCH_RATE, budgetUpdated: Date.now() };
const wss = new WebSocketServer({ port: WS_PORT, maxPayload: WS_MAX_MESSAGE_BYTES });

// Map of ws → session info
const clients = new Map();
// One current writer per live row; a shared client ID is not authentication.
const liveOwners = new Map();

wss.on('connection', (ws, req) => {
  if (WS_MAX_CONNECTIONS && clients.size >= WS_MAX_CONNECTIONS) {
    ++monitorHealth.capacityRejected;
    ws.on('error', () => {});
    try { ws.terminate(); } catch (e) {}
    return;
  }
  const clientIP = getClientIP(req);
  const country = geolocateCountry(clientIP);
  const sessionId = crypto.randomUUID();

  ++monitorHealth.accepted;
  clients.set(ws, {
    sessionId,
    ip: clientIP,
    country,
    alive: true,
    messageBudget: WS_MESSAGE_BURST,
    budgetUpdated: Date.now(),
    lastUpdate: Date.now(),
    historySessionId: null,  // set when we know the player_id
    playerId: null,
    playStartTime: null,     // track when isPlaying became true
    accumulatedPlaySecs: 0,
    lastNickname: '',
    lastServer: '',
    lastIsPlaying: false
  });

  ws.on('message', (rawData) => {
    const info = clients.get(ws);
    if (!info) return;
    // Charge even malformed messages before parsing; search has additional SQL/serialization cost.
    if (!consumeMessageBudget(info, 1)) { ++monitorHealth.budgetRejected; return stopRelaySocket(ws); }
    try {
      const msg = JSON.parse(rawData.toString());
      if (!msg || typeof msg.type !== 'string') return;

      switch (msg.type) {
        case 'update_details':
          handleUpdateDetails(ws, msg, clientIP, country);
          break;

        case 'pong':
          // Mark as alive for heartbeat AND refresh DB timestamp
          if (!info.alive) {
            info.alive = true;
            // Only a response to an outstanding heartbeat refreshes the database.
            try {
              if (liveOwners.get(info.sessionId) === ws) db.prepare('UPDATE players SET updated = unixepoch() WHERE session_id = ?').run(info.sessionId);
            } catch (e) { ++monitorHealth.dbWriteErrors; }
          }
          break;

        case 'search':
          if (!consumeMessageBudget(info, WS_SEARCH_COST - 1)) { ++monitorHealth.budgetRejected; return stopRelaySocket(ws); }
          if (WS_GLOBAL_SEARCH_RATE && !consumeMessageBudget(globalSearchBudget, 1, WS_GLOBAL_SEARCH_RATE, WS_GLOBAL_SEARCH_RATE)) { ++monitorHealth.globalSearchRejected; return stopRelaySocket(ws); }
          handleSearch(ws, msg);
          break;

        default:
          break;
      }
    } catch (err) {
      // Silently ignore malformed messages
    }
  });

  ws.on('close', () => finalizeConnection(ws));

  ws.on('error', () => { if (clients.has(ws)) ++monitorHealth.socketErrors; stopRelaySocket(ws); });
});

function relayLimit(value) {
  if (value == null || value === '') return 0;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0 || n > 1000000) throw new Error('Invalid relay capacity setting');
  return n;
}

function consumeMessageBudget(info, cost, capacity = WS_MESSAGE_BURST, refill = WS_MESSAGE_REFILL_PER_SECOND) {
  const now = Date.now();
  const elapsed = Math.max(0, now - info.budgetUpdated);
  info.budgetUpdated = Math.max(now, info.budgetUpdated);
  info.messageBudget = Math.min(capacity, info.messageBudget + elapsed * refill / 1000);
  if (info.messageBudget < cost) return false;
  info.messageBudget -= cost;
  return true;
}

function stopRelaySocket(ws) {
  if (!clients.has(ws)) return;
  finalizeConnection(ws);
  try { ws.terminate(); } catch (e) {}
}

function relayCanSend(ws, bytes = 0) {
  if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount + bytes <= WS_MAX_QUEUED_BYTES) return true;
  if (clients.has(ws) && ws.readyState === WebSocket.OPEN) ++monitorHealth.queueRejected;
  stopRelaySocket(ws);
  return false;
}

function sendRelayPacket(ws, payload) {
  if (!relayCanSend(ws, Buffer.byteLength(payload))) return;
  // Explicit UTF-8 bytes keep native writable-queue accounting in bytes, not string units.
  // Preserve the text-frame protocol for browser JSON consumers.
  try { ws.send(Buffer.from(payload, 'utf8'), { binary: false }); } catch (e) { if (clients.has(ws)) ++monitorHealth.sendErrors; stopRelaySocket(ws); }
}

function releaseLiveRow(ws, sid) {
  if (liveOwners.get(sid) !== ws) return;
  liveOwners.delete(sid);
  try { stmtDeletePlayer.run(sid); } catch (e) { ++monitorHealth.dbWriteErrors; }
}

function finalizeConnection(ws) {
  const info = clients.get(ws);
  // Relinquish ownership before synchronous finalization; close/error may both fire.
  clients.delete(ws);
  if (info) {
    ++monitorHealth.closed;
    releaseLiveRow(ws, info.sessionId);

    try { closeHistoryTransaction(info); }
    catch (e) { ++monitorHealth.dbWriteErrors; console.error('[History] close error:', e.message); }
  }
}

function closeHistory(info) {
  // If still playing, accumulate remaining play time
  if (info.playStartTime) {
    info.accumulatedPlaySecs += Math.floor((Date.now() - info.playStartTime) / 1000);
    info.playStartTime = null;
  }

  // Close the history session
  if (info.historySessionId) {
    const closed = stmtCloseSession.run({
      id: info.historySessionId,
      last_nickname: info.lastNickname || '',
      last_server: info.lastServer || '',
      play_seconds: info.accumulatedPlaySecs
    });
    if (!closed.changes) return;

    // Log disconnect event
    const { region, mode } = parseServerString(info.lastServer || '');
    stmtInsertEvent.run({
      player_id: info.playerId,
      session_id: info.historySessionId,
      event_type: 'disconnect',
      nickname: info.lastNickname || '',
      tag: '', tag_plain: '', server: info.lastServer || '', region, mode,
      is_playing: 0,
      agario_level: '',
      country: info.country
    });

    // Add accumulated play time to profile
    if (info.accumulatedPlaySecs > 0 && info.playerId) {
      stmtAddPlayTime.run(info.accumulatedPlaySecs, info.playerId);
    }
  }
}

const closeHistoryTransaction = db.transaction(info => closeHistory({ ...info }));

function handleUpdateDetails(ws, msg, clientIP, country) {
  const info = clients.get(ws);
  if (!info) return;

  const data = msg.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;

  // Use the client-provided session ID if available, else our generated one
  const sid = sanitize(msg.id, 100) || info.sessionId;
  const previousSid = info.sessionId;

  try {
    stmtUpsertPlayer.run({
      session_id: sid,
      nickname: sanitize(data.nickname, 100),
      server: sanitize(data.server, 500),
      tag: tagHash(data.tag),
      tag_plain: tagPlainFor(data, tagHash(data.tag)),
      aid: sanitize(data.AID, 200),
      hidecountry: data.hidecountry ? 1 : 0,
      userfirstname: sanitize(data.userfirstname, 100),
      userlastname: sanitize(data.userlastname, 100),
      agario_uid: sanitize(data.agarioUID, 200),
      agario_level: sanitize(data.agarioLEVEL, 20),
      ip_address: clientIP,
      country: country,
      is_playing: data.isPlaying ? 1 : 0,
      skin_url: sanitize(data.skinURL, 500),
      game_build: normalizeVersion(data.gameBuild),
      loader_version: normalizeVersion(data.loaderVersion)
    });
    if (previousSid !== sid) releaseLiveRow(ws, previousSid);
    info.sessionId = sid;
    liveOwners.set(sid, ws);
    info.lastUpdate = Date.now();
  } catch (err) {
    ++monitorHealth.dbWriteErrors;
    console.error('[WS] upsert error:', err.message);
    return;
  }

  // Commit database history before publishing the next in-memory session state.
  try { Object.assign(info, updateHistoryTransaction({ ...info }, data, sid, clientIP, country)); }
  catch (err) { ++monitorHealth.dbWriteErrors; console.error('[History] event log error:', err.message); }
}

const updateHistoryTransaction = db.transaction((info, data, sid, clientIP, country) => {
    const nickname = sanitize(data.nickname, 100);
    const server = sanitize(data.server, 500);
    const tag = tagHash(data.tag);
    const tag_plain = tagPlainFor(data, tag);
    const isPlaying = !!data.isPlaying;
    const agarioLevel = sanitize(data.agarioLEVEL, 20);
    const { region, mode } = parseServerString(server);
    const playerId = resolvePlayerId({
      agarioUID: sanitize(data.agarioUID, 200),
      AID: sanitize(data.AID, 200)
    }, sid);

    // Reported identity transitions split history, without asserting authentication.
    if (info.playerId && info.playerId !== playerId) {
      closeHistory(info);
      info.playerId = null;
      info.historySessionId = null;
      info.playStartTime = null;
      info.accumulatedPlaySecs = 0;
    }
    // First time we see this reported player on this connection?
    if (!info.playerId) {
      info.playerId = playerId;
      info.lastNickname = nickname;
      info.lastServer = server;
      info.lastIsPlaying = isPlaying;

      // Upsert player profile
      stmtUpsertProfile.run({
        player_id: playerId,
        agario_uid: sanitize(data.agarioUID, 200),
        aid: sanitize(data.AID, 200),
        first_name: sanitize(data.userfirstname, 100),
        last_name: sanitize(data.userlastname, 100),
        first_nickname: nickname
      });

      // Create history session
      const result = stmtCreateSession.run({
        player_id: playerId,
        ws_session_id: sid,
        ip_address: clientIP,
        country: country
      });
      info.historySessionId = result.lastInsertRowid;
      stmtRefreshSessionCount.run({ pid: playerId });

      // Log connect event
      stmtInsertEvent.run({
        player_id: playerId,
        session_id: info.historySessionId,
        event_type: 'connect',
        nickname, tag, tag_plain, server, region, mode,
        is_playing: isPlaying ? 1 : 0,
        agario_level: agarioLevel,
        country
      });

      if (isPlaying) info.playStartTime = Date.now();
    } else {
      // Detect what changed and log appropriate events
      const events = [];

      if (info.lastIsPlaying !== isPlaying) {
        if (isPlaying) {
          events.push('play_start');
          info.playStartTime = Date.now();
        } else {
          events.push('play_stop');
          // Accumulate play time
          if (info.playStartTime) {
            info.accumulatedPlaySecs += Math.floor((Date.now() - info.playStartTime) / 1000);
            info.playStartTime = null;
          }
        }
      }

      if (info.lastServer !== server && server.length > 5) {
        events.push('server_change');
      }

      if (info.lastNickname !== nickname && nickname) {
        events.push('nick_change');
      }

      // Log each event
      for (const evType of events) {
        stmtInsertEvent.run({
          player_id: playerId,
          session_id: info.historySessionId,
          event_type: evType,
          nickname, tag, tag_plain, server, region, mode,
          is_playing: isPlaying ? 1 : 0,
          agario_level: agarioLevel,
          country
        });
      }

      // Update profile last_seen
      if (events.length > 0) {
        stmtUpsertProfile.run({
          player_id: playerId,
          agario_uid: sanitize(data.agarioUID, 200),
          aid: sanitize(data.AID, 200),
          first_name: sanitize(data.userfirstname, 100),
          last_name: sanitize(data.userlastname, 100),
          first_nickname: nickname
        });
      }

      info.lastNickname = nickname;
      info.lastServer = server;
      info.lastIsPlaying = isPlaying;
    }
    return info;
});

function handleSearch(ws, msg) {
  if (!relayCanSend(ws)) return;
  try {
    // The original SNEZ sends ALL players back — the client filters locally
    // (see getSNEZServers() → updatePlayers() in LMexpress.js)
    const rows = stmtSearchPlayers.all();

    const players = rows.map(row => ({
      nickname: row.nickname,
      server: row.server,
      tag: tagHash(row.tag),
      agario_level: row.agario_level || '',
      country: (row.hidecountry ? 'un' : row.country) || 'un',
      isPlaying: row.is_playing === 1,
      updated: row.updated,
      hidecountry: row.hidecountry === 1,
      extra: {
        ip_info: {
          country: (row.hidecountry ? 'un' : row.country) || 'un'
        }
      }
    }));

    sendRelayPacket(ws, JSON.stringify({
      type: 'players_list',
      data: players
    }));
  } catch (err) {
    console.error('[WS] search error:', err.message);
  }
}

// ---------------------------------------------------------------------------
// Ping / Heartbeat
// ---------------------------------------------------------------------------

const pingInterval = setInterval(() => {
  monitorHealth.lastHeartbeatUptime = Math.floor(process.uptime());
  wss.clients.forEach((ws) => {
    const info = clients.get(ws);
    if (!info) return;

    if (!info.alive) {
      // Didn't respond to last ping — terminate
      ++monitorHealth.heartbeatTimeouts;
      stopRelaySocket(ws);
      return;
    }

    info.alive = false;
    sendRelayPacket(ws, JSON.stringify({ type: 'ping' }));
  });
}, PING_INTERVAL_MS);

// ---------------------------------------------------------------------------
// Stale player cleanup (every 2 minutes)
// ---------------------------------------------------------------------------

setInterval(() => {
  try {
    const deleted = stmtCleanStale.run(Math.floor(PLAYER_STALE_MS / 1000));
    if (deleted.changes > 0) {
      console.log(`[Cleanup] Removed ${deleted.changes} stale players`);
    }
  } catch (err) {
    ++monitorHealth.dbWriteErrors;
    console.error('[Cleanup] error:', err.message);
  }
}, 120000);

// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------

// Delay the first observation until the existing live-presence freshness window has elapsed.
const versionSampleStart = Date.now();
const versionSampleInterval = setInterval(() => {
  if (Date.now()-versionSampleStart >= 120000) sampleVersions();
},60000);
versionSampleInterval.unref();

httpServer.listen(HTTP_PORT, '0.0.0.0', () => {
  console.log(`[LM Server] HTTP KV store listening on port ${HTTP_PORT}`);
});

wss.on('listening', () => {
  console.log(`[LM Server] WebSocket player tracker listening on port ${WS_PORT}`);
});

console.log(`[LM Server] Database: ${DB_PATH}`);
console.log(`[LM Server] Starting...`);

// Graceful shutdown
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('[LM Server] Shutting down...');
  clearInterval(pingInterval);
  clearInterval(versionSampleInterval);

  // Finalize synchronously before closing SQLite or exiting the process.
  for (const ws of clients.keys()) finalizeConnection(ws);
  wss.clients.forEach((ws) => {
    try { ws.close(); } catch (e) {}
  });
  wss.close();

  httpServer.close();
  db.close();

  process.exit(0);
}
