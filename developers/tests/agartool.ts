/* AgarTool team (ogario/modules/agartool.js), the real module in a fake page, no network:
 * - option off: no socket, no timer; on: one socket to minimap.agartool.io, only on agar.io
 * - strings are UTF-8 ending in a 0 byte: the server's real hello answer 9b "4-1991" 00 gives our id,
 *   then the room join 9d tag arena (the token of live-arena-<token>.agar.io, else the address)
 * - our state 0xa1 carries only what changed; positions in world units (lmTeamScale)
 * - AgarTool players become teammates (team list, minimap): position / scale, a player standing
 *   still stays alive, one who is also on the Legend Mod relay (ogIds) is shown once, a left one goes
 * - chat both ways: typed lines go out (not Legend Mod codes), AgarTool lines are shown, our own
 *   echo is dropped when the relay already showed the line, muted players stay hidden
 * - 20 enable / disable cycles with socket drops leave no socket, retry timeout or tick interval
 *   (counted in a resource ledger, lib/resource-ledger.ts, LC-5)
 * node developers/tests/agartool.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import fs = require('fs');
import path = require('path');
import vm = require('vm');
import ledger = require('./lib/resource-ledger');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;

const repo = path.resolve(__dirname, '..', '..');
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/modules/' + 'agartool.js'));
let fail = 0;
function check(name: string, ok: boolean, info?: unknown): void {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : ' -> ' + JSON.stringify(info)));
    if (!ok) fail++;
}
const nul = (s: string): number[] => Array.from(Buffer.from(s, 'utf8')).concat(0);
const u32 = (n: number): number[] => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const buf = (arr: number[]): ArrayBuffer => new Uint8Array(arr).buffer;

interface FakeWsInstance {
    url: string;
    readyState: number;
    sent: number[][];
    closed?: boolean;
    onopen?: () => void;
    onmessage?: (ev: { data: ArrayBuffer }) => void;
    send(b: ArrayBufferLike): void;
    close(): void;
}
interface TeamEntry {
    id: string | number;
    nick: string;
    skinID?: unknown;
    skinURL?: unknown;
    alive: boolean;
    mass?: number;
    updateTime?: number | null;
    color?: string | null;
    x?: number;
    y?: number;
}
interface PageOpts {
    on: boolean;
    tag?: string;
    integrity?: boolean;
    ws?: string;
}
interface AgarToolApi {
    status(): { id: string; on?: boolean; open?: boolean };
    sendChat(msg: string, relayed: boolean): boolean;
}
interface PageEnv {
    w: {
        ogario: { play: boolean; playerMass: number };
        legendmod: {
            integrity: boolean;
            ws: string;
            play?: boolean;
            playerCells?: Array<Record<string, unknown>>;
            viewXTrue?: number;
            viewYTrue?: number;
            playerX?: number;
            playerY?: number;
            playerMass?: number;
        };
        defaultmapsettings: { agarToolTeam: boolean };
        spects?: Array<{ number: number; player: boolean; active?: boolean; playerCellIDs?: number[]; playerX?: number; playerY?: number; playerMass?: number }>;
        multiboxPlayerEnabled?: number | null;
        application: {
            teamPlayers: TeamEntry[];
            playerID: number;
            muted: Record<string, boolean>;
            [k: string]: unknown;
        };
        LMAgarTool?: AgarToolApi;
        [k: string]: unknown;
    };
    sockets: FakeWsInstance[];
    timers: Array<(() => void) | null>;
    intervals: Array<(() => void) | null>;
    shown: Array<[unknown, ...unknown[]]>;
    listeners: Record<string, (ev: { key: string; value: unknown }) => void>;
    els: Record<string, { value: string }>;
    at: AgarToolApi;
}

/* extra: page globals that replace the fakes below (the resource ledger's timers and WebSocket) */
function page(opts: PageOpts, extra?: Record<string, unknown>): PageEnv {
    const sockets: FakeWsInstance[] = [], timers: Array<(() => void) | null> = [], intervals: Array<(() => void) | null> = [], shown: Array<[unknown, ...unknown[]]> = [];
    const listeners: Record<string, (ev: { key: string; value: unknown }) => void> = {};
    class FakeWS implements FakeWsInstance {
        url: string;
        readyState = 0;
        sent: number[][] = [];
        closed?: boolean;
        constructor(url: string) { this.url = url; sockets.push(this); }
        send(b: ArrayBufferLike): void { this.sent.push(Array.from(new Uint8Array(b))); }
        close(): void { this.readyState = 3; this.closed = true; }
    }
    class MinimapCell {
        id: string | number;
        nick: string;
        skinID: unknown;
        skinURL: unknown;
        alive = false;
        mass = 0;
        updateTime: number | null = null;
        color: string | null = null;
        x?: number;
        y?: number;
        constructor(id: string | number, nick: string, skinID: unknown, skinURL: unknown) {
            this.id = id; this.nick = nick; this.skinID = skinID; this.skinURL = skinURL;
        }
        setColor(): void { this.color = '#ffffff'; }
        setPosition(x: number, y: number): void { this.x = x; this.y = y; }
    }
    const els: Record<string, { value: string }> = { clantag: { value: opts.tag == null ? 'ΛΜ' : opts.tag }, nick: { value: 'Me' }, skin: { value: '' } };
    const w: PageEnv['w'] = {
        WebSocket: FakeWS, TextEncoder, TextDecoder, JSON, Math, Number, Date, Array, Object, String, Map, RangeError, DataView, Uint8Array,
        console: { warn: (...a: unknown[]) => shown.push(['warn', a.join(' ')]) },
        setInterval: (f: () => void, _ms: number) => { intervals.push(f); return intervals.length; },
        clearInterval: (id: number) => { intervals[id - 1] = null; },
        setTimeout: (f: () => void) => { timers.push(f); return timers.length; },
        clearTimeout: (id: number) => { if (id) timers[id - 1] = null; },
        document: { getElementById: (id: string) => els[id] || null },
        defaultmapsettings: { agarToolTeam: !!opts.on },
        legendmod: { integrity: opts.integrity !== false, ws: opts.ws || 'wss://live-arena-1q2w3e.agar.io:443' },
        ogarcopythelb: { nick: 'Me' },
        ogario: { play: true, playerMass: 123 },
        minimapCell: MinimapCell,
        LMEvents: { on: (name: string, f: (ev: { key: string; value: unknown }) => void) => { listeners[name] = f; } },
        application: {
            teamPlayers: [], playerID: 77, muted: {},
            lmTeamScale: (axis: number) => (axis ? 1.01 : 0.99),
            getPlayerX: () => 100, getPlayerY: () => -200,
            checkPlayerID(this: { teamPlayers: TeamEntry[] }, id: string | number) { for (let i = 0; i < this.teamPlayers.length; i++) if (this.teamPlayers[i].id === id) return i; return null; },
            checkSkinURL: (u: string) => (/^https:\/\//.test(u) ? u : ''),
            cacheCustomSkin() { },
            isChatUserMuted(this: { muted: Record<string, boolean> }, id: string) { return !!this.muted[id]; },
            displayChatMessage(_time: unknown, type: unknown, id: unknown, msg: unknown) { shown.push([type, id, msg]); }
        }
    };
    if (extra) Object.assign(w, extra);
    w.window = w;
    vm.createContext(w);
    vm.runInContext(src, w);
    return { w, sockets, timers, intervals, shown, listeners, els, at: w.LMAgarTool! };
}
const live = (p: PageEnv): number => p.intervals.filter(Boolean).length;
function open(p: PageEnv): FakeWsInstance { const ws = p.sockets[p.sockets.length - 1]; ws.readyState = 1; ws.onopen!(); return ws; }

/* option off */
let p = page({ on: false });
check('off: no socket', p.sockets.length === 0);
check('off: no timer', live(p) === 0);
check('off: listens for its option', typeof p.listeners.settingsChange === 'function');

/* option on, not agar.io */
p = page({ on: true, integrity: false, ws: 'wss://ffa.legendmod.ml:8080' });
check('not agar.io: no socket', p.sockets.length === 0);

/* option on, agar.io */
p = page({ on: true });
check('on: one socket to AgarTool', p.sockets.length === 1 && p.sockets[0].url === 'wss://minimap.agartool.io:443', p.sockets.map((s) => s.url));
check('on: one timer', live(p) === 1);
const ws = open(p);
check('hello 9b 05', JSON.stringify(ws.sent[0]) === JSON.stringify([0x9b, 5]), ws.sent[0]);
ws.onmessage!({ data: buf([0x9b, 0x34, 0x2d, 0x31, 0x39, 0x39, 0x31, 0x00]) });
check('hello answer gives our id', p.at.status().id === '4-1991', p.at.status());
check('room join: tag + live-arena token', JSON.stringify(ws.sent[1]) === JSON.stringify([0x9d].concat(nul('ΛΜ'), nul('1q2w3e'))), ws.sent[1]);
const st = ws.sent[2];
check('state: every field the first time', !!st && st[0] === 0xa1 && st[1] === (1 | 2 | 4 | 8 | 16 | 32 | 64 | 128), st);
const xAt = 2 + nul('Me').length + 1 + 1 + 1;
const dv = new DataView(new Uint8Array(st).buffer);
check('state: position in world units', dv.getInt32(xAt, true) === 99 && dv.getInt32(xAt + 4, true) === -202, [dv.getInt32(xAt, true), dv.getInt32(xAt + 4, true)]);
const n0 = ws.sent.length;
p.intervals[0]!();
check('state: nothing sent when nothing changed', ws.sent.length === n0, ws.sent.slice(n0));
p.w.ogario.playerMass = 150;
p.intervals[0]!();
check('state: only the mass when only the mass changed', JSON.stringify(ws.sent[n0]) === JSON.stringify([0xa1, 64].concat(u32(150))), ws.sent[n0]);
/* the position is where you are (the core's lmMyPosition, the player you control), not the camera
 * (getPlayerX: 100, -200 here) */
{
    const v4 = _lmReadSource('ogario/ogario.v4.js');
    const fnSrc = (head: string): string => { const i = v4.indexOf(head); if (i < 0) return ''; let d = 0, k = v4.indexOf('{', i); for (; k < v4.length; k++) { if (v4[k] === '{') d++; else if (v4[k] === '}' && --d === 0) break; } return v4.slice(i, k + 1); };
    vm.runInContext(fnSrc('function getActiveSpect(') + '\n' + fnSrc('function lmMyPosition() {') + '\n' + fnSrc('function lmPlayerPoint(') + '\nif (typeof lmMyPosition === "function") window.lmMyPosition = lmMyPosition;', p.w);
    /* x, y (and the mass when it changed) of the last state: only those fields may be in it */
    const xy = (withMass?: boolean): number[] => { const s = ws.sent[ws.sent.length - 1]; const v = new DataView(new Uint8Array(s).buffer); return s[1] === (withMass ? 112 : 48) ? [v.getInt32(2, true), v.getInt32(6, true)].concat(withMass ? [v.getUint32(10, true)] : []) : s; };
    /* legendmod and ogario are one object in the page: the main player's mass is on both */
    Object.assign(p.w.legendmod, { play: true, playerCells: [{}], viewXTrue: 300, viewYTrue: -400, playerX: 100, playerY: -200, playerMass: p.w.ogario.playerMass });
    p.intervals[0]!();
    check('state: the main player\'s own cells, not the camera', JSON.stringify(xy()) === JSON.stringify([297, -404]), xy());
    p.w.spects = [{ number: 1, player: false }, { number: 4, player: true, playerCellIDs: [9], playerX: 500, playerY: 600, playerMass: 321.6 }];
    p.w.multiboxPlayerEnabled = 4;
    p.intervals[0]!();
    check('state: the multibox unit you control, with its mass', JSON.stringify(xy(true)) === JSON.stringify([495, 606, 322]), xy(true));
    p.w.multiboxPlayerEnabled = null; delete p.w.spects;
    Object.assign(p.w.legendmod, { play: false, playerCells: [] });
    p.intervals[0]!();
    check('state: nothing of ours alive in the core (ogario.play still set): the camera and the main player\'s mass, as before', JSON.stringify(xy(true)) === JSON.stringify([99, -202, 150]), xy(true));
    /* the main player dead, the multibox unit you control alive (lmActiveUnit): still alive, with
     * the unit's place and mass (only while the main player played it was sent) */
    vm.runInContext(fnSrc('function lmActiveUnit(lite) {') + '\nwindow.lmActiveUnit = lmActiveUnit;', p.w);
    p.w.spects = [{ number: 4, player: true, active: true, playerCellIDs: [9], playerX: 700, playerY: 800, playerMass: 444 }];
    p.w.multiboxPlayerEnabled = 4;
    p.w.ogario.play = false;
    p.intervals[0]!();
    check('state: main player dead, the unit you control alive: alive, its position and mass', JSON.stringify(xy(true)) === JSON.stringify([693, 808, 444]), xy(true));
    p.w.spects[0].active = false; p.w.spects[0].playerCellIDs = [];
    p.intervals[0]!();
    const dead = ws.sent[ws.sent.length - 1];
    check('state: the unit you control dead too: not alive', dead[0] === 0xa1 && (dead[1] & 8) === 8, dead);
    p.w.multiboxPlayerEnabled = null; delete p.w.spects; p.w.ogario.play = true;
}

/* teammates */
const player = (id: string, nick: string, alive: boolean, x: number, y: number, mass: number, og?: string): number[] =>
    nul(id).concat(nul(nick), nul(''), nul(''), [alive ? 1 : 0], u32(x), u32(y), u32(mass), nul(og || ''));
ws.onmessage!({ data: buf([0x82, 3, 0].concat(player('4-1991', 'Me', true, 0, 0, 1), player('7-1', 'Ally', true, 990, -1010, 500), player('8-2', 'Both', true, 5, 5, 50, '{"wss://chat.delt.io/ws":4242}'))) });
const team = p.w.application.teamPlayers;
let ally = team.find((t) => t.id === 'at:7-1');
check('room list: AgarTool player becomes a teammate', !!ally && ally.nick === 'Ally' && ally.alive && ally.mass === 500, team.map((t) => t.id));
check('room list: position divided by our scale', !!ally && Math.round(ally.x!) === 1000 && Math.round(ally.y!) === -1000, ally && [ally.x, ally.y]);
check('room list: not ourselves', !team.some((t) => t.id === 'at:4-1991'));
check('relay ids never clash (string ids)', team.every((t) => typeof t.id === 'string'));
team.push({ id: 4242, nick: 'Both', alive: true });
p.intervals[0]!();
check('also on the relay: shown once (from the relay)', !team.some((t) => t.id === 'at:8-2') && team.some((t) => t.id === 4242), team.map((t) => t.id));
ally!.updateTime = 0;
p.intervals[0]!();
check('standing still: kept alive (AgarTool sends changes only)', (ally!.updateTime || 0) > 0 && ally!.alive);
team.length = 0; /* a game connect empties the team list */
p.intervals[0]!();
check('team list emptied by a connect: AgarTool players come back', team.some((t) => t.id === 'at:7-1'));
ws.onmessage!({ data: buf([0xc8, 1, 0].concat(nul('7-1'), [8 | 16], [0], u32(1))) });
p.intervals[0]!();
ally = team.find((t) => t.id === 'at:7-1');
check('update: dead player is not alive', !!ally && !ally.alive);
ws.onmessage!({ data: buf([0xca].concat(nul('7-1'))) });
check('left: removed', !team.some((t) => t.id === 'at:7-1'));
ws.onmessage!({ data: buf([0x82, 1, 0]) }); /* a cut packet */
check('a cut packet is ignored', p.shown.every((s) => s[0] !== 'warn'), p.shown);

/* chat */
check('typed line goes out', p.at.sendChat('hi team', true) && JSON.stringify(ws.sent[ws.sent.length - 1]) === JSON.stringify([0x42, 0].concat(nul('Me'), nul('hi team'))));
const before = ws.sent.length;
check('Legend Mod codes are not sent', !p.at.sendChat('[url]https://x[/url]', true) && ws.sent.length === before);
ws.onmessage!({ data: buf([0x42, 0].concat(nul('Me'), nul('hi team'))) });
check('own echo dropped when the relay showed it', !p.shown.some((s) => s[2] === 'Me: hi team'));
ws.onmessage!({ data: buf([0x42, 0].concat(nul('Pal'), nul('hello'))) });
check('AgarTool line shown as team chat', p.shown.some((s) => s[0] === 101 && s[2] === 'Pal: hello'), p.shown);
p.w.application.muted['at:Pal'] = true;
ws.onmessage!({ data: buf([0x42, 0].concat(nul('Pal'), nul('again'))) });
check('muted AgarTool player stays hidden', !p.shown.some((s) => s[2] === 'Pal: again'));
p.at.sendChat('only here', false);
ws.onmessage!({ data: buf([0x42, 0].concat(nul('Me'), nul('only here'))) });
check('own echo shown when the relay did not send the line', p.shown.some((s) => s[2] === 'Me: only here'));

/* server switch, tag change, option off */
const k = ws.sent.length;
p.w.legendmod.ws = 'wss://web-arenas-live-v25-0.agario.miniclippt.com/eu/1-2-3-4:1501';
p.intervals[0]!();
check('server switch: leave a3, join the new room', JSON.stringify(ws.sent.slice(k, k + 2)) === JSON.stringify([[0xa3], [0x9d].concat(nul('ΛΜ'), nul('wss://web-arenas-live-v25-0.agario.miniclippt.com/eu/1-2-3-4:1501'))]), ws.sent.slice(k, k + 2));
const k2 = ws.sent.length;
p.els.clantag.value = 'XY';
p.intervals[0]!();
check('tag change: join again without leaving', !!ws.sent[k2] && ws.sent[k2][0] === 0x9d && JSON.stringify(ws.sent[k2]).indexOf(JSON.stringify(nul('XY')).slice(1, -1)) > 0, ws.sent[k2]);
ws.onmessage!({ data: buf([0x82, 1, 0].concat(player('9-9', 'Pal', true, 0, 0, 10))) });
p.w.defaultmapsettings.agarToolTeam = false;
p.listeners.settingsChange({ key: 'agarToolTeam', value: false });
p.timers.forEach((f) => { if (f) f(); });
check('off again: socket closed, timer stopped, AgarTool teammates removed', !!ws.closed && live(p) === 0 && !team.some((t) => String(t.id).indexOf('at:') === 0), { closed: ws.closed, timers: live(p), team: team.map((t) => t.id) });

/* LC-5: N enable / disable cycles in a page whose timers and sockets are kept in a resource ledger.
 * Each cycle turns the option on (settingsChange), opens the socket and gets the hello answer, lets
 * the tick run, then the server drops the socket (a retry timeout, its reconnect) and drops it again;
 * the option goes off at a different point each time: socket open, a retry pending, the reconnect
 * still CONNECTING, or noticed by the tick without the settingsChange event. After every cycle no
 * socket, retry timeout or tick interval is left. */
{
    const N = 20, LG = ledger.ledger(), C = LG.clock, SL = LG.sockets;
    const lp = page({ on: false }, LG.globals());
    const sock = (): ledger.LedgerSocket | null => { const all = [...SL.live]; return all.length ? all[all.length - 1] : null; };
    const opened = (s: ledger.LedgerSocket): void => {
        s.readyState = 1;
        if (s.onopen) s.onopen();
        if (typeof s.onmessage === 'function') s.onmessage({ data: buf([0x9b].concat(nul('4-1991'))) });
    };
    const setOpt = (on: boolean, event: boolean): void => {
        lp.w.defaultmapsettings.agarToolTeam = on;
        if (event) lp.listeners.settingsChange({ key: 'agarToolTeam', value: on });
        C.advance(0);
    };
    const base = LG.snapshot(), leftover: string[] = [], held: string[] = [];
    let errs = '', drops = 0;
    for (let i = 0; i < N; i++) {
        try {
            setOpt(true, true);
            const s1 = sock();
            if (!s1) { errs += 'cycle ' + i + ': no socket; '; continue; }
            opened(s1);
            C.advance(3000);
            if (i === 0) held.push(JSON.stringify(LG.diff(base)));
            SL.drop(s1, 1006); drops++;
            const mode = i % 4;
            if (mode === 1) { setOpt(false, true); } /* off while the retry waits */
            else {
                C.advance(40000); /* the retry fires: a new socket */
                const s2 = sock();
                if (!s2 || s2 === s1) { errs += 'cycle ' + i + ': no reconnect; '; setOpt(false, true); continue; }
                if (mode === 2) setOpt(false, true); /* off while the reconnect is CONNECTING */
                else {
                    opened(s2);
                    C.advance(2000);
                    if (mode === 0) { SL.drop(s2, 1001); drops++; C.advance(1000); } /* dropped again: off with a retry pending */
                    if (mode === 3) { lp.w.defaultmapsettings.agarToolTeam = false; C.advance(1000); } /* the tick sees the option off */
                    else setOpt(false, true);
                }
            }
            const now = LG.diff(base);
            C.advance(60000);
            const d = LG.diff(base), st = lp.at.status();
            if (Object.keys(now).length || Object.keys(d).length || st.on || st.open) leftover.push(i + ':' + JSON.stringify(now) + ' ' + JSON.stringify(d) + JSON.stringify(st));
        } catch (e) { errs += 'cycle ' + i + ': ' + String(e) + '; '; }
    }
    check(N + ' enable / disable cycles with ' + drops + ' socket drops leave no timer, frame, listener or socket (in use during a cycle: ' + held.join() + ')',
        !errs && !leftover.length && held[0] === JSON.stringify({ intervals: 1, sockets: 1 }),
        errs + leftover.join(' | '));
}

/* the old AgarTool addons, LMexpress/addons/compatibility/ and the ExampleScripts/ copies installed
 * userscripts still load (both addresses stay public and the same file) */
const addonCopies = (name: string): string[] => ['LMexpress/addons/compatibility/', 'ExampleScripts/'].map((d) => fs.readFileSync(path.join(repo, d + name), 'utf8'));
const lmto = addonCopies('LMtoAgartool.js');
check('LMtoAgartool.js: both copies equal', lmto[0] === lmto[1]);
/* the code without white space: LMtoAgartool.ts formats the file (the 2018 one was minified) */
const lmtoCode = lmto[0].replace(/\s+/g, '');
const lmtoMatch = /var _0xbccd\s*=\s*(\[[^\]]*\])/.exec(lmto[0]);
const lmtoStr = vm.runInNewContext(lmtoMatch ? lmtoMatch[1] : '[]') as string[];
const lmtoUses = (str: string): boolean => lmtoStr.indexOf(str) >= 0 && lmtoCode.indexOf('_0xbccd[' + lmtoStr.indexOf(str) + ']') >= 0;
check('LMtoAgartool.js: no Play-click handler (the geobytes report to the missing AN page threw on every Play)', lmtoStr.length > 400 && !lmtoUses('*[data-itr="page_play"]') && !lmtoUses('geobytesipaddress'), lmtoStr.length);
const lmtoCapture = '$(_0xbccd[' + lmtoStr.indexOf('#ao2t-capture') + '])[_0xbccd[' + lmtoStr.indexOf('click') + ']](';
check('LMtoAgartool.js: capture (socket.io to minimap.agartool.io) starts only on the player\'s click, no timer clicks it', lmtoCode.indexOf(lmtoCapture + 'function(') > 0 && lmtoCode.indexOf('setTimeout(function(){' + lmtoCapture + ')') < 0);
/* my.log puts its text into a toastr toast as HTML: AgarTool names and lines go through the file's escaper */
const lmtoLogs = lmtoCode.split('_0x897ex7[_0xbccd[' + lmtoStr.indexOf('log') + ']](').slice(1).map((s) => s.split(';')[0]).filter((s) => s.indexOf('_0x897ex1d[') >= 0);
const lmtoRaw = lmtoLogs.filter((s) => ['playerName', 'message', 'name'].some((key) => {
    const field = '_0x897ex1d[_0xbccd[' + lmtoStr.indexOf(key) + ']]';
    return s.split(field).length !== s.split('_0x897ex44(String(' + field + '))').length;
}));
check('LMtoAgartool.js: AgarTool chat shown in a toast is escaped (name, message)', lmtoLogs.length === 3 && lmtoRaw.length === 0, lmtoRaw);
/* libLM.user.js (the relay socket of the AgarTool-page bridge LMAgartool.js) talks to Legend Mod's relay */
const libLM = addonCopies('libLM.user.js');
check('libLM.user.js: both copies equal', libLM[0] === libLM[1]);
const relayKey = (/var RELAY_KEY = '([^']+)'/.exec(src) || [])[1];
const libIP = (/^\s*'publicIP': "([^"]+)"/m.exec(libLM[0]) || [])[1];
check('libLM.user.js: publicIP is the Legend Mod relay of modules/agartool.js (RELAY_KEY)', !!relayKey && libIP === relayKey, { libIP, relayKey });
/* LMAgartool.js (AgarTool page -> Legend Mod bridge) */
const lmat = addonCopies('LMAgartool.js');
check('LMAgartool.js: both copies equal', lmat[0] === lmat[1]);
const isConn = lmat[0].match(/my\.isConnected\s*[^\s]/g) || [];
check('LMAgartool.js: my.isConnected is called, never tested as a function value', isConn.length > 1 && isConn.every((m) => /[(=]$/.test(m)), isConn);
const emoBase = 'https://www.legendmod.ml/LMexpress/assets/icons/emoticons/';
const emoTable = (/my\.chatParse_emoticon = (\{[^}]*\});/.exec(lmat[0]) || [])[1];
const emoFiles = emoTable ? Object.values(vm.runInNewContext('(' + emoTable + ')') as Record<string, string>) : [];
const emoMissing = emoFiles.filter((f) => !fs.existsSync(path.join(repo, 'LMexpress/assets/icons/emoticons', f)));
check('LMAgartool.js: emoticons from Legend Mod (every file of its table exists), not cdn.ogario.ovh', lmat[0].indexOf('cdn.ogario.ovh') < 0 && lmat[0].indexOf("'<img src=\"" + emoBase + "' + my.chatParse_emoticon[match]") > 0 && emoFiles.length > 20 && emoMissing.length === 0, emoMissing);

