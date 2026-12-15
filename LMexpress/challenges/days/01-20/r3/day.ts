/* Day 20, revision 3 (#238 DC-C05). Revision 2 is kept as released, superseded. Revision 3 shows the attempt
 * running now after each unfinished trial's durable row (contract 1.12.0 `attempt`), read only:
 * - slot 1: the sectors held this life;
 * - slot 3: the sectors with 1,000 enemy mass this life;
 * - slot 4: the outer sectors held in the running circuit and the circuit time used (10 minutes at most);
 * - slot 5: the circuit and then the centre held this life (two phases), the enemy mass of this life and the
 *   sectors with 1,000 enemy mass this life (the fresh top three that ends the trial is a single update).
 * Slot 2 counts every corner capture at its update and has no attempt row. The 5 s sector hold in progress is not
 * shown: it lasts about 5 s and would only flash. No new field: the rows read the life accumulations, the circuit
 * and the time of the last update. They are never stored, never a completed stage, and restart at 0 wherever the
 * rules restart the attempt (the circuit at any break other than a settled stall, below 3,000 mass, a wrong step
 * or after 10 minutes; the life accumulations at a new life or source revision). Rules, thresholds, keys and
 * schema 1 are unchanged; a revision 2 checkpoint is migrated as it is, and a revision 1 checkpoint still is.
 */
/* Monthly category 01-20, revision 2: Territorial Control (#223 batch B4; settled-stall review R20-1). A grouped
 * day (API 3) of the Daily Trophy SDK: rules only, no DOM, network, storage, timer or wall clock. Tests:
 * days/01-20/r2/tests.js. Revision 1 (days/01-20/r1) is kept unchanged; its awards count for revision 2.
 *
 * Revision 2 (R20-1): a stall of the connection that combat.accounting settled complete no longer ends the outer
 * circuit. A stall loses no update (the collector only saw an update arrive late), so the update right after the
 * settled boundary continues the circuit (its ten minutes still run through the stall); the sector hold in
 * progress restarts there, so the stalled time never counts toward a 5 s hold. Any other break ends holds and
 * circuits as in revision 1. Revision 1 ended the circuit at every stall; the collector's stall limit is 250 ms at
 * the official 40 ms update rate, so the World Traveller circuit (about 270-360 s of travel) and with it Master of
 * the Map broke on a real connection. Thresholds and checkpoint unchanged; a revision 1 checkpoint is migrated as
 * it is (its progress means the same).
 *
 * Positions are canonical map coordinates: `observe.own-cells` and `observe.consumption` positions placed on the
 * map with the server border of `observe.source` revision 2 ((x - (minX + maxX) / 2) * 14142.135623730952 /
 * (maxX - minX), y alike), never the screen, camera, rotation or minimap. The map is cut into 3 x 3 sectors
 * (0 1 2 / 3 4 5 / 6 7 8). The player's position is the mass-weighted centre of the earning life's own cells;
 * a capture's position is the eating cell's position before the eat (the matching `observe.consumption` eat).
 * A position within 300 units of an inner sector line is in no sector (no standing on a border, no split-jump
 * flicker). A sector is held after 5 s of committed updates in it without leaving it; updates more than 2 s
 * apart, a gap, a reset, ineligibility, a death, an own-unit eat, incomplete own-cell, consumption or source
 * observations, an unknown border and a new source revision end every running hold and circuit. Life
 * accumulations (sectors held, enemy mass per sector) continue across gaps of the same life token and source
 * revision. Durable progress is the counters only. */
