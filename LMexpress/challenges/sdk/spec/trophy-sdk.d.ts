/* Daily Trophy SDK: public declarations, contract 1.1.0 (#140).
 *
 * Normative together with the documents in this folder (spec/README.md is the index). Engine
 * neutral: nothing here names a mod, an engine object, a socket opcode, the DOM or a renderer. A
 * mod implements TrophyGameEvidenceAdapter (spec/adapter.md); a daily package implements
 * TrophyGroupedDay (spec/authoring.md); the SDK runtime implements TrophySdkGlobal. Declarations
 * only, no runtime code. Classic-script globals (no modules), like every script of the site.
 *
 * Units: mass = floor(r * r / 100) of the radius the server committed (never an interpolated drawing
 * size); times = milliseconds of one monotonic clock of the page (performance.now), never the wall
 * clock; calendar = the UTC date. Every number is finite. Unknown is never a value: a field that
 * cannot be known is absent, null or reported as a gap, as each declaration says. */

/* ---------------------------------------------------------------- common */

/** The five trophy slots of a day. Slot n awards exactly n trophies (15 per day). */
type TrophySlot = 1 | 2 | 3 | 4 | 5;

/** JSON data: the only thing a checkpoint may hold. */
type TrophyJson = null | boolean | number | string | readonly TrophyJson[] | { readonly [key: string]: TrophyJson };

/** An opaque scoped identity token: 1..160 characters, compared only for equality inside the scope
 * the declaration names. Never a nickname, skin, colour, display object or a reused raw wire id. */
type TrophyToken = string;

/* ---------------------------------------------------------------- capabilities (spec/capabilities.md) */

/** What an adapter offers: capability id, the highest revision it implements and the modes in which
 * the guarantee holds (mode names are adapter-defined strings such as 'agario.ffa'). */
interface TrophyCapabilityOffer {
    readonly id: string;
    readonly revision: number;
    readonly modes: readonly string[];
}

/** What a day requires: the capability and the lowest revision whose guarantees it relies on. */
interface TrophyCapabilityRequirement {
    readonly id: string;
    readonly minimumRevision: number;
}

/** A capability the adapter declares it does NOT offer, with the reason (diagnostics for users and
 * authors; never a partial offer). */
interface TrophyUnavailableCapability {
    readonly id: string;
    readonly reason: string;
}

/** One requirement a negotiation could not satisfy. offered: the revision offered in the mode (0:
 * none). reason: 'missing' (not offered at all), 'revision' (offered below minimumRevision), 'mode'
 * (offered, but not in the current mode), 'declared' (the adapter declared it unavailable; see
 * detail) or 'unknown' (not in the capability registry). */
interface TrophyCapabilityGap {
    readonly id: string;
    readonly minimumRevision: number;
    readonly offered: number;
    readonly reason: 'missing' | 'revision' | 'mode' | 'declared' | 'unknown';
    readonly detail: string;
}

interface TrophyNegotiation {
    readonly ok: boolean;
    readonly missing: readonly TrophyCapabilityGap[];
}

/* ---------------------------------------------------------------- adapter (spec/adapter.md) */

interface TrophyAdapterDescriptor {
    /** diagnostics only (never an account identity), 1..64 characters */
    readonly adapterId: string;
    readonly adapterVersion: string;
    /** the contract major the adapter implements (1) and the highest minor it understands */
    readonly contractMajor: number;
    readonly supportedMinor: number;
    readonly capabilities: readonly TrophyCapabilityOffer[];
    readonly unavailable: readonly TrophyUnavailableCapability[];
}

/** The SDK's subscription request. generation: opaque, unique per attachment and subscription; every
 * message of the subscription carries it. capabilities: the evidence the active day needs (empty:
 * status and lifecycle only, available before any day is active). */
interface TrophyEvidenceRequest {
    readonly contractMajor: number;
    readonly contractMinor: number;
    readonly capabilities: readonly TrophyCapabilityRequirement[];
    readonly generation: string;
}

/** The one ingress. publish never throws to the adapter and never calls back into it. */
interface TrophyEvidenceSink {
    publish(message: TrophyEvidenceMessage): void;
}

/** close: idempotent; after it returns the adapter publishes nothing more for that generation (the
 * SDK also rejects any late message of a closed generation). */
interface TrophySubscription {
    close(): void;
}

/** The only thing a mod implements. subscribe never blocks gameplay and never changes it. */
interface TrophyGameEvidenceAdapter {
    readonly descriptor: TrophyAdapterDescriptor;
    subscribe(request: TrophyEvidenceRequest, sink: TrophyEvidenceSink): TrophySubscription;
}

/* ---------------------------------------------------------------- raw observations: adapter -> evidence builder (spec/observations.md) */

/** The authoritative status an adapter observes (the status message without its header). */
interface TrophyObservedStatus {
    readonly scope: string;
    readonly mode: string;
    readonly eligible: boolean;
    readonly reason: TrophyIneligibleReason | '';
}

