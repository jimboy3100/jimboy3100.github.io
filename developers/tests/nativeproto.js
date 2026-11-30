// Native agar.io protobuf messages (opcode 102): the schemas in proto.decoder.js decode the
// layouts of the original client (agario/mc/agario.js serialisers). Hand-built wire fixtures,
// not encode/decode round trips of the same schema.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = process.env.LM_ROOT || path.join(__dirname, '..', '..');
const ctx = { console, Uint8Array, ArrayBuffer, DataView, Array, Object, Math, String, Number, Promise, Error, TypeError, RangeError };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'vendor', 'protobuf.min.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress', 'proto.decoder.js'), 'utf8') + '\nwindow.__dec = decodeMobileData;', ctx);
let failed = 0;
const ok = (cond, name) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) failed++; };
const hex = s => Uint8Array.from(s.trim().split(/\s+/).map(x => parseInt(x, 16)));
const dec = s => ctx.__dec(hex(s)).uncompressedData;
const near = (a, b) => Math.abs(a - b) < 1e-6;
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
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const sa0 = dec('08 01 12 18 08 42 92 04 13 0a 11 0a 0a 0d 00 00 00 00 15 00 00 00 c0 15 00 00 40 40').gameArenaCurrentSafeAreaField.area;
ok(sa0.center.x === 0 && hasOwn(sa0.center, 'x'), 'safe area: a sent x of 0 is an own property');
const saNoX = dec('08 01 12 13 08 42 92 04 0e 0a 0c 0a 05 15 00 00 00 c0 15 00 00 40 40').gameArenaCurrentSafeAreaField.area;
ok(saNoX.center.x === 0 && !hasOwn(saNoX.center, 'x') && hasOwn(saNoX.center, 'y'), 'safe area: a missing x reads 0 but is not own');
const saNoR = dec('08 01 12 13 08 42 92 04 0e 0a 0c 0a 0a 0d 00 00 80 3f 15 00 00 00 c0').gameArenaCurrentSafeAreaField.area;
ok(saNoR.radius === 0 && !hasOwn(saNoR, 'radius'), 'safe area: a missing radius reads 0 but is not own');
// the real case 66 of unpackageMessage (packet-dispatcher.js)
const pdSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'packet-dispatcher.js'), 'utf8').replace(/\r\n/g, '\n');
const c66a = pdSrc.indexOf('                case 66:\n                    /* Battle Royale current safe area'), c66b = pdSrc.indexOf('                case 68:\n                    // Battle Royale arena phase', c66a);
ok(c66a > 0 && c66b > c66a, 'case 66 of unpackageMessage found');
const run66 = hexStr => {
  const lmx = { _connectSeq: 1 };
  vm.runInNewContext('(function (r) { switch (66) {\n' + pdSrc.slice(c66a, c66b) + '} }).call(LMX, R)',
    { LMX: lmx, R: { uncompressedData: dec(hexStr) }, Number, Object, performance, console });
  return lmx._lmNativeSafeArea;
};
let kept = run66('08 01 12 18 08 42 92 04 13 0a 11 0a 0a 0d 00 00 00 00 15 00 00 00 c0 15 00 00 40 40');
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
const c68a = pdSrc.indexOf('                case 68:\n                    // Battle Royale arena phase'), c68b = pdSrc.indexOf('                    break;', c68a);
ok(vla > 0 && vlb > vla && c68a > 0 && c68b > c68a, 'phase banner listener and case 68 found');
const bannerEl = { style: {}, innerHTML: '' }, listeners = {};
const bdoc = {
  getElementById: () => bannerEl.id ? bannerEl : null, createElement: () => bannerEl, body: { appendChild() { } },
  addEventListener: (n, f) => { listeners[n] = f; }, dispatchEvent: ev => { if (listeners[ev.type]) listeners[ev.type](ev); }
};
const bwin = { legendmod: { gameMode: ':battleroyale' } };
const bctx = { window: bwin, document: bdoc, CustomEvent: function (type, o) { this.type = type; this.detail = o && o.detail; }, console: { log() { }, warn() { } },
  resolveParsedSettingColor: (k, f) => f, _ue: k => k };
