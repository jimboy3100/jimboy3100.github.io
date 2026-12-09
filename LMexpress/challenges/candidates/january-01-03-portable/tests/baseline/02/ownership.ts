/** Engine-neutral identity contract. Tokens are opaque life incarnations from a trusted
 * adapter, never display names, skins, colours, wire IDs or a candidate event.
 * ownedLives includes every locally controlled unit, even inactive Multibox units. */
export interface Ownership { readonly localLife:string; readonly ownedLives:readonly string[] }
export const identity=(x:unknown):x is string=>typeof x==='string'&&x.length>0&&x.length<=160;
export function validOwnership(f:Ownership):boolean {
 return identity(f.localLife)&&Array.isArray(f.ownedLives)&&f.ownedLives.length>0&&f.ownedLives.length<=64&&f.ownedLives.every(identity)&&new Set(f.ownedLives).size===f.ownedLives.length&&f.ownedLives.includes(f.localLife);
}
export function independent(f:Ownership,owner:unknown):boolean {return identity(owner)&&!f.ownedLives.includes(owner);}