/** What an adapter declares when it lets the SDK build its evidence (observation contract version 1).
 * The game-specific values are the adapter's: the SDK assumes none of them. */
interface TrophyEvidenceBuilderOptions {
    /** the observation contract version the adapter writes (1) */
    readonly version: 1;
    readonly descriptor: TrophyAdapterDescriptor;
    /** random id of the page's observation session; prefix of every token the builder makes */
    readonly session: TrophyToken;
    /** the monotonic clock of the observations (status changes are stamped with it) */
    mono(): number;
    /** the current authoritative status, read at subscribe and at statusChanged() */
    status(): TrophyObservedStatus;
    /** the most own cells one cells observation may hold (1..limits.ownCellsMax; default
     * limits.ownCellsMax); more is an overflow */
    readonly cellsMax?: number;
    /** split.confirmed and virus.remote: the new own cells of a split request arrive within splitMs of
     * it; new own cells within popMs of an own virus eat may be the pop's. Without both, a request for
     * those capabilities is refused */
    readonly splitMs?: number;
    readonly popMs?: number;
    /** rank.fresh: a board observation is fresh for rankFreshMs. Without it, a request for rank.fresh is
     * refused */
    readonly rankFreshMs?: number;
}

/** The header of an observation of the game's committed state: commit time (monotonic ms), the
 * connection generation and world epoch (a change of either is a reset), the earning life number
 * (0: none) and the committed world update's ordinal (0: not from a world update). */
interface TrophyObservationHeader {
    readonly t: number;
    readonly connection: number;
    readonly epoch: number;
    readonly life: number;
    readonly packet: number;
}

/** The observations an adapter reports, in the order the game committed them (spec/observations.md).
 * Records of a world update (consumption kinds, eat.detail, cells) come before its 'world'. */
type TrophyObservation =
    | TrophyObservationHeader & Readonly<{ kind: 'life.start'; joined: boolean }>
    | TrophyObservationHeader & Readonly<{ kind: 'life.end'; cause: TrophyLifeEndMessage['cause'] }>
    | TrophyObservationHeader & Readonly<{ kind: 'gap'; reason: 'stall' | 'fault' | 'overflow' | 'invalid' | 'clock' }>
    | TrophyObservationHeader & Readonly<{ kind: 'eat'; target: 'food' | 'virus' | 'ejected' | 'cell' | 'ownUnit'; mass: number }>
    | TrophyObservationHeader & Readonly<{ kind: 'loss'; by: 'cell' | 'virus' | 'ownUnit' | 'unknown'; mass: number }>
    | TrophyObservationHeader & Readonly<{ kind: 'merge' | 'own.added' | 'own.removed'; mass: number }>
    | TrophyObservationHeader & Readonly<{ kind: 'world'; mass: number; count: number; intervalMs: number }>
    | TrophyObservationHeader & Readonly<{ kind: 'board'; rank: number; listed: number }>
    | TrophyObservationHeader & Readonly<{ kind: 'board.interval'; intervalMs: number; worst: number }>
    /** detail (only while wants() is true): one eat with a local cell or a virus involved. victim and
     * eater are cell incarnation numbers (never reused in the session; eater 0: not in view); roles: own
     * (a cell of the earning life), player (another player's cell), virus, unknown (the eater is not in
     * view), other (anything else that ate an own cell); masses before the update (eaterMass -1:
     * unknown); ordinary: a virus victim that did not move at its last committed update */
    | Readonly<{ kind: 'eat.detail'; packet: number; victim: number; eater: number; victimRole: 'own' | 'player' | 'virus'; eaterRole: 'own' | 'player' | 'unknown' | 'other'; mass: number; eaterMass: number; ordinary: boolean }>
    /** detail: the own cells after the commit (flat: incarnation, mass, ...), one key per other local
     * life (unit), remoteUnproven: a remote cell may be a local unit's (independence not proven),
     * unexplained: an own cell left without an eat record */
    | Readonly<{ kind: 'cells'; packet: number; cells: readonly number[]; units: readonly string[]; remoteUnproven: boolean; unexplained: boolean }>
    /** detail: the earning life's split request went out at t (an intent, not a split) */
    | Readonly<{ kind: 'split.sent'; t: number }>;

/** The SDK's evidence builder (DailyTrophies.evidenceBuilder): a complete TrophyGameEvidenceAdapter
 * built from raw observations. Every call is synchronous, bounded by the observations of one update,
 * never throws to the caller for an observation and publishes nothing without a subscription. */
interface TrophyEvidenceBuilder {
    readonly adapter: TrophyGameEvidenceAdapter;
    observe(observation: TrophyObservation): void;
    /** the current subscription needs the detail observations */
    wants(): boolean;
    /** the board observation of the update ended: a held board is published without an interval */
    flush(): void;
    /** the status may have changed: a changed status is published */
    statusChanged(): void;
}

