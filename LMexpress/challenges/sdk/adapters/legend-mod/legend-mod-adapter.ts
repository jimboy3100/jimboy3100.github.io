/* Legend Mod's Daily Trophy SDK adapter (#143): window.LMTrophyAdapter.
 *
 * The only Legend Mod part of the SDK. createLegendModAdapter reports the evidence records of the
 * existing live collector (challenges/core/live-game.ts: the engine's world update, leaderboard and
 * lifecycle hooks, API 2 records of core/live-api.d.ts, plus the collector's API 3 detail below) as
 * raw observations (sdk/spec/observations.md) to the SDK's evidence builder
 * (DailyTrophies.evidenceBuilder), which publishes the canonical evidence for
 * DailyTrophies.create(platform).attach(adapter). Legend Mod's part is what it offers and why it cannot
 * offer the rest, Agar.io's numbers, and the translation of the collector's record shapes. It reads
 * nothing of the engine itself, holds no daily rule and changes nothing in the game: record(),
 * detail() and flush() are synchronous, bounded by the records of one packet, and publish nothing
 * without a subscription. Needs the SDK core (trophy-core.js) loaded before createLegendModAdapter.
 *
 * Offers (mode 'agario.ffa', revision 1) what the collector proves from the protocol: the main
 * connection's (P1) own cell ids, eat records, committed radii and leaderboard own row, the multibox
 * units' lives, the split requests it sent. Everything else is declared unavailable with its reason
 * (adapters/legend-mod/README.md): no party identities, no split parents, no physical event times.
 * Nothing is inferred to fill those gaps: a packet whose records the offered capabilities cannot
 * describe exactly is published with complete false (every attempt restarts).
 *
 * Also the descriptor of the API 2 collector (v2Descriptor), negotiated by live-game.ts for API 2
 * days: one place for Legend Mod's offers. */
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
    /* the current subscription needs the detail (the collector builds it only then) */
    wants(): boolean;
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
const LMTrophyAdapter: LmTrophyAdapterApi = (function () {
    'use strict';
    const MODE = 'agario.ffa';
    /* revision 1 of every offer, except rank.fresh: revision 2 (listed and the outside-the-listed-rows
     * marker, contract 1.1.0) */
    const REVISION: Readonly<Record<string, number>> = Object.freeze({ 'rank.fresh': 2, 'observe.source': 2, 'observe.input': 2 });
    const competitionModes = ['agario.teams', 'agario.battleroyale'];
    /* contract 1.9.0: official Experimental (README.md "Experimental"). Offered there: what does not depend on
     * telling a virus from a mothercell (the protocol flags both as spiked cells); not merge.natural, interference,
     * the split and virus guarantees, the FFA clan arena, the party state or the competition view. Adapter 11 (#223
     * stall-modes): combat.eats and combat.accounting too. Their records name only player cells and own cells, a
     * spiked eater of an own cell is no kind of the contract (the update is incomplete), and the accounting settles a
     * segment complete only when every own cell that left it was eaten by a known eater (live-game.ts commit: an own
     * cell removed without an eat record is unexplained, an incomplete update), the same proof as in FFA */
    const EXPERIMENTAL_MODE = 'agario.experimental';
    const EXPERIMENTAL: readonly string[] = Object.freeze(['assistance.none', 'combat.accounting', 'combat.eats', 'consumption.own', 'lifecycle', 'observe.cell-deltas', 'observe.consumption',
        'observe.dyinglight', 'observe.input', 'observe.own-cells', 'observe.source', 'observe.strategy-local', 'observe.units', 'ownership', 'rank.fresh',
        'rank.listed', 'source.agario.live', 'world.cells', 'world.interval', 'world.mass']);
    /* contract 1.10.0: the official Expanding Land FFA server (README.md "Expanding Land"): the same committed own
     * cells, eats and leaderboard rows (opcode 49, once a second), read only; not the Agar.io source, merge.natural,
     * interference, split or virus guarantees, units, clan, party, competition or the Full Map strategy sample.
     * Adapter 11 (#223 stall-modes): combat.eats and combat.accounting, from the same world update path and eat records
     * as Agar.io (a cell of a server bot is a remote cell: independent of every local life, never more) */
    const LAND_MODE = 'expandingland.ffa';
    const LAND: readonly string[] = Object.freeze(['assistance.none', 'combat.accounting', 'combat.eats', 'consumption.own', 'lifecycle', 'observe.dyinglight', 'observe.own-cells', 'observe.source',
        'ownership', 'rank.fresh', 'rank.listed', 'world.cells', 'world.interval', 'world.mass']);
    const offer = (id: string): TrophyCapabilityOffer => Object.freeze({ id, revision: REVISION[id] || 1,
        modes: Object.freeze(id === 'observe.mode-competition' ? competitionModes.slice() : id === 'source.agario.experimental' ? [EXPERIMENTAL_MODE] :
            id === 'source.expandingland.live' ? [LAND_MODE] :
            [...(['lifecycle', 'ownership', 'source.agario.live'].indexOf(id) >= 0 ? [MODE, ...competitionModes] : [MODE]),
                ...(EXPERIMENTAL.indexOf(id) >= 0 ? [EXPERIMENTAL_MODE] : []), ...(LAND.indexOf(id) >= 0 ? [LAND_MODE] : [])]) });
    /* why each capability of contract 1.0.0 that is not offered cannot be proven (README.md) */
    const UNAVAILABLE: readonly (readonly [string, string])[] = [
        ['party.ownership', 'the Agar.io protocol sends no party membership: party members, donors and enemies are not told apart by the server (names, skins and colours are no evidence)'],
        ['source.agario.party', 'needs party.ownership; the collector observes the official FFA mode only'],
        ['split.lineage', 'needs party.ownership (a donor is a party member), and the protocol never says which cell a new cell split from (position and size are no proof)'],
        ['jump.motion', 'needs split.lineage and event.time-bounds'],
        ['event.time-bounds', 'the protocol carries no server time: only when an update arrived is known, never when inside or before its tick an event happened']
    ];
    /* merge.natural: in Agar.io an own cell eats another own cell only when they recombine */
    /* the observe.* families (contract 1.3.0): what the collector reads of the main connection's
     * committed world update, its own cells, the multibox units, the inputs it sent and the party state
     * (README.md "Families": what each holds and cannot hold); contract 1.4.0: observe.clan-ffa, the
     * opted-in same-room clan participants of the Agile relay (core/clan-ffa.ts, README.md "Clan"),
     * relay-claimed client reports; contract 1.5.0 (#223): observe.mode-competition on agario.teams and
     * agario.battleroyale, and the separate opt-in Party-local descriptor below (source.agario.party-local);
     * contract 1.6.0: observe.dyinglight, the local scenery cycle (utils/dyinglight.ts trophyCycle);
     * 1.7.0: observe.strategy-local, the sampled Full Map coverage and voice activity (strategy-source.ts);
     * 1.8.0: assistance.none, the collector's latched helper audit (README.md "Assistance"); 1.9.0:
     * source.agario.experimental and the Experimental offers above; 1.10.0: source.expandingland.live; 1.11.0:
     * observe.source revision 2 (the raw map border) and observe.input revision 2 (the input device) */
    const descriptor: TrophyAdapterDescriptor = Object.freeze({
        adapterId: 'legend-mod', adapterVersion: '11', contractMajor: 1, supportedMinor: 11,
        capabilities: Object.freeze(['combat.accounting', 'combat.eats', 'consumption.own', 'interference', 'lifecycle', 'merge.natural', 'observe.cell-deltas', 'observe.clan-ffa', 'observe.consumption',
            'observe.input', 'observe.own-cells', 'observe.party', 'observe.source', 'observe.units', 'ownership', 'rank.fresh', 'rank.listed',
            'source.agario.live', 'split.confirmed', 'virus.remote', 'world.cells', 'world.interval', 'world.mass', 'observe.mode-competition',
            'observe.dyinglight', 'observe.strategy-local', 'assistance.none', 'source.agario.experimental', 'source.expandingland.live'].map(offer)),
        unavailable: Object.freeze(UNAVAILABLE.map(([id, reason]) => Object.freeze({ id, reason })))
    });
    /* Separate opt-in descriptor: FFA days and strict cooperative days keep their original offers. Version
     * 7-party-local (#223 stall-modes): combat.eats and combat.accounting, from the FFA world update path; a teammate is
     * a remote owner like any other (independent of the local lives, no party membership: party.ownership stays
     * unavailable) */
    const PARTY_LOCAL_MODE = 'agario.party';
    const partyLocalDescriptor: TrophyAdapterDescriptor = Object.freeze({
        ...descriptor, adapterVersion: '7-party-local', supportedMinor: 5,
        capabilities: Object.freeze(["combat.accounting","combat.eats","consumption.own","lifecycle","observe.input","observe.party","observe.source","observe.units","ownership","rank.fresh","source.agario.live","source.agario.party-local","world.interval","world.mass"].map(id => Object.freeze({ id, revision: id === 'rank.fresh' ? 2 : 1, modes: Object.freeze([PARTY_LOCAL_MODE]) }))),
        unavailable: Object.freeze(UNAVAILABLE.map(([id, reason]) => Object.freeze({ id, reason: id === 'source.agario.party' ? 'strict cooperative Party requires server-proven membership; local Party evidence does not establish it' : reason })))
    });
    /* the API 2 collector: the main player (P1) of an official Agar.io FFA server */
    const v2Descriptor: TrophyAdapterDescriptor = Object.freeze({
        adapterId: 'legend-mod', adapterVersion: 'api2', contractMajor: 1, supportedMinor: 0, unavailable: Object.freeze([]),
        capabilities: Object.freeze(['evidence.cells', 'evidence.eat', 'evidence.life', 'evidence.loss', 'evidence.merge', 'evidence.rank', 'evidence.world', 'source.agario.ffa'].map(offer))
    });
    /* Agar.io: at most 16 own cells; the new own cells of a split request arrive within 1 s, new own
     * cells within 500 ms of an own virus eat may be the pop's; rank.fresh: the own row of the last
     * board at most 3 s old (the collector credits rank time between boards at most RANK_GAP = 3000 ms
     * apart, live-game.ts) */
    const AGARIO = Object.freeze({ cellsMax: 16, splitMs: 1000, popMs: 500, rankFreshMs: 3000 });

    function createLegendModAdapter(o: LmTrophyObservation): LmTrophyAdapterHandle {
        /* assistance.none only with the collector's probe */
        const base = o.partyLocal ? partyLocalDescriptor : descriptor;
        const offered = o.assistance ? base : Object.freeze({ ...base, capabilities: Object.freeze(base.capabilities.filter(c => c.id !== 'assistance.none')) });
        const B = DailyTrophies.evidenceBuilder({ version: 1, descriptor: offered, session: o.session, mono: o.mono, status: o.status, ...(o.assistance ? { assistance: o.assistance } : {}), ...AGARIO });
        /* the collector's records are observations but for the header's conn and four names (explicit
         * literals: one small object per record, no spread on the per-packet path) */
        function record(ev: LmLiveEvidenceInputV2): void {
            const t = ev.t, connection = ev.conn, epoch = ev.epoch, life = ev.life, packet = ev.packet;
            switch (ev.kind) {
                case 'eat': B.observe({ kind: 'eat', t, connection, epoch, life, packet, target: ev.target, mass: ev.mass }); return;
                case 'loss': B.observe({ kind: 'loss', t, connection, epoch, life, packet, by: ev.by, mass: ev.mass }); return;
                case 'merge': case 'own.added': case 'own.removed': B.observe({ kind: ev.kind, t, connection, epoch, life, packet, mass: ev.mass }); return;
                case 'world': B.observe({ kind: 'world', t, connection, epoch, life, packet, mass: ev.mass, count: ev.cells, intervalMs: ev.dt }); return;
                /* #238 DC-R08: listed 0 is the collector's committed board that proves no rank (contract 1.13.0 board.unknown) */
                case 'rank': B.observe(ev.listed >= 1 ? { kind: 'board', t, connection, epoch, life, packet, rank: ev.rank, listed: ev.listed } : { kind: 'board.unknown', t, connection, epoch, life, packet }); return;
                case 'rank.time': B.observe({ kind: 'board.interval', t, connection, epoch, life, packet, intervalMs: ev.ms, worst: ev.worst }); return;
                case 'life.start': B.observe({ kind: 'life.start', t, connection, epoch, life, packet, joined: ev.joined }); return;
                case 'life.end': B.observe({ kind: 'life.end', t, connection, epoch, life, packet, cause: ev.cause }); return;
                case 'gap': B.observe({ kind: 'gap', t, connection, epoch, life, packet, reason: ev.reason }); return;
            }
        }
        function detail(x: LmTrophyDetailInput): void {
            switch (x.kind) {
                case 'x.eat': B.observe({ kind: 'eat.detail', packet: x.packet, victim: x.victim, eater: x.eater, victimRole: x.victimRole, eaterRole: x.eaterRole, mass: x.mass, eaterMass: x.eaterMass, ordinary: x.ordinary }); return;
                /* a unit's cell can reach the main socket's world first, and a reconnecting unit's cells
                 * are no longer its life's: while a unit exists a remote cell is not proven independent */
                case 'x.world': B.observe({ kind: 'cells', packet: x.packet, cells: x.cells, units: x.units, remoteUnproven: x.multibox, unexplained: x.unexplained }); return;
                case 'x.split': B.observe({ kind: 'split.sent', t: x.t }); return;
                /* the families: the same fields as the observations */
                case 'x.source': B.observe({ kind: 'source', game: x.game, protocol: x.protocol, mode: x.mode, cellsMax: x.cellsMax, features: x.features, border: x.border }); return;
                case 'x.units': B.observe({ kind: 'units', packet: x.packet, keys: x.keys, data: x.data }); return;
                case 'x.own.cells': B.observe({ kind: 'own.cells', packet: x.packet, cells: x.cells }); return;
                case 'x.cell.deltas': B.observe({ kind: 'cell.deltas', packet: x.packet, deltas: x.deltas, overflow: x.overflow }); return;
                case 'x.eats': B.observe({ kind: 'eats', packet: x.packet, eats: x.eats, overflow: x.overflow }); return;
                case 'x.input': B.observe({ kind: 'input', t: x.t, action: x.action, unit: x.unit, x: x.x, y: x.y, ...(x.device !== undefined ? { device: x.device } : {}) }); return;
                case 'x.party': B.observe({ kind: 'party', mode: x.mode, token: x.token, relayClaims: x.relayClaims }); return;
                case 'x.clan': B.observe({ kind: 'clan', mode: x.mode, scope: x.scope, serial: x.serial, t: x.t, complete: x.complete, keys: x.keys, data: x.data }); return;
                case 'x.dyinglight': B.observe({ kind: 'dyinglight', packet: x.packet, active: x.active, generation: x.generation, clockMs: x.clockMs }); return;
                case 'x.strategy.local': B.observe({ kind: 'strategy.local', packet: x.packet, sample: x.sample }); return;
                case 'x.incomplete': B.observe({ kind: 'incomplete', packet: x.packet, family: x.family, reason: x.reason }); return;
            }
        }
        return Object.freeze({ adapter: B.adapter, record, detail, wants: B.wants, plan: B.plan, flush: B.flush, statusChanged: B.statusChanged, competition: B.competition, competitionGap: B.competitionGap, wantsCompetition: B.wantsCompetition });
    }
    return Object.freeze({ mode: MODE, descriptor, partyLocalDescriptor, partyLocalMode: PARTY_LOCAL_MODE, experimentalMode: EXPERIMENTAL_MODE, expandingLandMode: LAND_MODE, v2Descriptor, createLegendModAdapter });
})();
