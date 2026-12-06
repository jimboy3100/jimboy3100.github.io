// Native agar.io protobuf messages (opcode 102): the schemas in proto.decoder.js decode the
// layouts of the original client (agario/mc/agario.js serialisers). Hand-built wire fixtures,
// not encode/decode round trips of the same schema.
'use strict';
import fs = require('fs');
import path = require('path');
import vm = require('vm');

interface DecodedMobileData {
    type: number;
    pongField: { pingId: number };
    serverGoingOfflineField: { secondsRemaining: number };
    gameSessionHighestMassField: { highestMass: number };
    gameArenaPartyCellUpdatesField: {
        gameArenaPartyCells: Array<{ ownerId: number; nickname: string; coordinate: { x: number; y: number } }>;
        totalPartyMembersInArena: number;
    };
    gameArenaCurrentSafeAreaField?: {
        area: { center: { x: number; y: number }; radius: number };
    };
    gameBattleRoyaleArenaPhaseField?: {
        phaseId: number;
        timeToNext: number;
        nextSafeArea?: { center: { x: number; y: number }; radius: number };
        currentSafeArea?: unknown;
    };
    gameArenaStateField?: {
        orderId: number;
        disappeared: number[];
    };
}

interface ProtoCtx extends Record<string, unknown> {
    window: ProtoCtx;
    __dec: (buf: Uint8Array) => { uncompressedData: DecodedMobileData };
}

const root = process.env.LM_ROOT || path.join(__dirname, '..', '..');
const ctx = { console, Uint8Array, ArrayBuffer, DataView, Array, Object, Math, String, Number, Promise, Error, TypeError, RangeError } as unknown as vm.Context & ProtoCtx;
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'vendor', 'protobuf.min.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'proto.decoder.js'), 'utf8') + '\nwindow.__dec = decodeMobileData;', ctx);
let failed = 0;
const ok = (cond: unknown, name: string): void => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) failed++; };
const hex = (s: string): Uint8Array => Uint8Array.from(s.trim().split(/\s+/).map(x => parseInt(x, 16)));
const dec = (s: string): DecodedMobileData => ctx.__dec(hex(s)).uncompressedData;
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

let d = dec('08 01 12 07 08 1f fa 01 02 08 2a');
ok(d.type === 31 && d.pongField.pingId === 42, 'pong type 31 carries pingId 42');
d = dec('08 01 12 07 08 22 92 02 02 08 0f');
ok(d.type === 34 && d.serverGoingOfflineField.secondsRemaining === 15, 'server going offline: 15 seconds');
d = dec('08 01 12 08 08 45 aa 04 03 08 88 27');
ok(d.type === 69 && d.gameSessionHighestMassField.highestMass === 5000, 'session highest mass 5000');
d = dec('08 01 12 07 08 3f fa 03 02 10 00');
ok(d.type === 63 && d.gameArenaPartyCellUpdatesField.gameArenaPartyCells.length === 0 &&
    d.gameArenaPartyCellUpdatesField.totalPartyMembersInArena === 0, 'empty party snapshot, total 0');
d = dec('08 01 12 18 08 42 92 04 13 0a 11 0a 0a 0d 00 00 80 3f 15 00 00 00 c0 15 00 00 40 40');
const sa = d.gameArenaCurrentSafeAreaField && d.gameArenaCurrentSafeAreaField.area;
ok(d.type === 66 && sa && near(sa.center.x, 1) && near(sa.center.y, -2) && near(sa.radius, 3), 'safe area type 66 nested center (1,-2) radius 3');
// AP-13: a field on the wire is an own property (a sent 0 too); a missing one reads 0 from the prototype
const hasOwn = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const sa0 = dec('08 01 12 18 08 42 92 04 13 0a 11 0a 0a 0d 00 00 00 00 15 00 00 00 c0 15 00 00 40 40').gameArenaCurrentSafeAreaField!.area;
ok(sa0.center.x === 0 && hasOwn(sa0.center, 'x'), 'safe area: a sent x of 0 is an own property');
const saNoX = dec('08 01 12 13 08 42 92 04 0e 0a 0c 0a 05 15 00 00 00 c0 15 00 00 40 40').gameArenaCurrentSafeAreaField!.area;
ok(saNoX.center.x === 0 && !hasOwn(saNoX.center, 'x') && hasOwn(saNoX.center, 'y'), 'safe area: a missing x reads 0 but is not own');
const saNoR = dec('08 01 12 13 08 42 92 04 0e 0a 0c 0a 0a 0d 00 00 80 3f 15 00 00 00 c0').gameArenaCurrentSafeAreaField!.area;
ok(saNoR.radius === 0 && !hasOwn(saNoR, 'radius'), 'safe area: a missing radius reads 0 but is not own');
/* packet-dispatcher.js and the protobuf handlers moved out of it (ARCH-A5), in load order */
const PD_FAMILY = ['packet-dispatcher', 'proto-economy', 'proto-account', 'proto-skins', 'proto-arena'];
const readPdFamily = (): string => PD_FAMILY.map((f) => fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', f + '.js'), 'utf8')).join('\n').replace(/\r\n/g, '\n');
// the real case 66 of unpackageMessage (proto-account.js)
const pdSrc = readPdFamily();
/* #80 C4: case 66 / 68 call their handler methods; a handler as an expression (the method of the real file) */
const pdMethod = (name: string): string => { const a = pdSrc.indexOf('        ' + name + '('), b = pdSrc.indexOf('\n        }', a); return a < 0 || b < 0 ? 'undefined' : '({' + pdSrc.slice(a, b + 10) + '}).' + name; };
/* EV-8 / ARCH-A7b: the handlers' toasts and DOM events go out on _lmHooks (lib-guard.js) as uiNotice /
 * uiDocEvent (proto-economy.js _lmUiNotice / _lmUiDocEvent); the page follows them in the subscriber block of
 * core/ui/match-results.js. Both real blocks, run in a test's own context. */
const readRoot = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const guardSrc = readRoot('LMexpress/engine/core/boot/lib-guard.js');
const hooksBlock = guardSrc.slice(guardSrc.indexOf('/* _lmHooks:'), guardSrc.indexOf('/* lmStateCell:'));
const mrSrc = readRoot('LMexpress/engine/core/ui/match-results.js');
const uiSubA = mrSrc.indexOf("    /* The page's side of the protobuf responses"), uiSubB = mrSrc.indexOf('    window._lmCore_match_results = true;', uiSubA);
ok(hooksBlock.indexOf('_lmHooks') > 0 && uiSubA > 0 && uiSubB > uiSubA, 'EV-8: the _lmHooks block (lib-guard.js) and the UI hooks subscriber (match-results.js) found');
const uiHooksSrc = hooksBlock + '\n(function () {\n' + mrSrc.slice(uiSubA, uiSubB) + '})();';
const c66a = pdSrc.indexOf('                case 66:\n                    this._lmProtoSafeArea('), c66b = pdSrc.indexOf('                case 68:\n', c66a);
ok(c66a > 0 && c66b > c66a, 'case 66 of unpackageMessage found');
const run66 = (hexStr: string): { x: number; y: number; radius: number } | undefined => {
    const lmx: { _connectSeq: number; _lmNativeSafeArea?: { x: number; y: number; radius: number } } = { _connectSeq: 1 };
    vm.runInNewContext('LMX._lmProtoSafeArea = ' + pdMethod('_lmProtoSafeArea') + '; (function (r) { switch (66) {\n' + pdSrc.slice(c66a, c66b) + '} }).call(LMX, R)',
        { LMX: lmx, R: { uncompressedData: dec(hexStr) }, Number, Object, performance, console });
    return lmx._lmNativeSafeArea;
};
const kept = run66('08 01 12 18 08 42 92 04 13 0a 11 0a 0a 0d 00 00 00 00 15 00 00 00 c0 15 00 00 40 40');
ok(kept && kept.x === 0 && near(kept.y, -2) && near(kept.radius, 3), 'case 66: a centre with a sent x of 0 is kept');
ok(run66('08 01 12 13 08 42 92 04 0e 0a 0c 0a 05 15 00 00 00 c0 15 00 00 40 40') === undefined, 'case 66: a centre without x is not kept');
ok(run66('08 01 12 13 08 42 92 04 0e 0a 0c 0a 0a 0d 00 00 80 3f 15 00 00 00 c0') === undefined, 'case 66: an area without radius is not kept');
// party cell: ownerId 42, coordinate (1,-2), nickname "ab", total 2
// cell = 08 2a | 12 0a <point> | 22 02 61 62  -> 2+12+4 = 18 bytes
d = dec('08 01 12 1a 08 3f fa 03 15 0a 12 08 2a 12 0a 0d 00 00 80 3f 15 00 00 00 c0 22 02 61 62 10 02');
const pc = d.gameArenaPartyCellUpdatesField;
ok(pc && pc.totalPartyMembersInArena === 2 && pc.gameArenaPartyCells.length === 1 &&
    pc.gameArenaPartyCells[0].ownerId === 42 && pc.gameArenaPartyCells[0].nickname === 'ab' &&
    near(pc.gameArenaPartyCells[0].coordinate.y, -2), 'party cell owner 42 at (1,-2) named ab');
// BR phase type 68: phaseId 2, timeToNext 30, nextSafeArea radius 3 center (1,-2)
// phase = 08 02 | 10 1e | 22 11 <safe area 17 bytes> = 2+2+19 = 23 bytes
d = dec('08 01 12 1b 08 44 a2 04 17 08 02 10 1e 22 11 0a 0a 0d 00 00 80 3f 15 00 00 00 c0 15 00 00 40 40');
const ph = d.gameBattleRoyaleArenaPhaseField;
ok(ph && ph.phaseId === 2 && ph.timeToNext === 30 && ph.nextSafeArea && near(ph.nextSafeArea.radius, 3) && !ph.currentSafeArea,
    'battle royale phase 2, 30 s, next area radius 3, no current area');
// AP-13: the phase banner (visual-config.js) fed by the real case 68: "shrinking" for phaseId 5
// (Phase_id_enum.shrink of the original client) in Battle Royale only; hidden otherwise
const vcSrc = fs.readFileSync(path.join(root, 'LMexpress', 'modules', 'ui', 'visual-config.js'), 'utf8').replace(/\r\n/g, '\n');
const vla = vcSrc.indexOf('    var BR_PHASE_SHRINK = 5;'), vlb = vcSrc.indexOf('\n    });', vla);
const c68a = pdSrc.indexOf('                case 68:\n                    this._lmProtoArenaPhase('), c68b = pdSrc.indexOf('                    break;', c68a);
ok(vla > 0 && vlb > vla && c68a > 0 && c68b > c68a, 'phase banner listener and case 68 found');
class FakeCustomEvent {
    type: string;
    detail: unknown;
    constructor(type: string, o?: { detail?: unknown }) {
        this.type = type;
        this.detail = o && o.detail;
    }
}
const bannerEl: { id?: string; style: Record<string, string>; innerHTML: string } = { style: {}, innerHTML: '' };
const listeners: Record<string, (ev: FakeCustomEvent) => void> = {};
const bdoc = {
    getElementById: () => bannerEl.id ? bannerEl : null, createElement: () => bannerEl, body: { appendChild() { } },
    addEventListener: (n: string, f: (ev: FakeCustomEvent) => void) => { listeners[n] = f; },
    dispatchEvent: (ev: FakeCustomEvent) => { if (listeners[ev.type]) listeners[ev.type](ev); }
};
const bwin = { legendmod: { gameMode: ':battleroyale' } };
const bctx = {
    window: bwin, document: bdoc, CustomEvent: FakeCustomEvent, console: { log() { }, warn() { } },
    resolveParsedSettingColor: (_k: unknown, f: string) => f, _ue: (k: string) => k
};
vm.createContext(bctx);
vm.runInContext(vcSrc.slice(vla, vlb + 8), bctx);
/* the phase reaches the banner as the uiDocEvent hook, re-dispatched on document by match-results.js */
vm.runInContext(uiHooksSrc, bctx);
const run68 = (hexStr: string, self?: Record<string, unknown>) => vm.runInContext('SELF._lmProtoArenaPhase = ' + pdMethod('_lmProtoArenaPhase') + '; SELF._lmUiDocEvent = ' + pdMethod('_lmUiDocEvent') + '; (function (r) { switch (68) {\n' + pdSrc.slice(c68a, c68b) + '} }).call(SELF, R)',
    Object.assign(bctx, { LM: bwin.legendmod, SELF: self || bwin.legendmod, R: { uncompressedData: dec(hexStr) } }));
// phase 5 = 08 44 a2 04 02 08 05 ; phase 4 = ... 08 04 ; phase without id = a2 04 00
run68('08 01 12 07 08 44 a2 04 02 08 05');
ok(bannerEl.style.display === 'flex' && bannerEl.innerHTML.indexOf('lmx.ui.brShrinking') > 0, 'phase 5 (shrink) in Battle Royale: shrinking banner');
run68('08 01 12 07 08 44 a2 04 02 08 04');
ok(bannerEl.style.display === 'none', 'phase 4 (countdown): banner hidden');
run68('08 01 12 07 08 44 a2 04 02 08 05'); run68('08 01 12 05 08 44 a2 04 00');
ok(bannerEl.style.display === 'none', 'phase without an id (reads 0): banner hidden');
bwin.legendmod.gameMode = ':ffa'; run68('08 01 12 07 08 44 a2 04 02 08 05');
ok(bannerEl.style.display === 'none', 'phase 5 outside Battle Royale: no banner');
bwin.legendmod.gameMode = ':battleroyale'; run68('08 01 12 07 08 44 a2 04 02 08 05', {});
ok(bannerEl.style.display === 'none', 'phase 5 of a second connection (multibox): no banner');
run68('08 01 12 07 08 44 a2 04 02 08 05'); bdoc.dispatchEvent(new FakeCustomEvent('battleRoyalePhaseUpdate', { detail: null }));
ok(bannerEl.style.display === 'none', 'null detail (LM.connect, a new server): banner hidden');
const wsSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'ws-client.js'), 'utf8');
/* the null detail through the uiDocEvent hook (match-results.js dispatches it on document, ARCH-A8) */
ok(/this === window\.legendmod && this\.battleRoyalePhase\) \{\s*this\.battleRoyalePhase = null;\s*if \(typeof this\._lmUiDocEvent === 'function'\)\s*this\._lmUiDocEvent\('battleRoyalePhaseUpdate', null\)/.test(wsSrc),
    'LM.connect clears the phase and sends the null detail next to the Battle Royale reset');
