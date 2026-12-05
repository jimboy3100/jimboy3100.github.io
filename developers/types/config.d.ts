/* Settings and config area: engine/core/settings (map-settings.js, theme-presets.js, settings-theme.js),
 * engine/core/agar-config (config-economy.js, agar-identity.js, agar-auth.js) and engine/master
 * (master-config.js, master-client.js, master-oauth.js). The gameplay settings themselves are
 * settings.d.ts + settings.generated.d.ts. */

/* jQuery (vendor/jquery): the page's own copy, untyped (no @types/jquery here). Compatibility
 * boundary: every call through $ is any. */
declare var $: any;

/* window.legendmod and window.application by their bare names (the page's globals) */
declare var legendmod: LmConnection;
declare var application: LmApplication;

/* LM_MB_MAX_PLAYERS, the most Multibox players with P1: engine/core/multibox/mb-players.js (checked) */

/* old IE / Edge: the language of the system (map-settings.js reads it after navigator.language) */
interface Navigator { userLanguage?: string; }
/* map-settings.js: an implicit global (no var), kept for scripts */
declare var userLanguage: string | undefined;

/* Untrusted stored/imported settings: keys and values are not yet schema-validated.
 * Preserve unknown legacy keys until the existing owning migration decides what to do. */
type LmStoredSettings = Record<string, unknown>;

/* Death recap (modules/deathrecap.ts): public surface and its existing developer hooks. */
/* nick: null when the recap knows no name (modules/deathrecap.ts killerNow); lmKillerShown reads String(r.nick || '') */
interface LmRecapKiller { exact: boolean; virus: boolean; nick: string | null; }
interface LmRecapRing {
    cap: number; len: number; head: number; t: Float64Array; m: Float64Array;
    c: Uint16Array; p: Int32Array; nn: Array<string | null>; nm: Float64Array;
}
interface LmRecapEventView {
    type: string; t: number; t2: number; a: number; peak: number;
    nick: string | null; near: string | null; v: boolean;
}
interface LmRecapEvent extends LmRecapEventView { low: number; }
interface LmRecapStep {
    kind: string; t: number; s?: number; m?: number; c?: number; a?: number;
    pct?: number; nick?: string | null; virus?: boolean; exact?: boolean;
    score?: number; pkt?: number;
}
interface LmRecapSummary {
    steps: LmRecapStep[]; spark: number[]; first: number; deathAt: number;
    slot: string | null; killer: LmRecapKiller | null; player: number;
}
interface LmRecapCardTheme {
    mc?: string; pc?: string; pc2?: string; tc?: string; tc2?: string;
}
interface LmDeathRecapApi {
    sync(): void;
    eat(eater: LmCell, victim: LmCell, eaterMine: boolean, victimMine: boolean | undefined, vSize: number): void;
    card(modal: HTMLElement | null | undefined, theme: LmRecapCardTheme | null | undefined): void;
    last(): LmRecapSummary | null;
    lastOf(slot: number): LmRecapSummary | null;
    killer(): LmRecapKiller | null;
    _pure: {
        fmtNum(n: unknown): string;
        makeRing(cap: number): LmRecapRing;
        ringPush(r: LmRecapRing, t: number, m: number, c: number, p: number, nick: string | null, nmass?: number): void;
        sampleAt(r: LmRecapRing, t: number): number;
        peakSince(r: LmRecapRing, since: number): number;
        lossCheck(peak: number, mass: number, pct: number, minAbs?: number): number;
        attribute(events: Array<LmRecapEventView | null | undefined>, t0: number, t1: number): { nick: string | null; virus: boolean; a: number } | null;
        summarise(r: LmRecapRing, events: Array<LmRecapEventView | null | undefined>, deathAt: number, killer: LmRecapKiller | null, opt?: { span?: number; maxMid?: number }): LmRecapStep[];
        stepText(st: LmRecapStep): string;
        stepLabel(st: LmRecapStep): string;
    };
    _test: {
        tick(): void;
        onSpawn(e?: LmEventMap['spawn']): void;
        onDeath(e?: LmEventMap['death']): void;
        onPlayerDied(e?: LmEventMap['playerDied']): void;
        build(): LmRecapSummary | null;
        sample(t: number, m: number, c: number, nick?: string | null): void;
        event(type: string, t: number, a?: number, nick?: string | null, peak?: number): LmRecapEvent;
        reset(): void;
    };
}
declare var LMDeathRecap: LmDeathRecapApi;
/* lmKillerShown: the killer shown by the Game Over card; mass null when not known */
interface LmKillerShown { nick: string; virus: boolean; mass: number | null; }

