/* Spectator director checks: runs ogario/modules/director.js in a vm. Part 1 uses only the pure
 * functions (no DOM: the module stops after defining them); part 2 boots it with a small stub page
 * (no panel is built) and drives the camera with a fake clock.
 * node developers/tests/director.js */
'use strict';
import sourcePaths = require('./lib/source-paths');
import vm = require('vm');
import i18n = require('./lib/i18n-env');

const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const T = (k: string, v?: Array<string | number> | null, code?: string): string => i18n.t('modules.director.' + k, v ?? null, code);
const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/modules/' + 'director.js'));

let fail = 0;
const check = (n: string, c: unknown, info?: unknown): void => {
    console.log((c ? 'ok   ' : 'FAIL ') + n + (info !== undefined ? '  [' + String(info) + ']' : ''));
    if (!c) fail++;
};

interface DirCell {
    nick: string;
    color: string | number;
    x: number;
    y: number;
    size: number;
    isFood?: boolean;
    isVirus?: boolean;
    isEjected?: boolean;
    removed?: boolean;
}
interface DirGroup {
    key: string;
    nick: string;
    count: number;
    mass: number;
    x: number;
    y: number;
    r: number;
}
interface ScoredGroup {
    key: string;
    nick: string;
    score: number;
    fight: number;
    partner: string | null;
    top: number;
    watch: number;
    split: number;
    change: number;
}
interface FocusCandidate {
    key: string;
    score: number;
    partner: string | null;
}
interface FocusSelection {
    key: string | null;
    partner: string | null;
    since: number;
    lostAt: number | null;
    changed?: boolean;
}
interface BookmarkEntry {
    name: string;
    x: number;
    y: number;
    zoom: number;
}
interface DirConfig {
    transitionMs: number;
    easing: string;
    dwellSec: number;
    overrideSec: number;
    bcTicker: boolean;
    bcName: boolean;
    hide: Record<string, boolean>;
}
interface LbDiffEvent {
    nick: string;
    passed: string;
    rank: number;
}
interface HistoryEntry {
    t: number;
    r: string[];
}
interface TrackState {
    act: number;
}
interface DirectorPure {
    EASINGS: string[];
    LIMITS: { MAX_BOOKMARKS: number; MAX_WATCH: number };
    ease(e: string, t: number): number;
    groupKey(nick: string, color: string | number): string;
    groupCells(cells: DirCell[]): DirGroup[];
    scoreGroups(groups: DirGroup[], tracks: Record<string, TrackState>, opts: { now: number; lbTop?: string; watch?: Record<string, boolean> }): ScoredGroup[];
    updateTracks(tracks: Record<string, TrackState>, groups: DirGroup[], now: number): void;
    pickFocus(sel: FocusSelection, list: FocusCandidate[], now: number, opts: { dwellMs: number; hyst: number; minGap: number; graceMs: number }): void;
    transitionPoint(tr: { fx: number; fy: number; start: number; dur: number }, to: { x: number; y: number }, now: number, easing: string, out: { x?: number; y?: number }): boolean;
    followStep(cur: { x: number; y: number }, to: { x: number; y: number }, dt: number, smoothMs: number): void;
    validBookmark(v: unknown): BookmarkEntry | null;
    parseBookmarks(v: unknown): BookmarkEntry[];
    parseWatch(v: unknown): string[];
    validNick(v: unknown): string;
    nickKey(v: unknown): string;
    parseConfig(v: unknown): DirConfig;
    diffLeaderboard(a: string[], b: string[]): LbDiffEvent[];
    lbSnapshot(entries: unknown[]): string[];
    pushHistory(h: HistoryEntry[], snap: string[], t: number, maxLen: number): boolean;
    rankSeries(h: HistoryEntry[], nick: string, missing: number): Array<[number, number]>;
    pickSpot(view: { w: number; h: number }, w: number, h: number, candidates: Array<{ x: number; y: number }>, boxes: Array<{ left: number; top: number; right: number; bottom: number }>, pad: number): { x: number; y: number; overlap: number };
}
interface DirectorApi {
    _pure: DirectorPure;
    _lmLbExtra?: unknown;
    enabled: boolean;
    _onLeaderboard(e: { entries: Array<{ nick: string }> }): void;
    camPoint(lm: Record<string, unknown>): { x: number; y: number } | null;
    setAuto(on: boolean): void;
    toggleAuto(): void;
    isAuto(): boolean;
    followed(): string | null;
    disable(): void;
    status(): string;
    saveView(name: string): number;
    addBookmark(b: unknown): number;
    bookmarks(): BookmarkEntry[];
    recallBookmark(i: number): boolean;
    addWatch(nick: string): boolean;
    removeWatch(nick: string): void;
    watchlist(): string[];
    watchNext(): void;
    history(): HistoryEntry[];
    ticker(): LbDiffEvent[];
    setBroadcast(on: boolean): void;
    open(): void;
    close(): void;
    isOpen(): boolean;
}
interface PureVmContext extends vm.Context {
    window: PureVmContext;
    LMDirector: DirectorApi;
}
interface FakeEl {
    tagName: string;
    style: { setProperty(): void; display?: string };
    children: FakeEl[];
    attrs: Record<string, string>;
    className: string;
    _t: string;
    title: string;
    dir: string;
    value: string;
    placeholder: string;
    type: string;
    id: string;
    parentNode: FakeEl | null;
    offsetHeight: number;
    offsetWidth: number;
    textContent: string;
    readonly firstChild: FakeEl | null;
    classList: {
        add(...cs: string[]): void;
        toggle(c: string, on: boolean): void;
        contains(c: string): boolean;
    };
    _h?: Record<string, (e: { target: { closest: () => FakeEl | null }; preventDefault(): void }) => void>;
    getContext?: () => null;
    appendChild(c: FakeEl): FakeEl;
    removeChild(c: FakeEl): FakeEl;
    addEventListener(t: string, f: (e: { target: { closest: () => FakeEl | null }; preventDefault(): void }) => void): void;
    setAttribute(k: string, v: string): void;
    getAttribute(k: string): string | null;
    contains(x: FakeEl | null): boolean;
    getBoundingClientRect(): { left: number; top: number; right: number; bottom: number; width: number; height: number };
    querySelectorAll(sel: string): FakeEl[];
}
interface GhostCellRow {
    x: number;
    y: number;
    rawX?: number;
    name?: string;
    cid?: number | null;
    mass: number;
}
interface LbRow {
    nick: string;
    id?: string | number;
}
interface DirectorLm {
    play: boolean;
    isFreeSpectate?: boolean;
    isSpectateEnabled?: boolean;
    isLegendWorld?: boolean;
    _isWorldSpectating?: boolean;
    playerCellsMulti?: unknown[];
    viewX?: number;
    viewY?: number;
    zoomValue?: number;
    cells?: DirCell[];
    leaderboard?: LbRow[] | undefined;
    ghostCells?: GhostCellRow[];
    ghostCellsTime?: number;
    _lmSpecCell?: { nick: string } | null;
    _connectSeq?: number;
    _lmGhostRows?: LbRow[] | null | undefined;
    _lmGhostRowsNext?: LbRow[] | null;
    _lmGhostRowsBad?: boolean;
    _lmGhostRowsSeq?: number;
    sendSpectate?(): void;
    sendFreeSpectate?(): void;
}
interface DirectorVmContext extends vm.Context {
    window: DirectorVmContext;
    document: Record<string, unknown>;
    localStorage: ReturnType<typeof makeStorage>;
    performance: { now: () => number };
    requestAnimationFrame: (f: () => void) => number;
    setTimeout: () => number;
    addEventListener: (n: string, f: (ev: { target: { tagName: string }; clientX: number; clientY: number }) => void) => void;
    removeEventListener: (n: string, f: (ev: { target: { tagName: string }; clientX: number; clientY: number }) => void) => void;
    getComputedStyle: () => Record<string, unknown>;
    toastr?: { info(m: string): void };
    LMEvents?: { on(n: string, f: (e: { entries: Array<{ nick: string }> }) => void): void; off(n: string): void };
    innerWidth: number;
    innerHeight: number;
    LMDirector: DirectorApi;
    LMi18n: { setLang(code: string | number): void };
    lmT: (key: string, vars?: Record<string, string | number> | Array<string | number> | string | number | null) => string;
    legendmod: DirectorLm;
    drawRender: { camX: number; camY: number };
    LMHudHelpers?: { camLocked: boolean };
}

function makeStorage() {
    const data: Record<string, string> = {};
    return {
        data,
        getItem: (k: string): string | null => (Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null),
        setItem: (k: string, v: unknown): void => { data[k] = String(v); },
        removeItem: (k: string): void => { delete data[k]; }
    };
}

function bootPure(): DirectorApi {
    const ctx = { Date, Math, Number, JSON, String, Array, Object, localStorage: makeStorage() } as unknown as PureVmContext;
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/_namespace.js')), ctx);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/html-escape.js')), ctx);
    vm.runInContext(src, ctx);
    return ctx.LMDirector;
}

const api = bootPure();
const P = api._pure;
const cell = (nick: string, color: string | number, x: number, y: number, size: number, extra?: Partial<DirCell>): DirCell => Object.assign({ nick, color, x, y, size }, extra || {});
const sizeOf = (m: number): number => Math.sqrt(m * 100);

