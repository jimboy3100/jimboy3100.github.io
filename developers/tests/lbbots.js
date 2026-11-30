/* Settings > HUD "Leaderboard: collapse repeated (bot) names" (lbHideBots, off by default), with the
 * real handleLeaderboard of ogario/ogario.v4.js in a vm: a nick seen 3+ times is listed once as
 * "name x N"; own, teammate and friend rows and names seen twice are never collapsed.
 * Multibox own rows: marked from each unit's own leaderboard (several units), never from a
 * profile nick; own rows past the shown limit listed in rank order.
 * node developers/tests/lbbots.js */
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = require('./lib/source-paths');
const fs = require('fs'), vm = require('vm'), path = require('path');
const src = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
let fail = 0;
const check = (n, c, info) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (info ? '  (' + info + ')' : '')); if (!c) fail++; };

/* from a marker to the brace that closes its first block (skips strings and comments) */
function block(from) {
    const a = src.indexOf(from);
    if (a < 0) throw new Error('not found in ogario.v4.js: ' + from);
    let i = src.indexOf('{', a), depth = 0;
    for (; i < src.length; i++) {
        const ch = src[i], nx = src[i + 1];
        if (ch === '/' && nx === '/') { i = src.indexOf('\n', i); continue; }
        if (ch === '/' && nx === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
        if (ch === '"' || ch === "'" || ch === '`') { for (i++; src[i] !== ch; i++) if (src[i] === '\\') i++; continue; }
        if (ch === '{') depth++;
        else if (ch === '}' && --depth === 0) return src.slice(a, i + 1);
    }
    throw new Error('unclosed block: ' + from);
}

let shown = null;
const g = {
    console, Math, Object, Set, Array, String, performance: { now: () => 0 }, Date,
    application: { top5: [], checkSkinURL: (u) => u, escapeHTML: (t) => String(t), displayLeaderboard(t) { shown = t; throw new Error('shown'); } },
    lmTeamSkinMap: () => ({}), ogarcopythelb: { clanTag: '' }, profiles: [], LM: { multiBoxPlayerExists: false },
    defaultmapsettings: { leaderboardlimit: 10, lbHideBots: false, showLbData: false }
};
g.window = g;
/* LB-R18: fake timers (the expiry timer of the ghost list); a test runs the due ones itself */
const timers = new Map();
let timerId = 0;
g.setTimeout = (fn, ms) => { timers.set(++timerId, { fn, ms }); return timerId; };
g.clearTimeout = (id) => { timers.delete(id); };
g.window.LMEvents = { _has: () => false };
g.legendmod = { gameMode: ':ffa' };
vm.createContext(g);
/* Load ghost identity functions into the vm BEFORE compiling the leaderboard
 * methods, because _lmBuildLbGhostData calls lmGhostListExpired / lmGhostAtRow
 * and _lmRefreshPredictedGhosts calls lmGhostRowOf / lmGhostName at runtime. */
vm.runInContext(src.slice(src.indexOf('var LM_GHOST_LIST_MAX_AGE'), src.indexOf('/* A ghost is hidden by live cells only')), g);
const lb = vm.runInContext('({' + block('        handleLeaderboard() {') + ',' + block('        _lmBuildLbGhostData(') + ',' + block('        _lmRefreshPredictedGhosts(') + ',' + block('        _lmRefreshLbGhostData(') + ',' + block('        _lmLbGhostExpiryArm(') + ',' + block('        _lmLbGhostExpiryFire(') + '})', g);

function run(on) {
    g.defaultmapsettings.lbHideBots = on;
    const o = Object.assign(Object.create(lb), {
        leaderboard: [{ nick: 'bot' }, { nick: 'Ann' }, { nick: 'bot' }, { nick: 'Tom', id: 'isPlayer' }, { nick: 'bot' }, { nick: 'Two' }, { nick: 'Two' }],
        ghostCells: [], playerPosition: 4
    });
    shown = null;
    try { o.handleLeaderboard(); } catch (e) { if (e.message !== 'shown') throw e; }
    return shown || '';
}
const off = run(false), on = run(true);
const rows = (t) => (t.match(/<bdi>[^<]*<\/bdi>/g) || []).length;
check('off: every row listed as before', rows(off) === 7 && off.indexOf('×') === -1, off);
check('on: a nick seen 3 times is listed once with its count, at its first rank', rows(on) === 5 && on.indexOf('1. <bdi>bot</bdi> <span class="top5-mass-color">×3</span>') !== -1 && on.indexOf('3. <bdi>bot') === -1, on);
check('on: the own row and a name seen twice stay', on.indexOf('<span class="me">4. <bdi>Tom</bdi>') !== -1 && on.indexOf('6. <bdi>Two') !== -1 && on.indexOf('7. <bdi>Two') !== -1);

/* multibox: the rows of our units are marked from each unit's own leaderboard (its server marks
 * that connection's own row), never from a profile nick; several units can be marked */
{
    const cam = src.slice(src.indexOf('var LM_MB_CAMERA_NEAR = '), src.indexOf('/* OgVer set above', src.indexOf('var LM_MB_CAMERA_NEAR = ')));
    vm.runInContext(block('function lmMbAlive(p) {') + '\n' + cam + '\nvar spects = [];', g);
    const own = (n, me) => Array.from({ length: n }, (_, i) => (i === me[0] ? { nick: me[1], id: 'isPlayer' } : { nick: 'x' + i, id: 0 }));
    const unit = (number, lb, o) => Object.assign({ number, player: true, active: true, leaderboard: lb }, o || {});
    const main = () => [{ nick: 'Ann' }, { nick: 'Bob' }, { nick: 'Tom', id: 'isPlayer' }, { nick: 'Joe' }, { nick: 'Cat' }, { nick: 'Dan' }, { nick: 'Eve' }, { nick: 'P2' }];
    const show = (limit, lbRows) => {
        g.defaultmapsettings.lbHideBots = false; g.defaultmapsettings.leaderboardlimit = limit;
        const o = Object.assign(Object.create(lb), { leaderboard: lbRows || main(), ghostCells: [], playerPosition: 3, playerNick: 'Tom' });
        shown = null;
        try { o.handleLeaderboard(); } catch (e) { if (e.message !== 'shown') throw e; }
        return { text: shown || '', o };
    };
    g.LM.multiBoxPlayerExists = true;
    g.window.legendmod = { play: true };
    /* P2's profile nick 'P2' is on the board but nothing says it is ours */
    g.profiles = [{ nick: 'Tom' }, { nick: 'P2' }]; g.application.selectedProfile = 0; g.application.selectedOldProfile = 1;
    g.spects.push(
        unit(5, own(8, [4, 'Cat'])),                       /* row 5: ours (its own board marks it) */
        unit(2, own(8, [1, 'Bob'])),                       /* row 2: ours */
        unit(9, own(8, [3, 'Zed'])),                       /* a packet apart: row 4 shows another nick, not marked */
        unit(7, own(8, [5, 'Dan']), { active: false }),    /* dead: its last board is not evidence */
        unit(3, own(8, [6, 'Eve']), { player: false })     /* a Full Map spectator is no player of ours */
    );
    const r = show(10);
    const me = (r.text.match(/<span class="me">\d+\. <bdi>[^<]*<\/bdi>/g) || []).map((t) => t.replace(/<[^>]+>/g, ''));
    check('multibox: the main row and the rows each unit\'s own board marks are "me" (two units)', me.join('|') === '2. Bob|3. Tom|5. Cat', me.join('|'));
    check('multibox: a row with player 2\'s profile nick and no evidence is not marked', r.text.indexOf('<span class="me">8. <bdi>P2') === -1);
    check('multibox: a dead unit, a spectator and a rank showing another nick are not marked', r.text.indexOf('"me">4.') === -1 && r.text.indexOf('"me">6.') === -1 && r.text.indexOf('"me">7.') === -1);
    check('multibox: playerPositionMulti = the first unit row (0-based)', r.o.playerPositionMulti === 1, r.o.playerPositionMulti);
    /* only 1 row shown: every own row past it is listed below, in rank order */
    const cut1 = show(1);
    const tail = (cut1.text.match(/<span class="me">\d+\. <bdi>[^<]*<\/bdi>/g) || []).map((t) => t.replace(/<[^>]+>/g, ''));
    check('multibox: own rows past the shown limit are listed once each, in rank order', tail.join('|') === '2. Bob|3. Tom|5. Cat', tail.join('|'));
    g.spects.length = 0;
    const none = show(10);
    check('multibox, no unit board marks a row: only the main row', (none.text.match(/class="me"/g) || []).length === 1 && none.o.playerPositionMulti === null);
    g.LM.multiBoxPlayerExists = false;
}

/* REVISED 2026-11-30 (LB-R01..R08): the mass and sector beside a row (showLbData) and the
 * teamboard's copy of the list (predictedGhostCells) are a ghost's only when the list's own rows
 * say it is that row's player (lmGhostIsRow), never the list's ghost of that rank after the board
 * moved. Uses the production lmGhostRowsList / lmGhostRowsBoard to build state (LB-R05). */
{
    /* Ghost identity functions already loaded above (before the lb object). */
    /* Alias production helpers from the vm context into the outer scope so the
     * ann() helper and inline test blocks can call them directly. */
    const lmGhostRowsList = g.lmGhostRowsList;
    const lmGhostRowsBoard = g.lmGhostRowsBoard;
    const lmGhostListExpired = g.lmGhostListExpired;
    let data = null, team = null; /* team: the name column (teamText) of the last displayLeaderboard */
    g.application.displayLeaderboard = (t, d) => { team = t; data = d; };
    g.application.shortMassFormat = (m) => String(m);
    g.application.calculateMapSector = (x) => 'S' + x;
    g.predictedGhostCells = [];
    const R = (n) => ({ nick: n, id: 0 });
    const gh = () => [{ x: 1, y: 0, rawX: 1, mass: 900 }, { x: 2, y: 0, rawX: 2, mass: 800 }, { x: 3, y: 0, rawX: 3, mass: 700 }];
    /* LB-R05: the helper uses production lmGhostRowsList / lmGhostRowsBoard to construct
     * state instead of manufacturing _lmGhostRowsBad. */
    const ann = (rows, next, cur, seqList, seqNow) => {
        g.defaultmapsettings.showLbData = true; g.defaultmapsettings.leaderboardlimit = 10; g.defaultmapsettings.lbHideBots = false;
        var _ghosts = gh();
        var _seq = seqNow || 0;
        const o = Object.assign(Object.create(lb), { leaderboard: rows, ghostCells: _ghosts,
            playerPosition: 0, playerNick: 'me', _connectSeq: _seq,
            ghostCellsTime: Date.now() /* LB-R02: fresh by default */ });
        /* LB-R05: use production helpers to build ghost row state */
        /* First, simulate the leaderboard that was current when the ghost list arrived */
        o.leaderboard = rows;
        o._lmLbConn = (seqList || 0); /* as lmGhostRowsBoard would set */
        lmGhostRowsList(o); /* sets _lmGhostRows, _lmGhostRowsNext, _lmGhostRowsBad, _lmGhostRowsSeq */
        if (seqList !== undefined && seqList !== seqNow) {
            /* the ghost list belongs to a different connection: override _lmGhostRowsSeq */
            o._lmGhostRowsSeq = seqList;
        }
        /* Simulate a subsequent board arriving (closes the bracket) */
        if (next) { o.leaderboard = next; lmGhostRowsBoard(o); }
        /* The current board (what handleLeaderboard sees) */
        o.leaderboard = cur || next || rows;
        /* LB-R04: the leaderboard connection (set by the actual opcode 53 handler) */
        o._lmLbConn = _seq;
        g.legendmod = Object.assign(o, { gameMode: ':ffa', mapOffsetX: 0, mapOffsetY: 0, _lmFullMapCrowdCheck() { } });
        data = null;
        o.handleLeaderboard();
        /* the mass of each line ('' a blank line, '~NNN' an approximate line) */
        return (data.match(/<span class="lb-data"[^>]*>(?:&nbsp;|.*?<\/span><\/span>)/g) || []).map((s) => { var m = s.match(/\[(~?\d+)\]/); return m ? m[1] : ''; }).join(',');
    };
    const abc = [R('a'), R('b'), R('c')];
    check('lb data: no board since the list: each row its ghost\'s mass and sector', ann(abc) === '900,800,700', ann(abc));
    check('lb data: the next board shows the same order: kept', ann(abc, [R('a'), R('b'), R('c')]) === '900,800,700');
    const sw = ann(abc, [R('b'), R('a'), R('c')]);
    check('lb data: the next board swaps a and b: rows 1 and 2 approximate (rank-ordered ghost data, identity unconfirmed), row 3 kept', sw === '~900,~800,700', sw);
    check('lb data: an approximate line has no click (targetingLead), a confirmed line does', (data.match(/onclick/g) || []).length === 1 && data.indexOf('targetingLead(2)') > 0 && data.indexOf('opacity:0.75') > 0);
    const later = ann(abc, [R('a'), R('b'), R('c')], [R('b'), R('a'), R('c')]);
    /* LB-R09: the list's ghosts are a, b, c (the two boards around it agree); the later board only
     * moved their rows, so each row gets its own ghost by its unique nick (was '~900,~800,700': a's
     * mass shown, approximate, on b's row) */
    check('lb data: bracketed list, a later board swaps a and b: the list\'s ghost 0 (a) is not shown on b\'s row; each row its own ghost (LB-R09)', later === '800,900,700', later);
    check('lb data: the list of an older connection: no row gets a mass', ann(abc, null, null, 3, 4) === ',,', ann(abc, null, null, 3, 4));
    /* LB-R03: ghost list longer than the rows snapshot (3 ghosts, 2 rows): lmGhostRowLevel
     * returns 0 for n > a.length, and approximate fallback is blocked for the same reason.
     * LB-R06: data column has one entry per visible board row (2 rows → 2 blank entries). */
    check('lb data: a list longer than the board: ghost count mismatch, all blank', ann([R('a'), R('b')]) === ',', ann([R('a'), R('b')]));
    /* LB-R06: 4 board rows with only 2 ghosts: should produce 4 data positions (2 filled, 2 blank) */
    {
        g.defaultmapsettings.showLbData = true; g.defaultmapsettings.leaderboardlimit = 10; g.defaultmapsettings.lbHideBots = false;
        var _gh2 = [{ x: 1, y: 0, rawX: 1, mass: 500 }, { x: 2, y: 0, rawX: 2, mass: 400 }];
        var _r4 = [R('a'), R('b'), R('c'), R('d')];
        var o6 = Object.assign(Object.create(lb), { leaderboard: _r4, ghostCells: _gh2,
            playerPosition: 0, playerNick: 'me', _connectSeq: 0, ghostCellsTime: Date.now() });
        o6._lmLbConn = 0;
        lmGhostRowsList(o6);
        g.legendmod = Object.assign(o6, { gameMode: ':ffa', mapOffsetX: 0, mapOffsetY: 0, _lmFullMapCrowdCheck() { } });
        data = null;
        o6.handleLeaderboard();
        var r6 = (data.match(/<span class="lb-data"[^>]*>(?:&nbsp;|.*?<\/span><\/span>)/g) || []).length;
        check('lb data: 4 board rows, 2 ghosts: 4 data positions', r6 === 4, r6);
    }
    /* LB-R02: expired ghost data should produce blank output */
    {
        g.defaultmapsettings.showLbData = true; g.defaultmapsettings.leaderboardlimit = 10; g.defaultmapsettings.lbHideBots = false;
        var _ghExp = gh();
        var oExp = Object.assign(Object.create(lb), { leaderboard: abc, ghostCells: _ghExp,
            playerPosition: 0, playerNick: 'me', _connectSeq: 0,
            ghostCellsTime: Date.now() - 10000 /* 10 seconds old: well past LM_GHOST_LIST_MAX_AGE */ });
        oExp._lmLbConn = 0;
        lmGhostRowsList(oExp);
        g.legendmod = Object.assign(oExp, { gameMode: ':ffa', mapOffsetX: 0, mapOffsetY: 0, _lmFullMapCrowdCheck() { } });
        data = null;
        oExp.handleLeaderboard();
        check('lb data: expired ghost list (10s old): no data shown', !data || data.indexOf('[') === -1, data);
    }
    /* LB-R07: NaN coordinates should produce a blank row */
    {
        g.defaultmapsettings.showLbData = true; g.defaultmapsettings.leaderboardlimit = 10; g.defaultmapsettings.lbHideBots = false;
        var _ghNaN = [{ x: NaN, y: 0, rawX: 1, mass: 900 }, { x: 2, y: 0, rawX: 2, mass: 800 }];
        var oNaN = Object.assign(Object.create(lb), { leaderboard: [R('a'), R('b')], ghostCells: _ghNaN,
            playerPosition: 0, playerNick: 'me', _connectSeq: 0, ghostCellsTime: Date.now() });
        oNaN._lmLbConn = 0;
        lmGhostRowsList(oNaN);
        g.legendmod = Object.assign(oNaN, { gameMode: ':ffa', mapOffsetX: 0, mapOffsetY: 0, _lmFullMapCrowdCheck() { } });
        data = null;
        oNaN.handleLeaderboard();
        var rNaN = (data.match(/<span class="lb-data"[^>]*>(?:&nbsp;|.*?<\/span><\/span>)/g) || []).map((s) => { var m = s.match(/\[(~?\d+)\]/); return m ? m[1] : ''; }).join(',');
        check('lb data: NaN x coordinate: row 1 blank, row 2 valid', rNaN === ',800', rNaN);
    }
    /* the teamboard's copies of the list name a ghost only as the list's rows do */
    ann(abc, [R('b'), R('a'), R('c')]);
    const pg = g.predictedGhostCells.map((p) => p.nick === undefined ? '-' : p.nick).join(',');
    check('predicted ghosts: the next board swaps a and b: ghosts 1 and 2 unnamed (not b and a, approximate display does not affect teamboard), ghost 3 c', pg === '-,-,c', pg);
    ann(abc);
    check('predicted ghosts: no board since the list: a, b, c', g.predictedGhostCells.map((p) => p.nick).join(',') === 'a,b,c');
    /* LB-R11: expired ghost observations should clear predictedGhostCells */
    {
        g.defaultmapsettings.showLbData = true; g.defaultmapsettings.leaderboardlimit = 10; g.defaultmapsettings.lbHideBots = false;
        var _ghPgExp = gh();
        var oPgExp = Object.assign(Object.create(lb), { leaderboard: abc, ghostCells: _ghPgExp,
            playerPosition: 0, playerNick: 'me', _connectSeq: 0,
            ghostCellsTime: Date.now() - 10000 /* 10s old: expired */ });
        oPgExp._lmLbConn = 0;
        lmGhostRowsList(oPgExp);
        g.legendmod = Object.assign(oPgExp, { gameMode: ':ffa', mapOffsetX: 0, mapOffsetY: 0, _lmFullMapCrowdCheck() { } });
        g.predictedGhostCells = [{ nick: 'stale' }]; /* non-empty before */
        oPgExp.handleLeaderboard();
        check('predicted ghosts: expired ghost list clears predictedGhostCells', g.predictedGhostCells.length === 0, g.predictedGhostCells.length);
    }
    /* LB-R10: truncated leaderboard snapshot blocks approximate fallback */
    {
        g.defaultmapsettings.showLbData = true; g.defaultmapsettings.leaderboardlimit = 10; g.defaultmapsettings.lbHideBots = false;
        var _ghTrunc = gh();
        var _rTrunc = [R('a'), R('b'), R('c')];
        var oTrunc = Object.assign(Object.create(lb), { leaderboard: _rTrunc, ghostCells: _ghTrunc,
            playerPosition: 0, playerNick: 'me', _connectSeq: 0, ghostCellsTime: Date.now() });
        oTrunc._lmLbConn = 0;
        lmGhostRowsList(oTrunc);
        /* Simulate a truncated board arriving (lmGhostRowsBoardCut sets _lmGhostRowsBad) */
        g.lmGhostRowsBoardCut(oTrunc);
        /* Then a normal board with same order */
        oTrunc.leaderboard = _rTrunc;
        lmGhostRowsBoard(oTrunc);
        g.legendmod = Object.assign(oTrunc, { gameMode: ':ffa', mapOffsetX: 0, mapOffsetY: 0, _lmFullMapCrowdCheck() { } });
        data = null;
        oTrunc.handleLeaderboard();
        var rTrunc = (data.match(/<span class="lb-data"[^>]*>(?:&nbsp;|.*?<\/span><\/span>)/g) || []).map((s) => { var m = s.match(/\[(~?\d+)\]/); return m ? m[1] : ''; }).join(',');
        /* the reviewer's failing output was '~900,~800,...': no row may show an approximate value */
        check('lb data: truncated snapshot (_lmGhostRowsBad): no approximate (~) value', rTrunc.indexOf('~') === -1, rTrunc);
        check('lb data: truncated snapshot (_lmGhostRowsBad): one blank entry per row (identity unknown)', rTrunc === ',,', rTrunc);
    }
    /* LB-R14: test _lmRefreshLbGhostData() directly (opcode 69 path) */
    {
        g.defaultmapsettings.showLbData = true; g.defaultmapsettings.leaderboardlimit = 10; g.defaultmapsettings.lbHideBots = false;
        var _ghRefr = gh();
        var _rRefr = [R('a'), R('b'), R('c')];
        var oRefr = Object.assign(Object.create(lb), { leaderboard: _rRefr, ghostCells: _ghRefr,
            playerPosition: 0, playerNick: 'me', _connectSeq: 0, ghostCellsTime: Date.now() });
        oRefr._lmLbConn = 0;
        lmGhostRowsList(oRefr);
        g.legendmod = Object.assign(oRefr, { gameMode: ':ffa', mapOffsetX: 0, mapOffsetY: 0, _lmFullMapCrowdCheck() { } });
        /* First call handleLeaderboard to establish _lmLbHidden and _lmLbExtra */
        data = null;
        oRefr.handleLeaderboard();
        var dataAfterLb = data;
        /* Now simulate a new ghost list arriving (opcode 69) and call _lmRefreshLbGhostData */
        var refreshData = null;
        var _prevDLD = g.application.displayLeaderboardData;
        g.application.displayLeaderboardData = (d) => { refreshData = d; };
        g.predictedGhostCells = [];
        oRefr._lmRefreshLbGhostData();
        check('lb data: _lmRefreshLbGhostData produces same output as handleLeaderboard', refreshData === dataAfterLb, refreshData);
        check('lb data: _lmRefreshLbGhostData also refreshes predictedGhostCells', g.predictedGhostCells.length === 3, g.predictedGhostCells.length);
        /* Restore the displayLeaderboardData this block replaced (it was overwritten, not displayLeaderboard) */
        if (_prevDLD === undefined) delete g.application.displayLeaderboardData;
        else g.application.displayLeaderboardData = _prevDLD;
    }
    /* LB-R10/R12/R13 targeted alignment checks (real handleLeaderboard / _lmBuildLbGhostData /
     * _lmRefreshLbGhostData). Each name-column row (teamText: "N. <bdi>") must have exactly one
     * data entry, in the same order, and a shown entry must be the ghost of that row's rank:
     * ghost i has mass 1000 - 100 * i and x = i + 1, so its sector is S(rank). */
    {
        const G = (n) => Array.from({ length: n }, (_, i) => ({ x: i + 1, y: 0, rawX: i + 1, mass: 1000 - 100 * i }));
        const mk = (rows, ghosts, o2) => {
            const o = Object.assign(Object.create(lb), { leaderboard: rows, ghostCells: ghosts,
                playerPosition: 0, playerNick: 'me', _connectSeq: 0, ghostCellsTime: Date.now() }, o2 || {});
            o._lmLbConn = 0;
            lmGhostRowsList(o);
            g.legendmod = Object.assign(o, { gameMode: ':ffa', mapOffsetX: 0, mapOffsetY: 0, _lmFullMapCrowdCheck() { } });
            return o;
        };
        const runLb = (o) => { data = null; team = null; o.handleLeaderboard(); return { team: team || '', data: data || '' }; };
        const runRefr = (o) => {
            let d = null; const prev = g.application.displayLeaderboardData;
            g.application.displayLeaderboardData = (x) => { d = x; };
            o._lmRefreshLbGhostData();
            if (prev === undefined) delete g.application.displayLeaderboardData; else g.application.displayLeaderboardData = prev;
            return d || '';
        };
        /* the ranks of the name column, the entries of the data column ('mass/sector', '' blank, '~' approximate) */
        const ranks = (t) => (t.match(/\d+\. <bdi>/g) || []).map((s) => parseInt(s, 10));
        const cells = (d) => (d.match(/<span class="lb-data"[^>]*>(?:&nbsp;|.*?<\/span><\/span>)/g) || []).map((s) => {
            const m = s.match(/\[(~?\d+)\]<\/span><span class="hud-main-color">\[([^\]]*)\]/); return m ? m[1] + '/' + m[2] : '';
        });
        const want = (rk, gs) => rk.map((r) => (gs[r - 1] ? gs[r - 1].mass + '/S' + gs[r - 1].x : '')).join(',');
        const set = (limit, hide) => { g.defaultmapsettings.showLbData = true; g.defaultmapsettings.leaderboardlimit = limit; g.defaultmapsettings.lbHideBots = hide; };

        /* 1. own player shares a repeated bot nickname (lbHideBots on and off) */
        const layouts = [
            { name: 'own 3rd', rows: () => [R('bot'), R('Ann'), { nick: 'bot', id: 'isPlayer' }, R('bot'), R('Two')], pos: 3 },
            { name: 'own 1st', rows: () => [{ nick: 'bot', id: 'isPlayer' }, R('bot'), R('Ann'), R('bot'), R('bot')], pos: 1 }
        ];
        for (const L of layouts) for (const hide of [false, true]) {
            set(10, hide);
            const gs = G(5), o = mk(L.rows(), gs, { playerPosition: L.pos, playerNick: 'bot' });
            const r = runLb(o), rk = ranks(r.team), c = cells(r.data);
            const tag = 'lb data: own player named like a bot (' + L.name + ', lbHideBots ' + (hide ? 'on' : 'off') + ')';
            check(tag + ': one data entry per name row', c.length === rk.length && c.length === (hide ? (L.pos === 3 ? 4 : 3) : 5), rk.join('|') + ' vs ' + c.length);
            check(tag + ': each entry is its row\'s ghost (aligned)', c.join(',') === want(rk, gs), c.join(',') + ' vs ' + want(rk, gs));
            const d69 = runRefr(o);
            check(tag + ': opcode 69 refresh: same count and values as handleLeaderboard', d69 === r.data && cells(d69).join(',') === c.join(','), cells(d69).join(','));
        }

        /* 2b. a subsequent board shorter than the ghost list (_lmGhostRowsNext shorter): no ~ values */
        const sh1 = ann(abc, [R('b'), R('a')]);
        check('lb data: next board shorter than the ghost list (swapped): no approximate (~) value', sh1.indexOf('~') === -1 && sh1.split(',').length === 2, sh1);
        const sh2 = ann(abc, [R('b'), R('a')], [R('b'), R('a'), R('c')]);
        check('lb data: next board shorter than the ghost list, current board full: no approximate (~) value', sh2.indexOf('~') === -1 && sh2.split(',').length === 3, sh2);
        /* 2c. truncated snapshot, then a swapped board (the case that showed ~900,~800) */
        {
            set(10, false);
            const o = mk([R('a'), R('b'), R('c')], gh());
            g.lmGhostRowsBoardCut(o);
            o.leaderboard = [R('b'), R('a'), R('c')];
            lmGhostRowsBoard(o);
            const r = runLb(o), c = cells(r.data).join(',');
            check('lb data: truncated snapshot then a swapped board: no approximate (~) value', c.indexOf('~') === -1 && cells(r.data).length === 3, c);
            const c69 = cells(runRefr(o)).join(',');
            check('lb data: truncated snapshot then a swapped board: opcode 69 refresh shows no ~ either', c69.indexOf('~') === -1 && c69 === c, c69);
        }

        /* 3. own player outside the leaderboard limit (limit 2, main player 3rd) */
        {
            set(2, false);
            const gs = G(3), o = mk([R('a'), R('b'), { nick: 'me', id: 'isPlayer' }], gs, { playerPosition: 3 });
            const r = runLb(o), rk = ranks(r.team), c = cells(r.data);
            check('lb data: own player past the limit: 3 name rows, 3 data entries', rk.join('|') === '1|2|3' && c.length === 3, rk.join('|') + ' vs ' + c.join(','));
            check('lb data: own player past the limit: 3rd entry is his ghost\'s mass and sector', c[2] === '800/S3' && c.join(',') === want(rk, gs), c.join(','));
            const c69 = cells(runRefr(o));
            check('lb data: own player past the limit: opcode 69 refresh keeps the 3rd entry', c69.length === 3 && c69.join(',') === c.join(','), c69.join(','));
        }
        /* 3b. a multibox unit's row past the limit too (its own board marks row 4) */
        {
            set(2, false);
            g.LM.multiBoxPlayerExists = true;
            g.spects.length = 0;
            g.spects.push({ number: 5, player: true, active: true, leaderboard: [R('x0'), R('x1'), R('x2'), { nick: 'u', id: 'isPlayer' }, R('x4')] });
            const gs = G(5), o = mk([R('a'), R('b'), { nick: 'me', id: 'isPlayer' }, R('u'), R('e')], gs, { playerPosition: 3 });
            const r = runLb(o), rk = ranks(r.team), c = cells(r.data);
            check('lb data: main player and a multibox unit past the limit: 4 name rows, 4 data entries', rk.join('|') === '1|2|3|4' && c.length === 4, rk.join('|') + ' vs ' + c.join(','));
            check('lb data: main player and a multibox unit past the limit: entries 3 and 4 are their ghosts', c[2] === '800/S3' && c[3] === '700/S4' && c.join(',') === want(rk, gs), c.join(','));
            const c69 = cells(runRefr(o));
            check('lb data: main player and a multibox unit past the limit: opcode 69 refresh identical', c69.join(',') === c.join(','), c69.join(','));
            g.spects.length = 0;
            g.LM.multiBoxPlayerExists = false;
        }

        /* 4. empty ([] / null) and expired ghost lists: exactly one &nbsp; lb-data span per name row
         * (incl. collapsed bots and the extra own row past the limit) */
        const nb = (d) => (d.match(/<span class="lb-data"/g) || []).length;
        const nbsp = (d) => (d.match(/<span class="lb-data">&nbsp;<\/span>/g) || []).length;
        const lists = [
            { name: 'ghostCells []', gc: () => [], t: Date.now() },
            { name: 'ghostCells null', gc: () => null, t: Date.now() },
            { name: 'expired list', gc: () => G(5), t: Date.now() - 10000 }
        ];
        for (const Lg of lists) for (const hide of [false, true]) {
            set(4, hide);
            /* rows: bot, bot, Ann, bot | me (5th, past the limit of 4) */
            const o = mk([R('bot'), R('bot'), R('Ann'), R('bot'), { nick: 'me', id: 'isPlayer' }], Lg.gc(), { playerPosition: 5, ghostCellsTime: Lg.t });
            const r = runLb(o), n = ranks(r.team).length;
            const tag = 'lb data: ' + Lg.name + ' (lbHideBots ' + (hide ? 'on' : 'off') + ')';
            check(tag + ': one lb-data span per name row, all &nbsp;', n === (hide ? 3 : 5) && nb(r.data) === n && nbsp(r.data) === n, n + ' rows, ' + nb(r.data) + ' spans, ' + nbsp(r.data) + ' blank');
            const d69 = runRefr(o);
            check(tag + ': opcode 69 refresh: same placeholders', d69 === r.data, d69);
        }
        set(10, false);
    }
}