/* #114 AF MiniclipAPI: the add-on hooks of the official object (window.MC) do nothing while it is
 * absent or lacks the method (LMAgartool still binds its tag blur fix to an MC without onConnect, as
 * before), and keep their composition when it is ready. Synthetic SDK objects. */
{
    const src = lmat[0].replace(/\r\n/g, '\n');
    const i = src.indexOf('MC.onConnect2 = MC.onConnect;');
    const a = src.lastIndexOf('setTimeout(function () {\n', i), e = src.indexOf('\n    }, 1500);', i);
    if (i < 0 || a < 0 || e < 0) throw new Error('LMAgartool.js MC.onConnect hook not found');
    const body = src.slice(a + 'setTimeout(function () {\n'.length, e);
    const hook = (mc: Record<string, unknown> | undefined) => {
        const events: string[] = [];
        let error = '';
        const joint = (list: unknown[]) => { events.push(list[0] === (mc && mc.onConnect2) ? 'joint-original' : 'joint-other'); return function combined() { }; };
        const $ = () => ({ blur() { events.push('blur'); } });
        try { (new Function('MC', 'joint', 'Universalchatfix', '$', body) as (...x: unknown[]) => void)(mc, joint, () => { }, $); } catch (err) { error = (err as Error).name; }
        return { events, error };
    };
    let h = hook(undefined);
    check('LMAgartool.js: without the official MC the connect hook does nothing (no TypeError)', h.error === '' && h.events.length === 0, h);
    const partial: Record<string, unknown> = {};
    h = hook(partial);
    check('LMAgartool.js: an MC without onConnect is left untouched, the tag blur is still bound', h.error === '' && h.events.join() === 'blur' && !('onConnect2' in partial) && !('onConnect' in partial), h);
    const original = () => { };
    const ready: Record<string, unknown> = { onConnect: original };
    h = hook(ready);
    check('LMAgartool.js: a ready MC keeps its handler as onConnect2 and gets the joint handler, the tag blur is bound',
        h.error === '' && ready.onConnect2 === original && typeof ready.onConnect === 'function' && (ready.onConnect as () => void).name === 'combined' && h.events.join() === 'joint-original,blur', h);
}
{
    const tiny = fs.readFileSync(path.join(repo, 'LMexpress/addons/LMTiny.user.js'), 'utf8').replace(/\r\n/g, '\n');
    const cutFn = (start: string, next: string): string => { const x = tiny.indexOf(start), y = tiny.indexOf(next, x); if (x < 0 || y < 0) throw new Error('LMTiny.user.js: ' + start + ' not found'); return tiny.slice(x, y); };
    const fns = cutFn('    function respawnPlayer() {', '    function onGameLoad() {') + cutFn('    function onRoomLoad() {', '    function updateProfileTitle(');
    const run = (mc: unknown) => {
        const calls: unknown[] = [];
        let error = '';
        const $ = (sel: string) => ({ val: () => 'nick-' + sel, click: () => { calls.push('click ' + sel); } });
        const env = (new Function('MC', 'window', '$', 'profileOptions', 'topPlayers', 'allPlayers', fns + '\nreturn { respawnPlayer: respawnPlayer, onRoomLoad: onRoomLoad };') as (...x: unknown[]) => { respawnPlayer(): void; onRoomLoad(): void })(
            mc, { MC: mc }, $, { optnOnJoin: 'spawn' }, [], []);
        try { env.respawnPlayer(); env.onRoomLoad(); } catch (err) { error = (err as Error).name; }
        return { calls, error };
    };
    check('LMTiny.user.js: without the official MC respawn and room load do nothing (no TypeError)', JSON.stringify(run(undefined)) === '{"calls":[],"error":""}');
    check('LMTiny.user.js: an MC without setNick or _server does nothing', JSON.stringify(run({})) === '{"calls":[],"error":""}');
    const nicks: unknown[] = [];
    const sdk = { setNick(this: unknown, n: unknown) { nicks.push([this === sdk, n]); }, _server: { status: 'CONNECTED' } };
    const r = run(sdk);
    check('LMTiny.user.js: a ready MC gets setNick on itself and a CONNECTED room load spawns', r.error === '' && JSON.stringify(nicks) === '[[true,"nick-#nick"]]' && r.calls.join() === 'click button[data-itr="page_play"]', JSON.stringify({ r, nicks }));
    check('LMTiny.user.js: a room load while CONNECTING does not spawn', run({ _server: { status: 'CONNECTING' } }).calls.length === 0);
}

console.log(fail ? fail + ' failed' : 'all agartool checks passed');
process.exit(fail ? 1 : 0);
