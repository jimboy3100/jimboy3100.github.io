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
g.window.LMEvents = { _has: () => false };
g.legendmod = { gameMode: ':ffa' };
vm.createContext(g);
/* Load ghost identity functions into the vm BEFORE compiling the leaderboard
 * methods, because _lmBuildLbGhostData calls lmGhostListExpired / lmGhostAtRow
 * and _lmRefreshPredictedGhosts calls lmGhostRowOf / lmGhostName at runtime. */
vm.runInContext(src.slice(src.indexOf('var LM_GHOST_LIST_MAX_AGE'), src.indexOf('/* A ghost is hidden by live cells only')), g);
const lb = vm.runInContext('({' + block('        handleLeaderboard() {') + ',' + block('        _lmBuildLbGhostData(') + ',' + block('        _lmRefreshPredictedGhosts(') + ',' + block('        _lmRefreshLbGhostData(') + '})', g);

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
    check('lb data: bracketed list, a later board swaps a and b: the list\'s ghost 0 (a) is not shown on b\'s row; approximate fallback used', later === '~900,~800,700', later);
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

/* REVISED 2026-11-28 (FM-R03): Senpa's minimap records (case 22, no rawX) carry their player's client
 * (cid) and nothing ties their order to the board's (case 21): the mass and sector beside a row are
 * the one record of that row's client (lmGhostAtRow), never the record at the row's index; two records
 * of one client, or none while a record has no known client (cid null, never 0): blank */
{
    let data = null;
    g.application.displayLeaderboard = (t, d) => { data = d; };
    const sen = (rows, recs) => {
        g.defaultmapsettings.showLbData = true; g.defaultmapsettings.leaderboardlimit = 10; g.defaultmapsettings.lbHideBots = false;
        const o = Object.assign(Object.create(lb), { leaderboard: rows, ghostCells: recs, playerPosition: 0, playerNick: 'me', _connectSeq: 0 });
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
}
console.log(fail ? fail + ' check(s) failed' : 'all leaderboard bot checks passed');
process.exit(fail ? 1 : 0);