/* LB-R16: (1) battle royale drops every name row, so the data column (and its opcode 69 refresh)
 * has none either; (2) the name and data loops stop on the same "row < limit"; (3) "xN" counts only
 * the rows the collapsed line stands for (never the own / friend rows shown beside it) */
{
    let data = null, team = null;
    g.application.displayLeaderboard = (t, d) => { team = t; data = d; };
    g.application.shortMassFormat = (m) => String(m);
    g.application.calculateMapSector = (x) => 'S' + x;
    if (!g.lmT) g.lmT = (k) => k;
    if (g.Languageletter313 === undefined) g.Languageletter313 = 'Players';
    g.predictedGhostCells = [];
    const R = (n) => ({ nick: n, id: 0 });
    const G = (n) => Array.from({ length: n }, (_, i) => ({ x: i + 1, y: 0, rawX: i + 1, mass: 1000 - 100 * i }));
    const mk = (rows, ghosts, o2, mode) => {
        const o = Object.assign(Object.create(lb), { leaderboard: rows, ghostCells: ghosts,
            playerPosition: 0, playerNick: 'me', _connectSeq: 0, ghostCellsTime: Date.now() }, o2 || {});
        o._lmLbConn = 0;
        g.lmGhostRowsList(o);
        g.legendmod = Object.assign(o, { gameMode: mode || ':ffa', battleRoyale: { shrinkTime: 0, players: 7 }, mapOffsetX: 0, mapOffsetY: 0, _lmFullMapCrowdCheck() { } });
        return o;
    };
    const runLb = (o) => { data = null; team = null; o.handleLeaderboard(); return { team: team || '', data: data || '' }; };
    const runRefr = (o) => {
        let d = null; const prev = g.application.displayLeaderboardData;
        g.application.displayLeaderboardData = (x) => { d = x; };
        o._lmRefreshLbGhostData();
        if (prev === undefined) delete g.application.displayLeaderboardData; else g.application.displayLeaderboardData = prev;
        return d === null ? null : d;
    };
    const nameRows = (t) => (t.match(/\d+\. <bdi>/g) || []).length;
    const spans = (d) => (d.match(/<span class="lb-data"/g) || []).length;
    const set = (limit, hide) => { g.defaultmapsettings.showLbData = true; g.defaultmapsettings.leaderboardlimit = limit; g.defaultmapsettings.lbHideBots = hide; };

    /* 1. battle royale: limit 2, own player 3rd (an LB-R12 extra row in other modes) */
    for (const hide of [false, true]) {
        set(2, hide);
        const o = mk([R('a'), R('b'), { nick: 'me', id: 'isPlayer' }], G(3), { playerPosition: 3 }, ':battleroyale');
        const r = runLb(o);
        const tag = 'LB-R16 battle royale (lbHideBots ' + (hide ? 'on' : 'off') + ')';
        check(tag + ': no name rows, no data entries', nameRows(r.team) === 0 && spans(r.data) === 0 && r.team.indexOf('Players: 7') !== -1, nameRows(r.team) + ' rows, ' + spans(r.data) + ' spans');
        const d69 = runRefr(o);
        check(tag + ': opcode 69 refresh: still no data entries', d69 === '' && d69 === r.data, d69);
        /* the same object back in a mode that lists rows: the flag does not stick */
        o.gameMode = ':ffa';
        const r2 = runLb(o), d2 = runRefr(o);
        check(tag + ': then ffa: one data entry per name row, refresh identical', nameRows(r2.team) === 3 && spans(r2.data) === 3 && d2 === r2.data, nameRows(r2.team) + ' rows, ' + spans(r2.data) + ' / ' + spans(d2 || '') + ' spans');
    }

    /* 2. a non-integer limit (2.5): name loop and data loop stop on the same row */
    {
        set(2.5, false);
        const o = mk([R('a'), R('b'), R('c'), R('d'), R('e')], G(5));
        const r = runLb(o);
        check('LB-R16 limit 2.5: name rows and data entries stop on the same row (3 each)', nameRows(r.team) === 3 && spans(r.data) === 3, nameRows(r.team) + ' rows, ' + spans(r.data) + ' spans');
        check('LB-R16 limit 2.5: opcode 69 refresh identical', runRefr(o) === r.data);
        set(3, false);
        const r3 = runLb(mk([R('a'), R('b'), R('c'), R('d'), R('e')], G(5)));
        check('LB-R16 integer limit 3: 3 name rows, 3 data entries (unchanged)', nameRows(r3.team) === 3 && spans(r3.data) === 3);
    }

    /* 2b. the own row is an extra row exactly when it is not visible (0-based row >= limit):
     * a fractional limit that shows the own row never lists it a second time */
    {
        const board = (n, me) => Array.from({ length: n }, (_, i) => (i === me - 1 ? { nick: 'me', id: 'isPlayer' } : R('p' + i)));
        const ghosts = (n) => Array.from({ length: n }, (_, i) => ({ x: i + 1, y: 0, rawX: i + 1, mass: 3000 - 100 * i }));
        const ownRows = (t, pos) => (t.match(new RegExp('>' + pos + '\\. <bdi>me<', 'g')) || []).length;
        const ids = (d, row) => (d.match(new RegExp('id= "leaderboardtargeting' + row + '"', 'g')) || []).length;
        const tag = (limit, pos) => 'LB-R16 limit ' + limit + ', own at ' + pos;
        for (const [limit, pos, rowsN, extra] of [[12.5, 13, 13, false], [12, 13, 13, true], [12, 12, 12, false]]) {
            set(limit, false);
            const o = mk(board(14, pos), ghosts(14), { playerPosition: pos });
            const r = runLb(o);
            check(tag(limit, pos) + ': own row listed once in names and data (' + rowsN + ' rows, ' + rowsN + ' entries)', ownRows(r.team, pos) === 1 && nameRows(r.team) === rowsN && spans(r.data) === rowsN && ids(r.data, pos - 1) === 1, ownRows(r.team, pos) + ' own, ' + nameRows(r.team) + ' rows, ' + spans(r.data) + ' spans, ' + ids(r.data, pos - 1) + ' ids');
            const ex = o._lmLbExtra;
            check(tag(limit, pos) + (extra ? ': listed as the extra row' : ': a visible row, no extra row'), extra ? (ex && ex.length === 1 && ex[0] === pos - 1) : ex === null, JSON.stringify(ex));
            check(tag(limit, pos) + ': opcode 69 refresh identical', runRefr(o) === r.data);
        }
    }

    /* 3. "xN" excludes the never-collapsed rows of that nick */
    {
        set(10, true);
        const r = runLb(mk([{ nick: 'bot', id: 'isPlayer' }, R('bot'), R('Ann'), R('bot'), R('bot')], G(5), { playerPosition: 1, playerNick: 'bot' }));
        check('LB-R16 own row named like the bots: own row shown, collapsed line counts the other 3', r.team.indexOf('<span class="me">1. <bdi>bot</bdi></span>') !== -1 && r.team.indexOf('2. <bdi>bot</bdi> <span class="top5-mass-color">×3</span>') !== -1 && nameRows(r.team) === 3, r.team);
        const rf = runLb(mk([R('bot'), { nick: 'bot', id: 0, isFriend: true }, R('bot'), R('bot')], G(4)));
        check('LB-R16 a friend named like the bots: collapsed line counts the 3 others, friend row kept', rf.team.indexOf('1. <bdi>bot</bdi> <span class="top5-mass-color">×3</span>') !== -1 && rf.team.indexOf('<span class="teammate">2. <bdi>bot') !== -1 && nameRows(rf.team) === 2 && spans(rf.data) === 2, rf.team);
        const r1 = runLb(mk([{ nick: 'bot', id: 'isPlayer' }, { nick: 'bot', id: 0, isFriend: true }, R('bot')], G(3), { playerPosition: 1, playerNick: 'bot' }));
        check('LB-R16 only one collapsible row: listed plainly (no "×1"), all 3 rows kept', r1.team.indexOf('×') === -1 && nameRows(r1.team) === 3 && spans(r1.data) === 3, r1.team);
    }
    set(10, false);
}

