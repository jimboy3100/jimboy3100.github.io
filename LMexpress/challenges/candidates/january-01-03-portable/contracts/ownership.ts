/** Engine-neutral identity contract. Tokens are opaque life incarnations from a trusted
 * adapter, never display names, skins, colours, wire IDs or a candidate event.
 * ownedLives includes every locally controlled unit, even inactive Multibox units. */
export interface Ownership { readonly localLife:string; readonly ownedLives:readonly string[] }
export const identity=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=160;
export function validOwnership(f:Ownership):boolean {
 const a=f.ownedLives;
 if(!identity(f.localLife)||!Array.isArray(a)||a.length===0||a.length>64)return false;
 let found=false;const seen=a.length>8?new Set<string>():null;
 for(let i=0;i<a.length;i++){const owner=a[i];if(!identity(owner))return false;
  if(seen){if(seen.has(owner))return false;seen.add(owner)}else if(a.indexOf(owner)!==i)return false;
  if(owner===f.localLife)found=true;
 }return found;
}
export function independent(f:Ownership,owner:unknown):boolean {return identity(owner)&&!f.ownedLives.includes(owner);}
