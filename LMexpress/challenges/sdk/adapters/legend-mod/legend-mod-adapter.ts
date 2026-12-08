/* Legend Mod's Daily Trophy SDK adapter (#140): window.LMTrophyAdapter.
 *
 * The only Legend Mod part of the SDK. createLegendModAdapter translates the evidence records of
 * the existing live collector (challenges/core/live-game.ts: the engine's world update, leaderboard
 * and lifecycle hooks, API 2 records of core/live-api.d.ts) into canonical evidence messages
 * (sdk/spec/evidence.md) for DailyTrophies.create(platform).attach(adapter). It reads nothing of
 * the engine itself, holds no daily rule and changes nothing in the game: record() and flush() are
 * synchronous, bounded by the records of one packet, and publish nothing without a subscription.
 *
 * Offers (mode 'agario.ffa', revision 1) only what the collector proves today: source.agario.live,
 * lifecycle, world.mass, world.interval, consumption.own and rank.listed. Everything else is
 * declared unavailable with its reason (adapters/legend-mod/README.md): no complete ownership
 * registry, no incarnation tokens for cells, no remote owners, no split, lineage, party or timing
 * proof. Nothing is inferred to fill those gaps.
 *
 * Also the descriptor of the API 2 collector (v2Descriptor), negotiated by live-game.ts for API 2
 * days: one place for Legend Mod's offers. */
interface LmTrophyStatus {
    readonly scope: string;
    readonly mode: string;
    readonly eligible: boolean;
    readonly reason: TrophyIneligibleReason | '';
}
/* What the collector gives the adapter: its observation session, the page's monotonic clock and
 * the current authoritative status. */