/* LB-R09: a ghost whose identity the list's own rows give (lmGhostRowLevel 1 / 2) keeps it when a
 * later board moves the ranks: the current board's row of its nick gets it (lmGhostAtRow), only
 * while that nick is on one row of the list's board and one row of the current board, the list is
 * no longer than the current board and of this connection. A ghost that is one of two players (the
 * next board reordered across the list: 3) is never named by a nick (the list may hold either order). */
{
    let data = null;
    g.application.displayLeaderboard = (_t, d) => { data = d; };
    g.application.shortMassFormat = (m) => String(m);
    g.application.calculateMapSector = (x) => 'S' + x;
    g.predictedGhostCells = [];
    const R = (n, id) => ({ nick: n, id: id || 0 });
    const G = (n) => Array.from({ length: n }, (_, i) => ({ x: i + 1, y: 0, rawX: i + 1, mass: 1000 - 100 * i }));
    /* the list (one ghost per row of `rows`) comes with the board `rows`; then each step in order: a
     * whole board (array), 'cut' (a truncated board: the previous one kept), a number (a new
     * connection of that seq) */
    const mk = (rows, steps, o2) => {
        g.defaultmapsettings.showLbData = true; g.defaultmapsettings.leaderboardlimit = 10; g.defaultmapsettings.lbHideBots = false;
        const o = Object.assign(Object.create(lb), { leaderboard: rows, ghostCells: G(rows.length),
            playerPosition: 0, playerNick: 'me', _connectSeq: 0, ghostCellsTime: Date.now() }, o2 || {});
        o._lmLbConn = o._connectSeq;
        g.lmGhostRowsList(o);
        for (const st of steps) {
            if (st === 'cut') g.lmGhostRowsBoardCut(o);
            else if (typeof st === 'number') o._connectSeq = st;
            else { o.leaderboard = st; g.lmGhostRowsBoard(o); }
        }
        g.legendmod = Object.assign(o, { gameMode: ':ffa', mapOffsetX: 0, mapOffsetY: 0, _lmFullMapCrowdCheck() { } });
        return o;
    };
    const runLb = (o) => { data = null; o.handleLeaderboard(); return data || ''; };
    const runRefr = (o) => {
        let d = null; const prev = g.application.displayLeaderboardData;
        g.application.displayLeaderboardData = (x) => { d = x; };
        o._lmRefreshLbGhostData();
        if (prev === undefined) delete g.application.displayLeaderboardData; else g.application.displayLeaderboardData = prev;
        return d || '';
    };
    /* the data column: 'mass/sector' per entry ('~' approximate, '' blank) */
    const cells = (d) => (d.match(/<span class="lb-data"[^>]*>(?:&nbsp;|.*?<\/span><\/span>)/g) || []).map((s) => {
        const m = s.match(/\[(~?\d+)\]<\/span><span class="hud-main-color">\[([^\]]*)\]/); return m ? m[1] + '/' + m[2] : '';
    });
    const exact = (c) => c !== '' && c[0] !== '~';
    const at = (o, n) => Array.from({ length: n }, (_, k) => g.lmGhostAtRow(o, k)).join(',');
    const pgNicks = () => g.predictedGhostCells.map((p) => (p.nick === undefined ? '-' : p.nick)).join(',');
    const pgSec = () => g.predictedGhostCells.map((p) => p.nick + '@' + p.x).join(',');

    /* (a) two unique nicks swapped by a later board (the list bracketed: a b c, a b c) */
    {
        const o = mk([R('a'), R('b'), R('c')], [[R('a'), R('b'), R('c')], [R('b'), R('a'), R('c')]]);
        const c = cells(runLb(o)).join(',');
        check('LB-R09 (a) later board swaps unique a and b: each row its own ghost\'s mass and sector', c === '900/S2,1000/S1,800/S3', c);
        check('LB-R09 (a) ... every line clicks its row (lmGhostAtRow: row 1 ghost 1, row 2 ghost 0)', at(o, 3) === '1,0,2' && (data.match(/onclick/g) || []).length === 3 && data.indexOf('opacity:0.75') === -1, at(o, 3));
        const c69 = cells(runRefr(o)).join(',');
        check('LB-R09 (a) ... opcode 69 refresh (_lmRefreshLbGhostData) identical', c69 === c, c69);
        check('LB-R09 (a) ... predictedGhostCells: each ghost its own player and place (a@1, b@2, c@3)', pgSec() === 'a@1,b@2,c@3', pgSec());
        const o4 = mk([R('a'), R('b'), R('c'), R('d')], [[R('a'), R('b'), R('c'), R('d')], [R('c'), R('a'), R('d'), R('b')]]);
        const c4 = cells(runLb(o4)).join(',');
        check('LB-R09 (a) later board rotates four unique nicks: each row its own ghost', c4 === '800/S3,1000/S1,700/S4,900/S2' && cells(runRefr(o4)).join(',') === c4, c4);
        /* the next board reorders across the list (3: ghosts 0 and 1 each a or b), then c moves: only c is found */
        const o3 = mk([R('a'), R('b'), R('c')], [[R('b'), R('a'), R('c')], [R('c'), R('b'), R('a')]]);
        const c3 = cells(runLb(o3));
        check('LB-R09 (a) a ghost of two players (3) is never found by a nick; the bracketed c is (LB-R17: row 1, b, is one of ghost 1\'s two players: approximate; row 2, a, gets no ghost: ghost 2 is c\'s, exact on row 0)', at(o3, 3) === '2,-1,-1' && c3[0] === '800/S3' && c3[1] === '~900/S2' && c3[2] === '', at(o3, 3) + ' ' + c3.join(','));
        check('LB-R09 (a) ... the teamboard names only c', pgNicks() === '-,-,c', pgNicks());
    }
    /* (b) repeated nicks are never bound across ranks */
    {
        const o = mk([R('a'), R('bot'), R('bot'), R('c')], [[R('a'), R('bot'), R('bot'), R('c')], [R('bot'), R('a'), R('c'), R('bot')]]);
        const c = cells(runLb(o));
        check('LB-R09 (b) bots moved: no bot row gets a ghost; unique a and c do (LB-R17: not even approximately: ghosts 0 and 3 are a\'s and c\'s)', at(o, 4) === '-1,0,3,-1' && c[0] === '' && c[3] === '' && c[1] === '1000/S1' && c[2] === '700/S4', at(o, 4) + ' ' + c.join(','));
        check('LB-R09 (b) ... opcode 69 refresh identical', cells(runRefr(o)).join(',') === c.join(','));
        const me = { nick: 'bot', id: 'isPlayer' };
        const om = mk([me, R('bot'), R('x')], [[me, R('bot'), R('x')], [R('bot'), me, R('x')]], { playerPosition: 2, playerNick: 'bot' });
        const cm = cells(runLb(om));
        check('LB-R09 (b) own player named like a bot, ranks swapped: neither row gets a ghost (ids differ, the nick repeats; LB-R17: not even approximately)', at(om, 3) === '-1,-1,2' && cm[0] === '' && cm[1] === '' && cm[2] === '800/S3', at(om, 3) + ' ' + cm.join(','));
        const od = mk([R('a'), R('a'), R('b')], [[R('a'), R('a'), R('b')], [R('b'), R('x'), R('a')]]);
        check('LB-R09 (b) a nick twice in the list\'s board, once now: not bound', at(od, 3) === '2,-1,-1', at(od, 3));
        const on = mk([R('a'), R('b'), R('c')], [[R('a'), R('b'), R('c')], [R('b'), R('a'), R('a')]]);
        check('LB-R09 (b) a nick once in the list\'s board, twice now: not bound', at(on, 3) === '1,-1,-1', at(on, 3));
        const ou = mk([R(''), R('b'), R('c')], [[R(''), R('b'), R('c')], [R('b'), R(''), R('c')]]);
        check('LB-R09 (b) an unnamed row (no nick) is not bound across ranks', at(ou, 3) === '1,-1,2', at(ou, 3));
    }
    /* (c) a truncated board */
    {
        const o = mk([R('a'), R('b'), R('c')], ['cut', [R('b'), R('a'), R('c')]]);
        const c = cells(runLb(o)).join(',');
        check('LB-R09 (c) a board cut short after the list, then swapped: no row gets a ghost', at(o, 3) === '-1,-1,-1' && c === ',,' && cells(runRefr(o)).join(',') === c, at(o, 3) + ' ' + c);
        const os = mk([R('a'), R('b'), R('c')], [[R('a'), R('b'), R('c')], [R('b'), R('a')]]);
        const cs = cells(runLb(os));
        check('LB-R09 (c) the current board shorter than the list: not bound across ranks (LB-R17: no ~ either)', at(os, 2) === '-1,-1' && cs.join(',') === ',', at(os, 2) + ' ' + cs.join(','));
    }
    /* (d) another connection */
    {
        const o = mk([R('a'), R('b'), R('c')], [[R('a'), R('b'), R('c')], 1, [R('b'), R('a'), R('c')]]);
        const c = cells(runLb(o)).join(',');
        check('LB-R09 (d) the list of the previous connection, a new connection\'s board swapped: no row gets a ghost', at(o, 3) === '-1,-1,-1' && c === ',,' && cells(runRefr(o)).join(',') === c, at(o, 3) + ' ' + c);
        check('LB-R09 (d) ... the teamboard names nobody', pgNicks() === '-,-,-', pgNicks());
    }
    g.defaultmapsettings.leaderboardlimit = 10;
}