// arena state: disappeared ids written unpacked (20 05 20 07), also packed (22 02 05 07)
d = dec('08 01 12 0b 08 3d ea 03 06 08 09 20 05 20 07');
ok(d.gameArenaStateField && d.gameArenaStateField.orderId === 9 && d.gameArenaStateField.disappeared.join() === '5,7', 'arena state unpacked disappeared ids');
d = dec('08 01 12 0b 08 3d ea 03 06 08 09 22 02 05 07');
ok(d.gameArenaStateField && d.gameArenaStateField.disappeared.join() === '5,7', 'arena state packed disappeared ids');
let threw = false; try { ctx.__dec(hex('08 01 12 07 08 1f fa 01 02 08')); } catch { threw = true; }
ok(threw, 'truncated pong throws (onMobileData catches it)');
// a pong without a pingId: protobufjs keeps the 0 default on the prototype, not as own field
d = dec('08 01 12 05 08 1f fa 01 00');
ok(d.type === 31 && !Object.prototype.hasOwnProperty.call(d.pongField, 'pingId'), 'pong without id has no own pingId');
// ping table of world/native-proto.js: each pong matched to its own ping, per connection
const act = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'native-proto.js'), 'utf8');
const pa = act.indexOf('function lmNativePingSent('), pb = act.indexOf('window.lmNativePongRtt = lmNativePongRtt;');
ok(pa > 0 && pb > pa, 'ping table functions found');
interface PingWaitLm {
    _connectSeq: number;
    socket: object;
    _lmPingWait?: { count: number } | null;
    _lmPingApprox?: boolean;
    _lmPingAt?: number;
}
interface PingCtx extends Record<string, unknown> {
    sent: (lm: PingWaitLm, id: number, t: number) => void;
    rtt: (lm: PingWaitLm, pong: { pingId: number }, t: number) => number | null;
    drop: (lm: PingWaitLm, id: number) => void;
}
const pctx = { Object, Number } as unknown as vm.Context & PingCtx; vm.createContext(pctx);
vm.runInContext(act.slice(pa, pb) + '\nthis.sent = lmNativePingSent; this.rtt = lmNativePongRtt; this.drop = lmNativePingDrop;', pctx);
const sock = {}, lm: PingWaitLm = { _connectSeq: 3, socket: sock };
const own = (id?: number): { pingId: number } => { const o = Object.create({ pingId: 0 }) as { pingId: number }; if (id !== undefined) o.pingId = id; return o; };
pctx.sent(lm, 5, 1000); pctx.sent(lm, 6, 4000);
ok(pctx.rtt(lm, own(5), 1120) === 120, 'pong of ping 5 measures from ping 5 (120 ms), not from the later ping 6');
ok(pctx.rtt(lm, own(5), 1200) === null, 'the same pong twice: no second value');
ok(pctx.rtt(lm, own(77), 4100) === null, 'unknown id: no value');
// AP-03: a pong without an id counts only while exactly one ping waits, as approximate
pctx.sent(lm, 7, 4050);
ok(pctx.rtt(lm, own(), 4100) === null && lm._lmPingWait!.count === 2, 'pong without id, two pings waiting: no value, both still wait');
ok(pctx.rtt(lm, own(7), 4100) === 50 && lm._lmPingApprox === false && lm._lmPingAt === 4100, 'matched pong: exact value, its time kept (pingAt)');
ok(pctx.rtt(lm, own(), 4200) === 200 && lm._lmPingApprox === true && lm._lmPingAt === 4200 && lm._lmPingWait!.count === 0,
    'pong without id, one ping waiting: approximate value from that ping');