/* ---------------------------------------------------------------- evidence messages: adapter -> SDK (spec/evidence.md) */

interface TrophyMessageHeader {
    /** the generation of the subscription that produced it */
    readonly generation: string;
    /** 1, 2, 3, ... per generation, every message kind included; never repeated, never skipped */
    readonly seq: number;
    /** monotonic commit time in ms (when the adapter committed the evidence, not when it happened) */
    readonly at: number;
}

/** Why the local player is not eligible ('' when eligible). */
type TrophyIneligibleReason = 'idle' | 'source' | 'server' | 'mode' | 'practice' | 'replay' | 'assisted' | 'spectating' | 'account' | 'unsupported';

/** Authoritative eligibility and identity. Sent at subscribe and whenever any field changes. */
interface TrophyStatusMessage extends TrophyMessageHeader {
    readonly kind: 'status';
    /** random id of this page's observation session; never reused after a reload */
    readonly session: TrophyToken;
    /** the earning account scope ('' = none): opaque, stable for one account, never a nickname */
    readonly scope: string;
    /** the adapter mode of the current source ('' when none) */
    readonly mode: string;
    readonly eligible: boolean;
    readonly reason: TrophyIneligibleReason | '';
}

/** A confirmed spawn of the earning player (spawnConfirmed true) or the first observation of a life
 * that was already running (false: evidence before it is unknown). */
interface TrophyLifeStartMessage extends TrophyMessageHeader {
    readonly kind: 'lifecycle';
    readonly transition: 'life.start';
    readonly stream: TrophyToken;
    readonly life: TrophyToken;
    readonly spawnConfirmed: boolean;
}

/** The end of a life or of its observable part; after every other evidence of that life. */
interface TrophyLifeEndMessage extends TrophyMessageHeader {
    readonly kind: 'lifecycle';
    readonly transition: 'life.end';
    readonly stream: TrophyToken;
    readonly life: TrophyToken;
    readonly cause: 'death' | 'disconnect' | 'reset' | 'ineligible' | 'rollover' | 'stop';
}

/** The world, server or connection was reset: every identity of the previous stream is void. */
interface TrophyResetMessage extends TrophyMessageHeader {
    readonly kind: 'lifecycle';
    readonly transition: 'reset';
    readonly reason: 'world' | 'server' | 'connection';
}

/** combat.accounting only: the end of an accounting segment of stream/life. complete: the adapter
 * certifies that every loss of the segment was delivered. */
interface TrophyCombatSettledMessage extends TrophyMessageHeader {
    readonly kind: 'lifecycle';
    readonly transition: 'combat.settled';
    readonly stream: TrophyToken;
    readonly life: TrophyToken;
    readonly complete: boolean;
}

type TrophyLifecycleMessage = TrophyLifeStartMessage | TrophyLifeEndMessage | TrophyResetMessage | TrophyCombatSettledMessage;

/** Continuity is broken: relevant evidence may have been missed. */
interface TrophyGapMessage extends TrophyMessageHeader {
    readonly kind: 'gap';
    readonly reason: 'stall' | 'fault' | 'overflow' | 'invalid' | 'clock' | 'capability';
}

/** The ownership registry valid at the transaction. local: the earning life. units: every other
 * locally controlled life (inactive ones included). complete: the adapter certifies the list holds
 * ALL local lives (only an adapter offering 'ownership' may say true). */
interface TrophyOwnerRegistry {
    readonly local: TrophyToken;
    readonly units: readonly TrophyToken[];
    readonly complete: boolean;
}

/** Conservative physical time bounds [lo, hi] on the monotonic clock: the events of the transaction
 * happened no earlier than lo and no later than hi. Only with 'event.time-bounds'. */
interface TrophyTimeBounds {
    readonly lo: number;
    readonly hi: number;
}

/** One committed, atomic transaction (a world update or a leaderboard packet) after it parsed and
 * survived end-of-packet checks. Never partial: either everything relevant of the packet is here,
 * or the adapter sends a gap instead. Families appear only when requested (capabilities.md). */
interface TrophyTransactionMessage extends TrophyMessageHeader {
    readonly kind: 'transaction';
    /** world: a world update; board: a leaderboard packet (only the board family) */
    readonly source: 'world' | 'board';
    readonly session: TrophyToken;
    /** earning scope at commit (equal to the last status scope) */
    readonly scope: string;
    /** opaque server identity, connection generation, world epoch, packet ordinal (per session) */
    readonly server: TrophyToken;
    readonly connection: number;
    readonly epoch: number;
    readonly packet: number;
    /** continuity segment (changes at every gap, reset and eligibility change) and life */
    readonly stream: TrophyToken;
    readonly life: TrophyToken;
    readonly owners: TrophyOwnerRegistry;
    /** true: the adapter observed everything its offered capabilities promise for this packet */
    readonly complete: boolean;
    readonly spawnConfirmed: boolean;
    readonly time: TrophyTimeBounds | null;
    readonly world?: TrophyWorldView;
    readonly rank?: TrophyRankView;
    readonly combat?: readonly TrophyCombatEat[];
    readonly splitInteractions?: readonly TrophySplitInteraction[];
    readonly cooperativeMotion?: TrophyCooperativeView;
    readonly consumption?: readonly TrophyConsumption[];
    readonly board?: TrophyBoardView;
}

