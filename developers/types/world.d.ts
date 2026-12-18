/* The world update parsers: engine/core/world/world-cell-updates.js (checked). updateCells (agar.io,
 * Expanding Land, MultiOgar, protocol 6-10), garixUpdateCells, _handleSigmallyCellUpdate and
 * _lmCellIdentityScan read a world update (opcode 16) only after _lmWorldWalk walked it whole with the
 * record layout of its protocol family (_lmWuLay). Their methods sit on window.legendmod (LmConnection:
 * `this` is the connection, whose other fields stay `any`); spect.js walks its units' updates with
 * the same LM._lmWorldWalk. */

/* core/world/byte-reader.js (window.LmByteReader): a Uint8Array over the bytes of a packet with the
 * Node Buffer readers the packet parsers call; every read goes through a DataView (an offset past
 * the end throws a RangeError) */
interface LmByteReaderView extends Uint8Array {
    readUInt8(offset: number): number;
    readUInt16LE(offset: number): number;
    readUInt32LE(offset: number): number;
    readInt32LE(offset: number): number;
    /* spect.js reads the border (opcode 64) */
    readDoubleLE(offset: number): number;
    /* the cipher's write path (runtime-globals.js lmShiftMessage, LmCipherBuffer) */
    writeUInt8(value: number, offset: number): number;
}
/* the packet updateCells and _lmCellIdentityScan get: an LmByteReader over the packet's bytes (made by
 * packet-dispatcher.js / spect.js, no copy) */
type LmWuBuffer = LmByteReaderView;
/* a record layout of _lmWorldWalk (LM._lmWuLay): head bytes after the id up to and with the flags,
 * fl the flags byte in them, z a string after them (Sigmally), leg protocol 6-10 extras (no extended
 * flags byte), pre account id and nick colour before rgb (Garix), sec record sections (each ended by
 * id 0), eat0 / rem0 an id 0 may end the eat / remove list early. 0 or 1 each, except the counts. */
interface LmWuLayout {
    head: number; fl: number; z: number; leg: number; pre: number; sec: number; eat0: number; rem0: number;
}
interface LmWuLayouts { agar: LmWuLayout; legacy: LmWuLayout; garix: LmWuLayout; sigmally: LmWuLayout; }
/* a whole record as _lmWorldWalk hands it to onRec (one object, filled again for each record): the
 * id exactly as the packet carries it (a raw u32: on a spect.js connection not yet its CellId), the
 * flags and extended flags, and the packet offsets of the colour, skin, name and account id (-1:
 * absent) */
interface LmWuRecord {
    bodyOffset?: number; // fixed record body, after the raw cell ID
    id: number; flags: number; ext: number;
    rgb: number; skin: number; name: number; acc: number;
}
/* LM._lmCellIdentity (updateCells _lmIdMem, _lmCellIdentityScan): what the records of a cell said
 * last (its colour shown and the server's own, skin, name, account id), by its id on the main
 * connection */
interface LmCellIdentity {
    color: string | null;
    srv: string | null;
    skin: string | null;
    name: string;
    named: boolean;
    acc?: number | undefined;
    accKnown?: boolean;
}
/* the cell record updateCells is applying (LM._lmWuCur, _lmWuRecords: one object, filled again for
 * each record, nothing made per cell): its position (raw: before Rotate Map), size, flags and
 * extended flags, the protocol 6-10 owner id and cell type (-1: none), the colour it is shown with
 * and the server's own (rawServerColor: the colour its look is decided from), skin, name, account
 * id, its kind, its player's look, and the cell it updates (isNew: made by this record) */
interface LmWuCellRec {
    x: number; y: number; rawX: number; rawY: number; size: number;
    flags: number; ext: number; legacy: boolean; ownerID: number; cellType: number;
    color: string | null; serverColor: string | null; rawServerColor: string | null;
    skin: string | null; name: string; namePresent: boolean;
    accountID: number | undefined; accountPresent: boolean;
    isFood: number; isVirus: number; isEjected: boolean; isFriend: number;
    look: LmMbLook | null; cell: LmCell | undefined; isNew: boolean;
}
/* The phases of a world update's apply (agar-world-updates.js _lmUpdateCellsRun, after updateCells
 * walked the packet whole): the own ids and team colours of the packet, the eat records (true: an own
 * cell ate a virus), the cell records (the offset after their id 0), the remove list; and their steps */
