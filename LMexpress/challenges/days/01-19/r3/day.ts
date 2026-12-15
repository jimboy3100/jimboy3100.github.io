/* Day 19, revision 3 (#238 DC-C05). Revision 2 is kept as released, superseded. Revision 3 shows the attempt
 * running now after each unfinished trial's durable row (contract 1.12.0 `attempt`), read only:
 * - slot 2: the food mass of this life (the durable row keeps the best life);
 * - slot 3: while an organic run from a confirmed spawn runs, the committed mass now minus the ejected mass eaten
 *   in it, against 3,000;
 * - slot 4: the enemy mass and the mass lost in this stretch (the run of slots 4 and 5);
 * - slot 5: while the run began at a confirmed spawn and no own unit fed it, the peak mass, the enemy mass and the
 *   mass lost since the spawn against a tenth of that enemy mass.
 * Slot 1 counts every pellet at its update and has no attempt row. One in-memory field, lastMass (the committed
 * mass of the last update), is written by acceptMask for slot 3; no rule reads it and drop() clears it. The rows
 * are never stored, never a completed stage, and restart at 0 wherever the rules end the run (any break other
 * than a settled stall, a death, a new life; slot 2 at a new life). Rules, thresholds, keys and schema 1 are
 * unchanged; a revision 2 checkpoint is migrated as it is, and a revision 1 checkpoint still is.
 */
/* Monthly category 01-19, revision 2: Mass Economy (#223 batch B4; settled-stall review R19-1). A grouped day
 * (API 3) of the Daily Trophy SDK: rules only, no DOM, network, storage, timer or wall clock. Tests:
 * days/01-19/r2/tests.js. Revision 1 (days/01-19/r1) is kept unchanged; its awards count for revision 2.
 *
 * Revision 2 (R19-1): a stall of the connection that combat.accounting settled complete no longer ends a run. A
 * stall loses no update (the collector only saw an update arrive late, and every loss of the stretch was
 * delivered), so the update right after the settled boundary continues the organic growth (slot 3) and the run of
 * slots 4 and 5. Any other break (an incomplete settlement, a fault, an incomplete or unattributable update, a new
 * life) ends them as in revision 1. Revision 1 ended them at every stall; the collector's stall limit is 250 ms at
 * the official 40 ms update rate, so the organic life from a spawn to 3,000 and the long runs of slots 4 and 5
 * (20,000 enemy mass, a peak of 25,000 from a spawn) broke on a real connection. Thresholds and checkpoint
 * unchanged; a revision 1 checkpoint is migrated as it is (its progress means the same).
 *
 * Accumulations ("at least X in one life") count what was observed and continue across gaps of the same
 * life token (a gap can only undercount them). Conditions ("without X", "at most X lost") need every update
 * of their run: a gap, a reset, ineligibility or an update whose required evidence is incomplete ends the
 * run. Hostile loss is every `loss` and `unknown-loss` of an own cell plus every unexplained own cell
 * removal: an unknown loss never improves efficiency, and zero loss needs no division. A food pellet is a
 * `consumption.own` eat of `food`; ejected mass never counts as growth (no recipient or sender is ever
 * inferred). Durable progress is the five counters only. */
