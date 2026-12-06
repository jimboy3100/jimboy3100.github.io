/* Legend Mod server (server/lm-server/server.js, generated from server.ts): the
 * entry script runs in a vm context with stand-ins for its modules (http, ws, better-sqlite3, geoip-lite,
 * crypto, path) and for process, timers and the clock; nothing listens, no database or network is used.
 * Checked: the startup (ports, schema, intervals, signal handlers, exports), the HTTP endpoints (CORS,
 * monitor key and its failure rate limit, /stats, /history/*, 404), the client address behind trusted
 * proxies only, the relay (update_details writes, search without clan tags, heartbeat, close), that the
 * first-party players_list readers need no tag, and the shutdown. --trace prints every observation as JSON (to compare two versions of the script).
 * node developers/tests/lmserver.js [--trace] [path/to/server.js] */
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import nodeCrypto = require('crypto');
import nodeNet = require('net');
import Module = require('module');

const ROOT = path.join(__dirname, '..', '..');
const args = process.argv.slice(2);
const TRACE = args.includes('--trace');
const FILE = args.find(a => a !== '--trace') || path.join(ROOT, 'server/lm-server/server.js');
let fail = 0;
const check = (n: string, c: unknown, info?: unknown): void => {
    if (TRACE) return;
    console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : '  [' + JSON.stringify(info) + ']'));
    if (!c) fail++;
};

type Row = Record<string, unknown>;
const log: unknown[][] = [];
const full: unknown[][] = [];
const rec = (e: unknown[]): number => { full.push(e); return log.push(e); };
const NOW = Date.UTC(2026, 11, 5, 12, 0, 0);
const sec = Math.floor(NOW / 1000);
const fnv = (s: string): string => {
    let h = 0x811c9dc5;
    for (const b of Buffer.from(s, 'utf8')) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
    return 'h:' + ('0000000' + h.toString(16)).slice(-8);
};
const short = (sql: string): string => sql.replace(/\s+/g, ' ').trim().slice(0, 60);