interface LmConnection {
    /* the record layouts of _lmWorldWalk */
    _lmWuLay: LmWuLayouts;
    _lmWuCur?: LmWuCellRec;
    _lmWuOwnIds(): void;
    _lmWuTeamColours(): void;
    _lmWuEats(view: LmWuBuffer, offset: number, eatEventsLength: number, idMem: Map<number, LmCellIdentity> | null, elFx: boolean, _lqOwns?: boolean): boolean;
    _lmWuEat(eaterRawID: number, eaterID: LmCell | undefined, victimRawID: number, victimID: LmCell, elFx: boolean, _stageEats?: boolean): void;
    _lmWuEatEvents(eaterRawID: number, eaterID: LmCell | undefined, victimRawID: number, victimID: LmCell, victimWasPlayer: boolean | undefined, victimStartSize: number): void;
    _lmWuEatFx(eaterRawID: number, eaterID: LmCell | undefined, victimRawID: number, victimID: LmCell, victimWasPlayer: boolean | undefined, startX: number, startY: number, startSize: number): void;
    _lmWuRecords(view: LmWuBuffer, offset: number, idMem: Map<number, LmCellIdentity> | null, _lqTok?: number): number;
    /* a record's 0-ended text (a character a byte) and its UTF-8 reading */
    _lmWuText(view: LmWuBuffer, at: number): string;
    _lmWuUtf8(text: string): string;
    _lmWuRecIdentity(rec: LmWuCellRec, id: CellId, idMem: Map<number, LmCellIdentity> | null): void;
    _lmWuRecLook(rec: LmWuCellRec, id: CellId): void;
    _lmWuRecCell(rec: LmWuCellRec, id: CellId): LmCell;
    _lmWuRecApply(rec: LmWuCellRec, id: CellId, cell: LmCell): void;
    _lmWuRemovals(view: LmWuBuffer, offset: number, idMem: Map<number, LmCellIdentity> | null): void;
    _lmWuRemoveFx(cell: LmCell, id: CellId): void;
    _lmWuNearestEater(cell: LmCell, x: number, y: number, size: number): LmCell | null;
    /* #119: a fault while a whole update is applied (updateCells): its deletions, the resync request */
    _lmWuFault(view: LmWuBuffer, offset: number, rem: number, lay?: LmWuLayout): void;
    _lmLqDropTx(sock: LmConnection['socket'], seq: number, world: LmConnection['indexedCells'], lqRt: any, lqMt: number): void;
    _lmWuFaultDrop(id: CellId, eaten: boolean, idMem: Map<number, LmCellIdentity> | null, pool: boolean): number;
    /* #146 LM-COMBO-WORLD-REENTRY: still the socket and connection generation an update was received on */
    _lmWuSame(sock: LmConnection['socket'], seq: number, world?: LmConnection['indexedCells']): boolean;
    /* 1 once the eats of the update being applied are (_lmWuFault reads it) */
    _lmWuStep?: number;
    /* the last _lmWuFault console line (at most one each 5 s) */
    _lmWuFaultAt?: number;
    /* whose 5 s that is (#146 LM-B53 pass 14a): the Expanding Land connection (_connectSeq) that was asked
     * for a resync, -1 for a connection that is not asked (replay, other servers) */
    _lmWuFaultKey?: number;
    _lmWuFaultTryAt?: number;
    _lmWuFaultTryKey?: number;
}
/* LM.Waves (sendWaves / changeWaves; drawn by render drawWaves): a team wave on the map */
interface LmWave {
    x: number; y: number; time: number; color: string;
    wavelength: number; sender: unknown; moreAnimation: unknown;
    /* a team member's wave (app-ppv7.js): 1 received, 2 counted as drawn (render-2d-map.js) */
    _lmTeam?: number;
}
/* getLineSplitSettings: the Line split settings, clamped */
interface LmLineSplitSettings { splits: number; delay: number; hold: number; spokes: number; }
/* a multibox unit's own cells' smallest / biggest mass and their recalculation (recalculatePlayerMass,
 * compareCells, updateMultiboxUnitPositions): LmMbUnit's (Spect, engine/spect.js, checked) */
