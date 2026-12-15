/* The public types of the Legend Mod trophy adapter (legend-mod-adapter.ts: window.LMTrophyAdapter), shared by its
 * script, the live collector (challenges/core/live-game.ts) and the package tests that load its generated script
 * (days/MM-DD/rN/tests.ts, developers/tsconfig.trophy-tests.json). Declarations only. */
type LmTrophyStatus = TrophyObservedStatus;
/* What the collector gives the adapter: its observation session, the page's monotonic clock and
 * the current authoritative status. */
interface LmTrophyObservation {
    readonly session: string;
    readonly partyLocal?: boolean;
    mono(): number;
    status(): LmTrophyStatus;
    /* assistance.none (contract 1.8.0): the collector's latched helper audit (README.md "Assistance");
     * without it the handle does not offer assistance.none */
    assistance?(): TrophyAssistanceView;
}
/* The collector's API 3 detail (README.md "Detail"), built only while wants() is true: plain numbers
 * and keys, never an engine object. A cell number is the collector's incarnation number of one cell
 * object of the main connection (never reused; non-food cells are never pooled, pellets are never
 * numbered). Field meanings: TrophyObservation 'eat.detail' and 'cells' (sdk/spec/trophy-sdk.d.ts). */
type LmTrophyEatDetail = Omit<Extract<TrophyObservation, { kind: 'eat.detail' }>, 'kind'> & { readonly kind: 'x.eat' };
interface LmTrophyWorldDetail {
    readonly kind: 'x.world';
    readonly packet: number;
    /* the own cells after the commit, flat: incarnation, mass, incarnation, mass, ... */
    readonly cells: readonly number[];
    /* one key per living multibox unit: unit number, socket generation and life */
    readonly units: readonly string[];
    /* a multibox unit exists (alive, dead or reconnecting) */
    readonly multibox: boolean;
    /* an own cell left without an eat record */
    readonly unexplained: boolean;
}
/* a split request of the main connection went out (the splitSent hook), at t */
interface LmTrophySplitDetail {
    readonly kind: 'x.split';
    readonly t: number;
}
/* the collector's observation families (contract 1.3.0, sdk/spec/observations.md "Families"), each
 * built only while the plan requests it: the observation of the same name with an 'x.' kind */
type LmTrophyFamilyKind = 'source' | 'units' | 'own.cells' | 'cell.deltas' | 'eats' | 'input' | 'party' | 'clan' | 'dyinglight' | 'strategy.local' | 'incomplete';
type LmTrophyFamilyDetail = Extract<TrophyObservation, { kind: LmTrophyFamilyKind }> extends infer O ? O extends { kind: infer K } ? Omit<O, 'kind'> & { readonly kind: `x.${K & string}` } : never : never;
type LmTrophyDetailInput = LmTrophyEatDetail | LmTrophyWorldDetail | LmTrophySplitDetail | LmTrophyFamilyDetail;
interface LmTrophyAdapterHandle {
    readonly adapter: TrophyGameEvidenceAdapter;
    competition(x: TrophyCompetitionObservation): void;
    competitionGap(): void;
    wantsCompetition(): boolean;
    /* one collector record, in collector order */
    record(evidence: LmLiveEvidenceInputV2): void;
    /* one detail record, in collector order: the eats of a packet and its world detail come before
     * its world record */
    detail(x: LmTrophyDetailInput): void;
    /* the current subscription needs the detail (the collector builds it only then); with a family: it requests that family
     * (the evidence builder's wants, TrophyEvidenceBuilder) */
    wants(family?: TrophyObservationFamily): boolean;
    /* the demand plan (read once per world update: the collector builds only the families it requests) */
    plan(): TrophyObservationPlan;
    /* the collector's leaderboard hook ended: a held board observation is published */
    flush(): void;
    /* eligibility, scope or mode may have changed: a changed status is published */
    statusChanged(): void;
}
interface LmTrophyAdapterApi {
    readonly mode: string;
    readonly descriptor: TrophyAdapterDescriptor;
    readonly partyLocalDescriptor: TrophyAdapterDescriptor;
    readonly partyLocalMode: string;
    /** contract 1.9.0: the official Experimental mode token (source.agario.experimental) */
    readonly experimentalMode: string;
    /** contract 1.10.0: the official Expanding Land FFA mode token (source.expandingland.live) */
    readonly expandingLandMode: string;
    readonly v2Descriptor: TrophyAdapterDescriptor;
    createLegendModAdapter(observation: LmTrophyObservation): LmTrophyAdapterHandle;
}
