/* Day 18, revision 2 (#238 DC-C05). Revision 1 is kept as released, superseded. Revision 2 shows the attempt
 * running now after each unfinished trial's durable row (contract 1.12.0 `attempt`), read only from the running
 * cycles and the life counters:
 * - slot 1: a two-cell cycle waiting to merge, and while it runs the committed mass now against 90% of its start;
 * - slot 2: the merges done in the four-cell cycle before it reaches two cells, and while it runs the mass now
 *   against 90% of its start;
 * - slot 3: the merges done in the eight-cell cycle that started at 5,000 or more;
 * - slot 4: the enemy mass and the merges done in the eight-cell cycle before it reaches two cells;
 * - slot 5: the four-to-one cycles from 10,000 of this life, the enemy mass of this life and the merges done in
 *   the four-cell cycle that started at 10,000 or more.
 * One in-memory field, lastMass (the committed mass of the last update), is written by acceptMask for the mass
 * rows; no rule reads it and resetContinuity clears it. The rows are never stored, never a completed stage, and
 * restart at 0 wherever the rules end a cycle (every stall, gap, reset, death or impure update; slot 5's life
 * counters at a new life). Rules, thresholds, keys and schema 1 are unchanged; a revision 1 checkpoint is
 * migrated as it is (its progress means the same).
 */
/* Monthly category 01-18, revision 1: The Art of Recombination (#223 batch B4, owner decision D12: Day 18
 * is a new Recombination package; the comeback candidate sdk/candidates/01-18-r1 feeds Day 26). A grouped
 * day (API 3) of the Daily Trophy SDK: rules only, no DOM, network, storage, timer or wall clock.
 * Staged, not published (manifest.json is the core owner's). Tests: days/01-18/r1/tests.js.
 *
 * A cycle starts at the committed update where the own cell count was observed arriving at exactly 2, 4
 * or 8 (from the adjacent previous update of the same stream; their exact incarnations) and lives while every later update is a pure natural recombination of that set: no own birth (a split or a
 * virus pop), no new incarnation, no hostile or unknown loss, no unexplained own cell change, no feeding
 * between own units, and every incarnation that disappears is the victim of a natural merge into a cell
 * of the set. A gap, a reset, a death, ineligibility or anything impure ends every running cycle without
 * credit. Masses are committed world masses. One merge may advance several slots (an 8-cell cycle passes
 * through 4 and 2); a slot credits each cycle once. Durable progress is the five counters only. */