/* core/world/frame-step.js (checked): what the world frame step (lmWorldFrameStep) reads and writes
 * of the renderer (drawRender): the camera it moves (setView) and reads for the view box, and the
 * chat lookup it fills (lmWorldChatLookup) */
type LmFrameView = Pick<DrawRender, 'setView' | 'camX' | 'camY' | 'scale' | 'canvasWidth' | 'canvasHeight' | '_chatLookup' | '_chatAnchors'>;
/* core/world/frame-step.js: the fields of the connection the world frame step reads and writes */
interface LmConnection {
    /* Date.now() of the last frame (lmWorldFrameStep); 0 before the first one */
    time: number;
    /* the time the cells are moved to this frame (moveCell): the frame's
     * requestAnimationFrame timestamp on the Date.now() clock, never past time; time without one */
    _lmMoveT?: number;
    /* the server's view centre (opcode 17, or the multibox frame's centre) */
    viewX: number;
    viewY: number;
    /* this frame's processing box (drawn frame): the screen's box, set right after the camera moved, then grown
     * by the server views that overlap it (calMinMax). Cells inside it keep moving their jelly (isInView) */
    camMinX: number;
    camMinY: number;
    camMaxX: number;
    camMaxY: number;
    /* #253 ROOT-A09-07: this frame's visible box (drawn frame): the part of the world on screen, never grown.
     * Readers that mean what is shown (the audio pan's width, a chat bubble's on-screen piece) read this */
    screenMinX: number;
    screenMinY: number;
    screenMaxX: number;
    screenMaxY: number;
    /* the game mode with its leading ':' (e.g. ':ffa', ':party', ':expandingland'); '' while not
     * known. Readonly: its one writer is lmSetGameMode (world-state.js, through LmGameModeWrite) */
    readonly gameMode: string;
    getCursorPosition(): void;
    sortCells(): void;
    compareCells(): void;
}
interface Window {
    /* the loaded flag of engine/core/world/frame-step.js */
    _lmCore_world_frame_step?: boolean;
    /* the loaded flag of engine/core/world/el-teams.js */
    _lmCore_world_el_teams?: boolean;
}

/* ---- the page globals engine/core/world, protocols and replay write (TYPE-W1), with their writer ---- */
/* window._lmJellyTrig (cell-jelly.js): the cos/sin table of a jelly outline, by its point count */
interface LmWorldJellyTrig { c: Float64Array; s: Float64Array; }
/* window._lmTimedEventState (economy-handlers.js, agar-auth.js resets it): a timed event of the
 * official servers (hourly bonus, daily quest ...) by its id: when it was received and is ready */
interface LmTimedEventEntry {
    eventId: string; nextAvailableInSeconds: number; receivedAt: number; readyAt: number; raw: unknown;
}
/* window._lmVanillaSkinResolverCache (world-cell-updates.js): the flag and free-skin lookups, built
 * again when their source arrays change */
interface LmVanillaSkinResolverCache {
    flagSource: unknown; freeSource: unknown; flagsLength: number; freeLength: number;
    vmap: Record<string, string> | null;
    flags: Record<string, boolean>; free: Record<string, string>;
    /* _lmNameVanillaSkin: the agar.io skin of each name asked (null: none), at most 2000 */
    names: Map<string, LmNameVanillaSkin | null>;
}
/* the agar.io skin a name itself gives (world-cell-updates.js _lmNameVanillaSkin): url as resolved,
 * key as the skins map keeps it (checkSkinURL), id and kind of its configuration entry */
