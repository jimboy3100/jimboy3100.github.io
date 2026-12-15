// @ts-check
/* Legend Mod game stats: the Dashboard, Heatmaps, Coach and Objectives views of the Replays window
 * (LMexpress/modules/replaystudio.js draws them with LMAnalytics.paint; its Match history view is
 * ogario.v4.js _lmMatchHistoryPaint).
 * Every game is recorded (no switch), as its replay and match history are; the views show the stored
 * games, the match history (lmMatchHistory) and the all-time personal bests (highest mass, longest
 * time alive). Practice arena lives and replay playback are never recorded.
 * Everything stays in this browser (localStorage, capped and validated on every read). No network.
 */
(function () {
    'use strict';
    if (window._lmAnalyticsLoaded) return;
    window._lmAnalyticsLoaded = true;
    /* the shared helpers (utils/_namespace.js, first on every page): storage, formats */
    var U = window.lmUtil, pad2 = U.pad2, fmtNum = U.fmtInt, fmtDur = U.fmtDuration, lsGet = U.lsGet;
    /* ------------------------------------------------------------------ types (JSDoc only) */
    /* a game record (sanitizeGame, schema below). end ... loss20 exist on src 'lm' games only (an old
     * match history game, src 'mh', has none): they are read for traced() lives */
    /** @typedef {{ v: number, src: string, t: number, ms: number, peak: number, srv: string, mode: string, st: string, end: number, map: number, bestPos: number, lastPos: number, first: number, spl: number, splBad: number, splLoss: number, splKnown?: number, cov: number, edge: number, n: number, loss20: number, slot?: number, mk?: string, ap?: number }} AnGame */
    /** @typedef {{ v: number, t: number, map: number, shape: string, p: string, s: string, d: string, frame?: 'server' | 'legacy' }} AnTrack */
    /** @typedef {{ games: number, avgPeak: number, avgMs: number, top10: number | null }} AnSummary */
    /** @typedef {{ name: string, n: number, avgPeak: number }} AnModeAvg */
    /** @typedef {AnSummary & { highest: number, longest: number, perMin: number, firstMs: number, modes: AnModeAvg[], weeks: Array<{ start: number, n: number, avgPeak: number }>, thisWeek: AnSummary, lastWeek: AnSummary }} AnAggregate */
    /** @typedef {'survival' | 'growth' | 'splits' | 'movement' | 'retention' | 'overall' | 'rate'} AnScoreKey */
    /** @typedef {{ survival: number, growth: number, splits: number | null, movement: number | null, retention: number | null, overall: number, rate: number }} AnScores */
    /* recent averages: null where no earlier game has a value */
    /** @typedef {{ n: number, ms: number | null } & Record<AnScoreKey, number | null>} AnRecent */
    /** @typedef {{ n: number, medPeak: number, topPeak: number, medMin: number, maxPeak: number }} AnModeStats */
    /** @typedef {{ start: number, end: number, n: number }} AnSession */
    /** @typedef {ReturnType<typeof playerProfile>} AnProfile */
    /** @typedef {{ mode: string, tier: number | null, prof: AnProfile, rec: AnRecent, early: { n: number, k: number, ms: number }, top: { n: number, k: number, avgFirst: number }, session: { span: number, lives: AnGame[] } }} AnContext */
    /* a suggestion line: [text key, values] */
    /** @typedef {[string, Array<string | number>]} AnTip */
    /** @typedef {{ id: string, type: string, target: number, mass?: number, since?: number, mk?: string }} AnGoal */
    /** @typedef {{ v: number, day: string, daily: AnGoal[], custom: AnGoal[], done: Record<string, number> }} AnGoals */
    /* the life being recorded (null between lives) */
    /** @typedef {{ start: number, pos: string[], interval: number, lastSample: number, spawn: string, map: number, shape: string, peak: number, end: number, log: number[][], bestPos: number, lastPos: number, prevPos: number, lbAt: number, first: number, pending: Array<{ t: number, m0: number, min: number, last: number, covered: boolean, samples: number }>, splitLoss: number[], splitUnknown: number, lastMassAt: number, canonical: boolean, lastSplit: number, srv: string, st: string, mode: string, mk: string, seq: number, spawnApprox?: boolean }} AnLife */
    /** @typedef {{ mc: string, pc: string, pc2: string, tc: string, tc2: string }} AnTheme */
    /* the element a view is drawn into (the Replays window sets _lmAnView to null for its other views) */
    /** @typedef {HTMLElement & { _lmAnView?: string | null }} AnHost */
    /* ------------------------------------------------------------------ constants */
    type AnGame = { v: number, src: string, t: number, ms: number, peak: number, srv: string, mode: string, st: string, end: number, map: number, bestPos: number, lastPos: number, first: number, spl: number, splBad: number, splLoss: number, splKnown?: number, cov: number, edge: number, n: number, loss20: number, slot?: number, mk?: string, ap?: number };
    type AnTrack = { v: number, t: number, map: number, shape: string, p: string, s: string, d: string, frame?: 'server' | 'legacy' };
    type AnSummary = { games: number, avgPeak: number, avgMs: number, top10: number | null };
    type AnModeAvg = { name: string, n: number, avgPeak: number };
    type AnAggregate = AnSummary & { highest: number, longest: number, perMin: number, firstMs: number, modes: AnModeAvg[], weeks: Array<{ start: number, n: number, avgPeak: number }>, thisWeek: AnSummary, lastWeek: AnSummary };
    type AnScoreKey = 'survival' | 'growth' | 'splits' | 'movement' | 'retention' | 'overall' | 'rate';
    type AnScores = { survival: number, growth: number, splits: number | null, movement: number | null, retention: number | null, overall: number, rate: number };
    type AnRecent = { n: number, ms: number | null } & Record<AnScoreKey, number | null>;
    type AnModeStats = { n: number, medPeak: number, topPeak: number, medMin: number, maxPeak: number };
    type AnSession = { start: number, end: number, n: number };
    type AnProfile = ReturnType<typeof playerProfile>;
    type AnContext = { mode: string, tier: number | null, prof: AnProfile, rec: AnRecent, early: { n: number, k: number, ms: number }, top: { n: number, k: number, avgFirst: number }, session: { span: number, lives: AnGame[] } };
    type AnTip = [string, Array<string | number>];
    type AnGoal = { id: string, type: string, target: number, mass?: number, since?: number, mk?: string };
    type AnGoals = { v: number, day: string, daily: AnGoal[], custom: AnGoal[], done: Record<string, number> };
    type AnLife = { start: number, pos: string[], interval: number, lastSample: number, spawn: string, map: number, shape: string, peak: number, end: number, log: number[][], bestPos: number, lastPos: number, prevPos: number, lbAt: number, first: number, pending: Array<{ t: number, m0: number, min: number, last: number, covered: boolean, samples: number }>, splitLoss: number[], splitUnknown: number, lastMassAt: number, canonical: boolean, lastSplit: number, srv: string, st: string, mode: string, mk: string, seq: number, spawnApprox?: boolean, ap?: boolean };
    type AnTheme = { mc: string, pc: string, pc2: string, tc: string, tc2: string };
    type AnHost = HTMLElement & { _lmAnView?: string | null };
    var SCHEMA = 1;
    var KEY_GAMES = 'lmAnalyticsGames', KEY_TRACKS = 'lmAnalyticsTracks', KEY_GOALS = 'lmAnalyticsGoals';
    var MAX_GAMES = 500;          // game summaries kept (about 300 bytes each)
    var MAX_TRACKS = 50;          // games kept for the heatmaps
    var MAX_SAMPLES = 3600;       // position samples per game; longer lives are thinned (see sample())
    var MAX_CUSTOM = 8;           // user objectives
    var GRID = 64;                // positions are stored on a 64x64 grid over the map, 2 characters each
    var ALPH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    var SPLIT_GROUP = 400;        // splits closer than this are one split (macros send several)
    var SPLIT_WINDOW = 5000;      // mass lost this soon after a split counts against it
    var SPLIT_MAX_GAP = 1000;     // nominal 250 ms producer; longer gaps cannot establish coverage
    var FINAL_WINDOW = 20000;     // "final 20 s" of a life
    var EDGE = 0.06;              // outer share of the map that counts as "near the border"
    var DAY = 86400000;
    /* ------------------------------------------------------------------ small helpers */
    /* any stored value (Number() converts it) */
    function num(v: unknown, min: number, max: number, def: number): number {
        var n = Number(v);
        if (!isFinite(n)) return def;
        return n < min ? min : n > max ? max : n;
    }
    function clamp01(v: number) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    function str(v: unknown, n: number) { return typeof v === 'string' ? v.slice(0, n) : ''; }
    function avg(a: number[]) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; }
    function maxOf(a: number[]) { var m = 0; for (var i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; }
    /* linear interpolation between the closest ranks of an ascending list */
    function quantile(sorted: number[], q: number) {
        if (!sorted.length) return 0;
        var p = (sorted.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p);
        return sorted[lo] + (sorted[hi] - sorted[lo]) * (p - lo);
    }
    function sortNum(a: number[]) { return a.slice().sort(function (x, y) { return x - y; }); }
    /* rounds down to two significant digits (3456 -> 3400) so a target taken from history stays reachable */
    function niceFloor(v: number) {
        if (!(v > 0)) return 0;
        var mag = Math.pow(10, Math.max(0, Math.floor(Math.log(v) / Math.LN10) - 1));
        return Math.max(1, Math.floor(v / mag) * mag);
    }
    function hashStr(s: string) {
        var h = 2166136261;
        for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul ? Math.imul(h, 16777619) : (h * 16777619) | 0; }
        return h >>> 0;
    }
    /* local calendar day, so the objectives change at the player's midnight */
    function dayKey(t: number) { var d = new Date(t); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
    function dayStart(t: number) { var d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
    /* Monday 00:00 local time of the week holding t */
    function weekStart(t: number) {
        var d = new Date(t);
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() - (d.getDay() + 6) % 7);
        return d.getTime();
    }
    /* ------------------------------------------------------------------ positions */
    function cellOf(v: number) { return Math.min(GRID - 1, Math.max(0, Math.floor(clamp01(v) * GRID))); }
    function encodeCell(x: number, y: number) { return ALPH.charAt(cellOf(x)) + ALPH.charAt(cellOf(y)); }
    function decodeCells(s: unknown) {
        var out: number[][] = [];
        if (typeof s !== 'string') return out;
        for (var i = 0; i + 1 < s.length; i += 2) {
            var a = ALPH.indexOf(s.charAt(i)), b = ALPH.indexOf(s.charAt(i + 1));
            if (a >= 0 && b >= 0) out.push([a, b]);
        }
        return out;
    }
    function validCells(s: unknown, maxChars: number): s is string { return typeof s === 'string' && s.length % 2 === 0 && s.length <= maxChars && /^[A-Za-z0-9_-]*$/.test(s); }
    /* near the border: a band along the sides of a square map, the outer ring of a round one
     * (Expanding Land). Cells are tested at their centres. */
    function isEdgeCell(ix: number, iy: number, shape: string) {
        var x = (ix + 0.5) / GRID, y = (iy + 0.5) / GRID;
        if (shape === 'c') { var dx = x - 0.5, dy = y - 0.5; return Math.sqrt(dx * dx + dy * dy) > 0.5 - EDGE; }
        return x < EDGE || y < EDGE || x > 1 - EDGE || y > 1 - EDGE;
    }
    /* movement facts of one life: visited cells of an 8x8 grid (0-64) and the edge share (0-1) */
    function trackFacts(cells: number[][], shape: string) {
        var seen =  (({}) as Record<number, number>), cov = 0, edge = 0;
        for (var i = 0; i < cells.length; i++) {
            var k = (cells[i][0] >> 3) * 8 + (cells[i][1] >> 3);
            if (!seen[k]) { seen[k] = 1; cov++; }
            if (isEdgeCell(cells[i][0], cells[i][1], shape)) edge++;
        }
        return { cov: cov, edge: cells.length ? edge / cells.length : 0, n: cells.length };
    }
    /* Heatmap binning: res x res counts from the stored 64x64 cells of the given tracks.
     * layer 'move' uses every position sample, 'death' and 'spawn' one point per game. */
    function binHeat(tracks: AnTrack[], layer: string, res: number) {
        res = Math.max(1, Math.min(GRID, res | 0));
        var cells =  ((new Array(res * res)) as number[]), max = 0, total = 0, i, j;
        for (i = 0; i < cells.length; i++) cells[i] = 0;
        for (i = 0; i < tracks.length; i++) {
            var tr = tracks[i];
            var list = decodeCells(layer === 'death' ? tr.d : layer === 'spawn' ? tr.s : tr.p);
            for (j = 0; j < list.length; j++) {
                var bx = Math.floor(list[j][0] * res / GRID), by = Math.floor(list[j][1] * res / GRID);
                var k = by * res + bx;
                cells[k]++;
                total++;
                if (cells[k] > max) max = cells[k];
            }
        }
        return { res: res, cells: cells, max: max, total: total };
    }
    /* ------------------------------------------------------------------ records
     * Game record (schema 1), one per life:
     *   v      schema version            src   'lm' recorded here, 'mh' read from the old match history
     *   t      death time (ms)           ms    time alive (ms)
     *   peak   best mass of the life     end   mass in the last update before the death
     *   srv    server host (no tokens)   mode  game mode text     st  server type
     *   map    map size (world units)    bestPos / lastPos  best and last leaderboard place (0 = not listed)
     *   first  ms spent in 1st place     spl   split count (grouped, see SPLIT_GROUP)
     *   splBad splits that lost over 20 % within 5 s       splLoss  average loss after a split (0-1)
     *   cov    visited cells of an 8x8 map grid (0-64)     edge     share of samples near the border (0-1)
     *   n      position samples          loss20  mass lost in the final 20 s as a share of the peak (0-1)
     * Track record (schema 1), the last MAX_TRACKS lives: { v, t, map, shape 's'|'c', p, s, d } with
     * p = position samples, s = spawn cell, d = death cell, each 2 characters of ALPH per cell.
     * slot (2-54, absent for the main player): a multibox unit's life. It has only its time alive and
     * best mass (no positions, splits, leaderboard or final mass are measured for a unit), so its
     * other numbers are 0 and it is no traced life (traced()). */
    /* a stored record (untrusted JSON, checked field by field) */
    function sanitizeGame(r: unknown): AnGame | null {
        if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
        var rec: Record<string, unknown> = Object(r), t = num(rec['t'], 0, 4102444800000, 0);
        if (!t) return null;
        /* the src 'lm' fields are set below */
        var g =  (({
            v: SCHEMA, src: rec['src'] === 'mh' ? 'mh' : 'lm', t: t,
            ms: Math.round(num(rec['ms'], 0, 6 * 3600000, 0)),
            peak: Math.round(num(rec['peak'], 0, 1e9, 0)),
            srv: str(rec['srv'], 80), mode: str(rec['mode'], 30), st: str(rec['st'], 20)
        }) as AnGame);
        if (g.src === 'lm') {
            g.end = Math.min(g.peak, Math.round(num(rec['end'], 0, 1e9, 0)));
            g.map = Math.round(num(rec['map'], 0, 1e7, 0));
            g.bestPos = Math.round(num(rec['bestPos'], 0, 1000, 0));
            g.lastPos = Math.round(num(rec['lastPos'], 0, 1000, 0));
            g.first = Math.round(num(rec['first'], 0, g.ms, 0));
            g.spl = Math.round(num(rec['spl'], 0, 100000, 0));
            g.splBad = Math.min(g.spl, Math.round(num(rec['splBad'], 0, 100000, 0)));
            g.splLoss = g.spl ? num(rec['splLoss'], 0, 1, 0) : 0;
            /* Old records have no coverage evidence. Keep their original counters, but do not
             * interpret them as observed outcomes. Only an explicit count can establish coverage. */
            if (typeof rec['splKnown'] === 'number' && Number.isInteger(rec['splKnown']) && rec['splKnown'] >= 0 && rec['splKnown'] <= g.spl) {
                g.splKnown = rec['splKnown'];
                g.splBad = Math.min(g.splKnown, g.splBad);
                if (!g.splKnown) g.splLoss = 0;
            }
            g.cov = Math.round(num(rec['cov'], 0, 64, 0));
            g.edge = num(rec['edge'], 0, 1, 0);
            g.n = Math.round(num(rec['n'], 0, MAX_SAMPLES, 0));
            g.loss20 = num(rec['loss20'], 0, 1, 0);
        }
        var sl = Math.floor(num(rec['slot'], 0, 99, 0));
        /* #240: as many slots as profiles (2-54) */
        if (sl >= 2 && sl <= 54) g.slot = sl;
        /* mk: the game mode kind (MODE_KEYS), recorded since the Coach keeps baselines per mode;
         * older records have none and are read from st and mode (modeKind) */
        if (typeof rec['mk'] === 'string' && MODE_KEYS.indexOf(rec['mk']) !== -1) g.mk = rec['mk'];
        /* ap: autoplay ran during the life (#259: an assisted life, never a manual career record) */
        if (rec['ap'] === 1) g.ap = 1;
        return g;
    }
    /* a life recorded here with its whole trace (positions, splits, leaderboard, final mass): the
     * Coach, the top-10 share and the leaderboard objective use only these */
    function traced(g: AnGame) { return g.src === 'lm' && !g.slot; }
    /* ------------------------------------------------------------------ game modes
     * The Coach and the daily objectives compare a game only with games of the same kind:
     * agar.io FFA, Teams, Experimental, Party and Battle Royale, Expanding Land ('el'), a private
     * server and each other supported server type (its serverType). */
    var CLONES: Record<string, string> = { agar2: 'Agar2', deltio: 'Delt.io', garix: 'Garix', imsolo: 'Imsolo', senpa: 'Senpa', sigmally: 'Sigmally' };
    var MODE_KEYS = ['ffa', 'teams', 'exp', 'party', 'br', 'el', 'private'].concat(Object.keys(CLONES));
    var MODE_VALUE: Record<string, string> = { ffa: 'ffa', teams: 'teams', experimental: 'exp', party: 'party', battleroyale: 'br' };
    /* the agar.io mode names of the language packs, read when an old record has only the name */
    var MODE_TEXT = [['br', 'agario.page_gamemode_battle_royale'], ['exp', 'agario.page_gamemode_experimental'],
        ['party', 'agario.page_party'], ['teams', 'agario.page_gamemode_teams'], ['ffa', 'agario.page_gamemode_ffa']];
    /* parts of those names in the 16 languages (a record keeps the name in the language of its day) */
    var MODE_WORDS: Array<[string, string[]]> = [
        ['br', ['battle', 'royal', 'باتل', '大逃殺', 'королевская', 'バトル']],
        ['exp', ['experim', 'expérim', 'πειραμ', 'експер', 'تجريب', '實驗', 'экспер', 'deney', 'eksper', '実験', 'speriment']],
        ['party', ['party', 'grupo', 'groupe', 'парти', 'пати', 'بارتي', '組隊', 'parti', 'パーティー']],
        ['teams', ['team', 'ομάδ', 'equip', 'équipe', 'отбор', 'فرق', '團隊', 'команд', 'takım', 'drużyn', 'squadr', 'チーム']]
    ];
    /* the mass and time scale of a mode against FFA: Teams and Experimental games grow bigger,
     * Battle Royale rounds are short */
    var MODE_MASS =  (({ teams: 1.5, exp: 1.5, br: 0.5 }) as Record<string, number>), MODE_TIME =  (({ br: 0.5 }) as Record<string, number>);
    function modeFromText(text: unknown, fallback = 'ffa'): string {
        var s = String(text || '').trim().toLowerCase(), i, j;
        if (!s) return fallback;
        var v = s.replace(/^:/, '');
        if (Object.prototype.hasOwnProperty.call(MODE_VALUE, v)) return MODE_VALUE[v];
        if (typeof window.lmT === 'function') {
            for (i = 0; i < MODE_TEXT.length; i++) {
                var n = window.lmT(MODE_TEXT[i][1]);
                if (typeof n === 'string' && n && n !== MODE_TEXT[i][1] && n.toLowerCase() === s) return MODE_TEXT[i][0];
            }
        }
        if (s === 'tim') return 'teams';
        for (i = 0; i < MODE_WORDS.length; i++) for (j = 0; j < MODE_WORDS[i][1].length; j++) if (s.indexOf(MODE_WORDS[i][1][j]) !== -1) return MODE_WORDS[i][0];
        return fallback;
    }
    function modeKind(g: AnGame | null | undefined): string {
        if (!g) return 'ffa';
        /* a missing mk: indexOf gives -1 */
        if (MODE_KEYS.indexOf(((g.mk) as string)) !== -1) return  ((g.mk) as string);
        if (g.st === 'expandingland') return 'el';
        if (g.st === 'private') return 'private';
        if (CLONES.hasOwnProperty(g.st)) return g.st;
        return modeFromText(g.mode);
    }
    function modeName(k: string) {
        if (k === 'el') return 'Expanding Land';
        if (k === 'private') return TF('misc.page.private');
        if (CLONES.hasOwnProperty(k)) return CLONES[k];
        for (var i = 0; i < MODE_TEXT.length; i++) if (MODE_TEXT[i][0] === k) return TF(MODE_TEXT[i][1]);
        return k;
    }
    /* a stored track (untrusted JSON, checked field by field) */
    function sanitizeTrack(r: unknown): AnTrack | null {
        if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
        var rec: Record<string, unknown> = Object(r);
        var t = num(rec['t'], 0, 4102444800000, 0);
        if (!t || !validCells(rec['p'], MAX_SAMPLES * 2)) return null;
        return {
            v: SCHEMA, t: t, map: Math.round(num(rec['map'], 0, 1e7, 0)), shape: rec['shape'] === 'c' ? 'c' : 's', p: rec['p'],
            s: validCells(rec['s'], 2) ? rec['s'] : '', d: validCells(rec['d'], 2) ? rec['d'] : '',
            frame: rec['frame'] === 'server' ? 'server' : 'legacy'
        };
    }
    /* { v: 1, games: [...] }; anything else (other version, broken JSON) reads as empty.
     * P0 fix: a schema version bump used to wipe all history. Now migrate old data
     * by re-validating each entry through the clean function instead of discarding. */
    /* broken (#212): told the stored text when it is not JSON or has no list in field (it reads as empty) */
    function parseStore<R extends { t: number }>(raw: unknown, field: string, clean: (r: unknown) => R | null, cap: number, broken?: (text: string) => void): R[] {
        var out: R[] = [], listed = false;
        try {
            /* a parsed JSON value (or the stored value): read only after the object check below */
            var o: Record<string, unknown> | null = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (o && typeof o === 'object') {
                /* Accept current schema or attempt migration from any older version */
                listed = Array.isArray(o[field]);
                var arr = Array.isArray(o[field]) ? o[field] : [];
                for (var i = 0; i < arr.length; i++) { var c = clean(arr[i]); if (c) out.push(c); }
            }
        } catch (e) { out = []; }
        if (broken && typeof raw === 'string' && raw && !listed) broken(raw);
        out.sort(function (a, b) { return a.t - b.t; });
        return out.length > cap ? out.slice(out.length - cap) : out;
    }
    /* old match history entries ({ t, mass, ms, killer, server, mode }) as schema 1 games */
    function fromMatchHistory(raw: unknown) {
        var out: AnGame[] = [];
        try {
            var o = typeof raw === 'string' ? JSON.parse(raw) : raw;
            if (!Array.isArray(o)) return out;
            for (var i = 0; i < o.length; i++) {
                /* a parsed JSON entry: its fields are read only after the object check */
                var r: Record<string, unknown> | null = o[i];
                if (!r || typeof r !== 'object') continue;
                var g = sanitizeGame({ src: 'mh', t: r['t'], ms: r['ms'], peak: r['mass'], srv: r['server'], mode: r['mode'], slot: r['slot'] });
                if (g) out.push(g);
            }
        } catch (e) { }
        return out;
    }
    /* Both current P1 recorders use the same death timestamp (app-life-events.ts). Keep the
     * historical tolerance, but never let a weak/ambiguous match consume a stronger one or a
     * distinct life. Missing legacy metadata is unknown, not a contradiction (#146 RA-18-01). */
    function mergeGames(lm: AnGame[], legacy: AnGame[]) {
        type Pair = { a: number; b: number; death: number; start: number };
        type Best = { pair: Pair; tied: boolean };
        var pairs: Pair[] = [], usedLm: boolean[] = [], usedLegacy: boolean[] = [];
        /* Both recorders store host-only names; do not infer server identity from a mode or room. */
        var host = function (g: AnGame) { return (g.srv || '').trim().toLowerCase().replace(/\.$/, ''); };
        var mode = function (g: AnGame) { return modeFromText(g.mode, ''); };
        var ah = lm.map(host), bh = legacy.map(host), am = lm.map(mode), bm = legacy.map(mode);
        function choose(list: Best[], index: number, pair: Pair) {
            var old = list[index];
            if (!old || pair.death < old.pair.death || (pair.death === old.pair.death && pair.start < old.pair.start)) {
                list[index] = { pair: pair, tied: false };
            } else if (pair.death === old.pair.death && pair.start === old.pair.start) old.tied = true;
        }
        for (var i = 0; i < legacy.length; i++) {
            var b = legacy[i];
            for (var j = 0; j < lm.length; j++) {
                var a = lm[j], death = Math.abs(a.t - b.t), start = Infinity;
                if (death >= 3000 || (a.slot || 1) !== (b.slot || 1)) continue;
                if ((ah[j] && bh[i] && ah[j] !== bh[i]) || (am[j] && bm[i] && am[j] !== bm[i])) continue;
                if (a.ms > 0 && b.ms > 0) {
                    var aStart = a.t - a.ms, bStart = b.t - b.ms;
                    if (Math.max(aStart, bStart) >= Math.min(a.t, b.t)) continue;
                    start = Math.abs(aStart - bStart);
                    if (start > Math.max(3000, 0.25 * Math.max(a.ms, b.ms))) continue;
                }
                pairs.push({ a: j, b: i, death: death, start: start });
            }
        }
        /* Only a mutual, unique best match can discard a legacy row. Exact death times outrank
         * approximate ones, independent of order. Remove confirmed pairs before considering the
         * remaining candidates; the loop is bounded by the legacy history length (at most 50). */
        var matched: boolean;
        do {
            var bestLm: Best[] = [], bestLegacy: Best[] = [];
            pairs.forEach(function (pair) {
                if (usedLm[pair.a] || usedLegacy[pair.b]) return;
                choose(bestLm, pair.a, pair);
                choose(bestLegacy, pair.b, pair);
            });
            matched = false;
            bestLegacy.forEach(function (b) {
                var a = bestLm[b.pair.a];
                if (!b.tied && a && !a.tied && a.pair === b.pair) {
                    usedLm[b.pair.a] = usedLegacy[b.pair.b] = true;
                    matched = true;
                }
            });
        } while (matched);
        var out = lm.concat(legacy.filter(function (_b, i) { return !usedLegacy[i]; }));
        out.sort(function (a, b) { return a.t - b.t; });
        return out;
    }
    /* ------------------------------------------------------------------ dashboard aggregation */
    function summary(list: AnGame[]): AnSummary {
        var lm = list.filter(function (g) { return traced(g); });
        return {
            games: list.length,
            avgPeak: Math.round(avg(list.map(function (g) { return g.peak; }))),
            avgMs: Math.round(avg(list.map(function (g) { return g.ms; }))),
            /* "top-10 finish": still in the top 10 of the leaderboard at the last update before the death */
            top10: lm.length ? lm.filter(function (g) { return g.lastPos > 0 && g.lastPos <= 10; }).length / lm.length : null
        };
    }
    /* best modes: highest average peak mass; with any group of 2+ games, single games are left out */
    function groupBest(games: AnGame[], key: 'mode' | 'srv' | 'st') {
        var m = ((Object.create(null)) as Record<string, { name: string, n: number, sum: number }>), list = (([] as Array<{ name: string, n: number, sum: number }>));
        games.forEach(function (g) {
            var k = g[key];
            if (!k) return;
            if (!m[k]) { m[k] = { name: k, n: 0, sum: 0 }; list.push(m[k]); }
            m[k].n++;
            m[k].sum += g.peak;
        });
        var min = list.some(function (x) { return x.n >= 2; }) ? 2 : 1;
        return list.filter(function (x) { return x.n >= min; })
            .map(function (x) { return { name: x.name, n: x.n, avgPeak: Math.round(x.sum / x.n) }; })
            .sort(function (a, b) { return b.avgPeak - a.avgPeak || b.n - a.n; })
            .slice(0, 3);
    }
    /* Mass per minute = sum of peak masses / sum of minutes alive, over lives of 10 s or more
     * (a ratio of sums, so a few very short lives cannot inflate it). */
    /* the all-time bests (lmPersonalBests): not a number counts as 0 */
    function aggregate(games: AnGame[], now: number, extraBest?: unknown, extraMs?: unknown) {
        var res =  ((summary(games)) as AnAggregate); /* the rest is set below */
        res.highest = Math.max(maxOf(games.map(function (g) { return g.peak; })), Number(extraBest) || 0);
        /* the longest life: of the stored games or the all-time personal best */
        res.longest = Math.max(maxOf(games.map(function (g) { return g.ms; })), Number(extraMs) || 0);
        var sumPeak = 0, sumMin = 0, first = 0;
        games.forEach(function (g) {
            if (g.ms >= 10000) { sumPeak += g.peak; sumMin += g.ms / 60000; }
            if (traced(g)) first += g.first;
        });
        res.perMin = sumMin > 0 ? Math.round(sumPeak / sumMin) : 0;
        res.firstMs = first;
        /* no best servers: an agar.io game host (live-arena-<token>) changes with almost every join */
        res.modes = groupBest(games, 'mode');
        /* 8 calendar weeks, oldest first; a week without games has n 0 */
        var starts = [weekStart(now)];
        for (var k = 1; k < 8; k++) starts.push(weekStart(starts[k - 1] - DAY / 2));
        starts.reverse();
        res.weeks = starts.map(function (s, i) {
            var e = i + 1 < starts.length ? starts[i + 1] : Infinity;
            var list = games.filter(function (g) { return g.t >= s && g.t < e; });
            return { start: s, n: list.length, avgPeak: Math.round(avg(list.map(function (g) { return g.peak; }))) };
        });
        var w0 = starts[7], w1 = starts[6];
        res.thisWeek = summary(games.filter(function (g) { return g.t >= w0; }));
        res.lastWeek = summary(games.filter(function (g) { return g.t >= w1 && g.t < w0; }));
        return res;
    }
    /* ------------------------------------------------------------------ Coach
     * Scores are 0-100 (null = no data for that part):
     *   survival  = 100 * (1 - e^(-minutes / 5))           1 min 18, 5 min 63, 10 min 86, 20 min 98
     *   growth    = 100 * log10(1 + rate / 50) / 2          rate = peak mass / max(minutes alive, 0.5);
     *                                                       50/min 15, 500/min 52, 5000/min and more 100
     *   splits    = 100 * (1 - 2 * average split loss)      split loss = share of the mass at the split that
     *                                                       was gone 0-5 s later (dying in that time = 100 %);
     *                                                       50 % average loss or more scores 0; null without splits
     *   movement  = 100 * (0.6 * coverage + 0.4 * (1 - min(1, edge / 0.5)))
     *                coverage = visited cells of an 8x8 map grid / min(24, 3 + 3 * minutes), at most 1;
     *                edge = share of position samples in the outer 6 % of the map; null under 5 samples
     *   retention = 100 * end mass / peak mass              end mass = mass in the last update before the death
     *   overall   = rounded average of the parts that have a value
     * Old match history games have no positions, splits or end mass: only survival and growth. */
    var PARTS: AnScoreKey[] = ['survival', 'growth', 'splits', 'movement', 'retention'];
    function knownSplits(g: AnGame): number { return g.splKnown || 0; }
    function coachScores(g: AnGame): AnScores {
        var min = g.ms / 60000, s =  (({}) as AnScores); /* filled below */
        s.survival = Math.round(100 * (1 - Math.exp(-min / 5)));
        /* P1 fix #50: cap the time denominator to 5 minutes so long domination runs
         * are not penalized. Without this, rate = peak/minutes decreases as the player
         * survives longer, even if they maintained high mass throughout. */
        var rate = g.peak / Math.max(Math.min(min, 5), 0.5);
        s.growth = Math.round(100 * clamp01(Math.log(1 + rate / 50) / Math.LN10 / 2));
        var lm = traced(g);
        s.splits = lm && knownSplits(g) > 0 ? Math.round(100 * clamp01(1 - 2 * g.splLoss)) : null;
        if (lm && g.n >= 5) {
            var cover = Math.min(1, g.cov / Math.min(24, 3 + 3 * min));
            s.movement = Math.round(100 * (0.6 * cover + 0.4 * (1 - Math.min(1, g.edge / 0.5))));
        } else s.movement = null;
        s.retention = lm && g.peak > 0 ? Math.round(100 * clamp01(g.end / g.peak)) : null;
        var have = PARTS.map(function (k) { return s[k]; }).filter(function (v) { return v !== null; });
        s.overall = have.length ? Math.round(avg(((have) as number[]))) : 0; /* nulls filtered out */
        s.rate = Math.round(rate);
        return s;
    }
    /* averages of the up to 10 games before game index i (scores, time alive, growth rate) */
    function recentAverages(games: AnGame[], i: number, count?: number, only?: (g: AnGame) => boolean): AnRecent {
        count = count || 10;
        /* only: which earlier games count (the Coach passes the same mode's own lives) */
        var prev = only ? games.slice(0, i).filter(only) : games.slice(0, i);
        prev = prev.slice(Math.max(0, prev.length - count));
        var out =  (({ n: prev.length }) as AnRecent); /* filled below */
        var sc = prev.map(coachScores);
        PARTS.concat(['overall', 'rate']).forEach(function (k) {
            var v = sc.map(function (s) { return s[k]; }).filter(function (x) { return x !== null; });
            out[k] = v.length ? Math.round(avg(((v) as number[]))) : null; /* nulls filtered out */
        });
        out.ms = prev.length ? Math.round(avg(prev.map(function (g) { return g.ms; }))) : null;
        return out;
    }
    function pct(f: number) { return Math.round(f * 100); }
    /* ------------------------------------------------------------------ player profile
     * From the player's own stored games only (lives of the main player; a multibox unit's life is
     * left out). Per game mode (modeKind): the last 50 lives give the median and better-quarter peak
     * mass and the median minutes alive. The skill tier 0-4 (new, developing, good, strong, top)
     * counts the anchors those three numbers reach (FFA scale; x MODE_MASS / MODE_TIME of the mode)
     * and takes the rounded average: median peak 1,500 / 4,000 / 9,000 / 18,000, better quarter
     * 3,000 / 8,000 / 15,000 / 30,000, median minutes 2 / 4 / 7 / 12. Under 5 lives in a mode it
     * takes the tier of the most played mode with 5+ lives (est), with none it is null.
     * Sessions: lives with less than 30 min between a death and the next spawn; a player whose
     * median session (of the last 20) lasts 60 min or more, or holds 12+ lives, plays long sessions. */
    var TIER_PEAK = [1500, 4000, 9000, 18000], TIER_TOP = [3000, 8000, 15000, 30000], TIER_MIN = [2, 4, 7, 12];
    var MIN_MODE_N = 5, SESSION_GAP = 30 * 60000, LONG_SESSION = 60 * 60000, LONG_SESSION_N = 12;
    function own(g: AnGame) { return !g.slot; }
    function modeStats(list: AnGame[]): AnModeStats {
        var r = list.slice(-DAILY_RECENT);
        var peaks = sortNum(r.map(function (g) { return g.peak; })), mins = sortNum(r.map(function (g) { return g.ms / 60000; }));
        return { n: r.length, medPeak: quantile(peaks, 0.5), topPeak: quantile(peaks, 0.75), medMin: quantile(mins, 0.5), maxPeak: peaks.length ? peaks[peaks.length - 1] : 0 };
    }
    function tierOf(st: AnModeStats, mode: string) {
        if (st.n < MIN_MODE_N) return null;
        var fm = MODE_MASS[mode] || 1, ft = MODE_TIME[mode] || 1, p = 0;
        for (var i = 0; i < 4; i++) {
            if (st.medPeak >= TIER_PEAK[i] * fm) p++;
            if (st.topPeak >= TIER_TOP[i] * fm) p++;
            if (st.medMin >= TIER_MIN[i] * ft) p++;
        }
        return Math.round(p / 3);
    }
    /* sessions of the given lives (oldest first): { start, end, n }. Taken in order of their start, so
     * a long life (another Multibox unit) that bridges two runs of lives joins them into one session:
     * sessions never overlap (#146 LM-CONCEPT-ANALYTICS-02) */
    function sessionsOf(games: AnGame[]) {
        var out =  (([]) as AnSession[]), cur =  ((null) as AnSession | null);
        games.slice().sort(function (a, b) { return (a.t - a.ms) - (b.t - b.ms); }).forEach(function (g) {
            var start = g.t - g.ms;
            if (!cur || start - cur.end > SESSION_GAP) { cur = { start: start, end: g.t, n: 0 }; out.push(cur); }
            cur.n++;
            if (g.t > cur.end) cur.end = g.t;
            if (start < cur.start) cur.start = start;
        });
        return out;
    }
    /* mode: the mode to fit (the one played now); without it the most played of the last 50 lives */
    function playerProfile(games: AnGame[], mode?: string) {
        var mine = games.filter(own), by =  (({}) as Record<string, AnGame[]>), count =  (({}) as Record<string, number>), most = '', i;
        mine.forEach(function (g) { var k = modeKind(g); (by[k] = by[k] || []).push(g); });
        mine.slice(-DAILY_RECENT).forEach(function (g) {
            var k = modeKind(g);
            count[k] = (count[k] || 0) + 1;
            if (!most || count[k] > count[most]) most = k;
        });
        /* a missing mode: indexOf gives -1 */
        mode = MODE_KEYS.indexOf(((mode) as string)) !== -1 ?  ((mode) as string) : most || 'ffa';
        var list = by[mode] || [], st = modeStats(list), tier = tierOf(st, mode), est = false;
        if (tier === null) {
            var order = Object.keys(by).sort(function (a, b) { return by[b].length - by[a].length; });
            for (i = 0; i < order.length && tier === null; i++) {
                if (order[i] === mode) continue;
                tier = tierOf(modeStats(by[order[i]]), order[i]);
                est = tier !== null;
            }
        }
        var ss = sessionsOf(games).slice(-20);
        var sMs = quantile(sortNum(ss.map(function (x) { return x.end - x.start; })), 0.5), sN = quantile(sortNum(ss.map(function (x) { return x.n; })), 0.5);
        return {
            mode: mode, most: most, tier: tier, est: est, list: list, stats: st, other: mine.length > list.length,
            session: { n: ss.length, ms: Math.round(sMs), games: Math.round(sN) },
            long: ss.length >= 2 && (sMs >= LONG_SESSION || sN >= LONG_SESSION_N)
        };
    }
    /* What the Coach knows about game index i beside the game itself: its mode, the player's tier,
     * the recent averages of the same mode, the pattern of early deaths and of time held in 1st
     * place, and the current session (for results dropping late in a long session). */
    function coachContext(games: AnGame[], i: number): AnContext {
        var g = games[i], mode = modeKind(g), ft = MODE_TIME[mode] || 1;
        var same = function (x: AnGame) { return own(x) && modeKind(x) === mode; };
        var prof = playerProfile(games.slice(0, i), mode);
        var cx =  (({ mode: mode, tier: prof.tier, prof: prof, rec: recentAverages(games, i, 10, same) }) as AnContext); /* early, top, session: below */
        var last = games.slice(0, i).filter(same).slice(-19).concat([g]);
        cx.early = { n: last.length, k: last.filter(function (x) { return x.ms < 60000 * ft; }).length, ms: 60000 * ft };
        var tr = last.filter(traced), reach = tr.filter(function (x) { return x.bestPos >= 1 && x.bestPos <= 3; });
        var firstSum = 0;
        reach.forEach(function (x) { firstSum += x.first; });
        cx.top = { n: tr.length, k: reach.length, avgFirst: reach.length ? firstSum / reach.length : 0 };
        /* the session that ends with this game (any mode), and its lives of this mode */
        var j = i;
        while (j > 0 && (games[j].t - games[j].ms) - games[j - 1].t <= SESSION_GAP) j--;
        var sess = games.slice(j, i + 1).filter(same);
        cx.session = { span: g.t - (games[j].t - games[j].ms), lives: sess };
        return cx;
    }
    /* the line drops in the second half of a long session: the last 4 lives of the mode against its
     * first half, peak mass or time alive 30 % lower, after 8+ lives and 60+ min */
    function fatigue(cx: AnContext | null | undefined) {
        var L = cx && cx.session && cx.session.lives;
        /* L is set only with cx */
        if (!L || L.length < 8 ||  ((cx) as AnContext).session.span < LONG_SESSION) return null;
        var first = L.slice(0, Math.floor(L.length / 2)), last = L.slice(-4);
        var pk =  function (a: AnGame[]) { return avg(a.map(function (x) { return x.peak; })); }, ms =  function (a: AnGame[]) { return avg(a.map(function (x) { return x.ms; })); };
        var p0 = pk(first), p1 = pk(last), m0 = ms(first), m1 = ms(last);
        if (!(p0 > 0) || !(m0 > 0)) return null;
        var drop = Math.max(1 - p1 / p0, 1 - m1 / m0);
        return drop >= 0.3 ? { n: last.length, peak: p1, drop: drop } : null;
    }
    /* Suggestions, deterministic: problems in a fixed order (at most 3), then good news, then a tip for
     * the lowest part, so a report has 2-4 lines. Each line is [key, values] for the text table
     * (tipText). cx (coachContext) fits them to the player: recent averages of the same mode only,
     * early deaths that repeat, a late-session drop, time held in 1st for strong players, advanced
     * tips for strong players and a Teams tip; without cx the lines compare with rec alone. */
    function coachSuggestions(g: AnGame, s: AnScores, rec: AnRecent, cx?: AnContext): AnTip[] {
        var bad =  (([]) as AnTip[]), good =  (([]) as AnTip[]), min = g.ms / 60000, lm = traced(g);
        if (cx) rec = cx.rec;
        var strong = !!cx && cx.tier !== null && cx.tier >= 3;
        var finalLoss = lm && g.peak >= 200 && g.loss20 >= 0.25;
        if (finalLoss) bad.push(['sgFinal', [pct(g.loss20)]]);
        if (lm && knownSplits(g) >= 2 && g.splLoss >= 0.2) bad.push(['sgSplits', [g.splBad, knownSplits(g), pct(g.splLoss)]]);
        /* early deaths (first minute, 30 s in Battle Royale) in 35 % or more of the last 8-20 lives of the mode, this one too */
        var early = cx && cx.early.n >= 8 && g.ms < cx.early.ms && cx.early.k / cx.early.n >= 0.35;
        /* early, tired and strong are set only with cx */
        if (early) bad.push(['pkg.coachfit.early', [ ((cx) as AnContext).early.k, ((cx) as AnContext).early.n, modeName(((cx) as AnContext).mode), Math.round(((cx) as AnContext).early.ms / 1000)]]);
        if (lm && g.n >= 20 && g.edge >= 0.35) bad.push(['sgEdge', [pct(g.edge)]]);
        if (lm && g.n >= 20 && min >= 3 && g.cov / Math.min(24, 3 + 3 * min) < 0.4) bad.push(['sgCoverage', [Math.round(g.cov / 64 * 100)]]);
        /* rec.n >= 3: the averages have values */
        if (!early && rec.n >= 3 &&  ((rec.ms) as number) > 0 && g.ms < 0.6 *  ((rec.ms) as number)) bad.push(['sgShort', [pct(1 - g.ms /  ((rec.ms) as number)), fmtDur(rec.ms, true)]]);
        if (rec.n >= 3 &&  ((rec.rate) as number) > 0 && s.rate < 0.7 *  ((rec.rate) as number)) bad.push(['sgGrowth', [fmtNum(s.rate), fmtNum(rec.rate)]]);
        var tired = fatigue(cx);
        if (tired) bad.push(['pkg.coachfit.fatigue', [tired.n, fmtNum(tired.peak), pct(tired.drop), fmtDur(((cx) as AnContext).session.span, true)]]);
        /* strong players who often reach the top 3 but hold 1st only briefly */
        if (strong && lm && g.bestPos >= 1 && g.bestPos <= 3 && g.first < 20000 &&  ((cx) as AnContext).top.n >= 8 &&  ((cx) as AnContext).top.k /  ((cx) as AnContext).top.n >= 0.3 &&  ((cx) as AnContext).top.avgFirst < 20000)
            bad.push(['pkg.coachfit.holdTop', [pct(((cx) as AnContext).top.k /  ((cx) as AnContext).top.n), fmtDur(((cx) as AnContext).top.avgFirst, true)]]);
        if (lm && s.retention !== null && s.retention < 50 && !finalLoss) bad.push(['sgRetention', [s.retention]]);
        if (lm && g.first >= 30000) good.push(['sgFirst', [fmtDur(g.first, true)]]);
        if (rec.n >= 3 && rec.overall !== null && s.overall >= rec.overall + 10) good.push(['sgBetter', [s.overall - rec.overall]]);
        var out = bad.slice(0, 3).concat(good).slice(0, 4);
        if (out.length < 2) {
            var low =  ((null) as AnScoreKey | null);
            /* low: a part with a value */
            PARTS.forEach(function (k) { if (s[k] !== null && (low === null ||  ((s[k]) as number) <  ((s[low]) as number))) low = k; });
            var part = low && low.charAt(0).toUpperCase() + low.slice(1);
            var tip = low && (cx && cx.mode === 'teams' && (low === 'survival' || low === 'retention') ? 'pkg.coachfit.tipTeams'
                : strong ? 'pkg.coachfit.adv' + part : 'sgTip' + part);
            if (tip && !out.some(function (x) { return x[0] === tip; })) out.push([tip, []]);
        }
        if (out.length < 2) out.push(cx && rec.n < 3 && cx.prof.other ? ['pkg.coachfit.keepMode', [modeName(cx.mode)]] : ['sgKeep', []]);
        return out;
    }
    /* a suggestion line in the chosen language (keys of pkg-coachfit.json are full keys) */
    function tipText(x: AnTip) { return x[0].indexOf('pkg.') === 0 ? TF(x[0], x[1]) : T(x[0], x[1]); }
    /* the profile line of the Coach: mode, tier and the usual session */
    var TIER_KEYS = ['tierNew', 'tierDeveloping', 'tierGood', 'tierStrong', 'tierTop'];
    function profileText(p: AnProfile | null | undefined) {
        if (!p || p.tier === null) return '';
        var t = TF('pkg.coachfit.' + TIER_KEYS[p.tier]);
        if (p.session.n < 2) return modeName(p.mode) + ' · ' + t;
        return TF('pkg.coachfit.profile', [modeName(p.mode), t, fmtDur(p.session.ms, true), p.session.games]);
    }
    /* ------------------------------------------------------------------ objectives
     * Objective: { id, type, target } (daily) or { id, type, target, since } (custom); big also has mass.
     * Types: mass (reach target peak mass in one game), survive (live target minutes in one game),
     * top (reach place target or better), games (play target games), beatAvg (peak mass above target,
     * the average peak when the objective was made), big (target games that each reach mass),
     * playtime (target minutes alive in all games together). Progress counts games from the start of
     * the day (daily) or from `since` (custom). */
    var GOAL_TYPES = ['mass', 'survive', 'top', 'games', 'beatAvg', 'big', 'playtime'];
    var GOAL_MAX: Record<string, number> = { mass: 1e7, survive: 360, top: 100, games: 100, beatAvg: 1e9, big: 100, playtime: 1440 };
    /* a stored objective (untrusted JSON, checked field by field) */
    function sanitizeGoal(r: unknown, custom: boolean): AnGoal | null {
        if (!r || typeof r !== 'object') return null;
        var rec: Record<string, unknown> = Object(r);
        if (typeof rec['type'] !== 'string' || GOAL_TYPES.indexOf(rec['type']) === -1) return null;
        var target = Number(rec['target']);
        if (!(target >= 1)) return null;
        target = Math.round(Math.min(target, GOAL_MAX[rec['type']]));
        var g: AnGoal = { id: str(rec['id'], 40) || (rec['type'] + ':' + target), type: rec['type'], target: target };
        if (rec['type'] === 'big') {
            g.mass = Math.round(num(rec['mass'], 0, 1e9, 0));
            if (!(g.mass >= 1)) return null;
        }
        if (custom) g.since = num(rec['since'], 0, 4102444800000, 0);
        if (typeof rec['mk'] === 'string' && MODE_KEYS.indexOf(rec['mk']) !== -1) g.mk = rec['mk'];
        return g;
    }
    /* Daily objectives fitted to the player (playerProfile), from their own last 50 lives of one game
     * mode (the mode played now, else the most played one; each objective keeps it in mk and counts
     * only that mode's games), so they are a real step up for strong players and reachable for new ones:
     *   big      = (median games per day) / 2 games, at most 10 (15 for long-session players), each
     *              reaching the median peak mass
     *   mass     = peak mass at the tier's quantile, at least the tier's factor x the average peak, at
     *              most the best peak of the mode (or the all-time best when it is the most played mode)
     *   survive  = minutes alive at the tier's quantile
     *   playtime = median minutes alive per day (days with games), in steps of 5
     *   top      = smallest of 1/3/5 not below the better quarter of best places, only when 25 % or
     *              more of the recorded games reached the leaderboard
     * Quantile / factor by tier 0-4: 0.6 / 1.1, 0.65 / 1.15, 0.75 / 1.25, 0.8 / 1.3, 0.85 / 1.35.
     * Minimums by tier (FFA; mass x MODE_MASS, minutes x MODE_TIME of the mode): mass 1,000 / 2,500 /
     * 5,000 / 8,000 / 12,000, big 2 x 500 / 2 x 1,200 / 3 x 2,500 / 3 x 4,000 / 3 x 6,000, survive
     * 2 / 3 / 5 / 6 / 8 min, playtime 10 / 20 / 30 / 45 / 60 min.
     * "big" is always one of the three; for long-session players "playtime" too; the others rotate
     * with the date. Under 5 lives in the mode: the tier's minimums when the tier is known from another
     * mode (never below 0.7 x the mode's best so far), else the all-time bests (pb { m, t }) with the good
     * player's minimums. */
    var DAILY_RECENT = 50;
    var TIER_Q = [0.6, 0.65, 0.75, 0.8, 0.85], TIER_K = [1.1, 1.15, 1.25, 1.3, 1.35];
    var FLOOR_MASS = [1000, 2500, 5000, 8000, 12000], FLOOR_BIG = [500, 1200, 2500, 4000, 6000], FLOOR_BIG_N = [2, 2, 3, 3, 3];
    var FLOOR_SURVIVE = [2, 3, 5, 6, 8], FLOOR_PLAYTIME = [10, 20, 30, 45, 60];
    /* Half-open elapsed intervals of recorded lives, clipped before union. Sessions intentionally
     * include idle gaps; playtime must not. Parallel slots never multiply elapsed time. */
    function playIntervals(games: AnGame[], from: number, to: number): Array<[number, number]> {
        var intervals: Array<[number, number]> = [];
        games.forEach(function (g) {
            var start = Math.max(from, g.t - g.ms), end = Math.min(to, g.t);
            if (Number.isFinite(start) && Number.isFinite(end) && end > start) intervals.push([start, end]);
        });
        intervals.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
        var union: Array<[number, number]> = [];
        intervals.forEach(function (iv) {
            var tail = union[union.length - 1];
            if (!tail || iv[0] > tail[1]) union.push(iv);
            else tail[1] = Math.max(tail[1], iv[1]);
        });
        return union;
    }
    function playtimeMs(games: AnGame[], from: number, to: number): number {
        return playIntervals(games, from, to).reduce(function (sum, iv) { return sum + iv[1] - iv[0]; }, 0);
    }
    function historicalPlayMinutes(games: AnGame[], mode: string): number[] {
        var matching = games.filter(function (g) { return modeKind(g) === mode; });
        var recent = matching.slice(-DAILY_RECENT);
        if (!recent.length) return [];
        /* Last 50 completed lives select the historical window; include all retained lives that
         * overlap its earliest calendar day (including an older long Multibox life). */
        var from = dayStart(Math.min.apply(null, recent.map(function (g) { return g.t - g.ms; })));
        var byDay: Record<string, number> = Object.create(null);
        playIntervals(matching, from, Infinity).forEach(function (iv) {
            for (var start = iv[0]; start < iv[1];) {
                var d = new Date(start);
                d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 1);
                var next = Math.min(iv[1], d.getTime()), key = dayKey(start);
                if (!(next > start)) break;
                byDay[key] = (byDay[key] || 0) + next - start;
                start = next;
            }
        });
        return Object.keys(byDay).sort().map(function (k) { return byDay[k] / 60000; });
    }
    /* opts: { mode } the mode played now */
    function generateDaily(games: AnGame[], key: string, pb?: { m?: unknown, t?: unknown } | null, opts?: { mode?: string | undefined }): AnGoal[] {
        var prof = playerProfile(games, opts && opts.mode), mode = prof.mode;
        var recent = prof.list.slice(-DAILY_RECENT);
        var T0 = prof.tier === null ? 2 : prof.tier, fm = MODE_MASS[mode] || 1, ft = MODE_TIME[mode] || 1;
        var fMass = FLOOR_MASS[T0] * fm, fBig = FLOOR_BIG[T0] * fm, fBigN = FLOOR_BIG_N[T0];
        var fSurv = Math.max(1, Math.round(FLOOR_SURVIVE[T0] * ft)), fPlay = FLOOR_PLAYTIME[T0];
        pb = pb || {};
        var pbM = num(pb.m, 0, 1e9, 0), pbMin = num(pb.t, 0, 6 * 3600000, 0) / 60000;
        var mk = function (type: string, target: number, mass?: number): AnGoal {
            var g: AnGoal = { id: key + ':' + type, type: type, target: Math.max(1, Math.round(Math.min(target, GOAL_MAX[type]))), mk: mode };
            if (type === 'big') g.mass = Math.max(1, Math.round(((mass) as number))); /* every 'big' call passes it */
            return g;
        };
        if (recent.length < MIN_MODE_N) {
            var bestHere = maxOf(recent.map(function (g) { return g.peak; })), longHere = maxOf(recent.map(function (g) { return g.ms / 60000; }));
            if (prof.tier !== null) {
                return [mk('big', fBigN, Math.max(fBig, niceFloor(bestHere * 0.35))),
                    mk('survive', Math.max(fSurv, Math.floor(longHere * 0.6))),
                    mk('mass', Math.max(fMass, niceFloor(bestHere * 0.7)))];
            }
            var best = Math.max(pbM, bestHere), longest = Math.max(pbMin, longHere);
            return [mk('big', fBigN, Math.max(fBig, niceFloor(best * 0.35))),
                mk('survive', Math.max(fSurv, Math.floor(longest * 0.6))),
                mk('mass', Math.max(fMass, niceFloor(best * 0.7)))];
        }
        var q = TIER_Q[T0], kf = TIER_K[T0];
        var peaks = sortNum(recent.map(function (g) { return g.peak; }));
        var mins = sortNum(recent.map(function (g) { return g.ms / 60000; }));
        var perDay =  (({}) as Record<string, number>), days =  (([]) as string[]);
        recent.forEach(function (g) {
            var k = dayKey(g.t);
            if (!perDay[k]) { perDay[k] = 0; days.push(k); }
            perDay[k]++;
        });
        var bigN = Math.max(fBigN, Math.min(prof.long ? 15 : 10, Math.round(quantile(sortNum(days.map(function (k) { return perDay[k]; })), 0.5) / 2)));
        var bigMass = Math.max(fBig, niceFloor(quantile(peaks, 0.5)));
        var cand = [];
        var massCap = Math.max(prof.most === mode ? pbM : 0, peaks[peaks.length - 1]);
        var play = mk('playtime', Math.max(fPlay, Math.floor(quantile(sortNum(historicalPlayMinutes(games, mode)), 0.5) / 5) * 5));
        cand.push(mk('mass', Math.max(fMass, niceFloor(Math.min(massCap, Math.max(quantile(peaks, q), avg(peaks) * kf))))));
        cand.push(mk('survive', Math.max(fSurv, Math.floor(quantile(mins, q)))));
        if (!prof.long) cand.push(play);
        var lm = recent.filter(function (g) { return traced(g); });
        var pos = sortNum(lm.map(function (g) { return g.bestPos; }).filter(function (p) { return p > 0; }));
        if (lm.length && pos.length >= Math.max(2, lm.length * 0.25)) {
            var qp = quantile(pos, 0.25), t = 5;
            [1, 3, 5].some(function (x) { if (x >= qp) { t = x; return true; } return false; });
            cand.push(mk('top', t));
        }
        var rot = hashStr(key) % cand.length, out = [mk('big', bigN, bigMass)];
        if (prof.long) out.push(play);
        for (var i = 0; i < cand.length && out.length < 3; i++) out.push(cand[(rot + i) % cand.length]);
        return out;
    }
    function goalProgress(goal: AnGoal, games: AnGame[], from: number, to = Date.now()) {
        var list = games.filter(function (g) { return g.t >= from && (!goal.mk || modeKind(g) === goal.mk); }), v = 0, done = false, frac = 0;
        if (goal.type === 'games') { v = list.length; frac = v / goal.target; done = v >= goal.target; }
        else if (goal.type === 'survive') { v = Math.floor(maxOf(list.map(function (g) { return g.ms; })) / 6000) / 10; frac = v / goal.target; done = v >= goal.target; }
        else if (goal.type === 'big') { v = list.filter(function (g) { return g.peak >=  ((goal.mass) as number); }).length; /* a 'big' objective has mass (sanitizeGoal) */ frac = v / goal.target; done = v >= goal.target; }
        else if (goal.type === 'playtime') {
            var eligible = games.filter(function (g) { return !goal.mk || modeKind(g) === goal.mk; });
            v = Math.floor(playtimeMs(eligible, from, to) / 6000) / 10; frac = v / goal.target; done = v >= goal.target;
        }
        else if (goal.type === 'top') {
            v = 0;
            list.forEach(function (g) { if (traced(g) && g.bestPos > 0 && (!v || g.bestPos < v)) v = g.bestPos; });
            done = v > 0 && v <= goal.target;
            frac = done ? 1 : 0;
        } else {
            v = maxOf(list.map(function (g) { return g.peak; }));
            frac = v / goal.target;
            done = goal.type === 'beatAvg' ? v > goal.target : v >= goal.target;
            if (!done && frac >= 1) frac = 0.99;
        }
        return { value: v, target: goal.target, frac: clamp01(frac), done: done };
    }
    /* ------------------------------------------------------------------ text
     * From the language packs (developers/i18n/src, keys modules.analytics.*): the chosen language,
     * else English. vals fill {0} {1} {2}. */
    var TP = 'modules.analytics.';
    function T(key: string, vals?: unknown[]) { return typeof window.lmT === 'function' ? window.lmT(TP + key, vals) : key; }
    /* texts by their full key (developers/i18n/src/pkg-rpm.json) */
    function TF(key: string, vals?: unknown[]) { return typeof window.lmT === 'function' ? window.lmT(key, vals) : key; }
    /* dates in the chosen language (zh is Traditional Chinese) */
    function locale() { var c = window.LMi18n && window.LMi18n.lang ? window.LMi18n.lang() : 'en'; return c === 'zh' ? 'zh-TW' : c; }
    function goalText(goal: AnGoal) {
        var t = goal.target;
        if (goal.type === 'mass') return T('gMass', [fmtNum(t)]);
        if (goal.type === 'survive') return T('gSurvive', [t]);
        if (goal.type === 'top') return t === 1 ? T('gTop1') : T('gTop', [t]);
        if (goal.type === 'games') return T('gGames', [t]);
        if (goal.type === 'big') return TF('pkg.coachobj.big', [t, fmtNum(goal.mass)]);
        if (goal.type === 'playtime') return TF('pkg.coachobj.playtime', [t]);
        return T('gBeatAvg', [fmtNum(t)]);
    }
    /* the one HTML escaper (utils/html-escape.js); this feature script can run before it loads: same output */
    var esc = (window.LM && window.LM.utils && window.LM.utils.escapeHtml) || function ( s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); }; /* owner: utils/html-escape.js */
    /* ------------------------------------------------------------------ storage */
    /* full or blocked storage: repeatedly halve the list until the write succeeds or list is empty.
     * P1 fix #52: original code only tried twice; a very large list may need several halvings. */
    /* #212: a key of this module (games, tracks, objectives) whose last read failed (the storage threw)
     * read as empty, so a write would replace the records that were not read: it waits until
     * lmUtil.lsWritable says the key now reads as not there (the new records stay for this session) */
    var unread: Record<string, boolean> = {};
    function readOwn(k: string): string | null { var rd = U.lsRead(k); unread[k] = !rd.ok; return rd.value; }
    function writable(k: string): boolean {
        if (!unread[k]) return true;
        if (!U.lsWritable(k)) return false;
        unread[k] = false;
        return true;
    }
    /* the number of records written (the newest ones of list: a halving keeps the newest), -1 when nothing was
     * (#265 CRIT-18: the caller knows which of its new records were really stored) */
    function lsSetList(k: string, field: string, list: unknown[]): number {
        if (!writable(k)) return -1;
        while (true) {
            var o =  (({ v: SCHEMA }) as Record<string, unknown>);
            o[field] = list;
            if (U.lsSetJson(k, o)) return list.length;
            if (list.length <= 1) return -1;
            list = list.slice(Math.floor(list.length / 2));
        }
    }
    /* A death is reported in the packet handler: its game and track records are made there, from the
     * state at the death, and wait here. flushPending() stores them and then shows the Coach toast and
     * the objectives (afterGames): about 250 ms later, at pagehide, or first thing when anything reads
     * the games, tracks or objectives (loadGames, loadTracks, loadGoals), so no reader sees them stale.
     * The pattern of the Hotkeys window's queueSave / flushSave (hotkeys-setup.js).
     * #265 CRIT-17: a write the storage refused (full, blocked, or a key that could not be read) keeps its records
     * for this session (the newest UNSAVED_GAMES / UNSAVED_TRACKS): the readers see them and the next flush (the next
     * death, pagehide) writes them again; nothing is retried on a read, so there is no loop. A crash or a storage that
     * never accepts again still loses them: they are only in memory. A write that fits only after the existing
     * halving keeps the newest records; the older ones of it were pruned on purpose (the quota) and are not kept.
     * #269: the store (window.lmStore) takes a write into its one document and writes that later, so a life counts as
     * stored for Legend Legacy only once lmStore.flush() confirms the write (as the profiles and Hotkeys Save do). A
     * refused flush keeps the store's own copy (no second write here) and the lives wait in unconfirmedGames (the
     * newest UNSAVED_GAMES): the next flush (the next death, pagehide) asks the store again and hands them over once it
     * confirms. This runs in the deferred flush or a reader, never in the packet handler; the hand-over waits for nothing. */
    var pendingGames: AnGame[] = [], pendingTracks: AnTrack[] = [], flushT: number | null = null;
    var unsavedGames: AnGame[] = [], unsavedTracks: AnTrack[] = [], UNSAVED_GAMES = 50, UNSAVED_TRACKS = 10;
    var unconfirmedGames: AnGame[] = [];
    function queueFlush() {
        if (flushT === null) flushT = setTimeout(flushPending, 250);
    }
    /* true once the store has written what it took (a storage without the store's batch writes at once) */
    function storeConfirmed(): boolean {
        var S = window.lmStore;
        try { return !S || typeof S.flush !== 'function' || S.flush() === true; } catch (e) { return false; }
    }
    function flushPending(retry?: boolean) {
        if (flushT !== null) { clearTimeout(flushT); flushT = null; }
        if (!pendingGames.length && !pendingTracks.length && !(retry === true && (unsavedGames.length || unsavedTracks.length || unconfirmedGames.length))) return;
        var games = pendingGames, tracks = pendingTracks;
        var gAll = unsavedGames.concat(games), tAll = unsavedTracks.concat(tracks);
        /* emptied first: the loads below (and a redraw by afterGames) find nothing waiting */
        pendingGames = [];
        pendingTracks = [];
        unsavedGames = [];
        unsavedTracks = [];
        var storedNew: AnGame[] = [];
        if (gAll.length) {
            var n = lsSetList(KEY_GAMES, 'games', loadGames().concat(gAll).slice(-MAX_GAMES));
            if (n < 0) unsavedGames = gAll.slice(-UNSAVED_GAMES);
            else storedNew = gAll.slice(Math.max(0, gAll.length - n));
        }
        if (tAll.length && lsSetList(KEY_TRACKS, 'tracks', loadTracks().concat(tAll).slice(-MAX_TRACKS)) < 0) unsavedTracks = tAll.slice(-UNSAVED_TRACKS);
        /* the Coach toast and the objectives once per record, when it is recorded (a write again later adds none) */
        if (games.length) afterGames(games);
        /* #259 LL-R04 / #265 CRIT-18: only the lives that were really stored go on (not the ones a halving pruned),
         * and only once the store confirms the write (#269) */
        var hand = unconfirmedGames.concat(storedNew);
        if (!hand.length) return;
        if (!storeConfirmed()) { unconfirmedGames = hand.slice(-UNSAVED_GAMES); return; }
        unconfirmedGames = [];
        /* #265: only the lives the stored list holds now (a merge with another tab's records keeps the newest MAX_GAMES) */
        var kept: Record<string, 1> = Object.create(null);
        parseStore(readOwn(KEY_GAMES), 'games', sanitizeGame, MAX_GAMES).forEach(function (g) { kept[gameId(g)] = 1; });
        hand = hand.filter(function (g) { return kept[gameId(g)] === 1; });
        if (hand.length) legacyHand(hand);
    }
    /* #265 CRIT-ANALYTICS-CONCURRENT-LOSS: a record's identity (a life: its source, death time, slot, length and peak;
     * a track: its death time, map and path length) */
    function gameId(g: AnGame): string { return [g.src, g.t, g.slot || 1, g.ms, g.peak].join('|'); }
    function trackId(r: AnTrack): string { return [r.t, r.map, r.p.length].join('|'); }
    /* the games and tracks sections when another tab wrote them while this tab had new records (lmStore.merge): this
     * tab's list, plus the other tab's records that this tab never read (base: what it last read or wrote). A record
     * this tab read and no longer has (pruned to the cap) stays out; one identity is kept once; the newest cap stay */
    function storeMerge<R extends { t: number }>(field: string, clean: (r: unknown) => R | null, cap: number, id: (r: R) => string) {
        return function (mine: unknown, theirs: unknown, base: unknown): unknown {
            var out = parseStore(mine, field, clean, cap), seen: Record<string, 1> = Object.create(null);
            out.forEach(function (r) { seen[id(r)] = 1; });
            parseStore(base, field, clean, Infinity).forEach(function (r) { seen[id(r)] = 1; });
            parseStore(theirs, field, clean, Infinity).forEach(function (r) { var k = id(r); if (!seen[k]) { seen[k] = 1; out.push(r); } });
            out.sort(function (a, b) { return a.t - b.t; });
            var o: Record<string, unknown> = { v: SCHEMA };
            o[field] = out.length > cap ? out.slice(out.length - cap) : out;
            return o;
        };
    }
    if (window.lmStore && typeof window.lmStore.merge === 'function') {
        window.lmStore.merge(KEY_GAMES, storeMerge('games', sanitizeGame, MAX_GAMES, gameId));
        window.lmStore.merge(KEY_TRACKS, storeMerge('tracks', sanitizeTrack, MAX_TRACKS, trackId));
    }
    /* #265 CRIT-16: the Legend Mod login when a life ended (its user and session; memory only, never stored with the
     * record or exported, no token): a life is career data of that login only, also when it is stored later */
    var lifeOwner = new WeakMap<AnGame, string>();
    function currentLogin(): LmLegacyLogin | null {
        var S = window.LM && window.LM.settings;
        try { var l = S && typeof S.cloudLogin === 'function' ? S.cloudLogin() : null; return l ? { user: l.user, auth: l.auth, session: String((l as { session?: string }).session || '') } : null; } catch (e) { return null; }
    }
    function ownerKey(l: LmLegacyLogin | null): string { return l ? l.user + '\n' + (l.session || '') : ''; }
    function markOwner(g: AnGame) { var k = ownerKey(currentLogin()); if (k) lifeOwner.set(g, k); }
    /* #259 Legend Legacy: the stored lives go to its career sync (on by default: the setting legendRanking, "Show
     * me in the Legend ranking") with the Legend Mod login that was current when they ended, and only while that login
     * is still the current one (CRIT-16; LL-R04: a later login never takes them; a life that ended signed out has no
     * career owner); its script loads on demand, after the games are stored, and nothing here waits */
    function legacyHand(stored: AnGame[]) {
        /* the setting (map-settings.ts legendRanking, on by default); read guarded as legend-legacy.ts enabled() does:
         * analytics can run where the settings global is not there yet (and the node fixtures have none).
         * Off: nothing is queued; only while a login is still enrolled on this device do the lives go on, so that
         * Legend Legacy withdraws its profile (LL-R27: the switch went off while signed out or without its script) */
        if (typeof defaultmapsettings === 'object' && defaultmapsettings && defaultmapsettings.legendRanking === false) {
            var c = U.lsGetJson ? U.lsGetJson('lmLegacyConsent') as { users?: Record<string, unknown> } | null : null;
            if (!c || !c.users || typeof c.users !== 'object' || !Object.keys(c.users).length) return;
        }
        var who = currentLogin();
        if (!who) return;
        var key = ownerKey(who), list = stored.filter(function (g) { return lifeOwner.get(g) === key; });
        if (!list.length) return;
        var L = window.LMLegendLegacy;
        if (L) { try { L.lives(list, who); } catch (e) { } return; }
        var loader = window._lmLoader;
        if (!loader || typeof loader.load !== 'function') return;
        loader.load('legendLegacy', 'https://www.legendmod.ml/LMexpress/modules/leagues/legend-legacy.js?v=' + String(window.OgVer || '')).then(function () {
            var M = window.LMLegendLegacy;
            if (M) { try { M.lives(list, who); } catch (e) { } }
        }, function () { /* a failed load changes nothing here */ });
    }
    /* #212: one bounded raw copy of a stored value that reads as empty, before a write replaces it (lmUtil.lsKeepBroken) */
    function keepBroken(k: string) { return function (text: string) { if (typeof U.lsKeepBroken === 'function') U.lsKeepBroken(k, text); }; }
    /* the stored records, and the ones whose write was refused (CRIT-17: this session still sees them) */
    function loadGames() {
        flushPending();
        var list = parseStore(readOwn(KEY_GAMES), 'games', sanitizeGame, MAX_GAMES, keepBroken(KEY_GAMES));
        return unsavedGames.length ? list.concat(unsavedGames).slice(-MAX_GAMES) : list;
    }
    function loadTracks() {
        flushPending();
        var list = parseStore(readOwn(KEY_TRACKS), 'tracks', sanitizeTrack, MAX_TRACKS, keepBroken(KEY_TRACKS));
        return unsavedTracks.length ? list.concat(unsavedTracks).slice(-MAX_TRACKS) : list;
    }
    function allGames() { return mergeGames(loadGames(), fromMatchHistory(lsGet('lmMatchHistory'))); }
    /* the all-time personal bests (lmPersonalBests, kept by ogario.v4.js _lmPersonalBests at every live
     * death, also of games older than the stored ones): best mass and longest life */
    function personalBests() {
        try {
            /* a parsed JSON value: read only after the object check */
            var o: Record<string, unknown> | null = JSON.parse(((lsGet('lmPersonalBests')) as string)); /* null parses as null */
            if (o && typeof o === 'object') return { m: num(o['m'], 0, 1e9, 0), t: num(o['t'], 0, 6 * 3600000, 0) };
        } catch (e) { }
        return { m: 0, t: 0 };
    }
    function loadGoals() {
        flushPending();
        var s: AnGoals = { v: SCHEMA, day: '', daily: [], custom: [], done: {} };
        try {
            /* a parsed JSON value; a field read on a primitive is undefined, so after the null check the record
             * view is safe */
            var rawGoals = readOwn(KEY_GOALS);
            var o: Record<string, unknown> | null = null;
            try { o = JSON.parse(((rawGoals) as string)); } /* null parses as null */
            catch (eJ) { o = null; }
            /* #212: objectives that are not JSON or of another version read as none: one raw copy first */
            if (rawGoals && !(o && o['v'] === SCHEMA)) keepBroken(KEY_GOALS)(rawGoals);
            if (o && o['v'] === SCHEMA) {
                /* test() reads it as a string (as it always did); a value that passes is kept as stored */
                s.day = /^\d{4}-\d\d-\d\d$/.test(o['day'] as string) ? o['day'] as string : '';
                /* filter(Boolean) drops the nulls */
                s.daily =  (((Array.isArray(o['daily']) ? o['daily'] : []).slice(0, 5).map(/* a stored objective */ function (g: unknown) { return sanitizeGoal(g, false); }).filter(Boolean)) as AnGoal[]);
                s.custom =  (((Array.isArray(o['custom']) ? o['custom'] : []).slice(0, MAX_CUSTOM).map( function (g: unknown) { return sanitizeGoal(g, true); }).filter(Boolean)) as AnGoal[]);
                if (o['done'] && typeof o['done'] === 'object') Object.keys(o['done']).slice(0, 50).forEach(function (k) { if ((o!['done'] as Record<string, unknown>)[k] === 1) s.done[k.slice(0, 40)] = 1; });
            }
        } catch (e) { }
        return s;
    }
    /* true when stored (staged in the store); #270 STAT-01: the explicit add and delete also ask storeConfirmed() */
    function saveGoals(s: AnGoals): boolean { return writable(KEY_GOALS) && U.lsSetJson(KEY_GOALS, s) === true; }
    /* a new day replaces the daily objectives and forgets their completion marks; they are made
     * from the games before today, so the first game of the day does not change them */
    function ensureDaily(s: AnGoals, games: AnGame[], now: number, mode?: string) {
        var key = dayKey(now);
        if (s.day === key && s.daily.length) return false;
        /* P1 fix #53: backward clock skew (e.g. NTP correction) could make
         * dayKey() return an earlier date, wiping today's objectives. Only
         * regenerate when the new key is strictly later or the first ever. */
        if (s.day && key < s.day) return false;
        s.daily.forEach(function (g) { delete s.done[g.id]; });
        s.day = key;
        var start = dayStart(now);
        s.daily = generateDaily(games.filter(function (g) { return g.t < start; }), key, personalBests(), { mode: mode });
        return true;
    }
    function goalFrom(goal: AnGoal, custom: boolean, now: number): number { return custom ?  ((goal.since) as number) : dayStart(now); } /* a custom objective has since (sanitizeGoal) */
    /* ------------------------------------------------------------------ recorder */
    var life =  ((null) as AnLife | null), listening = false;
    function lm() { return window.legendmod || null; }
    /* Own position as a 0-1 share of the map, the same projection as the minimap:
     * (playerX + mapOffsetX + mapOffset) / mapSize, without mapOffset on Expanding Land.
     * The position is the main player's (lmPlayerPoint(true): P1's own cells, never the camera,
     * which follows a multibox unit or the middle of both), whose life, mass and splits are the ones
     * measured: the player you control (lmMyPosition) put a focused unit's places into P1's trace
     * (#146 LM-ANALYTICS-01, LM-COMB-AN-FOCUS-01). No sample while P1 has no cell. playerX/Y with an
     * older core. In the server's orientation: Rotate Map mirrors the drawn coordinates, so a trace
     * kept them in two frames (#146 LM-COMB-AN-FLIP-01). */
    var mePt = { x: 0, y: 0, mass: 0 };
    function curPos() {
        var o = lm();
        if (!o || !o.play || !(o.playerCells && o.playerCells.length)) return null;
        var size = +o.mapSize;
        if (!(size > 0)) return null;
        /* #146 RA-18-03: require live P1 cells and valid true aggregate before sampling; never fall back to camera */
        var hasTrue = o.viewXTrue !== undefined || o.viewYTrue !== undefined;
        if (hasTrue && (!isFinite(+o.viewXTrue) || !isFinite(+o.viewYTrue))) return null;
        var me = null;
        if (typeof window.lmPlayerPoint === 'function') {
            me = window.lmPlayerPoint(true, false, mePt);
        }
        var px = me ? me.x : (hasTrue ? o.viewXTrue : o.playerX), py = me ? me.y : (hasTrue ? o.viewYTrue : o.playerY);
        var vec = o.vector && o.vector[o.vnr];
        var canonical = !!vec && (vec[0] === 0 || vec[0] === 1 || typeof vec[0] === 'boolean') &&
            (vec[1] === 0 || vec[1] === 1 || typeof vec[1] === 'boolean') &&
            (!vec[0] || typeof o.translateX === 'function') && (!vec[1] || typeof o.translateY === 'function');
        if (vec && vec[0] && typeof o.translateX === 'function') px = o.translateX(+px);
        if (vec && vec[1] && typeof o.translateY === 'function') py = o.translateY(+py);
        var off = o.isLegendWorld ? 0 : (+o.mapOffset || 0);
        var x = (+px + (+o.mapOffsetX || 0) + off) / size, y = (+py + (+o.mapOffsetY || 0) + off) / size;
        if (!isFinite(x) || !isFinite(y)) return null;
        return { x: clamp01(x), y: clamp01(y), map: Math.round(size), shape: o.isLegendWorld ? 'c' : 's', canonical: canonical };
    }
    function modeText() {
        try {
            var s =  ((document.getElementById('gamemode')) as HTMLSelectElement | null);
            if (!s) return '';
            var o = s.options && s.options[s.selectedIndex];
            return String((o && o.text || '').trim() || s.value || '').slice(0, 30);
        } catch (e) { return ''; }
    }
    /* the game mode kind played now (MODE_KEYS): the server type, on agar.io the chosen mode */
    function modeKindNow() {
        var o = lm();
        if (!o) return '';
        var st = String(o.serverType || '');
        if (o.isLegendWorld || st === 'expandingland') return 'el';
        if (st === 'private') return 'private';
        if (CLONES.hasOwnProperty(st)) return st;
        try {
            var s = typeof document !== 'undefined' &&  ((document.getElementById('gamemode')) as HTMLSelectElement | null);
            var v = s ? String(s.value || '').replace(/^:/, '') : '';
            if (MODE_VALUE[v]) return MODE_VALUE[v];
        } catch (e) { }
        return modeFromText(modeText());
    }
    function beginLife(now: number) {
        var o = lm();
        life = {
            start: now, pos: [], interval: 1000, lastSample: 0, spawn: '', map: 0, shape: 's',
            peak: 0, end: 0, log: [], bestPos: 0, lastPos: 0, prevPos: 0, lbAt: 0, first: 0,
            pending: [], splitLoss: [], splitUnknown: 0, lastMassAt: 0, canonical: true, lastSplit: 0,
            srv: typeof window._lmHostOnly === 'function' && o ? window._lmHostOnly(o.ws) : '',
            st: o ? String(o.serverType || '').slice(0, 20) : '', mode: modeText(), mk: modeKindNow(),
            seq: o ? o._connectSeq || 0 : 0, ap: !!window.autoPlay
        };
    }
    /* one position sample per interval; past MAX_SAMPLES every second sample goes and the
     * interval doubles, so a long life keeps an even (coarser) trace */
    /* (onMass calls it once life is set) */
    function sample(now: number) {
        if (now -  ((life) as AnLife).lastSample <  ((life) as AnLife).interval) return;
        var p = curPos();
        if (!p) return;
         ((life) as AnLife).lastSample = now;
        var c = encodeCell(p.x, p.y);
        ((life) as AnLife).canonical = ((life) as AnLife).canonical && p.canonical;
        /* P1 fix #51: when analytics is enabled mid-match, the first position
         * sample is the current position, not the actual spawn. Flag it so the
         * analytics display can show "approximate" rather than a misleading pin. */
        if (! ((life) as AnLife).spawn) {  ((life) as AnLife).spawn = c; if (((life) as AnLife).start && Date.now() -  ((life) as AnLife).start > 3000)  ((life) as AnLife).spawnApprox = true; }
         ((life) as AnLife).map = p.map;
         ((life) as AnLife).shape = p.shape;
         ((life) as AnLife).pos.push(c);
        if (((life) as AnLife).pos.length >= MAX_SAMPLES) {
             ((life) as AnLife).pos =  ((life) as AnLife).pos.filter(function (_x, i) { return i % 2 === 0; });
             ((life) as AnLife).interval *= 2;
        }
    }
    /* The window is [split, split + 5 s). Death inside it is conclusive loss when baseline
     * mass is known. Otherwise require fresh baseline, in-window samples and bounded gaps. */
    function settleSplits(L: AnLife, now: number, dead: boolean) {
        L.pending = L.pending.filter(function (sp) {
            var over = now - sp.t >= SPLIT_WINDOW;
            if (!dead && !over && now >= sp.t) return true;
            if (dead && now >= sp.t && !over && sp.m0 > 0) L.splitLoss.push(1);
            else if (over && sp.m0 > 0 && sp.covered && sp.samples > 0 && sp.t + SPLIT_WINDOW - sp.last <= SPLIT_MAX_GAP) {
                L.splitLoss.push(clamp01((sp.m0 - sp.min) / sp.m0));
            } else L.splitUnknown++;
            return false;
        });
    }
    /* practice arena lives (LMexpress/modules/practice.js) are not games */
    function practising() { return !!(window.LMPractice && window.LMPractice.on); }
    /* replays too: LMEvents says where an event comes from (context); older cores: the flags */
    function notLive(e: LmEventBase | null | undefined) { return e && e.context ? e.context !== 'live' : practising() || !!window._lmEvReplayOn; }
    function onSpawn(e: LmEventMap['spawn']) {
        if (notLive(e)) { life = null; return; }
        beginLife(+e.time || Date.now());
    }
    function onMass(e: LmEventMap['massUpdate']) {
        var now = Date.now(), m = +e.mass || 0;
        if (!Number.isFinite(m) || m <= 0 || notLive(e)) return;
        checkSession();
        if (!life) beginLife(now);
        /* beginLife() has set life */
        if (m >  ((life) as AnLife).peak)  ((life) as AnLife).peak = m;
        if (window.autoPlay) ((life) as AnLife).ap = true;
         ((life) as AnLife).end = m;
         ((life) as AnLife).log.push([now, m]);
        while (((life) as AnLife).log.length && now -  ((life) as AnLife).log[0][0] > FINAL_WINDOW)  ((life) as AnLife).log.shift();
        /* the splits whose window ended before this sample are judged first: a mass seen after it does
         * not count against them (#146 LM-ANALYTICS-03); the window is [split, split + SPLIT_WINDOW) */
        settleSplits(((life) as AnLife), now, false);
        var conn = lm(), stamp = conn && conn._lmLastWorldUpdate;
        var at = typeof stamp === 'number' && Number.isFinite(stamp) && stamp > 0 && stamp <= now && now - stamp <= SPLIT_MAX_GAP ? stamp : 0;
        ((life) as AnLife).pending.forEach(function (sp) {
            if (!at || at < sp.t || at <= sp.last) return;
            if (at - sp.last > SPLIT_MAX_GAP) sp.covered = false;
            sp.last = at; sp.samples++;
            if (m < sp.min) sp.min = m;
        });
        ((life) as AnLife).lastMassAt = at;
        sample(now);
    }
    function onSplit(e: LmEventMap['split']) {
        /* a multibox unit's split (unit: its number): the life measured here is the main player's */
        if ((e && e.unit) || notLive(e)) return;
        checkSession();
        if (!life) return;
        var now = +e.time || Date.now();
        if (now - life.lastSplit > SPLIT_GROUP) {
            var fresh = life.end > 0 && life.lastMassAt > 0 && now >= life.lastMassAt && now - life.lastMassAt <= SPLIT_MAX_GAP;
            life.pending.push({ t: now, m0: fresh ? life.end : 0, min: fresh ? life.end : 0, last: fresh ? life.lastMassAt : now, covered: fresh, samples: 0 });
        }
        life.lastSplit = now;
    }
    function onLeaderboard(e: LmEventMap['leaderboard']) {
        checkSession();
        if (!life) return;
        var now = Date.now(), p = Math.max(0, +e.position || 0);
        if (life.prevPos === 1 && life.lbAt) life.first += Math.max(0, Math.min(now - life.lbAt, 5000));
        life.lbAt = now;
        life.prevPos = p;
        life.lastPos = p;
        if (p > 0 && (!life.bestPos || p < life.bestPos)) life.bestPos = p;
    }
    function onDeath(e: LmEventMap['death']) {
        checkSession();
        var L = life;
        life = null;
        if (!L || notLive(e)) return;
        var now = +e.time || Date.now();
        var ms = Math.max(0, Math.min(+e.msAlive || now - L.start, 6 * 3600000));
        var peak = Math.max(L.peak, +e.mass || 0);
        /* L.end stays the last mass update before the death: the death event's mass is
         * playerScore, which is 0 once the cells are gone, so using it made every eaten life
         * end at 0 and the Coach's retention score a constant 0. Retention compares the peak
         * with what was still there right before the final hit. */
        if (peak <= 0 && ms < 1000) return;
        if (L.prevPos === 1 && L.lbAt) L.first += Math.max(0, Math.min(now - L.lbAt, 5000));
        settleSplits(L, now, true);
        /* final 20 s: the most mass held in that time minus the end mass, as a share of the peak */
        var top20 = maxOf(L.log.map(function (x) { return x[1]; }));
        var cells = decodeCells(L.pos.join(''));
        var f = trackFacts(cells, L.shape);
        var g = sanitizeGame({
            src: 'lm', t: now, ms: ms, peak: peak, end: L.end, srv: L.srv, mode: L.mode, st: L.st, mk: L.mk, map: L.map,
            bestPos: L.bestPos, lastPos: L.lastPos, first: L.first,
            spl: L.splitLoss.length + L.splitUnknown, splKnown: L.splitLoss.length, splBad: L.splitLoss.filter(function (x) { return x > 0.2; }).length, splLoss: avg(L.splitLoss),
            cov: f.cov, edge: f.edge, n: f.n, loss20: peak > 0 ? clamp01((top20 - L.end) / peak) : 0, ap: L.ap || window.autoPlay ? 1 : 0
        });
        if (!g) return;
        markOwner(g);
        pendingGames.push(g);
        if (cells.length) pendingTracks.push({ v: SCHEMA, t: now, map: L.map, shape: L.shape, p: L.pos.join(''), s: L.spawn, d: L.pos[L.pos.length - 1], frame: L.canonical ? 'server' : 'legacy' });
        queueFlush();
    }
    /* A multibox unit's life (LMEvents 'playerDied' with role 'unit'; the main player's life is the
     * spawn ... death above): one record with its slot, time alive and best mass. Its own mass
     * updates, splits, leaderboard place and positions are not measured. */
    function onPlayerDied(e: LmEventMap['playerDied']) {
        if (!e || e.role !== 'unit' || notLive(e)) return;
        var now = Date.now(), ms = Math.max(0, Math.min(+e.msAlive || 0, 6 * 3600000)), peak = Math.max(0, +e.mass || 0);
        if (peak <= 0 && ms < 1000) return;
        var o = lm();
        var g = sanitizeGame({
            src: 'lm', t: now, ms: ms, peak: peak, slot: e.slot, mode: modeText(), mk: modeKindNow(),
            srv: typeof window._lmHostOnly === 'function' && o ? window._lmHostOnly(o.ws) : '',
            st: o ? String(o.serverType || '').slice(0, 20) : ''
        });
        if (!g || !g.slot) return;
        markOwner(g);
        pendingGames.push(g);
        queueFlush();
    }
    function toast(kind: LmToastType, html: string, onclick?: () => void) {
        if (!window.toastr) return;
        try { window.toastr[kind](html, '', onclick ? { onclick: onclick } : undefined); } catch (e) { }
    }
    /* the Coach and Objectives views live in the Replays window (LMexpress/modules/replaystudio.js) */
    function open(which: string) {
        if (typeof window.lmReplayStudio === 'function') window.lmReplayStudio('view', which);
    }
    /* the Coach toast is a setting, off by default (a missing setting is off) */
    function coachToastOn() {
        var s = window.legendmod5;
        return !!(s && s.coachToast);
    }
    /* after the recorded games (flushPending, oldest first): the Coach toast of each (when switched on),
     * then one toast per objective completed for the first time */
    function afterGames(list: AnGame[]) {
        var games = allGames();
        list.forEach(function (g) {
            /* the Coach looks at traced lives only (a multibox unit's life: objectives only) */
            if (!coachToastOn() || !traced(g)) return;
            var i = games.length - 1;
            for (var j = games.length - 1; j >= 0; j--) if (games[j].t === g.t && games[j].src === 'lm' && (games[j].slot || 1) === (g.slot || 1)) { i = j; break; }
            /* the Coach context looks at the games up to i only: a later game of the same flush does not change it */
            var s = coachScores(g), cx = coachContext(games, i);
            var tips = coachSuggestions(g, s, cx.rec, cx);
            toast('info', '<b>📊</b> ' + esc(T('coachToast', [s.overall, tipText(tips[0])])) + ' <i>' + esc(T('coachToastMore')) + '</i>',
                function () { open('coach'); });
        });
        var st = loadGoals(), now = Date.now();
        /* a new day's objectives fit the mode of the first game that ended (the one that started the day) */
        ensureDaily(st, games, now, modeKind(list[0]));
        st.daily.concat(st.custom).forEach(function (goal) {
            var custom = st.custom.indexOf(goal) !== -1;
            if (st.done[goal.id]) return;
            if (goalProgress(goal, games, goalFrom(goal, custom, now), now).done) {
                st.done[goal.id] = 1;
                toast('success', '<b>🎯</b> ' + esc(T('goalDone', [goalText(goal)])), function () { open('goals'); });
            }
        });
        saveGoals(st);
        /* a shown view draws again with the game that just ended */
        if (shown && shown.parentNode && VIEWS[ ((shown._lmAnView) as string)]) redraw(); /* none / null: no view */
    }
    function setListening(on: boolean) {
        var E = window.LMEvents;
        if (!E || on === listening) return;
        listening = on;
        var f = on ? E.on : E.off;
        f('spawn', onSpawn); f('massUpdate', onMass); f('split', onSplit); f('leaderboard', onLeaderboard); f('death', onDeath);
        f('serverChange', onServerChange); f('playerDied', onPlayerDied);
        if (!on) life = null;
    }
    /* the life ends with the connection: joining another server or losing the connection drops
     * the unfinished life (no death comes for it; the next mass update would continue it).
     * Checked when the next event of the life comes (at most 4 mass updates a second), not by a timer. */
    function onServerChange() { life = null; }
    function checkSession() {
        var o = lm();
        if (!life) return;
        if (!o || (typeof o.isSocketOpen === 'function' && !o.isSocketOpen())) { life = null; return; }
        /* connected again (also to the same server) */
        if ((o._connectSeq || 0) !== life.seq) { life = null; return; }
        var host = typeof window._lmHostOnly === 'function' ? window._lmHostOnly(o.ws) : '';
        if (life.srv && host && host !== life.srv) life = null;
    }
    /* ------------------------------------------------------------------ views */
    var VIEWS: Record<string, number> = { dash: 1, heat: 1, coach: 1, goals: 1 };
    var shown =  ((null) as AnHost | null), coachT = 0, heat = { layer: 'move', n: 25, map: 0, frame: '' };
    /* theme() gives CSS (var(--lm-x, current) so an open window follows a theme change);
     * theme(true) gives the resolved colours for SVG attributes and canvas */
    function theme(raw?: boolean): AnTheme {
        /* the theme as shown (an expansion's colours while it is on), not only the saved one */
        var ds = (typeof window.lmThemeEffective === 'function' && window.lmThemeEffective()) || window.defaultSettings || {};
        var r = { mc: ds.menuMainColor || '#01d9cc', pc: ds.menuPanelColor || '#00243e', pc2: ds.menuPanelColor2 || '#002f52', tc: ds.menuTextColor || '#ffffff', tc2: ds.menuTextColor2 || '#8096a7' };
        if (raw) return r;
        return { mc: 'var(--lm-mc,' + r.mc + ')', pc: 'var(--lm-pc,' + r.pc + ')', pc2: 'var(--lm-pc2,' + r.pc2 + ')', tc: 'var(--lm-tc,' + r.tc + ')', tc2: 'var(--lm-tc2,' + r.tc2 + ')' };
    }
    /* marks on the dark panel: one blue for magnitudes (bars, score bars, movement heat),
     * orange for the deaths layer so the two heat layers never look alike */
    var BLUE = '#3987e5';
    var RAMP_BLUE = ['#0d366b', '#184f95', '#256abf', '#3987e5', '#6da7ec', '#9ec5f4', '#cde2fb'];
    var RAMP_ORANGE = ['#5c2a06', '#86400c', '#b35a12', '#dd7a20', '#f39c4b', '#f8bf86', '#fde0c2'];
    var el = function <K extends keyof HTMLElementTagNameMap>(tag: K, css?: string | null, text?: string | null): HTMLElementTagNameMap[K] {
        /* the one element builder, LM.ui.el (theme/ui-kit.js), looked up when called (this file can load first) */
        var u = window.LM && window.LM.ui; if (!u || !u.el) throw new TypeError('analytics: LM.ui.el (theme/ui-kit.js) is not loaded');
        return u.el(tag, css, text);
    };
    function btn(label: string, css: string, on: (e: MouseEvent) => void) {
        var b = el('button', 'cursor:pointer;font:inherit;font-size:var(--lm-w-fs,12px);min-height:var(--lm-w-ctl,28px);padding:3px 10px;border-radius:var(--lm-radius-s,4px);border:1px solid var(--lm-pc2,rgba(255,255,255,0.15));background:var(--lm-w-btn,rgba(255,255,255,0.06));color:inherit;touch-action:manipulation;' + (css || ''), label);
        b.type = 'button';
        b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); on(e); });
        return b;
    }
    function section(body: HTMLElement, title: string) {
        body.appendChild(el('div', 'margin:10px 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:1px;color:' + theme().tc2 + ';', title));
    }
    /* draws the Dashboard ('dash'), Heatmaps ('heat'), Coach ('coach') or Objectives ('goals') into
     * host; paint() draws the last one again. The Replays window sets host._lmAnView to null when it
     * shows something else there. */
    function paint(host?: AnHost | null, which?: string | null, fresh?: boolean) {
        if (host) shown = host;
        host = shown;
        if (!host) return;
        /* the Coach opened from its view or its toast starts at the newest game */
        if (which === 'coach' && fresh) coachT = 0;
        if (which) host._lmAnView = which;
        which = host._lmAnView;
        if (!VIEWS[ ((which) as string)]) return; /* none / null: no view */
        /* Objectives drawn again (a language change, a game that ends): the objective being typed,
         * its type, the focus and the scroll stay (they were lost mid-typing) */
        var keep = null, gt =  ((host.querySelector('#lm-analytics-goal-type')) as HTMLSelectElement | null), gn =  ((host.querySelector('#lm-analytics-goal-target')) as HTMLInputElement | null);
        if (which === 'goals' && gt && gn) keep = { type: gt.value, n: gn.value, focus: document.activeElement === gn ? gn.id : document.activeElement === gt ? gt.id : '', y: host.scrollTop };
        while (host.firstChild) host.removeChild(host.firstChild);
        try {
            if (which === 'heat') paintHeat(host);
            else if (which === 'coach') paintCoach(host);
            else if (which === 'goals') paintGoals(host);
            else paintDash(host);
        } catch (e) { try { console.warn('[LM stats] could not draw the view:', e); } catch (e2) { } }
        if (keep) restoreGoalForm(host, keep);
    }
    function restoreGoalForm(body: HTMLElement, k: { type: string, n: string, focus: string, y: number }) {
        var gt =  ((body.querySelector('#lm-analytics-goal-type')) as HTMLSelectElement | null), gn =  ((body.querySelector('#lm-analytics-goal-target')) as HTMLInputElement | null);
        if (!gt || !gn) return;
        if (gt.value !== k.type && gt.querySelector('option[value="' + k.type + '"]')) {
            gt.value = k.type;
            try { gt.dispatchEvent(new Event('change')); } catch (e) { }
        }
        gn.value = k.n;
        body.scrollTop = k.y;
        var f = k.focus &&  ((body.querySelector('#' + k.focus)) as HTMLElement | null);
        if (f) { try { f.focus({ preventScroll: true }); } catch (e) { f.focus(); } }
    }
    function redraw() { paint(null); }
    function note(body: HTMLElement, text: string) {
        body.appendChild(el('div', 'padding:6px 8px;margin:4px 0;border-radius:var(--lm-radius-s,4px);background:rgba(255,255,255,0.05);color:' + theme().tc2 + ';', text));
    }
    function tile(row: HTMLElement, label: string, value: string) {
        var t = theme(), b = el('div', 'flex:1 1 120px;min-width:110px;padding:6px 8px;border-radius:var(--lm-radius-s,4px);background:rgba(255,255,255,0.05);box-sizing:border-box;');
        b.appendChild(el('div', 'font-size:11px;color:' + t.tc2 + ';', label));
        b.appendChild(el('div', 'font-size:16px;font-weight:700;color:' + t.tc + ';', value));
        row.appendChild(b);
    }
    function paintDash(body: HTMLElement) {
        var t = theme(), games = allGames(), pb = personalBests(), a = aggregate(games, Date.now(), pb.m, pb.t);
        if (!games.length) { note(body, TF('pkg.rpm.noGames')); return; }
        var row = el('div', 'display:flex;flex-wrap:wrap;gap:6px;');
        row.id = 'lm-analytics-tiles';
        tile(row, T('games'), fmtNum(a.games));
        tile(row, T('highest'), fmtNum(a.highest));
        tile(row, typeof window.lmT === 'function' ? window.lmT('game2.stLongest') : 'game2.stLongest', fmtDur(a.longest, true));
        tile(row, T('avgSurv'), fmtDur(a.avgMs, true));
        tile(row, T('avgPeak'), fmtNum(a.avgPeak));
        tile(row, T('top10'), a.top10 === null ? '—' : pct(a.top10) + '%');
        tile(row, T('perMin'), fmtNum(a.perMin));
        tile(row, T('first'), fmtDur(a.firstMs, true));
        body.appendChild(row);
        section(body, T('weekChart'));
        body.appendChild(weekChart(a.weeks));
        section(body, T('thisWeek') + ' / ' + T('lastWeek'));
        var tb = el('table', 'width:100%;border-collapse:collapse;');
        var hr = el('tr');
        ['', T('thisWeek'), T('lastWeek'), T('change')].forEach(function (h) { hr.appendChild(el('th', 'text-align:left;padding:3px 6px;font-weight:400;font-size:11px;color:' + t.tc2 + ';', h)); });
        tb.appendChild(hr);
        var tw = a.thisWeek, lw = a.lastWeek;
        var diff = function (x: number | null, y: number | null) {
            if (x === null || y === null || !y) return '—';
            var d = Math.round((x - y) / y * 100);
            return (d > 0 ? '▲ +' : d < 0 ? '▼ ' : '') + d + '%';
        };
         (([[T('games'), tw.games, lw.games, fmtNum], [T('avgPeak'), tw.avgPeak, lw.avgPeak, fmtNum], [T('avgSurv'), tw.avgMs, lw.avgMs, function (v) { return fmtDur(v, true); }],
         [T('top10'), tw.top10, lw.top10, function (v) { return v === null ? '—' : pct(v) + '%'; }]]) as Array<[string, number | null, number | null, (v: number | null) => string]>).forEach(function (r) {
            var tr = el('tr');
            [r[0], r[3](r[1]), r[3](r[2]), diff(r[1], r[2])].forEach(function (v, i) {
                tr.appendChild(el('td', 'padding:3px 6px;border-top:1px solid rgba(255,255,255,0.06);' + (i === 0 ? 'color:' + t.tc2 + ';' : ''), v));
            });
            tb.appendChild(tr);
        });
        body.appendChild(tb);
        var lists = el('div', 'display:flex;flex-wrap:wrap;gap:12px;');
         (([[T('bestModes'), a.modes]]) as Array<[string, AnModeAvg[]]>).forEach(function (x) {
            var box = el('div', 'flex:1 1 220px;min-width:0;');
            section(box, x[0]);
            if (!x[1].length) box.appendChild(el('div', 'color:' + t.tc2 + ';', T('none')));
            x[1].forEach(function (s) {
                var line = el('div', 'display:flex;gap:6px;padding:2px 0;');
                line.appendChild(el('span', 'flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', s.name));
                line.appendChild(el('span', 'font-weight:700;', fmtNum(s.avgPeak)));
                line.appendChild(el('span', 'color:' + t.tc2 + ';white-space:nowrap;', T('gamesN', [s.n])));
                box.appendChild(line);
            });
            lists.appendChild(box);
        });
        body.appendChild(lists);
    }
    /* single-series bar chart in inline SVG: values on the bars, week dates under them, a <title>
     * per bar for hover; text uses the theme's text colours, the bars one fixed blue */
    function weekChart(weeks: Array<{ start: number, n: number, avgPeak: number }>) {
        var t = theme(true), NS = 'http://www.w3.org/2000/svg', W = 600, H = 170, top = 18, bottom = 22, gap = 12;
        var max = Math.max(1, maxOf(weeks.map(function (w) { return w.avgPeak; })));
        var svg =  ((document.createElementNS(NS, 'svg')) as SVGSVGElement);
        svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
        svg.setAttribute('width', '100%');
        svg.setAttribute('role', 'img');
        svg.setAttribute('aria-label', T('weekChart'));
        svg.style.cssText = 'display:block;max-height:180px;';
        svg.id = 'lm-analytics-weeks';
        var mk = function (tag: string, attrs: Record<string, string | number>, text?: string) {
            var n = document.createElementNS(NS, tag);
            for (var k in attrs) if (attrs.hasOwnProperty(k)) n.setAttribute(k, String(attrs[k]));
            if (text !== undefined) n.textContent = text;
            svg.appendChild(n);
            return n;
        };
        var bw = (W - gap * (weeks.length + 1)) / weeks.length, base = H - bottom;
        mk('line', { x1: 0, y1: base + 0.5, x2: W, y2: base + 0.5, stroke: t.tc2, 'stroke-opacity': 0.4, 'stroke-width': 1 });
        weeks.forEach(function (w, i) {
            var x = gap + i * (bw + gap), h = w.n ? Math.max(2, (base - top) * w.avgPeak / max) : 0;
            var d = new Date(w.start), label = d.getDate() + '/' + (d.getMonth() + 1);
            if (h) {
                var r = Math.min(4, h / 2);
                var bar = mk('path', { d: 'M' + x + ',' + base + 'V' + (base - h + r) + 'Q' + x + ',' + (base - h) + ' ' + (x + r) + ',' + (base - h) + 'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + (base - h) + ' ' + (x + bw) + ',' + (base - h + r) + 'V' + base + 'Z', fill: BLUE });
                var tt = document.createElementNS(NS, 'title');
                tt.textContent = label + ': ' + fmtNum(w.avgPeak) + ' (' + T('gamesN', [w.n]) + ')';
                bar.appendChild(tt);
                mk('text', { x: x + bw / 2, y: base - h - 4, 'text-anchor': 'middle', 'font-size': 11, fill: t.tc }, fmtNum(w.avgPeak));
            } else mk('text', { x: x + bw / 2, y: base - 4, 'text-anchor': 'middle', 'font-size': 11, fill: t.tc2 }, '—');
            mk('text', { x: x + bw / 2, y: H - 6, 'text-anchor': 'middle', 'font-size': 11, fill: t.tc2 }, label);
        });
        return svg;
    }
    function rampColor(ramp: string[], f: number) {
        var i = Math.min(ramp.length - 1, Math.max(0, Math.round(f * (ramp.length - 1))));
        return ramp[i];
    }
    function trackFrame(tr: AnTrack): 'server' | 'legacy' { return tr.frame === 'server' ? 'server' : 'legacy'; }
    function selectHeatTracks(tracks: AnTrack[], map: number, frame: string, n: number): AnTrack[] {
        var selected = tracks.filter(function (tr) { return tr.map === map && trackFrame(tr) === frame; });
        return selected.slice(Math.max(0, selected.length - n));
    }
    function paintHeat(body: HTMLElement) {
        var t = theme(), all = loadTracks();
        if (!all.length) { note(body, TF('pkg.rpm.noTracks')); return; }
        /* map sizes, newest first; the newest game's map is the default */
        var maps = [], count =  (({}) as Record<number, number>);
        for (var i = all.length - 1; i >= 0; i--) { var m = all[i].map; if (!count[m]) { count[m] = 0; maps.push(m); } count[m]++; }
        if (maps.indexOf(heat.map) === -1) heat.map = maps[0];
        var mapTracks = all.filter(function (x) { return x.map === heat.map; });
        var frames = Array.from(new Set(mapTracks.map(trackFrame)));
        if (!frames.some(function (frame) { return frame === heat.frame; })) heat.frame = trackFrame(mapTracks[mapTracks.length - 1]);
        var tracks = selectHeatTracks(all, heat.map, heat.frame, heat.n);
        var wrap = el('div', 'display:flex;flex-wrap:wrap;gap:10px;align-items:flex-start;');
        var side = el('div', 'flex:1 1 180px;min-width:0;display:flex;flex-direction:column;gap:6px;');
        var lrow = el('div', 'display:flex;flex-wrap:wrap;gap:4px;align-items:center;');
        lrow.appendChild(el('span', 'color:' + t.tc2 + ';margin-right:2px;', T('layer')));
        ['move', 'death', 'spawn'].forEach(function (l) {
            var b = btn(T(l), heat.layer === l ? 'background:' + t.mc + ';color:' + t.pc + ';font-weight:700;' : '', function () { heat.layer = l; redraw(); });
            b.setAttribute('data-layer', l);
            lrow.appendChild(b);
        });
        side.appendChild(lrow);
        var sel = function (label: string, opts: Array<[number, string]>, val: number, on: (v: number) => void) {
            var r = el('label', 'display:flex;gap:6px;align-items:center;'), s = el('select', 'font:inherit;font-size:var(--lm-w-fs,12px);min-height:var(--lm-w-ctl,28px);max-width:180px;color:var(--lm-tc,#000);background:var(--lm-w-field,var(--lm-pc2,#fff));border:1px solid var(--lm-pc2,rgba(255,255,255,0.2));border-radius:var(--lm-radius-s,4px);');
            r.appendChild(el('span', 'color:' + t.tc2 + ';', label));
            opts.forEach(function (o) { var op = el('option', null, o[1]); op.value = String(o[0]); if (o[0] === val) op.selected = true; s.appendChild(op); });
            s.addEventListener('change', function () { on(+s.value); redraw(); });
            r.appendChild(s);
            side.appendChild(r);
            return s;
        };
        sel(T('lastN'), [[10, '10'], [25, '25'], [50, '50']], heat.n, function (v) { heat.n = v; }).id = 'lm-analytics-heat-n';
        sel(T('mapSize'), maps.map(function (m) { return [m, fmtNum(m) + ' (' + count[m] + ')']; }), heat.map, function (v) { heat.map = v; }).id = 'lm-analytics-heat-map';
        sel(T('heatFrame'), frames.map(function (frame): [number, string] {
            return [frame === 'server' ? 1 : 0, T(frame === 'server' ? 'heatServerFrame' : 'heatLegacyFrame')];
        }), heat.frame === 'server' ? 1 : 0, function (v) { heat.frame = v ? 'server' : 'legacy'; }).id = 'lm-analytics-heat-frame';
        var res = heat.layer === 'move' ? 32 : 16, h = binHeat(tracks, heat.layer, res);
        side.appendChild(el('div', 'color:' + t.tc2 + ';', T('heatInfo', [tracks.length, fmtNum(h.total)])));
        var ramp = heat.layer === 'death' ? RAMP_ORANGE : RAMP_BLUE;
        var leg = el('div', 'display:flex;align-items:center;gap:6px;color:' + t.tc2 + ';font-size:11px;');
        leg.appendChild(el('span', null, T('fewer')));
        leg.appendChild(el('span', 'display:inline-block;width:90px;height:10px;border-radius:2px;background:linear-gradient(90deg,' + ramp.join(',') + ');'));
        leg.appendChild(el('span', null, T('more')));
        side.appendChild(leg);
        /* canvas fits the window: at most 320 px, less on a short phone screen */
        var avail = Math.min(320, Math.max(140, (window.innerHeight || 412) - 120), Math.max(140, (body.clientWidth || 300) - 20));
        var cv = el('canvas', 'width:' + avail + 'px;height:' + avail + 'px;flex:0 0 auto;border-radius:var(--lm-radius-s,4px);background:rgba(0,0,0,0.25);');
        cv.id = 'lm-analytics-heat';
        var dpr = Math.min(2, window.devicePixelRatio || 1);
        cv.width = Math.round(avail * dpr);
        cv.height = Math.round(avail * dpr);
        cv.setAttribute('role', 'img');
        cv.setAttribute('aria-label', T('tabHeat') + ': ' + T(heat.layer) + ', ' + T('heatInfo', [tracks.length, h.total]));
        wrap.appendChild(cv);
        wrap.appendChild(side);
        body.appendChild(wrap);
        var ctx = cv.getContext && cv.getContext('2d');
        if (!ctx) return;
        var S = cv.width, cs = S / h.res;
        /* P1 fix #54: determine shape from all tracks, not just the last one.
         * Only use circle clip when ALL tracks come from circular maps. */
        var shape = 's';
        if (tracks.length && tracks.every(function (tr) { return tr.shape === 'c'; })) shape = 'c';
        ctx.save();
        if (shape === 'c') { ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2 - 1, 0, Math.PI * 2); ctx.clip(); }
        for (var k = 0; k < h.cells.length; k++) {
            var v = h.cells[k];
            if (!v) continue;
            /* movement is log-scaled (a few camped cells would hide the rest); deaths and spawns linear */
            var f = heat.layer === 'move' ? Math.log(1 + v) / Math.log(1 + h.max) : v / h.max;
            ctx.fillStyle = rampColor(ramp, f);
            ctx.fillRect((k % h.res) * cs, Math.floor(k / h.res) * cs, Math.ceil(cs), Math.ceil(cs));
        }
        ctx.restore();
        ctx.strokeStyle = theme(true).tc2;
        ctx.globalAlpha = 0.6;
        ctx.lineWidth = dpr;
        ctx.beginPath();
        if (shape === 'c') ctx.arc(S / 2, S / 2, S / 2 - dpr, 0, Math.PI * 2); else ctx.rect(dpr / 2, dpr / 2, S - dpr, S - dpr);
        ctx.stroke();
        ctx.globalAlpha = 1;
    }
    function deltaText(v: number, ref: number) { var d = Math.round(v - ref); return (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d); }
    function paintCoach(body: HTMLElement) {
        var t = theme(), games = allGames();
        var idxs: number[] = [];
        games.forEach(function (g, i) { if (traced(g)) idxs.push(i); });
        if (!idxs.length) { note(body, T('coachNoneYet')); return; }
        idxs = idxs.slice(-50);
        /* the shown game by its time (coachT, 0: the newest): a game that ends while the Coach is open
         * shifted a kept position (the previous game stayed on the newest place, an older one moved
         * when 50 were listed) */
        var last = idxs.length - 1, pos = last;
        for (var k = last; coachT && k >= 0; k--) if (games[idxs[k]].t === coachT) { pos = k; break; }
        var gi = idxs[pos], g = games[gi], s = coachScores(g), cx = coachContext(games, gi), rec = cx.rec;
        var nav = el('div', 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;');
        var pv = btn('◀', 'min-width:36px;', function () { coachT = games[idxs[Math.max(0, pos - 1)]].t; paint(); });
        pv.title = T('prev'); pv.setAttribute('aria-label', T('prev')); pv.disabled = pos === 0;
        var nx = btn('▶', 'min-width:36px;', function () { coachT = pos + 1 >= last ? 0 : games[idxs[pos + 1]].t; paint(); });
        nx.title = T('next'); nx.setAttribute('aria-label', T('next')); nx.disabled = pos === last;
        nav.appendChild(pv);
        nav.appendChild(nx);
        var d = new Date(g.t);
        nav.appendChild(el('div', 'flex:1 1 auto;min-width:0;color:' + t.tc2 + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap;',
            d.toLocaleString(locale()) + ' · ' + fmtNum(g.peak) + ' · ' + fmtDur(g.ms, true) + (g.srv ? ' · ' + g.srv : '')));
        body.appendChild(nav);
        /* who the report is fitted to: the game's mode, the player's tier there, the usual session */
        var pl = profileText(cx.prof);
        if (pl) { var pe = el('div', 'margin-top:2px;font-size:11px;color:' + t.tc2 + ';', pl); pe.id = 'lm-analytics-profile'; body.appendChild(pe); }
        var wrap = el('div', 'display:flex;flex-wrap:wrap;gap:12px;margin-top:6px;');
        var left = el('div', 'flex:1 1 260px;min-width:0;');
        var big = el('div', 'display:flex;align-items:baseline;gap:8px;margin-bottom:4px;');
        big.id = 'lm-analytics-overall';
        big.appendChild(el('span', 'font-size:12px;color:' + t.tc2 + ';', T('overall')));
        big.appendChild(el('span', 'font-size:26px;font-weight:700;color:' + t.mc + ';', String(s.overall)));
        big.appendChild(el('span', 'color:' + t.tc2 + ';', '/100'));
        if (rec.overall !== null) big.appendChild(el('span', 'color:' + t.tc2 + ';', deltaText(s.overall, rec.overall) + ' ' + T('vsAvg')));
        left.appendChild(big);
        /* one bar per part; the thin tick on the track is the recent average, the number on the right the difference */
        PARTS.forEach(function (k) {
            var row = el('div', 'display:flex;align-items:center;gap:6px;padding:2px 0;');
            row.setAttribute('data-part', k);
            row.appendChild(el('span', 'flex:0 0 112px;color:' + t.tc2 + ';overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', T(k)));
            var track = el('span', 'flex:1 1 auto;height:8px;border-radius:var(--lm-radius-s,4px);background:rgba(255,255,255,0.08);position:relative;overflow:hidden;');
            if (s[k] !== null) track.appendChild(el('span', 'position:absolute;left:0;top:0;bottom:0;width:' + s[k] + '%;background:' + BLUE + ';border-radius:var(--lm-radius-s,4px);'));
            if (rec[k] !== null && rec[k] !== undefined) track.appendChild(el('span', 'position:absolute;top:-1px;bottom:-1px;width:2px;left:calc(' + rec[k] + '% - 1px);background:' + t.tc + ';opacity:.7;'));
            row.appendChild(track);
            row.appendChild(el('span', 'flex:0 0 28px;text-align:right;font-weight:700;', s[k] === null ? '—' : String(s[k])));
            row.appendChild(el('span', 'flex:0 0 36px;text-align:right;color:' + t.tc2 + ';', s[k] !== null && rec[k] !== null && rec[k] !== undefined ? deltaText(((s[k]) as number), ((rec[k]) as number)) : '')); /* both checked (a union key does not narrow) */
            left.appendChild(row);
        });
        if (g.spl > 0) left.appendChild(el('div', 'font-size:11px;color:' + t.tc2 + ';', T('splitCoverage', [knownSplits(g), g.spl - knownSplits(g)])));
        wrap.appendChild(left);
        var right = el('div', 'flex:1 1 260px;min-width:0;');
        section(right, T('suggestions'));
        var ul = el('ul', 'margin:0;padding-left:18px;');
        ul.id = 'lm-analytics-tips';
        coachSuggestions(g, s, rec, cx).forEach(function (x) { ul.appendChild(el('li', 'margin:2px 0;', tipText(x))); });
        right.appendChild(ul);
        wrap.appendChild(right);
        body.appendChild(wrap);
    }
    function goalRow(list: HTMLElement, goal: AnGoal, prog: ReturnType<typeof goalProgress>, onDelete?: () => void) {
        var t = theme(), row = el('div', 'display:flex;align-items:center;gap:8px;padding:4px 0;border-top:1px solid rgba(255,255,255,0.06);');
        row.className = 'lm-analytics-goal';
        var mid = el('div', 'flex:1 1 auto;min-width:0;');
        mid.appendChild(el('div', 'overflow:hidden;text-overflow:ellipsis;' + (prog.done ? 'color:' + t.mc + ';font-weight:700;' : ''), (prog.done ? '✓ ' : '') + goalText(goal)));
        var bar = el('div', 'height:8px;border-radius:var(--lm-radius-s,4px);background:rgba(255,255,255,0.08);overflow:hidden;margin-top:2px;');
        bar.setAttribute('role', 'progressbar');
        bar.setAttribute('aria-valuemin', '0');
        bar.setAttribute('aria-valuemax', '100');
        bar.setAttribute('aria-valuenow', String(pct(prog.frac)));
        bar.appendChild(el('div', 'height:100%;width:' + pct(prog.frac) + '%;background:' + (prog.done ? t.mc : BLUE) + ';border-radius:var(--lm-radius-s,4px);'));
        mid.appendChild(bar);
        row.appendChild(mid);
        var val = goal.type === 'top' ? (prog.value ? '#' + prog.value : '—') + ' / #' + goal.target
            : goal.type === 'survive' || goal.type === 'playtime' ? T('surviveVal', [prog.value, goal.target]) : fmtNum(prog.value) + ' / ' + fmtNum(goal.target);
        row.appendChild(el('div', 'flex:0 0 auto;color:' + t.tc2 + ';white-space:nowrap;', val));
        if (onDelete) {
            var x = btn('✕', 'min-width:32px;padding:0;', onDelete);
            x.title = T('delete');
            x.setAttribute('aria-label', T('delete'));
            row.appendChild(x);
        }
        list.appendChild(row);
    }
    function paintGoals(body: HTMLElement) {
        var t = theme(), games = allGames(), now = Date.now(), st = loadGoals(), o = lm();
        /* a new day's objectives fit the mode connected to now, else the most played one */
        var live = o && (typeof o.isSocketOpen !== 'function' || o.isSocketOpen()) ? modeKindNow() : '';
        if (ensureDaily(st, games, now, live || undefined)) saveGoals(st);
        section(body, T('today') + (st.daily.length && st.daily[0].mk ? ' · ' + modeName(st.daily[0].mk) : ''));
        var daily = el('div');
        daily.id = 'lm-analytics-daily';
        st.daily.forEach(function (goal) { goalRow(daily, goal, goalProgress(goal, games, goalFrom(goal, false, now), now)); });
        body.appendChild(daily);
        section(body, T('yours'));
        var custom = el('div');
        custom.id = 'lm-analytics-custom';
        st.custom.forEach(function (goal) {
            goalRow(custom, goal, goalProgress(goal, games, goalFrom(goal, true, now), now), function () {
                var s2 = loadGoals();
                s2.custom = s2.custom.filter(function (x) { return x.id !== goal.id; });
                delete s2.done[goal.id];
                if (!saveGoals(s2) || !storeConfirmed()) toast('warning', esc(TF('modules.smalltools.storageFull')));
                paint();
            });
        });
        body.appendChild(custom);
        var form = el('div', 'display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px;');
        var type = el('select', 'font:inherit;font-size:var(--lm-w-fs,12px);min-height:var(--lm-w-ctl,28px);color:var(--lm-tc,#000);background:var(--lm-w-field,var(--lm-pc2,#fff));border:1px solid var(--lm-pc2,rgba(255,255,255,0.2));border-radius:var(--lm-radius-s,4px);');
        type.id = 'lm-analytics-goal-type';
        [['mass', 'tMass'], ['survive', 'tSurvive'], ['top', 'tTop'], ['games', 'tGames'], ['beatAvg', 'tBeatAvg']].forEach(function (o) {
            var op = el('option', null, T(o[1])); op.value = o[0]; type.appendChild(op);
        });
        var inp = el('input', 'font:inherit;font-size:var(--lm-w-fs,12px);min-height:var(--lm-w-ctl,28px);width:90px;color:var(--lm-tc,#000);background:var(--lm-w-field,var(--lm-pc2,#fff));border:1px solid var(--lm-pc2,rgba(255,255,255,0.2));border-radius:var(--lm-radius-s,4px);padding:0 6px;box-sizing:border-box;');
        inp.id = 'lm-analytics-goal-target';
        inp.type = 'number';
        inp.min = '1';
        inp.inputMode = 'numeric';
        /* "beat average" takes the current average peak as its target, so it needs no number */
        var sync = function () { inp.style.display = type.value === 'beatAvg' ? 'none' : ''; inp.max = String(GOAL_MAX[type.value]); };
        type.addEventListener('change', sync);
        sync();
        var add = btn(T('add'), '', function () {
            var s2 = loadGoals();
            if (s2.custom.length >= MAX_CUSTOM) { toast('warning', esc(T('customFull'))); return; }
            var target = type.value === 'beatAvg' ? Math.round(avg(games.slice(-30).map(function (g) { return g.peak; }))) : Math.round(+inp.value);
            var goal = sanitizeGoal({ id: 'c' + Date.now().toString(36), type: type.value, target: target, since: Date.now() }, true);
            /* "beat average" has no field to focus: without games it has no average yet, say so */
            if (!goal && type.value === 'beatAvg') { toast('info', esc(TF('pkg.rpm.noGames'))); return; }
            if (!goal) { inp.focus(); return; }
            s2.custom.push(goal);
            /* #270 STAT-01: not stored (storage refused or unread): the typed target stays for another try */
            if (!saveGoals(s2) || !storeConfirmed()) { toast('warning', esc(TF('modules.smalltools.storageFull'))); return; }
            /* added: the field starts empty again (a redraw keeps what is typed) */
            inp.value = '';
            paint();
        });
        add.id = 'lm-analytics-goal-add';
        form.appendChild(type);
        form.appendChild(inp);
        form.appendChild(add);
        body.appendChild(form);
        body.appendChild(el('div', 'margin-top:8px;font-size:11px;color:' + t.tc2 + ';', T('goalsNote')));
    }
    /* ------------------------------------------------------------------ recording (always on) */
    function tick() {
        try { setListening(true); } catch (e) { }
        try { checkSession(); } catch (e) { }
    }
    /* leaving the page stores the games still waiting, and tries once more the ones whose write was refused (CRIT-17) */
    window.addEventListener('pagehide', function () { flushPending(true); });
    window.LMAnalytics = Object.freeze({
        /* the option and the listeners again (a settings change) */
        sync: tick,
        /* the Dashboard, Heatmaps, Coach or Objectives into an element (the Replays window) */
        paint: paint,
        /* pure parts, for the tests */
        core: Object.freeze({
            SCHEMA: SCHEMA, GRID: GRID, encodeCell: encodeCell, decodeCells: decodeCells, trackFacts: trackFacts, binHeat: binHeat,
            sanitizeGame: sanitizeGame, sanitizeTrack: sanitizeTrack, parseStore: parseStore, fromMatchHistory: fromMatchHistory, traced: traced,
            mergeGames: mergeGames, aggregate: aggregate, weekStart: weekStart, coachScores: coachScores, recentAverages: recentAverages,
            coachSuggestions: coachSuggestions, generateDaily: generateDaily, goalProgress: goalProgress, sanitizeGoal: sanitizeGoal,
            playtimeMs: playtimeMs, historicalPlayMinutes: historicalPlayMinutes, selectHeatTracks: selectHeatTracks,
            niceFloor: niceFloor, quantile: quantile, dayKey: dayKey, ensureDaily: ensureDaily, goalText: goalText, text: T,
            modeKind: modeKind, modeName: modeName, playerProfile: playerProfile, sessionsOf: sessionsOf, coachContext: coachContext,
            tipText: tipText, profileText: profileText
        })
    });
    tick();
    /* language change: a shown view follows it */
    if (window.LMi18n && typeof window.LMi18n.onChange === 'function') window.LMi18n.onChange(function () {
        try { if (shown && shown.parentNode) redraw(); } catch (e) { }
    });
})();
