/* Legend Mod live daily trophies: the external package API, version 2 (#140).
 *
 * Stable path: LMexpress/challenges/core/live-api.d.ts. A daily package (days/MM-DD/rN/live.ts) is
 * type checked against these declarations only; it never needs the engine's private types. The
 * runtime is LMexpress/challenges/core/live.ts (window.LMLiveTrophies), the game adapter that
 * observes live games is live-game.ts. Authoring guide: LMexpress/challenges/LIVE.md.
 *
 * Version 2 is a passive observer of live Agar.io games. It does not reinterpret version 1
 * (LmChallengeExpansionV1, the Practice scenario contract of sdk.ts): a version 1 package is never
 * run by the live runtime and a version 2 package is never run by LMChallengeSDK.play.
 *
 * Everything here is plain data: no DOM, no engine object, no socket, no command. Declarations
 * only, no runtime code. */

/** The five trophy slots of a day. Slot n awards exactly n trophies (15 per day). */
type LmLiveSlotV2 = 1 | 2 | 3 | 4 | 5;

/** Evidence families a package may require (LIVE.md "Capabilities"). A day that requires a capability
 * the running source does not support is never activated (fail closed). */
type LmLiveCapabilityV2 =
    /** the source: the main player (P1) of an official Agar.io FFA server */
    | 'source.agario.ffa'
    /** life.start and life.end */
    | 'evidence.life'
    /** world: own mass, own cell count and the credited eligible interval of every committed update */
    | 'evidence.world'
    /** eat: an own cell consumed food, a virus, ejected mass or another player's cell */
    | 'evidence.eat'
    /** loss: an own cell was consumed (by another player's cell, a virus or an unknown eater) */
    | 'evidence.loss'
    /** merge: an own cell consumed another own cell */
    | 'evidence.merge'
    /** own.added / own.removed: own cells that appeared or disappeared without an eat record */
    | 'evidence.cells'
    /** rank and rank.time: the own row of a committed leaderboard packet */
    | 'evidence.rank';

/** JSON-compatible data: the only thing a checkpoint may hold. */
type LmLiveJsonV2 = null | boolean | number | string | readonly LmLiveJsonV2[] | { readonly [key: string]: LmLiveJsonV2 };

/** Fields of every evidence record. All numbers are finite. */
interface LmLiveEvidenceBaseV2 {
    /** strictly increasing per tracking session, from 1; the order the evidence is delivered in */
    readonly seq: number;
    /** monotonic milliseconds (performance.now of the page) when the evidence was committed */
    readonly t: number;
    /** random id of this page's tracking session; never reused after a reload */
    readonly session: string;
    /** connection generation inside the session (1, 2, ...): a new socket is a new generation */
    readonly conn: number;
    /** life id inside the session (1, 2, ...; 0 when no life is running) */
    readonly life: number;
    /** world epoch inside the session: increases when the world is reset or flushed */
    readonly epoch: number;
    /** ordinal of the committed world update inside the session (0: not from a world update) */
    readonly packet: number;
}

/** A confirmed spawn of the main player (the server's first own-cell id of a new life). joined:
 * tracking began while this life was already running (the first life after the day's package
 * loaded): the evidence of the life before this record is unknown, so whole-life objectives should
 * not count it. */
interface LmLiveLifeStartV2 extends LmLiveEvidenceBaseV2 {
    readonly kind: 'life.start';
    readonly joined: boolean;
}

/** The end of a life, or of the observable part of it. Delivered once per life, after every other
 * evidence of that life. cause: death (all own cells gone in a committed update), disconnect (the
 * socket closed or a new connection started), reset (world flush/reset), ineligible (assistance,
 * Practice, replay, unsupported mode or account change), rollover (UTC midnight), stop (tracking
 * ended: page hidden for good, deactivation). */
interface LmLiveLifeEndV2 extends LmLiveEvidenceBaseV2 {
    readonly kind: 'life.end';
    readonly cause: 'death' | 'disconnect' | 'reset' | 'ineligible' | 'rollover' | 'stop';
    /** own mass at the last committed update of the life (0 after a death) */
    readonly mass: number;
}

