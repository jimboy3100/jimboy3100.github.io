/* Day 08, revision 5 (#238 DC-C05). Revision 4 is kept as released, superseded. The attempt running now is shown
 * after each unfinished trial's durable rows (contract 1.12.0 `attempt`), read only, never stored, never a stage:
 * - slot 1: the credited seconds of the running survival at 1,000 mass;
 * - slot 2 (while this life is observed from its spawn and not yet credited): the eject requests of this life;
 * - slot 3: no attempt row (its durable rows already add the captures of every adjacent update);
 * - slot 4: the eject requests since taking first place, while that window runs;
 * - slot 5: the credited seconds of the running top-three hold.
 * Rules, thresholds, keys and schema 1 are unchanged; a revision 4 checkpoint (and, as before, revisions 1 to 3) is
 * migrated as it is. */
/* January 8, revision 4 (#223 dt-burst, INVENTORY.md R-BURST). Revisions 1 to 3 are kept as released, superseded;
 * revision 3's text follows this paragraph. The collector stamps a world update with the time its
 * handling began (live-game.ts hooks.begin) and a stall gap, and with it the settlement, with the time it was pushed in hooks.commit, after the update was applied; a
 * transaction's at is the largest stamp sent so far. So the update right after a settled stall carries the gap's
 * stamp and the next update's interval (from the stalled update's begin) is longer than its at difference by that
 * handling time; and an update handled within the clock resolution of the previous one (the queued updates of a
 * burst after a delay are handled back to back, one task each) has the same stamp: interval and at difference 0.
 * Revision 3 needed a positive interval no longer than the at difference, so it ended the survival, the eject count,
 * the crown window and the top-three hold at the second update after every settled stall and at every equal-time update. Revision 4 changes:
 * - an update continues the last one when its at difference is 0 to 2 s and its interval is positive, or both
 * are 0 (an equal-time update); the credited time is the smaller of the interval and the at difference, so an
 * equal-time update credits nothing and no time is credited twice or across a stall;
 * - rules, thresholds, keys and schema 1 otherwise unchanged; a checkpoint of an earlier revision is migrated as it is.
 */
/* January 8, revision 3 (#223 stall-modes, INVENTORY.md R8-2). Revisions 1 and 2 are kept as released, superseded;
 * revision 2's text follows this paragraph. Revision 3 requires combat.accounting (and combat.eats, which the
 * accounting requires): the Legend Mod Party-local descriptor offers them since version 7-party-local. A stall (one
 * world update more than 250 ms late at the official 40 ms rate, #223 R-SIM) that the accounting settled complete no
 * longer ends the running attempts (the five-minute survival, the eject count of the life, the crown window and the
 * top-three hold): a stall loses no update, and the settlement certifies that no own cell left the segment unseen.
 * Only the update right after the settled boundary (no message between them: its seq is the previous accepted
 * update's seq + 2) continues them; anything between the boundary and the next update (an incomplete update) ends
 * them, as any other break (R-STALL with the hole fix). The interval across the stall is never credited (world.interval
 * is 0 after a gap; an update right after the boundary with an interval is no continuation). Until the new stream's
 * first board the rank is unknown: that wait keeps the crown window and the top-three hold without credit (no time,
 * no eject request counted for the crown; 5,000 mass is still required for the hold); a fresh rank out of the top
 * three or out of the listed rows, or any other break, ends them as in revision 2. A teammate's cell is a remote cell
 * like any other for the accounting (independent of the local lives; nothing proves party membership). Thresholds,
 * keys and schema 1 unchanged; a revision 1 or 2 checkpoint is migrated as it is.
 */
