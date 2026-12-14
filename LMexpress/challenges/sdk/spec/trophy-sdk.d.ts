/* Daily Trophy SDK: public declarations, contract 1.5.0 (#143, #221, #223).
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
    /** assistance.none (contract 1.8.0): the adapter's latched local assistance probe, read at every
     * world transaction while assistance.none is requested (cheap: no scan). Without it, a request for
     * assistance.none is refused */
    assistance?(): TrophyAssistanceView;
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
    /** contract 1.13.0 (#238 DC-R08): a committed leaderboard of this life that proves no rank (no rows, or the own row past them): the last board ends */
    | TrophyObservationHeader & Readonly<{ kind: 'board.unknown' }>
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
    | Readonly<{ kind: 'split.sent'; t: number }>
    /* ---- observation families (contract 1.3.0, spec/observations.md "Families"): each only while
     * wants(family) is true; numbers unknown to the adapter are NaN (never 0) ---- */
    /** family 'source': the game, protocol, mode and rule profile of the current source, whenever any
     * of it may have changed (the builder keeps the last one). border: minX, minY, maxX, maxY in the
     * coordinates of the cell observations, or null when not known; features: the mechanics the mode
     * has (adapter-defined words such as 'split', 'eject', 'virus', 'merge', 'party', 'teams') */
    | Readonly<{ kind: 'source'; game: string; protocol: string; mode: string; cellsMax: number; features: readonly string[]; border: readonly number[] | null }>
    /** family 'units': every local life after the commit of update packet. keys: '' for the earning
     * life, a unit key (as in cells.units) for each other one; data, 4 numbers per key: state (1 alive,
     * 2 dead, 3 connecting, 4 reconnecting, 0 unknown), input (1: the player's input goes to it now),
     * its own cells and their mass as its own connection committed them */
    | Readonly<{ kind: 'units'; packet: number; keys: readonly string[]; data: readonly number[] }>
    /** family 'own-cells': the earning life's cells after the commit, 5 numbers each: incarnation, x, y,
     * radius, mass (committed server values, never an interpolated drawing) */
    | Readonly<{ kind: 'own.cells'; packet: number; cells: readonly number[] }>
    /** family 'cell-deltas': the cells of the update that changed, 8 numbers each: incarnation, change
     * (1 add: a new incarnation, 2 update, 3 removed: the server removed it from this view without an
     * eat, 4 eaten), type (1 player, 2 virus, 3 ejected, 4 food, 5 other), owner (1 the earning life,
     * 0 unknown), x, y, radius, mass (removed and eaten: the last committed values; NaN: unknown).
     * overflow: the adapter dropped some (the family is incomplete for the update) */
    | Readonly<{ kind: 'cell.deltas'; packet: number; deltas: readonly number[]; overflow: boolean }>
    /** family 'consumption': the eats of the update, before it changed anything, 12 numbers each:
     * victim, eater (0: not in view), victim type, eater type (0: unknown; types as cell.deltas), victim
     * owner, eater owner (1 the earning life, 0 unknown), mass, eater mass (-1: unknown), victim x, y,
     * eater x, y (NaN: unknown). overflow as cell.deltas */
    | Readonly<{ kind: 'eats'; packet: number; eats: readonly number[]; overflow: boolean }>
    /** family 'input': a gameplay input of a local life went out at t (an intent, never proof that the
     * server acted on it). unit: '' for the earning life, else its unit key; x, y: the aim target in
     * the coordinates of the cell observations (NaN: none) */
    | Readonly<{ kind: 'input'; t: number; action: 'split' | 'eject' | 'aim'; unit: string; x: number; y: number; device?: TrophyInputDevice }>
    /** family 'party': the local party state whenever it may have changed. token: a party token is set
     * locally; relayClaims: other players a relay lists as party members (claims, never proof) */
    | Readonly<{ kind: 'party'; mode: string; token: boolean; relayClaims: number }>
    /** family 'clan-ffa' (contract 1.4.0): one sample of the same-room clan participants, sent when a new
     * sample exists (the builder keeps the last one for the earning life). mode: the adapter's mode;
     * scope: an opaque key (1..40 of A-Z a-z 0-9 _ -) of the exact clan, arena and relay generation,
     * never a raw tag or server token; serial: increasing per scope; t: the sample time on the
     * observation clock. keys: '' for the earning player (exactly once), an opaque participant key (as
     * scope) for each other one; data, 7 numbers per key: life (the participant's life number, 1.. ;
     * 0 for the earning player, whose life the builder binds), flags (1 primary, 2 eligible, 4 alive),
     * committed mass, ageMs (sample time minus the receipt of that report), rank (0: none), rankAgeMs,
     * listed. Remote values are client claims carried by a relay, never server proof */
    | Readonly<{ kind: 'clan'; mode: string; scope: string; serial: number; t: number; complete: boolean; keys: readonly string[]; data: readonly number[] }>
    /** family 'dyinglight' (contract 1.6.0): the local Dying Light scenery clock at this committed update
     * packet. active: the visible, live, non-replay local cycle runs; generation changes at every
     * interruption of its continuity; clockMs its visible-time clock (never a server time) */
    | Readonly<{ kind: 'dyinglight'; packet: number; active: boolean; generation: number; clockMs: number }>
    /** family 'strategy-local' (contract 1.7.0): the last local sample of Full Map coverage, voice
     * readiness and outgoing audio energy, attached to update packet (sampled off the packet path) */
    | Readonly<{ kind: 'strategy.local'; packet: number; sample: TrophyLocalStrategyView }>
    /** any family: what the adapter could not observe for update packet ('unavailable': the source
     * has no such facts now; 'overflow': it dropped some) */
    | Readonly<{ kind: 'incomplete'; packet: number; family: TrophyObservationFamily; reason: 'unavailable' | 'overflow' }>;