ok(pctx.rtt(lm, own(), 4300) === null, 'pong without id, nothing waiting: no value');
pctx.sent(lm, 8, 4400); pctx.drop(lm, 8);
ok(lm._lmPingWait!.count === 0 && pctx.rtt(lm, own(8), 4500) === null, 'a ping that did not go out is not waited for');
pctx.sent(lm, 6, 4600);
lm._connectSeq = 4;
ok(pctx.rtt(lm, own(6), 4100) === null, 'pong of the old connection after a reconnect: ignored');
for (let i = 1; i <= 20; i++) pctx.sent(lm, i, i);
ok(lm._lmPingWait!.count <= 8, 'unanswered pings: table stays bounded');
// AP-03: ReqPing waits for a ping only on an open socket and only when it went out. It runs here
// with the real core.proxyMobileData (core-init.js) and LM.sendBuffer / sendMessage (ws-client.js):
// proxyMobileData returns whether the socket took the message, with the integrity cipher on or off.
const rqa = act.indexOf('function encodeProtoVarint(');
const rqCini = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'boot', 'core-init.js'), 'utf8');
/* sendBuffer .. sendAction: ws-actions.js (#80 C1 slice of ws-client.js) */
const rqWsc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'ws-actions.js'), 'utf8');
const pma = rqCini.indexOf('        proxyMobileData(arr = []) {'), pmb = rqCini.indexOf('        registerSkin(', pma);
const sba = rqWsc.indexOf('        sendBuffer(data) {'), sbb = rqWsc.indexOf('        sendAction(action) {', sba);
ok(rqa > 0 && pma > 0 && pmb > pma && sba > 0 && sbb > sba, 'ReqPing, proxyMobileData and sendBuffer / sendMessage found');
const rqRg = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'boot', 'runtime-globals.js'), 'utf8').replace(/\r\n/g, '\n');
const rqGrab = (sig: string): string => { const i = rqRg.indexOf(sig); return i >= 0 ? rqRg.slice(i, rqRg.indexOf('\n}', i) + 2) : ''; };
const rqSvbSrc = [rqGrab('function lmSendViewBytes('), rqGrab('function lmSendCipherSequence(')].filter(Boolean).join('\n');
interface ReqCtx extends Record<string, unknown> {
    window: ReqCtx;
    req: () => void;
    core: { proxyMobileData: (arr: number[]) => boolean | undefined };
    legendmod: PingWaitLm & Record<string, unknown>;
    LM: PingWaitLm & Record<string, unknown>;
    lmAccountReady?: (() => boolean) | undefined;
}
const rctx = { Object, Number, Math, Date, Uint8Array, DataView, performance: { now: () => 1000 }, console: { log() { }, warn() { }, error() { } }, consoleMsgLM: '' } as unknown as vm.Context & ReqCtx;
rctx.window = rctx; vm.createContext(rctx);
if (rqSvbSrc) vm.runInContext(rqSvbSrc, rctx);
vm.runInContext(act.slice(rqa, pb) + '\nthis.req = ReqPing;', rctx);
rctx.core = vm.runInContext('({' + rqCini.slice(pma, pmb).replace(/,\s*$/, '') + '})', rctx) as ReqCtx['core'];
const rsock = { readyState: 1, sent: 0, mode: 'ok', send() { if (this.mode === 'throw') throw new Error('send failed'); this.sent++; } };
const rlm = rctx.legendmod = rctx.LM = vm.runInContext('({' + rqWsc.slice(sba, sbb).replace(/,\s*$/, '') + '})', rctx) as ReqCtx['LM'];
Object.assign(rlm, {
    integrity: true, connectionOpened: true, connectionIntegrity: true, clientKey: 11, socket: rsock, _connectSeq: 1, serverType: 'agario',
    shiftMessage: (m: DataView) => m, shiftKey: (k: number) => k + 1
});
const realProxy = rctx.core.proxyMobileData;
const waiting = () => (rlm._lmPingWait ? rlm._lmPingWait.count : 0);
for (const integ of [true, false]) {
    const tag = ' (integrity ' + (integ ? 'on' : 'off') + ')';
    rlm.connectionIntegrity = integ; rlm._lmPingWait = null; rsock.mode = 'ok'; rsock.readyState = 1; rctx.core.proxyMobileData = realProxy;
    const key0 = rlm.clientKey as number, sent0 = rsock.sent;
    rctx.req();
    ok(rsock.sent === sent0 + 1 && waiting() === 1 && rlm.clientKey === key0 + (integ ? 1 : 0), 'ReqPing on an open socket: sent and waited for' + tag);
    rsock.mode = 'throw'; rctx.req();
    ok(waiting() === 1 && rlm.clientKey === key0 + (integ ? 1 : 0), 'ReqPing whose socket.send threw: not waited for, key not stepped' + tag);
    rsock.mode = 'ok'; rlm.serverType = 'deltio'; rctx.req(); rlm.serverType = 'agario';
    ok(rsock.sent === sent0 + 1 && waiting() === 1, 'ReqPing whose message sendMessage refused: not waited for' + tag);
    rctx.core.proxyMobileData = () => { throw new Error('x'); }; rctx.req();
    ok(waiting() === 1, 'ReqPing whose proxyMobileData threw: not waited for' + tag);
    rctx.core.proxyMobileData = () => false; rctx.req();
    ok(waiting() === 1, 'ReqPing whose proxyMobileData refused (false): not waited for' + tag);
    rctx.core.proxyMobileData = () => undefined; rctx.req();
    ok(waiting() === 1, 'ReqPing whose proxyMobileData returned nothing: not waited for' + tag);
    rctx.core.proxyMobileData = realProxy; rsock.readyState = 3; const sent1 = rsock.sent; rctx.req();
    ok(rsock.sent === sent1 && waiting() === 1, 'ReqPing on a closed socket: nothing sent, nothing waited for' + tag);
}
rsock.readyState = 1;
ok(realProxy([1, 2]) === false && realProxy([8, 1, 18, 0]) === true, 'proxyMobileData: false for a refused message, true for one that went out');
rctx.lmAccountReady = () => false;
ok(realProxy([8, 1, 18, 2, 8, 5]) === false, 'proxyMobileData: false for an account message held back before the login');
rctx.lmAccountReady = undefined;
// protocol inventory (profiler.js): off by default, official agar.io only, counts only, bounded
const prof = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'profiler.js'), 'utf8');
const ia = prof.indexOf('    window.lmProtocolAudit = (function () {'), ib = prof.indexOf('    })();', ia);
ok(ia > 0 && ib > ia, 'protocol inventory found');
interface ProtoAuditRow {
    layer: string;
    op: number;
    role: string;
    mode: string;
    count: number;
    min: number | null;
    max: number | null;
}
interface ProtoMaskEntry {
    fields?: string[];
    count: number;
}
interface ProtoTypeStats {
    field: string;
    count: number;
    fields: string[];
    masks: ProtoMaskEntry[];
    lostNames: number;
    lostMasks: number;
}
interface BreakdownRow {
    type: number;
    role: string;
    mode: string;
    count: number;
    fields: Record<string, number>;
    lists: Record<string, { records: number; unread: number; lostNames: number; masks: ProtoMaskEntry[]; lostMasks: number }>;
    lostLists: number;
}
interface GhostRank {
    rank: number;
    count: number;
    pairs: number;
    changed: number;
    flips: number[];
}
interface Ghost69Research {
    alignMs: number;
    ownOverlap: {
        overlapOwn: { count: number; bits: number[] };
        noOverlap: { count: number };
        notPlaying: { count: number };
        unknown: { count: number };
    };
    ranks: GhostRank[];
    rankOverflow: number;
    contexts: Array<{ role: string; playing: boolean; mode: string; count: number }>;
}
interface Lb54RoleStats {
    boards: number;
    vsEntries: Record<string, number>;
    vsOwn: Record<string, number>;
    vsFriends: Record<string, number>;
    delta: Record<string, number>;
}
interface AuditReport {
    rows: ProtoAuditRow[];
    overflow: number;
    roles: Record<string, { sub: number; out: number }>;
    ghostLastByte: Record<number, number>;
    lb54Header: Record<number, number>;
    proto: Record<number, ProtoTypeStats>;
    protoOverflow: number;
    protoShape: Record<string, { min: number; max: number; count: number }>;
    breakdown: BreakdownRow[];
    breakdownOverflow: number;
    research: {
        ghost69: Ghost69Research | null;
        lb54: { main: Lb54RoleStats; unit: Lb54RoleStats; spect?: Lb54RoleStats } | null;
        staleAsync: number;
    };
}
interface ProtocolAuditApi {
    epoch: number;
    add: (conn: unknown, layer: string, op: number, size: number, epoch?: number) => void;
    ghostByte: (conn: unknown, b: number, rank?: number, ghost?: unknown) => void;
    lb54: (conn: unknown, h: number) => void;
    lb54Board: (conn: unknown, h: number, entries: number, own: number, friends: number) => void;
    protoFields: (conn: unknown, type: number, msg: unknown, epoch?: number) => void;
    report: () => AuditReport;
    reset: () => void;
}
interface AuditCtx extends Record<string, unknown> {
    window: AuditCtx;
    lmProtocolAudit: ProtocolAuditApi;
    _lmProtocolAuditEnabled?: boolean;
    legendmod?: Record<string, unknown>;
}
const actx = { Map, Uint32Array, Array, Object, String } as unknown as vm.Context & AuditCtx; actx.window = actx; vm.createContext(actx);
vm.runInContext(prof.slice(ia, ib + 9), actx);
const A = actx.lmProtocolAudit, agar = { serverType: 'agario', gameMode: ':ffa', ws: 'wss://live-arena-x.agar.io:443' };
A.add(agar, 'raw', 16, 100);
ok(A.report().rows.length === 0, 'inventory off: nothing counted');
actx._lmProtocolAuditEnabled = true;
A.add(agar, 'raw', 16, 100); A.add(agar, 'raw', 16, 40); A.add(agar, 'proto', 63, 0);
A.add({ serverType: 'expandingland', isLegendWorld: true }, 'raw', 16, 1);
A.add({ serverType: 'agario', ws: 'wss://imsolo.pro.replay:2000' }, 'raw', 16, 1);
A.ghostByte(agar, 3); A.ghostByte(agar, 3); A.lb54(agar, 7);
let rep = A.report();
const r16 = rep.rows.find(r => r.layer === 'raw' && r.op === 16)!;
ok(rep.rows.length === 2 && r16.count === 2 && r16.min === 40 && r16.max === 100, 'counts, min and max per opcode; Expanding Land and replays not counted');
ok(rep.ghostLastByte[3] === 2 && rep.lb54Header[7] === 1, 'ghost last byte and 54 header value counts');
for (let i = 0; i < 600; i++) A.add(agar, 'raw', 1000 + i, 1);
rep = A.report();
ok(rep.rows.length === 512 && rep.overflow > 0, 'inventory stays bounded (512 rows)');
A.reset();
ok(A.report().rows.length === 0, 'reset clears it');
// fixed diagnostic counters (profiler.js clientProfiler.counters = window.lmCounters)
const ca = prof.indexOf('        counters: (function () {'), cb = prof.indexOf('        })(),', ca);
ok(ca > 0 && cb > ca && prof.indexOf('window.lmCounters = window.clientProfiler.counters;') > cb, 'lmCounters found (part of clientProfiler)');
interface CountersApi {
    names: string[];
    inc: (name: string, n?: number) => void;
    snapshot: () => Record<string, number>;
    snapshotAndReset: () => Record<string, number>;
    report: () => {
        connection: {
            lastPacketReceivedMsAgo: number | null;
            lastValidPacketMsAgo: number | null;
            lastSuccessfulWorldUpdateMsAgo: number | null;
            state: { state: string; why: string; forMs: number; recent: string } | null;
        };
    };
}
interface CountersCtx extends Record<string, unknown> {
    window: CountersCtx;
    C: CountersApi;
    _lmCountersStrict?: boolean;
    legendmod?: Record<string, unknown>;
}
const cctx = { Object, Date, Error, JSON } as unknown as vm.Context & CountersCtx; cctx.window = cctx; vm.createContext(cctx);
vm.runInContext('this.C = ' + prof.slice(ca + '        counters: '.length, cb + '        })()'.length) + ';', cctx);
const C = cctx.C;
C.inc('invalidPackets'); C.inc('invalidPackets'); C.inc('textureUploads', 3);
ok(C.snapshot().invalidPackets === 2 && C.snapshot().textureUploads === 3 && C.snapshot().leaderboardUpdates === 0, 'inc counts by name');
C.inc('noSuchCounter');
ok(!('noSuchCounter' in C.snapshot()), 'unknown name ignored outside tests');
cctx._lmCountersStrict = true;
let cthrew = false; try { C.inc('noSuchCounter'); } catch { cthrew = true; }
ok(cthrew, 'unknown name throws in strict (test) mode');
const snap = C.snapshotAndReset();
ok(snap.invalidPackets === 2 && C.snapshot().invalidPackets === 0 && C.snapshot().textureUploads === 0, 'snapshotAndReset returns the values and clears them');
ok(Object.keys(C.snapshot()).join() === C.names.join() && C.names.length === 26 && C.names.indexOf('stateCellRefused') >= 0 && C.names.indexOf('mbHandoffGaps') >= 0 && C.names.indexOf('mbTransferRefused') >= 0 && C.names.indexOf('quickRespSpawned') >= 0 && C.names.indexOf('quickRespCancelled') >= 0 && C.names.indexOf('quickRespFailed') >= 0, 'the set of names is fixed');
cctx.legendmod = { lastPacketReceived: Date.now() - 50, lastValidPacket: 0, _lmLastWorldUpdate: Date.now() - 100 };
const crep = C.report();
ok(crep.connection.lastPacketReceivedMsAgo !== null && crep.connection.lastPacketReceivedMsAgo >= 50 && crep.connection.lastValidPacketMsAgo === null && crep.connection.lastSuccessfulWorldUpdateMsAgo !== null && crep.connection.lastSuccessfulWorldUpdateMsAgo >= 100, 'report has the connection timing');
// the connection state (ws-client _lmConnTable) through lmConnState(): a copy in the report
const lca = prof.indexOf('    window.lmConnState = function () {'), lcb = prof.indexOf('\n    };', lca);
ok(lca > 0 && lcb > lca, 'lmConnState found (profiler.js)');
vm.runInContext(prof.slice(lca, lcb + 7), cctx);
Object.assign(cctx.legendmod, { _lmConnState: 'open', _lmConnWhy: 'server data', _lmConnAt: Date.now() - 20, _lmConnLog: ['connecting', 'handshaking', 'open'] });
const cst = C.report().connection.state!;
ok(crep.connection.state === null && cst.state === 'open' && cst.why === 'server data' && cst.forMs >= 20 && cst.recent === 'connecting > handshaking > open', 'report has the connection state (lmConnState)');
// role timing (handoff GP-04/05): clientProfiler.net, fixed buffers per connection role and the input path
{
    const prof2 = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'profiler.js'), 'utf8').replace(/\r\n/g, '\n');
    const na = prof2.indexOf('        net: (function () {'), nb = prof2.indexOf('        })(),\n        netOn: false,', na);
    ok(na > 0 && nb > na, 'clientProfiler.net found (profiler.js, netOn off by default)');
    let now = 1000;
    type IvEntry = [() => void, number] | ['clear', number];
    interface HistStat { n: number; max: number; mean: number; p50: number; p95: number; p99: number }
    interface NetRoleStats {
        cb: HistStat;
        bytes: number;
        apply: HistStat;
        gap: HistStat;
        shift: HistStat | null;
        lz4: HistStat;
        check: HistStat;
    }
    interface NetReport {
        roles: Record<string, NetRoleStats>;
        inputDelay: HistStat;
        cursorLate: HistStat;
        inputToSend: HistStat;
        cursorSends: number;
        cursorNoSend: number;
        loopLag: HistStat;
        renderCpu: HistStat;
        frameGap: HistStat;
    }
    interface NetApi {
        stages: string[];
        start: (reset?: boolean) => void;
        stop: (keep?: boolean) => void;
        packet: (conn: unknown, t: number, view: { byteLength: number } | null) => void;
        apply: (conn: unknown, t: number) => void;
        stage: (conn: unknown, idx: number, t: number) => void;
        input: (ev: { timeStamp: number }) => void;
        tick: (conn: unknown, ctl: boolean) => void;
        sent: (went: boolean) => void;
        frame: (ms: number) => void;
        report: () => NetReport;
    }
    interface NetCtx extends Record<string, unknown> {
        window: NetCtx;
        clientProfiler: { netOn: boolean; net: NetApi };
        legendmod?: unknown;
        multiboxPlayerEnabled?: number;
    }
    const ivs: IvEntry[] = [];
    const nctx = {
        Math, Uint32Array, Float64Array, performance: { now: () => now },
        setInterval: (f: () => void, ms: number) => { ivs.push([f, ms]); return 7; },
        clearInterval: (id: number) => { ivs.push(['clear', id]); }
    } as unknown as vm.Context & NetCtx;
    nctx.window = nctx; vm.createContext(nctx);
    vm.runInContext('this.clientProfiler = { netOn: false, net: ' + (nb > na ? prof2.slice(na + '        net: '.length, nb + '        })()'.length) : 'null') + ' };', nctx);
    const P = nctx.clientProfiler, N = P.net, main = {}, ctl = { player: true, number: 2 }, unit = { player: true, number: 3 }, spect = { player: false, tile: null }, tile = { player: false, tile: 4 };
    nctx.legendmod = main; nctx.multiboxPlayerEnabled = 2;
    try {
        N.start();
        ok(P.netOn === true && ivs.length === 1 && ivs[0][1] === 50, 'start: on, one 50 ms event-loop probe');
        now += 80;
        if (typeof ivs[0][0] === 'function') ivs[0][0]();
        // 100 tile packets of 1..100 ms, 8 bytes each; two applied updates 40 ms apart
        for (let i = 1; i <= 100; i++) { now += i; N.packet(tile, now - i, { byteLength: 8 }); }
        const T = now; N.apply(tile, T); now = T + 42; N.apply(tile, T + 40);
        [main, ctl, unit, spect].forEach((c) => { now += 1; N.packet(c, now - 1, { byteLength: 1 }); });
        let r = N.report();
        const t = r.roles.tile;
        ok(t && t.cb.n === 100 && t.bytes === 800 && t.cb.max === 100 && Math.abs(t.cb.mean - 50.5) < 1e-9, 'per role: count, bytes, mean and max exact');
        ok(t.cb.p50 >= 50 && t.cb.p50 <= 50 * 1.19 && t.cb.p95 >= 95 && t.cb.p95 <= 100 && t.cb.p99 >= 99 && t.cb.p99 <= 100, 'percentiles within a bucket (19 %): ' + [t.cb.p50, t.cb.p95, t.cb.p99]);
        ok(t.apply.n === 2 && t.apply.max === 2 && t.gap.n === 1 && t.gap.max === 40, 'apply time and the gap between two applied updates of one connection');
        ok(['main', 'unitCtl', 'unit', 'spect', 'tile'].every((k) => r.roles[k] && r.roles[k].cb.n === (k === 'tile' ? 100 : 1)), 'roles: main, the unit in control, another unit, spectator, Full Map tile');
        // input: a mouse move 3 ms old at its handler, the controlled player's timer 55 ms after its last run, the send 65 ms after the first unsent move
        now = 5000; N.input({ timeStamp: 4997 }); N.input({ timeStamp: 4999 });
        N.tick(ctl, true); now += 55; N.tick(ctl, true); N.tick(unit, false); now += 7; N.sent(true); N.sent(false);
        r = N.report();
        ok(r.inputDelay.n === 2 && r.inputDelay.max === 3 && r.cursorLate.n === 1 && r.cursorLate.max === 15 && r.inputToSend.n === 1 && r.inputToSend.max === 65 && r.cursorSends === 1 && r.cursorNoSend === 1,
            'input: event delay, cursor timer past 40 ms, input-to-send from the first unsent move: ' + JSON.stringify([r.inputDelay, r.cursorLate, r.inputToSend]));
        N.frame(4); now += 16; N.frame(6);
        r = N.report();
        ok(r.loopLag.n === 1 && r.loopLag.max === 30 && r.renderCpu.n === 2 && r.frameGap.n === 1 && r.frameGap.max === 16, 'event-loop probe delay, render CPU and frame interval');
        for (let i = 0; i < 20000; i++) N.packet(spect, now - 1e6, null);
        ok(N.report().roles.spect.cb.max === 1e6 && N.report().roles.spect.cb.p99 === 1e6, 'a sample past the last bucket is counted there (bounded), max exact');
        N.stop(true);
        ok(P.netOn === true, 'the developer-mode switch leaves a capture started by hand on');
        N.stop();
        ok(P.netOn === false && ivs[ivs.length - 1][0] === 'clear', 'stop: off, the probe cleared');
        N.start(true);
        ok(P.netOn === true && N.report().roles.tile === undefined && N.report().cursorSends === 0, 'a new capture starts empty');
        // the stage split of a spect.js message: shift, lz4, check per role (exact count, mean and max)
        now = 9000; N.packet(tile, now - 1, null); N.stage(tile, 0, now - 0.02); N.stage(tile, 1, now - 0.05); N.stage(tile, 1, now - 0.03); N.stage(tile, 2, now - 0.4); N.packet(ctl, now - 1, null); N.stage(ctl, 2, now - 0.1);
        r = N.report();
        ok(N.stages.join() === 'shift,lz4,check' && r.roles.tile.shift !== null && r.roles.tile.shift.n === 1 && Math.abs(r.roles.tile.shift.max - 0.02) < 1e-9 && r.roles.tile.lz4.n === 2 && Math.abs(r.roles.tile.lz4.mean - 0.04) < 1e-9 &&
            Math.abs(r.roles.tile.check.max - 0.4) < 1e-9 && r.roles.unitCtl.check.n === 1 && r.roles.unitCtl.shift === null && r.roles.tile.cb.n === 1, 'stages: shift / lz4 / check per role, apart from cb: ' + JSON.stringify(r.roles.tile));
    } catch (e: unknown) { ok(false, 'role timing: ' + (e instanceof Error ? e.message : String(e))); }
}
// the hooks: one guarded check each where the role timing is off
{
    const rd = (f: string) => fs.readFileSync(path.join(root, 'LMexpress', 'engine', ...f.split('/')), 'utf8');
    /* spect.js is type checked: a JSDoc cast of a name, /** @type {T} why *\/ (a.b), reads as a.b */
    const sp = rd('spect.js').replace(/\/\*\* @type \{[^}]*\}[^*]*\*\/\s*\(([\w.]+)\)/g, '$1'), eh = readPdFamily(),
        /* world-cell-updates.js and its #80 C1 slices */
        wc = ['world-cell-updates', 'private-world-updates', 'cell-identity-scan', 'agar-world-updates', 'own-cell-lifecycle', 'player-metrics', 'aim-controller', 'world-init'].map((f) => rd('core/world/' + f + '.js')).join('\n');
    const spNorm = sp.replace(/\s+/g, ' ');
    const on = 'window.clientProfiler && window.clientProfiler.netOn';
    ok(spNorm.split(on).length - 1 === 6 && spNorm.indexOf('window.clientProfiler.net.apply(this, tApply);') > 0 && spNorm.indexOf('if (net && me) net.sent(went === true);') > 0 &&
        spNorm.indexOf('if (P) P.tileQWait(w);') > 0 && spNorm.indexOf('if (P) P.tileQSlice(depth, now - t0, late);') > 0, 'spect.js: message, decode error, decompression, world update, cursor timer and tile queue (GQ-R05: one check per slice) hooks');
    ok(spNorm.indexOf('if (t0 >= 0) window.clientProfiler.net.stage(this, 0, t0);') > 0 && spNorm.indexOf('if (tz >= 0) window.clientProfiler.net.stage(this, 1, tz);') > 0 && spNorm.indexOf('if (tApply >= 0) window.clientProfiler.net.stage(this, 2, tApply);') > 0,
        'spect.js: the stage split (shift, lz4, check) behind the same checks');
    ok(eh.split(on).length - 1 === 1 && wc.split(on).length - 1 === 2, 'main: its world update, mouse move and cursor timer hooks');
    /* the real Spect#onmessage: net.packet gets the payload's bytes, and nothing (null) for a payload
     * that is no binary buffer (counted as a decode error), never the socket event */
    const raw = rd('spect.js').replace(/\r\n/g, '\n'), m0 = raw.indexOf('\n    onmessage(message) {'), m1 = raw.indexOf('\n    }\n', m0);
    const seen: Array<{ byteLength: number } | null> = [];
    interface MsgCtx extends Record<string, unknown> {
        window: MsgCtx;
        clientProfiler: { netOn: boolean; net: { packet: (c: unknown, t0: number, v: { byteLength: number } | null) => void; stage: () => void } };
    }
    const mctx = {
        DataView, performance: { now: () => 1 },
        clientProfiler: { netOn: true, net: { packet(_c: unknown, _t0: number, v: { byteLength: number } | null) { seen.push(v); }, stage() { } } }
    } as unknown as vm.Context & MsgCtx;
    mctx.window = mctx;
    vm.createContext(mctx);
    const S = vm.runInContext('({' + raw.slice(m0, m1 + 6) + '})', mctx) as {
        protocolKey?: number;
        handleMessage?: () => void;
        _lmDecodeError?: () => void;
        onmessage: (msg: { data: ArrayBuffer | string }) => void;
    };
    let errs = 0;
    Object.assign(S, { protocolKey: 0, handleMessage() { }, _lmDecodeError() { errs++; } });
    S.onmessage({ data: new Uint8Array([16, 0, 0]).buffer });
    S.onmessage({ data: 'text' });
    ok(m0 > 0 && seen.length === 2 && seen[0] && seen[0].byteLength === 3 && seen[1] === null && errs === 1, 'spect.js onmessage: the timing hook gets the bytes (3), a payload that is no buffer null, not the event');
}
// the increments are one guarded line at each point
const src = (f: string) => fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', ...f.split('/')), 'utf8');
/* ws-client.js and its #80 C1 slices */
const wsc = ['ws-client', 'ws-receive', 'ws-lifecycle', 'ws-replay', 'ws-close', 'ws-actions', 'ws-spawn', 'ws-aim-auth', 'ws-codec', 'map-event', 'ws-packet-guard'].map((f) => src('world/' + f + '.js')).join('\n').replace(/\r\n/g, '\n'), pd = readPdFamily();
const n = (s: string, name: string) => s.split("window.lmCounters && window.lmCounters.inc('" + name + "')").length - 1;
ok(n(wsc, 'obsoleteSocketCallbacks') === 1 && n(wsc, 'invalidPackets') === 1, 'ws-client: the one live guard (_lmConnBind, every socket of connect) and the one RangeError drop guard (_lmBadPacket) count');
ok(n(pd, 'obsoleteAsyncProto') === 3 && (pd.split('!selfLM._lmProtoStillCurrent(').length - 1) === 2 && n(pd, 'invalidPackets') === 6 && n(pd, 'leaderboardUpdates') === 1, 'packet-dispatcher: 102 inflate drops (_lmProtoStillCurrent x2) and the stale captcha 87 token, 102 decode failure + cut BR 180 results + cut 160 friend record + rejected opcode 50 pie layout (AP-14, AP-16, AP-17) + invalid / empty compressed sub message (handleSubmessage), opcode 53/54');
// multibox / Full Map work: one guarded line each (lmMbHandoff, _lmGhostMatch, Spect#_lmCalibrate)
{
    const g = (s: string, name: string) => (s.match(new RegExp("if \\(window\\.lmCounters\\)(?:\\s*\\{)?\\s*window\\.lmCounters\\.inc\\('" + name + "'", 'g')) || []).length;
    /* lmMbHandoff: multibox/mb-twins.js since the split of mb-food-dedup.js (#80 D2) */
    const mbf = src('multibox/mb-twins.js'), mbg = src('multibox/mb-ghosts.js'), /* the calibration check moved with the transform methods to spect/unit-transform.js (ARCH-A11) */
        spc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'spect', 'unit-transform.js'), 'utf8');
    ok(g(mbf, 'mbHandoffs') === 1 && g(mbg, 'ghostRejudged') === 1 && mbg.indexOf("window.lmCounters.inc('ghostHeld', n - nd)") > 0 && g(spc, 'calibChecks') === 1, 'handoffs, ghost verdict cache hits / re-judged, calibration checks count');
}
ok(n(src('render/render-pixi-skin-gpu.js'), 'textureUploads') === 1 && n(src('loader/feature-loaders.js'), 'duplicateLoadRequests') === 1, 'skin upload and loader dedupe count');
// connection timing: the real handleMessage of ws-client.js
const ha = wsc.indexOf('        handleMessage(data) {'), hb = wsc.indexOf('\n    });', ha);
interface HandleCtx extends Record<string, unknown> {
    window: HandleCtx;
    M: {
        lastPacketReceived: number;
        lastValidPacket: number;
        _lmWuBadN?: number;
        _lmHandlePacket: () => void;
        handleMessage: (dv: DataView) => void;
    };
}
const hctx = { Date, RangeError, console: { warn() { } } } as unknown as vm.Context & HandleCtx; hctx.window = hctx; vm.createContext(hctx);
vm.runInContext('this.M = {' + wsc.slice(ha, hb) + '};', hctx);
const M = hctx.M, pkt = new DataView(new Uint8Array([16, 0]).buffer);
M._lmHandlePacket = () => { }; M.handleMessage(pkt);
ok(M.lastPacketReceived > 0 && M.lastValidPacket === M.lastPacketReceived, 'a handled packet: received and valid');
M.lastValidPacket = 1;
M._lmHandlePacket = () => { throw new RangeError('cut'); }; M.handleMessage(pkt);
ok(M.lastPacketReceived > 1 && M.lastValidPacket === 1, 'a cut-short packet: received, not valid');
M._lmHandlePacket = function () { this._lmWuBadN = (this._lmWuBadN || 0) + 1; }; M.handleMessage(pkt);
ok(M.lastValidPacket === 1, 'an incomplete world update (_lmWuIncomplete): not valid');
// AP-23: inventory layers sub / out / proto presence, connection roles, bounds
{
    const W = (p: string) => fs.readFileSync(path.join(root, 'LMexpress', 'engine', ...p.split('/')), 'utf8').replace(/\r\n/g, '\n');
    const pf = W('core/world/profiler.js'), a0 = pf.indexOf('    window.lmProtocolAudit = (function () {'), a1 = pf.indexOf('\n    })();', a0);
    interface Ap23Ctx extends Record<string, unknown> {
        window: Ap23Ctx;
        lmProtocolAudit: ProtocolAuditApi;
        _lmProtocolAuditEnabled?: boolean;
        SM: Record<string, unknown>;
        legendmod: Record<string, unknown>;
    }
    const c = {} as unknown as vm.Context & Ap23Ctx; c.window = c; vm.createContext(c);
    vm.runInContext(pf.slice(a0, a1 + 10), c);
    const P = c.lmProtocolAudit, main = { serverType: 'agario', gameMode: ':party', ws: 'wss://live-arena-y.agar.io:443' };
    const unit = { player: true }, spe = { player: false };
    const trap = new Proxy({}, { get() { throw new Error('touched'); } });
    let touched = false;
    try { P.add(trap, 'sub', 16, 9); P.protoFields(trap, 61, trap); } catch { touched = true; }
    ok(!touched && P.report().rows.length === 0 && Object.keys(P.report().proto).length === 0, 'AP-23 off: the flag check only, nothing read or counted');
    // ws-client sendMessage: off is the plain send; on counts the plaintext first byte once, only when sent
    /* sendMessage / sendAction: ws-actions.js; shiftKey / shiftMessage: ws-codec.js (#80 C1 slices of ws-client.js) */
    const wsc2 = W('core/world/ws-actions.js') + '\n' + W('core/world/ws-codec.js'), s0 = wsc2.indexOf('        sendMessage(message) {'), s1 = wsc2.indexOf('        sendAction(action) {', s0);
    const smSrc = wsc2.slice(s0, s1);
    const fn = (start: string) => { const i = wsc2.indexOf(start); return wsc2.slice(i, wsc2.indexOf('\n        },', i) + 11); };
    const rgSrc = W('core/boot/runtime-globals.js'), topFn = (start: string) => { const i = rgSrc.indexOf(start); return rgSrc.slice(i, rgSrc.indexOf('\n}', i) + 2); };
    const sendSeqSrc = topFn('function lmSendCipherSequence(');
    ok(sendSeqSrc.split('if (window._lmProtocolAuditEnabled').length === 3 && sendSeqSrc.indexOf('window.lmProtocolAudit.sent(') > sendSeqSrc.indexOf('if (!sender.sendBuffer(message)) return false;'), 'AP-23 sendMessage: two guarded lines, after the send');
    vm.runInContext(topFn('function lmShiftKey(') + '\n' + topFn('function lmShiftMessage(') + '\n' + sendSeqSrc, c); /* DUP-03 / #80 A2: shared helpers */
    vm.runInContext('this.SM = {' + smSrc.replace(/,\s*$/, '') + ',\n' + fn('        "shiftKey": function (key) {') + '\n' + fn('        "shiftMessage": function (view, key, write) {') + '};', c);
    const L = Object.assign(c.SM, main, {
        sent: [] as number[], ok: true, connectionOpened: false, connectionIntegrity: true, clientKey: 0x5a5aa5a5 | 0,
        sendBuffer(m: DataView) { if (this.ok) this.sent.push(m.getUint8(0)); return this.ok; },
        sendMessage: c.SM.sendMessage as (dv: DataView) => boolean
    });
    c.legendmod = L;
    const v = (op: number) => { const d = new DataView(new ArrayBuffer(3)); d.setUint8(0, op); return d; };
    ok(L.sendMessage(v(17)) === true && L.sent.length === 1 && P.report().rows.length === 0, 'AP-23 off: sendMessage sends, counts nothing');
    c._lmProtocolAuditEnabled = true;
    ok(L.sendMessage(v(17)) === true && L.sent.length === 2, 'AP-23 on: plain send, same result');
    L.connectionOpened = true;
    const key0 = L.clientKey;
    ok(L.sendMessage(v(16)) === true && L.sent[2] === (16 ^ (key0 & 255)) && L.clientKey !== key0, 'AP-23 on: enciphered send goes out enciphered, key stepped');
    L.ok = false;
    const key1 = L.clientKey;
    ok(L.sendMessage(v(21)) === false && L.clientKey === key1, 'AP-23 on: a failed send returns false, key not stepped');
    L.connectionOpened = false;
    ok(L.sendMessage(v(22)) === false, 'AP-23 on: a failed plain send returns false');
    L.ok = true;
    let rp = P.report();
    const out = rp.rows.filter(r => r.layer === 'out');
    const o17 = out.find(r => r.op === 17)!, o16 = out.find(r => r.op === 16)!;
    ok(out.length === 2 && o17.count === 1 && o16.count === 1 && o17.role === 'main' && o17.min === 3, 'AP-23 out: plaintext opcodes 17 and 16 (enciphered) counted once, the failed 21 / 22 not');
    // sub per role: main, multibox unit, spectator (the mode comes from the main connection)
    P.add(L, 'sub', 16, 100); P.add(unit, 'sub', 16, 50); P.add(unit, 'sub', 16, 70); P.add(spe, 'sub', 64, 33);
    rp = P.report();
    const sub = (role: string, op: number) => rp.rows.find(r => r.layer === 'sub' && r.role === role && r.op === op)!;
    ok(sub('main', 16).count === 1 && sub('unit', 16).count === 2 && sub('unit', 16).min === 50 && sub('unit', 16).max === 70 &&
        sub('spect', 64).count === 1 && sub('spect', 64).mode === ':party', 'AP-23 sub: inner opcodes per role with size range');
    ok(rp.roles.main.sub === 1 && rp.roles.unit.sub === 2 && rp.roles.spect.sub === 1 && rp.roles.main.out === 2 && !rp.roles.unit.out, 'AP-23 roles summary');
    c.legendmod = { serverType: 'expandingland', isLegendWorld: true };
    P.add(unit, 'sub', 16, 1);
    ok(P.report().roles.unit.sub === 2, 'AP-23: a unit of a non-agar.io main connection is not counted');
    c.legendmod = L;
    // proto: metadata only (no size), presence mask, shapes of 61 / 63 / 64
    P.add(L, 'proto', 63, 0);
    const pr = P.report().rows.find(r => r.layer === 'proto')!;
    ok(pr.count === 1 && pr.min === null && pr.max === null, 'AP-23 proto rows: size unknown (null), not 0');
    const st = dec('08 01 12 0b 08 3d ea 03 06 08 09 20 05 20 07');
    const pc2 = dec('08 01 12 1a 08 3f fa 03 15 0a 12 08 2a 12 0a 0d 00 00 80 3f 15 00 00 00 c0 22 02 61 62 10 02');
    P.protoFields(L, 61, st); P.protoFields(L, 61, st); P.protoFields(L, 63, pc2);
    P.protoFields(L, 64, { type: 64, gameArenaPartyLeaderboardEntriesUpdatesField: { gameArenaPartyLeaderboardEntries: [{}, {}, {}] } });
    rp = P.report();
    const p61 = rp.proto[61];
    ok(p61 && p61.field === 'gameArenaStateField' && p61.count === 2 && p61.fields.indexOf('orderId') >= 0 && p61.fields.indexOf('disappeared') >= 0 &&
        p61.masks.length === 1 && p61.masks[0].count === 2, 'AP-23 61: field presence names and one mask counted twice');
    ok(rp.protoShape['61.disappeared'].min === 2 && rp.protoShape['61.disappeared'].count === 2 && rp.protoShape['63.partyCells'].max === 1 &&
        rp.protoShape['63.totalPartyMembersInArena'].max === 2 && rp.protoShape['64.partyLeaderboardEntries'].max === 3, 'AP-23 shapes: 61 lists, 63 cells/total, 64 entries');
    // bounds: names per type, masks per type, types, rows
    for (let i = 0; i < 40; i++) P.protoFields(L, 200, { type: 200, f: { ['n' + i]: 1 } });
    for (let i = 0; i < 100; i++) { const o: Record<string, number> = {}; for (let b = 0; b < 8; b++) if (i & (1 << b)) o['m' + b] = 1; o.z = 1; P.protoFields(L, 201, { type: 201, f: o }); }
    for (let i = 0; i < 80; i++) P.protoFields(L, 300 + i, { type: 300 + i, f: { x: 1 } });
    for (let i = 0; i < 700; i++) P.add(i % 2 ? unit : L, 'out', 2000 + i, 1);
    rp = P.report();
    ok(rp.proto[200].fields.length === 31 && rp.proto[200].lostNames === 9 && rp.proto[201].masks.length === 64 && rp.proto[201].lostMasks > 0 &&
        Object.keys(rp.proto).length === 64 && rp.protoOverflow > 0, 'AP-23 proto tables bounded (31 names, 64 masks, 64 types)');
    ok(rp.rows.length === 512 && rp.overflow > 0, 'AP-23 rows bounded (512) across roles and layers');
    P.reset();
    rp = P.report();
    ok(rp.rows.length === 0 && Object.keys(rp.roles).length === 0 && Object.keys(rp.proto).length === 0 && Object.keys(rp.protoShape).length === 0 &&
        rp.overflow === 0 && rp.protoOverflow === 0, 'AP-23 reset clears every table');
    // handleSubmessage hooks: opcode read once into a local, one guarded line
    const hook = "if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) window.lmProtocolAudit.add(this, 'sub', innerOpcode, message.length);";
    [['core/world/proto-arena.js', '        handleSubmessage(message) {', 'switch (innerOpcode)'], ['spect.js', '    handleSubmessage(message) {', 'switch (innerOpcode)']].forEach(([f, start, sw]) => {
        const t = W(f), h0 = t.indexOf(start), h = t.slice(h0, t.indexOf(sw, h0) + sw.length).replace(/\s+/g, ' ');
        ok(h0 > 0 && h.split(hook).length === 2 && /innerOpcode = message\.readUInt8\((e|offset)\+\+\);/.test(h) && h.indexOf('switch (message.readUInt8') < 0, 'AP-23 ' + f + ': inner opcode hook');
    });
}
// Idea 10: breakdown type x role x mode, 69 / 54 research, reset epoch (profiler.js lmProtocolAudit)
{
    const pf = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'profiler.js'), 'utf8').replace(/\r\n/g, '\n');
    const a0 = pf.indexOf('    window.lmProtocolAudit = (function () {'), a1 = pf.indexOf('\n    })();', a0);
    interface Idea10Ctx extends Record<string, unknown> {
        window: Idea10Ctx;
        lmProtocolAudit: ProtocolAuditApi;
        _lmProtocolAuditEnabled?: boolean;
        legendmod: {
            serverType: string;
            gameMode: string;
            ws: string;
            _connectSeq: number;
            playerCells: Array<{ x: number; y: number; size: number; targetX?: number; targetY?: number; targetSize?: number; updateTime?: number | undefined }>;
        };
        Date: DateConstructor;
    }
    const c = {} as unknown as vm.Context & Idea10Ctx; c.window = c; vm.createContext(c);
    vm.runInContext(pf.slice(a0, a1 + 10), c);
    const P = c.lmProtocolAudit, WS = 'wss://live-arena-z.agar.io:443';
    // an own cell: drawn x / y / size, last server position target* received at updateTime (t: ms ago)
    const cell = (x: number, y: number, size: number, t?: number | null) => ({ x, y, size, targetX: x, targetY: y, targetSize: size, updateTime: t === null ? undefined : Date.now() - (t || 0) });
    const main: Idea10Ctx['legendmod'] = { serverType: 'agario', gameMode: ':ffa', ws: WS, _connectSeq: 1, playerCells: [cell(0, 0, 100)] };
    c.legendmod = main;
    const unit = { player: true, integrity: true, ws: WS, connectionGeneration: 1, _lmOwn: [{}] };
    const spe = { player: false, integrity: true, ws: WS, connectionGeneration: 1 };
    const J = JSON.stringify;
    // off: the flag check only, nothing read, nothing kept
    const trap = new Proxy({}, { get() { throw new Error('touched'); }, has() { throw new Error('touched'); } });
    let touched = false;
    try { P.ghostByte(trap, 1, 0, trap); P.lb54(trap, 1); P.lb54Board(trap, 1, 1, 1, 1); P.protoFields(trap, 61, trap, 0); P.add(trap, 'proto', 61, 0, 0); } catch { touched = true; }
    let rp = P.report();
    ok(!touched && rp.breakdown.length === 0 && rp.research.ghost69 === null && rp.research.lb54 === null && rp.research.staleAsync === 0 &&
        Object.keys(rp.ghostLastByte).length === 0, 'Idea 10 off: nothing read, no breakdown, no research state');
    ok(['rows', 'overflow', 'roles', 'ghostLastByte', 'lb54Header', 'proto', 'protoOverflow', 'protoShape'].every((k) => k in rp), 'Idea 10: the report keeps its fields');
    c._lmProtocolAuditEnabled = true;
    // 69: the own player (inside a main own cell), per rank, transitions between consecutive lists only
    P.ghostByte(main, 0x05, 0, { x: 10, y: 10 }); P.ghostByte(main, 0x01, 1, { x: 500, y: 0 });
    P.ghostByte(main, 0x04, 0, { x: 10, y: 10 });
    P.ghostByte(main, 0x80, 0, { x: 900, y: 0 }); P.ghostByte(main, 0x01, 1, { x: 500, y: 0 });
    P.ghostByte(main, 0x03, 20, { x: 0, y: 0 });
    P.ghostByte(main, 7);
    rp = P.report();
    let g = rp.research.ghost69!;
    const r0 = g.ranks.find((r) => r.rank === 0)!, r1 = g.ranks.find((r) => r.rank === 1)!;
    ok(g.ownOverlap.overlapOwn.count === 3 && g.ownOverlap.noOverlap.count === 3 && g.ownOverlap.overlapOwn.bits.join('') === '21200000' && g.alignMs === 200,
        'Idea 10 69: geometric overlap with the main player\'s cells (overlapOwn / noOverlap), bit counts ' + J(g.ownOverlap));
    ok(!('owner' in g) && !('self' in g.ownOverlap) && !('other' in g.ownOverlap), 'Idea 10 69: no ownership label (owner / self / other renamed: nothing read them)');
    ok(r0.count === 3 && r0.pairs === 2 && r0.changed === 2 && r0.flips.join('') === '10100001' && r1.count === 2 && r1.pairs === 0 && g.rankOverflow === 1,
        'Idea 10 69: per rank slot, a transition only from the previous list (rank 1 skipped a list), rank 20 out of range ' + J(g.ranks));
    ok(g.contexts.length === 1 && g.contexts[0].role === 'main' && g.contexts[0].playing === true && g.contexts[0].mode === ':ffa' && g.contexts[0].count === 6,
        'Idea 10 69: role x playing x mode ' + J(g.contexts));
    ok(rp.ghostLastByte[7] === 1 && rp.ghostLastByte[5] === 1 && g.contexts[0].count === 6, 'Idea 10 69: the two-argument call counts the value only');
    main.playerCells = []; main.gameMode = ':weird';
    P.ghostByte(main, 1, 0, { x: 10, y: 10 }); P.ghostByte(unit, 2, 0, { x: 0, y: 0 }); P.ghostByte(spe, 4, 0, { x: 0, y: 0 });
    P.ghostByte(Object.assign({}, unit, { ws: 'wss://other.agar.io:443' }), 8, 0, null);
    P.ghostByte(Object.assign({}, spe, { closedByUser: true }), 8, 0, null);
    P.ghostByte(Object.assign({}, spe, { integrity: false }), 8, 0, null);
    rp = P.report(); g = rp.research.ghost69!;
    const ctxOf = (role: string, playing: boolean) => g.contexts.find((x) => x.role === role && x.playing === playing && x.mode === 'other');
    ok(g.ownOverlap.notPlaying.count === 2 && g.ownOverlap.unknown.count === 1 && ctxOf('main', false) && ctxOf('unit', true) && ctxOf('spect', false) && !rp.ghostLastByte[8],
        'Idea 10 69: not playing / unit (own frame: unknown) / spectator, unknown mode as other; another arena, a closed or unverified socket not counted');
    main.gameMode = ':ffa';
    // 69 overlap is geometry at aligned times, never identity
    const ov = () => {
        const o = P.report().research.ghost69!.ownOverlap as Record<string, { count: number } | undefined>;
        const n: Record<string, number> = {};
        ['overlapOwn', 'noOverlap', 'notPlaying', 'unknown'].forEach((k) => { n[k] = o[k] ? o[k]!.count : 0; });
        return n;
    };
    const dOv = (b: Record<string, number>, a: Record<string, number>) => Object.keys(a).filter((k) => a[k] !== b[k]).map((k) => k + '+' + (a[k] - b[k])).join(' ');
    let b0 = ov();
    // another player's ghost whose point lies in an own cell: an overlap, counted as nothing more
    main.playerCells = [cell(0, 0, 100)];
    P.ghostByte(main, 0x10, 3, { x: 30, y: -40, size: 900, mass: 8100 });
    ok(dOv(b0, ov()) === 'overlapOwn+1', 'Idea 10 69: a ghost over an unrelated own cell counts as overlapOwn only ' + dOv(b0, ov()));
    // time-misaligned own cells (stale, future, no time): no overlap claimed and no non-overlap either
    b0 = ov();
    main.playerCells = [cell(0, 0, 100, 1000)]; P.ghostByte(main, 1, 0, { x: 10, y: 10 }); P.ghostByte(main, 1, 1, { x: 900, y: 0 });
    main.playerCells = [cell(0, 0, 100, -1000)]; P.ghostByte(main, 1, 0, { x: 10, y: 10 });
    main.playerCells = [cell(0, 0, 100, null)]; P.ghostByte(main, 1, 0, { x: 10, y: 10 });
    main.playerCells = [{ x: 0, y: 0, size: 100 }]; P.ghostByte(main, 1, 0, { x: 10, y: 10 });
    ok(dOv(b0, ov()) === 'unknown+5', 'Idea 10 69: time-misaligned or untimed own cells: unknown ' + dOv(b0, ov()));
    // one aligned and one stale cell: inside the aligned one an overlap, outside it unknown (the stale one may cover it)
    b0 = ov();
    main.playerCells = [cell(0, 0, 100), cell(900, 0, 100, 1000)];
    P.ghostByte(main, 1, 0, { x: 10, y: 10 }); P.ghostByte(main, 1, 1, { x: 900, y: 0 });
    ok(dOv(b0, ov()) === 'overlapOwn+1 unknown+1', 'Idea 10 69: aligned cells only; a miss beside a stale cell is unknown ' + dOv(b0, ov()));
    // the server position (target*) of the cell's update time, not its drawn interpolation
    b0 = ov();
    main.playerCells = [Object.assign(cell(0, 0, 100), { x: 900, y: 900 })];
    P.ghostByte(main, 1, 0, { x: 10, y: 10 }); P.ghostByte(main, 1, 1, { x: 900, y: 900 });
    ok(dOv(b0, ov()) === 'overlapOwn+1 noOverlap+1', 'Idea 10 69: measured at the server position of the update, not the drawn one ' + dOv(b0, ov()));
    // OP-R13: alignment is directional on one fixed clock: received 0..alignMs before the list; a cell dated after it is not aligned
    {
        const realNow = vm.runInContext('Date.now', c) as () => number, T = vm.runInContext('Date.now()', c) as number;
        vm.runInContext('Date.now = function () { return __lmT; }', Object.assign(c, { __lmT: T }));
        const at = (age: number) => Object.assign(cell(0, 0, 100), { updateTime: T - age });
        const both = (age: number) => { main.playerCells = [at(age)]; P.ghostByte(main, 1, 0, { x: 10, y: 10 }); P.ghostByte(main, 1, 1, { x: 900, y: 0 }); };
        for (const fut of [1, 100, 199]) {
            b0 = ov(); both(-fut);
            ok(dOv(b0, ov()) === 'unknown+2', 'OP-R13 69: an own cell ' + fut + ' ms in the future is not aligned (unknown, inside or outside) ' + dOv(b0, ov()));
        }
        for (const past of [0, 199, 200]) {
            b0 = ov(); both(past);
            ok(dOv(b0, ov()) === 'overlapOwn+1 noOverlap+1', 'OP-R13 69: an own cell ' + past + ' ms before the list is aligned ' + dOv(b0, ov()));
        }
        b0 = ov(); both(201);
        ok(dOv(b0, ov()) === 'unknown+2', 'OP-R13 69: an own cell 201 ms before the list is not aligned ' + dOv(b0, ov()));
        vm.runInContext('Date.now = __lmNow', Object.assign(c, { __lmNow: realNow }));
    }
    main.playerCells = [cell(0, 0, 100)];
    // 54: header vs rows, own row, friends; delta of the source's previous header, per socket
    P.lb54Board(main, 5, 10, 3, 2); P.lb54Board(main, 6, 6, 0, 6); P.lb54Board(main, 6, 1, 6, 0);
    P.lb54Board(main, 0xffff, 1, 0, 0); P.lb54Board(main, 2, 1, 0, 0);
    main._connectSeq = 2; P.lb54Board(main, 9, 1, 0, 0);
    P.lb54Board(unit, 1, 1, 1, 0); P.lb54Board(Object.assign({}, unit, { ws: 'x' }), 1, 1, 1, 0);
    const L = P.report().research.lb54!;
    ok(L.main.boards === 6 && J(L.main.vsEntries) === J({ eq: 1, lt: 1, gt: 4 }) && J(L.main.vsOwn) === J({ none: 4, eq: 1, lt: 0, gt: 1 }) && L.main.vsFriends.gt === 5 && L.main.vsFriends.eq === 1,
        'Idea 10 54: header against rows, own row and friends ' + J(L.main));
    ok(J(L.main.delta) === J({ '0': 1, '+1': 1, '+256..': 1, 'wrap': 1 }) && L.unit.boards === 1 && !L.spect,
        'Idea 10 54: consecutive header deltas per socket (a reconnect starts again), per role ' + J(L));
    // breakdown: hasOwnProperty presence per type x role x mode, nested record shapes, bounded
    const body = (own: boolean) => {
        const b = Object.create({ changed: [{ z: 1 }] }) as { orderId?: number; appeared?: Array<Record<string, number>> };
        b.orderId = 1;
        if (own) b.appeared = [{ a: 1, b: 2 }, { a: 1 }];
        return b;
    };
    P.protoFields(main, 61, { type: 61, gameArenaStateField: body(true) }); P.protoFields(main, 61, { type: 61, gameArenaStateField: body(false) });
    P.protoFields(unit, 61, { type: 61, gameArenaStateField: body(true) });
    P.protoFields(Object.assign({}, unit, { ws: 'x' }), 61, { type: 61, gameArenaStateField: body(true) });
    rp = P.report();
    const bm = rp.breakdown.find((r) => r.type === 61 && r.role === 'main')!, bu = rp.breakdown.find((r) => r.type === 61 && r.role === 'unit')!;
    ok(bm && bm.mode === ':ffa' && bm.count === 2 && bm.fields.orderId === 2 && bm.fields.appeared === 1 && !('changed' in bm.fields) && !bm.lists.changed &&
        bm.lists.appeared.records === 2 && J(bm.lists.appeared.masks) === J([{ fields: ['a', 'b'], count: 1 }, { fields: ['a'], count: 1 }]),
    'Idea 10 breakdown: present / omitted per field (own fields only, no prototype default), record shapes ' + J(bm));
    ok(bu && bu.count === 1 && rp.proto[61].count === 4 && rp.breakdown.filter((r) => r.type === 61).length === 2,
        'Idea 10 breakdown: per role; a unit of another arena in the old table only (as before), not in the breakdown');
    const big: { type: number; f: Record<string, unknown[]> } = { type: 70, f: { l1: [], l2: [1], l3: [{}], l4: [{}], l5: [{}], l6: [{}] } };
    big.f.l1 = Array.from({ length: 40 }, (_, i) => ({ ['k' + (i % 20)]: 1 }));
    P.protoFields(main, 70, big);
    rp = P.report();
    const b70 = rp.breakdown.find((r) => r.type === 70)!;
    ok(b70.lists.l1.records === 32 && b70.lists.l1.unread === 8 && b70.lists.l1.lostNames === 4 && b70.lists.l1.masks.length === 16 && b70.lists.l1.lostMasks === 4 &&
        b70.lists.l2.records === 0 && b70.lostLists === 2, 'Idea 10 breakdown: record lists bounded (32 read, 16 names, 16 shapes, 4 lists) ' + J(b70));
    const modes = [':ffa', ':teams', ':experimental', ':party', ':battleroyale', ':x'];
    for (let t = 100; t < 170; t++) for (const m of modes) { main.gameMode = m; P.protoFields(main, t, { type: t, f: { x: 1 } }); P.protoFields(unit, t, { type: t, f: { x: 1 } }); }
    main.gameMode = ':ffa';
    rp = P.report();
    ok(rp.breakdown.length === 192 && rp.breakdownOverflow > 0 && Object.keys(rp.proto).length === 64 && new Set(rp.breakdown.map((r) => r.mode)).size <= 6,
        'Idea 10 breakdown bounded: 192 rows in all, overflow counted, finite modes');
    // reset: a new session; results begun before it are dropped (counted), every research table cleared
    const e0 = P.epoch;
    P.reset();
    rp = P.report();
    ok(P.epoch === e0 + 1 && rp.breakdown.length === 0 && rp.breakdownOverflow === 0 && rp.research.ghost69 === null && rp.research.lb54 === null && rp.research.staleAsync === 0,
        'Idea 10 reset: research and breakdown cleared, new epoch');
    P.add(main, 'proto', 61, 0, e0); P.protoFields(main, 61, { type: 61, gameArenaStateField: body(true) }, e0);
    rp = P.report();
    ok(rp.rows.length === 0 && !rp.proto[61] && rp.breakdown.length === 0 && rp.research.staleAsync === 1, 'Idea 10: an inflation begun before the reset records nothing (staleAsync)');
    P.add(main, 'proto', 61, 0, P.epoch); P.protoFields(main, 61, { type: 61, gameArenaStateField: body(true) }, P.epoch);
    rp = P.report();
    ok(rp.rows.length === 1 && rp.proto[61].count === 1 && rp.breakdown.length === 1, 'Idea 10: one begun in this session is recorded');
    P.ghostByte(main, 1, 0, { x: 0, y: 0 });
    P.ghostByte(main, 3, 0, { x: 0, y: 0 });
    P.reset(); P.ghostByte(main, 1, 0, { x: 0, y: 0 });
    ok(P.report().research.ghost69!.ranks[0].pairs === 0, 'Idea 10 reset: no transition from a list of the previous session');
    c._lmProtocolAuditEnabled = false;
    P.ghostByte(main, 1, 0, { x: 0, y: 0 }); P.lb54Board(main, 1, 1, 1, 1);
    ok(P.report().research.ghost69!.ranks[0].count === 1 && P.report().research.lb54 === null, 'Idea 10: turned off, nothing more recorded');
    // the call sites: guarded by the flag, the 54 header kept before 53, the 69 byte after its ghost
    const pd2 = readPdFamily().replace(/\s+/g, ' ');
    const sp = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'spect.js'), 'utf8').replace(/\r\n/g, '\n');
    ok(pd2.indexOf('if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) window.lmProtocolAudit.ghostByte(this, _lmGhIn.tail, n, this.ghostCells[n]);') > 0 &&
        pd2.indexOf('if (_lb54H >= 0 && window._lmProtocolAuditEnabled && window.lmProtocolAudit && window.lmProtocolAudit.lb54Board) window.lmProtocolAudit.lb54Board(') > 0 &&
        pd2.indexOf('_lmAuditEpoch: inflateAudit') > 0 && pd2.indexOf('protoFields(this, type, r.uncompressedData, r._lmAuditEpoch)') > 0, 'Idea 10 packet-dispatcher hooks');
    ok(sp.indexOf('window.lmProtocolAudit.ghostByte(this, g.tail, i, ghosts[i]);') > 0 && sp.indexOf('window.lmProtocolAudit.lb54Board(this, _lm54H,') > 0 &&
        sp.split('protoFields(this, u.type, u, _lm102').length === 3, 'Idea 10 spect.js hooks');
}
/* EV-8 / ARCH-A7b: the real handlers of proto-account.js, proto-economy.js, proto-skins.js and proto-arena.js on a
 * stand-in connection, with the real _lmHooks and the real subscriber of match-results.js: each toast is the
 * same toastr call and each DOM event the same name and detail on document as when they made them themselves */
{
    type Fn = (...a: unknown[]) => unknown;
    const toasts: unknown[][] = [], events: { type: string; detail: unknown }[] = [], joined: unknown[] = [];
    const toastr: Record<string, Fn> = {};
    for (const k of ['success', 'info', 'warning', 'error']) toastr[k] = (...a: unknown[]) => toasts.push([k, ...a]);
    const uctx: Record<string, unknown> = {
        console: { log() { }, warn() { } }, toastr, CustomEvent: FakeCustomEvent,
        document: { dispatchEvent: (e: FakeCustomEvent) => { events.push({ type: e.type, detail: e.detail }); return true; } },
        Premadeletter123: 'LM', lmT: (k: string, a?: unknown[]) => k + (a ? '(' + a.join(',') + ')' : ''),
        _lmG2Tag: (t: string) => '[' + t + '] ', _lmTH: (k: string) => k,
        application: { escapeHTML: (s: string) => String(s).replace(/</g, '&lt;') },
        localStorage: { getItem: () => null, removeItem() { } },
        _lmTakePendingLeagueRequest: () => 1, _lmNoteLeaguesReset() { }, joinAgarPartyToken: (code: unknown) => { joined.push(code); }
    };
    uctx.window = uctx;
    vm.createContext(uctx);
    vm.runInContext(uiHooksSrc, uctx);
    /* lmIdentitySet (agar-identity.js, STATE-9b: the friend list and the leagues response go through it);
     * without lmStateCell here it writes the window names */
    const idSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/agar-config/agar-identity.js'), 'utf8').replace(/\r\n/g, '\n');
    vm.runInContext(idSrc.slice(idSrc.indexOf('/* lmIdentitySet:'), idSrc.indexOf('(function installOfficialAgarIdentityCapture')) + '\nwindow.lmIdentitySet = lmIdentitySet;', uctx);
    const names = ['_lmUiNotice', '_lmUiDocEvent', 'disconnectMessage', '_lmProtoIapResponse', '_lmProtoNoProperResponse', '_lmProtoFriendList',
        '_lmProtoLeaguesInfo', '_lmProtoLeaguesPass', '_lmProtoPartyMembership', '_lmProtoUserRewards', '_lmProtoOpenPotionForProduct',
        '_lmProtoOpenPotion', '_lmProtoSkinDelete', '_lmProtoArenaPhase'];
    ok(names.every((n) => pdMethod(n) !== 'undefined'), 'EV-8: the handlers and _lmUiNotice / _lmUiDocEvent found');
    const lm: Record<string, unknown> = vm.runInContext('({' + names.map((n) => n + ': ' + pdMethod(n)).join(',\n') + '})', uctx);
    const potions = { potion1: { status: 3 } };
    Object.assign(lm, { user: { userId: 'google$me', potionsStatus: potions }, updateProducts() { }, updateEvents() { }, updatePotions() { },
        createSkinsHTML() { }, _lmRefreshPurchaseUi() { }, getLink: () => null });
    uctx.legendmod = lm; uctx.LM = lm;
    const call = (n: string, ...a: unknown[]): unknown => { const fn = lm[n]; if (typeof fn !== 'function') throw new Error(n + ' is not a method'); return fn.apply(lm, a); };
    const field = (o: unknown, k: string): unknown => (o !== null && typeof o === 'object' ? Reflect.get(o, k) : undefined);
    const last = (): unknown[] => toasts[toasts.length - 1] || [];
    const ev = (): { type: string; detail: unknown } => events[events.length - 1] || { type: '', detail: null };
    call('disconnectMessage', 5);
    ok(toasts.length === 1 && last()[0] === 'error' && last()[1] === '<b>[LM]:</b> game2.disconnected(game2.disc.banned)', 'EV-8: disconnectMessage: the same error toast through uiNotice');
    call('_lmProtoIapResponse', { result: 2, transactionId: 't' });
    ok(last()[0] === 'error' && last()[1] === '[server] game2.iapFailed(2)', 'EV-8: a failed in-app purchase: its error toast');
    call('_lmProtoNoProperResponse', { __for: 1 });
    ok(ev().type === 'noProperResponse' && JSON.stringify(ev().detail) === '{"forType":1,"leagueRequestType":1}', 'EV-8: noProperResponse with its detail on document');
    const friends = [{ userId: 'f' }];
    call('_lmProtoFriendList', { userFriends: friends, totalOnlineFriends: 3 });
    ok(ev().type === 'friendListUpdate' && field(ev().detail, 'friends') === friends && field(ev().detail, 'totalOnline') === 3, 'EV-8: friendListUpdate with the friends and the online count');
    const lr: { leagueRequestType: number; league: unknown[]; isLastWeek?: boolean } = { leagueRequestType: 1, league: [] };
    call('_lmProtoLeaguesInfo', lr);
    ok(ev().type === 'leaguesInfoUpdate' && ev().detail === lr && lr.isLastWeek === false, 'EV-8: leaguesInfoUpdate carries the response itself');
    const lpu = { leagueType: 0, playerThatPassed: { userId: 'x', displayName: '<i>' }, playerThatWasPassed: { userId: 'google$me', displayName: 'Me' } };
    const nToasts = toasts.length, nEvents = events.length;
    call('_lmProtoLeaguesPass', lpu);
    ok(toasts.length === nToasts + 1 && last()[0] === 'info' && last()[1] === '[league] game2.leaguePassYou(&lt;i>)' &&
        events.length === nEvents + 1 && ev().type === 'leaguesPassUpdate' && ev().detail === lpu, 'EV-8: a league pass: the escaped info toast, then leaguesPassUpdate');
    const pmu = { updateType: 3, code: 'ABC', member: { displayName: 'Bob' } };
    call('_lmProtoPartyMembership', pmu);
    const opts = last()[3], onclick = field(opts, 'onclick');
    if (typeof onclick === 'function') onclick();
    ok(ev().type === 'partyMembershipUpdate' && ev().detail === pmu && last()[0] === 'info' && last()[1] === '[party] game2.partyInvite(Bob)' &&
        last()[2] === '' && field(opts, 'timeOut') === 15000 && field(opts, 'extendedTimeOut') === 5000 && joined.join() === 'ABC', 'EV-8: a party invite: partyMembershipUpdate, then the toast with its title and options (its click joins)');
    const urr = { productUpdates: [] };
    call('_lmProtoUserRewards', urr);
    ok(ev().type === 'userRewardsActivated' && ev().detail === urr, 'EV-8: userRewardsActivated carries the response');
    call('_lmProtoOpenPotionForProduct', { result: 1, productUpdates: [{ userWalletItem: { productId: 'coins', type: 1 }, deltaAmount: 5, origin: 14 }] });
    ok(ev().type === 'lm-potion-reward' && JSON.stringify(ev().detail) === '{"rewards":[{"productId":"coins","amount":5,"type":1,"origin":14}]}', 'EV-8: an opened potion (121): lm-potion-reward with its rewards');
    call('_lmProtoOpenPotion', { result: 2 });
    ok(last()[0] === 'warning' && last()[1] === '[potion] game2.potionNotReady' && ev().type === 'lm-potions-updated' && ev().detail === potions, 'EV-8: a potion not ready (125): its warning, then lm-potions-updated with the slots');
    call('_lmProtoSkinDelete', { skinId: 'skin_x' });
    ok(last()[0] === 'info' && last()[1] === '[server] game2.skinDeleted (skin_x...)', 'EV-8: a deleted skin (152): its info toast');
    const brp = { phaseId: 5 };
    call('_lmProtoArenaPhase', brp);
    ok(ev().type === 'battleRoyalePhaseUpdate' && ev().detail === brp, 'EV-8: battleRoyalePhaseUpdate carries the phase');
    ok(events.map((e) => e.type).join() === 'noProperResponse,friendListUpdate,leaguesInfoUpdate,leaguesPassUpdate,partyMembershipUpdate,userRewardsActivated,lm-potion-reward,lm-potions-updated,battleRoyalePhaseUpdate',
        'EV-8: one DOM event per response, in order');
    delete uctx.toastr;
    let threw = false;
    try { call('disconnectMessage', 5); } catch { threw = true; }
    ok(!threw && toasts.length === 6, 'EV-8: no toastr on the page: no toast and no error');
}
// Account identity: independent wire fixtures, real decoder and both production login paths.
{
    const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const identity = read('LMexpress/engine/core/agar-config/agar-identity.js');
    const authSrc = read('LMexpress/modules/auth/auth.js');
    const normStart = identity.indexOf('    window._lmNormalizeOfficialUID = function');
    const normEnd = identity.indexOf('\n    };', normStart) + 7;
    const guard = read('LMexpress/engine/core/boot/lib-guard.js');
    const hooksSrc = guard.slice(guard.indexOf('/* _lmHooks:'), guard.indexOf('/* lmStateCell:'));
    if (!hooksSrc) throw new Error('lib-guard.js: the _lmHooks block not found');
    const cellSrc = guard.slice(guard.indexOf('/* lmStateCell:'), guard.indexOf('/* lmStateTable:'));
    const ownerSrc = identity.slice(identity.indexOf('/* lmIdentitySet:'), identity.indexOf('(function installOfficialAgarIdentityCapture'));
    if (cellSrc.indexOf('function lmStateCell(') < 0 || ownerSrc.indexOf('function lmIdentitySet(') < 0) throw new Error('lmStateCell (lib-guard.js) or lmIdentitySet (agar-identity.js) not found');
    const loginStart = pdSrc.indexOf('                case 11:\n                    this._lmProtoLogin(');
    const loginEnd = pdSrc.indexOf('                case 20:', loginStart);
    const rawStart = pdSrc.indexOf('                case 102:\n                    if (data.byteLength < 2)');
    const rawEnd = pdSrc.indexOf('                    try {\n                        const node = new window._lmPbNode', rawStart);
    const cat = (...p: Buffer[]) => Buffer.concat(p);
    const v = (x: number) => { const a: number[] = []; do { a.push((x & 127) | (x > 127 ? 128 : 0)); x >>>= 7; } while (x); return Buffer.from(a); };
    const f = (i: number, s: Buffer | string) => { const buf = Buffer.isBuffer(s) ? s : Buffer.from(s); return cat(v(i * 8 + 2), v(buf.length), buf); };
    const n = (i: number, x: number) => cat(v(i * 8), v(x));
    const uid = '12345678-1234-1234-1234-123456789abc';
    const cases: [string, string, string, number, string, string][] = [
        ['short prefixed', 'opaque', 'google$' + uid, 0, 'test+token=', uid],
        ['long prefixed', 'opaque', 'facebook$' + uid, 1100, 'test+token=', uid],
        ['earlier unrelated dollar field', 'opaque$bad$rest', 'google$' + uid, 1100, 'test+token=', uid],
        ['bare UUID', 'opaque', uid, 0, 'test+token=', uid],
        ['ambiguous ID', 'opaque', 'google$bad$' + uid, 0, 'test+token=', ''],
        ['missing ID', 'opaque', '', 0, 'test+token=', ''],
        ['guest prefix', 'opaque', 'guest$' + uid, 0, 'test+token=', ''],
        ['missing shop token', 'opaque', 'google$' + uid, 0, '', uid]
    ];
    for (const [label, opaque, wireId, pad, token, want] of cases) {
        const login = cat(f(1, cat(f(1, opaque), f(4, token))), f(7, cat(f(1, wireId), f(2, 'Example'), n(4, 101))), f(8, n(1, 123)), f(9, cat(f(2, 'coins'), n(3, 1380))), ...(pad ? [f(99, 'x'.repeat(pad))] : []));
        const packet = cat(Buffer.from([102]), n(1, 1), f(2, cat(n(1, 11), f(11, login))));
        interface LoginCtx extends Record<string, unknown> {
            window: LoginCtx;
            LM: LoginCtx;
            legendmod: LoginCtx;
            agarioUID: string;
            agarioEncodedUID: string;
            loggedIn?: boolean;
            user: { userId?: unknown; level?: number | undefined };
            auth: { hasValidUID: () => boolean };
            onMobileData?: (msg: unknown) => void;
            decodeMobileData?: (msg: unknown) => unknown;
            data?: DataView;
            syncProfileTabUI?: () => void;
            [k: string]: unknown;
        }
        const w = {
            console, Uint8Array, ArrayBuffer, DataView, TextDecoder, Buffer, Date, setTimeout: () => 1, clearTimeout() { },
            localStorage: { removeItem() { } }, $: () => ({ val() { } }), UIDcontroller: false,
            agarioUID: 'old-account-uid', agarioEncodedUID: 'old-token',
            user: {},
            application: { findOwnedVanillaSkin() { } }, _lmVanillaPreviewSync() { }, setLevelProgressBar() { },
            callEveryFullHourCoinDigger() { }, defaultmapsettings: {}
        } as unknown as vm.Context & LoginCtx;
        w.window = w; w.LM = w; w.legendmod = w; w.serverType = 'agario'; w.isSocketOpen = () => true;
        const sync: [string, string][] = [];
        w.syncProfileTabUI = () => sync.push([w.agarioUID, w.agarioEncodedUID]);
        /* the profile tab's UID field, set by match-results.js on the login's accountChanged hook (EV-8) */
        const uidField = { value: 'old-account-uid' };
        w.document = { getElementById: (id: string) => (id === 'UserProfileUUID1' ? uidField : null) };
        for (const k of ['updateWalletInfo', 'displayActiveBoosts', 'displayStats', 'updateEvents', 'displayActiveQuests', 'createSkinsHTML', 'updateUserSettings', 'updatePotions']) w[k] = () => { };
        w.updateUserInfo = (i: { userId?: unknown; level?: number }) => { w.user.userId = i.userId; w.user.level = i.level; };
        vm.createContext(w);
        /* the identity's owner (lmIdentitySet over lmStateCell, STATE-9a): the login's writes go through it */
        vm.runInContext(cellSrc + ownerSrc, w);
        /* the engine announces the profile change on _lmHooks (lib-guard.js); modules/profile/profile-sync.js
         * syncs the profile tab on it (DEP-D3b) */
        vm.runInContext(hooksSrc, w);
        vm.runInContext('window._lmHooks.on("profileDataChanged", function () { window.syncProfileTabUI(); });', w);
        vm.runInContext(uiHooksSrc, w);
        vm.runInContext(read('LMexpress/vendor/protobuf.min.js'), w);
        vm.runInContext(read('LMexpress/proto.decoder.js'), w);
        vm.runInContext(identity.slice(normStart, normEnd), w);
        vm.runInContext('LM._lmProtoLogin = ' + pdMethod('_lmProtoLogin'), w);
        const runLogin = vm.runInContext('(function(r){switch(11){' + pdSrc.slice(loginStart, loginEnd) + '}})', w) as (this: unknown, r: unknown) => void;
        w.onMobileData = msg => runLogin.call(w, w.decodeMobileData!(msg));
        w.data = new DataView(Uint8Array.from(packet).buffer);
        vm.runInContext('(function(data){switch(102){' + pdSrc.slice(rawStart, rawEnd) + 'break;}}).call(window,data)', w);
        vm.runInContext(authSrc, w);
        const expectedToken = want && token ? encodeURIComponent(token) : '';
        ok(w.agarioUID === want && w.agarioEncodedUID === expectedToken &&
            w.loggedIn === true && w.user.level === 101 && w.LM.auth.hasValidUID() === !!want &&
            sync.length > 0 && sync.every(pair => pair[0] === want && pair[1] === expectedToken) && uidField.value === want,
        'account login: ' + label + ' retains only decoded credentials and syncs complete state (the UID field too)');
        ok(vm.runInContext('lmIdentitySet.store.loggedIn.why + "|" + lmIdentitySet.store.agarioUID.why', w) === 'login 11|login 11',
            'STATE-9a: account login: ' + label + ' sets the identity through lmIdentitySet (login 11), then announces accountChanged');
        if (!pad) continue;
        /* the raw 102 login text (over 1000 bytes, ARCH-A7a): the agar.io UID, and on Expanding Land the
         * UID fallback, reach the field through accountChanged (the decoded login is muted here) */
        const runRaw = (): string => {
            w.onMobileData = () => { }; uidField.value = 'none';
            vm.runInContext('(function(data){switch(102){' + pdSrc.slice(rawStart, rawEnd) + 'break;}}).call(window,data)', w);
            return uidField.value;
        };
        const agarField = runRaw();
        w.serverType = 'expandingland'; w.expandingLand = true; w.expandingLandUID = ''; /* through its cell (lmIdentitySet, STATE-9b): no Expanding Land UID yet */
        const elField = runRaw();
        ok(agarField === want && elField === uid && w.expandingLandUID === uid,
            'raw 102 login: ' + label + ' shows the agar.io UID and the Expanding Land fallback UID in the field (accountChanged)');
    }
}
// STATE-9a: lmIdentitySet (agar-identity.js) owns the account identity: one lmStateCell per name, the
// window names accessors over them, the logout document event clearing them through it
{
    const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const identity = read('LMexpress/engine/core/agar-config/agar-identity.js');
    const guard = read('LMexpress/engine/core/boot/lib-guard.js');
    const cellSrc = guard.slice(guard.indexOf('/* lmStateCell:'), guard.indexOf('/* lmStateTable:'));
    const ownerA = identity.indexOf('/* lmIdentitySet:'), iifeA = identity.indexOf('(function installOfficialAgarIdentityCapture');
    const iifeB = identity.indexOf('\n})();', iifeA) + 6;
    ok(cellSrc.indexOf('function lmStateCell(') >= 0 && ownerA > 0 && iifeA > ownerA && iifeB > iifeA,
        'STATE-9a: lmStateCell (lib-guard.js) and lmIdentitySet, ahead of the identity capture (agar-identity.js), found');
    interface IdCtx {
        window?: IdCtx;
        agarioUID?: unknown; agarioEncodedUID?: unknown; agarioProfileName?: unknown; agarioID?: unknown; loggedIn?: unknown;
        [k: string]: unknown;
    }
    const listeners: Record<string, () => void> = {};
    const chain = { prop: () => chain, css: () => chain, attr: () => chain };
    const quiet = { log() { }, warn() { }, error() { }, info() { } };
    const ctx0 = {
        console: quiet, Date, Object, String, JSON, agarioUID: 'adopted-uid-1234',
        document: { addEventListener(t: string, fn: () => void) { listeners[t] = fn; }, getElementById: () => null },
        addEventListener() { }, localStorage: { removeItem() { }, setItem() { }, getItem: () => null },
        $: () => chain, lmT: (k: string) => k, setTimeout: () => 1, clearTimeout() { }, setInterval: () => 1, clearInterval() { }
    };
    const w: IdCtx = ctx0;
    w.window = w;
    vm.createContext(w);
    vm.runInContext(cellSrc + identity.slice(ownerA, iifeB), w);
    /* the owner and its cells as the page sees them (lmIdentitySet.store: the cell of each name) */
    const set = (p: Record<string, unknown>, why: string): string[] => vm.runInContext('lmIdentitySet', w)(p, why);
    const cell = (k: string): { why: unknown; generation: unknown } => vm.runInContext('(function (c) { return { why: c.why, generation: c.generation }; })(lmIdentitySet.store.' + k + ')', w);
    const cells = vm.runInContext('lmIdentitySet.store', w);
    const desc = Object.getOwnPropertyDescriptor(w, 'agarioUID');
    ok(!!cells && w.agarioUID === 'adopted-uid-1234' && w.loggedIn === false && w.agarioEncodedUID === '' && !!desc && typeof desc.get === 'function' && typeof desc.set === 'function' && desc.configurable === true,
        'STATE-9a: the window names are configurable accessors over the cells, adopting what window held');
    const ch = set({ agarioUID: 'x1234567890' }, 'test');
    ok(ch.join() === 'agarioUID' && w.agarioUID === 'x1234567890' && cell('agarioUID').why === 'test',
        'STATE-9a: lmIdentitySet changes the window read and returns what changed');
    const g = cell('agarioUID').generation;
    ok(set({ agarioUID: 'x1234567890' }, 'again').length === 0 && cell('agarioUID').generation === g && cell('agarioUID').why === 'test',
        'STATE-9a: the same value is a no-op (no generation)');
    vm.runInContext('window.loggedIn = true; window.agarioProfileName = null; window.agarioID = 5;', w);
    ok(w.loggedIn === true && cell('loggedIn').why === 'window' && w.agarioProfileName === '' && w.agarioID === '',
        'STATE-9a: a plain window assignment goes through the cell (why window); null means empty, a number is refused');
    set({ agarioEncodedUID: 'tok', agarioProfileName: 'Name', loggedIn: true }, 'test');
    ok(typeof listeners.logout === 'function', 'STATE-9a: the identity capture listens to the logout document event');
    if (listeners.logout) listeners.logout();
    ok(w.agarioUID === '' && w.agarioEncodedUID === '' && w.agarioProfileName === '' && w.loggedIn === false && cell('loggedIn').why === 'logout',
        'STATE-9a: the logout document event clears the four names through lmIdentitySet');
}
console.log(failed ? failed + ' check(s) failed' : 'all native protobuf checks passed');
process.exit(failed ? 1 : 0);
