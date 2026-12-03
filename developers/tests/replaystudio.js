/* Replay Studio logic: packet times, bookmarks, clip cutting, .lm files and library entries.
 * Loads ogario/modules/replaystudio.js without a page (only its pure helpers run).
 * node developers/tests/replaystudio.js */
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs'), vm = require('vm'), path = require('path');
const i18n = require('./lib/i18n-env');
/* the engine's address helpers (stats/history-badges.js, loaded before ws-client.js and app-menu.js) */
const HOST = require('./lib/host-helpers').hostHelpers();
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/modules/' + ('replaystudio.js')));
const ctx = { console, Date, Math, JSON, ArrayBuffer, Uint8Array, Uint32Array, DataView, Error, isFinite, Number, String, Array, Object };
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(src, ctx);
const L = ctx.LMReplayStudio && ctx.LMReplayStudio.lib;
let fail = 0;
const check = (n, c) => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/* checks that finish later (promises): the result is printed after them */
const pending = [];
check('module exposes its helpers without a page', !!L && typeof L.detectBookmarks === 'function');

/* 1. times */
const t = [0, 40, 41, 120, 120, 1000];
const d = L.encodeTimes(t);
check('times: deltas round trip', same(L.decodeTimes(d, t.length), t));
check('times: wrong length is rejected', L.decodeTimes(d, t.length + 1) === null);
check('times: negative delta is rejected', L.decodeTimes([0, 5, -1], 3) === null);
check('times: non-number is rejected', L.decodeTimes([0, 'x', 1], 3) === null);
check('times: longer than a day is rejected', L.decodeTimes([0, 25 * 3600 * 1000], 2) === null);
check('times: going backwards is clamped when encoding', same(L.decodeTimes(L.encodeTimes([0, 50, 30, 60]), 4), [0, 50, 50, 60]));
check('times: live copy fills one gap', same(L.cleanTimes([0, 10, undefined, 30], 4), [0, 10, 10, 30]));
check('times: live copy with many gaps falls back', L.cleanTimes(new Array(100).fill(undefined), 100) === null);
check('times: estimate is 40 ms per packet', same(L.estTimes(3), [0, 40, 80]));
check('position at a time counts packets up to it', L.posAtTime(t, t.length, 120) === 5 && L.posAtTime(t, t.length, -1) === 0 && L.posAtTime(t, t.length, 5000) === 6);
check('first packet at or after a time', L.firstAtOrAfter(t, t.length, 41) === 2 && L.firstAtOrAfter(t, t.length, 42) === 3);
check('checkpoint before an index', L.checkpointBefore([0, 50, 90], 89) === 50 && L.checkpointBefore([0, 50, 90], 90) === 90 && L.checkpointBefore([0], 7) === 0);

/* 2. sidecar */
const meta = { t: [0, 10, 20, 30], s: [0, 100, 1, 0], e: [5, 'd', 900], c: [1, 2, 3] };
const side = L.makeSidecar(meta, 4);
check('sidecar: marked and with deltas', side.lmrs === 1 && same(side.t, [0, 10, 10, 10]));
const rs = L.readSidecar(JSON.parse(JSON.stringify(side)), 4);
check('sidecar: read back', !rs.est && same(rs.t, [0, 10, 20, 30]) && same(rs.e, [5, 'd', 900]) && same(rs.s, [0, 100, 1, 0]));
check('sidecar: other packet count means estimated times', L.readSidecar(side, 5).est === true);
check('sidecar: not an object is ignored', L.readSidecar('x', 4).est && L.readSidecar([1], 4).s.length === 0);
const bad = L.readSidecar({ lmrs: 1, s: [0, 1, 2, 3, 'x', 1, 2, 3, 5, 6, 7, 8], e: [1, 'z', 3, 2, 'k', 50, 3, 'k'], c: [1, 2], start: 99 }, 4);
check('sidecar: bad tuples and unknown event types are dropped', same(bad.s, [0, 1, 2, 3, 5, 6, 7, 8]) && same(bad.e, [2, 'k', 50]) && same(bad.c, []) && bad.start === 0);
check('sidecar: found in the game info array', L.findSidecar([1, 'm', 'r', 'n', '{}', side]) === side && L.findSidecar([1, 2]) === null && L.findSidecar(null) === null);

/* 3. bookmarks */
const ev = [];
const E = (tm, ty, v) => ev.push(tm, ty, v);
E(1000, 'k', 100); E(1500, 'k', 50); E(5000, 'k', 30);        // two kills (first two grouped)
E(8000, 'v', 1); E(8500, 'v', 1);                             // one virus bookmark x2
E(10000, 'p', 1);                                             // single split: no bookmark
E(12000, 'p', 1); E(12200, 'p', 1); E(12300, 'p', 1);         // triple split
E(20000, 'p', 2);                                             // double split macro
E(30000, 'd', 5000);
const sm = [];
const S = (tm, m, c, p) => sm.push(tm, m, c, p);
S(14000, 1000, 1, 3); S(14250, 1000, 1, 1); S(14500, 1000, 1, 1); // reaches 1st
S(14750, 1000, 1, 2); S(15000, 1000, 1, 1);                       // back to 1st within 5 s: no new mark
S(16000, 2000, 1, 1); S(16250, 900, 1, 2);                        // big loss 1100
S(25000, 2000, 1, 2); S(25250, 2000, 10, 2);                      // cells jump +9: split without a sent split
S(29000, 6000, 3, 2); S(29250, 3000, 3, 2);                       // loss right before the death: dropped
const marks = L.detectBookmarks({ e: ev, s: sm });
const kinds = marks.map(m => m.k + (m.n > 1 ? m.n : '')).join(',');
check('bookmarks: kinds in time order (' + kinds + ')', kinds === 'kill2,kill,virus2,split3,top1,loss,split2,split9,death');
check('bookmarks: grouped kill sums the mass', marks[0].v === 150 && marks[0].t === 1000);
check('bookmarks: death carries the mass', marks[marks.length - 1].v === 5000);
check('bookmarks: loss amount', marks.find(m => m.k === 'loss').v === 1100);
check('bookmarks: end time limits them', L.detectBookmarks({ e: ev, s: sm }, { endT: 9000 }).length === 3);
const feedLoss = L.detectBookmarks({ e: [16100, 'f', 0], s: [16000, 2000, 1, 0, 16250, 900, 1, 0] });
check('bookmarks: mass lost while feeding is not a loss', feedLoss.length === 0);
const gain = L.detectBookmarks({ e: [], s: [0, 500, 1, 0, 250, 900, 1, 0] });
check('bookmarks: big gain without kill events', gain.length === 1 && gain[0].k === 'gain' && gain[0].v === 400);
check('bookmarks: no gain bookmark when kills are recorded', L.detectBookmarks({ e: [100, 'k', 30], s: [0, 500, 1, 0, 250, 900, 1, 0] }).every(m => m.k !== 'gain'));
const vir = L.detectBookmarks({ e: [1000, 'v', 1], s: [900, 500, 1, 0, 1100, 500, 12, 0] });
check('bookmarks: cells from a virus pop are not a split', vir.length === 1 && vir[0].k === 'virus');
check('peak mass from samples and deaths', L.peakMass({ s: sm, e: ev }) === 6000);

/* 4. clips */
const times = []; for (let i = 0; i < 1000; i++) times.push(i * 100); // 100 s, 10 packets/s
const cell = i => i % 2 === 1;                                        // odd packets are cell updates
const exact = L.cutInterval(times, 600, 700, { checkpoints: [0, 300], compact: false });
check('clip exact: starts at the newest checkpoint', exact.idx[0] === 300 && exact.idx.length === 400 && exact.idx[exact.idx.length - 1] === 699);
check('clip exact: playback starts at In', exact.idx[exact.start] === 600 && exact.times[exact.start] === 30000);
check('clip exact: times rebased to 0', exact.times[0] === 0);
const small = L.cutInterval(times, 600, 700, { checkpoints: [0, 300], compact: true, isCell: cell, warmMs: 10000 });
check('clip small: old cell updates left out', small.idx.length === 100 + 200 && small.idx.filter(i => i < 500).every(i => i % 2 === 0));
check('clip small: warm-up keeps everything', small.idx.indexOf(500) !== -1 && small.idx.indexOf(501) !== -1);
check('clip small: start at In, earlier packets at time 0', small.idx[small.start] === 600 && small.times[small.start] === 10000 && small.times[0] === 0);
check('clip: times never go back', small.times.every((v, i, a) => !i || v >= a[i - 1]));
check('clip: In at a checkpoint starts there', L.cutInterval(times, 300, 310, { checkpoints: [0, 300] }).idx[0] === 300);
check('clip: out of range is clamped', L.cutInterval(times, -5, 5000, {}).idx.length === 1000);
/* a clip that starts at a later checkpoint takes the newest packet of each kind from before it */
{
  const bdv = (x0, y0, x1, y1, gt) => { const v = new DataView(new ArrayBuffer(gt == null ? 33 : 37)); v.setUint8(0, 64); [x0, y0, x1, y1].forEach((x, i) => v.setFloat64(1 + i * 8, x, true)); if (gt != null) v.setUint32(33, gt, true); return v; };
  const one = (...b) => new DataView(new Uint8Array(b).buffer);
  check('carry kinds: borders (handshake with game type, full agar.io, other), beacon, leaderboard, pie, camera',
    typeof L.carryKind === 'function' && L.carryKind(bdv(-7071, -7071, 7071, 7071, 0)) === 'bg' && L.carryKind(bdv(-7071, -7071, 7071, 7071, 0xFFFFFFFF)) === 'bf' && L.carryKind(bdv(0, 0, 14190, 14100)) === 'bf' &&
    L.carryKind(bdv(100, 100, 4350, 2660)) === 'b' && L.carryKind(one(64, 1, 2)) === '' && L.carryKind(one(240, 0x4C, 0x57, 1)) === 'el' && L.carryKind(one(240, 0x4C, 0x4D)) === '' &&
    L.carryKind(one(49, 0)) === 'lb' && L.carryKind(one(53)) === 'lb' && L.carryKind(one(54)) === 'lb' && L.carryKind(one(50)) === 'pie' && L.carryKind(one(17)) === 'cam' &&
    L.carryKind(one(16)) === '' && L.carryKind(one(18)) === '');
  const carry = [1, 'bg', 2, 'el', 5, 'lb', 40, 'b', 120, 'lb', 250, 'cam', 299, 'b', 310, 'lb', 650, 'b'];
  const c1 = L.cutInterval(times, 600, 700, { checkpoints: [0, 300], compact: false, carry });
  check('clip carry: newest of each kind before the checkpoint, in packet order, then the checkpoint (' + c1.idx.slice(0, 6) + ')',
    same(c1.idx.slice(0, 6), [1, 2, 120, 250, 299, 300]) && c1.idx.length === 405 && c1.idx[c1.start] === 600 && c1.times.slice(0, 6).every(v => v === 0) && c1.times[c1.start] === 30000);
  const c2 = L.cutInterval(times, 600, 700, { checkpoints: [0, 300], compact: true, isCell: cell, warmMs: 10000, carry });
  check('clip carry: compact clips too, times never go back', c2.idx.slice(0, 5).join() === '1,2,120,250,299' && c2.idx[5] === 300 && c2.idx[c2.start] === 600 && c2.times.every((v, i, a) => !i || v >= a[i - 1]));
  check('clip carry: a clip from packet 0 has everything already', same(L.cutInterval(times, 10, 50, { checkpoints: [0, 300], carry }).idx, L.cutInterval(times, 10, 50, { checkpoints: [0, 300] }).idx));
}
const cs = L.cutSide({ s: [5000, 1, 1, 0, 65000, 2, 1, 0], e: [61000, 'k', 30, 80000, 'd', 9], c: [] }, 50000, 50000, 69900);
check('clip: samples and events of the span, rebased', same(cs.s, [15000, 2, 1, 0]) && same(cs.e, [11000, 'k', 30]));

/* 5. .lm files */
const pk = [new DataView(new Uint8Array([16, 1, 2, 255]).buffer), new DataView(new Uint8Array([18]).buffer), new DataView(new Uint8Array([0, 200, 7]).buffer, 1, 2)];
const spec = [1700000000000, ':ffa', 'EU', 'nick', '{"a":"https://x/y.png"}'];
const text = L.lmFileParts(pk, spec, { lmrs: 1, t: [0, 20, 20], s: [], e: [], c: [] }).join('');
const arr = JSON.parse(text);
check('file: old layout (packets then the game info array)', arr.length === 4 && typeof arr[0] === 'string' && Array.isArray(arr[3]) && arr[3][4] === spec[4]);
const back = L.parseLmText(text);
check('file: packets read back (view offsets kept)', back.packets.length === 3 && same(Array.from(new Uint8Array(back.packets[2].buffer)), [200, 7]) && back.packets[0].getUint8(3) === 255);
check('file: Studio data read back', !back.side.est && same(back.side.t, [0, 20, 40]));
const old = L.parseLmText(JSON.stringify(['\u0010\u0001', '\u0012', [1, 'm', 'r', 'n']]));
check('file: old file without Studio data', old.packets.length === 2 && old.side.est === true);
check('file: old file ending with null', L.parseLmText(JSON.stringify(['\u0010', null])).packets.length === 1);
/* a file saved by the old replay window (LMexpress/replay.js saveTextAsFile, now removed):
 * each packet's whole buffer as a binary string (ab2str, in 32 KB chunks), the game info last */
const oldAb2str = buf => { const b = new Uint8Array(buf); let o = ''; for (let i = 0; i < b.length; i += 32768) o += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return o; };
const big = new Uint8Array(70000); for (let i = 0; i < big.length; i++) big[i] = (i * 7) & 255;
const oldPk = [new Uint8Array([16, 0, 128, 255]).buffer, new Uint8Array([18]).buffer, big.buffer];
const oldSpec = [1600000000000, ':party', 'EU-London', 'old nick', '{"old nick":"https://example.com/s.png"}'];
const oldWin = L.parseLmText(JSON.stringify(oldPk.map(oldAb2str).concat([oldSpec])));
check('file: old replay window file opens (bytes, big packet, game info, estimated times)', oldWin.packets.length === 3 &&
  same(Array.from(new Uint8Array(oldWin.packets[0].buffer)), [16, 0, 128, 255]) && oldWin.packets[2].byteLength === 70000 &&
  oldWin.packets[2].getUint8(69999) === big[69999] && same(oldWin.spec, oldSpec) && oldWin.side.est === true && oldWin.side.start === 0);
const resaved = JSON.parse(L.lmFileParts(oldWin.packets, oldWin.spec, null).join(''));
check('file: an old file exported again keeps the old layout', resaved.length === 4 && resaved[0] === oldAb2str(oldPk[0]) && same(resaved[3], oldSpec));
let threw = false; try { L.parseLmText('{"a":1}'); } catch (e) { threw = true; }
check('file: not a replay is rejected', threw);
check('file: game info padded for old readers (skins slot)', same(L.fileSpec([5], null), [5, '', '', '', '{}']));
check('file: an older Studio object is replaced, not doubled', L.fileSpec([1, 'm', 'r', 'n', '{}', { lmrs: 1 }], { lmrs: 1, x: 1 }).filter(v => v && typeof v === 'object').length === 1);

