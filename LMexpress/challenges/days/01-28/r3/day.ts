/* Monthly category 01-28, revision 3: The Perfect Game (#223 per-slot reachability, decisions R28 and R28-2). A
 * grouped day (API 3) of the Daily Trophy SDK: rules only, no DOM, network, storage, timer or wall clock. Tests:
 * days/01-28/r3/tests.js. Revisions 1 and 2 (days/01-28/r1, r2) are kept unchanged; their awards count for
 * revision 3 (same award keys), and a revision 2 checkpoint is migrated as it is (thresholds and keys unchanged).
 *
 * Revision 3 (R28-2): only the update right after the settled boundary (no message between them: its seq is the
 * previous accepted update's seq + 2) continues the clean run and the clean life. Revision 2 kept the settled
 * state across a further break with no update accepted, so an incomplete update right after the boundary (which
 * may have held a loss) was bridged by the next update when that came within 2 s; such an update now ends them,
 * as any other break.
 *
 * Clean means no hostile and no unknown loss: no combat record of kind loss or unknown-loss. A clean run
 * is a stretch of adjacent committed updates (at most 2 s apart) of one life without such a record; a loss
 * ends it and the next update starts a new one. A clean life is a life observed from its confirmed spawn
 * at 300 mass or less without a break and without a loss. Every clean claim is only a candidate until
 * combat.accounting settles its segment complete (every loss of the segment delivered): the candidates of
 * a segment become progress at a complete combat-settled boundary and are dropped at any other break.
 * Revision 2: a stall that the accounting settled complete is no break. A stall loses no update (the
 * collector only saw an update arrive late), so the next update continues the clean run and the clean
 * life after it (the interval across the stall is never credited: world.interval is 0 after a gap); any
 * other break ends them as in revision 1. Revision 1 ended them at every stall; the collector's stall
 * limit is 250 ms at the official 40 ms update rate, so slot 5's clean life from a spawn to 25,000 mass
 * (and the long clean runs of slots 2-4) were out of reach on a real connection. A confirmed split capture: an enemy cell of 100 mass or more eaten, in a later update
 * within 2 s of a server-confirmed split of the earning life, by one of that split's new cells; one per
 * split. A natural recombination to one: an update with exactly one cell after an adjacent update with
 * several, no new incarnation, no loss, and every vanished cell merged into one of the previous cells.
 * Ranks are fresh leaderboard ranks of at least ten listed rows. Durable progress: five counters. */
