import type {EvidenceFrame, EvidenceMessage, Boundary} from './evidence';
import type {Slot} from './completion';
import {validOwnership,identity} from './ownership';
/** Extensible versioned capability names are declared by each package. */
export interface Capability {readonly id:string; readonly revision:number}
export type CheckpointData=Readonly<Record<string,number>>;
export interface Checkpoint {readonly version:1; readonly date:string; readonly revision:number; readonly schema:number; readonly data:CheckpointData}
export interface Objective {readonly id:string; readonly label:string; readonly current:number; readonly target:number; readonly done:boolean; readonly unit:string}
export interface DayMachine {
 acceptMask(message:EvidenceMessage):number;
 checkpoint():Checkpoint;
 progress(slot:Slot):readonly Objective[];
 resetContinuity():void;
}
export interface DayDefinition {
 readonly version:1; readonly date:string; readonly revision:number; readonly schema:number;
 readonly requiredCapabilities:readonly Capability[];
 create(checkpoint?:Checkpoint):DayMachine;
}
interface Legacy<P,F> {acceptMask(frame:F):number; snapshot():P; resetContinuity():void}
interface Hooks<P extends object,F> {
 readonly date:string; readonly revision:number; readonly schema:number;
 readonly capabilities:readonly string[];
 create(initial?:P):Legacy<P,F>;
 restore(raw:unknown):P;
 project(frame:EvidenceFrame):F;
 objectives(p:P,slot:Slot):readonly Objective[];
 settle?(machine:Legacy<P,F>,complete:boolean):number;
}
/** Stateful candidate boundary. SDK discards a failed group and restores its last
 * valid checkpoint. No award/IO and no private engine dependencies here. */
export function defineDay<P extends object,F>(h:Hooks<P,F>):DayDefinition {
 const caps=Object.freeze(h.capabilities.slice().sort().map(id=>Object.freeze({id,revision:1})));
 if(new Set(caps.map(x=>x.id)).size!==caps.length)throw Error('Duplicate capabilities');
 return Object.freeze({version:1 as const,date:h.date,revision:h.revision,schema:h.schema,requiredCapabilities:caps,
  create(cp?:Checkpoint):DayMachine {
   if(cp&&(cp.version!==1||cp.date!==h.date||cp.revision!==h.revision||cp.schema!==h.schema))throw Error('Incompatible checkpoint');
   const machine=h.create(cp?h.restore(cp.data):undefined);
   let lastSeq=-1,lastAt=-1,stream:string|null=null,life:string|null=null,failed=false;
   const reset=()=>{machine.resetContinuity();stream=null;life=null};
   return Object.freeze({
    acceptMask(m:EvidenceMessage):number {
     if(failed)throw Error('Evaluator faulted');
     try {
      if(!m||m.version!==1||!identity(m.stream)||!identity(m.life)||!Number.isSafeInteger(m.seq)||m.seq<1||!Number.isFinite(m.at)||m.at<0||!validOwnership(m)||m.life!==m.localLife)throw Error('Invalid canonical header');
      if(m.seq<=lastSeq)return 0;
      if(m.at<lastAt)throw Error('Clock reversed');
      const gap=lastSeq>=0&&m.seq!==lastSeq+1;
      const same=!gap&&stream===m.stream&&life===m.life;
      lastSeq=m.seq;lastAt=m.at;
      if(!same)reset();
      if(m.kind==='boundary'){
       if(!['gap','life-end','reset','ineligible','combat-settled'].includes(m.reason))throw Error('Unknown boundary');
       const mask=m.reason==='combat-settled'&&same&&m.complete===true&&h.settle?h.settle(machine,true):0;
       reset();return mask;
      }
      if(m.kind!=='frame'||typeof m.eligible!=='boolean'||typeof m.continuity!=='boolean'||typeof m.spawnConfirmed!=='boolean')throw Error('Invalid canonical message');
      if(!m.eligible||!m.continuity||gap){reset();return 0;}
      stream=m.stream;life=m.life;
      const mask=machine.acceptMask(h.project(m));
      if(!Number.isInteger(mask)||mask<0||mask>31)throw Error('Invalid mask');
      return mask;
     } catch(e){failed=true;reset();throw e}
    },
    checkpoint():Checkpoint {if(failed)throw Error('Evaluator faulted');const data=h.restore(machine.snapshot()) as CheckpointData;if(JSON.stringify(data).length>4096)throw Error("Checkpoint too large");return {version:1,date:h.date,revision:h.revision,schema:h.schema,data}},
    progress(slot:Slot):readonly Objective[]{if(failed)throw Error('Evaluator faulted');return h.objectives(machine.snapshot(),slot)},
    resetContinuity:reset,
   });
  },
 });
}
