/* Monthly category 01-21, revision 2: Against the Clock (#223 batch B4; owner decision D5: the Five-Minute
 * Gauntlet candidate of 01-10 folds into this day; settled-stall review R21-1). A grouped day (API 3) of the Daily
 * Trophy SDK: rules only, no DOM, network, storage, timer or wall clock. Tests: days/01-21/r2/tests.js. Revision 1
 * (days/01-21/r1) is kept unchanged; its awards count for revision 2.
 *
 * Revision 2 (R21-1): a stall of the connection that combat.accounting settled complete no longer ends the running
 * attempts. A stall loses no update (the collector only saw an update arrive late), so the update right after the
 * settled boundary continues them; every time limit keeps running through the stall (the clock is never paused, so
 * a stall never helps). Any other break ends them as in revision 1. Revision 1 ended them at every stall; the
 * collector's stall limit is 250 ms at the official 40 ms update rate, so the two-minute starts (slot 1, one attempt
 * per spawn) and the five-minute gauntlet (slot 4, one attempt per spawn) broke on a real connection. Thresholds and
 * checkpoint unchanged; a revision 1 checkpoint is migrated as it is (its progress means the same).
 *
 * Every time limit is measured on the monotonic commit clock (`at`) between committed updates of one
 * continuous stream: never extrapolated, never spanning a gap. Two updates more than 2 s apart, a sequence
 * gap, a reset, ineligibility, a death or feeding from an own unit ends every running attempt. A capture
 * is a `combat.eats` `enemy` record (an independent player's cell, proven by the protocol). Ejected mass
 * eaten during a growth attempt is subtracted from its mass (nobody's feeding is a race). Windows of the
 * same slot never overlap: a credited window is cleared. Durable progress is the five counters only. */
