/* Truncated packet checks: the game packet handler (handleMessage in ogario/ogario.v4.js)
 * is taken from the source and fed short packets. None may throw, and a cut-short
 * leaderboard keeps the previous one. node developers/tests/packets.js */
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/' + ('ogario.v4.js')));
const start = src.indexOf('        handleMessage(data) {\n'.replace(/\n/g, src.includes('\r\n') ? '\r\n' : '\n'));
const end = src.indexOf('        countPps() {', start);
if (start < 0 || end < 0) { console.log('handler not found'); process.exit(1); }
const body = src.slice(start, end).replace(/,\s*$/, '');
const warns = [];
const ctx = {
    console: { log() { }, warn: (...a) => warns.push(a.join(' ')), error: (...a) => warns.push('ERROR ' + a.join(' ')) },
    defaultmapsettings: {}, lmRecRoom: () => false /* no replay recording in this test */, TextDecoder, Uint8Array, DataView, Date, Math, RangeError,
    $: () => ({ val: () => '' }), drawRender: { drawPieChart() { } }, _lmElTeamsActive: () => false,
    application: { customSkinsMap: {}, loadSkin() { } }, LM: { fbOnline: [] },
};
ctx.window = ctx;
vm.createContext(ctx);
/* the ghost list's board rows (lmGhostRowLevel), called by the leaderboard and ghost-list handlers */
const rowsA = src.indexOf('/* Which leaderboard row is an opcode-69 ghost'), rowsB = rowsA < 0 ? -1 : src.indexOf('\n}', src.indexOf('function lmGhostRowsList(', rowsA));
if (rowsA >= 0 && rowsB > rowsA) vm.runInContext(src.slice(rowsA, rowsB + 2), ctx);
const h = vm.runInContext('({' + body + '})', ctx);
Object.assign(h, {
    leaderboard: [], fbOnline: [], friends: 0, playerPosition: 0, serverType: '', playerNick: 'me',
    playerCellIDs: [], indexedCells: {}, handled: 0, handleLeaderboard() { this.handled++; },
});
const pkt = (bytes) => new DataView(new Uint8Array(bytes).buffer);
let failed = 0;
const check = (name, fn) => {
    let ok;
    try { ok = fn(); } catch (e) { ok = false; name += ' (threw ' + e.name + ')'; }
    console.log((ok ? 'ok   ' : 'FAIL ') + name);
    if (!ok) failed++;
};
check('empty packet', () => (h.handleMessage(pkt([])), true));
check('truncated friend information', () => (h.handleMessage(pkt([5, 1, 2])), h.fbOnline.length === 0));
/* a whole board: flags 2|4, "a\0", id 7 */
check('complete leaderboard', () => (h.handleMessage(pkt([53, 6, 97, 0, 7, 0, 0, 0])), h.leaderboard.length === 1 && h.leaderboard[0].nick === 'a' && h.handled === 1));
check('truncated leaderboard keeps the previous board', () => (h.handleMessage(pkt([53, 6, 98, 0, 7, 0])), h.leaderboard.length === 1 && h.leaderboard[0].nick === 'a' && h.handled === 1));
/* which connection the last whole board came from (_lmLbSeq): Full Map counts an empty board as 0
 * players only when it is a whole board of this connection (LM._lmFullMapCrowdCheck) */