/* better-sqlite3: every call is logged; rows are answered by the start of the statement */
const answers: Array<[RegExp, (kind: string, a: unknown[]) => unknown]> = [
    [/^PRAGMA table_info/, () => []],
    [/^SELECT tag, tag_plain FROM players/, () => [{ tag: fnv('Clan'), tag_plain: 'Clan' }, { tag: 'h:00000000', tag_plain: 'Wrong' }]],
    [/^SELECT session_id, nickname/, () => [
        { session_id: 's1', nickname: 'One', server: 'srv', tag: fnv('Clan'), tag_plain: '', aid: 'a1', hidecountry: 1, userfirstname: 'F', userlastname: null,
            agario_uid: 'u1', agario_level: '50', ip_address: '1.1.1.1', country: 'gr', is_playing: 1, skin_url: null, game_build: '3.7091', loader_version: '1.92', features: 5, updated: sec - 5 },
        { session_id: 's2', nickname: 'Two', server: '', tag: '', tag_plain: null, aid: null, hidecountry: 0, userfirstname: null, userlastname: null,
            agario_uid: null, agario_level: null, ip_address: null, country: 'de', is_playing: 0, skin_url: 'https://x/s.png', game_build: '', loader_version: '', features: 0, updated: sec - 9 }]],
    [/^SELECT COUNT\(\*\) as count FROM players/, () => ({ count: 2 })],
    [/^SELECT COUNT\(\*\) AS total/, () => ({ total: 2, builds: 1, loaders: 0 })],
    [/^SELECT game_build AS version/, () => [{ version: '1.2.3', count: 1 }]],
    [/^SELECT loader_version AS version/, () => []],
    [/^SELECT nickname, server, agario_level/, () => [
        { nickname: 'Hidden', server: 's', tag: 'Clan', agario_level: '', country: 'gr', is_playing: 1, updated: sec, hidecountry: 1 },
        { nickname: 'Shown', server: 's', tag: fnv('X'), agario_level: '9', country: 'de', is_playing: 0, updated: sec, hidecountry: 0 }]],
    [/^SELECT e\.player_id, e\.nickname/, () => [{ player_id: 'u1', nickname: 'One', tag: fnv('Clan'), tagPlain: '' }]],
    [/^SELECT e\.\*, p\.aid/, () => [
        { id: 1, player_id: 'u1', session_id: 7, event_type: 'connect', is_playing: 1, timestamp: sec - 100, nickname: 'One', server: 'srv', region: 'EU', mode: 'ffa', country: 'gr', agario_level: '5', aid: 'a1', first_name: 'F', last_name: 'L' },
        { id: 2, player_id: 'u1', session_id: 7, event_type: 'play_stop', is_playing: 0, timestamp: sec - 40, nickname: 'One', server: 'srv', region: 'EU', mode: 'ffa', country: 'gr', agario_level: '5', aid: 'a1', first_name: 'F', last_name: 'L' },
        { id: 3, player_id: 'u2', session_id: 8, event_type: 'play_start', is_playing: 1, timestamp: sec - 30, nickname: 'Two', server: 's2', region: 'US', mode: '', country: 'de', agario_level: '', aid: null, first_name: null, last_name: null }]],
    [/^SELECT \(SELECT COUNT\(\*\) FROM player_profiles\)/, () => ({ total_players: 1, total_sessions: 2, total_events: 3, total_play_secs: 60 })],
    [/^SELECT player_id, first_nickname, first_name/, () => [{ player_id: 'u1', first_nickname: 'One' }]],
    [/^SELECT player_id, connected_at, disconnected_at/, () => [
        { player_id: 'u1', connected_at: sec - 7200, disconnected_at: sec - 3600 },
        { player_id: 'u2', connected_at: sec - 5000, disconnected_at: sec - 4000 }]],
    [/^SELECT MIN\(connected_at\) AS first/, () => ({ first: sec - 90000 })],
    [/^SELECT COUNT\(\*\) AS count FROM player_sessions/, () => ({ count: 0 })],
    [/^SELECT s\.player_id, s\.connected_at, \(SELECT MIN/, () => [
        { player_id: 'u1', connected_at: sec - 7200, first_connected: sec - 200000 },
        { player_id: 'ws:x', connected_at: sec - 5000, first_connected: sec - 5000 }]],
    [/^SELECT captured_at,payload/, () => [{ captured_at: sec - 3600, payload: JSON.stringify({ schema: 1, total: 2,
        build: { known: 1, versions: [{ version: '1.2.3', count: 1 }] }, loader: { known: 0, versions: [] },
        operations: { schema: 1, run: 'r', uptime: 10, sockets: 1, statsOk: 1, statsFailed: 0, processingMicros: 5, heartbeatTimeouts: 0, dbWriteErrors: 0, pressureRejects: 0 } }) }]],
    [/^INSERT INTO player_sessions/, () => ({ changes: 1, lastInsertRowid: 7 })],
    [/^UPDATE player_sessions SET disconnected_at/, () => ({ changes: 1, lastInsertRowid: 0 })]
];
function answer(sql: string, kind: string, a: unknown[]): unknown {
    const s = sql.replace(/\s+/g, ' ').trim();
    for (const [re, fn] of answers) if (re.test(s)) return fn(kind, a);
    return kind === 'run' ? { changes: 0, lastInsertRowid: 0 } : kind === 'all' ? [] : undefined;
}
class FakeDatabase {
    constructor(file: string) { rec(['db.open', path.basename(file)]); }
    pragma(source: string, opts?: unknown): unknown {
        rec(['db.pragma', source, opts]);
        return source === 'page_count' ? 10 : source === 'page_size' ? 4096 : undefined;
    }
    exec(sql: string): this { rec(['db.exec', short(sql)]); return this; }
    prepare(sql: string): Row {
        const run = (kind: string) => (...a: unknown[]): unknown => { rec(['sql.' + kind, short(sql), a]); return answer(sql, kind, a); };
        return { run: run('run'), get: run('get'), all: run('all') };
    }
    transaction<F extends (...a: never[]) => unknown>(fn: F): F { return fn; }
    close(): this { rec(['db.close']); return this; }
}

/* ws, http, geoip-lite, crypto */
interface FakeSocket {
    readyState: number;
    bufferedAmount: number;
    handlers: Record<string, (a?: unknown) => void>;
    sent: string[];
    on(name: string, fn: (a?: unknown) => void): void;
    send(data: Buffer, opts: unknown): void;
    terminate(): void;
    close(): void;
}
const wssHandlers: Record<string, (ws?: FakeSocket, req?: unknown) => void> = {};
const wsClients = new Set<FakeSocket>();
class FakeWebSocketServer {
    clients = wsClients;
    constructor(opts: unknown) { rec(['ws.server', opts]); }
    on(name: string, fn: (ws?: FakeSocket, req?: unknown) => void): this { wssHandlers[name] = fn; return this; }
    close(): void { rec(['ws.close']); }
}
let httpHandler: ((req: unknown, res: unknown) => void) | null = null;
const http = {
    createServer(fn: (req: unknown, res: unknown) => void) {
        httpHandler = fn;
        return { listen: (port: number, host: string, cb: () => void) => { rec(['http.listen', port, host]); cb(); }, close: () => rec(['http.close']) };
    }
};
const geo: Record<string, unknown> = {
    '5.5.5.5': { country: 'GR', region: 'I', city: 'Athens', timezone: 'Europe/Athens', eu: '1', area: 20, ll: [37.98, 23.72] }
};
let uuid = 0;
const stubs: Record<string, unknown> = {
    http, path, net: nodeNet,
    ws: { WebSocketServer: FakeWebSocketServer, WebSocket: { OPEN: 1 } },
    'better-sqlite3': FakeDatabase,
    'geoip-lite': { lookup: (ip: string) => geo[ip] || null },
    crypto: { randomUUID: () => 'uuid-' + ++uuid, timingSafeEqual: nodeCrypto.timingSafeEqual }
};

/* process, timers and clock */
const timers: Array<{ fn: () => void; ms: number }> = [];
const signals: Record<string, () => void> = {};
class FixedDate extends Date {
    constructor(...a: [] | [number]) { if (a.length) super(a[0]); else super(NOW); }
    static override now(): number { return NOW; }
}
const fakeProcess = {
    env: { MONITOR_KEY: 'secret' },
    on: (sig: string, fn: () => void) => { signals[sig] = fn; rec(['process.on', sig]); },
    uptime: () => 100,
    hrtime: { bigint: () => BigInt(0) },
    exit: (code: number) => rec(['process.exit', code])
};
const context = vm.createContext({
    process: fakeProcess, Buffer, URL, Date: FixedDate,
    console: { log: (...a: unknown[]) => rec(['log', ...a]), error: (...a: unknown[]) => rec(['error', ...a]) },
    setInterval: (fn: () => void, ms: number) => { timers.push({ fn, ms }); return { unref: () => rec(['unref', ms]) }; },
    clearInterval: (t: unknown) => rec(['clearInterval', typeof t])
});
const source = fs.readFileSync(FILE, 'utf8');
const wrapped = vm.runInContext(Module.wrap(source), context, { filename: FILE }) as
    (exports: object, require: (id: string) => unknown, module: { exports: object }, filename: string, dirname: string) => void;
const mod = { exports: {} as object }, initialExports = mod.exports;
const fakeRequire = (id: string): unknown => {
    if (!(id in stubs)) throw new Error('unexpected require ' + id);
    rec(['require', id]);
    return stubs[id];
};
wrapped.call(mod.exports, mod.exports, fakeRequire, mod, FILE, path.dirname(FILE));
const startup = log.splice(0);

check('requires exactly http, crypto, ws, better-sqlite3, path, net and geoip-lite',
    JSON.stringify(startup.filter(e => e[0] === 'require').map(e => e[1])) === '["http","crypto","ws","better-sqlite3","path","net","geoip-lite"]');
check('exports stay one empty object (no __esModule marker)', mod.exports === initialExports && Object.keys(mod.exports).length === 0 && !('__esModule' in mod.exports));
check('opens lm.db with WAL and busy timeout',
    startup.some(e => e[0] === 'db.open' && e[1] === 'lm.db') && startup.some(e => e[1] === 'journal_mode = WAL') && startup.some(e => e[1] === 'busy_timeout = 5000'));
check('creates the schema and adds missing columns', startup.filter(e => e[0] === 'db.exec').length === 9 &&
    startup.some(e => e[0] === 'db.exec' && String(e[1]).startsWith('ALTER TABLE players ADD COLUMN loader_version')) &&
    startup.some(e => e[0] === 'db.exec' && String(e[1]).startsWith('ALTER TABLE players ADD COLUMN features')));
check('relay server on 63051 with a 64 KiB message limit', startup.some(e => e[0] === 'ws.server' && JSON.stringify(e[1]) === '{"port":63051,"maxPayload":65536}'));
check('HTTP server listens on 0.0.0.0:63052', startup.some(e => e[0] === 'http.listen' && e[1] === 63052 && e[2] === '0.0.0.0'));
check('intervals: rate limit, heartbeat, cleanup, version samples', JSON.stringify(timers.map(t => t.ms)) === '[60000,30000,120000,60000]');
check('SIGTERM and SIGINT shut down', typeof signals.SIGTERM === 'function' && typeof signals.SIGINT === 'function');
check('startup log lines', JSON.stringify(startup.filter(e => e[0] === 'log').map(e => e[1])) === JSON.stringify([
    '[LM Server] HTTP KV store listening on port 63052', '[LM Server] Database: ' + path.join(path.dirname(FILE), 'lm.db'), '[LM Server] Starting...']));

/* HTTP */
interface Reply { status?: number; headers: Record<string, unknown>; body?: string | undefined }
function request(method: string, url: string, headers: Record<string, string> = {}, remoteAddress = '9.9.9.9'): Reply {
    const reply: Reply = { headers: {} };
    const res = {
        setHeader: (k: string, v: unknown) => { reply.headers[k] = v; },
        writeHead: (status: number, h?: Record<string, unknown>) => { reply.status = status; Object.assign(reply.headers, h || {}); },
        end: (body?: string) => { reply.body = body; }
    };
    httpHandler!({ method, url, headers, socket: { remoteAddress } }, res);
    rec(['http', method, url, reply]);
    return reply;
}
const json = (r: Reply): Row => JSON.parse(r.body || 'null') as Row;
const key = { 'x-monitor-key': 'secret' };
let r = request('OPTIONS', '/stats');
check('OPTIONS answers 204 with CORS headers', r.status === 204 && r.headers['Access-Control-Allow-Origin'] === '*' &&
    r.headers['Access-Control-Allow-Headers'] === 'username, password, content-type, x-monitor-key');
r = request('GET', '/stats', { 'x-monitor-key': 'wrong' });
check('/stats without the monitor key is 401', r.status === 401 && r.body === '{"error":"unauthorized"}' && r.headers['Cache-Control'] === 'no-store');
r = request('GET', '/stats', key);
const stats = json(r), players = stats.players as Row[];
check('/stats lists players with hidden country, known clan tag, builds, features and player ids', r.status === 200 && stats.online === 2 && stats.ws_connections === 0 &&
    players[0].country === 'un' && players[0].hidecountry === true && players[0].tagPlain === 'Clan' && players[0].name === 'F' && players[0].playerId === 'u1' &&
    players[0].game_build === '3.7091' && players[0].loader_version === '1.92' && players[0].features === 5 && players[1].country === 'de' && players[1].playerId === 'ws:s2' && players[1].skinURL === 'https://x/s.png' && players[1].aid === '' &&
    players[1].game_build === '' && players[1].loader_version === '' && players[1].features === 0, players);
check('/stats version analytics and health', JSON.stringify(stats.versionAnalytics) === '{"schema":1,"total":2,"build":{"known":1,"versions":[{"version":"1.2.3","count":1}]},"loader":{"known":0,"versions":[]}}' &&
    (stats.health as Row).statsOk === 1 && JSON.stringify((stats.health as Row).storage) === '{"sampledAt":100,"databaseBytes":40960}', stats.health);
r = request('GET', '/history/search?q=On', key);
check('/history/search fills the known clan tag', r.status === 200 && JSON.parse(r.body || '')[0].tagPlain === 'Clan' && log.some(e => e[0] === 'sql.all' && JSON.stringify(e[2]) === '[{"q":"%On%"}]'));
r = request('GET', '/history/play-sessions?player=u1', key);
const plays = JSON.parse(r.body || '[]') as Row[];
check('/history/play-sessions pairs events per connection', plays.length === 2 && plays[0].player_id === 'u2' && plays[0].incomplete === true && plays[0].ended_at === null &&
    plays[1].duration_secs === 60 && plays[1].name === 'F L', plays);
r = request('GET', '/history/population?days=2', key);
check('/history/population rejects other windows', r.status === 400 && r.body === '{"error":"Supported windows: 1, 7 or 30 days"}');
r = request('GET', '/history/population?days=1', key);
const pop = json(r);
check('/history/population aggregates sessions, retention and samples', r.status === 200 && pop.sessions === 2 && pop.unique === 2 && pop.peak === 2 &&
    (pop.hours as Row[]).length === 24 && (pop.retention as Row).newIds === 0 && (pop.retention as Row).returningIds === 1 && (pop.retention as Row).excludedEphemeral === 1 &&
    ((pop.versionHistory as Row).days as Row[])[1].samples === 1, { sessions: pop.sessions, unique: pop.unique, peak: pop.peak });
r = request('GET', '/history/stats', key);
check('/history/stats adds the top players', r.status === 200 && json(r).total_players === 1 && (json(r).top_players as Row[]).length === 1);
r = request('GET', '/history/ip-info?ip=5.5.5.5', key);
check('/history/ip-info locates the address locally', r.status === 200 && JSON.stringify(json(r).geo) === '{"country":"gr","region":"I","city":"Athens","timezone":"Europe/Athens","eu":true,"accuracy_km":20}');
r = request('GET', '/history/what', key);
check('/history lists its endpoints', r.status === 200 && (json(r).endpoints as string[]).length === 7);
{
    const guesser = '198.51.100.7';
    const answers: number[] = [];
    for (let i = 0; i < 61; i++) answers.push(request('GET', i % 2 ? '/history/stats' : '/stats', { 'x-monitor-key': 'guess' + i }, guesser).status || 0);
    check('wrong monitor keys: 60 answer 401, the 61st inside 10 minutes answers 429', answers.slice(0, 60).every(s => s === 401) && answers[60] === 429, answers.slice(58));
    r = request('GET', '/stats', key, guesser);
    check('a limited address gets 429 even with the right key', r.status === 429 && r.body === '{"error":"too many requests"}' && r.headers['Retry-After'] === '600');
    r = request('GET', '/stats', key);
    check('other addresses are not limited', r.status === 200);
}
r = request('GET', '/nothing');
check('other paths are 404', r.status === 404 && r.body === 'Not Found');

/* relay */
function connect(headers: Record<string, string>, remoteAddress = '::ffff:7.7.7.7'): FakeSocket {
    const ws: FakeSocket = {
        readyState: 1, bufferedAmount: 0, handlers: {}, sent: [],
        on(name, fn) { this.handlers[name] = fn; },
        send(data, opts) { this.sent.push(data.toString()); rec(['ws.send', data.toString(), opts]); },
        terminate() { rec(['ws.terminate']); this.handlers.close!(); },
        close() { rec(['ws.closeSocket']); this.handlers.close!(); }
    };
    wsClients.add(ws);
    wssHandlers.connection!(ws, { headers, socket: { remoteAddress } });
    return ws;
}
const message = (ws: FakeSocket, m: unknown): void => ws.handlers.message!(Buffer.from(JSON.stringify(m)));
const runs = (): unknown[][] => log.filter(e => e[0] === 'sql.run');
log.length = 0;
const storedIP = (headers: Record<string, string>, remoteAddress: string, id: string): unknown => {
    const sock = connect(headers, remoteAddress);
    log.length = 0;
    message(sock, { type: 'update_details', id, data: { nickname: 'N', server: 'srv', isPlaying: false } });
    const row = (runs().find(e => String(e[1]).startsWith('INSERT INTO players'))?.[2] as Row[] | undefined)?.[0];
    sock.handlers.close!();
    wsClients.delete(sock);
    return row && row.ip_address;
};
let ip = storedIP({ 'x-forwarded-for': '1.2.3.4', 'cf-connecting-ip': '5.6.7.8', 'x-real-ip': '1.2.3.4' }, '203.0.113.9', 'direct1');
check('a direct client is stored by its own address (spoofed X-Forwarded-For, CF-Connecting-IP, X-Real-IP ignored)', ip === '203.0.113.9', ip);
ip = storedIP({ 'x-forwarded-for': 'spoof, 9.9.9.9' }, '127.0.0.1', 'proxied1');
check("behind the local proxy the right-most untrusted X-Forwarded-For entry is stored ('spoof, 9.9.9.9' -> 9.9.9.9)", ip === '9.9.9.9', ip);
ip = storedIP({ 'x-forwarded-for': '1.1.1.1, 9.9.9.9, 127.0.0.1', 'cf-connecting-ip': '5.6.7.8' }, '::1', 'proxied2');
check('trusted hops are skipped and CF-Connecting-IP is ignored unless LM_CLOUDFLARE=1', ip === '9.9.9.9', ip);
ip = storedIP({ 'x-real-ip': '8.8.4.4' }, '::ffff:127.0.0.1', 'proxied3');
check('behind the local proxy without X-Forwarded-For, X-Real-IP is used', ip === '8.8.4.4', ip);
log.length = 0;
const ws = connect({ 'x-forwarded-for': '1.2.3.4, 5.5.5.5' }, '::ffff:127.0.0.1');
message(ws, { type: 'update_details', id: 'sid\u00011', data: { nickname: ' Nick\u0002 ', server: 'wss://x?r=EU-London&m=:teams', tag: 'Clan', isPlaying: true,
    agarioUID: 'u1', AID: 'a1', hidecountry: 0, gameBuild: '1.2.3', loaderVersion: 'beta', skinURL: 's', features: 7 } });
let w = runs();
const upsert = w[0][2] as Row[];
check('update_details writes the live row (sanitized, hashed tag, normalized versions and features)', String(w[0][1]).startsWith('INSERT INTO players') &&
    JSON.stringify(upsert[0]) === JSON.stringify({ session_id: 'sid1', nickname: 'Nick', server: 'wss://x?r=EU-London&m=:teams', tag: fnv('Clan'), tag_plain: 'Clan', aid: 'a1',
        hidecountry: 0, userfirstname: '', userlastname: '', agario_uid: 'u1', agario_level: '', ip_address: '5.5.5.5', country: 'gr', is_playing: 1, skin_url: 's',
        game_build: '1.2.3', loader_version: '', features: 7 }), upsert[0]);
check('first update creates profile, history session and connect event', w.map(e => String(e[1]).split(' ').slice(0, 3).join(' ')).join('|') ===
    'INSERT INTO players|INSERT INTO player_profiles|INSERT INTO player_sessions|UPDATE player_profiles SET|INSERT INTO player_events' &&
    JSON.stringify(w[4][2]) === JSON.stringify([{ player_id: 'u1', session_id: 7, event_type: 'connect', nickname: 'Nick', tag: fnv('Clan'), tag_plain: 'Clan',
        server: 'wss://x?r=EU-London&m=:teams', region: 'EU-London', mode: 'teams', is_playing: 1, agario_level: '', country: 'gr' }]), w);
log.length = 0;
message(ws, { type: 'update_details', id: 'sid1', data: { nickname: 'Other', server: 'wss://x?r=EU-London&m=:teams', tag: 'Clan', isPlaying: false, agarioUID: 'u1' } });
w = runs();
check('a later update logs play_stop and nick_change', w.filter(e => String(e[1]).startsWith('INSERT INTO player_events')).map(e => (e[2] as Row[])[0].event_type).join() === 'play_stop,nick_change');
log.length = 0;
message(ws, { type: 'search', data: 'x' });
const packet = ws.sent[ws.sent.length - 1] as string;
const list = JSON.parse(packet) as Row;
check('search answers players_list with hidden countries masked', list.type === 'players_list' && JSON.stringify(list.data) === JSON.stringify([
    { nickname: 'Hidden', server: 's', agario_level: '', country: 'un', isPlaying: true, updated: sec, hidecountry: true, extra: { ip_info: { country: 'un' } } },
    { nickname: 'Shown', server: 's', agario_level: '9', country: 'de', isPlaying: false, updated: sec, hidecountry: false, extra: { ip_info: { country: 'de' } } }]) &&
    log.some(e => e[0] === 'ws.send' && JSON.stringify(e[2]) === '{"binary":false}'), list);
check('players_list publishes no clan tag or private features (no tag key, no "h:" hash, no tag_plain, no features)', (list.data as Row[]).every(p => !('tag' in p) && !('tagPlain' in p) && !('features' in p)) &&
    !packet.includes('h:') && !packet.includes('tag_plain') && !packet.includes('Clan') && !packet.includes('"features"') &&
    log.some(e => e[0] === 'sql.all' && /^SELECT nickname, server, agario_level/.test(String(e[1]))), packet);
log.length = 0;
timers[1].fn();
check('heartbeat pings', ws.sent[ws.sent.length - 1] === '{"type":"ping"}');
message(ws, { type: 'pong' });
check('pong after a ping refreshes the live row', runs().some(e => String(e[1]).startsWith('UPDATE players SET updated') && JSON.stringify(e[2]) === '["sid1"]'));
log.length = 0;
message(ws, 'not an object');
ws.handlers.message!(Buffer.from('{bad json'));
check('malformed messages are ignored', log.length === 0);
ws.handlers.close!();
w = runs();
check('close deletes the live row, closes the session and logs disconnect', w.map(e => String(e[1]).split(' ').slice(0, 3).join(' ')).join('|') ===
    'DELETE FROM players|UPDATE player_sessions SET|INSERT INTO player_events' && (w[2][2] as Row[])[0].event_type === 'disconnect');
log.length = 0;
const ws2 = connect({});
signals.SIGTERM();
signals.SIGINT();
check('shutdown finalizes connections, closes servers and database once, then exits', log.filter(e => e[0] === 'db.close').length === 1 &&
    log.filter(e => e[0] === 'process.exit').length === 1 && log.some(e => e[0] === 'ws.close') && log.some(e => e[0] === 'http.close') &&
    log.some(e => e[0] === 'ws.closeSocket') && ws2.readyState === 1);

/* the first-party players_list readers must not depend on the tag the relay no longer sends */
function block(text: string, marker: string): string {
    const at = text.indexOf(marker);
    if (at < 0) return '';
    const open = text.indexOf('{', at + marker.length - 1);
    let depth = 0;
    for (let i = open; i < text.length; i++) {
        if (text[i] === '{') depth++;
        else if (text[i] === '}' && --depth === 0) return text.slice(at, i + 1);
    }
    return '';
}
const readsTag = /\.tag\b|\[\s*['"`]tag['"`]\s*\]/;
const snez = fs.readFileSync(path.join(ROOT, 'LMexpress/modules/server/snez-relay.js'), 'utf8');
const snezBlocks = ['function parseSnezPlayerRecord(', 'onMessage: function', 'updatePlayers: function'].map(m => block(snez, m));
check('snez-relay.js players_list handlers read no .tag', snezBlocks.every(b => b.length > 0 && !readsTag.test(b)), snezBlocks.map(b => b.length));
const delta = fs.readFileSync(path.join(ROOT, 'LMexpress/addons/LmAddonForDelta.user.js'), 'utf8');
const deltaBlocks = ['if (data.type === "players_list")', 'function refreshHUD('].map(m => block(delta, m));
check('LmAddonForDelta.user.js players_list handler and its search read no .tag', deltaBlocks.every(b => b.length > 0 && !readsTag.test(b)), deltaBlocks.map(b => b.length));

if (TRACE) console.log(JSON.stringify({ timers: timers.map(t => t.ms), full }, null, 1));
else console.log(fail ? fail + ' failed' : 'lmserver ok');
process.exitCode = fail ? 1 : 0;
