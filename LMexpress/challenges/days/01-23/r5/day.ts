/* Day 23, revision 5 (#238 review DC-R06). Revision 4 is kept as released, superseded. Revision 4 checked only the
 * update's earliest pointer input against the run's last one and then took the update's time as the run's last
 * pointer input, so a late update carrying one pointer input sent 15 s before it kept a run through 15 s without a
 * pointer input. Revision 5 keeps the actual send time of the run's last pointer input and checks every interval in
 * order of send time: from the run's last pointer input to the update's first, between the update's pointer inputs,
 * and from its last one to the update's time. Any interval over 10 s ends the run (exactly 10 s keeps it); a pointer
 * input after such an interval starts a new run at the update's time, which counts after 3 s as before. Only pointer
 * inputs sent at or before the update's time keep or start a run. A keyboard input still ends the run; every other
 * rule, threshold, key, attempt row and schema 1 unchanged; a revision 4 checkpoint (and one of revisions 1 to 3) is
 * migrated as it is. */
/* Day 23, revision 4 (#238 MATRIX F11). Revision 3 is kept as released, superseded. A control run ends after "ten
 * seconds without a pointer input". Revision 3 measured those 10 s to the update's time before reading the update's
 * own inputs, so an update arriving more than 10 s after the run's last pointer input (a settled stall longer than
 * 10 s) ended the run even when it carried pointer inputs sent within 10 s of that last one (the inputs made during a
 * stall arrive with the late update). Revision 4 measures them to the update's earliest pointer input sent at or
 * before the update's time, and to the update's time when it carries none. A keyboard input still ends the run; every
 * other rule, threshold, key, attempt row and schema 1 unchanged; a revision 3 checkpoint (and one of revisions 1
 * and 2) is migrated as it is. */
/* Day 23, revision 3 (#238 DC-C05). Revision 2 is kept as released, superseded. The attempt running now is shown
 * after the durable rows (contract 1.12.0 `attempt`), display only: never stored, never a completed stage:
 * - slot 3: the cells merged so far in the running four-to-one merge (0 until four cells were observed in a
 *   counting run; 0 again wherever the sequence ends: a birth, a hostile loss, a cell gone without a merge, the
 *   run's end);
 * - slot 4: the enemy mass of the running pointer run (what revision 2 already sums for the 10,000);
 * - slot 5: the seconds of the running top-three streak at 20,000 mass (the stalled time of a settled stall is not
 *   counted, as in the rule).
 * Slots 1 and 2 get no row: each capture counts in its own update, and the 3 s settling of a run and the 2 s window
 * of a pointer split's cells are too short to show. Rules, thresholds, keys and schema 1 are unchanged; a revision 1
 * or 2 checkpoint is migrated as it is (its progress means the same).
 */
/* Monthly category 01-23, revision 2: Mobile Legends (#223 batch B4; settled-stall review R23-1). A grouped day
 * (API 3) of the Daily Trophy SDK: rules only, no DOM, network, storage, timer or wall clock. Tests:
 * days/01-23/r2/tests.js. Revision 1 (days/01-23/r1) is kept unchanged; its awards count for revision 2.
 *
 * Revision 2 (R23-1): a stall of the connection that combat.accounting settled complete no longer ends the control
 * run. A stall loses no update (the collector only saw an update arrive late; the inputs made during it arrive with
 * the late update), so the update right after the settled boundary continues the run, its enemy mass, a running
 * four-to-one sequence and the top-three streak. The stalled time is never credited to the streak (its start and its
 * last rank move forward by the stall); the other windows keep running through it. Any other break ends the run as
 * in revision 1. Revision 1 ended it at every stall; the collector's stall limit is 250 ms at the official 40 ms
 * update rate, so the run with 10,000 enemy mass (slot 4) and the three minutes at 20,000 in the top three (slot 5)
 * broke on a real connection. Thresholds and checkpoint unchanged; a revision 1 checkpoint is migrated as it is (its
 * progress means the same).
 *
 * Pointer control (owner decision D13, recommended option (a), pending the owner's confirmation): the day is
 * played the way a touch screen is played, with the finger or, as the equivalent manual path on a desktop, with
 * the mouse or a pen (split and feed on the mouse buttons of the Hotkeys window). The device of each input
 * comes from `observe.input` revision 2 (the trusted input event that caused it, never the screen size, user
 * agent or a fingerprint). A control run of the earning life starts at a touch, mouse or pen input and ends at
 * any keyboard input routed to the earning life, after 10 s without a pointer input, at updates more than 2 s
 * apart, a gap, a reset, ineligibility, a death, an own-unit eat or incomplete input observations. `unknown`
 * (a gamepad, a macro, a script) is no evidence either way: it neither starts nor ends a run. A run counts
 * after it has lasted 3 s (a keyboard split just before the run cannot pay into it). Inputs of other local
 * lives are not the earning player's control and are ignored. Durable progress is the five counters only. */