type TrophyEvidenceMessage = TrophyStatusMessage | TrophyLifecycleMessage | TrophyGapMessage | TrophyTransactionMessage;

/* ---------------------------------------------------------------- evidence families (views) */

/** world.mass: mass and count of the earning life's cells after the commit. world.cells adds births
 * (own incarnations new in this packet) and cells. world.interval adds intervalMs: eligible ms since
 * the previous world transaction of the same life and stream (0 at its first, never extrapolated). */
interface TrophyWorldView {
    readonly mass: number;
    readonly count: number;
    readonly births?: number;
    readonly cells?: readonly TrophyOwnedCell[];
    readonly intervalMs?: number;
}
interface TrophyOwnedCell {
    /** incarnation token: never reused, even when the wire id is */
    readonly id: TrophyToken;
    readonly mass: number;
    /** the life token that owns it */
    readonly owner: TrophyToken;
}

/** rank.fresh: the earning life's rank at this commit. rank null = unknown (NOT outside the top);
 * epoch changes at any rank, freshness, population, outside-marker or eligibility transition.
 * Revision 2 (contract 1.1.0) adds listed and outside; they are delivered only to a day that
 * requires rank.fresh at revision 2 or more (a revision 1 day sees exactly the five fields above). */
interface TrophyRankView {
    readonly owner: TrophyToken | null;
    readonly rank: number | null;
    readonly fresh: boolean;
    readonly population: number;
    readonly epoch: number;
    /** revision 2: the rows of the fresh leaderboard the rank comes from; 0 when not fresh */
    readonly listed?: number;
    /** revision 2: the outside-the-listed-rows marker. true only when the leaderboard is fresh, was
     * observed during this life while the earning life was alive, lists `listed` rows and none of them
     * is the earning life's, and the life is alive at this commit (it has own cells). rank stays null:
     * the exact rank is still unknown; only rank > listed is proven. false otherwise (unknown is false) */
    readonly outside?: boolean;
}

/** combat.eats: one consumption with owners resolved before the commit mutated anything.
 * enemy: a local cell ate an independent player's cell; loss: an independent cell ate a local cell;
 * merge: local ate local (merge.natural certifies it is a natural merge); unknown-loss: a local cell
 * was consumed by an eater that is not known (eaterOwner null). mass: the victim's pre-eat mass. */
interface TrophyCombatEat {
    readonly victim: TrophyToken;
    readonly eater: TrophyToken;
    readonly victimOwner: TrophyToken;
    readonly eaterOwner: TrophyToken | null;
    readonly kind: 'enemy' | 'loss' | 'merge' | 'unknown-loss';
    readonly mass: number;
}

/** split.confirmed / virus.remote / interference records (evidence.md "splitInteractions"). */
type TrophySplitInteraction =
    | Readonly<{ kind: 'split'; owner: TrophyToken; action: TrophyToken; children: readonly TrophyToken[]; beforeMass: number; beforeCount: number }>
    | Readonly<{ kind: 'loss'; victimOwner: TrophyToken; eaterOwner: TrophyToken; victim: TrophyToken; eater: TrophyToken; mass: number; eaterMass: number }>
    | Readonly<{ kind: 'virus'; eaterOwner: TrophyToken; eater: TrophyToken; virus: TrophyToken; beforeMass: number; ordinaryNearby: boolean }>
    | Readonly<{ kind: 'capture'; victimOwner: TrophyToken; eaterOwner: TrophyToken; victim: TrophyToken; eater: TrophyToken; mass: number }>
    | Readonly<{ kind: 'unknown-loss' }>;

/** jump.motion with party.ownership, split.lineage, event.time-bounds and interference: ordered
 * cooperative observations with physical time bounds (evidence.md "cooperativeMotion"). */