/* 1. easing */
{
    let ok = true;
    for (const e of P.EASINGS) {
        if (P.ease(e, 0) !== 0 || P.ease(e, 1) !== 1 || P.ease(e, -1) !== 0 || P.ease(e, 2) !== 1) ok = false;
        let prev = 0;
        for (let t = 0.01; t < 1; t += 0.01) { const v = P.ease(e, t); if (v < prev - 1e-12 || v < 0 || v > 1) ok = false; prev = v; }
    }
    check('easing: 0 at start, 1 at end, monotonic for every easing', ok);
    check('easing: unknown name eases like smooth', P.ease('nope', 0.3) === P.ease('smooth', 0.3));
    check('easing: NaN time gives 0', P.ease('linear', NaN) === 0);
}

/* 2. grouping */
{
    const cells: DirCell[] = [
        cell('A', '#f00', 0, 0, 100), cell('A', '#f00', 200, 0, 100),
        cell('A', '#0f0', 5000, 0, 80),                     /* same nick, other colour: another player */
        cell('', '#00f', 900, 900, 75),
        cell('food', '#fff', 1, 1, 10, { isFood: true }), cell('v', '#0f0', 2, 2, 100, { isVirus: true }),
        cell('e', '#0f0', 3, 3, 30, { isEjected: true }), cell('r', '#0f0', 4, 4, 100, { removed: true }),
        cell('tiny', '#123', 0, 0, 10), cell('nan', '#123', NaN, 0, 80)
    ];
    const g = P.groupCells(cells);
    check('group: food, viruses, ejected, removed, tiny and NaN cells left out', g.length === 3);
    const a = g.find((x) => x.key === P.groupKey('A', '#f00'));
    check('group: same nick + colour is one player (2 cells)', a && a.count === 2 && a.mass === 200);
    check('group: mass-weighted centre', a && Math.abs(a.x - 100) < 1e-9 && a.y === 0);
    check('group: radius reaches the farthest cell edge', a && Math.abs(a.r - 200) < 1e-9);
    check('group: sorted by mass', g[0].mass >= g[1].mass && g[1].mass >= g[2].mass);
    const g2 = P.groupCells(cells.slice().reverse());
    check('group: cell order does not change the result', JSON.stringify(g) === JSON.stringify(g2));
}

/* 3. scoring */
{
    const fightCells = [
        cell('A', 1, 0, 0, sizeOf(3000)), cell('B', 2, sizeOf(3000) + sizeOf(2500) + 10, 0, sizeOf(2500)),
        cell('C', 3, 20000, 20000, sizeOf(6000))
    ];
    const groups = P.groupCells(fightCells);
    const r = P.scoreGroups(groups, {}, { now: 0 });
    check('score: two big players next to each other beat a bigger lone player', r[0].nick === 'A' || r[0].nick === 'B');
    check('score: fight partner is the neighbour', r[0].partner === P.groupKey(r[0].nick === 'A' ? 'B' : 'A', r[0].nick === 'A' ? 2 : 1));
    check('score: lone player has no fight part', r.find((x) => x.nick === 'C')!.fight === 0);
    const far = P.scoreGroups(P.groupCells([cell('A', 1, 0, 0, sizeOf(3000)), cell('B', 2, 9000, 0, sizeOf(2500))]), {}, { now: 0 });
    check('score: far apart is no fight', far.every((x) => x.fight === 0 && x.partner === null));
    const small = P.scoreGroups(P.groupCells([cell('A', 1, 0, 0, sizeOf(150)), cell('B', 2, 30, 0, sizeOf(150))]), {}, { now: 0 });
    check('score: small cells close together are no fight', small.every((x) => x.fight === 0));
    const r2 = P.scoreGroups(P.groupCells(fightCells.slice().reverse()), {}, { now: 0 });
    check('score: deterministic (same scores and order for shuffled input)', JSON.stringify(r) === JSON.stringify(r2));

    const two = [cell('X', 1, 0, 0, sizeOf(1000)), cell('Y', 2, 50000, 0, sizeOf(1000))];
    const base = P.scoreGroups(P.groupCells(two), {}, { now: 0 });
    check('score: equal players tie, broken by key', base[0].score === base[1].score && base[0].nick === 'X');
    const top = P.scoreGroups(P.groupCells(two), {}, { now: 0, lbTop: 'Y' });
    check('score: leaderboard #1 bonus', top[0].nick === 'Y' && top[0].top > 0);
    const w = P.scoreGroups(P.groupCells(two), {}, { now: 0, watch: { Y: true } });
    check('score: watched player bonus', w[0].nick === 'Y' && w[0].watch > 0);
    const proto = P.scoreGroups(P.groupCells([cell('constructor', 1, 0, 0, sizeOf(500))]), {}, { now: 0, watch: {} });
    check('score: nick "constructor" is not on an empty watchlist', proto[0].watch === 0);

    /* splits and mass changes via the tracks */
    const tracks: Record<string, TrackState> = {};
    P.updateTracks(tracks, P.groupCells([cell('S', 1, 0, 0, sizeOf(2000)), cell('Z', 2, 50000, 0, sizeOf(2000))]), 1000);
    check('tracks: first sighting has no activity', tracks[P.groupKey('S', 1)].act === 0);
    P.updateTracks(tracks, P.groupCells([cell('S', 1, 0, 0, sizeOf(1000)), cell('S', 1, 300, 0, sizeOf(1000)), cell('Z', 2, 50000, 0, sizeOf(2000))]), 1200);
    const sp = P.scoreGroups(P.groupCells([cell('S', 1, 0, 0, sizeOf(1000)), cell('S', 1, 300, 0, sizeOf(1000)), cell('Z', 2, 50000, 0, sizeOf(2000))]), tracks, { now: 1200 });
    check('score: a recent split counts', sp[0].nick === 'S' && sp[0].split > 0);
    const later = P.scoreGroups(P.groupCells([cell('S', 1, 0, 0, sizeOf(1000)), cell('S', 1, 300, 0, sizeOf(1000))]), tracks, { now: 1200 + 3001 });
    check('score: the split bonus fades out after 3 s', later[0].split === 0);
    P.updateTracks(tracks, P.groupCells([cell('S', 1, 0, 0, sizeOf(1000)), cell('S', 1, 300, 0, sizeOf(1000)), cell('Z', 2, 50000, 0, sizeOf(4000))]), 1400);
    check('tracks: sudden mass change raises activity', tracks[P.groupKey('Z', 2)].act > 0.4);
    const ch = P.scoreGroups(P.groupCells([cell('Z', 2, 50000, 0, sizeOf(4000))]), tracks, { now: 1400 });
    check('score: mass change part', ch[0].change > 0);
    const t2: Record<string, TrackState> = {};
    P.updateTracks(t2, P.groupCells([cell('Q', 1, 0, 0, sizeOf(500))]), 0);
    P.updateTracks(t2, P.groupCells([cell('Q', 1, 0, 0, sizeOf(5000))]), 5000);
    check('tracks: coming back into view is not a mass change', t2[P.groupKey('Q', 1)].act === 0);
    P.updateTracks(t2, [], 16000);
    check('tracks: players unseen for 10 s are dropped', !t2[P.groupKey('Q', 1)]);
}

/* 4. dwell and hysteresis */
{
    const o = { dwellMs: 6000, hyst: 0.25, minGap: 3, graceMs: 1500 };
    const R = (list: Array<[string, number]>): FocusCandidate[] => list.map(([key, score]) => ({ key, score, partner: null }));
    const sel: FocusSelection = { key: null, partner: null, since: 0, lostAt: null };
    P.pickFocus(sel, R([['a', 50], ['b', 40]]), 0, o);
    check('dwell: first pick is the best', sel.key === 'a' && sel.changed === true);
    P.pickFocus(sel, R([['b', 200], ['a', 50]]), 3000, o);
    check('dwell: a much better one waits for the minimum time', sel.key === 'a' && sel.changed === false);
    P.pickFocus(sel, R([['b', 60], ['a', 50]]), 7000, o);
    check('hysteresis: after the dwell, slightly better is not enough', sel.key === 'a');
    P.pickFocus(sel, R([['b', 70], ['a', 50]]), 7100, o);
    check('hysteresis: clearly better switches', sel.key === 'b' && sel.changed === true && sel.since === 7100);
    P.pickFocus(sel, R([['a', 90]]), 8000, o);
    check('lost: kept during the grace time', sel.key === 'b' && sel.lostAt === 8000);
    P.pickFocus(sel, R([['b', 10], ['a', 90]]), 8500, o);
    check('lost: back in view clears the lost time and keeps it', sel.key === 'b' && sel.lostAt === null);
    P.pickFocus(sel, R([['a', 90]]), 9000, o);
    P.pickFocus(sel, R([['a', 90]]), 10600, o);
    check('lost: after the grace time the best takes over at once (no dwell)', sel.key === 'a' && sel.changed);
    P.pickFocus(sel, [], 20000, o);
    P.pickFocus(sel, [], 21600, o);
    check('lost: nothing left gives no target', sel.key === null);

    /* no jitter: two candidates whose scores keep crossing switch rarely */
    const s2: FocusSelection = { key: null, partner: null, since: 0, lostAt: null };
    let switches = 0;
    for (let tm = 0; tm <= 120000; tm += 200) {
        const wob = Math.sin(tm / 700) * 10;
        P.pickFocus(s2, R([['x', 100 + wob], ['y', 100 - wob]]).sort((a, b) => b.score - a.score), tm, o);
        if (s2.changed && tm > 0) switches++;
    }
    check('jitter: close, crossing scores never switch', switches === 0);
    const s3: FocusSelection = { key: null, partner: null, since: 0, lostAt: null };
    let sw3 = 0;
    for (let tm = 0; tm <= 120000; tm += 200) {
        const wob = Math.sin(tm / 300) * 80;
        P.pickFocus(s3, R([['x', 100 + wob], ['y', 100 - wob]]).sort((a, b) => b.score - a.score), tm, o);
        if (s3.changed && tm > 0) sw3++;
    }
    check('dwell: big swings switch at most once per dwell time (' + sw3 + ' in 120 s)', sw3 > 0 && sw3 <= 20);
}

