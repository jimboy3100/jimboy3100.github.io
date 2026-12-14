/* Day 06, revision 3 (#238 DC-C05). Revision 2 is kept as released, superseded. The attempt running now is shown
 * after each unfinished trial's durable rows (contract 1.12.0 `attempt`), read only, never stored, never a stage:
 * - slot 1: the members of the running cohort that reached 2,000 mass (all three qualify the session; its time
 *   then shows in the durable row);
 * - slot 2: the credited seconds of the running growth hold;
 * - slot 3 (while this observed life has no credited session): the credited seconds of the running session and
 *   its members that reached 5,000 mass;
 * - slot 4: no attempt row (its durable rows already add every credited sample);
 * - slot 5 (while this observed life has no credited hold): the credited seconds of the running top-three hold.
 * Rules, thresholds, keys and schema 1 are unchanged; a revision 2 checkpoint (and, as before, revision 1) is
 * migrated as it is. */
/* January 6, revision 2 (#223 reachability review R6-1). Changes from revision 1 (kept, superseded):
 * - settled stalls (R-SIM): revision 1 ended every running cohort and hold at any break and, at any break, took
 *   away the life's chance of earning The Brotherhood or The Legendary Empire. The collector's stall limit is
 *   250 ms at the official 40 ms update rate, so a 20-minute session broke on a real connection. Revision 2
 *   requires combat.accounting (offered in official FFA, the only mode of this day): a break right after a
 *   complete settlement (a stall: an update arrived late, none was lost) keeps the cohorts and holds; the first
 *   new clan sample after it credits no time (the stalled interval is never credited). Any other break ends them
 *   as in revision 1;
 * - the life's observed spawn and its two once-per-life credits belong to the life token: a new or joined life
 *   starts over, a break inside a life no longer removes its spawn;
 * - a clan member counts while its last relay report is at most 5 s old (the clan source's own staleness limit;
 *   revision 1: 2 s, so one report a second late, a stall of that member or of the relay, ended a 20-minute
 *   session). The local player's own report still has to be at most 2 s old;
 * - The Legendary Empire needs 50,000 combined clan mass (revision 1: 100,000, beyond official FFA: the
 *   calendar's capstones ask 20,000-30,000 of one player, INVENTORY.md B3-7). Other thresholds unchanged.
 * A revision 1 checkpoint is migrated as it is (same keys; its counts were earned under stricter rules).
 * Revision 1 header: */
/* January 6 r1, Clan Warfare (#221): a grouped day (API 3) on observe.clan-ffa (contract 1.4.0), the
 * relay-claimed same-room clan participants. Not in the publication manifest: the thresholds need
 * calibration in real clan play first (README.md). No live side effects. */
(function () {
'use strict';
const { identity, independent } = DailyTrophies.authoring;
const MIN = 60000, GAP = 2000, MAX_MEMBERS = 32, MEMBER_MS = 5000, EMPIRE_MASS = 50000;
/* The sample (TrophyClanFfaView): all times on the receiver's monotonic clock, never a peer clock;
 * remote members are client claims carried by the relay, not server proof. */
type Member = TrophyClanMember;
type ClanSample = TrophyClanFfaView;
type CandidateFrame = TrophyDayFrame;
/* the frame's sample: only when the family is present and not listed as incomplete */
function sampleOf(f: CandidateFrame): ClanSample | undefined {
    const o = f.observed;
    if (!o || !o.clanFfa) return undefined;
    for (const g of o.incomplete) if (g.family === 'observe.clan-ffa') return undefined;
    return o.clanFfa;
}
interface Progress {
    gatheringMs: number; growth: number; survival: number;
    topTenMs: number; firstMs: number; empire: number;
}
const caps: Readonly<Progress> = { gatheringMs:30*MIN, growth:1, survival:3, topTenMs:30*MIN, firstMs:10*MIN, empire:3 };
const keys = Object.keys(caps) as (keyof Progress)[];
const empty = (): Progress => ({gatheringMs:0,growth:0,survival:0,topTenMs:0,firstMs:0,empire:0});
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid clan checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid clan checkpoint fields');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > caps[k]) throw Error('Invalid clan progress '+k);
        p[k] = v;
    }
    if (p.firstMs > p.topTenMs) throw Error('Invalid first-place duration');
    return p;
}
function mask(p: Progress): number {
    return (p.gatheringMs >= caps.gatheringMs ? 1 : 0) |
        (p.growth ? 2 : 0) | (p.survival >= 3 ? 4 : 0) |
        (p.topTenMs >= caps.topTenMs && p.firstMs >= caps.firstMs ? 8 : 0) |
        (p.empire >= 3 ? 16 : 0);
}
function objectives(p: Progress, slot: TrophySlot): readonly TrophyObjective[] {
    const row = (id: string, label: string, current: number, target: number, unit='count'): TrophyObjective =>
        ({id,label,current,target,done:current>=target,unit});
    switch(slot) {
        case 1:return [row('gathering','Qualified clan play',p.gatheringMs,caps.gatheringMs,'ms')];
        case 2:return [row('growth','Three-minute growth hold',p.growth,1)];
        case 3:return [row('survival','Twenty-minute survival sessions',p.survival,3)];
        case 4:return [row('top-ten','Four members in top ten',p.topTenMs,caps.topTenMs,'ms'),row('first','Clan member in first place',p.firstMs,caps.firstMs,'ms')];
        case 5:return [row('empire','Five-minute top-three dominance',p.empire,3)];
    }
}
const integer = (n: unknown, min: number, max: number): n is number =>
    typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max;