(function () {
'use strict';
type Key = 'touch' | 'reflex' | 'finger' | 'pocket' | 'legend';
type Progress = Record<Key, number>;
interface Run { readonly start: number; pointer: number; enemy: number }
interface Sequence { count: number }
interface Streak { readonly start: number; rankAt: number }
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['touch', 'reflex', 'finger', 'pocket', 'legend'];
const target: Readonly<Progress> = { touch: 20, reflex: 10, finger: 3, pocket: 1, legend: 1 };
const labels = ['Captures under pointer control', 'Pointer split captures', 'Clean 4-to-1 merges under pointer control', 'Runs with 10,000 enemy mass', 'Three minutes at the top'];
const SETTLE_MS = 3000, POINTER_MS = 10000, MAX_GAP_MS = 2000, BORN_MS = 1000, SPLIT_MS = 2000;
const POCKET_MASS = 10000, LEGEND_MASS = 20000, LEGEND_MS = 180000, RANK_MS = 5000, TOP = 3, LISTED_MIN = 10;
const empty = (): Progress => ({ touch: 0, reflex: 0, finger: 0, pocket: 0, legend: 0 });
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 23 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid January 23 checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > target[k]) throw Error('Invalid January 23 counter ' + k);
        p[k] = v;
    }
    return p;
}
const mask = (p: Progress): number => keys.reduce((m, k, i) => m | (p[k] >= target[k] ? 1 << i : 0), 0);
const validMass = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e9;
const DEVICES: readonly string[] = ['touch', 'mouse', 'pen', 'keyboard', 'unknown'];
class January23 {
    private p: Progress;
    private prevAt: number | null = null;
    private prevIds: Set<string> | null = null;
    private prevCount = -1;
    private run: Run | null = null;
    // own cells born within 1 s of a pointer split: id -> that split's send time
    private born = new Map<string, number>();
    private splits: number[] = [];
    private seq: Sequence | null = null;
    private streak: Streak | null = null;
    /* R23-1: frames accepted since the last complete settlement; settled: the last break was a settled stall */
    private dirty = false;
    private settled = false;
    private lastSeq = 0;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    private drop(): void { this.prevAt = null; this.prevIds = null; this.prevCount = -1; this.settled = false; this.endRun(); }
    /* A break right after a complete settlement (a stall) continues; any other break drops (R23-1). */
    resetContinuity(): void {
        if (this.dirty) this.drop(); else if (this.prevAt !== null) this.settled = true;
        this.dirty = false;
    }
    /* combat.accounting: every update and every loss of the stretch so far was delivered */
    settle(): number { this.dirty = false; return mask(this.p); }
    private endRun(): void { this.run = null; this.born.clear(); this.splits = []; this.seq = null; this.streak = null; }
    private add(k: Key): void { this.p[k] = Math.min(target[k], this.p[k] + 1); }
    acceptMask(f: TrophyDayFrame): number {
        const w = f.world, combat = f.combat, con = f.consumption, r = f.rank, o = f.observed;
        if (!w || !w.cells || w.births === undefined || !combat || !con || !r || !o || !o.inputs || !Array.isArray(o.incomplete)) throw Error('Missing January 23 evidence');
        if (!validMass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 || w.cells.length !== w.count ||
            !Number.isSafeInteger(w.births) || w.births < 0 || w.births > 16 || combat.length > 4096 || con.length > 4096 ||
            o.inputs.length > 4096 || o.incomplete.length > 64 || typeof r.fresh !== 'boolean' ||
            (r.rank !== null && (!Number.isSafeInteger(r.rank) || r.rank < 1)) || !Number.isSafeInteger(r.listed) || (r.listed as number) < 0) throw Error('Invalid January 23 world');
        // Validate the whole frame before any state changes.
        const ids = new Set<string>(), victims = new Set<string>(), captures: { eater: string; mass: number }[] = [];
        let unsafe = !A.validOwnership(f), inputsKnown = true, hostile = false, merges = 0, virus = false, keyboard = false, pointer = false;
        const splitTimes: number[] = [];
        /* r5 (DC-R06): the send times of this update's pointer inputs sent at or before its time */
        const pointerTimes: number[] = [];
        for (const c of w.cells) {
            if (!A.identity(c.id) || ids.has(c.id) || !validMass(c.mass) || c.mass <= 0) throw Error('Invalid January 23 own cell');
            if (c.owner !== f.localLife) unsafe = true;
            ids.add(c.id);
        }
        for (const i of o.inputs) {
            if (!i || (i.action !== 'split' && i.action !== 'eject' && i.action !== 'aim') || !A.identity(i.life) || typeof i.t !== 'number' || !Number.isFinite(i.t) ||
                (i.device !== undefined && !DEVICES.includes(i.device))) throw Error('Invalid January 23 input');
            if (i.life !== f.localLife) continue;
            if (i.device === 'keyboard') keyboard = true;
            else if (i.device === 'touch' || i.device === 'mouse' || i.device === 'pen') {
                if (i.t <= f.at) { pointer = true; pointerTimes.push(i.t); }
                if (i.action === 'split') splitTimes.push(i.t);
            }
        }
        for (const g of o.incomplete as readonly TrophyFamilyGap[]) { if (!g || typeof g.family !== 'string') throw Error('Invalid January 23 family gap'); if (g.family === 'observe.input') inputsKnown = false; }
        for (const e of combat) {
            if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || victims.has(e.victim) || !validMass(e.mass) || e.mass <= 0) throw Error('Invalid January 23 combat');
            victims.add(e.victim);
            if (e.kind === 'enemy') {
                if (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner)) unsafe = true;
                else captures.push({ eater: e.eater, mass: e.mass });
            } else if (e.kind === 'loss') { if (e.victimOwner !== f.localLife || !A.independent(f, e.eaterOwner)) unsafe = true; hostile = true; }
            else if (e.kind === 'unknown-loss') hostile = true;
            else if (e.kind === 'merge') { if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife) unsafe = true; merges++; }
            else throw Error('Unknown January 23 combat kind');
        }
        for (const c of con) {
            if (!validMass(c.mass)) throw Error('Invalid January 23 consumption');
            if (c.kind === 'eat') { if (c.target === 'ownUnit') unsafe = true; else if (c.target === 'virus') virus = true; }
            else if (c.kind === 'own.removed') hostile = true;
            else if (c.kind !== 'loss' && c.kind !== 'merge' && c.kind !== 'own.added') throw Error('Unknown January 23 consumption');
        }
        this.dirty = true;
        // R23-1: the update right after a settled stall's boundary (no message between them) continues the run
        const resumed = this.settled && this.prevAt !== null && f.seq === this.lastSeq + 2;
        // anything between the settled boundary and this update (an incomplete update) is no continuation
        if (this.settled && !resumed) this.drop();
        this.settled = false; this.lastSeq = f.seq;
        const adjacent = this.prevAt !== null && (resumed || f.at - this.prevAt <= MAX_GAP_MS);
        if (unsafe || !inputsKnown || w.count === 0 || !adjacent) this.drop();
        else if (resumed && this.streak && this.prevAt !== null) {
            // the stalled time is never credited to the streak
            const stalled = Math.max(0, f.at - this.prevAt);
            this.streak = { start: this.streak.start + stalled, rankAt: this.streak.rankAt + stalled };
        }
        if (unsafe || !inputsKnown || w.count === 0) return mask(this.p);
        const now = f.at, prevIds = this.prevIds, prevCount = this.prevCount;
        // The control run.
        if (keyboard) this.endRun();
        else {
            // r5 (DC-R06): every interval in order of send time; over 10 s without a pointer input ends the run
            if (pointer) pointerTimes.sort((a, b) => a - b);
            for (const t of pointerTimes) {
                if (this.run && t - this.run.pointer > POINTER_MS) this.endRun();
                if (!this.run) this.run = { start: now, pointer: t, enemy: 0 };
                else if (t > this.run.pointer) this.run.pointer = t;
            }
            if (this.run && now - this.run.pointer > POINTER_MS) this.endRun();
        }
        const run = this.run, settled = run !== null && now - run.start >= SETTLE_MS;
        if (run) {
            // Pointer splits and the cells they create (no virus pop in the same update).
            for (const t of splitTimes) if (t <= now && this.splits.length < 64) this.splits.push(t);
            this.splits = this.splits.filter(t => now - t <= BORN_MS);
            for (const [id, t] of this.born) if (now - t > SPLIT_MS || !ids.has(id)) this.born.delete(id);
            if (prevIds && w.births > 0 && !virus && this.splits.length) {
                const t = this.splits[this.splits.length - 1]!;
                for (const id of ids) if (!prevIds.has(id) && this.born.size < 64) this.born.set(id, t);
            }
        }
        if (settled && run) {
            for (const c of captures) {
                this.add('touch');
                run.enemy += c.mass;
                if (this.born.has(c.eater)) this.add('reflex');
            }
            if (run.enemy >= POCKET_MASS) this.p.pocket = 1;
            // Finger Control: from an observed arrival at four cells to one, natural merges only, no hostile loss.
            if (this.seq) {
                const drop = prevCount - w.count;
                if (hostile || w.births > 0 || drop < 0 || drop !== merges) this.seq = null;
                else if (w.count === 1) { this.add('finger'); this.seq = null; }
            }
            if (!this.seq && w.count === 4 && prevCount >= 0 && prevCount !== 4 && !hostile) this.seq = { count: 4 };
            // Mobile Legend: 20,000 mass and a fresh top three for three minutes.
            const top = r.fresh && r.owner === f.localLife && r.rank !== null && r.rank <= TOP && (r.listed as number) >= LISTED_MIN;
            if (w.mass < LEGEND_MASS || (r.fresh && !top)) this.streak = null;
            else if (this.streak && now - this.streak.rankAt > RANK_MS) this.streak = null;
            if (top && w.mass >= LEGEND_MASS) { if (!this.streak) this.streak = { start: now, rankAt: now }; else this.streak.rankAt = now; }
            if (this.streak && now - this.streak.start >= LEGEND_MS) { this.p.legend = 1; this.streak = null; }
        } else { this.seq = null; this.streak = null; }
        this.prevIds = ids; this.prevCount = w.count; this.prevAt = now;
        return mask(this.p);
    }
    /* r3 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const row = (id: string, label: string, current: number, goal: number, unit: string): TrophyObjective =>
            ({ id, label, current, target: goal, done: false, unit });
        switch (slot) {
            case 3: return this.p.finger >= target.finger ? [] : [
                row('finger-merged', 'Cells merged in this four-to-one merge', this.seq ? Math.max(0, 4 - this.prevCount) : 0, 3, 'count')];
            case 4: return this.p.pocket >= target.pocket ? [] : [
                row('pocket-run', 'Enemy mass in this pointer run', this.run ? Math.floor(this.run.enemy) : 0, POCKET_MASS, 'mass')];
            case 5: return this.p.legend >= target.legend ? [] : [
                row('legend-streak', 'Current top-three streak at 20,000 mass',
                    this.streak && this.prevAt !== null ? Math.floor(Math.max(0, this.prevAt - this.streak.start) / 1000) : 0, LEGEND_MS / 1000, 'seconds')];
            default: return [];
        }
    }
}
const capabilities = ['combat.accounting', 'combat.eats', 'consumption.own', 'interference', 'lifecycle', 'merge.natural', 'observe.input', 'ownership', 'rank.fresh', 'source.agario.live', 'world.cells'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-23', revision: 5, schema: 1, capabilities, revisions: { 'observe.input': 2, 'rank.fresh': 2 },
    create: initial => new January23(initial), restore, project: f => f,
    settle: m => (m as January23).settle(),
    // revision 1 to 4 progress means the same here (thresholds and keys unchanged): it carries over (SDK 1.11.1)
    migrate: c => restore(c.data),
    objectives: (p, slot) => {
        const k = keys[slot - 1]!, current = p[k], goal = target[k];
        return [{ id: k, label: labels[slot - 1]!, current, target: goal, done: current >= goal, unit: 'count' }];
    },
    attempt: (m, slot) => (m as January23).attempt(slot)
}));
})();