/* 5. smooth moves */
{
    const tr = { fx: 0, fy: 0, start: 1000, dur: 1000 }, out: { x?: number; y?: number } = {};
    P.transitionPoint(tr, { x: 1000, y: 0 }, 1000, 'smooth', out);
    check('transition: starts where the camera was', out.x === 0);
    const done = P.transitionPoint(tr, { x: 1000, y: 0 }, 2000, 'smooth', out);
    check('transition: arrives at the target', done && out.x === 1000);
    let prev = 0, maxStep = 0, mono = true;
    for (let tm = 1000; tm <= 2000; tm += 16) {
        P.transitionPoint(tr, { x: 1000 + (tm - 1000), y: 0 }, tm, 'cubic', out); /* moving target */
        if (out.x! < prev) mono = false;
        maxStep = Math.max(maxStep, out.x! - prev); prev = out.x!;
    }
    check('transition: moving target, no step back', mono);
    check('transition: no jump (max step ' + Math.round(maxStep) + ')', maxStep < 100);
    const z = { fx: 5, fy: 5, start: 0, dur: 0 };
    check('transition: 0 ms is a cut', P.transitionPoint(z, { x: 9, y: 9 }, 0, 'linear', out) && out.x === 9);
    const f = { x: 0, y: 0 };
    P.followStep(f, { x: 100, y: 0 }, 16, 250);
    check('follow: smoothing moves part of the way', f.x > 0 && f.x < 20);
    P.followStep(f, { x: 100, y: 0 }, 16, 0);
    check('follow: 0 ms is no smoothing', f.x === 100);
    const a = { x: 0, y: 0 }, b = { x: 0, y: 0 };
    P.followStep(a, { x: 100, y: 0 }, 32, 250);
    P.followStep(b, { x: 100, y: 0 }, 16, 250); P.followStep(b, { x: 100, y: 0 }, 16, 250);
    check('follow: frame-rate independent', Math.abs(a.x - b.x) < 1e-9);
}

/* 6. bookmark validation */
{
    const v = P.validBookmark({ name: '  Top\u0007 left ', x: 100.4, y: -200.6, zoom: 0.51234 });
    check('bookmark: valid one is normalised', v && v.name === 'Top left' && v.x === 100 && v.y === -201 && v.zoom === 0.512);
    check('bookmark: zoom missing means keep (0)', P.validBookmark({ x: 0, y: 0 })!.zoom === 0);
    check('bookmark: name capped at 24', P.validBookmark({ name: 'x'.repeat(50), x: 0, y: 0 })!.name.length === 24);
    check('bookmark: string coordinates refused', P.validBookmark({ x: '1', y: 2 }) === null);
    check('bookmark: NaN / Infinity refused', P.validBookmark({ x: NaN, y: 0 }) === null && P.validBookmark({ x: 0, y: Infinity }) === null);
    check('bookmark: far outside the map refused', P.validBookmark({ x: 2e6, y: 0 }) === null);
    check('bookmark: zoom out of range refused', P.validBookmark({ x: 0, y: 0, zoom: 41 }) === null && P.validBookmark({ x: 0, y: 0, zoom: 0.001 }) === null && P.validBookmark({ x: 0, y: 0, zoom: -1 }) === null);
    check('bookmark: zoom as string refused', P.validBookmark({ x: 0, y: 0, zoom: '2' }) === null);
    check('bookmark: null / array / number refused', P.validBookmark(null) === null && P.validBookmark([1, 2]) === null && P.validBookmark(5) === null);
    check('bookmark: non-string name becomes empty', P.validBookmark({ name: { a: 1 }, x: 0, y: 0 })!.name === '');
    check('bookmarks: broken JSON gives none', P.parseBookmarks('{nope').length === 0 && P.parseBookmarks('{"x":1}').length === 0 && P.parseBookmarks(null).length === 0);
    const many: Array<Record<string, unknown>> = []; for (let i = 0; i < 30; i++) many.push({ x: i, y: i });
    many.splice(3, 0, { x: 'bad' });
    const pb = P.parseBookmarks(JSON.stringify(many));
    check('bookmarks: invalid entries dropped, capped at 20', pb.length === P.LIMITS.MAX_BOOKMARKS && pb[3].x === 3);
}

/* 7. watchlist / config */
{
    const w = P.parseWatch(JSON.stringify(['a', 'b', 'a', '', '   ', 5, null, 'c\u0001d', ' spaced ']));
    check('watch: deduped, empty and non-strings dropped, control chars removed, spaces kept', JSON.stringify(w) === JSON.stringify(['a', 'b', 'cd', ' spaced ']));
    const many: string[] = []; for (let i = 0; i < 40; i++) many.push('n' + i);
    check('watch: capped at 20', P.parseWatch(many).length === P.LIMITS.MAX_WATCH);
    check('watch: nick capped at 60', P.validNick('x'.repeat(80)).length === 60);
    /* EC-04: a watched nick is matched by its key (nickKey = the cleaned text validNick keeps), so a
     * server nick with bidi controls ("reversed", U+202E) is found; plain nicks are their own key */
    {
        const R = '‮olleh', R2 = '⁦olleh⁩';
        check('EC-04 nickKey: bidi controls go, as on the watchlist', P.nickKey(R) === 'olleh' && P.nickKey(R2) === 'olleh' && P.validNick(R) === 'olleh');
        check('EC-04 nickKey: plain nicks unchanged (spaces, case)', P.nickKey(' a b ') === ' a b ' && P.nickKey('Olleh') === 'Olleh' && P.nickKey('') === '' && P.nickKey(null) === '');
        const odd = ['x'.repeat(80), 'c d', ' spaced ', R, '‪ab‬'];
        check('EC-04 nickKey: a watchlist entry is its own key', odd.every((n) => P.nickKey(P.validNick(n)) === P.validNick(n) && P.nickKey(n) === P.validNick(n)));
        for (let i = 0; i < 1500; i++) P.nickKey('‮f' + i);
        check('EC-04 nickKey: right after the cache was emptied (bounded)', P.nickKey(R) === 'olleh' && P.nickKey('‮f7') === 'f7' && P.nickKey('‮f1499') === 'f1499');
        const gs = P.groupCells([cell(R, 1, 0, 0, sizeOf(1000)), cell(R2, 2, 9000, 0, sizeOf(900)), cell('olleh ', 3, -9000, 0, sizeOf(800)), cell('Olleh', 4, 0, 9000, sizeOf(700))]);
        const sc = P.scoreGroups(gs, {}, { now: 0, watch: { olleh: true } }), watchOf = (n: string) => sc.find((x) => x.nick === n)!.watch;
        check('EC-04 score: a watched nick with bidi controls on its cells gets the watch bonus', watchOf(R) > 0);
        check('EC-04 score: two nicks of one key (other controls) are one watched name', watchOf(R2) > 0);
        check('EC-04 score: other plain nicks are not the watched one', watchOf('olleh ') === 0 && watchOf('Olleh') === 0);
        check('EC-04 group: cells keep their nick as received (grouped raw)', gs.length === 4 && gs.some((g) => g.nick === R) && gs.some((g) => g.nick === R2));
    }
    const c0 = P.parseConfig(null);
    check('config: defaults', c0.transitionMs === 1200 && c0.easing === 'smooth' && c0.dwellSec === 6 && c0.overrideSec === 8 && c0.bcTicker === true && c0.hide.bell === false);
    const c1 = P.parseConfig(JSON.stringify({ transitionMs: 99999, dwellSec: -5, easing: 'evil', bcName: 'yes', hide: { bell: true, quickBar: true, other: true } }));
    check('config: clamped and type checked', c1.transitionMs === 5000 && c1.dwellSec === 2 && c1.easing === 'smooth' && c1.bcName === true && c1.hide.bell === true && !('quickBar' in c1.hide) && !('other' in c1.hide));
}