/* a player profile (map-settings.js `profiles`, ogarioPlayerProfiles) */
interface LmPlayerProfile { nick: string; clanTag: string; skinURL: string; color: string; }
/* an entry of the old Skin collections (lmSkinCollections.items[link]): folder, tags, favourite */
interface LmOldSkinItem { f?: unknown; t?: unknown; s?: unknown; }

/* LM_EXPORT_KEYS: a stored key the settings export carries; type 'o' an object, 'a' an array,
 * 's' plain text of at most max characters (re: its form) */
interface LmExportKeyBase {
    key: string;
    /* the import removes it when the export has none */
    clear?: boolean;
    /* read from an older export, never written to a new one */
    importOnly?: boolean;
    /* only these fields are exported / imported (the device keeps the others) */
    only?: readonly string[];
}
type LmExportKey = (LmExportKeyBase & { type: 'o' | 'a' }) | (LmExportKeyBase & { type: 's'; max: number; re?: RegExp });

/* the FB friends list (LM.fbOnline, opcode 5): server entries, any other field is the server's */
interface LmFbFriend { id: unknown; [key: string]: unknown; }

/* engine/core/ui/gui-context-chat.js: 12345 -> "12.3k" (a number up to 999 comes back as it is) */

/* master-config.js: the agar.io master headers (window.LMagarioheaders), from EnvConfig or the shipped values */
interface LmAgarHeaders {
    fb_app_id: string | number;
    gplus_client_id: string;
    master_url: string;
    endpoint_version: string;
    proto_version: string;
    client_version: number;
    client_version_string: string;
    protocolVersion: number;
}
/* Raw GameConfiguration envelope (window.LMGameConfiguration, window.GameConfiguration). A truthy
 * gameConfig is the historical acceptance criterion, not proof of a section-map schema: every raw
 * section and metadata field stays unknown (config-index.js, config-economy.js check what they read). */
interface LmGameConfiguration {
    [key: string]: unknown;
    gameConfig?: unknown;
}
/* master-config.ts getInfo: the /info JSON response (regions and totals) */
interface LmMasterInfoRegion { numPlayers: number; numRealms: number; avgPlayersPerRealm: number; }
interface LmMasterInfo { regions: Record<string, LmMasterInfoRegion>; totals: { numPlayers: number }; }
/* master-config.js _lmRememberMonitorProfile: the logged-in social profile for the Player Monitor
 * (in memory only) */
interface LmMonitorProfile { provider: string; id: string; token?: string; first?: string; last?: string; }
/* window.master (master-client.ts): the agar.io master REST client. Required fields are initialized
 * by master-client.ts; optional fields are genuinely lazy or written by other owners (do not
 * initialize them just for the types). The disconnect context carries the socket identity only. */
interface LmMasterPendingConnection { ws: string; generation: number; }
interface LmMasterDisconnectContext {
    ws?: string | null;
    connectSeq?: number | null | undefined;
    socket?: unknown; /* identity comparison only */
    clientOutdated?: boolean;
}
/* master-client.ts setRegionCopies (STATE-8): the region copies it writes, and an object with a region
 * (application) */
