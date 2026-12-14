/* January 4, revision 3 (#238 DC-R01, MATRIX.md F1). Revisions 1 and 2 are kept as released, superseded. Revision 2
 * ended a reversal at any eat of an own cell or of the attacker, and dropped a pending split or declined a
 * fragmentation batch at any own eat, so eating a pellet or ejected mass (observe.consumption carries ejected mass;
 * other adapters may carry pellets) voided an otherwise observed reversal, although the mass budget already
 * tolerates small resource gain. Revision 3: a resource eat (victim type food or ejected, no owner, a player eater)
 * by an own cell or by the episode's attacker is neutral: it neither ends the episode (before or after the capture
 * in the same update) nor drops the pending split nor declines the batch. Its mass is still bounded by the
 * unchanged budget checks (the child's mass at the capture against half the start plus the intercepted fragments,
 * the capture against the attacker's mass plus what it was fed, 5% + 16 each), so a large resource gain still
 * earns nothing. Every other eat keeps its revision 2 meaning (player and virus eats, own losses, an eat of or by
 * the root or a fragment, the virus roots). Thresholds, keys and checkpoint (schema 2) unchanged; a revision 2
 * checkpoint is migrated as it is (revision 2 started revision 1 progress afresh; revision 3 keeps that). */
/* January 4, revision 2 (#223 reachability R4-1). Revision 1 (kept as released, superseded) asked the cell that
 * eats a fragment (the attacker) to be larger than your whole pre-split mass S, and your child (born at S/2) to eat
 * it after its fragments: at the server's ~1.25x eat ratio the child had to steal at least four pieces of the
 * opponent's split while the attacker ate one (scan: S = 2,000 / 4,000 / 8,000, four pieces of 550 / 1,100 /
 * 2,200 from a root of 3,300 / 6,600 / 13,200), and the confirmed split had to commit within 350 ms of the batch:
 * the reaction plus the round trip and a server tick admit an estimated 37-60% of reactions at 350 ms, all at
 * 600 ms. Revision 2 keeps the reversal (the observed batch, a confirmed one-cell split, an attacker that ate a
 * fragment, at least two fragments for your child, the capture of that attacker within 2 s):
 * - the attacker, and the capture, are larger than your child was at birth (S/2, r1: S): two stolen pieces can do;
 * - the confirmed split may commit within 600 ms of the batch (r1 350 ms);
 * - Lightning Reflexes: the capture within 1,000 ms of the batch (r1 750 ms);
 * - The Counterattack Legend: one capture totalling 7,500+ (r1 10,000+); Against the Giants and triple unchanged.
 * Revision 1 text follows. */
/* January 4, revision 1: The Art of the Counterattack, a grouped day (API 3) of the Daily Trophy SDK.
 * Staged package (#223 B2), NOT published: manifest.json lists it only after the owner's certification
 * on official FFA captures (INVENTORY.md D15). From the candidate sdk/candidates/01-04-r1 (b43de29cb3),
 * which stays as the candidate record; all maneuver recognition belongs here. The SDK supplies bounded
 * committed observations, not remote player identity, physical split ancestry or server timestamps:
 * a uniquely compatible fragmentation batch is INFERRED, never proven lineage (README.md).
 * No game mutation, clock, DOM, network, timers or persistent identities.
 *
 * Changes from the candidate (INVENTORY.md decision log B2-2): the counters 10/15/10/25/60 become
 * 1 / 2 fast / 2 giant / 3 clean / 6 with 2 triple and 1 huge, because one qualifying reversal needs a
 * nearby opponent's fragmentation batch that the player intercepts; checkpoint schema 2. The
 * recognition rule is unchanged. Tests: days/01-04/r1/tests.js. */