/* 6. library entries */
const packed = L.packPackets(pk);
const un = L.unpackPackets(packed.buf, packed.lens);
check('library: packets pack and unpack', un.length === 3 && un[2].byteLength === 2 && un[2].getUint8(0) === 200 && un[0].buffer !== un[1].buffer);
check('library: damaged lengths are rejected', L.unpackPackets(packed.buf, new Uint32Array([99]).buffer) === null && L.unpackPackets('x', packed.lens) === null);
const good = { id: 'r1abc', name: '  My  game\u0007 ', tags: ['Kill', 'kill', ' best ', '', 'x'.repeat(40)], date: 1700000000000, server: 'expanding.land', packets: 120, duration: 60000, peakMass: 12000.4, bytes: 5000 };
const v = L.validateRecord(good);
check('library: valid entry kept, text cleaned', v && v.name === 'My  game' && v.peakMass === 12000);
check('library: tags trimmed, lower case, unique, short', v && same(v.tags, ['kill', 'best', 'x'.repeat(24)]));
check('library: bad id rejected', L.validateRecord(Object.assign({}, good, { id: '../x' })) === null);
check('library: bad date rejected', L.validateRecord(Object.assign({}, good, { date: 'today' })) === null);
check('library: bad packet count rejected', L.validateRecord(Object.assign({}, good, { packets: 0 })) === null && L.validateRecord(Object.assign({}, good, { packets: 1.5 })) === null);
check('library: not an object rejected', L.validateRecord(null) === null && L.validateRecord([good]) === null);
check('library: bad numbers become 0', L.validateRecord(Object.assign({}, good, { duration: -5, peakMass: NaN })).duration === 0);
check('library: tags from text', same(L.parseTags('Kill, #top; funny,,'), ['kill', 'top', 'funny']));
const lst = [L.validateRecord(good), L.validateRecord(Object.assign({}, good, { id: 'r2', name: 'Another', tags: ['top'], date: 1800000000000, peakMass: 5 }))];
check('library: search by tag and words', L.searchRecords(lst, '#top').length === 1 && L.searchRecords(lst, 'my game').length === 1 && L.searchRecords(lst, '').length === 2);
check('library: sort newest / by mass', L.sortRecords(lst, 'new')[0].id === 'r2' && L.sortRecords(lst, 'mass')[0].id === 'r1abc' && L.sortRecords(lst, 'name')[0].name === 'Another');
check('server label from a key', L.serverLabel('wss://eu.expanding.land:443/x?t=1(2)') === 'eu.expanding.land:443' && L.serverLabel('abc1234(3).lm') === 'abc1234');

