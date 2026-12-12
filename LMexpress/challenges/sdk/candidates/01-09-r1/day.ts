/* January 9 candidate; unpublished. The competition view is NOT available on the current SDK. */
(function () {
'use strict';
const A = DailyTrophies.authoring;
const limits = Object.freeze({captures:20,growth:3,top10:5,top5:2,comebacks:2,top3:5,wins:5,mass:1,dominance:1,streak:1});
type Key = keyof typeof limits;
type Progress = Record<Key, number>;
type Competition = {complete:boolean; mode:'agario.teams'; team:string; share:number; captures:readonly number[]} | {complete:boolean; mode:'agario.battleroyale'; round:string; phase:'start'|'playing'|'result'|'abort'; startPlayers:number; place:number};
type Frame = TrophyDayFrame & {competition?:Competition};
const keys = Object.keys(limits) as Key[];
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== keys.length) throw Error('Invalid January 9 checkpoint');
    const p = {} as Progress;
    for (const k of keys) {
        const v = (raw as Record<string,unknown>)[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > limits[k]) throw Error('Invalid counter '+k);
        p[k] = v;
    }
    return p;
}
function empty(): Progress { return Object.fromEntries(keys.map(k => [k,0])) as Progress; }
function mask(p: Progress) {
    return (p.captures>=20 && p.growth>=3 ? 1:0) |
        (p.top10>=5 && p.top5>=2 ? 2:0) | (p.comebacks>=2 ? 4:0) |
        (p.wins>=3 && p.top3>=5 ? 8:0) |
        (p.mass && p.dominance && p.wins>=5 && p.streak ? 16:0);
}
function finite(v: number | undefined, max: number) { return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max; }
function token(v: unknown) { return A.identity(v); }
// The competition view is a proposed capability; the current adapter MUST NOT offer it.
class January09 {
    p:Progress; life:string; spawn:boolean; grown:boolean; recovered:boolean;
    prev:{team:string;at:number;dominant:boolean}|null; low:{mass:number}|null; dominanceMs:number;
    round:{id:string;players:number}|null; lastRound:string; winRun:number;
    constructor(initial:Progress = empty()) {
        this.p=restore(initial);
        this.life=''; this.spawn=false; this.grown=false; this.recovered=false;
        this.prev=null; this.low=null; this.dominanceMs=0;
        this.round=null; this.lastRound=''; this.winRun=0;
    }
    snapshot() { return {...this.p}; }
    add(k:Key,n=1) { this.p[k]=Math.min(limits[k],this.p[k]+n); }
    resetContinuity() {
        this.spawn=false; this.prev=null; this.low=null; this.dominanceMs=0;
        if (this.round) this.winRun=0;
        this.round=null;
    }
    acceptMask(f:Frame) {
        const c=f.competition;
        if (!c || c.complete !== true || f.ownedLives.length !== 1) {
            this.resetContinuity(); this.winRun=0; return mask(this.p);
        }
        if (c.mode === 'agario.teams') {
            const w=f.world;
            if (!w || !finite(w.mass,1e9) || !Number.isInteger(w.count) || w.count<1 || w.count>16 ||
                w.intervalMs===undefined || !finite(w.intervalMs,1000) || !token(c.team) ||
                !finite(c.share,1) || !Array.isArray(c.captures) || c.captures.length>256 ||
                c.captures.some(v=>!finite(v,1e9))) throw Error('Invalid Teams evidence');
            // Team identity is server-proven, share is fresh and captures are verified hostile eats.
            if (this.round) { this.round=null; this.winRun=0; }
            const life=f.stream+'|'+f.life;
            if (life!==this.life) {
                this.resetContinuity(); this.life=life;
                this.spawn=f.spawnConfirmed; this.grown=false; this.recovered=false;
            }
            const prev=this.prev;
            const dt=prev ? f.at-prev.at : 0;
            const adjacent=!!prev && prev.team===c.team && dt>=0 && dt<=1000 &&
                w.intervalMs<=dt && (dt===0 || w.intervalMs>0);
            if (!adjacent && prev) { this.resetContinuity(); }
            if (adjacent) this.add('captures',c.captures.filter(v=>v>=100).length);
            if (this.spawn && !this.grown && w.mass>=2000) { this.add('growth'); this.grown=true; }
            if (w.mass>=10000) this.add('mass');
            if (!this.recovered && c.share<.20 && !this.low) this.low={mass:w.mass};
            if (!this.recovered && this.low && c.share>.50 && w.mass>=this.low.mass+2000) {
                this.add('comebacks'); this.recovered=true; this.low=null;
            }
            const dominant=c.share>=.60 && w.mass>=3000;
            if (dominant && adjacent && prev.dominant) this.dominanceMs+=w.intervalMs;
            else this.dominanceMs=0;
            if (this.dominanceMs>=300000) this.add('dominance');
            this.prev={team:c.team,at:f.at,dominant};
        } else if (c.mode==='agario.battleroyale') {
            if (!token(c.round) || !['start','playing','result','abort'].includes(c.phase) ||
                !Number.isSafeInteger(c.startPlayers) || c.startPlayers<2 || c.startPlayers>10000 ||
                (c.phase==='result' && (!Number.isSafeInteger(c.place) || c.place<1 || c.place>c.startPlayers))) throw Error('Invalid Battle Royale evidence');
            this.prev=null; this.low=null; this.dominanceMs=0; this.spawn=false;
            const id=f.stream+'|'+c.round;
            if (c.phase==='start') {
                if (id===this.lastRound || this.round?.id===id) return mask(this.p);
                if (this.round) this.winRun=0;
                this.round={id,players:c.startPlayers};
            } else if (c.phase==='abort') {
                this.round=null; this.winRun=0;
            } else if (!this.round || this.round.id!==id || this.round.players!==c.startPlayers) {
                this.round=null; this.winRun=0;
            } else if (c.phase==='result') {
                this.round=null; this.lastRound=id;
                if (c.startPlayers>=20) {
                    if (c.place<=10) this.add('top10');
                    if (c.place<=5) this.add('top5');
                    if (c.place<=3) this.add('top3');
                    if (c.place===1) { this.add('wins'); if (++this.winRun>=2) this.add('streak'); }
                    else this.winRun=0;
                }
            }
        } else { this.resetContinuity(); this.winRun=0; }
        return mask(this.p);
    }
}
const capabilities=['lifecycle','observe.mode-competition','ownership','source.agario.live','world.interval','world.mass'];
const rows:readonly (readonly (readonly [Key,string,number?])[])[]=[
    [['captures','Enemy cells captured'],['growth','Lives reaching 2,000 mass']],
    [['top10','Top ten finishes'],['top5','Top five finishes']],
    [['comebacks','Verified team comebacks']],
    [['wins','Battle Royale wins',3],['top3','Top three finishes']],
    [['mass','10,000 mass achieved'],['dominance','Five minutes of dominance'],['wins','Battle Royale wins'],['streak','Consecutive wins achieved']]
];
DailyTrophies.registerDay(A.defineGroupedDay<Progress,Frame>({
    date:'01-09',revision:1,schema:1,capabilities,create:initial=>new January09(initial),restore,
    project:f=>f as Frame,
    objectives:(p,s)=>rows[s-1].map(([k,label,goal])=>{
        const target=goal||limits[k],current=Math.min(p[k],target);
        return {id:k,label,current,target,done:current>=target,unit:'count' as const};
    })
}));
})();
