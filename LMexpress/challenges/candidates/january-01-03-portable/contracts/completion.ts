/** Five-slot completion bitmask. Bit zero = slot one. Not a durable award ledger. */
export type Slot=1|2|3|4|5;
export function slotsFromMask(mask:number):Slot[]{const out:Slot[]=[];for(let i=0;i<5;i++)if(mask&(1<<i))out.push((i+1) as Slot);return out}