type LmRegionCopy = 'launch' | 'app' | 'list' | 'master';
interface LmRegionHolder { region: string; }
/* window.region as its one writer (setRegionCopies, 'launch') sees it: on Window it is readonly */
interface LmRegionLaunch { region: string | null | undefined; }
interface LmMaster {
    ws: string | null;
    serverIP: string | null;
    endpoint: string | null;
    region: string;
    gameMode: string;
    partyToken: string;
    findingServer: number;
    curValidFindServer: number;
    backoffPeriod: number;
    intentionalDisconnect: boolean;
    connectionActive: boolean;
    pendingConnection: LmMasterPendingConnection | null;
    findServerTimer: number | null;
    connectionGeneration: number;
    authGeneration: number;
    _lmDirectGen: number | null;
    _lmDirectWs: string | null;
    _lmRealmTries: number;
    _lmRealmToasted: boolean;
    _lmRealmTimer: number | null;
    regionNames: Record<string, string>;
    context: string | null;
    accessToken: string | null;
    clientVersion: number;
    clientVersionString: string;
    xsupportprotoversion: string;
    protocolVersion: number;
    master_url_http: string;
    _lmFindGen?: number | null;
    _lmFindAttempts?: number;
    _lmFindGaveUp?: boolean;
    _lmVersionRefetched?: boolean;
    _lmPartyRejoinTries?: number;
    _lastConnectAt?: number;
    _unexpectedFails?: number;
    _reason3Retried?: boolean;
    _lwReconnectingTimer?: number | null;
    reconnectReason?: string;
    _tokenTime?: number;
    _tokenRefreshTimer?: number | null;
    _lmMonitorProfile?: LmMonitorProfile | null;
    accessTokenFB?: string | null;
    accessTokenGPlus?: string | null;
    accessTokenFBAt?: number;
    accessTokenGPlusAt?: number;
    fbUsers?: LmFbFriend[];
    token?: string | null;
    GameConfiguration?: LmGameConfiguration | null;
    getClientVersion(): void;
    setClientVersion(clientVersion: unknown, serverVersion: string): void;
    setxsupportprotoversion(serverVersion: string): void;
    setProtocolVersion(serverVersion: string): void;
    parseClientVersion(value: unknown): number | null;
    getRegionCode(): void;
    setRegionCode(segment: string): void;
    setRegion(region: string, reconnect?: boolean): void;
    setRegionCopies(region: string | null | undefined, to: LmRegionCopy[], app?: LmRegionHolder): void;
    setServerToken(token: string): void;
    checkRegion(): void;
    refreshRegionInfo(): void;
    getRegionNames(): void;
    setGameMode(mode: string, reconnect?: boolean): void;
    applyGameMode(mode: string): void;
    handleChangeMode(): void;
    findServer(region?: string | null, mode?: string | null, generation?: number | null): void;
    _lmFindGiveUp(generation: unknown): boolean;
    setRequestMsg(region: unknown, mode: unknown, token?: unknown, friends?: unknown): Uint8Array;
    makeMasterRequest(path: string, data: unknown, callback: (reply: unknown) => void,
        onError?: (xhr: unknown, status: string, errorThrown: string) => void, type?: string | null): void;
    makeMasterSimpleRequest(key: string, dataType: string, success: (reply: unknown) => void, error?: () => void): void;
    createParty(): void;
    joinParty(token?: string | null, options?: LmPartyJoinOptions): boolean | void;
    _lmPartyJoinFailed(previousMode?: string): void;
    setPartyState(value: string): void;
    connect(endpoint: unknown, generation?: number | null): void;
    reconnect(sameServer?: boolean, reason?: string): boolean;
    _lmNextAuthGen(): number;
    _lmResetRealmRecovery(clearGiveUp?: boolean): void;
    _lmSupersede(url?: string): void;
    _lmShowRealmStopToast(hasAuth?: boolean): void;
    onConnect(): void;
    onDisconnect(info?: LmMasterDisconnectContext | null): void;
    recaptchaRequested(): void;
    sendRecaptchaResponse(token: string): void;
    notifyToken(token: string): void;
    _lmPlayReconnect(reason: string): void;
    setNick(): boolean;
    spectate(): void;
    updatePartyToken(): void;
    checkHash(): void;
    checkPartyHash(): '' | boolean;
    replaceHistoryState(name: string): void;
    facebookLogin(): void;
    doLoginWithFB(token: string): void;
    doLoginWithGPlus(token: string): void;
    _lmEndDiscordLogin(prevContext: string | null): string | null;
    _reloginOnProviderSwitch(prevContext: string | null): void;
    _startTokenRefresh(): void;
    refreshSocialToken(force?: boolean, onDone?: (ok: boolean) => void): void;
    login(): void;
    logout(): void;
    setUI(): void;
    init(): void;
    findFacebookFriends(): void;
}
declare var master: LmMaster;