interface LmNameVanillaSkin { url: string; key: string; id: string; kind: 'flag' | 'free' | 'map'; }
/* window._lz4wasm (ws-codec.js): the LZ4 WebAssembly decoder (LmLz4Exports) and its buffers */
interface LmLz4Wasm { decode(compressedSize: number, outputSize: number): number; srcPtr: number; dstPtr: number; mem: Uint8Array; }
/* window._friendListData (proto-account.js): the friend list of the official account */
interface LmFriendListData { friends: LmProtoFields[]; totalOnline: number; }
/* window._SenpaModule (the Senpa WASM client script protocols/senpa.js loads): its socket and buffers */
interface LmSenpaModule {
    create?(url: string, onOpen: (a: unknown) => void, onClose: (a: LmSocketClose) => void,
        onMessage: (a: ArrayBuffer) => void, onError: (a: unknown) => void): WebSocket;
    _alloc?(slot: number, data: unknown): void;
}
interface Window {
    /* the loaded flags of their files */
    _lmCore_cell_model?: boolean;
    _lmCore_economy_handlers?: boolean;
    _lmCore_packet_dispatcher?: boolean;
    _lmCore_profiler?: boolean;
    _lmCore_profiler_net?: boolean;
    _lmCore_world_cell_updates?: boolean;
    _lmCore_world_state?: boolean;
    _lmCore_ws_client?: boolean;
    _lmCore_replay_runtime?: boolean;
    /* world-state.js (function declarations): the one writers of legendmod.gameMode and
     * legendmod.isLegendWorld; each returns whether the value changed */
    lmSetGameMode(mode: string, why: string, also?: ReadonlyArray<'master' | 'app'>): boolean;
    lmSetLegendWorld(on: boolean, why: string, conn?: { readonly isLegendWorld?: boolean | undefined } | null): boolean;
    /* packet-dispatcher.js: the packets in the current recording (ws-replay.js and runtime-globals.js
     * set 0), its bytes and the byte count of the next budget check */
    catholicCalculator: number;
    _lmRecSlotBytes: number;
    _lmRecChkAt: number;
    /* ws-replay.js: the window.RecordedProtocol key of the recording now (null: this connection is not
     * recorded; unset until the first connection; modules/practice.js clears it while it plays and
     * puts back what it saved, unset included) */
    temporaryRecordedProtocol?: string | null | undefined;
    /* the official account (proto-account.js, packet-dispatcher.js; agar-auth.js and agar-identity.js
     * set and clear it too): UID, payment UID (social id, avatar, level, XP, the Expanding Land UID:
     * app-core.d.ts) */
    agarioUID: string;
    agarioEncodedUID: string;
    /* proto-account.js: logged in on the realm (agar-auth.js, master-client.js clear it) */
    loggedIn?: boolean;
    /* proto-account.js: the account's VIP subscription (agar-auth.js deletes it) */
    _lmHasVIPSubscription?: boolean | undefined;
    /* proto-account.js: the login response came, when, with leagues info, from the official servers */
    _lw_protobuf102Received?: boolean;
    _lmLoginResponseAt?: number;
    _lmLoginHasLeaguesInfo?: boolean | undefined;
    _wasLoggedInOfficial?: boolean;
    /* proto-account.js: the league responses, one accepted-snapshot commit per week (#232 ARCH-06,
     * _lmCommitLeaguesSnapshot; the legacy bridge config-economy.js stores its untyped rows; the account resets clear
     * them) and the pass; lastLeaguesResponse and _friendListData: accessors of agar-identity.js, written through
     * lmIdentitySet (STATE-9b) */
    lastLeaguesResponse: LmLeaguesInfoDetail | null;
    lastWeekLeaguesResponse: LmLeaguesInfoDetail | null;
    lastLeaguesPassUpdate: LmProtoFields | null;
    _friendListData: LmFriendListData | null;
    /* proto-account.js: the last server disconnect (#80 C4), read by master.onDisconnect */
    _lmLastDisconnect?: LmLastDisconnect | null;
    /* proto-account.js / packet-dispatcher.js: the agar.io config version path ('v15/<id>/') */
    agarversion: string;
    /* economy-handlers.js and proto-account.js: the timed events and their timers */
    _lmTimedEventState: Record<string, LmTimedEventEntry>;
    hourlyBonusFinalTimer: number;
    coinsTimer: number | null;
    dailyQuestTimer: number | null;
    /* proto-economy.js: the potions not ready (by slot), the video ad reward token and its timeout */
    _lmPotionNotReady?: Record<string, number>;
    videoAdRewardToken?: string;
    _adRewardTimeout?: number | null;
    /* proto-arena.js: the Game Over stats asked for */
    _forceGameOverStats?: boolean;
    /* proto-arena.js: the last Game Over message (economy/challenges.js evaluates its gameSessionStats) */
    _lmLastGameOverField?: LmProtoFields;
    /* packet-dispatcher.js: Date.now() of the Expanding Land Game Over packet */
    _elGameOverPacketAt?: number;
    /* packet-dispatcher.js / ws-codec.js: the keys of the connection */
    generatedProtocolKey?: number;
    generatedClientKey?: number;
    /* packet-dispatcher.js: the hourly coin dig and the UID check ran once */
    callEveryFullHourCoinDig?: boolean;
    checkOneTheUID?: boolean;
    /* packet-dispatcher.js: the last packet of each opcode, kept for the console (debugging) */
    testobjects?: DataView;
    testobjectsOpcode5?: DataView; testobjectsOpcode17?: DataView; testobjectsOpcode18?: DataView;
    testobjectsOpcode49?: DataView; testobjectsOpcode53?: DataView; testobjectsOpcode65?: DataView;
    testobjectsOpcode85?: DataView; testobjectsOpcode87?: DataView; testobjectsOpcode99?: DataView;
    /* packet-dispatcher.js: the account response (opcode 102) as text, which the agar.io parse reads */
    testobjects2?: string;
    testobjectsOpcode101?: DataView; testobjectsOpcode103?: DataView; testobjectsOpcode104?: DataView;
    testobjectsOpcode112?: DataView; testobjectsOpcode114?: DataView; testobjectsOpcode118?: DataView;
    testobjectsOpcode131?: DataView; testobjectsOpcode160?: DataView; testobjectsOpcode161?: DataView;
    testobjectsOpcode176?: DataView; testobjectsOpcode177?: DataView; testobjectsOpcode178?: DataView;
    testobjectsOpcode179?: DataView; testobjectsOpcode180?: DataView; testobjectsOpcode226?: DataView;
    testobjectsOpcode241?: DataView; testobjectsOpcode242?: DataView; testobjectsOpcode253?: DataView;
    testobjectsOpcode254?: DataView; testobjectsOpcode255?: DataView;
    /* packet-dispatcher.js: the last opcode 102 message of each type (window._lmPbNode's reader) */
    testobjects1021?: unknown; testobjects10210?: unknown; testobjects10211?: unknown; testobjects10212?: unknown;
    testobjects10213?: unknown; testobjects10214?: unknown; testobjects10215?: unknown; testobjects10216?: unknown;
    testobjects10220?: unknown; testobjects10221?: unknown; testobjects10222?: unknown; testobjects10230?: unknown;
    testobjects10231?: unknown; testobjects10232?: unknown; testobjects10233?: unknown; testobjects10234?: unknown;
    testobjects10240?: unknown; testobjects10241?: unknown; testobjects10242?: unknown; testobjects10244?: unknown;
    testobjects10245?: unknown; testobjects10247?: unknown; testobjects10250?: unknown; testobjects10254?: unknown;
    testobjects10255?: unknown; testobjects10260?: unknown; testobjects10261?: unknown; testobjects10262?: unknown;
    testobjects10263?: unknown; testobjects10264?: unknown; testobjects10265?: unknown; testobjects10266?: unknown;
    testobjects10267?: unknown; testobjects10268?: unknown; testobjects10269?: unknown; testobjects10270?: unknown;
    testobjects10271?: unknown; testobjects10272?: unknown; testobjects10273?: unknown; testobjects10274?: unknown;
    testobjects10275?: unknown; testobjects10276?: unknown; testobjects10277?: unknown; testobjects10278?: unknown;
    testobjects10279?: unknown; testobjects10280?: unknown; testobjects10281?: unknown; testobjects10282?: unknown;
    testobjects10283?: unknown; testobjects10290?: unknown; testobjects102100?: unknown; testobjects102101?: unknown;
    testobjects102102?: unknown; testobjects102103?: unknown; testobjects102104?: unknown; testobjects102105?: unknown;
    testobjects102110?: unknown; testobjects102111?: unknown; testobjects102112?: unknown; testobjects102113?: unknown;
    testobjects102114?: unknown; testobjects102115?: unknown; testobjects102116?: unknown; testobjects102117?: unknown;
    testobjects102118?: unknown; testobjects102120?: unknown; testobjects102121?: unknown; testobjects102122?: unknown;
    testobjects102123?: unknown; testobjects102124?: unknown; testobjects102125?: unknown; testobjects102130?: unknown;
    testobjects102132?: unknown; testobjects102141?: unknown; testobjects102142?: unknown; testobjects102143?: unknown;
    testobjects102145?: unknown; testobjects102146?: unknown; testobjects102147?: unknown; testobjects102150?: unknown;
    testobjects102151?: unknown; testobjects102152?: unknown; testobjects102160?: unknown; testobjects102170?: unknown;
    testobjects102171?: unknown; testobjects102180?: unknown; testobjects102181?: unknown; testobjects102182?: unknown;
    testobjects102183?: unknown; testobjects102184?: unknown; testobjects102185?: unknown; testobjects102186?: unknown;
    testobjects102default?: unknown;
    /* native-proto.js: takes the oldest pending league request of a type (league-modal.js asks) */
    _lmTakePendingLeagueRequest: (type?: number, queueType?: number) => number;
    /* native-proto.js (#227 R08): until when a request of that week stays pending (0: none); leagues-modal.js
     * sends no second request of a week before (optional: that window also runs without the engine) */
    _lmLeaguePendingUntil?: (type: number) => number;
    /* proto-account.js (#227): unrequested 131 replies dropped so far (a debug count) */
    _lmLeaguesUnrequestedDropped?: number;
    /* native-proto.js: Date.now() when the agar.io ping started */
    agarpingstarted?: number;
    /* native-proto.js: the protobuf envelope type (Data) of the official messages; undefined when the
     * page has no protobufjs (the readers check it) */
    mesega: LmProtobufType<LmProtoEnvelope> | undefined;
    /* native-proto.js: inflates an envelope's compressedData and decodes the message under it (spect.js
     * tests it, as native-proto.js may not have run; proto-account.js calls it once a reply came) */
    decodeCompressedMobileData: (bytes: Uint8Array | ArrayBuffer, stillValid?: () => boolean, options?: { optional?: boolean }) => Promise<LmProtoMessage>;
    /* cell-model.js: the cell constructor (ogarbasicassembly); spect.js makes its cells with it */
    legendmod1: LmCellConstructor;
    /* sigmally.js, packet-dispatcher.js, private-world-updates.js: the shared UTF-8 decoder */
    _textDecoderSIMD?: TextDecoder;
    /* ws-client.js: the protocol and client version a custom server asks (0: default) */
    customProtol: number;
    customClient: number;
    /* ws-client.js: a change to a private server runs (agar-auth.js clears it) */
    _isChangingToPrivateServer?: boolean;
    /* ws-client.js: the spectate notification shows once per connection */
    announceSpectNotifOnce?: boolean;
    /* protocols/senpa.js: the Senpa WASM client (its script sets _SenpaModule), its load and the tab id */
    _SenpaModule?: LmSenpaModule;
    _senpaModuleLoad?: Promise<void> | null;
    _senpaTid?: string;
    /* ws-codec.js: the LZ4 WebAssembly decoder and its load */
    _lz4wasm?: LmLz4Wasm;
    _lz4wasmLoading?: boolean;
    /* core/world/byte-reader.js: the packet byte reader (the Uint8Array signature) and its loaded flag */
    LmByteReader: new (buffer: ArrayBufferLike, byteOffset?: number, length?: number) => LmByteReaderView;
    _lmCore_byte_reader?: boolean;
    /* ws-codec.js, runtime-globals.js: integrity off (set from the console or a userscript) */
    disableIntegrity?: boolean;
    /* the protocol inventory (profiler.js) records (set from the console or a test) */
    _lmProtocolAuditEnabled?: boolean;
    /* ws-spawn.js: the nick of the last join */
    Bufferdata?: string;
    /* engine/captcha.js: the reCAPTCHA v2 widget and the cookie check passed (ws-spawn.js reads it) */
    captchawidget?: number;
    cookieCaptchaOK?: boolean;
    /* the smart bots answer limited (set from a userscript) */
    smartbotslimited?: boolean;
    /* world-init.js: the target distance of the connection */
    targetDistance?: number;
    /* world-cell-updates.js: the vanilla skin lookups (the last nick with a skin: app-core.d.ts) */
    _lmVanillaSkinResolverCache?: LmVanillaSkinResolverCache;
    /* cell-model.js: the cell index helpers (spect.js uses them) */
    lmCellIdx?: LmSpectIdx;
    /* cell-model.js: the virus outline tables (made at the first virus drawn), the animated-cell timing (Date.now() / 1000, the
     * frame hour) and the video skins known */
    _virusSinTable: Float32Array;
    _virusCosTable: Float32Array;
    abam?: number;
    abah?: number;
    testAnimCell?: boolean;
    _lmVideoUrlCache?: Map<string, boolean>;
    /* voice/camera-skins.js (#245): the live camera skins (absent: that optional module did not load) */
    LmCameraSkins?: LmCameraSkinsApi;
    LmCameraSkinsHost?: LmCameraSkinsHost;
    /* engine/core/app/video-skins.js (#253 ROOT-A14-10): a stream-owned element whose stream ended leaves the registry now */
    lmVideoSkinRetire?: (url: string, v?: HTMLVideoElement | null) => boolean;
    lmVideoSkinLend?: (url: string, v: HTMLVideoElement) => void;
    /* cell-jelly.js: the outline tables by point count and the point pool */
    _lmJellyTrig?: Record<number, LmWorldJellyTrig>;
    _lmJellyPointPool?: LmJellyView[];
    /* cell-jelly.js: the state of the jelly wave's jitter (mulberry32), seeded from Math.random() when
     * absent: a test that sets Math.random empties it to replay the same jitter */
    _lmJellyRnd?: Int32Array | undefined;
    /* leaderboard.js: the Legend Mod team nicks and their skins (app-skin-lookup.js) */
    teammatelegendmodnicks?: string[];
    _lmTeamSkins?: LmTeamSkins;
    /* profiler.js: the defaults of the settings, put on the top window */
    defaultSettings?: Record<string, unknown>;
    /* profiler.js (and spect.js): an action of the console (feed, split ...) */
    sendAction?: (action: number) => void;
    /* profiler.js: the client profiler's console commands */
    toggleClientProfilerHUD?: () => void;
    printClientProfile?: () => void;
    startProfile?: (label?: string) => void;
    stopProfile?: (label?: string) => void;
}