/** One committed world update while alive and eligible. */
interface LmLiveWorldV2 extends LmLiveEvidenceBaseV2 {
    readonly kind: 'world';
    /** own mass after the update: the sum of floor(r * r / 100) of the own cells (r: the radius
     * the server sent, never the interpolated drawing size) */
    readonly mass: number;
    /** own cell count after the update */
    readonly cells: number;
    /** eligible milliseconds credited since the previous world evidence of the same life: 0 for the
     * first one of a life and after any gap; never more than the gap threshold (LIVE.md "Clocks") */
    readonly dt: number;
    /** true once, in this life, an own cell consumed a cell of the player's own multibox unit */
    readonly fed: boolean;
}

/** An own cell consumed something that is not an own cell. */
interface LmLiveEatV2 extends LmLiveEvidenceBaseV2 {
    readonly kind: 'eat';
    /** food: pellet; virus; ejected: ejected mass; cell: another player's cell; ownUnit: a cell of
     * one of the player's own multibox units (never a kill; most evaluators ignore it) */
    readonly target: 'food' | 'virus' | 'ejected' | 'cell' | 'ownUnit';
    /** the victim's wire id (only unique together with conn and epoch while it lives) */
    readonly id: number;
    /** the victim's mass before the eat, from the radius of its last committed record */
    readonly mass: number;
    /** the eating own cell's wire id */
    readonly eater: number;
}

/** An own cell was consumed by a cell that is not one of the player's own cells. A consumed cell is
 * not a killed player: the player may still have other cells. */
interface LmLiveLossV2 extends LmLiveEvidenceBaseV2 {
    readonly kind: 'loss';
    /** cell: another player's cell; virus; ownUnit: the player's own multibox unit; unknown: the
     * eater is not in view */
    readonly by: 'cell' | 'virus' | 'ownUnit' | 'unknown';
    readonly id: number;
    readonly mass: number;
}

/** An own cell consumed another own cell (a merge). */
interface LmLiveMergeV2 extends LmLiveEvidenceBaseV2 {
    readonly kind: 'merge';
    readonly id: number;
    readonly mass: number;
    readonly eater: number;
}

/** Own cells that appeared or disappeared in a committed update without an eat record. The cause is
 * unknown: a new own cell is NOT proof of a split or a virus pop, a removal is NOT a merge. */
interface LmLiveOwnCellV2 extends LmLiveEvidenceBaseV2 {
    readonly kind: 'own.added' | 'own.removed';
    readonly id: number;
    /** the cell's mass in its first (added) or last (removed) committed record */
    readonly mass: number;
}

/** The own row of a committed leaderboard packet of the main connection. rank: 1..listed when the
 * packet marks an own row; 0 when it lists `listed` rows and none is the player's (confirmed
 * outside the top `listed`; the exact rank is unknown). No packet, a cut packet or a stale one gives
 * no rank evidence at all: unknown is never "outside". #238 DC-R08: rank 0 with listed 0 is a committed board
 * that proves no rank (no rows, or the own row past them): the last listed rank ends (SDK board.unknown). */
interface LmLiveRankV2 extends LmLiveEvidenceBaseV2 {
    readonly kind: 'rank';
    readonly rank: number;
    readonly listed: number;
}

/** Eligible time between two consecutive rank observations of the same life, both listed, with no
 * gap between them. worst: the larger (worse) of the two ranks. Time at rank 1 is also time in the
 * top 3 and top 10: compare worst with the threshold, never add rank.time twice to one metric. */
interface LmLiveRankTimeV2 extends LmLiveEvidenceBaseV2 {
    readonly kind: 'rank.time';
    readonly ms: number;
    readonly worst: number;
}

/** Continuity is broken: something may have been missed (a stalled stream, a failed update, an
 * overflow, an invalid value, a clock jump). Sequences that need complete evidence must restart. */
interface LmLiveGapV2 extends LmLiveEvidenceBaseV2 {
    readonly kind: 'gap';
    readonly reason: 'stall' | 'fault' | 'overflow' | 'invalid' | 'clock';
}