vm.createContext(bctx);
vm.runInContext(vcSrc.slice(vla, vlb + 8), bctx);
const run68 = (hexStr, self) => vm.runInContext('(function (r) { switch (68) {\n' + pdSrc.slice(c68a, c68b) + '} }).call(SELF, R)',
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
run68('08 01 12 07 08 44 a2 04 02 08 05'); bdoc.dispatchEvent(new bctx.CustomEvent('battleRoyalePhaseUpdate', { detail: null }));
ok(bannerEl.style.display === 'none', 'null detail (LM.connect, a new server): banner hidden');
const wsSrc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'ws-client.js'), 'utf8');
ok(/this === window\.legendmod && this\.battleRoyalePhase\) \{ this\.battleRoyalePhase = null; try \{ document\.dispatchEvent\(new CustomEvent\('battleRoyalePhaseUpdate', \{ detail: null \}\)\)/.test(wsSrc),
  'LM.connect clears the phase and sends the null detail next to the Battle Royale reset');
// arena state: disappeared ids written unpacked (20 05 20 07), also packed (22 02 05 07)
d = dec('08 01 12 0b 08 3d ea 03 06 08 09 20 05 20 07');
ok(d.gameArenaStateField && d.gameArenaStateField.orderId === 9 && d.gameArenaStateField.disappeared.join() === '5,7', 'arena state unpacked disappeared ids');
d = dec('08 01 12 0b 08 3d ea 03 06 08 09 22 02 05 07');
ok(d.gameArenaStateField && d.gameArenaStateField.disappeared.join() === '5,7', 'arena state packed disappeared ids');
let threw = false; try { ctx.__dec(hex('08 01 12 07 08 1f fa 01 02 08')); } catch (e) { threw = true; }
ok(threw, 'truncated pong throws (onMobileData catches it)');
// a pong without a pingId: protobufjs keeps the 0 default on the prototype, not as own field
d = dec('08 01 12 05 08 1f fa 01 00');
ok(d.type === 31 && !Object.prototype.hasOwnProperty.call(d.pongField, 'pingId'), 'pong without id has no own pingId');
// ping table of agar-actions.js: each pong matched to its own ping, per connection
const act = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-actions.js'), 'utf8');
const pa = act.indexOf('function lmNativePingSent('), pb = act.indexOf('window.lmNativePongRtt = lmNativePongRtt;');
ok(pa > 0 && pb > pa, 'ping table functions found');
const pctx = { Object, Number }; vm.createContext(pctx);
vm.runInContext(act.slice(pa, pb) + '\nthis.sent = lmNativePingSent; this.rtt = lmNativePongRtt; this.drop = lmNativePingDrop;', pctx);
const sock = {}, lm = { _connectSeq: 3, socket: sock };
const own = id => { const o = Object.create({ pingId: 0 }); if (id !== undefined) o.pingId = id; return o; };
pctx.sent(lm, 5, 1000); pctx.sent(lm, 6, 4000);
ok(pctx.rtt(lm, own(5), 1120) === 120, 'pong of ping 5 measures from ping 5 (120 ms), not from the later ping 6');
ok(pctx.rtt(lm, own(5), 1200) === null, 'the same pong twice: no second value');
ok(pctx.rtt(lm, own(77), 4100) === null, 'unknown id: no value');
// AP-03: a pong without an id counts only while exactly one ping waits, as approximate
pctx.sent(lm, 7, 4050);
ok(pctx.rtt(lm, own(), 4100) === null && lm._lmPingWait.count === 2, 'pong without id, two pings waiting: no value, both still wait');
ok(pctx.rtt(lm, own(7), 4100) === 50 && lm._lmPingApprox === false && lm._lmPingAt === 4100, 'matched pong: exact value, its time kept (pingAt)');
ok(pctx.rtt(lm, own(), 4200) === 200 && lm._lmPingApprox === true && lm._lmPingAt === 4200 && lm._lmPingWait.count === 0,
  'pong without id, one ping waiting: approximate value from that ping');
ok(pctx.rtt(lm, own(), 4300) === null, 'pong without id, nothing waiting: no value');
pctx.sent(lm, 8, 4400); pctx.drop(lm, 8);
ok(lm._lmPingWait.count === 0 && pctx.rtt(lm, own(8), 4500) === null, 'a ping that did not go out is not waited for');
pctx.sent(lm, 6, 4600);
lm._connectSeq = 4;
ok(pctx.rtt(lm, own(6), 4100) === null, 'pong of the old connection after a reconnect: ignored');
for (let i = 1; i <= 20; i++) pctx.sent(lm, i, i);
ok(lm._lmPingWait.count <= 8, 'unanswered pings: table stays bounded');
// AP-03: ReqPing waits for a ping only on an open socket and only when it went out. It runs here
// with the real core.proxyMobileData (core-init.js) and LM.sendBuffer / sendMessage (ws-client.js):
// proxyMobileData returns whether the socket took the message, with the integrity cipher on or off.
const rqa = act.indexOf('function encodeProtoVarint(');
const rqCini = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'boot', 'core-init.js'), 'utf8');
const rqWsc = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'ws-client.js'), 'utf8');
const pma = rqCini.indexOf('        proxyMobileData(arr = []) {'), pmb = rqCini.indexOf('        registerSkin(', pma);
const sba = rqWsc.indexOf('        sendBuffer(data) {'), sbb = rqWsc.indexOf('        sendAction(action) {', sba);
ok(rqa > 0 && pma > 0 && pmb > pma && sba > 0 && sbb > sba, 'ReqPing, proxyMobileData and sendBuffer / sendMessage found');
const rctx = { Object, Number, Math, Date, Uint8Array, DataView, performance: { now: () => 1000 }, console: { log() { }, warn() { }, error() { } }, consoleMsgLM: '' };
rctx.window = rctx; vm.createContext(rctx);
vm.runInContext(act.slice(rqa, pb) + '\nthis.req = ReqPing;', rctx);
rctx.core = vm.runInContext('({' + rqCini.slice(pma, pmb).replace(/,\s*$/, '') + '})', rctx);
const rsock = { readyState: 1, sent: 0, mode: 'ok', send() { if (this.mode === 'throw') throw new Error('send failed'); this.sent++; } };
const rlm = rctx.legendmod = rctx.LM = vm.runInContext('({' + rqWsc.slice(sba, sbb).replace(/,\s*$/, '') + '})', rctx);
Object.assign(rlm, { integrity: true, connectionOpened: true, connectionIntegrity: true, clientKey: 11, socket: rsock, _connectSeq: 1, serverType: 'agario',
  shiftMessage: (m) => m, shiftKey: (k) => k + 1 });