(function () {
'use strict';
type Key = 'pairs' | 'balanced' | 'safe' | 'combat' | 'legend';
type Progress = Record<Key, number>;
type From = 2 | 4 | 8;
interface Cycle { readonly from: From; readonly base: number; enemy: number; reachedTwo: boolean }
interface Prev { readonly at: number; readonly ids: ReadonlySet<string> }
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['pairs', 'balanced', 'safe', 'combat', 'legend'];
const target: Readonly<Progress> = { pairs: 10, balanced: 5, safe: 5, combat: 3, legend: 1 };
const labels = ['Two-to-one recombinations', 'Balanced four-to-two recombinations', 'Safe eight-to-one recombinations',
    'Eight-to-two combat recombinations', 'Recombination legend lives'];
const RETAIN = 0.9, SHARE = 0.35, SAFE_MASS = 5000, COMBAT_MASS = 3000;
const LEGEND_MASS = 10000, LEGEND_CYCLES = 3, LEGEND_ENEMY = 15000, MAX_GAP_MS = 2000;
const empty = (): Progress => ({ pairs: 0, balanced: 0, safe: 0, combat: 0, legend: 0 });
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 18 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid January 18 checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > target[k]) throw Error('Invalid January 18 counter ' + k);
        p[k] = v;
    }
    return p;
}
const mask = (p: Progress): number => keys.reduce((m, k, i) => m | (p[k] >= target[k] ? 1 << i : 0), 0);
const validMass = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e9;
class January18 {
    private p: Progress;
    private prev: Prev | null = null;
    private cycles: Cycle[] = [];
    private life = '';
    private lifeCycles = 0;
    private lifeEnemy = 0;
    /* r2 (DC-C05): the committed mass of the last update, for the attempt rows only (no rule reads it) */
    private lastMass = 0;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    resetContinuity(): void { this.prev = null; this.cycles = []; this.lastMass = 0; }
    private add(k: Key): void { this.p[k] = Math.min(target[k], this.p[k] + 1); }
    acceptMask(f: TrophyDayFrame): number {
        const w = f.world, combat = f.combat, con = f.consumption;
        if (!w || !w.cells || w.births === undefined || !combat || !con) throw Error('Missing January 18 evidence');
        if (!validMass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 ||
            !Number.isSafeInteger(w.births) || w.births < 0 || w.births > 16 || w.cells.length !== w.count ||
            combat.length > 4096 || con.length > 4096) throw Error('Invalid January 18 world');
        // Validate the whole frame before any state changes.
        const ids = new Set<string>(), cellMass = new Map<string, number>(), victims = new Set<string>();
        let unsafe = !A.validOwnership(f), impure = false, enemy = 0;
        const merges: TrophyCombatEat[] = [];
        for (const c of w.cells) {
            if (!A.identity(c.id) || ids.has(c.id) || !validMass(c.mass) || c.mass <= 0) throw Error('Invalid own cell');
            if (c.owner !== f.localLife) unsafe = true;
            ids.add(c.id); cellMass.set(c.id, c.mass);
        }
        for (const e of combat) {
            if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || victims.has(e.victim) ||
                !validMass(e.mass) || e.mass <= 0) throw Error('Invalid January 18 combat');
            victims.add(e.victim);
            if (e.kind === 'enemy') {
                if (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner)) unsafe = true;
                else enemy += e.mass;
            } else if (e.kind === 'merge') {
                if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife) unsafe = true;
                else merges.push(e);
            } else if (e.kind === 'loss' || e.kind === 'unknown-loss') impure = true;
            else throw Error('Unknown January 18 combat kind');
        }
        for (const c of con) {
            if (!validMass(c.mass)) throw Error('Invalid January 18 consumption');
            if (c.kind === 'eat') { if (c.target === 'ownUnit') impure = true; }
            else if (c.kind === 'loss' || c.kind === 'own.added' || c.kind === 'own.removed') impure = true;
            else if (c.kind !== 'merge') throw Error('Unknown January 18 consumption');
        }
        if (f.life !== this.life) { this.resetContinuity(); this.life = f.life; this.lifeCycles = 0; this.lifeEnemy = 0; }
        if (unsafe) { this.resetContinuity(); return mask(this.p); }
        this.lifeEnemy = Math.min(1e9, this.lifeEnemy + enemy);
        if (w.count === 0) { this.resetContinuity(); return mask(this.p); }
        const old = this.prev;
        // A pure update of the previous exact set: only natural merges inside it, nothing new.
        let pure = !impure && !!old && f.at - old.at <= MAX_GAP_MS && w.births === 0;
        if (pure && old) {
            for (const id of ids) if (!old.ids.has(id)) { pure = false; break; }
            const merged = new Set<string>();
            for (const e of merges) {
                if (!old.ids.has(e.victim) || ids.has(e.victim) || !old.ids.has(e.eater)) { pure = false; break; }
                merged.add(e.victim);
            }
            if (pure) for (const id of old.ids) if (!ids.has(id) && !merged.has(id)) { pure = false; break; }
        }
        if (!pure) this.cycles = [];
        for (const c of this.cycles) c.enemy += enemy;
        const keep: Cycle[] = [];
        for (const c of this.cycles) {
            if (!c.reachedTwo && c.from > 2 && w.count <= 2) {
                c.reachedTwo = true;
                if (c.from === 4 && w.count === 2 && w.mass >= c.base * RETAIN &&
                    w.cells.every(x => (cellMass.get(x.id) || 0) >= w.mass * SHARE)) this.add('balanced');
                if (c.from === 8 && c.enemy >= COMBAT_MASS) this.add('combat');
            }
            if (w.count === 1) {
                if (c.from === 2 && w.mass >= c.base * RETAIN) this.add('pairs');
                if (c.from === 8 && c.base >= SAFE_MASS) this.add('safe');
                if (c.from === 4 && c.base >= LEGEND_MASS) this.lifeCycles++;
            } else keep.push(c);
        }
        this.cycles = keep;
        // A cycle starts only where the arrival at 2, 4 or 8 cells was observed (adjacent updates of one
        // continuous stream): a set first seen after a gap, a reset or an impure update never starts one.
        const n = w.count;
        if ((n === 2 || n === 4 || n === 8) && !!old && f.at - old.at <= MAX_GAP_MS && old.ids.size !== n &&
            !this.cycles.some(c => c.from === n))
            this.cycles.push({ from: n, base: w.mass, enemy: 0, reachedTwo: false });
        if (this.lifeCycles >= LEGEND_CYCLES && this.lifeEnemy >= LEGEND_ENEMY) this.p.legend = 1;
        this.prev = { at: f.at, ids };
        this.lastMass = w.mass;
        return mask(this.p);
    }
    /* r2 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule. At most three
     * cycles run (one per start count), and the own cell count is the last update's exact set. */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const row = (id: string, label: string, current: number, target: number, unit: string): TrophyObjective =>
            ({ id, label, current, target, done: false, unit });
        const cycle = (from: From): Cycle | undefined => this.cycles.find(c => c.from === from);
        const cells = this.prev ? this.prev.ids.size : 0, mass = Math.floor(this.lastMass);
        const kept = (c: Cycle, id: string): TrophyObjective => row(id, 'Mass now (90% of the start needed)', mass, Math.ceil(c.base * RETAIN), 'mass');
        switch (slot) {
            case 1: {
                if (this.p.pairs >= target.pairs) return [];
                const c = cycle(2);
                return c ? [row('pair-open', 'Two cells waiting to merge', 1, 1, 'count'), kept(c, 'pair-mass')]
                    : [row('pair-open', 'Two cells waiting to merge', 0, 1, 'count')];
            }
            case 2: {
                if (this.p.balanced >= target.balanced) return [];
                const c = cycle(4), on = !!c && !c.reachedTwo;
                const merges = row('balanced-merges', 'Merges done in this four-cell cycle', on ? 4 - cells : 0, 2, 'count');
                return on && c ? [merges, kept(c, 'balanced-mass')] : [merges];
            }
            case 3: {
                if (this.p.safe >= target.safe) return [];
                const c = cycle(8), on = !!c && c.base >= SAFE_MASS;
                return [row('safe-merges', 'Merges done in this eight-cell cycle', on ? 8 - cells : 0, 7, 'count')];
            }
            case 4: {
                if (this.p.combat >= target.combat) return [];
                const c = cycle(8), on = !!c && !c.reachedTwo;
                return [row('combat-enemy', 'Enemy mass in this eight-cell cycle', on && c ? Math.floor(c.enemy) : 0, COMBAT_MASS, 'mass'),
                    row('combat-merges', 'Merges done before two cells are left', on ? 8 - cells : 0, 6, 'count')];
            }
            default: {
                if (this.p.legend >= target.legend) return [];
                const c = cycle(4), on = !!c && c.base >= LEGEND_MASS;
                return [row('legend-cycles', 'Four-to-one merges from 10,000 this life', Math.min(this.lifeCycles, LEGEND_CYCLES), LEGEND_CYCLES, 'count'),
                    row('legend-enemy', 'Enemy mass this life', Math.floor(this.lifeEnemy), LEGEND_ENEMY, 'mass'),
                    row('legend-merges', 'Merges done in this four-cell cycle from 10,000', on ? 4 - cells : 0, 3, 'count')];
            }
        }
    }
}
const capabilities = ['combat.eats', 'consumption.own', 'interference', 'lifecycle', 'merge.natural', 'ownership', 'source.agario.live', 'world.cells'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-18', revision: 2, schema: 1, capabilities,
    create: initial => new January18(initial), restore, project: f => f,
    // revision 1 progress means the same in revision 2 (rules, thresholds and keys unchanged): it carries over
    migrate: c => restore(c.data),
    objectives: (p, slot) => {
        const k = keys[slot - 1]!, current = p[k], goal = target[k];
        return [{ id: k, label: labels[slot - 1]!, current, target: goal, done: current >= goal, unit: 'count' }];
    },
    attempt: (m, slot) => (m as January18).attempt(slot)
}));
})();