type LmLiveEvidenceV2 = LmLiveLifeStartV2 | LmLiveLifeEndV2 | LmLiveWorldV2 | LmLiveEatV2 | LmLiveLossV2 |
    LmLiveMergeV2 | LmLiveOwnCellV2 | LmLiveRankV2 | LmLiveRankTimeV2 | LmLiveGapV2;
/** A record as the collector gives it (live.ts and the Legend Mod adapter's record()): the runtime adds seq and session. */
type LmLiveEvidenceInputV2 = LmLiveEvidenceV2 extends infer E ? E extends LmLiveEvidenceV2 ? Omit<E, 'seq' | 'session'> : never : never;

/** One objective line of a slot's progress, rendered by the generic UI as "label: current / target".
 * id: /^[a-z0-9][a-z0-9_-]{0,31}$/, stable across revisions of the day when the meaning is the same
 * (a done id is stored as a completed stage). label: 1-80 characters of plain text. current and
 * target: finite, 0 <= current, 0 < target <= 1e9. At most 8 lines per slot. */
interface LmLiveProgressV2 {
    readonly id: string;
    readonly label: string;
    readonly current: number;
    readonly target: number;
    readonly done: boolean;
}

/** What reduce returns: the next state and whether the slot is completed (an award candidate). */
interface LmLiveStepV2<S> {
    readonly state: S;
    readonly completed: boolean;
}

/** A stored checkpoint as restore receives it: the day revision and checkpoint schema that wrote it
 * and its data. */
interface LmLiveCheckpointV2 {
    readonly revision: number;
    readonly schema: number;
    readonly data: LmLiveJsonV2;
}

/** One slot's evaluator. S is private to the package (LMLiveTrophies.evaluator hides it).
 * Every method is synchronous, deterministic and side-effect free: no timers, DOM, network,
 * storage, randomness or wall clock; the same calls give the same results. */
interface LmLiveEvaluatorV2<S> {
    /** a new state: no progress */
    initial(): S;
    /** a state from a stored checkpoint (durable progress only). Migrate an older schema or revision
     * here, or deliberately return initial(). Throwing disables the slot for this session and keeps
     * the stored checkpoint untouched (no destructive recovery). */
    restore(checkpoint: LmLiveCheckpointV2): S;
    /** the next state after one evidence record. Must not mutate state or evidence (both are frozen). */
    reduce(state: S, evidence: LmLiveEvidenceV2): LmLiveStepV2<S>;
    /** the objective lines for the UI (LmLiveProgressV2 limits) */
    progress(state: S): readonly LmLiveProgressV2[];
    /** the durable part of the state: what may survive a reload, a death, a disconnect or a gap.
     * At most 4096 characters as JSON. At every continuity break the runtime replaces the state with
     * restore(checkpoint(state)): whatever checkpoint leaves out (a running streak, this life's
     * counters) is gone. */
    checkpoint(state: S): LmLiveJsonV2;
}

/** An evaluator with its state type hidden: made by LMLiveTrophies.evaluator, returned by create. */
interface LmLiveSlotHandleV2 {
    readonly lmLiveSlotHandle: 2;
}

/** One day's package. Registered once with LMLiveTrophies.register when its classic script runs. */
interface LmLiveDayV2 {
    readonly apiVersion: 2;
    /** 'MM-DD', one of the 365 annual dates (no 02-29) */
    readonly date: string;
    /** the published revision (days/MM-DD/rN): equal to the manifest entry */
    readonly revision: number;
    /** positive integer; stored with every checkpoint and given back to restore */
    readonly checkpointSchema: number;
    /** sorted, unique; equal to description.json capabilities */
    readonly requiredCapabilities: readonly LmLiveCapabilityV2[];
    /** called once per slot and tracking session; must return LMLiveTrophies.evaluator(...) */
    create(slot: LmLiveSlotV2): LmLiveSlotHandleV2;
}

/** The part of window.LMLiveTrophies a package uses. */
interface LmLiveAuthoringApiV2 {
    readonly apiVersion: 2;
    /** hides S: the runtime only ever calls the evaluator's own methods with its own states */
    evaluator<S>(evaluator: LmLiveEvaluatorV2<S>): LmLiveSlotHandleV2;
    /** registers the day the runtime is loading; any other call throws */
    register(day: LmLiveDayV2): void;
}