/* January 8, revision 2 (#223 reachability review R8-1). Change from revision 1 (kept, superseded): the
 * life's observed spawn belongs to the life token. Revision 1 cleared it at every break (a stall of one world
 * update, a relay claim older than 3 s, a missing family), so after any break the rest of that life could no longer
 * count for slot 2 (50 eject requests in a life observed from its spawn): a player who started feeding after a
 * stall lost the life. Party mode offers no combat.accounting (the Party-local descriptor), so a stall cannot be
 * told from a lost update; the spawn is proven once per life and no missing update can fake it, so it is kept
 * for the life; the eject count, the holds and the crown window still restart at every break as in revision 1,
 * and a joined life (no confirmed spawn) still earns nothing for slot 2. Thresholds and checkpoint unchanged; a
 * revision 1 checkpoint is migrated as it is.
 * Revision 1 header:
 * January 8, revision 1: Party Domination, a grouped day (API 3) of the Daily Trophy SDK. Owner decision D4: the
 * candidate r2 design (sdk/candidates/01-08-r2 @ 83dff5e2b7, kept with r1 as the candidate record), personal
 * contributions in Party context, packaged as the first released revision. Pure API 3 rules: no game changes,
 * timers, storage, network, DOM or extra collector.
 *
 * Party context, never proof (D4): the day needs official Party mode, a party token and at least one
 * fresh relay claim of a teammate (membership 'claimed'). A relay claim is what Legend Mod clients
 * report about themselves, not server-proven membership; it gates the context only. No objective
 * claims a recipient, a teammate's rank or an enemy: eject requests are intent (not delivered mass),
 * a captured cell may belong to a teammate (the protocol does not tell), ranks are the player's own.
 * One local life (no Multibox); an eaten or lost own-unit cell, an input of another life, a missing
 * family or a gap ends the attempt.
 *
 * Changes from the candidate r2 (INVENTORY.md decision log B2-5): the leaderboard slots (4 and 5)
 * need a fresh board of at least 5 players, so that a near-empty Party room gives no first or top
 * three; slot 5 asks for 5,000 personal mass held in the top three for three consecutive minutes (was
 * 3,000 mass for one minute, easier than slot 1); the slot 3 objective id 'capture-mass' (the SDK
 * refuses the candidate's upper-case 'captureMass', so the candidate faulted at its first save).
 * Checkpoint schema 1.
 * Tests: days/01-08/r3/tests.js. */