const realProxy = rctx.core.proxyMobileData;
const waiting = () => (rlm._lmPingWait ? rlm._lmPingWait.count : 0);
for (const integ of [true, false]) {
  const tag = ' (integrity ' + (integ ? 'on' : 'off') + ')';
  rlm.connectionIntegrity = integ; rlm._lmPingWait = null; rsock.mode = 'ok'; rsock.readyState = 1; rctx.core.proxyMobileData = realProxy;
  const key0 = rlm.clientKey, sent0 = rsock.sent;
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
const actx = { Map, Uint32Array, Array, Object, String }; actx.window = actx; vm.createContext(actx);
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
const r16 = rep.rows.find(r => r.layer === 'raw' && r.op === 16);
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
const cctx = { Object, Date, Error, JSON }; cctx.window = cctx; vm.createContext(cctx);
vm.runInContext('this.C = ' + prof.slice(ca + '        counters: '.length, cb + '        })()'.length) + ';', cctx);
const C = cctx.C;
C.inc('invalidPackets'); C.inc('invalidPackets'); C.inc('textureUploads', 3);
ok(C.snapshot().invalidPackets === 2 && C.snapshot().textureUploads === 3 && C.snapshot().leaderboardUpdates === 0, 'inc counts by name');
C.inc('noSuchCounter');
ok(!('noSuchCounter' in C.snapshot()), 'unknown name ignored outside tests');
cctx._lmCountersStrict = true;
let cthrew = false; try { C.inc('noSuchCounter'); } catch (e) { cthrew = true; }
ok(cthrew, 'unknown name throws in strict (test) mode');
const snap = C.snapshotAndReset();
ok(snap.invalidPackets === 2 && C.snapshot().invalidPackets === 0 && C.snapshot().textureUploads === 0, 'snapshotAndReset returns the values and clears them');
ok(Object.keys(C.snapshot()).join() === C.names.join() && C.names.length === 7, 'the set of names is fixed');
cctx.legendmod = { lastPacketReceived: Date.now() - 50, lastValidPacket: 0, _lmLastWorldUpdate: Date.now() - 100 };
const crep = C.report();
ok(crep.connection.lastPacketReceivedMsAgo >= 50 && crep.connection.lastValidPacketMsAgo === null && crep.connection.lastSuccessfulWorldUpdateMsAgo >= 100, 'report has the connection timing');
// the connection state (ws-client _lmConnTable) through lmConnState(): a copy in the report
const lca = prof.indexOf('    window.lmConnState = function () {'), lcb = prof.indexOf('\n    };', lca);
ok(lca > 0 && lcb > lca, 'lmConnState found (profiler.js)');
vm.runInContext(prof.slice(lca, lcb + 7), cctx);
Object.assign(cctx.legendmod, { _lmConnState: 'open', _lmConnWhy: 'server data', _lmConnAt: Date.now() - 20, _lmConnLog: ['connecting', 'handshaking', 'open'] });
const cst = C.report().connection.state;
ok(crep.connection.state === null && cst.state === 'open' && cst.why === 'server data' && cst.forMs >= 20 && cst.recent === 'connecting > handshaking > open', 'report has the connection state (lmConnState)');
// the increments are one guarded line at each point
const src = f => fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', ...f.split('/')), 'utf8');
const wsc = src('world/ws-client.js').replace(/\r\n/g, '\n'), pd = src('world/packet-dispatcher.js');
const n = (s, name) => s.split("window.lmCounters && window.lmCounters.inc('" + name + "')").length - 1;
ok(n(wsc, 'obsoleteSocketCallbacks') === 3 && n(wsc, 'invalidPackets') === 1, 'ws-client: three live guards and the one RangeError drop guard (_lmBadPacket) count');
ok(n(pd, 'obsoleteAsyncProto') === 2 && n(pd, 'invalidPackets') === 4 && n(pd, 'leaderboardUpdates') === 1, 'packet-dispatcher: 102 inflate drops, 102 decode failure + cut BR 180 results + cut 160 friend record + rejected opcode 50 pie layout (AP-14, AP-16, AP-17), opcode 53/54');
ok(n(src('render/render-webgl-shaders.js'), 'textureUploads') === 1 && n(src('loader/feature-loaders.js'), 'duplicateLoadRequests') === 1, 'skin upload and loader dedupe count');
// connection timing: the real handleMessage of ws-client.js
const ha = wsc.indexOf('        handleMessage(data) {'), hb = wsc.indexOf('\n    });', ha);
const hctx = { Date, RangeError, console: { warn() { } } }; hctx.window = hctx; vm.createContext(hctx);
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
  const W = p => fs.readFileSync(path.join(root, 'LMexpress', 'engine', ...p.split('/')), 'utf8').replace(/\r\n/g, '\n');
  const pf = W('core/world/profiler.js'), a0 = pf.indexOf('    window.lmProtocolAudit = (function () {'), a1 = pf.indexOf('\n    })();', a0);
  const c = {}; c.window = c; vm.createContext(c);
  vm.runInContext(pf.slice(a0, a1 + 10), c);
  const P = c.lmProtocolAudit, main = { serverType: 'agario', gameMode: ':party', ws: 'wss://live-arena-y.agar.io:443' };
  const unit = { player: true }, spe = { player: false };
  const trap = new Proxy({}, { get() { throw new Error('touched'); } });
  let touched = false;
  try { P.add(trap, 'sub', 16, 9); P.protoFields(trap, 61, trap); } catch (e) { touched = true; }
  ok(!touched && P.report().rows.length === 0 && Object.keys(P.report().proto).length === 0, 'AP-23 off: the flag check only, nothing read or counted');
  // ws-client sendMessage: off is the plain send; on counts the plaintext first byte once, only when sent
  const wsc2 = W('core/world/ws-client.js'), s0 = wsc2.indexOf('        sendMessage(message) {'), s1 = wsc2.indexOf('        sendAction(action) {', s0);
  const smSrc = wsc2.slice(s0, s1);
  ok(smSrc.split('if (window._lmProtocolAuditEnabled').length === 3 && smSrc.indexOf('window.lmProtocolAudit.sent(') > smSrc.indexOf('if (!this.sendBuffer(message)) return false;'), 'AP-23 sendMessage: two guarded lines, after the send');
  const fn = start => { const i = wsc2.indexOf(start); return wsc2.slice(i, wsc2.indexOf('\n        },', i) + 11); };
  vm.runInContext('this.SM = {' + smSrc.replace(/,\s*$/, '') + ',\n' + fn('        "shiftKey": function (key) {') + '\n' + fn('        "shiftMessage": function (view, key, write) {') + '};', c);
  const L = Object.assign(c.SM, main, { sent: [], ok: true, connectionOpened: false, connectionIntegrity: true, clientKey: 0x5a5aa5a5 | 0,
    sendBuffer(m) { if (this.ok) this.sent.push(m.getUint8(0)); return this.ok; } });
  c.legendmod = L;
  const v = op => { const d = new DataView(new ArrayBuffer(3)); d.setUint8(0, op); return d; };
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
  let rp = P.report(), out = rp.rows.filter(r => r.layer === 'out');
  const o17 = out.find(r => r.op === 17), o16 = out.find(r => r.op === 16);
  ok(out.length === 2 && o17.count === 1 && o16.count === 1 && o17.role === 'main' && o17.min === 3, 'AP-23 out: plaintext opcodes 17 and 16 (enciphered) counted once, the failed 21 / 22 not');
  // sub per role: main, multibox unit, spectator (the mode comes from the main connection)
  P.add(L, 'sub', 16, 100); P.add(unit, 'sub', 16, 50); P.add(unit, 'sub', 16, 70); P.add(spe, 'sub', 64, 33);
  rp = P.report();
  const sub = (role, op) => rp.rows.find(r => r.layer === 'sub' && r.role === role && r.op === op);
  ok(sub('main', 16).count === 1 && sub('unit', 16).count === 2 && sub('unit', 16).min === 50 && sub('unit', 16).max === 70 &&
    sub('spect', 64).count === 1 && sub('spect', 64).mode === ':party', 'AP-23 sub: inner opcodes per role with size range');
  ok(rp.roles.main.sub === 1 && rp.roles.unit.sub === 2 && rp.roles.spect.sub === 1 && rp.roles.main.out === 2 && !rp.roles.unit.out, 'AP-23 roles summary');
  c.legendmod = { serverType: 'expandingland', isLegendWorld: true };
  P.add(unit, 'sub', 16, 1);
  ok(P.report().roles.unit.sub === 2, 'AP-23: a unit of a non-agar.io main connection is not counted');
  c.legendmod = L;
  // proto: metadata only (no size), presence mask, shapes of 61 / 63 / 64
  P.add(L, 'proto', 63, 0);
  const pr = P.report().rows.find(r => r.layer === 'proto');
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
  for (let i = 0; i < 100; i++) { const o = {}; for (let b = 0; b < 8; b++) if (i & (1 << b)) o['m' + b] = 1; o.z = 1; P.protoFields(L, 201, { type: 201, f: o }); }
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
  [['core/world/economy-handlers.js', '        handleSubmessage(message) {', 'switch (innerOpcode)'], ['spect.js', '    handleSubmessage(message) {', 'switch (innerOpcode)']].forEach(([f, start, sw]) => {
    const t = W(f), h0 = t.indexOf(start), h = t.slice(h0, t.indexOf(sw, h0) + sw.length);
    ok(h0 > 0 && h.split(hook).length === 2 && /innerOpcode = message\.readUInt8\((e|offset)\+\+\);/.test(h) && h.indexOf('switch (message.readUInt8') < 0, 'AP-23 ' + f + ': inner opcode hook');
  });
}
console.log(failed ? failed + ' check(s) failed' : 'all native protobuf checks passed');
process.exit(failed ? 1 : 0);