/* config-challenges.js evaluateAgarChallenges / getAgarChallengeMetric: what the game-over screen knows
 * besides the server's stats */
interface LmChallengeContext { gameEnded?: boolean; finalLevel?: unknown; [key: string]: unknown; }
/* agar-config/agar-actions.js (checked): a GameConfiguration section by name (server JSON) */
declare function getAgarConfigSection(name: string): unknown;
/* agar-actions.js defines these on window; called bare inside autoRandomPotionDigger and initTilt / stopTilt (agar-actions.js) / getOfficialAgarXpState (app/xp-panel.js) (`let` keeps window.* typed as before for other files) */
declare let openPotion: (slot: number | string, isUserAction?: boolean) => boolean | void;
declare let brewPotion: (slot: number | string) => boolean | void;
declare let TweenMax: { to(target: unknown, duration: number, vars: { rotationY?: number; rotationX?: number; transformPerspective?: number; transformOrigin?: string; ease?: unknown }): unknown } | undefined;
declare let Expo: { easeOut?: unknown };
interface LmAgarApp {
    storageInfo?: { userInfo?: { xpNeeded?: unknown } | null } | null;
    API?: LmMiniclipApi | null;
}
declare let agarApp: LmAgarApp;

/* Observed MiniclipAPI capability surface; the official SDK is external, may
 * load late, and varies by version. Do not equate this with the Legend Mod master.
 * Returns remain unknown until their owning consumer interprets them. */
interface LmMiniclipLegacyLogin { access_token: string; expires_in: number; }
interface LmMiniclipApi {
    showNickDialog?: (duration: number) => unknown;
    openShop?: () => unknown;
    showFreeCoins?: () => unknown;
    showGifting?: () => unknown;
    showQuests?: () => unknown;
    setRegion?: (region: string) => unknown;
    setNick?: (nick: string) => unknown;
    reconnect?: () => unknown;
    setProfilePicture?: (url: string) => unknown;
    setSocialId?: (id: string) => unknown;
    doLoginWithGPlus?: (payload: LmMiniclipLegacyLogin) => unknown;
    getCachedDataLeague?: () => unknown;
    getLeaguesPrizes?: (league: string, total: number) => unknown;
    getUserInfo?: () => unknown;
    getPriceForPotionSkip?: (secs: number, productId: string, slot: number) => unknown;
    _server?: { status: string } | null;
    onConnect?: () => void;
    onConnect2?: () => void;
}
declare var MC: LmMiniclipApi | null | undefined;
/* agar-auth.js: a Discord login result (the Expanding Land callback relays it; acceptDiscordUser checks
 * id, token and the nonce before it is used) */
interface LmDiscordUser { id: string; token: string; username: string; globalName?: string | null; avatar?: string | null; nonce?: unknown; }

/* engine/core/settings/theme-presets.js is checked: its API (displayText, _lmCssVal/Num/Url,
 * lmThemeEffective, _lmThemeOv, LM_THEME_DEFAULTS/SCHEMA, lmThemeValue, graphicMenus,
 * indicatorMenus, the Expanding Land teams board and chat helpers) is typed by its own JSDoc, as is
 * the death FX of engine/core/render/render-pixi-deathfx.js. The types it uses:
 * [min, max, step] (step 0: any value), { choices } or { color: true }; every kind can be asked for
 * choices and color (lmThemeValue: rule.choices, rule.color) */