/** The observation families of the demand plan, in bit order (DailyTrophies.families): records (the
 * headed observations of a world update or board), detail (eat.detail, cells, split.sent), then the
 * contract 1.3.0 families. */
type TrophyObservationFamily = 'records' | 'detail' | 'source' | 'units' | 'own-cells' | 'cell-deltas' | 'consumption' | 'input' | 'party' | 'clan-ffa' | 'dyinglight' | 'strategy-local';

/** The builder's demand plan, made once per subscription (contract 1.3.0). generation: changes with
 * every subscription (0: none); families: bit i set = DailyTrophies.families[i] is requested. An
 * adapter reads it once per update and computes nothing for a family whose bit is clear. */
interface TrophyObservationPlan {
    readonly generation: number;
    readonly families: number;
}

/** The SDK's evidence builder (DailyTrophies.evidenceBuilder): a complete TrophyGameEvidenceAdapter
 * built from raw observations. Every call is synchronous, bounded by the observations of one update,
 * never throws to the caller for an observation and publishes nothing without a subscription. */
interface TrophyEvidenceBuilder {
    readonly adapter: TrophyGameEvidenceAdapter;
    observe(observation: TrophyObservation): void;
    competition(observation: TrophyCompetitionObservation): void;
    wantsCompetition(): boolean;
    competitionGap(): void;
    /** without a family: the current subscription needs the detail observations; with one (contract
     * 1.3.0): that family is requested */
    wants(family?: TrophyObservationFamily): boolean;
    /** contract 1.3.0: the current demand plan (the same frozen object until the next subscription) */
    plan(): TrophyObservationPlan;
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
/** Committed competition facts; never inferred from an FFA leaderboard. */
type TrophyCompetitionView =
    | Readonly<{ mode: 'agario.teams'; complete: true; team: TrophyToken; share: number; captures: readonly number[]; mass: number; count: number; intervalMs: number }>
    | Readonly<{ mode: 'agario.battleroyale'; complete: true; round: TrophyToken; phase: 'start' | 'playing' | 'result' | 'abort'; startPlayers: number; place: number }>;
interface TrophyCompetitionObservation extends TrophyObservationHeader {
    readonly spawnConfirmed: boolean;
    readonly view: TrophyCompetitionView;
}

interface TrophyTransactionMessage extends TrophyMessageHeader {
    readonly kind: 'transaction';
    /** world: a world update; board: a leaderboard packet (only the board family) */
    readonly source: 'world' | 'board' | 'competition';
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
    /** assistance.none (contract 1.8.0): positive local proof for the observed life, never inferred from silence */
    readonly assistance?: TrophyAssistanceView;
    readonly rank?: TrophyRankView;
    readonly combat?: readonly TrophyCombatEat[];
    readonly splitInteractions?: readonly TrophySplitInteraction[];
    readonly cooperativeMotion?: TrophyCooperativeView;
    readonly consumption?: readonly TrophyConsumption[];
    readonly board?: TrophyBoardView;
    /** contract 1.3.0: the observe.* capabilities' families */
    readonly observed?: TrophyObservedView;
    readonly competition?: TrophyCompetitionView;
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

/** The observe.* capabilities (contract 1.3.0, evidence.md "observed"): generic facts of the committed
 * update, each family present only when required, for the shared recognition code and future days.
 * Facts only: no family says that a maneuver happened. Coordinates are those of the source profile
 * (Legend Mod: the server's raw coordinates); masses as everywhere; unknown is absent or null, never 0.
 * incomplete: the required families this transaction does not hold completely; a day that depends on
 * one of them must treat the transaction as a break of the attempts that need it (fail closed). */
interface TrophyObservedView {
    readonly incomplete: readonly TrophyFamilyGap[];
    /** observe.source */
    readonly source?: TrophySourceProfile;
    /** observe.units: every local life, the earning one first */
    readonly units?: readonly TrophyLocalUnit[];
    /** observe.own-cells: the earning life's cells after the commit */
    readonly ownCells?: readonly TrophyCellState[];
    /** observe.cell-deltas: the cells of the update that changed, in update order */
    readonly cells?: readonly TrophyCellDelta[];
    /** observe.consumption: the eats of the update in update order (pellets excluded) */
    readonly eats?: readonly TrophyObservedEat[];
    /** observe.input: the inputs of local lives that went out since the previous transaction, in order */
    readonly inputs?: readonly TrophyInputIntent[];
    /** observe.party */
    readonly party?: TrophyPartyView;
    /** observe.clan-ffa (contract 1.4.0) */
    readonly clanFfa?: TrophyClanFfaView;
    /** observe.dyinglight (contract 1.6.0): the local scenery cycle, not a server mechanic */
    readonly dyingLight?: TrophyDyingLightView;
    /** observe.strategy-local (contract 1.7.0): sampled local conditions, never remote identity or speech */
    readonly localStrategy?: TrophyLocalStrategyView;
}
/** observe.dyinglight (evidence.md "dyingLight") */
interface TrophyDyingLightView {
    readonly active: boolean;
    readonly generation: number;
    readonly clockMs: number;
}
/** observe.strategy-local (evidence.md "localStrategy"): sampleAt on the monotonic clock; audioActive
 * true only with both readiness flags (outgoing audio energy, not speech or its reception) */
interface TrophyLocalStrategyView {
    readonly sampleAt: number;
    readonly mapReady: boolean;
    readonly voiceConnected: boolean;
    readonly audioActive: boolean;
}
/** assistance.none (evidence.md "assistance"): complete, the adapter observed the life from its spawn
 * with its audited helper list; unassistedSinceSpawn true only with complete and no active helper,
 * automation or interruption since the confirmed spawn (latched false for the rest of the life) */
interface TrophyAssistanceView {
    readonly complete: boolean;
    readonly unassistedSinceSpawn: boolean;
}
/** family: the observe.* capability id; missing: the adapter sent nothing for it this update */
interface TrophyFamilyGap {
    readonly family: string;
    readonly reason: 'unavailable' | 'overflow' | 'missing';
}
/** revision: changes whenever any other field does (the transaction's server and connection say
 * which socket); border: null when not known */
interface TrophySourceProfile {
    readonly revision: number;
    readonly game: string;
    readonly protocol: string;
    readonly mode: string;
    readonly cellsMax: number;
    readonly features: readonly string[];
    readonly border: Readonly<{ minX: number; minY: number; maxX: number; maxY: number }> | null;
}
/** life: the owners token of that local life (earning: owners.local); cells and mass as its own
 * connection committed them (a unit's cells are never matched with the earning connection's view) */
interface TrophyLocalUnit {
    readonly life: TrophyToken;
    readonly earning: boolean;
    readonly state: 'alive' | 'dead' | 'connecting' | 'reconnecting' | 'unknown';
    readonly input: boolean;
    readonly cells: number;
    readonly mass: number;
}
interface TrophyCellState {
    readonly id: TrophyToken;
    readonly x: number;
    readonly y: number;
    readonly r: number;
    readonly mass: number;
}
/** id: the incarnation token (the same token as world.cells and combat); owner: the earning life's
 * token or null (unknown: never proof of independence). removed: the server removed it from this view
 * without an eat record (it left the view or ended; the protocol does not say which) */
interface TrophyCellDelta {
    readonly id: TrophyToken;
    readonly change: 'add' | 'update' | 'removed' | 'eaten';
    readonly type: 'player' | 'virus' | 'ejected' | 'food' | 'other';
    readonly owner: TrophyToken | null;
    readonly x?: number;
    readonly y?: number;
    readonly r?: number;
    readonly mass?: number;
}
/** one eat with both sides as known before the update (eater null: not in view) */
interface TrophyObservedEat {
    readonly victim: TrophyToken;
    readonly eater: TrophyToken | null;
    readonly victimType: TrophyCellDelta['type'];
    readonly eaterType: TrophyCellDelta['type'] | null;
    readonly victimOwner: TrophyToken | null;
    readonly eaterOwner: TrophyToken | null;
    readonly mass: number;
    readonly eaterMass: number | null;
    readonly vx?: number;
    readonly vy?: number;
    readonly ex?: number;
    readonly ey?: number;
}
/** an input that went out (an intent): t its send time on the monotonic clock, life the local life
 * it was routed to; x, y the aim target when there is one */
/** observe.input revision 2 (contract 1.11.0): the input that produced an intent, from the trusted input event that
 * caused it (never the screen size or the user agent); 'unknown' when none was observed (gamepad, macro, script) */
type TrophyInputDevice = 'touch' | 'mouse' | 'pen' | 'keyboard' | 'unknown';
interface TrophyInputIntent {
    readonly action: 'split' | 'eject' | 'aim';
    readonly life: TrophyToken;
    readonly t: number;
    readonly x?: number;
    readonly y?: number;
    /** only for a day requiring observe.input revision 2 */
    readonly device?: TrophyInputDevice;
}
/** membership: 'claimed' when a relay lists party members (claims, never which cell is whose),
 * 'unknown' otherwise. Remote identity is never inferred from names, skins or colours */
interface TrophyPartyView {
    readonly mode: string;
    readonly token: boolean;
    readonly relayClaims: number;
    readonly membership: 'claimed' | 'unknown';
}

/** observe.clan-ffa (contract 1.4.0, evidence.md "clanFfa"): the last sample of the opted-in players of
 * the earning player's clan room on the same arena, bound to the earning life. provenance
 * 'relay-claimed': every remote value is a client's claim carried by a relay (never official server
 * identity, never cheat-proof). scope: one token per exact clan, arena and relay generation (a new
 * token at any change); localParticipant: the earning player's participant token in it. at: the sample
 * time on the observation clock; intervalMs: the time since the previous sample when both are
 * complete, consecutive (serial) and at most 2 s apart, else 0. complete: the source holds every
 * report of the room it could receive. A day must ignore a sample older than its own limit, a
 * repeated serial and members that are not primary, eligible, alive and fresh */
interface TrophyClanFfaView {
    readonly mode: string;
    readonly provenance: 'relay-claimed';
    readonly scope: TrophyToken;
    readonly localParticipant: TrophyToken;
    readonly serial: number;
    readonly at: number;
    readonly intervalMs: number;
    readonly complete: boolean;
    readonly members: readonly TrophyClanMember[];
}
/** one participant (at most 32): life is the earning life's token for the localParticipant, else a
 * token of that participant's life (never one of ownedLives); mass the committed mass it reported;
 * ageMs and rankAgeMs on the receiver's clock (no peer clock is trusted); rank 1..listed or null */
interface TrophyClanMember {
    readonly participant: TrophyToken;
    readonly life: TrophyToken;
    readonly primary: boolean;
    readonly eligible: boolean;
    readonly alive: boolean;
    readonly mass: number;
    readonly ageMs: number;
    readonly rank: number | null;
    readonly rankAgeMs: number;
    readonly listed: number;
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
    /** assistance.none (contract 1.8.0): positive local proof for the observed life, never inferred from silence */
    readonly assistance?: TrophyAssistanceView;
    readonly rank?: TrophyRankView;
    readonly combat?: readonly TrophyCombatEat[];
    readonly splitInteractions?: readonly TrophySplitInteraction[];
    readonly cooperativeMotion?: TrophyCooperativeView;
    readonly consumption?: readonly TrophyConsumption[];
    readonly board?: TrophyBoardView;
    /** contract 1.3.0: only the observe.* families the day (or its unfinished slots) required */
    readonly observed?: TrophyObservedView;
    readonly competition?: TrophyCompetitionView;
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
 * text; current may exceed target; unit: 'count', 'mass', 'ms', 'seconds', 'ratio' or another short
 * word (at most 16 characters). A time row must say 'ms' or 'seconds': the generic HUD shows those
 * two as a clock time and every other unit as a number (TrophyHudObjective). */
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
    /** contract 1.3.0, optional: five lists (slot 1..5) of the required capability ids each slot
     * needs. The SDK then requests only what the unfinished slots need: a completed slot's families
     * are released at the next continuity boundary (a view only completed slots needed may then be
     * absent from frames). Without it the whole day's requirements stay requested until every slot
     * is awarded; once all five are, nothing but status and lifecycle is requested. */
    readonly slotCapabilities?: readonly (readonly string[])[];
    /** checkpoint: the stored one of this date (this revision, or an older revision or schema it must
     * migrate or deliberately start fresh from; contract 1.11.1: the runtime refuses a newer revision
     * before calling create) or null. Throwing here disables the day for the session and keeps the
     * stored checkpoint untouched. */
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
    /** contract 1.3.0, optional: TrophyGroupedDay.slotCapabilities (each id one of capabilities) */
    readonly slotCapabilities?: readonly (readonly string[])[];
    create(initial?: P): TrophyGroupedLegacyMachine<P, F>;
    restore(raw: unknown): P;
    /** contract 1.11.1, optional: the progress of a checkpoint of an older revision of the same date,
     * in this revision's terms (checked by restore), or undefined to start from the initial state on
     * purpose. Without it an older revision's progress starts from the initial state; awards and
     * completed stages are always kept. A throw disables the day for the session (record kept). */
    migrate?(from: Readonly<{ revision: number; schema: number; data: TrophyJson }>): P | undefined;
    project(frame: TrophyDayFrame): F;
    objectives(progress: P, slot: TrophySlot): readonly TrophyObjective[];
    /** contract 1.12.0, optional: rows of the attempt running now (a hold's credited time, the actions or
     * units of a run, a phase), read from the machine's continuity state and shown after the durable rows.
     * Never stored and never a completed stage: the SDK makes each row not done, leaves an invalid row
     * out, shows none when this throws and keeps the rows within limits.objectivesPerSlot. It must not
     * change the machine. */
    attempt?(machine: TrophyGroupedLegacyMachine<P, F>, slot: TrophySlot): readonly TrophyObjective[];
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
    /** contract 1.3.0: a bounded, transient lineage and motion store for a day's recognition code
     * (authoring.md "Recognition helpers"); throws for options above the SDK's ceilings */
    watch(options: TrophyWatchOptions): TrophyWatch;
}

/** The bounds of one watch; each at most the SDK's ceiling (the default): nodesMax 64 lineage nodes
 * per episode, episodesMax 4 concurrent episodes, idsMax 256 watched identities in all, samplesMax 8
 * motion samples per identity. windowMs: an episode ends windowMs after it began (1..60000). */
interface TrophyWatchOptions {
    readonly windowMs: number;
    readonly nodesMax?: number;
    readonly episodesMax?: number;
    readonly idsMax?: number;
    readonly samplesMax?: number;
}
/** How an identity descends from its episode's root: every step a parent the source reported
 * (known), at least one step the only compatible candidate (unique), a step with several candidates
 * (multiple), or no relation at all (unknown). Inferred steps are never promoted to known. */
type TrophyLineage = 'known' | 'unique' | 'multiple' | 'unknown';
interface TrophyMotionSample {
    readonly t: number;
    readonly x: number;
    readonly y: number;
    readonly r: number;
}
/** Episodes are keyed by the day's own key. Every call is O(bounds); nothing outlives reset(). A
 * bound reached invalidates the episode concerned (valid(key) false), never drops silently. */
interface TrophyWatch {
    /** starts episode key with root at t; false when the episode bound is reached or key runs */
    begin(key: string, root: string, t: number): boolean;
    /** child appeared in episode key; parents: its candidate parents among the episode's identities
     * (known: the source reported the parent). false: no such episode, invalid, or a bound reached */
    relate(key: string, child: string, parents: readonly string[], known: boolean, t: number): boolean;
    /** a committed position of a watched identity (others are ignored); the newest samplesMax are kept */
    sample(id: string, t: number, x: number, y: number, r: number): void;
    /** the identity left the episode's live frontier (eaten, merged, removed) */
    remove(key: string, id: string): void;
    lineage(key: string, id: string): TrophyLineage;
    /** steps from the root; -1 when unknown */
    depth(key: string, id: string): number;
    /** the episode's live identities (frontier), in the order they were added */
    frontier(key: string): readonly string[];
    motion(id: string): readonly TrophyMotionSample[];
    valid(key: string): boolean;
    invalidate(key: string): void;
    end(key: string): void;
    /** ends the episodes older than windowMs at t; returns how many ended */
    expire(t: number): number;
    /** a gap, reset, life end, subscription change or rollover: everything is dropped */
    reset(): void;
    size(): Readonly<{ episodes: number; ids: number; samples: number }>;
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
    /** Optional, read only, never called by the SDK core: one page of a scope's awards for a host's
     * history view, newest id first. before: the id the previous page ended with (null: from the
     * newest); limit: 1-500. next: the last id returned when more may follow, else null. */
    page?(scope: string, before: string | null, limit: number): Promise<{ readonly awards: readonly TrophyAward[]; readonly next: string | null }>;
    /** Optional, never called by the SDK core: adds the awards whose id is not stored yet (a host's
     * copy of the same scope from another device), in one transaction of the awards store only. Never
     * replaces or deletes an award and never touches a day record. Resolves to how many were added. */
    merge?(awards: readonly TrophyAward[]): Promise<number>;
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
    /** Optional mapping from actual UTC MM-DD to a reusable package date. Ledger identity always uses the actual date. */
    categoryDate?(date: string): string;
    /** the published grouped day of a package date, loaded and registered (null: none published) */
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
    /** contract 1.3.0, the observed view per transaction: cell deltas, eats, inputs */
    readonly deltasMax: number;
    readonly eatsMax: number;
    readonly inputsMax: number;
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

/** One objective row as the HUD model shows it. unit (optional; API 2 rows have none): a
 * TrophyObjective unit; 'ms' and 'seconds' are shown as a clock time (m:ss, h:mm:ss from an hour),
 * any other unit or none as the whole number. */
interface TrophyHudObjective {
    readonly label: string;
    readonly current: number;
    readonly target: number;
    readonly done: boolean;
    readonly unit?: string;
}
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
        progress: readonly TrophyHudObjective[];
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
    categoryDate?(date: string): string;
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
    /** one objective row as text: "label: current / target" in its unit, a check mark when done (the HUD
     * lines and a host's other views of the same rows) */
    objectiveText(row: TrophyHudObjective): string;
    /** the HUD text lines of a view (the host only places them) */
    hudLines(view: TrophyHudInput, labels: TrophyHudLabels): string[];
    /** a TrophyPlatform from these services and the host's day resolver and callbacks */
    platform(options: TrophyPlatformOptions): TrophyPlatform;
}

/** window.DailyTrophies (sdk/src/core/trophy-core.js). */
interface TrophySdkGlobal {
    readonly contract: Readonly<{ major: 1; minor: number; version: string }>;
    readonly limits: TrophyLimits;
    /** contract 1.3.0: the observation families in plan bit order */
    readonly families: readonly TrophyObservationFamily[];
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
