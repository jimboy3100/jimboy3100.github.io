// @ts-check
/*
 * Spectator director (Legend Mod): tools for watching a game while spectating.
 *
 *   Automatic camera     follows the most interesting thing in view, picked by a fixed score: big
 *                        cells close to each other (likely a fight), sudden mass changes, recent
 *                        splits, leaderboard #1, watched players. It stays on a choice for a minimum
 *                        time and only switches to something clearly better, so it does not jitter.
 *                        Moving the mouse over the game or touching it hands the camera back for a
 *                        few seconds (manual override).
 *   Watchlist            players by nick, as the server sends it: from the leaderboard, typed, or by
 *                        tapping a cell. Cycle with hotkeys; shows who is in view / on the leaderboard.
 *   Bookmarks            map positions (+ zoom), recalled from the panel or with hotkeys.
 *   Cinematic camera     transition time, easing and follow smoothing for every camera move the
 *                        director makes.
 *   Broadcast HUD        clean overlay for viewers: followed player, mass, rank and a small ticker of
 *                        leaderboard changes ("X passed Y"). While it is on it can hide the Legend Mod
 *                        buttons the player ticked (nothing else).
 *   Leaderboard history  leaderboard positions over time while spectating (capped), chart + ticker.
 *
 * It only reads what the spectating client receives anyway (visible cells, the leaderboard and its
 * ghost cells). The camera is moved the way the player moves it: in free spectate through the cursor
 * position the client already sends (ogario.v4.js sendCursor calls camPoint), in Expanding Land World
 * Spectate through the client-side pan (setView calls camPoint). Nothing runs until the panel is
 * opened or a director hotkey is used, and the camera, the broadcast HUD and the recording only work
 * while spectating, never while playing. The HUD helpers camera lock and the existing free spectate
 * follows (leaderboard / clicked player) win over the director.
 *
 * Hotkeys (no default keys): open the panel, auto camera, broadcast HUD, watchlist next / previous /
 * add the player under the mouse, save a bookmark, go to bookmarks 1-5.
 */