/* 8. leaderboard diff and history */
{
    const d = P.diffLeaderboard(['A', 'B', 'C', 'D'], ['B', 'A', 'C', 'D']);
    check('lb diff: swap gives "B passed A"', d.length === 1 && d[0].nick === 'B' && d[0].passed === 'A' && d[0].rank === 1);
    const d2 = P.diffLeaderboard(['A', 'B', 'C', 'D'], ['D', 'A', 'B', 'C']);
    check('lb diff: one jump passes three, in order', d2.length === 3 && d2.every((e) => e.nick === 'D') && d2.map((e) => e.passed).join() === 'A,B,C');
    check('lb diff: no change, no events', P.diffLeaderboard(['A', 'B'], ['A', 'B']).length === 0);
    const d3 = P.diffLeaderboard(['A', 'B', 'C'], ['N', 'A', 'B']);
    check('lb diff: newcomer and drop-out give no "passed"', d3.length === 0);
    const d4 = P.diffLeaderboard(['x', 'B', 'x', 'C'], ['C', 'x', 'B', 'x']);
    check('lb diff: repeated nicks ignored', d4.length === 1 && d4[0].nick === 'C' && d4[0].passed === 'B');
    const d5 = P.diffLeaderboard(['', 'B', ' '], ['B', '', ' ']);
    check('lb diff: empty nicks ignored', d5.length === 0);
    const d6 = P.diffLeaderboard(['A', 'B', 'C', 'D', 'E', 'F', 'G'], ['G', 'F', 'E', 'D', 'C', 'B', 'A']);
    check('lb diff: capped at 5, sorted by new rank', d6.length === 5 && d6[0].nick === 'G' && d6[0].passed === 'F' && d6.every((e, i) => !i || e.rank >= d6[i - 1].rank));
    const d7 = P.diffLeaderboard(['__proto__', 'constructor'], ['constructor', '__proto__']);
    check('lb diff: odd nicks work', d7.length === 1 && d7[0].nick === 'constructor');
    check('lb snapshot: nicks of the top 10', JSON.stringify(P.lbSnapshot([{ nick: 'a', pos: 1 }, { nick: 5 }, 'c'].concat(Array(20).fill({ nick: 'z' })))) === JSON.stringify(['a', '', 'c', 'z', 'z', 'z', 'z', 'z', 'z', 'z']));
    const h: HistoryEntry[] = [];
    check('history: first snapshot added', P.pushHistory(h, ['A', 'B'], 1, 3));
    check('history: unchanged order not added again', !P.pushHistory(h, ['A', 'B'], 2, 3) && h.length === 1);
    P.pushHistory(h, ['B', 'A'], 3, 3); P.pushHistory(h, ['A', 'B'], 4, 3); P.pushHistory(h, ['B', 'A'], 5, 3);
    check('history: capped, newest kept', h.length === 3 && h[0].t === 3 && h[2].t === 5);
    const snap = ['C', 'D']; P.pushHistory(h, snap, 6, 3); snap[0] = 'Z';
    check('history: stores a copy', h[2].r[0] === 'C');
    const s = P.rankSeries(h, 'A', 0);
    check('history: rank series (0 = not listed)', JSON.stringify(s) === JSON.stringify([[4, 1], [5, 2], [6, 0]]));
}

/* 9. placement */
{
    const view = { w: 915, h: 412 };
    const sp = P.pickSpot(view, 100, 30, [{ x: 0, y: 0 }, { x: 200, y: 0 }], [{ left: 0, top: 0, right: 50, bottom: 50 }], 4);
    check('spot: skips a spot over a HUD box', sp.x === 200 && sp.overlap === 0);
    const off = P.pickSpot(view, 100, 30, [{ x: 900, y: 0 }, { x: 0, y: 400 }], [], 4);
    check('spot: off-screen spots skipped', off.overlap === -1);
}

