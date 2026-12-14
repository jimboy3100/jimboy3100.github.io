/* Day 31, revision 4 (#238 DC-C05). Revision 3 is kept as released, superseded. Revision 4 shows the attempt
 * running now after each unfinished trial's durable rows (contract 1.12.0 `attempt`), read from the machine's
 * in-memory state:
 * - slot 1: the mass now (of 10,000) and the enemy mass (of 5,000) of the running life, only while it is a life
 *   from a confirmed spawn at 300 or less (else 0). The mass now is the one in-memory field revision 4 adds
 *   (massNow, written by acceptMask, read by no rule, cleared where an attempt ends);
 * - slot 3: the enemy mass of the running life (of 50,000) and its climb (1: confirmed outside the board, 2: then
 *   first place);
 * - slot 4: the credited seconds of the running first-place hold (of 300) and the peak mass of the life (of
 *   25,000), 0 for a life that already counted;
 * - slot 5: only while the life is uninterrupted: its credited seconds in first place (of 600), its enemy mass (of
 *   100,000) and its confirmed split captures (of 20). Its peak mass, the 16-to-1 cycle, the 5:1 ratio and a
 *   claim waiting for its complete settlement get no row (three rows at most).
 * Slot 2 gets no attempt row: its durable rows are the day's running totals. Every row restarts where the rules
 * restart its attempt (a new life; for the hold and the uninterrupted life a break that is not a settled stall).
 * Display only: never stored, never a completed stage. Rules, thresholds, keys and schema 1 are unchanged; a
 * revision 3 checkpoint is migrated as it is, as is a revision 2 one (a revision 1 checkpoint still starts fresh). */
/* Monthly category 01-31, revision 3: The Legend of Legends (#223 per-slot reachability, decisions R31 and
 * R31-2), the calendar's capstone. A grouped day (API 3) of the Daily Trophy SDK: rules only, no DOM, network,
 * storage, timer or wall clock. Tests: days/01-31/r3/tests.js. The category runs only on UTC day 31 of the
 * months that have one; it needs no badge of another day. Revisions 1 and 2 (days/01-31/r1, r2) are kept
 * unchanged; their awards count for revision 3 (same award keys), and a revision 2 checkpoint is migrated as
 * it is (thresholds and keys unchanged).
 *
 * Revision 3 (R31-2): only the update right after the settled boundary (no message between them: its seq is the
 * previous accepted update's seq + 2) continues the running sequences, the hold and the uninterrupted life.
 * Revision 2 kept the settled state across a further break with no update accepted, so an incomplete update
 * right after the boundary was bridged by the next update when that came within 2 s; such an update now ends
 * them, as any other break.
 *
 * Life totals belong to the earning life's token (a gap loses observations, never adds any); an
 * uninterrupted life is one observed from its confirmed spawn in which every break was a stall that
 * combat.accounting settled complete. A stall loses no update (the collector only saw an update arrive
 * late), so after a complete settlement the next update continues the previous one: running sequences,
 * the hold of first place and the uninterrupted life go on, and the interval across the stall is never
 * credited (world.interval is 0 after a gap); until the new stream's first board the rank is unknown, which
 * ends no hold. Any other break (an incomplete settlement, a fault, an
 * incomplete or unattributable frame) ends them as in revision 1. Revision 1 ended them at every break;
 * the collector's stall limit is 250 ms at the official 40 ms update rate, so a five-minute hold (slot 4)
 * and an hour-long uninterrupted life (slot 5) were out of reach on a real connection. A confirmed split
 * capture: an enemy cell of 100 mass or more eaten, in a later update within 2 s of a server-confirmed
 * split of the earning life, by one of that split's new cells; one per split. A natural recombination to
 * one: an update with exactly one cell after an adjacent update with several, no new incarnation, no loss,
 * and every vanished cell merged into one of the previous cells. A 16-to-1 cycle starts where 16 cells are
 * seen arriving (adjacent updates) and holds while every update is a pure natural merge of that exact set
 * (no birth, no new incarnation, no loss, every vanished cell merged into the set) until one cell is left.
 * A climb: confirmed outside the listed rows (rank.fresh revision 2), then a fresh first place, in one life.
 * Ranks are fresh leaderboard ranks of at least ten listed rows; first-place time is credited between two
 * adjacent updates of one rank epoch. Combat efficiency (slot 5) needs combat.accounting: the capstone life
 * is a candidate when every condition holds, and becomes progress when its segment settles complete. */
