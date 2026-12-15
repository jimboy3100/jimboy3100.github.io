/* Live daily trophies: the game adapter (#140). Loaded by feature-loaders.js (L.load 'liveGame') at the
 * main player's first spawn on an Agar.io server; window.LMLiveGame.spawn(conn) is then called at
 * every spawn of the main connection. The Profile's Daily Challenges entry (history-badges.js) loads it
 * too, with the same id and address, when the profile stats open; loading it starts nothing (profile and
 * daily, below: read only).
 *
 * Activation (once per UTC day and page): LMChallengeSDK reads manifest.json and today's
 * description.json (metadata transport, 64 KiB, cancelled after 15 s). Unpublished day, a version 1
 * day, an unsupported capability, a failed load or a missing registration: nothing else runs today
 * (fail closed; gameplay never waits). A published live day loads the Daily Trophy SDK core and
 * browser services (sdk/src/: calendar, negotiation, ledger, lease, clock, notices and HUD models)
 * and Legend Mod's adapter (sdk/adapters/legend-mod/: the offers of this collector). An API 2 day
 * (apiVersion 2) then loads live.js and the day's package, negotiates its capabilities with the API 2
 * offers, opens the IndexedDB ledger, takes the tab's tracking lease and starts a tracker. An API 3
 * day (grouped, sdk/spec/) is negotiated with the adapter's offers and attached through
 * DailyTrophies.create(platform).attach(adapter): the SDK leases, loads the day's day.js, keeps the
 * ledger and evaluates; the adapter translates the same collector records into canonical evidence.
 * This file keeps only what is Legend Mod's: the collector, eligibility, the account scope, and
 * where the notices appear (no progress on the game screen: the profile window shows it).
 *
 * Collector (window._lmLive, set only while a day is tracked): passive evidence of the main
 * connection (P1) of an official Agar.io FFA server. The world update stages its eats in a
 * packet-local transaction (begin, eat: before the eat changes the victim) and publishes them only
 * after the committed update and its own death check (commit); a failed update discards them
 * (fault). Evidence is plain frozen data; the tracker reduces it later in bounded slices. Never
 * counted: Full Map tiles and other spectator sources (other connections), multibox units (other
 * connections; an own unit's cell is 'ownUnit'), Practice, replays, private and other servers,
 * modes other than FFA, autoplay and bots (assisted). See LMexpress/challenges/LIVE.md. For an API 3
 * day whose evidence needs it (ownership, cells, combat, splits, viruses, fresh rank) the same hooks
 * also stage the adapter's detail: incarnation numbers, eat roles and pre-eat masses, the own cells,
 * the multibox lives and the split requests (sdk/adapters/legend-mod/README.md "Detail"). The
 * observation families of contract 1.3.0 (README.md "Families") are built from the same hooks, the
 * world update's per-record and per-removal calls (rec, gone: only while deltas() is true) and the
 * ejectSent hook, each only while the SDK's demand plan requests it. A day requiring observe.clan-ffa
 * (contract 1.4.0, #221) also loads core/clan-ffa.js: while it is tracked (window._lmClanFfa) the
 * committed updates of the earning life give it the player's facts, it sends the opted-in player's
 * report about once a second on the Agile relay and hands back the room's sample (clanX). */