/* 10. the running director with a stub page and a fake clock */
{
    let clock = 0;
    const rafs: Array<() => void> = [];
    const listeners: Record<string, Array<(ev: { target: { tagName: string }; clientX: number; clientY: number }) => void>> = {};
    const doc = {
        addEventListener() { }, removeEventListener() { },
        createElement() { return { style: {}, setAttribute() { }, appendChild() { }, classList: { toggle() { }, add() { } } }; },
        getElementById() { return null; }, querySelectorAll() { return []; },
        body: { classList: { toggle() { } }, appendChild() { }, contains() { return false; } }, head: null
    };
    const toasts: string[] = [];
    const lmListeners: Record<string, (e: { entries: Array<{ nick: string }> }) => void> = {};
    const ctx = {
        Date, Math, Number, JSON, String, Array, Object, console,
        document: doc, localStorage: makeStorage(),
        performance: { now: () => clock },
        requestAnimationFrame: (f: () => void) => { rafs.push(f); return rafs.length; },
        setTimeout: () => 0,
        addEventListener: (n: string, f: (ev: { target: { tagName: string }; clientX: number; clientY: number }) => void) => { (listeners[n] = listeners[n] || []).push(f); },
        removeEventListener: (n: string, f: (ev: { target: { tagName: string }; clientX: number; clientY: number }) => void) => { listeners[n] = (listeners[n] || []).filter((x) => x !== f); },
        getComputedStyle: () => ({}),
        toastr: { info: (m: string) => toasts.push(m) },
        LMEvents: { on: (n: string, f: (e: { entries: Array<{ nick: string }> }) => void) => { lmListeners[n] = f; }, off: (n: string) => { delete lmListeners[n]; } },
        innerWidth: 915, innerHeight: 412
    } as unknown as DirectorVmContext;
    ctx.window = ctx;
    vm.createContext(ctx);
    i18n(ctx);
    /* who a ghost is (window.lmGhostName / lmGhostIsRow): the real code of ogario.v4.js */
    {
        const main = _lmReadSource('ogario/ogario.v4.js');
        const a = main.indexOf('/* Which leaderboard row is an opcode-69 ghost'), b = main.indexOf('/* A ghost is hidden by live cells only', a);
        check('ghost row helpers found in ogario.v4.js', a > 0 && b > a);
        vm.runInContext(main.slice(a, b), ctx);
    }
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/_namespace.js')), ctx);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/html-escape.js')), ctx);
    vm.runInContext(src, ctx);
    const D = ctx.LMDirector;
    const LM: DirectorLm & Record<string, unknown> = {
        play: false, isFreeSpectate: true, isSpectateEnabled: true, playerCellsMulti: [], viewX: 0, viewY: 0, zoomValue: 1,
        cells: [], leaderboard: [{ nick: 'A' }, { nick: 'B' }], ghostCells: []
    };
    ctx.legendmod = LM;
    ctx.drawRender = { camX: 0, camY: 0 };
    const frame = (ms: number): void => { clock += ms; const q = rafs.splice(0); q.forEach((f) => f()); };

    check('runtime: off until used', D.enabled === false && D.camPoint(LM) === null && !lmListeners.leaderboard);
    D.setAuto(true);
    check('runtime: auto camera enables the director', D.enabled === true && D.isAuto() && typeof lmListeners.leaderboard === 'function');
    LM.cells = [cell('A', 1, 1000, 0, sizeOf(3000)), cell('B', 2, 1000 + sizeOf(3000) + sizeOf(2500), 0, sizeOf(2500)), cell('C', 3, -4000, 0, sizeOf(6000))];
    frame(16); frame(200);
    const p0 = D.camPoint(LM);
    check('runtime: picks the fight and starts from the camera', p0 && Math.abs(p0.x) < 50);
    let maxStep = 0, last = p0 ? p0.x : 0;
    let end: { x: number; y: number } | null = null;
    for (let i = 0; i < 200; i++) { frame(16); const p = D.camPoint(LM); if (!p) break; maxStep = Math.max(maxStep, Math.abs(p.x - last)); last = p.x; end = p; }
    const mid = 1000 + (sizeOf(3000) + sizeOf(2500)) / 2;
    check('runtime: glides to the middle of the fight (' + Math.round(end ? end.x : 0) + ')', end && Math.abs(end.x - mid) < 5);
    check('runtime: smooth (max step ' + Math.round(maxStep) + ' per frame)', maxStep < 40);
    check('runtime: followed player reported', D.followed() === 'A' || D.followed() === 'B');

    /* manual override: mouse moved over the game while the director has the camera */
    const canvas = { tagName: 'CANVAS' };
    const mv = listeners.pointermove[0];
    mv({ target: canvas, clientX: 100, clientY: 100 });
    mv({ target: canvas, clientX: 200, clientY: 100 });
    check('override: mouse over the game hands the camera back', D.camPoint(LM) === null);
    frame(7000);
    check('override: still paused before overrideSec', D.camPoint(LM) === null);
    frame(1100);
    check('override: auto camera resumes after overrideSec', D.camPoint(LM) !== null);

    /* playing: never */
    LM.play = true;
    frame(16);
    check('runtime: nothing while playing', D.camPoint(LM) === null);
    LM.play = false;

    /* existing follows and camera lock win */
    LM._lmSpecCell = { nick: 'C' };
    check('runtime: a free spectate follow wins', D.camPoint(LM) === null);
    LM._lmSpecCell = null;
    frame(9000);
    ctx.LMHudHelpers = { camLocked: true };
    check('runtime: camera lock wins', D.camPoint(LM) === null);
    ctx.LMHudHelpers = { camLocked: false };
    check('runtime: back after the lock', D.camPoint(LM) !== null);

    /* fixed spectate: the server picks the camera */
    LM.isFreeSpectate = false;
    check('runtime: no camera in fixed spectate', D.camPoint(LM) === null);
    LM.isFreeSpectate = true;

    /* bookmarks: save the view, go there */
    ctx.drawRender.camX = 1234; ctx.drawRender.camY = -50;
    const bi = D.saveView('base');
    check('bookmark: current view saved', bi === 0 && D.bookmarks()[0].x === 1234 && D.bookmarks()[0].name === 'base');
    check('bookmark: stored as JSON', (JSON.parse(ctx.localStorage.getItem('lm-director-bookmarks')!) as BookmarkEntry[])[0].y === -50);
    check('bookmark: invalid ones refused', D.addBookmark({ x: 'a', y: 0 }) === -1 && D.bookmarks().length === 1);
    ctx.drawRender.camX = 0; ctx.drawRender.camY = 0;
    D.recallBookmark(0);
    for (let i = 0; i < 120; i++) { frame(16); D.camPoint(LM); }
    const bp = D.camPoint(LM);
    check('bookmark: camera goes there and stays (auto waits)', bp && Math.abs(bp.x - 1234) < 1 && Math.abs(bp.y + 50) < 1);
    check('bookmark: missing number only toasts', D.recallBookmark(7) === false && toasts.length > 0);
    check('toast text from the language pack', toasts[toasts.length - 1] === T('markNone', [8]));
    check('status text from the language pack', D.status() === T('stPoint', ['base']));

    /* watchlist */
    check('watch: add', D.addWatch('C') && D.addWatch('C') && D.watchlist().length === 1);
    check('watch: empty nick refused', D.addWatch('  ') === false);
    D.watchNext();
    for (let i = 0; i < 150; i++) { frame(16); D.camPoint(LM); }
    const wp = D.camPoint(LM);
    check('watch: next follows the watched player', wp && Math.abs(wp.x + 4000) < 2 && D.followed() === 'C');
    D.removeWatch('C');
    check('watch: removed', D.watchlist().length === 0);

    /* leaderboard history through the event */
    lmListeners.leaderboard({ entries: [{ nick: 'A' }, { nick: 'B' }, { nick: 'C' }] });
    lmListeners.leaderboard({ entries: [{ nick: 'A' }, { nick: 'B' }, { nick: 'C' }] });
    lmListeners.leaderboard({ entries: [{ nick: 'C' }, { nick: 'A' }, { nick: 'B' }] });
    check('history: recorded while spectating', D.history().length === 2);
    check('history: ticker "C passed A", "C passed B"', D.ticker().length === 2 && D.ticker()[0].nick === 'C' && D.ticker()[0].passed === 'A');
    LM.play = true;
    lmListeners.leaderboard({ entries: [{ nick: 'B' }, { nick: 'A' }] });
    check('history: not recorded while playing', D.history().length === 2);
    LM.play = false;

    /* P9 */
    {
        const lb = (...n: string[]) => lmListeners.leaderboard({ entries: n.map((nick) => ({ nick })) });
        const tk = () => D.ticker().map((e) => e.nick + '>' + e.passed).join(',');
        LM._connectSeq = 1;
        lb('P', 'Q', 'R');
        check('P9: a new connection drops the old history and ticker', D.history().length === 1 && D.ticker().length === 0);
        lb('Q', 'P', 'R');
        check('P9: continuous watch: a real rank change is a "passed" event', tk() === 'Q>P' && D.history().length === 2);
        LM.play = true; frame(16); LM.play = false;
        lb('R', 'Q', 'P');
        check('P9: stop/start on the same server: the first board is a baseline only (' + tk() + ')', tk() === 'Q>P');
        check('P9: same server: the history of that server is kept', D.history().length === 3);
        LM.play = true; lb('P', 'Q', 'R'); LM.play = false;
        lb('P', 'R', 'Q');
        check('P9: stop seen by a board while playing: the next board is a baseline only (' + tk() + ')', tk() === 'Q>P');
        LM.play = true; frame(16); LM._connectSeq = 2; LM.play = false;
        lb('Q', 'R', 'P');
        check('P9: new server after a stop: no "passed" events (' + tk() + ')', D.ticker().length === 0);
        check('P9: new server: the history holds only the new board', D.history().length === 1 && D.history()[0].r.join() === 'Q,R,P');
        LM._connectSeq = 3;
        lb('P', 'Q', 'R');
        check('P9: new server while watching: baseline only, history not mixed', D.ticker().length === 0 && D.history().length === 1);
        lb('Q', 'P', 'R');
        check('P9: then a real change on the new server is an event', tk() === 'Q>P' && D.history().length === 2);
    }

    /* nothing in view: the leaderboard #1 through its ghost cell */
    LM.cells = []; LM.ghostCells = [{ x: 7000, y: 300, rawX: 7000, mass: 9000 }];
    Object.assign(LM, { _lmGhostRows: LM.leaderboard, _lmGhostRowsNext: null, _lmGhostRowsBad: false, _lmGhostRowsSeq: 0, _connectSeq: 0 });
    D.setAuto(true);
    for (let i = 0; i < 200; i++) { frame(16); D.camPoint(LM); }
    const gp = D.camPoint(LM);
    check('auto: nothing in view goes to the leaderboard #1', gp && Math.abs(gp.x - 7000) < 2 && D.followed() === 'A');
    const lbA = LM.leaderboard;
    LM.leaderboard = LM._lmGhostRowsNext = [{ nick: 'B' }, { nick: 'A' }];
    frame(16); D.camPoint(LM);
    check('auto: the board reordered after the list: the new #1 (B) is not followed to the old #1\'s ghost', D.followed() !== 'B');
    LM.leaderboard = lbA; LM._lmGhostRowsNext = null;

    /* FM-R04 */
    {
        D.setAuto(false);
        const X: LbRow = { nick: 'X', id: 0 };
        LM.cells = [];
        LM.leaderboard = LM._lmGhostRows = [X, { nick: 'Z', id: 0 }]; LM._lmGhostRowsNext = null;
        LM.ghostCells = [{ x: 1000, y: 0, rawX: 1000, mass: 500 }, { x: -3000, y: 0, rawX: -3000, mass: 400 }];
        D.addWatch('X'); D.watchNext();
        for (let i = 0; i < 150; i++) { frame(16); D.camPoint(LM); }
        const a = D.camPoint(LM);
        check('watch: out of view, the one ghost known as X', a && Math.abs(a.x - 1000) < 2 && D.followed() === 'X');
        LM.leaderboard = LM._lmGhostRows = [X, { nick: 'X', id: 0 }];
        for (let i = 0; i < 30; i++) { frame(16); D.camPoint(LM); }
        const b = D.camPoint(LM);
        LM.ghostCells.reverse();
        for (let i = 0; i < 30; i++) { frame(16); D.camPoint(LM); }
        const c = D.camPoint(LM);
        check('watch: two ghosts known as X: the last spot is kept whatever the list order (' + Math.round(b ? b.x : 0) + ', ' + Math.round(c ? c.x : 0) + ')',
            b && c && Math.abs(b.x - 1000) < 2 && Math.abs(c.x - 1000) < 2);
        frame(4500);
        check('watch: two ghosts known as X: after the hold the camera is left alone, never the other X', D.camPoint(LM) === null);
        LM.ghostCells[0].x = NaN;
        for (let i = 0; i < 30; i++) { frame(16); D.camPoint(LM); }
        check('watch: two ghosts known as X, one without a position: neither is followed', D.camPoint(LM) === null);
        D.removeWatch('X');
        LM.leaderboard = [{ nick: 'X', id: 5 }, { nick: 'X', id: 9 }]; LM._lmGhostRows = null;
        LM.ghostCells = [{ x: -7000, y: 0, name: 'X', cid: 9, mass: 100 }, { x: 7000, y: 0, name: 'X', cid: 5, mass: 900 }];
        D.setAuto(true);
        for (let i = 0; i < 200; i++) { frame(16); D.camPoint(LM); }
        const s = D.camPoint(LM);
        check('auto: the #1 by his client id, not the first ghost of his nick (' + Math.round(s ? s.x : 0) + ')', s && Math.abs(s.x - 7000) < 2 && D.followed() === 'X');
        LM.ghostCells[0].cid = 5;
        frame(16); D.camPoint(LM);
        check('auto: two records of the #1\'s client: not followed to either', D.followed() === null);
        LM.leaderboard = lbA; LM.ghostCells = []; LM._lmGhostRows = lbA;
    }

    D.setAuto(false);
    check('status: idle', D.status() === T('stIdle'));
    ctx.LMi18n.setLang('el');
    check('status follows a language change (Greek)', D.status() === T('stIdle', null, 'el') && D.status() !== T('stIdle'));
    D.toggleAuto();
    check('toast in Greek', toasts[toasts.length - 1] === T('dirOn', null, 'el'));
    D.toggleAuto();
    ctx.LMi18n.setLang('en');
    /* P9: turned off and on again on the same server */
    {
        const lb = (...n: string[]) => lmListeners.leaderboard({ entries: n.map((nick) => ({ nick })) });
        const seq = LM._connectSeq;
        lb('K', 'L'); lb('L', 'K');
        check('P9: before the stop: a history and a "passed" event', D.history().length >= 2 && D.ticker().some((e) => e.nick === 'L' && e.passed === 'K'));
        D.disable();
        check('P9: off: the history and the ticker are dropped', D.history().length === 0 && D.ticker().length === 0);
        D.setAuto(true);
        check('P9: on again on the same server: nothing of the old history', LM._connectSeq === seq && D.history().length === 0 && D.ticker().length === 0);
        const nt = toasts.length;
        lb('K', 'L');
        check('P9: off and on again: the first board is a baseline only (no "passed" event against the old board)',
            D.ticker().length === 0 && D.history().length === 1 && D.history()[0].r.join() === 'K,L' && toasts.length === nt);
        lb('L', 'K');
        check('P9: off and on again: then a real change is an event', D.ticker().length === 1 && D.ticker()[0].nick === 'L' && D.history().length === 2);
        D.setAuto(false);
    }
    D.disable();
    check('runtime: turn off stops everything', D.enabled === false && !D.isAuto() && !lmListeners.leaderboard && D.camPoint(LM) === null && (listeners.pointermove || []).length === 0);
}

