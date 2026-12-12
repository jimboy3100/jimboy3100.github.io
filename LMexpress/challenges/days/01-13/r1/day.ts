/* Day 13, revision 1: Multibox Mastery. API 3 grouped day (staged, #223 B3): three to six local units of one roster.
 * Focused split/eject requests prove control, never a successful split, capture or transfer. */
(function () {
'use strict';
type Key = 'triple' | 'switches' | 'quad' | 'balance' | 'six';
type Progress = Record<Key, number>;
const A = DailyTrophies.authoring;
const keys: readonly Key[] = ['triple','switches','quad','balance','six'];
const goals: Progress = {triple:1,switches:3,quad:1,balance:1,six:1};
const labels = ['Three-player survival','Two-player action pairs','Four-player action run','Balanced mass hold','Six-player mastery'];
const empty = (): Progress => ({triple:0,switches:0,quad:0,balance:0,six:0});
function restore(raw: unknown): Progress {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid January 13 checkpoint');
    const r = raw as Record<string, unknown>, p = empty();
    if (Object.keys(r).length !== keys.length) throw Error('Invalid January 13 checkpoint keys');
    for (const k of keys) {
        const v = r[k];
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > goals[k]) throw Error('Invalid January 13 counter');
        p[k] = v;
    }
    return p;
}
type Hold = { ids: string; ms: number; acted: Set<string> };
const hold = (): Hold => ({ids:'',ms:0,acted:new Set<string>()});
function mass(n: number): boolean { return Number.isFinite(n) && n >= 0 && n <= 1e9; }
class January13 {
    private p: Progress;
    private previous: {at:number; roster:string; focus:string} | null = null;
    private pair: {life:string; at:number} | null = null;
    private quadAt: number | null = null;
    private quad = new Map<string,number>();
    private three = hold();
    private four = hold();
    private six = hold();
    constructor(initial: Progress = empty()) { this.p = restore(initial); }
    snapshot(): Progress { return {...this.p}; }
    resetContinuity(): void {
        this.previous = this.pair = this.quadAt = null;
        this.quad.clear(); this.three = hold(); this.four = hold(); this.six = hold();
    }
    private mask(): number { return keys.reduce((m,k,i) => m | (this.p[k] >= goals[k] ? 1 << i : 0),0); }
    private duration(h: Hold, units: readonly TrophyLocalUnit[], minimum: number, enough: boolean, dt:number, action:string): void {
        const ids = enough && units.length >= minimum ? units.map(u=>u.life).sort().join('|') : '';
        if (!ids || h.ids !== ids) { h.ids = ids; h.ms = 0; h.acted.clear(); }
        else { h.ms = Math.min(120000,h.ms + dt); if (action && units.some(u=>u.life===action)) h.acted.add(action); }
    }
    acceptMask(f: TrophyDayFrame): number {
        const w=f.world, o=f.observed, units=o?.units, inputs=o?.inputs, party=o?.party;
        // Incomplete observation families are normal during a stall or reconnect, not evaluator faults.
        if (!f.eligible || !f.continuity || (o && o.incomplete.length)) {
            this.resetContinuity(); return this.mask();
        }
        if (!w || !o || !units || !inputs || !party || units.length>6 || inputs.length>32 ||
            !mass(w.mass) || typeof w.intervalMs!=='number' || !Number.isFinite(w.intervalMs) || w.intervalMs<0 || w.intervalMs>1000)
            throw Error('Missing or invalid January 13 evidence');
        const ids = new Set<string>();
        for (const u of units) {
            if (!A.identity(u.life) || ids.has(u.life) || !mass(u.mass) ||
                !Number.isSafeInteger(u.cells) || u.cells<0 || u.cells>16 ||
                typeof u.earning!=='boolean' || typeof u.input!=='boolean') throw Error('Invalid local unit');
            ids.add(u.life);
        }
        const alive=units.filter(u=>u.state==='alive' && u.cells>0 && u.mass>0);
        const focus=alive.filter(u=>u.input);
        const main=units.filter(u=>u.earning);
        if (!A.validOwnership(f) ||
            party.token || party.relayClaims!==0 || party.membership==='claimed' ||
            main.length!==1 || main[0]?.life!==f.localLife || main[0]?.state!=='alive' ||
            main[0]?.mass!==w.mass || main[0]?.cells!==w.count ||
            alive.length<2 || alive.length!==units.length || focus.length!==1 ||
            alive.length!==f.ownedLives.length || alive.some(u=>!f.ownedLives.includes(u.life))) {
            this.resetContinuity(); return this.mask();
        }
        const roster=alive.map(u=>u.life).sort().join('|'), focused=focus[0]!.life;
        const old=this.previous, dt=old ? f.at-old.at : 0;
        const adjacent=!!old && old.roster===roster && dt>0 && dt<=1000 && w.intervalMs>0 && w.intervalMs<=dt;
        if (!adjacent) this.resetContinuity();
        // One qualifying action per focused life per commit; never interpret an intent as a capture or split.
        const action=adjacent && inputs.some(i=>i.life===focused && (i.action==='split'||i.action==='eject') &&
            Number.isFinite(i.t) && i.t>old!.at && i.t<=f.at) ? focused : '';
        const credit=adjacent?w.intervalMs:0;
        // Slot 1 (#223 B3-3): three units, so it is not Day 12's two-unit hold again.
        if (!this.p.triple) {
            const good=alive.filter(u=>u.mass>=500);
            this.duration(this.three,good,3,true,credit,'');
            if (this.three.ms>=120000) this.p.triple=1;
        }
        if (this.p.switches<3) {
            if (this.pair && f.at-this.pair.at>15000) this.pair=null;
            if (action && alive.some(u=>u.life===action && u.mass>=500)) {
                if (this.pair && this.pair.life!==action && alive.some(u=>u.life===this.pair?.life && u.mass>=500)) {
                    this.p.switches++; this.pair=null;
                } else this.pair={life:action,at:f.at};
            }
        }
        if (!this.p.quad && alive.length>=4) {
            if (this.quadAt!==null && f.at-this.quadAt>300000) {this.quadAt=null;this.quad.clear();}
            if (action && alive.some(u=>u.life===action && u.mass>=500)) {
                if (this.quadAt===null) this.quadAt=f.at;
                this.quad.set(action,Math.min(2,(this.quad.get(action)||0)+1));
                if ([...this.quad.values()].filter(n=>n===2).length>=4) this.p.quad=1;
            }
        }
        if (!this.p.balance) {
            const good=alive.filter(u=>u.mass>=2500);
            this.duration(this.four,good,4,true,credit,action);
            if (this.four.ms>=60000 && this.four.acted.size>=4) this.p.balance=1;
        }
        if (!this.p.six) {
            const enough=alive.length===6 && alive.every(u=>u.mass>=1000) && alive.reduce((m,u)=>m+u.mass,0)>=20000;
            this.duration(this.six,alive,6,enough,credit,action);
            if (this.six.ms>=90000 && this.six.acted.size===6) this.p.six=1;
        }
        this.previous={at:f.at,roster,focus:focused};
        return this.mask();
    }
}
const capabilities=['lifecycle','observe.input','observe.party','observe.units','ownership','source.agario.live','world.interval','world.mass'];
DailyTrophies.registerDay(A.defineGroupedDay<Progress,TrophyDayFrame>({
    date:'01-13',revision:1,schema:1,capabilities,create:initial=>new January13(initial),restore,project:f=>f,
    objectives:(p,slot)=>{const k=keys[slot-1]!,current=p[k],target=goals[k];return [{id:k,label:labels[slot-1]!,current,target,done:current>=target,unit:'count'}];}
}));
})();