type TrophyCooperativeEvent = TrophyTimeBounds & (
    | { readonly kind: 'begin'; readonly attacker: TrophyToken; readonly donor: TrophyToken; readonly enemyOwner: TrophyToken; readonly target: TrophyToken; readonly root: TrophyToken; readonly initialMass: number; readonly targetMass: number }
    | { readonly kind: 'donor-split'; readonly owner: TrophyToken; readonly parent: TrophyToken; readonly children: readonly [TrophyToken, TrophyToken] }
    | { readonly kind: 'jump'; readonly owner: TrophyToken; readonly action: TrophyToken; readonly cell: TrophyToken; readonly totalBefore: number; readonly cellMass: number }
    | { readonly kind: 'transfer'; readonly victimOwner: TrophyToken; readonly eaterOwner: TrophyToken; readonly victim: TrophyToken; readonly eater: TrophyToken; readonly action: TrophyToken; readonly mass: number; readonly inJump: boolean }
    | { readonly kind: 'kill'; readonly eaterOwner: TrophyToken; readonly victim: TrophyToken; readonly owner: TrophyToken; readonly eater: TrophyToken; readonly action: TrophyToken; readonly mass: number; readonly eaterMass: number; readonly inJump: boolean }
    | { readonly kind: 'interference' }
);
interface TrophyCooperativeView {
    readonly events: readonly TrophyCooperativeEvent[];
    /** post-commit living owners and the donor's remaining fragments */
    readonly alive: readonly TrophyToken[];
    readonly donorLeaves: readonly TrophyToken[];
}

/** consumption.own: what the earning life's cells consumed or lost, by category only (no remote
 * identity). eat: a local cell ate food, a virus, ejected mass, another player's cell or a cell of
 * one of the player's own other units (ownUnit, never a kill). loss: a local cell was consumed by
 * a cell, a virus, an own unit or an eater out of view (unknown). merge: local ate local.
 * own.added / own.removed: local cells that appeared or left without an eat record (cause unknown:
 * not a split, a pop or a merge). mass: pre-eat mass (eat, loss, merge), first or last mass
 * (own.added, own.removed). */
type TrophyConsumption =
    | Readonly<{ kind: 'eat'; target: 'food' | 'virus' | 'ejected' | 'cell' | 'ownUnit'; mass: number }>
    | Readonly<{ kind: 'loss'; by: 'cell' | 'virus' | 'ownUnit' | 'unknown'; mass: number }>
    | Readonly<{ kind: 'merge'; mass: number }>
    | Readonly<{ kind: 'own.added' | 'own.removed'; mass: number }>;

/** rank.listed: the own row of a committed leaderboard packet. rank 1..listed, or 0: the packet
 * lists `listed` rows and none is the player's (confirmed outside them; the exact rank is unknown).
 * intervalMs: eligible time since the previous listed observation of the same life and stream when
 * both were listed and the world was fresh at both ends, else 0; worst: the larger of the two ranks
 * (0 when intervalMs is 0). */
interface TrophyBoardView {
    readonly rank: number;
    readonly listed: number;
    readonly intervalMs: number;
    readonly worst: number;
}

/* ---------------------------------------------------------------- day messages: SDK -> day machine */

/** What a day machine receives (contract 1: day message version 1). seq: 1, 2, ... per machine,
 * consecutive; a missing number is a gap. eligible/continuity: false resets attempts. Views: only
 * the families the day required, always present on world frames when required. */
interface TrophyDayFrame {
    readonly kind: 'frame';
    readonly version: 1;
    readonly stream: TrophyToken;
    readonly life: TrophyToken;
    readonly seq: number;
    readonly at: number;
    readonly localLife: TrophyToken;
    readonly ownedLives: readonly TrophyToken[];
    readonly eligible: boolean;
    readonly continuity: boolean;
    readonly spawnConfirmed: boolean;
    readonly world?: TrophyWorldView;
    readonly rank?: TrophyRankView;
    readonly combat?: readonly TrophyCombatEat[];
    readonly splitInteractions?: readonly TrophySplitInteraction[];
    readonly cooperativeMotion?: TrophyCooperativeView;
    readonly consumption?: readonly TrophyConsumption[];
    readonly board?: TrophyBoardView;
}

/** A continuity boundary of the current stream/life. complete is present only on combat-settled. */
interface TrophyDayBoundary {
    readonly kind: 'boundary';
    readonly version: 1;
    readonly stream: TrophyToken;
    readonly life: TrophyToken;
    readonly seq: number;
    readonly at: number;
    readonly localLife: TrophyToken;
    readonly ownedLives: readonly TrophyToken[];
    readonly reason: 'gap' | 'life-end' | 'reset' | 'ineligible' | 'combat-settled';
    readonly complete?: boolean;
}

type TrophyDayMessage = TrophyDayFrame | TrophyDayBoundary;

/* ---------------------------------------------------------------- grouped day (spec/authoring.md) */

/** A day's durable checkpoint (version 1 of the checkpoint envelope). data: validated durable
 * progress only, JSON, at most limits.groupCheckpointChars characters. */
interface TrophyGroupCheckpoint {
    readonly version: 1;
    readonly date: string;
    readonly revision: number;
    readonly schema: number;
    readonly data: TrophyJson;
}