/* 11. the panel in a small fake DOM: every text from the packs, rebuilt on a language change */
{
    const mkEl = (tag: string): FakeEl => {
        const e: FakeEl = {
            tagName: String(tag).toUpperCase(), style: { setProperty() { } }, children: [], attrs: {}, className: '', _t: '', title: '', dir: '',
            value: '', placeholder: '', type: '', id: '', parentNode: null, offsetHeight: 200, offsetWidth: 300,
            get textContent(): string { return e._t + e.children.map((c) => c.textContent).join(''); },
            set textContent(v: string) { e._t = String(v); e.children = []; },
            get firstChild(): FakeEl | null { return e.children[0] || null; },
            classList: {
                add(...cs: string[]) { cs.forEach((c) => e.classList.toggle(c, true)); },
                toggle(c: string, on: boolean) { const l = e.className.split(' ').filter(Boolean).filter((x) => x !== c); if (on) l.push(c); e.className = l.join(' '); },
                contains(c: string) { return e.className.split(' ').indexOf(c) >= 0; }
            },
            appendChild(c: FakeEl) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = e; e.children.push(c); return c; },
            removeChild(c: FakeEl) { e.children = e.children.filter((x) => x !== c); c.parentNode = null; return c; },
            addEventListener(t: string, f: (ev: { target: { closest: () => FakeEl | null }; preventDefault(): void }) => void) { (e._h = e._h || {})[t] = f; },
            setAttribute(k: string, v: string) { e.attrs[k] = String(v); },
            getAttribute(k: string) { return k in e.attrs ? e.attrs[k] : null; },
            contains(x: FakeEl | null) { for (; x; x = x.parentNode) if (x === e) return true; return false; },
            getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
            querySelectorAll(sel: string) {
                const out: FakeEl[] = [];
                const walk = (n: FakeEl) => n.children.forEach((c) => {
                    if (c.children) {
                        if (sel[0] === '.' ? (' ' + c.className + ' ').indexOf(' ' + sel.slice(1) + ' ') >= 0 : c.tagName === sel.toUpperCase()) out.push(c);
                        walk(c);
                    }
                });
                walk(e);
                return out;
            }
        };
        if (e.tagName === 'CANVAS') e.getContext = () => null;
        return e;
    };
    const body = mkEl('body'), head = mkEl('head');
    const doc = {
        body, head, addEventListener() { }, removeEventListener() { },
        createElement: mkEl, createTextNode: (t: string) => ({ textContent: String(t) }),
        getElementById: (id: string) => [head, body].map((r) => [r].concat(r.querySelectorAll('div'), r.querySelectorAll('style'))).flat().find((n) => n.id === id) || null,
        querySelectorAll: () => []
    };
    let clock = 0;
    const rafs: Array<() => void> = [];
    const ctx = {
        Date, Math, Number, JSON, String, Array, Object, console, document: doc, localStorage: makeStorage(),
        performance: { now: () => clock }, requestAnimationFrame: (f: () => void) => { rafs.push(f); return rafs.length; }, setTimeout: () => 0,
        addEventListener() { }, removeEventListener() { }, getComputedStyle: () => ({}), innerWidth: 915, innerHeight: 412
    } as unknown as DirectorVmContext;
    ctx.window = ctx;
    vm.createContext(ctx);
    i18n(ctx);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/_namespace.js')), ctx);
    vm.runInContext(_lmReadSource(_lmResolvePath('ogario/modules/utils/html-escape.js')), ctx);
    vm.runInContext(src, ctx);
    const D = ctx.LMDirector;
    D.open();
    const panel = (): FakeEl | undefined => body.children.find((c) => c.id === 'lm-dir-panel');
    const find = (root: FakeEl, pred: (c: FakeEl) => boolean): FakeEl | null => {
        let r: FakeEl | null = null;
        const w = (n: FakeEl) => (n.children || []).forEach((c) => { if (!r && pred(c)) r = c; if (!r) w(c); });
        w(root);
        return r;
    };
    const all = (root: FakeEl, pred: (c: FakeEl) => boolean, out?: FakeEl[]): FakeEl[] => {
        const res = out || [];
        (root.children || []).forEach((c) => { if (pred(c)) res.push(c); all(c, pred, res); });
        return res;
    };
    const p1 = panel();
    const titleOf = (p: FakeEl): string => find(p, (n) => n.className === 'lmd-title')!.textContent;
    const tabs = (p: FakeEl): string => all(p, (n) => n.tagName === 'BUTTON' && !!n.attrs['data-tab']).map((b) => b.textContent).join('|');
    check('panel: title, tabs and buttons from the packs', p1 && titleOf(p1).indexOf(T('title')) >= 0 &&
        tabs(p1) === [T('tCamera'), T('tWatch'), T('tMarks'), T('tBroadcast'), T('tHistory')].join('|') &&
        find(p1, (n) => n.attrs['data-act'] === 'auto')!.textContent === T('auto') + ': ' + T('offShort') && p1.dir === 'ltr');
    check('panel: easing names from the packs', all(p1!, (n) => n.tagName === 'OPTION').map((o) => o.textContent).join('|') === ['easeLinear', 'easeSmooth', 'easeCubic', 'easeSine', 'easeExpo'].map((k) => T(k)).join('|'));
    const nick = find(p1!, (n) => n.tagName === 'INPUT' && n.placeholder === T('nickPh'))!;
    nick.value = 'typed';
    ctx.LMi18n.setLang('el');
    const p2 = panel();
    check('language change: the panel is built again in Greek, still open, typed text kept', p2 && p2 !== p1 && !p1!.parentNode && D.isOpen() &&
        titleOf(p2).indexOf(T('title', null, 'el')) >= 0 && tabs(p2).indexOf(T('tBroadcast', null, 'el')) >= 0 &&
        find(p2, (n) => n.tagName === 'INPUT' && n.placeholder === T('nickPh', null, 'el'))!.value === 'typed' && body.children.filter((c) => c.id === 'lm-dir-panel').length === 1);
    ctx.LMi18n.setLang('ar');
    check('Arabic: right-to-left panel, the chart canvas stays left-to-right', panel()!.dir === 'rtl' && find(panel()!, (n) => n.tagName === 'CANVAS')!.dir === 'ltr');
    D.close();
    ctx.LMi18n.setLang('en');
    check('closed panel: a language change keeps it closed', !D.isOpen() && !panel());
    D.open();
    check('opened again: English', titleOf(panel()!).indexOf(T('title')) >= 0 && panel()!.dir === 'ltr');
    const sent: number[] = [];
    ctx.legendmod = {
        play: false, isLegendWorld: true, isSpectateEnabled: true, isFreeSpectate: false, _isWorldSpectating: true,
        sendSpectate() { sent.push(1); this.isSpectateEnabled = true; this.isFreeSpectate = false; this._isWorldSpectating = false; },
        sendFreeSpectate() { sent.push(18); this.isFreeSpectate = this._isWorldSpectating ? false : !this.isFreeSpectate; this._isWorldSpectating = false; }
    };
    const fb = find(panel()!, (n) => n.attrs['data-act'] === 'freespec');
    if (fb) panel()!._h!.click({ target: { closest: () => fb }, preventDefault() { } });
    check('free spectate button from World Spectate: Spectate, then free spectate', fb && sent.join(',') === '1,18' && ctx.legendmod.isFreeSpectate && !ctx.legendmod._isWorldSpectating);

    /* FM-R05 / FM-R03 */
    {
        const main = _lmReadSource('ogario/ogario.v4.js');
        const a = main.indexOf('/* Which leaderboard row is an opcode-69 ghost'), b = main.indexOf('/* A ghost is hidden by live cells only', a);
        vm.runInContext(main.slice(a, b), ctx);
        const rows0: LbRow[] = [{ nick: 'Alpha', id: 0 }, { nick: 'Beta', id: 0 }];
        const lm: DirectorLm & Record<string, unknown> = ctx.legendmod = {
            play: false, isFreeSpectate: true, isSpectateEnabled: true, playerCellsMulti: [], cells: [], viewX: 0, viewY: 0, zoomValue: 1,
            leaderboard: rows0, ghostCells: [{ x: 0, y: 0, rawX: 0, mass: 5000 }, { x: 9, y: 9, rawX: 9, mass: 3000 }],
            _lmGhostRows: rows0, _lmGhostRowsNext: null, _lmGhostRowsBad: false, _lmGhostRowsSeq: 0, _connectSeq: 0
        };
        D.setAuto(true); D.setAuto(false);
        const tick = (): void => { clock += 600; const q = rafs.splice(0); q.forEach((f) => f()); };
        const tb = find(panel()!, (n) => n.attrs['data-act'] === 'tab' && n.attrs['data-tab'] === 'watch');
        if (tb) panel()!._h!.click({ target: { closest: () => tb }, preventDefault() { } });
        const lbLis = (): FakeEl[] => all(panel()!, (n) => n.tagName === 'LI' && !!n.children[0] && /^\d+\. /.test(n.children[0].textContent));
        const masses = (): string => lbLis().map((li) => { const m = li.children.find((c) => c.className === 'lmd-m'); return m ? m.textContent : ''; }).join('|');
        tick();
        check('director lb: each row the mass of its player\'s ghost', tb && masses() === '5000|3000');
        lm.ghostCells![0].mass = 8000; tick();
        check('director lb: a mass that grew is shown (it kept 5000)', masses() === '8000|3000');
        const before = lbLis();
        lm.ghostCells![0].mass = 8000.3; tick();
        check('director lb: a mass change that leaves the text alone does not rebuild the list', masses() === '8000|3000' && lbLis().every((li, i) => li === before[i]));
        lm._lmGhostRowsBad = true; tick();
        check('director lb: the ghosts no longer known (same names): their masses go away', masses() === '|');
        lm._lmGhostRowsBad = false; tick();
        lm.leaderboard = [{ nick: 'Alpha', id: 5 }, { nick: 'Beta', id: 9 }]; lm._lmGhostRows = null;
        lm.ghostCells = [{ x: 1, y: 1, name: 'Beta', cid: 9, mass: 3300 }, { x: 2, y: 2, name: 'Alpha', cid: 5, mass: 5200 }];
        tick();
        check('director lb: Senpa records out of board order: each row its client\'s mass (they were blank)', masses() === '5200|3300');
        lm.ghostCells = lm.ghostCells.slice().reverse(); tick();
        lm.ghostCells = lm.ghostCells.slice().reverse(); lm.ghostCells[0].mass = 3400; tick();
        check('director lb: the list reordered: each row still its client mass', masses() === '5200|3400');
        lm.ghostCells[0].cid = 5; tick();
        check('director lb: two records of one client: that row shows no mass', masses() === '|');

        {
            const a2 = main.indexOf('/* Ghost cells (drawGhostCells): an agar.io ghost list older'), b2 = main.indexOf('/* Which leaderboard row is an opcode-69 ghost', a2);
            check('ghost list expiry found in mb-ghosts.js', a2 > 0 && b2 > a2);
            vm.runInContext(main.slice(a2, b2), ctx);
            const adds = (): string => lbLis().map((li) => li.children.some((c) => c.attrs && c.attrs['data-act'] === 'lbadd') ? '+' : '-').join('');
            const same = (prev: FakeEl[]): boolean => { const now = lbLis(); return now.length === prev.length && now.every((li, i) => li === prev[i]); };
            const A: LbRow = { nick: 'Alpha', id: 0 }, B: LbRow = { nick: 'Beta', id: 0 };
            lm.leaderboard = lm._lmGhostRows = [A, B]; lm._lmGhostRowsNext = null;
            lm.ghostCells = [{ x: 0, y: 0, rawX: 0, mass: 0 }, { x: 9, y: 9, rawX: 9, mass: 3000 }];
            tick();
            check('director lb: a ghost of mass 0 shows 0 (it showed nothing)', masses() === '0|3000', masses());
            let prev = lbLis(); tick();
            check('director lb: nothing changed: the list is not rebuilt', same(prev));
            lm.ghostCells[0].mass = 0.2; tick();
            check('director lb: a mass change that leaves 0 shown does not rebuild', masses() === '0|3000' && same(prev));
            lm.ghostCells[0].mass = 1200; tick();
            check('director lb: the mass text changes: rebuilt', masses() === '1200|3000' && !same(prev));
            prev = lbLis(); lm.ghostCells[0].x = NaN; tick();
            check('director lb: the row\'s ghost without a place: no mass, rebuilt', masses() === '|3000' && !same(prev));
            lm.ghostCells[0].x = 0; tick();
            lm.ghostCellsTime = Date.now() - 1000; tick();
            check('director lb: a list 1 s old still shows its masses', masses() === '1200|3000');
            prev = lbLis(); lm.ghostCellsTime = Date.now() - 5000; tick();
            check('director lb: an expired list shows no masses (rebuilt)', masses() === '|' && !same(prev));
            lm.ghostCellsTime = 0; tick();
            check('director lb: a list without a time never expires', masses() === '1200|3000');
            lm._lmGhostRowsNext = [{ nick: 'Alpha', id: 0 }, { nick: 'Beta', id: 0 }];
            lm.leaderboard = [{ nick: 'Beta', id: 0 }, { nick: 'Alpha', id: 0 }];
            tick();
            check('director lb: LB-R09 the board moved after the list: each row its own ghost\'s mass (not its rank\'s)', masses() === '3000|1200', masses());
            lm.leaderboard = [{ nick: 'Alpha', id: 5 }, { nick: 'Beta', id: 9 }]; lm._lmGhostRows = lm._lmGhostRowsNext = null;
            lm.ghostCells = [{ x: 1, y: 1, name: 'Alpha', cid: 5, mass: 5200 }, { x: 2, y: 2, name: 'Beta', cid: 9, mass: 3300 }];
            tick();
            check('director lb: Senpa each row its client', masses() === '5200|3300');
            prev = lbLis(); lm.ghostCells[1].cid = null; tick();
            check('director lb: Senpa maybe one (-2): that row shows no mass, rebuilt', masses() === '5200|' && !same(prev), masses());
            lm.ghostCells[0].mass = NaN; tick();
            prev = lbLis(); tick();
            check('director lb: a resolved ghost of no known mass: no text, not rebuilt again', masses() === '|' && same(prev));
            lm.ghostCells[0].cid = null; tick();
            check('director lb: the same row now maybe one (status changed, same text): rebuilt', masses() === '|' && !same(prev));
            lm.ghostCells[0].cid = 5; lm.ghostCells[0].mass = 5200; tick();
            check('director lb: + on every unwatched row', adds() === '++');
            prev = lbLis(); D.addWatch('Beta'); tick();
            check('director lb: a watched row has no +, rebuilt', adds() === '+-' && !same(prev));
            D.removeWatch('Beta'); tick();
            check('director lb: unwatched again: its + is back', adds() === '++');
            {
                const step = (n: number, ms: number): void => { for (let i = 0; i < n; i++) { clock += ms; rafs.splice(0).forEach((f) => f()); D.camPoint(lm); } };
                const near = (p: { x: number; y: number } | null, x: number): boolean => !!p && Math.abs(p.x - x) < 2;
                const bcText = (): string => { const e = body.children.find((c) => c.id === 'lm-dir-bc'); return e && e.style.display !== 'none' ? e.textContent : ''; };
                lm.leaderboard = lm._lmGhostRows = [A, B]; lm._lmGhostRowsNext = null; lm.cells = [];
                lm.ghostCells = [{ x: 7000, y: 0, rawX: 7000, mass: 5000 }, { x: -7000, y: 0, rawX: -7000, mass: 3000 }];
                lm.ghostCellsTime = Date.now() - 1000;
                D.setAuto(true); D.setBroadcast(true);
                step(200, 16);
                check('director: a list 1 s old: the auto camera goes to the #1\'s ghost, followed() names him, the broadcast shows his mass',
                    near(D.camPoint(lm), 7000) && D.followed() === 'Alpha' && bcText().indexOf('5000') >= 0, bcText());
                lm.ghostCellsTime = Date.now() - 4000; step(20, 16);
                check('director: a list 4 s old (expired): the auto camera leaves the #1\'s ghost', D.camPoint(lm) === null);
                check('director: expired list: followed() does not name the #1 from his stale ghost', D.followed() !== 'Alpha');
                check('director: expired list: the broadcast shows no stale mass', bcText().indexOf('5000') < 0, bcText());
                D.setAuto(false);
                lm.ghostCellsTime = Date.now() - 1000;
                D.addWatch('Alpha'); D.watchNext();
                step(150, 16);
                check('watch: a list 1 s old: the watched player out of view goes to his ghost (ghostOf), his mass on the broadcast',
                    near(D.camPoint(lm), 7000) && D.followed() === 'Alpha' && bcText().indexOf('5000') >= 0, bcText());
                lm.ghostCellsTime = Date.now() - 4000; lm.ghostCells[0].x = lm.ghostCells[0].rawX = 3000; step(60, 16);
                check('watch: expired list: his ghost is not taken (the camera keeps its last spot)', near(D.camPoint(lm), 7000));
                check('watch: expired list: the broadcast names him without the stale mass', bcText().indexOf('Alpha') >= 0 && bcText().indexOf('5000') < 0, bcText());
                step(1, 4500);
                check('watch: expired list: after the hold the camera is left alone', D.camPoint(lm) === null);
                lm.ghostCellsTime = Date.now() - 1000; step(150, 16);
                check('watch: the list 1 s old again: his ghost is followed again', near(D.camPoint(lm), 3000));
                D.removeWatch('Alpha'); D.setBroadcast(false); lm.ghostCellsTime = 0;
            }
            /* EC-04 */
            {
                const step = (n: number, ms: number): void => { for (let i = 0; i < n; i++) { clock += ms; rafs.splice(0).forEach((f) => f()); D.camPoint(lm); } };
                const near = (p: { x: number; y: number } | null, x: number): boolean => !!p && Math.abs(p.x - x) < 2;
                const bcText = (): string => { const e = body.children.find((c) => c.id === 'lm-dir-bc'); return e && e.style.display !== 'none' ? e.textContent : ''; };
                const wRow = (): string => { const li = all(panel()!, (n) => n.tagName === 'LI' && !!n.children[0] && n.children[0].textContent === 'olleh')[0]; return li ? li.textContent : ''; };
                const R = '‮olleh', R2 = '⁦olleh⁩';
                lm.leaderboard = lm._lmGhostRows = [{ nick: 'Alpha', id: 0 }, { nick: R, id: 0 }]; lm._lmGhostRowsNext = null; lm.ghostCellsTime = 0;
                lm.ghostCells = [{ x: 7000, y: 0, rawX: 7000, mass: 5000 }, { x: -6000, y: 0, rawX: -6000, mass: 4200 }];
                lm.cells = [cell(R, '#f00', 2500, 0, sizeOf(1500))];
                D.setAuto(false); D.setBroadcast(true);
                check('EC-04 watch: the reversed nick is kept cleaned', D.addWatch(R) && D.watchlist().join() === 'olleh');
                tick();
                check('EC-04 watch tab: his leaderboard row counts as watched (no +)', adds() === '+-', adds());
                check('EC-04 watch tab: in view, with his rank', wRow().indexOf(T('inView')) >= 0 && wRow().indexOf('#2') >= 0, wRow());
                D.watchNext(); step(150, 16);
                check('EC-04 camera: goes to his cells', near(D.camPoint(lm), 2500) && D.followed() === 'olleh');
                check('EC-04 broadcast: his mass and rank (name as watched)', bcText().indexOf('olleh') >= 0 && bcText().indexOf('1500') >= 0 && bcText().indexOf('#2') >= 0, bcText());
                lm.cells = []; step(150, 16);
                check('EC-04 camera: out of view, his ghost (its name has the controls)', near(D.camPoint(lm), -6000));
                check('EC-04 broadcast: the ghost mass and his rank', bcText().indexOf('4200') >= 0 && bcText().indexOf('#2') >= 0, bcText());
                lm.cells = [cell(R, '#f00', 2500, 0, sizeOf(1500)), cell(R2, '#0f0', -2500, 0, sizeOf(3000))];
                D.watchNext(); step(150, 16);
                check('EC-04 two spellings in view: the biggest group of the watched name', near(D.camPoint(lm), -2500) && bcText().indexOf('3000') >= 0, bcText());
                lm.cells = []; lm.leaderboard = lm._lmGhostRows = [{ nick: R2, id: 0 }, { nick: R, id: 0 }];
                step(30, 16);
                check('EC-04 two spellings on the ghosts: neither ghost is taken, no ghost mass', !near(D.camPoint(lm), 7000) && bcText().indexOf('5000') < 0 && bcText().indexOf('4200') < 0, bcText());
                lm.leaderboard = lm._lmGhostRows = [{ nick: 'Alpha', id: 0 }, { nick: 'olleh ', id: 0 }];
                lm.cells = [cell('Olleh', '#f00', 2500, 0, sizeOf(1500))];
                D.watchNext(); step(30, 16); step(1, 4500);
                check('EC-04 plain nicks: other nicks (case, a space) are not the watched one', D.camPoint(lm) === null && bcText().indexOf('#') < 0 && bcText().indexOf('1500') < 0, bcText());
                D.removeWatch('olleh'); D.setBroadcast(false); lm.cells = [];
            }
            /* turned off and on again on the same server */
            {
                const bcText = (): string => { const e = body.children.find((c) => c.id === 'lm-dir-bc'); return e && e.style.display !== 'none' ? e.textContent : ''; };
                const lb = (...n: string[]) => D._onLeaderboard({ entries: n.map((nick) => ({ nick })) });
                const passed = T('passed', ['Beta', 'Alpha']);
                const rowsWith = (s: string): number => all(panel()!, (n) => n.tagName === 'LI' && n.textContent.indexOf(s) >= 0).length;
                const ht = find(panel()!, (n) => n.attrs['data-act'] === 'tab' && n.attrs['data-tab'] === 'history');
                if (ht) panel()!._h!.click({ target: { closest: () => ht }, preventDefault() { } });
                D.setBroadcast(true);
                lb('Alpha', 'Beta'); lb('Beta', 'Alpha'); tick();
                check('history tab and broadcast: the "passed" event shown', ht && rowsWith(passed) === 1 && bcText().indexOf(passed) >= 0, bcText());
                D.disable();
                check('off: the history and the ticker are dropped', D.history().length === 0 && D.ticker().length === 0 && bcText() === '');
                let threw: unknown = null;
                try { D.setBroadcast(true); tick(); tick(); } catch (e) { threw = e; }
                check('on again on the same server: no stale "passed" row or broadcast line, empty state drawn',
                    !threw && lm._connectSeq === 0 && rowsWith(passed) === 0 && rowsWith(T('none')) >= 1 && bcText().indexOf(passed) < 0, bcText());
                lb('Alpha', 'Beta'); tick();
                check('on again: the first board is a baseline (no "passed" event against the old board)', D.history().length === 1 && D.ticker().length === 0 && rowsWith(passed) === 0);
                D.setBroadcast(false);
            }
        }
        D.disable();
    }
}

