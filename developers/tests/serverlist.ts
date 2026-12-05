/* Server list (agar.io scan) counting checks: the helpers are taken from ogario/ogario.v4.js.
 * The player count comes from the whole leaderboard (53/54), not the 20-player minimap list.
 * node developers/tests/serverlist.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import mbplayers = require('./lib/mbplayers');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js')));
function grab(name: string): string {
    const i = src.indexOf('    function ' + name + '(');
    if (i < 0) throw Error(name + ' not found');
    let d = 0;
    const j = src.indexOf('{', i);
    for (let k = j; k < src.length; k++) {
        if (src[k] === '{') d++;
        else if (src[k] === '}' && !--d) return src.slice(i, k + 1);
    }
    throw Error(name + ' unbalanced');
}
/* lmT with the English texts of the language packs (developers/i18n/src), as on the page */
const lmEn: Record<string, string> = {};
fs.readdirSync(path.join(__dirname, '..', 'i18n', 'src')).forEach((f) => {
    const a = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'i18n', 'src', f), 'utf8')) as Record<string, { en: string }>;
    Object.keys(a).forEach((k) => { lmEn[k] = a[k].en; });
});
const lmT = (k: string, v?: unknown): string => (k in lmEn
    ? String(lmEn[k]).replace(/{([A-Za-z0-9_]+)}/g, (m, n: string) =>
        (v != null && typeof v !== 'object' ? (n === '0' ? String(v) : m) : (v && (v as Record<string, unknown>)[n] != null ? String((v as Record<string, unknown>)[n]) : m)))
    : k);

interface SbFns {
    sbReadLeaderboardNicks(buf: Uint8Array): string[] | null;
    sbSplitBots(n: string[]): { players: number; bots: number };
    sbPopulationText(p: number, b: number): string;
    sbNameSet(n: string[]): string[];
    sbSameArena(a: string[], ta: number, b: string[], tb: number): boolean;
}
const ctx = { TextDecoder, lmT };
vm.createContext(ctx);
vm.runInContext(['sbPlayers', 'sbPopulationText', 'sbSplitBots', 'sbReadCString', 'sbReadLeaderboardNicks', 'sbReadPopulation', 'sbNameSet', 'sbSameArena'].map(grab).join('\n'), ctx);
const S = ctx as unknown as SbFns;

const enc = (s: string): number[] => Array.from(Buffer.from(s, 'utf8'));
/* flags 2|4: nick + id */
const rec = (nick: string): number[] => [6].concat(enc(nick), [0], [1, 0, 0, 0]);
const lb = (op: number, nicks: string[]): Uint8Array => Uint8Array.from([op].concat(op === 54 ? [0, 0] : [], ...nicks.map(rec)));
let failed = 0;
const check = (name: string, ok: boolean): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) failed++; };

const names: string[] = [];
for (let i = 0; i < 74; i++) names.push('p' + i);
for (let i = 0; i < 27; i++) names.push('bot');
const n = S.sbReadLeaderboardNicks(lb(53, names));
check('53: every record read (101)', !!n && n.length === 101);
const sp = S.sbSplitBots(n!);
check('players and bots split as the footer does (74 + 27)', sp.players === 74 && sp.bots === 27);
check('text', S.sbPopulationText(74, 27) === '74 players · 27 bots' && S.sbPopulationText(1, 0) === '1 player');
check('two players with the same name stay players', S.sbSplitBots(['a', 'a', 'b']).players === 3);
check('54 with its uint16 header', (S.sbReadLeaderboardNicks(lb(54, ['x', 'y'])) || []).length === 2);
check('empty leaderboard: 0', (S.sbReadLeaderboardNicks(Uint8Array.of(53)) || ['1']).length === 0);
check('cut-short record: null', S.sbReadLeaderboardNicks(lb(53, ['abc']).slice(0, 6)) === null);
check('other opcodes: null', S.sbReadLeaderboardNicks(Uint8Array.of(69, 0, 0)) === null);
check('unnamed record (flags 4 only)', (S.sbReadLeaderboardNicks(Uint8Array.of(53, 4, 1, 0, 0, 0)) || []).join() === '');
/* one arena under two addresses: mostly the same named players at about the same time */
const boardA = names.slice(0, 40), boardB = names.slice(3, 45);
const setA = S.sbNameSet(boardA), setB = S.sbNameSet(boardB);
check('name set drops bot groups and unnamed cells', S.sbNameSet(['', '', '', 'x', 'bot', 'bot', 'bot']).join() === 'x');
check('same players a minute apart: same arena', S.sbSameArena(setA, 1000, setB, 61000));
check('same players 5 minutes apart: not judged', !S.sbSameArena(setA, 1000, setB, 301000));
check('different players: different arenas', !S.sbSameArena(setA, 1000, S.sbNameSet(names.slice(40, 74)), 1000));
check('fewer than 5 names: not judged', !S.sbSameArena(['a', 'b', 'c'], 1, ['a', 'b', 'c'], 1));
/* The finder row is the list and the Scan button only (no status line under it): sbEnsureUI,
 * sbRender and sbCheckJoin run on small fakes. Scanning shows on the button (Stop, red, stop
 * icon); a failed scan is in the button's tooltip and a failed join is a toast. */