interface LmTrophyObservation {
    readonly session: string;
    mono(): number;
    status(): LmTrophyStatus;
}
interface LmTrophyAdapterHandle {
    readonly adapter: TrophyGameEvidenceAdapter;
    /* one collector record, in collector order */
    record(evidence: LmLiveEvidenceInputV2): void;
    /* the collector's leaderboard hook ended: a held board observation is published */
    flush(): void;
    /* eligibility, scope or mode may have changed: a changed status is published */
    statusChanged(): void;
}
interface LmTrophyAdapterApi {
    readonly mode: string;
    readonly descriptor: TrophyAdapterDescriptor;
    readonly v2Descriptor: TrophyAdapterDescriptor;
    createLegendModAdapter(observation: LmTrophyObservation): LmTrophyAdapterHandle;
}
const LMTrophyAdapter: LmTrophyAdapterApi = (function () {
    'use strict';
    const MODE = 'agario.ffa';
    const offer = (id: string): TrophyCapabilityOffer => Object.freeze({ id, revision: 1, modes: Object.freeze([MODE]) });
    /* why each capability of contract 1.0.0 that is not offered cannot be proven (README.md) */
    const UNAVAILABLE: readonly (readonly [string, string])[] = [
        ['ownership', 'no complete registry of every local life: multibox units and spectator tiles are separate connections and owners are not incarnation tokens'],
        ['world.cells', 'cells are known by reused wire ids, not incarnation tokens, and ownership is not offered'],
        ['combat.eats', 'the protocol does not send the owner of a remote cell; owners would be inferred from names or skins'],
        ['combat.accounting', 'combat.eats is not offered; no certified loss accounting per segment'],
        ['merge.natural', 'a merge record cannot be told from other own-cell consumption without split lineage'],
        ['rank.fresh', 'rank comes only from leaderboard packets (rank.listed), not as a fresh snapshot on every world update'],
        ['split.confirmed', 'the server does not confirm splits; only key presses and new own cells are seen'],
        ['virus.remote', 'which independent cell consumed a virus is not proven'],
        ['interference', 'negative and unknown events of the split and cooperative families are not observed'],
        ['party.ownership', 'party members are not server-proven identities'],
        ['split.lineage', 'no parent and child lineage of splits'],
        ['jump.motion', 'no ordered cooperative motion observations'],
        ['event.time-bounds', 'only packet arrival times are known, not physical event bounds'],
        ['source.agario.party', 'the collector observes FFA only']
    ];
    const descriptor: TrophyAdapterDescriptor = Object.freeze({
        adapterId: 'legend-mod', adapterVersion: '1', contractMajor: 1, supportedMinor: 0,
        capabilities: Object.freeze(['consumption.own', 'lifecycle', 'rank.listed', 'source.agario.live', 'world.interval', 'world.mass'].map(offer)),
        unavailable: Object.freeze(UNAVAILABLE.map(([id, reason]) => Object.freeze({ id, reason })))
    });
    /* the API 2 collector: the main player (P1) of an official Agar.io FFA server */
    const v2Descriptor: TrophyAdapterDescriptor = Object.freeze({
        adapterId: 'legend-mod', adapterVersion: 'api2', contractMajor: 1, supportedMinor: 0, unavailable: Object.freeze([]),
        capabilities: Object.freeze(['evidence.cells', 'evidence.eat', 'evidence.life', 'evidence.loss', 'evidence.merge', 'evidence.rank', 'evidence.world', 'source.agario.ffa'].map(offer))
    });
    const CONSUMPTION_MAX = 256;
    const NO_UNITS: readonly string[] = Object.freeze([]);
    type Body = TrophyEvidenceMessage extends infer E ? E extends TrophyEvidenceMessage ? Omit<E, 'generation' | 'seq' | 'at'> : never : never;

    function createLegendModAdapter(o: LmTrophyObservation): LmTrophyAdapterHandle {
        interface Sub {
            readonly generation: string;
            readonly sink: TrophyEvidenceSink;
            seq: number;
            readonly world: boolean;
            readonly interval: boolean;
            readonly consumption: boolean;
            readonly board: boolean;
            closed: boolean;
        }
        let sub: Sub | null = null, lastAt = 0, lastStatus = '', scope = '';
        /* the collector's header: connection generation, world epoch, life; segment: the stream */
        let conn = 0, epoch = 0, life = 0, segment = 0, packet = 0, spawn = false;
        /* the consumption of the open packet; overflow or an invalid packet: no transaction */
        const buffer: TrophyConsumption[] = [];
        let bufPacket = -1, bufBad = false, incomplete = false;
        let held: Readonly<{ rank: number; listed: number; t: number }> | null = null;
        const lifeToken = (): string => o.session + '.l' + life;
        const streamToken = (): string => o.session + '.c' + conn + '.e' + epoch + '.s' + segment;

        function send(body: Body, t: number): void {
            const s = sub;
            if (!s || s.closed) return;
            const at = Math.max(lastAt, t);
            lastAt = at;
            try { s.sink.publish(Object.freeze({ ...body, generation: s.generation, seq: ++s.seq, at })); } catch (e) { /* the sink never throws; the game never sees it */ }
        }
        function statusChanged(): void {
            if (!sub) return;
            const st = o.status();
            const k = st.scope + '|' + st.mode + '|' + st.eligible + '|' + st.reason;
            if (k === lastStatus) return;
            /* an eligibility, scope or mode change starts a new stream */
            if (lastStatus) segment++;
            lastStatus = k;
            scope = st.scope;
            send({ kind: 'status', session: o.session, scope: st.scope, mode: st.mode, eligible: st.eligible, reason: st.reason }, o.mono());
        }
        function clear(): void { buffer.length = 0; bufPacket = -1; bufBad = false; }
        function header(ev: LmLiveEvidenceInputV2): void {
            if (ev.conn === conn && ev.epoch === epoch) return;
            const first = conn === 0 && epoch === 0, why = ev.conn !== conn ? 'connection' as const : 'world' as const;
            conn = ev.conn; epoch = ev.epoch;
            segment++;
            clear();
            if (!first) send({ kind: 'lifecycle', transition: 'reset', reason: why }, ev.t);
        }
        function base() {
            return {
                kind: 'transaction' as const, session: o.session, scope, server: o.session + '.c' + conn, connection: conn, epoch, packet,
                stream: streamToken(), life: lifeToken(), owners: Object.freeze({ local: lifeToken(), units: NO_UNITS, complete: false }),
                spawnConfirmed: spawn, time: null
            };
        }
        function world(mass: number, count: number, dt: number, t: number): void {
            const s = sub;
            statusChanged();
            if (!s || s.closed || (!s.world && !s.consumption)) { clear(); spawn = false; return; }
            if (bufBad || incomplete) {
                /* never a partial transaction: a gap instead */
                if (bufBad) send({ kind: 'gap', reason: 'overflow' }, t);
                clear(); incomplete = false; spawn = false; segment++;
                return;
            }
            const head = base();
            send({
                ...head, source: 'world', complete: true,
                ...(s.world ? { world: Object.freeze({ mass, count, ...(s.interval ? { intervalMs: dt } : {}) }) } : {}),
                ...(s.consumption ? { consumption: Object.freeze(buffer.slice()) } : {})
            }, t);
            clear();
            spawn = false;
        }
        function flush(): void {
            const h = held, s = sub;
            held = null;
            if (!h || !s || s.closed || !s.board) return;
            statusChanged();
            const head = base();
            send({ ...head, source: 'board', complete: true, board: Object.freeze({ rank: h.rank, listed: h.listed, intervalMs: 0, worst: 0 }) }, h.t);
        }
        function record(ev: LmLiveEvidenceInputV2): void {
            if (!sub) return;
            if (held && ev.kind !== 'rank.time') flush();
            if (ev.kind === 'life.end') {
                /* the losses of the packet that ended the life come first, then the end (mass 0) */
                if (ev.cause === 'death' && buffer.length && bufPacket > packet) { packet = bufPacket; world(0, 0, 0, ev.t); }
                clear();
                send({ kind: 'lifecycle', transition: 'life.end', stream: streamToken(), life: lifeToken(), cause: ev.cause }, ev.t);
                header(ev);
                return;
            }
            header(ev);
            switch (ev.kind) {
                case 'life.start':
                    life = ev.life; segment++; spawn = !ev.joined; incomplete = false;
                    clear();
                    statusChanged();
                    send({ kind: 'lifecycle', transition: 'life.start', stream: streamToken(), life: lifeToken(), spawnConfirmed: !ev.joined }, ev.t);
                    return;
                case 'eat': case 'loss': case 'merge': case 'own.added': case 'own.removed': {
                    if (ev.life !== life) return;
                    if (ev.packet !== bufPacket) { clear(); bufPacket = ev.packet; }
                    if (buffer.length >= CONSUMPTION_MAX) { bufBad = true; return; }
                    buffer.push(ev.kind === 'eat' ? Object.freeze({ kind: 'eat' as const, target: ev.target, mass: ev.mass }) :
                        ev.kind === 'loss' ? Object.freeze({ kind: 'loss' as const, by: ev.by, mass: ev.mass }) :
                            ev.kind === 'merge' ? Object.freeze({ kind: 'merge' as const, mass: ev.mass }) : Object.freeze({ kind: ev.kind, mass: ev.mass }));
                    return;
                }
                case 'world':
                    if (ev.life !== life) return;
                    if (bufPacket !== ev.packet) clear();
                    packet = ev.packet;
                    world(ev.mass, ev.cells, ev.dt, ev.t);
                    return;
                case 'gap':
                    /* the stream changes; an update that lost evidence (overflow, invalid) publishes no transaction */
                    if (ev.reason === 'overflow' || ev.reason === 'invalid') incomplete = true;
                    segment++;
                    send({ kind: 'gap', reason: ev.reason }, ev.t);
                    return;
                case 'rank':
                    if (ev.life !== life) return;
                    held = Object.freeze({ rank: ev.rank, listed: ev.listed, t: ev.t });
                    return;
                case 'rank.time': {
                    const h = held, s = sub;
                    held = null;
                    if (!h || !s || s.closed || !s.board || ev.life !== life) return;
                    statusChanged();
                    const head = base();
                    send({ ...head, source: 'board', complete: true, board: Object.freeze({ rank: h.rank, listed: h.listed, intervalMs: ev.ms, worst: ev.worst }) }, ev.t);
                    return;
                }
            }
        }
        const adapter: TrophyGameEvidenceAdapter = Object.freeze({
            descriptor,
            subscribe(request: TrophyEvidenceRequest, sink: TrophyEvidenceSink): TrophySubscription {
                const wanted: readonly TrophyCapabilityRequirement[] | null = request && Array.isArray(request.capabilities) ? request.capabilities : null;
                if (!request || request.contractMajor !== 1 || typeof request.generation !== 'string' || !wanted) throw new Error('Unsupported request');
                const ids = new Set(wanted.map(c => c.id));
                const s: Sub = {
                    generation: request.generation, sink, seq: 0, closed: false,
                    world: ids.has('world.mass') || ids.has('world.interval'), interval: ids.has('world.interval'), consumption: ids.has('consumption.own'), board: ids.has('rank.listed')
                };
                sub = s;
                lastStatus = '';
                held = null;
                statusChanged();
                return Object.freeze({ close(): void { s.closed = true; if (sub === s) sub = null; } });
            }
        });
        return Object.freeze({ adapter, record, flush, statusChanged });
    }
    return Object.freeze({ mode: MODE, descriptor, v2Descriptor, createLegendModAdapter });
})();
