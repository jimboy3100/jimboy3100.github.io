/* Legend Mod's Daily Trophy SDK adapter (#140): window.LMTrophyAdapter.
 *
 * The only Legend Mod part of the SDK. createLegendModAdapter translates the evidence records of
 * the existing live collector (challenges/core/live-game.ts: the engine's world update, leaderboard
 * and lifecycle hooks, API 2 records of core/live-api.d.ts, plus the collector's API 3 detail below)
 * into canonical evidence messages (sdk/spec/evidence.md) for DailyTrophies.create(platform).attach(adapter).
 * It reads nothing of the engine itself, holds no daily rule and changes nothing in the game:
 * record(), detail() and flush() are synchronous, bounded by the records of one packet, and publish
 * nothing without a subscription.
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
/* The collector's API 3 detail (README.md "Detail"), built only while wants() is true: plain numbers
 * and keys, never an engine object. A cell number is the collector's incarnation number of one cell
 * object of the main connection (never reused; non-food cells are never pooled, pellets are never
 * numbered). */
interface LmTrophyEatDetail {
    readonly kind: 'x.eat';
    readonly packet: number;
    /* incarnation numbers of the victim and the eater (eater 0: the eater is not in view) */
    readonly victim: number;
    readonly eater: number;
    /* own: a cell of the main connection's own ids; player: another player's cell; virus: a virus;
     * unknown: not in view; other: anything else that ate an own cell */
    readonly victimRole: 'own' | 'player' | 'virus';
    readonly eaterRole: 'own' | 'player' | 'unknown' | 'other';
    /* committed masses before this update: the victim's, the eater's (-1: unknown) */
    readonly mass: number;
    readonly eaterMass: number;
    /* a virus victim was in the world before this update and did not move at its last committed update */
    readonly ordinary: boolean;
}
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
type LmTrophyDetailInput = LmTrophyEatDetail | LmTrophyWorldDetail | LmTrophySplitDetail;
interface LmTrophyAdapterHandle {
    readonly adapter: TrophyGameEvidenceAdapter;
    /* one collector record, in collector order */
    record(evidence: LmLiveEvidenceInputV2): void;
    /* one detail record, in collector order: the eats of a packet and its world detail come before
     * its world record */
    detail(x: LmTrophyDetailInput): void;
    /* the current subscription needs the detail (the collector builds it only then) */
    wants(): boolean;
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
    /* revision 1 of every offer, except rank.fresh: revision 2 (listed and the outside-the-listed-rows
     * marker, contract 1.1.0) */
    const REVISION: Readonly<Record<string, number>> = Object.freeze({ 'rank.fresh': 2 });
    const offer = (id: string): TrophyCapabilityOffer => Object.freeze({ id, revision: REVISION[id] || 1, modes: Object.freeze([MODE]) });
    /* why each capability of contract 1.0.0 that is not offered cannot be proven (README.md) */
    const UNAVAILABLE: readonly (readonly [string, string])[] = [
        ['party.ownership', 'the Agar.io protocol sends no party membership: party members, donors and enemies are not told apart by the server (names, skins and colours are no evidence)'],
        ['source.agario.party', 'needs party.ownership; the collector observes the official FFA mode only'],
        ['split.lineage', 'needs party.ownership (a donor is a party member), and the protocol never says which cell a new cell split from (position and size are no proof)'],
        ['jump.motion', 'needs split.lineage and event.time-bounds'],
        ['event.time-bounds', 'the protocol carries no server time: only when an update arrived is known, never when inside or before its tick an event happened']
    ];
    const descriptor: TrophyAdapterDescriptor = Object.freeze({
        adapterId: 'legend-mod', adapterVersion: '3', contractMajor: 1, supportedMinor: 1,
        capabilities: Object.freeze(['combat.accounting', 'combat.eats', 'consumption.own', 'interference', 'lifecycle', 'merge.natural', 'ownership', 'rank.fresh', 'rank.listed',
            'source.agario.live', 'split.confirmed', 'virus.remote', 'world.cells', 'world.interval', 'world.mass'].map(offer)),
        unavailable: Object.freeze(UNAVAILABLE.map(([id, reason]) => Object.freeze({ id, reason })))
    });
    /* the API 2 collector: the main player (P1) of an official Agar.io FFA server */
    const v2Descriptor: TrophyAdapterDescriptor = Object.freeze({
        adapterId: 'legend-mod', adapterVersion: 'api2', contractMajor: 1, supportedMinor: 0, unavailable: Object.freeze([]),
        capabilities: Object.freeze(['evidence.cells', 'evidence.eat', 'evidence.life', 'evidence.loss', 'evidence.merge', 'evidence.rank', 'evidence.world', 'source.agario.ffa'].map(offer))
    });
    /* the requests that need the collector's detail */
    const DETAIL: readonly string[] = ['ownership', 'world.cells', 'combat.eats', 'combat.accounting', 'merge.natural', 'rank.fresh', 'split.confirmed', 'virus.remote', 'interference'];
    /* records of one packet (consumption; combat and split interactions together), own cells (agar.io: 16) */
    const CONSUMPTION_MAX = 256, RECORDS_MAX = 512, CELLS_MAX = 16;
    /* split.confirmed: the new own cells of a request arrive within SPLIT_MS; new own cells within
     * POP_MS of an own virus eat may be the pop's; at most SPLIT_PENDING_MAX requests are held */
    const SPLIT_MS = 1000, POP_MS = 500, SPLIT_PENDING_MAX = 8;
    /* rank.fresh: the own row of the last board of this stream and life, at most this old (the
     * collector credits rank time between boards at most RANK_GAP = 3000 ms apart, live-game.ts) */
    const RANK_FRESH_MS = 3000;
    const NO_UNITS: readonly string[] = Object.freeze([]);
    type Body = TrophyEvidenceMessage extends infer E ? E extends TrophyEvidenceMessage ? Omit<E, 'generation' | 'seq' | 'at'> : never : never;