(function () {
    'use strict';
    const W = window;
    if (W.LMLiveGame) return;
    const BASE = 'https://www.legendmod.ml/';
    /* the gap threshold: 6 update intervals of this connection, at least 250 ms, at most 1 s */
    const GAP_MIN = 250, GAP_MAX = 1000, RANK_GAP = 3000, STAGE_MAX = 256;
    /* a failed activation is tried again at a spawn this long after it (the loader's bounded backoff) */
    const RETRY_MS = 300000;
    /* the Daily Trophy SDK's core and browser services (sdk/src/) and Legend Mod's adapter with its
     * offers (sdk/adapters/legend-mod/: the API 2 collector's and the API 3 translation's): loaded
     * only once today's day is published, before the runtime (LIVE.md "Activation and cost") */
    const SDK_CORE = 'LMexpress/challenges/sdk/src/core/trophy-core.js', SDK_BROWSER = 'LMexpress/challenges/sdk/src/platform/browser/trophy-browser.js';
    const SDK_ADAPTER = 'LMexpress/challenges/sdk/adapters/legend-mod/legend-mod-adapter.js';
    /* observe.clan-ffa: the same-room clan participants (loaded only for a day that requires them) */
    const CLAN_FFA = 'LMexpress/challenges/core/clan-ffa.js';
    /* observe.strategy-local (contract 1.7.0): the sampled Full Map coverage and voice activity (loaded only for a day that requires it) */
    const STRATEGY_SOURCE = 'LMexpress/challenges/sdk/adapters/legend-mod/strategy-source.js';
    /* this page's observation session (random, never reused after a reload): made at the first activation */
    let session = '';
    let notices: TrophyNotices | null = null;
    interface Life {
        readonly partyKey: string;
        readonly id: number;
        readonly conn: number;
        readonly connSeq: number;
        readonly engineLife: number;
        lastT: number;
        cadence: number;
        mass: number;
        fed: boolean;
        gaps: number;
        lastRank: number;
        lastRankT: number;
        lastListed: number;
        rankGaps: number;
    }
    /* the tracked day: an API 2 tracker (live.js) or an API 3 attachment of the SDK (the adapter
     * translates the same collector records) */
    interface Active {
        readonly partyLocal?: boolean;
        readonly scope: string;
        readonly year: number;
        readonly date: string;
        readonly dayEnd: number;
        /* one collector record */
        readonly push: (ev: LmLiveEvidenceInputV2) => void;
        /* the leaderboard hook ended; the status may have changed */
        readonly board: () => void;
        readonly status: () => void;
        /* API 3: one detail record, whether the subscription needs the detail, and its demand plan */
        readonly detail?: (x: LmTrophyDetailInput) => void;
        readonly competition?: (x: TrophyCompetitionObservation) => void;
        readonly competitionGap?: () => void;
        readonly wantsCompetition?: () => boolean;
        readonly wants?: () => boolean;
        readonly plan?: () => TrophyObservationPlan;
        readonly view: () => TrophyHudInput | null;
        /* API 3 (#251 DC-P03): the SDK's state while no day runs in it ('' while one runs or nothing holds it) */
        readonly held?: () => string;
        /* API 3 (#251 DC-P01, DC-P02): when a retryable activation failure of the SDK (the day package's download, the
         * ledger's open or read, the lease request) may be tried again through the same loader; 0 when there is none */
        readonly retryAt?: () => number;
        readonly save: () => void;
        /* saves, ends the tracking and releases the lease */
        readonly stop: () => Promise<void>;
    }
    let act: Active | null = null, life: Life | null = null;
    // Competition is owned by the existing collector. No additional listeners, timers or sockets.
    let competitionDay = false;
    /* source.agario.experimental (contract 1.9.0): a day requiring it is tracked in official Experimental only */
    let experimentalDay = false;
    /* source.expandingland.live (contract 1.10.0): a day requiring it is tracked on the official Expanding Land FFA
     * server only (the LegendWorld beacon and an official host name, as the account token gate of agar-auth.ts);
     * read-only: Expanding Land's own daily rewards and challenges are not touched */
    let landDay = false;
    const officialLand = (conn: LmConnection): boolean => conn.isLegendWorld === true && conn._lmElTokenHost === true;
    let teamPie: { at: number; shares: readonly number[]; colors: readonly string[]; generation: number } | null = null;
    let teamCaptures: { id: number; color: string | null; mass: number }[] = [];
    let teamBad = false, competitionTx = false, teamSpawn = false, teamInterrupted = false;
    /* #238 DC-R03 (MATRIX F4): the life a Teams frame names. A Multibox unit seen during a Teams life (competitionReady
     * notes it) ends that life's single-life evidence: the frames after it name a new life (spawnConfirmed false: a
     * joined one), so a day never joins an observed spawn or low point with mass gained while a unit was in play. A
     * stall or another gap keeps the life (the gap itself still ends every running hold). main: the collector's life,
     * id: the life the frames name, since: when that id began */
    let teamLife: { main: number; id: number; since: number } | null = null;
    /* #238 DC-V01: the running life is a joined one (its spawn came before tracking began, or, in Teams, a Multibox
     * unit played in it): the Today view says that trials needing a whole life count from the next spawn */
    let lifeJoined = false;
    let brRound: { id: string; life: number; generation: number; started: number; players: number } | null = null;
    let brLastStart = -1, brGeneration = -1, brSerial = 0;
    function competitionMode(conn: LmConnection): string {
        return conn.gameMode === ':teams' ? 'agario.teams' : conn.gameMode === ':battleroyale' ? 'agario.battleroyale' : '';
    }
    function competitionReady(conn: LmConnection): boolean {
        const a = act;
        if (!competitionDay || !a) return false;
        /* the UTC date and scope first (#238 DC-C02): a day whose five trials are all awarded requests no
         * competition, and still ends at midnight here */
        const wall = Date.now();
        if (wall >= a.dayEnd || wall < lastWall - 2000 || scopeOf() !== a.scope) {
            if (wall >= a.dayEnd && wall >= lastWall - 2000 && scopeOf() === a.scope) rollover(conn);
            else void deactivate(wall >= a.dayEnd ? 'rollover' : wall < lastWall - 2000 ? 'clock' : 'account');
            return false;
        }
        lastWall = Math.max(lastWall, wall);
        if (!a.wantsCompetition || !a.wantsCompetition()) return false;
        if ((W.spects || []).some(x => !!x && x.player === true)) unitSeen = performance.now();
        return !ineligible(conn) && performance.now() - unitSeen > UNIT_LINGER;
    }
    function breakCompetition(): void {
        teamPie = null; teamCaptures = []; teamBad = false; competitionTx = false; teamSpawn = false; teamInterrupted = false;
        brRound = null;
        if (act && act.competitionGap) act.competitionGap();
        if (act) act.status();
    }
    function rgbKey(v: unknown): string | null {
        if (typeof v !== 'string') return null;
        const h = /^#([0-9a-f]{6})$/i.exec(v);
        if (h) return [0, 2, 4].map(i => parseInt((h[1] as string).slice(i, i + 2), 16)).join(',');
        const m = /^rgb\(\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\s*\)$/.exec(v);
        return m && m.slice(1).every(x => Number(x) <= 255) ? m.slice(1).map(Number).join(',') : null;
    }
    function competitionEmit(conn: LmConnection, id: number, view: TrophyCompetitionView, spawnConfirmed: boolean, at = performance.now()): void {
        if (!act || !act.competition || !competitionReady(conn)) return;
        act.competition({ t: at, connection: conn._connectSeq || 0, epoch,
            packet: ++packet, life: id, spawnConfirmed, view });
    }
    function committedPie(conn: LmConnection, shares: readonly number[], colors: readonly string[] | null): void {
        if (conn !== W.legendmod || !competitionDay || competitionMode(conn) !== 'agario.teams') return;
        if (!competitionReady(conn) || !colors || shares.length !== 3 || colors.length !== 3 ||
            shares.some(x => !Number.isFinite(x) || x < 0 || x > 1) ||
            Math.abs(shares.reduce((a, b) => a + b, 0) - 1) > .02) { breakCompetition(); return; }
        const keys = colors.map(rgbKey);
        if (keys.some(x => x === null) || new Set(keys).size !== 3) { breakCompetition(); return; }
        teamPie = { at: performance.now(), shares: shares.slice(), colors: keys as string[], generation: conn._connectSeq || 0 };
    }
    function teamGap(): void {
        if (!teamInterrupted && act && act.competitionGap) act.competitionGap();
        teamInterrupted = true;
        if (life) life.lastT = 0;
    }
    function competitionWorld(conn: LmConnection): void {
        if (conn !== W.legendmod || !competitionTx) return;
        competitionTx = false;
        if (competitionMode(conn) !== 'agario.teams' || !life) return;
        if (!competitionReady(conn) || !conn.play || stale(conn, life) || teamBad) { breakCompetition(); return; }
        const now = performance.now(), pie = teamPie;
        const snap = own(conn, nextOwn);
        const cells = (conn.playerCells || []).filter(c => !!c && !c.removed);
        if (!pie || now < pie.at || now - pie.at > 3000 || pie.generation !== (conn._connectSeq || 0) ||
            !snap.ok || snap.cells < 1 || snap.cells > 16 || cells.length !== snap.cells) { teamGap(); return; }
        const team = rgbKey(cells[0]?._lmServerColor);
        if (!team || !pie.colors.includes(team) || cells.some(c => rgbKey(c._lmServerColor) !== team)) { teamGap(); return; }
        const captures: number[] = [], seen = new Set<number>();
        for (const e of teamCaptures) {
            if (!e.color || !pie.colors.includes(e.color) || e.color === team || seen.has(e.id) || !Number.isFinite(e.mass) || e.mass <= 0) {
                teamGap(); return;
            }
            seen.add(e.id); captures.push(e.mass);
        }
        let dt = life.lastT ? now - life.lastT : 0;
        if (dt < 0 || dt > Math.min(GAP_MAX, Math.max(GAP_MIN, 6 * life.cadence))) {
            teamGap(); dt = 0;
        } else if (dt > 0) life.cadence += (dt - life.cadence) * .1;
        teamInterrupted = false; life.lastT = now;
        if (!teamLife || teamLife.main !== life.id) teamLife = { main: life.id, id: life.id, since: now };
        if (unitSeen >= teamLife.since) { teamLife = { main: life.id, id: ++lifeCount, since: now }; teamSpawn = false; lifeJoined = true; viewDirty = true; }
        competitionEmit(conn, teamLife.id, { complete: true, mode: 'agario.teams', team: 'rgb:' + team,
            share: pie.shares[pie.colors.indexOf(team)] as number, captures, mass: snap.mass, count: snap.cells, intervalMs: dt }, teamSpawn, now);
        teamSpawn = false;
    }
    function competitionBR(conn: LmConnection, phase: 'start' | 'state' | 'result' | 'invalid', value: number): void {
        if (conn !== W.legendmod || !competitionDay || competitionMode(conn) !== 'agario.battleroyale') return;
        if (!competitionReady(conn) || phase === 'invalid') { breakCompetition(); return; }
        const generation = conn._connectSeq || 0;
        if (generation !== brGeneration) { brGeneration = generation; brLastStart = -1; brRound = null; }
        if (phase === 'start') {
            if (!conn.play || !life || !Number.isSafeInteger(value) || value <= 0 || value <= brLastStart) return;
            if (brRound) breakCompetition();
            brLastStart = value;
            brRound = { id: 'round' + (++brSerial), life: ++lifeCount, generation, started: performance.now(), players: 0 };
            return;
        }
        const round = brRound;
        if (!round || round.generation !== generation) return;
        if (performance.now() - round.started > 1800000) { breakCompetition(); return; }
        if (phase === 'state') {
            if (!round.players && conn.play && conn.battleRoyale.started && Number.isSafeInteger(value) && value >= 20 && value <= 10000) {
                round.players = value;
                competitionEmit(conn, round.life, { complete: true, mode: 'agario.battleroyale', round: round.id, phase: 'start', startPlayers: value, place: 0 }, true);
            }
            return;
        }
        if (round.players && Number.isSafeInteger(value) && value >= 1 && value <= round.players)
            competitionEmit(conn, round.life, { complete: true, mode: 'agario.battleroyale', round: round.id, phase: 'result', startPlayers: round.players, place: value }, false);
        else if (act && act.competitionGap) act.competitionGap();
        brRound = null;
        if (act) act.status();
    }

    let reason = 'idle', gen = 0, checking = false, closedDay = '', retryAt = 0, lastWall = 0;
    /* the controlled staging path (#221, #223): LMLiveGame.stage('MM-DD', revision) from a developer console makes this
     * page track that package of days/ (published or not) in place of today's published day, from the next spawn, with
     * the same collector, adapter, SDK and sources, into the separate ledger database STAGE_DB: the production manifest
     * is neither changed nor read for it, nothing is a production trophy (no award toast, the Profile's ledger untouched).
     * Grouped (API 3) days only. In memory only: stage(null) or a reload ends it. */
    let stageDay: { readonly date: string; readonly revision: number } | null = null;
    const STAGE_DB = 'lmLiveTrophiesStaging';
    let connGen = 0, lastConnSeq = -1, lifeCount = 0, epoch = 1, packet = 0;
    /* the open world update of the main connection */
    let txConn: LmConnection | null = null, txPlay = false, txBad: '' | 'overflow' | 'invalid' = '', txT = 0;
    const staged: LmLiveEvidenceInputV2[] = [];
    const explained = new Set<number>();
    let prevOwn = new Map<number, number>(), nextOwn = new Map<number, number>();
    /* The API 3 detail (sdk/adapters/legend-mod/README.md "Detail"), built only while the adapter's
     * subscription needs it (txDetail, read once per update): the update's eats with their roles and
     * pre-eat masses, its own cells, the multibox lives and the split requests. Each cell object of
     * the main connection gets one incarnation number when first named (a WeakMap: non-food cells
     * are made new for every incarnation in view and never pooled; a pellet, which is pooled, is
     * never named). Not lmCellIdentity: that key passes between the copies of a cell on several
     * connections, matched by position, which is no protocol evidence. */
    let txDetail = false;
    const stagedX: LmTrophyEatDetail[] = [];
    const incarnations = new WeakMap<LmCell, number>();
    let incarnationNext = 0;
    const ownX: number[] = [], unitX: string[] = [];
    /* multibox is in use while a unit exists and UNIT_LINGER ms after the last one went (a closed
     * unit's cells can stay in the world, no longer anyone's life here) */
    const UNIT_LINGER = 60000;
    let unitSeen = -Infinity;
    /* The observation families (contract 1.3.0, sdk/adapters/legend-mod/README.md "Families"): the
     * demand plan is read once per update of the main connection (txFam) and only the families it
     * requests are computed, each into a bounded buffer reused for every update; nothing else is
     * read, parsed or scanned for them. A plan that requests nothing (every slot of the day done)
     * leaves the collector idle: the world update then pays the plan check only (idled: the next
     * observed update starts from the own cells then, as a joined life does). The bits come from
     * DailyTrophies.families once the SDK is loaded (familyBits). */
    let F_SOURCE = 0, F_UNITS = 0, F_OWN = 0, F_DELTAS = 0, F_EATS = 0, F_INPUT = 0, F_PARTY = 0, F_CLAN = 0, F_DYING = 0, F_STRATEGY = 0;
    /* observe.strategy-local: the sampler of the tracked day (null: none); pageHidden: the page's
     * visibility as the last visibilitychange told it (the packet path reads no DOM) */
    let strategyProbe: ReturnType<typeof LMStrategySource.fromWindow> | null = null, pageHidden = false;
    /* assistance.none (contract 1.8.0, D10 of #223): the audited helper list, each with its unassisted
     * value. A helper counts while its effect applies: its setting differs from that value and, for a
     * minimap detail, the minimap itself is shown (a setting alone, without its effect, does not).
     * Runtime assistance (Full Map or another spectator view, multibox units, macro or permanent feed,
     * a locked position) is read at every committed update (a few flags, no scan); the settings at the
     * life's confirmed spawn, at every settingApplied of a listed key and on the 500 ms tick (with the runtime
     * flags). Any finding, a gap other than a stall (#238 DC-C01: gap()) or a hidden page latches the life as
     * assisted; a joined life is never complete. */
    const HELPERS: Readonly<Record<string, unknown>> = Object.freeze({
        splitRange: false, qdsplitRange: false, sdsplitRange: false, tripleSplitRange: false, mbMultiSplitRange: false,
        oppColors: false, oppRings: false, bubbleInd: false, virColors: false, virusesRange: false, virMassShots: false, virMassType: 0,
        mergeTimer: false, mergeRings: false, hudMergeSound: false, hudRelativeMass: false,
        cursorTracking: false, bubbleCursorTracker: false, mbMultiCursorTracking: false,
        showGhostCells: false, showMiniMap: false, showMiniMapGhostCells: false, showMiniMapGuides: false,
        showExtraMiniMapGuides: false, showMiniMapViews: false, showMiniMapDrawings: false, showMiniMapTrail: false,
        showTop5: false, teammatesInd: false, hudEdgeTeammates: false, hudEdgeThreats: false, showTargeting: false,
        showLbData: false, showLbSectors: false, showLbTotal: false, showLbBots: false, showStatsESTE: false,
        showStatsEMTE: false, showStatsMTE: false, showStatsSTE: false, showStatsTTE: false, showStatsPTE: false,
        hudMoveDir: false, autoZoom: false, autoResp: false, stickyCell: false, spectFollowViews: 0, middleMultiView: false,
        hideEnemiesMass: true, virusSound: false, virusFeedSound: false, fakeDetector: false, showStatsDecayInfo: false
    });
    const HELPER_KEYS: readonly string[] = Object.freeze(Object.keys(HELPERS));
    const MINIMAP_DETAIL = /^showMiniMap./;
    let assistOn = false, assistComplete = false, assistClean = false;
    /* observe.clan-ffa: the participants source of the tracked day (null: none), and whether the last
     * update found it unavailable (told to the adapter once per change) */
    let clan: LmClanFfaSource | null = null, clanOff = false;
    const DELTAS_MAX = 512, EATS_MAX = 256;
    let txFam = 0, planGen = -1, idled = false, deltaOver = false, eatOver = false;
    const deltaF: number[] = [], eatF: number[] = [], ownF: number[] = [], unitKeys: string[] = [], unitData: number[] = [];
    /* the last source and party reported for this plan, and the last aim sent */
    const unitKeysMap = new WeakMap<Spect, { n: number; g: number; l: number; key: string }>();
    const unitAimAt = new WeakMap<Spect, number>();
    let srcBorder: LmMapBorder | null = null, srcProto = NaN, srcClient = NaN, srcMode = '', partyToken = false, partyClaims = -1, partyMode = '', aimAt = 0;
    const FEATURES: readonly string[] = Object.freeze(['split', 'eject', 'virus', 'merge']);
    let viewDirty = false, tickTimer = 0;

    function ineligible(conn: LmConnection, partyLocal = act?.partyLocal === true): TrophyIneligibleReason | '' {
        if (conn !== W.legendmod) return 'source';
        if (landDay ? !officialLand(conn) : conn.serverType !== 'agario' || conn.isLegendWorld) return 'server';
        if (landDay ? conn.gameMode !== ':expandingland' : competitionDay ? !competitionMode(conn) : conn.gameMode !== (partyLocal ? ':party' : experimentalDay ? ':experimental' : ':ffa')) return 'mode';
        if (partyLocal && !(W.application && W.application.partyToken)) return 'mode';
        if (W.LMPractice && W.LMPractice.on) return 'practice';
        if (W._lmEvReplayOn || (typeof lmIsReplayConn === 'function' && lmIsReplayConn(conn))) return 'replay';
        if (W.autoPlay || (W.userBots && W.userBots.startedBots)) return 'assisted';
        return '';
    }
    /* observe.clan-ffa: what the participants source reads of Legend Mod (core/clan-ffa.ts): the relay
     * room registered (server token and clan tag as last sent), the logged-in account, the opt-in, the
     * Agile command 16 sender (application.sendAgileCommand: Agile only, never Delta) and SHA-256 */
    function clanEnv(): LmClanFfaEnv {
        return {
            mono: () => performance.now(),
            room() {
                const app = W.application;
                const server = app ? app.lastSentServerToken : '', clanTag = app ? app.lastSentClanTag : '';
                return typeof server === 'string' && server && typeof clanTag === 'string' && clanTag ? { server, clan: clanTag } : null;
            },
            account: () => W.loggedIn && W.agarioUID ? String(W.agarioUID) : '',
            optedIn: () => typeof defaultmapsettings !== 'undefined' && !!defaultmapsettings && defaultmapsettings.clanTrophyReports === true,
            send(payload) {
                const app = W.application;
                return !!(app && typeof app.sendAgileCommand === 'function' && app.sendAgileCommand(16, payload));
            },
            async digest(text) {
                const c = W.crypto && W.crypto.subtle;
                if (!c || typeof TextEncoder !== 'function') throw new Error('No digest');
                const b = new Uint8Array(await c.digest('SHA-256', new TextEncoder().encode(text)));
                let s = '';
                for (let i = 0; i < b.length; i++) s += (b[i] as number).toString(16).padStart(2, '0');
                return s;
            },
            link() {
                const ws = W.ogarioWS, rs = ws && typeof ws.getRelayState === 'function' ? ws.getRelayState() : null;
                return { gen: rs && rs.agileGen ? rs.agileGen : 0, seq: rs && rs.agileRoomSeq ? rs.agileRoomSeq : 0 };
            }
        };
    }
    /* observe.party relay claims (#238 DC-C03, owner decision: the recommended option): the other players the
     * relay lists NOW in this page's relay room (application.teamPlayers: the room's roster, emptied at every relay
     * connect and room change, an entry removed by the relay's opcode 12): an entry counts only while it is a
     * current, fresh, living peer by the roster owner's own rule (app-ppv7.ts updateTeamPlayers: alive, mass above
     * 0, a position under 3 s old), never the own relay id. A dead, zero-mass, stale or chat-only entry the roster
     * keeps is no current claim. No relay roster on this page (no application, no list): no claims. -1: unknown
     * (an entry that is not a record, or a fresh living entry while the own relay id is not known yet, so the
     * own entry cannot be told apart): the family is incomplete then, never solo. At most the roster's 250.
     * Grace (#238 DC-C03, owner 2026-12-14: 5 seconds): a peer this function last saw as a current, fresh, living
     * claim less than PARTY_CLAIM_GRACE_MS ago still counts while its entry stays in the same roster, so a teammate
     * who dies or briefly stops sending is still a teammate for 5 s (no solo credit, the party claim kept). The grace
     * belongs to one roster generation: the roster array (a relay connect or room change replaces it), the own relay
     * id and the party token; any change of them, a removed entry (opcode 12) or a clock going back ends it at once. */
    const PARTY_CLAIM_GRACE_MS = 5000;
    let graceList: unknown = null, graceOwn = 0, graceToken = '';
    /* relay id -> the time it was last counted as a fresh living claim (at most the roster's 250) */
    const graceSeen = new Map<number, number>();
    function relayClaims(app: LmApplication | undefined): number {
        const list: unknown = app ? app.teamPlayers : undefined;
        if (!app || list === undefined || list === null) { graceSeen.clear(); graceList = null; return 0; }
        if (!Array.isArray(list)) { graceSeen.clear(); graceList = null; return -1; }
        const now = Date.now(), ownId = Number(app.playerID) || 0, token = String(app.partyToken || '');
        if (list !== graceList || ownId !== graceOwn || token !== graceToken) { graceSeen.clear(); graceList = list; graceOwn = ownId; graceToken = token; }
        let n = 0, fresh: Set<number> | null = null, graced: Set<number> | null = null;
        for (let i = 0; i < list.length && i < 250; i++) {
            const p: unknown = list[i];
            if (!p || typeof p !== 'object') return -1;
            const e = p as LmTeamMate, id = Number(e.id), age = now - Number(e.updateTime);
            if (!(id > 0)) continue;
            if (e.alive !== true || !(e.mass > 0) || !(age >= 0 && age < 3000)) {
                /* not a fresh living peer now: its grace, once per id, only from a sighting of this generation */
                const at = graceSeen.get(id);
                if (at !== undefined && id !== ownId && now - at >= 0 && now - at < PARTY_CLAIM_GRACE_MS) (graced || (graced = new Set())).add(id);
                continue;
            }
            if (!ownId) return -1;
            if (id !== ownId) { n++; graceSeen.set(id, now); (fresh || (fresh = new Set())).add(id); }
        }
        if (graced) for (const id of graced) if (!fresh || !fresh.has(id)) n++;
        /* a sighting ends with its grace or with its entry (removed, or past the 250 read) */
        if (graceSeen.size) for (const [id, at] of graceSeen) {
            if (!(now - at >= 0 && now - at < PARTY_CLAIM_GRACE_MS) || !((fresh && fresh.has(id)) || (graced && graced.has(id)))) graceSeen.delete(id);
        }
        return n;
    }
    /* the ledger scope: the logged-in Agar.io account, else this browser profile ('local') */
    function scopeOf(): string {
        return W.loggedIn && W.agarioUID ? 'agario:' + String(W.agarioUID) : 'local';
    }
    /* floor(r * r / 100) of the radius the server last sent; NaN when that is not a radius */
    function massOf(cell: LmCell): number {
        const r = +cell.targetSize;
        return isFinite(r) && r >= 0 && r <= 100000 ? Math.floor(r * r / 100) : NaN;
    }
    function own(conn: LmConnection, into: Map<number, number>): { mass: number; cells: number; ok: boolean } {
        into.clear();
        let mass = 0, ok = true;
        const list = conn.playerCells || [];
        for (let i = 0; i < list.length; i++) {
            const c = list[i];
            if (!c || c.removed) continue;
            const m = massOf(c);
            if (!(m >= 0)) { ok = false; continue; }
            into.set(+c.id, m);
            mass += m;
        }
        return { mass, cells: into.size, ok };
    }
    function hdr(t: number, pk: number) {
        return { t, conn: life ? life.conn : connGen, life: life ? life.id : 0, epoch, packet: pk };
    }
    function push(ev: LmLiveEvidenceInputV2): void {
        if (!act) return;
        try { act.push(ev); } catch (e) { }
    }
    function pushX(x: LmTrophyDetailInput): void {
        const a = act;
        if (!a || !a.detail) return;
        try { a.detail(x); } catch (e) { }
    }
    function incarnation(c: LmCell): number {
        let n = incarnations.get(c);
        if (n === undefined) { n = ++incarnationNext; incarnations.set(c, n); }
        return n;
    }
    /* another player's cell (not food, a virus or ejected mass; a main-connection copy) */
    function playerCell(c: LmCell): boolean {
        return !c.isFood && !c.isVirus && !c.isEjected && !((c.spectator || 0) > 0);
    }
    /* one eat of the update, before it changed anything. An eaten virus was in the world before this
     * update (the eats come before its records); ordinary: it did not move at its last committed
     * update (a shot virus moves) */
    function stageX(victim: LmCell, victimRole: LmTrophyEatDetail['victimRole'], eater: LmCell | undefined, eaterRole: LmTrophyEatDetail['eaterRole'], mass: number): void {
        const em = eater ? massOf(eater) : -1;
        stagedX.push({
            kind: 'x.eat', packet: packet + 1, victim: incarnation(victim), eater: eater ? incarnation(eater) : 0, victimRole, eaterRole, mass, eaterMass: em >= 0 ? em : -1,
            ordinary: victimRole === 'virus' && victim.startX === victim.targetX && victim.startY === victim.targetY
        });
    }
    function unitKeyOf(s: Spect): string {
        const g = s.connectionGeneration, l = s._lmLife || 0, n = s.number;
        let e = unitKeysMap.get(s);
        if (!e || e.n !== n || e.g !== g || e.l !== l) {
            e = { n, g, l, key: 'u' + n + '.g' + g + '.l' + l };
            unitKeysMap.set(s, e);
        }
        return e.key;
    }
    /* the world detail of a committed update: its own cells (incarnation, mass) and the multibox
     * lives (every living unit; a unit in any state means multibox is in use) */
    function worldX(conn: LmConnection, unexplained: boolean): void {
        ownX.length = 0;
        unitX.length = 0;
        const list = conn.playerCells || [];
        for (let i = 0; i < list.length; i++) {
            const c = list[i];
            if (!c || c.removed) continue;
            const m = massOf(c);
            if (m >= 0) ownX.push(incarnation(c), m);
        }
        const sps = W.spects || [];
        for (let i = 0; i < sps.length; i++) {
            const s = sps[i];
            if (!s || s.player !== true) continue;
            unitSeen = txT;
            if (s.active === true) unitX.push(unitKeyOf(s));
        }
        pushX({ kind: 'x.world', packet, cells: ownX, units: unitX, multibox: txT - unitSeen <= UNIT_LINGER, unexplained });
    }
    /* ---- the observation families (contract 1.3.0) ---- */
    function familyBits(): void {
        const f = DailyTrophies.families, bit = (n: TrophyObservationFamily): number => { const i = f.indexOf(n); return i >= 0 ? 1 << i : 0; };
        F_SOURCE = bit('source'); F_UNITS = bit('units'); F_OWN = bit('own-cells'); F_DELTAS = bit('cell-deltas');
        F_EATS = bit('consumption'); F_INPUT = bit('input'); F_PARTY = bit('party'); F_CLAN = bit('clan-ffa');
        F_DYING = bit('dyinglight'); F_STRATEGY = bit('strategy-local');
    }
    /* observe.clan-ffa at a committed update of the earning life: the player's facts to the source,
     * its sample (about once a second) to the adapter; unavailable once per change */
    function clanX(l: Life, mass: number): void {
        const r = clan ? clan.tick({ life: l.id, eligible: true, mass, worldAt: txT, rank: l.lastRank, listed: l.lastListed, rankAt: l.lastRankT }) : false;
        if (r === false) {
            if (!clanOff) { clanOff = true; pushX({ kind: 'x.incomplete', packet, family: 'clan-ffa', reason: 'unavailable' }); }
            return;
        }
        clanOff = false;
        if (r) pushX({ kind: 'x.clan', mode: r.mode, scope: r.scope, serial: r.serial, t: r.t, complete: r.complete, keys: r.keys, data: r.data });
    }
    /* the families the current plan requests (0: none, or an API 2 day) */
    function planOf(a: Active | null): number {
        return a && a.plan ? a.plan().families : 0;
    }
    /* the raw server position of a main-connection cell (never Rotate Map'd; NaN: unknown) */
    function rawX(c: LmCell): number { const v = c._lmRawX; return typeof v === 'number' ? v : NaN; }
    function rawY(c: LmCell): number { const v = c._lmRawY; return typeof v === 'number' ? v : NaN; }
    /* 1 player, 2 virus, 3 ejected, 4 food */
    function typeOf(c: LmCell): number { return c.isFood ? 4 : c.isVirus ? 2 : c.isEjected ? 3 : 1; }
    /* one changed cell (cell-deltas): its committed values (removed or eaten: the last ones) */
    function deltaPush(c: LmCell, change: number, owner: number, inc?: number): void {
        if (deltaF.length >= 8 * DELTAS_MAX) { deltaOver = true; return; }
        const r = +c.targetSize, px = c._lmRawX, py = c._lmRawY;
        const rOk = r >= 0 && r <= 100000;
        if (inc === undefined) {
            inc = incarnations.get(c);
            if (inc === undefined) { inc = ++incarnationNext; incarnations.set(c, inc); }
        }
        deltaF.push(
            inc,
            change,
            c.isFood ? 4 : c.isVirus ? 2 : c.isEjected ? 3 : 1,
            owner,
            typeof px === 'number' ? px : NaN,
            typeof py === 'number' ? py : NaN,
            rOk ? r : NaN,
            rOk ? Math.floor(r * r / 100) : NaN
        );
    }
    /* one eat of the update, before it changed anything (consumption: every victim but a pellet; an
     * eaten cell is also a cell-deltas change 4) */
    function famEat(set: Set<number> | undefined, eaterRaw: number, eater: LmCell | undefined, victimRaw: number, victim: LmCell): void {
        const vOwn = set && set.has(victimRaw) ? 1 : 0;
        if (txFam & F_DELTAS) deltaPush(victim, 4, vOwn);
        if (!(txFam & F_EATS) || victim.isFood) return;
        if (eatF.length >= 12 * EATS_MAX) { eatOver = true; return; }
        const em = eater ? massOf(eater) : -1;
        eatF.push(incarnation(victim), eater ? incarnation(eater) : 0, typeOf(victim), eater ? typeOf(eater) : 0, vOwn, eater && set && set.has(eaterRaw) ? 1 : 0,
            massOf(victim), em >= 0 ? em : -1, rawX(victim), rawY(victim), eater ? rawX(eater) : NaN, eater ? rawY(eater) : NaN);
    }
    /* a gameplay input of the earning life went out (split and eject: the engine's hooks; aim: the
     * last target sent, at the commit) */
    /* observe.input revision 2 (contract 1.11.0): the input device of an intent, from the last trusted input event.
     * Passive capture listeners only while a day requiring observe.input is tracked (one Date.now and two
     * assignments per event; nothing on the gameplay path). A split or eject is the key press, pointer press or touch
     * at most DEVICE_MS before it went out; an aim is the last pointer or touch movement at most DEVICE_MS from its
     * send time; anything else is 'unknown' (a gamepad, a macro, a script, a synthetic event). Never the screen size
     * or the user agent. */
    const DEVICE_MS = 250, DEVICE_EVENTS: readonly string[] = Object.freeze(['keydown', 'pointerdown', 'pointermove', 'touchstart', 'touchmove']);
    let pressDev: TrophyInputDevice = 'unknown', pressAt = -1e15, moveDev: TrophyInputDevice = 'unknown', moveAt = -1e15, deviceOn = false;
    function onInputEvent(e: Event): void {
        if (!e || e.isTrusted !== true) return;
        const type = e.type, p = (e as PointerEvent).pointerType;
        const d: TrophyInputDevice = type === 'keydown' ? 'keyboard' : type === 'touchstart' || type === 'touchmove' ? 'touch' :
            p === 'touch' ? 'touch' : p === 'pen' ? 'pen' : p === 'mouse' ? 'mouse' : 'unknown';
        if (type === 'pointermove' || type === 'touchmove') { moveDev = d; moveAt = Date.now(); } else { pressDev = d; pressAt = Date.now(); }
    }
    function deviceListen(on: boolean): void {
        if (on === deviceOn || typeof W.addEventListener !== 'function') return;
        deviceOn = on;
        pressDev = moveDev = 'unknown'; pressAt = moveAt = -1e15;
        for (let i = 0; i < DEVICE_EVENTS.length; i++) {
            const n = DEVICE_EVENTS[i] as string;
            if (on) W.addEventListener(n, onInputEvent, { capture: true, passive: true });
            else W.removeEventListener(n, onInputEvent, { capture: true });
        }
    }
    /* the device of a split or eject going out now, or of an aim sent at wall time at */
    function deviceFor(action: 'split' | 'eject' | 'aim', at: number): TrophyInputDevice | undefined {
        if (!deviceOn) return undefined;
        return action === 'aim' ? (Math.abs(at - moveAt) <= DEVICE_MS ? moveDev : 'unknown') : (Date.now() - pressAt <= DEVICE_MS ? pressDev : 'unknown');
    }
    function inputX(action: 'split' | 'eject' | 'aim', t: number, conn: LmConnection, at = Date.now()): void {
        const x = conn._lmLastCursorX, y = conn._lmLastCursorY, device = deviceFor(action, at);
        pushX({ kind: 'x.input', t, action, unit: '', x: typeof x === 'number' ? x : NaN, y: typeof y === 'number' ? y : NaN, ...(device ? { device } : {}) });
    }
    /* a gameplay input of a playing multibox unit went out (unitSplitSent / unitEjectSent hooks and
     * sendPosition _lmPosAt; transformed to the main server frame while transformReady) */
    function unitInputX(action: 'split' | 'eject' | 'aim', t: number, u: Spect, at = Date.now()): void {
        let x = NaN, y = NaN;
        if (typeof u.transformReady !== 'function' || u.transformReady()) {
            const px = u._lmPosX, py = u._lmPosY;
            if (typeof px === 'number' && typeof py === 'number' && Number.isFinite(px) && Number.isFinite(py)) {
                if (typeof u.rawToMainX === 'function' && typeof u.rawToMainY === 'function') {
                    x = u.rawToMainX(px);
                    y = u.rawToMainY(py);
                } else {
                    x = px;
                    y = py;
                }
            }
        }
        const device = deviceFor(action, at);
        pushX({ kind: 'x.input', t, action, unit: unitKeyOf(u), x: typeof x === 'number' && Number.isFinite(x) ? x : NaN, y: typeof y === 'number' && Number.isFinite(y) ? y : NaN, ...(device ? { device } : {}) });
    }
    /* a multibox unit's lifecycle state: 1 alive, 2 dead, 3 connecting, 4 reconnecting, 0 unknown
     * (mb-players.js stateNames) */
    const UNIT_STATE: readonly number[] = [0, 3, 3, 3, 3, 2, 1, 4, 2, 2, 4, 0, 0, 0, 4];
    /* the families of the committed update (alive: its own cells and their mass after it; else the
     * update ended the life) */
    function famState(conn: LmConnection, fam: number, cells: number, mass: number, alive: boolean): void {
        /* observe.source revision 2 (contract 1.11.0): the server's map border in the raw frame of every position
         * (_lmRawX / _lmRawY): Agar.io's full map border, Expanding Land's growing one; null before the first.
         * A frozen snapshot per socket (map-bounds.ts), so a new one is a new object */
        const bd = fam & F_SOURCE ? (landDay ? (typeof conn._lmServerBorderNow === 'function' ? conn._lmServerBorderNow() : null) :
            typeof conn._lmFullBorderNow === 'function' ? conn._lmFullBorderNow() : null) : null;
        if (fam & F_SOURCE && (conn.protocolVersion !== srcProto || conn.clientVersion !== srcClient || conn.gameMode !== srcMode || bd !== srcBorder)) {
            srcProto = conn.protocolVersion; srcClient = conn.clientVersion; srcMode = conn.gameMode; srcBorder = bd;
            pushX({ kind: 'x.source', game: landDay ? 'expandingland' : 'agario', protocol: 'p' + srcProto + '.c' + srcClient, mode: srcMode, cellsMax: 16, features: FEATURES, border: bd ? [bd.minX, bd.minY, bd.maxX, bd.maxY] : null });
        }
        if (fam & F_PARTY) {
            const app = W.application, token = !!(app && app.partyToken);
            /* A fresh relay claim is context, not proof of a player's game-cell identity (Party-local: the claims of
             * the token's room only; a token without the own relay id claims nothing) */
            const noClaim = !!act?.partyLocal && !(token && app && app.playerID);
            /* a token without the own relay id claims nothing, and keeps no grace for later (DC-C03) */
            if (noClaim) graceSeen.clear();
            const claims = noClaim ? 0 : relayClaims(app);
            if (claims < 0) {
                /* #238 DC-C03: the roster cannot be read for this update: the family is incomplete (unknown, never solo) */
                partyClaims = -1;
                pushX({ kind: 'x.incomplete', packet, family: 'party', reason: 'unavailable' });
            } else if (token !== partyToken || claims !== partyClaims || conn.gameMode !== partyMode) {
                partyToken = token; partyClaims = claims; partyMode = conn.gameMode;
                pushX({ kind: 'x.party', mode: partyMode, token, relayClaims: claims });
            }
        }
        if (fam & F_DYING) {
            /* the local scenery cycle (utils/dyinglight.ts trophyCycle: a few fields, no scan); none: unavailable */
            let v: Readonly<{ active: boolean; generation: number; clockMs: number }> | null = null;
            try { const d = W.LMDyingLightDirector; v = d && d.trophyCycle ? d.trophyCycle() : null; } catch (e) { v = null; }
            if (v) pushX({ kind: 'x.dyinglight', packet, active: alive && v.active, generation: v.generation, clockMs: v.clockMs });
            else pushX({ kind: 'x.incomplete', packet, family: 'dyinglight', reason: 'unavailable' });
        }
        if (fam & F_STRATEGY) {
            /* the cached sample only (sampled on the 500 ms tick, never awaited here) */
            const sample = alive && !pageHidden && strategyProbe ? strategyProbe.read(txT) : null;
            if (sample) pushX({ kind: 'x.strategy.local', packet, sample });
            else pushX({ kind: 'x.incomplete', packet, family: 'strategy-local', reason: 'unavailable' });
        }
        const sps = (fam & (F_UNITS | F_INPUT)) ? W.spects || [] : null;
        if (sps && (fam & F_UNITS)) {
            const focus = +(W.multiboxPlayerEnabled as number) || 0;
            unitKeys.length = 0; unitData.length = 0;
            unitKeys.push('');
            unitData.push(alive ? 1 : 2, focus ? 0 : 1, cells, mass);
            let staleUnit = false;
            for (let i = 0; i < sps.length; i++) {
                const s = sps[i];
                if (!s || s.player !== true) continue;
                const st = s._lmUnitState;
                let state = st === undefined ? (s.active === true ? 1 : 0) : UNIT_STATE[st] || 0, n = 0, m = 0;
                if (state === 1) {
                    /* one rule for a playing unit (#223 B1, reconciling Day 12 r2 and Day 13): its own connection's world
                     * is fresh and applied (received at most GAP_MAX before this commit, applied after it was received
                     * and not after this commit; both stamps on performance.now()), its own-cell list is complete (1-16
                     * cells, as many as its own ids, each live, adopted by this unit on its current socket under one of
                     * those ids) and its mass is the sum of floor(r² / 100) of those committed radii, never the HUD's
                     * playerMass (refreshed by drawing). Anything else is unknown: state 0, no cells, no mass, and the
                     * family incomplete for this update. Bounded: at most 16 cells per playing unit, only while
                     * observe.units is requested; no world scan. */
                    const rx = s._lmWorldAt, applied = s._lmWorldApplyAt, ids = s._lmOwnIds;
                    const list = typeof s.getOwnPlayerCells === 'function' ? s.getOwnPlayerCells() : null;
                    let ok = s.active === true && !(s._lmBadRun > 0) && Number.isFinite(rx) && Number.isFinite(applied) && rx > 0 &&
                        applied >= rx && applied <= txT && txT - rx <= GAP_MAX && !!ids && !!list && list.length > 0 && list.length <= 16 && list.length === ids.size;
                    if (ok && list && ids) for (let j = 0; j < list.length; j++) {
                        const c = list[j];
                        const cm = c && !c.removed && c._lmOwner === s && c._lmGen === s.connectionGeneration && c.spectator === s.number && ids.has(c.id) ? massOf(c) : NaN;
                        if (!Number.isFinite(cm)) { ok = false; break; }
                        n++; m += cm;
                    }
                    if (!ok || m > 1e9) { staleUnit = true; state = 0; n = 0; m = 0; }
                }
                unitKeys.push(unitKeyOf(s));
                unitData.push(state, focus && s.number === focus ? 1 : 0, n, m);
            }
            pushX({ kind: 'x.units', packet, keys: unitKeys, data: unitData });
            if (staleUnit) pushX({ kind: 'x.incomplete', packet, family: 'units', reason: 'unavailable' });
        }
        if (sps && (fam & F_INPUT)) {
            const nowWall = Date.now();
            const at = conn._lmLastCursorAt;
            if (typeof at === 'number' && at > 0 && at !== aimAt) { aimAt = at; inputX('aim', txT - Math.max(0, nowWall - at), conn, at); }
            for (let i = 0; i < sps.length; i++) {
                const s = sps[i];
                if (!s || s.player !== true) continue;
                const sat = s._lmPosAt;
                if (typeof sat === 'number' && sat > 0 && sat !== unitAimAt.get(s)) {
                    unitAimAt.set(s, sat);
                    unitInputX('aim', txT - Math.max(0, nowWall - sat), s, sat);
                }
            }
        }
        if (alive && (fam & F_OWN)) {
            ownF.length = 0;
            const list = conn.playerCells || [];
            for (let i = 0; i < list.length; i++) {
                const c = list[i];
                if (!c || c.removed) continue;
                const r = +c.targetSize;
                ownF.push(incarnation(c), rawX(c), rawY(c), isFinite(r) && r >= 0 ? r : NaN, massOf(c));
            }
            pushX({ kind: 'x.own.cells', packet, cells: ownF });
        }
    }
    /* the API 3 status (sdk/spec/evidence.md "status"): the collector's own eligibility; between
     * lives 'idle' */
    function statusNow(partyLocal = false): LmTrophyStatus {
        const conn = W.legendmod;
        const why = conn ? ineligible(conn, partyLocal) : 'source', playing = !!(conn && ((conn.play && life) || (competitionDay && brRound && competitionMode(conn) === 'agario.battleroyale')));
        const mode = landDay ? (conn && officialLand(conn) && conn.gameMode === ':expandingland' ? LMTrophyAdapter.expandingLandMode : '') :
            conn && conn.serverType === 'agario' && !conn.isLegendWorld ? (competitionDay ? competitionMode(conn) :
            experimentalDay ? (conn.gameMode === ':experimental' ? LMTrophyAdapter.experimentalMode : '') :
            conn.gameMode === (partyLocal ? ':party' : ':ffa') ? (partyLocal ? LMTrophyAdapter.partyLocalMode : LMTrophyAdapter.mode) : '') : '';
        return { scope: scopeOf(), mode, eligible: !why && playing, reason: why || (playing ? '' : 'idle') };
    }
    /* ---- assistance.none ---- */
    function helpersActive(): boolean {
        const live = typeof defaultmapsettings !== 'undefined' && defaultmapsettings ? defaultmapsettings as LmSettingsByName : null;
        if (!live) return true;
        const minimap = live['showMiniMap'] !== HELPERS['showMiniMap'];
        for (let i = 0; i < HELPER_KEYS.length; i++) {
            const k = HELPER_KEYS[i] as string;
            if (live[k] !== HELPERS[k] && (minimap || !MINIMAP_DETAIL.test(k))) return true;
        }
        return false;
    }
    function runtimeAssisted(): boolean {
        const a = W.application, sps = W.spects;
        return (W.lmSpecMode !== undefined && W.lmSpecMode !== 'off') || !!W.fullSpectator || !!W.ingameSpectator || !!W.lockPosition ||
            !!(sps && sps.length) || !!(a && (a.macroFeedActive || a.macrobotFeedActive || a._lmPermFeedTok));
    }
    function assistBreak(): void { if (assistClean) { assistClean = false; viewDirty = true; } }
    /* the builder's probe (every world transaction of a day requiring assistance.none): a few flags */
    function assistance(): TrophyAssistanceView {
        if (assistClean && (runtimeAssisted() || pageHidden)) assistBreak();
        return { complete: assistComplete, unassistedSinceSpawn: assistComplete && assistClean };
    }
    function onSettingApplied(d: LmHookMap['settingApplied']): void {
        if (assistOn && assistClean && d && !d.same && Object.prototype.hasOwnProperty.call(HELPERS, d.key) && helpersActive()) assistBreak();
    }
    function stale(conn: LmConnection, l: Life): boolean {
        return (conn._connectSeq || 0) !== l.connSeq || (conn._lmLife || 0) !== l.engineLife ||
            (act?.partyLocal === true && l.partyKey !== String(W.application?.partyToken || ''));
    }
    /* The date and scope owner of a world update of the tracked life: the day ends at UTC midnight (a clock that went
     * back is no day at all), a logout or another account ends this scope's tracking. Called by the commit and, while
     * the demand plan requests nothing (every slot done, no transaction), by the update's begin (#238 DC-C02), so
     * midnight is never missed by a finished day still in the game. True: tracking of the day ended (the update's
     * staged evidence is dropped, nothing of it counts). */
    function dayGoes(conn: LmConnection): boolean {
        const a = act;
        if (!a) return true;
        const wall = Date.now();
        if (wall >= a.dayEnd || wall < lastWall - 2000) {
            staged.length = 0; stagedX.length = 0;
            if (wall < lastWall - 2000) gap('clock');
            endLife(wall >= a.dayEnd ? 'rollover' : 'reset');
            if (wall < lastWall - 2000) void deactivate('clock'); else rollover(conn);
            return true;
        }
        lastWall = wall;
        if (scopeOf() !== a.scope) { staged.length = 0; stagedX.length = 0; endLife('ineligible'); void deactivate('account'); return true; }
        return false;
    }
    function endLife(cause: LmLiveLifeEndV2['cause'], mass?: number): void {
        const l = life;
        if (competitionDay) {
            life = null; prevOwn.clear();
            // BR result can follow cell death, but connection/world resets still abort.
            if (cause !== 'death' || !brRound) breakCompetition();
            else if (act) act.status();
            return;
        }
        if (!l) return;
        push(Object.assign(hdr(performance.now(), 0), { kind: 'life.end' as const, cause, mass: mass === undefined ? l.mass : mass }));
        life = null;
        prevOwn.clear();
        if (act) act.status();
    }
    function gap(reasonOf: LmLiveGapV2['reason']): void {
        if (!life) return;
        /* #238 DC-C01: a stall is a late update over the same ordered socket, none lost: the helper audit ran through
         * it (each changed setting, the page's visibility, the 500 ms tick with the runtime flags) and is checked again
         * now; only a found helper, runtime assistance or a hidden page ends the unassisted life then. Whether the
         * stalled stretch was delivered whole is the SDK's settlement (combat.accounting), not this latch. Any other
         * gap (fault, overflow, invalid, clock) ends it at once. */
        if (assistClean && (reasonOf !== 'stall' || pageHidden || runtimeAssisted() || helpersActive())) assistBreak();
        if (strategyProbe) strategyProbe.reset();
        life.gaps++;
        life.lastT = 0;
        push(Object.assign(hdr(performance.now(), 0), { kind: 'gap' as const, reason: reasonOf }));
    }
    function startLife(conn: LmConnection, joined: boolean): void {
        if (!act) return;
        if (life) endLife('reset');
        const why = ineligible(conn);
        /* an Expanding Land player is told nothing about an Agar.io day (the collector loads there for Expanding Land days) */
        if (why) { if (landDay || !officialLand(conn)) tell(why); return; }
        const seq = conn._connectSeq || 0;
        if (seq !== lastConnSeq) { connGen++; lastConnSeq = seq; }
        life = { partyKey: act.partyLocal ? String(W.application?.partyToken || '') : '', id: ++lifeCount, conn: connGen, connSeq: seq, engineLife: conn._lmLife || 0, lastT: 0, cadence: 40, mass: 0, fed: false, gaps: 0, lastRank: 0, lastRankT: 0, lastListed: 0, rankGaps: 0 };
        clanOff = false;
        prevOwn.clear();
        if (assistOn) { assistComplete = !joined; assistClean = !joined && !pageHidden && !helpersActive() && !runtimeAssisted(); }
        if (joined) life.mass = own(conn, prevOwn).mass;
        lifeJoined = joined;
        if (competitionDay) { teamSpawn = !joined; teamInterrupted = false; teamLife = { main: life.id, id: life.id, since: performance.now() }; act.status(); }
        else push(Object.assign(hdr(performance.now(), 0), { kind: 'life.start' as const, joined }));
        /* an open Today view updates at the next tick even when the day sends no change */
        viewDirty = true;
    }

    /* ---- the collector (window._lmLive) ---- */
    const hooks: LmLiveHooks = {
        begin(conn) {
            if (conn !== W.legendmod) return;
            if (competitionDay) {
                const ready = competitionReady(conn);
                competitionTx = ready && competitionMode(conn) === 'agario.teams';
                teamCaptures.length = 0; teamBad = false;
                if (!ready && (teamPie || brRound || competitionTx)) breakCompetition();
                return;
            }
            const a = act;
            if (a && a.plan) {
                const p = a.plan();
                /* the subscription requests nothing (every slot of the day done): no transaction (the commit and the
                 * eats return at once); the day still ends at UTC midnight here (#238 DC-C02: dayGoes, as the commit) */
                if (p.generation && !p.families) { txConn = null; idled = true; if (life) dayGoes(conn); return; }
                if (p.generation !== planGen) { planGen = p.generation; srcProto = NaN; srcMode = ''; srcBorder = null; partyClaims = -1; graceSeen.clear(); }
                txFam = p.families;
            } else txFam = 0;
            staged.length = 0;
            stagedX.length = 0;
            explained.clear();
            if (txFam) { deltaF.length = 0; eatF.length = 0; deltaOver = false; eatOver = false; }
            txConn = conn;
            txPlay = !!conn.play;
            txBad = '';
            txT = performance.now();
            txDetail = !!(a && a.wants && a.wants());
        },
        eat(conn, eaterRaw, eater, victimRaw, victim) {
            if (competitionDay) {
                if (!competitionTx || conn !== W.legendmod) return;
                const ownIds = conn._playerCellIDSet;
                if ((ownIds && ownIds.has(eaterRaw)) || (eater && eater.isPlayerCell)) {
                    if (!victim) { teamBad = true; return; }
                    if (!playerCell(victim)) return;
                    if ((ownIds && ownIds.has(victimRaw)) || victim.isPlayerCell) return;
                    if (teamCaptures.length >= 256) teamBad = true;
                    else teamCaptures.push({ id: incarnation(victim), color: rgbKey(victim._lmServerColor), mass: massOf(victim) });
                }
                return;
            }
            if (txConn !== conn || !life || txBad) return;
            const set = conn._playerCellIDSet;
            /* an own cell eaten out of view: a loss of unknown mass (sequences needing it break) */
            if (!victim) { if (set && set.has(victimRaw)) txBad = 'invalid'; return; }
            if ((victim.spectator || 0) > 0) return; /* a spectator source's copy, not this world */
            if (txFam & (F_EATS | F_DELTAS)) famEat(set, eaterRaw, eater, victimRaw, victim);
            /* #251 DC-P04: STAGE_MAX bounds the records this update stages together; an eat that stages none (another
             * player's ordinary eat) never fails the update, and one that stages a record and its detail fits whole or
             * the update fails closed (overflow) */
            const eaterOwn = !!(set && set.has(eaterRaw)) || !!(eater && eater.isPlayerCell);
            const victimOwn = !!(set && set.has(victimRaw)) || !!victim.isPlayerCell;
            if (!eaterOwn && !victimOwn) {
                /* virus.remote: another player's cell ate a virus */
                if (txDetail && eater && victim.isVirus && !victim.isFood && !victim.isEjected && playerCell(eater)) {
                    if (staged.length + stagedX.length + 1 > STAGE_MAX) { txBad = 'overflow'; return; }
                    stageX(victim, 'virus', eater, 'player', massOf(victim));
                }
                return;
            }
            const role = !txDetail ? null : victimOwn ? 'own' as const : victim.isVirus ? 'virus' as const : victim.isFood || victim.isEjected ? null : 'player' as const;
            if (staged.length + stagedX.length + (role ? 2 : 1) > STAGE_MAX) { txBad = 'overflow'; return; }
            const mass = massOf(victim);
            if (!(mass >= 0)) { txBad = 'invalid'; return; }
            if (role) stageX(victim, role, eater, eaterOwn ? 'own' : !eater ? 'unknown' : playerCell(eater) ? 'player' : 'other', mass);
            const cId = life ? life.conn : connGen, lId = life ? life.id : 0, pk = packet + 1;
            if (victimOwn) explained.add(victimRaw);
            if (eaterOwn && victimOwn) staged.push({ t: txT, conn: cId, life: lId, epoch, packet: pk, kind: 'merge' as const, id: victimRaw, mass, eater: eaterRaw });
            else if (eaterOwn) {
                const target = victim.isFood ? 'food' as const : victim.isVirus ? 'virus' as const : victim.isEjected ? 'ejected' as const :
                    lmMbOwnUnitCell(victim, victimRaw) ? 'ownUnit' as const : 'cell' as const;
                staged.push({ t: txT, conn: cId, life: lId, epoch, packet: pk, kind: 'eat' as const, target, id: victimRaw, mass, eater: eaterRaw });
            } else {
                const unit = !!eater && (!!eater.isPlayerCellMulti || (W.spects || []).some(function (s) {
                    const c = s && s.player && conn.indexedCells[lmUnitCellId(eaterRaw, s.number)];
                    return !!(c && c.isPlayerCellMulti);
                }));
                const by = !eater ? 'unknown' as const : unit ? 'ownUnit' as const : eater.isVirus ? 'virus' as const : 'cell' as const;
                staged.push({ t: txT, conn: cId, life: lId, epoch, packet: pk, kind: 'loss' as const, by, id: victimRaw, mass });
            }
        },
        commit(conn) {
            if (competitionDay) { competitionWorld(conn); return; }
            if (conn !== W.legendmod || txConn !== conn) return;
            txConn = null;
            const l = life;
            if (!act || !l) { staged.length = 0; stagedX.length = 0; return; }
            const detail = txDetail;
            txDetail = false;
            if (dayGoes(conn)) return;
            if (stale(conn, l)) { staged.length = 0; endLife('reset'); return; }
            const why = ineligible(conn);
            if (why) { staged.length = 0; endLife('ineligible'); tell(why); return; }
            packet++;
            if (txBad) gap(txBad);
            else for (let i = 0; i < staged.length; i++) {
                const ev = staged[i];
                if (ev) {
                    if (ev.kind === 'eat' && ev.target === 'ownUnit') l.fed = true;
                    push(ev);
                }
            }
            if (!txBad && detail) for (let i = 0; i < stagedX.length; i++) { const x = stagedX[i]; if (x) pushX(x); }
            staged.length = 0;
            stagedX.length = 0;
            const fam = txFam;
            txFam = 0;
            if (fam && !txBad) {
                if (fam & F_EATS) pushX({ kind: 'x.eats', packet, eats: eatF, overflow: eatOver });
                if (fam & F_DELTAS) pushX({ kind: 'x.cell.deltas', packet, deltas: deltaF, overflow: deltaOver });
            }
            /* the update ended the life: its eats and losses are in, then the end */
            if (txPlay && !conn.play) { if (fam) famState(conn, fam, 0, 0, false); endLife('death', 0); return; }
            /* the first update observed after an idle plan: the own cells now are the start (no
             * additions, removals or interval across the idle time) */
            if (idled) { idled = false; own(conn, prevOwn); l.lastT = 0; }
            const now = txT, snap = own(conn, nextOwn);
            if (!snap.ok) { gap('invalid'); }
            let unexplained = false;
            const cId = l.conn, lId = l.id;
            const fastSameOne = prevOwn.size === 1 && nextOwn.size === 1;
            let sameOne = false;
            if (fastSameOne) {
                for (const id of prevOwn.keys()) { if (nextOwn.has(id)) sameOne = true; break; }
            }
            if (!sameOne) {
                for (const [id, m] of prevOwn) {
                    if (!nextOwn.has(id) && !explained.has(id)) { unexplained = true; push({ t: now, conn: cId, life: lId, epoch, packet, kind: 'own.removed' as const, id, mass: m }); }
                }
            }
            if (detail) worldX(conn, unexplained);
            if (fam) famState(conn, fam, snap.cells, snap.mass, true);
            if (fam & F_CLAN) clanX(l, snap.mass);
            if (!sameOne) {
                for (const [id, m] of nextOwn) {
                    if (!prevOwn.has(id)) push({ t: now, conn: cId, life: lId, epoch, packet, kind: 'own.added' as const, id, mass: m });
                }
            }
            const swap = prevOwn; prevOwn = nextOwn; nextOwn = swap;
            let dt = 0;
            if (l.lastT) {
                const delta = now - l.lastT;
                if (delta >= 0 && delta <= Math.min(GAP_MAX, Math.max(GAP_MIN, 6 * l.cadence))) {
                    dt = delta;
                    l.cadence += (delta - l.cadence) * 0.1;
                } else gap('stall');
            }
            l.lastT = now;
            l.mass = snap.mass;
            push({ t: now, conn: cId, life: lId, epoch, packet, kind: 'world' as const, mass: snap.mass, cells: snap.cells, dt, fed: l.fed });
        },
        /* cell-deltas: the world update reports its records and removals only while this is true
         * (read once per loop) */
        deltas() {
            return txConn !== null && !!life && !txBad && (txFam & F_DELTAS) !== 0;
        },
        /* one cell record applied (isNew: a new cell object, a pellet from the pool included: a new incarnation) */
        rec(conn, id, cell, isNew) {
            if (txConn !== conn || !life || txBad || !(txFam & F_DELTAS)) return;
            let inc: number | undefined;
            if (isNew) { inc = ++incarnationNext; incarnations.set(cell, inc); }
            const set = conn._playerCellIDSet;
            deltaPush(cell, isNew ? 1 : 2, set && set.has(id) ? 1 : 0, inc);
        },
        /* one cell the server removed from this view without an eat, before its removal */
        gone(conn, id, cell) {
            if (txConn !== conn || !life || txBad || !(txFam & F_DELTAS) || (cell.spectator || 0) > 0) return;
            const set = conn._playerCellIDSet;
            deltaPush(cell, 3, set && set.has(id) ? 1 : 0);
        },
        fault(conn) {
            if (conn !== W.legendmod) return;
            if (competitionDay) { breakCompetition(); return; }
            staged.length = 0;
            stagedX.length = 0;
            txFam = 0;
            txConn = null;
            gap('fault');
            if (life && !conn.play) endLife('death', 0);
        },
        board(conn) {
            if (competitionDay) return;
            const l = life;
            if (conn !== W.legendmod || !act || !l || !conn.play || stale(conn, l) || ineligible(conn)) return;
            const listed = conn.leaderboard ? conn.leaderboard.length : 0, rank = conn.playerPosition > 0 ? Math.floor(conn.playerPosition) : 0;
            const now = performance.now();
            if (!listed || rank > listed) {
                /* #238 DC-R08: a committed board with no rows, or one whose own row is past its rows, proves no rank (never
                 * outside): the last listed rank and the time between boards end here (rank 0 of listed 0: the adapter's
                 * board.unknown of SDK 1.13.0 ends the last board), once per change; world and combat evidence are not touched */
                if (l.lastRankT) { l.lastRank = 0; l.lastRankT = 0; l.lastListed = 0; push(Object.assign(hdr(now, 0), { kind: 'rank' as const, rank: 0, listed: 0 })); }
                return;
            }
            push(Object.assign(hdr(now, 0), { kind: 'rank' as const, rank, listed }));
            /* credited only between two listed observations of this life, no gap between them, the
             * world fresh at both ends */
            if (rank && l.lastRank && l.rankGaps === l.gaps && now - l.lastRankT <= RANK_GAP && l.lastT && now - l.lastT <= GAP_MAX) {
                push(Object.assign(hdr(now, 0), { kind: 'rank.time' as const, ms: now - l.lastRankT, worst: Math.max(rank, l.lastRank) }));
            }
            l.lastRank = rank;
            l.lastRankT = now;
            l.lastListed = listed;
            l.rankGaps = l.gaps;
            act.board();
        }
    };
    /* what the parser calls: a collector error never reaches it (the update's evidence is dropped
     * and continuity breaks instead); fixed-arity guards avoid ...args array allocation per cell */
    function guardFail(): void {
        if (competitionDay) { try { breakCompetition(); } catch (e) { } return; }
        staged.length = 0;
        stagedX.length = 0;
        txFam = 0;
        txBad = 'invalid';
        try { gap('invalid'); } catch (e2) { }
    }
    function guard1<A>(fn: (a: A) => void): (a: A) => void {
        return function (a: A) { try { fn(a); } catch (e) { guardFail(); } };
    }
    function guard3<A, B, C>(fn: (a: A, b: B, c: C) => void): (a: A, b: B, c: C) => void {
        return function (a: A, b: B, c: C) { try { fn(a, b, c); } catch (e) { guardFail(); } };
    }
    function guard4<A, B, C, D>(fn: (a: A, b: B, c: C, d: D) => void): (a: A, b: B, c: C, d: D) => void {
        return function (a: A, b: B, c: C, d: D) { try { fn(a, b, c, d); } catch (e) { guardFail(); } };
    }
    function guard5<A, B, C, D, E>(fn: (a: A, b: B, c: C, d: D, e: E) => void): (a: A, b: B, c: C, d: D, e: E) => void {
        return function (a: A, b: B, c: C, d: D, e: E) { try { fn(a, b, c, d, e); } catch (err) { guardFail(); } };
    }
    const safeHooks: LmLiveHooks = Object.freeze({
        begin: guard1(hooks.begin), eat: guard5(hooks.eat), commit: guard1(hooks.commit), fault: guard1(hooks.fault), board: guard1(hooks.board),
        competitionPie: guard3(committedPie), competitionBR: guard3(competitionBR),
        deltas() { try { return hooks.deltas(); } catch (e) { return false; } }, rec: guard4(hooks.rec), gone: guard3(hooks.gone)
    });
    /* lifecycle hooks of the engine while a day is tracked */
    function onConnection(d: { readonly conn: LmConnection }): void { if (d.conn === W.legendmod) endLife('disconnect'); }
    function onReset(d: { readonly conn: LmConnection }): void { if (d.conn === W.legendmod && txConn !== d.conn) { epoch++; endLife('reset'); } }
    function onOwnCleared(d: { readonly conn: LmConnection }): void { if (competitionDay && brRound && d.conn === W.legendmod) return; onReset(d); }
    function onReplayReset(): void { epoch++; endLife('reset'); }
    /* a death inside an open update is ended by its commit (after its losses) */
    function onLifeEnded(d: { readonly conn: LmConnection }): void { if (d.conn === W.legendmod && txConn !== d.conn) endLife('death', 0); }
    /* the same account logging in again (a reconnect) keeps its identity and tracking */
    function onAccount(): void { if (act && scopeOf() !== act.scope) { endLife('ineligible'); void deactivate('account'); } }
    function onAutoPlay(d: { readonly on: boolean }): void { if (d.on && (life || brRound)) { endLife('ineligible'); tell('assisted'); } }
    function onHide(): void {
        pageHidden = document.visibilityState === 'hidden';
        if (!pageHidden) return;
        assistBreak();
        if (strategyProbe) strategyProbe.reset();
        if (act) act.save();
    }
    /* a split request of the main connection went out (an intent: the adapter matches it with the
     * new own cells of the next updates, split.confirmed); one bounded push, never on the input's way */
    function onSplit(d: { readonly conn: LmConnection }): void {
        const a = act;
        if (d.conn !== W.legendmod || !a || !life) return;
        const t = performance.now();
        if (a.wants && a.wants()) pushX({ kind: 'x.split', t });
        if (planOf(a) & F_INPUT) inputX('split', t, d.conn);
    }
    /* an eject request of the main connection went out (the input family only) */
    function onEject(d: { readonly conn: LmConnection }): void {
        const a = act;
        if (d.conn !== W.legendmod || !a || !life || !(planOf(a) & F_INPUT)) return;
        inputX('eject', performance.now(), d.conn);
    }
    /* a split or eject request of a playing multibox unit went out (input family only) */
    function onUnitSplit(d: { readonly unit: Spect }): void {
        const a = act, u = d && d.unit;
        if (!u || u.player !== true || !a || !life || !(planOf(a) & F_INPUT)) return;
        unitInputX('split', performance.now(), u);
    }
    function onUnitEject(d: { readonly unit: Spect }): void {
        const a = act, u = d && d.unit;
        if (!u || u.player !== true || !a || !life || !(planOf(a) & F_INPUT)) return;
        unitInputX('eject', performance.now(), u);
    }
    function hook<K extends LmHookName>(h: LmHooks, on: boolean, name: K, fn: (data: LmHookMap[K]) => void): void {
        if (on) h.on(name, fn);
        else h.off(name, fn);
    }
    function listen(on: boolean): void {
        const h = W._lmHooks;
        if (h) {
            hook(h, on, 'connectStarted', onConnection);
            hook(h, on, 'connectionClosed', onConnection);
            hook(h, on, 'worldFlush', onReset);
            hook(h, on, 'ownCellsCleared', onOwnCleared);
            hook(h, on, 'replayWorldReset', onReplayReset);
            hook(h, on, 'lifeEnded', onLifeEnded);
            hook(h, on, 'accountChanged', onAccount);
            hook(h, on, 'autoPlayChange', onAutoPlay);
            hook(h, on, 'splitSent', onSplit);
            hook(h, on, 'ejectSent', onEject);
            hook(h, on, 'unitSplitSent', onUnitSplit);
            hook(h, on, 'unitEjectSent', onUnitEject);
            if (assistOn) hook(h, on, 'settingApplied', onSettingApplied);
        }
        if (on) document.addEventListener('visibilitychange', onHide);
        else document.removeEventListener('visibilitychange', onHide);
    }

    /* ---- activation ---- */
    /* the UTC date of the once-per-day check, before anything is loaded (the SDK core's utcDay is
     * the calendar once it is loaded) */
    function utcDate(wall: number): string { return new Date(wall).toISOString().slice(5, 10); }
    function load(id: string, path: string): Promise<void> {
        const L = W._lmLoader;
        if (!L || !L.load) return Promise.reject(new Error('Loader missing'));
        return L.load(id, BASE + path + '?v=' + String(W.OgVer || ''));
    }
    /* the SDK core and browser services, and for tracking the adapter (each loaded once by the loader) */
    async function loadSdk(adapter: boolean): Promise<void> {
        await load('trophyCore', SDK_CORE);
        await load('trophyBrowser', SDK_BROWSER);
        if (adapter) await load('trophyAdapter', SDK_ADAPTER);
        if (typeof DailyTrophies === 'undefined' || typeof DailyTrophiesBrowser === 'undefined' || (adapter && typeof LMTrophyAdapter === 'undefined')) throw new Error('Trophy SDK missing');
    }
    /* collector on: the engine calls window._lmLive, the lifecycle hooks are on, the 500 ms tick runs */
    function track(a: Active, conn: LmConnection): void {
        act = a;
        reason = '';
        lastWall = Date.now();
        W._lmLive = safeHooks;
        pageHidden = document.visibilityState === 'hidden';
        listen(true);
        tickTimer = window.setInterval(tick, 500);
        if (conn.play && conn === W.legendmod) startLife(conn, true);
        a.status();
    }
    /* API 3: the SDK negotiates, leases, loads the day package (days/MM-DD/rN/day.js), keeps the
     * ledger and evaluates; the adapter translates the collector's records. A day needing what the
     * adapter does not offer is never loaded (unsupported). */
    async function activateGrouped(conn: LmConnection, g: number, now: number, scope: string, meta: LmChallengeDayV1): Promise<void> {
        await loadSdk(true);
        const B = DailyTrophiesBrowser, A = LMTrophyAdapter, today = DailyTrophies.utcDay(now);
        session = session || B.sessionId();
        familyBits();
        if (g !== gen || scopeOf() !== scope) return;
        const partyLocal = meta.capabilities.indexOf('source.agario.party-local') >= 0;
        const descriptor = partyLocal ? A.partyLocalDescriptor : A.descriptor;
        const needs = meta.capabilities.map(id => ({ id, minimumRevision: 1 }));
        competitionDay = meta.capabilities.includes('observe.mode-competition');
        experimentalDay = !competitionDay && !partyLocal && meta.capabilities.includes('source.agario.experimental');
        landDay = !competitionDay && !partyLocal && !experimentalDay && meta.capabilities.includes('source.expandingland.live');
        const modes = competitionDay ? ['agario.teams', 'agario.battleroyale'] : [partyLocal ? A.partyLocalMode : experimentalDay ? A.experimentalMode : landDay ? A.expandingLandMode : A.mode];
        if (!modes.every(mode => DailyTrophies.negotiate(needs, descriptor, mode).ok)) { closedDay = today.date; reason = 'unsupported'; tell('unsupported'); return; }
        if (g !== gen || scopeOf() !== scope) return;
        const dir = 'LMexpress/challenges/days/' + meta.date + '/r' + meta.revision + '/';
        /* observe.clan-ffa: the participants source; a missing script leaves the family unavailable */
        let clanSrc: LmClanFfaSource | null = null;
        if (meta.capabilities.indexOf('observe.clan-ffa') >= 0) {
            try { await load('trophyClanFfa', CLAN_FFA); } catch (e) { /* unavailable: no clan progress, nothing else changes */ }
            if (g !== gen || scopeOf() !== scope) return;
            if (typeof LMClanFfa !== 'undefined') clanSrc = LMClanFfa.create(clanEnv());
        }
        /* observe.strategy-local: the sampler; a missing script leaves the family unavailable */
        if (meta.capabilities.indexOf('observe.strategy-local') >= 0) {
            try { await load('trophyStrategySource', STRATEGY_SOURCE); } catch (e) { /* unavailable */ }
            if (g !== gen || scopeOf() !== scope) return;
            strategyProbe = typeof LMStrategySource !== 'undefined' ? LMStrategySource.fromWindow(W) : null;
        }
        /* assistance.none: the collector's helper audit is the adapter's probe */
        assistOn = meta.capabilities.indexOf('assistance.none') >= 0;
        deviceListen(meta.capabilities.indexOf('observe.input') >= 0);
        assistComplete = false; assistClean = false;
        let attachment: TrophyAttachment | null = null;
        /* #251 DC-P01, DC-P02: the day package's download failed (not a package that did not register), and when a
         * retryable activation failure was first seen (0: none) */
        let fetchFailed = false, failedAt = 0;
        const retryable = (d: Readonly<TrophyDiagnosticSnapshot>): boolean => !d.view &&
            ((d.state === 'faulted' && d.reason === 'load' && fetchFailed) || (d.state === 'storage' && (d.reason === 'read' || d.reason === 'lease')));
        /* #251 DC-P03: the state that holds this attachment while no day runs in it ('' while one runs or nothing holds it) */
        const heldOf = (d: Readonly<TrophyDiagnosticSnapshot>): string => d.view || d.state === 'tracking' || d.state === 'attaching' || d.state === 'idle' ? '' : d.state;
        /* #251 DC-251-R01: an open Daily Challenges window reads Today again when that state starts or ends (no day runs, so
         * its in-place update sees no change); once per change, off the SDK's stack, as after a commit */
        let heldShown = '';
        const handle = A.createLegendModAdapter({ session, mono: B.mono, status: () => statusNow(partyLocal), partyLocal, ...(assistOn ? { assistance } : {}) });
        const stagedRun = stageDay !== null && stageDay.date === meta.date && stageDay.revision === meta.revision;
        const platform = B.platform({
            session,
            ...(stagedRun ? { database: STAGE_DB } : {}),
            categoryDate: date => date === today.date ? meta.date : date,
            resolveDay: date => date === meta.date ? DailyTrophies.loadDay(meta.date, meta.revision, () => load('trophyDay:' + meta.date + '/r' + meta.revision, dir + 'day.js')
                .catch(function (e: unknown) { fetchFailed = true; throw e; })) : Promise.resolve(null),
            onAward: stagedRun ? function () { viewDirty = true; } : awarded,
            onChange() {
                viewDirty = true;
                const d = attachment ? attachment.diagnostics() : null;
                if (d && !failedAt && retryable(d)) failedAt = Date.now();
                const h = d && g === gen ? heldOf(d) : '';
                if (h !== heldShown) { heldShown = h; refreshSoon(); }
                if (d && (d.state === 'otherTab' || d.state === 'storage')) tell(d.state);
                /* another writer changed today's record (a tab without Web Locks): tracking stopped and
                 * nothing was overwritten (sdk/spec/persistence.md); the player is told as for a lease */
                else if (d && d.state === 'conflict') tell('otherTab');
                else if (d && (d.state === 'unavailable' || d.state === 'incompatible')) tell('unsupported');
                /* another tab tracks this scope today (it holds the lease, or wrote a newer record):
                 * nothing of this page can count, so the collector is uninstalled and the attachment
                 * detached, as an API 2 day never starts here; the next spawn activates again and takes
                 * over once that tab has closed or crashed (the browser then releases its lease) */
                if (d && (d.state === 'otherTab' || d.state === 'conflict')) idle(g);
            }
        });
        const at = await DailyTrophies.create(platform).attach(handle.adapter);
        attachment = at;
        /* #251 DC-251-R05: a stale attachment's activation may already hold the scope's lease: its detach is a retirement too */
        if (g !== gen || scopeOf() !== scope) { void retire(() => at.detach(), { scope, year: today.year, date: today.date }); return; }
        if (clanSrc) { clanSrc.start(today.date); clan = clanSrc; W._lmClanFfa = clanSrc; }
        track({
            partyLocal, scope, year: today.year, date: today.date, dayEnd: today.end, push: handle.record, board: handle.flush, status: handle.statusChanged,
            detail: handle.detail, wants: handle.wants, plan: handle.plan, competition: handle.competition, competitionGap: handle.competitionGap, wantsCompetition: handle.wantsCompetition,
            view() {
                const d = at.diagnostics(), v = d.view;
                /* no day running (another tab's: the collector is uninstalled at once, idle) */
                if (!v) return null;
                /* #224: an API 3 day stops as a whole (faulted, storage, conflict, another tab...): every slot not completed
                 * then names that state, so no view offers it as the next attainable trial */
                const off = d.state === 'tracking' || d.state === 'attaching' || d.state === 'idle' ? '' : d.state;
                return { date: v.date, status: d.state, slots: v.slots.map(s => ({ slot: s.slot, completed: s.completed, disabled: s.completed ? '' : off, progress: s.progress })) };
            },
            held: () => heldOf(at.diagnostics()),
            retryAt() {
                const d = at.diagnostics();
                if (!retryable(d)) return 0;
                if (!failedAt) failedAt = Date.now();
                return failedAt + RETRY_MS;
            },
            save() { /* the SDK saves on its own (at most every 5 s and at every boundary) */ },
            stop: () => at.detach()
        }, conn);
    }
    async function activate(conn: LmConnection, g: number, now: number, scope: string): Promise<void> {
        /* #251 DC-251-R02: one attachment at a time: a spawn while the old one still stops waits for its lease release
         * (bounded by RETIRE_MS); a stop, account or stage change meanwhile ends this activation (deactivate counted another
         * generation and cleared checking) */
        const old = retiring;
        if (old) {
            let wait: ReturnType<typeof setTimeout> | null = null, released = false;
            await Promise.race([old.then(function () { released = true; }), new Promise<void>(function (resolve) { wait = setTimeout(resolve, RETIRE_MS); })]);
            if (wait !== null) clearTimeout(wait);
            if (g !== gen) return;
            /* #251 DC-251-R05: still not released after RETIRE_MS (its ledger open, read or lease request has not settled):
             * this page's own lease is no other tab. Fail closed (storage: nothing counts, the game goes on) and activate
             * again once it is released, only while nothing else happened meanwhile (generation-checked, a joined life) */
            if (!released) {
                checking = false;
                /* #251 DC-251-R06: a state of this page alone (no attachment, no collector): an open Daily Challenges window
                 * reads Today again (every unfinished trial held, the reason named), and again when the retirement settled
                 * and the reason it replaced is back (a later timeout keeps the first one's) */
                if (!retireHeld) retireBefore = reason;
                const mark = retireHeld = ++retireMarks;
                reason = 'storage';
                tell('storage');
                refreshSoon();
                void old.then(function () {
                    if (retireHeld === mark) {
                        retireHeld = 0;
                        if (!act && reason === 'storage') { reason = retireBefore; refreshSoon(); }
                    }
                    if (g !== gen || act || checking || conn !== W.legendmod || !conn.play) return;
                    const at = Date.now();
                    if (closedDay === utcDate(at) || at < retryAt) return;
                    checking = true;
                    void activate(conn, ++gen, at, scopeOf());
                });
                return;
            }
        }
        competitionDay = false; experimentalDay = false; landDay = false;
        const before = reason;
        const controller = new AbortController();
        const timer = setTimeout(function () { controller.abort(); }, 15000);
        const date = utcDate(now);
        try {
            await load('challengeSdk', 'LMexpress/challenges/core/sdk.js');
            if (typeof LMChallengeSDK === 'undefined') throw new Error('SDK missing');
            const sd = stageDay, transport = LMChallengeSDK.metadataTransport(BASE);
            /* staging: a calendar of the staged package alone, in place of manifest.json (never fetched for it) */
            const meta = sd ? await LMChallengeSDK.readDay({
                readJson: (path, signal) => /(^|\/)manifest\.json$/.test(path) ? Promise.resolve({ schemaVersion: 1, days: [{ date: sd.date, revision: sd.revision }] }) : transport.readJson(path, signal),
                loadScript: (id, path) => transport.loadScript(id, path)
            }, sd.date, controller.signal) : await LMChallengeSDK.readDay(transport, date, controller.signal);
            /* a staged package is no published day: it is never kept for the Profile */
            if (meta && !sd) remember(date, meta);
            if (g !== gen) return;
            if (sd && (!meta || meta.apiVersion !== 3)) { closedDay = date; reason = 'unsupported'; return; }
            if (meta && meta.apiVersion === 3) { await activateGrouped(conn, g, now, scope, meta); return; }
            if (!meta || meta.apiVersion !== 2) { closedDay = date; reason = 'unpublished'; return; }
            await loadSdk(true);
            const today = DailyTrophies.utcDay(now), B = DailyTrophiesBrowser;
            session = session || B.sessionId();
            await load('liveTrophies', 'LMexpress/challenges/core/live.js');
            if (typeof LMLiveTrophies === 'undefined') throw new Error('Runtime missing');
            if (!DailyTrophies.negotiate(meta.capabilities.map(id => ({ id, minimumRevision: 1 })), LMTrophyAdapter.v2Descriptor, LMTrophyAdapter.mode).ok) { closedDay = date; reason = 'unsupported'; tell('unsupported'); return; }
            const dir = 'LMexpress/challenges/days/' + meta.date + '/r' + meta.revision + '/';
            const day = await LMLiveTrophies.load(meta.date, meta.revision, () => load('liveDay:' + meta.date + '/r' + meta.revision, dir + 'live.js'));
            if (day.requiredCapabilities.join() !== meta.capabilities.slice().sort().join()) throw new Error('Capabilities differ from the description');
            if (g !== gen) return;
            const release = await B.lease(scope);
            if (!release) { reason = 'otherTab'; tell('otherTab'); return; }
            let store: LmLiveStore;
            try { store = await B.indexedDbStore(); } catch (e) { release(); reason = 'storage'; tell('storage'); return; }
            if (g !== gen || scopeOf() !== scope) { release(); return; }
            const tracker = LMLiveTrophies.tracker({
                day, scope, year: today.year, date: today.date, session, store,
                schedule: B.schedule, mono: B.mono, wall: B.wall,
                onAward: awarded,
                onChange() { viewDirty = true; }
            });
            track({
                scope, year: today.year, date: today.date, dayEnd: today.end,
                push: ev => tracker.push(ev), board() { }, status() { }, view: () => tracker.view(), save() { void tracker.save(); },
                async stop() { try { await tracker.stop(); } finally { release(); } }
            }, conn);
        } catch (e) {
            if (g === gen) { reason = 'loadFailed'; retryAt = Date.now() + RETRY_MS; }
        } finally {
            clearTimeout(timer);
            if (g === gen) { checking = false; cloudReleased(); if (reason !== before) hostChanged(); }
        }
    }
    /* #251 DC-251-R11: this activation ended with a reason of this page alone (no day runs: a failed load, an unpublished
     * or unsupported day, another tab, storage; or tracking began): an open Today window compares it and reads Today again
     * (history-badges.ts _lmDailyProgress, which does nothing while the window is closed: no read then). Off the caller's stack */
    function hostChanged(): void {
        void Promise.resolve().then(function () {
            try { if (typeof W._lmDailyProgress === 'function') W._lmDailyProgress(); } catch (e) { /* a view never reaches the game */ }
        });
    }
    /* API 3, another tab tracks: off the SDK's callback stack, and only while activation g is still
     * the tracked one, the collector is uninstalled and the attachment detached (deactivate); the
     * next spawn tries again */
    function idle(g: number): void {
        void Promise.resolve().then(function () { if (g === gen && act) return deactivate('otherTab'); return undefined; });
    }
    /* #251 DC-251-R02: the old attachment's stop (its final save and its lease release) while it runs: an activation waits
     * for it, bounded by RETIRE_MS (DC-251-R05: then this page still holds the lease itself: storage, and the activation
     * follows its release) */
    let retiring: Promise<void> | null = null;
    const RETIRE_MS = 10000;
    /* #251 DC-251-R06: the mark of the latest activation that ran out of RETIRE_MS (0: none holds the page now) and the
     * page's reason before the first of them */
    let retireHeld = 0, retireMarks = 0, retireBefore = '';
    /* #251 DC-251-R08: the scope and UTC day of each attachment still stopping (its final write and lease release are
     * pending): a cloud sync adds no award of such a day until that stop settled (cloudAdd, cloudReleased) */
    const retiringDays: { readonly scope: string; readonly year: number; readonly date: string }[] = [];
    /* #251 DC-251-R05: an attachment's stop joins the retirement: an activation waits for every stop still running (an
     * earlier one that outlived RETIRE_MS included), and retiring clears once all of them settled (DC-251-R08: then the
     * awards a sync held back are added). Returns this stop alone (the bounded waits of rollover and activate use it) */
    function retire(stop: () => Promise<void>, day: { readonly scope: string; readonly year: number; readonly date: string }): Promise<void> {
        const prev = retiring;
        retiringDays.push(day);
        const stopped = Promise.resolve().then(stop).then(() => undefined, () => undefined).then(function () {
            const i = retiringDays.indexOf(day);
            if (i >= 0) retiringDays.splice(i, 1);
            /* #251 DC-251-R09: this day's final write is done: its held awards are added now, whatever else still runs */
            cloudReleased();
        });
        const all = prev ? Promise.all([prev, stopped]).then(() => undefined) : stopped;
        retiring = all;
        void all.then(function () { if (retiring === all) { retiring = null; cloudReleased(); } });
        return stopped;
    }
    /* #251 DC-251-R07: settles once no attachment of this page is stopping any more (every final write done, every lease
     * released), however many stops joined meanwhile: what an awaited LMLiveGame.stop() promises. Never on the game's path */
    async function retired(): Promise<void> {
        while (retiring) await retiring;
    }
    async function deactivate(why: string): Promise<void> {
        const a = act;
        gen++;
        checking = false;
        /* (cloudReleased waits for a retirement still running: a second stop is no release) */
        if (!a) { cloudReleased(); return; }
        endLife('stop');
        act = null;
        competitionDay = false; experimentalDay = false; landDay = false; teamPie = null; brRound = null; teamCaptures.length = 0; competitionTx = false; teamLife = null;
        if (W._lmLive === safeHooks) W._lmLive = undefined;
        txConn = null;
        staged.length = 0;
        txFam = 0; idled = false; planGen = -1;
        listen(false);
        assistOn = false; assistComplete = false; assistClean = false;
        deviceListen(false);
        if (strategyProbe) { strategyProbe.reset(); strategyProbe = null; }
        if (clan) { if (W._lmClanFfa === clan) W._lmClanFfa = undefined; clan.stop(); clan = null; }
        if (tickTimer) { clearInterval(tickTimer); tickTimer = 0; }
        reason = why;
        await retire(() => a.stop(), { scope: a.scope, year: a.year, date: a.date });
        /* detached, its lease released: the awards of its day from another device (a timer only) */
        cloudReleased();
    }
    /* UTC midnight during a live game (#223 B1): today's tracking ends (its last update is not counted), then the
     * next UTC day's category starts in the same game, without waiting for a respawn. Its first life is a joined
     * one (track(): startLife(conn, true)), so nothing before midnight counts for the new day and nothing is
     * carried over. One activation at a time, after the old attachment stopped (its lease is released first). */
    function rollover(conn: LmConnection, why = 'rollover'): void {
        const stopped = deactivate(why);
        /* #251 DC-251-R02: the generation this retirement made (deactivate counts it before its first await): a stop(), an
         * account or stage change, or another rollover meanwhile counts another one, and this continuation then does nothing */
        const g0 = gen;
        void stopped.then(function () {
            if (g0 !== gen || act || checking || conn !== W.legendmod || !conn.play) return;
            const now = Date.now(), date = utcDate(now);
            if (closedDay === date || now < retryAt) return;
            closedDay = '';
            checking = true;
            void activate(conn, ++gen, now, scopeOf());
        });
    }
    function spawn(conn: LmConnection): void {
        if (conn !== W.legendmod) return;
        /* a timer only (cloudSync below): a login or account switch gets the other devices' awards */
        cloudOpen();
        const now = Date.now(), date = utcDate(now), scope = scopeOf();
        if (act) {
            const today = DailyTrophies.utcDay(now);
            if (act.date === today.date && act.year === today.year && act.scope === scope) {
                /* #251 DC-P01, DC-P02: a retryable activation failure of the SDK (no day runs in it) is tried again through
                 * the same loader once its backoff passed, as a new attachment (the old one detached first, one at a time) */
                const again = act.retryAt ? act.retryAt() : 0;
                if (again && now >= again && !checking) { rollover(conn, 'retry'); return; }
                startLife(conn, false); return;
            }
            void deactivate(act.scope !== scope ? 'account' : 'rollover');
        }
        /* at most one activation at a time, one per UTC day once settled, a failed one again after 5 min */
        if (checking || closedDay === date || now < retryAt) return;
        closedDay = '';
        checking = true;
        void activate(conn, ++gen, now, scope);
    }

    /* ---- display ---- */
    function text(key: string, vars?: unknown): string {
        try { return typeof lmT === 'function' ? lmT(key, vars) : key; } catch (e) { return key; }
    }
    function esc(s: string): string {
        const e = W.LM && W.LM.utils && W.LM.utils.escapeHtml;
        return e ? e(s) : s.replace(/[&<>"'`]/g, c => '&#' + c.charCodeAt(0) + ';');
    }
    /* once per page and reason, and only while a day is published (the player learns why today's
     * trophies are not counted here) */
    function tell(why: string): void {
        if (!act && why !== 'unsupported' && why !== 'otherTab' && why !== 'storage') return;
        if (!notices && typeof DailyTrophiesBrowser !== 'undefined') {
            notices = DailyTrophiesBrowser.notices(function (r) {
                reason = r;
                if (typeof toastr !== 'undefined') toastr.info(esc(text('modules.live.not.' + r)));
            });
        }
        if (notices) notices.tell(why);
    }
    /* ---- Daily Challenges (#223 B6): the unlock notice and the profile entry's data ----
     * The notice: the SDK calls awarded (onAward) for each award only after the write that holds it
     * committed (trophy-core.ts and live.ts save: a failed or conflicting write calls nothing). The
     * awards of one commit arrive in one synchronous loop and are announced together in one toast on
     * the next microtask (coalesced). An id announced once on this page is never announced again (a
     * repeated callback), an award of another scope (the account changed meanwhile) or one made more
     * than 2 minutes away from now (a replay of stored awards) is kept in the ledger silently. Other
     * tabs, reopening, reconnecting and the profile only read the ledger: they never call awarded.
     * The toast is a toastr success of the Notification centre's 'achievements' category
     * (lmCategory): the player's mute of that category, the Notification centre and Streamer Mode
     * apply as to every toast; no sound; no motion with prefers-reduced-motion. */
    const ANNOUNCED_MAX = 64, FRESH_MS = 120000;
    const TIERS = ['#cd7f32', '#c0c8d0', '#ffd700', '#4fc3f7', '#ff6f91'];
    const announced: string[] = [];
    let queued: LmLiveAward[] = [];
    /* the ledger's epoch on this page: every committed award moves it, so a summary read that started
     * before an award (its totals are older) is never shown as current (review of #224, P2) */
    let ledgerEpoch = 0, refreshQueued = false;
    function awarded(a: LmLiveAward): void {
        viewDirty = true;
        /* the cached profile totals are older than this award */
        ledgerEpoch++;
        summaries.clear();
        /* the views refresh after every commit, whether or not a notice is shown (a muted category, no
         * toastr, an award of another scope): once per synchronous batch of awards, off the SDK's stack */
        refreshSoon();
        /* the copy on the player's devices (cloudSync below): written a little after the last award */
        cloudSoon(CLOUD_AWARD_MS);
        if (!a || typeof a.id !== 'string' || announced.indexOf(a.id) >= 0 || queued.some(q => q.id === a.id)) return;
        queued.push(a);
        if (queued.length === 1) void Promise.resolve().then(announce);
    }
    /* after a commit: the profile entry this page mounted (still in the page) and an open Daily Challenges window
     * (history-badges.js _lmDailyRefresh) read the ledger again; each read keeps its own generation and scope checks */
    /* one read of the views, off the caller's stack, however many changes ask for it before it runs */
    function refreshSoon(): void {
        if (!refreshQueued) { refreshQueued = true; void Promise.resolve().then(refreshViews); }
    }
    function refreshViews(): void {
        refreshQueued = false;
        if (profileEl && profileEl.isConnected) void profile(profileEl);
        try { if (typeof W._lmDailyRefresh === 'function') W._lmDailyRefresh(); } catch (e) { /* a view never reaches the game */ }
        /* #259 LL-R39: the Legend Legacy sync sends a committed or merged award after its delay (a timer: nothing waits) */
        try { const L = W.LMLegendLegacy; if (L && typeof L.ledger === 'function') L.ledger(); } catch (e) { /* the ranking never reaches the game */ }
    }
    /* the day of the month of an award (its badge's category) */
    function dayOf(date: string): number { const d = Number(String(date).slice(3)); return d >= 1 && d <= 31 ? d : 1; }
    function slotOf(n: number): number { return Math.max(1, Math.min(5, Math.floor(n) || 1)); }
    /* The badge emblems (#223): one small line drawing per January category (day of the month 1-31), in
     * a 24 x 24 box, drawn in currentColor so the badge's ring and state colour it. All 31 are one SVG
     * sprite of symbols (about 8 KB, no image request), put into the page the first time a badge is
     * drawn and reused by every badge after (<use href="#lm-dc-eN">). */
    const EMBLEMS: readonly string[] = [
        /* 01 First Legend: a star */
        '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6l-5.4 2.9 1.2-6-4.5-4.2 6.1-.7z"/>',
        /* 02 Popsplit: a cell bursting */
        '<circle cx="10.5" cy="13.5" r="5.5"/><circle cx="19" cy="5" r="1.7"/><circle cx="20.5" cy="11" r="1.2"/><circle cx="13.5" cy="4" r="1.2"/>',
        /* 03 Tricksplit: a growing chain */
        '<circle cx="5" cy="19" r="2"/><circle cx="10" cy="13.5" r="3"/><circle cx="17" cy="7" r="4.2"/>',
        /* 04 Counterattack: a turn back */
        '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
        /* 05 Solo against the world: one cell in a ring of others */
        '<circle cx="12" cy="12" r="3.2" fill="currentColor"/><circle cx="12" cy="12" r="8.5" stroke-dasharray="2.2 3"/>',
        /* 06 Clan warfare: crossed swords */
        '<path d="M4 4l11.5 11.5M13.5 17.5l4-4M16.5 16.5L20 20M20 4L8.5 15.5M10.5 17.5l-4-4M7.5 16.5L4 20"/>',
        /* 07 Experimental: a flask */
        '<path d="M9 3h6M10 3v6l-5.5 9.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7.2 15h9.6"/>',
        /* 08 Party domination: three together */
        '<circle cx="9" cy="9.5" r="4.5"/><circle cx="15" cy="9.5" r="4.5"/><circle cx="12" cy="14.5" r="4.5"/>',
        /* 09 Teams and Battle Royale: a flag */
        '<path d="M5 21V4M5 4h12l-2.5 4 2.5 4H5"/>',
        /* 10 Expanding Land: a widening arena */
        '<circle cx="12" cy="12" r="2.5" fill="currentColor"/><circle cx="12" cy="12" r="5.8"/><path d="M3.5 8.5a9.2 9.2 0 0 0 0 7M20.5 8.5a9.2 9.2 0 0 1 0 7M8.5 3.5a9.2 9.2 0 0 1 7 0M8.5 20.5a9.2 9.2 0 0 0 7 0"/>',
        /* 11 The master strategist: a folded map */
        '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
        /* 12 Two-player multibox: two linked cells */
        '<circle cx="6" cy="12" r="3.5"/><circle cx="18" cy="12" r="3.5"/><path d="M9.5 12h5"/>',
        /* 13 Multibox mastery: six around one */
        '<path d="M19 12l-3.5 6.06h-7L5 12l3.5-6.06h7z"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/><circle cx="15.5" cy="18.06" r="1.8" fill="currentColor"/><circle cx="8.5" cy="18.06" r="1.8" fill="currentColor"/>' +
        '<circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="8.5" cy="5.94" r="1.8" fill="currentColor"/><circle cx="15.5" cy="5.94" r="1.8" fill="currentColor"/>',
        /* 14 Dying light: the sun going down */
        '<path d="M3 18h18M6.5 18a5.5 5.5 0 0 1 11 0M12 7v2.2M5.6 10.2L7 11.6M18.4 10.2L17 11.6M8 21h8"/>',
        /* 15 Pure skill: a cut gem */
        '<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M7.5 9L12 21l4.5-12M9 3L7.5 9M15 3l1.5 6"/>',
        /* 16 Virus warfare: a virus, its sawtooth rim */
        '<path stroke-width="1.5" d="M12 2.4L13.5 4.5 15.7 3.1 16.2 5.7 18.8 5.2 18.3 7.8 20.9 8.3 19.5 10.5 21.6 12 19.5 13.5 20.9 15.7 18.3 16.2 18.8 18.8 16.2 18.3 15.7 20.9 13.5 19.5 12 21.6 10.5 19.5 8.3 20.9 7.8 18.3 5.2 18.8 5.7 16.2 3.1 15.7 4.5 13.5 2.4 12 4.5 10.5 3.1 8.3 5.7 7.8 5.2 5.2 7.8 5.7 8.3 3.1 10.5 4.5z"/>',
        /* 17 The art of survival: a heartbeat */
        '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/><path d="M7.2 12.5h2.3l1.5-2.5 2 4.5 1.5-2h2.3"/>',
        /* 18 The art of recombination: drawn into one */
        '<circle cx="12" cy="12" r="4.2"/><path d="M2.5 12h3.5M4.5 10l2 2-2 2M21.5 12H18M19.5 10l-2 2 2 2"/>',
        /* 19 Mass economy: rising bars */
        '<path d="M3.5 20.5h17M6.5 20.5v-4M10.5 20.5v-7.5M14.5 20.5V9.5M18.5 20.5V5"/>',
        /* 20 Territorial control: a held square */
        '<path d="M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5"/><rect x="8.5" y="8.5" width="7" height="7" rx="1" fill="currentColor"/>',
        /* 21 Against the clock: a stopwatch */
        '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.5M10 2.5h4M12 2.5V6M18.5 6.8L20 5.3"/>',
        /* 22 PRO GAMING precision: a crosshair */
        '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
        /* 23 Mobile legends: a phone */
        '<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
        /* 24 The giant killer: the small one cracks the big one */
        '<circle cx="14.5" cy="9.5" r="7"/><path d="M13 2.7l2 4.3-2.5 2.5 3 4.5"/><circle cx="4.8" cy="19.2" r="2.4" fill="currentColor"/>',
        /* 25 The minimalist: one dot */
        '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>',
        /* 26 The comeback king: down, then up */
        '<path d="M3 6l5 8 4-3 7-7M14 4h5v5"/>',
        /* 27 The art of defence: a shield */
        '<path d="M12 2.5l7.5 3v6c0 4.7-3.2 8.3-7.5 10-4.3-1.7-7.5-5.3-7.5-10v-6z"/><path d="M12 6.5v11"/>',
        /* 28 The perfect game: flawless */
        '<circle cx="12" cy="12" r="9"/><path d="M7.5 12.5l3 3 6-6.5"/>',
        /* 29 The marathon: the long road */
        '<path d="M5 19c6 0 2-7 7-7s1-7 7-7"/><circle cx="5" cy="19" r="1.8" fill="currentColor"/><circle cx="19" cy="5" r="1.8" fill="currentColor"/>',
        /* 30 The ultimate predator: claw marks */
        '<path d="M6.5 3.5c1 6 0 11-3 16.5M12.5 3c1 7 0 12-3 18M18.5 3.5c1 6 0 11-3 16.5"/>',
        /* 31 The legend of legends: a crown */
        '<path d="M3 7.5L7.5 12 12 5l4.5 7L21 7.5 19 18H5z"/>'
    ];
    let emblemSheet: Element | null = null;
    /* the sprite in the page (once; again only if something removed it). A page without a DOM draws the
     * badge without its emblem. */
    function emblems(): void {
        if (emblemSheet && emblemSheet.isConnected) return;
        try {
            const old = document.getElementById('lm-dc-emblems');
            if (old) { emblemSheet = old; return; }
            const box = document.createElement('div');
            box.innerHTML = '<svg id="lm-dc-emblems" aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden;">' +
                EMBLEMS.map((e, i) => '<symbol id="lm-dc-e' + (i + 1) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + e + '</symbol>').join('') + '</svg>';
            const svg = box.firstElementChild;
            if (svg && document.body) { document.body.appendChild(svg); emblemSheet = svg; }
        } catch (e) { /* no emblem: the ring and the tier still show */ }
    }
    /* a badge's mark: its category's emblem (the day of the month) in the ring of its trial's tier (1-5),
     * px wide (28 in the lists); chip: the tier's number mark (left out in a notice, whose text the
     * Notification centre keeps: the tier is the ring's colour there); markup of numbers only */
    function mark(day: number, slot: number, earned: boolean, px: number, chip = true): string {
        const d = Math.max(1, Math.min(31, Math.floor(day) || 1)), s = slotOf(slot), col = TIERS[s - 1] as string, icon = Math.round(px * 0.56);
        const tag = Math.max(8, Math.round(px * 0.27));
        emblems();
        /* an earned badge is a medal: its tier's metal ring around an enamel of the same colour going dark, a
         * white emblem; a locked one is the outline of it in the text colour of where it is drawn (light and
         * dark themes alike) */
        return '<span class="lm-dc-badge' + (earned ? ' lm-dc-on' : '') + '" data-lm-emblem="' + d + '" aria-hidden="true" style="position:relative;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;vertical-align:middle;' +
            'width:' + px + 'px;height:' + px + 'px;border-radius:50%;box-sizing:border-box;line-height:1;' +
            (earned ? 'border:2px solid ' + col + ';background:radial-gradient(circle at 50% 28%,' + col + 'cc 0%,' + col + '66 38%,#0d1a2b 100%);color:#fff;' +
                'box-shadow:0 0 0 1px rgba(0,0,0,0.35),0 2px 6px rgba(0,0,0,0.35),inset 0 1px 1px rgba(255,255,255,0.45);' :
                'border:2px dashed currentColor;color:inherit;opacity:0.42;') + '">' +
            '<svg width="' + icon + '" height="' + icon + '" viewBox="0 0 24 24" focusable="false" style="display:block;overflow:visible;' + (earned ? 'filter:drop-shadow(0 1px 1px rgba(0,0,0,0.6));' : '') + '"><use href="#lm-dc-e' + d + '"/></svg>' +
            (chip ? '<span style="position:absolute;right:-3px;bottom:-3px;font-size:' + tag + 'px;font-weight:700;line-height:1;padding:1px 3px;border-radius:6px;background:' + (earned ? col : 'currentColor') + ';color:#000;box-shadow:0 1px 2px rgba(0,0,0,0.4);">' +
                (earned ? s + '\u2605' : '<span style="color:var(--lm-pc,#00243e);">' + s + '\u2605</span>') + '</span>' : '') + '</span>';
    }
    function badge(day: number, slot: number, earned: boolean, px?: number, chip?: boolean): string { return mark(day, slot, earned, px && px >= 16 && px <= 96 ? Math.round(px) : 28, chip !== false); }
    /* the names of an award: today's description when it is the activated day (no request), else the day */
    function namesOf(a: LmLiveAward): { theme: string; trial: string } {
        const d = known.get(a.date), t = d ? d.trials.find(x => x.slot === a.slot) : undefined;
        return { theme: d ? d.title : text('modules.daily.day', { d: dayOf(a.date) }), trial: t ? t.title : text('modules.daily.trial', { n: a.slot }) };
    }
    function trophies(n: number): string { return text(n === 1 ? 'modules.daily.plusOne' : 'modules.daily.plus', { n }); }
    function reducedMotion(): boolean {
        try { return typeof W.matchMedia === 'function' && W.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
    }
    function announce(): void {
        const list = queued, scope = scopeOf(), now = Date.now();
        queued = [];
        for (const a of list) announced.push(a.id);
        if (announced.length > ANNOUNCED_MAX) announced.splice(0, announced.length - ANNOUNCED_MAX);
        const fresh = list.filter(a => a.scope === scope && a.slot >= 1 && a.slot <= 5 && Math.abs(now - a.at) <= FRESH_MS).sort((x, y) => x.slot - y.slot);
        if (!fresh.length || typeof toastr === 'undefined') return;
        const sum = fresh.reduce((s, a) => s + slotOf(a.trophies), 0);
        /* the badge itself (its category's emblem in its tier ring); lm-live-unlock marks an unlock notice's badges */
        const icon = (a: LmLiveAward, px: number): string => '<span class="lm-live-unlock lm-dc-t-badge">' + mark(dayOf(a.date), a.slot, true, px, false) + '</span>';
        const a0 = fresh[0] as LmLiveAward, n0 = namesOf(a0);
        const where = esc(n0.theme) + ' \u00b7 ' + esc(text('modules.daily.day', { d: dayOf(a0.date) }));
        let html: string;
        if (fresh.length === 1) {
            html = '<div class="lm-dc-t-row">' + icon(a0, 40) + '<div class="lm-dc-t-text"><div class="lm-dc-t-head">' + esc(text('modules.daily.unlocked', { name: n0.trial })) + '</div>' +
                '<div class="lm-dc-t-sub">' + where + '</div></div><span class="lm-dc-t-plus">' + esc(trophies(slotOf(a0.trophies))) + '</span></div>';
        } else {
            html = '<div class="lm-dc-t-row"><div class="lm-dc-t-text"><div class="lm-dc-t-head">' + esc(text('modules.daily.unlockedMany', { count: fresh.length })) + '</div>' +
                '<div class="lm-dc-t-sub">' + where + '</div></div><span class="lm-dc-t-plus">' + esc(trophies(sum)) + '</span></div>' +
                fresh.map(a => '<div class="lm-dc-t-item">' + icon(a, 26) + '<span>' + esc(namesOf(a).trial) + '</span><span class="lm-dc-t-n">' + esc(trophies(slotOf(a.trophies))) + '</span></div>').join('');
        }
        /* all five of today committed (this page's tracked day): one short line in the same toast */
        const v = act && act.scope === scope && act.date === a0.date && act.year === a0.year ? act.view() : null;
        if (v && v.slots.length === 5 && v.slots.every(s => s.completed)) html += '<div class="lm-dc-t-done">' + esc(text('modules.daily.dayComplete')) + '</div>';
        /* its own container at the top centre (toastr containerId), styled by toastCss: never in the bottom-left
         * column of the chat and the other toasts, where a phone's left thumb steers; while a game is played the
         * pointer passes through it (no tap or mouse aim is taken), in the menu a click opens Today (noticePlaying) */
        toastCss();
        const playing = noticePlaying();
        const opts: LmToastrOptions = {
            lmCategory: 'achievements', containerId: 'lm-dc-toasts', positionClass: 'lm-dc-toasts' + (playing ? ' lm-dc-passive' : ''), toastClass: 'toast lm-dc-toast',
            newestOnTop: false, closeButton: false, progressBar: false, timeOut: 7000, extendedTimeOut: 2000, tapToDismiss: !playing,
            onclick() { if (typeof W._lmDailyOpen === 'function') W._lmDailyOpen('today', dayOf(a0.date), a0.slot); }
        };
        if (reducedMotion()) { opts['showMethod'] = 'show'; opts['hideMethod'] = 'hide'; opts['showDuration'] = 0; opts['hideDuration'] = 0; }
        try {
            toastr.success(html, '', opts);
            /* the container stays while it holds a notice: its pass-through follows the newest one's state */
            noticePassive(playing);
        } catch (e) { /* a notice never reaches the game */ }
        /* a notice shown in the menu (an award committed at a death) is still up when Play hides the menu: from
         * then its taps belong to the game, and a notice shown in a game is clickable once the menu is back
         * (menuVisibility of app-menu-visibility.js; one listener per page, nothing while no notice is up) */
        if (!noticeMenuHooked && W._lmHooks) {
            noticeMenuHooked = true;
            W._lmHooks.on('menuVisibility', function (d) { noticePassive(!d.visible || noticePlaying()); });
        }
    }
    let noticeMenuHooked = false;
    /* a game is played while any player of ours lives (lmMbLiving, mb-players.js): with the main player dead
     * or spectating, a multibox unit plays on and takes the taps, and no menu is shown over it */
    function noticePlaying(): boolean {
        return !!(W.legendmod && W.legendmod.play) || (typeof lmMbLiving === 'function' && lmMbLiving() > 0);
    }
    /* the pointer passes through the notices' container (lm-dc-passive) or not; no container, nothing */
    function noticePassive(on: boolean): void {
        const box = typeof document !== 'undefined' && document.getElementById ? document.getElementById('lm-dc-toasts') : null;
        if (box && box.classList) box.classList.toggle('lm-dc-passive', on);
    }
    /* the notice's look (once per page): the theme's window panel, its accent on top, top centre below the
     * top HUD line; on a phone a little lower and narrower; no motion of its own */
    function toastCss(): void {
        try {
            if (typeof document === 'undefined' || document.getElementById('lm-dc-toast-css')) return;
            const st = document.createElement('style');
            st.id = 'lm-dc-toast-css';
            st.textContent =
                '#lm-dc-toasts{position:fixed;z-index:100006;top:54px;left:50%;transform:translateX(-50%);width:min(360px,calc(100vw - 24px));pointer-events:auto}' +
                '#lm-dc-toasts.lm-dc-passive,#lm-dc-toasts.lm-dc-passive *{pointer-events:none!important}' +
                '#lm-dc-toasts>.lm-dc-toast{position:relative;box-sizing:border-box;width:100%;margin:0 0 8px;padding:10px 12px;border-radius:var(--lm-radius,8px);opacity:1;cursor:pointer;' +
                'background:var(--lm-pc,#00243e)!important;background-image:none!important;color:var(--lm-tc,#fff);border:1px solid var(--lm-pc2,#002f52);border-top:3px solid var(--lm-mc,#01d9cc);' +
                'box-shadow:0 10px 30px rgba(0,0,0,0.45);font-family:var(--lm-hud-font,inherit);font-size:12px;line-height:1.35;text-align:left}' +
                '#lm-dc-toasts .toast-message{word-wrap:break-word}' +
                '.lm-dc-t-row{display:flex;align-items:center;gap:10px}' +
                '.lm-dc-t-badge{display:inline-flex;flex:0 0 auto}' +
                '.lm-dc-t-text{flex:1 1 auto;min-width:0}' +
                '.lm-dc-t-head{font-weight:700;font-size:13px;color:var(--lm-tc,#fff)}' +
                '.lm-dc-t-sub{font-size:11px;color:var(--lm-tc2,#8096a7);margin-top:1px}' +
                '.lm-dc-t-plus{flex:0 0 auto;font-weight:700;font-size:12px;padding:3px 8px;border-radius:999px;background:rgba(92,184,92,0.16);box-shadow:inset 0 0 0 1px rgba(92,184,92,0.6);color:var(--lm-tc,#fff);white-space:nowrap}' +
                '.lm-dc-t-item{display:flex;align-items:center;gap:8px;margin-top:6px;padding-top:6px;border-top:1px solid var(--lm-w-sep,rgba(255,255,255,0.1))}' +
                '.lm-dc-t-item>span:nth-child(2){flex:1 1 auto;min-width:0;font-weight:600}' +
                '.lm-dc-t-n{flex:0 0 auto;font-size:11px;color:var(--lm-tc2,#8096a7)}' +
                '.lm-dc-t-done{margin-top:8px;padding:4px 8px;border-radius:var(--lm-radius-s,4px);background:var(--lm-w-btn,rgba(255,255,255,0.06));font-weight:700;color:var(--lm-w-acc,var(--lm-mc,#01d9cc))}' +
                '@media (pointer:coarse){#lm-dc-toasts{top:40px;width:min(320px,calc(100vw - 200px))}}';
            (document.head || document.documentElement).appendChild(st);
        } catch (e) { /* the notice still shows, in toastr's own look */ }
    }
    /* The 500 ms tick while a day is tracked (#223, owner 2026-12-12: no trophy progress on the game screen; the
     * progress lives in the profile's Daily Challenges window and an achieved goal is announced). Off the
     * gameplay path: the strategy sample, the helper settings and, only when the day's counters changed and the
     * page is visible, one call of the open Today view's in-place update (history-badges.ts _lmDailyProgress:
     * it updates its counters without reading the ledger again; absent while the window is closed). */
    function tick(): void {
        if (strategyProbe) {
            if (life && act && !pageHidden && (planOf(act) & F_STRATEGY)) void strategyProbe.sample();
            else strategyProbe.reset();
        }
        /* the helper settings and (#238 DC-C01: also while no update arrives, as in a stall) the runtime flags */
        if (assistOn && assistClean && life && (pageHidden || runtimeAssisted() || helpersActive())) assistBreak();
        if (!viewDirty || !act || document.hidden) return;
        viewDirty = false;
        try { if (typeof W._lmDailyProgress === 'function') W._lmDailyProgress(); } catch (e) { /* a view never reaches the game */ }
    }
    /* The Profile's Daily Challenges entry (history-badges.js _lmLiveTrophiesProfile, each time the
     * profile stats open, and its window _lmDailyOpen). Everything is read from this browser's ledger
     * (IndexedDB lmLiveTrophies, stores days and awards, the SDK's commits) for the current scope:
     * there is no other list of badges. Read only and on request: the SDK core and browser services
     * and the ledger are opened then, never at boot or on a gameplay path, and the read writes nothing
     * (a logged-in account's copy from its other devices is added apart from it: cloudSync below).
     * - summary: today (of 5 trials and 15 trophies), this month, this year and all time
     *   (DailyTrophies.totals of each page) and, per badge (day of the month and trial), how often
     *   and the last 12 dates. Read page by page (at most 40 pages of 250), cached per scope (4) for
     *   a minute and dropped by every award of this page.
     * - today: today's description (only today's: one manifest and one description read, none when
     *   the day was activated here), its stored awards and, when this page tracks it, the evaluators'
     *   counters (never a percentage).
     * - history: one page (at most 50) of awards, newest first.
     * - describe: one day's description, read when asked (the collection's day filter), cached.
     * Every result names its scope: a view shows it only while that is still the current scope. */
    const DAY_MAX = 15, SUMMARY_TTL = 60000, SUMMARY_PAGE = 250, SUMMARY_PAGES = 40, DATES_MAX = 12, SCOPES_MAX = 4, DESCRIBED_MAX = 40;
    let profileStore: Promise<LmLiveStore> | null = null, profileGen = 0;
    const summaries = new Map<string, { at: number; date: string; epoch: number; p: Promise<LmDailySummary> }>();
    /* today's description as activated (actual date -> description): the notice's names */
    const known = new Map<string, LmDailyDescription>();
    const described = new Map<string, Promise<LmDailyDescription | null>>();
    function keep<K, V>(m: Map<K, V>, k: K, v: V, max: number): void {
        m.delete(k);
        m.set(k, v);
        while (m.size > max) { const first = m.keys().next(); if (first.done) break; m.delete(first.value); }
    }
    function descOf(meta: LmChallengeDayV1): LmDailyDescription {
        const S = typeof LMChallengeSDK !== 'undefined' ? LMChallengeSDK : null;
        return Object.freeze({
            category: meta.date, title: meta.title, banner: S ? BASE + S.bannerPath(meta.date, meta.revision) : '',
            /* the package's own challenge page (days/<date>/r<revision>/banner/index.html) and its introduction */
            page: S ? BASE + S.bannerPagePath(meta.date, meta.revision) : '', introduction: typeof meta.introduction === 'string' ? meta.introduction : '', revision: meta.revision,
            /* the category's player-facing introduction (manifest.json, #234), when it has one */
            ...(typeof meta.summary === 'string' ? { summary: meta.summary } : {}),
            trials: Object.freeze(meta.trials.map(t => Object.freeze({ slot: t.slot, title: t.title, instructions: t.instructions, trophies: t.trophies })))
        });
    }
    /* the activation read today's description (date: the actual UTC date) */
    function remember(date: string, meta: LmChallengeDayV1): void {
        if (meta.apiVersion === 1) return;
        const d = descOf(meta);
        keep(known, date, d, 4);
        keep(described, date, Promise.resolve(d), DESCRIBED_MAX);
    }
    function describe(date: string): Promise<LmDailyDescription | null> {
        if (!/^\d\d-\d\d$/.test(date)) return Promise.resolve(null);
        const hit = described.get(date);
        if (hit) return hit;
        const p = (async function (): Promise<LmDailyDescription | null> {
            await load('challengeSdk', 'LMexpress/challenges/core/sdk.js');
            if (typeof LMChallengeSDK === 'undefined') throw new Error('SDK missing');
            const c = new AbortController(), t = setTimeout(function () { c.abort(); }, 15000);
            try {
                const meta = await LMChallengeSDK.readDay(LMChallengeSDK.metadataTransport(BASE), date, c.signal);
                return meta && meta.apiVersion !== 1 ? descOf(meta) : null;
            } finally { clearTimeout(t); }
        })();
        keep(described, date, p, DESCRIBED_MAX);
        /* a failed read is read again next time */
        p.catch(function () { if (described.get(date) === p) described.delete(date); });
        return p;
    }
    async function ledger(): Promise<LmLiveStore> {
        await loadSdk(false);
        if (!profileStore) profileStore = DailyTrophiesBrowser.indexedDbStore();
        try { return await profileStore; } catch (e) { profileStore = null; throw e; }
    }
    /* one page of a scope's awards, newest first (the browser store's cursor; another store's list) */
    async function pageOf(store: LmLiveStore, scope: string, before: string | null, limit: number): Promise<{ readonly awards: readonly LmLiveAward[]; readonly next: string | null }> {
        try {
            if (store.page) return await store.page(scope, before, limit);
            const all = (await store.awards(scope)).slice().sort((a, b) => a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
            if (before !== null && before.slice(0, scope.length + 1) !== scope + '|') return { awards: [], next: null };
            const from = before === null ? 0 : all.findIndex(a => a.id < before);
            if (from < 0) return { awards: [], next: null };
            const out = all.slice(from, from + limit);
            return { awards: out, next: from + limit < all.length && out.length ? (out[out.length - 1] as LmLiveAward).id : null };
        } catch (e) {
            /* a closed or failed connection: the next read opens the ledger again */
            profileStore = null;
            throw e;
        }
    }
    function valid(a: LmLiveAward | null | undefined, scope: string): a is LmLiveAward {
        return !!a && a.scope === scope && typeof a.id === 'string' && a.slot >= 1 && a.slot <= 5 && /^\d\d-\d\d$/.test(String(a.date));
    }
    /* fresh: the ledger is read again, not the cached totals (the Today view found another ledger state in its own
     * read, an award of another tab: #251 MED-DC-LEDGER-EPOCH) */
    function summary(fresh?: boolean): Promise<LmDailySummary> {
        const scope = scopeOf(), now = Date.now(), date = utcDate(now), hit = summaries.get(scope);
        if (fresh !== true && hit && hit.date === date && hit.epoch === ledgerEpoch && now >= hit.at && now - hit.at < SUMMARY_TTL) return hit.p;
        const p = buildSummary(scope, now, ledgerEpoch);
        keep(summaries, scope, { at: now, date, epoch: ledgerEpoch, p }, SCOPES_MAX);
        p.catch(function () { const h = summaries.get(scope); if (h && h.p === p) summaries.delete(scope); });
        return p;
    }
    async function buildSummary(scope: string, now: number, at: number): Promise<LmDailySummary> {
        const store = await ledger();
        const L = DailyTrophies, d = L.utcDay(now), month = d.date.slice(0, 2);
        const sums = { today: [0, 0], month: [0, 0], year: [0, 0], all: [0, 0] };
        const add = (k: number[], list: readonly LmLiveAward[]): void => { const t = L.totals(list); k[0] = (k[0] || 0) + t.trophies; k[1] = (k[1] || 0) + t.slots; };
        const badges: Record<string, { n: number; year: number; month: number; dates: string[]; first: string; revisions: number[] }> = {};
        /* this month's completed trials per day of the month (the month calendar) */
        const monthDays: Record<string, number[]> = {};
        const todaySlots: number[] = [];
        let before: string | null = null, pages = 0, capped = false, oldest = '';
        do {
            const pg = await pageOf(store, scope, before, SUMMARY_PAGE);
            const list = pg.awards.filter(a => valid(a, scope));
            add(sums.all, list);
            const yr = list.filter(a => a.year === d.year), mo = yr.filter(a => a.date.slice(0, 2) === month), td = yr.filter(a => a.date === d.date);
            add(sums.year, yr);
            add(sums.month, mo);
            add(sums.today, td);
            for (const a of td) if (todaySlots.indexOf(a.slot) < 0) todaySlots.push(a.slot);
            for (const a of mo) { const k = a.date.slice(3), m = monthDays[k] || (monthDays[k] = []); if (m.indexOf(a.slot) < 0) m.push(a.slot); }
            for (const a of list) {
                const k = dayOf(a.date) + '|' + a.slot, b = badges[k] || (badges[k] = { n: 0, year: 0, month: 0, dates: [], first: '', revisions: [] });
                const when = a.year + '-' + a.date;
                b.n++;
                if (a.year === d.year) { b.year++; if (a.date.slice(0, 2) === month) b.month++; }
                if (b.dates.length < DATES_MAX) b.dates.push(when);
                /* newest first: the last one read is the oldest (of the pages read) */
                b.first = when;
                const r = Number(a.revision) || 1;
                if (b.revisions.indexOf(r) < 0 && b.revisions.length < 8) b.revisions.push(r);
                oldest = when;
            }
            before = pg.next;
            if (++pages >= SUMMARY_PAGES && before !== null) { capped = true; break; }
        } while (before !== null);
        const tot = (k: number[]): LmDailyTotals => Object.freeze({ trophies: k[0] || 0, awards: k[1] || 0 });
        for (const k of Object.keys(monthDays)) (monthDays[k] as number[]).sort();
        return Object.freeze({
            scope, year: d.year, date: d.date, todaySlots: Object.freeze(todaySlots.sort()), dayMax: DAY_MAX,
            today: tot(sums.today), month: tot(sums.month), yearTotals: tot(sums.year), all: tot(sums.all), badges: Object.freeze(badges), monthDays: Object.freeze(monthDays),
            capped, readMax: SUMMARY_PAGE * SUMMARY_PAGES, oldest, epoch: at
        });
    }
    /* today's evaluators as this page tracks them, read synchronously (no ledger, no request): the open
     * Today view's counters and state between two ledger reads. null when this page does not track the
     * current scope's today. */
    function live(): LmDailyLive | null {
        const a = act, now = Date.now();
        if (!a || stageDay !== null || a.scope !== scopeOf()) return null;
        const d = DailyTrophies.utcDay(now);
        if (a.year !== d.year || a.date !== d.date) return null;
        const v = a.view();
        return v ? Object.freeze({ scope: a.scope, year: a.year, date: a.date, state: v.status, slots: v.slots, joined: !!life && lifeJoined }) : null;
    }
    /* #251 / #265 MED-DC-DAY-SNAPSHOT: one Today snapshot is one scope and one UTC day. The reads are awaited, so a
     * read that ends after the day or the account changed is read again for the current one (at most TODAY_READS in
     * all), and the live counters are taken only when they belong to the snapshot's scope and day.
     * MED-DC-LEDGER-EPOCH: its epoch is the ledger epoch when the read started (an award committed during the read
     * moves the epoch past it, so the view reads again), never the epoch after the awaits. */
    const TODAY_READS = 3;
    async function today(): Promise<LmDailyToday> {
        for (let n = 1; ; n++) {
            const t = await todayOnce();
            const now = DailyTrophies.utcDay(Date.now());
            if ((t.scope === scopeOf() && t.year === now.year && t.date === now.date) || n >= TODAY_READS) return t;
        }
    }
    async function todayOnce(): Promise<LmDailyToday> {
        const scope = scopeOf(), now = Date.now(), e0 = ledgerEpoch;
        const store = await ledger();
        const L = DailyTrophies, d = L.utcDay(now);
        let read: { readonly awarded: readonly number[] };
        try { read = await store.read(L.key(scope, d.year, d.date)); } catch (e) { profileStore = null; throw e; }
        let day: LmDailyDescription | null = null;
        try { day = await describe(d.date); } catch (e) { day = null; }
        const lv = live(), a = act;
        const v = lv && lv.scope === scope && lv.year === d.year && lv.date === d.date ? lv : null;
        /* #251 DC-P03: today is tracked here but no day runs in the SDK (its package or ledger failed, another tab):
         * Today names that state, never a counting slot. DC-251-R03: checked for the current scope and date, it wins over the
         * page's host reason (a gameplay notice such as mode or source), which would otherwise hide why nothing is tracked */
        const held = !v && a && a.held && stageDay === null && a.scope === scope && a.year === d.year && a.date === d.date ? a.held() : '';
        return Object.freeze({
            scope, year: d.year, date: d.date, resetAt: d.end, day, live: v ? v.slots : null, state: v ? v.state : '', joined: !!v && v.joined,
            awarded: Object.freeze(read.awarded.filter(s => s >= 1 && s <= 5).slice().sort()),
            /* #224: a tracked day that stopped (faulted, save failed, storage, another writer) keeps its reason;
             * live slot completion is this page's evaluation, awarded is the ledger's commit */
            reason: v && (v.state === 'tracking' || v.state === 'attaching' || v.state === 'idle') ? '' : (held || reason || (v ? v.state : '') || (day ? '' : 'unpublished')), epoch: e0
        });
    }
    async function history(before: string | null, limit: number): Promise<LmDailyPage> {
        const scope = scopeOf(), store = await ledger();
        const pg = await pageOf(store, scope, before, Math.max(1, Math.min(50, Math.floor(limit) || 1)));
        const awards = pg.awards.filter(a => valid(a, scope)).map(a => Object.freeze({ id: a.id, year: a.year, date: a.date, slot: a.slot, trophies: a.trophies, at: a.at, revision: Number(a.revision) || 1 }));
        return Object.freeze({ scope, awards: Object.freeze(awards), next: pg.next });
    }
    /* The entry's two lines (the latest request only; never another scope's: when the account changed
     * while the ledger was read, the line is read again for the current one; nor totals older than an
     * award committed meanwhile: read again too). The element is kept: a commit refreshes it (refreshViews). */
    let profileEl: HTMLElement | null = null;
    async function profile(el: HTMLElement): Promise<void> {
        profileEl = el;
        /* a timer only: the awards of the account's other devices are added after it (cloudSync) */
        cloudOpen();
        const g = ++profileGen, scope = scopeOf(), e0 = ledgerEpoch;
        let line: string;
        try {
            const s = await summary();
            line = text('modules.daily.entryToday', { done: s.todaySlots.length, trophies: s.today.trophies, max: DAY_MAX }) + '\n' +
                text('modules.daily.entryTotals', { month: s.month.trophies, year: s.year, yearTotal: s.yearTotals.trophies, all: s.capped ? s.all.trophies + '+' : s.all.trophies });
        } catch (e) {
            line = text('modules.live.profileOff');
        }
        if (g !== profileGen) return;
        if (scopeOf() !== scope || ledgerEpoch !== e0) { if (scopeOf() !== scope) el.textContent = ''; void profile(el); return; }
        el.textContent = line;
    }
    /* ---- the award copy on the player's devices (#223, owner 2026-12-13: store it on the VPS with the existing mechanism) ----
     * The awards of the logged-in account (scope agario:<UID>) are kept in the existing cloud settings
     * store (cloud-settings.ts: api.legendmod.ml/lm-settings, the Google or Facebook login the server
     * checks), in that account's named record daily-challenges (header lm-record), apart from the
     * settings backup and its import and export. One sync: read the record, add its awards this ledger
     * lacks (store.merge: never replaces or deletes, no day record, no toast), then write the union back
     * when this ledger has an award the record lacks. Idempotent: a second sync adds and writes nothing.
     * - atomic union (#223 DC-R01): the server merges a write into the stored record under that
     *   record's lock (read, union by award id, newest CLOUD_AWARDS kept, write) and answers with the
     *   merged record, so two devices writing at once both keep their awards; this page adds the
     *   answer's awards it lacks as it adds the read ones.
     * - when: CLOUD_OPEN_MS after a spawn or a profile open of a scope not synced on this page in the
     *   last CLOUD_FRESH_MS (a page open, a login, an account switch), and CLOUD_AWARD_MS after the
     *   last award (debounced); one sync at a time, a request meanwhile runs once after it. A profile
     *   open or spawn of another account while a sync runs, or a sync the account change ended, gets
     *   one follow-up for the account current then (DC-R03).
     * - synced (fresh) only when the record was read and the write it needed was accepted (DC-R02):
     *   a failed or timed-out read or write is tried again by the same timer after CLOUD_RETRY_MS,
     *   doubling, at most CLOUD_RETRIES times; then the next trigger tries again. A refusal (400, 401,
     *   403, 409, 413) or a record of another account or format is not retried by the timer.
     * - bounds: the newest CLOUD_AWARDS awards (a year of 5 a day) and CLOUD_BYTES of JSON; each browser
     *   keeps its whole history, the record the newest. Each request ends after CLOUD_TIMEOUT_MS.
     * - never on the game's path (LM-R01): a spawn and a profile open only start a timer, nothing waits
     *   for the server; a failure, a timeout, a 401, a record of another account or of an unknown format
     *   changes nothing (no merge, no write); the account changing while a sync runs ends it. The day
     *   this page tracks (or is activating) is left to its tracker: its awards from another device are
     *   added by one sync after that tracker detached and released its lease (DC-R04, cloudReleased),
     *   unless the account changed meanwhile.
     * - not a verification: the server keeps what the client sends. */
    const CLOUD_RECORD = 'daily-challenges', CLOUD_AWARDS = 2000, CLOUD_BYTES = 131072, CLOUD_TIMEOUT_MS = 15000;
    const CLOUD_OPEN_MS = 3000, CLOUD_AWARD_MS = 10000, CLOUD_FRESH_MS = 600000, CLOUD_RETRY_MS = 30000, CLOUD_RETRIES = 4;
    interface CloudLogin { readonly user: string; readonly auth: string }
    /* how a sync ended: done (read, and the write it needed accepted), retry (a failure worth trying
     * again), stop (a refusal or a record this page never overwrites), moved (the account changed) */
    type CloudEnd = 'done' | 'retry' | 'stop' | 'moved';
    let cloudTimer: ReturnType<typeof setTimeout> | null = null, cloudDue = 0, cloudBusy = false, cloudAgain = false, cloudFollow = false;
    /* the scope the running sync is for */
    let cloudBusyScope = '';
    /* #251 DC-251-R09: the scope, year and UTC day of each award the last sync left to a tracker (its day tracked, activating
     * or still stopping): each is released on its own once its day is free, also while another day is tracked (cloudReleased) */
    let cloudHeld: { readonly scope: string; readonly year: number; readonly date: string }[] = [];
    const cloudSynced = new Map<string, number>();
    /* per scope: the failed syncs in a row and the time of the timer's next try */
    const cloudFailed = new Map<string, { readonly n: number; readonly at: number }>();
    function cloudLogin(): CloudLogin | null {
        const S = W.LM && W.LM.settings;
        try { return S && typeof S.cloudLogin === 'function' ? S.cloudLogin() : null; } catch (e) { return null; }
    }
    function cloudSoon(ms: number): void {
        if (scopeOf() === 'local' || !cloudLogin()) return;
        if (cloudTimer !== null) clearTimeout(cloudTimer);
        cloudDue = Date.now() + ms;
        cloudTimer = setTimeout(function () { cloudTimer = null; void cloudSync(); }, ms);
    }
    /* a sync within ms at the latest: a timer due sooner is kept (one already overdue, held back by
     * the browser, is replaced) */
    function cloudBy(ms: number): void {
        const now = Date.now();
        if (cloudTimer !== null && cloudDue >= now && cloudDue <= now + ms) return;
        cloudSoon(ms);
    }
    /* a spawn or a profile open: a scope not synced lately on this page is synced soon */
    function cloudOpen(): void {
        /* #251 DC-251-R09: a held day that is free now is synced, however fresh the last read (it left that day's awards out) */
        cloudReleased();
        const scope = scopeOf(), now = Date.now(), at = cloudSynced.get(scope), failed = cloudFailed.get(scope);
        if (at !== undefined && now - at >= 0 && now - at < CLOUD_FRESH_MS) return;
        /* another account opened while a sync runs: one follow-up after it, for the account current then */
        if (cloudBusy) { if (scope !== cloudBusyScope) cloudFollow = true; return; }
        /* a failed sync of this scope waits for its retry (the timer is there unless another scope's replaced it) */
        if (failed && failed.at > now) { cloudBy(failed.at - now); return; }
        cloudBy(CLOUD_OPEN_MS);
    }
    /* the tracker of this page detached (its lease released) or an activation ended without one: the
     * awards of the tracked day that a sync left to it are added by one sync now (DC-R04); an account
     * change meanwhile drops it. #251 DC-251-R08: never while an attachment still stops (its final write may hold that
     * day's award): retire() calls it again as each stop settles. #251 DC-251-R09: per held day, so a day that is free
     * now (its stop settled) is synced even while the next day is activating or tracked; the days still tracked or stopping
     * stay held, and with only those left nothing is scheduled (no repeated reads) */
    function cloudDayBusy(scope: string, year: number, date: string, now: number): boolean {
        const a0 = act;
        return (!!a0 && a0.scope === scope && a0.year === year && a0.date === date) ||
            (checking && year === new Date(now).getUTCFullYear() && date === utcDate(now)) ||
            retiringDays.some(r => r.scope === scope && r.year === year && r.date === date);
    }
    function cloudReleased(): void {
        if (!cloudHeld.length) return;
        const now = Date.now(), scope = scopeOf();
        let free = false;
        cloudHeld = cloudHeld.filter(function (h) {
            if (cloudDayBusy(h.scope, h.year, h.date, now)) return true;
            if (h.scope === scope) free = true;
            return false;
        });
        if (free) cloudSoon(CLOUD_OPEN_MS);
    }
    function cloudCurrent(scope: string, login: CloudLogin): boolean {
        const now = cloudLogin();
        return scopeOf() === scope && !!now && now.user === login.user && now.auth === login.auth;
    }
    /* one request of the record; null: no cloud settings module, a network error or the deadline */
    function cloudRequest(login: CloudLogin, method: 'GET' | 'POST', body: string | null): Promise<{ readonly status: number; readonly text: string } | null> {
        return new Promise(function (resolve) {
            const S = W.LM && W.LM.settings, request = S && S.cloudRequest;
            if (typeof request !== 'function') { resolve(null); return; }
            let settled = false;
            /* the request's own deadline, and this one should its callback never come */
            const t = setTimeout(function () { end(null); }, CLOUD_TIMEOUT_MS + 1000);
            function end(r: { readonly status: number; readonly text: string } | null): void { if (!settled) { settled = true; clearTimeout(t); resolve(r); } }
            try {
                request(method, { username: login.user, 'lm-auth': login.auth, 'lm-record': CLOUD_RECORD }, body, function (x) {
                    end(x ? { status: x.status, text: typeof x.responseText === 'string' ? x.responseText : '' } : null);
                }, CLOUD_TIMEOUT_MS);
            } catch (e) { end(null); }
        });
    }
    /* one stored tuple [year, 'MM-DD', slot, trophies, revision, at] as an award of the scope; null when malformed */
    function cloudAward(scope: string, t: unknown): LmLiveAward | null {
        if (!Array.isArray(t) || t.length !== 6) return null;
        const v = t as readonly unknown[], year = v[0], date = v[1], slot = v[2], trophies = v[3], revision = v[4], at = v[5];
        if (typeof year !== 'number' || !Number.isSafeInteger(year) || year < 2000 || year > 9999) return null;
        if (typeof date !== 'string' || !/^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/.test(date)) return null;
        if (typeof slot !== 'number' || !Number.isSafeInteger(slot) || slot < 1 || slot > 5) return null;
        if (typeof trophies !== 'number' || !Number.isSafeInteger(trophies) || trophies < 0 || trophies > 100) return null;
        if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1) return null;
        if (typeof at !== 'number' || !isFinite(at) || at < 0) return null;
        return Object.freeze({ id: scope + '|' + year + '|' + date + '|' + slot, scope, year, date, slot, trophies, revision, at });
    }
    /* the record's awards (an empty body: none); null for a record that is too long, unreadable, of
     * another scope or of an unknown format: it is neither merged nor overwritten */
    function cloudParse(text: string, scope: string): LmLiveAward[] | null {
        const s = text.trim();
        if (s === '') return [];
        if (s.length > CLOUD_BYTES * 2) return null;
        let j: unknown;
        try { j = JSON.parse(s); } catch (e) { return null; }
        if (!j || typeof j !== 'object') return null;
        const r = j as { readonly v?: unknown; readonly scope?: unknown; readonly awards?: unknown };
        if (r.v !== 1 || r.scope !== scope || !Array.isArray(r.awards)) return null;
        const out: LmLiveAward[] = [];
        for (const t of (r.awards as readonly unknown[]).slice(0, CLOUD_AWARDS)) { const a = cloudAward(scope, t); if (a) out.push(a); }
        return out;
    }
    /* the record to write: newest first, at most CLOUD_AWARDS awards and CLOUD_BYTES characters */
    function cloudKeep(scope: string, list: readonly LmLiveAward[]): { readonly text: string; readonly kept: readonly LmLiveAward[] } {
        const sorted = list.slice().sort(function (a, b) { return a.year !== b.year ? b.year - a.year : a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.slot - a.slot; });
        let n = Math.min(sorted.length, CLOUD_AWARDS);
        for (;;) {
            const kept = sorted.slice(0, n);
            const text = JSON.stringify({ v: 1, scope, awards: kept.map(a => [a.year, a.date, a.slot, a.trophies, Number(a.revision) || 1, a.at]) });
            if (text.length <= CLOUD_BYTES || n === 0) return { text, kept };
            n = Math.floor(n * 0.9);
        }
    }
    async function cloudSync(): Promise<void> {
        if (cloudBusy) { cloudAgain = true; return; }
        const scope = scopeOf(), login = cloudLogin();
        if (scope === 'local' || !login) return;
        cloudBusy = true; cloudBusyScope = scope;
        let end: CloudEnd = 'retry';
        try { end = await cloudRun(scope, login); } catch (e) { /* a failed sync changes nothing and never reaches the game */ }
        finally {
            cloudBusy = false; cloudBusyScope = '';
            if (end === 'retry') {
                const was = cloudFailed.get(scope), n = (was ? was.n : 0) + 1, ms = CLOUD_RETRY_MS * Math.pow(2, n - 1);
                /* after CLOUD_RETRIES tries of the timer, the next trigger tries again (at 0: at once) */
                keep(cloudFailed, scope, { n, at: n <= CLOUD_RETRIES ? Date.now() + ms : 0 }, SCOPES_MAX);
                if (n <= CLOUD_RETRIES && scopeOf() === scope) cloudBy(ms);
            } else if (end === 'done') cloudFailed.delete(scope);
            const follow = cloudFollow || end === 'moved';
            cloudFollow = false;
            if (cloudAgain) { cloudAgain = false; cloudSoon(CLOUD_OPEN_MS); }
            else if (follow) cloudOpen();
        }
    }
    /* a status worth trying again later: no answer, the deadline, a server error, too many requests */
    function cloudRetryable(r: { readonly status: number } | null): boolean {
        return !r || r.status === 0 || r.status === 408 || r.status === 429 || r.status >= 500;
    }
    /* adds the record's awards this ledger lacks (never under the tracker of their day, nor under one of that scope and
     * day still stopping (#251 DC-251-R08): those wait for cloudReleased); a merged award raises no toast, the views refresh */
    async function cloudAdd(store: LmLiveStore, scope: string, remote: readonly LmLiveAward[], mine: ReadonlySet<string>): Promise<void> {
        const now = Date.now();
        const missing = remote.filter(a => !mine.has(a.id)), add: LmLiveAward[] = [];
        const days: { readonly scope: string; readonly year: number; readonly date: string }[] = [];
        for (const a of missing) {
            if (!cloudDayBusy(scope, a.year, a.date, now)) { add.push(a); continue; }
            if (!days.some(h => h.year === a.year && h.date === a.date)) days.push({ scope, year: a.year, date: a.date });
        }
        cloudHeld = days;
        if (add.length && typeof store.merge === 'function') {
            const n = await store.merge(add);
            if (n > 0) {
                ledgerEpoch++;
                summaries.clear();
                refreshSoon();
            }
        }
        /* the tracker detached meanwhile: its day's awards are added by the next sync */
        cloudReleased();
    }
    async function cloudRun(scope: string, login: CloudLogin): Promise<CloudEnd> {
        const got = await cloudRequest(login, 'GET', null);
        if (!cloudCurrent(scope, login)) return 'moved';
        if (!got || (got.status !== 200 && got.status !== 404)) return cloudRetryable(got) ? 'retry' : 'stop';
        const remote = got.status === 404 ? [] : cloudParse(got.text, scope);
        if (remote === null) return 'stop';
        const store = await ledger();
        if (!cloudCurrent(scope, login)) return 'moved';
        /* this ledger's newest awards, page by page (never the whole history at once) */
        const local: LmLiveAward[] = [];
        let before: string | null = null;
        do {
            const pg = await pageOf(store, scope, before, 500);
            for (const a of pg.awards) if (valid(a, scope)) local.push(a);
            before = pg.next;
        } while (before !== null && local.length < CLOUD_AWARDS);
        if (!cloudCurrent(scope, login)) return 'moved';
        const mine = new Set(local.map(a => a.id)), theirs = new Set(remote.map(a => a.id));
        await cloudAdd(store, scope, remote, mine);
        const union = new Map<string, LmLiveAward>();
        for (const a of remote) union.set(a.id, a);
        for (const a of local) if (!union.has(a.id)) union.set(a.id, a);
        const out = cloudKeep(scope, [...union.values()]);
        /* written only when it holds an award the record lacks; until the write is accepted the scope
         * is not synced (a read alone never makes it fresh while a write is due) */
        if (!out.kept.some(a => !theirs.has(a.id))) { keep(cloudSynced, scope, Date.now(), SCOPES_MAX); return 'done'; }
        if (!cloudCurrent(scope, login)) return 'moved';
        const put = await cloudRequest(login, 'POST', out.text);
        if (!put || put.status !== 200) return cloudRetryable(put) ? 'retry' : 'stop';
        keep(cloudSynced, scope, Date.now(), SCOPES_MAX);
        if (!cloudCurrent(scope, login)) return 'moved';
        /* the merged record the server answers (another device's awards written meanwhile); an older
         * server answers OK, which adds nothing */
        const merged = cloudParse(put.text, scope);
        /* (store.merge adds an id only when absent: the awards just added are not added twice) */
        if (merged && merged.length) await cloudAdd(store, scope, merged, mine);
        return 'done';
    }
    /* the staging switch (above): false for a malformed date or revision; ends any tracking now */
    function stage(date: string | null, revision = 1): boolean {
        if (date !== null && (typeof date !== 'string' || !/^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$/.test(date) || !Number.isSafeInteger(revision) || revision < 1)) return false;
        stageDay = date === null ? null : Object.freeze({ date, revision });
        closedDay = ''; retryAt = 0;
        void deactivate('stage');
        return true;
    }
    const daily: LmDailyApi = Object.freeze({ scope: scopeOf, summary, today, history, describe, badge, live, epoch: function () { return ledgerEpoch; } });
    W.LMLiveGame = Object.freeze({ spawn, reason: function () { return reason; }, stop: function () { return deactivate('stop').then(retired); }, profile, stage, daily });
})();
