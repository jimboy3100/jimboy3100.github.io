/* Day 05, revision 3 (#238 DC-C05). Revision 2 is kept as released, superseded. The attempt running now is shown
 * after each unfinished trial's durable row (contract 1.12.0 `attempt`), read only, never stored, never a stage:
 * - slot 1: the enemy mass and the mass (eaten ejected mass left out) of this life while it is a qualifying
 *   single-unit life that spawned at 300 or less and is not yet credited;
 * - slot 2: the cells and the enemy mass of the running sequence (its captures of the last 90 s, as the rule
 *   counts them);
 * - slot 3: whether the attacker of the running counterattack was eaten back and the mass (eaten ejected mass left
 *   out) against the mass before the loss (no rows while no counterattack runs: its target is that mass);
 * - slot 4: the enemy mass of the running sequence at eight cells or more;
 * - slot 5: whether this qualifying life was confirmed outside the top ten, the credited seconds of the running
 *   first-place hold and the enemy mass of this life.
 * Rules, thresholds, keys and schema 2 are unchanged; a revision 2 checkpoint (and, as before, revision 1) is
 * migrated as it is. */
/* January 5, revision 2 (#223 reachability R5-1): Solo Against the World. Revision 1 (kept as released,
 * superseded) is the text below this paragraph; revision 2 changes:
 * - settled stalls (R-SIM): the day requires combat.accounting; a break right after a complete combat
 *   settlement (a stall: an update arrived late, nothing lost) continues the life and every running attempt;
 *   the interval across it is never credited and the unknown rank right after it (rank.fresh is bound to the
 *   stream) ends no first-place hold; any other break ends them as in revision 1;
 * - eaten ejected mass no longer ends the solo life (on official FFA ejected mass lies around viruses and big
 *   players, and a cell of 5,000-20,000 absorbs whatever it crosses); it is taken off the mass the Lone Wolf,
 *   Revenge and Last King goals read, so feeding still earns nothing; own-unit mass still ends it;
 * - tiers (slot 1 casual ... slot 5 excellent): three lives to 3,000 with 1,000 enemy mass; three sequences
 *   of eight cells and 3,000 enemy mass in 90 s; two counterattacks; three sequences of 5,000 enemy mass at
 *   eight cells or more; The Last King unchanged.
 * Checkpoint keys and schema unchanged (the restore caps stay revision 1's); a revision 1 checkpoint is migrated
 * as it is (each of its records meets the lower revision 2 goal). */
/* January 5, revision 1: Solo Against the World, a grouped day (API 3) of the Daily Trophy SDK.
 * Staged package (#223 B2), NOT published: manifest.json lists it only after the owner's certification
 * on official FFA captures (INVENTORY.md D15). From the candidate sdk/candidates/01-05-r1 (e5c4c44b64),
 * which stays as the candidate record. Pure grouped-day rules: no game mutation, DOM, storage, network,
 * timers or parallel collector.
 *
 * What "solo" means here (#223 review, INVENTORY.md decision log B2-3): one locally controlled unit
 * (observe.units lists only the earning life, no Multibox), no party token, no relay-listed party
 * member, and no consumed ejected mass or own-unit mass. It is NOT a claim that nobody helped: whether
 * independent players colluded can neither be proven nor excluded from client evidence, so an absence
 * of allies is never asserted, and the description says so. An unknown loss or an incomplete family
 * interrupts the attempt instead of counting as solo.
 *
 * Thresholds (B2-3): The Revenge 5 -> 3 counterattacks and The Last King 3 -> 1 life; the others as
 * the candidate. Checkpoint schema 2. Tests: days/01-05/r1/tests.js. */
