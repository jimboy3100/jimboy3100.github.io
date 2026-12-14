/* Day 12, revision 4 (#238 DC-C05). Revision 3 is kept as released, superseded. Revision 4 shows the attempt
 * running now after the durable rows of an unfinished trial (contract 1.12.0 `attempt`), display only: never
 * stored, never a completed stage:
 * - slot 1: the current two-unit hold at 1,000+ each in seconds (holdMs, toward 180) and the units that sent a
 *   focused split/eject during it (holdRoles, toward 2);
 * - slot 5: the turns of this run to the unit with fewer of them (turns, toward 10 each), the combined mass of the
 *   pair (toward 30,000) and the smaller unit's mass (toward 5,000), both from the latest accepted update (old).
 * Both restart at 0 wherever the rules restart the attempt (a break, a roster change, a mass dip for the hold).
 * Slots 2 to 4 show none: a turn lasts at most 5 s, a recovery attempt at most 10 s and a growth window at most
 * 8 s, so they would only flash. Rules, thresholds, keys and schema 1 unchanged; a revision 3 checkpoint (and, as
 * before, one of revision 2) is migrated as it is.
 */
/* Day 12, revision 3 (#223 dt-burst, INVENTORY.md R-BURST). Revision 2 is kept as released, superseded;
 * revision 2's text follows this paragraph. The collector stamps a world update with the time its
 * handling began (live-game.ts hooks.begin) and a stall gap, and with it the settlement, with the time it was pushed in hooks.commit, after the update was applied; a
 * transaction's at is the largest stamp sent so far. So the update right after a settled stall carries the gap's
 * stamp and the next update's interval (from the stalled update's begin) is longer than its at difference by that
 * handling time; and an update handled within the clock resolution of the previous one (the queued updates of a
 * burst after a delay are handled back to back, one task each) has the same stamp: interval and at difference 0.
 * Revision 2 needed a positive interval no longer than the at difference, so an equal-time update ended the
 * two-unit hold, the turns, the recovery and the growth window (Day 12 ends its attempts at every stall by design, R12-1). Revision 3 changes:
 * - an update continues the last one when its at difference is 0 to 1 s and its interval is positive, or both
 * are 0 (an equal-time update); the credited time is the smaller of the interval and the at difference, so an
 * equal-time update credits nothing and no time is credited twice or across a stall;
 * - rules, thresholds, keys and schema 1 otherwise unchanged; a checkpoint of an earlier revision is migrated as it is.
 */
/* Day 12, revision 2: The Art of Multibox (staged, #223 B3, owner decision D7): two-unit coordination from
 * observed focus, sent commands and committed unit mass (the units family rule of B1, 55c438daf5). No inferred
 * kills, successful splits or donor attribution. Exactly two local units; mass that one unit takes from the other
 * never credits a recovery or a growth window (decision B3-8). All state is local and bounded. */
