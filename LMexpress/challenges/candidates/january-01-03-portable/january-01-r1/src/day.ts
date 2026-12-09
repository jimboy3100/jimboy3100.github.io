import {defineDay} from '../../contracts/day';
import {January01,objectives,restoreProgress,Progress,Frame} from './january01';
export const day=defineDay<Progress,Frame>({date:'01-01',revision:1,schema:1,
 capabilities:['source.agario.live','ownership','lifecycle','world.cells','combat.accounting','combat.eats','merge.natural','rank.fresh'],
 create:initial=>new January01(initial),restore:restoreProgress,
 project(f){const w=f.world,r=f.rank;if(!w||!w.cells||w.births===undefined||!r||!f.combat)throw Error('Missing world/combat/rank evidence');
 return {life:f.life,segment:f.stream,seq:f.seq,at:f.at,localLife:f.localLife,ownedLives:f.ownedLives,eligible:f.eligible,continuity:f.continuity,spawnConfirmed:f.spawnConfirmed,ownBirths:w.births,own:w.cells,eats:f.combat,rankOwner:r.owner,rank:r.rank,rankFresh:r.fresh,population:r.population,rankEpoch:r.epoch}},
 objectives:(p,s)=>objectives(p,s).map(o=>({id:o.id,label:o.id.replace(/-/g," "),current:o.value,target:o.target,done:o.value>=o.target,unit:o.unit})),
 settle:(m,complete)=>(m as January01).closeCombatSegment(complete).reduce((mask,slot)=>mask|(1<<(slot-1)),0),
});