interface SbEl {
    id: string;
    style: Record<string, string>;
    className: string;
    title: string;
    textContent: string;
    innerHTML?: string;
    tagName?: string;
    disabled: boolean;
    options: unknown[];
    children: SbEl[];
    parentNode?: SbEl;
    _ls: Record<string, unknown>;
    querySelector?: (q: string) => SbEl | null;
    addEventListener(t: string, f: unknown): void;
    appendChild(c: SbEl): SbEl;
    insertBefore(c: SbEl): SbEl;
    removeChild(c: SbEl): SbEl;
}
{
    const made: SbEl[] = [], toasts: string[] = [];
    const el = (id: string): SbEl => ({
        id, style: {}, className: '', title: '', textContent: '', disabled: false, options: [], children: [], _ls: {},
        addEventListener(t, f) { this._ls[t] = f; },
        appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
        insertBefore(c) { return this.appendChild(c); },
        removeChild(c) { this.children = this.children.filter(x => x !== c); return c; }
    });
    const info = el('server-info');
    const parts: Record<string, SbEl> = { '#lm-server-list': el('lm-server-list'), '#lm-server-scan': el('lm-server-scan') };
    const span = el(''), icon = el('');
    parts['#lm-server-scan'].querySelector = (q) => (q === 'span' ? span : q === 'i' ? icon : null);
    const doc = {
        head: el('head'), documentElement: el('html'), activeElement: null,
        getElementById: (id: string) => (id === 'server-info' ? info : id === 'lm-server-list-row' ? made.find(r => r.parentNode === info) || null : null),
        createElement: (t: string) => { const r = el(''); r.tagName = t; if (t === 'div') made.push(r); r.querySelector = (q) => parts[q] || null; return r; }
    };
    const rctx: {
        document: typeof doc;
        window: { toastr: { warning(m: string): void } };
        toastr: { warning(m: string): void } | null;
        lmT: typeof lmT;
        JSON: JSON; Date: DateConstructor; Array: ArrayConstructor; String: StringConstructor;
        _lmTH: (k: string) => string; _lmG2Tag: () => string;
        SB: { joinTimeoutMs: number }; SB_MODE_LABELS: Record<string, string>;
        sbScan: { running: boolean; key: string; error: string };
        sbJoin: { host: string; key: string; alias: string; startedAt: number } | null;
        sbLastSignature: string;
        sbBuildItems(): Array<{ value: string; text: string; title: string; current: boolean }>;
        sbRegionLabel(): string;
        sbStartScan(): void; sbCancelScan(): void; sbRequestJoin(): void; sbRefreshCounts(): void;
        sbRender?: (live: Record<string, unknown>) => void;
    } = {
        document: doc, window: { toastr: { warning: (m) => { toasts.push(m); } } }, toastr: null, lmT, JSON, Date, Array, String,
        _lmTH: (k) => lmEn[k] || k, _lmG2Tag: () => '[Servers] ',
        SB: { joinTimeoutMs: 15000 }, SB_MODE_LABELS: { ':ffa': 'FFA' },
        sbScan: { running: false, key: 'eu|ffa', error: '' }, sbJoin: null, sbLastSignature: '',
        sbBuildItems: () => [{ value: 'h1', text: '★ London 3 · 19 players · You are here', title: '', current: true }],
        sbRegionLabel: () => 'London', sbStartScan() {}, sbCancelScan() {}, sbRequestJoin() {}, sbRefreshCounts() {}
    };
    rctx.toastr = rctx.window.toastr;
    vm.createContext(rctx);
    /* sbEscHtml takes the engine's _lmG1e (stats/history-badges.js; here without its owner module, with the same output) */
    vm.runInContext((/^function _lmG1e\(s\) \{.*$/m.exec(_lmReadSource('LMexpress/engine/core/stats/history-badges.js')) || [''])[0], rctx);
    vm.runInContext(['sbEscHtml', 'sbWarn', 'sbInstallStyles', 'sbEnsureUI', 'sbFillOption', 'sbRender', 'sbCheckJoin'].map(grab).join('\n'), rctx);
    const live = { key: 'eu|ffa', region: 'eu', mode: ':ffa', visible: true, scannable: true, connected: true, alive: false };
    rctx.sbRender!(live);
    const row = made[0];
    const btn = parts['#lm-server-scan'];
    check('row: list and Scan button, no status line', !!(row && /id="lm-server-list"/.test(row.innerHTML || '') && /id="lm-server-scan"/.test(row.innerHTML || '') && !/lm-server-status/.test((row.innerHTML || '') + doc.head.children.map(c => c.textContent).join(''))));
    check('idle: Scan, search icon, no counts-refresh text anywhere', span.textContent === lmEn['game2.sbScan'] && icon.className === 'fa fa-search' && btn.className === 'btn btn-primary' && !/refresh/i.test((row.innerHTML || '') + btn.title));
    rctx.sbScan.running = true;
    rctx.sbRender!(live);
    check('scanning: the button is Stop, red, stop icon', span.textContent === lmEn['game2.sbStop'] && btn.className === 'btn btn-danger' && icon.className === 'fa fa-stop' && btn.title === lmEn['game2.sbStopTip']);
    rctx.sbScan.running = false; rctx.sbScan.error = lmEn['game2.sbNoAnswer'];
    rctx.sbRender!(live);
    check('a failed scan: the reason in the button tooltip', btn.title.split('\n').pop() === lmEn['game2.sbNoAnswer'] && span.textContent === lmEn['game2.sbScan']);
    rctx.sbJoin = { host: 'h2', key: 'eu|ffa', alias: 'London 5', startedAt: Date.now() - 20000 };
    vm.runInContext('sbCheckJoin({ key: "eu|ffa", currentHost: "h1", connected: true })', rctx);
    check('a join that timed out: a toast names the server', toasts.length === 1 && toasts[0].indexOf('London 5') > 0 && rctx.sbJoin === null);
}
/* Stopping the probes (server switch, region change, alive): each cancel ends in sbProbeDone ->
 * sbPumpProbes; it must not start the queued probes (sbJoin is set only after the stop), so no
 * probe socket outlives the switch. sbStopProbes / sbPumpProbes / sbProbeDone run on a fake probe. */
interface ProbeEntry { host: string; listKey: string; queued: boolean; active: boolean; fails: number; open?: boolean }
{
    const started: string[] = [];
    const pctx: {
        Date: DateConstructor; Array: ArrayConstructor; Set: SetConstructor; Map: MapConstructor;
        SB: { probeConcurrency: number; offlineAfterFails: number };
        sbCurrent: { host: string }; sbJoin: unknown;
        sbLists: Map<string, { key: string; servers: Map<string, ProbeEntry> }>;
        sbContext: () => { scannable: boolean; alive: boolean; key: string; currentHost: string };
        document: { hidden: boolean }; sbRender(): void;
        sbProbe: { frame: unknown; queue: ProbeEntry[]; active: number; cancels: Set<() => void>; lastCycle: number };
        sbRunProbe?: (entry: ProbeEntry, done: (res: { ok: boolean; reason: string }) => void) => void;
    } = {
        Date, Array, Set, Map,
        SB: { probeConcurrency: 4, offlineAfterFails: 3 }, sbCurrent: { host: '' }, sbJoin: null,
        sbLists: new Map(), sbContext: () => ({ scannable: true, alive: false, key: 'eu|ffa', currentHost: 'h0' }),
        document: { hidden: false }, sbRender() {},
        sbProbe: { frame: null, queue: [], active: 0, cancels: new Set(), lastCycle: 0 }
    };
    /* a probe: open until cancelled (as sbRunProbe, its cancel reports 'cancelled' through done) */
    pctx.sbRunProbe = (entry, done) => {
        started.push(entry.host);
        const cancel = () => { pctx.sbProbe.cancels.delete(cancel); entry.open = false; done({ ok: false, reason: 'cancelled' }); };
        entry.open = true;
        pctx.sbProbe.cancels.add(cancel);
    };
    vm.createContext(pctx);
    vm.runInContext(['sbProbeAllowed', 'sbPumpProbes', 'sbProbeDone', 'sbStopProbes'].map(grab).join('\n'), pctx);
    const servers = new Map<string, ProbeEntry>(), entries: ProbeEntry[] = [];
    for (let i = 1; i <= 8; i++) {
        const e: ProbeEntry = { host: 'h' + i, listKey: 'eu|ffa', queued: true, active: false, fails: 0 };
        servers.set(e.host, e); entries.push(e);
    }
    pctx.sbLists.set('eu|ffa', { key: 'eu|ffa', servers });
    pctx.sbProbe.queue = entries.slice();
    vm.runInContext('sbPumpProbes()', pctx);
    check('probes: 4 at once, 4 queued', started.length === 4 && pctx.sbProbe.queue.length === 4 && pctx.sbProbe.active === 4);
    vm.runInContext('sbStopProbes()', pctx);
    check('stopping the probes starts none of the queued ones (no probe socket outlives a server switch)',
        started.length === 4 && entries.every((e) => !e.open && !e.queued && !e.active) && pctx.sbProbe.active === 0 &&
        pctx.sbProbe.queue.length === 0 && pctx.sbProbe.cancels.size === 0);
}
/* the server token in the URL and the box (createServerToken / recreateWS): an arena token is
 * base36 of the packed region + IP, at most 7 characters; a longer bare name such as 'localhost'
 * was decoded as one and joined a random arena */
{
    const method = (name: string): string => {
        const i = src.indexOf('        ' + name + '(');
        if (i < 0) throw Error(name + ' not found');
        let d = 0;
        for (let k = src.indexOf('{', i); k < src.length; k++) {
            if (src[k] === '{') d++;
            else if (src[k] === '}' && !--d) return src.slice(i + 8, k + 1);
        }
        throw Error(name + ' unbalanced');
    };
    const a = src.indexOf('const ranges'), b = src.indexOf('];', src.indexOf('const awsRegions')) + 2;
    const ca = src.indexOf('/* lm-server-codec:begin */'), cb = src.indexOf('/* lm-server-codec:end */', ca);
    const codecSrc = ca >= 0 && cb > ca ? '\n' + src.slice(ca, cb + '/* lm-server-codec:end */'.length) : '';
    const tctx: { window: Record<string, unknown>; $: () => { val(): void } } = { window: {}, $: () => ({ val() { } }) };
    vm.createContext(tctx);
    vm.runInContext(src.slice(a, b) + codecSrc + '\nvar replayJoinSeq = 0, _lmPendingReplay = null;\nvar app = { serverToken: "", ' + method('recreateWS') + ',\n' + method('createServerToken') + '\n};', tctx);
    const app = vm.runInContext('app', tctx) as {
        ws?: string; serverToken: string; serverArena?: string;
        flushData?(): void; flushCells?(): void;
        createServerToken(): void; recreateWS(tok: string): string;
    };
    const arena = 'wss://web-arenas-live-v25-0.agario.miniclippt.com/eu-west-2/18-200-7-41';
    app.ws = arena; app.serverToken = 'same'; app.serverArena = '';
    /* only the token (the server-change half needs the page) */
    app.flushData = app.flushCells = () => { }; tctx.window.LMEvents = { _has: () => false };
    app.createServerToken();
    const tok = app.serverToken;
    check('an arena URL gives a 7-character token that opens the same arena (' + tok + ')', /^[a-z0-9]{7}$/.test(tok) && app.recreateWS(tok) === arena);
    check('localhost: the local server on port 8080, not an arena', app.recreateWS('localhost') === 'ws://localhost:8080');
    check('localhost:3000 and 127.0.0.1:8080: ws:// as typed', app.recreateWS('localhost:3000') === 'ws://localhost:3000' && app.recreateWS('127.0.0.1:8080') === 'ws://127.0.0.1:8080');
    check('a bare host name longer than a token: that host, not an arena', app.recreateWS('myserver') === 'wss://myserver');
}
/* Who is alive (ctx.alive: the "Leave this game?" question before a join, probes and scans held):
 * the one rule, lmMbLiving of mb-players.js. A Full Map tile or the in-game spectator (player
 * false) is a window.spects entry too and never a player of ours, whatever its active flag. */
{
    const actx: { window?: unknown; legendmod?: { play: boolean }; spects?: unknown[] } = {};
    actx.window = actx;
    vm.createContext(actx);
    mbplayers.living(actx);
    vm.runInContext(['sbAnyoneAlive', 'sbContext'].map(grab).join('\n'), actx);
    const alive = (play: boolean, spects: unknown[]): boolean => {
        actx.legendmod = { play }; actx.spects = spects;
        return Boolean(vm.runInContext('sbContext().alive', actx));
    };
    check('alive: nobody plays, a Full Map tile and the spectator active: not alive (no leave question, probes run)',
        alive(false, [{ number: 3, player: false, active: true }, { number: 0, player: false, active: true }]) === false);
    check('alive: the main player plays', alive(true, []) === true);
    check('alive: a multibox unit lives', alive(false, [{ number: 3, player: false, active: true }, { number: 2, player: true, active: true }]) === true);
    check('alive: a dead multibox unit', alive(false, [{ number: 2, player: true, active: false }]) === false);
    check('alive: sbAnyoneAlive asks lmMbLiving (no local copy of the rule)', /lmMbLiving\(\) > 0/.test(grab('sbAnyoneAlive')) && !/spects/.test(grab('sbAnyoneAlive')));
}
console.log(failed ? failed + ' check(s) failed' : 'all server list checks passed');
process.exit(failed ? 1 : 0);