(function () {
    'use strict';
    type Key = 'survival' | 'switches' | 'switchRoles' | 'recoveries' | 'recoveryLast' | 'growth' | 'legend';
    type Progress = Record<Key, number>;
    type Role = 0 | 1;
    type Pair = readonly [TrophyLocalUnit, TrophyLocalUnit];
    type Frame = { at: number; dt: number; units: Pair; focus: Role | -1; roster: string; inputs: readonly TrophyInputIntent[]; ownUnit: boolean };
    const A = DailyTrophies.authoring;
    const limits: Progress = { survival:1, switches:15, switchRoles:3, recoveries:10, recoveryLast:2, growth:10, legend:1 };
    const keys = Object.keys(limits) as Key[];
    const empty = (): Progress => ({ survival:0, switches:0, switchRoles:0, recoveries:0, recoveryLast:0, growth:0, legend:0 });
    const caps = ['consumption.own','lifecycle','observe.input','observe.party','observe.units','ownership','source.agario.live','world.interval','world.mass'];
    function restore(raw: unknown): Progress {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Invalid Day 12 checkpoint');
        const p = empty(), r = raw as Record<string, unknown>;
        if (Object.keys(r).length !== keys.length) throw Error('Invalid Day 12 checkpoint keys');
        for (const k of keys) {
            const v = r[k];
            if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0 || v > limits[k]) throw Error('Invalid Day 12 counter');
            p[k] = v;
        }
        if ((p.switches === 0) !== (p.switchRoles === 0) || (p.switchRoles === 3 && p.switches < 2) ||
            (p.recoveries === 0) !== (p.recoveryLast === 0)) throw Error('Inconsistent Day 12 checkpoint');
        return p;
    }
    function mask(p: Progress): number {
        return (p.survival ? 1 : 0) | (p.switches >= 15 && p.switchRoles === 3 ? 2 : 0) |
            (p.recoveries >= 10 ? 4 : 0) | (p.growth >= 10 ? 8 : 0) | (p.legend ? 16 : 0);
    }
    const mass = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 1e9;
    function project(f: TrophyDayFrame): Frame | null {
        const o=f.observed,w=f.world, units=o?.units, inputs=o?.inputs, party=o?.party, c=f.consumption;
        if (!A.validOwnership(f) || !w || !o || !c || o.incomplete.length || !units || !inputs || !party || party.token) return null;
        if (!mass(w.mass) || !Number.isSafeInteger(w.count) || w.count<1 || w.count>16 ||
            typeof w.intervalMs !== 'number' || !Number.isFinite(w.intervalMs) || w.intervalMs<0 || w.intervalMs>1000 ||
            units.length>6 || inputs.length>32 || c.length>4096) throw Error('Invalid Day 12 evidence');
        const ids=new Set<string>();
        for(const u of units) {
            if (!A.identity(u.life) || ids.has(u.life) || !mass(u.mass) || !Number.isSafeInteger(u.cells) ||
                u.cells<0 || u.cells>16 || typeof u.earning!=='boolean' || typeof u.input!=='boolean' ||
                !['alive','dead','connecting','reconnecting','unknown'].includes(u.state)) throw Error('Invalid Day 12 unit');
            ids.add(u.life);
        }
        for(const i of inputs) {
            if (!A.identity(i.life) || !Number.isFinite(i.t) || i.t<0 || i.t>f.at ||
                !['split','eject','aim'].includes(i.action)) throw Error('Invalid Day 12 input');
        }
        // Exactly the pair: a third unit could feed the secondary unseen by the earning life's consumption.
        if (units.length!==2 || units.some(u=>u.state!=='alive'||u.cells===0||u.mass===0) ||
            units.length!==f.ownedLives.length || f.ownedLives.some(id=>!ids.has(id))) return null;
        const main=units.filter(u=>u.earning), active=units.filter(u=>u.input);
        if(main.length!==1 || active.length!==1 || main[0]!.life!==f.localLife ||
            main[0]!.mass!==w.mass || main[0]!.cells!==w.count) return null;
        const secondary=units.filter(u=>!u.earning).sort((a,b)=>a.life<b.life?-1:a.life>b.life?1:0)[0]!;
        const pair: Pair=[main[0]!,secondary];
        const focus=active[0]!.life===pair[0].life?0:active[0]!.life===pair[1].life?1:-1;
        // An eat between the two units shows in the earning life's consumption (eat ownUnit or loss by ownUnit).
        const ownUnit=c.some(x=>(x.kind==='eat'&&x.target==='ownUnit')||(x.kind==='loss'&&x.by==='ownUnit'));
        return { at:f.at,dt:w.intervalMs,units:pair,focus,roster:JSON.stringify([...ids].sort()),inputs,ownUnit };
    }
    const enough = (f: Frame, min: number): boolean => f.units[0].mass>=min && f.units[1].mass>=min;
    class Day12 {
        private p: Progress;
        private old: Frame | null = null;
        private holdMs=0;
        private holdRoles=0;
        private turn: { role:Role; at:number } | null=null;
        private turns: [number,number]=[0,0];
        private recovery: {role:Role; at:number; mass:number} | null=null;
        private growth: {at:number; mass:readonly [number,number]} | null=null;
        constructor(initial=empty()) { this.p=restore(initial); }
        snapshot(): Progress { return {...this.p}; }
        resetContinuity(): void {
            this.old=null; this.holdMs=this.holdRoles=0; this.turn=null; this.turns=[0,0];
            this.recovery=null; this.growth=null;
        }
        acceptMask(f: Frame | null): number {
            if(!f) {this.resetContinuity();return mask(this.p);}
            const old=this.old;
            if(!old || f.roster!==old.roster || f.units[0].life!==old.units[0].life || f.units[1].life!==old.units[1].life ||
                // r4 (R-BURST): a positive interval or an equal-time update (interval and at difference 0) continues
                f.at<old.at || f.at-old.at>1000 || (f.dt===0 && f.at!==old.at)) {
                this.resetContinuity();this.old=f;return mask(this.p);
            }
            const focus=f.focus;
            let actionAt=-1;
            if(focus>=0) {
                const life=f.units[focus as Role].life;
                for(const i of f.inputs) if(i.life===life && i.action!=='aim' && i.t>old.at && i.t<=f.at) actionAt=Math.max(actionAt,i.t);
            }
            // A focus change is observed at the snapshot, not inferred from a key or a request.
            // Only a request strictly after that observation can credit the new turn.
            if(focus!==old.focus) {
                this.turn=focus>=0 && old.focus>=0?{role:focus as Role,at:f.at}:null;
                this.recovery=null;
            }
            if(this.turn && f.at-this.turn.at>5000) this.turn=null;
            if(this.turn && actionAt>this.turn.at && focus===this.turn.role) {
                const i=this.turn.role;
                this.p.switches=Math.min(15,this.p.switches+1);this.p.switchRoles|=1<<i;
                this.turns[i]=Math.min(10,this.turns[i]+1);this.turn=null;
            }
            if(enough(f,1000)&&enough(old,1000)) {
                this.holdMs=Math.min(180000,this.holdMs+Math.min(f.dt,f.at-old.at));
                if(focus>=0&&actionAt>=0) this.holdRoles|=1<<focus;
                if(this.holdMs>=180000&&this.holdRoles===3) this.p.survival=1;
            } else {this.holdMs=this.holdRoles=0;}
            // Alternating recovery roles are durable; a recovery attempt is not.
            // Only growth in observed mass counts, regardless of its cause.
            if(this.recovery) {
                const q=this.recovery, m=f.units[q.role].mass;
                if(f.ownUnit||focus!==q.role||f.at-q.at>10000) this.recovery=null;
                else if(m>=1000&&m-q.mass>=500) {
                    this.p.recoveries=Math.min(10,this.p.recoveries+1);this.p.recoveryLast=q.role+1;
                    this.recovery=null;
                }
            }
            if(this.p.recoveries<10&&!this.recovery&&focus>=0&&actionAt>=0&&this.p.recoveryLast!==focus+1) {
                this.recovery={role:focus as Role,at:f.at,mass:f.units[focus as Role].mass};
            }
            // The first observed gain starts a window relative to the preceding snapshot.
            // Both gains must coexist; do not sum gains over a fall or reuse a completed baseline.
            if(this.growth && (f.ownUnit||f.at-this.growth.at>8000)) this.growth=null;
            if(!this.growth&&!f.ownUnit&&(f.units[0].mass>old.units[0].mass||f.units[1].mass>old.units[1].mass)) {
                this.growth={at:old.at,mass:[old.units[0].mass,old.units[1].mass]};
            }
            if(this.growth&&f.at-this.growth.at<=8000&&f.units[0].mass-this.growth.mass[0]>=1000&&
                f.units[1].mass-this.growth.mass[1]>=1000) {
                this.p.growth=Math.min(10,this.p.growth+1);this.growth=null;
            }
            if(enough(f,5000)&&f.units[0].mass+f.units[1].mass>=30000&&this.turns[0]>=10&&this.turns[1]>=10) this.p.legend=1;
            this.old=f;return mask(this.p);
        }
        /* r4 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule */
        attempt(slot: TrophySlot): TrophyObjective[] {
            const row=(id:string,label:string,current:number,target:number,unit:string):TrophyObjective=>({id,label,current,target,done:false,unit});
            if(slot===1) return this.p.survival?[]:[
                row('hold-now','Current two-unit hold',Math.floor(this.holdMs/1000),180,'seconds'),
                row('hold-units','Units with a command in this hold',(this.holdRoles&1?1:0)+(this.holdRoles&2?1:0),2,'count')];
            if(slot===5) {
                if(this.p.legend) return [];
                const u=this.old?.units;
                return [
                    row('legend-turns','Turns to each unit this run (the fewer)',Math.min(this.turns[0],this.turns[1]),10,'count'),
                    row('legend-pair','Combined mass of the pair',u?Math.min(30000,u[0].mass+u[1].mass):0,30000,'mass'),
                    row('legend-small','Mass of the smaller unit',u?Math.min(5000,u[0].mass,u[1].mass):0,5000,'mass')];
            }
            return [];
        }
    }
    const objective=(id:string,label:string,current:number,target:number):TrophyObjective=>({id,label,current,target,done:current>=target,unit:'count'});
    DailyTrophies.registerDay(A.defineGroupedDay<Progress,Frame|null>({
        date:'01-12',revision:4,schema:1,capabilities:caps,restore,project,create:initial=>new Day12(initial),
        // R-BURST: revision 2 progress means the same in revision 3 (thresholds and keys unchanged): it carries over
        // r4: revision 3 progress means the same in revision 4 (rules unchanged): it carries over too
        migrate:c=>restore(c.data),
        attempt:(m,slot)=>(m as Day12).attempt(slot),
        objectives:(p,slot)=>{
            switch(slot) {
                case 1:return [objective('survival','Complete the active two-unit hold',p.survival,1)];
                case 2:return [objective('switches','Observed switches with a later command',p.switches,15),
                    objective('roles','Both unit roles', (p.switchRoles&1?1:0)+(p.switchRoles&2?1:0),2)];
                case 3:return [objective('recoveries','Alternating mass recoveries',p.recoveries,10)];
                case 4:return [objective('growth','Paired mass gains',p.growth,10)];
                case 5:return [objective('legend','Complete the two-unit mastery run',p.legend,1)];
            }
        }
    }));
})();