    function createLegendModAdapter(o: LmTrophyObservation): LmTrophyAdapterHandle {
        interface Sub {
            readonly generation: string;
            readonly sink: TrophyEvidenceSink;
            seq: number;
            /* the families requested: world (world.mass, world.cells, world.interval), its cells and
             * interval, consumption, combat, split interactions, rank (rank.fresh), board (rank.listed) */
            readonly world: boolean;
            readonly cells: boolean;
            readonly interval: boolean;
            readonly consumption: boolean;
            readonly combat: boolean;
            readonly accounting: boolean;
            readonly split: boolean;
            readonly rank: boolean;
            readonly board: boolean;
            /* any world family: a world update becomes a transaction */
            readonly tx: boolean;
            /* the collector's detail is needed; owners are then complete */
            readonly detail: boolean;
            closed: boolean;
        }
        let sub: Sub | null = null, lastAt = 0, lastStatus = '', scope = '';
        /* the collector's header: connection generation, world epoch, life; segment: the stream */
        let conn = 0, epoch = 0, life = 0, segment = 0, packet = 0, spawn = false;
        /* the records of the open packet; overflow or an invalid packet: no transaction */
        const buffer: TrophyConsumption[] = [];
        const combatBuf: TrophyCombatEat[] = [];
        const splitBuf: TrophySplitInteraction[] = [];
        let bufPacket = -1, bufBad = false, incomplete = false;
        /* the open packet: a record no requested kind describes (flaw), records with another
         * player's cell (foreign), an own virus eat (pop) */
        let flaw = false, foreign = 0, popHere = false;
        /* the world detail of the open packet (copied) */
        let wx: { packet: number; cells: number[]; unexplained: boolean } | null = null;
        /* the local lives other than the earning one, and whether any multibox unit exists */
        let units: readonly string[] = NO_UNITS, unitsKey = '', multibox = false;
        /* own incarnations of the last world transaction of this life (two sets in turn); seed:
         * the next one starts the comparison (its cells are not births) */
        let prevCells = new Set<number>(), nextCells = new Set<number>(), seed = true;
        /* the last world transaction of this life: own mass and count (-1: none since the seed) */
        let lastMass = -1, lastCount = -1, popAt = -Infinity, actionSeq = 0, unknownSeq = 0;
        /* split requests not yet matched (their times) */
        const pending: number[] = [];
        /* the last board of this life (rank.fresh) and the rank epoch */
        let lastBoard: Readonly<{ rank: number; listed: number; t: number; stream: string }> | null = null;
        let rankEpoch = 0, rankFresh = false, rankValue: number | null = null, rankPop = -1, rankStream = '', rankOutside = false;
        /* combat.accounting: world transactions of the current stream and whether all were complete */
        let segTx = 0, segClean = true;
        let held: Readonly<{ rank: number; listed: number; t: number }> | null = null;
        const lifeToken = (): string => o.session + '.l' + life;
        const streamToken = (): string => o.session + '.c' + conn + '.e' + epoch + '.s' + segment;
        /* a cell incarnation; the owner of a remote one (one per incarnation: the protocol does not
         * link remote cells to players); an eater out of view; a split request */
        const cellToken = (n: number): string => o.session + '.i' + n;
        const remoteOwner = (n: number): string => o.session + '.p' + n;

        function send(body: Body, t: number): void {
            const s = sub;
            if (!s || s.closed) return;
            const at = Math.max(lastAt, t);
            lastAt = at;
            try { s.sink.publish(Object.freeze({ ...body, generation: s.generation, seq: ++s.seq, at })); } catch (e) { /* the sink never throws; the game never sees it */ }
        }
        /* combat.accounting: the end of the current stream's accounting segment; complete only when
         * the caller's end loses nothing (a death after its last packet, a stall) and every world
         * transaction of the segment was complete */
        function settle(ok: boolean, t: number): void {
            const s = sub, n = segTx, clean = segClean;
            segTx = 0; segClean = true;
            if (!s || s.closed || !s.accounting || !n) return;
            send({ kind: 'lifecycle', transition: 'combat.settled', stream: streamToken(), life: lifeToken(), complete: ok && clean }, t);
        }
        /* evidence of the coming packets may not continue the last one: births and splits restart */
        function forget(): void { seed = true; pending.length = 0; lastMass = -1; lastCount = -1; }
        function statusChanged(): void {
            if (!sub) return;
            const st = o.status();
            const k = st.scope + '|' + st.mode + '|' + st.eligible + '|' + st.reason;
            if (k === lastStatus) return;
            /* an eligibility, scope or mode change starts a new stream */
            if (lastStatus) { settle(false, o.mono()); segment++; }
            lastStatus = k;
            scope = st.scope;
            send({ kind: 'status', session: o.session, scope: st.scope, mode: st.mode, eligible: st.eligible, reason: st.reason }, o.mono());
        }
        function clear(): void {
            buffer.length = 0; combatBuf.length = 0; splitBuf.length = 0;
            bufPacket = -1; bufBad = false; flaw = false; foreign = 0; popHere = false;
        }
        function open(p: number): void { if (p !== bufPacket) { clear(); bufPacket = p; } }
        function header(ev: LmLiveEvidenceInputV2): void {
            if (ev.conn === conn && ev.epoch === epoch) return;
            const first = conn === 0 && epoch === 0, why = ev.conn !== conn ? 'connection' as const : 'world' as const;
            if (!first) settle(false, ev.t);
            conn = ev.conn; epoch = ev.epoch;
            segment++;
            clear();
            forget();
            lastBoard = null;
            if (!first) send({ kind: 'lifecycle', transition: 'reset', reason: why }, ev.t);
        }
        function base() {
            const s = sub, full = !!s && s.detail;
            return {
                kind: 'transaction' as const, session: o.session, scope, server: o.session + '.c' + conn, connection: conn, epoch, packet,
                stream: streamToken(), life: lifeToken(), owners: Object.freeze({ local: lifeToken(), units: full ? units : NO_UNITS, complete: full }),
                spawnConfirmed: spawn, time: null
            };
        }
        /* the rank view of a world transaction (rank.fresh): the own row of the last board of this
         * stream, fresh while at most RANK_FRESH_MS old; rank null when not fresh or not listed (an
         * exact rank outside the listed rows is never known); population: the players the board
         * proves (its rows, plus the player when not among them); the epoch changes at every change
         * of rank, freshness, population, the outside marker or stream.
         * Revision 2: listed, the rows of the fresh board (0: not fresh), and outside, the board lists
         * them and none is the player's while he is alive (alive: own cells in this transaction). The
         * board is of this life only (lastBoard is cleared at every life start and reset, and the
         * collector reads a board only while the main player plays), so a spawn, a death or the time
         * between lives is never "outside" */
        function rankView(t: number, alive: boolean): TrophyRankView {
            const b = lastBoard, stream = streamToken();
            const fresh = !!b && b.stream === stream && t >= b.t && t - b.t <= RANK_FRESH_MS;
            const rank = fresh && b && b.rank > 0 ? b.rank : null;
            const population = fresh && b ? (b.rank > 0 ? b.listed : b.listed + 1) : 0;
            const listed = fresh && b ? b.listed : 0, outside = fresh && !!b && b.rank === 0 && alive;
            if (fresh !== rankFresh || rank !== rankValue || population !== rankPop || stream !== rankStream || outside !== rankOutside) {
                rankEpoch++; rankFresh = fresh; rankValue = rank; rankPop = population; rankStream = stream; rankOutside = outside;
            }
            return Object.freeze({ owner: rank !== null ? lifeToken() : null, rank, fresh, population, epoch: rankEpoch, listed, outside });
        }
        /* one world transaction (death: the losses of the packet that ended the life) */
        function world(mass: number, count: number, dt: number, t: number, death: boolean): void {
            const s = sub;
            /* the death's losses belong to the life that was eligible: the status the death changed
             * follows its end (the collector's endLife) */
            if (!death) statusChanged();
            const x = wx && wx.packet === packet ? wx : null;
            wx = null;
            if (popHere) popAt = t;
            if (!s || s.closed || !s.tx) { clear(); spawn = false; return; }
            if (bufBad || incomplete || (s.detail && !death && !x)) {
                /* never a partial transaction: a gap instead (a missing detail: the subscription
                 * changed inside the update) */
                if (bufBad || (s.detail && !death && !x && !incomplete)) send({ kind: 'gap', reason: bufBad ? 'overflow' : 'capability' }, t);
                settle(false, t);
                clear(); incomplete = false; spawn = false; segment++;
                forget();
                return;
            }
            let complete = true, births = 0, cells: TrophyOwnedCell[] | null = null, split: TrophySplitInteraction | null = null;
            if (s.detail) {
                /* while a multibox unit exists, a remote cell is not proven independent: a cell given
                 * to a unit (by its own socket) can reach the main socket's world first, and a
                 * reconnecting unit's cells are no longer its life's */
                if (flaw || (foreign && multibox) || (x && x.unexplained && (s.combat || s.split))) complete = false;
                const L = lifeToken(), list = x ? x.cells : [];
                cells = [];
                const born: string[] = [];
                nextCells.clear();
                for (let i = 0; i + 1 < list.length; i += 2) {
                    const n = list[i] as number, m = list[i + 1] as number;
                    nextCells.add(n);
                    const id = cellToken(n);
                    cells.push(Object.freeze({ id, mass: m, owner: L }));
                    if (!seed && !prevCells.has(n)) born.push(id);
                }
                const swap = prevCells; prevCells = nextCells; nextCells = swap;
                births = born.length;
                if (s.split && !death) {
                    while (pending.length && t - (pending[0] as number) > SPLIT_MS) pending.shift();
                    /* new own cells come from a split request or a pop (an own cell ate a virus), or
                     * are the spawn's (the first world transaction of a life); exactly one request
                     * and no pop near: that request's split, else nothing is said and the packet is
                     * incomplete when a request or nothing explains them */
                    if (born.length && lastCount > 0) {
                        const popNear = t - popAt <= POP_MS;
                        if (!popNear && pending.length === 1 && born.length <= lastCount) {
                            split = Object.freeze({ kind: 'split' as const, owner: L, action: o.session + '.a' + (++actionSeq), children: Object.freeze(born), beforeMass: lastMass, beforeCount: lastCount });
                        } else if (pending.length || !popNear) complete = false;
                        pending.length = 0;
                    }
                }
                seed = false;
                lastMass = mass; lastCount = count;
            }
            segTx++;
            if (!complete) segClean = false;
            const head = base();
            send({
                ...head, source: 'world', complete,
                ...(s.world ? { world: Object.freeze({ mass, count, ...(s.cells && cells ? { births, cells: Object.freeze(cells) } : {}), ...(s.interval ? { intervalMs: dt } : {}) }) } : {}),
                ...(s.rank ? { rank: rankView(t, !death && count > 0) } : {}),
                ...(s.combat ? { combat: Object.freeze(combatBuf.slice()) } : {}),
                /* a split comes first: its request preceded the update */
                ...(s.split ? { splitInteractions: Object.freeze(split ? [split as TrophySplitInteraction, ...splitBuf] : splitBuf.slice()) } : {}),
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
                /* the losses of the packet that ended the life come first, then the settled
                 * accounting, then the end (mass 0) */
                if (ev.cause === 'death' && (buffer.length || combatBuf.length || splitBuf.length || flaw) && bufPacket > packet) { packet = bufPacket; world(0, 0, 0, ev.t, true); }
                clear();
                settle(ev.cause === 'death', ev.t);
                send({ kind: 'lifecycle', transition: 'life.end', stream: streamToken(), life: lifeToken(), cause: ev.cause }, ev.t);
                header(ev);
                return;
            }
            header(ev);
            switch (ev.kind) {
                case 'life.start':
                    settle(false, ev.t);
                    life = ev.life; segment++; spawn = !ev.joined; incomplete = false;
                    clear();
                    forget();
                    /* a life already running when observation began: its cells are not births */
                    prevCells.clear();
                    seed = ev.joined;
                    lastBoard = null; popAt = -Infinity;
                    statusChanged();
                    send({ kind: 'lifecycle', transition: 'life.start', stream: streamToken(), life: lifeToken(), spawnConfirmed: !ev.joined }, ev.t);
                    return;
                case 'eat': case 'loss': case 'merge': case 'own.added': case 'own.removed': {
                    if (ev.life !== life) return;
                    open(ev.packet);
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
                    world(ev.mass, ev.cells, ev.dt, ev.t, false);
                    return;
                case 'gap':
                    /* the stream changes; an update that lost evidence (overflow, invalid) publishes no
                     * transaction. A stall loses no packet: its segment settles complete; any other gap
                     * may have lost one: births and splits restart */
                    if (ev.reason === 'overflow' || ev.reason === 'invalid') incomplete = true;
                    settle(ev.reason === 'stall', ev.t);
                    if (ev.reason !== 'stall') forget();
                    segment++;
                    send({ kind: 'gap', reason: ev.reason }, ev.t);
                    return;
                case 'rank':
                    if (ev.life !== life) return;
                    held = Object.freeze({ rank: ev.rank, listed: ev.listed, t: ev.t });
                    lastBoard = Object.freeze({ rank: ev.rank, listed: ev.listed, t: ev.t, stream: streamToken() });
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
        /* one eat of the main connection, as combat and split interaction records */
        function eatDetail(x: LmTrophyEatDetail): void {
            const s = sub;
            open(x.packet);
            if (!s || !s.detail || bufBad) return;
            if (combatBuf.length + splitBuf.length >= RECORDS_MAX - 2) { bufBad = true; return; }
            const L = lifeToken();
            if (x.victimRole === 'virus') {
                /* an own cell ate a virus: a pop (its new cells are no split) */
                if (x.eaterRole === 'own') { popHere = true; return; }
                if (x.eaterRole !== 'player' || !s.split) return;
                foreign++;
                if (!(x.eaterMass > 0)) { flaw = true; return; }
                splitBuf.push(Object.freeze({ kind: 'virus' as const, eaterOwner: remoteOwner(x.eater), eater: cellToken(x.eater), virus: cellToken(x.victim), beforeMass: x.eaterMass, ordinaryNearby: x.ordinary }));
                return;
            }
            if (x.victimRole === 'own') {
                switch (x.eaterRole) {
                    case 'own':
                        /* agar.io: an own cell eats another own cell only when they recombine */
                        if (s.combat) combatBuf.push(Object.freeze({ victim: cellToken(x.victim), eater: cellToken(x.eater), victimOwner: L, eaterOwner: L, kind: 'merge' as const, mass: x.mass }));
                        return;
                    case 'player':
                        foreign++;
                        if (s.combat) combatBuf.push(Object.freeze({ victim: cellToken(x.victim), eater: cellToken(x.eater), victimOwner: L, eaterOwner: remoteOwner(x.eater), kind: 'loss' as const, mass: x.mass }));
                        if (s.split) {
                            if (x.eaterMass > 0) splitBuf.push(Object.freeze({ kind: 'loss' as const, victimOwner: L, eaterOwner: remoteOwner(x.eater), victim: cellToken(x.victim), eater: cellToken(x.eater), mass: x.mass, eaterMass: x.eaterMass }));
                            else flaw = true;
                        }
                        return;
                    case 'unknown':
                        if (s.combat) combatBuf.push(Object.freeze({ victim: cellToken(x.victim), eater: o.session + '.x' + (++unknownSeq), victimOwner: L, eaterOwner: null, kind: 'unknown-loss' as const, mass: x.mass }));
                        if (s.split) splitBuf.push(Object.freeze({ kind: 'unknown-loss' as const }));
                        return;
                    default:
                        /* no kind of the contract describes it */
                        flaw = true;
                        return;
                }
            }
            if (x.eaterRole !== 'own') return;
            foreign++;
            if (s.combat) combatBuf.push(Object.freeze({ victim: cellToken(x.victim), eater: cellToken(x.eater), victimOwner: remoteOwner(x.victim), eaterOwner: L, kind: 'enemy' as const, mass: x.mass }));
            if (s.split) splitBuf.push(Object.freeze({ kind: 'capture' as const, victimOwner: remoteOwner(x.victim), eaterOwner: L, victim: cellToken(x.victim), eater: cellToken(x.eater), mass: x.mass }));
        }
        function detail(x: LmTrophyDetailInput): void {
            const s = sub;
            if (!s || s.closed || !s.detail) return;
            if (held) flush();
            switch (x.kind) {
                case 'x.eat': eatDetail(x); return;
                case 'x.world': {
                    open(x.packet);
                    if (x.cells.length > 2 * CELLS_MAX || x.cells.length % 2) { bufBad = true; return; }
                    wx = { packet: x.packet, cells: x.cells.slice(), unexplained: x.unexplained };
                    multibox = x.multibox;
                    const k = x.units.join(',');
                    if (k !== unitsKey) { unitsKey = k; units = Object.freeze(x.units.map(u => o.session + '.' + u)); }
                    return;
                }
                case 'x.split':
                    if (!s.split) return;
                    if (pending.length >= SPLIT_PENDING_MAX) pending.shift();
                    pending.push(x.t);
                    return;
            }
        }
        const adapter: TrophyGameEvidenceAdapter = Object.freeze({
            descriptor,
            subscribe(request: TrophyEvidenceRequest, sink: TrophyEvidenceSink): TrophySubscription {
                const wanted: readonly TrophyCapabilityRequirement[] | null = request && Array.isArray(request.capabilities) ? request.capabilities : null;
                if (!request || request.contractMajor !== 1 || typeof request.generation !== 'string' || !wanted) throw new Error('Unsupported request');
                const ids = new Set(wanted.map(c => c.id));
                const has = (id: string): boolean => ids.has(id);
                const world = has('world.mass') || has('world.interval') || has('world.cells'), consumption = has('consumption.own');
                const combat = has('combat.eats') || has('combat.accounting') || has('merge.natural');
                const split = has('split.confirmed') || has('virus.remote'), rank = has('rank.fresh');
                const s: Sub = {
                    generation: request.generation, sink, seq: 0, closed: false,
                    world, cells: has('world.cells'), interval: has('world.interval'), consumption, combat, accounting: has('combat.accounting'), split, rank,
                    board: has('rank.listed'), tx: world || consumption || combat || split || rank, detail: DETAIL.some(has)
                };
                sub = s;
                lastStatus = '';
                held = null;
                segTx = 0; segClean = true;
                wx = null;
                forget();
                statusChanged();
                return Object.freeze({ close(): void { s.closed = true; if (sub === s) sub = null; } });
            }
        });
        const wants = (): boolean => !!sub && !sub.closed && sub.detail;
        return Object.freeze({ adapter, record, detail, wants, flush, statusChanged });
    }
    return Object.freeze({ mode: MODE, descriptor, v2Descriptor, createLegendModAdapter });
})();