/* the director's mass texts */
{
    const v4 = _lmReadSource('ogario/ogario.v4.js').replace(/\r\n/g, '\n');
    const hh = _lmReadSource(_lmResolvePath('ogario/modules/' + 'hudhelpers.js')).replace(/\r\n/g, '\n');
    const cut = (s: string, h: string): string | null => {
        const i = s.indexOf(h); if (i < 0) return null;
        let d = 0; for (let k = s.indexOf('{', i); k < s.length; k++) { if (s[k] === '{') d++; else if (s[k] === '}' && !--d) return s.slice(i, k + 1); }
        return null;
    };
    const sm = cut(src.replace(/\r\n/g, '\n'), '    function shortMass(m) {'), smf = cut(v4, '        shortMassFormat(value) {'), fm = cut(hh, '    function formatMass(mass, mode, shortMass) {');
    if (!sm || !smf || !fm) check('mass format code found', false);
    else {
        const c = { Math, String, Map, Number, defaultmapsettings: { massFormat: 1 } } as unknown as {
            window: unknown; W: unknown; defaultmapsettings: { massFormat: number };
        };
        c.window = c; c.W = c;
        vm.createContext(c);
        vm.runInContext('var _massTxt = [new Map(), new Map(), new Map(), new Map()];\n' + fm + '\nwindow.LMHudHelpers = { formatMass: formatMass };\nvar LMHudHelpers = window.LMHudHelpers;\nwindow.application = {' + smf + '};\n' + sm, c);
        const at = (mf: number, m: number) => { c.defaultmapsettings.massFormat = mf; return vm.runInContext('shortMass(' + m + ')', c); };
        check('director mass: Exact shows 23456 (it showed 23.5k)', at(1, 23456.4) === '23456');
        check('director mass: 12.3k shows 2.5k from 1000 (it showed 2500)', at(2, 2500) === '2.5k');
        check('director mass: Auto as the HUD (9999, 23.5k, 1.2M)', at(3, 9999) === '9999' && at(3, 23456) === '23.5k' && at(3, 1234567) === '1.2M');
        check('director mass: below 1000 a whole number', at(2, 512.6) === '513');
    }
}
{
    const escSrc = _lmReadSource(_lmResolvePath('ogario/modules/utils/' + 'html-escape.js'));
    const toasts: Array<[string, number | undefined]> = [];
    const fn = src.slice(src.indexOf('    /** @param {unknown} msg */\n    function toast('), src.indexOf('    /* the HUD\'s own mass text'));
    const c = { Math, String, toastr: { info(m: string, _t: unknown, o?: { timeOut?: number }) { toasts.push([m, o && o.timeOut]); } } } as unknown as {
        W: { _runToast: (v: unknown) => void }; window: unknown; _runToast: (v: unknown) => void;
    };
    c.W = c as unknown as { _runToast: (v: unknown) => void }; c.window = c;
    vm.createContext(c);
    vm.runInContext(escSrc + '\n' + fn + '\nW._runToast = toast;', c);
    c._runToast('<a>&"');
    c._runToast(null);
    check('director toast: delegates to canonical escapeBasic (& < > only, null keeps "null")',
        toasts.length === 2 && toasts[0][0] === '&lt;a&gt;&amp;"' && toasts[0][1] === 1800 && toasts[1][0] === 'null');
}

console.log(fail ? fail + ' FAILED' : 'all passed');
process.exit(fail ? 1 : 0);