/* #221 JAN6-R01: intervalMs is a difference of monotonic times (performance.now()), so it may be fractional */
const finite = (n: unknown, min: number, max: number): n is number =>
    typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
function validSample(s: ClanSample, f: CandidateFrame): boolean {
    if (!s || s.mode !== 'agario.ffa' || s.provenance !== 'relay-claimed' || s.complete !== true ||
        !identity(s.scope) || !identity(s.localParticipant) || !integer(s.serial,1,Number.MAX_SAFE_INTEGER) ||
        !Number.isFinite(s.at) || s.at < 0 || s.at > f.at || f.at-s.at > GAP ||
        !finite(s.intervalMs,0,GAP) || !Array.isArray(s.members) || s.members.length > MAX_MEMBERS) return false;
    const ids = new Set<string>(), lives = new Set<string>();
    let local = false;
    for (const m of s.members as readonly Member[]) {
        if (!m || !identity(m.participant) || !identity(m.life) || ids.has(m.participant) || lives.has(m.life) ||
            typeof m.primary !== 'boolean' || typeof m.eligible !== 'boolean' || typeof m.alive !== 'boolean' ||
            !integer(m.mass,0,1e9) || !integer(m.ageMs,0,86400000) ||
            !(m.rank === null || integer(m.rank,1,10)) || !integer(m.rankAgeMs,0,86400000) ||
            !integer(m.listed,0,10) || (m.rank !== null && m.rank > m.listed)) return false;
        ids.add(m.participant); lives.add(m.life);
        if (m.participant === s.localParticipant) {
            if (m.life !== f.localLife || !m.primary || !m.eligible || !m.alive || m.mass <= 0 || m.ageMs > GAP) return false;
            local = true;
        } else if (!independent(f,m.life)) return false;
    }
    return local;
}
type Cohort = { members: string[]; reached: Set<string>; ms: number; qualified: boolean };
const memberKey = (m: Member): string => JSON.stringify([m.participant,m.life]);
class January06 {
    private p: Progress;
    private previous: {scope:string;participant:string;serial:number;at:number;growth:boolean;top:boolean;first:boolean;empire:boolean}|null=null;
    private gathering: Cohort|null=null;
    private survival: Cohort|null=null;
    private growthMs=0; private empireMs=0;
    /* #221 JAN6-R01: the fractional part of credited time not yet persisted (transient: a reload drops less than
     * 1 ms per counter, never credits more than was observed, and no packet is rounded on its own) */
    private carry={gatheringMs:0,topTenMs:0,firstMs:0};
    private sampleScope:string|null=null; private sampleSerial=0;
    private spawned=false; private survivalCredited=false; private empireCredited=false;
    /* R6-1: the life token the per-life flags belong to; dirty: frames accepted since the last complete
     * settlement; settled: the last break was a settled stall; bridge: the next new sample follows a settled
     * stall (it continues the previous one and credits no time) */
    private life=''; private dirty=false; private settled=false; private bridge=false; private previousSeq=0;
    constructor(initial?: Progress) {this.p=initial?restore(initial):empty();}
    snapshot(): Progress {return {...this.p};}
    private resetAttempts(): void {
        this.previous=null; this.gathering=null; this.survival=null;
        this.growthMs=0; this.empireMs=0;
    }
    private drop(): void {
        this.resetAttempts(); this.sampleScope=null; this.sampleSerial=0; this.settled=false; this.bridge=false;
    }
    /* R6-1: a break right after a complete settlement (a stall) continues; any other break drops the attempts.
     * The per-life flags stay with the life token (acceptMask). */
    resetContinuity(): void {
        if(this.dirty)this.drop();else if(this.previous)this.settled=true;
        this.dirty=false;
    }
    /* combat.accounting: every update of the stretch so far was delivered whole */
    settle(): number {this.dirty=false;return mask(this.p);}
    private add(k:keyof Progress,n:number):void {
        if(k==='gatheringMs'||k==='topTenMs'||k==='firstMs'){const c=this.carry[k]+n,whole=Math.floor(c);this.carry[k]=c-whole;n=whole;}
        this.p[k]=Math.min(caps[k],this.p[k]+n);
    }
    private advanceCohort(old:Cohort|null, active:Member[], local:Member, threshold:number, dt:number):Cohort|null {
        if(active.length<3)return null;
        const byKey=new Map(active.map(m=>[memberKey(m),m]));
        if(!old || !old.members.every(k=>byKey.has(k))){
            const others=active.filter(m=>m!==local).sort((a,b)=>b.mass-a.mass || (a.participant<b.participant?-1:a.participant>b.participant?1:0));
            old={members:[memberKey(local),memberKey(others[0]!),memberKey(others[1]!)],reached:new Set(),ms:0,qualified:false};
            dt=0;
        }
        old.ms+=dt;
        for(const k of old.members)if(byKey.get(k)!.mass>=threshold)old.reached.add(k);
        old.qualified=old.reached.size===3;
        return old;
    }
    acceptMask(f:CandidateFrame):number {
        this.dirty=true;
        if(f.life!==this.life){
            // a new life (or one joined: no confirmed spawn) earns its own episodes
            this.drop(); this.life=f.life;
            this.spawned=false; this.survivalCredited=false; this.empireCredited=false;
        }
        // R6-1: only the update right after the settled boundary (no message between them) continues
        const resumed=this.settled&&!!this.previous&&f.seq===this.previousSeq+2;
        if(this.settled&&!resumed)this.drop();
        this.settled=false; this.previousSeq=f.seq;
        if(resumed)this.bridge=true;
        const s=sampleOf(f);
        if(!s || !validSample(s,f)){
            this.resetAttempts(); this.bridge=false;
            // The first committed frame may precede the first clan sample.
            if(f.spawnConfirmed)this.spawned=true;
            return mask(this.p);
        }
        const prev=this.previous;
        if(s.scope===this.sampleScope && s.serial<=this.sampleSerial){
            // the sample before the stall again: the bridge waits for the next new sample
            if(s.serial<this.sampleSerial){this.resetAttempts();this.bridge=false;}
            return mask(this.p);
        }
        this.sampleScope=s.scope; this.sampleSerial=s.serial;
        const bridged=this.bridge; this.bridge=false;
        // R6-1: the first new sample after a settled stall must still be the next one of the same scope and player;
        // its interval holds the stall, so it is not checked and not credited
        if(prev && (s.scope!==prev.scope || s.localParticipant!==prev.participant || s.serial!==prev.serial+1 || s.at<=prev.at ||
            (!bridged && (s.at-prev.at>GAP || s.intervalMs===0 || s.intervalMs>s.at-prev.at)))){
            this.resetAttempts();
        }
        if(f.spawnConfirmed)this.spawned=true;
        const before=this.previous;
        const dt=before && before.scope===s.scope && !bridged ? s.intervalMs : 0;
        // R6-1: a member counts while its last report is at most MEMBER_MS old (the local one: validSample, GAP)
        const active=s.members.filter(m=>m.primary && m.eligible && m.alive && m.mass>0 && m.ageMs<=MEMBER_MS);
        const local=active.find(m=>m.participant===s.localParticipant)!;
        const total=active.reduce((a,m)=>a+m.mass,0);
        const oldGather=this.gathering;
        const wasQualified=oldGather?.qualified===true;
        const oldGatherMs=oldGather?.ms||0;
        this.gathering=this.advanceCohort(oldGather,active,local,2000,dt);
        if(this.gathering?.qualified){
            // Commit the qualifying prefix once all three members have reached 2k.
            this.add('gatheringMs',this.gathering===oldGather&&wasQualified?this.gathering.ms-oldGatherMs:this.gathering.ms);
            this.gathering.ms=0;
        }
        const growth=active.filter(m=>m.mass>=5000).length>=3 && total>=30000;
        this.growthMs=growth?(before?.growth?this.growthMs+dt:0):0;
        if(this.growthMs>=3*MIN)this.p.growth=1;
        this.survival=this.advanceCohort(this.survival,active,local,5000,dt);
        if(this.spawned && !this.survivalCredited && this.survival?.qualified && this.survival.ms>=20*MIN){
            this.add('survival',1);this.survivalCredited=true;
        }
        const ranked=active.filter(m=>m.rank!==null && m.rankAgeMs<=MEMBER_MS && m.listed===10);
        const distinct=new Set(ranked.map(m=>m.rank)).size===ranked.length;
        const localRank=ranked.includes(local)?local.rank:null;
        const top=distinct && localRank!==null && ranked.length>=4;
        const first=top && ranked.some(m=>m.rank===1);
        if(top && before?.top)this.add('topTenMs',dt);
        if(first && before?.first)this.add('firstMs',dt);
        const empire=distinct && localRank!==null && localRank<=3 && total>=EMPIRE_MASS && [1,2,3].every(r=>ranked.some(m=>m.rank===r));
        this.empireMs=empire?(before?.empire?this.empireMs+dt:0):0;
        if(this.spawned && !this.empireCredited && this.empireMs>=5*MIN){this.add('empire',1);this.empireCredited=true;}
        this.previous={scope:s.scope,participant:s.localParticipant,serial:s.serial,at:s.at,growth,top,first,empire};
        return mask(this.p);
    }
    /* r3 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule */
    attempt(slot:TrophySlot):TrophyObjective[] {
        if(mask(this.p)&(1<<(slot-1)))return [];
        const row=(id:string,label:string,current:number,target:number,unit:string):TrophyObjective=>({id,label,current,target,done:false,unit});
        const secs=(ms:number):number=>Math.floor(Math.max(0,ms)/1000);
        switch(slot){
            case 1:return [row('gathering-members','Members at 2,000 mass this session',this.gathering?this.gathering.reached.size:0,3,'count')];
            case 2:return [row('growth-hold','Current growth hold',secs(this.growthMs),180,'seconds')];
            case 3:{
                const on=this.spawned&&!this.survivalCredited&&!!this.survival;
                return [row('survival-session','Current session',on?secs(this.survival!.ms):0,1200,'seconds'),
                    row('survival-members','Members at 5,000 mass this session',on?this.survival!.reached.size:0,3,'count')];
            }
            case 4:return [];
            default:return [row('empire-hold','Current top-three hold',this.spawned&&!this.empireCredited?secs(this.empireMs):0,300,'seconds')];
        }
    }
}
DailyTrophies.registerDay(DailyTrophies.authoring.defineGroupedDay<Progress,CandidateFrame>({
    date:'01-06',revision:3,schema:1,
    capabilities:['combat.accounting','combat.eats','lifecycle','observe.clan-ffa','ownership','source.agario.live'],
    create:p=>new January06(p),restore,project:f=>f,objectives,
    settle:m=>(m as January06).settle(),
    // revision 1 progress keeps its meaning (same keys, earned under stricter rules): it carries over (SDK 1.11.1);
    // revision 2 progress means the same in revision 3: it carries over as it is
    migrate:c=>restore(c.data),
    attempt:(m,slot)=>(m as January06).attempt(slot)
}));
})();