type LmThemeRule =
    | (readonly [number, number, number] & { readonly choices?: undefined; readonly color?: undefined })
    | { readonly choices: readonly string[]; readonly color?: undefined }
    | { readonly color: true; readonly choices?: undefined };
/* theme-presets.js implicit globals (assigned without var, kept for scripts): the commander
 * effect pictures cell-model.js draws */
declare var cimg2: HTMLImageElement, cimg5: HTMLImageElement, cimg6: HTMLImageElement;
/* The cell the Expanding Land death cinematic of render-pixi-deathfx.js reads: a narrow structural view of the
 * existing Cell model (engine/core/world/cell-model.js). No second cell implementation, no
 * catch-all index signature and no reconstruction of a pooled live cell. */
type LmElCell = Pick<LmCell,
    'id' | 'x' | 'y' | 'size' | 'color' | 'targetNick' | 'skin' |
    'removed' | 'isFood' | 'isEjected' | 'isVirus' | 'invisible' |
    'isPlayerCell' | 'isPlayerCellMulti'>;
/* Only the writable visual timestamp is required from the indexed surviving eater. */
interface LmElPulseTarget { _eatPulseTime: number; }
/* The connection fields the Expanding Land death cinematic (render-pixi-deathfx.js) and the team
 * helpers of world/el-teams.js consume
 * (window.legendmod, LM, ogario or the world-update `this`). Optional fields model
 * bootstrap/teardown and the existing truthiness guards; the arrays may be sparse. Read-only
 * arrays are a consumer contract only: the world arrays themselves stay mutable. A narrow view:
 * it does not extend LmConnection. */
interface LmElClient {
    socket?: WebSocket | null | undefined;
    _lmElTeamsSocket?: WebSocket | null | undefined;
    serverType?: LmServerType | undefined;
    isLegendWorld?: boolean | undefined;
    gameMode?: string | null | undefined;
    play?: boolean | undefined;
    pieChart?: readonly number[] | null | undefined;
    playerCells?: ReadonlyArray<LmElCell | null | undefined> | null | undefined;
    cells?: ReadonlyArray<LmElCell | null | undefined> | null | undefined;
    indexedCells?: Record<number, LmElPulseTarget | null | undefined> | null | undefined;
    playerSize?: number | undefined;
    playerColor?: string | null | undefined;
    _elLastPlayerVisualSnapshot?: LmElVisualSnapshot | null | undefined;
}
/* one team of the Expanding Land Teams board (world/el-teams.js _lmElTeamsBoard, the elTeamsBoard
 * hook): the server team index (0 red, 1 green, 2 blue), its share 0..1, whether it is the player's */
interface LmElTeamsRow { readonly team: number; readonly share: number; readonly mine: boolean; }
/* the renderer fields the death cinematic reads (window.drawRender; Number() checks each) */
interface LmElRenderView { scale?: unknown; camX?: unknown; camY?: unknown; canvasWidth?: unknown; canvasHeight?: unknown; }
/* a skin picture (application.getCustomSkin: an image, a video skin or a canvas) */
type LmElSkinNode = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;
/* what _elCanDrawImageNode asks of one */
interface LmElImageNodeLike { readyState?: unknown; videoWidth?: unknown; naturalWidth?: unknown; width?: unknown; }
/* one cell of the death cinematic in screen pixels (world* only on a live snapshot) */
interface LmElDeathPiece {
    id: number;
    screenX: number; screenY: number; screenR: number;
    worldX?: number; worldY?: number; worldR?: number;
    color: string;
    skinNode: LmElSkinNode | null;
}
/* Captured while the live world still exists; retained across packet ordering. The pieces are
 * copied screen/world geometry; skinNode keeps its original reference. */
