/* January 3, revision 2 (#223 reachability R3-1). Revision 1 (kept as released, superseded) asked every capture's
 * target to be larger than the whole pre-split mass S: the child is born at S/2 and the server lets a cell eat
 * another only at about 1.25x its mass, so within 1 s the child had to gain more than 0.75 S from at least two
 * player cells each edible in turn (for S = 4,000: a 1,600 and a 1,400 in line, then a 4,000+ cell). Slots 3 and 5
 * (targets of 2 S / 3 S, 10,000+) needed gains of 2-3.25 S in one second. And the child's growth budget allowed
 * only one mass per fragment plus two: a split flight of about 780 units sweeps an estimated 7-14 pellets of 1-4
 * mass in an ordinary field, so most real chains ended on pellets. Revision 2 keeps the chain (one-cell start,
 * confirmed split, the same child eats at least two player cells within 1,000 ms, then a target of 2,000+ in a
 * later update, both own cells alive):
 * - a target is larger than the child was at birth (r1: larger than the whole starting mass), so the chain is
 *   what made the capture possible;
 * - the child may also grow by 20 + 2% of its birth mass that the evidence does not name (pellets); the fragments
 *   alone must still explain being larger than the target, and Flawless Execution still allows nothing else;
 * - Giant Slayer: 3,000+ and at least 1.5x the child's birth mass; slot 5: eight captures, three larger than the
 *   whole starting mass (the r1 rule, key triple) and two of 5,000+ (key huge); Flawless Execution three clean.
 * Revision 1 text follows. */
/* January 3, revision 1: The Art of the Tricksplit, a grouped day (API 3) of the Daily Trophy SDK.
 * Staged package (#223 B2), NOT published: manifest.json lists it only after the owner's certification
 * on official FFA captures (INVENTORY.md D15). Owner decision D3 (2026-12-12): the measurable FFA
 * alternative of sdk/candidates/01-03-r1 (17eeef3b87, RULES.md) replaces the cooperative original,
 * which no client evidence can prove. Only committed local splits, cell incarnations and captures are
 * used; no inferred donor, teammate or motion.
 *
 * Changes from the candidate (INVENTORY.md decision log B2-1): the counters were the cooperative
 * original's 10/15/10/25/60 though one qualifying capture is a rare multi-step chain, so a day could
 * hardly be finished; they are now 1 / 3 fast / 2 giant / 4 clean / 8 with 3 triple and 2 huge.
 * Checkpoint schema 3 (the candidate's schema 2 counters are never converted). The recognition rule is
 * the candidate's, unchanged. Tests: days/01-03/r1/tests.js. */
(function () {
'use strict';
type Progress = { total: number; fast: number; giant: number; clean: number; triple: number; huge: number };
const caps: Readonly<Progress> = { total: 8, fast: 3, giant: 2, clean: 3, triple: 3, huge: 2 };
const keys = Object.keys(caps) as (keyof Progress)[];
const empty = (): Progress => ({ total: 0, fast: 0, giant: 0, clean: 0, triple: 0, huge: 0 });
const { independent } = DailyTrophies.authoring;
const common = ['combat.eats', 'interference', 'lifecycle', 'ownership', 'source.agario.live', 'split.confirmed', 'world.cells'] as const;
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 3 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid checkpoint fields');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > caps[k]) throw Error('Invalid ' + k);
        p[k] = v;
    }
    if (keys.some(k => p[k] > p.total)) throw Error('Inconsistent counters');
    return p;
}
function mask(p: Readonly<Progress>): number {
    return (p.total >= 1 ? 1 : 0) | (p.fast >= caps.fast ? 2 : 0) | (p.giant >= caps.giant ? 4 : 0) |
        (p.clean >= caps.clean ? 8 : 0) | (p.total >= caps.total && p.triple >= caps.triple && p.huge >= caps.huge ? 16 : 0);
}
function objectives(p: Readonly<Progress>, slot: TrophySlot): readonly TrophyObjective[] {
    const row = (id: keyof Progress, label: string, target: number): TrophyObjective =>
        ({ id, label, current: Math.min(p[id], target), target, done: p[id] >= target, unit: 'count' });
    switch (slot) {
        case 1: return [row('total', 'Split-assisted chain captures', 1)];
        case 2: return [row('fast', 'Captures within 750 ms of the split', caps.fast)];
        case 3: return [row('giant', 'Targets 3,000+ and 1.5x the split child', caps.giant)];
        case 4: return [row('clean', 'Clean split-assisted captures', caps.clean)];
        case 5: return [row('total', 'Split-assisted chain captures', caps.total), row('triple', 'Targets larger than starting mass', caps.triple), row('huge', 'Targets 5,000+', caps.huge)];
    }
}
const NORMAL = 1000, FAST = 750, MIN_TARGET = 2000, FRAGMENTS_MAX = 15, GIANT = 3000, HUGE = 5000;
/* r2: growth of the child that the evidence does not name (pellets on the split flight) */
const pellets = (birth: number): number => 20 + birth * .02;
interface Attempt {
    readonly child: string;
    readonly start: number;
    readonly base: number;
    readonly birth: number;
    readonly victims: Set<string>;
    gained: number;
    lastMass: number;
    clean: boolean;
}
/* Optional consumption.own is exclusive to slot 4. Count categories independently of
 * combat: pellets, ejected mass, viruses, own-unit feeding and unexpected changes
 * disqualify a clean capture. A missing family never earns a clean capture. */