/* LB-R17: one reading of a row's observation (lmGhostObsAtRow: identity from lmGhostAtRow, mass
 * null when not known and never 0 taken for "not known", place null when not finite, a status) for
 * both data-column loops (visible rows, own rows past the limit) and the opcode-69 refresh. "~" (an
 * approximate, unclickable value) only where the list's own evidence narrows ghost k to two players
 * and row k is one of them (lmGhostRowLevel 3); never by the rank alone, never for a ghost known as
 * another row's player (no ghost twice in the column). */
{
    let data = null;
    g.application.displayLeaderboard = (_t, d) => { data = d; };
    g.application.shortMassFormat = (m) => String(m);
    g.application.calculateMapSector = (x) => 'S' + x;
    g.predictedGhostCells = [];
    const RES = g.LM_OBS_RESOLVED, AMB = g.LM_OBS_AMBIGUOUS, UNA = g.LM_OBS_UNAVAILABLE, NEAR = g.LM_OBS_NEAR;
    check('LB-R17 status constants: four distinct numbers', [RES, AMB, UNA, NEAR].every((v) => typeof v === 'number') && new Set([RES, AMB, UNA, NEAR]).size === 4 && g.lmGhostObsAtRow === g.window.lmGhostObsAtRow);
    const R = (n, id) => ({ nick: n, id: id || 0 });
    const G = (n) => Array.from({ length: n }, (_, i) => ({ x: i + 1, y: 0, rawX: i + 1, mass: 1000 - 100 * i }));
    /* the list (ghosts gs, or one per row) comes with the board `rows`; then each step: a whole
     * board (array), 'cut' (a truncated board), a number (a new connection of that seq) */
    const mk = (rows, steps, o2, gs) => {
        g.defaultmapsettings.showLbData = true; g.defaultmapsettings.leaderboardlimit = 10; g.defaultmapsettings.lbHideBots = false;
        const o = Object.assign(Object.create(lb), { leaderboard: rows, ghostCells: gs || G(rows.length),
            playerPosition: 0, playerNick: 'me', _connectSeq: 0, ghostCellsTime: Date.now() }, o2 || {});
        o._lmLbConn = o._connectSeq;
        g.lmGhostRowsList(o);
        for (const st of steps || []) {
            if (st === 'cut') g.lmGhostRowsBoardCut(o);
            else if (typeof st === 'number') o._connectSeq = st;
            else { o.leaderboard = st; g.lmGhostRowsBoard(o); }
        }
        g.legendmod = Object.assign(o, { gameMode: ':ffa', mapOffsetX: 0, mapOffsetY: 0, _lmFullMapCrowdCheck() { } });
        return o;
    };
    const runLb = (o) => { data = null; g.legendmod = o; o.handleLeaderboard(); return data || ''; };
    const runRefr = (o) => {
        let d = null; const prev = g.application.displayLeaderboardData;
        g.application.displayLeaderboardData = (x) => { d = x; };
        g.legendmod = o;
        o._lmRefreshLbGhostData();
        if (prev === undefined) delete g.application.displayLeaderboardData; else g.application.displayLeaderboardData = prev;
        return d || '';
    };
    const cells = (d) => (d.match(/<span class="lb-data"[^>]*>(?:&nbsp;|.*?<\/span><\/span>)/g) || []).map((s) => {
        const m = s.match(/\[(~?\d+)\]<\/span><span class="hud-main-color">\[([^\]]*)\]/); return m ? m[1] + '/' + m[2] : '';
    });
    const out = { at: 9, gi: 9, mass: 9, x: 9, y: 9, status: 9 };
    const obs = (o, k, near) => { const r = g.lmGhostObsAtRow(o, k, out, near); return r === out ? [out.status, out.at, out.gi, out.mass, out.x, out.y].join(' ') : 'not the out object'; };
    const s = (st, at, gi, m, x, y) => [st, at, gi, m, x, y].join(' ');

    /* (1) the three states, a mass of 0 / an unknown mass, a ghost with no place */
    {
        const o = mk([R('a'), R('b'), R('c')]);
        check('LB-R17 (1) resolved: the row\'s own ghost, its mass and place (the out object filled and returned)', obs(o, 1, true) === s(RES, 1, 1, 900, 2, 0), obs(o, 1, true));
        o.ghostCells = null;
        check('LB-R17 (1) unavailable: no list (the reused out\'s old values cleared)', obs(o, 1, true) === s(UNA, -1, -1, null, null, null), obs(o, 1, true));
        const senpa = (recs) => mk([R('a', 7), R('b', 8)], [], {}, recs);
        const os = senpa([{ x: 5, y: 5, mass: 300, cid: 7 }, { x: 6, y: 6, mass: 400, cid: 7 }, { x: 1, y: 1, mass: 200, cid: 8 }]);
        check('LB-R17 (1) ambiguous: two records of the row\'s client (resolver -2): no mass, no place', obs(os, 0, true) === s(AMB, -2, -1, null, null, null), obs(os, 0, true));
        check('LB-R17 (1) ... the other row\'s one record: resolved', obs(os, 1, true) === s(RES, 2, 2, 200, 1, 1), obs(os, 1, true));
        const oso = senpa([{ x: 5, y: 5, mass: 300, cid: null }, { x: 1, y: 1, mass: 200, cid: 8 }]);
        check('LB-R17 (1) ambiguous: a record of no known client may be his (resolver -2)', obs(oso, 0, true) === s(AMB, -2, -1, null, null, null), obs(oso, 0, true));
        const cs = cells(runLb(os)).join(','), cso = cells(runLb(oso)).join(',');
        check('LB-R17 (1) ... the leaderboard gives an ambiguous row nothing (no arbitrary mass or sector)', cs === ',200/S1' && cso === ',200/S1' && cells(runRefr(os)).join(',') === cs, cs + ' | ' + cso);
        const old = mk([R('a'), R('b'), R('c')], [1]);
        check('LB-R17 (1) unavailable: the list of an older connection (lmGhostRowLevel 0)', obs(old, 0, true) === s(UNA, -1, -1, null, null, null), obs(old, 0, true));

        const g0 = G(3); g0[0].mass = 0; g0[1].mass = NaN; g0[2].mass = -5;
        const om = mk([R('a'), R('b'), R('c')], [], {}, g0);
        check('LB-R17 (1) a mass of 0 is a mass (0, not null)', obs(om, 0, true) === s(RES, 0, 0, 0, 1, 0), obs(om, 0, true));
        check('LB-R17 (1) a mass not finite or below 0: null (not known), still resolved with its place', obs(om, 1, true) === s(RES, 1, 1, null, 2, 0) && obs(om, 2, true) === s(RES, 2, 2, null, 3, 0), obs(om, 1, true) + ' | ' + obs(om, 2, true));
        const dm = runLb(om), cm = cells(dm).join(',');
        check('LB-R17 (1) ... leaderboard: a mass of 0 shown as 0 (not blank); unknown masses blank', cm === '0/S1,,' && (dm.match(/<span class="lb-data">&nbsp;<\/span>/g) || []).length === 2 && cells(runRefr(om)).join(',') === cm, cm);
        const gp = G(3); gp[0].x = NaN; gp[1].y = Infinity;
        const op = mk([R('a'), R('b'), R('c')], [], {}, gp);
        check('LB-R17 (1) a ghost with no finite place: unavailable, no place given (identity and mass kept)', obs(op, 0, true) === s(UNA, 0, 0, 1000, null, null) && obs(op, 1, true) === s(UNA, 1, 1, 900, null, null), obs(op, 0, true) + ' | ' + obs(op, 1, true));
        const cp = cells(runLb(op)).join(',');
        check('LB-R17 (1) ... leaderboard: those rows blank, row 3 kept', cp === ',,800/S3' && cells(runRefr(op)).join(',') === cp, cp);
    }
    /* (2) "~" only on the list's own evidence */
    const scen = [];
    const add = (name, o, want) => { scen.push([name, o]); const c = cells(runLb(o)).join(','); check('LB-R17 (2) ' + name, c === want, c); return o; };
    {
        /* the next board (the current one) swapped a and b: ghost 0 is a or b, and so is ghost 1 */
        const ow = add('next board swaps a and b: rows 1 and 2 approximate (each one of its ghost\'s two players), row 3 exact', mk([R('a'), R('b'), R('c')], [[R('b'), R('a'), R('c')]]), '~1000/S1,~900/S2,800/S3');
        check('LB-R17 (2) ... approximate lines are not clickable, the exact one is', (data.match(/onclick/g) || []).length === 1 && data.indexOf('targetingLead(2)') > 0 && (data.match(/opacity:0\.75/g) || []).length === 2);
        check('LB-R17 (2) ... NEAR keeps at -1 (no target; the click resolver gives nothing)', obs(ow, 0, true) === s(NEAR, -1, 0, 1000, 1, 0) && g.lmGhostAtRow(ow, 0) === -1, obs(ow, 0, true));
        check('LB-R17 (2) ... without `near` (the director\'s reading): unavailable', obs(ow, 0, false) === s(UNA, -1, -1, null, null, null), obs(ow, 0, false));
        /* a later board: x came in on top, the rest moved down */
        add('later board after a swap: only the row that is one of its rank\'s ghost\'s two players (by a unique nick) is approximate', mk([R('a'), R('b'), R('c')], [[R('b'), R('a'), R('c')], [R('x'), R('a'), R('b'), R('c')]]), ',~900/S2,,800/S3');
        /* repeated nicks: a nick seen twice is no identity on a later board; the next board's own row is */
        const bx = [R('X'), R('bot'), R('bot')];
        add('repeated nicks, the current board is the next one: its own rows are the candidates', mk([R('bot'), R('X'), R('bot')], [bx]), '~1000/S1,~900/S2,800/S3');
        add('repeated nicks, a later copy of that board: a bot row is no candidate by its nick, X is', mk([R('bot'), R('X'), R('bot')], [bx, [R('X'), R('bot'), R('bot')]]), '~1000/S1,,800/S3');
        add('a later board: a candidate row whose nick is twice on its own board is nobody in particular', mk([R('bot'), R('X'), R('bot')], [bx, [R('X'), R('bot'), R('y')]]), '~1000/S1,,');
        add('a later board: a candidate\'s nick twice on the current board is no identity there', mk([R('a'), R('b'), R('c')], [[R('b'), R('a'), R('c')], [R('b'), R('a'), R('a'), R('c')]]), '~1000/S1,,,800/S3');
        /* level 0 / not known: no ~ */
        add('a board cut short, then a swap: nothing approximate', mk([R('a'), R('b'), R('c')], ['cut', [R('b'), R('a'), R('c')]]), ',,');
        add('the list of the previous connection, a new connection\'s swapped board: nothing', mk([R('a'), R('b'), R('c')], [1, [R('b'), R('a'), R('c')]]), ',,');
        add('next board shorter than the list (swapped): nothing approximate', mk([R('a'), R('b'), R('c')], [[R('b'), R('a')]]), ',');
        const oc = mk([R('a'), R('b'), R('c')], [[R('b'), R('a'), R('c')]]);
        oc._lmLbConn = 5;
        add('the current board of another connection: nothing approximate', oc, ',,800/S3');
        add('a later board shorter than the list: no candidate by nick', mk([R('a'), R('b'), R('c'), R('d')], [[R('b'), R('a'), R('c'), R('d')], [R('b'), R('a'), R('c')]]), ',,800/S3');
        /* level 1 / 2 ghosts moved by a later board: their players' rows or nothing, never the rank */
        add('bracketed bots moved: ghosts 0 and 3 (a, c) only on their rows, the bot rows get nothing', mk([R('a'), R('bot'), R('bot'), R('c')], [[R('a'), R('bot'), R('bot'), R('c')], [R('bot'), R('a'), R('c'), R('bot')]]), ',1000/S1,700/S4,');
        add('the next board moved a below two bots: the rows of ghosts 0 and 2 (each one of two players) approximate, the bot ghost 1 (level 2) exact', mk([R('a'), R('bot'), R('bot')], [[R('bot'), R('bot'), R('a')]]), '~1000/S1,900/S2,~800/S3');
        add('bracketed, then a later board moved a below two bots: a\'s ghost on a\'s row only, never ~ on the bot row of its rank', mk([R('a'), R('bot'), R('bot')], [[R('a'), R('bot'), R('bot')], [R('bot'), R('bot'), R('a')]]), ',900/S2,1000/S1');
        add('own player named like a bot, ranks swapped: nothing approximate', mk([{ nick: 'bot', id: 'isPlayer' }, R('bot'), R('x')], [[{ nick: 'bot', id: 'isPlayer' }, R('bot'), R('x')], [R('bot'), { nick: 'bot', id: 'isPlayer' }, R('x')]], { playerPosition: 2, playerNick: 'bot' }), ',,800/S3');
        add('the swap followed by c moving to the top: b approximate, a nothing (ghost 2 is c\'s)', mk([R('a'), R('b'), R('c')], [[R('b'), R('a'), R('c')], [R('c'), R('b'), R('a')]]), '800/S3,~900/S2,');
    }
    /* (3) no ghost twice in the column, a "~" ghost never resolved on another row, and the
     * opcode-69 refresh identical, in every scenario above */
    for (const [name, o] of scen) {
        g.legendmod = o;
        const n = o.leaderboard.length, seen = new Set(), exactAt = new Set(), nearGi = [];
        let dup = false;
        for (let k = 0; k < n; k++) {
            g.lmGhostObsAtRow(o, k, out, true);
            if (out.status !== RES && out.status !== NEAR) continue;
            if (seen.has(out.gi)) dup = true;
            seen.add(out.gi);
            if (out.status === RES) exactAt.add(out.at); else nearGi.push(out.gi);
        }
        const d = runLb(o);
        check('LB-R17 (3) ' + name + ': no ghost on two rows, no "~" ghost resolved elsewhere, refresh identical', !dup && !nearGi.some((i) => exactAt.has(i)) && runRefr(o) === d);
    }
    /* (4) the rows past the limit read the same observation (approximate included) */
    {
        const calls = [], real = g.lmGhostObsAtRow;
        g.lmGhostObsAtRow = function (lm, k, o, near) { calls.push(k + (near ? 'n' : '')); return real(lm, k, o, near); };
        const me = { nick: 'me', id: 'isPlayer' };
        const o = mk([R('a'), R('b'), me, R('d')], [[R('a'), R('b'), R('d'), me]], { playerPosition: 4 });
        g.defaultmapsettings.leaderboardlimit = 2;
        calls.length = 0;
        const c = cells(runLb(o)).join(',');
        check('LB-R17 (4) own row past the limit, the next board swapped it with d: approximate there too (one of ghost 3\'s two players)', c === '1000/S1,900/S2,~700/S4' && (data.match(/onclick/g) || []).length === 2, c);
        check('LB-R17 (4) ... every entry, the extra row included, is read by lmGhostObsAtRow', calls.join(',') === '0n,1n,3n', calls.join(','));
        calls.length = 0;
        const c69 = cells(runRefr(o)).join(',');
        check('LB-R17 (4) ... opcode 69 refresh identical, same reading', c69 === c && calls.join(',') === '0n,1n,3n', c69 + ' ' + calls.join(','));
        const o2 = mk([R('a'), R('b'), me], [], { playerPosition: 3 });
        g.defaultmapsettings.leaderboardlimit = 2;
        calls.length = 0;
        const c2 = cells(runLb(o2)).join(',');
        check('LB-R17 (4) own row past the limit, no board since: exact and clickable', c2 === '1000/S1,900/S2,800/S3' && data.indexOf('targetingLead(2)') > 0 && calls.join(',') === '0n,1n,2n', c2 + ' ' + calls.join(','));
        g.lmGhostObsAtRow = real;
        g.defaultmapsettings.leaderboardlimit = 10;
    }
}

