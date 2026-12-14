/* Day 30, revision 4 (#238 DC-C05). Revision 3 is kept as released, superseded. Revision 4 shows the attempt
 * running now after each unfinished trial's durable row (contract 1.12.0 `attempt`), read from the machine's
 * in-memory state:
 * - slot 4: the enemy mass of the running chain (of 50,000), its hostile and unknown losses (against the fifth of
 *   the enemy mass they may reach, at least 10,000) and whether a 5:1 claim waits for its complete settlement;
 * - slot 5: the enemy mass (of 100,000) and the enemy cells of 3,000+ (of 10) of the running life.
 * Slots 1-3 get no attempt row: each catch counts at once in the durable row (nothing runs between catches).
 * A chain the rules drop (a break that is not a settled stall, an unattributable frame, a new life) shows 0; the
 * life totals restart with a new life. Display only: never stored, never a completed stage. Rules, thresholds,
 * keys and schema 1 are unchanged; a revision 3 checkpoint is migrated as it is, as is a revision 2 one (a
 * revision 1 checkpoint still starts fresh). */
/* Monthly category 01-30, revision 3: The Ultimate Predator (#223 per-slot reachability, decisions R30 and
 * R30-2). A grouped day (API 3) of the Daily Trophy SDK: rules only, no DOM, network, storage, timer or wall
 * clock. Tests: days/01-30/r3/tests.js. The category runs only on UTC day 30 of the months that have one.
 * Revisions 1 and 2 (days/01-30/r1, r2) are kept unchanged; their awards count for revision 3 (same award
 * keys), and a revision 2 checkpoint is migrated as it is (thresholds and keys unchanged).
 *
 * Revision 3 (R30-2): only the update right after the settled boundary (no message between them: its seq is the
 * previous accepted update's seq + 2) continues the chain. Revision 2 kept the chain across any further break
 * with no update accepted after the settlement (an incomplete update or a sequence gap right after the boundary,
 * either of which may have held a loss); such an update now drops the chain and its candidate, as any other break.
 *
 * A capture is one enemy player cell (combat.eats kind enemy: an own cell ate an independent player's
 * cell), weighed by its committed mass before the eat; cells, not eliminated players. Life totals belong
 * to the earning life's token: a break loses observations but never adds any, so they continue over a gap
 * of the same life and restart with a new life. Combat efficiency (slot 4) is enemy mass against hostile
 * and unknown losses of one chain: the stretches of one life that combat.accounting settled complete
 * (every loss delivered: a stall or the death). A stall loses no update, so the chain goes on after a
 * complete settlement; any other break (an incomplete settlement, a fault, an unattributable frame) drops
 * the chain and its candidate. The 5:1 candidate becomes progress only at a complete settlement. Ranks
 * are fresh leaderboard ranks of at least ten listed rows. Durable progress: four counters and one flag.
 *
 * Revision 2 (#223 reachability): slot 2 counts cells of 1,000+ over the day (revision 1: in one life,
 * harder than slot 3's three cells of 5,000+ by any one cell of 6,250+); slot 4 is no longer ended by a
 * stall of the connection (revision 1: one stream, and the collector's stall limit is 250 ms at the
 * official 40 ms update rate, so 50,000 enemy mass in one stream was out of reach on a real connection). */