/** One objective row of a slot. id: /^[a-z0-9][a-z0-9_-]{0,31}$/, stable across revisions when the
 * meaning is the same (a done id is stored as a completed stage); label: 1-80 characters of plain
 * text; current may exceed target; unit: 'count', 'mass', 'ms', 'ratio' or another short word. */
interface TrophyObjective {
    readonly id: string;
    readonly label: string;
    readonly current: number;
    readonly target: number;
    readonly done: boolean;
    readonly unit: string;
}

/** The one state machine of a day: it receives every relevant message once, in order. acceptMask
 * returns the five-bit completion-candidate mask (bit n-1 = slot n) of the cumulative state; a
 * candidate is not an award. It validates the whole message before it changes any state; a throw
 * faults the machine (the SDK discards it and restarts from the last valid checkpoint). */
interface TrophyDayMachine {
    acceptMask(message: TrophyDayMessage): number;
    checkpoint(): TrophyGroupCheckpoint;
    progress(slot: TrophySlot): readonly TrophyObjective[];
    resetContinuity(): void;
}

/** A slot checkpoint written by the live API version 2 (core/live-api.d.ts), offered once to
 * migrateV2 when a day of the same date has no grouped checkpoint yet. */
interface TrophyV2SlotCheckpoint {
    readonly slot: TrophySlot;
    readonly revision: number;
    readonly schema: number;
    readonly data: TrophyJson;
}

/** A grouped day package (API 3). Registered once with DailyTrophies.registerDay while the SDK loads
 * that date and revision. */
interface TrophyGroupedDay {
    readonly apiVersion: 3;
    /** 'MM-DD', one of the 365 annual dates (no 02-29) */
    readonly date: string;
    readonly revision: number;
    readonly checkpointSchema: number;
    /** sorted by id, unique */
    readonly requiredCapabilities: readonly TrophyCapabilityRequirement[];
    /** checkpoint: the stored one (any revision or schema this date ever wrote) or null. Throwing
     * here disables the day for the session and keeps the stored checkpoint untouched. */
    create(checkpoint: TrophyGroupCheckpoint | null): TrophyDayMachine;
    /** optional: a checkpoint built from version 2 slot checkpoints of the same date (null: start
     * fresh). Called only when no grouped checkpoint exists. */
    readonly migrateV2?: (slots: readonly TrophyV2SlotCheckpoint[]) => TrophyGroupCheckpoint | null;
}

/** Hooks of authoring.defineGroupedDay: a day's own state machine (P: its durable progress, F: its
 * internal projection of a frame). */
interface TrophyGroupedDayHooks<P extends object, F> {
    readonly date: string;
    readonly revision: number;
    readonly schema: number;
    /** capability ids, each required at revision 1 unless revisions names a higher one */
    readonly capabilities: readonly string[];
    /** the minimum revision of some of the capabilities above (an integer >= 1; an id not listed in
     * capabilities throws) */
    readonly revisions?: Readonly<Record<string, number>>;
    create(initial?: P): TrophyGroupedLegacyMachine<P, F>;
    restore(raw: unknown): P;
    project(frame: TrophyDayFrame): F;
    objectives(progress: P, slot: TrophySlot): readonly TrophyObjective[];
    settle?(machine: TrophyGroupedLegacyMachine<P, F>, complete: boolean): number;
}
interface TrophyGroupedLegacyMachine<P, F> {
    acceptMask(frame: F): number;
    snapshot(): P;
    resetContinuity(): void;
}

/** The authoring library: pure helpers shared by every day (no state, no I/O). */
interface TrophyAuthoringApi {
    /** slots of a five-bit mask, ascending */
    slotsFromMask(mask: number): TrophySlot[];
    /** a valid TrophyToken */
    identity(value: unknown): value is string;
    /** localLife is a token, ownedLives 1..64 unique tokens including localLife */
    validOwnership(f: Readonly<{ localLife: string; ownedLives: readonly string[] }>): boolean;
    /** owner is a token of none of the local lives */
    independent(f: Readonly<{ localLife: string; ownedLives: readonly string[] }>, owner: unknown): boolean;
    /** the standard grouped-day wrapper: header validation, ordering, gap and boundary handling,
     * checkpoint envelope (authoring.md "defineGroupedDay") */
    defineGroupedDay<P extends object, F>(hooks: TrophyGroupedDayHooks<P, F>): TrophyGroupedDay;
}

/** The reference in-memory dispatcher (no storage, no clock): negotiation once, then one machine. */
interface TrophyDispatcher {
    readonly date: string;
    wants(capability: string): boolean;
    accept(message: TrophyDayMessage): number;
    checkpoint(): TrophyGroupCheckpoint;
    progress(slot: TrophySlot): readonly TrophyObjective[];
    stop(): void;
}

/* ---------------------------------------------------------------- ledger (spec/persistence.md) */