/* Idea 02: bounded temporal ghost tracking (_lmGhostTrk). A ghost the rows say nothing about
 * (lmGhostRowLevel 0) is followed from list to list by its raw place and mass; the row of its
 * player gets it as "~" (LM_OBS_NEAR, at -1, never clickable, only with `near`), only from a
 * row-named track (level 1 / 2 of an earlier list, a nick once), one to one, never where the
 * existing rules give anything (resolved, ~, maybe one). Each list one second after the one before. */
{
    let data = null;
    g.application.displayLeaderboard = (_t, d) => { data = d; };
    g.application.shortMassFormat = (m) => String(m);
    g.application.calculateMapSector = (x) => 'S' + x;
    g.predictedGhostCells = [];
    const RES = g.LM_OBS_RESOLVED, UNA = g.LM_OBS_UNAVAILABLE, NEAR = g.LM_OBS_NEAR;
    const R = (n, id) => ({ nick: n, id: id || 0 });
    /* a ghost: raw place, mass; flip: drawn Rotate-Map-flipped (x / y mirrored, raw the same) */
    const P = (x, y, m, flip) => ({ x: flip ? -x : x, y: flip ? -y : y, rawX: x, rawY: y, mass: m, size: Math.sqrt(100 * m) });
    const L = (at, ...gs) => ({ list: gs, at });
    /* steps: an array (a whole board), 'cut' (a board cut short), 'epoch' (a replay world reset), a
     * number (a new connection of that seq), L(ms from now, ghosts...) (a list) */
    const sim = (steps) => {
        g.defaultmapsettings.showLbData = true; g.defaultmapsettings.leaderboardlimit = 10; g.defaultmapsettings.lbHideBots = false;
        const o = Object.assign(Object.create(lb), { leaderboard: null, ghostCells: null, playerPosition: 0, playerNick: 'me', _connectSeq: 0, ghostCellsTime: 0 });
        for (const st of steps) {
            if (st === 'cut') g.lmGhostRowsBoardCut(o);
            else if (st === 'epoch') o._lmProtoEpoch = (o._lmProtoEpoch || 0) + 1;
            else if (typeof st === 'number') o._connectSeq = st;
            else if (Array.isArray(st)) { o.leaderboard = st; g.lmGhostRowsBoard(o); }
            else { o.ghostCells = st.list.map((c) => Object.assign({}, c)); o.ghostCellsTime = Date.now() + st.at; g.lmGhostRowsList(o); }
        }
        g.legendmod = Object.assign(o, { gameMode: ':ffa', mapOffsetX: 0, mapOffsetY: 0, _lmFullMapCrowdCheck() { } });
        return o;
    };
    const runLb = (o) => { data = null; g.legendmod = o; o.handleLeaderboard(); return data || ''; };
    const runRefr = (o) => {
        let d = null; const prev = g.application.displayLeaderboardData;
        g.application.displayLeaderboardData = (x) => { d = x; };
        g.legendmod = o;
        o._lmRefreshLbGhostData();
        if (prev === undefined) delete g.application.displayLeaderboardData; else g.application.displayLeaderboardData = prev;
        return d || '';
    };
    const cells = (d) => (d.match(/<span class="lb-data"[^>]*>(?:&nbsp;|.*?<\/span><\/span>)/g) || []).map((s) => {
        const m = s.match(/\[(~?\d+)\]<\/span><span class="hud-main-color">\[([^\]]*)\]/); return m ? m[1] + '/' + m[2] : '';
    });
    const out = { at: 9, gi: 9, mass: 9, x: 9, y: 9, status: 9 };
    const obs = (o, k, near) => { g.lmGhostObsAtRow(o, k, out, near); return [out.status, out.at, out.gi, out.mass, out.x, out.y].join(' '); };
    const s = (st, at, gi, m, x, y) => [st, at, gi, m, x, y].join(' ');
    const una = s(UNA, -1, -1, null, null, null);
    const rowsUna = (o) => o.leaderboard.map((_, k) => obs(o, k, true)).filter((v) => v !== una).length === 0;
    const ABC = () => [R('A'), R('B'), R('C')];
    /* A, B, C far apart; one second later B has grown past A (the list in the new order), each moved a little */
    const A0 = P(-4000, 0, 1000), B0 = P(4000, 0, 950), C0 = P(0, 4000, 800);
    const A1 = P(-3950, 50, 1000), B1 = P(4100, 0, 1100), C1 = P(0, 4050, 800);
    const A2 = P(-3900, 100, 1000), B2 = P(4150, 0, 900), C2 = P(0, 4100, 820);
    /* the first list bracketed (level 2: anchors), the second followed by a board cut short (level 0) */
    const base = [ABC(), L(-2000, A0, B0, C0), ABC(), L(-1000, B1, A1, C1), 'cut'];
    const scen = [];
    const keep = (name, o) => { scen.push([name, o]); return o; };
    {
        const o = keep('rank swap', sim(base));
        check('Idea02 rank swap with continuity (level 0 list): row A gets the ghost that continues A (ghost 1), approximate', obs(o, 0, true) === s(NEAR, -1, 1, 1000, -3950, 50), obs(o, 0, true));
        check('Idea02 ... row B the ghost that continues B (ghost 0), row C its own', obs(o, 1, true) === s(NEAR, -1, 0, 1100, 4100, 0) && obs(o, 2, true) === s(NEAR, -1, 2, 800, 0, 4050), obs(o, 1, true) + ' | ' + obs(o, 2, true));
        check('Idea02 ... never resolved, never a target: lmGhostAtRow -1, no name, without `near` unavailable', [0, 1, 2].every((k) => g.lmGhostAtRow(o, k) === -1 && g.lmGhostName(o, k) === null && obs(o, k, false) === una));
        const c = cells(runLb(o)).join(',');
        check('Idea02 ... leaderboard: three "~" entries with the genuine list\'s mass and place, none clickable', c === '~1000/S-3950,~1100/S4100,~800/S0' && !/onclick/.test(data) && (data.match(/opacity:0\.75/g) || []).length === 3, c);
        check('Idea02 ... the opcode-69 refresh identical', cells(runRefr(o)).join(',') === c);
        check('Idea02 the same list alone (nothing before it to follow): nothing', rowsUna(sim([ABC(), L(-1000, B1, A1, C1), 'cut'])));
        const o1 = sim([ABC(), L(-2000, A0, B0, C0), ABC(), L(-1000, B1, A1, C1)]);
        check('Idea02 a list the rows name (level 1): the resolver\'s answer kept (the tracker not asked)', obs(o1, 0, true) === s(RES, 0, 0, 1100, 4100, 0), obs(o1, 0, true));
    }
    {
        const o = keep('A->B->A', sim(base.concat([L(-10, A2, B2, C2), 'cut'])));
        check('Idea02 A->B->A ranks (continuity kept over two level-0 lists): row A the ghost at A\'s place again (0), row B ghost 1', obs(o, 0, true) === s(NEAR, -1, 0, 1000, -3900, 100) && obs(o, 1, true) === s(NEAR, -1, 1, 900, 4150, 0), obs(o, 0, true) + ' | ' + obs(o, 1, true));
        const ob = keep('A->B->A bracket', sim([ABC(), L(-2000, A0, B0, C0), ABC(), L(-1000, B1, A1, C1), ABC(), L(-10, A2, B2, C2), 'cut']));
        check('Idea02 A->B->A unseen between two agreeing boards: the rows (level 2) contradict the tracks: neither taken, rows A and B nothing', obs(ob, 0, true) === una && obs(ob, 1, true) === una, obs(ob, 0, true) + ' | ' + obs(ob, 1, true));
        check('Idea02 ... the agreeing row C kept', obs(ob, 2, true) === s(NEAR, -1, 2, 820, 0, 4100), obs(ob, 2, true));
    }
    {
        const XXC = () => [R('X'), R('X'), R('C')];
        const o = keep('same nick', sim([XXC(), L(-2000, A0, B0, C0), XXC(), L(-1000, B1, A1, C1), 'cut']));
        check('Idea02 same nickname twice: no anchor, those rows nothing; C still followed', obs(o, 0, true) === una && obs(o, 1, true) === una && obs(o, 2, true) === s(NEAR, -1, 2, 800, 0, 4050));
        /* one X stays, the other leaves the list, Z comes in: the X now on the board may be either */
        const ox = keep('same nick, one left', sim([XXC(), L(-2000, A0, B0, C0), XXC(), L(-1000, A1, C1, P(0, -5000, 700)), 'cut', [R('X'), R('C'), R('Z')]]));
        check('Idea02 ... one X left the list, one X on the current board: still nothing for X (either player)', obs(ox, 0, true) === una, obs(ox, 0, true));
        const od = keep('nick twice on current', sim(base.concat([[R('A'), R('B'), R('A')]])));
        check('Idea02 a nick twice on the current board: those rows nothing, B kept', obs(od, 0, true) === una && obs(od, 2, true) === una && obs(od, 1, true) === s(NEAR, -1, 0, 1100, 4100, 0));
    }
    {
        check('Idea02 a board shorter than the list: nothing (a cut-off row may share a nick)', rowsUna(keep('shorter board', sim(base.concat([[R('B'), R('C')]])))));
        const o = keep('missing row', sim(base.concat([[R('B'), R('C'), R('D')]])));
        check('Idea02 A left the board, D came: B and C followed, D nothing, A\'s ghost on no row', obs(o, 0, true) === s(NEAR, -1, 0, 1100, 4100, 0) && obs(o, 1, true) === s(NEAR, -1, 2, 800, 0, 4050) && obs(o, 2, true) === una);
    }
    {
        /* A and B side by side of one mass: either ghost may be either */
        const o = keep('tie', sim([ABC(), L(-2000, P(0, 0, 1000), P(40, 0, 1000), C0), ABC(), L(-1000, P(20, 10, 1000), P(25, -10, 1000), C1), 'cut']));
        check('Idea02 a tie / low margin (two tracks, two ghosts, about the same place and mass): nothing for A and B; C followed', obs(o, 0, true) === una && obs(o, 1, true) === una && obs(o, 2, true) === s(NEAR, -1, 2, 800, 0, 4050));
    }
    {
        /* the next board swapped A and B (ghosts 0, 1 one of two players, rows' "~"), then C moved up */
        const o = keep('one to one', sim([ABC(), L(-2000, A0, B0, C0), ABC(), L(-1000, B1, A1, C1), [R('B'), R('A'), R('C')], [R('C'), R('B'), R('A')]]));
        check('Idea02 one to one: the ghost of A\'s track is row B\'s "~" already: row A nothing, row B and C as before', obs(o, 2, true) === una && obs(o, 1, true) === s(NEAR, -1, 1, 1000, -3950, 50) && obs(o, 0, true) === s(RES, 2, 2, 800, 0, 4050));
    }
    {
        check('Idea02 a stale list (older than LM_GHOST_LIST_MAX_AGE): nothing', rowsUna(keep('stale', sim([ABC(), L(-4500, A0, B0, C0), ABC(), L(-3500, B1, A1, C1), 'cut']))));
        check('Idea02 a list too long after the one before: not followed', rowsUna(keep('gap', sim([ABC(), L(-4200, A0, B0, C0), ABC(), L(-1000, B1, A1, C1), 'cut']))));
        check('Idea02 a replay world reset after the list: nothing', rowsUna(keep('epoch after', sim(base.concat(['epoch'])))));
        check('Idea02 a replay world reset between the lists: not followed', rowsUna(keep('epoch between', sim([ABC(), L(-2000, A0, B0, C0), ABC(), 'epoch', L(-1000, B1, A1, C1), 'cut']))));
        check('Idea02 a new connection between the lists: not followed', rowsUna(keep('connection', sim([ABC(), L(-2000, A0, B0, C0), ABC(), 1, ABC(), L(-1000, B1, A1, C1), 'cut']))));
        check('Idea02 a list not valid between (a place not finite): not followed', rowsUna(keep('invalid', sim([ABC(), L(-2000, A0, B0, C0), ABC(), L(-1500, P(-3970, NaN, 1000), B0, C0), L(-1000, B1, A1, C1), 'cut']))));
    }
    {
        /* Rotate Map flipped between the lists: the drawn places mirrored, the raw ones moved a little */
        const f = (c) => P(c.rawX, c.rawY, c.mass, true);
        const o = keep('rotation', sim([ABC(), L(-2000, A0, B0, C0), ABC(), L(-1000, f(B1), f(A1), f(C1)), 'cut']));
        check('Idea02 Rotate Map flip between the lists: followed on the raw places (no fake jump), the drawn place given', obs(o, 0, true) === s(NEAR, -1, 1, 1000, 3950, -50) && obs(o, 1, true) === s(NEAR, -1, 0, 1100, -4100, -0), obs(o, 0, true) + ' | ' + obs(o, 1, true));
    }
    {
        const me = () => [{ nick: 'me', id: 'isPlayer' }, R('B'), R('C')];
        const o = keep('own row', sim([me(), L(-2000, A0, B0, C0), me(), L(-1000, B1, A1, C1), 'cut']));
        check('Idea02 the own row (isPlayer) followed like any row, approximate only', obs(o, 0, true) === s(NEAR, -1, 1, 1000, -3950, 50) && g.lmGhostAtRow(o, 0) === -1);
    }
    {
        /* anchors carried over a level-0 list, then a new connection: none of them survives it */
        check('Idea02 a new connection after carried tracks: the old connection\'s tracks end', rowsUna(keep('connection carried', sim(base.concat([1, ABC(), L(-10, A2, B2, C2), 'cut'])))));
        /* the next board names ghost 0 (B's track) A (level 2) and the current one moved B to the top:
         * the list's own evidence is the resolver's (row A gets ghost 0), B's track is not taken */
        const o = keep('evidence wins', sim([ABC(), L(-2000, A0, B0, C0), ABC(), L(-1000, B1, A1, C1), [R('A'), R('C'), R('B')], [R('B'), R('C'), R('A')]]));
        check('Idea02 a ghost its own list names (level 2): never the tracker\'s, row B nothing, row A the resolver\'s', obs(o, 0, true) === una && obs(o, 2, true) === s(RES, 0, 0, 1100, 4100, 0), obs(o, 0, true) + ' | ' + obs(o, 2, true));
        /* A gone, a player 6 times his mass where he was: not A */
        const om = keep('impossible mass', sim([ABC(), L(-2000, A0, B0, C0), ABC(), L(-1000, P(-3950, 50, 6000), B1, C1), 'cut']));
        check('Idea02 an impossible mass change (6 x in a second): not followed, row A nothing, B and C followed', obs(om, 0, true) === una && obs(om, 1, true) === s(NEAR, -1, 1, 1100, 4100, 0), obs(om, 0, true));
        /* A moving right, B left, of one mass, crossing: the last places alone would swap them */
        const ov = keep('prediction', sim([ABC(), L(-2000, P(-810, 0, 1000), P(810, 0, 1000), C0), ABC(), L(-1000, P(-360, 0, 1000), P(360, 0, 1000), C1), 'cut', L(-10, P(90, 0, 1000), P(-90, 0, 1000), C2), 'cut']));
        check('Idea02 two players crossing: the predicted places (velocity of the samples) keep each his own', obs(ov, 0, true) === s(NEAR, -1, 0, 1000, 90, 0) && obs(ov, 1, true) === s(NEAR, -1, 1, 1000, -90, 0), obs(ov, 0, true) + ' | ' + obs(ov, 1, true));
        /* a carried anchor lasts `hops` (3) lists without new evidence of the rows */
        const hop = (n) => [ABC(), L(-4000, A0, B0, C0), ABC()].concat(...Array.from({ length: n }, (_, i) => [L(-3000 + 1000 * i - (i === 3 ? 10 : 0), P(-3990 + 10 * i, 0, 1000), P(3990 - 10 * i, 0, 950), C0), 'cut']));
        check('Idea02 a carried anchor: still on the third level-0 list after its evidence', obs(sim(hop(3)), 0, true) === s(NEAR, -1, 0, 1000, -3970, 0), obs(sim(hop(3)), 0, true));
        check('Idea02 ... gone on the fourth (a hypothesis carried on is no new evidence)', rowsUna(keep('hops', sim(hop(4)))));
    }
    {
        const many = Array.from({ length: 40 }, (_, i) => P(-14000 + i * 700, 0, 2000 - i * 10));
        const rows = () => many.map((_, i) => R('p' + i));
        const o = sim([rows(), L(-2000, ...many)]);
        const st = o._lmGhostTrk, b0 = st && st.cur, b1 = st && st.prev;
        g.lmGhostRowsList(Object.assign(o, { ghostCells: many.map((c) => Object.assign({}, c, { rawX: c.rawX + 30 })), ghostCellsTime: Date.now() - 1000 }));
        check('Idea02 bounded: a list of 40 tracks 32 (CAP); the two buffers reused (swapped), nothing allocated per list', !!st && st.n === 32 && st.len === 40 && st.cur === b1 && st.prev === b0 && st.cur.x.length === 32 * 4, st && st.n);
    }
    /* every scenario: no ghost on two rows, a "~" never resolved (at -1, not clickable), refresh identical */
    for (const [name, o] of scen) {
        const seen = new Set();
        let dup = false, bad = false;
        for (let k = 0; k < o.leaderboard.length; k++) {
            g.lmGhostObsAtRow(o, k, out, true);
            if (out.status !== RES && out.status !== NEAR) continue;
            if (seen.has(out.gi)) dup = true;
            seen.add(out.gi);
            if (out.status === NEAR && (out.at !== -1 || g.lmGhostAtRow(o, k) !== -1)) bad = true;
            if (out.status === RES && out.at !== g.lmGhostAtRow(o, k)) bad = true;
        }
        const d = runLb(o);
        check('Idea02 ' + name + ': no ghost on two rows, "~" never a target, refresh identical', !dup && !bad && runRefr(o) === d);
    }
}
/* REVISED 2026-11-28 (FM-R03): Senpa's minimap records (case 22, no rawX) carry their player's client
 * (cid) and nothing ties their order to the board's (case 21): the mass and sector beside a row are
 * the one record of that row's client (lmGhostAtRow), never the record at the row's index; two records
 * of one client, or none while a record has no known client (cid null, never 0): blank */
{
    let data = null;
    g.application.displayLeaderboard = (t, d) => { data = d; };
    const sen = (rows, recs, me) => {
        g.defaultmapsettings.showLbData = true; g.defaultmapsettings.leaderboardlimit = 10; g.defaultmapsettings.lbHideBots = false;
        /* me: our own client (_senpaMyClientID, case 21's own row 'isPlayer'); -1 not known */
        const own = rows.findIndex((r) => r.id === 'isPlayer');
        const o = Object.assign(Object.create(lb), { leaderboard: rows, ghostCells: recs, playerPosition: own + 1, playerNick: 'me', _connectSeq: 0, _senpaMyClientID: me === undefined ? -1 : me });
        g.legendmod = Object.assign(o, { gameMode: ':ffa', mapOffsetX: 0, mapOffsetY: 0, _lmFullMapCrowdCheck() { } });
        data = null;
        o.handleLeaderboard();
        /* the sector of each line (S + the record's x; '' a blank line) */
        return (data.match(/<span class="lb-data"[^>]*>(?:&nbsp;|.*?<\/span><\/span>)/g) || []).map((s) => (s.match(/\[S(-?\d+)\]/) || ['', ''])[1]).join(',');
    };
    const row = (n, id) => ({ nick: n, id: id });
    const rec = (x, cid, name) => ({ x: x, y: 0, rx: x, ry: 0, name: name || '', cid: cid, size: 50, mass: 0, inView: false });
    const ab = [row('A', 17), row('B', 42)];
    const r1 = sen(ab, [rec(42, 42, 'B'), rec(17, 17, 'A')]);
    check('Senpa: records in another order than the board: each row its own client\'s record', r1 === '17,42', r1);
    check('  ... each line clicks its row (targetingLead finds the record by client)', data.indexOf('targetingLead(0)') > 0 && data.indexOf('targetingLead(1)') > 0);
    const r2 = sen(ab, [rec(1, 17, 'A'), rec(2, 17, 'A'), rec(42, 42, 'B')]);
    check('Senpa: two records of one client: that row blank, the other row kept', r2 === ',42', r2);
    const r3 = sen([row('A', 17), row('B', 42), row('C', 99)], [rec(5, null), rec(42, 42, 'B')]);
    check('Senpa: a record with no known client (no player info) is nobody\'s: rows without their record blank', r3 === ',42,', r3);
    const r4 = sen([row('Z', 0)], [rec(5, null)]);
    check('Senpa: a missing client is never client 0', r4 === '', r4);
    const r5 = sen([row('A', 17), row('B', 42), row('C', 99)], [rec(99, 99, 'C')]);
    check('Senpa: fewer records than rows: a line per row, the record beside its own row', r5 === ',,99', r5);
    /* case 21 gives our own row the id 'isPlayer' (others their client id): it pairs with our own
     * client's record (_senpaMyClientID), no other row with it, and nothing while our client is not known */
    const r6 = sen([row('B', 42), row('me', 'isPlayer'), row('C', 99)], [rec(99, 99, 'C'), rec(7, 7, 'me'), rec(42, 42, 'B')], 7);
    check('Senpa: our own row (id "isPlayer") shows our own client\'s record, the other rows theirs', r6 === '42,7,99', r6);
    const r7 = sen([row('B', 42), row('me', 'isPlayer')], [rec(7, 7, 'me'), rec(42, 42, 'B')]);
    check('  ... our client not known yet (-1): our row blank, never another record', r7 === '42,', r7);
    const r8 = sen([row('A', 7), row('me', 'isPlayer')], [rec(7, 7, 'A'), rec(8, 8, 'me')], 8);
    check('  ... another player\'s row keeps his own record, ours ours (no cross pairing)', r8 === '7,8', r8);
}
/* LB-R18: an expired ghost list blanks the data column and empties predictedGhostCells even when
 * no packet comes again (one pending timer, armed by the opcode 69 refresh). Real
 * _lmRefreshLbGhostData / _lmLbGhostExpiryArm / _lmLbGhostExpiryFire with a fake clock. */
{
    let T = 1000000, data = null;
    const realDate = g.Date;
    g.Date = { now: () => T };
    timers.clear();
    g.application.displayLeaderboard = (t, d) => { data = d; };
    g.application.displayLeaderboardData = (d) => { data = d; };
    g.application.shortMassFormat = (m) => String(m);
    g.application.calculateMapSector = (x) => 'S' + x;
    g.defaultmapsettings.showLbData = true; g.defaultmapsettings.leaderboardlimit = 10; g.defaultmapsettings.lbHideBots = false;
    const R = (n) => ({ nick: n, id: 0 });
    const gh = (m) => [{ x: 1, y: 0, rawX: 1, mass: m }, { x: 2, y: 0, rawX: 2, mass: m - 100 }, { x: 3, y: 0, rawX: 3, mass: m - 200 }];
    const o = Object.assign(Object.create(lb), { leaderboard: [R('a'), R('b'), R('c')], ghostCells: gh(900),
        playerPosition: 0, playerNick: 'me', _connectSeq: 7, _lmLbConn: 7, ghostCellsTime: T,
        gameMode: ':ffa', mapOffsetX: 0, mapOffsetY: 0, _lmFullMapCrowdCheck() { } });
    g.legendmod = g.window.legendmod = o;
    /* an opcode 69 list: what the dispatcher does (time, rows, refresh) */
    const list = (m) => { o.ghostCells = gh(m); o.ghostCellsTime = T; g.lmGhostRowsList(o); o._lmRefreshLbGhostData(); };
    /* advance the clock and run the timers that are due by then (in id order) */
    const advance = (ms) => {
        const until = T + ms;
        for (;;) {
            let id = -1, e = null;
            for (const [k, v] of timers) if (v.due === undefined) v.due = T + v.ms;
            for (const [k, v] of timers) if (v.due <= until && (!e || v.due < e.due)) { id = k; e = v; }
            if (!e) break;
            timers.delete(id); T = e.due; e.fn();
        }
        T = until;
    };
    const masses = () => (data.match(/<span class="lb-data"[^>]*>(?:&nbsp;|.*?<\/span><\/span>)/g) || []).map((s) => { var m = s.match(/\[(~?\d+)\]/); return m ? m[1] : ''; }).join(',');
    g.predictedGhostCells = [];
    o.handleLeaderboard();
    list(900);
    check('LB-R18: a fresh list shows its masses and fills predictedGhostCells', masses() === '900,800,700' && g.predictedGhostCells.length === 3, masses());
    check('LB-R18: one expiry timer pending', timers.size === 1, timers.size);
    advance(2000);
    const idFresh = timerId;
    list(950); /* a fresh list before the deadline */
    check('LB-R18: a fresh list before expiry starts no timer (no timer per packet)', timers.size === 1 && timerId === idFresh, timers.size + '/' + (timerId - idFresh));
    const shownFresh = data;
    data = 'untouched';
    advance(1500); /* the first deadline (3050 ms after the first list) passes: the second list is 1.5 s old */
    check('LB-R18: the first deadline passes with a fresh list: data kept, nothing rebuilt', data === 'untouched' && g.predictedGhostCells.length === 3, data);
    data = shownFresh;
    check("  ... the fresh list's masses were shown", masses() === '950,850,750', masses());
    check('LB-R18: ... and the timer moved to the fresh list\'s deadline', timers.size === 1, timers.size);
    advance(1600); /* no further packets: the second list is 3.1 s old */
    check('LB-R18: no further packets: after 3 s the data column is one &nbsp; per row', data === '<span class="lb-data">&nbsp;</span>'.repeat(3), data);
    check('LB-R18: ... and predictedGhostCells is empty', g.predictedGhostCells.length === 0, g.predictedGhostCells.length);
    check('LB-R18: ... and no timer is left (it fires once)', timers.size === 0, timers.size);
    data = 'untouched';
    advance(10000);
    check('LB-R18: nothing rebuilds the column again later', data === 'untouched', data);
    /* a new connection: the old connection's timer does nothing, a list of the new one re-arms */
    list(900);
    check('LB-R18: a new list after expiry arms again', timers.size === 1, timers.size);
    o._connectSeq = 8;
    data = 'untouched'; g.predictedGhostCells.length = 0; g.predictedGhostCells.push({ keep: 1 });
    advance(3100);
    check('LB-R18: another connection: the old list\'s timer rebuilds nothing', data === 'untouched' && g.predictedGhostCells.length === 1 && timers.size === 0, data);
    list(900); /* the first list of connection 8 */
    o._connectSeq = 9; o._lmLbConn = 9;
    const before = timerId;
    list(800); /* a list of connection 9 while connection 8's timer is pending: replaced, not added */
    check('LB-R18: a list of a new connection replaces the pending timer of the old one', timers.size === 1 && timers.has(before + 1) && !timers.has(before), [...timers.keys()].join(','));
    advance(3100);
    check('LB-R18: ... and the new connection\'s list expires on its own deadline', data === '<span class="lb-data">&nbsp;</span>'.repeat(3) && g.predictedGhostCells.length === 0, data);
    /* the connection flush (flushCellsData; its LB-R18 lines, the rest of it needs the world):
     * a new connection drops the pending timer, a closed socket keeps it and its emptied list
     * blanks the column once */
    {
        const fa = src.indexOf('/* LB-R18: a new connection (connect() and Practice');
        const flushLb = vm.runInContext('(function () {' + src.slice(fa, src.indexOf('this.ghostCells = [];', fa)) + 'this.ghostCells = []; })', g);
        list(900);
        flushLb.call(o); /* onClose: same connection */
        check("LB-R18: a closed socket's flush keeps the timer", timers.size === 1, timers.size);
        data = 'untouched'; g.predictedGhostCells.push({ stale: 1 });
        advance(3100);
        check("LB-R18: ... which blanks the emptied list's column once and empties predictedGhostCells", data === '<span class="lb-data">&nbsp;</span>'.repeat(3) && g.predictedGhostCells.length === 0 && timers.size === 0, data);
        list(900);
        o._connectSeq = 10; o._lmLbConn = 10;
        flushLb.call(o); /* connect(): _connectSeq raised before the flush */
        check("LB-R18: a new connection's flush cancels the old list's timer", timers.size === 0 && !o._lmLbExpT, timers.size);
    }
    /* a list that never expires (no rawX: other servers) arms nothing */
    o.ghostCells = [{ x: 1, y: 0, mass: 900 }]; o._lmRefreshLbGhostData();
    check('LB-R18: a list without rawX (never expires) arms no timer', timers.size === 0, timers.size);
    /* another instance (a multibox unit) arms nothing */
    const o2 = Object.assign(Object.create(lb), o, { ghostCells: gh(900), ghostCellsTime: T, _lmLbExpT: null });
    o2._lmRefreshLbGhostData();
    check('LB-R18: an instance that is not window.legendmod arms no timer', timers.size === 0, timers.size);
    g.Date = realDate;
}
console.log(fail ? fail + ' check(s) failed' : 'all leaderboard bot checks passed');
process.exit(fail ? 1 : 0);