(function () {
'use strict';
type Key = 'start' | 'flawless' | 'control' | 'unblemished' | 'legend';
type Progress = Record<Key, number>;
interface Prev { readonly seq: number; readonly at: number; readonly ids: ReadonlySet<string>; readonly first: boolean; readonly epoch: number }
interface Run { captures: number; splitCaps: number; merges: number; enemy: number; top3: boolean }
interface CleanLife { enemy: number; peak: number; splitCaps: number; firstMs: number }
interface Split { readonly at: number; readonly children: ReadonlySet<string>; used: boolean }
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['start', 'flawless', 'control', 'unblemished', 'legend'];
const target: Readonly<Progress> = { start: 1, flawless: 1, control: 1, unblemished: 1, legend: 1 };
const SPAWN_MASS = 300, START_MASS = 3000, CAPTURE_MASS = 100, STREAK = 25, CONTROL_SPLITS = 5, CONTROL_MERGES = 5;
const UNBLEMISHED_ENEMY = 20000, LEGEND_MASS = 25000, LEGEND_ENEMY = 30000, LEGEND_SPLITS = 10, LEGEND_FIRST_MS = 300000;
const SPLIT_WINDOW_MS = 2000, MAX_GAP_MS = 2000, SPLITS_MAX = 32;
const empty = (): Progress => ({ start: 0, flawless: 0, control: 0, unblemished: 0, legend: 0 });
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 28 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid January 28 checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > target[k]) throw Error('Invalid January 28 counter ' + k);
        p[k] = v;
    }
    return p;
}
const mask = (p: Progress): number => keys.reduce((m, k, i) => m | (p[k] >= target[k] ? 1 << i : 0), 0);
const validMass = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e9;
const newRun = (): Run => ({ captures: 0, splitCaps: 0, merges: 0, enemy: 0, top3: false });
class January28 {
    private p: Progress;
    private prev: Prev | null = null;
    private life = '';
    private run: Run = newRun();
    private clean: CleanLife | null = null;
    private splits: Split[] = [];
    /* candidates of the current accounting segment, credited only by a complete settlement */
    private pending: Progress = empty();
    /* frames accepted since the last complete settlement; resumed: the last break was a settled stall */
    private dirty = false;
    private resumed = false;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    private drop(): void { this.prev = null; this.run = newRun(); this.clean = null; this.splits = []; this.pending = empty(); this.resumed = false; }
    /* A break right after a complete settlement (a stall) continues; any other break drops. */
    resetContinuity(): void {
        if (this.dirty) this.drop(); else if (this.prev) this.resumed = true;
        this.dirty = false;
    }
    /* combat.accounting: the segment's losses were all delivered; its clean candidates are proven */
    settle(): number {
        for (const k of keys) this.p[k] = Math.min(target[k], this.p[k] + this.pending[k]);
        this.pending = empty(); this.dirty = false;
        return mask(this.p);
    }
    private claim(k: Key): void { this.pending[k] = 1; }
    acceptMask(f: TrophyDayFrame): number {
        const w = f.world, r = f.rank, combat = f.combat, si = f.splitInteractions;
        if (!w || !w.cells || w.births === undefined || w.intervalMs === undefined || !r || r.listed === undefined || r.outside === undefined || !combat || !si)
            throw Error('Missing January 28 evidence');
        if (!validMass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 || w.cells.length !== w.count ||
            !Number.isSafeInteger(w.births) || w.births < 0 || w.births > 16 || !Number.isFinite(w.intervalMs) || w.intervalMs < 0 || w.intervalMs > 60000 ||
            !Number.isSafeInteger(r.epoch) || r.epoch < 0 || !Number.isSafeInteger(r.listed) || r.listed < 0 || !Number.isSafeInteger(r.population) || r.population < 0 ||
            (r.rank !== null && (!Number.isSafeInteger(r.rank) || r.rank < 1)) || combat.length > 4096 || si.length > 256) throw Error('Invalid January 28 evidence');
        // Validate the whole frame before any state changes.
        const ids = new Set<string>(), victims = new Set<string>(), merged = new Map<string, string>();
        let unsafe = !A.validOwnership(f), loss = false, enemy = 0;
        const captures: TrophyCombatEat[] = [], born: Set<string>[] = [];
        for (const c of w.cells) {
            if (!A.identity(c.id) || ids.has(c.id) || !validMass(c.mass) || c.mass <= 0) throw Error('Invalid own cell');
            if (c.owner !== f.localLife) unsafe = true;
            ids.add(c.id);
        }
        for (const e of combat) {
            if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || victims.has(e.victim) || !validMass(e.mass) || e.mass <= 0)
                throw Error('Invalid January 28 combat');
            victims.add(e.victim);
            if (e.kind === 'enemy') {
                if (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner)) unsafe = true;
                else { enemy += e.mass; captures.push(e); }
            } else if (e.kind === 'merge') {
                if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife) unsafe = true;
                else merged.set(e.victim, e.eater);
            } else if (e.kind === 'loss' || e.kind === 'unknown-loss') loss = true;
            else throw Error('Unknown January 28 combat kind');
        }
        for (const s of si) {
            if (s.kind === 'split') {
                if (!A.identity(s.action) || !Array.isArray(s.children) || s.children.length === 0 || s.children.length > 16 ||
                    new Set(s.children).size !== s.children.length || s.children.some(c => !A.identity(c)) || !validMass(s.beforeMass) ||
                    !Number.isSafeInteger(s.beforeCount) || s.beforeCount < 1 || s.beforeCount > 16) throw Error('Invalid January 28 split');
                if (s.owner !== f.localLife) unsafe = true;
                else born.push(new Set(s.children));
            } else if (s.kind === 'loss' || s.kind === 'unknown-loss') loss = true;
            else if (s.kind !== 'capture' && s.kind !== 'virus') throw Error('Unknown January 28 split interaction');
        }
        if (r.fresh && r.rank !== null && r.owner !== f.localLife) unsafe = true;
        if (f.life !== this.life) {
            this.drop(); this.life = f.life;
            if (f.spawnConfirmed && w.count > 0 && w.mass <= SPAWN_MASS) this.clean = { enemy: 0, peak: 0, splitCaps: 0, firstMs: 0 };
        }
        this.dirty = true;
        if (unsafe) { this.drop(); return mask(this.p); }
        // R28-2: anything between the settled boundary and this update (an incomplete update) is no continuation
        if (this.resumed && !(this.prev && f.seq === this.prev.seq + 2)) this.drop();
        const old = this.prev, dt = old ? f.at - old.at : 0, resumed = this.resumed;
        this.resumed = false;
        const adjacent = !!old && dt >= 0 && (dt <= MAX_GAP_MS || resumed);
        if (old && !adjacent) this.drop();
        if (loss || w.count === 0) {
            // A loss ends the clean run and the clean life; earlier candidates of the segment stay.
            this.run = newRun(); this.clean = null; this.splits = [];
            this.prev = w.count === 0 ? null : { seq: f.seq, at: f.at, ids, first: false, epoch: r.epoch };
            return mask(this.p);
        }
        const C = this.clean, R = this.run;
        // Confirmed split captures: a split's new cell, in a later update within 2 s; one per split.
        this.splits = this.splits.filter(s => f.at - s.at <= SPLIT_WINDOW_MS);
        let splitCaps = 0;
        for (const e of captures) {
            if (e.mass < CAPTURE_MASS || !old || !old.ids.has(e.eater)) continue;
            const s = this.splits.find(x => !x.used && x.at < f.at && x.children.has(e.eater));
            if (s) { s.used = true; splitCaps++; }
        }
        for (const children of born) { if (this.splits.length >= SPLITS_MAX) this.splits.shift(); this.splits.push({ at: f.at, children, used: false }); }
        // A natural recombination to one cell.
        let toOne = false;
        if (adjacent && old && w.count === 1 && old.ids.size >= 2 && w.births === 0 && merged.size > 0) {
            toOne = true;
            for (const id of old.ids) if (!ids.has(id) && !(merged.has(id) && old.ids.has(merged.get(id)!))) { toOne = false; break; }
        }
        const rank = r.fresh && r.rank !== null && r.listed >= 10 && r.rank <= r.listed ? r.rank : 0;
        // Slot 2: 25 enemy cells of 100 mass or more in a row without a loss.
        R.captures += captures.filter(e => e.mass >= CAPTURE_MASS).length;
        if (R.captures >= STREAK) this.claim('flawless');
        // Slot 3: five confirmed split captures and five recombinations to one in one clean run.
        R.splitCaps += splitCaps; if (toOne) R.merges++;
        if (R.splitCaps >= CONTROL_SPLITS && R.merges >= CONTROL_MERGES) this.claim('control');
        // Slot 4: 20,000 enemy mass and a fresh Top 3 rank in one clean run.
        R.enemy += enemy; if (rank >= 1 && rank <= 3) R.top3 = true;
        if (R.enemy >= UNBLEMISHED_ENEMY && R.top3) this.claim('unblemished');
        // Slots 1 and 5: a clean life from a confirmed spawn.
        if (C) {
            C.enemy += enemy; C.peak = Math.max(C.peak, w.mass); C.splitCaps += splitCaps;
            if (adjacent && old && old.first && rank === 1 && old.epoch === r.epoch && w.intervalMs > 0 && w.intervalMs <= dt) C.firstMs += w.intervalMs;
            if (w.mass >= START_MASS) this.claim('start');
            if (C.peak >= LEGEND_MASS && C.enemy >= LEGEND_ENEMY && C.splitCaps >= LEGEND_SPLITS && C.firstMs >= LEGEND_FIRST_MS) this.claim('legend');
        }
        this.prev = { seq: f.seq, at: f.at, ids, first: rank === 1, epoch: r.epoch };
        return mask(this.p);
    }
}
const capabilities = ['combat.accounting', 'combat.eats', 'interference', 'lifecycle', 'merge.natural', 'ownership', 'rank.fresh',
    'source.agario.live', 'split.confirmed', 'world.cells', 'world.interval'];
const labels: readonly string[] = ['Clean starts to 3,000 mass', 'Flawless 25-capture streaks', 'Perfect control runs',
    'Unblemished Top 3 runs', 'Perfect legend lives'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-28', revision: 3, schema: 1, capabilities, revisions: { 'rank.fresh': 2 },
    // R28-2: revision 2 progress means the same here (thresholds and keys unchanged): it carries over (SDK 1.11.1)
    migrate: c => c.revision === 2 ? restore(c.data) : undefined,
    create: initial => new January28(initial), restore, project: f => f,
    settle: m => (m as January28).settle(),
    objectives: (p, slot) => {
        const k = keys[slot - 1]!, current = p[k], goal = target[k];
        return [{ id: k, label: labels[slot - 1]!, current, target: goal, done: current >= goal, unit: 'count' }];
    }
}));
})();