(function () {
'use strict';
type Key = 'explorer' | 'patrolA' | 'patrolB' | 'patrolC' | 'patrolD' | 'hunter' | 'traveller' | 'master';
type Progress = Record<Key, number>;
interface Circuit { readonly start: number; dir: number; steps: number; last: number }
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['explorer', 'patrolA', 'patrolB', 'patrolC', 'patrolD', 'hunter', 'traveller', 'master'];
const PATROL = 3;
const target: Readonly<Progress> = { explorer: 1, patrolA: PATROL, patrolB: PATROL, patrolC: PATROL, patrolD: PATROL, hunter: 1, traveller: 1, master: 1 };
const corners: readonly Key[] = ['patrolA', 'patrolB', 'patrolC', 'patrolD'];
const CORNER_SECTORS: readonly number[] = [0, 2, 6, 8];
const cornerNames = ['North-west corner captures', 'North-east corner captures', 'South-west corner captures', 'South-east corner captures'];
const cornerIds = ['patrol-nw', 'patrol-ne', 'patrol-sw', 'patrol-se'];
// the eight outer sectors in ring order (clockwise from the north-west corner)
const RING: readonly number[] = [0, 1, 2, 5, 8, 7, 6, 3];
const WIDTH = 14142.135623730952, MARGIN = 300, HOLD_MS = 5000, MAX_GAP_MS = 2000;
const HUNT_MASS = 1000, CIRCUIT_MS = 600000, CIRCUIT_MASS = 3000, MASTER_ENEMY = 15000, MASTER_SECTORS = 6, TOP = 3, LISTED_MIN = 10;
const empty = (): Progress => ({ explorer: 0, patrolA: 0, patrolB: 0, patrolC: 0, patrolD: 0, hunter: 0, traveller: 0, master: 0 });
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 20 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid January 20 checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > target[k]) throw Error('Invalid January 20 counter ' + k);
        p[k] = v;
    }
    return p;
}
const patrolDone = (p: Progress): boolean => corners.every(k => p[k] >= PATROL);
const mask = (p: Progress): number => (p.explorer ? 1 : 0) | (patrolDone(p) ? 2 : 0) | (p.hunter ? 4 : 0) | (p.traveller ? 8 : 0) | (p.master ? 16 : 0);
const validMass = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1e9;
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1e9;
type Border = Readonly<{ minX: number; minY: number; maxX: number; maxY: number }>;
// the sector of a raw position, or -1 near an inner line or off the map
function sector(b: Border, x: number, y: number): number {
    const third = WIDTH / 3, half = WIDTH / 2;
    const cx = (x - (b.minX + b.maxX) / 2) * WIDTH / (b.maxX - b.minX) + half, cy = (y - (b.minY + b.maxY) / 2) * WIDTH / (b.maxY - b.minY) + half;
    if (cx < -MARGIN || cy < -MARGIN || cx > WIDTH + MARGIN || cy > WIDTH + MARGIN) return -1;
    const col = Math.min(2, Math.max(0, Math.floor(cx / third))), row = Math.min(2, Math.max(0, Math.floor(cy / third)));
    for (const line of [third, 2 * third]) if (Math.abs(cx - line) < MARGIN || Math.abs(cy - line) < MARGIN) return -1;
    return row * 3 + col;
}
class January20 {
    private p: Progress;
    private prevAt: number | null = null;
    private here = -1;
    private since = 0;
    private circuit: Circuit | null = null;
    // life accumulations: one life token and one source revision
    private life = '';
    private revision = -1;
    private held = new Set<number>();
    private enemy: number[] = new Array<number>(9).fill(0);
    private total = 0;
    private toured = false;
    private centre = false;
    /* R20-1: frames accepted since the last complete settlement; settled: the last break was a settled stall */
    private dirty = false;
    private settled = false;
    private lastSeq = 0;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    private drop(): void { this.prevAt = null; this.here = -1; this.circuit = null; this.settled = false; }
    /* A break right after a complete settlement (a stall) continues; any other break drops (R20-1). */
    resetContinuity(): void {
        if (this.dirty) this.drop(); else if (this.prevAt !== null) this.settled = true;
        this.dirty = false;
    }
    /* combat.accounting: every update of the stretch so far was delivered whole */
    settle(): number { this.dirty = false; return mask(this.p); }
    private newLife(): void { this.held.clear(); this.enemy.fill(0); this.total = 0; this.toured = false; this.centre = false; }
    acceptMask(f: TrophyDayFrame): number {
        const w = f.world, combat = f.combat, con = f.consumption, r = f.rank, o = f.observed;
        if (!w || !combat || !con || !r || !o || !o.ownCells || !o.eats || !o.source || !Array.isArray(o.incomplete)) throw Error('Missing January 20 evidence');
        const src = o.source, b = src.border;
        if (!validMass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > 16 || o.ownCells.length > 16 ||
            combat.length > 4096 || con.length > 4096 || o.eats.length > 4096 || o.incomplete.length > 64 || !Number.isSafeInteger(src.revision) ||
            typeof r.fresh !== 'boolean' || (r.rank !== null && (!Number.isSafeInteger(r.rank) || r.rank < 1)) || !Number.isSafeInteger(r.listed) || (r.listed as number) < 0 ||
            (b !== null && (!finite(b.minX) || !finite(b.minY) || !finite(b.maxX) || !finite(b.maxY) || b.maxX - b.minX < 1 || b.maxY - b.minY < 1))) throw Error('Invalid January 20 world');
        // Validate the whole frame before any state changes.
        let unsafe = !A.validOwnership(f), known = b !== null, mx = 0, my = 0, sum = 0;
        for (const c of o.ownCells) {
            if (!A.identity(c.id) || !finite(c.x) || !finite(c.y) || !validMass(c.mass)) throw Error('Invalid January 20 own cell');
            mx += c.x * c.mass; my += c.y * c.mass; sum += c.mass;
        }
        for (const g of o.incomplete as readonly TrophyFamilyGap[]) {
            if (!g || typeof g.family !== 'string') throw Error('Invalid January 20 family gap');
            if (g.family === 'observe.own-cells' || g.family === 'observe.consumption' || g.family === 'observe.source') known = false;
        }
        const from = new Map<string, readonly [number, number]>();
        for (const e of o.eats) {
            if (!A.identity(e.victim) || (e.eater !== null && !A.identity(e.eater)) || !validMass(e.mass) ||
                (e.ex !== undefined && !finite(e.ex)) || (e.ey !== undefined && !finite(e.ey))) throw Error('Invalid January 20 observed eat');
            if (e.eater !== null && e.ex !== undefined && e.ey !== undefined) from.set(e.victim + '\n' + e.eater, [e.ex, e.ey]);
        }
        const victims = new Set<string>(), kills: { at: string; mass: number }[] = [];
        for (const e of combat) {
            if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || victims.has(e.victim) || !validMass(e.mass) || e.mass <= 0) throw Error('Invalid January 20 combat');
            victims.add(e.victim);
            if (e.kind === 'enemy') {
                if (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner)) unsafe = true;
                else kills.push({ at: e.victim + '\n' + e.eater, mass: e.mass });
            } else if (e.kind === 'loss') { if (e.victimOwner !== f.localLife || !A.independent(f, e.eaterOwner)) unsafe = true; }
            else if (e.kind === 'merge') { if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife) unsafe = true; }
            else if (e.kind !== 'unknown-loss') throw Error('Unknown January 20 combat kind');
        }
        for (const c of con) {
            if (!validMass(c.mass)) throw Error('Invalid January 20 consumption');
            if (c.kind === 'eat' && c.target === 'ownUnit') unsafe = true;
        }
        this.dirty = true;
        // R20-1: the update right after a settled stall's boundary (no message between them) continues the circuit;
        // the hold in progress restarts (the stalled time never counts toward a hold)
        const resumed = this.settled && this.prevAt !== null && f.seq === this.lastSeq + 2;
        // anything between the settled boundary and this update (an incomplete update) is no continuation
        if (this.settled && !resumed) this.drop();
        this.settled = false; this.lastSeq = f.seq;
        if (resumed) this.here = -1;
        if (f.life !== this.life || src.revision !== this.revision) { this.drop(); this.newLife(); this.life = f.life; this.revision = src.revision; }
        if (unsafe || !known || w.count === 0 || sum <= 0 || (this.prevAt !== null && !resumed && f.at - this.prevAt > MAX_GAP_MS)) this.drop();
        if (unsafe || !known || w.count === 0 || sum <= 0 || b === null) return mask(this.p);
        const now = f.at;
        // Captures: the eating cell's sector before the eat.
        for (const k of kills) {
            const pos = from.get(k.at);
            const s = pos ? sector(b, pos[0], pos[1]) : -1;
            this.total += k.mass;
            if (s < 0) continue;
            this.enemy[s] = Math.min(1e9, this.enemy[s]! + k.mass);
            const c = CORNER_SECTORS.indexOf(s);
            if (c >= 0) this.p[corners[c]!] = Math.min(PATROL, this.p[corners[c]!] + 1);
        }
        if (this.enemy.every(m => m >= HUNT_MASS)) this.p.hunter = 1;
        // Holding: the mass-weighted centre stays in one sector for 5 s.
        const s = sector(b, mx / sum, my / sum);
        let heldNow = -1;
        if (s < 0 || s !== this.here) { this.here = s; this.since = now; }
        else if (now - this.since >= HOLD_MS) heldNow = s;
        if (heldNow >= 0) {
            this.held.add(heldNow);
            if (this.held.size === 9) this.p.explorer = 1;
            if (heldNow === 4 && this.toured) this.centre = true;
        }
        // World Traveller: the eight outer sectors held in ring order (either way) within 10 min, 3,000 mass throughout.
        if (w.mass < CIRCUIT_MASS) this.circuit = null;
        else if (heldNow >= 0 && heldNow !== 4) {
            const i = RING.indexOf(heldNow), c = this.circuit;
            if (!c) this.circuit = { start: this.since, dir: 0, steps: 0, last: i };
            else if (i !== c.last) {
                const step = (i - c.last + 8) % 8 === 1 ? 1 : (c.last - i + 8) % 8 === 1 ? -1 : 0;
                if (step === 0 || (c.dir !== 0 && step !== c.dir)) this.circuit = { start: this.since, dir: 0, steps: 0, last: i };
                else { c.dir = step; c.steps++; c.last = i; }
            }
        }
        if (this.circuit && now - this.circuit.start > CIRCUIT_MS) this.circuit = null;
        if (this.circuit && this.circuit.steps >= 7) { this.p.traveller = 1; this.toured = true; this.circuit = null; }
        // Master of the Map: a circuit, then the centre, 15,000 enemy mass with 1,000 in six sectors, then a fresh top three.
        if (this.toured && this.centre && this.total >= MASTER_ENEMY && this.enemy.filter(m => m >= HUNT_MASS).length >= MASTER_SECTORS &&
            r.fresh && r.owner === f.localLife && r.rank !== null && r.rank <= TOP && (r.listed as number) >= LISTED_MIN) this.p.master = 1;
        this.prevAt = now;
        return mask(this.p);
    }
    /* r3 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const row = (id: string, label: string, current: number, target: number, unit: string): TrophyObjective =>
            ({ id, label, current, target, done: false, unit });
        let hunted = 0;
        for (const m of this.enemy) if (m >= HUNT_MASS) hunted++;
        const c = this.circuit;
        switch (slot) {
            case 1: return this.p.explorer ? [] : [row('explorer-held', 'Sectors held this life', this.held.size, 9, 'count')];
            case 2: return [];
            case 3: return this.p.hunter ? [] : [row('hunter-sectors', 'Sectors with 1,000 enemy mass this life', hunted, 9, 'count')];
            case 4: return this.p.traveller ? [] : [
                row('traveller-sectors', 'Outer sectors held in this circuit', c ? c.steps + 1 : 0, 8, 'count'),
                row('traveller-time', 'Circuit time used (10 minutes at most)', c && this.prevAt !== null ? Math.floor(Math.max(0, this.prevAt - c.start) / 1000) : 0, CIRCUIT_MS / 1000, 'seconds')];
            default: return this.p.master ? [] : [
                row('master-phase', 'Circuit, then the centre held, this life', (this.toured ? 1 : 0) + (this.centre ? 1 : 0), 2, 'count'),
                row('master-enemy', 'Enemy mass this life', Math.floor(this.total), MASTER_ENEMY, 'mass'),
                row('master-sectors', 'Sectors with 1,000 enemy mass this life', hunted, MASTER_SECTORS, 'count')];
        }
    }
}
const capabilities = ['combat.accounting', 'combat.eats', 'consumption.own', 'interference', 'lifecycle', 'observe.consumption', 'observe.own-cells', 'observe.source', 'ownership', 'rank.fresh', 'source.agario.live', 'world.mass'];
const labels = ['Lives holding all nine sectors', '', 'Lives with 1,000 enemy mass in every sector', 'Outer circuits within 10 minutes', 'Masters of the map'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-20', revision: 3, schema: 1, capabilities, revisions: { 'observe.source': 2, 'rank.fresh': 2 },
    create: initial => new January20(initial), restore, project: f => f,
    settle: m => (m as January20).settle(),
    // revision 1 and 2 progress means the same here (thresholds and keys unchanged): it carries over (SDK 1.11.1)
    migrate: c => restore(c.data),
    attempt: (m, slot) => (m as January20).attempt(slot),
    objectives: (p, slot) => {
        /* objective ids follow the SDK's row rule (lower case, digits, - and _): the checkpoint keys patrolA-D are not ids */
        if (slot === 2) return corners.map((k, i) => ({ id: cornerIds[i]!, label: cornerNames[i]!, current: p[k], target: PATROL, done: p[k] >= PATROL, unit: 'count' }));
        const k = (['explorer', '', 'hunter', 'traveller', 'master'] as const)[slot - 1] as Key;
        return [{ id: k, label: labels[slot - 1]!, current: p[k], target: 1, done: p[k] >= 1, unit: 'count' }];
    }
}));
})();