(function () {
'use strict';
type Progress = { wolf:number; outnumbered:number; revenge:number; army:number; king:number };
type Attack = { at:number; mass:number };
type Revenge = { at:number; baseline:number; target:string; caught:boolean; ejected:number };
type Previous = { at:number; seq:number; mass:number; count:number; first:boolean; epoch:number };

const A = DailyTrophies.authoring;
const limits = Object.freeze({wolf:3,outnumbered:5,revenge:3,army:3,king:1});
/* r2 goals (limits stay the checkpoint caps) */
const goals: Readonly<Progress> = Object.freeze({wolf:3,outnumbered:3,revenge:2,army:3,king:1});
const WOLF_MASS = 3000, WOLF_ENEMY = 1000, ATTACK_CELLS = 8, ATTACK_MASS = 3000, ARMY_MASS = 5000;
const keys = Object.keys(limits) as (keyof Progress)[];
const empty = (): Progress => ({wolf:0,outnumbered:0,revenge:0,army:0,king:0});
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid solo checkpoint');
    const r = raw as Record<string,unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid solo checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > limits[k]) throw Error('Invalid solo counter ' + k);
        p[k] = v;
    }
    return p;
}
function mask(p: Progress) {
    return keys.reduce((m,k,i) => m | (p[k] >= goals[k] ? 1 << i : 0), 0);
}
function finiteMass(n: number) { return Number.isFinite(n) && n >= 0 && n <= 1e9; }
class January05 {
    p: Progress;
    life = '';
    lifeValid = false;
    small = false;
    wolfDone = false;
    kingDone = false;
    outside = false;
    lifeEnemy = 0;
    firstMs = 0;
    prev: Previous | null = null;
    attacks: Attack[] = [];
    rec: Revenge | null = null;
    armyMass = 0;
    /* r2: ejected mass eaten in this life (taken off the goals' mass) */
    lifeEjected = 0;
    /* r2: frames accepted since the last complete settlement; resumed: the last break was a settled stall;
     * blind: the rank is unknown since that stall (no fresh board on the new stream yet) */
    dirty = false;
    resumed = false;
    blind = false;
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot() { return {...this.p}; }
    add(k: keyof Progress) { this.p[k] = Math.min(limits[k], this.p[k] + 1); }
    resetContinuity() {
        if (!this.dirty && this.prev) { this.resumed = true; this.blind = true; return; }
        this.dirty = false; this.resumed = false; this.blind = false;
        this.lifeValid = false; this.small = false; this.outside = false;
        this.lifeEnemy = 0; this.firstMs = 0; this.prev = null;
        this.attacks = []; this.rec = null; this.armyMass = 0;
    }
    /* combat.accounting: every loss of the segment was delivered; a following break is a stall */
    settle() { this.dirty = false; return mask(this.p); }
    acceptMask(f: TrophyDayFrame) {
        const w = f.world, r = f.rank, o = f.observed, eats = f.combat, con = f.consumption;
        // An explicitly incomplete observation family is an interruption, not an evaluator fault.
        if (o && o.incomplete.length > 0) { this.dirty = true; this.resetContinuity(); return mask(this.p); }
        if (!w || !r || !o || !o.units || !o.party || !eats || !con ||
            w.intervalMs === undefined || r.listed === undefined || r.outside === undefined) throw Error('Missing solo evidence');
        if (!finiteMass(w.mass) || !Number.isInteger(w.count) || w.count < 0 || w.count > 16 ||
            !Number.isFinite(w.intervalMs) || w.intervalMs < 0 || w.intervalMs > 1000 ||
            !Number.isSafeInteger(r.epoch) || r.epoch < 0 || !Number.isInteger(r.listed) || r.listed < 0 ||
            !Number.isInteger(r.population) || r.population < 0 ||
            (r.rank !== null && (!Number.isInteger(r.rank) || r.rank < 1)) ||
            eats.length > 4096 || con.length > 4096) throw Error('Invalid solo evidence');
        let enemy = 0, losses = 0, unknown = false, invalid = false;
        const captures: TrophyCombatEat[] = [], attackers = new Set<string>(), victims = new Set<string>();
        for (const e of eats) {
            if (!A.identity(e.victim) || !A.identity(e.eater) || e.victim === e.eater || victims.has(e.victim) || !finiteMass(e.mass) || e.mass === 0) throw Error('Invalid combat record');
            victims.add(e.victim);
            if (e.kind === 'enemy') {
                if (e.eaterOwner !== f.localLife || !A.independent(f,e.victimOwner)) invalid = true;
                enemy += e.mass; captures.push(e);
            } else if (e.kind === 'loss') {
                if (e.victimOwner !== f.localLife || !A.independent(f,e.eaterOwner)) invalid = true;
                losses += e.mass; attackers.add(e.eater);
            } else if (e.kind === 'unknown-loss') {
                unknown = true;
            } else if (e.kind === 'merge') {
                if (e.victimOwner !== f.localLife || e.eaterOwner !== f.localLife) invalid = true;
            } else throw Error('Unknown combat kind');
        }
        let assistance = false, ejected = 0;
        for (const c of con) {
            if (!finiteMass(c.mass)) throw Error('Invalid consumption mass');
            if (c.kind === 'eat' && c.target === 'ownUnit') assistance = true;
            if (c.kind === 'eat' && c.target === 'ejected') ejected += c.mass;
            if (c.kind === 'loss' && (c.by === 'unknown' || c.by === 'ownUnit')) unknown = true;
        }
        const u = o.units[0];
        const solo = f.eligible && f.continuity && A.validOwnership(f) && f.ownedLives.length === 1 &&
            o.incomplete.length === 0 && o.units.length === 1 && !!u && u.earning && u.life === f.localLife &&
            u.state === 'alive' && u.cells === w.count && !o.party.token && o.party.relayClaims === 0 &&
            o.party.membership !== 'claimed' && !assistance && !invalid && !unknown && w.count > 0;
        const newLife = this.life !== f.life;
        this.dirty = true;
        // r2: a settled stall continues only into the update right after its boundary; anything in between
        // (an incomplete or ineligible update the runtime dropped) is a break as in revision 1.
        if (this.resumed && !(this.prev && f.seq === this.prev.seq + 2)) this.resetContinuity();
        if (newLife) {
            this.resetContinuity(); this.life = f.life; this.wolfDone = false; this.kingDone = false; this.lifeEjected = 0;
            this.lifeValid = solo && f.spawnConfirmed;
            this.small = this.lifeValid && w.mass <= 300;
        }
        if (!solo) { this.resetContinuity(); return mask(this.p); }
        // r2: the update right after a settled stall's boundary (no message between them) continues the last one.
        const old = this.prev, dt = old ? f.at - old.at : 0, resumed = this.resumed && !!old && f.seq === old.seq + 2;
        this.resumed = false;
        const adjacent = !!old && dt >= 0 && (dt <= 2000 || resumed);
        if (old && !adjacent) this.resetContinuity();
        this.lifeEjected = Math.min(1e12, this.lifeEjected + ejected);
        if (this.rec) this.rec.ejected += ejected;
        const own = Math.max(0, w.mass - this.lifeEjected);
        // A whole-life challenge cannot restart within an already interrupted life.
        if (adjacent && this.lifeValid) this.lifeEnemy = Math.min(1e12,this.lifeEnemy + enemy);
        if (this.lifeValid && this.small && !this.wolfDone && own >= WOLF_MASS && this.lifeEnemy >= WOLF_ENEMY) {
            this.add('wolf'); this.wolfDone = true;
        }
        // Five disjoint rolling 90-second windows. Bound memory; overflow rejects the attempt.
        if (!adjacent || losses > 0) this.attacks = [];
        if (adjacent && losses === 0 && captures.length > 0) {
            this.attacks = this.attacks.filter(a => f.at - a.at <= 90000);
            for (const e of captures) {
                if (this.attacks.length >= 256) { this.attacks = []; break; }
                this.attacks.push({at:f.at,mass:e.mass});
                if (this.attacks.length >= ATTACK_CELLS && this.attacks.reduce((sum,a) => sum+a.mass,0) >= ATTACK_MASS) {
                    this.add('outnumbered'); this.attacks = [];
                }
            }
        }
        // Counterattack uses the exact server incarnation, never name, skin or guessed lineage.
        if (!adjacent) this.rec = null;
        if (adjacent && old) {
            if (this.rec && (losses > 0 || f.at-this.rec.at > 120000)) this.rec = null;
            if (!this.rec && losses > 0 && attackers.size === 1 && old.mass > 0 &&
                losses >= old.mass*.4 && w.mass <= old.mass*.6) {
                const target = Array.from(attackers)[0];
                if (!captures.some(e => e.victim === target)) this.rec = {at:f.at,baseline:old.mass,target,caught:false,ejected:0};
            } else if (this.rec && losses === 0) {
                if (captures.some(e => e.victim === this.rec?.target)) this.rec.caught = true;
                if (this.rec.caught && w.mass - this.rec.ejected >= this.rec.baseline) { this.add('revenge'); this.rec = null; }
            }
        }
        // Do not infer the within-packet cell count. Both bounding committed states must qualify.
        if (!adjacent || !old || old.count < 8 || w.count < 8 || losses > 0) this.armyMass = 0;
        else {
            this.armyMass += enemy;
            if (this.armyMass >= ARMY_MASS) { this.add('army'); this.armyMass = 0; }
        }
        const first = r.fresh && r.rank === 1 && r.owner === f.localLife && r.listed >= 10 &&
            r.population >= 10 && own >= 20000;
        if (this.lifeValid && r.fresh && r.outside && r.listed >= 10) this.outside = true;
        // r2: after a settled stall the rank is unknown until a fresh board (blind): that wait ends no hold and
        // is never credited; a fresh rank other than a qualifying first place ends it, as anything else does.
        const credit = this.lifeValid && this.outside && first && adjacent && !!old && old.first && old.epoch === r.epoch &&
            !resumed && w.intervalMs > 0 && w.intervalMs <= dt ? w.intervalMs : 0;
        if (this.lifeValid && this.outside && first) this.firstMs += credit;
        else if (!this.blind || r.fresh) this.firstMs = 0;
        if (r.fresh) this.blind = false;
        if (this.lifeValid && this.outside && !this.kingDone && this.firstMs >= 300000 && this.lifeEnemy >= 30000) {
            this.add('king'); this.kingDone = true;
        }
        // r2: this frame is not yet covered by a settlement (a reset above may have cleared the flag).
        this.dirty = true;
        this.prev = {at:f.at,seq:f.seq,mass:w.mass,count:w.count,first,epoch:r.epoch};
        return mask(this.p);
    }
    /* r3 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule */
    attempt(slot: TrophySlot): TrophyObjective[] {
        const k = keys[slot-1]!;
        if (this.p[k] >= goals[k]) return [];
        const row = (id: string, label: string, current: number, target: number, unit: string): TrophyObjective =>
            ({id, label, current: Math.floor(Math.max(0, current)), target: Math.ceil(target - 1e-7), done: false, unit});
        const P = this.prev;
        switch (slot) {
            case 1: {
                const on = !!P && this.lifeValid && this.small && !this.wolfDone;
                return [row('wolf-enemy', 'Enemy mass this life', on ? this.lifeEnemy : 0, WOLF_ENEMY, 'mass'),
                    row('wolf-mass', 'Mass this life, eaten ejected mass left out', on ? P.mass - this.lifeEjected : 0, WOLF_MASS, 'mass')];
            }
            case 2: {
                // the captures the next capture keeps (the rule drops those over 90 s before it)
                let cells = 0, sum = 0;
                if (P) for (const a of this.attacks) if (P.at - a.at <= 90000) { cells++; sum += a.mass; }
                return [row('sequence-cells', 'Cells in the current sequence', cells, ATTACK_CELLS, 'count'),
                    row('sequence-mass', 'Enemy mass in the current sequence', sum, ATTACK_MASS, 'mass')];
            }
            case 3: {
                const R = this.rec;
                if (!R || !P) return [];
                return [row('revenge-caught', 'Attacker eaten back', R.caught ? 1 : 0, 1, 'count'),
                    row('revenge-mass', 'Mass back, eaten ejected mass left out', P.mass - R.ejected, R.baseline, 'mass')];
            }
            case 4: return [row('army-mass', 'Enemy mass in the current sequence', this.armyMass, ARMY_MASS, 'mass')];
            default: {
                const on = !!P && this.lifeValid && !this.kingDone;
                return [row('king-outside', 'Outside the top ten this life', on && this.outside ? 1 : 0, 1, 'count'),
                    row('king-hold', 'Current first-place hold', on && this.outside ? this.firstMs / 1000 : 0, 300, 'seconds'),
                    row('king-enemy', 'Enemy mass this life', on ? this.lifeEnemy : 0, 30000, 'mass')];
            }
        }
    }
}
const capabilities = ["combat.accounting","combat.eats","consumption.own","lifecycle","observe.party","observe.units","ownership","rank.fresh","source.agario.live","world.interval","world.mass"];
const names = ['Qualifying single-unit lives','Clean attack sequences','Verified counterattacks','Fragmented combat sequences','Single-unit first-place lives'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress,TrophyDayFrame>({
    date:'01-05',revision:3,schema:2,capabilities,revisions:{'rank.fresh':2},
    create:initial => new January05(initial),restore,
    settle:m => (m as January05).settle(),
    // revision 1 records meet the lower revision 2 goals (same keys and caps): they carry over (SDK 1.11.1);
    // revision 2 progress means the same in revision 3: it carries over as it is
    migrate:c => restore(c.data),
    project:f => f,
    objectives:(p,s) => {
        const k = keys[s-1], current = Math.min(p[k], goals[k]), target = goals[k];
        return [{id:k,label:names[s-1],current,target,done:current>=target,unit:'count'}];
    },
    attempt:(m,slot) => (m as January05).attempt(slot)
}));
})();