(function () {
'use strict';
type Key = 'challenger' | 'splitCaps' | 'recombos' | 'enemy' | 'conqueror' | 'supreme' | 'immortal';
type Progress = Record<Key, number>;
interface Prev { readonly seq: number; readonly at: number; readonly ids: ReadonlySet<string>; readonly first: boolean; readonly epoch: number }
interface Life {
    readonly id: string; readonly small: boolean; whole: boolean; enemy: number; lost: number; peak: number; splitCaps: number;
    firstMs: number; holdMs: number; outside: boolean; climbed: boolean; merged16: boolean;
    challenger: boolean; supreme: boolean
}
interface Split { readonly at: number; readonly children: ReadonlySet<string>; used: boolean }
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['challenger', 'splitCaps', 'recombos', 'enemy', 'conqueror', 'supreme', 'immortal'];
const caps: Readonly<Progress> = { challenger: 1, splitCaps: 20, recombos: 10, enemy: 30000, conqueror: 1, supreme: 2, immortal: 1 };
const SPAWN_MASS = 300, CHALLENGER_MASS = 10000, CHALLENGER_ENEMY = 5000, CAPTURE_MASS = 100, CONQUEROR_ENEMY = 50000;
const SUPREME_MASS = 25000, SUPREME_HOLD_MS = 300000, IMMORTAL_ENEMY = 100000, IMMORTAL_MASS = 30000, IMMORTAL_SPLITS = 20;
const IMMORTAL_FIRST_MS = 600000, EFFICIENCY = 5, SPLIT_WINDOW_MS = 2000, MAX_GAP_MS = 2000, SPLITS_MAX = 32;
const empty = (): Progress => ({ challenger: 0, splitCaps: 0, recombos: 0, enemy: 0, conqueror: 0, supreme: 0, immortal: 0 });
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 31 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid January 31 checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > caps[k]) throw Error('Invalid January 31 counter ' + k);
        p[k] = v;
    }
    return p;
}
type Row = readonly [string, string, Key, number, string];
const slots: readonly (readonly Row[])[] = [
    [['challenger', 'Challenger lives', 'challenger', 1, 'count']],
    [['split-captures', 'Confirmed split captures', 'splitCaps', 20, 'count'], ['recombinations', 'Natural recombinations to one cell', 'recombos', 10, 'count'],
        ['enemy-mass', 'Enemy mass', 'enemy', 30000, 'mass']],
    [['conqueror', 'Conqueror lives', 'conqueror', 1, 'count']],
    [['supreme', 'Supreme lives', 'supreme', 2, 'count']],
    [['immortal', 'Immortal legend lives', 'immortal', 1, 'count']]];