/* Opt-in developer capture: absent during normal gameplay. Only numeric input fields are kept. */
type LmPhysicsInput = [number, 16 | 17 | 21, number?, number?];
interface LmPhysicsTrace {
    onReceive(conn: LmConnection): void;
    afterReceive(conn: LmConnection): void;
    beforeSend(conn: LmConnection, message: DataView): LmPhysicsInput | null;
    afterSend(conn: LmConnection, input: LmPhysicsInput): void;
}
/* the trace file of developers/physics-lab/capture.js stop() (read by measure-replay.js --trace) */
interface LmPhysicsTraceFile {
    version: 1; protocol: 'agario'; clock: 'performance.now receive callback';
    packetCount: number; firstIndex: number; replayPrefixSha256: string;
    reason: string | null; missingReceiveCount: number;
    packetTimes: Array<[number, number]>; inputs: LmPhysicsInput[];
}
type LmPhysicsCaptureStatus = { active: false } |
    { active: boolean; packets: number; inputs: number; missingReceiveCount: number; reason: string | null };
interface LmPhysicsCaptureController {
    start(): { firstIndex: number };
    stop(): Promise<LmPhysicsTraceFile>;
    download(): Promise<{ packetCount: number; inputs: number; reason: string | null }>;
    discard(): void;
    status(): LmPhysicsCaptureStatus;
}
/* developers/physics-lab/capture.js, loaded on demand from the console (never by the client) */
interface LmPhysicsLab {
    createCapture(win: Window): LmPhysicsCaptureController;
    capture: LmPhysicsCaptureController;
}
interface Window {
    LMPhysicsCapture?: LmPhysicsTrace | undefined;
    LMPhysicsLab?: LmPhysicsLab | undefined;
}
