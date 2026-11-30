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
console.log(failed ? failed + ' check(s) failed' : 'all native protobuf checks passed');
process.exit(failed ? 1 : 0);