/* 7. playback: the real driver (RS.drive) on a fake clock, with the game's own replay hooks taken from
 * ogario/ogario.v4.js (LMEvents, _lmEvReplay, lmReplayResetWorld, playReplayLM, replayfunctions,
 * onPlayerDeath) and a small stand-in protocol whose packets add, move, eat and remove cells, set own
 * cells, the border, the camera and the leaderboard, and clear all (18) or own cells (20). The world
 * after every step must equal the packets played forwards from the take-over up to that position. */
{
const v4 = _lmReadSource(process.argv[3] || _lmResolvePath('ogario/' + ('ogario.v4.js')));
const NL4 = v4.includes('\r\n') ? '\r\n' : '\n';
const cut4 = (from, to) => { const a = v4.indexOf(from.replace(/\n/g, NL4)), b = v4.indexOf(to.replace(/\n/g, NL4), a + 1); return a < 0 || b < 0 ? null : v4.slice(a, b); };
const coreSrc = {
  events: cut4('/* LMEvents: hooks for user scripts', 'window.spects = window.spects'),
  reset: cut4('function lmReplayResetWorld() {', 'window.lmReplayResetWorld = lmReplayResetWorld;'),
  ev: cut4('function _lmEvReplay(on, reason, start) {', 'window._lmEvReplay = _lmEvReplay;'),
  types: cut4('var LM_REPLAY_PROTOCOLS = ', '/* The replay connection (token replay^<key>)'),
  play: cut4('function playReplayLM(temp, startAt) {', '/* Replay controls of the replay bar'),
  rf: cut4('        replayfunctions() {\n', '        closeConnection() {'),
  eviction: cut4('function lmRecCanEvict(', '/* called every MiB of recorded packets'),
  /* the Join box value replayfunctions names the recording after (missing in older cores) */
  tbv: cut4('function _lmTokenBoxValue(id) {', '/* The Private list entries') || '',
  death: cut4('        onPlayerDeath() {\n', '        findOwnedVanillaSkin() {')
};
check('game replay hooks found in ogario.v4.js', Object.keys(coreSrc).every(k => coreSrc[k]));
/* the main client's connect() (realConnect below) */
const connSrc = cut4('        connect(t) {\n', '        onOpen() {\n');
check('the main client\'s connect() found in ogario.v4.js', !!connSrc);
/* the Expanding Land map event methods of the main client (opcode 200 handleMapEvent; _lmResetMapEvent
 * and _lmMapEventElapsed are new, missing in older cores) and the recording's clock they read */
const mevSrc = (cut4('        _lmResetMapEvent() {\n', '        /* \u2500\u2500 Expanding Land: Handle map resize events') || '') +
  (cut4('        handleMapEvent(eventType', '        /* Every game packet (live and replay) comes here.') || '');
const rcSrc = cut4('function lmReplayClockMs(lm) {', 'window.lmReplayClockMs = lmReplayClockMs;') || '';
/* the game's own handlers of what packets do besides the world (chat, sounds, spawn, death, respawn,
 * menu) and its renderer's frame callback; lmReplayChatCut is new (missing in older cores) */
const sideSrc = {
  chat: cut4('        displayChatMessage(time, caseof, plId, msg, unnamed, srvName, teamCommand) {\n', '        displayUserList('),
  /* playSound with its volume lookup (_lmSoundChannel), up to the next method; not the commented-out copy before it */
  sound: cut4('\n        playSound(audio) {\n', '        setFBIDs() {'),
  spawn: cut4('        onPlayerSpawn() {\n', '        onPlayerDeath() {\n'),
  playTrig: cut4('        _lmPlayButton(sel) {\n', '        _lmQuickAudit('),
  resp: cut4('        autoResp() {\n', '        setAutoResp() {'),
  menu: cut4('        showMenu(value) {\n', '        escapeHTML: function'),
  render: cut4('        render() {\n', '        init() {\n')
};
const cutSrc = cut4('function lmReplayChatCut(sess, from) {', 'window.lmReplayChatCut = lmReplayChatCut;');
const drSrc = _lmReadSource(process.argv[4] || _lmResolvePath('ogario/modules/' + ('deathrecap.js')));
check('game chat, sound, spawn, death, respawn, menu and render handlers found in ogario.v4.js', Object.keys(sideSrc).every(k => sideSrc[k]));
const pk = (...b) => new DataView(new Uint8Array(b).buffer);
/* the stand-in protocol: 1 add id x size, 2 remove id, 3 eat eater eaten, 4 move id x, 32 own id,
 * 20 clear own, 18 clear all (Expanding Land keeps the border, and a living player's own ids: its
 * resync, R14-1), 64 border half-size/10, 17 camera x,
 * 49 leaderboard n (also your place), 200 Expanding Land map event type (the game's handleMapEvent
 * where the world has it, else its phase and active only) */
function applyPk(w, d, env) {
  const op = d.getUint8(0), a = d.byteLength > 1 ? d.getUint8(1) : 0, b = d.byteLength > 2 ? d.getUint8(2) : 0, c = d.byteLength > 3 ? d.getUint8(3) : 0;
  const del = id => { const x = w.indexedCells[id]; if (!x) return; delete w.indexedCells[id]; w.cells = w.cells.filter(e => e !== x); const o = w.playerCellIDs.indexOf(id); if (o !== -1) { w.playerCellIDs.splice(o, 1); w.playerCells = w.playerCells.filter(e => e !== x); if (!w.playerCellIDs.length && w.play) { w.play = false; env && env.died(); } } };
  if (op === 1) { del(a); const x = { id: a, x: b, size: c }; w.indexedCells[a] = x; w.cells.push(x); w.cellcolors['n' + a] = w.cellcolors['n' + a] || '#' + a; if (w.playerCellIDs.indexOf(a) !== -1) { x.isPlayerCell = true; w.playerCells.push(x); } }
  else if (op === 2) del(a);
  else if (op === 3) { const e = w.indexedCells[a], v = w.indexedCells[b]; if (e && v) { const own = w.playerCellIDs.indexOf(a) !== -1; e.size += v.size; del(b); if (own && env && env.ate) env.ate(e, v); } }
  else if (op === 99) { if (env && env.chat) env.chat(a); }     // chat line a
  else if (op === 250) { if (env && env.toast) env.toast(a); }  // a server notice (toast)
  else if (op === 4) { if (w.indexedCells[a]) w.indexedCells[a].x = b; }
  else if (op === 32) { if (w.playerCellIDs.indexOf(a) === -1) w.playerCellIDs.push(a); const x = w.indexedCells[a]; if (x && w.playerCells.indexOf(x) === -1) { x.isPlayerCell = true; w.playerCells.push(x); } if (!w.play) { w.play = true; env && env.spawned(); } }
  else if (op === 20) { w.playerCellIDs = []; w.playerCells = []; }
  else if (op === 18) { w.indexedCells = {}; w.cells = []; w.playerCells = []; if (!(w.isLegendWorld && w.play)) w.playerCellIDs = []; if (!w.isLegendWorld) { w.mapMinX = -70; w.mapMaxX = 70; w.mapSize = 140; } }
  else if (op === 64 && d.byteLength >= 33) { const x0 = d.getFloat64(1, true), x1 = d.getFloat64(17, true); w.mapMinX = x0; w.mapMaxX = x1; w.mapSize = x1 - x0; w._lmServerBorder = Object.freeze({ minX: x0, maxX: x1 }); } // the real layout (bd)
  else if (op === 64) { w.mapMinX = -a * 10; w.mapMaxX = a * 10; w.mapSize = a * 20; w._lmServerBorder = Object.freeze({ minX: -a * 10, maxX: a * 10 }); }
  else if (op === 17) { w.viewX = a; w.scale = b / 10; }
  else if (op === 49) { w.leaderboard = []; for (let i = 0; i < a; i++) w.leaderboard.push({ nick: 'p' + i + '.' + b, id: i }); w.playerPosition = a; }
  else if (op === 200) {
    const tr = d.byteLength >= 43 ? d.getUint32(34, true) : b;
    if (w.handleMapEvent) w.handleMapEvent(a, 20000, 10000, 0, 0, tr, 50, -1);
    else { const me = w.mapEvent = Object.assign({}, w.mapEvent); me.phase = a >= 1 && a <= 4 ? a : 0; me.active = !!me.phase; }
  }
}
const WORLD_KEYS = ['indexedCells', 'cells', 'playerCells', 'playerCellIDs', 'cellcolors', 'play', 'mapMinX', 'mapMaxX', 'mapSize', '_lmServerBorder', 'viewX', 'scale', 'leaderboard', 'playerPosition', 'isLegendWorld', 'mapEvent'];
function cloneWorld(l) {
  const w = {};
  WORLD_KEYS.forEach(k => { w[k] = l[k]; });
  w.indexedCells = {}; w.cells = []; w.playerCells = [];
  Object.values(l.indexedCells).forEach(x => { const y = Object.assign({}, x); w.indexedCells[y.id] = y; w.cells.push(y); });
  w.playerCells = l.playerCells.map(x => w.indexedCells[x.id]).filter(Boolean);
  w.playerCellIDs = l.playerCellIDs.slice(); w.cellcolors = Object.assign({}, l.cellcolors); w.leaderboard = JSON.parse(JSON.stringify(l.leaderboard || []));
  w.mapEvent = l.mapEvent && Object.assign({}, l.mapEvent);
  return w;
}
function sig(w) {
  return JSON.stringify({
    cells: Object.values(w.indexedCells).map(x => [x.id, x.x, x.size]).sort((p, q) => p[0] - q[0]), list: w.cells.length,
    own: w.playerCellIDs.slice().sort(), ownCells: w.playerCells.length, colors: Object.keys(w.cellcolors).sort().length, play: !!w.play,
    border: [w.mapMinX, w.mapMaxX, w.mapSize, w._lmServerBorder && w._lmServerBorder.maxX], cam: [w.viewX, w.scale],
    lb: (w.leaderboard || []).map(e => e.nick), place: w.playerPosition, zone: w.mapEvent ? [!!w.mapEvent.active, w.mapEvent.phase | 0] : null
  });
}
function driverEnv(packets, opts) {
  opts = opts || {};
  let clock = 1000, tid = 0, timers = [], token = '';
  const g = { console: { log() { }, warn() { }, error: console.error }, Date, Math, JSON, ArrayBuffer, Uint8Array, Uint32Array, DataView, Error, isFinite, Number, String, Array, Object, Map, Set, WeakSet, Promise, parseInt, Boolean };
  g.window = g;
  g.document = { createElement: () => ({}), getElementById: () => null };
  g.performance = { now: () => clock };
  g.setTimeout = (fn, ms) => { timers.push({ id: ++tid, at: clock + Math.max(0, +ms || 0), fn }); return tid; };
  g.clearTimeout = id => { timers = timers.filter(t => t.id !== id); };
  g.setInterval = () => 0; g.clearInterval = () => { };
  g.requestAnimationFrame = () => 0; g.cancelAnimationFrame = () => { };
  g.localStorage = { getItem: () => null, setItem() { } };
  g.defaultmapsettings = {};
  const env = { g, handled: 0, seenCtx: [], log: [], ctxLog: [], hist: [], costMs: opts.costMs || 0, busy: 0 };
  /* a live connection or a replay one (recreateWS: replay tokens play 500 ms after the connect) */
  /* realConnect: the game's own connect() (ws-client.js) runs for a replay token, its per-connection
   * resets on this stand-in client (flushCellsData empties the world as lmReplayResetWorld does; the
   * socket setup, _finishConnect, ends with replayfunctions) and everything else stubbed */
  const realConnect = (url, rf) => {
    const stub = new Proxy(function () { }, { get: (t, k) => k === Symbol.toPrimitive ? () => '' : k === 'then' ? undefined : stub, set: () => true, apply: () => stub, construct: () => stub });
    const self = new Proxy(l, { get: (t, k) => k in t ? t[k] : k === 'flushCellsData' ? () => g.lmReplayResetWorld() : k === '_finishConnect' ? () => rf.call(l) : stub });
    const win = new Proxy(g, { get: (t, k) => k in t ? t[k] : stub });
    const base = { window: win, LM: self, setTimeout: () => 0, clearTimeout() { }, setInterval: () => 0, clearInterval() { }, console: { log() { }, info() { }, warn() { }, error() { } },
      Date, Math, Object, Array, String, Number, Boolean, JSON, parseInt, URL, Promise, Map, Set, Error, undefined,
      _lmAddrParts: HOST._lmAddrParts, _lmAddrHostIs: HOST._lmAddrHostIs };
    const scope = new Proxy(base, { has: () => true, get: (t, k) => k === Symbol.unscopables ? undefined : k in t ? t[k] : stub });
    new Function('scope', 'with (scope) { return ({' + connSrc.replace(/,\s*$/, '') + '}).connect; }')(scope).call(self, url);
  };
  const connect = t => {
    token = t;
    const rf = vm.runInContext('({' + coreSrc.rf.replace(/,\s*$/, '') + '}).replayfunctions', g);
    if (t.indexOf('replay') !== -1) {
      if (opts.realConnect) realConnect('wss://imsolo.pro.replay:2000', rf);
      else { l.ws = 'wss://imsolo.pro.replay:2000'; rf.call(l); }
      g.setTimeout(() => { if (String(l.ws).indexOf('replay') !== -1) g.playReplayLM(t.split('^')[1]); }, 500);
    } else { l.ws = t; rf.call(l); }
  };
  env.connect = connect;
  g.$ = sel => ({ val(v) { if (v === undefined) return sel === '#server-token' ? token : ''; if (sel === '#server-token') token = v; }, trigger() { if (sel === '#server-join') g.setTimeout(() => connect(token), 5); }, hide() { }, text: () => '' });
  /* flushData as the game's (app-skins.js): without keepSkins the skins map goes to the latest live
   * recording's game info and is emptied (flushSkinsMap) */
  g.application = { customSkinsMap: { bob: 'https://own.example/bob.png' }, flushData(keepSkins) { if (keepSkins) return; const k = g.temporaryRecordedProtocol; if (k && g.RecordedArenasSpecifications[k]) g.RecordedArenasSpecifications[k].push(JSON.stringify(this.customSkinsMap)); this.customSkinsMap = Object.create(null); }, gameServerJoin(t) { token = t; g.setTimeout(() => connect(t), 5); } };
  const l = g.legendmod = {
    ws: 'wss://live.example:443', play: false, indexedCells: {}, cells: [], playerCells: [], playerCellIDs: [], food: [], viruses: [], removedCells: [], cellcolors: Object.create(null),
    mapMinX: -500, mapMaxX: 500, mapSize: 1000, _lmServerBorder: null, viewX: 77, scale: 1, leaderboard: [{ nick: 'live', id: 9 }], playerPosition: 3, isLegendWorld: !!opts.el,
    mapEvent: { active: false, phase: 0 }, decayInfo: { active: false },
    handleMessage(d) { env.handled++; env.seenCtx.push(!!g._lmEvReplayOn); if (env.costMs) { clock += env.costMs; env.busy += env.costMs; } applyPk(l, d, env); }
  };
  env.l = l;
  /* LMEvents: the game emits spawn / death from the packets and massUpdate every frame while playing */
  vm.createContext(g);
  vm.runInContext(coreSrc.eviction + '\n' + coreSrc.tbv + '\n' + coreSrc.events + '\n' + coreSrc.reset + '\nwindow.lmReplayResetWorld = lmReplayResetWorld;\n' + coreSrc.ev + '\nwindow._lmEvReplay = _lmEvReplay;\n' + coreSrc.types + '\n' + coreSrc.play +'\nwindow.playReplayLM = playReplayLM;', g);
  /* the game's map event methods on the stand-in client (its own LM) */
  if (mevSrc && rcSrc) {
    g.LM = l;
    vm.runInContext(rcSrc + '\nwindow.lmReplayClockMs = lmReplayClockMs;', g);
    Object.assign(l, vm.runInContext('({' + mevSrc.replace(/,\s*$/, '') + '})', g));
  }
  ['spawn', 'death', 'massUpdate'].forEach(n => g.LMEvents.on(n, d => env.ctxLog.push(n + ':' + d.context)));
  ['replayStart', 'replayStop'].forEach(n => g.LMEvents.on(n, d => env.log.push(n + (d.reason ? ':' + d.reason : ''))));
  env.spawned = () => g.LMEvents.emit('spawn', { time: clock });
  env.died = () => g.LMEvents.emit('death', { time: clock, mass: 1, msAlive: 1 });
  env.frame = () => { if (l.play) g.LMEvents.emit('massUpdate', { mass: 10, cells: l.playerCells.length }); };
  /* real: the game's own handlers (sideSrc) for chat lines, sounds, spawn, death, respawn and menu, the
   * real death recap (deathrecap.js) and a chat box; env.hooks lists what they did besides the world */
  if (opts.real) {
    const hooks = env.hooks = [];
    g.Date = class extends Date { static now() { return clock; } };
    const byId = {};
    class El {
      constructor(tag) { this.tagName = tag; this.children = []; this.style = {}; this.attrs = {}; this._text = ''; this.parentNode = null; this.id = ''; }
      get textContent() { return this._text; }
      set textContent(v) { this._text = String(v); }
      get childNodes() { return this.children; }
      get firstChild() { return this.children[0] || null; }
      get lastChild() { return this.children[this.children.length - 1] || null; }
      get nextSibling() { const a = this.parentNode ? this.parentNode.children : []; return a[a.indexOf(this) + 1] || null; }
      appendChild(c) { c.parentNode = this; this.children.push(c); if (c.id) byId[c.id] = c; return c; }
      removeChild(c) { this.children = this.children.filter(x => x !== c); c.parentNode = null; return c; }
      getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }
      getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; }
    }
    const body = new El('body'), box = new El('div');
    box.id = 'chat-box'; body.appendChild(box);
    env.chatLines = () => box.children.map(e => +(/line (\d+)/.exec(e._text) || [0, -1])[1]);
    g.document = { createElement: t => { const e = new El(t); e._made = true; return e; }, getElementById: id => (byId[id] && byId[id].parentNode ? byId[id] : null), body, hidden: false };
    g.innerWidth = 915; g.innerHeight = 412;
    const q = sel => {
      const o = {
        val(v) { if (v === undefined) return sel === '#server-token' ? token : ''; if (sel === '#server-token') token = v; return o; },
        trigger() { if (sel === '#server-join') g.setTimeout(() => connect(token), 5); return o; },
        append(html) {
          if (sel !== '#chat-box') return o;
          const e = new El('div'), s = /data-lm-rp="(\d+)"/.exec(html), i = /data-lm-rpi="(\d+)"/.exec(html);
          if (s) e.attrs['data-lm-rp'] = s[1];
          if (i) e.attrs['data-lm-rpi'] = i[1];
          e._text = html.replace(/<[^>]*>/g, '');
          box.appendChild(e);
          return o;
        },
        slice(a, b) { const list = sel === '#chat-box .message' ? box.children.slice(a, b) : []; return { remove() { list.forEach(x => box.removeChild(x)); } }; },
        click() { if (sel === '.btn-play' || sel === '.btn-play-guest') hooks.push('respawn'); return o; },
        show() { if (sel === '#overlays') hooks.push('menu'); return o; }, fadeIn() { if (sel === '#overlays') hooks.push('menu'); return o; },
        hide() { if (sel === '#overlays') hooks.push('menu-hide'); return o; }, fadeOut() { if (sel === '#overlays') hooks.push('menu-hide'); return o; },
        remove() { return o; }, perfectScrollbar() { return o; }, stop() { return o; }, animate() { return o; }, prop() { return 0; }, is() { return false; }, text: () => '',
        length: 1, 0: { disabled: false, closest() { return null; } },
        filter(fn) { return fn.call(o[0], 0, o[0]) ? o : { length: 0, filter() { return this; }, first() { return this; }, click() { } }; },
        first() { return o; }
      };
      return o;
    };
    g.$ = g.jQuery = q;
    const toast = () => { hooks.push('toast'); };
    g.toastr = { success: toast, info: toast, warning: toast, error: toast, clear() { }, options: {} };
    g.defaultmapsettings = Object.assign(g.defaultmapsettings, { showChatBox: true, chatSounds: true, autoResp: true });
    g.legendmod5 = g.defaultmapsettings;
    g.chatLimit = 100;
    g.ogario = l; /* the game's ogario is its protocol object (window.legendmod) */
    const noop = () => { };
    g.__env = new Proxy({}, { has: (t, k) => typeof k === 'string' && !(k in g) && !(k in globalThis), get: (t, k) => (k in t ? t[k] : noop) });
    const app = vm.runInContext('with (__env) { ({' + [sideSrc.chat, sideSrc.sound, sideSrc.spawn, sideSrc.playTrig, coreSrc.death, sideSrc.resp, sideSrc.menu].join('').replace(/,\s*$/, '') + '}) }', g);
    Object.assign(g.application, app, {
      chatHistory: [], commandHistory: [], teamPlayers: [], messageSound: { currentTime: 0, pause() { }, play() { hooks.push('sound'); } },
      parseMessage: x => x, escapeHTML: x => String(x), addChatUser: noop, isChatUserMuted: () => false,
      sendPlayerSpawn: () => hooks.push('spawn'), sendPlayerDeath: () => hooks.push('death'), setAutoResp: noop,
      updateDeathLocations: noop, unlockButtons: noop, clearOwnCustomSkin: noop, cacheCustomSkin: noop
    });
    if (cutSrc) vm.runInContext(cutSrc + '\nwindow.lmReplayChatCut = lmReplayChatCut;', g);
    ['spawn', 'death', 'chat'].forEach(n => g.LMEvents.on(n, () => hooks.push('ev:' + n)));
    i18n(g);
    vm.runInContext(drSrc, g);
    /* as the game's packet handlers call them (updateCells, opcode 32, 99, 250, the eat loop) */
    env.spawned = () => { g.application.hideMenu(); l.playerColor = '#ff0000'; g.application.onPlayerSpawn(); };
    env.died = () => { g.application.onPlayerDeath(); g.application.showMenu(300); };
    env.chat = n => { g.application.displayChatMessage('00:00', 101, 7, 'bob: line ' + n); };
    env.toast = n => { g.toastr.info('notice ' + n); };
    env.ate = (e, v) => { if (g._lmDROn) g.LMDeathRecap.eat(e, Object.assign({ targetNick: 'p' + v.id }, v), true, false, 30); };
  }
  /* recordings */
  g.RecordedProtocol = {}; g.RecordedArenasSpecifications = {}; g.RecordedProtocolArenas = [];
  env.add = (key, list, skins) => {
    const arr = list.slice();
    arr._lmSide = { t: list.map((_, i) => i * 40), est: false, s: [], e: [], c: [], start: 0 };
    g.RecordedProtocol[key] = arr; g.RecordedArenasSpecifications[key] = [1700000000000, ':ffa', 'EU', 'nick', JSON.stringify(skins || { bob: 'https://rec.example/bob.png' })];
    g.RecordedProtocolArenas.push(key);
    return key;
  };
  vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/_namespace.js')), g);
  vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/html-escape.js')), g);
  vm.runInContext(_lmReadSource(opts.module || process.argv[2] || _lmResolvePath('ogario/modules/' + ('replaystudio.js'))), g);
  env.RS = g.LMReplayStudio;
  env.advance = (ms, each) => {
    const end = clock + ms;
    for (; ;) {
      timers.sort((p, q) => p.at - q.at || p.id - q.id);
      const t = timers[0];
      if (!t || t.at > end) break;
      timers.shift();
      if (t.at > clock) clock = t.at;
      /* stallMs: a busy page runs every timer that much later; stalled() sees the page then */
      if (env.stallMs) { clock += env.stallMs; if (env.stalled) env.stalled(); }
      t.fn();
      env.frame();
      if (each) each();
    }
    clock = Math.max(clock, end);
  };
  env.now = () => clock;
  /* the world played forwards from the take-over up to pos */
  env.ref = pos => { const w = cloneWorld(env.base); const arr = g.RecordedProtocol[env.key]; for (let i = 0; i < pos; i++) applyPk(w, arr[i], null); return sig(w); };
  const take = g.playReplayLM;
  g.playReplayLM = function (k, s) { env.key = k; const r0 = take(k, s); return r0; };
  env.start = (key, pos, autoplay) => {
    env.key = key;
    env.RS.drive.select(key);
    /* the state at the take-over (after playReplayLM emptied the world), for the reference */
    const to = env.RS.takeOver;
    env.RS.takeOver = function (k, s) { env.base = cloneWorld(l); return to.call(this, k, s); };
    if (autoplay) env.RS.drive.play(1); else env.RS.drive.seek(pos, false);
    env.advance(600);
    env.RS.takeOver = to;
  };
  env.st = () => env.RS.state();
  return env;
}
if (Object.keys(coreSrc).every(k => coreSrc[k])) {
  /* the auditor's case: A added, B added, A removed; one step back from 3 shows A and B */
  {
    const e = driverEnv();
    const k = e.add('wss://a.example/1', [pk(1, 1, 10, 5), pk(1, 2, 20, 5), pk(2, 1), pk(4, 2, 30), pk(4, 2, 31), pk(4, 2, 32), pk(4, 2, 33), pk(4, 2, 34), pk(4, 2, 35), pk(4, 2, 36), pk(4, 2, 37), pk(4, 2, 38)]);
    e.start(k, 3, false);
    const at3 = sig(e.l) === e.ref(3);
    e.RS.drive.play(-1);
    let first = null;
    e.advance(2000, () => { if (first === null && !e.st().seeking && e.st().pos === 2) first = sig(e.l); });
    check('backwards: one step from 3 back to 2 shows A and B again (A was removed by packet 3)', at3 && first === e.ref(2) && Object.keys(JSON.parse(first).cells).length === 2);
  }
  /* add/remove/eat/spawn/border expand+shrink/multibox with checkpoints, both map kinds */
  const big = [pk(64, 50), pk(49, 3, 1), pk(17, 5, 10)];
  for (let i = 1; i <= 12; i++) big.push(pk(1, i, i * 3, 4 + i));
  big.push(pk(32, 1), pk(4, 1, 99), pk(3, 1, 2), pk(3, 1, 3), pk(2, 4), pk(64, 80), pk(17, 9, 12), pk(49, 4, 2)); // eat, remove, border grows
  big.push(pk(32, 5), pk(32, 6), pk(3, 5, 7), pk(20), pk(32, 8), pk(2, 9), pk(18));                               // multibox units, clear own, clear all
  for (let i = 20; i <= 30; i++) big.push(pk(1, i, i, 3));
  big.push(pk(32, 20), pk(3, 20, 21), pk(64, 60), pk(49, 2, 3), pk(2, 22), pk(17, 40, 8), pk(3, 20, 23), pk(18)); // border shrinks, clear all
  for (let i = 40; i <= 50; i++) big.push(pk(1, i, i, 2), pk(4, i, i + 1));
  big.push(pk(32, 40), pk(2, 40), pk(32, 41), pk(64, 70), pk(49, 5, 4), pk(3, 41, 42), pk(2, 43));                 // death and respawn
  for (let i = 0; i < 20; i++) big.push(pk(4, 44, i));
  [false, true].forEach(el => {
    const name = el ? 'Expanding Land' : 'agar.io-like';
    const e = driverEnv(null, { el });
    const k = e.add('wss://b.example/' + (el ? 'el' : 'ag'), big);
    e.start(k, big.length, false);
    check(name + ': forwards to the end equals the packets', sig(e.l) === e.ref(big.length) && e.st().pos === big.length);
    /* a seek back: the newest complete checkpoint, its border, camera and leaderboard */
    const h0 = e.handled;
    e.RS.drive.seek(70, false);
    const cps = []; for (let i = 0; i < big.length; i++) if (big[i].getUint8(0) === 18) cps.push(i);
    const from = cps.filter(c => c <= 69).pop();
    check(name + ': seek back rebuilds from the newest checkpoint (' + (e.handled - h0) + ' packets) and equals the packets', sig(e.l) === e.ref(70) && e.handled - h0 === 70 - from);
    e.RS.drive.seek(big.length, false);
    /* playing backwards to the start: every step shown equals the packets up to it */
    /* gaps: between two steps backwards (not the first one after starting to go back) */
    let steps = 0, bad = [], lastPos = e.st().pos, lastAt = -1, gaps = [];
    const watch = () => {
      const s = e.st();
      if (s.seeking || s.pos === lastPos) return;
      steps++;
      if (sig(e.l) !== e.ref(s.pos)) bad.push(s.pos);
      if (s.pos < lastPos && s.dir < 0) { if (lastAt >= 0) gaps.push(e.now() - lastAt); lastAt = e.now(); } else lastAt = -1;
      lastPos = s.pos;
    };
    e.RS.drive.play(-1);
    e.advance(1500, watch);
    /* speed change and pause while going back, forwards again, then back again */
    e.RS.drive.speed(e.st().speed * 2);
    e.advance(1000, watch);
    e.RS.drive.pause();
    lastAt = -1;
    const pPos = e.st().pos, pSig = sig(e.l);
    e.advance(1000, watch);
    check(name + ': pause while going back holds an exact world', e.st().pos === pPos && sig(e.l) === pSig && pSig === e.ref(pPos) && !e.st().playing);
    e.RS.drive.play(1);
    e.advance(700, watch);
    lastAt = -1;
    e.RS.drive.play(-1);
    e.advance(20000, watch);
    check(name + ': backwards in ' + steps + ' steps, each one the world of its position' + (bad.length ? ' (wrong at ' + bad.slice(0, 5).join(',') + ')' : ''), steps > 10 && !bad.length);
    check(name + ': backwards reaches the start, paused, still a replay', e.st().pos === 1 && !e.st().playing && e.g._lmReplayPaused === true && e.g._lmEvReplayOn === true && sig(e.l) === e.ref(1));
    check(name + ': steps backwards are at least 100 ms apart (' + Math.min.apply(null, gaps) + ' ms)', gaps.length > 5 && gaps.every(x => x >= 100));
  }
  );
  /* a slow page: every packet costs 2 ms, so one step back rebuilds for up to ~100 ms */
  {
    const e = driverEnv();
    const k = e.add('wss://c.example/1', big);
    e.start(k, big.length, false);
    e.costMs = 2; e.busy = 0;
    const t0 = e.now(), h0 = e.handled;
    let bad = 0, lastPos = e.st().pos;
    e.RS.drive.play(-1);
    e.advance(5000, () => { const s = e.st(); if (!s.seeking && s.pos !== lastPos) { lastPos = s.pos; if (sig(e.l) !== e.ref(s.pos)) bad++; } });
    const share = e.busy / (e.now() - t0);
    check('slow page: going back stays exact and rebuilds at most about half of the time (' + Math.round(share * 100) + '%, ' + (e.handled - h0) + ' packets)', !bad && share <= 0.55 && e.st().pos < big.length);
    /* a step pressed while a step backwards is still being rebuilt goes from where that one goes */
    e.RS.drive.seek(big.length, false);
    e.RS.drive.play(-1);
    let target = -1;
    e.advance(3000, () => { if (target < 0 && e.st().seeking && e.st().pos < e.l.playingReplayRecord - 3) { target = e.l.playingReplayRecord; e.RS.drive.step(-1); } });
    check('slow page: step back during a rebuilt step lands one before it, exact (' + target + ' -> ' + e.st().pos + ')', target > 0 && e.st().pos === target - 1 && !e.st().playing && sig(e.l) === e.ref(target - 1));
  }
  /* the lifecycle */
  const small = [pk(64, 50), pk(1, 1, 10, 5), pk(32, 1), pk(1, 2, 20, 5), pk(4, 1, 11), pk(4, 1, 12), pk(4, 1, 13), pk(4, 1, 14), pk(4, 1, 15), pk(4, 1, 16), pk(4, 1, 17), pk(4, 1, 18)];
  const noLive = e => e.ctxLog.filter(x => /:live$/.test(x));
  {
    const e = driverEnv();
    const k = e.add('wss://d.example/1', small);
    e.start(k, 0, true);
    e.advance(3000);
    const endSt = e.st(), endCtx = e.g._lmEvReplayOn, endPaused = e.g._lmReplayPaused;
    e.RS.drive.step(-1); e.advance(100);
    e.RS.drive.seek(3); e.advance(100);
    e.RS.drive.step(1); e.advance(100);
    e.advance(2000);
    check('end -> step -> seek: the end pauses at the last packet and stays a replay', endSt.pos === small.length && !endSt.playing && endSt.driving && endCtx === true && endPaused === true);
    check('end -> step -> seek: every packet is handled as a replay, one replayStart, no replayStop (' + e.log.join(' ') + ')', e.seenCtx.length > small.length && e.seenCtx.every(Boolean) && e.log.join() === 'replayStart');
    check('end -> step -> seek: no live spawn or massUpdate (' + noLive(e).slice(0, 3).join(' ') + ')', e.ctxLog.length > 0 && !noLive(e).length);
    /* reverse end leaves the same state as the end */
    e.RS.drive.play(-1); e.advance(5000);
    const rs = e.st();
    check('reverse end: the same as the end (paused at the first packet, still a replay, no event)', rs.pos === 1 && !rs.playing && rs.driving && e.g._lmReplayPaused === true && e.g._lmEvReplayOn === true && e.log.join() === 'replayStart');
  }
  {
    /* another recording chosen while one plays, then the Studio closed, then a live server */
    const e = driverEnv();
    const k1 = e.add('wss://e.example/1', small), k2 = e.add('wss://e.example/2', small, { bob: 'https://rec2.example/bob.png' });
    e.start(k1, 0, true);
    e.advance(200);
    const during = e.g.application.customSkinsMap.bob;
    e.RS.drive.select(k2);
    const afterSel = e.g.application.customSkinsMap.bob, selSt = e.st();
    e.RS.close();
    e.advance(2000);
    check('change selection then close: the recording\'s skins were used and are back after the change', during === 'https://rec.example/bob.png' && afterSel === 'https://own.example/bob.png' && e.g.application.customSkinsMap.bob === 'https://own.example/bob.png');
    check('change selection then close: the session ended, nothing paused, the stopped replay world is still a replay', !selSt.driving && !selSt.playing && !e.st().driving && e.g._lmReplayPaused === false && e.g._lmEvReplayOn === true && !noLive(e).length);
    e.connect('wss://live.example:443');
    e.advance(100);
    check('change selection then close: joining a live server ends the replay once (' + e.log.join(' ') + ')', e.g._lmEvReplayOn === false && e.log.join() === 'replayStart,replayStop:left');
  }
  if (connSrc) {
    /* R13-1: replay^<key> of a recording no longer in memory joined while replay A plays: connect()
     * runs on the replay URL and empties the world, playReplayLM finds nothing to play; the Studio
     * stops instead of driving A into the emptied world. A recording in memory still plays. */
    const long = small.slice();
    for (let i = 0; i < 80; i++) long.push(pk(4, 2, i));
    const e = driverEnv(null, { realConnect: true });
    const ka = e.add('wss://g.example/a', long), kb = e.add('wss://g.example/b', long);
    e.start(ka, 0, true);
    e.advance(200);
    const was = e.st().driving && e.RS.isDriving() && e.l.playingReplayServer === ka;
    e.g.application.gameServerJoin('replay^gone.lm');
    e.advance(1000);
    const h = e.handled;
    e.advance(1000);
    check('a replay^ token whose recording is gone, joined while a replay plays: the Studio stops (driving ' + e.st().driving + ', playing ' + e.l.playingReplayServer + ')',
      was && !e.st().driving && !e.RS.isDriving() && e.l.playingReplayServer === null && e.handled === h);
    /* the Studio joins replay^<b>: connect() first, playReplayLM 500 ms later gives it its key */
    e.start(kb, 0, true);
    e.advance(200);
    check('then another recording played from the Studio: connect() then playReplayLM, that recording plays', e.l.playingReplayServer === kb && e.RS.isDriving() && e.st().driving && e.st().pos > 0);
  }
  {
    /* R1: a seek back resets the world but keeps the recording's skins, and the live recording's
     * game info gets no entry */
    const e = driverEnv();
    e.g.temporaryRecordedProtocol = 'wss://live.example:443';
    e.g.RecordedArenasSpecifications['wss://live.example:443'] = [1700000000000, ':ffa', 'EU', 'me'];
    const k = e.add('wss://r1.example/1', small);
    e.start(k, 0, true);
    e.advance(400);
    e.RS.drive.seek(2, false); e.advance(200);
    e.RS.drive.seek(1, false); e.advance(200);
    check("seek back: the recording's skins stay and the live recording's game info gets nothing", e.st().pos === 1 && e.g.application.customSkinsMap.bob === 'https://rec.example/bob.png' && e.g.RecordedArenasSpecifications['wss://live.example:443'].length === 4);
  }
  {
    /* R6: a compressed packet (255) is read opened for what a clip takes along: the leaderboard and
     * camera inside one come with a clip that starts at a later clear all */
    const e = driverEnv();
    e.l.decompressMessage = d => Buffer.from(new Uint8Array(d.buffer, d.byteOffset + 1, d.byteLength - 1));
    const rec = [pk(255, 49, 3, 1), pk(255, 17, 5, 10), pk(255, 16)];
    for (let i = 1; i <= 8; i++) rec.push(pk(1, i, i * 3, 4 + i));
    const cp = rec.length; rec.push(pk(18));
    for (let i = 10; i <= 20; i++) rec.push(pk(1, i, i, 2));
    const k = e.add('wss://r6.example/1', rec);
    e.start(k, rec.length, false);
    const c = e.RS.drive.clip((cp + 2) * 40, (rec.length - 1) * 40);
    check('clip carry: the leaderboard and camera inside compressed packets go with a clip', !!c && c.packets[0] === rec[0] && c.packets[1] === rec[1] && c.packets[2] === rec[cp]);
  }
  {
    /* R5: the library's IndexedDB connection is opened again after the browser closed it (onclose,
     * as Safari does in the background), after another tab's upgrade (onversionchange) and after a
     * connection closed without an event (InvalidStateError: the operation runs once more) */
    const e = driverEnv();
    const dbs = [];
    e.g.indexedDB = {
      open() {
        const rq = {}, d = { closed: false, objectStoreNames: { contains: () => true }, close() { d.closed = true; } };
        d.transaction = () => {
          if (d.closed) { const x = new Error('closed'); x.name = 'InvalidStateError'; throw x; }
          const tx = { objectStore: () => ({ getAll() {
            const r = {}; Promise.resolve().then(() => { r.result = []; if (r.onsuccess) r.onsuccess(); if (tx.oncomplete) tx.oncomplete(); }); return r;
          } }) };
          return tx;
        };
        dbs.push(d);
        Promise.resolve().then(() => { rq.result = d; rq.onsuccess(); });
        return rq;
      }
    };
    const L2 = () => e.RS.store.list().then(r => Array.isArray(r), () => false);
    const steps = [];
    pending.push(L2().then(ok => { steps.push(ok && dbs.length); return L2(); })
      .then(ok => { steps.push(ok && dbs.length); dbs[0].closed = true; dbs[0].onclose(); return L2(); })
      .then(ok => { steps.push(ok && dbs.length); dbs[1].closed = true; return L2(); })
      .then(ok => { steps.push(ok && dbs.length); dbs[2].onversionchange(); return L2(); })
      .then(ok => { steps.push(ok && dbs.length); })
      .then(() => check('library: the IndexedDB connection is kept, opened again after onclose, a silent close and onversionchange (' + steps.join() + ')', steps.join() === '1,1,2,3,4')));
  }
  {
    const e=driverEnv();
    const packets=Array.from({length:40},()=>pk(16));
    const k=e.add('wss://retention.example/selected',packets);
    e.RS.drive.select(k);
    e.RS.close();
    check('retention: closing preserves selected recording while it remains owned',e.st().key===k&&!e.st().driving);
    e.g.lmRecDrop(k);
    check('retention: removing closed selected recording releases its analysis state immediately',e.st().key===null&&e.st().n===0&&e.st().marks===0);
    const saved=e.add('wss://retention.example/saving',packets);
    e.g.RecordedProtocol[saved]._lmSaving=true;
    for(let i=0;i<5;i++)e.add('wss://retention.example/old'+i,packets);
    e.connect('wss://retention.example/new');
    check('connection safety limit: saving recording survives oldest-first trimming',!!e.g.RecordedProtocol[saved]&&e.g.RecordedProtocolArenas.length<=5);
  }
  {
    /* RP-5: typing another address in the Join box while a replay plays (not joined) keeps it playing
     * (the session follows the replay connection, not the box) */
    const e = driverEnv();
    const list = []; for (let i = 0; i < 200; i++) list.push(pk(4, 1, i % 200));
    list.unshift(pk(1, 1, 5, 5));
    const k = e.add('wss://rp5.example/1', list);
    e.start(k, 0, true); e.advance(1000);
    const before = e.st().pos;
    e.g.$('#server-token').val('live-arena-abc'); e.advance(1000);
    const st = e.st();
    check('replay: typing in the server box keeps the replay playing (' + before + ' -> ' + st.pos + ')', st.driving && st.playing && st.pos > before && e.log.indexOf('replayStop:stopped') === -1);
  }
  {
    /* RP-4: Play with the main player dead but a multibox unit still playing: the first Play asks
     * before leaving the live game (the real rule of mb-players.js, lmMbLiving), a second one leaves it */
    const e = driverEnv();
    const toasts = [];
    e.g.toastr = { info: t => toasts.push(t), success() { }, warning() { }, error() { } };
    require('./lib/mbplayers').living(e.g);
    const list = []; for (let i = 0; i < 40; i++) list.push(pk(4, 1, i));
    const k = e.add('wss://rp4.example/1', list);
    e.g.spects = [{ number: 2, player: true, active: true }];
    e.RS.drive.select(k); e.RS.drive.play(1); e.advance(1000);
    const asked = toasts.length === 1 && e.l.ws.indexOf('replay') === -1;
    e.RS.drive.play(1); e.advance(1000);
    check('replay: Play while only a multibox unit plays asks first, the second Play leaves the game', asked && e.l.ws.indexOf('replay') !== -1 && e.st().driving);
  }
  {
    /* R3: the replay bar seeks to the packet clicked (command seekTo), also while a seek still runs */
    const e = driverEnv(null, { costMs: 4 });
    const k = e.add('wss://r3.example/1', big);
    e.start(k, 0, false);
    e.RS.drive.seek(big.length, false); e.advance(30);
    const mid = e.st().seeking && e.l.playingReplayRecord > 0 && e.l.playingReplayRecord < big.length;
    e.RS.command('seekTo', 20); e.advance(5000);
    check('replay bar: a click while a seek runs lands on the packet clicked', mid && e.st().pos === 20 && !e.st().seeking && e.l.playingReplayRecord === 20);
  }
  {
    /* R2: Sigmally and Senpa are not recorded (onMessage reads them, not handleMessage): no slot, and
     * nothing of that game goes to the recording before; other servers get theirs */
    const e = driverEnv();
    e.l.serverType = 'agario'; e.connect('wss://live-a.agar.io:443'); e.advance(10);
    const before = e.g.temporaryRecordedProtocol;
    const bad = ['sigmally', 'senpa'].filter(t => { e.l.serverType = t; e.connect('wss://x.' + t + '.example/'); e.advance(10); return e.g.temporaryRecordedProtocol !== null || e.g._lmRecLive !== false || e.g.RecordedProtocolArenas.some(k => k.indexOf(t) !== -1); });
    e.l.serverType = 'garix'; e.connect('wss://garix.io/s1'); e.advance(10);
    check('Sigmally / Senpa: no recording slot (' + bad.join() + '); a recorded server gets one', before === 'wss://live-a.agar.io:443' && !bad.length && e.g.temporaryRecordedProtocol === 'wss://garix.io/s1' && e.g.RecordedProtocol['wss://garix.io/s1']._lm.p === 'garix');
  }
  {
    /* paused replay -> a live server: everything is back at once (nothing ticks while paused) */
    const e = driverEnv();
    const k = e.add('wss://f.example/1', small);
    e.start(k, 0, true);
    e.advance(200);
    e.RS.drive.pause();
    e.advance(500);
    e.connect('wss://live.example:443');
    const s = e.st();
    check('paused replay -> live: session ended, skins and pause flag back, replayStop left (' + e.log.join(' ') + ')', !s.driving && !s.playing && e.g._lmReplayPaused === false && e.g.application.customSkinsMap.bob === 'https://own.example/bob.png' && e.g._lmEvReplayOn === false && e.log.join() === 'replayStart,replayStop:left');
    e.l.play = true; e.advance(300); e.frame();
    check('paused replay -> live: the live game is live again', /massUpdate:live$/.test(e.ctxLog[e.ctxLog.length - 1]));
  }
  {
    /* #46: replayfunctions uses authoritative application.ws/application.serverToken and strips room tickets, never DOM #server-token */
    const e = driverEnv();
    const callRf = () => vm.runInContext('({' + coreSrc.rf.replace(/,\s*$/, '') + '}).replayfunctions', e.g).call(e.l);
    const k = e.add('wss://f.example/1', small);
    e.start(k, 0, true);
    e.advance(200);
    e.RS.drive.pause();
    e.advance(100);
    // Live URL containing 'replay' in path/query still disposes Replay Studio and records under live identity
    e.g.$ = () => ({ val() { return 'wss://live.example/replay?match=1'; }, trigger() { }, hide() { }, text: () => '' });
    e.g.application.ws = 'other'; e.g.application.serverToken = 'stale-tok';
    e.l.ws = 'wss://live.example/replay?match=1';
    e.l._lmConnState = 'open';
    callRf();
    const sLiveReplayPath = e.st();
    const liveWithReplayPath = !sLiveReplayPath.driving && e.l.playingReplayServer === null &&
      e.g._lmRecLive === true && e.g.temporaryRecordedProtocol === 'wss://live.example/replay?match=1';

    // Absent #server-token during replay must NEVER create RecordedProtocol[''] or _lmRecLive
    e.g.$ = () => ({ val() { return ''; }, trigger() { }, hide() { }, text: () => '' });
    e.l._lmConnState = 'replay';
    e.l.ws = 'wss://imsolo.pro.replay:2000';
    callRf();
    const replayNoBoxOk = e.g._lmRecLive === false && e.g.temporaryRecordedProtocol === null && !('' in e.g.RecordedProtocol);

    // Practice session & imsolo.pro:2109/ excluded cleanly
    e.l._lmConnState = 'practice';
    e.l.ws = 'lm-practice://local';
    callRf();
    const practiceExcl = e.g._lmRecLive === false && e.g.temporaryRecordedProtocol === null;
    e.l._lmConnState = 'open';
    e.l.ws = 'wss://imsolo.pro:2109/arena';
    callRf();
    const port2109Excl = e.g._lmRecLive === false && e.g.temporaryRecordedProtocol === null;

    // Tainted *non-replay* and replay UI boxes must NEVER hijack slot identity when application.ws === ws && application.serverToken
    e.g.$ = () => ({ val() { return 'wrong-but-live.example'; }, trigger() { }, hide() { }, text: () => '' });
    e.l.ws = 'wss://live-arena-xyz.agar.io:443';
    e.g.application.ws = 'wss://live-arena-xyz.agar.io:443';
    e.g.application.serverToken = 'righttoken';
    callRf();
    const nonReplayTaintOk = e.g._lmRecLive === true && e.g.temporaryRecordedProtocol === 'righttoken';

    // Official packed arena token + legacy numbered suffix (righttoken(1) / 00abc12)
    e.g.$ = () => ({ val() { return 'replay^typed-in-box'; }, trigger() { }, hide() { }, text: () => '' });
    callRf(); // repeated same application.serverToken allocates suffix (1) cleanly (11-pkt guard on previous? force length>10 so kept)
    e.g.RecordedProtocol.righttoken.push(...new Array(12).fill(0));
    e.g.application.serverToken = '00abc12';
    e.l.ws = 'wss://web-arenas-live-v25-0.agario.miniclippt.com/EU-London/1-2-3-4';
    e.g.application.ws = e.l.ws;
    callRf();
    const officialTokOk = e.g._lmRecLive === true && e.g.temporaryRecordedProtocol === '00abc12';
    e.g.application.serverToken = 'righttoken';
    e.l.ws = 'wss://live-arena-xyz.agar.io:443';
    e.g.application.ws = e.l.ws;
    callRf();
    const suffixOk = e.g._lmRecLive === true && e.g.temporaryRecordedProtocol === 'righttoken(1)';

    // Private room URL strips ?t= secret ticket even on fallback (no application.serverToken match)
    e.g._lmIsRoomUrl = u => typeof u === 'string' && u.indexOf('/el-room/') !== -1;
    e.l.ws = 'wss://api.legendmod.ml/el-room/ABCDEF?t=secret-mock-ticket';
    e.g.application.ws = e.l.ws;
    e.g.application.serverToken = '';
    callRf();
    const roomStrippedOk = e.g._lmRecLive === true && e.g.temporaryRecordedProtocol === 'wss://api.legendmod.ml/el-room/ABCDEF';

    check('#46: replayfunctions slot/redaction authority ' + JSON.stringify({ liveWithReplayPath, replayNoBoxOk, practiceExcl, port2109Excl, nonReplayTaintOk, officialTokOk, suffixOk, roomStrippedOk, tok: e.g.temporaryRecordedProtocol }),
      liveWithReplayPath && replayNoBoxOk && practiceExcl && port2109Excl && nonReplayTaintOk && officialTokOk && suffixOk && roomStrippedOk);
  }
  {
    /* #46: real extracted app-skins.js recreateWS / getWS / createServerToken / gameServerJoin:
     * createServerToken no-match clears stale serverToken; A->B, A->/replay?x=1, disconnect, same-key repeat, deferred join & plain replay */
    const skins = _lmReadSource('LMexpress/engine/core/app/app-skins.js').replace(/\r\n/g, '\n');
    const aRanges = skins.indexOf('const ranges') >= 0 ? skins.indexOf('const ranges') : v4.indexOf('const ranges');
    const bRegions = (skins.indexOf('const ranges') >= 0 ? skins : v4).indexOf('];', (skins.indexOf('const ranges') >= 0 ? skins : v4).indexOf('const awsRegions')) + 2;
    const rangeTables = (skins.indexOf('const ranges') >= 0 ? skins : v4).slice(aRanges, bRegions);
    const sliceStart = skins.indexOf('        getWS(ws) {');
    const endMarker = skins.indexOf('    });\n    /* lm-server-codec:begin */') >= 0 ? '    });\n    /* lm-server-codec:begin */' : (skins.indexOf('    });\n\n    /* lm-server-codec:begin */') >= 0 ? '    });\n\n    /* lm-server-codec:begin */' : '    });\n\n    window._lmCore_app_skins');
    const sliceEnd = skins.indexOf(endMarker);
    if (sliceStart < 0 || sliceEnd <= sliceStart) throw Error('app-skins ws block missing');
    const ca = skins.indexOf('/* lm-server-codec:begin */'), cb = skins.indexOf('/* lm-server-codec:end */', ca);
    const codecSrc = ca >= 0 && cb > ca ? '\n' + skins.slice(ca, cb + '/* lm-server-codec:end */'.length) : '';
    const wsMethods = skins.slice(sliceStart, sliceEnd);
    const mkSkinsEnv = () => {
      let now = 0, tid = 0, timers = [], tokenBox = '', lastPlayed = [], coreConnects = [];
      const lm = { ws: '', _connectSeq: 0, _lmConnState: 'idle' };
      const g = {
        window: null, document: {}, legendmod: lm, console: { log() { }, warn() { } }, master: { setRegion() { }, connectionGeneration: 0, curValidFindServer: 0, findServerTimer: null },
        _lmAddrParts: HOST._lmAddrParts,
        _lmIsRoomUrl: u => typeof u === 'string' && u.indexOf('/el-room/') !== -1,
        _lmSetTokenBox: (_s, v) => { if (_s === '#server-token') tokenBox = String(v == null ? '' : v); },
        _lmTokenBoxDone() { }, _lmHostOnly: u => HOST._lmAddrParts(u).host,
        deleteGamemode() { }, changeUrl() { }, clearTimeout: id => { timers = timers.filter(t => t.id !== id); },
        setTimeout: (fn, ms) => { const id = ++tid; timers.push({ id, at: now + (ms || 0), fn }); return id; },
        playReplayLM: key => { lastPlayed.push({ key, tokAtPlay: tokenBox, replayTokAtPlay: g.replayToken }); },
        LMEvents: { _has: () => false, emit() { } },
        $: sel => ({ val: v => v === undefined ? tokenBox : (sel === '#server-token' ? (tokenBox = v) : v), trigger() { } }),
        core: {
          connect: url => {
            coreConnects.push(url);
            lm.ws = url;
            lm._connectSeq++;
            lm._lmConnState = HOST._lmAddrParts(url).host === 'imsolo.pro.replay' ? 'replay' : 'open';
            app.getWS(url);
          },
          disconnect: () => { lm._connectSeq++; lm._lmConnState = 'idle'; }
        },
        JSON, Math, String, Number, Array, Object, RegExp, Date
      };
      g.window = g;
      vm.createContext(g);
      vm.runInContext(rangeTables + codecSrc + '\nvar replayJoinSeq = 0, _lmPendingReplay = null;\nvar application = { serverToken: "", tokenNeedToBtoa: false,\n' +
        wsMethods + ',\nflushData() { }, flushCells() { } };\nwindow.application = application;', g);
      const app = vm.runInContext('application', g);
      const advance = ms => { const end = now + ms; while (timers.length && timers[0].at <= end) { const t = timers.shift(); now = t.at; t.fn(); } now = end; };
      return { g, lm, app, advance, lastPlayed, coreConnects, getTokenBox: () => tokenBox };
    };

    // 1. createServerToken no-match clears stale serverToken instead of leaking old token
    const eTok = mkSkinsEnv();
    eTok.app.ws = 'wss://old.example:443'; eTok.app.createServerToken();
    const hadOld = eTok.app.serverToken === 'old.example:443';
    eTok.app.ws = 'wss://weird.agario.unknown/path'; eTok.app.createServerToken();
    const clearedOnNoMatch = eTok.app.serverToken === '';

    // 2. Rapid A -> B within 500ms: plays [B] once, writes replay^B once, clears replayToken
    const eAB = mkSkinsEnv();
    eAB.app.gameServerJoin('replay^A');
    eAB.advance(200);
    eAB.app.gameServerJoin('replay^B');
    eAB.advance(600);
    const abOk = eAB.lastPlayed.length === 1 && eAB.lastPlayed[0].key === 'B' && eAB.getTokenBox() === 'replay^B' && eAB.g.replayToken === null;

    // 3. A -> live URL with /replay?x=1: recreateWS returns live URL cleanly, zero replay playback on live world
    const eLive = mkSkinsEnv();
    eLive.app.gameServerJoin('replay^A');
    const liveUrlRet = eLive.app.recreateWS('wss://live.example/replay?x=1');
    eLive.app.gameServerConnect(liveUrlRet);
    eLive.advance(600);
    const liveOk = liveUrlRet === 'wss://live.example/replay?x=1' && eLive.lastPlayed.length === 0 && eLive.g.replayToken === null;

    // 4. Explicit core.disconnect() after accepted replay aborts playback
    const eDisc = mkSkinsEnv();
    eDisc.app.gameServerJoin('replay^A');
    eDisc.g.core.disconnect();
    eDisc.advance(600);
    const discAbortOk = eDisc.lastPlayed.length === 0 && eDisc.g.replayToken === null;

    // 5. Deferred getWS/acceptance + same-key repeat + direct connect bump after getWS + plain 'replay'
    const eDef = mkSkinsEnv();
    eDef.app.recreateWS('replay^K1');
    eDef.advance(150);
    eDef.lm.ws = 'wss://imsolo.pro.replay:2000'; eDef.lm._connectSeq = 12; eDef.lm._lmConnState = 'replay';
    eDef.app.getWS('wss://imsolo.pro.replay:2000');
    eDef.advance(400);
    const deferredOk = eDef.lastPlayed.length === 1 && eDef.lastPlayed[0].key === 'K1';
    eDef.app.gameServerJoin('replay^K1');
    eDef.advance(600);
    const repeatOk = eDef.lastPlayed.length === 2 && eDef.lastPlayed[1].key === 'K1';
    // Direct core.connect(live) bypasses recreateWS and bumps _connectSeq -> aborts pending replay
    eDef.app.gameServerJoin('replay^K2');
    eDef.g.core.connect('wss://live2.example:443');
    eDef.advance(600);
    const bypassAbortOk = eDef.lastPlayed.length === 2;
    // Plain 'replay' (no ^key)
    eDef.app.gameServerJoin('replay');
    eDef.advance(600);
    const plainOk = eDef.lastPlayed.length === 3 && eDef.lastPlayed[2].key === undefined && eDef.getTokenBox() === 'replay';

    check('#46: app-skins recreateWS/getWS/createServerToken race & ownership ' + JSON.stringify({ hadOld, clearedOnNoMatch, abOk, liveOk, discAbortOk, deferredOk, repeatOk, bypassAbortOk, plainOk }),
      hadOld && clearedOnNoMatch && abOk && liveOk && discAbortOk && deferredOk && repeatOk && bypassAbortOk && plainOk);
  }
  {
    /* a recording imported (or opened from the library) while another plays: the new one plays as its own replay */
    const e = driverEnv();
    const k1 = e.add('wss://g.example/1', small);
    e.start(k1, 0, true);
    e.advance(200);
    const k2 = e.add('imported.lm', small, { bob: 'https://imp.example/bob.png' });
    e.RS.drive.select(k2);
    const mid = e.g.application.customSkinsMap.bob;
    e.RS.drive.play(1);
    e.advance(3000);
    const s = e.st();
    check('import while active: the old session ends (own skins), the import plays with its skins', mid === 'https://own.example/bob.png' && s.driving && s.key === k2 && s.pos === small.length && e.g.application.customSkinsMap.bob === 'https://imp.example/bob.png');
    check('import while active: replayStop for the old recording, replayStart for the new one, all as a replay (' + e.log.join(' ') + ')', e.log.join() === 'replayStart,replayStop:stopped,replayStart' && e.seenCtx.every(Boolean) && !noLive(e).length);
  }
  /* a clip cut from after a "clear all" plays like the full replay from that moment: the border,
   * leaderboard and camera of the packets before that checkpoint go with it, on both map kinds */
  [false, true].forEach(el => {
    const name = el ? 'Expanding Land' : 'agar.io-like';
    const bd = (x0, x1, gt) => { const v = new DataView(new ArrayBuffer(gt == null ? 33 : 37)); v.setUint8(0, 64); [x0, x0, x1, x1].forEach((x, i) => v.setFloat64(1 + i * 8, x, true)); if (gt != null) v.setUint32(33, gt, true); return v; };
    const rec = [bd(-700, 700, 0), pk(240, 0x4C, 0x57, 1), pk(49, 3, 1), pk(17, 5, 10)];
    for (let i = 1; i <= 8; i++) rec.push(pk(1, i, i * 3, 4 + i));
    const o32 = rec.length;
    rec.push(pk(32, 1, 0, 0, 0), pk(18));                                                 // opcode 32 as servers send it (u32 id)
    for (let i = 10; i <= 15; i++) rec.push(pk(1, i, i, 3));
    rec.push(bd(-900, 900), pk(49, 4, 2), pk(17, 9, 12), pk(4, 10, 50), pk(18));          // the map grows, then clear all
    const cp = rec.length - 1;
    for (let i = 20; i <= 30; i++) rec.push(pk(1, i, i, 2));
    rec.push(pk(32, 20));
    for (let i = 0; i < 10; i++) rec.push(pk(4, 20, i));
    const out = rec.length - 1;
    rec.push(bd(-300, 300), pk(49, 2, 9), pk(17, 40, 8), pk(1, 40, 4, 4), pk(18));        // after Out: the map shrinks
    const e = driverEnv(null, { el });
    const k = e.add('wss://clip.example/' + (el ? 'el' : 'ag'), rec);
    e.start(k, rec.length, false);
    const a = cp + 4, want = e.ref(out + 1);
    const c = e.RS.drive.clip(a * 40, out * 40);
    const k2 = e.add('clip-' + name + '.lm', c ? c.packets : [pk(16)]);
    e.start(k2, c ? c.packets.length : 1, false);
    const got = sig(e.l), noColors = s => JSON.stringify(Object.assign(JSON.parse(s), { colors: 0 }));
    const w = JSON.parse(want);
    check(name + ': a clip from after a clear all ends with the world of the full replay (border ' + JSON.parse(got).border + ' / ' + w.border + ', leaderboard ' + JSON.parse(got).lb.length + ' / ' + w.lb.length + ')',
      !!c && noColors(got) === noColors(want) && w.border[0] === (el ? -900 : -70) && w.lb.length === 4 && w.cam[0] === 9);
    /* Expanding Land: the opcode 32 of the own cell living at that clear all (its resync keeps the id, R15-1) */
    const pre = el ? [0, 1, o32, 20, 21, 22] : [0, 1, 20, 21, 22];
    check(name + ': the clip starts at that clear all, with the newest border, beacon, leaderboard and camera from before it at time 0' + (el ? ' and the opcode 32 of the own cell' : ''),
      !!c && c.packets.length === pre.length + (out + 1 - cp) && c.packets[pre.length] === rec[cp] && pre.every((j, i) => c.packets[i] === rec[j]) && c.packets[c.side.start] === rec[a]);
  });
  /* RP-2: the Expanding Land map event (opcode 200, its zone) follows the replay: a seek back to
   * before it ends it and the map deformation (lmReplayResetWorld, as connect does), its progress runs
   * on the recording's clock (a pause stops it, a seek puts it where the recording was), and a clip
   * cut after a "clear all" takes the newest one before it along (in an Expanding Land recording only:
   * Agar2's and Imsolo's shop reply is opcode 200 too) */
  {
    /* opcode 200 as Expanding Land sends it (43 bytes): type, sizes, centre, durations in ticks, tier */
    const mev = (type, ticks) => { const v = new DataView(new ArrayBuffer(43)); v.setUint8(0, 200); v.setUint8(1, type); v.setFloat64(2, 20000, true); v.setFloat64(10, 10000, true); v.setUint32(34, ticks, true); v.setUint32(38, 50, true); v.setUint8(42, 255); return v; };
    /* Agar2 / Imsolo ShopResponse: 200, action, success, coins, seconds, then JSON (any length) */
    const shop = json => { const v = new DataView(new ArrayBuffer(11 + json.length + 1)); v.setUint8(0, 200); v.setUint8(1, 4); v.setUint8(2, 1); for (let i = 0; i < json.length; i++) v.setUint8(11 + i, json.charCodeAt(i)); return v; };
    const longShop = shop('{"inventory":[],"activeBoosts":[]}');
    check('carry kind: an Expanding Land map event after its beacon, not an Agar2 shop reply (also one of ' + longShop.byteLength + ' bytes)',
      L.carryKind(mev(2, 250), true) === 'me' && L.carryKind(mev(2, 250)) === '' && L.carryKind(pk(200, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0)) === '' &&
      longShop.byteLength >= 42 && L.carryKind(longShop) === '' && L.carryKind(longShop, false) === '');
    {
      /* an Agar2 recording: a clip cut after a clear all does not take a shop reply before it along */
      const e = driverEnv();
      const rec = [pk(64, 50), pk(49, 3, 1), pk(1, 1, 5, 5), longShop, pk(18)];
      const cp = rec.length - 1;
      for (let i = 0; i < 20; i++) rec.push(pk(1, 2 + i, i, 3));
      const k = e.add('wss://agar2.com:8443', rec);
      e.start(k, rec.length, false);
      const c = e.RS.drive.clip((cp + 4) * 40, (rec.length - 1) * 40);
      check('carry: a clip of an Agar2 recording takes no shop reply along (' + (c ? c.packets.length : '-') + ' packets)', !!c && c.packets.indexOf(longShop) === -1 && c.packets.indexOf(rec[1]) !== -1);
    }
    const e = driverEnv(null, { el: true });
    const g = e.g, l = e.l;
    g.Date = class extends Date { static now() { return e.now(); } };
    let resets = 0;
    g.drawRender = { resetLegendWorldMapDeformation() { resets++; } };
    /* the zone's progress as the overlay reads it (drawWebGLZone) */
    const elapsed = () => l._lmMapEventElapsed ? l._lmMapEventElapsed() : g.Date.now() - l.mapEvent.startTime;
    const list = [pk(64, 50), pk(1, 1, 5, 5)];
    for (let i = 0; i < 300; i++) list.push(i === 100 ? mev(2, 250) : pk(4, 1, i % 200)); /* packet 102: a shrink warning, 10 s */
    const k = e.add('wss://ffa.legendmod.ml:8080', list);
    e.start(k, 0, false);
    e.RS.drive.seek(200, false); e.advance(2000);
    const on = l.mapEvent.active === true && l.mapEvent.phase === 2 && sig(l) === e.ref(200), r0 = resets;
    e.RS.drive.seek(50, false); e.advance(2000);
    check('RP-2: a seek back to before a map event ends its zone and the map deformation, as playing forwards',
      on && l.mapEvent.active === false && l.mapEvent.phase === 0 && resets > r0 && sig(l) === e.ref(50));
    e.RS.drive.seek(105, false); e.advance(100);
    const p0 = elapsed();
    e.advance(20000);
    const p1 = elapsed();
    check('RP-2: the zone stands still while the replay is paused (' + p0 + ' / ' + p1 + ' ms of the recording after the event)', !e.st().playing && p0 === 80 && p1 === 80);
    e.RS.drive.seek(150, false); e.advance(100); e.advance(5000);
    e.RS.drive.seek(104, false); e.advance(100);
    check('RP-2: a seek back after the event puts the zone where the recording was (' + elapsed() + ' ms)', l.mapEvent.phase === 2 && elapsed() === 40);
    /* a clip from after a clear all: the zone of the warning before it comes along */
    const rec = [pk(64, 50), pk(240, 0x4C, 0x57, 1), pk(1, 1, 5, 5), mev(2, 250), pk(18)];
    const cp = rec.length - 1;
    for (let i = 0; i < 20; i++) rec.push(pk(1, 2 + i, i, 3));
    const k1 = e.add('wss://clip.legendmod.ml:8080', rec);
    e.start(k1, rec.length, false);
    const c = e.RS.drive.clip((cp + 4) * 40, (rec.length - 1) * 40);
    /* a new connection (connect) ends the zone before the clip plays */
    l.mapEvent.active = false; l.mapEvent.phase = 0;
    const k2 = e.add('clip-zone.lm', c ? c.packets : [pk(16)]);
    e.start(k2, c ? c.packets.length : 1, false);
    check('RP-2: a clip cut after a clear all carries the map event before it (its zone is on)', !!c && c.packets.indexOf(rec[3]) !== -1 && l.mapEvent.active === true && l.mapEvent.phase === 2);
    {
      /* the map event before a "clear all" the playback has passed: a seek back to after that
       * checkpoint rebuilds from it with the state taken there (CARRY), so the zone stays on */
      const e = driverEnv(null, { el: true });
      const list = [pk(64, 50), pk(240, 0x4C, 0x57, 1), pk(1, 1, 5, 5)];
      for (let i = 0; i < 150; i++) list.push(i === 10 ? mev(2, 250) : i === 50 ? pk(18) : pk(1, 2 + (i % 40), i % 200, 3));
      const k = e.add('wss://cp.legendmod.ml:8080', list);
      e.start(k, 0, false);
      e.RS.drive.seek(140, false); e.advance(2000);
      const h0 = e.handled;
      e.RS.drive.seek(100, false); e.advance(2000);
      check('RP-2: a seek back to after a passed clear all keeps the map event from before it (zone ' + e.l.mapEvent.active + ', phase ' + e.l.mapEvent.phase + ', ' + (e.handled - h0) + ' packets)',
        e.l.mapEvent.active === true && e.l.mapEvent.phase === 2 && e.handled - h0 === 100 - 53 && sig(e.l) === e.ref(100));
    }
  }
  /* R15-1: an Expanding Land resync's "clear all" while alive keeps the own cell ids and the cells come
   * again with the same ids (R14-1): a seek back to after it rebuilds from that checkpoint with the ids
   * taken there (CARRY), so the own cell is own again and its eat ends the life, as playing forwards;
   * a clip that starts at it plays the opcode 32 of that own cell first */
  {
    const e = driverEnv(null, { el: true });
    /* opcode 32 as servers send it (u32 id): the Studio reads the own id from it */
    const list = [pk(64, 50), pk(240, 0x4C, 0x57, 1), pk(1, 1, 5, 5), pk(32, 1, 0, 0, 0), pk(1, 2, 9, 3)];
    for (let i = 0; i < 40; i++) list.push(pk(4, 1, i));
    const cp = list.length; list.push(pk(18), pk(1, 1, 7, 5), pk(1, 2, 9, 3));
    for (let i = 0; i < 40; i++) list.push(pk(4, 1, 100 + i));
    const eat = list.length; list.push(pk(1, 3, 20, 30), pk(3, 3, 1));
    for (let i = 0; i < 20; i++) list.push(pk(4, 2, i));
    const k = e.add('wss://r15.legendmod.ml:8080', list);
    /* the deaths the packets bring (the eat loop's end of a life) */
    let died = 0;
    const die0 = e.died;
    e.died = () => { died++; die0(); };
    const deaths = () => died;
    const own1 = () => e.l.playerCellIDs.join() === '1' && !!e.l.indexedCells[1] && e.l.indexedCells[1].isPlayerCell === true && e.l.playerCells.length === 1;
    e.start(k, 0, false);
    e.RS.drive.seek(eat, false); e.advance(2000); /* forwards past the "clear all": its starting state is taken */
    const fwd = own1() && e.l.play === true;
    const h0 = e.handled;
    e.RS.drive.seek(cp + 10, false); e.advance(2000);
    check('R15-1: a seek back to after an Expanding Land resync while alive rebuilds from it (' + (e.handled - h0) + ' packets) and keeps the own cell (ids ' + e.l.playerCellIDs.join() + ')',
      fwd && e.handled - h0 === 10 && own1() && e.l.play === true && sig(e.l) === e.ref(cp + 10));
    const d0 = deaths();
    e.RS.drive.seek(eat + 2, false); e.advance(2000);
    check('R15-1: after that seek back the own cell eaten ends the life', e.l.play === false && !e.l.playerCellIDs.length && deaths() === d0 + 1 && sig(e.l) === e.ref(eat + 2));
    /* a clip from after the resync (its state was taken: the playback passed it) */
    const c = e.RS.drive.clip((cp + 5) * 40, (list.length - 1) * 40);
    const at = c ? c.packets.indexOf(list[cp]) : -1;
    check('R15-1: a clip that starts at the resync takes the opcode 32 of the own cell along, before it', !!c && c.packets.indexOf(list[3]) !== -1 && c.packets.indexOf(list[3]) < at);
    const k2 = e.add('clip-r15.lm', c ? c.packets : [pk(16)]);
    e.start(k2, at + 4, false);
    const clipOwn = own1() && e.l.play === true;
    const d1 = deaths();
    e.RS.drive.seek(c ? c.packets.indexOf(list[eat + 1]) + 1 : 1, false); e.advance(2000);
    check('R15-1: playing that clip the own cell is own and its eat ends the life', clipOwn && e.l.play === false && deaths() === d1 + 1);
  }
  /* RP-3: Play pressed in the menu while an Expanding Land replay shows the recorded player dead: the
   * spawn gate of onPlay (app-menu.js) leaves the replayed world and its cell updates (opcode 16) alone */
  {
    const gateSrc = cut4('            var _lmIsLegend = legendmod.serverType === "expandingland"', '            this.play();');
    const e = driverEnv(null, { el: true });
    const list = [pk(64, 50)];
    for (let i = 1; i <= 30; i++) list.push(pk(1, i, i, 3));
    for (let i = 0; i < 200; i++) list.push(pk(4, 1 + (i % 30), i % 200));
    const k = e.add('wss://ffa.legendmod.ml:8080', list);
    e.start(k, 0, true);
    e.advance(2000);
    const before = Object.keys(e.l.indexedCells).length;
    e.g.lmIdxFilter = (a, key, f) => (a || []).filter(f); e.g.lmIdxClear = () => [];
    if (gateSrc) vm.runInContext('(function () {' + gateSrc + '})', e.g).call({ ws: e.l.ws }); /* what onPlay does before this.play() */
    check('RP-3: Play in an Expanding Land replay leaves the replayed world alone and opens no spawn gate',
      !!gateSrc && e.st().driving && !e.l.play && before === 30 && Object.keys(e.l.indexedCells).length === before && !e.l._spawnTransitGate);
  }
  /* the game's death handler: no session stats, personal bests or match history for a replay; a live
   * death always has its match history (no switch: an old saved recordReplays false is ignored) */
  {
    const noop = () => { };
    const calls = [];
    const g = { Math, Date, JSON, Object, Array, String, Number, console: { log: noop, warn: noop } };
    g.window = g;
    g.LMEvents = { _has: () => false, emit: noop };
    /* no personalBests option: the all-time personal bests are always kept */
    g.defaultmapsettings = {};
    g.ogario = { playerScore: 900, play: true };
    g._lmSessionStats = () => calls.push('stats'); g._lmPersonalBests = () => { calls.push('best'); return {}; }; g._lmMatchHistory = () => calls.push('history');
    g.$ = () => ({ text: () => '', val: () => '' });
    g.__env = new Proxy({}, { has: (t, k) => typeof k === 'string' && !(k in g), get: () => noop });
    vm.createContext(g);
    const app = vm.runInContext('with (__env) { ({' + coreSrc.death.replace(/,\s*$/, '') + '}) }', g);
    Object.assign(app, { _lmLifeStartAt: Date.now() - 5000, sendPlayerDeath: noop, updateDeathLocations: noop, unlockButtons: noop, autoResp: noop });
    g._lmEvReplayOn = true;
    app.onPlayerDeath();
    const inReplay = calls.slice();
    calls.length = 0; g._lmEvReplayOn = false; app._lmLastDeathAt = 0; g.ogario.play = true; app._lmLifeStartAt = Date.now() - 5000;
    app.onPlayerDeath();
    const live = calls.slice();
    calls.length = 0; g.defaultmapsettings = { recordReplays: false, matchHistory: true }; app._lmLastDeathAt = 0; g.ogario.play = true; app._lmLifeStartAt = Date.now() - 5000;
    app.onPlayerDeath();
    check('death in a replay: no session stats, personal best or match history (' + inReplay.join(',') + '); a live death has them (' + live.join(',') + ')', !inReplay.length && live.join() === 'stats,best,history');
    check('an old saved recordReplays false: a live death still has session stats, personal bests and match history: ' + calls.join(','), calls.join() === 'stats,best,history');
  }
  /* What packets do besides the world (chat lines, sounds, toasts, spawn / death / respawn
   * handling, menu, LMEvents) happens once, when they are played; seeks and steps backwards, which
   * handle packets again to rebuild the world, do none of it. The chat box then shows the lines up to
   * the position, each once. Real handlers of the game (sideSrc). */
  if (Object.keys(sideSrc).every(k => sideSrc[k])) {
    const story = [pk(64, 50), pk(1, 1, 10, 5), pk(32, 1), pk(1, 2, 20, 5), pk(99, 1)];
    for (let i = 0; i < 6; i++) story.push(pk(4, 1, 11 + i));
    story.push(pk(1, 3, 30, 2), pk(1, 6, 40, 2), pk(3, 1, 3), pk(99, 2), pk(250, 1));
    for (let i = 0; i < 6; i++) story.push(pk(4, 2, 21 + i));
    story.push(pk(2, 1));                                                  // own cell gone: death, auto-respawn
    story.push(pk(1, 4, 50, 5), pk(32, 4), pk(99, 3));                      // spawned again
    for (let i = 0; i < 8; i++) story.push(pk(4, 4, 51 + i));
    story.push(pk(3, 4, 6), pk(99, 4), pk(18), pk(1, 7, 5, 5), pk(32, 7));  // eat, clear all (a checkpoint), spawn
    for (let i = 0; i < 10; i++) story.push(pk(4, 7, 60 + i));
    story.push(pk(99, 5));
    for (let i = 0; i < 10; i++) story.push(pk(4, 7, 70 + i));
    const chatAt = []; story.forEach((d, i) => { if (d.getUint8(0) === 99) chatAt.push([i, d.getUint8(1)]); });
    /* the chat lines of the packets before pos, in order */
    const linesTo = pos => chatAt.filter(c => c[0] < pos).map(c => c[1]);
    const count = (h, x) => h.filter(y => y === x).length;
    const e = driverEnv(null, { real: true });
    const k = e.add('wss://h.example/1', story);
    e.start(k, 0, true);
    e.advance(8000);
    const fwd = e.hooks.slice();
    check('played forwards: chat lines, sounds, toasts, spawn, death, respawn and events happen once each (' + fwd.join(' ') + ')',
      e.st().pos === story.length && JSON.stringify(e.chatLines()) === JSON.stringify(linesTo(story.length)) &&
      count(fwd, 'sound') === 5 && count(fwd, 'ev:chat') === 5 && count(fwd, 'toast') === 1 &&
      count(fwd, 'spawn') === 2 && count(fwd, 'ev:spawn') === 2 && count(fwd, 'death') === 1 && count(fwd, 'ev:death') === 1 && count(fwd, 'respawn') === 1);
    /* backwards to the start (every step rebuilt), slow packets so rebuilds take several slices */
    e.hooks.length = 0;
    e.costMs = 3;
    let bad = [], steps = 0, holdBad = [], sliced = 0, lastPos = e.st().pos;
    const watch = () => {
      const s = e.st(), hold = e.g._lmReplayHoldUntil || 0;
      if (s.seeking) { sliced++; if (!(hold > e.now())) holdBad.push('none at ' + s.pos); return; }
      if (hold) holdBad.push('left at ' + s.pos);
      if (s.pos === lastPos) return;
      lastPos = s.pos; steps++;
      if (JSON.stringify(e.chatLines()) !== JSON.stringify(linesTo(s.pos))) bad.push(s.pos + ':' + e.chatLines().join('.'));
    };
    e.RS.drive.play(-1);
    e.advance(30000, watch);
    /* seeks back and forwards, paused; a step back; a seek started while one is rebuilt */
    const seeks = [40, 9, story.length, 22, 31, 3, 45];
    seeks.forEach(p => { e.RS.drive.seek(p, false); e.advance(2000, watch); if (JSON.stringify(e.chatLines()) !== JSON.stringify(linesTo(p))) bad.push('seek ' + p + ':' + e.chatLines().join('.')); });
    e.RS.drive.step(-1); e.advance(2000, watch);
    if (JSON.stringify(e.chatLines()) !== JSON.stringify(linesTo(44))) bad.push('step 44:' + e.chatLines().join('.'));
    e.RS.drive.seek(30, false); e.advance(30, watch); const midPos = e.st().pos, midSeeking = e.st().seeking; e.RS.drive.seek(35, false); e.advance(3000, watch);
    if (!midSeeking || JSON.stringify(e.chatLines()) !== JSON.stringify(linesTo(35))) bad.push('seek during seek (' + midPos + ') 35:' + e.chatLines().join('.'));
    const hist = e.g.application.chatHistory.map(h => +(/line (\d+)/.exec(h.message) || [0, -1])[1]);
    check('backwards (' + steps + ' steps) and ' + (seeks.length + 2) + ' seeks: the chat box shows the lines up to the position, each once' + (bad.length ? ' (wrong: ' + bad.slice(0, 4).join(' ') + ')' : ''),
      steps > 10 && !bad.length && JSON.stringify(hist) === JSON.stringify(linesTo(35)));
    check('backwards and seeks: no chat sound, toast, spawn / death / respawn handling, menu or event (' + e.hooks.slice(0, 8).join(' ') + ')', !e.hooks.length);
    check('rebuilds in slices hold the last frame (' + sliced + ' slices) and only while they run' + (holdBad.length ? ' (' + holdBad.slice(0, 4).join(', ') + ')' : ''), sliced > 5 && !holdBad.length);
    /* a busy page (2.5 s between two slices, as measured on a loaded machine): the frame stays held */
    {
      const stallBad = [];
      let stallSeen = 0;
      const cost0 = e.costMs;
      e.costMs = 7;
      e.stallMs = 2500;
      e.stalled = () => { const s = e.st(); if (!s.seeking) return; stallSeen++; if (!((e.g._lmReplayHoldUntil || 0) > e.now())) stallBad.push(s.pos); };
      e.RS.drive.seek(story.length, false); e.advance(200000);
      e.RS.drive.seek(40, false); e.advance(200000);
      e.stallMs = 0; e.stalled = null; e.costMs = cost0;
      check('a rebuild on a busy page keeps the frame held between its slices (' + stallSeen + ' stalls' + (stallBad.length ? ', not held at ' + stallBad.slice(0, 4).join(' ') : '') + ')',
        stallSeen > 2 && !stallBad.length && e.st().pos === 40 && !e.g._lmReplayHoldUntil);
    }
    /* played forwards again from before the first spawn: all of it happens again, once */
    e.costMs = 0;
    e.RS.drive.seek(2, false); e.advance(500);
    e.hooks.length = 0;
    e.RS.drive.play(1);
    e.advance(8000);
    const again = e.hooks.slice();
    check('played forwards again after going back: chat lines, sounds, toast, spawn, death, respawn happen again, once (' + again.join(' ') + ')',
      e.st().pos === story.length && JSON.stringify(e.chatLines()) === JSON.stringify(linesTo(story.length)) &&
      count(again, 'sound') === 5 && count(again, 'toast') === 1 && count(again, 'spawn') === 2 && count(again, 'death') === 1 && count(again, 'respawn') === 1);
    /* a step forwards is played, not rebuilt */
    const lastChat = chatAt[chatAt.length - 1][0];
    e.RS.drive.seek(lastChat, false); e.advance(500);
    e.hooks.length = 0;
    e.RS.drive.step(1); e.advance(100);
    check('a step forwards onto a chat packet plays it: its line once, with its sound (' + e.hooks.join(' ') + ')', JSON.stringify(e.chatLines()) === JSON.stringify(linesTo(lastChat + 1)) && count(e.hooks, 'sound') === 1);
    /* the frame callback of the game's renderer: nothing drawn while a rebuild holds the frame, drawn
     * again when it ends or its time is up */
    {
      let now = 5000, frames = 0, rafs = 0;
      const g2 = { Math, Date, JSON, Object, Array, String, Number, console: { log() { }, warn() { }, error() { } } };
      g2.window = g2;
      g2.performance = { now: () => now };
      g2.requestAnimationFrame = () => { rafs++; return rafs; };
      g2.defaultmapsettings = {};
      g2.application = {};
      g2.document = { getElementById: () => null, hidden: false };
      g2.__env = new Proxy({}, { has: (t, k) => typeof k === 'string' && !(k in g2) && !(k in globalThis), get: (t, k) => (k in t ? t[k] : () => { }) });
      vm.createContext(g2);
      const dr = g2.drawRender = vm.runInContext('with (__env) { ({' + sideSrc.render.replace(/,\s*$/, '') + '}) }', g2);
      dr.renderFrame = () => { frames++; };
      dr.countFps = () => { };
      dr.render();
      const f1 = frames;
      g2._lmReplayHoldUntil = now + 1000;
      dr.render(); now += 500; dr.render();
      const f2 = frames;
      now += 600; dr.render();
      const f3 = frames;
      g2._lmReplayHoldUntil = 0; dr.render();
      check('renderer: no frame drawn while a rebuild holds it (' + [f1, f2, f3, frames].join(',') + '), drawn again when its time is up or it ends, the next frame always asked for',
        f1 === 1 && f2 === 1 && f3 === 2 && frames === 3 && rafs === 5);
    }
  }
  {
    /* Dying Light: a recording made with the theme on plays with its look (LMDyingLight.replayLook
     * with the recorded state at the position), a normal one never asks; the end of the session
     * gives the normal look back */
    const dlEnv = (dl, withApi) => {
      const e = driverEnv(), calls = [], ends = [];
      const k = e.add('wss://dl.example/' + (dl ? 1 : 0), small);
      /* one packet a minute */
      e.g.RecordedProtocol[k]._lmSide.t = small.map((_, i) => i * 60000);
      if (dl) e.g.RecordedProtocol[k]._lmSide.dl = dl;
      /* ends: for each replayLook(null), whether it was only a recorded off point (the session goes on) */
      const api = { _lm: 1, replayLook(o, off) { calls.push(o ? Object.assign({}, o) : null); if (!o) ends.push(off === true); return true; } };
      if (withApi) e.g.LMDyingLight = api;
      return { e, k, calls, ends, api, last: () => calls[calls.length - 1] };
    };
    const dl = [{ t: 0, on: 1, i: 'nightmare', cy: 1, ck: 100000 }, { t: 360000, on: 0 }, { t: 480000, on: 1, i: 'competitive', cy: 0, ck: 5000, ps: 1 }];
    {
      const { e, k, calls, last } = dlEnv(dl, true);
      e.start(k, 2, false);
      check('DL replay: on at the take-over with the recorded look at the position (' + JSON.stringify(last()) + ')',
        calls.length >= 1 && JSON.stringify(last()) === JSON.stringify({ on: 1, i: 'nightmare', cy: 1, ck: 160000 }));
      e.RS.drive.seek(5, false); e.advance(100);
      const fwd = last();
      e.RS.drive.seek(1, false); e.advance(100);
      const back = last();
      check('DL replay: a seek moves the recorded clock with it, forwards and back', fwd && fwd.ck === 340000 && back && back.ck === 100000 && back.i === 'nightmare');
      e.RS.drive.seek(8, false); e.advance(100);
      check('DL replay: where the recording turned the theme off the normal look comes back', last() === null);
      e.RS.drive.seek(10, false); e.advance(100);
      check('DL replay: turned on again later, with that entry\'s look (clock standing still)', JSON.stringify(last()) === JSON.stringify({ on: 1, i: 'competitive', cy: 0, ck: 5000 }));
      const n = calls.length;
      e.RS.drive.pause(); e.advance(5000);
      check('DL replay: nothing asked while paused', calls.length === n);
      e.RS.close(); e.advance(100);
      check('DL replay: closing the Studio gives the normal look back, once', last() === null && calls.length === n + 1 && !e.st().driving);
      e.advance(3000);
      check('DL replay: nothing asked after the end', calls.length === n + 1);
    }
    {
      /* a recorded off point is told apart from the end of the session, so a turn-off by the player
       * in the replay holds over it (extras/dyinglight.js rpHeld); the end is told also from an off point */
      const { e, k, ends } = dlEnv(dl, true);
      e.start(k, 2, false);
      e.RS.drive.seek(8, false); e.advance(100);
      e.RS.drive.seek(1, false); e.advance(100);
      e.RS.drive.seek(7, false); e.advance(100);
      check('DL replay: an off point is only an off point (' + ends.join() + ')', ends.length === 2 && ends.every(Boolean));
      e.RS.close(); e.advance(100);
      check('DL replay: closing at an off point still ends the session, once (' + ends.join() + ')', ends.length === 3 && ends[2] === false && !e.st().driving);
    }
    {
      const { e, k, calls, last } = dlEnv(dl, true);
      e.start(k, 0, true);
      e.advance(130000);
      const playing = calls.filter(c => c && c.i === 'nightmare');
      check('DL replay: playing gives the clock again as the position moves (' + playing.map(c => c.ck).join(',') + ')',
        playing.length >= 2 && playing.every((c, i) => !i || c.ck >= playing[i - 1].ck) && playing[playing.length - 1].ck > 100000);
      e.connect('wss://live.example:443'); e.advance(100);
      check('DL replay: a live server joined ends the look', last() === null && !e.st().driving);
    }
    {
      /* a normal recording right after a DL one: the look ends and is not asked again */
      const a = dlEnv(dl, true), e = a.e;
      a.e.start(a.k, 2, false);
      const k2 = e.add('wss://dl.example/normal', small);
      e.start(k2, 3, false);
      e.RS.drive.play(1); e.advance(2000); e.RS.drive.seek(1, false); e.advance(100);
      check('DL replay then a normal one: the look ends at the switch and is not asked again', a.last() === null && a.calls.filter(c => c === null).length === 1 && e.st().key === k2);
    }
    {
      const { e, k, calls } = dlEnv(null, true);
      e.start(k, 0, true); e.advance(3000); e.RS.drive.seek(2, false); e.advance(100); e.RS.close(); e.advance(100);
      check('normal replay: the Dying Light look is never asked for or ended', calls.length === 0);
    }
    {
      /* the theme's script not loaded yet: loaded once (LMexpress.js lmDyingLightScript), then the look */
      const { e, k, calls, api } = dlEnv(dl, false);
      let loads = 0;
      e.g.lmDyingLightScript = () => ({ then(ok) { loads++; e.g.LMDyingLight = api; ok(api); } });
      e.start(k, 2, false);
      check('DL replay without the script: loaded once, then the look', loads === 1 && calls.length === 1 && calls[0].ck === 160000);
      const f = dlEnv(dl, false);
      let tries = 0;
      f.e.g.lmDyingLightScript = () => ({ then(ok, bad) { tries++; bad(new Error('x')); } });
      f.e.start(f.k, 2, false);
      f.e.RS.drive.play(1); f.e.advance(5000);
      check('DL replay whose script fails: tried once in the session, the replay plays on', tries === 1 && f.calls.length === 0 && f.e.st().driving);
    }
  }
}

}

