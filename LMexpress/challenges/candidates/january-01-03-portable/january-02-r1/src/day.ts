import {defineDay} from '../../contracts/day';
import {January02,objectives,restoreProgress,Progress,Frame} from './january02';
export const day=defineDay<Progress,Frame>({date:'01-02',revision:1,schema:1,
 capabilities:['source.agario.live','ownership','lifecycle','world.mass','combat.eats','split.confirmed','virus.remote','interference'],
 create:initial=>new January02(initial),restore:restoreProgress,
 project(f){const w=f.world;if(!w||!f.splitInteractions)throw Error('Missing split/virus/world evidence');return {life:f.life,segment:f.stream,seq:f.seq,at:f.at,localLife:f.localLife,ownedLives:f.ownedLives,eligible:f.eligible,continuity:f.continuity,spawnConfirmed:f.spawnConfirmed,ownMass:w.mass,ownCount:w.count,events:f.splitInteractions}},
 objectives:(p,s)=>objectives(p,s).map(o=>({id:o.id,label:o.id.replace(/-/g," "),current:o.value,target:o.target,done:o.value>=o.target,unit:o.unit})),
});
