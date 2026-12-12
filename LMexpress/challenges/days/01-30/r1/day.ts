/* Monthly category 01-30, revision 1: The Ultimate Predator (#223 batch B5). A grouped day (API 3) of the
 * Daily Trophy SDK: rules only, no DOM, network, storage, timer or wall clock. Staged, not published
 * (manifest.json is the core owner's). Tests: days/01-30/r1/tests.js. The category runs only on UTC
 * day 30 of the months that have one.
 *
 * A capture is one enemy player cell (combat.eats kind enemy: an own cell ate an independent player's
 * cell), weighed by its committed mass before the eat; cells, not eliminated players. Life totals belong
 * to the earning life's token: a break loses observations but never adds any, so they continue over a gap
 * of the same life and restart with a new life. Combat efficiency is enemy mass against hostile and
 * unknown losses of one accounting segment (combat.accounting: one stream of the life); it is a candidate
 * at the update where it is reached and becomes progress only when the segment settles complete (every
 * loss delivered), and is dropped at any other break. Ranks are fresh leaderboard ranks of at least ten
 * listed rows. Durable progress: four counters and one best value. */
(function () {
'use strict';
type Key = 'cells500' | 'lifeCells1000' | 'cells5000' | 'unstoppable' | 'legend';
type Progress = Record<Key, number>;
interface Life { readonly id: string; cells1000: number; enemy: number; cells3000: number }
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['cells500', 'lifeCells1000', 'cells5000', 'unstoppable', 'legend'];
const target: Readonly<Progress> = { cells500: 25, lifeCells1000: 10, cells5000: 3, unstoppable: 1, legend: 1 };
const SEGMENT_ENEMY = 50000, EFFICIENCY = 5, LEGEND_ENEMY = 100000, LEGEND_CELLS = 10;
const empty = (): Progress => ({ cells500: 0, lifeCells1000: 0, cells5000: 0, unstoppable: 0, legend: 0 });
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
    private segEnemy = 0;
    private segLoss = 0;
    private candidate = false;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    resetContinuity(): void { this.segEnemy = 0; this.segLoss = 0; this.candidate = false; }
    /* combat.accounting: every loss of the segment was delivered, so its efficiency candidate holds */
    settle(): number {
        if (this.candidate) this.p.unstoppable = 1;
        this.resetContinuity();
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
        if (!this.life || this.life.id !== f.life) { this.resetContinuity(); this.life = { id: f.life, cells1000: 0, enemy: 0, cells3000: 0 }; }
        // A frame the day cannot attribute ends the accounting segment's candidate (no positive credit).
        if (unsafe) { this.resetContinuity(); return mask(this.p); }
        const L = this.life, p = this.p;
        let enemy = 0;
        for (const m of eaten) {
            enemy += m;
            if (m >= 500) p.cells500 = Math.min(target.cells500, p.cells500 + 1);
            if (m >= 1000) L.cells1000++;
            if (m >= 3000) L.cells3000++;
            if (m >= 5000) p.cells5000 = Math.min(target.cells5000, p.cells5000 + 1);
        }
        L.enemy = Math.min(1e12, L.enemy + enemy);
        p.lifeCells1000 = Math.max(p.lifeCells1000, Math.min(target.lifeCells1000, L.cells1000));
        // Slot 4: 50,000 enemy mass at 5:1 or better in one accounting segment (zero losses included).
        this.segEnemy += enemy; this.segLoss += lost;
        if (this.segEnemy >= SEGMENT_ENEMY && this.segEnemy >= EFFICIENCY * this.segLoss) this.candidate = true;
        // Slot 5: 100,000 enemy mass and ten cells of 3,000+ in one life, then first place.
        const first = r.fresh && r.rank === 1 && r.listed >= 10 && w.count > 0;
        if (first && L.enemy >= LEGEND_ENEMY && L.cells3000 >= LEGEND_CELLS) p.legend = 1;
        return mask(p);
    }
}
const capabilities = ['combat.accounting', 'combat.eats', 'interference', 'lifecycle', 'ownership', 'rank.fresh', 'source.agario.live', 'world.mass'];
const labels: readonly string[] = ['Enemy cells of 500+ mass', 'Most enemy cells of 1,000+ mass in one life', 'Enemy cells of 5,000+ mass',
    'Unstoppable segments (50,000 enemy mass at 5:1)', 'Apex legend lives'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-30', revision: 1, schema: 1, capabilities, revisions: { 'rank.fresh': 2 },
    create: initial => new January30(initial), restore, project: f => f,
    settle: m => (m as January30).settle(),
    objectives: (p, slot) => {
        const k = keys[slot - 1]!, current = p[k], goal = target[k];
        return [{ id: k.toLowerCase(), label: labels[slot - 1]!, current, target: goal, done: current >= goal, unit: 'count' }];
    }
}));
})();