check('a cut-short board marks no receipt for this connection', () => (h._connectSeq = 7, h.handleMessage(pkt([53, 6, 98, 0, 7, 0])), h._lmLbSeq !== 7 && h.leaderboard.length === 1));
check('a whole board with nobody in it: empty list, received on this connection', () => (h.handleMessage(pkt([53])), h.leaderboard.length === 0 && h._lmLbSeq === 7 && h.handled === 2));
check('a whole board: received on this connection', () => (h._connectSeq = 8, h.handleMessage(pkt([53, 6, 97, 0, 7, 0, 0, 0])), h.leaderboard.length === 1 && h._lmLbSeq === 8 && h.handled === 3));
check('truncated leaderboard 54 header', () => (h.handleMessage(pkt([54, 1])), h.leaderboard.length === 1));
check('truncated private leaderboard 49', () => (h.handleMessage(pkt([49, 1, 0])), h.leaderboard.length === 1));
check('truncated viewport information', () => (h.handleMessage(pkt([17, 0, 0, 0, 0])), true));
/* Battle Royale (opcodes 176-180): a cut-short state keeps the old ring, names are read once (UTF-8) */
{
    const u16 = (v) => [v & 255, v >> 8], u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
    const utf8 = (t) => [...Buffer.from(t, 'utf8'), 0];
    h.battleRoyale = { players: 0, state: 0, rank: [] }; h.serverTimeDiff = 0;
    check('BR 176 cut short: no throw, no countdown', () => (h.handleMessage(pkt([176, 1, 2])), !h.battleRoyale.countdown));
    check('BR 178 lobby (players only)', () => (h.handleMessage(pkt([178, ...u16(12)])), h.battleRoyale.players === 12 && h.battleRoyale.state === 0));
    check('BR 178 whole ring + target', () => (h.handleMessage(pkt([178, ...u16(9), ...u16(3), 2, ...u32(100), ...u32(200), ...u32(5000), ...u32(0), ...u32(110), ...u32(210), ...u32(2500)])),
        h.battleRoyale.players === 9 && h.battleRoyale.state === 2 && h.battleRoyale.radius === 5000 && h.battleRoyale.targetRadius === 2500));
    check('BR 178 cut inside the target: the old ring and players stay', () => (h.handleMessage(pkt([178, ...u16(4), ...u16(3), 1, ...u32(1), ...u32(2), ...u32(3), ...u32(0), ...u32(7)])),
        h.battleRoyale.players === 9 && h.battleRoyale.radius === 5000 && h.battleRoyale.x === 100 && h.battleRoyale.targetX === 110));
    check('BR 179 with a Greek name: no URIError', () => (h.handleMessage(pkt([179, 0, ...utf8('Δημήτρης'), ...utf8('Ζ')])), true));
    const toasts = []; ctx.toastr = { info: (t) => toasts.push(t) }; ctx.lmT = (k) => k; ctx.Premadeletter123 = 'LM';
    ctx.legendmod = h; h.battleRoyale.started = true;
    ctx.application.escapeHTML = (t) => String(t).replace(/</g, '&lt;');
    check('BR 180 results with non-ASCII names: ranks and toast', () => (h.handleMessage(pkt([180, ...u32(3), ...u32(0), ...u16(2), ...utf8('Δημήτρης'), ...u32(1), ...utf8('😀x'), ...u32(2)])),
        h.battleRoyale.rank.length === 2 && h.battleRoyale.rank[0].name === 'Δημήτρης' && h.battleRoyale.rank[1].name === '😀x' && h.battleRoyale.playerRank === 3 && !h.battleRoyale.started && toasts.length === 1));
    check('BR 180 cut inside a row: whole rows only, no throw', () => (h.handleMessage(pkt([180, ...u32(5), ...u32(0), ...u16(3), ...utf8('a'), ...u32(1), 98])), h.battleRoyale.rank.length === 1 && h.battleRoyale.playerRank === 5));
    check('BR 180 too short: state reset, no throw', () => (h.battleRoyale.started = true, h.handleMessage(pkt([180, 1, 2])), !h.battleRoyale.started && h.battleRoyale.rank.length === 0));
}
check('no uncaught errors logged', () => !warns.some(w => w.startsWith('ERROR')));