const mask = (p: Progress): number => slots.reduce((m, rows, i) => m | (rows.every(x => p[x[2]] >= x[3]) ? 1 << i : 0), 0);
const validMass = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e9;
class January31 {
    private p: Progress;
    private prev: Prev | null = null;
    private life: Life | null = null;
    private splits: Split[] = [];
    private cycle: ReadonlySet<string> | null = null;
    private candidate = false;
    /* frames accepted since the last complete settlement; resumed: the last break was a settled stall */
    private dirty = false;
    private resumed = false;
    /* after a settled stall the rank is unknown until the new stream's first board (rank.fresh is bound to
     * the stream): that wait ends no hold; it is never credited, and a fresh rank other than first ends it */
    private blind = false;
    /* r4 (DC-C05, display only): the committed mass of the latest attributable update; read by no rule */
    private massNow = 0;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    /* A break ends running sequences and the uninterrupted observation of the life (and its candidate). */
    private drop(): void {
        this.prev = null; this.splits = []; this.cycle = null; this.candidate = false; this.resumed = false; this.blind = false; this.massNow = 0;
        if (this.life) { this.life.whole = false; this.life.holdMs = 0; }
    }
    /* A break right after a complete settlement (a stall) continues; any other break drops. */
    resetContinuity(): void {
        if (this.dirty) this.drop(); else if (this.prev) { this.resumed = true; this.blind = true; }
        this.dirty = false;
    }
    settle(): number {
        if (this.candidate) this.p.immortal = 1;
        this.candidate = false; this.dirty = false;
        return mask(this.p);
    }
    private add(k: Key, v: number): void { this.p[k] = Math.min(caps[k], this.p[k] + Math.floor(v)); }
    acceptMask(f: TrophyDayFrame): number {
        const w = f.world, r = f.rank, combat = f.combat, si = f.splitInteractions;
        if (!w || !w.cells || w.births === undefined || w.intervalMs === undefined || !r || r.listed === undefined || r.outside === undefined || !combat || !si)
            throw Error('Missing January 31 evidence');
        if (!validMass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 || w.cells.length !== w.count ||
            !Number.isSafeInteger(w.births) || w.births < 0 || w.births > 16 || !Number.isFinite(w.intervalMs) || w.intervalMs < 0 || w.intervalMs > 60000 ||
            !Number.isSafeInteger(r.epoch) || r.epoch < 0 || !Number.isSafeInteger(r.listed) || r.listed < 0 || !Number.isSafeInteger(r.population) || r.population < 0 ||
            (r.rank !== null && (!Number.isSafeInteger(r.rank) || r.rank < 1)) || combat.length > 4096 || si.length > 256) throw Error('Invalid January 31 evidence');
        // Validate the whole frame before any state changes.
        const ids = new Set<string>(), victims = new Set<string>(), merged = new Map<string, string>();
        let unsafe = !A.validOwnership(f), loss = false, lost = 0, enemy = 0;
        const captures: TrophyCombatEat[] = [], born: Set<string>[] = [];
        for (const c of w.cells) {
            if (!A.identity(c.id) || ids.has(c.id) || !validMass(c.mass) || c.mass <= 0) throw Error('Invalid own cell');
            if (c.owner !== f.localLife) unsafe = true;
            ids.add(c.id);
        }
        for (const e of combat) {
            if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || victims.has(e.victim) || !validMass(e.mass) || e.mass <= 0)
                throw Error('Invalid January 31 combat');
            victims.add(e.victim);
            if (e.kind === 'enemy') {
                if (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner)) unsafe = true;
                else { enemy += e.mass; captures.push(e); }
            } else if (e.kind === 'merge') {
                if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife) unsafe = true;
                else merged.set(e.victim, e.eater);
            } else if (e.kind === 'loss') {
                if (e.victimOwner !== f.localLife || !A.independent(f, e.eaterOwner)) unsafe = true;
                else { loss = true; lost += e.mass; }
            } else if (e.kind === 'unknown-loss') {
                if (e.victimOwner !== f.localLife || e.eaterOwner !== null) unsafe = true;
                else { loss = true; lost += e.mass; }
            } else throw Error('Unknown January 31 combat kind');
        }
        for (const s of si) {
            if (s.kind === 'split') {
                if (!A.identity(s.action) || !Array.isArray(s.children) || s.children.length === 0 || s.children.length > 16 ||
                    new Set(s.children).size !== s.children.length || s.children.some(c => !A.identity(c)) || !validMass(s.beforeMass) ||
                    !Number.isSafeInteger(s.beforeCount) || s.beforeCount < 1 || s.beforeCount > 16) throw Error('Invalid January 31 split');
                if (s.owner !== f.localLife) unsafe = true;
                else born.push(new Set(s.children));
            } else if (s.kind !== 'capture' && s.kind !== 'virus' && s.kind !== 'loss' && s.kind !== 'unknown-loss') throw Error('Unknown January 31 split interaction');
        }
        if (r.fresh && r.rank !== null && r.owner !== f.localLife) unsafe = true;
        if (!this.life || this.life.id !== f.life) {
            this.drop();
            const small = f.spawnConfirmed && w.count > 0 && w.mass <= SPAWN_MASS;
            this.life = { id: f.life, small, whole: small, enemy: 0, lost: 0, peak: 0, splitCaps: 0, firstMs: 0, holdMs: 0,
                outside: false, climbed: false, merged16: false, challenger: false, supreme: false };
        }
        const L = this.life;
        this.dirty = true;
        if (unsafe) { this.drop(); return mask(this.p); }
        // R31-2: anything between the settled boundary and this update (an incomplete update) is no continuation
        if (this.resumed && !(this.prev && f.seq === this.prev.seq + 2)) this.drop();
        const old = this.prev, dt = old ? f.at - old.at : 0, resumed = this.resumed;
        this.resumed = false;
        const adjacent = !!old && dt >= 0 && (dt <= MAX_GAP_MS || resumed);
        if (old && !adjacent) this.drop();
        this.massNow = w.mass;
        // Confirmed split captures (one per split), recorded before this update's own splits.
        this.splits = this.splits.filter(s => f.at - s.at <= SPLIT_WINDOW_MS);
        let splitCaps = 0;
        for (const e of captures) {
            if (e.mass < CAPTURE_MASS || !old || !old.ids.has(e.eater)) continue;
            const s = this.splits.find(x => !x.used && x.at < f.at && x.children.has(e.eater));
            if (s) { s.used = true; splitCaps++; }
        }
        for (const children of born) { if (this.splits.length >= SPLITS_MAX) this.splits.shift(); this.splits.push({ at: f.at, children, used: false }); }
        // Natural recombination to one, and the 16-to-1 cycle of the exact set.
        let pure = adjacent && !!old && w.births === 0 && !loss;
        if (pure && old) {
            for (const id of ids) if (!old.ids.has(id)) { pure = false; break; }
            if (pure) for (const id of old.ids) if (!ids.has(id) && !(merged.has(id) && old.ids.has(merged.get(id)!))) { pure = false; break; }
        }
        const toOne = pure && !!old && w.count === 1 && old.ids.size >= 2 && merged.size > 0;
        if (!pure) this.cycle = null;
        if (this.cycle && w.count === 1) { L.merged16 = true; this.cycle = null; }
        if (w.count === 16 && adjacent && old && old.ids.size !== 16 && !loss) this.cycle = ids;
        // Cumulative (slot 2).
        this.add('splitCaps', splitCaps); if (toOne) this.add('recombos', 1); this.add('enemy', enemy);
        // Life totals.
        L.enemy = Math.min(1e12, L.enemy + enemy); L.lost = Math.min(1e12, L.lost + lost); L.peak = Math.max(L.peak, w.mass); L.splitCaps += splitCaps;
        const alive = w.count > 0;
        const rank = alive && r.fresh && r.rank !== null && r.listed >= 10 && r.rank <= r.listed ? r.rank : 0;
        const firstCredit = adjacent && old && old.first && rank === 1 && old.epoch === r.epoch && w.intervalMs > 0 && w.intervalMs <= dt ? w.intervalMs : 0;
        // Slot 1: from a confirmed spawn at 300 or less to 10,000 mass with 5,000 enemy mass in the life.
        if (L.small && !L.challenger && w.mass >= CHALLENGER_MASS && L.enemy >= CHALLENGER_ENEMY) { L.challenger = true; this.add('challenger', 1); }
        // Slot 3: 50,000 enemy mass and a climb from confirmed outside to first place in one life.
        if (alive && r.fresh && r.outside && r.listed >= 10 && r.rank === null) L.outside = true;
        if (L.outside && rank === 1) L.climbed = true;
        if (L.climbed && L.enemy >= CONQUEROR_ENEMY) this.add('conqueror', 1);
        // Slot 4: a life that reaches 25,000 mass and holds first place for five consecutive minutes.
        if (rank === 1) L.holdMs += firstCredit;
        else if (!this.blind || r.fresh || !alive) L.holdMs = 0;
        if (r.fresh || !alive) this.blind = false;
        if (!L.supreme && L.peak >= SUPREME_MASS && L.holdMs >= SUPREME_HOLD_MS) { L.supreme = true; this.add('supreme', 1); }
        // Slot 5: the uninterrupted capstone life (candidate until its accounting segment settles complete).
        if (L.whole) {
            L.firstMs += firstCredit;
            if (L.enemy >= IMMORTAL_ENEMY && L.peak >= IMMORTAL_MASS && L.splitCaps >= IMMORTAL_SPLITS && L.merged16 &&
                L.enemy >= EFFICIENCY * L.lost && L.firstMs >= IMMORTAL_FIRST_MS) this.candidate = true;
        }
        this.prev = alive ? { seq: f.seq, at: f.at, ids, first: rank === 1, epoch: r.epoch } : null;
        if (!alive) { this.splits = []; this.cycle = null; L.holdMs = 0; }
        return mask(this.p);
    }
    /* r4 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const row = (id: string, label: string, current: number, target: number, unit: string): TrophyObjective =>
            ({ id, label, current, target, done: false, unit });
        const L = this.life, secs = (ms: number): number => Math.floor(Math.max(0, ms) / 1000);
        switch (slot) {
            case 1: {
                if (this.p.challenger >= caps.challenger) return [];
                const on = !!L && L.small && !L.challenger;
                return [row('challenger-mass', 'Mass now in this life', on ? this.massNow : 0, CHALLENGER_MASS, 'mass'),
                    row('challenger-enemy', 'Enemy mass this life', on && L ? L.enemy : 0, CHALLENGER_ENEMY, 'mass')];
            }
            case 3: return this.p.conqueror >= caps.conqueror ? [] : [
                row('conqueror-enemy', 'Enemy mass this life', L ? L.enemy : 0, CONQUEROR_ENEMY, 'mass'),
                row('conqueror-climb', 'Climb: outside the board, then first', L ? (L.climbed ? 2 : L.outside ? 1 : 0) : 0, 2, 'count')];
            case 4: {
                if (this.p.supreme >= caps.supreme) return [];
                const on = !!L && !L.supreme;
                return [row('supreme-hold', 'Current first-place hold', on && L ? secs(L.holdMs) : 0, SUPREME_HOLD_MS / 1000, 'seconds'),
                    row('supreme-peak', 'Peak mass this life', on && L ? L.peak : 0, SUPREME_MASS, 'mass')];
            }
            case 5: {
                if (this.p.immortal >= caps.immortal) return [];
                const on = !!L && L.whole;
                return [row('immortal-first', 'Seconds first this uninterrupted life', on && L ? secs(L.firstMs) : 0, IMMORTAL_FIRST_MS / 1000, 'seconds'),
                    row('immortal-enemy', 'Enemy mass this uninterrupted life', on && L ? L.enemy : 0, IMMORTAL_ENEMY, 'mass'),
                    row('immortal-splits', 'Split captures this uninterrupted life', on && L ? L.splitCaps : 0, IMMORTAL_SPLITS, 'count')];
            }
            default: return [];
        }
    }
}
const capabilities = ['combat.accounting', 'combat.eats', 'interference', 'lifecycle', 'merge.natural', 'ownership', 'rank.fresh',
    'source.agario.live', 'split.confirmed', 'world.cells', 'world.interval'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-31', revision: 4, schema: 1, capabilities, revisions: { 'rank.fresh': 2 },
    // R31-2: revision 2 progress means the same here (thresholds and keys unchanged): it carries over (SDK 1.11.1)
    // DC-C05: revision 3 progress means the same in revision 4: it carries over as it is; revision 1 still starts fresh
    migrate: c => c.revision === 2 || c.revision === 3 ? restore(c.data) : undefined,
    create: initial => new January31(initial), restore, project: f => f,
    settle: m => (m as January31).settle(),
    attempt: (m, slot) => (m as January31).attempt(slot),
    objectives: (p, slot) => slots[slot - 1]!.map(x => ({ id: x[0], label: x[1], current: p[x[2]], target: x[3], done: p[x[2]] >= x[3], unit: x[4] }))
}));
})();
