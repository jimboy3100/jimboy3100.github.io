/* Day 27, revision 2 (#238 DC-C05). Revision 1 is kept as released, superseded. Revision 2 shows the attempt
 * running now after each unfinished trial's durable row (contract 1.12.0 `attempt`), read from the machine's
 * in-memory state at the latest accepted update (never a wall clock):
 * - slot 1: the longest running survival of a threatened fragment whose hostile is not yet credited (seconds of 10);
 * - slot 2: the running four-cell formation hold (seconds of 20);
 * - slot 3: the running fortress hold (seconds of 60) and the different hostiles that threatened its cells (of 3);
 * - slot 4: the longest running survival of a threat not yet countered (seconds of 10) and the time left of the
 *   longest open counter window of a survived threat not yet countered (seconds of 60);
 * - slot 5: the survived threats (of 5) and the enemy mass (of 5,000) of the running guardian run.
 * Every row restarts at 0 wherever the rules drop the attempt (gap, ineligible frame, loss, another cell set).
 * Display only: never stored, never a completed stage. Rules, thresholds, keys and schema 1 are unchanged; a
 * revision 1 checkpoint is migrated as it is. */
/* Monthly category 01-27, revision 1: The Art of Defense (#223 batch B5). A grouped day (API 3) of the Daily
 * Trophy SDK: rules only, no DOM, network, storage, timer or wall clock. Staged, not published
 * (manifest.json is the core owner's). Tests: days/01-27/r1/tests.js.
 *
 * Geometry only from committed observations placed on the map: the day requires observe.source revision 2
 * (contract 1.11.0), whose border is the map border in the frame of every observe.* position. Without a
 * border no position is placed and the frame is ineligible; an own cell whose centre lies outside the border
 * is a position of another frame and the frame is ineligible too; a hostile outside it is no hostile. A new
 * border is a new source revision, which ends every attempt (gap-bounded). Every distance is compared with
 * combined radii (a ratio independent of the frame's scale and centre). A hostile cell is a player cell of
 * the update's cell deltas with no local owner, on official FFA with one local life and no party (so it is
 * another player's cell; nothing is claimed about that player's intent). A threat: a hostile cell, updated in
 * this update, of at least twice the mass of one of the earning life's cells and within two combined radii of
 * it (centre distance <= 2 * (r1 + r2)). An encounter with that hostile incarnation starts at the first
 * threat and ends when it is farther than three combined radii from every own cell, leaves the view, is eaten
 * or was not updated for 2 s; the same incarnation starts a new encounter only after its previous one ended
 * and at least 10 s after it started. The threatened fragment of an encounter is the nearest threatened own
 * cell at its start; it survived the threat when that exact incarnation is still the earning life's 10 s
 * later. Geometry is gap-bounded: a frame more than 1 s after the previous one, another stream, life or
 * source revision, or an incomplete observation family drops every encounter, run and pending survival.
 * Durable progress: five counters. */