interface LmElVisualSnapshot {
    capturedAt: number;
    pieces: LmElDeathPiece[];
    eater: LmElDeathPiece | null;
}
/* a death particle: world units in _deathParticles (born set), screen pixels in the cinematic */
interface LmDeathParticle { x: number; y: number; vx: number; vy: number; r: number; color: string; duration: number; born?: number; }
/* _elDeathVisual: the Expanding Land death cinematic (render-frame-layers.js draws it) */
interface LmElDeathVisual {
    active: boolean;
    startTime: number;
    duration: number;
    pieces: LmElDeathPiece[];
    eater: LmElDeathPiece | null;
    targetX: number;
    targetY: number;
    particles: LmDeathParticle[];
    reason: string;
}

/* engine/core/input/input-handlers.js (window._lmHudScaleLimit ...): the HUD scale slider's top for
 * this screen, the HUD scale shown on it, a menu fit on the next frame */
declare function _lmHudScaleLimit(screenH?: number): number;
declare function _lmHudScaleNow(value?: unknown, screenH?: number): number;
declare function _lmMenuFitQueue(): void;
/* engine/core/stats/history-badges.js: ' data-i18n-<attr>="key" <attr>="text"' */

/* master-client.js globals by bare name */
/* window.LM (modules/utils/_namespace.js) */
declare var LM: LmModules;
/* engine/ogario.v4.master.regionobj.js: country code -> agar.io region */
declare var regionobj: Record<string, string>;
/* master-client.ts window.userData: the jqXHR of the /getCountry request or parsed localStorage userData */
interface LmUserDataXhr { responseJSON?: { country: string } | null; [key: string]: unknown; }
declare var userData: LmUserDataXhr | null | undefined;
/* Facebook SDK: the actual call forms in master-oauth.ts and master-client.ts.
 * These are consumer-side response views, not runtime validation of Graph data.
 * The SDK may be absent before loading; keep all existing runtime availability checks. */
type LmFbReply<T> = T | null | undefined;
interface LmFbSdk {
    init(options: { appId: string | number; cookie: boolean; xfbml: boolean; status: boolean; version: string }): void;
    /* force: master-client.ts refreshSocialToken passes true (a fresh status, not the cached one) */
    getLoginStatus(callback: (response: LmFbReply<LmFbLoginStatus & { authResponse?: { userID?: string } | null }>) => void, force?: boolean): void;
    login(callback: (response: LmFbReply<LmFbLoginStatus>) => void, options: { scope: string }): void;
    api(path: '/me/picture?width=180&height=180', callback: (response: LmFbReply<LmFbPicture>) => void): void;
    api(path: '/me', params: { fields: string }, callback: (response: LmFbReply<LmFbMe>) => void): void;
    api(path: '/me/friends', callback: (response: LmFbReply<{ data?: LmFbFriend[] }>) => void, params: { scope: string }): void;
    api(path: 'me/friends', method: 'GET', params: { fields: string }, callback: (response: unknown) => void): void;
}
declare var FB: LmFbSdk;
/* the region names of the region list in the chosen language (languages/lm-i18n.js) */
declare var Premadeletter134: string, Premadeletter135: string, Premadeletter136: string, Premadeletter137: string,
    Premadeletter138: string, Premadeletter139: string, Premadeletter139a: string, Premadeletter140: string,
    Premadeletter140a: string;
/* the jqXHR jQuery passes to beforeSend (only the call the master files make) */
interface LmJqXhr { setRequestHeader(name: string, value: string | number): void; }
/* master-client.js joinParty options */
interface LmPartyJoinOptions { rejoin?: boolean; _lmRealmRecovery?: boolean; [key: string]: unknown; }

/* master-oauth.js: the profile globals. modules/boot/boot-state.js sets window.userfirstname,
 * userlastname, usergender and userid from localStorage at boot (null when not stored); doFB / doGl /
 * _lmApplyGoogleProfile assign them by bare name, without a declaration (window globals that other
 * scripts read). */