/* the instant replay and the replay hotkeys are removed: a key a player had on one is free again
 * (lmRenameOldHotkeys, run by loadHotkeys); other hotkeys keep their keys */
{
  const v4 = _lmReadSource(_lmResolvePath('ogario/' + ('ogario.v4.js')));
  const a = v4.indexOf('function lmRenameOldHotkeys(map) {'), b = v4.indexOf('\n}', a);
  const hk = { '81': 'hk-instantReplay', '': 'hk-instantReplay', '87': 'hk-replayStudio', '88': 'hk-replayPause', '89': 'hk-replayFwd', '70': 'hk-feed' };
  let changed = false;
  if (a > 0 && b > a) changed = vm.runInNewContext(v4.slice(a, b + 2) + '\nlmRenameOldHotkeys(hotkeys);', { hotkeys: hk });
  check('instant replay and replay hotkeys: their saved keys are freed, the feed key stays', changed === true && same(hk, { '70': 'hk-feed' }));
}
/* "Back to game" joins the last real server of this session, kept in memory only: the stored
 * 10-server list of the removed previous-server hotkey is dropped at start, replays and private
 * room tickets are never the server to go back to */
{
  const v4 = _lmReadSource(_lmResolvePath('ogario/' + ('ogario.v4.js')));
  const a = v4.indexOf('var _lmLastServer = null;'), b = v4.indexOf('/* on a private room connection', a);
  const store = { lmServerHistory: '[{"ws":"wss://old"}]' }, joined = [], toasts = [];
  const c = { String, JSON, window: {}, localStorage: { removeItem(k) { delete store[k]; }, setItem(k, v) { store[k] = v; }, getItem(k) { return store[k] || null; } },
    $: () => ({ val() { return ':ffa'; }, filter() { return { length: 1 }; } }), toastr: { info(t) { toasts.push(t); } }, _lmTH: (k, d) => d,
    _lmIsRoomUrl: u => u.indexOf('/el-room/') !== -1 };
  c.window = c; c.application = { gameServerJoin(ws) { joined.push(ws); } };
  vm.createContext(c);
  if (a > 0 && b > a) vm.runInContext(v4.slice(a, b), c);
  check('back to game: the old stored server list is removed', a > 0 && !('lmServerHistory' in store));
  c.legendmod = { ws: 'wss://live-arena-x.agar.io' };
  c._lmLastServerSet('wss://live-arena-x.agar.io');
  c._lmLastServerSet('wss://imsolo.pro.replay');
  c._lmLastServerSet('wss://api.legendmod.ml/el-room/ABCDEF?t=x');
  check('back to game: nothing while still on that server', c._lmJoinPrevServer() === false && joined.length === 0 && toasts.length === 1);
  c.legendmod.ws = 'wss://imsolo.pro.replay';
  check('back to game: from a replay joins the last real server, nothing is stored', c._lmJoinPrevServer() === true && joined[0] === 'wss://live-arena-x.agar.io' && Object.keys(store).length === 0);
}
/* the Studio with its page (fakedom) and a small IndexedDB: what Save, Export and a clip keep, and
 * the library copies ?replay= links make */
{
  const { makeEnv } = require('./lib/fakedom');
  /* two object stores keyed by id, answered a moment later as the browser does */
  const fakeIDB = () => {
    const stores = { meta: new Map(), data: new Map() }, later = f => setTimeout(f, 0);
    const db = {
      objectStoreNames: { contains: n => n in stores }, createObjectStore() { }, close() { },
      transaction() {
        const tx = {}; let n = 0;
        const done = () => later(() => { if (!--n && tx.oncomplete) tx.oncomplete(); });
        const ask = f => { n++; const r = {}; later(() => { r.result = f(); if (r.onsuccess) r.onsuccess({ target: r }); done(); }); return r; };
        tx.objectStore = name => ({
          put: v => ask(() => { stores[name].set(v.id, v); }),
          get: id => ask(() => stores[name].get(id)),
          getAll: () => ask(() => [...stores[name].values()]),
          delete: id => ask(() => { stores[name].delete(id); })
        });
        return tx;
      }
    };
    return { stores, open() { const rq = {}; later(() => { rq.result = db; if (rq.onupgradeneeded) rq.onupgradeneeded(); if (rq.onsuccess) rq.onsuccess(); }); return rq; } };
  };
  const studio = extra => {
    const files = [];
    const e = makeEnv({}, Object.assign({
      toastr: { info() { }, success() { }, warning() { }, error() { } }, navigator: {}, performance: { now: () => Date.now() }, indexedDB: fakeIDB(),
      location: { href: 'https://www.legendmod.ml/play.html' }, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() { }, AbortController, TextDecoder,
      RecordedProtocol: {}, RecordedArenasSpecifications: {}, RecordedProtocolArenas: [], confirm: () => true,
      URL: class extends URL { static createObjectURL() { return 'blob:x'; } static revokeObjectURL() { } },
      Blob: class { constructor(parts) { files.push(parts.join('')); } }
    }, extra));
    i18n(e.ctx);
    const ce = e.doc.createElement;
    e.doc.createElement = t => { const n = ce(t); n.click = n.click || (() => { }); n.remove = n.remove || (() => { }); return n; };
    for (const p of ['ogario/modules/utils/_namespace.js', 'ogario/modules/utils/html-escape.js', 'ogario/modules/theme/ui-kit.js']) e.run(_lmReadSource(_lmResolvePath(p)));
    e.run(_lmReadSource(process.argv[2] || _lmResolvePath('ogario/modules/' + ('replaystudio.js'))));
    const RS = e.ctx.LMReplayStudio;
    const press = label => {
      const all = []; (function walk(n) { (n.children || []).forEach(c => { all.push(c); walk(c); }); })(e.doc.body);
      const b = all.find(n => n.tagName === 'BUTTON' && n.textContent === e.ctx.lmT('modules.replaystudio.' + label));
      (b && b._ls.click || []).forEach(f => f({ preventDefault() { }, stopPropagation() { } }));
      return !!b;
    };
    return { e, RS, files, press };
  };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  /* RP-1: the game being recorded has no skins slot yet (flushSkinsMap adds it at the next server
   * change): Save, Export and a clip of it take its custom skins along, its game info stays as it is */
  {
    const key = 'wss://live.example:8080', rec = [];
    for (let i = 0; i < 40; i++) rec.push(new DataView(new Uint8Array([16, i]).buffer));
    rec._lm = { v: 1, t0: Date.now(), ct: 0, st: 0, t: rec.map((_, i) => i * 40), s: [], e: [], c: [] };
    const skins = { friend: 'https://i.imgur.com/friend.png' };
    const s = studio({ RecordedProtocol: { [key]: rec }, RecordedArenasSpecifications: { [key]: [1700000000000, ':ffa', 'EU', 'me'] }, RecordedProtocolArenas: [key],
      temporaryRecordedProtocol: key, _lmRecLive: true, application: { customSkinsMap: skins } });
    s.RS.run('open', key);
    const has = sp => Array.isArray(sp) && sp[4] === JSON.stringify(skins);
    pending.push((async () => {
      const saved = s.press('save');
      await wait(30);
      const list = await s.RS.store.list(), got = list.length ? await s.RS.store.get(list[0].id) : null;
      s.press('export');
      const file = s.files.length ? JSON.parse(s.files[s.files.length - 1]) : null;
      const clip = s.RS.drive.clip(400, 1200);
      check('the recorded game: Save, Export and a clip keep its custom skins, its game info is not changed',
        saved && has(got && got.data && got.data.spec) && has(file && file[file.length - 1]) && has(clip && clip.spec) && s.e.ctx.RecordedArenasSpecifications[key].length === 4);
    })());
  }
  /* RP-6: the same ?replay= link opened again (page reloads, the link shared once more) uses its
   * library entry: one library copy and one recording in memory; another file under that name is
   * stored as its own entry */
  {
    const file = n => JSON.stringify(Array.from({ length: n }, (_, i) => String.fromCharCode(16, i)).concat([[1700000000000, ':ffa', 'EU', 'n', '{}', { lmrs: 1, t: new Array(n).fill(40), s: [], e: [], c: [] }]]));
    let body = file(40);
    const s = studio({ location: { href: 'https://www.legendmod.ml/play.html' },
      fetch: () => Promise.resolve({ ok: true, status: 200, headers: { get: () => null }, body: null, text: () => Promise.resolve(body) }) });
    const url = 'https://www.legendmod.ml/replays/final.lm';
    pending.push((async () => {
      for (let i = 0; i < 3; i++) { s.RS.run('url', [url]); await wait(40); }
      const one = await s.RS.store.list(), mem = s.e.ctx.RecordedProtocolArenas.length;
      body = file(50);
      s.RS.run('url', [url]); await wait(40);
      const two = await s.RS.store.list();
      check('?replay= link opened three times: one library copy, one in memory (' + one.length + ', ' + mem + '); a changed file: its own entry (' + two.length + ')',
        one.length === 1 && mem === 1 && two.length === 2 && s.RS.state().key === s.e.ctx.RecordedProtocolArenas[1]);
    })());
  }
}
/* IndexedDB connection/transaction ownership: exercise the canonical helpers
 * with manually delivered browser terminal events. */
{
  const src = _lmReadSource('LMexpress/modules/replaystudio.js').replace(/\r\n/g, '\n');
  const a = src.indexOf('    var dbP = null;');
  const b = src.indexOf('    function libError(', a);
  if (a < 0 || b < a) throw new Error('library ownership helpers not found');
  const opens = [], txs = [];
  const c = { navigator: {}, validateRecord: v => v || null,
    indexedDB: { open() { const rq = {}; opens.push(rq); return rq; } } };
  c.window = c;
  vm.createContext(c);
  vm.runInContext(src.slice(a,b), c);
  const tick = () => new Promise(r => setImmediate(r));
  const makeDb = () => ({
    closed: false, close() { this.closed = true; },
    transaction() {
      const tx = { requests: [], writes: [], error: null, aborted: false,
        abort() { this.aborted = true; this.writes.length = 0; this.onabort(); },
        objectStore(name) { return {
          getAll() { const rq = { result: [{id:'r1'}] }; tx.requests.push(rq); return rq; },
          get(id) { const rq = { result: { id, store: name } }; tx.requests.push(rq); return rq; },
          put(v) { if (tx.failMeta && name === 'meta') throw new Error('clone fixture'); tx.writes.push([name,v]); },
          delete(id) { tx.writes.push([name,id]); }
        }; }
      };
      txs.push(tx);
      return tx;
    }
  });
  const result = p => p.then(v => ({ok:true,v}), e => ({ok:false,e}));
  pending.push((async () => {
    const blocked = result(c.db()), old = opens[0];
    old.onblocked();
    const refused = await blocked;
    const fresh = c.db(), current = opens[1];
    const d = makeDb();
    current.result = d; current.onsuccess();
    await fresh;
    const late = makeDb(); old.result = late; old.onsuccess();
    check('library: abandoned blocked open closes its late connection, keeps replacement', !refused.ok && late.closed && !d.closed && c.db() === fresh);
    let abortedUpgrade = 0;
    old.transaction = {abort(){abortedUpgrade++;}};
    old.onupgradeneeded();
    check('library: abandoned upgrade is aborted without schema mutation', abortedUpgrade === 1);

    let settled = false;
    const list = c.libList().then(v => {settled=true;return v;});
    await tick();
    let tx = txs.at(-1);
    check('library: list waits for readonly transaction completion, not request result', tx.requests.length === 1 && !settled);
    tx.oncomplete();
    check('library: completed list returns validated records', (await list)[0].id === 'r1');

    const read = result(c.libGet('r1'));
    await tick(); tx = txs.at(-1); tx.onabort();
    const aborted = await read;
    check('library: aborted read rejects instead of leaving a pending promise', !aborted.ok && /aborted/.test(aborted.e.message));
    const valid = c.libGet('r1');
    await tick(); tx = txs.at(-1); tx.oncomplete();
    const both = await valid;
    check('library: successful read obtains metadata and data from same completed transaction', both.meta.store === 'meta' && both.data.store === 'data');

    const original = d.transaction;
    d.transaction = function () { const tx = original.call(this); tx.failMeta = true; return tx; };
    const failed = await result(c.libPut({id:'r1',bytes:10}, {}));
    tx = txs.at(-1);
    check('library: synchronous second write failure aborts earlier write and preserves original error',
      !failed.ok && /clone fixture/.test(failed.e.message) && tx.aborted && tx.writes.length === 0);
    d.transaction = original;
    const put = result(c.libPut({id:'r1',bytes:10}, {}));
    await tick(); tx = txs.at(-1);
    check('library: both writes remain in one readwrite transaction', tx.writes.map(x=>x[0]).join(',') === 'data,meta');
    tx.oncomplete();
    check('library: successful write resolves after transaction commits', (await put).ok);
    const del = result(c.libDelete('r1'));
    await tick(); tx = txs.at(-1); tx.onabort();
    check('library: aborted delete reports failure', !(await del).ok);
  })());
}
/* Library UI and import ownership: manually resolve old async operations. */
{
  const src = _lmReadSource('LMexpress/modules/replaystudio.js').replace(/\r\n/g, '\n');
  const cut = (a,b) => {
    const i=src.indexOf(a), j=src.indexOf(b,i+a.length);
    if(i<0||j<i) throw new Error('replay lifecycle fixture: '+a);
    return src.slice(i,j);
  };
  const makeNode = text => ({ textContent:text||'', children:[], style:{}, classList:{toggle(){}},
    appendChild(n){this.children.push(n);return n;} });
  const requests=[], estimates=[], saves=[], gets=[], readers=[], selected=[], removed=[], timers=new Map(), callbacks=new Map(), notices=[];
  let seq=0, plays=0;
  const deferred = list => new Promise((resolve,reject)=>list.push({resolve,reject}));
  const c={RecordedProtocol:{}, RecordedArenasSpecifications:{}, RecordedProtocolArenas:[], legendmod:{},
    tab:'library', uiTimer:0, libCache:[], libState:'idle', delArm:null, VIEWS:{},
    W:{style:{display:'flex'}, usage:makeNode(), mem:makeNode(), list:makeNode(), q:{value:''}, sort:{value:'new'}},
    P:{driving:false}, REC:null, LIMITS:{fileBytes:100}, urlJob:{cancel(){}},
    liveKey:()=>c.live||null, recArr:k=>c.RecordedProtocol[k]||null, readSidecar:()=>({}),
    recKeys:()=>[], sortRecords:x=>x, searchRecords:x=>x, fmtBytes:String, fmtTime:String, fmtMass:String, serverLabel:String,
    T:k=>k, toast:(...a)=>notices.push(a), importError:e=>notices.push(e), limitErr:x=>Error(x),
    libList:()=>deferred(requests), libGet:()=>deferred(gets), libPut:()=>deferred(saves),
    libDelete:id=>{removed.push(id);return Promise.resolve();}, libError:e=>notices.push(e),
    navigator:{storage:{estimate:()=>deferred(estimates)}},
    el:(tag,css,text)=>makeNode(text), btn:(label,title,fn)=>Object.assign(makeNode(label),{title,click:fn}),
    document:{createTextNode:makeNode}, editField(){}, exportLibrary(){},
    importText:(text,name)=>{selected.push([text,name]);return name;}, select:k=>selected.push(k),
    materialize:(m,d)=>{selected.push('materialize:'+m.id);return m.id;}, play:()=>plays++,
    setTab:t=>{c.tab=t;}, dispose(){}, clearInterval(){},
    setTimeout(fn,delay){timers.set(++seq,delay);callbacks.set(seq,fn);return seq;}, clearTimeout:id=>timers.delete(id),
    FileReader:class {
      static LOADING=1;
      constructor(){readers.push(this);this.readyState=0;}
      readAsText(){this.readyState=1;}
      abort(){this.aborted=true;this.readyState=2;}
    }
  };
  c.window=c;
  c.deactivateView=()=>{};
  vm.createContext(c);
  const evictionSrc = _lmReadSource('LMexpress/engine/core/boot/runtime-globals.js').replace(/\r\n/g, '\n');
  vm.runInContext(evictionSrc.slice(evictionSrc.indexOf('function lmRecCanEvict('),evictionSrc.indexOf('/* called every MiB of recorded packets')), c);
  vm.runInContext([
    cut('    function addMemory(', '    function download('),
    cut('    function keepLm(', '    function importText('),
    cut('    var selectionGeneration = 0;', '    var urlJob ='),
    cut('    function clearDeleteArm(', '    function el('),
    cut('    function close()', '    function ui()'),
    cut('    var libraryGeneration = 0;', '    function editField(')
  ].join('\n'),c);
  const tick=()=>new Promise(r=>setImmediate(r));
  const meta=id=>({id,name:id,key:id,tags:[],date:1,server:'fixture',nick:'',duration:1,bytes:1,packets:1,marks:0});
  const playButton=row=>row.children[0].children.find(n=>n.title==='play');
  const deleteButton=row=>row.children[0].children.find(n=>n.title==='del');
  pending.push((async()=>{
    c.refreshLibrary();c.refreshLibrary();
    requests[1].resolve([meta('new')]);estimates[1].resolve({usage:2,quota:100});
    await tick();
    requests[0].resolve([meta('old')]);estimates[0].resolve({usage:9,quota:100});
    await tick();
    check('library UI: older list and quota results cannot overwrite the newest refresh',
      c.libCache[0].id==='new'&&c.W.usage.textContent==='storage: 2 / 100'&&c.libState==='ok');
    c.refreshLibrary();c.close();requests[2].reject(Error('obsolete'));estimates[2].resolve({usage:5,quota:100});
    await tick();
    check('library UI: closed window rejects stale error and quota result',c.libState==='loading'&&c.W.usage.textContent==='storage: 2 / 100');
    c.refreshLibrary();check('library UI: hidden window does not query storage',requests.length===3);
    c.W.style.display='flex';c.tab='library';

    playButton(c.libItem(meta('one'))).click();
    playButton(c.libItem(meta('two'))).click();
    gets[0].resolve({meta:meta('one'),data:{}});gets[1].resolve({meta:meta('two'),data:{}});
    await tick();
    check('library UI: only latest Play materializes a recording',selected.join(',')==='materialize:two,two'&&plays===1);
    c.tab='library';
    playButton(c.libItem(meta('three'))).click();c.close();
    gets[2].resolve({meta:meta('three'),data:{}});await tick();
    check('library UI: closing rejects pending playback before unpacking data',plays===1&&!selected.includes('materialize:three'));
    c.W.style.display='flex';c.tab='library';

    const first=deleteButton(c.libItem(meta('same')));first.click();const old=c.delArm.timer;
    c.clearDeleteArm();
    const second=deleteButton(c.libItem(meta('same')));second.click();callbacks.get(old)();
    check('library UI: replacement row requires its own delete confirmation',removed.length===0&&c.delArm.button===second&&second.textContent==='delSure'&&first.textContent==='\u2716');
    second.click();await tick();
    check('library UI: confirmed current button deletes exactly once',removed.join(',')==='same'&&c.delArm===null&&timers.size===0);

    c.importFile({size:1,name:'first.lm'});const oldReader=readers.at(-1),late=oldReader.onload;
    c.importFile({size:1,name:'second.lm'});const reader=readers.at(-1);
    oldReader.result='old';late();reader.result='new';reader.onload();
    check('replay import: newer selection cancels reader and rejects old completion',
      oldReader.aborted&&oldReader.onload===null&&reader.onload===null&&selected.some(x=>Array.isArray(x)&&x.join(',')==='new,second.lm')&&!selected.some(x=>Array.isArray(x)&&x[0]==='old'));
    c.tab='library';c.importFile({size:1,name:'closed.lm'});const closing=readers.at(-1),done=closing.onload;c.close();closing.result='closed';done();
    check('replay import: close cancels active reader and rejects already delivered callback',closing.aborted&&!selected.some(x=>Array.isArray(x)&&x[0]==='closed'));

    const packets=[new DataView(new ArrayBuffer(1))];
    for(let i=0;i<10;i++) c.addMemory('r'+i,packets,[],{},null);
    c.live='r0';c.temporaryRecordedProtocol='r0';c.legendmod.playingReplayServer='r1';c.RecordedProtocol.r2._lmSaving=true;
    const k=c.addMemory('r3',packets,[],{},null);
    check('replay eviction: live, playing and pending-save entries protected, oldest eligible removed',
      k==='r3(1)'&&c.RecordedProtocolArenas.length===10&&!!c.RecordedProtocol.r0&&!!c.RecordedProtocol.r1&&!!c.RecordedProtocol.r2&&!c.RecordedProtocol.r3);
    c.RecordedProtocolArenas.forEach(k=>c.RecordedProtocol[k]._lmSaving=true);
    const before=c.RecordedProtocolArenas.join(',');
    check('replay eviction: all protected entries refuse import without partial eviction',
      c.addMemory('blocked',packets,[],{},null)===null&&c.RecordedProtocolArenas.join(',')===before);
    c.RecordedProtocolArenas.forEach(k=>c.RecordedProtocol[k]._lmSaving=false);
    const r={parsed:{packets,spec:[]},side:{},entry:{meta:{id:'saved'},data:{}}};
    const saved=c.keepLm('new-save',r,null), owner=c.RecordedProtocol[saved];
    check('replay import: automatic persistence flags recording as saving',owner._lmSaving===true);
    const replacement=packets.slice();c.RecordedProtocol[saved]=replacement;
    saves.at(-1).resolve({id:'saved'});await tick();
    check('replay import: late save cannot label replacement recording under same key',!owner._lmSaving&&!replacement._lmLib);
    // New lazy module on an older page: the prior eviction rule still works.
    c.lmRecCanEvict=undefined;c.lmRecDrop=undefined;
    c.RecordedProtocol={};c.RecordedArenasSpecifications={};c.RecordedProtocolArenas=[];
    c.live=null;c.legendmod.playingReplayServer=null;
    for(let i=0;i<10;i++) c.addMemory('r'+i,packets,[],{},null);
    const legacyRemoved=[];
    c.RS={recordingEvicted:k=>legacyRemoved.push(k)};
    c.live='r0';c.legendmod.playingReplayServer='r1';
    c.RecordedProtocol.r2._lmSaving=true;
    const legacyKey=c.addMemory('legacy-new',packets,[],{},null);
    check('replay eviction: older engine without shared helpers preserves protected entries',
      legacyKey==='legacy-new'&&c.RecordedProtocolArenas.length===10&&
      !!c.RecordedProtocol.r0&&!!c.RecordedProtocol.r1&&!!c.RecordedProtocol.r2&&legacyRemoved.length===1);

  })());
}
Promise.all(pending).catch(e => { console.log('FAIL exception ' + (e && e.stack || e)); fail++; }).then(() => {
  console.log(fail ? fail + ' failed' : 'all replay studio checks passed');
  process.exit(fail ? 1 : 0);
});
