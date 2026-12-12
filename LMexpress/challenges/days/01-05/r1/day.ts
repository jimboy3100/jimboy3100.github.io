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
type Revenge = { at:number; baseline:number; target:string; caught:boolean };
type Previous = { at:number; mass:number; count:number; first:boolean; epoch:number };

const A = DailyTrophies.authoring;
const limits = Object.freeze({wolf:3,outnumbered:5,revenge:3,army:3,king:1});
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
    return keys.reduce((m,k,i) => m | (p[k] >= limits[k] ? 1 << i : 0), 0);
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
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot() { return {...this.p}; }
    add(k: keyof Progress) { this.p[k] = Math.min(limits[k], this.p[k] + 1); }
    resetContinuity() {
        this.lifeValid = false; this.small = false; this.outside = false;
        this.lifeEnemy = 0; this.firstMs = 0; this.prev = null;
        this.attacks = []; this.rec = null; this.armyMass = 0;
    }
    acceptMask(f: TrophyDayFrame) {
        const w = f.world, r = f.rank, o = f.observed, eats = f.combat, con = f.consumption;
        // An explicitly incomplete observation family is an interruption, not an evaluator fault.
        if (o && o.incomplete.length > 0) { this.resetContinuity(); return mask(this.p); }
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
        let assistance = false;
        for (const c of con) {
            if (!finiteMass(c.mass)) throw Error('Invalid consumption mass');
            if (c.kind === 'eat' && (c.target === 'ejected' || c.target === 'ownUnit')) assistance = true;
            if (c.kind === 'loss' && (c.by === 'unknown' || c.by === 'ownUnit')) unknown = true;
        }
        const u = o.units[0];
        const solo = f.eligible && f.continuity && A.validOwnership(f) && f.ownedLives.length === 1 &&
            o.incomplete.length === 0 && o.units.length === 1 && !!u && u.earning && u.life === f.localLife &&
            u.state === 'alive' && u.cells === w.count && !o.party.token && o.party.relayClaims === 0 &&
            o.party.membership !== 'claimed' && !assistance && !invalid && !unknown && w.count > 0;
        const newLife = this.life !== f.life;
        if (newLife) {
            this.resetContinuity(); this.life = f.life; this.wolfDone = false; this.kingDone = false;
            this.lifeValid = solo && f.spawnConfirmed;
            this.small = this.lifeValid && w.mass <= 300;
        }
        if (!solo) { this.resetContinuity(); return mask(this.p); }
        const old = this.prev, dt = old ? f.at - old.at : 0;
        const adjacent = !!old && dt >= 0 && dt <= 2000;
        if (old && !adjacent) this.resetContinuity();
        // A whole-life challenge cannot restart within an already interrupted life.
        if (adjacent && this.lifeValid) this.lifeEnemy = Math.min(1e12,this.lifeEnemy + enemy);
        if (this.lifeValid && this.small && !this.wolfDone && w.mass >= 5000 && this.lifeEnemy >= 3000) {
            this.add('wolf'); this.wolfDone = true;
        }
        // Five disjoint rolling 90-second windows. Bound memory; overflow rejects the attempt.
        if (!adjacent || losses > 0) this.attacks = [];
        if (adjacent && losses === 0 && captures.length > 0) {
            this.attacks = this.attacks.filter(a => f.at - a.at <= 90000);
            for (const e of captures) {
                if (this.attacks.length >= 256) { this.attacks = []; break; }
                this.attacks.push({at:f.at,mass:e.mass});
                if (this.attacks.length >= 10 && this.attacks.reduce((sum,a) => sum+a.mass,0) >= 5000) {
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
                if (!captures.some(e => e.victim === target)) this.rec = {at:f.at,baseline:old.mass,target,caught:false};
            } else if (this.rec && losses === 0) {
                if (captures.some(e => e.victim === this.rec?.target)) this.rec.caught = true;
                if (this.rec.caught && w.mass >= this.rec.baseline) { this.add('revenge'); this.rec = null; }
            }
        }
        // Do not infer the within-packet cell count. Both bounding committed states must qualify.
        if (!adjacent || !old || old.count < 8 || w.count < 8 || losses > 0) this.armyMass = 0;
        else {
            this.armyMass += enemy;
            if (this.armyMass >= 10000) { this.add('army'); this.armyMass = 0; }
        }
        const first = r.fresh && r.rank === 1 && r.owner === f.localLife && r.listed >= 10 &&
            r.population >= 10 && w.mass >= 20000;
        if (this.lifeValid && r.fresh && r.outside && r.listed >= 10) this.outside = true;
        if (!this.lifeValid || !this.outside || !first || !adjacent || !old || !old.first || old.epoch !== r.epoch ||
            (dt > 0 && w.intervalMs <= 0) || w.intervalMs > dt) this.firstMs = 0;
        else this.firstMs += w.intervalMs;
        if (this.lifeValid && this.outside && !this.kingDone && this.firstMs >= 300000 && this.lifeEnemy >= 30000) {
            this.add('king'); this.kingDone = true;
        }
        this.prev = {at:f.at,mass:w.mass,count:w.count,first,epoch:r.epoch};
        return mask(this.p);
    }
}
const capabilities = ["combat.eats","consumption.own","lifecycle","observe.party","observe.units","ownership","rank.fresh","source.agario.live","world.interval","world.mass"];
const names = ['Qualifying single-unit lives','Clean attack sequences','Verified counterattacks','Fragmented combat sequences','Single-unit first-place lives'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress,TrophyDayFrame>({
    date:'01-05',revision:1,schema:2,capabilities,revisions:{'rank.fresh':2},
    create:initial => new January05(initial),restore,
    project:f => f,
    objectives:(p,s) => {
        const k = keys[s-1], current = p[k], target = limits[k];
        return [{id:k,label:names[s-1],current,target,done:current>=target,unit:'count'}];
    }
}));
})();