/* FB friend lookup (_lmFbFriend): the same entry as list.find(e => e.id === id), from an index */
{
    const a = src.indexOf('var _lmFbIdx = '), b = src.indexOf('\n}', src.indexOf('function _lmFbFriend(', a));
    check('FB friend index found', () => a > 0 && b > a);
    vm.runInContext(src.slice(a, b + 2), ctx);
    const F = ctx._lmFbFriend;
    const find = (list, id) => list.find((e) => e.id === id);
    let same = true, seed = 7;
    const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    const ids = [0, 1, 2, 3, 7, 4294967295, 'isPlayer', undefined, NaN, -0];
    for (let round = 0; round < 300 && same; round++) {
        const list = [];
        for (let i = rnd(8); i > 0; i--) list.push({ id: ids[rnd(ids.length)], fbId: 'f' + round + '_' + i });
        for (const id of ids) if (F(list, id) !== find(list, id)) same = false;
        list.push({ id: 3, fbId: 'late' }); /* the list grew (opcode 5 pushes one by one) */
        for (const id of ids) if (F(list, id) !== find(list, id)) same = false;
        list.length = 0; /* a reset empties it in place */
        if (F(list, 3) !== undefined) same = false;
    }
    check('FB friend index: same first match as find (duplicates, undefined, NaN, -0, growth, reset)', () => same);
    /* through the handler: opcode 5 lists friend 7, the leaderboard names it with its fbId */
    ctx.LM = h;
    h.handleMessage(pkt([5, 7, 0, 0, 0, 120, 0]));
    h.handleMessage(pkt([53, 6, 97, 0, 7, 0, 0, 0]));
    check('FB friend on the leaderboard', () => h.fbOnline.length === 1 && h.leaderboard[0].isFBFriend === 'x');
    h.handleMessage(pkt([5]));
    h.handleMessage(pkt([53, 6, 97, 0, 7, 0, 0, 0]));
    check('FB friends list replaced: the old friend is not found', () => h.fbOnline.length === 0 && h.leaderboard[0].isFBFriend === false);
}
/* The ghost list (69) and the board (53 / 49) through the real handler: the rows of the list are the
 * board's in effect when it came (lmGhostRowLevel: 1 no board since, 2 the next board shows the row
 * there too, 0 not known), whatever order the two packets come in */
{
    ctx.legendmod = { vector: [[0, 0]], vnr: 0 };
    Object.assign(h, { isInView: () => true, calculatebgpi: () => 4, translateX: (x) => x, translateY: (y) => y });
    const lb = (...rows) => pkt([53].concat(...rows.map((r) => (r === 'me' ? [8] : [2].concat(Array.from(r, (ch) => ch.charCodeAt(0)), [0])))));
    const g69 = (n) => { const b = [69, n & 255, n >> 8]; for (let i = 0; i < n; i++) b.push(i, 0, 0, 0, 0, 0, 0, 0, 100, 0, 0, 0, 0); return pkt(b); };
    const lv = () => [0, 1].map((i) => ctx.lmGhostRowLevel(h, i)).join('');
    const run = (seq, ...steps) => { h._connectSeq = seq; h._lmLbConn = undefined; h._lmGhostRows = null; for (const p of steps) { if (typeof p === 'number') h._connectSeq = p; else h.handleMessage(p); } return lv(); };
    check('ghost rows: board then list: the board\'s rows, no board since (1)', () => run(20, lb('a', 'b'), g69(2)) === '11' && h._lmGhostRows === h.leaderboard && h.ghostCells.length === 2);
    check('ghost rows: the next board shows the same order: bracketed (2)', () => run(21, lb('a', 'b'), g69(2), lb('a', 'b')) === '22');
    check('ghost rows: the next board reorders them: each ghost one of two players (3), the old rows kept for the list', () => run(22, lb('a', 'b'), g69(2), lb('b', 'a')) === '33' && h._lmGhostRows[0].nick === 'a' && h._lmGhostRowsNext[0].nick === 'b');
    check('ghost rows: my row moves up in the next board: one of two (3: my mark a hypothesis only)', () => run(23, lb('b', 'me'), g69(2), lb('me', 'b')) === '33');
    check('ghost rows: the list before any board of this connection: not known, a board after it neither', () => run(24, g69(2)) === '00' && lv() === '00' && (h.handleMessage(lb('a', 'b')), lv()) === '00');
    check('ghost rows: a new list after that board: its rows (1)', () => (h.handleMessage(g69(2)), lv()) === '11');
    check('ghost rows: a list longer than the board: not known', () => run(25, lb('a'), g69(2)) === '00');
    check('ghost rows: an empty board, a list of one: not known; an empty list: no rows needed', () => run(26, lb(), g69(1)) === '00' && (h.handleMessage(g69(0)), h.ghostCells.length === 0));
    check('ghost rows: a board longer than the list (the player count): the list\'s rows (1, then 2)', () => run(27, lb('a', 'b', 'c'), g69(2)) === '11' && (h.handleMessage(lb('a', 'b', 'x')), lv()) === '22');
    check('ghost rows: a board cut short after the list (one we could not read): not known until the next list',
        () => run(28, lb('a', 'b'), g69(2), pkt([53, 6, 98, 0, 7, 0])) === '00' && (h.handleMessage(lb('a', 'b')), lv()) === '00' && (h.handleMessage(g69(2)), lv()) === '11');
    check('ghost rows: a cut list keeps the list and its rows', () => run(29, lb('a', 'b'), g69(2), pkt([69, 2, 0, 1])) === '11' && h.ghostCells.length === 2);
    check('ghost rows: reconnect (a new connection number): the old list\'s rows not known', () => run(30, lb('a', 'b'), g69(2), 31) === '00');
    check('ghost rows: the board of the old connection, a list of the new one: not known', () => run(32, lb('a', 'b'), 33, g69(2)) === '00');
    check('ghost rows: private board (49) then list: its rows (1)', () => run(34, pkt([49, 2, 0, 0, 0, 0, 0, 0, 0, 97, 0, 1, 0, 0, 0, 98, 0]), g69(2)) === '11' && h.leaderboard[1].id === 'isPlayer');
    /* REVISED 2026-11-28 (FM-02): who a ghost is shown as (label, skin, a row's mass, a click on it):
     * lmGhostName / lmGhostIsRow, the list's own rows at the levels the matcher trusts (1, 2), never
     * the current board's row of its rank; '-' not known (the generic ghost) */
    const names = () => [0, 1].map((i) => { const n = ctx.lmGhostName(h, i); return n === null ? '-' : n; }).join('');
    const isRow = () => [0, 1].map((i) => (ctx.lmGhostIsRow(h, i, h.leaderboard[i]) ? 1 : 0)).join('');
    check('ghost names: board a b then list: a, b; each the current board\'s row', () => (run(40, lb('a', 'b'), g69(2)), names() === 'ab' && isRow() === '11'));
    check('ghost names: the next board alike (bracketed): a, b kept', () => (run(41, lb('a', 'b'), g69(2), lb('a', 'b')), names() === 'ab' && isRow() === '11'));
    check('ghost names: the next board swaps them: neither ghost named (not b at ghost 0), neither row given another\'s ghost',
        () => (run(42, lb('a', 'b'), g69(2), lb('b', 'a')), names() === '--' && isRow() === '00'));
    check('ghost names: bracketed, then a later board swaps them: names stay a, b (not flipped to the new order), the rows are not theirs',
        () => (run(43, lb('a', 'b'), g69(2), lb('a', 'b'), lb('b', 'a')), names() === 'ab' && isRow() === '00'));
    check('ghost names: an unnamed row: \'\' (no label, no skin), not the generic ghost', () => (run(44, pkt([53, 2, 97, 0, 0]), g69(2)), names() === 'a'));
    check('ghost names: a board cut short after the list: not known', () => (run(45, lb('a', 'b'), g69(2), pkt([53, 6, 98, 0, 7, 0])), names() === '--' && isRow() === '00'));
    check('ghost names: a list longer than the board: not known', () => (run(46, lb('a'), g69(2)), names() === '--'));
    check('ghost names: reconnect: the old list\'s names not reused', () => (run(47, lb('a', 'b'), g69(2), 48), names() === '--' && isRow() === '00'));
    check('ghost names: the old connection\'s board, a list of the new one: not known', () => (run(49, lb('a', 'b'), 50, g69(2)), names() === '--'));
    check('ghost of a row: the swapped board\'s rows are not found in the list (-2: maybe, held), the bracketed one\'s are',
        () => (run(51, lb('a', 'b'), g69(2), lb('b', 'a')), ctx.lmGhostOfRow(h, h.leaderboard[0], 0) === -2) && (run(52, lb('a', 'b'), g69(2), lb('a', 'b')), ctx.lmGhostOfRow(h, { nick: 'b', id: 0 }, 0) === 1 && ctx.lmGhostOfRow(h, { nick: 'z', id: 0 }, 0) === -1));
}
console.log(failed ? failed + ' check(s) failed' : 'all packet checks passed');
process.exit(failed ? 1 : 0);