(function () {
    'use strict';
    type Progress = { survival:number; feeding:number; captures:number; captureMass:number; crown:number; top:number };
    const A = DailyTrophies.authoring;
    const limits = Object.freeze({survival:1,feeding:3,captures:20,captureMass:5000,crown:1,top:1});
    /* the leaderboard slots: a fresh board of at least BOARD players; slot 5 holds TOP_MASS for TOP_MS */
    const BOARD = 5, TOP_MASS = 5000, TOP_MS = 180000;
    const keys = Object.keys(limits) as (keyof Progress)[];
    const empty = (): Progress => ({survival:0,feeding:0,captures:0,captureMass:0,crown:0,top:0});
    function restore(raw: unknown): Progress {
        if (!raw || typeof raw!=='object' || Array.isArray(raw)) throw Error('Invalid Party checkpoint');
        const r=raw as Record<string,unknown>, p=empty();
        if(Object.keys(r).length!==keys.length) throw Error('Invalid Party checkpoint keys');
        for(const k of keys) {
            const v=r[k]; if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>limits[k]||(k!=='captureMass'&&!Number.isSafeInteger(v))) throw Error('Invalid Party counter '+k);
            p[k]=v;
        }
        return p;
    }
    function mask(p: Progress): number { return (p.survival?1:0)|(p.feeding>=3?2:0)|(p.captures>=20&&p.captureMass>=5000?4:0)|(p.crown?8:0)|(p.top?16:0); }
    class PartyLocalDay {
        p: Progress;
        life='';
        spawn=false;
        fed=false;
        last: {seq:number; at:number; mass:number; rank:number|null; epoch:number; fresh:boolean}|null=null;
        survivalMs=0; topMs=0; feedCount=0; crownAt:number|null=null; crownCount=0;
        /* r3: frames accepted since the last complete settlement; resumed: the last break was a settled stall;
         * blind: since that stall no fresh board yet (the rank is unknown, which ends no window or hold) */
        dirty=false; resumed=false; blind=false;
        constructor(initial=empty()){this.p=restore(initial);}
        snapshot(){return {...this.p};}
        /* R8-1: the spawn stays with the life token (set at the life's first frame, acceptMask) */
        drop(){this.last=null;this.survivalMs=0;this.topMs=0;this.feedCount=0;this.crownAt=null;this.crownCount=0;this.resumed=false;this.blind=false;}
        /* R8-2: a break right after a complete settlement (a stall) keeps the attempts; any other break drops them */
        resetContinuity(){if(this.dirty)this.drop();else if(this.last){this.resumed=true;this.blind=true;}this.dirty=false;}
        settle(){this.dirty=false;return mask(this.p);}
        acceptMask(f:TrophyDayFrame):number {
            this.dirty=true;
            const w=f.world,r=f.rank,o=f.observed,u=o?.units?.[0],party=o?.party,inputs=o?.inputs,consumption=f.consumption;
            if(!w||!r||!o||!u||!party||!inputs||!consumption||w.intervalMs===undefined) {this.drop();return mask(this.p);}
            if(!Number.isFinite(w.mass)||w.mass<0||w.mass>1e9||!Number.isInteger(w.count)||w.count<0||w.count>16||
               !Number.isFinite(w.intervalMs)||w.intervalMs<0||w.intervalMs>1000||!Number.isSafeInteger(r.epoch)||r.epoch<0||
               (r.rank!==null&&(!Number.isInteger(r.rank)||r.rank<1))||!Number.isInteger(r.population)||r.population<0||inputs.length>4096||consumption.length>4096) throw Error('Invalid Party world');
            let ejects=0,captures=0,captureMass=0,unsafe=false;
            for(const i of inputs){
                if(!A.identity(i.life)||!Number.isFinite(i.t)||i.t<0) throw Error('Invalid Party input');
                if(i.life!==f.localLife) unsafe=true;
                else if(i.action==='eject') ejects++;
            }
            for(const c of consumption){
                if(!Number.isFinite(c.mass)||c.mass<0||c.mass>1e9) throw Error('Invalid Party consumption');
                if(c.kind==='eat'&&c.target==='ownUnit'||c.kind==='loss'&&c.by==='ownUnit') unsafe=true;
                if(c.kind==='eat'&&c.target==='cell'&&c.mass>=100){captures++;captureMass+=c.mass;}
            }
            const eligible=f.eligible&&f.continuity&&A.validOwnership(f)&&f.ownedLives.length===1&&o.incomplete.length===0&&
                o.units?.length===1&&u.life===f.localLife&&u.earning&&u.input&&u.state==='alive'&&u.cells===w.count&&u.mass===w.mass&&
                w.count>0&&party.mode===':party'&&party.token&&party.relayClaims>0&&party.membership==='claimed'&&!unsafe;
            if(this.life!==f.life){this.drop();this.life=f.life;this.fed=false;this.spawn=eligible&&f.spawnConfirmed;}
            if(!eligible){this.drop();return mask(this.p);}
            // R8-2 (hole fix): only the update right after the settled boundary continues; anything between them drops
            if(this.resumed&&!(this.last&&f.seq===this.last.seq+2))this.drop();
            const resumed=this.resumed;this.resumed=false;
            const old=this.last,dt=old?f.at-old.at:0;
            // r3: the update right after a settled stall continues with no interval (none is credited across a stall)
            // r4 (R-BURST): a positive interval or an equal-time update continues; the credit is the smaller of interval and at difference
            const adjacent=!!old&&(resumed?dt>0&&w.intervalMs===0:dt>=0&&dt<=2000&&(w.intervalMs>0||dt===0));
            const credit=adjacent?Math.min(w.intervalMs,dt):0;
            if(old&&!adjacent)this.drop();
            const fresh=r.fresh&&r.owner===f.localLife&&r.rank!==null&&r.population>=BOARD;
            const rank=fresh?r.rank:null;
            // R8-2: until the first fresh board after a settled stall the rank is unknown (no credit, nothing ends for it)
            const unknown=this.blind&&!r.fresh, bridging=this.blind;
            if(adjacent&&old){
                this.survivalMs=old.mass>=1000&&w.mass>=1000?Math.min(300000,this.survivalMs+credit):0;
                if(this.survivalMs>=300000)this.p.survival=1;
                // Sent eject requests are intent, not successful pellets or a recipient.
                if(old.mass<300||w.mass<300)this.feedCount=0;
                if(this.spawn&&!this.fed&&old.mass>=300&&w.mass>=300){
                    this.feedCount+=ejects;if(this.feedCount>=50){this.p.feeding=Math.min(3,this.p.feeding+1);this.fed=true;}
                }
                this.p.captures=Math.min(20,this.p.captures+captures);this.p.captureMass=Math.min(5000,this.p.captureMass+captureMass);
                if(this.crownAt!==null&&(f.at-this.crownAt>300000||(!fresh&&!unknown)||old.mass<300||w.mass<300)) {this.crownAt=null;this.crownCount=0;}
                if(this.crownAt!==null&&!unknown&&old.mass>=300&&w.mass>=300){this.crownCount+=ejects;if(this.crownCount>=50)this.p.crown=1;}
                if(this.crownAt===null&&rank===1&&old.rank!==1){this.crownAt=f.at;this.crownCount=0;}
                const massOk=old.mass>=TOP_MASS&&w.mass>=TOP_MASS;
                if(unknown)this.topMs=massOk?this.topMs:0;
                else if(bridging)this.topMs=fresh&&rank!==null&&rank<=3&&massOk?this.topMs:0;
                else this.topMs=fresh&&old.fresh&&rank!==null&&rank<=3&&old.rank!==null&&old.rank<=3&&old.epoch===r.epoch&&massOk?Math.min(TOP_MS,this.topMs+credit):0;
                if(this.topMs>=TOP_MS)this.p.top=1;
            }else if(rank===1){this.crownAt=f.at;this.crownCount=0;}
            if(r.fresh)this.blind=false;
            // while the rank is unknown the last known one stays (a crown is taken only from another rank)
            this.last={seq:f.seq,at:f.at,mass:w.mass,rank:unknown&&old?old.rank:rank,epoch:r.epoch,fresh};
            return mask(this.p);
        }
        /* r5 (DC-C05): the attempt running now, read only; nothing here is stored or changes a rule */
        attempt(s:TrophySlot):TrophyObjective[] {
            if(mask(this.p)&(1<<(s-1)))return [];
            const row=(id:string,label:string,current:number,target:number,unit:string):TrophyObjective=>({id,label,current,target,done:false,unit});
            const secs=(ms:number):number=>Math.floor(Math.max(0,ms)/1000);
            switch(s){
                case 1:return [row('survival-now','Current survival at 1,000 mass',secs(this.survivalMs),300,'seconds')];
                case 2:return [row('feed-life','Eject requests this life',this.spawn&&!this.fed?this.feedCount:0,50,'count')];
                case 3:return [];
                case 4:return [row('crown-requests','Eject requests since taking first place',this.crownAt!==null?this.crownCount:0,50,'count')];
                default:return [row('top-hold','Current top-three hold',secs(this.topMs),TOP_MS/1000,'seconds')];
            }
        }
    }
    const capabilities=["combat.accounting","combat.eats","consumption.own","lifecycle","observe.input","observe.party","observe.source","observe.units","ownership","rank.fresh","source.agario.live","source.agario.party-local","world.interval","world.mass"];
    function rows(p:Progress,s:TrophySlot):readonly TrophyObjective[]{
        // objective ids are lower case (the SDK refuses the candidate's 'captureMass')
        const row=(k:keyof Progress,label:string,unit:'count'|'mass'='count'):TrophyObjective=>({id:k==='captureMass'?'capture-mass':k,label,current:p[k],target:limits[k],done:p[k]>=limits[k],unit});
        switch(s){
            case 1:return [row('survival','Five-minute Party survival')];
            case 2:return [row('feeding','Lives with 50 eject requests')];
            case 3:return [row('captures','Captured player cells'),row('captureMass','Captured player mass','mass')];
            case 4:return [row('crown','First-place feeding effort')];
            case 5:return [row('top','Three minutes in the personal top three')];
        }
    }
    DailyTrophies.registerDay(A.defineGroupedDay<Progress,TrophyDayFrame>({date:'01-08',revision:5,schema:1,capabilities,create:initial=>new PartyLocalDay(initial),restore,project:f=>f,objectives:rows,
        settle:m=>(m as PartyLocalDay).settle(),
        // DC-C05: revision 4 progress means the same in revision 5: it carries over as it is;
        // R-BURST: revision 1 to 3 progress means the same in revision 4; R8-2: revision 1 and 2 progress means the same here (thresholds and keys unchanged): it carries over (SDK 1.11.1)
        migrate:c=>restore(c.data),
        attempt:(m,s)=>(m as PartyLocalDay).attempt(s)}));
})();