(function () {
    'use strict';
    if (window._lmDirectorLoaded) return;
    window._lmDirectorLoaded = true;
    var W = window;

    /**
     * @typedef {'linear' | 'smooth' | 'cubic' | 'sine' | 'expo'} DirectorEasing
     * @typedef {string | number | null | undefined} DirectorColor
     * @typedef {{
     *   nick?: string | null,
     *   color?: DirectorColor,
     *   x: number,
     *   y: number,
     *   size: number,
     *   removed?: boolean,
     *   isFood?: boolean | number,
     *   isVirus?: boolean | number,
     *   isEjected?: boolean | undefined,
     *   accID?: number | null | undefined,
     *   _garixAccountID?: number | null | undefined
     * }} DirectorCell
     * @typedef {{ key: string, nick: string, color: DirectorColor, mass: number, count: number, x: number, y: number, r: number }} DirectorGroup
     * @typedef {{ g: DirectorGroup, w: number, cells: DirectorCell[] }} DirectorGroupWork
     * @typedef {{ mass: number, count: number, act: number, splitAt: number, seen: number, t: number }} DirectorTrack
     * @typedef {Record<string, DirectorTrack>} DirectorTrackMap
     * @typedef {{
     *   key: string,
     *   nick: string,
     *   color: DirectorColor,
     *   mass: number,
     *   x: number,
     *   y: number,
     *   base: number,
     *   fight: number,
     *   partner: string | null,
     *   change: number,
     *   split: number,
     *   top: number,
     *   watch: number,
     *   score: number
     * }} DirectorCandidate
     * @typedef {{ key: string | null, partner: string | null, since: number, lostAt: number | null, changed: boolean }} DirectorSel
     * @typedef {{ x: number, y: number }} DirectorPoint
     * @typedef {{ id: string, x: number, y: number }} DirectorTarget
     * @typedef {{ fx: number, fy: number, start: number, dur: number }} DirectorTransition
     * @typedef {{ from: number, to: number, start: number, dur: number }} DirectorZoomTr
     * @typedef {{ name: string, x: number, y: number, zoom: number }} DirectorBookmark
     * @typedef {{ hudButtons: boolean, bell: boolean, follow: boolean, netGraph: boolean }} DirectorHideCfg
     * @typedef {'transitionMs' | 'followMs' | 'dwellSec' | 'hystPct' | 'overrideSec'} DirectorNumKey
     * @typedef {'bcName' | 'bcMass' | 'bcRank' | 'bcTicker'} DirectorBoolKey
     * @typedef {'hudButtons' | 'bell' | 'follow' | 'netGraph'} DirectorHideKey
     * @typedef {{
     *   transitionMs: number,
     *   followMs: number,
     *   dwellSec: number,
     *   hystPct: number,
     *   overrideSec: number,
     *   easing: DirectorEasing,
     *   bcName: boolean,
     *   bcMass: boolean,
     *   bcRank: boolean,
     *   bcTicker: boolean,
     *   hide: DirectorHideCfg
     * }} DirectorConfig
     * @typedef {{ t: number, r: string[] }} DirectorHistEntry
     * @typedef {{ t: number, nick: string, passed: string, rank: number }} DirectorTickerEntry
     * @typedef {{ nick: string, passed: string, rank: number, passedRank: number }} DirectorPassEvent
     * @typedef {{ left: number, top: number, right: number, bottom: number }} DirectorRect
     * @typedef {{ type: 'player', nick: string, color?: DirectorColor } | { type: 'point', x: number, y: number, zoom: number, name: string }} DirectorManual
     * @typedef {{ at: number, gi: number, mass: number | null, x: number | null, y: number | null, status: number }} DirectorObs
     * @typedef {{ x: number, y: number, mass: number, color: DirectorColor }} DirectorPos
     * @typedef {{
     *   enabled: boolean,
     *   auto: boolean,
     *   broadcast: boolean,
     *   sel: DirectorSel,
     *   ranked: DirectorCandidate[],
     *   tracks: DirectorTrackMap,
     *   lastScore: number,
     *   manual: DirectorManual | null,
     *   manualUntil: number,
     *   releasedUntil: number,
     *   lastId: string,
     *   tr: DirectorTransition | null,
     *   out: DirectorPoint,
     *   follow: DirectorPoint,
     *   has: boolean,
     *   lastT: number,
     *   lastHeld: number,
     *   hold: DirectorPoint | null,
     *   holdAt: number,
     *   zoomTr: DirectorZoomTr | null,
     *   hist: DirectorHistEntry[],
     *   ticker: DirectorTickerEntry[],
     *   lbLast: number,
     *   lbSeq: number,
     *   watchIdx: number,
     *   picking: boolean,
     *   raf: number
     * }} DirectorState
     * @typedef {'camera' | 'watch' | 'marks' | 'broadcast' | 'history'} DirectorTab
     * @typedef {HTMLDivElement & { _lmEsc?: boolean }} DirectorRoot
     * @typedef {{
     *   [key: string]: HTMLElement | undefined,
     *   body: HTMLDivElement,
     *   tabs: HTMLDivElement,
     *   status: HTMLDivElement,
     *   autoBtn: HTMLButtonElement,
     *   freeBtn: HTMLButtonElement,
     *   cands: HTMLUListElement,
     *   nick: HTMLInputElement,
     *   pickBtn: HTMLButtonElement,
     *   watch: HTMLUListElement,
     *   lb: HTMLUListElement,
     *   markName: HTMLInputElement,
     *   marks: HTMLUListElement,
     *   bcBtn: HTMLButtonElement,
     *   chart: HTMLCanvasElement,
     *   legend: HTMLDivElement,
     *   histNote: HTMLSpanElement,
     *   ticker: HTMLUListElement
     * }} DirectorEls
     * @typedef {{
     *   _pure: typeof pure,
     *   enabled: boolean,
     *   camPoint: (LM?: LmConnection | null) => DirectorPoint | null,
     *   toggle?: () => void,
     *   open?: () => void,
     *   close?: () => void,
     *   isOpen?: () => boolean,
     *   disable?: () => void,
     *   setAuto?: (on: unknown) => boolean,
     *   toggleAuto?: () => boolean,
     *   isAuto?: () => boolean,
     *   setBroadcast?: (on: unknown) => boolean,
     *   toggleBroadcast?: () => boolean,
     *   isBroadcast?: () => boolean,
     *   status?: () => string,
     *   addBookmark?: (b: unknown) => number,
     *   saveView?: (name?: unknown) => number,
     *   recallBookmark?: (i: number) => boolean | undefined,
     *   removeBookmark?: (i: number) => boolean,
     *   bookmarks?: () => DirectorBookmark[],
     *   addWatch?: (nick: unknown) => boolean,
     *   removeWatch?: (nick: string) => boolean,
     *   watchlist?: () => string[],
     *   watchNext?: () => void,
     *   watchPrev?: () => void,
     *   watchAddUnderCursor?: () => boolean,
     *   config?: () => DirectorConfig,
     *   history?: () => DirectorHistEntry[],
     *   ticker?: () => DirectorTickerEntry[],
     *   followed?: () => string | null,
     *   boards?: LmBoardSource
     * }} DirectorApi
     */

    /* ═══ Pure parts (developers/tests/director.js) ═══ */

    type DirectorEasing = 'linear' | 'smooth' | 'cubic' | 'sine' | 'expo';
    type DirectorColor = string | number | null | undefined;
    type DirectorCell = { nick?: string | null, color?: DirectorColor, x: number, y: number, size: number, removed?: boolean, isFood?: boolean | number, isVirus?: boolean | number, isEjected?: boolean | undefined, invisible?: boolean | undefined, _lmMbPosDup?: boolean | undefined, accID?: number | null | undefined, _garixAccountID?: number | null | undefined };
    type DirectorGroup = { key: string, nick: string, color: DirectorColor, mass: number, count: number, x: number, y: number, r: number };
    type DirectorGroupWork = { g: DirectorGroup, w: number, cells: DirectorCell[] };
    type DirectorTrack = { mass: number, count: number, act: number, splitAt: number, seen: number, t: number };
    type DirectorTrackMap = Record<string, DirectorTrack>;
    type DirectorCandidate = { key: string, nick: string, color: DirectorColor, mass: number, x: number, y: number, base: number, fight: number, partner: string | null, change: number, split: number, top: number, watch: number, score: number };
    type DirectorSel = { key: string | null, partner: string | null, since: number, lostAt: number | null, changed: boolean };
    type DirectorPoint = { x: number, y: number };
    type DirectorTarget = { id: string, x: number, y: number };
    type DirectorTransition = { fx: number, fy: number, start: number, dur: number };
    type DirectorZoomTr = { from: number, to: number, start: number, dur: number };
    type DirectorBookmark = { name: string, x: number, y: number, zoom: number, vnr?: 0 | 1 | 2 | 3 };
    type DirectorHideCfg = { hudButtons: boolean, bell: boolean, follow: boolean, netGraph: boolean };
    type DirectorNumKey = 'transitionMs' | 'followMs' | 'dwellSec' | 'hystPct' | 'overrideSec';
    type DirectorBoolKey = 'bcName' | 'bcMass' | 'bcRank' | 'bcTicker';
    type DirectorHideKey = 'hudButtons' | 'bell' | 'follow' | 'netGraph';
    type DirectorConfig = { transitionMs: number, followMs: number, dwellSec: number, hystPct: number, overrideSec: number, easing: DirectorEasing, bcName: boolean, bcMass: boolean, bcRank: boolean, bcTicker: boolean, hide: DirectorHideCfg };
    type DirectorHistEntry = { t: number, r: string[] };
    type DirectorTickerEntry = { t: number, nick: string, passed: string, rank: number };
    type DirectorPassEvent = { nick: string, passed: string, rank: number, passedRank: number };
    /* the one leaderboard recorder (#195 MS-R05): a board as every view sees it, the Director's own comparisons too */
    type DirectorBoardObs = LmBoardObservation & { top(): readonly string[], passes(): readonly DirectorPassEvent[] };
    type DirectorBoardEnv = { board(): string[] | null, generation(): number, listen(fn: () => void): (() => void) | null };
    type DirectorBoardRecorder = { subscribe(fn: (obs: DirectorBoardObs) => void): (() => void) | null, _counts(): { subs: number, attached: boolean, last: boolean, seq: number } };
    type DirectorRect = { left: number, top: number, right: number, bottom: number };
    type DirectorManual = { type: 'player', nick: string, color?: DirectorColor } | { type: 'point', x: number, y: number, zoom: number, name: string };
    type DirectorObs = { at: number, gi: number, mass: number | null, x: number | null, y: number | null, status: number };
    type DirectorPos = { x: number, y: number, mass: number, color: DirectorColor };
    type DirectorState = { enabled: boolean, auto: boolean, broadcast: boolean, sel: DirectorSel, ranked: DirectorCandidate[], tracks: DirectorTrackMap, lastScore: number, manual: DirectorManual | null, manualUntil: number, releasedUntil: number, lastId: string, tr: DirectorTransition | null, out: DirectorPoint, follow: DirectorPoint, has: boolean, lastT: number, lastHeld: number, hold: DirectorPoint | null, holdAt: number, holdId: string, camLM: LmConnection | null, camSeq: number, camWatching: boolean, zoomTr: DirectorZoomTr | null, hist: DirectorHistEntry[], ticker: DirectorTickerEntry[], lbLast: number, lbSeq: number, watchIdx: number, picking: boolean, raf: number };
    type DirectorTab = 'camera' | 'watch' | 'marks' | 'broadcast' | 'history';
    type DirectorRoot = HTMLDivElement & { _lmEsc?: boolean };
    type DirectorEls = { [key: string]: HTMLElement | undefined, body: HTMLDivElement, tabs: HTMLDivElement, status: HTMLDivElement, autoBtn: HTMLButtonElement, freeBtn: HTMLButtonElement, cands: HTMLUListElement, nick: HTMLInputElement, pickBtn: HTMLButtonElement, watch: HTMLUListElement, lb: HTMLUListElement, markName: HTMLInputElement, marks: HTMLUListElement, bcBtn: HTMLButtonElement, chart: HTMLCanvasElement, legend: HTMLDivElement, histNote: HTMLSpanElement, ticker: HTMLUListElement };
    type DirectorApi = { _pure: typeof pure, enabled: boolean, camPoint: (LM?: LmConnection | null) => DirectorPoint | null, onMapFlip?: (d: LmHookMap['mapFlip']) => void, toggle?: () => void, open?: () => void, close?: () => void, isOpen?: () => boolean, disable?: () => void, setAuto?: (on: unknown) => boolean, toggleAuto?: () => boolean, isAuto?: () => boolean, setBroadcast?: (on: unknown) => boolean, toggleBroadcast?: () => boolean, isBroadcast?: () => boolean, status?: () => string, addBookmark?: (b: unknown) => number, saveView?: (name?: unknown) => number, recallBookmark?: (i: number) => boolean | undefined, removeBookmark?: (i: number) => boolean, bookmarks?: () => DirectorBookmark[], addWatch?: (nick: unknown) => boolean, removeWatch?: (nick: string) => boolean, watchlist?: () => string[], watchNext?: () => void, watchPrev?: () => void, watchAddUnderCursor?: () => boolean, config?: () => DirectorConfig, history?: () => DirectorHistEntry[], ticker?: () => DirectorTickerEntry[], followed?: () => string | null, boards?: LmBoardSource };
    var MAX_BOOKMARKS = 20, MAX_WATCH = 20, MAX_HISTORY = 600, MAX_TICKER = 50, LB_DEPTH = 10;
    var COORD_MAX = 1e6, NICK_MAX = 60, NAME_MAX = 24;
    var MIN_GROUP_MASS = 50;     /* smaller groups are never candidates (food-sized players) */
    var FIGHT_MIN_MASS = 200;    /* both sides of a "fight" need at least this mass */
    var ACT_HALF_MS = 2000;      /* half-life of the mass-change activity */
    var SPLIT_MS = 3000;         /* how long a split counts */
    var PAIR_LIMIT = 40;         /* only the 40 biggest groups are paired (fights) */

    /* the shared helpers (utils/_namespace.js, first on every page) */
    var own = W.lmUtil.hasOwn, clamp = W.lmUtil.clamp;
    /** @param {unknown} v @returns {v is number} */
    function fin(v: unknown): v is number { return typeof v === 'number' && isFinite(v); }
    /** @param {string} a @param {string} b @returns {number} */
    function cmpStr(a: string, b: string): number { return a < b ? -1 : a > b ? 1 : 0; }
    function drNeed<T>(v: T | null | undefined): T { if (v == null) throw new TypeError('director: a needed value is not set'); return v; } /* the checked non-null cast: a missing value throws, as the cast did */
    function isKey<K extends string>(o: Record<K, unknown>, k: string): k is K { return own(o, k); } /* k is an own key of the fixed table o (EASE, NUM_CFG, BOOL_CFG, a config's hide) */
    function isRec(v: unknown): v is Record<string, unknown> { return !!v && typeof v === 'object'; } /* untrusted input (stored settings, API arguments): an object whose fields are read as unknown */

    /** @type {Record<DirectorEasing, (t: number) => number>} */
    var EASE: Record<DirectorEasing, (t: number) => number> = {
        linear: function (t) { return t; },
        smooth: function (t) { return t * t * (3 - 2 * t); },
        cubic: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
        sine: function (t) { return -(Math.cos(Math.PI * t) - 1) / 2; },
        expo: function (t) { return t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2; }
    };
    /** @type {DirectorEasing[]} */
    var EASINGS: DirectorEasing[] = ['linear', 'smooth', 'cubic', 'sine', 'expo'];
    /* 0 at t <= 0, 1 at t >= 1, monotonic in between; unknown names ease like 'smooth' */
    /** @param {string} name @param {number} t @returns {number} */
    function ease(name: string, t: number): number {
        if (!(t > 0)) return 0;
        if (t >= 1) return 1;
        return (isKey(EASE, name) ? EASE[name] : EASE.smooth)(t);
    }
    function easingOf(v: unknown): DirectorEasing { return typeof v === 'string' && isKey(EASE, v) ? v : 'smooth'; } /* the easing named v, else 'smooth' */

    /* a drawn player cell: not a hidden copy of a cell another connection draws (invisible, _lmMbPosDup: Full Map
     * and Multibox), which would count its mass twice and pull the centre to a stale spot */
    /** @param {DirectorCell | null | undefined} c @returns {c is DirectorCell} */
    function isPlayerCell(c: DirectorCell | null | undefined): c is DirectorCell {
        return !!(c && !c.removed && !c.isFood && !c.isVirus && !c.isEjected && !c.invisible && !c._lmMbPosDup && c.size > 0 && fin(c.x) && fin(c.y));
    }
    /** @param {DirectorCell | null | undefined} c @returns {number} */
    function cellAccId(c: DirectorCell | null | undefined): number {
        if (!c) return 0;
        var a = Number(c.accID || c._garixAccountID || 0);
        return Number.isFinite(a) && a > 0 ? Math.floor(a) : 0;
    }
    /** @param {string} nick @param {DirectorColor} color @param {number} [accId] @returns {string} */
    function groupKey(nick: string, color: DirectorColor, accId?: number): string {
        var a = Number(accId || 0);
        var base = nick + '\u0001' + (color == null ? '' : String(color));
        return Number.isFinite(a) && a > 0 ? base + '\u0001' + Math.floor(a) : base;
    }
    /** @param {string} key @returns {{ nick: string, col: string, accId: number }} */
    function parseGroupKey(key: string): { nick: string, col: string, accId: number } {
        var c1 = key.indexOf('\u0001');
        var nick = c1 >= 0 ? key.slice(0, c1) : key;
        var rest = c1 >= 0 ? key.slice(c1 + 1) : '';
        var c2 = rest.indexOf('\u0001');
        var col = c2 >= 0 ? rest.slice(0, c2) : rest;
        var acc = c2 >= 0 ? Number(rest.slice(c2 + 1)) : 0;
        return { nick: nick, col: col, accId: Number.isFinite(acc) && acc > 0 ? Math.floor(acc) : 0 };
    }

    /*
     * Visible player cells grouped per player (nick + colour + known account id, like the clicked-player follow).
     * Each group: key, nick, color, mass, count, x/y (mass-weighted centre), r (from the centre to the
     * farthest cell edge). Sorted by mass, then key: the same cells always give the same order.
     */
    /** @param {ReadonlyArray<DirectorCell | null | undefined> | null | undefined} cells @param {number | null} [minMass] @returns {DirectorGroup[]} */
    function groupCells(cells: ReadonlyArray<DirectorCell | null | undefined> | null | undefined, minMass?: number | null): DirectorGroup[] {
        /** @type {Record<string, DirectorGroupWork | undefined>} */
        var map: Record<string, DirectorGroupWork | undefined> = Object.create(null);
        /** @type {DirectorGroupWork[]} */
        var list: DirectorGroupWork[] = [];
        var i, c, a, g;
        if (minMass == null) minMass = MIN_GROUP_MASS;
        cells = cells || [];
        for (i = 0; i < cells.length; i++) {
            c = cells[i];
            if (!isPlayerCell(c)) continue;
            var nick = typeof c.nick === 'string' ? c.nick : '';
            var key = groupKey(nick, c.color, cellAccId(c));
            a = map[key];
            if (!a) {
                a = map[key] = { g: { key: key, nick: nick, color: c.color, mass: 0, count: 0, x: 0, y: 0, r: 0 }, w: 0, cells: [] }; /* the weight and the cells stay out of the group */
                list.push(a);
            }
            var w = c.size * c.size;
            a.w += w; a.g.x += c.x * w; a.g.y += c.y * w; a.g.count++;
            a.cells.push(c);
        }
        /** @type {DirectorGroup[]} */
        var out: DirectorGroup[] = [];
        for (i = 0; i < list.length; i++) {
            a = list[i]; g = a.g;
            g.x /= a.w; g.y /= a.w; g.mass = a.w / 100;
            for (var j = 0; j < a.cells.length; j++) {
                c = a.cells[j];
                var d = Math.sqrt((c.x - g.x) * (c.x - g.x) + (c.y - g.y) * (c.y - g.y)) + c.size;
                if (d > g.r) g.r = d;
            }
            if (g.mass >= minMass) out.push(g);
        }
        out.sort(function (a, b) { return b.mass - a.mass || cmpStr(a.key, b.key); });
        return out;
    }

    /*
     * Per-player history between scoring ticks: mass, cell count, "activity" (relative mass change,
     * halving every ACT_HALF_MS) and the time of the last split (cell count went up). A player that
     * comes back into view does not count as a mass change. Players unseen for 10 s are dropped.
     */
    /** @param {DirectorTrackMap} tracks @param {DirectorGroup[]} groups @param {number} now @returns {DirectorTrackMap} */
    function updateTracks(tracks: DirectorTrackMap, groups: DirectorGroup[], now: number): DirectorTrackMap {
        for (var i = 0; i < groups.length; i++) {
            var g = groups[i], t = tracks[g.key];
            if (!t) {
                tracks[g.key] = { mass: g.mass, count: g.count, act: 0, splitAt: -1e15, seen: now, t: now };
                continue;
            }
            var dt = now - t.t;
            if (dt > 0) {
                var rel = now - t.seen > 1000 ? 0 : Math.abs(g.mass - t.mass) / Math.max(t.mass, g.mass, 100);
                t.act = t.act * Math.pow(0.5, dt / ACT_HALF_MS) + rel;
                if (g.count > t.count && g.count >= 2 && now - t.seen <= 1000) t.splitAt = now;
                t.t = now;
            }
            t.mass = g.mass; t.count = g.count; t.seen = now;
        }
        for (var k in tracks) if (now - tracks[k].seen > 10000) delete tracks[k];
        return tracks;
    }

    /*
     * Score of each group (higher = more worth watching). ctx: { now, lbTop: nick of #1,
     * watch: { nick: true } }. Parts, all scaled by base = sqrt(mass):
     *   size     0.5 * base
     *   fight    nearest big neighbour: closeness (1 touching .. 0 far) * sqrt(smaller mass) *
     *            (0.5 + smaller/bigger) * 1.5; partner = that neighbour's key
     *   change   min(activity, 1) * 1.2 * base
     *   split    0.8 * base, fading over SPLIT_MS
     *   top      leaderboard #1: 0.4 * base + 10
     *   watch    on the watchlist (keys of nickKey: a nick with bidi or other controls is found
     *            by its cleaned text, as the watchlist stores it): 0.3 * base + 5
     * Sorted by score, then key (deterministic).
     */
    /** @param {DirectorGroup[]} groups @param {DirectorTrackMap | null | undefined} tracks @param {{ now?: number, lbTop?: string, watch?: Record<string, boolean> }} [ctx] @returns {DirectorCandidate[]} */
    function scoreGroups(groups: DirectorGroup[], tracks: DirectorTrackMap | null | undefined, ctx?: { now?: number, lbTop?: string, watch?: Record<string, boolean> }): DirectorCandidate[] {
        ctx = ctx || {};
        tracks = tracks || {};
        var now = ctx.now || 0, watch = ctx.watch || {}, lbTop = ctx.lbTop || '';
        var n = Math.min(groups.length, PAIR_LIMIT);
        /** @type {DirectorCandidate[]} */
        var out: DirectorCandidate[] = [];
        var i, j;
        for (i = 0; i < groups.length; i++) {
            var g = groups[i], base = Math.sqrt(g.mass);
            out.push({
                key: g.key, nick: g.nick, color: g.color, mass: g.mass, x: g.x, y: g.y, base: base,
                fight: 0, partner: null, change: 0, split: 0, top: 0, watch: 0, score: 0
            });
        }
        for (i = 0; i < n; i++) {
            var a = groups[i];
            if (a.mass < FIGHT_MIN_MASS) continue;
            for (j = i + 1; j < n; j++) {
                var b = groups[j];
                if (b.mass < FIGHT_MIN_MASS) continue;
                var dx = a.x - b.x, dy = a.y - b.y;
                var gap = Math.sqrt(dx * dx + dy * dy) - (a.r + b.r);
                var reach = 0.75 * (a.r + b.r) + 200;
                var p = gap <= 0 ? 1 : gap >= reach ? 0 : 1 - gap / reach;
                if (p <= 0) continue;
                var lo = Math.min(a.mass, b.mass), hi = Math.max(a.mass, b.mass);
                var f = p * Math.sqrt(lo) * (0.5 + lo / hi) * 1.5;
                if (f > out[i].fight) { out[i].fight = f; out[i].partner = b.key; }
                if (f > out[j].fight) { out[j].fight = f; out[j].partner = a.key; }
            }
        }
        for (i = 0; i < out.length; i++) {
            var s = out[i], tr = tracks[s.key];
            if (tr) {
                s.change = Math.min(tr.act, 1) * 1.2 * s.base;
                var age = now - tr.splitAt;
                if (age >= 0 && age < SPLIT_MS) s.split = 0.8 * s.base * (1 - age / SPLIT_MS);
            }
            if (lbTop && s.nick === lbTop) s.top = 0.4 * s.base + 10;
            var wk = nickKey(s.nick);
            if (wk && watch[wk] === true) s.watch = 0.3 * s.base + 5;
            s.score = 0.5 * s.base + s.fight + s.change + s.split + s.top + s.watch;
        }
        out.sort(function (x, y) { return y.score - x.score || cmpStr(x.key, y.key); });
        return out;
    }

    /*
     * Dwell + hysteresis. sel = { key, partner, since, lostAt, changed }. The current choice stays for
     * at least o.dwellMs; after that only a candidate scoring above cur * (1 + o.hyst) + o.minGap
     * replaces it. A choice that left the view is kept for o.graceMs (camera holds still), then the best
     * candidate takes over at once.
     */
    /** @param {DirectorSel} sel @param {DirectorCandidate[] | null | undefined} ranked @param {number} now @param {{ dwellMs?: number, hyst?: number, minGap?: number, graceMs?: number }} [o] @returns {DirectorSel} */
    function pickFocus(sel: DirectorSel, ranked: DirectorCandidate[] | null | undefined, now: number, o?: { dwellMs?: number, hyst?: number, minGap?: number, graceMs?: number }): DirectorSel {
        o = o || {};
        function orDef(v: number | undefined, def: number): number { return v !== undefined && v >= 0 ? v : def; } /* v when v >= 0, else def (not set, NaN and negatives give def) */
        var dwell = orDef(o.dwellMs, 6000);
        var hyst = orDef(o.hyst, 0.25);
        var minGap = orDef(o.minGap, 3);
        var grace = orDef(o.graceMs, 1500);
        var best = ranked && ranked.length ? ranked[0] : null, cur = null, i;
        /** @param {DirectorCandidate | null} b @returns {DirectorSel} */
        function set(b: DirectorCandidate | null): DirectorSel {
            var k = b ? b.key : null;
            sel.changed = k !== sel.key;
            sel.key = k;
            sel.partner = b ? b.partner : null;
            sel.since = now;
            sel.lostAt = null;
            return sel;
        }
        if (sel.key != null && ranked) for (i = 0; i < ranked.length; i++) if (ranked[i].key === sel.key) { cur = ranked[i]; break; }
        if (sel.key == null) return set(best);
        if (!cur) {
            if (sel.lostAt == null) sel.lostAt = now;
            if (now - sel.lostAt >= grace) return set(best);
            sel.changed = false;
            return sel;
        }
        sel.lostAt = null;
        sel.partner = cur.partner;
        if (best && best.key !== cur.key && now - sel.since >= dwell && best.score > cur.score * (1 + hyst) + minGap) return set(best);
        sel.changed = false;
        return sel;
    }

    /* exponential follow: tauMs 0 = no smoothing; frame-rate independent */
    /** @param {DirectorPoint} cur @param {DirectorPoint} target @param {number} dtMs @param {number} tauMs @returns {DirectorPoint} */
    function followStep(cur: DirectorPoint, target: DirectorPoint, dtMs: number, tauMs: number): DirectorPoint {
        if (!(tauMs > 0) || !(dtMs > 0)) { cur.x = target.x; cur.y = target.y; return cur; }
        var k = 1 - Math.exp(-Math.min(dtMs, 250) / tauMs);
        cur.x += (target.x - cur.x) * k;
        cur.y += (target.y - cur.y) * k;
        return cur;
    }
    /* point on the way from tr.fx/fy to target (which may move); returns true once arrived */
    /** @param {DirectorTransition} tr @param {DirectorPoint} target @param {number} now @param {string} easing @param {DirectorPoint} out @returns {boolean} */
    function transitionPoint(tr: DirectorTransition, target: DirectorPoint, now: number, easing: string, out: DirectorPoint): boolean {
        var t = tr.dur > 0 ? (now - tr.start) / tr.dur : 1;
        var e = ease(easing, t);
        out.x = tr.fx + (target.x - tr.fx) * e;
        out.y = tr.fy + (target.y - tr.fy) * e;
        return t >= 1;
    }

    /* Rotate Map: a point of the main connection's local frame reflected on the changed axes (translateX/Y: the map bounds) */
    /** @param {LmConnection} LM @param {DirectorPoint | null} p @param {boolean} x @param {boolean} y */
    function flipPt(LM: LmConnection, p: DirectorPoint | null, x: boolean, y: boolean) {
        if (!p) return;
        if (x && Number.isFinite(p.x)) p.x = LM.translateX(p.x);
        if (y && Number.isFinite(p.y)) p.y = LM.translateY(p.y);
    }

    /** @param {unknown} s @param {number} max @returns {string} */
    function cleanText(s: unknown, max: number): string {
        if (typeof s !== 'string') return '';
        return s.replace(/[\u0000-\u001f\u007f-\u009f\u2066-\u2069\u202a-\u202e\u2028\u2029]/g, '').slice(0, max);
    }
    /* { name, x, y, zoom } with numbers only (no strings), coordinates within COORD_MAX, zoom 0 (keep
     * the zoom) or 0.01..40 like the game zoom, vnr (the Rotate Map orientation it was saved in, 0..3;
     * absent on older ones); null when invalid */
    /** @param {unknown} b @returns {DirectorBookmark | null} */
    function validBookmark(b: unknown): DirectorBookmark | null {
        if (!isRec(b) || Array.isArray(b)) return null;
        var x = b['x'], y = b['y'];
        if (!fin(x) || !fin(y) || Math.abs(x) > COORD_MAX || Math.abs(y) > COORD_MAX) return null;
        var z0 = b['zoom'], z = z0 == null ? 0 : z0;
        if (!fin(z) || (z !== 0 && (z < 0.01 || z > 40))) return null;
        var v = b['vnr'];
        if (v != null && !(v === 0 || v === 1 || v === 2 || v === 3)) return null;
        /** @type {DirectorBookmark} */
        var out: DirectorBookmark = { name: cleanText(b['name'], NAME_MAX).trim(), x: Math.round(x), y: Math.round(y), zoom: z ? Math.round(z * 1000) / 1000 : 0 };
        if (v != null) out.vnr = v;
        return out;
    }
    /* where a bookmark is in the current orientation: one saved in another (vnr) is reflected on the axes the
     * two differ in (LM.vector, the canonical table; the literal one when it is missing); an older one without
     * vnr as saved; null when the result is not finite */
    /** @param {DirectorBookmark} b @param {LmConnection | null} LM @returns {DirectorPoint | null} */
    function markPoint(b: DirectorBookmark, LM: LmConnection | null): DirectorPoint | null {
        if (b.vnr == null || !LM) return { x: b.x, y: b.y };
        var V = LM.vector && LM.vector.length === 4 ? LM.vector : [[0, 0], [1, 0], [1, 1], [0, 1]];
        var a = V[b.vnr], c = V[(+LM.vnr || 0) & 3], x = b.x, y = b.y;
        if (!a || !c) return null;
        if (!!a[0] !== !!c[0]) x = LM.translateX(x);
        if (!!a[1] !== !!c[1]) y = LM.translateY(y);
        return fin(x) && fin(y) ? { x: x, y: y } : null;
    }
    /** @param {unknown} raw @returns {unknown} */
    function parseJSON(raw: unknown): unknown {
        if (typeof raw !== 'string' || !raw) return null;
        try { return JSON.parse(raw); } catch (e) { return null; }
    }
    /** @param {unknown} raw @returns {DirectorBookmark[]} */
    function parseBookmarks(raw: unknown): DirectorBookmark[] {
        var v = typeof raw === 'string' ? parseJSON(raw) : raw;
        /** @type {DirectorBookmark[]} */
        var out: DirectorBookmark[] = [];
        if (!Array.isArray(v)) return out;
        for (var i = 0; i < v.length && out.length < MAX_BOOKMARKS; i++) {
            var b = validBookmark(v[i]);
            if (b) out.push(b);
        }
        return out;
    }
    /* nicks are kept as received (spaces too); only control characters go, empty ones are refused */
    /** @param {unknown} n @returns {string} */
    function validNick(n: unknown): string {
        var s = cleanText(n, NICK_MAX);
        return s.trim() ? s : '';
    }
    /* The key a watched or followed nick is matched by: its cleaned text (cleanText, NICK_MAX), what
     * validNick keeps on the watchlist. The server's nicks (cells, ghosts, leaderboard rows) keep
     * their bidi and other control characters (shown and grouped as received); every match of a
     * watched or followed nick compares keys, so a "reversed" nick (U+202E ...) is found. Two nicks
     * that differ only in such characters have one key: one watched name, as the watchlist (which
     * keeps only the cleaned text) cannot tell them apart either. Cached by the raw string (the
     * per-frame loops allocate nothing for a nick seen before); the cache is emptied when full. */
    var NICK_KEY_MAX = 512;
    /** @type {Record<string, string | undefined>} */
    var _nickKeys: Record<string, string | undefined> = Object.create(null);
    var _nickKeyN = 0;
    /** @param {unknown} n @returns {string} */
    function nickKey(n: unknown): string {
        if (typeof n !== 'string' || !n) return '';
        var k = _nickKeys[n];
        if (k !== undefined) return k;
        if (_nickKeyN >= NICK_KEY_MAX) { _nickKeys = Object.create(null); _nickKeyN = 0; }
        _nickKeyN++;
        return (_nickKeys[n] = cleanText(n, NICK_MAX));
    }
    /** @param {unknown} raw @returns {string[]} */
    function parseWatch(raw: unknown): string[] {
        var v = typeof raw === 'string' ? parseJSON(raw) : raw;
        /** @type {string[]} */
        var out: string[] = [];
        /** @type {Record<string, number | undefined>} */
        var seen: Record<string, number | undefined> = Object.create(null);
        if (!Array.isArray(v)) return out;
        for (var i = 0; i < v.length && out.length < MAX_WATCH; i++) {
            var n = validNick(v[i]);
            if (n && !seen[n]) { seen[n] = 1; out.push(n); }
        }
        return out;
    }

    /** @type {DirectorHideKey[]} */
    var HIDE_KEYS: DirectorHideKey[] = ['hudButtons', 'bell', 'follow', 'netGraph'];
    /** @type {Record<DirectorNumKey, [number, number, number]>} */
    var NUM_CFG: Record<DirectorNumKey, [number, number, number]> = {
        transitionMs: [1200, 0, 5000],
        followMs: [250, 0, 1500],
        dwellSec: [6, 2, 60],
        hystPct: [25, 0, 200],
        overrideSec: [8, 2, 60]
    };
    /** @type {Record<DirectorBoolKey, boolean>} */
    var BOOL_CFG: Record<DirectorBoolKey, boolean> = { bcName: true, bcMass: true, bcRank: true, bcTicker: true };
    /** @param {unknown} raw @returns {DirectorConfig} */
    function parseConfig(raw: unknown): DirectorConfig {
        var v = typeof raw === 'string' ? parseJSON(raw) : raw;
        /* each field is read once as unknown and checked, in the order of the config's keys */
        var o: Record<string, unknown> = isRec(v) && !Array.isArray(v) ? v : {};
        function num(k: DirectorNumKey): number { var x = o[k], d = NUM_CFG[k]; return fin(x) ? clamp(Math.round(x), d[1], d[2]) : d[0]; }
        function bool(k: DirectorBoolKey): boolean { var x = o[k]; return typeof x === 'boolean' ? x : BOOL_CFG[k]; }
        function hide(hv: unknown): DirectorHideCfg { var h: Record<string, unknown> = isRec(hv) ? hv : {}; return { hudButtons: h['hudButtons'] === true, bell: h['bell'] === true, follow: h['follow'] === true, netGraph: h['netGraph'] === true }; }
        return {
            transitionMs: num('transitionMs'), followMs: num('followMs'), dwellSec: num('dwellSec'), hystPct: num('hystPct'), overrideSec: num('overrideSec'),
            easing: easingOf(o['easing']),
            bcName: bool('bcName'), bcMass: bool('bcMass'), bcRank: bool('bcRank'), bcTicker: bool('bcTicker'),
            hide: hide(o['hide'])
        };
    }

    /* top LB_DEPTH nicks of a leaderboard ({ nick } entries or strings) */
    /** @param {ReadonlyArray<string | { nick?: string } | null | undefined> | null | undefined} entries @param {number} [depth] @returns {string[]} */
    function lbSnapshot(entries: ReadonlyArray<string | { nick?: string } | null | undefined> | null | undefined, depth?: number): string[] {
        /** @type {string[]} */
        var out: string[] = [];
        depth = depth || LB_DEPTH;
        entries = entries || [];
        for (var i = 0; i < entries.length && out.length < depth; i++) {
            var e = entries[i], n = typeof e === 'string' ? e : (e && typeof e.nick === 'string' ? e.nick : '');
            out.push(cleanText(n, NICK_MAX));
        }
        return out;
    }
    /* nick -> index; empty and repeated nicks are left out (which one moved is unknown) */
    /** @param {readonly string[]} list @returns {Record<string, number>} */
    function rankMap(list: readonly string[]): Record<string, number> {
        /** @type {Record<string, number>} */
        var m: Record<string, number> = Object.create(null);
        /** @type {Record<string, number>} */
        var dup: Record<string, number> = Object.create(null);
        for (var i = 0; i < list.length; i++) {
            var n = list[i];
            if (!n || !n.trim()) continue;
            if (m[n] !== undefined) dup[n] = 1; else m[n] = i;
        }
        for (var d in dup) delete m[d];
        return m;
    }
    /* "X passed Y" events between two snapshots: X moved up and Y, ahead of X before, is behind X now.
     * Sorted by X's new rank, then Y's; at most max (5). */
    /** @param {readonly string[] | null | undefined} prev @param {readonly string[] | null | undefined} next @param {number} [max] @returns {DirectorPassEvent[]} */
    function diffLeaderboard(prev: readonly string[] | null | undefined, next: readonly string[] | null | undefined, max?: number): DirectorPassEvent[] {
        var a = rankMap(prev || []), b = rankMap(next || []);
        /** @type {DirectorPassEvent[]} */
        var ev: DirectorPassEvent[] = [];
        for (var n in b) {
            if (a[n] === undefined || b[n] >= a[n]) continue;
            for (var m in a) {
                if (m === n || b[m] === undefined) continue;
                if (a[m] < a[n] && b[m] > b[n]) ev.push({ nick: n, passed: m, rank: b[n] + 1, passedRank: b[m] + 1 });
            }
        }
        ev.sort(function (x, y) { return x.rank - y.rank || x.passedRank - y.passedRank || cmpStr(x.nick, y.nick) || cmpStr(x.passed, y.passed); });
        return ev.slice(0, max || 5);
    }
    /** @param {readonly string[] | null | undefined} a @param {readonly string[] | null | undefined} b @returns {boolean} */
    function sameList(a: readonly string[] | null | undefined, b: readonly string[] | null | undefined): boolean {
        if (!a || !b || a.length !== b.length) return false;
        for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
        return true;
    }
    /* adds { t, r } when the order changed; keeps the newest cap entries. Returns true when added. */
    /** @param {DirectorHistEntry[]} hist @param {readonly string[]} snap @param {number} now @param {number} [cap] @returns {boolean} */
    function pushHistory(hist: DirectorHistEntry[], snap: readonly string[], now: number, cap?: number): boolean {
        cap = cap || MAX_HISTORY;
        var last = hist.length ? hist[hist.length - 1] : null;
        if (last && sameList(last.r, snap)) return false;
        hist.push({ t: now, r: snap.slice() });
        if (hist.length > cap) hist.splice(0, hist.length - cap);
        return true;
    }
    /* rank (1-based, 0 = not listed) of nick over time: [[t, rank], ...] */
    /** @param {DirectorHistEntry[]} hist @param {string} nick @param {number} [since] @returns {Array<[number, number]>} */
    function rankSeries(hist: DirectorHistEntry[], nick: string, since?: number): Array<[number, number]> {
        /** @type {Array<[number, number]>} */
        var out: Array<[number, number]> = [];
        for (var i = 0; i < hist.length; i++) {
            if (since && hist[i].t < since && i + 1 < hist.length && hist[i + 1].t <= since) continue;
            var r = hist[i].r.indexOf(nick);
            /* a nick twice on that board: which row is his is unknown, so not listed (it took the first one) */
            if (r >= 0 && hist[i].r.indexOf(nick, r + 1) >= 0) r = -1;
            out.push([hist[i].t, r + 1]);
        }
        return out;
    }
    /* #195: the top-depth changes between two whole boards (their raw nicks), for the Mini Scripts'
     * Leaderboard History: a nick that is not empty and is on each whole board once is followed
     * (entry, exit, rank: 1-based, 0 not in the top); a repeated or empty nick is only counted, as rankMap
     * leaves it out of "X passed Y" (group: how many of its rows were in the top, from -> to). A name is
     * a name on the board, not a player: two boards say nothing of who joined, left or died. */
    /** @param {readonly string[]} prev @param {readonly string[]} next @param {number} [depth] @returns {LmBoardChange[]} */
    function boardChanges(prev: readonly string[], next: readonly string[], depth?: number): LmBoardChange[] {
        var d = depth || LB_DEPTH;
        var key = function (n: unknown): string { return typeof n === 'string' && n.trim() ? n : ''; };
        var counts = function (list: readonly string[]): Map<string, number> {
            var m = new Map<string, number>();
            for (var i = 0; i < list.length; i++) { var k = key(list[i]); m.set(k, (m.get(k) || 0) + 1); }
            return m;
        };
        var tops = function (list: readonly string[]): Map<string, number[]> {
            var m = new Map<string, number[]>();
            for (var i = 0; i < list.length && i < d; i++) {
                var k = key(list[i]), rs = m.get(k);
                if (rs) rs.push(i + 1); else m.set(k, [i + 1]);
            }
            return m;
        };
        var ca = counts(prev), cb = counts(next), ta = tops(prev), tb = tops(next);
        /** @type {LmBoardChange[]} */
        var out: LmBoardChange[] = [];
        var seen = new Set<string>();
        var visit = function (n: string) {
            if (seen.has(n)) return;
            seen.add(n);
            var a = ta.get(n) || [], b = tb.get(n) || [];
            if (a.length === b.length && a.every(function (r, i) { return r === b[i]; })) return;
            if (!n || (ca.get(n) || 0) > 1 || (cb.get(n) || 0) > 1) {
                if (a.length !== b.length) out.push({ kind: 'group', nick: n, from: a.length, to: b.length });
                return;
            }
            out.push({ kind: !a.length ? 'entry' : !b.length ? 'exit' : 'rank', nick: n, from: a.length ? a[0]! : 0, to: b.length ? b[0]! : 0 });
        };
        tb.forEach(function (_r, n) { visit(n); });
        ta.forEach(function (_r, n) { visit(n); });
        return out;
    }

    /* #195 MS-R05 (owner decision 2026-12-12: one shared recorder): the one observer of the main
     * connection's leaderboard, for the Director's History and ticker and the Mini Scripts'
     * Leaderboard History. One 'leaderboard' listener while anyone subscribes, none while nobody does.
     * Each board is read once (the main connection's whole board, its raw nicks: the event of a unit or
     * a Full Map source reads the same board again and is left out as a repeat), checked once (over
     * BOARD_ROWS rows it is no board: the next one is a baseline; an empty one says nothing and is left
     * out) and compared once: changes() (boardChanges, top 10) and passes() (diffLeaderboard of the
     * cleaned top LB_DEPTH) are worked out on the first ask and kept. Only the last board is kept; each
     * view keeps its own bounded timeline. prevSeq is the board before it on the same connection (0: a
     * baseline), so a view that skipped a board (out of spectating, a hidden tab) never compares two
     * boards it did not see one after the other. A view that throws does not stop the others. */
    var BOARD_ROWS = 256;
    /** @param {DirectorBoardEnv} env @returns {DirectorBoardRecorder} */
    function createBoardRecorder(env: DirectorBoardEnv): DirectorBoardRecorder {
        /** @type {Array<(obs: DirectorBoardObs) => void>} */
        var subs: Array<(obs: DirectorBoardObs) => void> = [];
        /** @type {DirectorBoardObs | null} */
        var last: DirectorBoardObs | null = null;
        var seq = 0;
        /** @type {(() => void) | null} */
        var detach: (() => void) | null = null;
        /* only the names of the board before it are kept (never that board: no chain of boards) */
        /** @param {number} s @param {number} ps @param {number} gen @param {readonly string[]} names @param {readonly string[] | null} prevNames @returns {DirectorBoardObs} */
        function observe(s: number, ps: number, gen: number, names: readonly string[], prevNames: readonly string[] | null): DirectorBoardObs {
            /** @type {string[] | null} */
            var top: string[] | null = null;
            /** @type {LmBoardChange[] | null} */
            var ch: LmBoardChange[] | null = null;
            /** @type {DirectorPassEvent[] | null} */
            var pa: DirectorPassEvent[] | null = null;
            var obs: DirectorBoardObs = {
                seq: s, prevSeq: ps, gen: gen, names: names,
                top: function () { return top || (top = lbSnapshot(names)); },
                changes: function () { return ch || (ch = prevNames ? boardChanges(prevNames, names, 10) : []); },
                passes: function () { return pa || (pa = prevNames ? diffLeaderboard(lbSnapshot(prevNames), obs.top(), 5) : []); }
            };
            return obs;
        }
        function onBoard() {
            /** @type {string[] | null} */
            var names: string[] | null = null, gen = 0;
            try { names = env.board(); gen = env.generation(); } catch (e) { names = null; }
            if (!names || names.length > BOARD_ROWS) { last = null; return; }
            if (!names.length) return;
            var prev = last && last.gen === gen ? last : null;
            if (prev && sameList(prev.names, names)) return;
            var obs = last = observe(++seq, prev ? prev.seq : 0, gen, Object.freeze(names), prev ? prev.names : null);
            var list = subs.slice();
            for (var i = 0; i < list.length; i++) { try { list[i]!(obs); } catch (e) { } }
        }
        return {
            subscribe: function (fn: (obs: DirectorBoardObs) => void) {
                if (!detach) {
                    try { detach = env.listen(onBoard); } catch (e) { detach = null; }
                    if (!detach) return null;
                }
                subs.push(fn);
                var done = false;
                return function () {
                    if (done) return;
                    done = true;
                    var i = subs.indexOf(fn);
                    if (i >= 0) subs.splice(i, 1);
                    if (subs.length || !detach) return;
                    var off = detach;
                    detach = null; last = null;
                    try { off(); } catch (e) { }
                };
            },
            _counts: function () { return { subs: subs.length, attached: detach !== null, last: last !== null, seq: seq }; }
        };
    }

    /** @param {DirectorRect} a @param {DirectorRect} b @returns {number} */
    function overlapArea(a: DirectorRect, b: DirectorRect): number {
        var w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        return w > 0 && h > 0 ? w * h : 0;
    }
    /* first candidate spot (x, y) of a w x h box that covers none of the avoid rectangles, else the one
     * covering the least; spots off screen are skipped */
    /** @param {{ w: number, h: number }} view @param {number} w @param {number} h @param {DirectorPoint[]} cands @param {DirectorRect[]} avoid @param {number | null} [margin] @returns {{ x: number, y: number, overlap: number }} */
    function pickSpot(view: { w: number, h: number }, w: number, h: number, cands: DirectorPoint[], avoid: DirectorRect[], margin?: number | null): { x: number, y: number, overlap: number } {
        margin = margin == null ? 4 : margin;
        /** @type {{ x: number, y: number, overlap: number } | null} */
        var best: { x: number, y: number, overlap: number } | null = null;
        for (var i = 0; i < cands.length; i++) {
            var c = cands[i], r = { left: c.x, top: c.y, right: c.x + w, bottom: c.y + h };
            if (r.left < 0 || r.top < 0 || r.right > view.w + 0.5 || r.bottom > view.h + 0.5) continue;
            var m = { left: r.left - margin, top: r.top - margin, right: r.right + margin, bottom: r.bottom + margin }, ov = 0;
            for (var j = 0; j < avoid.length; j++) ov += overlapArea(m, avoid[j]);
            if (!ov) return { x: c.x, y: c.y, overlap: 0 };
            if (!best || ov < best.overlap) best = { x: c.x, y: c.y, overlap: ov };
        }
        return best || { x: Math.max(0, Math.round((view.w - w) / 2)), y: 0, overlap: -1 };
    }

    var pure = {
        ease: ease, EASINGS: EASINGS, isPlayerCell: isPlayerCell, groupKey: groupKey, groupCells: groupCells,
        updateTracks: updateTracks, scoreGroups: scoreGroups, pickFocus: pickFocus, followStep: followStep,
        transitionPoint: transitionPoint, flipPt: flipPt, validBookmark: validBookmark, markPoint: markPoint, parseBookmarks: parseBookmarks,
        validNick: validNick, nickKey: nickKey, parseWatch: parseWatch, parseConfig: parseConfig, lbSnapshot: lbSnapshot,
        diffLeaderboard: diffLeaderboard, pushHistory: pushHistory, rankSeries: rankSeries, boardChanges: boardChanges, createBoardRecorder: createBoardRecorder, pickSpot: pickSpot,
        LIMITS: { MAX_BOOKMARKS: MAX_BOOKMARKS, MAX_WATCH: MAX_WATCH, MAX_HISTORY: MAX_HISTORY, COORD_MAX: COORD_MAX }
    };

    /** @type {DirectorApi} */
    var api: DirectorApi = W.LMDirector = { _pure: pure, enabled: false, camPoint: function () { return null; } };

    var D = W.document;
    if (!D || typeof D.addEventListener !== 'function' || typeof D.createElement !== 'function') return;

    /* ═══ Text ═══ */

    /* texts: the language packs (developers/i18n/src, keys modules.director.*); {0} {1} are filled
     * with a and b */
    var P = 'modules.director.';
    /** @param {string} k @param {string | number} [a] @param {string | number} [b] @returns {string} */
    function t(k: string, a?: string | number, b?: string | number): string {
        var v = a === undefined ? null : b === undefined ? [a] : [a, b];
        return typeof W.lmT === 'function' ? W.lmT(P + k, v) : k;
    }

    /* 'rtl' for Arabic */
    /** @returns {string} */
    function textDir(): string { return W.LMi18n && typeof W.LMi18n.dir === 'function' ? W.LMi18n.dir() : 'ltr'; }
    /** @param {unknown} msg */
    function toast(msg: unknown) {
        /* plain text in, escaped for toastr's HTML via canonical html-escape / ui-kit owner */
        var u = W.LM && W.LM.ui;
        if (u && typeof u.toast === 'function') { u.toast('info', msg, { timeOut: 1800 }); return; }
        try {
            var esc = W.LM && W.LM.utils && typeof W.LM.utils.escapeBasic === 'function' ? W.LM.utils.escapeBasic : null;
            if (W.toastr && esc) W.toastr.info(esc(String(msg)), '', { timeOut: 1800 });
        } catch (e) { }
    }
    /* the HUD's own mass text (Settings > Mass > Mass format, as the leaderboard and team list) */
    /** @param {number | null | undefined} m @returns {string} */
    function shortMass(m: number | null | undefined): string {
        m = Math.round(m || 0);
        var a = W.application;
        return String(a && typeof a.shortMassFormat === 'function' ? a.shortMassFormat(m) : m);
    }
    /** @param {string | null | undefined} n @returns {string} */
    function nickText(n: string | null | undefined): string { return n && n.trim() ? n : t('noName'); }

    /* ═══ Stored data ═══ */

    var KEY_CFG = 'lm-director', KEY_MARKS = 'lm-director-bookmarks', KEY_WATCH = 'lm-director-watch';
    /* the shared storage read and JSON write (utils/_namespace.js): a full storage gives false. A key
     * whose read failed (the storage threw, #212) keeps its defaults for this session and is written
     * again only when lmUtil.lsWritable says nothing unread would be replaced. */
    var unread: Record<string, boolean> = {};
    /** @param {string} k */
    function read(k: string): string | null { var rd = W.lmUtil.lsRead(k); unread[k] = !rd.ok; return rd.value; }
    /* #212: stored text that is not JSON of its shape (list: an array, else an object) reads as the
     * defaults and the next save replaces it: one bounded raw copy first (lmUtil.lsKeepBroken) */
    /** @param {string} k @param {string | null} raw @param {boolean} list */
    function checked(k: string, raw: string | null, list: boolean): string | null {
        var v = raw ? parseJSON(raw) : null;
        if (raw && !(v && typeof v === 'object' && Array.isArray(v) === list) && typeof W.lmUtil.lsKeepBroken === 'function') W.lmUtil.lsKeepBroken(k, raw);
        return raw;
    }
    /* #212 review (finding 6): two tabs. Each store is noted as read and written (map-settings.js lmBagNote) and saved
     * with lmBagText: the whole value as before while the store still holds what this tab noted (one tab: the same
     * bytes), else the stored value with this tab's changes put over it: the configuration per field (a stored field
     * this version does not know stays), the watch list per nick and the bookmarks per bookmark (map-settings.js
     * lmBagMergeRows: one this tab added or removed is its own, another tab's additions and removals stay). */
    /* a list as rows: an item under its key and its count so far (two equal bookmarks are two rows) */
    /** @param {unknown[]} list @param {(x: unknown) => string} key @returns {Record<string, unknown>} */
    function listMap(list: unknown[], key: (x: unknown) => string): Record<string, unknown> {
        var out = Object.create(null) as Record<string, unknown>, n = Object.create(null) as Record<string, number>;
        list.forEach(function (x) { var k = key(x); n[k] = (n[k] || 0) + 1; out[k + '#' + n[k]] = x; });
        return out;
    }
    /** @param {string} k @param {unknown} v @returns {Record<string, unknown> | null} the rows of a list store (null: the configuration) */
    function listRows(k: string, v: unknown): Record<string, unknown> | null {
        return k === KEY_CFG || !Array.isArray(v) ? null : listMap(v, k === KEY_WATCH ? function (x) { return String(x); } : function (x) { return JSON.stringify(x); });
    }
    /* this tab's rows of a store */
    function rowsOf(k: string, v: unknown): Record<string, string> {
        var m = listRows(k, v);
        return lmBagRows(m || (isRec(v) ? v : null));
    }
    /* the owner's merge of a list store (lmBagText): the stored list (raw, checked as a load checks it) and this tab's (v) per row */
    function listMerge(k: string, raw: string | null, v: unknown[], rows: Record<string, string>): LmBagMerge {
        return function (_stored, seen) {
            var cur = parseJSON(raw);
            if (!Array.isArray(cur)) return { text: JSON.stringify(v), kept: false, gone: null };
            var sv: unknown[] = k === KEY_WATCH ? parseWatch(cur) : parseBookmarks(cur), sm = listRows(k, sv) || {}, vm = listRows(k, v) || {}, key: string;
            var m = lmBagMergeRows(sm, lmBagRows(sm), vm, rows, seen, null), out: unknown[] = [];
            for (key in m) out.push(m[key]);
            var list = k === KEY_WATCH ? parseWatch(out) : parseBookmarks(out), text = JSON.stringify(list);
            return { text: text, kept: text !== JSON.stringify(v), gone: null };
        };
    }
    /* the note of a load: raw the text read, v the value this tab made of it */
    function noteRead(k: string, raw: string | null, v: unknown) {
        if (unread[k] || typeof lmBagLoad !== 'function') return;
        var stored = k === KEY_CFG ? parseJSON(raw) : null;
        lmBagLoad(k, raw, rowsOf(k, v), isRec(stored) && !Array.isArray(stored) ? stored : null);
    }
    /** @param {string} k @param {unknown} v */
    function write(k: string, v: unknown): boolean {
        if (unread[k]) { if (!W.lmUtil.lsWritable(k)) return false; unread[k] = false; }
        if (typeof lmBagText !== 'function' || typeof lmBagMergeRows !== 'function') return W.lmUtil.lsSetJson(k, v);
        try {
            var ls = W.localStorage, raw = ls.getItem(k), rows = rowsOf(k, v);
            var w = lmBagText(k, raw, v as object, rows, Array.isArray(v) ? listMerge(k, raw, v, rows) : undefined);
            if (w.text !== null) ls.setItem(k, w.text);
            lmBagNote(k, w.text, rows, w.kept, w.gone, w.extra);
            return true;
        } catch (e) { return false; }
    }
    var cfgRaw = checked(KEY_CFG, read(KEY_CFG), false), marksRaw = checked(KEY_MARKS, read(KEY_MARKS), true), watchRaw = checked(KEY_WATCH, read(KEY_WATCH), true);
    var cfg = parseConfig(cfgRaw);
    var marks = parseBookmarks(marksRaw);
    var watch = parseWatch(watchRaw);
    noteRead(KEY_CFG, cfgRaw, cfg); noteRead(KEY_MARKS, marksRaw, marks); noteRead(KEY_WATCH, watchRaw, watch);
    function saveCfg() { write(KEY_CFG, cfg); }
    function saveMarks() { write(KEY_MARKS, marks); }
    function saveWatch() { write(KEY_WATCH, watch); }

    /* ═══ Game state ═══ */

    /** @returns {LmConnection | null} */
    function LMo(): LmConnection | null { return W.legendmod || null; }
    /** @param {LmConnection | null} LM @returns {LM is LmConnection} */
    function spectating(LM: LmConnection | null): LM is LmConnection {
        return !!(LM && !LM.play && !(LM.playerCellsMulti && LM.playerCellsMulti.length));
    }
    /** @param {LmConnection | null} LM @returns {boolean} */
    function worldSpec(LM: LmConnection | null): boolean { return !!(LM && LM._isWorldSpectating && LM.isLegendWorld); }
    /* really watching a game (not only out of it, e.g. in the menu after a death) */
    /** @param {LmConnection | null} LM @returns {boolean} */
    function watching(LM: LmConnection | null): boolean { return spectating(LM) && !!(LM.isSpectateEnabled || LM.isFreeSpectate || worldSpec(LM)); }
    /* 'cam' = the director can steer; otherwise why not */
    /** @param {LmConnection | null} LM @returns {'playing' | 'fixed' | 'nospec' | 'locked' | 'follow' | 'cam'} */
    function camMode(LM: LmConnection | null): 'playing' | 'fixed' | 'nospec' | 'locked' | 'follow' | 'cam' {
        if (!spectating(LM)) return 'playing';
        var lm = LM;
        if (!(lm.isFreeSpectate || worldSpec(lm))) return lm.isSpectateEnabled ? 'fixed' : 'nospec';
        if (W.LMHudHelpers && W.LMHudHelpers['camLocked']) return 'locked';
        if (lm._lmSpecLb != null || lm._lmSpecCell) return 'follow';
        return 'cam';
    }
    /** @param {LmConnection | null} LM @returns {DirectorPoint | null} */
    function camera(LM: LmConnection | null): DirectorPoint | null {
        var R = W.drawRender;
        if (R && fin(R.camX) && fin(R.camY)) return { x: R.camX, y: R.camY };
        if (LM && fin(LM.viewX) && fin(LM.viewY)) return { x: LM.viewX, y: LM.viewY };
        return null;
    }
    /** @param {LmConnection | null} LM @param {number} i @returns {string} */
    function lbNick(LM: LmConnection | null, i: number): string {
        var e = LM && LM.leaderboard && LM.leaderboard[i];
        return e && typeof e.nick === 'string' ? e.nick : '';
    }
    /* rank of the row with this nick's key (nickKey), 0 none */
    /** @param {LmConnection | null} LM @param {string} nick @returns {number} */
    function lbRank(LM: LmConnection | null, nick: string): number {
        var key = nickKey(nick);
        if (!key || !LM || !LM.leaderboard) return 0;
        for (var i = 0; i < LM.leaderboard.length; i++) if (nickKey(lbNick(LM, i)) === key) return i + 1;
        return 0;
    }
    /* Who a ghost is: the core's ghost identity (mb-ghosts.js: lmGhostName, lmGhostAtRow,
     * lmGhostOfName), the same answer the leaderboard, the ghost labels and a click give. The
     * director only takes the cell and, for the camera, its position (placed: finite coordinates;
     * none: the camera keeps its last spot, held). Identity first, then the position. */
    /* LB-R17: what is known beside the current board's row i: the core's one reading of a row
     * (lmGhostObsAtRow: identity by lmGhostAtRow, mass null when not known, 0 a mass, x / y null
     * unless finite), the same the leaderboard's mass and sector column shows. Exact only (no
     * approximate LM_OBS_NEAR value in the director). Fills the one module-level _obs (no
     * allocation per call); read it before the next call. */
    /** @type {DirectorObs} */
    var _obs: DirectorObs = { at: -1, gi: -1, mass: null, x: null, y: null, status: 0 };
    /* LB-R02: an expired ghost list (lmGhostListExpired: older than LM_GHOST_LIST_MAX_AGE; a list
     * without a time never expires) is not known, as on the leaderboard and the teamboard: every
     * director read of a ghost (rowObs, rowPlaced, ghostOf) sees none */
    /** @param {LmConnection | null} LM @returns {boolean} */
    function ghostsOld(LM: LmConnection | null): boolean { return !!LM && typeof W.lmGhostListExpired === 'function' && W.lmGhostListExpired(LM, Date.now()); }
    /** @param {LmConnection | null} LM @param {number} i @returns {DirectorObs} */
    function rowObs(LM: LmConnection | null, i: number): DirectorObs {
        if (LM && typeof W.lmGhostObsAtRow === 'function' && !ghostsOld(LM)) return W.lmGhostObsAtRow(LM, i, _obs, false);
        _obs.at = _obs.gi = -1; _obs.mass = _obs.x = _obs.y = null; _obs.status = 0;
        return _obs;
    }
    /* row i's player's own ghost, with a place (LM_OBS_RESOLVED): its x / y / mass are in _obs */
    /** @param {LmConnection | null} LM @param {number} i @returns {boolean} */
    function rowPlaced(LM: LmConnection | null, i: number): boolean { return rowObs(LM, i).status === W.LM_OBS_RESOLVED; }
    /** @param {{ x?: number, y?: number, mass?: number } | null | undefined} g @returns {{ x: number, y: number, mass?: number } | null} */
    function isPlaced(g: { x?: number, y?: number, mass?: number } | null | undefined): g is { x: number, y: number, mass?: number } { return !!g && fin(g.x) && fin(g.y); }
    function placed(g: { x?: number, y?: number, mass?: number } | null | undefined): { x: number, y: number, mass?: number } | null { return isPlaced(g) ? g : null; }
    /* the placed ghost of the player with this nick: only while exactly one ghost is known as him
     * (lmGhostOfName; two players of one nick are not told apart by it). lmGhostOfName matches the
     * name exactly, so it is asked for the one spelling (lmGhostName) of the ghosts whose name has
     * this nick's key (nickKey); two spellings of one key are two players: none is taken */
    /** @param {LmConnection} LM @param {string} nick @returns {string} */
    function ghostSpelling(LM: LmConnection, nick: string): string {
        var key = nickKey(nick), gc = LM.ghostCells, n = gc ? gc.length : 0;
        /** @type {string | null} */
        var sp: string | null = null;
        for (var i = 0; i < n; i++) {
            var gn = gc[i] ? W.lmGhostName(LM, i) : null;
            if (!gn || nickKey(gn) !== key) continue;
            if (sp === null) sp = gn;
            else if (sp !== gn) return '';
        }
        return sp === null ? nick : sp;
    }
    /** @param {LmConnection | null} LM @param {string} nick @returns {{ x: number, y: number, mass?: number } | null} */
    function ghostOf(LM: LmConnection | null, nick: string): { x: number, y: number, mass?: number } | null {
        var k = nick && LM && !ghostsOld(LM) ? W.lmGhostOfName(LM, ghostSpelling(LM, nick)) : -1;
        return k >= 0 && LM ? placed(LM.ghostCells[k]) : null;
    }
    /* centre and mass of one group (nick + colour: the raw nick of groupCells' key) or, with
     * color === undefined, of the biggest group with that nick's key (nickKey: a watched or followed
     * nick; prefer: the colour followed last). Fresh every frame: no stale positions. */
    /** @type {DirectorPos} */
    var _pos: DirectorPos = { x: 0, y: 0, mass: 0, color: null };
    /** @param {LmConnection} LM @param {string} nick @param {DirectorColor} [color] @param {DirectorColor} [preferColor] @returns {DirectorPos | null} */
    function playerPos(LM: LmConnection, nick: string, color?: DirectorColor, preferColor?: DirectorColor): DirectorPos | null {
        var cs = LM.cells || [];
        /** @type {{ w: number, x: number, y: number, color: DirectorColor } | null} */
        var best: { w: number, x: number, y: number, color: DirectorColor } | null = null;
        var i, c;
        if (color !== undefined) {
            var ws = 0, wx = 0, wy = 0;
            for (i = 0; i < cs.length; i++) {
                c = cs[i];
                if (!isPlayerCell(c) || (c.nick || '') !== nick || c.color !== color) continue;
                var w = c.size * c.size; ws += w; wx += c.x * w; wy += c.y * w;
            }
            if (!ws) return null;
            _pos.x = wx / ws; _pos.y = wy / ws; _pos.mass = ws / 100; _pos.color = color;
            return _pos;
        }
        /** @type {Record<string, { w: number, x: number, y: number, color: DirectorColor } | undefined>} */
        var map: Record<string, { w: number, x: number, y: number, color: DirectorColor } | undefined> = Object.create(null);
        var key = nickKey(nick);
        for (i = 0; i < cs.length; i++) {
            c = cs[i];
            if (!isPlayerCell(c) || nickKey(c.nick) !== key) continue;
            var k = (c.color == null ? '' : String(c.color)) + '\u0001' + cellAccId(c), g = map[k];
            if (!g) g = map[k] = { w: 0, x: 0, y: 0, color: c.color };
            var w2 = c.size * c.size; g.w += w2; g.x += c.x * w2; g.y += c.y * w2;
        }
        var bestKey = '';
        for (var mapKey in map) {
            var m = map[mapKey];
            if (!m) continue;
            if (!best || (m.color === preferColor && best.color !== preferColor) ||
                ((m.color === preferColor) === (best.color === preferColor) && (m.w > best.w || (m.w === best.w && cmpStr(mapKey, bestKey) < 0)))) {
                best = m;
                bestKey = mapKey;
            }
        }
        if (!best) return null;
        _pos.x = best.x / best.w; _pos.y = best.y / best.w; _pos.mass = best.w / 100; _pos.color = best.color;
        return _pos;
    }
    /** @param {LmConnection} LM @param {string} nick @param {DirectorColor} colVal @param {boolean} hasExact @param {number} accId @returns {DirectorPos | null} */
    function exactGroupPos(LM: LmConnection, nick: string, colVal: DirectorColor, hasExact: boolean, accId: number): DirectorPos | null {
        var cs = LM.cells || [];
        var ws = 0, wx = 0, wy = 0;
        var matchedColor: DirectorColor = colVal;
        for (var i = 0; i < cs.length; i++) {
            var c = cs[i];
            if (!isPlayerCell(c) || (c.nick || '') !== nick || cellAccId(c) !== accId) continue;
            if (hasExact) {
                if (colVal == null ? c.color != null : c.color !== colVal) continue;
            } else {
                if ((c.color == null ? '' : String(c.color)) !== String(colVal)) continue;
                matchedColor = c.color;
            }
            var w = c.size * c.size; ws += w; wx += c.x * w; wy += c.y * w;
        }
        if (!ws) return null;
        _pos.x = wx / ws; _pos.y = wy / ws; _pos.mass = ws / 100; _pos.color = matchedColor;
        return _pos;
    }

    /* ═══ Director state ═══ */

    /** @type {DirectorState} */
    var st: DirectorState = {
        enabled: false, auto: false, broadcast: false,
        sel: { key: null, partner: null, since: 0, lostAt: null, changed: false },
        ranked: [], tracks: {}, lastScore: 0,
        manual: null,          /* { type: 'player', nick, color } | { type: 'point', x, y, zoom, name } */
        manualUntil: 0,        /* auto camera: the manual choice holds until then */
        releasedUntil: 0,      /* manual override: the director leaves the camera alone until then */
        lastId: '', tr: null, out: { x: 0, y: 0 }, follow: { x: 0, y: 0 }, has: false, lastT: 0, lastHeld: 0,
        hold: null, holdAt: 0, holdId: '', zoomTr: null,
        camLM: null, camSeq: 0, camWatching: false,  /* camera scope: the connection, its _connectSeq and watching() the transient camera belongs to */
        hist: [], ticker: [], lbLast: 0, lbSeq: 0,
        watchIdx: -1, picking: false, raf: 0
    };

    /** @returns {number} */
    function now(): number { return (W.performance && W.performance.now) ? W.performance.now() : Date.now(); }

    /** @param {LmConnection} LM @param {number} tm */
    function scoreTick(LM: LmConnection, tm: number) {
        var groups = groupCells(LM.cells);
        updateTracks(st.tracks, groups, tm);
        /** @type {Record<string, boolean>} */
        var wl: Record<string, boolean> = {};
        for (var i = 0; i < watch.length; i++) wl[watch[i]] = true;
        st.ranked = scoreGroups(groups, st.tracks, { now: tm, lbTop: lbNick(LM, 0), watch: wl });
        if (st.auto) pickFocus(st.sel, st.ranked, tm, { dwellMs: cfg.dwellSec * 1000, hyst: cfg.hystPct / 100, minGap: 3, graceMs: 1500 });
    }

    /* what the camera should look at right now: { id, x, y } or null (camera left alone) */
    /** @type {DirectorTarget} */
    var _tgt: DirectorTarget = { id: '', x: 0, y: 0 };
    /** @param {LmConnection} LM @param {number} tm @returns {DirectorTarget | null} */
    function target(LM: LmConnection, tm: number): DirectorTarget | null {
        var m = st.manual, p;
        if (m && st.auto && tm >= st.manualUntil) m = st.manual = null;
        if (m) {
            if (m.type === 'point') { _tgt.id = 'b'; _tgt.x = m.x; _tgt.y = m.y; return _tgt; }
            p = playerPos(LM, m.nick, undefined, m.color);
            _tgt.id = 'w:' + m.nick;
            if (p) { m.color = p.color; return hold(p.x, p.y, tm); }
            var g = ghostOf(LM, m.nick);
            if (g) return hold(g.x, g.y, tm);
            return held(tm);
        }
        if (!st.auto) return null;
        if (!st.sel.key) {
            /* nothing worth watching in view: the leaderboard #1 (its ghost cell, when the server sends them) */
            var top = lbNick(LM, 0);
            if (!top || !rowPlaced(LM, 0)) return null;
            _tgt.id = 'g:' + top;
            /* rowPlaced checks LM_OBS_RESOLVED, which gives finite _obs.x / _obs.y */
            var ox = _obs.x, oy = _obs.y;
            return ox === null || oy === null ? null : hold(ox, oy, tm);
        }
        var sk = st.sel.key;
        _tgt.id = 'a:' + sk;
        p = keyPos(LM, sk);
        if (!p) return held(tm);
        var x = p.x, y = p.y;
        /* a fight: the middle of both players, so both stay on screen */
        if (st.sel.partner) {
            var q = keyPos(LM, st.sel.partner);
            if (q) { x = (x + q.x) / 2; y = (y + q.y) / 2; }
        }
        return hold(x, y, tm);
    }
    /* centre and mass of the one group of a key (nick + colour + account id): the colour comes back as a
     * string in the key, so the group is found by its key first; the camera and the broadcast HUD resolve the same group */
    /** @param {LmConnection} LM @param {string} key @returns {DirectorPos | null} */
    function keyPos(LM: LmConnection, key: string): DirectorPos | null {
        var parsed = parseGroupKey(key), cur = null;
        for (var i = 0; i < st.ranked.length; i++) if (st.ranked[i].key === key) { cur = st.ranked[i]; break; }
        return exactGroupPos(LM, parsed.nick, cur ? cur.color : parsed.col, !!cur, parsed.accId);
    }
    /** @param {number} x @param {number} y @param {number} tm @returns {DirectorTarget} */
    function hold(x: number, y: number, tm: number): DirectorTarget {
        if (!st.hold) st.hold = { x: 0, y: 0 };
        st.hold.x = x; st.hold.y = y; st.holdAt = tm; st.holdId = _tgt.id;
        _tgt.x = x; _tgt.y = y;
        return _tgt;
    }
    /* out of view: keep looking at the last spot of the same target (_tgt.id) for 4 s (the auto camera switches after its grace time) */
    /** @param {number} tm @returns {DirectorTarget | null} */
    function held(tm: number): DirectorTarget | null {
        var age = tm - st.holdAt;
        if (!st.hold || st.holdId !== _tgt.id || !(age >= 0 && age <= 4000)) return null;
        _tgt.x = st.hold.x; _tgt.y = st.hold.y;
        return _tgt;
    }
    function clearHold() { st.hold = null; st.holdAt = 0; st.holdId = ''; }
    /* the transient camera (glide, follow point, hold, zoom) belongs to one connection, socket (_connectSeq)
     * and watch: another one, or the end of watching (play, Multibox, the menu), drops it (polled: camPoint, loop, setManual).
     * The scoring (tracks, ranking, the auto choice and its cadence) belongs to one world: another connection or
     * socket (or disable, which forgets the connection) starts it afresh, so a same nick + colour on the new server
     * gets no activity or split from the old one. The end of a watch on the same world keeps it (updateTracks counts
     * no change across a gap of more than 1 s). */
    function clearCameraTransient() { st.has = false; st.lastId = ''; st.lastT = 0; st.tr = null; st.zoomTr = null; clearHold(); }
    /** @param {LmConnection} LM @param {boolean} w */
    function syncCameraScope(LM: LmConnection, w: boolean) {
        var seq = +(LM._connectSeq || 0);
        if (LM !== st.camLM || seq !== st.camSeq) {
            st.tracks = {}; st.ranked = []; st.lastScore = 0;
            st.sel = { key: null, partner: null, since: 0, lostAt: null, changed: false };
        }
        if (LM !== st.camLM || seq !== st.camSeq || (st.camWatching && !w)) clearCameraTransient();
        st.camLM = LM; st.camSeq = seq; st.camWatching = w;
    }
    /* Rotate Map (the mapFlip hook of _retranslateAllOnFlip, once per changed orientation): the manual point always,
     * the transient camera of this scope (hold, glide start, follow and output points) with the map; no glide restarts */
    /** @param {LmHookMap['mapFlip']} d */
    function onMapFlip(d: LmHookMap['mapFlip']) {
        var LM = d.conn, m = st.manual;
        if (LM !== LMo()) return;
        if (m && m.type === 'point') flipPt(LM, m, d.x, d.y);
        if (LM !== st.camLM || +(LM._connectSeq || 0) !== st.camSeq) { clearCameraTransient(); return; }
        flipPt(LM, st.hold, d.x, d.y);
        if (st.has) { flipPt(LM, st.out, d.x, d.y); flipPt(LM, st.follow, d.x, d.y); }
        if (st.tr) { if (d.x) st.tr.fx = LM.translateX(st.tr.fx); if (d.y) st.tr.fy = LM.translateY(st.tr.fy); }
    }
    api.onMapFlip = onMapFlip;

    /*
     * Called by the game: sendCursor (free spectate, every cursor packet) and setView (World Spectate,
     * every frame). Returns the point to look at in the game's local coordinates, or null when the
     * director leaves the camera alone.
     */
    /** @param {LmConnection | null} [LM] @returns {DirectorPoint | null} */
    function camPoint(LM?: LmConnection | null): DirectorPoint | null {
        LM = LM || LMo();
        if (!st.enabled || !LM) return null;
        syncCameraScope(LM, watching(LM));
        var tm = now(), mode = camMode(LM);
        if (mode !== 'cam') {
            if (mode === 'follow') release(tm); /* a follow picked by hand counts as manual control */
            st.has = false;
            return null;
        }
        if (tm < st.releasedUntil) { st.has = false; return null; }
        var tg = target(LM, tm);
        if (!tg) { st.has = false; st.lastId = ''; return null; }
        var dt = st.lastT ? tm - st.lastT : 16;
        if (tm === st.lastT && st.has && tg.id === st.lastId) return st.out;
        st.lastT = tm;
        if (tg.id !== st.lastId || !st.has) {
            /* a new target: glide there from where the camera is now */
            var from = st.has ? st.out : camera(LM);
            if (!from) return null;
            st.tr = { fx: from.x, fy: from.y, start: tm, dur: cfg.transitionMs };
            st.follow.x = tg.x; st.follow.y = tg.y;
            st.lastId = tg.id;
        }
        followStep(st.follow, tg, dt, cfg.followMs);
        if (st.tr) {
            if (transitionPoint(st.tr, st.follow, tm, cfg.easing, st.out)) st.tr = null;
        } else {
            st.out.x = st.follow.x; st.out.y = st.follow.y;
        }
        st.has = true;
        st.lastHeld = tm;
        return st.out;
    }
    api.camPoint = camPoint;

    /* manual override: the camera is the player's for overrideSec seconds */
    /** @param {number} [tm] */
    function release(tm?: number) {
        tm = tm || now();
        st.releasedUntil = tm + cfg.overrideSec * 1000;
        st.manual = null;
        st.has = false;
        st.lastId = '';
        st.tr = null;
        st.zoomTr = null;
    }

    /** @param {number} z */
    function startZoom(z: number) {
        var LM = LMo();
        if (!LM || !(z > 0) || !(LM.zoomValue > 0)) return;
        st.zoomTr = { from: LM.zoomValue, to: z, start: now(), dur: Math.max(1, cfg.transitionMs) };
    }
    /** @param {LmConnection} LM @param {number} tm */
    function zoomStep(LM: LmConnection, tm: number) {
        var z = st.zoomTr;
        if (!z) return;
        var k = ease(cfg.easing, (tm - z.start) / z.dur);
        var zv = z.from + (z.to - z.from) * k;
        if (Number.isFinite(zv)) LM.zoomValue = Math.min(40, Math.max(0.01, zv));
        if (k >= 1) st.zoomTr = null;
    }

    /* a choice made by hand (watchlist, bookmark, candidate): the auto camera waits overrideSec */
    /** @param {DirectorManual | null} m */
    function setManual(m: DirectorManual | null) {
        var tm = now();
        ensureEnabled();
        var LM = LMo();
        if (LM) syncCameraScope(LM, watching(LM));
        st.manual = m; st.manualUntil = tm + cfg.overrideSec * 1000; st.releasedUntil = 0;
        clearHold(); st.lastId = ''; st.zoomTr = null;
        var mode = camMode(LM);
        if (mode === 'follow') {
            /* the director's choice replaces a running free spectate follow (_lmSpecLbCheck also drops its row and spot) */
            var lm = drNeed(LM);
            lm._lmSpecLb = null; lm._lmSpecLbCheck();
            if (typeof lm._lmSpecLbHud === 'function') lm._lmSpecLbHud();
            lm._lmSpecCellStop();
            mode = camMode(LM);
        }
        /* the zoom of a point is the director's only where it steers the camera */
        if (mode !== 'cam') toast(statusText(LM));
        else if (m && m.type === 'point' && m.zoom) startZoom(m.zoom);
        refresh();
    }

    /* ═══ Manual override from the mouse / touch ═══ */

    var moved = 0, movedAt = 0;
    /** @type {number | null} */
    var lastPX: number | null = null;
    /** @type {number | null} */
    var lastPY: number | null = null;
    function tagOf(t: EventTarget | null): unknown { return t && 'tagName' in t ? t.tagName : undefined; } /* the tag name of an event target, read as before: undefined for a target without one */
    function isUiTarget(t: EventTarget | null): boolean { return !!(ui.root && t && 'nodeType' in t && ui.root.contains(t as Node)); }
    /** @returns {boolean} */
    function directorHasCamera(): boolean { return st.enabled && st.has && now() - st.lastHeld < 500; }
    /** @param {PointerEvent} e */
    function onPointerMove(e: PointerEvent) {
        if (!st.enabled || st.picking || isUiTarget(e.target)) return;
        var tm = now();
        if (lastPX !== null && lastPY !== null && tagOf(e.target) === 'CANVAS' && directorHasCamera()) {
            if (tm - movedAt > 1000) moved = 0;
            moved += Math.abs(e.clientX - lastPX) + Math.abs(e.clientY - lastPY);
            movedAt = tm;
            if (moved > 80) { moved = 0; release(tm); refresh(); }
        }
        lastPX = e.clientX; lastPY = e.clientY;
    }
    /** @param {PointerEvent} e */
    function onPointerDown(e: PointerEvent) {
        if (!st.enabled || isUiTarget(e.target)) return;
        if (st.picking) { pickAt(e); return; }
        if (tagOf(e.target) === 'CANVAS' && directorHasCamera()) { release(); refresh(); }
    }

    /* ═══ Watchlist ═══ */

    /** @param {unknown} nick @returns {boolean} */
    function addWatch(nick: unknown): boolean {
        var n = validNick(nick);
        if (!n) return false;
        if (watch.indexOf(n) >= 0) return true;
        if (watch.length >= MAX_WATCH) { toast(t('watchFull')); return false; }
        watch.push(n);
        saveWatch();
        refresh();
        return true;
    }
    /** @param {string} nick @returns {boolean} */
    function removeWatch(nick: string): boolean {
        var i = watch.indexOf(nick);
        if (i < 0) return false;
        watch.splice(i, 1);
        /* the entries after it move up one: the position of Next / Prev moves with them (it stayed, so
         * after removing an entry before the followed one Next and Prev chose the followed one again) */
        if (i <= st.watchIdx) st.watchIdx--;
        saveWatch();
        refresh();
        return true;
    }
    /** @param {string} nick */
    function watchPlayer(nick: string) {
        if (!nick) return;
        setManual({ type: 'player', nick: nick, color: undefined });
    }
    /* Go on a row of the camera list: that row's group (its key), with its colour, as the auto camera
     * tells two players of one nick apart; by nick alone the camera went to the biggest of them. A row
     * whose group is no longer ranked follows the nick as before. */
    /** @param {string} key @param {string} nick */
    function watchCand(key: string, nick: string) {
        for (var i = 0; i < st.ranked.length; i++) {
            var c = st.ranked[i];
            if (c.key === key && c.nick) { setManual({ type: 'player', nick: c.nick, color: c.color }); return; }
        }
        watchPlayer(nick);
    }
    /** @param {number} dir */
    function cycleWatch(dir: number) {
        ensureEnabled();
        if (!watch.length) { toast(t('watchEmpty')); return; }
        st.watchIdx = ((st.watchIdx < 0 ? (dir > 0 ? -1 : 0) : st.watchIdx) + (dir > 0 ? 1 : -1) + watch.length) % watch.length;
        watchPlayer(watch[st.watchIdx]);
        toast(t('stFollowing', nickText(watch[st.watchIdx])));
    }
    /* biggest named player cell under the point (local game coordinates) */
    /** @param {LmConnection | null} LM @param {number} x @param {number} y @returns {DirectorCell | null} */
    function cellAt(LM: LmConnection | null, x: number, y: number): DirectorCell | null {
        var cs = (LM && LM.cells) || [];
        /** @type {DirectorCell | null} */
        var best: DirectorCell | null = null;
        for (var i = 0; i < cs.length; i++) {
            var c = cs[i];
            if (!isPlayerCell(c)) continue;
            var dx = x - c.x, dy = y - c.y;
            if (dx * dx + dy * dy <= c.size * c.size && (!best || c.size > best.size)) best = c;
        }
        return best;
    }
    /** @param {DirectorCell | null} c @returns {boolean} */
    function addCellNick(c: DirectorCell | null): boolean {
        var n = c && validNick(c.nick || '');
        if (!n) { toast(t('noCell')); return false; }
        var ok = addWatch(n); /* false: the watchlist is full (addWatch shows that) */
        if (ok) toast(t('watchAdded', n));
        return ok;
    }
    /** @returns {boolean} */
    function addUnderCursor(): boolean {
        ensureEnabled();
        var LM = LMo();
        if (!LM || !fin(LM.cursorX) || !fin(LM.cursorY)) return false;
        return addCellNick(cellAt(LM, LM.cursorX, LM.cursorY));
    }
    /** @param {unknown} [on] */
    function setPicking(on?: unknown) {
        st.picking = !!on;
        refresh();
    }
    /** @param {PointerEvent} e */
    function pickAt(e: PointerEvent) {
        if (tagOf(e.target) !== 'CANVAS' || isUiTarget(e.target)) return; /* taps on the panel and the HUD work as usual */
        e.preventDefault();
        e.stopPropagation();
        st.picking = false;
        var LM = LMo(), cam = camera(LM), scale = LM && fin(LM.viewScale) && LM.viewScale > 0 ? LM.viewScale : 1;
        var cw = (LM && LM.canvasWidth) || W.innerWidth, ch = (LM && LM.canvasHeight) || W.innerHeight;
        var dx = e.clientX - cw / 2, dy = e.clientY - ch / 2;
        /* #196 (experimental): the angled arena view; the cell drawn under the pointer */
        var R = W.drawRender, tl = R && R._lm25TOn && typeof R.lm25Unmap === 'function' ? R.lm25Unmap(dx / (cw / 2), dy / (ch / 2)) : null;
        if (tl) { dx = tl.x * cw / 2; dy = tl.y * ch / 2; }
        if (cam) addCellNick(cellAt(LM, cam.x + dx / scale, cam.y + dy / scale));
        refresh();
    }

    /* ═══ Bookmarks ═══ */

    /** @param {unknown} b @returns {number} */
    function addBookmark(b: unknown): number {
        var v = validBookmark(b);
        if (!v) return -1;
        if (marks.length >= MAX_BOOKMARKS) { toast(t('markFull')); return -1; }
        marks.push(v);
        saveMarks();
        refresh();
        return marks.length - 1;
    }
    /** @param {unknown} [name] @returns {number} */
    function saveView(name?: unknown): number {
        ensureEnabled();
        var LM = LMo(), cam = camera(LM);
        if (!cam) { toast(t('markNoView')); return -1; }
        var i = addBookmark({ name: typeof name === 'string' ? name : '', x: cam.x, y: cam.y, zoom: LM && LM.zoomValue > 0 ? Math.min(40, Math.max(0.01, LM.zoomValue)) : 0, vnr: LM ? (+LM.vnr || 0) & 3 : undefined });
        if (i >= 0) toast(t('markSaved', i + 1));
        return i;
    }
    /** @param {number} i @returns {boolean} */
    function removeBookmark(i: number): boolean {
        if (!(i >= 0 && i < marks.length)) return false;
        marks.splice(i, 1);
        saveMarks();
        refresh();
        return true;
    }
    /** @param {number} i @returns {boolean} */
    function recallBookmark(i: number): boolean {
        ensureEnabled();
        var b = marks[i], p = b ? markPoint(b, LMo()) : null;
        if (!b || !p) { toast(t('markNone', i + 1)); return false; }
        setManual({ type: 'point', x: p.x, y: p.y, zoom: b.zoom, name: b.name || t('markN', i + 1) });
        return true;
    }

    /* ═══ Leaderboard history ═══ */

    /* The one leaderboard recorder (createBoardRecorder): the main connection's whole board, its raw
     * nicks (the event's copy is cut to 60 characters and may be a unit's or a Full Map source's).
     * window.LMDirector.boards: the Mini Scripts' Leaderboard History subscribes to it too. */
    /** @type {DirectorBoardRecorder} */
    var boards: DirectorBoardRecorder = createBoardRecorder({
        board: function () {
            var LM = LMo(), lb = LM && LM.leaderboard;
            if (!lb || typeof lb.length !== 'number' || lb.length > BOARD_ROWS) return null;
            /** @type {string[]} */
            var out: string[] = [];
            for (var i = 0; i < lb.length; i++) { var e = lb[i]; out.push(e && typeof e.nick === 'string' ? e.nick : ''); }
            return out;
        },
        generation: function () { var LM = LMo(); return (LM && +(LM._connectSeq || 0)) || 0; },
        listen: function (fn: () => void) {
            var E = W.LMEvents;
            if (!E || typeof E.on !== 'function') return null;
            E.on('leaderboard', fn);
            return function () { E.off('leaderboard', fn); };
        }
    });
    api.boards = boards;

    /* A board is diffed only against the previous board of the same watch on the same connection.
     * Out of watching() (playing, the menu) the next board is a new baseline; a new connection
     * (_connectSeq: another server or a reconnect) also drops the history and ticker of the old
     * one, so the first board there never reads as "X passed Y" against the old server's board.
     * Called by onBoard and the loop, which see every watching() change while enabled. */
    /** @param {LmConnection | null} LM @param {boolean} spec */
    function lbGate(LM: LmConnection | null, spec: boolean) {
        var seq = (LM && +(LM._connectSeq || 0)) || 0;
        if (seq !== st.lbSeq) {
            st.lbSeq = seq;
            clearHistory();
        }
        if (!spec) st.lbLast = 0;
    }
    /* drops the history, its ticker and the diff baseline: a new connection (lbGate), the Director
     * turned off (disable: on again, even on the same server, it starts fresh) and Clear. The
     * History tab and the broadcast ticker read them each update: empty, they show nothing. */
    function clearHistory() {
        st.lbLast = 0;
        if (st.hist.length || st.ticker.length) {
            st.hist.length = 0; st.ticker.length = 0;
            if (ui.open && ui.tab === 'history') ui.dirty = true;
        }
    }
    /* a board of the recorder: compared (its passes) only when this watch saw the board before it */
    /** @param {DirectorBoardObs} obs */
    function onBoard(obs: DirectorBoardObs) {
        if (!st.enabled) return;
        var LM = LMo(), spec = watching(LM);
        lbGate(LM, spec);
        if (!spec) return;
        var follows = st.lbLast !== 0 && obs.prevSeq === st.lbLast, tm = Date.now();
        st.lbLast = obs.seq;
        if (pushHistory(st.hist, obs.top(), tm, MAX_HISTORY) && follows) {
            var evs = obs.passes();
            for (var i = 0; i < evs.length; i++) st.ticker.push({ t: tm, nick: evs[i].nick, passed: evs[i].passed, rank: evs[i].rank });
            if (st.ticker.length > MAX_TICKER) st.ticker.splice(0, st.ticker.length - MAX_TICKER);
        }
        if (ui.open && ui.tab === 'history') ui.dirty = true;
    }
    /** @type {(() => void) | null} */
    var lbOff: (() => void) | null = null;
    /** @param {boolean} on */
    function hookLb(on: boolean) {
        if (on === (lbOff !== null)) return;
        if (on) { lbOff = boards.subscribe(onBoard); return; }
        var off = lbOff;
        lbOff = null;
        if (off) off();
    }

    /* ═══ Enable / loop ═══ */

    var listening = false;
    function ensureEnabled() {
        if (st.enabled) return;
        st.enabled = api.enabled = true;
        hookLb(true);
        if (!listening) {
            listening = true;
            if (W._lmHooks) W._lmHooks.on('mapFlip', onMapFlip);
            W.addEventListener('pointermove', onPointerMove, { passive: true, capture: true });
            W.addEventListener('pointerdown', onPointerDown, true);
        }
        if (!st.raf) st.raf = raf(loop);
    }
    function disable() {
        st.enabled = api.enabled = false;
        st.auto = false; st.broadcast = false; st.picking = false;
        st.manual = null; clearCameraTransient(); st.camLM = null; st.camSeq = 0; st.camWatching = false;
        st.sel = { key: null, partner: null, since: 0, lostAt: null, changed: false };
        hookLb(false);
        clearHistory();        /* boards are not seen while off: on again, the history starts fresh */
        if (listening) {
            listening = false;
            if (W._lmHooks) W._lmHooks.off('mapFlip', onMapFlip);
            W.removeEventListener('pointermove', onPointerMove, { capture: true });
            W.removeEventListener('pointerdown', onPointerDown, true);
        }
        bcSync(false);
        if (ui.open) ui.close();
        refresh();
    }
    var lastBc = 0, lastUi = 0, loopWarned = false;
    /** @param {FrameRequestCallback} f @returns {number} */
    function raf(f: FrameRequestCallback): number { return W.requestAnimationFrame ? W.requestAnimationFrame(f) : setTimeout(f, 16); }
    function loop() {
        st.raf = 0;
        if (!st.enabled) return;
        st.raf = raf(loop);
        var LM = LMo(), tm = now();
        try {
            var spec = watching(LM);
            if (LM) syncCameraScope(LM, spec);
            lbGate(LM, spec);
            if (LM && spec) {
                if (tm - st.lastScore >= 200) { st.lastScore = tm; scoreTick(LM, tm); }
                /* the zoom only while the director steers (not locked, fixed, following, released): a cancelled one never resumes */
                if (st.zoomTr) { if (camMode(LM) === 'cam' && tm >= st.releasedUntil) zoomStep(LM, tm); else st.zoomTr = null; }
            } else {
                st.zoomTr = null;
                if (st.ranked.length) { st.ranked = []; st.sel.key = null; }
            }
            if (tm - lastBc >= 250) { lastBc = tm; bcSync(st.broadcast && spec); }
            if (ui.open && (tm - lastUi >= 500 || ui.dirty)) { lastUi = tm; ui.dirty = false; ui.update(); }
        } catch (e) {
            if (!loopWarned) { loopWarned = true; try { console.warn('[LM director]', e); } catch (e2) { } }
        }
    }

    /** @param {unknown} [on] @returns {boolean} */
    function setAuto(on?: unknown): boolean {
        var v = !!on;
        if (v) ensureEnabled();
        st.auto = v;
        st.sel = { key: null, partner: null, since: 0, lostAt: null, changed: false };
        if (v) { st.manual = null; st.releasedUntil = 0; }
        st.lastId = '';
        refresh();
        return st.auto;
    }
    /** @param {unknown} [on] @returns {boolean} */
    function setBroadcast(on?: unknown): boolean {
        var v = !!on;
        if (v) ensureEnabled();
        st.broadcast = v;
        lastBc = 0;
        bcSync(v && watching(LMo()));
        refresh();
        return st.broadcast;
    }

    /* like the Game Over "Watch killer": spectate first when needed, then free spectate */
    /** @param {LmConnection | null} LM */
    function freeSpectate(LM: LmConnection | null) {
        if (!LM || LM.play || LM.isFreeSpectate || typeof LM.sendFreeSpectate !== 'function') return;
        try {
            var ov = D.getElementById('overlays');
            if (ov && ov.offsetParent !== null && W.application && typeof W.application.onSpectate === 'function') W.application.onSpectate();
            /* World Spectate: Q from it goes to the follow camera, so leave it with Spectate first */
            var _wasWorld = !!LM._isWorldSpectating;
            if ((!LM.isSpectateEnabled || _wasWorld) && typeof LM.sendSpectate === 'function') {
                if (LM.sendSpectate() === false && _wasWorld) return;
            }
            if (!LM.isFreeSpectate) LM.sendFreeSpectate();
        } catch (e) { }
    }
    /** @param {LmConnection | null} LM @returns {string} */
    /* #201 (experimental): the Spherical Spectator cells are the renderer's (drawRender.lm25Set /
     * lm25State); the Director only asks for them and shows why they are off or drawn classic */
    function expWhy(why: string): string {
        return why ? t('expWhy' + why.charAt(0).toUpperCase() + why.slice(1)) : '';
    }
    /* #196 (experimental): the angled arena view the same way (drawRender.lm25TiltSet / lm25TiltState) */
    /** @param {string} kind 'sphere' or 'tilt' @param {boolean} on */
    function expSet(kind: string, on: boolean): void {
        var R = W.drawRender, set = R ? (kind === 'tilt' ? R.lm25TiltSet : R.lm25Set) : null;
        var why = R && typeof set === 'function' ? set.call(R, !!on) : 'backend';
        if (on && why) toast(t('expOff', expWhy(why)));
    }
    /** @param {string} kind @param {HTMLElement | undefined} box @param {HTMLElement | undefined} note */
    function expShow(kind: string, box: HTMLElement | undefined, note: HTMLElement | undefined): void {
        var R = W.drawRender, cb = domAs(box, W.HTMLInputElement);
        if (!cb || !note) return;
        var get = R ? (kind === 'tilt' ? R.lm25TiltState : R.lm25State) : null;
        var s = R && typeof get === 'function' ? get.call(R) : null;
        cb.checked = !!(s && s.on);
        var plain = kind === 'tilt' ? t('expTiltNote') : t('expSphereNote');
        note.textContent = !s || !s.why ? plain : s.on ? t('expClassic', expWhy(s.why)) : t('expOff', expWhy(s.why));
    }
    function statusText(LM: LmConnection | null): string {
        var mode = camMode(LM), tm = now();
        if (mode === 'playing') return t('stPlaying');
        if (mode === 'nospec') return t('stNoSpec');
        if (mode === 'fixed') return t('stFixed');
        if (mode === 'locked') return t('stLocked');
        if (mode === 'follow') return t('stFollow');
        if (tm < st.releasedUntil) return t('stPaused', Math.ceil((st.releasedUntil - tm) / 1000));
        if (st.manual) return st.manual.type === 'point' ? t('stPoint', st.manual.name) : t('stFollowing', nickText(st.manual.nick));
        if (st.auto) {
            var f = followed(LM);
            return f ? t('stFollowing', nickText(f)) : t('stSearching');
        }
        return t('stIdle');
    }
    /* the auto camera steers (its choice or the #1's ghost): not while a manual override has the camera (releasedUntil) */
    /** @param {LmConnection | null} LM @returns {boolean} */
    function autoSteers(LM: LmConnection | null): boolean {
        return st.auto && !st.manual && camMode(LM) === 'cam' && now() >= st.releasedUntil;
    }
    /* nick of the player the viewers are looking at */
    /** @param {LmConnection | null} LM @returns {string | null} */
    function followed(LM: LmConnection | null): string | null {
        if (st.manual && st.manual.type === 'player') return st.manual.nick;
        if (st.sel.key && autoSteers(LM)) return st.sel.key.slice(0, st.sel.key.indexOf('\u0001'));
        if (!st.sel.key && autoSteers(LM) && lbNick(LM, 0) && rowPlaced(LM, 0)) return lbNick(LM, 0);
        if (LM && LM._lmSpecCell) return LM._lmSpecCell.nick || '';
        /* a clicked row: that row's player; the hotkey's (a rank of the list): its ghost's player, if known */
        if (LM && LM._lmSpecLb != null) return LM._lmSpecLbRow ? String(LM._lmSpecLbRow.nick || '') : W.lmGhostName(LM, LM._lmSpecLb);
        return null;
    }

    /* ═══ UI ═══ */

    /**
     * @template {keyof HTMLElementTagNameMap} K
     * @param {K} tag
     * @param {string} [cls]
     * @param {string} [text]
     * @returns {HTMLElementTagNameMap[K]}
     */
    function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
        var e = D.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }
    /** @param {string} text @param {string} [act] @param {string} [cls] @returns {HTMLButtonElement} */
    function btn(text: string, act?: string, cls?: string): HTMLButtonElement {
        var b = mk('button', cls || '', text);
        b.type = 'button';
        if (act) b.setAttribute('data-act', act);
        return b;
    }
    /** @returns {string} */
    function mainColor(): string {
        var ds = W.defaultSettings;
        var c = ds && typeof ds.menuMainColor === 'string' && /^#[0-9a-f]{3,8}$|^rgba?\([\d\s.,%]+\)$/i.test(ds.menuMainColor) ? ds.menuMainColor : '#01d9cc';
        /* the theme variable first, so a theme change shows at once */
        return 'var(--lm-mc,' + c + ')';
    }
    /** @param {string} sel @returns {DirectorRect[]} */
    function visibleRect(sel: string): DirectorRect[] {
        /** @type {DirectorRect[]} */
        var out: DirectorRect[] = [];
        var els = D.querySelectorAll(sel);
        for (var i = 0; i < els.length; i++) {
            var el = els[i], r = el.getBoundingClientRect();
            if (r.width < 1 || r.height < 1) continue;
            var cs = W.getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
            out.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
        }
        return out;
    }

    var CSS = '' +
        '#lm-dir-panel{position:fixed;z-index:100000;width:460px;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);display:flex;' +
        'flex-direction:column;box-sizing:border-box;background:var(--lm-w-bg,var(--lm-pc,#12141a));color:var(--lm-tc,#eee);border:1px solid var(--lm-pc2,rgba(255,255,255,.15));border-top:3px solid var(--lmd-mc,rgba(255,255,255,.15));overflow:hidden;' +
        'border-radius:var(--lm-radius,6px);box-shadow:0 8px 32px rgba(0,0,0,.5);font-size:var(--lm-w-fs,12px);line-height:1.35;font-family:inherit;text-align:start}' +
        '#lm-dir-panel .lmd-head{display:flex;align-items:center;gap:6px;padding:var(--lm-w-hpad,5px 6px 5px 10px);border-bottom:1px solid var(--lm-pc2,rgba(255,255,255,.1));background:var(--lm-w-head,linear-gradient(180deg,var(--lm-pc2,transparent) 0%,var(--lm-pc,transparent) 100%))}' +
        '#lm-dir-panel .lmd-title{font-weight:700;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:var(--lm-w-title,13px);color:var(--lmd-mc,inherit);text-transform:uppercase;letter-spacing:1px}' +
        '#lm-dir-panel .lmd-tabs{display:flex;gap:2px;padding:4px 6px 0;flex-wrap:wrap;border-bottom:1px solid var(--lm-pc2,rgba(255,255,255,.1))}' +
        '#lm-dir-panel .lmd-tabs button{border-radius:var(--lm-radius-s,4px) var(--lm-radius-s,4px) 0 0;border-bottom:0;min-height:var(--lm-w-ctl,28px)}' +
        '#lm-dir-panel .lmd-tabs button.lmd-on{background:var(--lmd-mc);color:var(--lm-pc,#111);border-color:var(--lmd-mc)}' +
        '#lm-dir-panel .lmd-body{overflow-y:auto;-webkit-overflow-scrolling:touch;padding:var(--lm-w-pad,6px 10px 10px);flex:1;min-height:0}' +
        '#lm-dir-panel button,#lm-dir-panel select,#lm-dir-panel input[type=text]{background:var(--lm-w-btn,rgba(255,255,255,.05));color:var(--lm-tc,#eee);' +
        'border:1px solid var(--lm-pc2,rgba(255,255,255,.2));border-radius:var(--lm-radius-s,4px);padding:3px 8px;min-height:var(--lm-w-ctl,28px);font:inherit;cursor:pointer;' +
        'touch-action:manipulation;box-sizing:border-box}' +
        '#lm-dir-panel input[type=text],#lm-dir-panel select{background:var(--lm-w-field,rgba(0,0,0,.25))}#lm-dir-panel input[type=text]{cursor:text;flex:1;min-width:80px}' +
        '#lm-dir-panel button:hover{background:var(--lm-w-btn-h,rgba(255,255,255,.12))}' +
        '#lm-dir-panel button.lmd-act{border-color:var(--lmd-mc);color:var(--lmd-mc)}' +
        '#lm-dir-panel button.lmd-act.lmd-on{background:var(--lmd-mc);color:var(--lm-pc,#111)}' +
        '#lm-dir-panel .lmd-close{min-width:var(--lm-w-x,32px);min-height:var(--lm-w-x,32px);font-size:18px;line-height:1;padding:2px 6px;color:var(--lm-tc2,#eee);border-color:transparent}' +
        '#lm-dir-panel .lmd-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:5px 0}' +
        '#lm-dir-panel .lmd-status{padding:5px 8px;margin:4px 0;border-radius:var(--lm-radius-s,4px);background:rgba(255,255,255,.06);min-height:18px}' +
        '#lm-dir-panel .lmd-set{display:grid;grid-template-columns:1fr 130px 44px;gap:4px 8px;align-items:center;margin:6px 0}' +
        '#lm-dir-panel .lmd-set input[type=range]{width:100%;margin:0}' +
        '#lm-dir-panel .lmd-set span.lmd-val{text-align:right;opacity:.8}' +
        '#lm-dir-panel h6{margin:8px 0 3px;font-size:11px;font-weight:700;opacity:.75;text-transform:none}' +
        '#lm-dir-panel ul{list-style:none;margin:0;padding:0}' +
        '#lm-dir-panel li{display:flex;align-items:center;gap:6px;padding:3px 4px;border-top:1px solid rgba(255,255,255,.06)}' +
        '#lm-dir-panel li .lmd-n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
        '#lm-dir-panel li .lmd-m{color:var(--lm-tc2,rgba(238,238,238,.65));font-size:11px;white-space:nowrap}' +
        '#lm-dir-panel li button{min-height:26px;padding:2px 7px}' +
        '#lm-dir-panel li.lmd-cur{background:rgba(255,255,255,.08)}' +
        '#lm-dir-panel .lmd-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px;vertical-align:middle}' +
        '#lm-dir-panel label{display:inline-flex;align-items:center;gap:4px;margin:2px 12px 2px 0;font-weight:400;cursor:pointer}' +
        '#lm-dir-panel .lmd-note{color:var(--lm-tc2,rgba(238,238,238,.65));font-size:var(--lm-w-fs-s,11px);margin:4px 0}' +
        '#lm-dir-panel canvas{display:block;width:100%;height:110px;background:rgba(255,255,255,.04);border-radius:var(--lm-radius-s,4px)}' +
        '#lm-dir-panel .lmd-legend span{display:inline-block;margin:2px 10px 0 0;white-space:nowrap;max-width:140px;overflow:hidden;text-overflow:ellipsis;vertical-align:top}' +
        /* the broadcast line: HUD font weight and scale (Theme > HUD) */
        '#lm-dir-bc{position:fixed;z-index:14;pointer-events:none;color:var(--lm-hud-tc,#fff);font-weight:var(--lm-hud-fw,600);font-size:calc(14px * var(--lm-hud-scale,1));line-height:1.3;font-family:inherit;text-align:center;' +
        'text-shadow:0 1px 3px rgba(0,0,0,.9);background:var(--lm-hud-bg,rgba(0,0,0,.42));border-radius:var(--lm-radius,6px);padding:.3em .85em;max-width:min(calc(480px * var(--lm-hud-scale,1)),calc(100vw - 16px));box-sizing:border-box}' +
        '#lm-dir-bc .lmd-bc-main{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
        '#lm-dir-bc .lmd-bc-main b{color:var(--lm-hud-mc,var(--lmd-mc))}' +
        '#lm-dir-bc .lmd-bc-tick{font-size:.86em;font-weight:400;opacity:.9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
        'body.lm-dir-hide-hudButtons #target-panel-hud,body.lm-dir-hide-bell #lm-notif-bell,' +
        'body.lm-dir-hide-follow #lm-spec-follow,' +
        'body.lm-dir-hide-netGraph #lm-net-graph{visibility:hidden!important;pointer-events:none!important}';
    function css() {
        /* the shared window look (LMexpress.js) */
        if (typeof W.lmUiKit === 'function') W.lmUiKit();
        if (D.getElementById('lm-dir-style')) return;
        var s = mk('style');
        s.id = 'lm-dir-style';
        s.textContent = CSS;
        (D.head || D.body).appendChild(s);
    }

    var TABS: Array<[DirectorTab, string]> = [['camera', 'tCamera'], ['watch', 'tWatch'], ['marks', 'tMarks'], ['broadcast', 'tBroadcast'], ['history', 'tHistory']]; /* the panel's tabs and the keys of their labels */
    function isTab(v: unknown): v is DirectorTab { return TABS.some(function (p) { return p[0] === v; }); }
    function hasClosest(t: EventTarget | null): t is Element { return !!t && 'closest' in t && !!t.closest; } /* an event target with closest() (an element of the panel), tested as before */
    function domAs<T>(node: unknown, type: (abstract new (...args: never[]) => T) | undefined): T | null { var u = W.LM && W.LM.utils; return u && u.asType ? u.asType(node, type) : null; } /* the checked DOM cast of modules/utils (LM.utils.asType, utils/object.js, loaded first) */
    var ui = {
        /** @type {DirectorRoot | null} */
        root: null as DirectorRoot | null,
        open: false,
        /** @type {DirectorTab} */
        tab: 'camera' as DirectorTab,
        dirty: false,
        /** @type {Record<string, string>} */
        sigs: {} as Record<string, string>,
        /** @type {DirectorEls} */
        els: /** @type {DirectorEls} */ ((/** @type {unknown} */ ((({})) as unknown)) as DirectorEls),
        build: function () {
            if (this.root) return;
            css();
            var self = this, root: DirectorRoot = mk('div');
            root.id = 'lm-dir-panel';
            root.classList.add('lm-modal-container', 'lm-w');
            root._lmEsc = true;
            root.dir = textDir();
            root.setAttribute('role', 'dialog');
            root.setAttribute('aria-label', t('title'));
            var head = mk('div', 'lmd-head');
            head.appendChild(mk('div', 'lmd-title', '\ud83c\udfac ' + t('title')));
            var offB = btn(t('off'), 'off');
            offB.title = t('offTip');
            head.appendChild(offB);
            var x = btn('\u00d7', 'close', 'lmd-close');
            x.title = t('close');
            x.setAttribute('aria-label', t('close'));
            head.appendChild(x);
            root.appendChild(head);
            var tabs = mk('div', 'lmd-tabs');
            TABS.forEach(function (p) {
                var b = btn(t(p[1]), 'tab');
                b.setAttribute('data-tab', p[0]);
                tabs.appendChild(b);
            });
            root.appendChild(tabs);
            var body = mk('div', 'lmd-body');
            root.appendChild(body);
            this.els.body = body;
            this.els.tabs = tabs;
            this.buildCamera(body);
            this.buildWatch(body);
            this.buildMarks(body);
            this.buildBroadcast(body);
            this.buildHistory(body);
            root.addEventListener('click', function (e) { self.onClick(e); });
            root.addEventListener('input', function (e) { self.onInput(e); });
            root.addEventListener('change', function (e) { self.onInput(e); });
            root.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' && tagOf(e.target) === 'INPUT' && e.target && 'type' in e.target && e.target.type === 'text') {
                    e.preventDefault();
                    if (e.target === self.els.nick) self.addNick();
                    else if (e.target === self.els.markName) self.saveMark();
                }
            });
            /* taps on the panel never reach the game */
            ['mousedown', 'pointerdown', 'touchstart', 'wheel'].forEach(function (n) {
                root.addEventListener(n, function (e) { e.stopPropagation(); }, { passive: true });
            });
            root.style.setProperty('--lmd-mc', mainColor());
            D.body.appendChild(root);
            this.root = root;
        },
        /** @param {HTMLElement} body @param {DirectorTab} id @returns {HTMLDivElement} */
        section: function (body: HTMLElement, id: DirectorTab): HTMLDivElement {
            var s = mk('div', 'lmd-sec');
            s.setAttribute('data-sec', id);
            body.appendChild(s);
            return s;
        },
        /** @param {HTMLElement} parent @param {DirectorNumKey} key @param {string} label @param {number} min @param {number} max @param {number} step */
        slider: function (parent: HTMLElement, key: DirectorNumKey, label: string, min: number, max: number, step: number) {
            var wrap = mk('div', 'lmd-set');
            var l = mk('span', '', label);
            var r: LmRoomRangeInput = mk('input');
            r.type = 'range'; r.min = min; r.max = max; r.step = step; r.value = cfg[key];
            r.setAttribute('data-cfg', key);
            r.setAttribute('aria-label', label);
            var v = mk('span', 'lmd-val', String(cfg[key]));
            wrap.appendChild(l); wrap.appendChild(r); wrap.appendChild(v);
            parent.appendChild(wrap);
            this.els['val-' + key] = v;
        },
        /** @param {HTMLElement} parent @param {DirectorBoolKey | DirectorHideKey} key @param {string} label @param {boolean} [hide] */
        check: function (parent: HTMLElement, key: DirectorBoolKey | DirectorHideKey, label: string, hide?: boolean) {
            var l = mk('label');
            var c = mk('input');
            c.type = 'checkbox';
            c.checked = hide ? isKey(cfg.hide, key) && cfg.hide[key] : isKey(BOOL_CFG, key) && cfg[key];
            c.setAttribute(hide ? 'data-hide' : 'data-cfg', key);
            l.appendChild(c);
            l.appendChild(D.createTextNode(label));
            parent.appendChild(l);
        },
        /** @param {HTMLElement} body */
        buildCamera: function (body: HTMLElement) {
            var s = this.section(body, 'camera');
            this.els.status = mk('div', 'lmd-status');
            s.appendChild(this.els.status);
            var row = mk('div', 'lmd-row');
            this.els.autoBtn = btn('', 'auto', 'lmd-act');
            this.els.autoBtn.id = 'lm-dir-auto';
            row.appendChild(this.els.autoBtn);
            row.appendChild(btn(t('stopCam'), 'release'));
            this.els.freeBtn = btn(t('freeSpec'), 'freespec');
            row.appendChild(this.els.freeBtn);
            s.appendChild(row);
            this.slider(s, 'transitionMs', t('transition'), 0, 5000, 100);
            var ew = mk('div', 'lmd-set');
            ew.appendChild(mk('span', '', t('easing')));
            var sel = mk('select');
            sel.setAttribute('data-cfg', 'easing');
            sel.setAttribute('aria-label', t('easing'));
            EASINGS.forEach(function (e) {
                /* modules.director.easeLinear, easeSmooth, ... */
                var o = mk('option', '', t('ease' + e.charAt(0).toUpperCase() + e.slice(1)));
                o.value = e;
                sel.appendChild(o);
            });
            sel.value = cfg.easing;
            ew.appendChild(sel);
            ew.appendChild(mk('span'));
            s.appendChild(ew);
            this.slider(s, 'followMs', t('followMs'), 0, 1500, 50);
            this.slider(s, 'dwellSec', t('dwell'), 2, 60, 1);
            this.slider(s, 'hystPct', t('hyst'), 0, 200, 5);
            this.slider(s, 'overrideSec', t('override'), 2, 60, 1);
            s.appendChild(mk('h6', '', t('cands')));
            this.els.cands = mk('ul');
            s.appendChild(this.els.cands);
            /* #201 (experimental, not stored): the renderer's Spherical Spectator cells (drawRender.lm25Set) */
            var xl = mk('label'), xc = mk('input');
            xc.type = 'checkbox';
            xc.setAttribute('data-exp', 'sphere');
            xl.appendChild(xc);
            xl.appendChild(D.createTextNode(t('expSphere')));
            s.appendChild(xl);
            this.els['expSphere'] = xc;
            this.els['expWhy'] = mk('div', 'lmd-note', t('expSphereNote'));
            s.appendChild(this.els['expWhy']);
            /* #196 (experimental, not stored): the renderer's angled arena view (drawRender.lm25TiltSet) */
            var tl = mk('label'), tc = mk('input');
            tc.type = 'checkbox';
            tc.setAttribute('data-exp', 'tilt');
            tl.appendChild(tc);
            tl.appendChild(D.createTextNode(t('expTilt')));
            s.appendChild(tl);
            this.els['expTilt'] = tc;
            this.els['expTiltWhy'] = mk('div', 'lmd-note', t('expTiltNote'));
            s.appendChild(this.els['expTiltWhy']);
        },
        /** @param {HTMLElement} body */
        buildWatch: function (body: HTMLElement) {
            var s = this.section(body, 'watch');
            var row = mk('div', 'lmd-row');
            var inp = mk('input');
            inp.type = 'text'; inp.maxLength = NICK_MAX; inp.placeholder = t('nickPh');
            inp.setAttribute('autocomplete', 'off'); inp.setAttribute('spellcheck', 'false');
            this.els.nick = inp;
            row.appendChild(inp);
            row.appendChild(btn(t('add'), 'addnick'));
            this.els.pickBtn = btn(t('pick'), 'pick', 'lmd-act');
            row.appendChild(this.els.pickBtn);
            s.appendChild(row);
            var row2 = mk('div', 'lmd-row');
            row2.appendChild(btn(t('prev'), 'wprev'));
            row2.appendChild(btn(t('next'), 'wnext'));
            s.appendChild(row2);
            this.els.watch = mk('ul');
            s.appendChild(this.els.watch);
            s.appendChild(mk('h6', '', t('lbTitle')));
            this.els.lb = mk('ul');
            s.appendChild(this.els.lb);
        },
        /** @param {HTMLElement} body */
        buildMarks: function (body: HTMLElement) {
            var s = this.section(body, 'marks');
            var row = mk('div', 'lmd-row');
            var inp = mk('input');
            inp.type = 'text'; inp.maxLength = NAME_MAX; inp.placeholder = t('markPh');
            inp.setAttribute('autocomplete', 'off');
            this.els.markName = inp;
            row.appendChild(inp);
            var sv = btn(t('markSave'), 'msave');
            sv.id = 'lm-dir-mark-save';
            row.appendChild(sv);
            s.appendChild(row);
            s.appendChild(mk('div', 'lmd-note', t('markHint')));
            this.els.marks = mk('ul');
            s.appendChild(this.els.marks);
        },
        /** @param {HTMLElement} body */
        buildBroadcast: function (body: HTMLElement) {
            var s = this.section(body, 'broadcast');
            var row = mk('div', 'lmd-row');
            this.els.bcBtn = btn('', 'bc', 'lmd-act');
            row.appendChild(this.els.bcBtn);
            s.appendChild(row);
            s.appendChild(mk('h6', '', t('bcShow')));
            var r2 = mk('div');
            this.check(r2, 'bcName', t('bcName'));
            this.check(r2, 'bcMass', t('bcMass'));
            this.check(r2, 'bcRank', t('bcRank'));
            this.check(r2, 'bcTicker', t('bcTicker'));
            s.appendChild(r2);
            s.appendChild(mk('h6', '', t('bcHide')));
            var r3 = mk('div');
            this.check(r3, 'hudButtons', t('hHudButtons'), true);
            this.check(r3, 'bell', t('hBell'), true);
            this.check(r3, 'follow', t('hFollow'), true);
            this.check(r3, 'netGraph', t('hNetGraph'), true);
            s.appendChild(r3);
        },
        /** @param {HTMLElement} body */
        buildHistory: function (body: HTMLElement) {
            var s = this.section(body, 'history');
            var cv = mk('canvas');
            cv.width = 440; cv.height = 110;
            cv.dir = 'ltr';
            this.els.chart = cv;
            s.appendChild(cv);
            this.els.legend = mk('div', 'lmd-legend');
            s.appendChild(this.els.legend);
            var row = mk('div', 'lmd-row');
            this.els.histNote = mk('span', 'lmd-note');
            row.appendChild(this.els.histNote);
            row.appendChild(btn(t('clear'), 'hclear'));
            s.appendChild(row);
            this.els.ticker = mk('ul');
            s.appendChild(this.els.ticker);
        },
        /** @param {DirectorTab} id */
        showTab: function (id: DirectorTab) {
            this.tab = id;
            var secs = this.els.body.querySelectorAll<HTMLElement>('.lmd-sec'), i;
            for (i = 0; i < secs.length; i++) secs[i].style.display = secs[i].getAttribute('data-sec') === id ? '' : 'none';
            var tb = this.els.tabs.querySelectorAll('button');
            for (i = 0; i < tb.length; i++) tb[i].classList.toggle('lmd-on', tb[i].getAttribute('data-tab') === id);
            this.sigs = {};
            this.update();
            this.place();
        },
        openPanel: function () {
            ensureEnabled();
            this.build();
            /* build() creates this.root */
            drNeed(this.root).style.display = '';
            this.open = true;
            drNeed(this.root).style.setProperty('--lmd-mc', mainColor());
            this.showTab(this.tab);
        },
        close: function () {
            if (!this.root) return;
            this.root.style.display = 'none';
            this.open = false;
            if (st.picking) setPicking(false);
            /* nothing left for the director to do without its panel (no auto camera, broadcast or
             * followed player/view): its frame loop and pointer listeners stop until it is used again */
            if (st.enabled && !st.auto && !st.broadcast && !st.manual) disable();
        },
        /* away from the notification bell; full height on phones */
        place: function () {
            var r = this.root;
            if (!r || !this.open) return;
            var vw = W.innerWidth || 915, vh = W.innerHeight || 412;
            var avoid = visibleRect('#lm-notif-bell');
            var w = Math.min(460, vw - 16), tops = [8];
            /** @type {{ x: number, y: number, ov: number, mh: number } | null} */
            var best: { x: number, y: number, ov: number, mh: number } | null = null;
            var i;
            for (i = 0; i < avoid.length; i++) tops.push(Math.ceil(avoid[i].bottom) + 6);
            for (i = 0; i < tops.length; i++) {
                var mh = vh - tops[i] - 8;
                if (mh < 200 && i) continue;
                r.style.maxHeight = mh + 'px';
                var h = Math.min(mh, r.offsetHeight || mh);
                var sp = pickSpot({ w: vw, h: vh }, w, h, [{ x: vw - w - 8, y: tops[i] }, { x: 8, y: tops[i] }, { x: Math.round((vw - w) / 2), y: tops[i] }], avoid, 4);
                var ov = sp.overlap < 0 ? Infinity : sp.overlap;
                if (!best || ov < best.ov) best = { x: sp.x, y: sp.y, ov: ov, mh: mh };
                if (!ov) break;
            }
            /* i === 0 always populates best because tops[0] === 8 */
            var picked = drNeed(best);
            r.style.left = picked.x + 'px';
            r.style.top = picked.y + 'px';
            r.style.maxHeight = picked.mh + 'px';
        },
        /** @param {MouseEvent} e */
        onClick: function (e: MouseEvent) {
            var tg = e.target, b = hasClosest(tg) ? tg.closest('[data-act]') : null;
            /* panel click handler is registered on this.root */
            if (!b || !drNeed(this.root).contains(b)) return;
            e.preventDefault();
            var act = b.getAttribute('data-act'), i = +(b.getAttribute('data-i') || 0), LM = LMo();
            switch (act) {
                case 'close': this.close(); break;
                case 'off': disable(); this.close(); break;
                case 'tab': { var tab = b.getAttribute('data-tab'); if (isTab(tab)) this.showTab(tab); } break;
                case 'auto': setAuto(!st.auto); break;
                case 'release': release(); setAuto(false); break;
                case 'freespec': freeSpectate(LM); break;
                case 'cand': watchCand(b.getAttribute('data-k') || '', b.getAttribute('data-n') || ''); break;
                case 'addnick': this.addNick(); break;
                case 'pick': setPicking(!st.picking); break;
                case 'wprev': cycleWatch(-1); break;
                case 'wnext': cycleWatch(1); break;
                case 'wgo': if (watch[i] != null) { st.watchIdx = i; watchPlayer(watch[i]); } break;
                case 'wdel': if (watch[i] != null) removeWatch(watch[i]); break;
                case 'lbadd': { var n = b.getAttribute('data-n') || ''; if (validNick(n)) addWatch(n); else toast(t('noCell')); } break;
                case 'msave': this.saveMark(); break;
                case 'mgo': recallBookmark(i); break;
                case 'mdel': removeBookmark(i); break;
                case 'bc': setBroadcast(!st.broadcast); break;
                case 'hclear': clearHistory(); this.sigs = {}; break;
            }
            this.update();
        },
        /** @param {Event} e */
        onInput: function (e: Event) {
            var inp = domAs(e.target, W.HTMLInputElement), el = inp || domAs(e.target, W.HTMLSelectElement); /* the sliders and checkboxes, the easing select */
            if (!el) return;
            var xk = inp ? inp.getAttribute('data-exp') : null;
            if (inp && (xk === 'sphere' || xk === 'tilt')) { expSet(xk, inp.checked); this.update(); return; }
            var k = el.getAttribute('data-cfg'), h = el.getAttribute('data-hide');
            if (h) { if (isKey(cfg.hide, h)) cfg.hide[h] = !!(inp && inp.checked); saveCfg(); lastBc = 0; return; }
            if (!k) return;
            if (el.type === 'checkbox') { if (isKey(BOOL_CFG, k)) cfg[k] = !!(inp && inp.checked); }
            else if (k === 'easing') cfg.easing = easingOf(el.value);
            else if (isKey(NUM_CFG, k)) {
                var v = Number(el.value);
                cfg[k] = fin(v) ? clamp(Math.round(v), NUM_CFG[k][1], NUM_CFG[k][2]) : NUM_CFG[k][0];
                var valEl = this.els['val-' + k];
                if (valEl) valEl.textContent = String(cfg[k]);
            }
            if (e.type === 'change' || el.type !== 'range') saveCfg();
            lastBc = 0;
        },
        addNick: function () {
            var v = this.els.nick.value;
            if (addWatch(v)) { this.els.nick.value = ''; toast(t('watchAdded', validNick(v))); }
        },
        saveMark: function () {
            if (saveView(this.els.markName.value) >= 0) this.els.markName.value = '';
        },
        /* rebuilds a list only when its content changed (no flicker, focus kept) */
        /** @param {'cands' | 'watch' | 'lb' | 'marks' | 'ticker'} name @param {HTMLElement[]} rows @param {string} sig */
        list: function (name: 'cands' | 'watch' | 'lb' | 'marks' | 'ticker', rows: HTMLElement[], sig: string) {
            if (this.sigs[name] === sig) return;
            this.sigs[name] = sig;
            var ul = this.els[name];
            while (ul.firstChild) ul.removeChild(ul.firstChild);
            if (!rows.length) { ul.appendChild(mk('li', 'lmd-note', t('none'))); return; }
            for (var i = 0; i < rows.length; i++) ul.appendChild(rows[i]);
        },
        /** @param {string} name @param {string} meta @param {HTMLElement[]} buttons @param {boolean} [cur] @param {string | null} [color] @returns {HTMLLIElement} */
        row: function (name: string, meta: string, buttons: HTMLElement[], cur?: boolean, color?: string | null): HTMLLIElement {
            var li = mk('li', cur ? 'lmd-cur' : '');
            var n = mk('span', 'lmd-n');
            if (color) { var d = mk('span', 'lmd-dot'); d.style.background = color; n.appendChild(d); }
            n.appendChild(D.createTextNode(name));
            li.appendChild(n);
            if (meta) li.appendChild(mk('span', 'lmd-m', meta));
            for (var i = 0; i < buttons.length; i++) li.appendChild(buttons[i]);
            return li;
        },
        /** @param {string} text @param {string} act @param {number} i @param {string | null} [nick] @param {string} [tip] @returns {HTMLButtonElement} */
        ibtn: function (text: string, act: string, i: number, nick?: string | null, tip?: string): HTMLButtonElement {
            var b = btn(text, act);
            b.setAttribute('data-i', String(i));
            if (nick != null) b.setAttribute('data-n', nick);
            if (tip) { b.title = tip; b.setAttribute('aria-label', tip); }
            return b;
        },
        update: function () {
            if (!this.open || !this.root) return;
            var LM = LMo(), self = this;
            /** @type {HTMLLIElement[]} */
            var rows: HTMLLIElement[] = [];
            var sig, i;
            this.els.autoBtn.textContent = t('auto') + ': ' + (st.auto ? t('on') : t('offShort'));
            this.els.autoBtn.classList.toggle('lmd-on', st.auto);
            this.els.bcBtn.textContent = t('bc') + ': ' + (st.broadcast ? t('on') : t('offShort'));
            this.els.bcBtn.classList.toggle('lmd-on', st.broadcast);
            this.els.pickBtn.textContent = st.picking ? t('pickOn') : t('pick');
            this.els.pickBtn.classList.toggle('lmd-on', st.picking);
            var mode = camMode(LM);
            this.els.freeBtn.style.display = mode === 'fixed' || mode === 'nospec' ? '' : 'none';
            if (this.tab === 'camera') {
                this.els.status.textContent = statusText(LM);
                expShow('sphere', this.els['expSphere'], this.els['expWhy']);
                expShow('tilt', this.els['expTilt'], this.els['expTiltWhy']);
                var top = st.ranked.slice(0, 6), fk = st.manual ? null : st.sel.key;
                sig = fk + '|' + top.map(function (c) { return c.key + Math.round(c.score) + Math.round(c.mass / 50) + (c.fight > 1) + (c.split > 1) + (c.change > 1); }).join(';');
                for (i = 0; i < top.length; i++) {
                    var c = top[i];
                    /** @type {string[]} */
                    var tags: string[] = [];
                    if (c.fight > 1) tags.push(t('fight'));
                    if (c.split > 1) tags.push(t('split'));
                    if (c.change > 1) tags.push(t('change'));
                    if (c.top) tags.push('#1');
                    var go = this.ibtn(t('go'), 'cand', i, c.nick);
                    go.setAttribute('data-k', c.key); /* the row's group: watchCand */
                    rows.push(this.row(nickText(c.nick), shortMass(c.mass) + ' \u00b7 ' + Math.round(c.score) + (tags.length ? ' \u00b7 ' + tags.join(', ') : ''),
                        [go], c.key === fk, typeof c.color === 'string' ? c.color : null));
                }
                this.list('cands', rows, sig);
            } else if (this.tab === 'watch') {
                /* watched nicks are keys (nickKey); the server's nicks are matched by theirs */
                var cur = st.manual && st.manual.type === 'player' ? nickKey(st.manual.nick) : null;
                /** @type {Record<string, boolean | undefined>} */
                var vis: Record<string, boolean | undefined> = Object.create(null);
                for (i = 0; i < st.ranked.length; i++) vis[nickKey(st.ranked[i].nick)] = true;
                var cs = (LM && LM.cells) || [];
                if (watch.length) for (i = 0; i < cs.length; i++) if (isPlayerCell(cs[i]) && cs[i].nick) vis[nickKey(cs[i].nick)] = true;
                sig = cur + '|' + watch.map(function (n) { return n + (vis[n] ? 1 : 0) + lbRank(LM, n); }).join('\u0002');
                for (i = 0; i < watch.length; i++) {
                    var n = watch[i], r = lbRank(LM, n);
                    /** @type {string[]} */
                    var meta: string[] = [];
                    meta.push(vis[n] ? '\u25cf ' + t('inView') : '\u25cb ' + t('notSeen'));
                    if (r) meta.push('#' + r);
                    rows.push(this.row(n, meta.join(' \u00b7 '), [this.ibtn(t('go'), 'wgo', i), this.ibtn('\u00d7', 'wdel', i, null, t('del'))], n === cur));
                }
                this.list('watch', rows, sig);
                /** @type {HTMLLIElement[]} */
                var lb: HTMLLIElement[] = [];
                var lbSig = '';
                var L = (LM && LM.leaderboard) || [];
                for (i = 0; i < L.length && i < LB_DEPTH; i++) {
                    var ln = lbNick(LM, i), lw = watch.indexOf(nickKey(ln)) >= 0, la = !lw && !!validNick(ln);
                    /* LB-R17: the mass of this row's player's own ghost only (rowObs, as the leaderboard:
                     * a mass and a place), never of the list's ghost of its rank; 0 shows 0, maybe one
                     * (ambiguous), not known or an expired list (LB-R02, rowObs) shows nothing. Everything
                     * the row shows or binds is in the signature (nick, watched, mass text, status, the +
                     * button), so any change rebuilds it */
                    var ls = rowObs(LM, i).status, mt = ls === W.LM_OBS_RESOLVED && _obs.mass !== null ? shortMass(_obs.mass) : '';
                    lbSig += ln + '\u0002' + (lw ? 1 : 0) + '\u0002' + mt + '\u0002' + ls + '\u0002' + (la ? 1 : 0) + '\u0003';
                    lb.push(this.row((i + 1) + '. ' + nickText(ln), mt, la ? [this.ibtn('+', 'lbadd', i, ln)] : [], false));
                }
                this.list('lb', lb, lbSig);
            } else if (this.tab === 'marks') {
                var curM = st.manual && st.manual.type === 'point' ? st.manual.x + ',' + st.manual.y : null;
                sig = curM + '|' + marks.map(function (b) { return b.name + b.x + ',' + b.y + ',' + b.zoom + ',' + b.vnr; }).join(';');
                for (i = 0; i < marks.length; i++) {
                    var b = marks[i], mp = markPoint(b, LM);
                    rows.push(this.row((i < 5 ? '[' + (i + 1) + '] ' : '') + (b.name || t('markN', i + 1)),
                        b.x + ', ' + b.y + (b.zoom ? ' \u00b7 ' + b.zoom + 'x' : ''),
                        [this.ibtn(t('go'), 'mgo', i), this.ibtn('\u00d7', 'mdel', i, null, t('del'))], !!mp && curM === mp.x + ',' + mp.y));
                }
                this.list('marks', rows, sig);
            } else if (this.tab === 'history') {
                this.els.histNote.textContent = t('histNote', st.hist.length, MAX_HISTORY);
                sig = st.hist.length + '|' + (st.hist.length ? st.hist[st.hist.length - 1].t : 0) + '|' + st.ticker.length + '|' + Math.floor(Date.now() / 5000);
                if (this.sigs['chart'] !== sig) { this.sigs['chart'] = sig; this.drawChart(); }
                var tk = st.ticker.slice(-12).reverse();
                for (i = 0; i < tk.length; i++) {
                    var d = new Date(tk[i].t), hh = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
                    rows.push(self.row(t('passed', nickText(tk[i].nick), nickText(tk[i].passed)), hh + ' \u00b7 #' + tk[i].rank, [], false));
                }
                this.list('ticker', rows, st.ticker.length + '|' + (st.ticker.length ? st.ticker[st.ticker.length - 1].t : 0));
            }
        },
        /* rank (1 at the top .. 10) of the current top 5 and the followed player over the last 10 min */
        drawChart: function () {
            var cv = this.els.chart, ctx = cv.getContext && cv.getContext('2d');
            var lg = this.els.legend;
            while (lg.firstChild) lg.removeChild(lg.firstChild);
            if (!ctx) return;
            var W2 = cv.width, H = cv.height, padL = 22, padR = 6, padT = 6, padB = 6;
            ctx.clearRect(0, 0, W2, H);
            ctx.font = '10px Ubuntu, Arial, sans-serif';
            ctx.fillStyle = 'rgba(255,255,255,.45)';
            ctx.strokeStyle = 'rgba(255,255,255,.08)';
            ctx.lineWidth = 1;
            var rowH = (H - padT - padB) / (LB_DEPTH - 1), i, j;
            for (i = 0; i < LB_DEPTH; i++) {
                var gy = padT + i * rowH;
                ctx.beginPath(); ctx.moveTo(padL, gy + 0.5); ctx.lineTo(W2 - padR, gy + 0.5); ctx.stroke();
                if (i === 0 || i === 4 || i === 9) ctx.fillText('#' + (i + 1), 2, gy + 3);
            }
            var h = st.hist;
            if (!h.length) return;
            var end = Date.now(), start = Math.max(h[0].t, end - 600000);
            if (end - start < 30000) start = end - 30000;
            var last = h[h.length - 1].r;
            /** @type {string[]} */
            var names: string[] = [];
            for (i = 0; i < last.length && names.length < 5; i++) if (last[i] && last[i].trim() && names.indexOf(last[i]) < 0) names.push(last[i]);
            /* the history keeps cleaned nicks (lbSnapshot): the followed player by his key */
            var f = nickKey(followed(LMo()));
            if (f && names.indexOf(f) < 0 && f.trim()) names.push(f);
            var colors = ['#4fc3f7', '#ffb74d', '#81c784', '#e57373', '#ba68c8', '#fff176'];
            /** @param {number} tm @returns {number} */
            var xOf = function (tm: number): number { return padL + (W2 - padL - padR) * (Math.max(tm, start) - start) / (end - start); };
            /** @param {number} r @returns {number} */
            var yOf = function (r: number): number { return padT + (r - 1) * rowH; };
            for (j = 0; j < names.length; j++) {
                var s = rankSeries(h, names[j], start);
                ctx.strokeStyle = colors[j];
                ctx.lineWidth = names[j] === f ? 2.5 : 1.5;
                ctx.beginPath();
                var pen = false;
                for (i = 0; i < s.length; i++) {
                    var x0 = xOf(s[i][0]), x1 = i + 1 < s.length ? xOf(s[i + 1][0]) : xOf(end);
                    if (!s[i][1]) { pen = false; continue; }
                    var y = yOf(s[i][1]);
                    if (!pen) ctx.moveTo(x0, y); else ctx.lineTo(x0, y);
                    ctx.lineTo(x1, y);
                    pen = true;
                }
                ctx.stroke();
                var sp = mk('span');
                var dot = mk('span', 'lmd-dot');
                dot.style.background = colors[j];
                sp.appendChild(dot);
                sp.appendChild(D.createTextNode(names[j]));
                lg.appendChild(sp);
            }
        }
    };
    function refresh() { if (ui.open) ui.dirty = true; }

    /* a language change: the panel is built again in the new language (its state is in cfg and
     * st; typed text and the tab are kept), the broadcast HUD redraws its text */
    function relang() {
        bc.sig = '';
        if (bc.el) bc.el.dir = textDir();
        var r = ui.root;
        if (!r) return;
        var wasOpen = ui.open, nick = ui.els.nick ? ui.els.nick.value : '', mark = ui.els.markName ? ui.els.markName.value : '';
        if (r.parentNode) r.parentNode.removeChild(r);
        ui.root = null; ui.els = /** @type {DirectorEls} */ ((/** @type {unknown} */ ((({})) as unknown)) as DirectorEls); ui.sigs = {}; ui.open = false;
        if (!wasOpen) return;
        ui.openPanel();
        if (ui.els.nick) ui.els.nick.value = nick;
        if (ui.els.markName) ui.els.markName.value = mark;
    }
    if (W.LMi18n && typeof W.LMi18n.onChange === 'function') W.LMi18n.onChange(function () { try { relang(); } catch (e) { } });

    /* ═══ Broadcast HUD ═══ */

    /** @type {{ el: HTMLDivElement | null, main: HTMLDivElement | null, tick: HTMLDivElement | null, mc: string | null, sig: string, placedSig: string, placedAt: number, hidden: string }} */
    var bc: { el: HTMLDivElement | null, main: HTMLDivElement | null, tick: HTMLDivElement | null, mc: string | null, sig: string, placedSig: string, placedAt: number, hidden: string } = { el: null, main: null, tick: null, mc: null, sig: '', placedSig: '', placedAt: 0, hidden: '' };
    var BC_AVOID = '#overlays-hud > *, #leaderboard-hud, #minimap-hud, #chat-box, #messages, #message-box, #top5-hud, #stats-hud, #time-hud, ' +
        '#target-hud, #target-panel-hud, #pause-hud, #lm-event-banner, #lm-net-graph, #lm-stats, #lm-mc-l, #lm-mc-r, #lm-mc-sm, ' +
        '#lm-drawer, #lm-replay-bar, #lm-spec-follow, #lm-notif-bell';
    /** @param {boolean} on */
    function setHidden(on: boolean) {
        var want = '';
        if (on) for (var i = 0; i < HIDE_KEYS.length; i++) if (cfg.hide[HIDE_KEYS[i]]) want += HIDE_KEYS[i] + ' ';
        if (want === bc.hidden || !D.body) return;
        for (var j = 0; j < HIDE_KEYS.length; j++) D.body.classList.toggle('lm-dir-hide-' + HIDE_KEYS[j], want.indexOf(HIDE_KEYS[j] + ' ') >= 0);
        bc.hidden = want;
    }
    /** @param {boolean} on */
    function bcSync(on: boolean) {
        setHidden(on);
        if (!on) {
            if (bc.el) bc.el.style.display = 'none';
            return;
        }
        css();
        if (!bc.el) {
            bc.el = mk('div');
            bc.el.id = 'lm-dir-bc';
            bc.el.dir = textDir();
            bc.main = mk('div', 'lmd-bc-main');
            bc.tick = mk('div', 'lmd-bc-tick');
            bc.el.appendChild(bc.main);
            bc.el.appendChild(bc.tick);
            D.body.appendChild(bc.el);
            bc.mc = null;
        }
        /* written only when the colour changes (bcSync runs every 250 ms) */
        var mc = mainColor();
        if (mc !== bc.mc) { bc.mc = mc; bc.el.style.setProperty('--lmd-mc', mc); }
        var LM = LMo(), f = followed(LM), tm = Date.now();
        /** @type {string[]} */
        var parts: string[] = [];
        var sig;
        if (f != null) {
            var mass: number | null = null, g;
            var rank = lbRank(LM, f);
            if (LM && st.manual && st.manual.type === 'player') {
                var mp = playerPos(LM, f, undefined, st.manual.color);
                mass = mp ? mp.mass : ((g = ghostOf(LM, f)) && fin(g.mass) && g.mass >= 0 ? g.mass : null);
            } else if (LM && autoSteers(LM)) {
                if (st.sel.key) {
                    var ap = keyPos(LM, st.sel.key);
                    mass = ap ? ap.mass : null;
                } else if (rowPlaced(LM, 0) && fin(_obs.mass) && _obs.mass >= 0) {
                    mass = _obs.mass;
                }
            } else if (LM && LM._lmSpecCell) {
                var sc = LM._lmSpecCell;
                var scAge = fin(sc.liveMassAt) ? tm - sc.liveMassAt : -1;
                if ((sc.seq || 0) === (LM._connectSeq || 0) && !sc.provisional && !sc.id &&
                    fin(sc.mass) && sc.mass >= 0 && scAge >= 0 && scAge <= 2000) {
                    mass = sc.mass;
                }
            } else if (LM && LM._lmSpecLb != null) {
                // The camera follows a resolved row or a ghost-list rank, not a nickname group.
                rank = 0;
                if (!LM.play && LM.isFreeSpectate && !ghostsOld(LM)) {
                    var li = LM._lmSpecLb;
                    if (LM._lmSpecLbRow) {
                        li = (LM._lmSpecLbSeq || 0) === (LM._connectSeq || 0) && typeof W.lmGhostOfRow === 'function'
                            ? W.lmGhostOfRow(LM, LM._lmSpecLbRow, li) : -1;
                    }
                    var lg = li >= 0 && LM.ghostCells ? placed(LM.ghostCells[li]) : null;
                    if (lg) {
                        if (fin(lg.mass) && lg.mass >= 0) mass = lg.mass;
                        // Rank is a current board observation, not the ghost array index.
                        if (LM.leaderboard && typeof W.lmGhostIsRow === 'function') {
                            var match = -1;
                            for (var ri = 0; ri < LM.leaderboard.length; ri++) {
                                if (!W.lmGhostIsRow(LM, li, LM.leaderboard[ri])) continue;
                                if (match >= 0) { match = -1; break; }
                                match = ri;
                            }
                            if (match >= 0 && rowObs(LM, match).status === W.LM_OBS_RESOLVED && _obs.at === li) rank = match + 1;
                        }
                    }
                }
            }
            if (cfg.bcName) parts.push(nickText(f));
            if (cfg.bcMass && mass !== null) parts.push(shortMass(mass));
            if (cfg.bcRank && rank) parts.push('#' + rank);
        }
        var tick = '';
        if (cfg.bcTicker) {
            /** @type {string[]} */
            var recent: string[] = [];
            for (var i = st.ticker.length - 1; i >= 0 && recent.length < 2; i--) {
                if (tm - st.ticker[i].t > 8000) break;
                recent.push(t('passed', nickText(st.ticker[i].nick), nickText(st.ticker[i].passed)) + ' (#' + st.ticker[i].rank + ')');
            }
            tick = recent.join(' \u00b7 ');
        }
        sig = parts.join('\u0002') + '|' + tick;
        if (sig !== bc.sig) {
            /* bc.main and bc.tick are always created alongside bc.el */
            var bcMain = drNeed(bc.main), bcTick = drNeed(bc.tick);
            bc.sig = sig;
            while (bcMain.firstChild) bcMain.removeChild(bcMain.firstChild);
            if (parts.length) {
                var first = cfg.bcName ? 1 : 0;
                if (first) { var nb = mk('b', '', parts[0]); bcMain.appendChild(nb); }
                var rest = parts.slice(first).join(' \u00b7 ');
                if (rest) bcMain.appendChild(D.createTextNode((first ? ' \u00b7 ' : '') + rest));
            }
            bcMain.style.display = parts.length ? '' : 'none';
            bcTick.textContent = tick;
            bcTick.style.display = tick ? '' : 'none';
        }
        var show = !!(parts.length || tick);
        bc.el.style.display = show ? '' : 'none';
        if (show) bcPlace();
    }
    /* top middle first (below the event banner / follow label when they are there), then the bottom
     * middle, then the sides: never over the HUD boxes, the bell or the phone buttons */
    function bcPlace() {
        /* called only from bcSync after bc.el is created */
        var el = drNeed(bc.el), tm = now();
        var vw = W.innerWidth || 915, vh = W.innerHeight || 412;
        var w = Math.ceil(el.offsetWidth), h = Math.ceil(el.offsetHeight);
        var ps = w + 'x' + h + '@' + vw + 'x' + vh;
        if (ps === bc.placedSig && tm - bc.placedAt < 2000) return;
        bc.placedSig = ps; bc.placedAt = tm;
        var avoid = visibleRect(BC_AVOID);
        /** @type {DirectorPoint[]} */
        var cands: DirectorPoint[] = [];
        var y, x = Math.round((vw - w) / 2);
        for (y = 6; y <= vh * 0.35; y += 10) cands.push({ x: x, y: y });
        for (y = vh - h - 6; y >= vh * 0.6; y -= 10) cands.push({ x: x, y: y });
        cands.push({ x: 8, y: Math.round((vh - h) / 2) }, { x: vw - w - 8, y: Math.round((vh - h) / 2) });
        var sp = pickSpot({ w: vw, h: vh }, w, h, cands, avoid, 4);
        el.style.left = sp.x + 'px';
        el.style.top = sp.y + 'px';
    }

    /* ═══ API ═══ */

    function toggle() { if (ui.open) ui.close(); else ui.openPanel(); }
    /**
     * @template {unknown[]} A @template R
     * @param {(...args: A) => R} fn
     * @returns {(...args: A) => R | undefined}
     */
    function needSpec<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R | undefined {
        return function (...args: A) {
            ensureEnabled();
            if (!spectating(LMo())) { toast(t('specOnly')); return; }
            return fn.apply(null, args);
        };
    }
    api.toggle = toggle;
    api.open = function () { ui.openPanel(); };
    api.close = function () { ui.close(); };
    api.isOpen = function () { return ui.open; };
    api.disable = disable;
    api.setAuto = setAuto;
    api.toggleAuto = function () { var on = setAuto(!st.auto); toast(on ? t('dirOn') : t('dirOff')); return on; };
    api.isAuto = function () { return st.auto; };
    api.setBroadcast = setBroadcast;
    api.toggleBroadcast = function () { var on = setBroadcast(!st.broadcast); toast(on ? t('bcOn') : t('bcOff')); return on; };
    api.isBroadcast = function () { return st.broadcast; };
    api.status = function () { return statusText(LMo()); };
    api.addBookmark = addBookmark;
    api.saveView = saveView;
    api.recallBookmark = needSpec(recallBookmark);
    api.removeBookmark = removeBookmark;
    api.bookmarks = function () { return marks.map(function (b) { var c: DirectorBookmark = { name: b.name, x: b.x, y: b.y, zoom: b.zoom }; if (b.vnr != null) c.vnr = b.vnr; return c; }); };
    api.addWatch = addWatch;
    api.removeWatch = removeWatch;
    api.watchlist = function () { return watch.slice(); };
    api.watchNext = needSpec(function () { cycleWatch(1); });
    api.watchPrev = needSpec(function () { cycleWatch(-1); });
    api.watchAddUnderCursor = addUnderCursor;
    api.config = function () { return JSON.parse(JSON.stringify(cfg)); };
    api.history = function () { return st.hist.map(function (h) { return { t: h.t, r: h.r.slice() }; }); };
    api.ticker = function () { return st.ticker.map(function (e) { return { t: e.t, nick: e.nick, passed: e.passed, rank: e.rank }; }); };
    api.followed = function () { return followed(LMo()); };

    W.addEventListener('resize', function () { if (ui.open) ui.place(); bc.placedSig = ''; });
    D.addEventListener('keydown', function (e) {
        if (st.picking && e.key === 'Escape') { setPicking(false); e.stopPropagation(); }
    }, true);
    /* Esc closes the panel wherever the focus is, as Analytics and Custom macros do: it closed only with
     * the focus inside, so after a click on the game Esc opened the game menu instead. While a player is
     * picked on the map, Esc ends the picking first (above); a window in front that closes on Esc takes
     * it first (winstack.js). */
    W.addEventListener('keydown', function (e) {
        if (!(e.key === 'Escape' || e.keyCode === 27) || e.ctrlKey || e.altKey || e.metaKey) return;
        if (!ui.open || !ui.root || st.picking) return;
        if (W.LMWinStack && typeof W.LMWinStack.escFor === 'function' && !W.LMWinStack.escFor(ui.root, e)) return;
        e.preventDefault();
        e.stopPropagation();
        ui.close();
    }, true);
})();