(function () {
'use strict';
const A = DailyTrophies.authoring;
const LIMIT = { rootMass: 3000, roots: 96, births: 32, shrinkers: 8, fresh: 250,
    reaction: 600, duration: 2000, fast: 1000, huge: 7500 } as const;
const caps = { total: 6, fast: 2, giant: 2, clean: 3, triple: 2, huge: 1 } as const;
type Key = keyof typeof caps;
type Progress = { [K in Key]: number };
const keys = Object.keys(caps) as Key[];
const empty = (): Progress => ({ total: 0, fast: 0, giant: 0, clean: 0, triple: 0, huge: 0 });
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 4 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Unexpected checkpoint fields');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > caps[k]) throw Error('Invalid counter ' + k);
        p[k] = v;
    }
    if (keys.some(k => p[k] > p.total)) throw Error('Inconsistent counters');
    return p;
}
function mask(p: Progress): number {
    return (p.total >= 1 ? 1 : 0) | (p.fast >= caps.fast ? 2 : 0) | (p.giant >= caps.giant ? 4 : 0) |
        (p.clean >= caps.clean ? 8 : 0) | (p.total >= caps.total && p.triple >= caps.triple && p.huge >= caps.huge ? 16 : 0);
}
function objectives(p: Progress, slot: TrophySlot): readonly TrophyObjective[] {
    const row = (k: Key, label: string, target: number): TrophyObjective =>
        ({ id: k, label, current: Math.min(p[k], target), target, done: p[k] >= target, unit: 'count' });
    switch (slot) {
        case 1: return [row('total', 'Observed reverse tricksplits', 1)];
        case 2: return [row('fast', 'Reversals within 1,000 ms of observed fragmentation', caps.fast)];
        case 3: return [row('giant', 'Captured 5,000+ and twice starting mass', caps.giant)];
        case 4: return [row('clean', 'Reversals without own-cell loss', caps.clean)];
        case 5: return [row('total', 'Observed reverse tricksplits', caps.total), row('triple', 'Captured over triple starting mass', caps.triple),
            row('huge', 'Captured at least 7,500 mass', caps.huge)];
    }
}
interface Point { id: string; x: number; y: number; r: number; mass: number; at: number }
interface Split { at: number; child: string; mass: number }
interface Shrink { old: Point; now: Point }
interface Episode {
    at: number; root: string; fragments: Set<string>; split: Split | null;
    attacker: string | null; attackerBefore: number; fed: number; intercepted: number; count: number;
    dirty: boolean;
}
type Frame = TrophyDayFrame;
const distance2 = (a: Point, b: { x: number; y: number }): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 1e9;
function point(d: TrophyCellDelta, at: number): Point | null {
    if (!positive(d.mass) || !positive(d.r) || typeof d.x !== 'number' || !Number.isFinite(d.x) ||
        typeof d.y !== 'number' || !Number.isFinite(d.y) || !A.identity(d.id)) return null;
    return { id: d.id, x: d.x, y: d.y, r: d.r, mass: d.mass, at };
}
/* r3 (F1): resource consumption, never combat: a pellet or ejected mass (no owner) eaten by a player cell */
function resource(x: TrophyObservedEat): boolean {
    return (x.victimType === 'food' || x.victimType === 'ejected') && x.victimOwner === null && x.eaterType === 'player' && x.eater !== null;
}
function near(p: Point, own: readonly TrophyCellState[]): boolean {
    return own.some(c => distance2(p, c) <= (2500 + p.r + c.r) ** 2);
}
function compatible(s: Shrink, b: Point): boolean {
    return b.id !== s.old.id && Math.abs(b.mass - s.now.mass) <= Math.max(12, s.now.mass * .20) &&
        distance2(b, s.old) <= (4 * s.old.r + 200) ** 2;
}
class January04 {
    private p: Progress;
    private roots = new Map<string, Point>();
    private virusRoots = new Map<string, number>();
    private split: Split | null = null;
    private episode: Episode | null = null;
    constructor(initial: unknown = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    resetContinuity(): void { this.roots.clear(); this.virusRoots.clear(); this.split = null; this.episode = null; }
    private increment(k: Key): void { if (this.p[k] < caps[k]) this.p[k]++; }

    /* Only a bounded nearby cache of large remote cells. No world scan, no player-name matching.
     * Each candidate must account for its mass in one committed batch; ambiguity loses credit.
     * Multiple batches or unobserved lineage are deliberately not invented. */
    private fragments(f: Frame, own: readonly TrophyCellState[], deltas: readonly TrophyCellDelta[]): Episode | null {
        const births: Point[] = [], shrinkers: Shrink[] = [];
        let overflow = false;
        for (const [id, old] of this.roots) if (f.at - old.at > LIMIT.fresh) this.roots.delete(id);
        for (const d of deltas) {
            if (d.type !== 'player') continue;
            if (d.owner !== null || d.change === 'removed' || d.change === 'eaten') {
                this.roots.delete(d.id); continue;
            }
            const old = this.roots.get(d.id);
            if (!old && d.change !== 'add' && (!d.mass || d.mass < LIMIT.rootMass)) continue;
            const n = point(d, f.at);
            if (!n) { this.roots.delete(d.id); continue; }
            if (d.change === 'update' && old && old.mass >= LIMIT.rootMass && n.mass <= old.mass * .35 &&
                near(old, own) && !this.virusRoots.has(old.id)) {
                if (shrinkers.length >= LIMIT.shrinkers) overflow = true; else shrinkers.push({ old, now: n });
            }
            if (d.change === 'add' && near(n, own)) {
                if (births.length >= LIMIT.births) overflow = true; else births.push(n);
            }
            if (n.mass >= LIMIT.rootMass && near(n, own)) {
                if (!this.roots.has(n.id) && this.roots.size >= LIMIT.roots) overflow = true;
                else this.roots.set(n.id, n);
            } else this.roots.delete(n.id);
        }
        if (overflow) { this.resetContinuity(); return null; }
        if (this.episode || !shrinkers.length || births.length < 3) return null;
        let found: Episode | null = null;
        for (const s of shrinkers) {
            const b = births.filter(n => compatible(s, n));
            if (b.length < 3 || b.length > 15 || new Set(b.map(n => n.id)).size !== b.length) continue;
            if (b.some(n => shrinkers.some(other => other !== s && compatible(other, n)))) continue;
            const sum = b.reduce((m, n) => m + n.mass, s.now.mass);
            if (Math.abs(sum - s.old.mass) > Math.max(32, s.old.mass * .08)) continue;
            if (found) return null; // two plausible episodes: do not guess
            const prior = this.split && f.at - this.split.at <= LIMIT.reaction ? this.split : null;
            found = { at: f.at, root: s.old.id, fragments: new Set(b.map(n => n.id)), split: prior,
                attacker: null, attackerBefore: 0, fed: 0, intercepted: 0, count: 0, dirty: false };
        }
        return found;
    }

    private consume(f: Frame, e: Episode, eats: readonly TrophyObservedEat[], combat: readonly TrophyCombatEat[],
        deltas: readonly TrophyCellDelta[]): boolean {
        // Combat evidence proves independence of own enemy captures; raw observation alone does not.
        const enemy = new Map<string, TrophyCombatEat>();
        for (const c of combat) {
            if (c.kind === 'unknown-loss') return false;
            if (c.kind === 'loss' && c.victimOwner === f.localLife) {
                if (c.victim === e.split?.child) return false;
                if (this.p.clean < caps.clean) e.dirty = true;
            }
            if (c.kind === 'enemy' && c.eaterOwner === f.localLife && A.independent(f, c.victimOwner)) enemy.set(c.victim, c);
        }
        let complete = false, capture = 0;
        for (const x of eats) {
            const ownEat = x.eaterOwner === f.localLife, ownLoss = x.victimOwner === f.localLife;
            // r3 (F1): an own cell or the attacker eating a pellet or ejected mass; the budget checks bound its mass
            if (resource(x) && (ownEat || (e.attacker !== null && x.eater === e.attacker))) continue;
            if (ownLoss) {
                if (x.victim === e.split?.child || ownEat || !x.eater) return false;
                if (this.p.clean < caps.clean) e.dirty = true;
            }
            if (complete) {
                if (ownEat || ownLoss || x.victim === e.attacker || e.fragments.has(x.victim)) return false;
                continue;
            }
            if (x.eater === e.root && e.fragments.has(x.victim)) return false;
            if (e.fragments.has(x.victim)) {
                if (!e.split || !x.eater || x.victimType !== 'player' || x.eaterType !== 'player' ||
                    !positive(x.mass) || !positive(x.eaterMass)) return false;
                if (ownEat) {
                    const c = enemy.get(x.victim);
                    if (x.eater !== e.split.child || !c || c.eater !== x.eater || c.mass !== x.mass) return false;
                    e.intercepted += x.mass; e.count++;
                } else {
                    if (x.eaterOwner !== null || e.fragments.has(x.eater) || x.eater === e.root ||
                        (e.attacker !== null && e.attacker !== x.eater)) return false;
                    if (e.attacker === null) {
                        if (x.eaterMass <= e.split.mass / 2) return false;
                        e.attacker = x.eater; e.attackerBefore = x.eaterMass;
                    }
                    e.fed += x.mass;
                }
                e.fragments.delete(x.victim);
                continue;
            }
            if (ownEat) {
                const c = enemy.get(x.victim);
                if (!e.split || x.eater !== e.split.child || x.victim !== e.attacker || !c ||
                    c.eater !== x.eater || c.mass !== x.mass || x.victimType !== 'player' ||
                    x.eaterType !== 'player' || !positive(x.eaterMass) || e.count < 2 || !e.fed ||
                    x.mass <= e.split.mass / 2 || x.eaterMass <= x.mass) return false;
                // The intercepted fragments must suffice for the reversal. Do not credit growth
                // dominated by unrelated consumption; tolerate mass rounding and small pellet gain.
                const budget = e.split.mass / 2 + e.intercepted;
                if (x.eaterMass > budget * 1.05 + 16 || x.mass > (e.attackerBefore + e.fed) * 1.05 + 16 ||
                    x.mass < e.attackerBefore * .90) return false;
                complete = true; capture = x.mass;
                continue;
            }
            if (e.attacker && (x.eater === e.attacker || x.victim === e.attacker)) return false;
            if (x.eater && e.fragments.has(x.eater)) return false;
        }
        for (const d of deltas) {
            if ((d.change === 'removed' || d.change === 'eaten') &&
                (e.fragments.has(d.id) || (!complete && d.id === e.attacker) || d.id === e.root)) return false;
        }
        if (!complete) return true;
        if (!e.split || !f.observed?.ownCells?.some(c => c.id === e.split!.child)) return false;
        const total = e.intercepted + capture, base = e.split.mass;
        this.increment('total');
        if (this.p.fast < caps.fast && f.at - e.at <= LIMIT.fast) this.increment('fast');
        if (this.p.giant < caps.giant && total >= 5000 && total >= 2 * base) this.increment('giant');
        if (!e.dirty) this.increment('clean');
        if (this.p.triple < caps.triple && total > 3 * base) this.increment('triple');
        if (this.p.huge < caps.huge && total >= LIMIT.huge) this.increment('huge');
        return false; // one completion per episode
    }

    acceptMask(f: Frame): number {
        if (mask(this.p) === 31) { this.resetContinuity(); return 31; }
        const o = f.observed, w = f.world, own = o?.ownCells, ds = o?.cells, es = o?.eats, cs = f.combat, ss = f.splitInteractions;
        // The SDK validates canonical frames and continuity. This package refuses incomplete
        // observations, unknown ownership, multi-local-life play and its own bounds.
        if (!w || !own || !ds || !es || !cs || !ss || o!.incomplete.length || !A.validOwnership(f) ||
            f.ownedLives.length !== 1 || own.length < 1 || own.length !== w.count ||
            own.length > 16 || ds.length > 512 || es.length > 256 || cs.length > 256 || ss.length > 256) {
            this.resetContinuity(); return mask(this.p);
        }
        if (this.split && f.at - this.split.at > LIMIT.reaction) this.split = null;
        if (this.episode && (f.at - this.episode.at > LIMIT.duration ||
            (!this.episode.split && f.at - this.episode.at > LIMIT.reaction))) this.episode = null;
        let s: Extract<TrophySplitInteraction, { kind: 'split' }> | null = null;
        for (const x of ss) if (x.kind === 'split') {
            if (s) { this.resetContinuity(); return mask(this.p); }
            s = x;
        }
        if (s) {
            if (s.owner !== f.localLife || s.beforeCount !== 1 ||
                s.children.length !== 1 || !positive(s.beforeMass) || this.episode?.split) {
                this.resetContinuity(); return mask(this.p);
            }
            this.split = { at: f.at, child: s.children[0], mass: s.beforeMass };
            if (this.episode) this.episode.split = this.split;
        }
        if (this.episode) {
            if (!this.consume(f, this.episode, es, cs, ds)) this.resetContinuity();
            return mask(this.p);
        }
        // Refuse a pre-fragment split whose child or mass history is no longer clean.
        // r3 (F1): an own cell eating a pellet or ejected mass keeps it
        const ownResource = (x: TrophyObservedEat): boolean => x.eaterOwner === f.localLife && resource(x);
        if (this.split && es.some(x => !ownResource(x) && (x.eaterOwner === f.localLife || x.victimOwner === f.localLife))) this.split = null;
        // A remote virus eat can cause a fragmentation-like batch in a later update. Exclude
        // recently observed virus eaters, bounded and transient; a pop is not a donation.
        for (const [id, at] of this.virusRoots) if (f.at - at > 500) this.virusRoots.delete(id);
        for (const x of es) if (x.victimType === 'virus' && x.eaterType === 'player' && x.eaterOwner === null && x.eater) {
            if (!this.virusRoots.has(x.eater) && this.virusRoots.size >= LIMIT.roots) {
                this.resetContinuity(); return mask(this.p);
            }
            this.virusRoots.set(x.eater, f.at);
        }
        // While idle, a reversal starts from one cell and a confirmed single split. Keep only
        // likely nearby roots when one/two own cells are visible, not all other players.
        if (!this.episode && own.length > 2) { this.resetContinuity(); return mask(this.p); }
        const candidate = this.fragments(f, own, ds);
        if (candidate) {
            // New fragments are observed at commit; eats staged before the delta cannot prove
            // consumption AFTER this birth. If there is any involved eat in that batch, decline.
            if (!es.some(x => candidate.fragments.has(x.victim) || x.victim === candidate.root ||
                x.eater === candidate.root || (!ownResource(x) && (x.victimOwner === f.localLife || x.eaterOwner === f.localLife)))) this.episode = candidate;
        }
        return mask(this.p);
    }
}
// All five slots share the same recognition evidence. There is intentionally no pretend
// reduction of a family still needed by another slot. Saturated counters stop their calculations;
// the existing SDK releases all collection when the fifth slot is durably awarded.
const evidence = ['source.agario.live', 'lifecycle', 'ownership', 'world.mass', 'combat.eats',
    'split.confirmed', 'observe.own-cells', 'observe.cell-deltas', 'observe.consumption'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress, Frame>({
    date: '01-04', revision: 3, schema: 2, capabilities: evidence,
    slotCapabilities: [evidence, evidence, evidence, evidence, evidence],
    create: initial => new January04(initial), restore, project: f => f, objectives,
    // revision 2 progress means the same here (rules otherwise, thresholds and keys unchanged): it carries over;
    // a revision 1 checkpoint starts afresh, as it did in revision 2 (which declared no migration)
    migrate: c => c.revision === 2 ? restore(c.data) : undefined
}));
})();