interface TrophyStoredSlot {
    readonly slot: number;
    readonly revision: number;
    readonly schema: number;
    readonly checkpoint: TrophyJson;
    readonly stages: readonly string[];
}
/** The grouped checkpoint of a day record (API 3). */
interface TrophyStoredGroup {
    readonly api: 3;
    readonly revision: number;
    readonly schema: number;
    readonly checkpoint: TrophyGroupCheckpoint;
}
/** One scope, year and date. seq: the record's write counter. slots: always five (API 2 slot
 * checkpoints are kept as they are). group: the API 3 checkpoint. */
interface TrophyDayRecord {
    readonly id: string;
    readonly scope: string;
    readonly year: number;
    readonly date: string;
    readonly seq: number;
    readonly slots: readonly TrophyStoredSlot[];
    readonly group?: TrophyStoredGroup;
    readonly updatedAt: number;
}
/** One award, unique by id 'scope|year|MM-DD|slot'; revision and api are metadata. */
interface TrophyAward {
    readonly id: string;
    readonly scope: string;
    readonly year: number;
    readonly date: string;
    readonly slot: number;
    readonly trophies: number;
    readonly revision: number;
    readonly at: number;
}
interface TrophyLedgerWrite {
    readonly key: string;
    readonly expectSeq: number;
    readonly record: TrophyDayRecord;
    readonly awards: readonly TrophyAward[];
}
/** write: ONE atomic transaction; 'conflict' (nothing written) when the stored seq is not
 * expectSeq; an award already stored stays as it is (never counted twice). */
interface TrophyLedgerStore {
    read(key: string): Promise<{ readonly record: TrophyDayRecord | null; readonly awarded: readonly number[] }>;
    write(w: TrophyLedgerWrite): Promise<'ok' | 'conflict'>;
    awards(scope: string): Promise<readonly TrophyAward[]>;
}

/* ---------------------------------------------------------------- runtime (spec/lifecycle-and-clocks.md) */

/** Services the host page gives the SDK (DailyTrophiesBrowser.platform builds them for browsers). */
interface TrophyPlatform {
    readonly session: string;
    /** monotonic ms and the wall clock (UTC calendar and award time only) */
    mono(): number;
    wall(): number;
    /** fn after ms (0: when the page is free); returns its cancel */
    schedule(fn: () => void, ms: number): () => void;
    openStore(): Promise<TrophyLedgerStore>;
    /** the exclusive tracking lease of a scope (null: another tab holds it); the returned function
     * releases it */
    lease(scope: string): Promise<(() => void) | null>;
    /** the published grouped day of a UTC date, loaded and registered (null: none published) */
    resolveDay(date: string): Promise<TrophyGroupedDay | null>;
    /** a durably stored new award (after its write committed) */
    onAward(award: TrophyAward): void;
    /** the diagnostics changed (the host coalesces any repaint) */
    onChange(): void;
}

type TrophyAttachmentState = 'attaching' | 'idle' | 'unpublished' | 'unavailable' | 'tracking' | 'saveFailed' | 'conflict' |
    'incompatible' | 'otherTab' | 'storage' | 'corrupt' | 'faulted' | 'detached';

interface TrophySlotView {
    readonly slot: TrophySlot;
    readonly trophies: number;
    readonly completed: boolean;
    readonly progress: readonly TrophyObjective[];
}
interface TrophyGroupView {
    readonly date: string;
    readonly year: number;
    readonly revision: number;
    readonly slots: readonly TrophySlotView[];
}
interface TrophyIngressCounters {
    readonly accepted: number;
    readonly delivered: number;
    readonly stale: number;
    readonly duplicate: number;
    readonly malformed: number;
    readonly gaps: number;
    readonly overflow: number;
    readonly faults: number;
    readonly late: number;
}
interface TrophyDiagnosticSnapshot {
    readonly state: TrophyAttachmentState;
    readonly reason: string;
    readonly adapterId: string;
    readonly generation: string;
    readonly date: string;
    readonly revision: number;
    readonly missing: readonly TrophyCapabilityGap[];
    readonly counters: TrophyIngressCounters;
    readonly view: TrophyGroupView | null;
}

/** ready: settles when the attachment reached a steady state (never rejects). detach: idempotent;
 * delivers what is queued, saves, closes the subscription and releases the lease. */
interface TrophyAttachment {
    readonly ready: Promise<void>;
    diagnostics(): Readonly<TrophyDiagnosticSnapshot>;
    detach(): Promise<void>;
}

/** The one mod-facing integration point. attach never throws and never rejects. */
interface TrophySdk {
    attach(adapter: TrophyGameEvidenceAdapter): Promise<TrophyAttachment>;
}