(function () {
'use strict';
type Key = 'instinct' | 'formation' | 'fortress' | 'counter' | 'legend';
type Progress = Record<Key, number>;
interface Point { readonly id: string; readonly x: number; readonly y: number; readonly r: number; readonly mass: number; readonly t: number }
interface Encounter { readonly id: number; readonly start: number; ended: boolean }
interface Survival { readonly encounter: number; readonly hostile: string; readonly cell: string; readonly start: number }
interface Window { readonly hostile: string; readonly until: number }
interface Formation { readonly ids: ReadonlySet<string>; readonly start: number }
interface Fortress { readonly ids: ReadonlySet<string>; readonly start: number; readonly hostiles: Set<string> }
interface Legend { readonly start: number; readonly hostiles: Set<string>; enemy: number }
interface Border { readonly minX: number; readonly minY: number; readonly maxX: number; readonly maxY: number }
interface Prior { readonly at: number; readonly count: number; readonly revision: number; readonly life: string; readonly stream: string }
const A = DailyTrophies.authoring, L = DailyTrophies.limits;
const keys: readonly Key[] = ['instinct', 'formation', 'fortress', 'counter', 'legend'];
const target: Readonly<Progress> = { instinct: 5, formation: 3, fortress: 1, counter: 5, legend: 1 };
const capabilities = ['combat.eats', 'consumption.own', 'interference', 'lifecycle', 'merge.natural', 'observe.cell-deltas', 'observe.own-cells',
    'observe.party', 'observe.source', 'observe.units', 'ownership', 'source.agario.live', 'world.cells', 'world.interval', 'world.mass'];
const RATIO = 2, ZONE = 2, CLEAR = 3, STALE_MS = 2000, COOLDOWN_MS = 10000, PRESERVE_MS = 10000;
const FORMATION_CELLS = 4, FORMATION_MS = 20000, FORTRESS_CELLS = 8, FORTRESS_MS = 60000, FORTRESS_THREATS = 3;
const COUNTER_MS = 60000, LEGEND_CELLS = 8, LEGEND_MASS = 10000, LEGEND_THREATS = 5, LEGEND_ENEMY = 5000;
const HOSTILES_MAX = 128, ENCOUNTERS_MAX = 64, PENDING_MAX = 32;
const empty = (): Progress => ({ instinct: 0, formation: 0, fortress: 0, counter: 0, legend: 0 });
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 27 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid January 27 checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > target[k]) throw Error('Invalid January 27 counter ' + k);
        p[k] = v;
    }
    return p;
}
const mask = (p: Progress): number => keys.reduce((m, k, i) => m | (p[k] >= target[k] ? 1 << i : 0), 0);
const finiteMass = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 1e9;
const distance = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);
/* a centre on the map (observe.source revision 2 border, same frame as every observe.* position) */
const inside = (b: Border, p: { x: number; y: number }): boolean => p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
function point(d: TrophyCellDelta, t: number, b: Border): Point | null {
    const { x, y, r, mass } = d;
    if (x === undefined || y === undefined || r === undefined || mass === undefined ||
        !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || r <= 0 || !finiteMass(mass) || !inside(b, { x, y })) return null;
    return { id: d.id, x, y, r, mass, t };
}
class January27 {
    private p: Progress;
    private prev: Prior | null = null;
    private hostiles = new Map<string, Point>();
    private encounters = new Map<string, Encounter>();
    private serial = 0;
    private pending: Survival[] = [];
    private windows: Window[] = [];
    private formation: Formation | null = null;
    private fortress: Fortress | null = null;
    private legendRun: Legend | null = null;
    /* hostile incarnations already credited (each list stays within its counter's target) */
    private survived = new Set<string>();
    private countered = new Set<string>();
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    resetContinuity(): void {
        this.prev = null; this.hostiles.clear(); this.encounters.clear(); this.pending = []; this.windows = [];
        this.formation = null; this.fortress = null; this.legendRun = null;
    }
    private add(k: Key): void { this.p[k] = Math.min(target[k], this.p[k] + 1); }
    acceptMask(f: TrophyDayFrame): number {
        const w = f.world, o = f.observed, c = f.consumption, combat = f.combat;
        if (!f.eligible || !f.continuity || o?.incomplete.length) { this.resetContinuity(); return mask(this.p); }
        if (!w || !w.cells || w.births === undefined || w.intervalMs === undefined || !o || !o.source || !o.units || !o.ownCells || !o.cells ||
            !o.party || !c || !combat) throw Error('Missing January 27 evidence');
        const src = o.source, interval = w.intervalMs;
        if (!finiteMass(w.mass) || !Number.isSafeInteger(w.count) || w.count < 0 || w.count > L.ownCellsMax || w.cells.length !== w.count ||
            o.ownCells.length !== w.count || !Number.isSafeInteger(w.births) || w.births < 0 || w.births > w.count ||
            !Number.isFinite(interval) || interval < 0 || interval > 1000 || !Number.isSafeInteger(src.revision) || src.revision < 1 ||
            !Number.isSafeInteger(src.cellsMax) || src.cellsMax < 1 || src.cellsMax > L.ownCellsMax) throw Error('Invalid January 27 frame');
        const border = src.border;
        if (border && !(Number.isFinite(border.minX) && Number.isFinite(border.minY) && Number.isFinite(border.maxX) && Number.isFinite(border.maxY) &&
            border.minX < border.maxX && border.minY < border.maxY)) throw Error('Invalid January 27 border');
        if (o.cells.length > L.deltasMax || c.length > L.consumptionMax || combat.length > L.combatMax) throw Error('January 27 bounds exceeded');
        const masses = new Map(w.cells.map(x => [x.id, x.mass]));
        if (masses.size !== w.count || new Set(o.ownCells.map(x => x.id)).size !== w.count ||
            w.cells.some(x => !A.identity(x.id) || x.owner !== f.localLife || !finiteMass(x.mass)) || w.cells.reduce((m, x) => m + x.mass, 0) !== w.mass ||
            o.ownCells.some(x => masses.get(x.id) !== x.mass || !Number.isFinite(x.x) || !Number.isFinite(x.y) || !Number.isFinite(x.r) || x.r <= 0))
            throw Error('Invalid January 27 own cells');
        // Validate the whole frame before any state changes.
        let loss = false, merges = 0, unsafe = false, enemy = 0;
        const captured: string[] = [];
        for (const e of c) {
            if (!finiteMass(e.mass)) throw Error('Invalid January 27 consumption');
            if (e.kind === 'loss' || e.kind === 'own.removed') loss = true;
            else if (e.kind === 'eat' && e.target === 'ownUnit') unsafe = true;
        }
        for (const e of combat) {
            if (!A.identity(e.victim) || !A.identity(e.eater) || !finiteMass(e.mass)) throw Error('Invalid January 27 combat');
            if (e.kind === 'enemy') {
                if (e.eaterOwner !== f.localLife || !A.independent(f, e.victimOwner)) unsafe = true;
                else { enemy += e.mass; captured.push(e.victim); }
            } else if (e.kind === 'merge') {
                if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife) unsafe = true;
                else merges++;
            } else if (e.kind === 'loss' || e.kind === 'unknown-loss') loss = true;
            else throw Error('Unknown January 27 combat kind');
        }
        const unit = o.units[0];
        const eligible = src.game === 'agario' && (src.mode === ':ffa' || src.mode === 'agario.ffa') && A.validOwnership(f) &&
            f.ownedLives.length === 1 && o.units.length === 1 && unit?.life === f.localLife && unit.earning && unit.state === 'alive' &&
            unit.cells === w.count && unit.mass === w.mass && !o.party.token && o.party.relayClaims === 0 && o.party.membership !== 'claimed' &&
            o.party.mode === src.mode && w.count > 0 && w.mass > 0 && !unsafe;
        if (!eligible || !border || !o.ownCells.every(x => inside(border, x))) { this.resetContinuity(); return mask(this.p); }
        const old = this.prev, dt = old ? f.at - old.at : 0;
        const adjacent = !!old && dt >= 0 && dt <= 1000 && Math.abs(interval - dt) < .001 && old.revision === src.revision && old.life === f.life && old.stream === f.stream;
        if (!adjacent) this.resetContinuity();
        this.prev = { at: f.at, count: w.count, revision: src.revision, life: f.life, stream: f.stream };
        const own = o.ownCells, ids = new Set(own.map(x => x.id));
        // Counterdefense: a capture of a hostile whose threat the player survived, before its window closes.
        this.windows = this.windows.filter(x => x.until >= f.at);
        for (const v of captured) {
            if (this.p.counter < target.counter && !this.countered.has(v) && this.windows.some(x => x.hostile === v)) { this.countered.add(v); this.add('counter'); }
            this.windows = this.windows.filter(x => x.hostile !== v);
        }
        // The hostile cache: positions of hostile incarnations, kept until they leave, are eaten or go stale.
        const fresh = new Map<string, Point>();
        for (const d of o.cells) {
            if (d.type !== 'player') continue;
            if (d.change === 'removed' || d.change === 'eaten' || d.owner !== null) { this.hostiles.delete(d.id); fresh.delete(d.id); continue; }
            const h = point(d, f.at, border);
            if (!h) { this.hostiles.delete(d.id); fresh.delete(d.id); continue; }
            if (!this.hostiles.has(h.id) && this.hostiles.size >= HOSTILES_MAX) {
                const first = this.hostiles.keys().next().value;
                if (first !== undefined) this.hostiles.delete(first);
            }
            this.hostiles.delete(h.id); this.hostiles.set(h.id, h); fresh.set(h.id, h);
        }
        for (const v of captured) { this.hostiles.delete(v); fresh.delete(v); }
        for (const [id, h] of this.hostiles) if (f.at - h.t > STALE_MS) this.hostiles.delete(id);
        // Encounters end when the hostile is gone or clear of every own cell.
        for (const [id, e] of this.encounters) {
            if (e.ended) { if (f.at - e.start >= COOLDOWN_MS) this.encounters.delete(id); continue; }
            const h = this.hostiles.get(id);
            if (!h || own.every(x => distance(x, h) > CLEAR * (x.r + h.r))) e.ended = true;
        }
        // Survivals: the exact threatened fragment is still the earning life's after 10 s.
        this.pending = this.pending.filter(s => ids.has(s.cell));
        const done = this.pending.filter(s => f.at - s.start >= PRESERVE_MS);
        this.pending = this.pending.filter(s => f.at - s.start < PRESERVE_MS);
        for (const s of done) {
            if (this.p.instinct < target.instinct && !this.survived.has(s.hostile)) { this.survived.add(s.hostile); this.add('instinct'); }
            if (this.windows.length < PENDING_MAX) this.windows.push({ hostile: s.hostile, until: f.at + COUNTER_MS });
            const g = this.legendRun;
            if (g && s.start >= g.start) g.hostiles.add(s.hostile);
        }
        // New encounters: fresh hostiles that threaten an own cell.
        const started: { hostile: string; cell: string }[] = [];
        for (const h of fresh.values()) {
            let cell: TrophyCellState | null = null, best = Infinity;
            for (const x of own) {
                const d = distance(x, h);
                if (h.mass >= RATIO * x.mass && d <= ZONE * (x.r + h.r) && d < best) { cell = x; best = d; }
            }
            if (!cell || this.encounters.has(h.id)) continue;
            // A crowd beyond the bound starts no further encounter (fewer threats, never more).
            if (this.encounters.size >= ENCOUNTERS_MAX) break;
            this.encounters.set(h.id, { id: ++this.serial, start: f.at, ended: false });
            started.push({ hostile: h.id, cell: cell.id });
            if (this.pending.length < PENDING_MAX) this.pending.push({ encounter: this.serial, hostile: h.id, cell: cell.id, start: f.at });
        }
        const explained = adjacent && !!old && !loss && w.count === old.count + w.births - merges;
        // Protective Formation: the same four cells, no loss, for 20 s from a dangerous encounter.
        let F = this.formation;
        if (F && (!explained || ids.size !== F.ids.size || [...ids].some(x => !F!.ids.has(x)))) F = null;
        if (F && f.at - F.start >= FORMATION_MS) { this.add('formation'); F = null; }
        else if (!F && this.p.formation < target.formation && w.count === FORMATION_CELLS && started.length && !loss)
            F = { ids: new Set(ids), start: f.at };
        this.formation = F;
        // Fortress: at least eight original cells retained 60 s, three encounters with different hostiles.
        let T = this.fortress;
        if (T && (!explained || [...T.ids].filter(x => ids.has(x)).length < FORTRESS_CELLS)) T = null;
        if (!T && this.p.fortress < target.fortress && w.count >= FORTRESS_CELLS && !loss) T = { ids: new Set(ids), start: f.at, hostiles: new Set() };
        if (T) {
            for (const s of started) if (T.ids.has(s.cell)) T.hostiles.add(s.hostile);
            if (f.at - T.start >= FORTRESS_MS && T.hostiles.size >= FORTRESS_THREATS) { this.p.fortress = 1; T = null; }
        }
        this.fortress = T;
        // Guardian Legend: from 8+ cells and 10,000+ mass, no loss, five survived threats and 5,000 enemy
        // mass, until a natural recombination to one cell.
        let G = this.legendRun;
        if (G && !explained) G = null;
        if (G) {
            G.enemy += enemy;
            if (w.count === 1) {
                if (old && old.count > 1 && merges > 0 && w.births === 0 && G.hostiles.size >= LEGEND_THREATS && G.enemy >= LEGEND_ENEMY) this.p.legend = 1;
                G = null;
            }
        }
        if (!G && this.p.legend < target.legend && w.count >= LEGEND_CELLS && w.mass >= LEGEND_MASS && !loss)
            G = { start: f.at, hostiles: new Set(), enemy: 0 };
        this.legendRun = G;
        return mask(this.p);
    }
    /* r2 (DC-C05): the attempt running now at the latest accepted update, read only; nothing here is stored or
     * changes a rule. Every list read here is bounded (PENDING_MAX). */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const row = (id: string, label: string, current: number, target: number, unit: string): TrophyObjective =>
            ({ id, label, current, target, done: false, unit });
        const secs = (ms: number): number => Math.floor(Math.max(0, ms) / 1000);
        const now = this.prev ? this.prev.at : 0;
        /* the longest running survival whose hostile the given credit list does not hold yet */
        const survival = (credited: ReadonlySet<string>): number => {
            let best = 0;
            for (const s of this.pending) if (!credited.has(s.hostile) && now - s.start > best) best = now - s.start;
            return secs(best);
        };
        switch (slot) {
            case 1: return this.p.instinct >= target.instinct ? [] : [
                row('instinct-now', 'Current threatened fragment kept', survival(this.survived), 10, 'seconds')];
            case 2: return this.p.formation >= target.formation ? [] : [
                row('formation-hold', 'Current formation hold', this.formation ? secs(now - this.formation.start) : 0, 20, 'seconds')];
            case 3: return this.p.fortress >= target.fortress ? [] : [
                row('fortress-hold', 'Current fortress hold', this.fortress ? secs(now - this.fortress.start) : 0, 60, 'seconds'),
                row('fortress-threats', 'Threats against the fortress cells', this.fortress ? this.fortress.hostiles.size : 0, 3, 'count')];
            case 4: {
                if (this.p.counter >= target.counter) return [];
                let left = 0;
                for (const x of this.windows) if (x.until >= now && !this.countered.has(x.hostile) && x.until - now > left) left = x.until - now;
                return [
                    row('counter-survive', 'Current threat survival', survival(this.countered), 10, 'seconds'),
                    row('counter-left', 'Time left to capture a survived threat', secs(left), 60, 'seconds')];
            }
            default: return this.p.legend >= target.legend ? [] : [
                row('legend-threats', 'Threats survived in this guardian run', this.legendRun ? this.legendRun.hostiles.size : 0, 5, 'count'),
                row('legend-enemy', 'Enemy mass in this guardian run', this.legendRun ? this.legendRun.enemy : 0, 5000, 'mass')];
        }
    }
}
function objectives(p: Progress, slot: TrophySlot): readonly TrophyObjective[] {
    const row = (id: Key, label: string): TrophyObjective => ({ id, label, current: p[id], target: target[id], done: p[id] >= target[id], unit: 'count' });
    switch (slot) {
        case 1: return [row('instinct', 'Threatened fragments kept 10 seconds')];
        case 2: return [row('formation', 'Four-cell formations kept 20 seconds under threat')];
        case 3: return [row('fortress', 'Eight original cells kept 60 seconds through three threats')];
        case 4: return [row('counter', 'Survived threats captured within 60 seconds')];
        case 5: return [row('legend', 'Guardian run recombined to one cell')];
    }
}
DailyTrophies.registerDay(A.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-27', revision: 2, schema: 1, capabilities, revisions: { 'observe.source': 2 }, create: initial => new January27(initial), restore, project: f => f, objectives,
    // revision 1 progress means the same in revision 2 (published while January 27 is live): it carries over
    migrate: c => restore(c.data),
    attempt: (m, slot) => (m as January27).attempt(slot)
}));
})();