(function () {
'use strict';
type Key = 'fast' | 'rapid' | 'hunter' | 'gauntlet' | 'lightning';
type Progress = Record<Key, number>;
interface SpawnRun { readonly start: number; ejected: number; enemy: number; fast: boolean }
interface Candidate { readonly at: number; readonly mass: number; readonly enemy: number; readonly ejected: number }
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['fast', 'rapid', 'hunter', 'gauntlet', 'lightning'];
const target: Readonly<Progress> = { fast: 3, rapid: 5, hunter: 3, gauntlet: 1, lightning: 1 };
const labels = ['Two-minute starts to 1,000', 'Four-capture bursts in 20 seconds', '3,000 enemy mass in 30 seconds', 'Five-minute gauntlet runs', 'Lightning doublings'];
const MAX_GAP_MS = 2000, SPAWN_MASS = 300;
const FAST_MASS = 1000, FAST_MS = 120000;
const RAPID_CELLS = 4, RAPID_MIN = 100, RAPID_MS = 20000;
const HUNT_MASS = 3000, HUNT_MS = 30000;
const GAUNT_MASS = 10000, GAUNT_ENEMY = 5000, GAUNT_MS = 300000;
const LIGHT_BASE = 5000, LIGHT_MS = 90000, LIGHT_SHARE = 0.75, LIGHT_RANK = 3, LISTED_MIN = 10, LIGHT_STEP_MS = 500, LIGHT_MAX = 256;
const WINDOW_MAX = 256;
const empty = (): Progress => ({ fast: 0, rapid: 0, hunter: 0, gauntlet: 0, lightning: 0 });
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 21 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid January 21 checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > target[k]) throw Error('Invalid January 21 counter ' + k);
        p[k] = v;
    }
    return p;
}
const mask = (p: Progress): number => keys.reduce((m, k, i) => m | (p[k] >= target[k] ? 1 << i : 0), 0);
const validMass = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e9;
class January21 {
    private p: Progress;
    private prevAt: number | null = null;
    private spawn: SpawnRun | null = null;
    private rapid: number[] = [];
    private hunt: { at: number; mass: number }[] = [];
    private huntSum = 0;
    private light: Candidate[] = [];
    private enemyCum = 0;
    private ejectedCum = 0;
    /* R21-1: frames accepted since the last complete settlement; settled: the last break was a settled stall */
    private dirty = false;
    private settled = false;
    private lastSeq = 0;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    private drop(): void {
        this.prevAt = null; this.spawn = null; this.rapid = []; this.hunt = []; this.huntSum = 0;
        this.light = []; this.enemyCum = 0; this.ejectedCum = 0; this.settled = false;
    }
    /* A break right after a complete settlement (a stall) continues; any other break drops (R21-1). */
    resetContinuity(): void {
        if (this.dirty) this.drop(); else if (this.prevAt !== null) this.settled = true;
        this.dirty = false;
    }
    /* combat.accounting: every update of the stretch so far was delivered whole */
    settle(): number { this.dirty = false; return mask(this.p); }
    private add(k: Key): void { this.p[k] = Math.min(target[k], this.p[k] + 1); }
    acceptMask(f: TrophyDayFrame): number {
        const w = f.world, combat = f.combat, con = f.consumption, r = f.rank;
        if (!w || !combat || !con || !r) throw Error('Missing January 21 evidence');
        if (!validMass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 ||
            combat.length > 4096 || con.length > 4096 || typeof r.fresh !== 'boolean' ||
            (r.rank !== null && (!Number.isSafeInteger(r.rank) || r.rank < 1)) ||
            !Number.isSafeInteger(r.listed) || (r.listed as number) < 0 || typeof r.outside !== 'boolean') throw Error('Invalid January 21 world');
        // Validate the whole frame before any state changes.
        const victims = new Set<string>(), captures: number[] = [];
        let unsafe = !A.validOwnership(f), ejected = 0;
        for (const e of combat) {
            if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || victims.has(e.victim) ||
                !validMass(e.mass) || e.mass <= 0) throw Error('Invalid January 21 combat');
            victims.add(e.victim);
            if (e.kind === 'enemy') {
                if (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner)) unsafe = true;
                else captures.push(e.mass);
            } else if (e.kind === 'loss') {
                if (e.victimOwner !== f.localLife || !A.independent(f, e.eaterOwner)) unsafe = true;
            } else if (e.kind === 'merge') {
                if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife) unsafe = true;
            } else if (e.kind !== 'unknown-loss') throw Error('Unknown January 21 combat kind');
        }
        for (const c of con) {
            if (!validMass(c.mass)) throw Error('Invalid January 21 consumption');
            if (c.kind === 'eat') {
                if (c.target === 'ejected') ejected += c.mass;
                else if (c.target === 'ownUnit') unsafe = true;
            } else if (c.kind !== 'loss' && c.kind !== 'merge' && c.kind !== 'own.added' && c.kind !== 'own.removed') throw Error('Unknown January 21 consumption');
        }
        this.dirty = true;
        // R21-1: the update right after a settled stall's boundary (no message between them) continues the attempts
        const resumed = this.settled && this.prevAt !== null && f.seq === this.lastSeq + 2;
        // anything between the settled boundary and this update (an incomplete update) is no continuation
        if (this.settled && !resumed) this.drop();
        this.settled = false; this.lastSeq = f.seq;
        if (unsafe || w.count === 0 || (this.prevAt !== null && !resumed && f.at - this.prevAt > MAX_GAP_MS)) this.drop();
        if (unsafe || w.count === 0) return mask(this.p);
        const now = f.at;
        let enemy = 0;
        for (const m of captures) enemy += m;
        this.enemyCum = Math.min(1e12, this.enemyCum + enemy);
        this.ejectedCum = Math.min(1e12, this.ejectedCum + ejected);
        // Slots 1 and 4: from the first update of a confirmed spawn at 300 or less.
        if (f.spawnConfirmed && w.mass <= SPAWN_MASS) this.spawn = { start: now, ejected: 0, enemy: 0, fast: false };
        else if (this.spawn) { this.spawn.ejected += ejected; this.spawn.enemy += enemy; }
        const s = this.spawn;
        if (s) {
            const elapsed = now - s.start, grown = w.mass - s.ejected;
            if (!s.fast && elapsed <= FAST_MS && grown >= FAST_MASS) { s.fast = true; this.add('fast'); }
            if (elapsed <= GAUNT_MS && grown >= GAUNT_MASS && s.enemy >= GAUNT_ENEMY) this.p.gauntlet = 1;
            if (elapsed > GAUNT_MS) this.spawn = null;
        }
        // Slot 2: four captures of at least 100 within 20 s.
        for (const m of captures) {
            if (m < RAPID_MIN) continue;
            this.rapid.push(now);
            while (this.rapid.length && (now - this.rapid[0]! > RAPID_MS || this.rapid.length > WINDOW_MAX)) this.rapid.shift();
            if (this.rapid.length >= RAPID_CELLS) { this.add('rapid'); this.rapid = []; }
        }
        // Slot 3: 3,000 enemy mass within 30 s.
        if (enemy > 0) {
            this.hunt.push({ at: now, mass: enemy }); this.huntSum += enemy;
            while (this.hunt.length && (now - this.hunt[0]!.at > HUNT_MS || this.hunt.length > WINDOW_MAX)) this.huntSum -= this.hunt.shift()!.mass;
            if (this.huntSum >= HUNT_MASS) { this.add('hunter'); this.hunt = []; this.huntSum = 0; }
        }
        // Slot 5: from any update at 5,000 or more, double within 90 s with 75% of the start from captures,
        // fresh top three of at least ten listed rows at that update.
        while (this.light.length && now - this.light[0]!.at > LIGHT_MS) this.light.shift();
        const top = r.fresh && r.owner === f.localLife && r.rank !== null && r.rank <= LIGHT_RANK && (r.listed as number) >= LISTED_MIN;
        if (top && this.p.lightning === 0) {
            for (const c of this.light) {
                if (w.mass - (this.ejectedCum - c.ejected) >= 2 * c.mass && this.enemyCum - c.enemy >= LIGHT_SHARE * c.mass) { this.p.lightning = 1; break; }
            }
        }
        if (w.mass >= LIGHT_BASE && this.p.lightning === 0) {
            const last = this.light[this.light.length - 1];
            if (!last || now - last.at >= LIGHT_STEP_MS) {
                if (this.light.length >= LIGHT_MAX) this.light.shift();
                this.light.push({ at: now, mass: w.mass, enemy: this.enemyCum, ejected: this.ejectedCum });
            }
        }
        this.prevAt = now;
        return mask(this.p);
    }
}
const capabilities = ['combat.accounting', 'combat.eats', 'consumption.own', 'interference', 'lifecycle', 'ownership', 'rank.fresh', 'source.agario.live', 'world.mass'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-21', revision: 2, schema: 1, capabilities, revisions: { 'rank.fresh': 2 },
    create: initial => new January21(initial), restore, project: f => f,
    settle: m => (m as January21).settle(),
    // revision 1 progress means the same here (thresholds and keys unchanged): it carries over (SDK 1.11.1)
    migrate: c => restore(c.data),
    objectives: (p, slot) => {
        const k = keys[slot - 1]!, current = p[k], goal = target[k];
        return [{ id: k, label: labels[slot - 1]!, current, target: goal, done: current >= goal, unit: 'count' }];
    }
}));
})();