interface TrophyLimits {
    /** delivery slice and queue (messages); an overflow drops the queue for one gap */
    readonly budgetMs: number;
    readonly queueMax: number;
    /** per transaction */
    readonly ownCellsMax: number;
    readonly combatMax: number;
    readonly splitMax: number;
    readonly cooperativeMax: number;
    readonly consumptionMax: number;
    readonly ownersMax: number;
    /** grouped checkpoint JSON characters; v2 slot checkpoints keep 4096 each */
    readonly groupCheckpointChars: number;
    readonly stagesPerSlot: number;
    readonly objectivesPerSlot: number;
    /** one acceptMask call over callMs, or more than costMs per 1000 calls: the day faults */
    readonly callMs: number;
    readonly costMs: number;
    /** machine restarts from its checkpoint per session before the day is disabled */
    readonly restartsMax: number;
    readonly saveEveryMs: number;
}

/* ---------------------------------------------------------------- browser services (sdk/src/platform/browser) */

/** What the generic HUD model renders: a day's status and its slots' objective rows. */
interface TrophyHudInput {
    readonly date: string;
    /** 'tracking', 'saveFailed', 'conflict', 'failed', ... (only the first three change the text) */
    readonly status: string;
    readonly slots: readonly Readonly<{
        slot: number;
        completed: boolean;
        /** '' or why the slot is not evaluated */
        disabled: string;
        progress: readonly Readonly<{ label: string; current: number; target: number; done: boolean }>[];
    }>[];
}
/** The host's localized texts for the HUD model. */
interface TrophyHudLabels {
    readonly title: string;
    readonly saveFailed: string;
    readonly otherWriter: string;
    readonly storage: string;
    readonly slotOff: string;
}
/** Once-per-reason notices of one page: tell returns true (and shows) only the first time. */
interface TrophyNotices {
    tell(reason: string): boolean;
    told(reason: string): boolean;
}
interface TrophyPlatformOptions {
    resolveDay(date: string): Promise<TrophyGroupedDay | null>;
    onAward(award: TrophyAward): void;
    onChange(): void;
    /** defaults: a new sessionId(), the 'lmLiveTrophies' database */
    readonly session?: string;
    readonly database?: string;
}
/** window.DailyTrophiesBrowser (sdk/src/platform/browser/trophy-browser.js): standard web APIs only. */
interface TrophyBrowserServices {
    /** random, never reused after a reload */
    sessionId(): string;
    /** performance.now and Date.now */
    mono(): number;
    wall(): number;
    /** setTimeout; returns its cancel */
    schedule(fn: () => void, ms: number): () => void;
    /** the scope's exclusive tracking lease through Web Locks (lock 'lm-live-trophies|<scope>',
     * released by the browser when the tab closes or crashes); null: another tab holds it; without
     * Web Locks a no-op lease (the ledger's seq check still stops a second writer) */
    lease(scope: string): Promise<(() => void) | null>;
    /** the IndexedDB ledger (database 'lmLiveTrophies': stores days and awards) */
    indexedDbStore(name?: string): Promise<TrophyLedgerStore>;
    notices(show: (reason: string) => void): TrophyNotices;
    /** the HUD text lines of a view (the host only places them) */
    hudLines(view: TrophyHudInput, labels: TrophyHudLabels): string[];
    /** a TrophyPlatform from these services and the host's day resolver and callbacks */
    platform(options: TrophyPlatformOptions): TrophyPlatform;
}

/** window.DailyTrophies (sdk/src/core/trophy-core.js). */
interface TrophySdkGlobal {
    readonly contract: Readonly<{ major: 1; minor: number; version: string }>;
    readonly limits: TrophyLimits;
    readonly authoring: TrophyAuthoringApi;
    /** accepted only while loadDay loads that date and revision; any other call throws */
    registerDay(day: TrophyGroupedDay): void;
    /** the day's classic script loaded once (loadScript), then its registration */
    loadDay(date: string, revision: number, loadScript: () => Promise<unknown>): Promise<TrophyGroupedDay>;
    negotiate(required: readonly TrophyCapabilityRequirement[], descriptor: TrophyAdapterDescriptor, mode: string): TrophyNegotiation;
    /** offers: the capability revisions available (mode already applied); throws 'Missing capability
     * <id>' when a requirement is not met */
    dispatcher(day: TrophyGroupedDay, offers: readonly Pick<TrophyCapabilityOffer, 'id' | 'revision'>[], checkpoint?: TrophyGroupCheckpoint): TrophyDispatcher;
    create(platform: TrophyPlatform): TrophySdk;
    /** contract 1.2.0: the evidence builder for adapters that report raw observations
     * (spec/observations.md); throws for invalid options */
    evidenceBuilder(options: TrophyEvidenceBuilderOptions): TrophyEvidenceBuilder;
    isDate(date: string): boolean;
    utcDay(wall: number): Readonly<{ year: number; date: string; start: number; end: number; annual: boolean }>;
    key(scope: string, year: number, date: string): string;
    totals(awards: readonly TrophyAward[]): Readonly<{ trophies: number; slots: number; days: number }>;
}
