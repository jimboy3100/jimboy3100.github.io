import {defineDay} from '../../contracts/day';
import {January03,objectives,restoreProgress,Progress,Frame} from './january03';
export const day=defineDay<Progress,Frame>({date:'01-03',revision:1,schema:1,
 capabilities:['source.agario.live','ownership','lifecycle','combat.eats','split.confirmed','party.ownership','split.lineage','jump.motion','event.time-bounds','interference','source.agario.party'],
 create:initial=>new January03(initial),restore:restoreProgress,
 project(f){const c=f.cooperativeMotion;if(!c)throw Error('Missing cooperative motion evidence');return {stream:f.stream,seq:f.seq,localLife:f.localLife,ownedLives:f.ownedLives,eligible:f.eligible,continuous:f.continuity,events:c.events,alive:c.alive,donorLeaves:c.donorLeaves}},
 objectives:(p,s)=>objectives(p,s).map(o=>({...o,unit:'count'})),
});