declare var userid: string | null;
declare var userfirstname: string | null;
declare var userlastname: string | null;
declare var usergender: string | null;
/* setLevelProgressBar: engine/core/app/xp-panel.js (checked) */
/* master-oauth.js `options`: the login kept in localStorage storeObjectInfo (a stored copy replaces
 * it as parsed: JSON boundary, only these fields are read) */
interface LmOAuthOptions {
    [key: string]: unknown;
    /* "facebook" / "google", null when logged out */
    context: string | null;
    /* "1": log in again at load */
    loginIntent: string;
    userInfo: { picture?: string; [key: string]: unknown };
}
/* the Facebook JS SDK answers master-oauth.js reads (FB.getLoginStatus / FB.login, /me, /me/picture) */
interface LmFbLoginStatus { status?: string; authResponse?: { accessToken?: string } | null; }
interface LmFbMe { first_name?: string; last_name?: string; gender?: string; id?: string; }
interface LmFbPicture { data?: { url?: string } | null; }
/* a Google ID token's payload (sub: the Google user id) */
interface LmGoogleIdProfile { picture?: string; given_name?: string; name?: string; family_name?: string; sub?: string; }
/* google.accounts.id: the credential callback's answer and a prompt notification */
interface LmGisCredential { credential?: string; }
interface LmGisPromptNote { isNotDisplayed?: () => boolean; isSkippedMoment?: () => boolean; }
/* gapi.auth2: a sign-in error and the GoogleUser currentUser.listen passes (Google's library) */
interface LmGapiError { error?: string; }
interface LmGapiUser { getAuthResponse(): { id_token: string }; getBasicProfile(): { getImageUrl(): string }; }

/* engine/core/agar-config/agar-actions.ts contracts on window */
type LmDailyChallengeItem = { slot: number, type: string, goal: number, progress: number, lowerIsBetter: boolean, rewardCoins: number, rewardDna: number, completed: boolean, claimed: boolean };
type LmDailyChallengesState = { day: number, secondsLeft: number, receivedAt: number, resetAt: number, challenges: LmDailyChallengeItem[] };
type LmSoftPurchaseContext = { onTimeout?: (entry: LmSoftPurchaseEntry) => void, onFailure?: (reason: string, entry: LmSoftPurchaseEntry) => void, [key: string]: unknown };
type LmSoftPurchaseEntry = { purchaseId: string, context: LmSoftPurchaseContext | null, createdAt: number, timeoutId: number | null, tombstoneUntil?: number };
interface Window {
    /* the agar.io master client (master-client.js; the bare global master) */
    master: LmMaster;
    /* the region of a launch link or a search (null or undefined: none); written by
     * master.setRegionCopies only (STATE-8), through LmRegionLaunch */
    readonly region: string | null | undefined;
    _lmVuePotionDetail: Record<string, { id?: string; name?: unknown; asset?: unknown; skipPrice?: unknown; [key: string]: unknown }>;
    _lmDailyChallenges: LmDailyChallengesState | null;
    _lmPendingSoftPurchases: Record<string, LmSoftPurchaseEntry | undefined>;
    _lmSkinUploadState: { busy: boolean; originalButtonText: string | null };
    _lmPendingLeagueRequests: Array<{ type: number; at: number; current: () => boolean }>;
    _lmCore_render_backend_pref?: boolean;        /* the loaded flag of engine/core/settings/render-backend-pref.js */
    _lmCore_render_pixi_skin_upload?: boolean;    /* the loaded flag of engine/core/render/render-pixi-skin-upload.js */
    _lmCore_render_pixi_gl?: boolean;             /* the loaded flag of engine/core/render/render-pixi-gl.js */
    _lmCore_render_pixi_skin_gpu?: boolean;             /* the loaded flag of engine/core/render/render-pixi-skin-gpu.js */
    _lmCore_render_pixi_deathfx?: boolean;        /* the loaded flag of engine/core/render/render-pixi-deathfx.js */
    _lmCore_render_frame_layers?: boolean;        /* the loaded flag of engine/core/render/render-frame-layers.js */
}
