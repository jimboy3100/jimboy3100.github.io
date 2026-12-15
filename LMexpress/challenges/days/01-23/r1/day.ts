/* Monthly category 01-23, revision 1: Mobile Legends (#223 batch B4). A grouped day (API 3) of the Daily Trophy
 * SDK: rules only, no DOM, network, storage, timer or wall clock. Staged, not published (manifest.json is the
 * core owner's). Tests: days/01-23/r1/tests.js.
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
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    resetContinuity(): void { this.prevAt = null; this.prevIds = null; this.prevCount = -1; this.endRun(); }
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
                pointer = true;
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
        const adjacent = this.prevAt !== null && f.at - this.prevAt <= MAX_GAP_MS;
        if (unsafe || !inputsKnown || w.count === 0 || !adjacent) this.resetContinuity();
        if (unsafe || !inputsKnown || w.count === 0) return mask(this.p);
        const now = f.at, prevIds = this.prevIds, prevCount = this.prevCount;
        // The control run.
        if (keyboard) this.endRun();
        else if (this.run && now - this.run.pointer > POINTER_MS) this.endRun();
        if (!keyboard && pointer) { if (!this.run) this.run = { start: now, pointer: now, enemy: 0 }; else this.run.pointer = now; }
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
}
const capabilities = ['combat.eats', 'consumption.own', 'interference', 'lifecycle', 'merge.natural', 'observe.input', 'ownership', 'rank.fresh', 'source.agario.live', 'world.cells'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-23', revision: 1, schema: 1, capabilities, revisions: { 'observe.input': 2, 'rank.fresh': 2 },
    create: initial => new January23(initial), restore, project: f => f,
    objectives: (p, slot) => {
        const k = keys[slot - 1]!, current = p[k], goal = target[k];
        return [{ id: k, label: labels[slot - 1]!, current, target: goal, done: current >= goal, unit: 'count' }];
    }
}));
})();
