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
// arena state: disappeared ids written unpacked (20 05 20 07), also packed (22 02 05 07)
d = dec('08 01 12 0b 08 3d ea 03 06 08 09 20 05 20 07');
ok(d.gameArenaStateField && d.gameArenaStateField.orderId === 9 && d.gameArenaStateField.disappeared.join() === '5,7', 'arena state unpacked disappeared ids');
d = dec('08 01 12 0b 08 3d ea 03 06 08 09 22 02 05 07');
ok(d.gameArenaStateField && d.gameArenaStateField.disappeared.join() === '5,7', 'arena state packed disappeared ids');
let threw = false; try { ctx.__dec(hex('08 01 12 07 08 1f fa 01 02 08')); } catch (e) { threw = true; }
ok(threw, 'truncated pong throws (onMobileData catches it)');
// a pong without a pingId: protobufjs keeps the 0 default on the prototype, not as own field
d = dec('08 01 12 05 08 1f fa 01 00');
ok(d.type === 31 && !Object.prototype.hasOwnProperty.call(d.pongField, 'pingId'), 'pong without id has no own pingId (old estimate is used)');
// ping table of agar-actions.js: each pong matched to its own ping, per connection
const act = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-actions.js'), 'utf8');
const pa = act.indexOf('function lmNativePingSent('), pb = act.indexOf('window.lmNativePongRtt = lmNativePongRtt;');
ok(pa > 0 && pb > pa, 'ping table functions found');
const pctx = { Object, Number }; vm.createContext(pctx);
vm.runInContext(act.slice(pa, pb) + '\nthis.sent = lmNativePingSent; this.rtt = lmNativePongRtt;', pctx);
const sock = {}, lm = { _connectSeq: 3, socket: sock };
const own = id => { const o = Object.create({ pingId: 0 }); if (id !== undefined) o.pingId = id; return o; };
pctx.sent(lm, 5, 1000); pctx.sent(lm, 6, 4000);
ok(pctx.rtt(lm, own(5), 1120) === 120, 'pong of ping 5 measures from ping 5 (120 ms), not from the later ping 6');
ok(pctx.rtt(lm, own(5), 1200) === null, 'the same pong twice: no second value');
ok(pctx.rtt(lm, own(77), 4100) === null, 'unknown id: no value');
ok(pctx.rtt(lm, own(), 4100) === null, 'pong without id: no matched value');
lm._connectSeq = 4;
ok(pctx.rtt(lm, own(6), 4100) === null, 'pong of the old connection after a reconnect: ignored');
for (let i = 1; i <= 20; i++) pctx.sent(lm, i, i);
ok(lm._lmPingWait.count <= 8, 'unanswered pings: table stays bounded');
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
ok(Object.keys(C.snapshot()).join() === C.names.join() && C.names.length === 6, 'the set of names is fixed');
cctx.legendmod = { lastPacketReceived: Date.now() - 50, lastValidPacket: 0, _lmLastWorldUpdate: Date.now() - 100 };
const crep = C.report();
ok(crep.connection.lastPacketReceivedMsAgo >= 50 && crep.connection.lastValidPacketMsAgo === null && crep.connection.lastSuccessfulWorldUpdateMsAgo >= 100, 'report has the connection timing');
// the increments are one guarded line at each point
const src = f => fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', ...f.split('/')), 'utf8');
const wsc = src('world/ws-client.js').replace(/\r\n/g, '\n'), pd = src('world/packet-dispatcher.js');
const n = (s, name) => s.split("window.lmCounters && window.lmCounters.inc('" + name + "')").length - 1;
ok(n(wsc, 'obsoleteSocketCallbacks') === 3 && n(wsc, 'invalidPackets') === 2, 'ws-client: three live guards and the two RangeError drops count');
ok(n(pd, 'obsoleteAsyncProto') === 2 && n(pd, 'invalidPackets') === 1 && n(pd, 'leaderboardUpdates') === 1, 'packet-dispatcher: 102 inflate drops, 102 decode failure, opcode 53/54');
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
console.log(failed ? failed + ' check(s) failed' : 'all native protobuf checks passed');
process.exit(failed ? 1 : 0);