(function () {
'use strict';
type Key = 'cells500' | 'cells1000' | 'cells5000' | 'unstoppable' | 'legend';
type Progress = Record<Key, number>;
interface Life { readonly id: string; enemy: number; cells3000: number }
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['cells500', 'cells1000', 'cells5000', 'unstoppable', 'legend'];
const target: Readonly<Progress> = { cells500: 25, cells1000: 10, cells5000: 3, unstoppable: 1, legend: 1 };
const CHAIN_ENEMY = 50000, EFFICIENCY = 5, LEGEND_ENEMY = 100000, LEGEND_CELLS = 10;
const empty = (): Progress => ({ cells500: 0, cells1000: 0, cells5000: 0, unstoppable: 0, legend: 0 });
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 30 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid January 30 checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > target[k]) throw Error('Invalid January 30 counter ' + k);
        p[k] = v;
    }
    return p;
}
const mask = (p: Progress): number => keys.reduce((m, k, i) => m | (p[k] >= target[k] ? 1 << i : 0), 0);
const validMass = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e9;
class January30 {
    private p: Progress;
    private life: Life | null = null;
    private chainEnemy = 0;
    private chainLoss = 0;
    private candidate = false;
    /* frames accepted since the last complete settlement: a break now may have lost a loss */
    private dirty = false;
    /* R30-2: settled: the last break came right after a complete settlement; lastSeq: the last accepted update */
    private settled = false;
    private lastSeq = 0;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    private drop(): void { this.chainEnemy = 0; this.chainLoss = 0; this.candidate = false; this.settled = false; }
    /* A break right after a complete settlement (a stall) keeps the chain; any other break drops it. */
    resetContinuity(): void { if (this.dirty) this.drop(); else this.settled = true; this.dirty = false; }
    /* combat.accounting: every loss of the chain so far was delivered, so its efficiency candidate holds */
    settle(): number {
        if (this.candidate) this.p.unstoppable = 1;
        this.candidate = false; this.dirty = false;
        return mask(this.p);
    }
    acceptMask(f: TrophyDayFrame): number {
        const w = f.world, r = f.rank, combat = f.combat;
        if (!w || !r || r.listed === undefined || r.outside === undefined || !combat) throw Error('Missing January 30 evidence');
        if (!validMass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 ||
            !Number.isSafeInteger(r.epoch) || r.epoch < 0 || !Number.isSafeInteger(r.listed) || r.listed < 0 || !Number.isSafeInteger(r.population) || r.population < 0 ||
            (r.rank !== null && (!Number.isSafeInteger(r.rank) || r.rank < 1)) || combat.length > 4096) throw Error('Invalid January 30 evidence');
        const victims = new Set<string>(), eaten: number[] = [];
        let unsafe = !A.validOwnership(f), lost = 0;
        for (const e of combat) {
            if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || victims.has(e.victim) || !validMass(e.mass) || e.mass <= 0)
                throw Error('Invalid January 30 combat');
            victims.add(e.victim);
            if (e.kind === 'enemy') {
                if (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner)) unsafe = true;
                else eaten.push(e.mass);
            } else if (e.kind === 'loss') {
                if (e.victimOwner !== f.localLife || !A.independent(f, e.eaterOwner)) unsafe = true;
                else lost += e.mass;
            } else if (e.kind === 'unknown-loss') {
                if (e.victimOwner !== f.localLife || e.eaterOwner !== null) unsafe = true;
                else lost += e.mass;
            } else if (e.kind === 'merge') { if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife) unsafe = true; }
            else throw Error('Unknown January 30 combat kind');
        }
        if (r.fresh && r.rank !== null && r.owner !== f.localLife) unsafe = true;
        if (!this.life || this.life.id !== f.life) { this.drop(); this.life = { id: f.life, enemy: 0, cells3000: 0 }; }
        this.dirty = true;
        // R30-2: anything between the settled boundary and this update (an incomplete update) is no continuation
        if (this.settled && f.seq !== this.lastSeq + 2) this.drop();
        this.settled = false; this.lastSeq = f.seq;
        // A frame the day cannot attribute ends the chain and its candidate (no positive credit).
        if (unsafe) { this.drop(); return mask(this.p); }
        const L = this.life, p = this.p;
        let enemy = 0;
        for (const m of eaten) {
            enemy += m;
            if (m >= 500) p.cells500 = Math.min(target.cells500, p.cells500 + 1);
            if (m >= 1000) p.cells1000 = Math.min(target.cells1000, p.cells1000 + 1);
            if (m >= 3000) L.cells3000++;
            if (m >= 5000) p.cells5000 = Math.min(target.cells5000, p.cells5000 + 1);
        }
        L.enemy = Math.min(1e12, L.enemy + enemy);
        // Slot 4: 50,000 enemy mass at 5:1 or better in one chain of completely settled stretches of a life.
        this.chainEnemy = Math.min(1e12, this.chainEnemy + enemy); this.chainLoss = Math.min(1e12, this.chainLoss + lost);
        if (this.chainEnemy >= CHAIN_ENEMY && this.chainEnemy >= EFFICIENCY * this.chainLoss) this.candidate = true;
        // Slot 5: 100,000 enemy mass and ten cells of 3,000+ in one life, then first place.
        const first = r.fresh && r.rank === 1 && r.listed >= 10 && w.count > 0;
        if (first && L.enemy >= LEGEND_ENEMY && L.cells3000 >= LEGEND_CELLS) p.legend = 1;
        return mask(p);
    }
    /* r4 (DC-C05): the chain and life totals running now, read only; nothing here is stored or changes a rule */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const row = (id: string, label: string, current: number, target: number, unit: string): TrophyObjective =>
            ({ id, label, current, target, done: false, unit });
        switch (slot) {
            case 4: return this.p.unstoppable ? [] : [
                row('unstoppable-enemy', 'Enemy mass in this chain', this.chainEnemy, CHAIN_ENEMY, 'mass'),
                row('unstoppable-loss', 'Losses in this chain (at most a fifth)', this.chainLoss, Math.floor(Math.max(CHAIN_ENEMY, this.chainEnemy) / EFFICIENCY), 'mass'),
                row('unstoppable-claim', 'Reached, waiting for the loss check', this.candidate ? 1 : 0, 1, 'count')];
            case 5: return this.p.legend ? [] : [
                row('legend-enemy', 'Enemy mass this life', this.life ? this.life.enemy : 0, LEGEND_ENEMY, 'mass'),
                row('legend-cells', 'Enemy cells of 3,000+ this life', this.life ? this.life.cells3000 : 0, LEGEND_CELLS, 'count')];
            default: return [];
        }
    }
}
const capabilities = ['combat.accounting', 'combat.eats', 'interference', 'lifecycle', 'ownership', 'rank.fresh', 'source.agario.live', 'world.mass'];
const labels: readonly string[] = ['Enemy cells of 500+ mass', 'Enemy cells of 1,000+ mass', 'Enemy cells of 5,000+ mass',
    'Unstoppable lives (50,000 enemy mass at 5:1)', 'Apex legend lives'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-30', revision: 4, schema: 1, capabilities, revisions: { 'rank.fresh': 2 },
    // R30-2: revision 2 progress means the same here (thresholds and keys unchanged): it carries over (SDK 1.11.1);
    // revision 1 progress does not (its slot 2 differs) and starts fresh as in revision 2
    // DC-C05: revision 3 progress means the same in revision 4: it carries over as it is
    migrate: c => c.revision === 2 || c.revision === 3 ? restore(c.data) : undefined,
    create: initial => new January30(initial), restore, project: f => f,
    settle: m => (m as January30).settle(),
    attempt: (m, slot) => (m as January30).attempt(slot),
    objectives: (p, slot) => {
        const k = keys[slot - 1]!, current = p[k], goal = target[k];
        return [{ id: k.toLowerCase(), label: labels[slot - 1]!, current, target: goal, done: current >= goal, unit: 'count' }];
    }
}));
})();
