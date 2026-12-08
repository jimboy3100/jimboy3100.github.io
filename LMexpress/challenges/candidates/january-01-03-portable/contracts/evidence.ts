/** Portable candidate contract v1, not the existing LM SDK v2. Pure data only.
 * One host message format; family views are optional and selected at subscription.
 * All IDs are scoped incarnations and all numbers are finite. Unknown is not proof.
 * No host may infer ownership/lineage or fabricate timing. See CONTRACT.md. */
import type {Ownership} from './ownership';
export type Eat = Readonly<{ victim: string; eater: string; victimOwner:string; eaterOwner:string|null; kind: 'enemy' | 'loss' | 'merge' | 'unknown-loss'; mass: number }>;
export interface WorldCombatView extends Ownership {
  readonly life: string;             // globally unique within a day, not nickname
  readonly segment: string;          // changes on faults, gaps, resets or assistance
  readonly seq: number;              // strictly increasing across all frames of this evaluator
  readonly at: number;               // monotonic milliseconds, same process
  readonly eligible: boolean;
  readonly spawnConfirmed: boolean;  // first observed frame of a genuinely new life
  readonly ownBirths: number;         // all new owned entities in this committed packet
  readonly own: readonly Readonly<{ id: string; mass: number; owner:string }>[];
  readonly eats: readonly Eat[];     // ordered, committed, already deduplicated
  readonly continuity: boolean;      // false if loss/ownership evidence incomplete
  readonly rankOwner: string|null;
  readonly rank: number | null;      // null = unknown, NOT outside top ten
  readonly rankFresh: boolean;
  readonly population: number;
  readonly rankEpoch: number;        // changes on any rank/freshness/population transition
}

export type SplitInteraction =
  | Readonly<{kind:'split'; owner:string; action:string; children:readonly string[]; beforeMass:number; beforeCount:number}>
  | Readonly<{kind:'loss'; victimOwner:string; eaterOwner:string; victim:string; eater:string; mass:number; eaterMass:number}>
  | Readonly<{kind:'virus'; eaterOwner:string; eater:string; virus:string; beforeMass:number; ordinaryNearby:boolean}>
  | Readonly<{kind:'capture'; victimOwner:string; eaterOwner:string; victim:string; eater:string; mass:number}>
  | Readonly<{kind:'unknown-loss'}>;
export interface SplitInteractionView extends Ownership {
  readonly life:string; readonly segment:string; readonly seq:number; readonly at:number;
  readonly eligible:boolean; readonly continuity:boolean; readonly spawnConfirmed:boolean;
  readonly ownMass:number; readonly ownCount:number; readonly events:readonly SplitInteraction[];
}

export interface EventTime { readonly lo:number; readonly hi:number }
export type CooperativeEvent = EventTime & (
 | {readonly kind:'begin';readonly attacker:string;readonly donor:string;readonly enemyOwner:string;readonly target:string;readonly root:string;readonly initialMass:number;readonly targetMass:number}
 | {readonly kind:'donor-split';readonly owner:string;readonly parent:string;readonly children:readonly [string,string]}
 | {readonly kind:'jump';readonly owner:string;readonly action:string;readonly cell:string;readonly totalBefore:number;readonly cellMass:number}
 | {readonly kind:'transfer';readonly victimOwner:string;readonly eaterOwner:string;readonly victim:string;readonly eater:string;readonly action:string;readonly mass:number;readonly inJump:boolean}
 | {readonly kind:'kill';readonly eaterOwner:string;readonly victim:string;readonly owner:string;readonly eater:string;readonly action:string;readonly mass:number;readonly eaterMass:number;readonly inJump:boolean}
 | {readonly kind:'interference'} // hostile losses, unknown events, other gains, merges, splits, pops, disappearance or motion uncertainty
);
// localLife is supplied independently by the trusted local connection/own-cell registry,
// never derived from begin, nickname, skin, team, observer or enemy evidence.
export interface CooperativeMotionView extends Ownership {readonly stream:string;readonly seq:number;readonly eligible:boolean;readonly continuous:boolean;readonly events:readonly CooperativeEvent[];readonly alive:readonly string[];readonly donorLeaves:readonly string[]}

export interface EvidenceFrame extends Ownership {
 readonly kind:'frame'; readonly version:1;
 readonly stream:string; readonly life:string; readonly seq:number; readonly at:number;
 readonly eligible:boolean; readonly continuity:boolean; readonly spawnConfirmed:boolean;
 readonly world?: Readonly<{mass:number; count:number; births?:number; cells?:WorldCombatView['own']}>;
 readonly rank?: Readonly<{owner:string|null; rank:number|null; fresh:boolean; population:number; epoch:number}>;
 readonly combat?: readonly Eat[];
 readonly splitInteractions?: readonly SplitInteraction[];
 readonly cooperativeMotion?: Readonly<{events:readonly CooperativeEvent[]; alive:readonly string[]; donorLeaves:readonly string[]}>;
}
export interface Boundary extends Ownership {
 readonly kind:'boundary'; readonly version:1; readonly stream:string; readonly life:string; readonly seq:number; readonly at:number;
 readonly reason:'gap'|'life-end'|'reset'|'ineligible'|'combat-settled';
 /** Explicit trusted positive certification only for combat-settled. */
 readonly complete?:boolean;
}
export type EvidenceMessage=EvidenceFrame|Boundary;