function cleanPacket(f: TrophyDayFrame, start: boolean): boolean {
    const c = f.consumption, combat = f.combat;
    if (!c || !combat) return false;
    let count = 0, mass = 0, born = 0;
    for (const e of c) {
        if (start && e.kind === 'own.added' && ++born === 1) continue;
        if (e.kind !== 'eat' || e.target !== 'cell') return false;
        count++; mass += e.mass;
    }
    let expected = 0;
    for (const e of combat) {
        if (e.kind !== 'enemy') return false;
        expected += e.mass;
    }
    return count === combat.length && Math.abs(mass - expected) < 1e-6;
}
class January03 {
    private p: Progress;
    private attempt: Attempt | null = null;
    constructor(initial: unknown = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return { ...this.p }; }
    resetContinuity(): void { this.attempt = null; }
    private add(k: keyof Progress): void { if (this.p[k] < caps[k]) this.p[k]++; }
    acceptMask(f: TrophyDayFrame): number {
        const done = mask(this.p);
        if (done === 31) return done;
        const w = f.world, events = f.splitInteractions, combat = f.combat;
        if (!w || !w.cells || !events || !combat) throw Error('Missing January 3 evidence');
        /* The SDK validates canonical frames and resets on stream/life/sequence gaps.
         * Never recognize local-unit feeding or remote ownership from names or geometry. */
        if (f.ownedLives.length !== 1 || w.count !== 2 || w.cells.length !== 2 ||
            w.cells.some(c => c.owner !== f.localLife)) {
            this.attempt = null; return done;
        }
        let a = this.attempt;
        if (a && f.at - a.start > NORMAL) { this.attempt = null; a = null; }
        /* The builder prepends a confirmed split, never a request. One parent, one
         * new child, both survive. No credit for a capture in the split's own packet. */
        if (!a && w.births !== 1) return done;
        const split = events.find(e => e.kind === 'split');
        if (split) {
            this.attempt = null;
            if (a || events.length !== 1 || combat.length !== 0 || split.owner !== f.localLife ||
                split.beforeCount !== 1 || split.children.length !== 1 || w.births !== 1 ||
                !(split.beforeMass > 0) || w.mass > split.beforeMass + 3) return done;
            const child = w.cells.find(c => c.id === split.children[0]);
            if (!child || !(child.mass > 0) || child.mass > split.beforeMass / 2 + 2) return done;
            this.attempt = { child: child.id, start: f.at, base: split.beforeMass, birth: child.mass,
                victims: new Set<string>(), gained: 0, lastMass: child.mass,
                clean: this.p.clean < caps.clean && cleanPacket(f, true) };
            return done;
        }
        if (!a) return done;
        const child = w.cells.find(c => c.id === a.child);
        if (!child || w.births !== 0) { this.attempt = null; return done; }
        if (a.clean && this.p.clean < caps.clean) a.clean = cleanPacket(f, false);
        /* The same newly born child must consume every fragment and the target.
         * Any local loss, merge, other eater, unknown owner, repeated victim or
         * pop/extra birth breaks the sequence. A target must be captured in a
         * later committed packet, after the fragment mass was actually observed. */
        for (const e of combat) {
            if (e.kind !== 'enemy' || e.eaterOwner !== f.localLife || e.eater !== a.child ||
                !independent(f, e.victimOwner) || e.victim === e.eater || a.victims.has(e.victim) ||
                !(e.mass > 0) || !Number.isFinite(e.mass)) { this.attempt = null; return done; }
            if (e.mass >= MIN_TARGET && e.mass > a.birth) {
                this.attempt = null;
                if (combat.length !== 1 || a.victims.size < 2 || a.lastMass <= e.mass ||
                    a.birth + a.gained + a.victims.size + 2 <= e.mass ||
                    child.mass > a.birth + a.gained + e.mass + a.victims.size + 3 + pellets(a.birth)) return done;
                this.add('total');
                if (this.p.fast < caps.fast && f.at - a.start <= FAST) this.add('fast');
                if (this.p.giant < caps.giant && e.mass >= GIANT && e.mass >= 1.5 * a.birth) this.add('giant');
                if (this.p.clean < caps.clean && a.clean) this.add('clean');
                if (this.p.triple < caps.triple && e.mass > a.base) this.add('triple');
                if (this.p.huge < caps.huge && e.mass >= HUGE) this.add('huge');
                return mask(this.p);
            }
            if (e.mass >= a.base || a.victims.size >= FRAGMENTS_MAX) { this.attempt = null; return done; }
            a.victims.add(e.victim); a.gained += e.mass;
        }
        /* Reject unexplained child growth, with one mass unit per observed fragment
         * plus two for radius rounding. This is a conservative mass budget, not
         * proof of remote donor affiliation or physical jump propulsion. */
        if (!(child.mass > 0) || child.mass > a.birth + a.gained + a.victims.size + 2 + pellets(a.birth)) {
            this.attempt = null; return done;
        }
        a.lastMass = child.mass;
        return done;
    }
}
DailyTrophies.registerDay(DailyTrophies.authoring.defineGroupedDay<Progress, TrophyDayFrame>({
    date: '01-03', revision: 2, schema: 3,
    capabilities: [...common, 'consumption.own'],
    slotCapabilities: [common, common, common, [...common, 'consumption.own'], common],
    create: initial => new January03(initial), restore,
    project: f => f, objectives
}));
})();