(function () {
'use strict';
type Key = 'pellets' | 'food' | 'organic' | 'efficient' | 'master';
type Progress = Record<Key, number>;
interface Run { readonly life: string; enemy: number; loss: number; peak: number; fed: boolean; readonly fromSpawn: boolean }
interface Organic { readonly life: string; ejected: number }
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['pellets', 'food', 'organic', 'efficient', 'master'];
const target: Readonly<Progress> = { pellets: 1000, food: 2000, organic: 1, efficient: 1, master: 1 };
const labels = ['Food pellets eaten', 'Food mass in one life', 'Organic growth lives', 'Efficient predator segments', 'Economy master lives'];
const units = ['count', 'mass', 'count', 'count', 'count'];
const SPAWN_MASS = 300, ORGANIC_MASS = 3000, EFFICIENT_ENEMY = 20000, EFFICIENT_LOSS = 2000;
const MASTER_PEAK = 25000, MASTER_ENEMY = 20000, MASTER_RATIO = 10;
const empty = (): Progress => ({ pellets: 0, food: 0, organic: 0, efficient: 0, master: 0 });
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 19 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid January 19 checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > target[k]) throw Error('Invalid January 19 counter ' + k);
        p[k] = v;
    }
    return p;
}
const mask = (p: Progress): number => keys.reduce((m, k, i) => m | (p[k] >= target[k] ? 1 << i : 0), 0);
const validMass = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e9;
class January19 {
    private p: Progress;
    private life = '';
    private lifeFood = 0;
    private run: Run | null = null;
    private organic: Organic | null = null;
    /* R19-1: frames accepted since the last complete settlement; settled: the last break was a settled stall */
    private dirty = false;
    private settled = false;
    private lastSeq = 0;
    /* r3 (DC-C05): the committed mass of the last update, for the attempt rows only (no rule reads it) */
    private lastMass = 0;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    private drop(): void { this.run = null; this.organic = null; this.settled = false; this.lastMass = 0; }
    /* A break right after a complete settlement (a stall) continues; any other break drops (R19-1). */
    resetContinuity(): void {
        if (this.dirty) this.drop(); else if (this.run || this.organic) this.settled = true;
        this.dirty = false;
    }
    /* combat.accounting: every update and every loss of the stretch so far was delivered */
    settle(): number { this.dirty = false; return mask(this.p); }
    acceptMask(f: TrophyDayFrame): number {
        const w = f.world, combat = f.combat, con = f.consumption, o = f.observed;
        if (!w || !combat || !con || !o || !Array.isArray(o.incomplete)) throw Error('Missing January 19 evidence');
        if (!validMass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 ||
            combat.length > 4096 || con.length > 4096 || o.incomplete.length > 64) throw Error('Invalid January 19 world');
        // Validate the whole frame before any state changes.
        const victims = new Set<string>();
        let unsafe = !A.validOwnership(f), enemy = 0, loss = 0, pellets = 0, food = 0, ejected = 0, cellEaten = false, fed = false;
        for (const e of combat) {
            if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || victims.has(e.victim) ||
                !validMass(e.mass) || e.mass <= 0) throw Error('Invalid January 19 combat');
            victims.add(e.victim);
            if (e.kind === 'enemy') {
                if (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner)) unsafe = true;
                else enemy += e.mass;
            } else if (e.kind === 'loss') {
                if (e.victimOwner !== f.localLife || !A.independent(f, e.eaterOwner)) unsafe = true;
                else loss += e.mass;
            } else if (e.kind === 'unknown-loss') {
                if (e.victimOwner !== f.localLife || e.eaterOwner !== null) unsafe = true;
                else loss += e.mass;
            } else if (e.kind === 'merge') {
                if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife) unsafe = true;
            } else throw Error('Unknown January 19 combat kind');
        }
        for (const c of con) {
            if (!validMass(c.mass)) throw Error('Invalid January 19 consumption');
            if (c.kind === 'eat') {
                if (c.target === 'food') { pellets++; food += c.mass; }
                else if (c.target === 'ejected') ejected += c.mass;
                else if (c.target === 'cell') cellEaten = true;
                else if (c.target === 'ownUnit') fed = true;
                else if (c.target !== 'virus') throw Error('Unknown January 19 eat target');
            } else if (c.kind === 'own.removed') loss += c.mass;
            else if (c.kind !== 'loss' && c.kind !== 'merge' && c.kind !== 'own.added') throw Error('Unknown January 19 consumption');
        }
        let ejectSent = false, inputsKnown = Array.isArray(o.inputs);
        if (o.inputs) {
            if (o.inputs.length > 4096) throw Error('Invalid January 19 inputs');
            for (const i of o.inputs) {
                if (i.action !== 'split' && i.action !== 'eject' && i.action !== 'aim') throw Error('Invalid January 19 input');
                if (i.action === 'eject') ejectSent = true;
            }
        }
        for (const g of o.incomplete as readonly TrophyFamilyGap[]) if (!g || typeof g.family !== 'string') throw Error('Invalid January 19 family gap'); else if (g.family === 'observe.input') inputsKnown = false;
        this.dirty = true;
        // R19-1: only the update right after a settled stall's boundary (no message between them) continues
        if (this.settled && f.seq !== this.lastSeq + 2) this.drop();
        this.settled = false; this.lastSeq = f.seq;
        if (f.life !== this.life) { this.drop(); this.life = f.life; this.lifeFood = 0; }
        if (unsafe) { this.drop(); return mask(this.p); }
        this.lastMass = w.mass;
        const alive = w.count > 0;
        // Slots 1 and 2: observed food, across gaps of the same life.
        this.p.pellets = Math.min(target.pellets, this.p.pellets + pellets);
        this.lifeFood = Math.min(1e9, this.lifeFood + food);
        this.p.food = Math.max(this.p.food, Math.min(target.food, Math.floor(this.lifeFood)));
        // Slot 3: from a confirmed spawn at 300 or less, no player cell, own unit or eject request on the way.
        if (!this.organic && f.spawnConfirmed && alive && w.mass <= SPAWN_MASS) this.organic = { life: f.life, ejected: 0 };
        const g = this.organic;
        if (g && (g.life !== f.life || !alive || enemy > 0 || cellEaten || fed || ejectSent || !inputsKnown)) this.organic = null;
        else if (g) {
            g.ejected += ejected;
            if (w.mass >= ORGANIC_MASS + g.ejected) { this.p.organic = 1; this.organic = null; }
        }
        // Slots 4 and 5: one gap-free run of complete updates.
        if (!this.run) this.run = { life: f.life, enemy: 0, loss: 0, peak: 0, fed: false, fromSpawn: f.spawnConfirmed && alive };
        const r = this.run;
        r.enemy += enemy; r.loss += loss; r.fed = r.fed || fed;
        if (alive) r.peak = Math.max(r.peak, w.mass);
        if (alive && r.enemy >= EFFICIENT_ENEMY && r.loss <= EFFICIENT_LOSS) this.p.efficient = 1;
        if (alive && r.fromSpawn && !r.fed && r.peak >= MASTER_PEAK && r.enemy >= MASTER_ENEMY && r.enemy >= MASTER_RATIO * r.loss) this.p.master = 1;
        if (!alive) this.drop();
        return mask(this.p);
    }
    /* r3 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const row = (id: string, label: string, current: number, target: number, unit: string): TrophyObjective =>
            ({ id, label, current, target, done: false, unit });
        const r = this.run, g = this.organic;
        switch (slot) {
            case 1: return [];
            case 2: return this.p.food >= target.food ? [] : [
                row('food-life', 'Food mass this life', Math.floor(this.lifeFood), target.food, 'mass')];
            case 3: return this.p.organic >= target.organic ? [] : [
                row('organic-mass', 'Mass from organic growth this life', g ? Math.floor(Math.max(0, this.lastMass - g.ejected)) : 0, ORGANIC_MASS, 'mass')];
            case 4: return this.p.efficient >= target.efficient ? [] : [
                row('efficient-enemy', 'Enemy mass this stretch', r ? Math.floor(r.enemy) : 0, EFFICIENT_ENEMY, 'mass'),
                row('efficient-loss', 'Mass lost this stretch (at most 2,000)', r ? Math.ceil(r.loss) : 0, EFFICIENT_LOSS, 'mass')];
            default: {
                if (this.p.master >= target.master) return [];
                const on = !!r && r.fromSpawn && !r.fed;
                return [row('master-peak', 'Peak mass since spawn', on && r ? Math.floor(r.peak) : 0, MASTER_PEAK, 'mass'),
                    row('master-enemy', 'Enemy mass since spawn', on && r ? Math.floor(r.enemy) : 0, MASTER_ENEMY, 'mass'),
                    row('master-loss', 'Mass lost since spawn (a tenth of enemy mass at most)', on && r ? Math.ceil(r.loss) : 0, on && r ? Math.floor(r.enemy / MASTER_RATIO) : 0, 'mass')];
            }
        }
    }
}
const capabilities = ['combat.accounting', 'combat.eats', 'consumption.own', 'interference', 'lifecycle', 'observe.input', 'ownership', 'source.agario.live', 'world.mass'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-19', revision: 3, schema: 1, capabilities,
    create: initial => new January19(initial), restore, project: f => f,
    settle: m => (m as January19).settle(),
    // revision 1 and 2 progress means the same here (thresholds and keys unchanged): it carries over (SDK 1.11.1)
    migrate: c => restore(c.data),
    objectives: (p, slot) => {
        const k = keys[slot - 1]!, current = p[k], goal = target[k];
        return [{ id: k, label: labels[slot - 1]!, current, target: goal, done: current >= goal, unit: units[slot - 1]! }];
    },
    attempt: (m, slot) => (m as January19).attempt(slot)
}));
})();
