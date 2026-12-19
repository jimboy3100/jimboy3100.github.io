/* The application area (engine/core/app, boot, loader, stats, rooms, ui, replay): window.application
 * as merged from its files and the page globals these files use by their bare name (with the file
 * that defines them). The cells (LmCell): core.d.ts. */

/* application.sendPlayerUpdate's explicit identity (#253 A1-03): the fake report of ui/leaderboard-skins.js
 * and its restore announce it as given instead of rewriting P1's life, colour and profile for the call */
interface LmPlayerUpdateRecord { nick: string; skinURL: string; playerColor: string; }

/* window._lmMergeDescriptors: typed in render.d.ts (LmMergeSource): an object merged into the
 * target gets the target's member types; the app files cast their `application` to LmApplication. */

/* window.application (lm-globals.d.ts Window, config.d.ts `application`): the members of the
 * descriptor objects merged into it (one block per file below; interfaces merge) and the fields their
 * methods use. No index signature: a member a checked file uses must be declared here (the files
 * that are not checked, and userscripts adding their own members at runtime, are not affected). */
interface LmApplication extends LmApplicationMultibox {
}

/* app-minimap.js team minimap drawings: a stroke (pts: x, y in world units; own: drawn here), the
 * draft being drawn (pts: minimap px; moved: a stroke, held: a circle) and the state */
interface LmMdStroke { kind: number; color: string; pts: number[]; t: number; own: boolean }
interface LmMdDraft { pts: number[]; minD: number; t0: number; moved: boolean; held: boolean; id: number; basis?: string }
interface LmMdState {
    strokes: LmMdStroke[];
    /* the connection, relay route and room the strokes belong to (_lmMdScope) */
    scope: string;
    ws: LmOgarioWs | null;
    /* own send times and per sender receive times (relay ID), for the rate limits */
    sent: number[];
    recv: { pid: number; t: number[] }[];
    mode: boolean;
    cur: LmMdDraft | null;
    warnAt: number;
    el: HTMLCanvasElement | null;
    /* the main menu is up: the canvas does not take the pointer then (_lmMdBind) */
    menu: boolean;
}

/* engine/core/app/app-chat-upload.js */
/* a toastr kind (toastr[type]) */
type LmToastType = 'success' | 'info' | 'warning' | 'error';
/* a line of chatHistory / commandHistory: raw nick and text for the canvas chat bubbles (message is
 * the parsed markup when it has any), nickHtml / messageHtml escaped for the chat box; rawText: the text
 * messageHtml was parsed from (#193 SH-V01: the history parses a line with media again with the media
 * settings of now); noBubble: the
 * sender's cells are not known, a chat picture was taken out, or a command holds markup; rp / rpi: the Replay session and packet of a replayed line (-1: live) */
type LmChatLine = { nick: string; message: string; nickHtml: string; messageHtml: string; rawText?: string; time: number; noBubble?: boolean; cellText?: string; ownCellChat?: boolean; senderKnown?: boolean; command?: boolean; urgent?: boolean; rp: number; rpi: number; count?: number };
/* the group of one sender's repeated chat line (_lmChatRepeat): how often it came, when last, and the first
 * line's history entry, chat box row and popup that show the count (null: not shown or gone) */
/* #254: one group of the same errors (rooms/private-rooms.js lmNoteErrorGroup). kind: error | rejection |
 * resource; cls: first (a Legend Mod file) | ext (extension, user script, other origin) | resource | unknown;
 * src: the first-party path or a fixed word; text: the normalized message; at: up to 3 first-party frames
 * (path:line, function) of the first time; build: OgVer then; first/last: ms; n: occurrences */
/* sent: the count the error report sender has settled (#254 BGI-03; absent: none) */
type LmDiagEvidenceValue = string | number | string[];
type LmDiagEvidenceMap = Record<string, LmDiagEvidenceValue>;
type LmDiagStateDtoMap = Record<string, string | number | boolean>;
type LmDiagOwnerState = { subject?: string; scope?: 'affected-owner' | 'main-summary'; life?: string; sockState?: string; worldAgeB?: string; cellsB?: string; ownCellsB?: string };
type LmDiagDecisionMap = Record<string, string | boolean>;
interface LmDiagAsyncOrigin {
    readonly ep: number;
    readonly consentGen: number;
    readonly startedAt: number;
    readonly owner: string;
    readonly operation: string;
    readonly frames: readonly string[];
}
interface LmDiagOrigin {
    error?: unknown;
    asyncOrigin?: LmDiagAsyncOrigin | null;
    freeze?: LmDiagFreezeSummary | null;
}
interface LmDiagStackSample {
    kind: 'caught-exception' | 'uncaught-exception' | 'detection-site' | 'unavailable';
    exceptionFrames?: string[];
    exceptionType?: string;
    exceptionTotal?: number;
    causeFrames?: string[][];
    detectorFrames?: string[];
    asyncOriginFrames?: string[];
    unavailableReason?: 'no-error-stack' | 'browser-no-stack' | 'not-sampled' | 'long-task-api';
}
interface LmDiagFreezeScope {
    stage: string;
    stageId: number;
    role: string;
    inclusiveMs: number;
    exclusiveMs: number;
    overlapMs: number;
    parentStage?: string;
    failed?: boolean;
    measurementFrame?: string;
}
type LmDiagHostClass = 'first-party' | 'jsdelivr' | 'github' | 'cloudflare' | 'google' | 'facebook' | 'discord' | 'imgur' | 'skin-host' | 'external' | 'inline' | 'extension' | 'unknown';
type LmDiagLoafInvokerType = 'classic-script' | 'module-script' | 'event-listener' | 'user-callback' | 'resolve-promise' | 'reject-promise' | 'layout-only' | 'other';
interface LmDiagLoafScript {
    src: string;
    hostClass: LmDiagHostClass;
    fn?: string;
    pos?: number;
    invokerType: LmDiagLoafInvokerType;
    invoker?: string;
    ms: number;
    styleMs?: number;
}
interface LmDiagFreezeSummary {
    stallMs: number;
    measuredMs: number;
    unattributedMs: number;
    confidence: 'high' | 'medium' | 'low' | 'none';
    contributors: Record<string, number>;
    topScopes?: LmDiagFreezeScope[];
    loafScripts?: LmDiagLoafScript[];
    cpuProfiler?: 'sampled' | 'unavailable';
    /** #326: the slowest net-tick entry inside the stall */
    slowStep?: { name: string; ms: number };
}
interface LmDiagConfigCoverage { schemaKeys: number; included: number; excluded: number }
interface LmDiagConfigOverride { owner: string; forced: LmDiagSettingPrimitive; user?: LmDiagSettingPrimitive; lock?: boolean }
interface LmDiagConfiguration {
    version: 1;
    captureSource: Record<string, string>;
    settings: LmDiagSettingsSnapshot & {
        coverage?: LmDiagConfigCoverage;
        overrides?: Record<string, LmDiagConfigOverride>;
        omitted?: Record<string, 'private-or-freeform' | 'invalid' | 'unavailable'>;
    };
    theme?: {
        coverage: LmDiagConfigCoverage;
        chosen: Record<string, LmDiagSettingPrimitive>;
        effectiveDiff?: Record<string, LmDiagSettingPrimitive>;
        omitted?: Record<string, 'private-or-freeform' | 'invalid' | 'unavailable'>;
        flags?: Record<string, boolean>;
    };
    hotkeys?: {
        bindings: Record<string, string>;
        knownCount: number;
        unbound?: string[];
    };
    gamepad?: Record<string, string>;
    hud?: {
        hasActiveLayout: boolean;
        layoutCount: number;
        boxes?: Record<string, { h?: string; x?: number; v?: string; y?: number; s?: number; lock?: boolean; hide?: boolean }>;
        prefs?: { snap?: boolean; grid?: number };
    };
    mobile?: {
        prefs?: Record<string, LmDiagSettingPrimitive>;
        namedCount?: number;
        currentControls?: Record<string, { cx: number; cy: number; w?: number; h?: number }>;
    };
    extras?: Record<string, LmDiagSettingPrimitive | string[] | Record<string, LmDiagSettingPrimitive> | (number | null)[]>;
}
interface LmErrorGroup { key: string; kind: string; cls: string; src: string; text: string; at: string[]; build: string; first: number; last: number; n: number; sent?: number; why?: string; ctx?: string; ev?: LmDiagEvidenceMap; errType?: string; stackTotal?: number; cause?: string[]; stackSample?: LmDiagStackSample; freezeSummary?: LmDiagFreezeSummary; ops?: string[]; state?: LmDiagStateDtoMap; decision?: LmDiagDecisionMap; configuration?: LmDiagConfiguration; alt?: LmErrorSample[]; noEv?: number; noEvSent?: number; noEvCtx?: string; evOther?: number; evOtherSent?: number; evOtherCtx?: string; rearm?: boolean }
/* #264 DCE-R02 / DCE-13: another sample of a group (a caller chain, a code's episode evidence) with its own counts */
interface LmErrorSample { at: string[]; ev?: LmDiagEvidenceMap; ctx?: string; errType?: string; stackTotal?: number; cause?: string[]; stackSample?: LmDiagStackSample; freezeSummary?: LmDiagFreezeSummary; ops?: string[]; state?: LmDiagStateDtoMap; decision?: LmDiagDecisionMap; configuration?: LmDiagConfiguration; shape: string; n: number; sent: number }
/* #254 BGI-03: the error report sender (rooms/private-rooms.js; the setting errorReports) */
type LmDiagSettingPrimitive = boolean | number | string;
interface LmDiagSettingsSnapshot { effective: Record<string, LmDiagSettingPrimitive>; savedDiff?: Record<string, LmDiagSettingPrimitive>; nonDefault?: Record<string, LmDiagSettingPrimitive> }
interface LmDiagBatch { id: string; body: string; parts: Array<{ g: LmErrorGroup; n: number; alt?: LmErrorSample; noEv?: boolean; evOther?: boolean }>; dropped: number; configHash?: string; configuration?: LmDiagConfiguration }
interface LmDiagHealth {
    f50: number; f100: number; f250: number; stPlaying: number; stIdle: number; visMs: number; visAt: number; stalls: number;
    sent: { f50: number; f100: number; f250: number; stPlaying: number; stIdle: number; visMs: number };
    built: { id: string; snap: LmDiagHealth['sent'] } | null;
}
interface LmDiagState {
    on: boolean; session: string; timer: ReturnType<typeof setTimeout> | null; timerAt: number; ctrl: { abort(): void } | null;
    pending: LmDiagBatch | null; tries: number; retryAt: number; lastAt: number; droppedSent: number; schemaCap?: number;
    stats: { sent: number; refused: number; lost: number; retried: number; configOmitted: number; invalidOmitted: number }; longTasks: PerformanceObserver | null; gen: number;
}
interface LmDiagApi {
    enabled(): boolean;
    setEnabled(on: boolean): boolean;
    /* #254 BGI-R10 / #264 DCE-R12: explicit user-switch intent without deprecated window.event */
    withSwitchIntent?<T>(fn: () => T): T;
    /* #264 DCE-15B / DCE-17B / DCE-R18: ephemeral bounded causal transition ring with generation/episode isolation */
    op?(owner: string, stage: string, outcome: string, expectedGen?: number, ep?: number): void;
    /* #264 DCE-15C / DCE-R18: evaluated setting/guard decision record (never unvalidated user values) */
    decision?(owner: string, gate: string, result: string, reason: string, extra?: { settingKey?: string; saved?: boolean | string; effective?: boolean | string; override?: string }, expectedGen?: number, ep?: number): void;
    gen?(): number;
    ep?(): number;
    bucketMs?(ms: number): string;
    /* #264 DCE-16A: allowlisted scalar state DTO captured at failure boundary */
    stateDto?(subject?: string, ownerState?: LmDiagOwnerState): LmDiagStateDtoMap;
    /* #264 DCE-22: ephemeral async causal initiation token captured at operation start */
    asyncOrigin?(owner: string, operation: string, ep?: number): LmDiagAsyncOrigin | null;
    /* #264 DCE-21: privacy-projected complete player configuration snapshot */
    buildConfig?(): LmDiagConfiguration;
    scopeFrame?(): string;
    /* Agile causal evidence classifiers (never expose raw URLs or free-form user strings) */
    errName?(err: unknown): string;
    errReason?(err: unknown, httpStatus?: number): string;
    hostClass?(url: unknown): string;
    gameMode?(lm?: unknown): string;
    serverFamily?(lm?: unknown): string;
    /* #264 DCE-16C / DCE-17A: local reviewed debug dossier export (optional UI preview) */
    exportReport?(directCopy?: boolean): void;
    /* #254 BGI-R10: the setting as application.setSettings wrote it (was: its value before); false: refused, it stays off */
    setting(on: boolean, was: unknown): boolean;
}
interface LmErrorGroups { byKey: Record<string, LmErrorGroup>; list: LmErrorGroup[]; dropped: number }
interface LmChatRepeat { count: number; at: number; line: LmChatLine | null; row: Element | null; toast: Element | null }
/* a chat user id: the relay's numeric player id, a game-server chat id (serverChatUserId), or the
 * text id of another source (modules/agartool.js: 'at:' + its id; a mute button's data-user-id) */
type LmChatUserId = number | string;
/* lmLocalCommand's table, built for one language: per chat command key (settings.commN) this
 * language's default text and every language's default (re: a %currentSector% one, the sector caught) */
interface LmCommandTable { lang: string; rows: { own: string; texts: { text: string; re: RegExp | null }[] }[] }
/* a line this client sent on Expanding Land, to know the server's echo of it (team: sent as team chat 202) */
interface LmElSentLine { text: string; at: number; socket: WebSocket | null; team?: boolean; shown?: boolean }
/* parseSkinMeta: the fields of a skin's plist metadata that were found */
interface LmSkinMeta { name?: string; color?: number; colorHex?: string; creationDate?: string }
/* a mixer channel of the mod's sounds (LMNotifications.soundVolume) */
type LmSoundChannel = 'chat' | 'commands' | 'gameplay' | 'notifications';
interface LmAudioPlayOpts {
    cue?: string;
    family?: string;
    priority?: number;
    channel?: LmSoundChannel;
    worldY?: number;
    gain?: number;
    bypassClassicRestart?: boolean;
    bypassScheduler?: boolean;
    skipDedup?: boolean;
    cooldownMs?: number;
    dedupKey?: string;
    obsAt?: number | undefined;
    maxAgeMs?: number | undefined;
    epoch?: number | undefined;
    /* a teammate's alert: placed by _lmTeamAlertSpatial (directionalTeamAlerts) */
    teamAlert?: boolean;
}
interface LmAudioRtVoice {
    id: number;
    family: string;
    prio: number;
    startedAt: number;
    endAt: number;
    stop: () => void;
    isAlive?: () => boolean;
    /* #270 AUD-01: its mixer channel, and what takes that channel's new volume (> 0) while it plays */
    ch?: LmSoundChannel;
    relevel?: (vol: number) => void;
}
/* a synthesized cue outside the voice limits (bypassScheduler): its stop, with its channel and re-level (#270 AUD-01) */
type LmAudioStopHandle = (() => void) & { ch?: LmSoundChannel; relevel?: (vol: number) => void };
interface LmAudioRtState {
    ctx: AudioContext | null;
    gestured: boolean;
    gestureBound: boolean;
    voices: LmAudioRtVoice[];
    nextId: number;
    nextPlayTok: number;
    epoch: number;
    burstAt: number;
    burstCount: number;
    dropped: number;
    stolen: number;
    cueAt: Record<string, number>;
    cueMap?: Map<string, { at: number; cd: number }> | null;
    cueOrder: string[];
    classicMedia: HTMLAudioElement[];
    unmanagedStops?: LmAudioStopHandle[] | undefined;
    pools: WeakMap<HTMLAudioElement, HTMLAudioElement[]> | null;
    hrtfWarned: boolean;
}
interface LmAudioPackSpec {
    wave: string;
    f0: number;
    f1: number;
    dur: number;
    gain: number;
    filterHz?: number;
}
/* defaultmapsettings.debug: the top bar debug switch (setDebug; render-frame.js and spect.js read it),
 * a runtime flag that is no setting of the schema, so not in LmSettingsValues */
type LmDebugSettings = LmSettingsValues & { debug?: boolean };
interface LmApplication {
    /* t: a relay chat packet (101 chat, 102 command) */
    readChatMessage(t: DataView): void;
    /* true: sent; false: rate limit, empty or no chat socket; undefined: Expanding Land's 2 s limit */
    sendChatMessage(type: number, message: string): boolean | undefined;
    _lmSendingTranslated?: boolean;
    prepareCommand(command: string): string;
    sendCommand(command: number): boolean;
    /* a received command text in this player's language when it is a default command text of any
     * language (a customised one and any other text: as it came) */
    lmLocalCommand(text: string): string;
    _lmCmdTable?: LmCommandTable;
    addChatUser(id: LmChatUserId, name: string): void;
    /* the chat id given to a nick of game-server chat (from 0x40000001 up) */
    serverChatUserId(nick: string): number;
    /* '' when not known */
    getChatUserNick(id: LmChatUserId): string;
    /* toastr[type](message, title, options), also shown when the Notification centre mutes it */
    _lmAskedToast(type: LmToastType, message: string, title?: string, options?: Record<string, unknown>): unknown;
    muteChatUser(id: LmChatUserId): void;
    unmuteChatUser(id: LmChatUserId): void;
    /* a mute / unmute button's data-user-id as a chat id: digits a number, any other text as it is */
    chatUserIdOf(attr: unknown): LmChatUserId;
    /* null: our own id before the relay gave one (never in the list) */
    isChatUserMuted(id: LmChatUserId | null): boolean;
    /* a line under a nick muteChatUser muted (_lmMutedNicks), never one of your own id */
    isChatNickMuted(id: LmChatUserId | null, nick: string): boolean;
    _lmDisposeChatMedia?(root: unknown): void;
    _lmTrimChatBox(): void;
    _lmHideChatMedia?(kind: 'video' | 'image'): void;
    _lmRenderingAgileMedia?: boolean;
    /* the chat text as HTML (escaped; an image / video tag or emoticons) */
    parseMessage(string: string): string;
    /* the parsed HTML of a new live chat line with its YouTube embed set to autoplay muted; the embed
     * that autoplayed before stops (one autoplaying video at a time) */
    _lmYtAutoplay?(html: string): string;
    /* #193 SH-V02/SH-V03: the chat players' one watcher (focus into a player, the player API's errors), added once */
    _lmYtWatch?(): void;
    /* #193 SH-V03: the Watch on YouTube link under a chat player whose embed failed */
    _lmYtFallback(frame: HTMLIFrameElement): void;
    /* chat text as HTML: escaped, with emoticons when they are on (the text around a picture too) */
    _lmChatText(string: string): string;
    /* imgurProxy: the capture listener that gives a chat picture its own URL back when the proxy fails (added once) */
    _lmChatImgFallback(): void;
    parseEmoticons(string: string): string;
    /* caseof: 101 chat, 102 command; plId: the sender's chat id (0: none; null: our own line before the
     * relay gave us an id, equal to playerID); unnamed / srvName: see the method */
    displayChatMessage(time: string, caseof: number, plId: LmChatUserId | null, msg: string, unnamed?: string | null, srvName?: string | null, teamCommand?: boolean, localOwn?: boolean, route?: number, peer?: number): void;
    _lmChatScope(): string;
    _lmChatRepeatKey(caseof: number, plId: LmChatUserId | null, nick: string, text: string): string;
    _lmChatRepeat(caseof: number, plId: LmChatUserId | null, nick: string, text: string, replay: boolean): LmChatRepeat | null;
    /* users: chat id -> nick; activeUser: the toast title; html: the button classes; isMute: its label */
    displayUserList(users: Record<string, string>, activeUser: string, html: string, isMute: string, o: LmToastType): void;
    displayChatActiveUsers(): void;
    displayChatMutedUsers(): void;
    preloadChatSounds(): void;
    /* the optional sounds (x16, non16, mergeReady) and their audio once loaded (null: no URL) */
    _lmOptSoundUrls: Record<string, string>;
    _lmOptSoundCache?: Record<string, HTMLAudioElement | null>;
    _lmOptSound(k: string): HTMLAudioElement | null;
    _lmLoadOptSounds(): void;
    setChatSoundsBtn(): void;
    setMessageSound(): void;
    setCommandSound(): void;
    setvirusSound(): void;
    setCustomBgSectorsSymbol(): void;
    setLbAlign(): void;
    toggleCustomMapBg(): void;
    /* null: no URL */
    setSound(audioUrl: string | null | undefined): HTMLAudioElement | null;
    playSound(audio: HTMLAudioElement | null | undefined, worldX?: number, worldY?: number | LmAudioPlayOpts, opts?: LmAudioPlayOpts): void;
    playMenuSound?(): void;
    playVirusFeedSound(worldX?: number, worldY?: number, cellId?: number, opts?: LmAudioPlayOpts): void;
    _lmIsStaleAudioEvent?(opts?: LmAudioPlayOpts): boolean;
    _lmPlayAudioCue?(cue: string, worldX?: number, worldY?: number, opts?: LmAudioPlayOpts): boolean;
    _lmPlayGameOverCue?(unit: number): boolean;
    _lmPlayQuestCompletionCue?(conn: LmConnection): boolean;
    _lmResetAudioSession?(reason?: string): void;
    /* app-audio.js (#270 AUD-01): a mixer volume changed: the sounds playing follow it */
    _lmAudioMixChanged?(key: string): void;
    _lmChatHidden(): boolean;
    /* app-skin-upload.js (#270 MM-01): the last draw of a hidden minimap that keeps its trail */
    _lmMmHidDrawT?: number;
    _lmGetAudioListener?(profile?: string): { x: number; y: number; mode: 'camera' | 'unit' | 'none' };
    _lmAudioStats?(): { active: number; epoch: number; maxVoices: number; dropped: number; stolen: number; profile: string; pack: string; hrtf: boolean };
    _lmAudioState(): LmAudioRtState;
    _lmAudioProfile(): 'classic' | 'spatial' | 'immersive';
    _lmAudioPack(): 'classic' | 'competitive' | 'minimal' | 'retro' | 'dyinglight';
    _lmAudioListenerMode(): 'camera' | 'unit';
    _lmAudioMono(): boolean;
    _lmApplyPannerCoords(panner: PannerNode, spatial: { dx: number; dy: number; refRange: number }): void;
    _lmAcquirePooledAudio(baseAudio: HTMLAudioElement): HTMLAudioElement | null;
    _lmCheckCueDedup?(key: string | undefined, cooldownMs: number | undefined): boolean;
    _lmVoicePrune?(st: LmAudioRtState, now: number): void;
    _lmVoiceAcquire(st: LmAudioRtState, family: string, priority: number, durationMs: number, stopFn: () => void, isAlive?: () => boolean): { id: number; release: () => void } | null;
    _lmPackSpecs: Record<string, Record<string, LmAudioPackSpec>>;
    _lmPlayPackOverrideForElement(audio: HTMLAudioElement, worldX?: number, worldY?: number, opts?: LmAudioPlayOpts): boolean;
    _lmBindSwapAudio?(): void;
    _lmAudioGraphMap?: WeakMap<HTMLAudioElement, LmAudioGraphEntry> | null;
    /* app-audio.js: the one source node of an element, registered in _lmAudioGraphMap (#243) */
    _lmMediaSource?(audio: HTMLAudioElement): LmAudioGraphEntry | null;
    _lmAudioSrcTokens?: WeakMap<HTMLAudioElement, number> | null;
    _lmEnsureAudioCtx?(allowCreate?: boolean): AudioContext | null;
    _lmComputeStereoPan?(worldX?: number): number;
    _lmViewHalfWidth?(): number;
    _lmTeamAlertSpatial?(worldX?: number, worldY?: number): { pan: number; dx: number; dy: number; distGain: number; positional: boolean; refRange: number };
    _lmTeammateAlertPos?(playerId: number | string | null | undefined): { x: number; y: number } | null;
    _lmComputeSpatial?(worldX?: number, worldY?: number, profileOverride?: string): { pan: number; dx: number; dy: number; distGain: number; positional: boolean; refRange: number };
    _lmCanPanSrc?(src: string): boolean;
    _lmCanPanElement?(audio: HTMLAudioElement): boolean;
    _lmApplyElementPan?(audio: HTMLAudioElement, pan: number, wantPan: boolean, distGain?: number, spatial?: { pan: number; dx: number; dy: number; distGain: number; positional: boolean; refRange: number } | null): void;
    setHideUserForms(): void;
    /* mixer channel -> its volume setting */
    _lmSoundVolKeys: Record<LmSoundChannel, string>;
    _lmSoundChannel(audio: HTMLAudioElement): LmSoundChannel;
    setFBIDs(): string | null;
    setDebug(): void;
    setFullSpectator(): void;
    setIngameSpectator(): void;
    setTargeting(): void;
    setTargetingInfo(): void;
    cancelTargeting(): void;
    setPrivateMiniMap(): void;
    /* id: a teammate's id (minimapCell.id) */
    setTarget(id: number | string): void;
    /* 0: no target, 1: alive, 2: dead */
    setTargetStatus(type: number): void;
    changeTarget(): void;
    /* lbgpi: the target's quadrant / source info when the caller has it */
    /* x, y, mass as a relay has them: only finite numbers are used (_lmTgNum) */
    /* observedAt: when the relay observed x, y and mass (the teammate's _lmPosAt); none: now */
    updateTarget(nick: string | null | undefined, skinUrl: string | null | undefined, x: unknown, y: unknown, mass: unknown, color: string | null | undefined, lbgpi?: number | null, observedAt?: number): void;
    /* #228 Team Target (app-targeting.js): the entry's actions open / closed; the selected teammate's entry
     * after a relay changed it; its nick, skin and colour; the status and summary lines; the one HUD decision;
     * the controlled player's mass (0: none plays); the teammate's point again after a pause */
    toggleTargetMenu(): void;
    /* #257: the actions closed (an outside click or tap, Escape, a mode change: panel-toggles.js); nothing else changes */
    closeTargetMenu(): void;
    /* #257 TT-R23: every close of the actions gives the keys back to the game (a focused action or the entry blurred) */
    _lmTgBlur(): void;
    /* #257: the selected teammate's edge arrow point in the drawn world frame into out; false: no arrow now */
    _lmTargetArrowPt(out: { x: number; y: number }): boolean;
    /* one '#id' of the HUD: what ('shown', 'html', 'class:<name>', 'attr:<name>') written only when value changed (true: written) */
    _lmTgSet(sel: string, what: string, value: string): boolean;
    _lmTargetable(tp: LmTeamMate | null | undefined): boolean;
    _lmTargetMapMatches(tp: LmTeamMate | null | undefined): boolean;
    /* #257 TT-R09: the entry's place is an observed one in our frame (positionInitialized, not _lmNoDot) */
    _lmTgSeen(tp: { positionInitialized?: boolean; _lmNoDot?: boolean }): boolean;
    /* #257 TT-R12: the kept position is there, fresh and (with his entry on the team list) of a verified place */
    _lmTgUsable(): boolean;
    /* #257 TT-R04: the kept position in the drawn world frame (Expanding Land's raw coordinates kept), the one conversion; the target point from it; the distance shown (NaN: none), measured at most every 250 ms */
    _lmTargetLocal(out: { x: number; y: number }): boolean;
    _lmTargetPoint(): void;
    _lmTargetDistNow(): number;
    _lmTgLoc?: { x: number; y: number }; _lmTgDmPos?: { x: number; y: number } | null; _lmTgDmAt?: number; _lmTgDlAt?: number; // their scratch point, measure cache and (TT-R17) when the arrow label was formatted
    /* a relay's coordinate or mass when a finite number, else null; a time of this life's last valid value still fresh (3 s) */
    _lmTgNum(v: unknown): number | null;
    _lmTgFresh(at: number | undefined): boolean;
    /* the status line's HTML ('' none): no target and why (or that he left), [Dead] (a relay reported it), [Waiting for
     * position], [No position], the live reported player's fresh mass and his players' total, [Tracking off] (#257 TT-R07) */
    _lmTargetStatusText(): string;
    /* a teamtarget.* text, with one {0} value when arg is given; '' while the pack lacks it */
    _lmTgText(key: string, arg?: string | number): string;
    /* #257 TT-R06: the selected teammate's team list row total when it counts more than one of his players (#255), else 0 */
    _lmTargetOwnerMass(): string;
    /* #257 TT-R07: the selected teammate left the list: the selection clears and the status says so */
    _lmTargetLeft(id?: unknown): boolean;
    /* #257 TT-R07: this life had a fresh verified position; a relay reported its death; the selected teammate left */
    _lmTgHadPos?: boolean; _lmTgDeadSeen?: boolean; _lmTgLeft?: boolean;
    /* #257 TT-R02: the selection the team list was last written for ('' none) */
    _lmTgRowKey?: string;
    /* #257 TT-R02: the selected teammate's minimap dot gets a ring (app-minimap.js), only while Show targeting is on */
    _lmTargetMiniRing(ctx: CanvasRenderingContext2D, tm: LmTeamMate, margin: number, mult: number): void;
    /* the open actions out of the minimap toolbar's band (below it, else above it); its resize listener is bound once */
    _lmTargetActionsPlace(): void;
    /* the target box below the team list and the leaderboard where it would meet them (a narrow screen), if it then fits */
    _lmTargetBoxPlace(): void;
    /* #257 TT-R28: the phone's event banner below the target box as drawn (--lm-ph-tgb; '' none set) */
    _lmTargetBannerRoom(): void;
    _lmTgBannerTop?: string;
    _lmTgResizeBound?: boolean;
    /* select: a selection (#257 TT-R29: no report of a death), not a relay's report */
    _lmTargetFeed(tp: LmTeamMate | null | undefined, select?: boolean): void;
    /* #257 TT-R14: the selected teammate's nick, skin or colour changed alone: the box follows */
    _lmTargetMeta(tp: LmTeamMate | null | undefined): void;
    _lmTargetIdentity(nick: string | null | undefined, skinUrl: string | null | undefined, color: string | null | undefined): void;
    /* the selected teammate's skin URL as the team list shows it (_lmTeamboardSkinUrl on a copy of its row; '' none) */
    _lmTargetSkinUrl(tp: LmTeamMate | null | undefined): string;
    _lmTargetSummary(): void;
    /* #257: the box's distance and sector ("4791 [B2]", '' without a position), its one formatter */
    _lmTargetDistValue(): string;
    /* #257: the Team Target arrow's distance line ("Distance: 4791 [B2]"), formatted again only when it changed */
    _lmTargetDistLabel(): string;
    _lmTgDl?: string; _lmTgDlX?: number; _lmTgDlY?: number; _lmTgDlD?: number; _lmTgDlWord?: unknown; // _lmTargetDistLabel's cache
    _lmTargetHudSync(): void;
    _lmTargetMyMass(): number;
    _lmTargetReapply(): void;
    /* protobuf varint bytes */
    writeVarint(value: number): number[];
    /* a custom skin's metadata colour (0xRRGGBB) of a #RRGGBB: black is 1, an invalid value orange (#271) */
    skinMetaColorInt(colorHex: string): number;
    /* the metadata colour of a full #RRGGBB as '#RRGGBB' (black '#000001'); '' when not one (#271) */
    skinMetaColorHex(colorHex: string): string;
    /* the plist footer field of a skin upload: [tag 18, length varint, XML bytes] */
    generateStrictFooter(name: string, colorHex: string): number[];
    /* opcode 70 (DNA buy); false: not sent */
    /* target (#236): a Multibox account's own socket instead of P1's */
    softPurchase(purchaseId: string, target?: LmMbUnit | null): boolean;
    /* the account socket context of claimGifts and openPotion; null while there is no socket */
    _lmAcctCtx(): { sock: WebSocket; seq: number; epoch: number; owner: ((loginResponse?: boolean) => boolean) | null } | null;
    /* the account requests (sendProto): false when not sent */
    claimGifts(giftIds: string[], meta?: LmGiftClaimMeta): boolean;
    /* slot: the potion slot (a number or its text) */
    brewPotion(slot: number | string, target?: LmMbUnit | null): boolean;
    openPotion(slot: number | string, isUserAction?: boolean, target?: LmMbUnit | null): boolean;
    activateTimedEvent(eventId: string, target?: LmMbUnit | null): boolean;
    activateQuest(productId: string, target?: LmMbUnit | null): boolean;
    activateBoost(productId: string, target?: LmMbUnit | null): boolean;
    requestAdRewardToken(): boolean;
    inspectUserStats(userId: string): boolean;
    sendGifts(giftIds: string[]): boolean;
    consumeGiftRequests(requestIds: string[]): boolean;
    requestGifts(giftIds: string[]): boolean;
    openPotionForProduct(productId: string): boolean;
    activateRewardLink(token: string): boolean;
    /* rewardsFor: rewards_for (1 = progressive_video, also when not a number) */
    activateUserRewards(rewardsFor?: unknown): boolean;
    /* type: 1 current week (default), 2 last week */
    requestLeaguesInfo(type?: number): boolean;
    /* the protobuf message fields as the caller has them */
    updateLeaguesPass(data?: Record<string, unknown>): boolean;
    sendFacebookInvite(friendIds: string[]): boolean;
    requestFriendListUpdate(): boolean;
    sendAutomationUpdate(eventFinished?: string): boolean;
    sendActionCountersUpdate(counters?: Record<string, unknown>): boolean;
    sendAbTestGroupsUpdate(groups?: Record<string, unknown>): boolean;
    /* null: no metadata or not readable */
    parseSkinMeta(metaXmlString: string | null | undefined): LmSkinMeta | null;
    /* type: the message type (opcode); payload: its protobuf field object */
    /* target (#236): a Multibox account (P2-P6): sent on its own socket after its own login, else not at all */
    sendProto(type: number, payload: Record<string, unknown>, target?: LmMbUnit | null): boolean;
    /* a 512x512 PNG8; false: refused or not sent */
    uploadCustomSkin(imageUint8Array: Uint8Array, skinName: string, skinColorHex: string): boolean;
    setupSkinUploadInterface(): void;
    init(): void;
    /* the agar.io account as the server last sent it (window.legendmod.user, server JSON read through
     * Number()), else a stand-in kept in _user (a getter / setter of this file) */
    user: LmAppUser;
    /* the stand-in the user getter makes when legendmod has no user, and the value the setter was given */
    _user?: LmAppUser;
    /* fields this file makes when first needed: the muted nicks, chat id -> nick (last 300), the
     * game-server chat ids by nick and the last one given, the last mention notification (Date.now()),
     * init()'s intervals started, the point object lmPlayerPoint fills, the target's quadrant info */
    _lmMutedNicks?: Set<string>;
    _lmChatNicks?: Map<LmChatUserId, string>;
    _lmSrvChatIds?: Map<string, number>;
    _lmMutedSrvIds?: Map<string, number>;
    _lmSrvChatNext?: number;
    _lmMentionNotifAt?: number;
    /* sender + type + text -> its repeat group (_lmChatRepeat) */
    _lmChatRepeats?: Map<string, LmChatRepeat>;
    _lmChatRepeatScope?: string;
    _lmChatCopies?: Map<string, { at: number; routes: number; peer: number; atId: string }[]>;
    _lmChatCopyScope?: string;
    _lmChatImgFb?: boolean;
    _lmYtWatchOn?: boolean;
    _lmIntervalsSet?: boolean;
    _lmAppInitState?: 'starting' | 'complete' | 'failed';
    _lmSecPt?: { x?: number; y?: number };
    _targetRequestedSkin?: string;
    _lmTargetSkinEl?: LmJQuery; _lmTargetImgEl?: LmJQuery; _lmTargetBg?: string; // updateTarget: cached #target-skin, its img, the background written
    targetLbgpi?: number | undefined;
    /* #228: the target's last valid position (relay frame, null: none) and its time, its last valid mass (null:
     * unknown) and its time, the actions open, lmPlayerPoint's buffer for _lmTargetMyMass */
    _lmTargetPos?: { x: number; y: number } | null;
    _lmTargetPosAt?: number;
    _lmTargetMass?: number | null;
    _lmTargetMassAt?: number;
    _lmTargetMenuOpen?: boolean;
    _lmTgMePt?: { x: number; y: number; mass: number };
    _lmSentBgpi?: number | undefined;
    _lmSentExtras?: string | undefined;
}
/* application.user: the agar.io account (account/user-info.js keeps it on legendmod.user, server JSON
 * of which these are the fields the modules read; dna / coins from the wallet amounts) or the
 * stand-in of the user getter (app-skin-upload.js); every other field unknown. Both makers (the login,
 * world/proto-account.js, and the stand-in) give it the wallet amounts and the product maps; the login
 * also its level, session and decoded user info (packets.d.ts) */
interface LmAppUser {
    [field: string]: unknown;
    authenticated?: unknown;
    userId?: string | undefined;
    dna: number;
    coins: number;
    trophy: number;
    skinCreateTokens?: number;
    skinCreateVIPTokens?: number;
    skins: LmOwnedSkinsMap;
    /* product id -> count */
    boosts: Record<string, number>;
    rushBoosts: Record<string, unknown>;
    skinPieces: Record<string, number>;
    potions: Record<string, number>;
    skipBrew: Record<string, number>;
    /* 'potion1'..'potion3' -> the slot's state */
    potionsStatus: Record<string, LmPotionSlot | null | undefined>;
    /* the slots by state (economy/potions.js) and the end of the newest brew */
    brewedSlots?: number;
    emptySlots?: number;
    brewingEnd?: Date | undefined;
    level?: number;
    xp?: number;
    nextLevelXp?: number;
    sessionId?: string;
    tokens?: LmProtoFields | null | undefined;
    info?: LmProtoUserInfo | null | undefined;
    /* the decoded counters, or the ones the profile update (account/user-info.js) was given */
    actionCounters?: { potionsObtained?: number; questsCompleted?: number; skinsCreated?: number } | null | undefined;
    hasVIPSubscription?: boolean;
    /* user setting 2 (account/user-settings.js; the decoded valueInt32) */
    showOnline?: number | undefined;
}
/* a potion slot of potionsStatus (economy/potions.js updatePotions / newPotion: status Number()ed,
 * type = productId as the server sent it, slot: the slot it is in) */
interface LmPotionSlot extends LmPotionTiming { status?: number; productId?: string; type?: string; slot: number | string }
/* a wallet row of an account's userInfo (server JSON) */
interface LmWalletItem { productId?: string; quantity?: number }

/* engine/core/app/app-core.js, app-menu.js: the members the checked files outside them use (those
 * two files are not checked yet; their other members come with them) */
interface LmApplication {
    /* the old protocol branch of the key handlers (app-core.js: true) */
    protocolMode: boolean;
    /* the pause key's state (written only by setPause, with ogario.pause) */
    pause: boolean;
    /* the canvas size factor (app-menu-panels.js setCanvasScale: a positive number; 1 by default) */
    canvasScale: number;
    /* the menu shown / hidden; value: the fade in ms (none: at once) */
    /* mode 'death': the Expanding Land death screen (app-menu-visibility.js) */
    showMenu(value?: number, mode?: 'death' | 'death-normal' | 'user'): void;
    hideMenu(value?: number): void;
    /* option: the settings object to store under the localStorage key name ('ogarioSettings':
     * defaultmapsettings, which goes through lmSettingsCommit) */
    saveSettings(option: unknown, name: string): void | false;
    _lmSettingsReadBlocked?: boolean;
    /* the stored gameplay settings not read yet (loadSettings): saveSettings refuses 'ogarioSettings' */
    _lmSettingsLoadPending?: boolean;
    /* the settings export attempts so far (exportSettings; settings-ui.js completes only its click's one) */
    _lmExportGen?: number;
    /* the storage-full warning of a key other than 'ogarioSettings' was shown (once a session) */
    _lmStorageFullShown?: boolean;
    /* a setting by its id (a script may pass any value: a known setting takes only one that fits) */
    setSettings(id: string, checked: unknown): void;
    /* opens the chat box, or sends what it holds */
    enterChatMessage(): void;
    /* the one sender of a chat line (typed into the chat box, dictated (voice-chat.js) or a script's
     * LMEvents.api.sendChat): warns (not when quiet) and returns false when it was not sent */
    lmSendChatLine(value: string, quiet?: boolean): boolean;
    /* bound: the unit / run the split is for (_lmSplitRun's id), passed on to core.split */
    split(bound?: LmCoreBound | null): boolean;
    doubleSplit(): void;
    split16(): void;
    /* on: the feed macro starts (true) or stops */
    macroFeed(on: boolean): void;
    /* Pause (R): no argument toggles (the R key, the phone button), a boolean sets it; returns whether
     * the state changed (a change sends the pauseChange hook) */
    setPause(on?: boolean): boolean;
    /* app-spectator-controls.js: #pause-hud shows Pause, or No focus while the window lost the focus
     * during play (_lmWindowBlur, set by its blur and focus listeners) */
    _lmSyncPauseHud(): void;
    /* #266 FX-INPUT-11: a note for #pause-hud from another owner: Auto Play's note html ('auto'), the anti-beat
     * text for 3 s ('beat'), the replay's hide ('hide') */
    _lmPauseHudNote(kind: 'auto' | 'beat' | 'hide', text?: string): void;
    _lmPauseAuto?: string;
    _lmPauseBeat?: string;
    _lmPauseBeatT?: ReturnType<typeof setTimeout> | null;
    _lmWindowBlur?: boolean;
    setAutoPlay(): void;
    quickResp(): void;
    multiboxswap(): void;
    onSpectate(): void;
    /* the leaderboard HUD: position (its HTML), data (the extra HTML under it) */
    displayLeaderboard(position: string, data?: string): void;
    /* the text of a board element by its id (one line per row) and Copy LB */
    boardText(id: string): string;
    copyLb(): void;
    /* the leaderboard fitted beside the minimap (the HUD scale) */
    _lmLbFit(): void;
    buildHotkeysControls(): void;
    /* id: the container selector; name: the setting; callback: the application method (app-menu.d.ts
     * LmAppCallback) run on a change. The range and step are the schema's (lmSetting); the old form with
     * min, max, step before the callback is still taken (used only for a name without a schema range) */
    addSliderBox(id: string, name: LmSettingKey, minOrCallback?: number | LmAppCallback, max?: number, step?: number | string, callback?: LmAppCallback): void;
    /* app-menu.js: refreshes the Settings items that depend on another setting (set once the
     * Settings tab is built) */
    _lmDepRefresh?: () => void;
    /* app-core.js: the chat lines sent this session (Up / Down in an empty chat box) and the one
     * recalled (null: none) */
    _lmSentHist?: string[];
    /** Timestamp of the latest local chat input event; never sent or persisted. */
    _lmChatTypingAt?: number;
    _lmSentIdx?: number | null;
    /* app-chat-state.js: the sent chat lines (loaded once from localStorage lmChatSentHist) and their save */
    _lmSentHistory(): string[];
    _lmSentHistSave(): void;
    /* app-chat-state.js: sends a "/fr text" line translated through send once the translation settles
     * (null: not a translated line; false: not sent; true: on its way) */
    _lmSendTranslated(value: string, open: () => boolean, send: (line: string) => boolean): boolean | null;
    /* app-menu.js: Date.now() of this life's start (0: not playing) */
    _lmLifeStartAt?: number;
    /* agar-auth.js clears it on logout when it is there; never set on application (the account's
     * wallet is legendmod.userInfo) */
    userInfo?: { userWalletItems?: LmWalletItem[] } | null;
    /* app-menu.js: the held input (feed, Pause, line split ...) ends at a multibox switch */
    _lmFocusInputEnd(): void;
    /* app-menu.js: P1's cells show P1's profile skin again (after its profile changed) */
    _lmRefreshP1ProfileSkin(): void;
    _lmMbSetProfileAs(was: LmMbProfilesWas | null): boolean;
}
/* lmSoundVolume: engine/core/app/video-skins.js (checked) */
declare var Languageletter369: string;                                          /* the language packs ("dead") */
/* window.SpecialDeals (modules/shop/shop-modal.js): the shop window, opened on a tab (undefined until it loads) */
declare var SpecialDeals: ((defaultTab?: string) => void) | undefined;

/* engine/core/app/app-ppv7.js (the team relay socket application.socket, Protocol v7 reader,
 * wave pings, VNR rotation) */
/* the team relay socket (ogarioWS: marks the mod's relay socket) */
interface LmRelaySocket extends WebSocket {
    ogarioWS?: boolean;
    /* the relay wrapper (standby-server.js): the application's onopen sends all of the open-time state itself,
     * the wrapper replays no cache after it */
    _lmOpenOwner?: boolean;
    _lmAltFullMode?: boolean;
    sockets?: readonly (string | { readonly readyState: number; readonly isOpened?: () => boolean } | null | undefined)[];
    /* #228: the wrapper's Agile-only teammates given to the application again (its list emptied, the room stayed) */
    replayAgileOnlyPeers?(): number;
}
/* a way to the team relay: window.ogarioWS (the standby-server wrapper, page global) or our socket */
interface LmRelayRoute { readonly readyState: number; send(data: ArrayBuffer): void; sendWaveNow?(data: ArrayBuffer): LmWaveSubmission | null; sendExtPos30Now?(data: ArrayBuffer): boolean; sendSpfxNow?(data: ArrayBuffer): boolean; sendAltCmdNow?(data: ArrayBuffer): boolean; sendVoiceNow?(data: ArrayBuffer): boolean; canSendChat?(): boolean; sendChatNow?(data: ArrayBuffer): boolean; sendAgileOnly?(data: ArrayBuffer): void; hasLegacyDeltaPeers?(): boolean }
interface LmRemoteSpfx { pid: number; deltaPid: number; verifiedDeltaPid?: number; extrasOnly?: boolean; agileFull?: boolean; nick: string; effect: string }
/* a teammate of application.teamPlayers: a minimapCell (ui/gui-context-chat.js) plus what the relay
 * adds to it: quadrant (PPv7 flag 8: the sender's map fingerprint, a signed byte; opcode 42: its
 * sector text, e.g. "C3"), _lmTeamWorld (lmTeamWorldIn: -1 an older build, 1..6 even sums so far;
 * _lmTeamWX / WY: the last position counted), _elRawCoords (an Expanding Land teammate that sent raw
 * centred coordinates) */
interface LmTeamMateExtra {
    quadrant?: number | string;
    _lmTeamWorld?: number;
    _lmTeamWX?: number;
    _lmTeamWY?: number;
    _elRawCoords?: boolean;
    /* #213 updatevnr: the orientation generation (_lmOri.gen) the next two were counted in, the quadrant
     * seen last (-1: none) and in how many fresh packets in a row */
    _lmOriG?: number;
    _lmOriQ?: number;
    _lmOriN?: number;
    /* the ownSeq of our quadrant (LmOriState) and the _lmQSeq of the last record that counted: a sample counts
     * once, after our quadrant last changed */
    _lmOriS?: number;
    _lmOriT?: number;
    /* #213 ORI-R07: when (Date.now()) its last sample counted (a single sample holds a pending commit back for 12 s) */
    _lmOriAt?: number;
    /* #213 ORI-R06: records received that carried a quadrant (readPpv7; a position packet is none), and how often and
     * when (Date.now()) ours was sent again while this teammate showed none (sendPlayerPosition) */
    _lmQSeq?: number;
    /* #235 ORI-R235-09: when (Date.now()) the last record with a quadrant arrived (readPpv7): a sample's date */
    _lmQAt?: number;
    _lmQAsk?: number;
    _lmQAskAt?: number;
    /* #235 ORI-N01: when (Date.now()) it last asked for our quadrant (a record with none that is no death: its
     * _lmOriAsk); ORI-N02: since when its quadrant is held in this orientation generation (updatevnr) */
    _lmQReqAt?: number;
    _lmOriB?: number;
    /* #235 ORI-R235-06: breaks in its orientation records (readPpv7: a death, a changed or invalid quadrant) and the
     * count updatevnr last saw: a break since then starts a new run of samples */
    _lmQBrk?: number;
    _lmOriI?: number;
    /* an AgarTool player (modules/agartool.js), not a relay teammate */
    _lmAgarTool?: boolean;
    /* the skin URL and agar.io skin name agartool.js gave this row (its own, or a relay row without a skin of its own):
     * an emptied AgarTool skin clears only these */
    _lmAtSkin?: string;
    _lmAtGame?: string;
    /* an Agarbot.ovh player (modules/ovh.js), not a relay teammate */
    _lmOvh?: boolean;
    /* an AgarTool or Agarbot.ovh player whose frame is not known yet: its team list row stays, the minimap
     * draws no dot at a guessed (perhaps mirrored) place (owner report 2026-12-14) */
    _lmNoDot?: boolean;
    /* an Agarbot.ovh player whose reported size is not a believable radius: mass unknown (owner report 2026-12-15) */
    _lmMassUnknown?: boolean;
    /* the colour is the teammate's own (gui-context-chat.js): only then it colours cells (world-cell-updates.js, spect.js) */
    _lmColorSent?: boolean;
    /* the sender's agar.io skin id of PPv7 flag 16 when it is no URL (app-ppv7.js readPpv7): the
     * teamboard's game skin (_lmTeamboardSkinUrl) */
    _lmGameSkin?: string;
    /* #255 (review 7707671366 R02, R03, R05): the owner's Multibox blocks as received (_lmTeamUnitsIn), apart from
     * the minimap entries, and the combined mass of his team list row from them (_lmTeamUnitsTick) */
    _lmTeamSnap?: LmTeamSnap | null;
    /* #255 R08 (review 7715915028): when (Date.now()) his death record came (0: none or since lifted). Until his next
     * position record (at most 3 s) no Multibox block of his is taken (_lmTeamSendOf): one sent before the death that
     * comes later (another route) revives nothing */
    _lmTeamDeadAt?: number;
}
/* #255: one block of a teammate (version 1 or 2): gen its send, sure whether that send is proven (both bound to the
 * same plain position record of the route, _lmTeamSendOf) or only inferred (a version 2 block right behind the
 * version 1 block of the same 17 bytes, extras-only route), head the mass of the 17-byte record in front (the player
 * his position is of), key that record's x, y and mass, at when it came (Date.now()), slots its players */
interface LmTeamSnapBlock { gen: number; sure: boolean; head: number; key: string; at: number; slots: Array<{ slot: number; nick: string; mass: number }> }
/* #255 R06-R08: what _lmTeamSendOf decides for a position packet: ok false refuses all of it (record and block); gen
 * the send its block belongs to (0: no block to take), sure as in LmTeamSnapBlock */
interface LmTeamBind { ok: boolean; gen: number; sure: boolean }
/* seq the last gen given; v1 / v2 the newest block of each version (null: none or empty); p*: the last plain position
 * record of the route (its id, 17-byte key, arrival, gen and the versions already bound to it, bits 1 and 2); lost the
 * versions whose block expired with no newer one (bits 1 and 2: their players not known, no exact total); last*:
 * the block before (on a route without plain records a version 2 block pairs only with the version 1 block right
 * before it); agg / aggAt / aggSlots the last total of one settled send (-1: none; aggAt the time of that send's
 * blocks, not of the tick that added it up), held 3 s (never exact) while the two versions are of different sends;
 * prevVer the versions (bits 1 and 2) of the send before the newest one. #255 R11: e1 / e2 the newest empty block of each version (slots []; null when the newest is v1 / v2 or
 * none came): an empty block keeps its send (gen, sure, time) */
interface LmTeamSnap {
    seq: number; v1: LmTeamSnapBlock | null; v2: LmTeamSnapBlock | null;
    e1?: LmTeamSnapBlock | null; e2?: LmTeamSnapBlock | null;
    pPid: number; pKey: string; pAt: number; pGen: number; pUsed: number; lost: number;
    lastVer: number; lastAt: number; lastGen: number; lastKey: string; lastPid: number;
    agg: number; aggAt: number; aggSlots: Array<{ nick: string; mass: number }> | null; prevVer?: number;
}
type LmTeamMate = minimapCell & LmTeamMateExtra;
/* #141 item 12: a teammate's other multibox player (application._lmTeamUnits): a minimapCell keyed
 * "<owner id>:<slot>", _lmTeamOwner the owner's relay id, _lmTeamSlot its slot (1-54), _lmTeamVer the
 * block version that carried it last (#240: 1 the first five of slots 1-6, 2 the rest; undefined: 1).
 * A minimap entry only: the team list row's mass comes from the owner's _lmTeamSnap (#255 R05) */
type LmTeamUnit = LmTeamMate & { _lmTeamOwner: number | string; _lmTeamSlot: number; _lmTeamVer?: number };
/* a row of application.top5: the teamboard players (updateTeamPlayers adds the teammate's id,
 * colour, skin URL, agar.io skin id and map fingerprint). #255: a teammate with Multibox players is one
 * row whose mass is the sum of all of them; _lmSlots then lists each player's nick and own mass (the
 * first one: the player its position is from) for the readers that go by a player's nick; _lmAggExact (#255 R07)
 * whether that sum is of one proven send (false: a held total, the newest block alone, an inferred pair, a send that
 * may still get a block or one whose other version is of an older send; #255 R12 the team list and the Team Target
 * show such a total with a leading ~) */
interface LmTop5Row { nick: string; x: number; y: number; mass: number; id?: number | string; color?: string | null; skin?: string; gameSkin?: string; lbgpi?: number; _lmSlots?: Array<{ nick: string; mass: number }>; _lmAggExact?: boolean; _lmNoDot?: boolean; positionInitialized?: boolean; _lmMassUnknown?: boolean; _elRawCoords?: boolean }
/* lmWaveStats: the team wave counters of Copy debug info (route: the way the last wave went) */
interface LmWaveStats {
    received: number; shown: number; rendered: number; expired: number; ownEcho: number; duplicate: number;
    noMap: number; malformed: number; sent: number; notSent: number; route: string;
}
/* the last 8 waves sent (lo / hi: the halves of our ID) and received (u / p: user and player ID); t: Date.now() */
interface LmWaveSentRec { lo: number; hi: number; type: number; x: number; y: number; t: number; route?: LmWaveRouteName; gen?: number; room?: number }
interface LmWaveRecvRec { u: number; p: number; type: number; x: number; y: number; t: number; route?: LmWaveRouteName; gen?: number; room?: number }
/* lmPlayerPoint's out object and result; #255 R01 slot: the player that point is of (1 the main player, a unit's
 * slot, 0 the camera: no player) */
interface LmPlayerPoint { x: number; y: number; mass: number; slot?: number }
/* the lastSent* fields sendPlayerData compares and keeps */
type LmLastSentKey = 'lastSentNick' | 'lastSentClanTag' | 'lastSentSkinURL' | 'lastSentCustomColor' | 'lastSentPartyToken' | 'lastSentServerToken';
/* #266 FX-CHAT-05: what one relay socket was sent of the party data (opcodes 10-16), app-party-state.js
 * _lmRelaySent. held: the value the relay holds (null: none sent yet); needs: whether a value must go out
 * (another value, nothing sent yet, or forgotten); mark: it went out; forget: the relay may hold older
 * values (a flush while the socket stays), so each goes out once even when equal or empty */
interface LmRelaySentState {
    readonly socket: unknown;
    readonly held: Record<LmLastSentKey, string | null>;
    needs(name: LmLastSentKey, value: string): boolean;
    mark(name: LmLastSentKey, value: string): void;
    forget(): void;
}
interface LmApplication {
    /* the team relay socket (null before the first connect and after closeConnection) */
    socket: LmRelaySocket | null;
    /* the relay URL the socket was opened to, the reconnect state (retries: drops in a row; the
     * retry timer; the 60 s slow poll after 20 drops; reconnecting: the next connect is a reconnect) */
    _lmRelayTarget?: string;
    _lmRelayAdapter?: { url: string; ctor: typeof WebSocket };
    _lmRelayRetries?: number;
    _lmRelayRetryTimer?: number | null;
    _lmRelaySlowPoll?: number | null;
    _lmRelayReconnecting?: boolean;
    /* Date.now() of the last ping / wave sent (their rate limits) */
    _lmLastPing?: number;
    _lmLastWave?: number;
    _lmWaveStats?: LmWaveStats;
    _lmWaveSent?: LmWaveSentRec[];
    _lmWaveSentN?: number;
    _lmWaveRecv?: LmWaveRecvRec[];
    _lmWaveRecvN?: number;
    /* Date.now() since the target is dead (0: alive or none) */
    _lmTargetDeadAt?: number;
    /* #257 TT-R11: the selected teammate (targetID) whose unavailable spell _lmTargetDeadAt times */
    _lmTargetDeadId?: number | string;
    connect(): void;
    closeConnection(keepRecovery?: boolean): void;
    reconnect(): void;
    isSocketOpen(): boolean;
    /* r can send now: open, and for the relay wrapper (isFake) one of its sockets open */
    _lmRelayOpen(r: { readonly readyState: number; isFake?: boolean; canSendChat?: () => boolean; sockets?: LmOgarioWs['sockets'] } | null | undefined): boolean;
    /* appends value as a varint (7 bits per byte) */
    writeUint32(data: number[], value: number): void;
    createView(value: number): DataView;
    /* opcode + UTF-16 string */
    strToBuff(offset: number, str: string): DataView;
    sendBuffer(value: DataView, agileOnly?: boolean): boolean;
    handleMessage(message: MessageEvent): void;
    readMessage(message: DataView, waveMeta?: { route?: LmWaveRouteName | undefined; altColorPid?: number | undefined; extPosOnly?: boolean | undefined; altExtrasOnly?: boolean | undefined; spfxReset?: boolean | undefined; spfxDemote?: boolean | undefined; waveRoomSeq?: number | undefined; waveRelayGen?: number | undefined }): void;
    readPlayerRemove(view: DataView): void;
    /* false: 250 teammates and none of them can be dropped */
    _lmTeamRoom(): boolean;
    readPpv7(view: DataView): void;
    _lmSendTeamExtras(): void;
    requestQuadrant(targetPlayerID: number): void;
    readQuadrantRequest(view: DataView): void;
    readQuadrantResponse(view: DataView): void;
    lmWaveStats(): LmWaveStats;
    lmWaveOffsetX(): number;
    lmWaveOffsetY(): number;
    /* axis 0: x, 1: y */
    lmTeamScale(axis: number): number;
    /* #255 R33: the player every team position sender reports (the one you control, else a living player of ours) */
    _lmTeamLivePoint(): LmPlayerPoint;
    lmTeamWorldOut(view: DataView): LmPlayerPoint;
    /* a point of lmMyPosition's frame in world units, into out ([x, y]) */
    lmTeamWorldXY(px: number, py: number, out: [number, number]): [number, number];
    lmTeamWorldIn(tm: LmTeamMate, x: number, y: number): boolean;
    /* #141 item 12: our other living players behind the position (false: nothing sent), a teammate's
     * from that block, and their 3 s expiry and team list rows. #255 R01 headSlot: the slot of the player the
     * record in front carries (lmTeamWorldOut's slot), the one the block leaves out */
    _lmTeamUnitsOut(main: DataView, headSlot: number): boolean;
    _lmTeamUnitsIn(view: DataView, owner: LmTeamMate, bind?: LmTeamBind | null): void;
    /* #255 R06-R08: which send a position packet's block belongs to, decided before anything of it is applied */
    _lmTeamSendOf(view: DataView, owner: LmTeamMate, now: number, extOnly?: boolean): LmTeamBind;
    /* #255: his life ended (death record): his blocks, total and minimap entries go, and blocks wait for his next
     * position record (at most 3 s) */
    _lmTeamSnapDrop(owner: LmTeamMate, now: number): void;
    _lmReadExtTeamUnits(view: DataView, ownerDeltaPid: number): void;
    _lmTeamUnitsTick(now: number): void;
    _lmTeamXY?: [number, number];
    _lmTeamUnitXY?: [number, number];
    _lmTeamUnitList?: LmMbUnit[];
    /* the last block sent had players (one empty block follows the last) */
    _lmTeamUnitsSent?: boolean;
    /* #240: the same for the version 2 block (the players beyond what older builds read) */
    _lmTeamUnitsSent2?: boolean;
    _lmTeamUnits?: LmTeamUnit[];
    lmWaveSeen(userID: number, playerID: number, type: number, x: number, y: number, now: number, route?: LmWaveRouteName, waveRoomSeq?: number, waveRelayGen?: number): boolean;
    lmWaveSenderIndex(playerID: number, id32: number): number | null;
    readWavePing(view: DataView, route?: LmWaveRouteName, altColorPid?: number, altExtrasOnly?: boolean, waveRoomSeq?: number, waveRelayGen?: number): void;
    /* null: not a typed ping (5..11) */
    lmPingLabel(type: number): string | null;
    lmPingColor(type: number, fallback?: string | null): string;
    /* color: anything but a #rrggbb text is replaced */
    addLmPing(x: number, y: number, type: number, color: string | null | undefined, own?: boolean): void;
    /* [x, y]; null: no cursor position */
    _lmPingAt(worldX?: number, worldY?: number): [number, number] | null;
    lmMarkerPoint(): [number, number] | null;
    sendTeamPing(type: number, worldX?: number, worldY?: number): void;
    drawLmPingsMiniMap(ctx: CanvasRenderingContext2D, offX: number, offY: number, scale: number): void;
    sendTeamWave(worldX?: number, worldY?: number): void;
    lmWaveRoute(): LmRelayRoute | null;
    /* false: not sent */
    sendWavePing(wx: number, wy: number, type: number): boolean;
    sendAgileCommand?(cmdType: number, payload?: string): boolean;
    readAgileCommand?(view: DataView, waveMeta?: { route?: LmWaveRouteName | undefined; altColorPid?: number | undefined; extPosOnly?: boolean | undefined; altExtrasOnly?: boolean | undefined; spfxReset?: boolean | undefined; spfxDemote?: boolean | undefined; waveRoomSeq?: number | undefined; waveRelayGen?: number | undefined }): void;
    /* 1 spawn, 2 death, 3 join */
    sendPlayerState(state: number): void;
    sendPlayerSpawn(newTeamLife?: boolean): void;
    sendPlayerDeath(): void;
    sendPlayerJoin(): void;
    sendPlayerData(offset: number, name: LmLastSentKey, str: string): void;
    sendPlayerNick(): void;
    sendPlayerClanTag(): void;
    sendPlayerSkinURL(): void;
    sendPlayerCustomColorn(): void;
    sendPlayerColor(): void;
    sendPartyToken(): void;
    sendServerToken(): void;
    sendServerJoin(): void;
    sendServerRegion(): void;
    sendServerGameMode(): void;
    sendServerData(): void;
    sendDeltaRoom(agileOnly?: boolean): void;
    sendPartyData(): void;
    _lmMetaSentKey?: string | null;
    _lmRelaySockGen?: number;
    _lmMetaSyncKey?(nick?: string, skinURL?: string, customColor?: string, playerColor?: string): string;
    sendPlayerUpdate(onRequest?: boolean, record?: LmPlayerUpdateRecord): boolean | void;
    sendPlayerPosition(): void;
    _lmLocalSpfx?: string;
    _lmLocalSpfxNick?: string;
    _lmRemoteEffects?: Record<number, LmRemoteSpfx>;
    _lmAppliedSpfxNicks?: Record<string, string>;
    _lmSpfxCatalog?: Record<string, true>;
    _lmSpfxLastSent?: string | null;
    _lmSpfxPendingSync?: boolean;
    _lmSpfxInitialized?: boolean;
    _lmSpfxServerKey?: string | null;
    _lmIsSpfxFormatValid(id: string): boolean;
    _lmSpfxCatalogReady(): boolean;
    _lmIsSpfxIdValid(id: string): boolean;
    _lmCanUseSpecialEffect(effectId: string): boolean;
    _lmSetSpfxSlot(nick: string, eff: string): void;
    /* #276 SKIN-R11: the skin entries (and own skin URL) the PanicAtDisco paint replaced, per effect nick */
    _lmDancerOwned?: Record<string, { keys: Record<string, string | undefined>; own: string | undefined; ownSet: boolean }>;
    _lmDancerNote(nick: string, mapKey: string): void;
    _lmDancerRetire(nick: string): void;
    _lmApplySpfxBindings(): void;
    setLocalSpecialEffect(effectId: string | null | undefined): boolean;
    syncSpecialEffect(force?: boolean): boolean;
    readSpecialEffect(view: DataView, waveMeta?: { route?: LmWaveRouteName | undefined; altColorPid?: number | undefined; extPosOnly?: boolean | undefined; altExtrasOnly?: boolean | undefined; spfxReset?: boolean | undefined; spfxDemote?: boolean | undefined; waveRoomSeq?: number | undefined; waveRelayGen?: number | undefined }): void;
    /* index of the teammate in teamPlayers, null: none (or no id) */
    checkPlayerID(id: number | string | null | undefined): number | null;
    checkPlayerNick(nick: unknown): number | null;
    checkPlayerChat(message: unknown): number | null;
    updateTeamPlayer(message: DataView): void;
    updateTeamPlayerPosition(message: DataView): void;
    /* [flipX, flipY] -> vnr 0..3 */
    dematrix(mat: ArrayLike<unknown> | null | undefined): number;
    /* vnr -> [flipX, flipY] */
    _getRotationMatrix(vnr: number): [boolean, boolean];
    _resetRotationVectorTable(): void;
    /* true: the orientation changed */
    _applyAbsoluteVnr(newVnr: number): boolean;
    /* #213 the absolute vnr turning our raw quadrant own into a teammate's quadrant b; -1: not both quadrants */
    _lmVnrFor(b: unknown, own: unknown): number;
    /* b: a teammate's map fingerprint 0..3; false: not usable */
    setvnr(b: number): boolean;
    /* raw bgpi 0..3 in the frame of vnr (what opcode 43 carries); -1: not known */
    _lmShownBgpi(raw: unknown, vnr: unknown): number;
    _retranslateAllOnFlip(oldFlipX: boolean, oldFlipY: boolean, newMat: [boolean, boolean]): void;
    /* b: an absolute vnr 0..3 (window.manualRotation); false: not one */
    settechvnr(b: number): boolean;
    /* #213 the team orientation state of this game connection (legendmod._lmOri) */
    _lmOriState(): LmOriState;
    /* owner 2026-12-14: the Rotate Map icon's class (lm-rotate-team-frame) after a team tick: set while a Legend Mod
     * teammate's orientation applies in this connection; true: set now */
    _lmRotateIconSync(): boolean;
    /* #213 the one alignment commit: q a teammate's quadrant, why its reason; false: not usable */
    _lmOriCommit(q: number, why: LmOriState['why']): boolean;
    /* #213 ORI-R06: a teammate heard alive in the last 3 s (#235: or one that asked for ours in the last 3 s, alive or not) with
     * no quadrant or one in another frame (gets ours sent again, bounded) */
    _lmQNeeds(p: LmTeamMate | undefined, now: number): boolean;
    /* #235 ORI-N01: a pending client asks its teammates for the team frame (43 255, bounded); ORI-R235-01: spectating,
     * a founder that founded degraded asks on (bounded); true: sent */
    _lmOriAsk(spectating?: boolean): boolean;
    /* #235 ORI-R235-12: an opcode 43 through the relay wrapper is handed to Agile only while it is ready (canSendAgile) */
    _lmOriHanded(): boolean;
    /* #235 ORI-R235-12: an answer (43 with our quadrant); true only when handed to Agile */
    _lmOriSend(v: DataView): boolean;
    updatevnr(): void;
    updateTeamPlayers(): void;
    updateParties(t: DataView): void;
}
/* engine/core/multibox/mb-camera-hud.js (checked, its JSDoc types lmPlayerPoint, lmMyPosition and
 * _lmMbTrails): a unit's minimap trail of one slot (pts: drawn coordinates; p / epoch: the unit and
 * its slotEpoch, map: the map size, t: the time of the last point, walk: the minimap walk that last
 * visited it, #240: a stamp in place of a bit per slot) */
interface LmMbTrail { pts: { x: number; y: number }[]; p: unknown; epoch: number; map: number; t: number; walk?: number }
/* lmFoodReplaceAll (engine/core/multibox/mb-food-store.js): checked, typed by its JSDoc */

/* engine/core/app/app-skins.js */
/* a picture of customSkinsCache: the downloaded image (_failed: this candidate was rejected, _lmBlob:
 * the blob it was decoded from, which lets the WebGL skin upload decode off the main thread;
 * videoWidth / videoHeight: it is a <video> of loadSkin's video branch, see Video below) or one
 * of its circle canvases (_lmVariant: the source picture and the part of it drawn, also for the
 * WebGL upload; _lmCircle: already cut to a circle). never: a field the other kind has not (reads as
 * undefined: the readers compare naturalWidth / videoWidth > 0, false on a canvas) */
interface LmSkinImage extends HTMLImageElement { _failed?: boolean; _lmBlob?: Blob; videoWidth?: number; videoHeight?: number; _lmCircle?: never; _lmVariant?: never }
/* #74 PX-SKIN-VARIANT-DEMAND 2: what a skin canvas is for (its customSkinsCache suffix): the first frame
 * a cell draws ('_cached'), the second frame of a 2-frame sheet ('_cached3'), the 64 px thumbnail
 * ('_cached2') and the Facebook badge ('_cached4') */
type LmSkinPurpose = 'cell-first' | 'cell-second' | 'thumbnail' | 'badge';
/* the semantic variant of a skin canvas (_lmSkinVariantOf), kept on the canvas (_lmVariant): its purpose,
 * the picture it is cut from (src: customSkinsCache[url] when it was made), the part of it (crop: x, y,
 * w, h in its pixels; null: the whole picture), its side (depth), its quality revision (rev: the
 * graphics size it follows, 0 for a fixed size: the thumbnail) and whether src is a 2-frame sheet */
interface LmSkinVariant { purpose: LmSkinPurpose; src: LmSkinPic; crop: [number, number, number, number] | null; depth: number; rev: number; sheet: boolean; u?: string }
/* _lmVariant: what it is (above); _lmDepthAsk: the size it was asked to be made again at, _lmDepthAskAt: when (_lmSkinRedepth) */
interface LmAppSkinCanvas extends HTMLCanvasElement { _failed?: boolean; _lmCircle?: boolean; _lmDrawn?: number; _lmVariant?: LmSkinVariant; _lmDepthAsk?: number; _lmDepthAskAt?: number; naturalWidth?: never; naturalHeight?: never; videoWidth?: never; videoHeight?: never }
type LmSkinPic = LmSkinImage | LmAppSkinCanvas;
/* url (+ '_cached', '_cached2', '_cached3', '_cached4') -> picture */
type LmSkinCache = Record<string, LmSkinPic>;
/* loadSkin's third argument: true (a 2-frame sheet), 'animatedSkins', 'fbSkin' or none */
type LmSkinAnim = boolean | 'animatedSkins' | 'fbSkin' | undefined;
/* a loaded skin waiting for its canvases (_lmSkinJobAdd) */
/* want: the canvases it makes (bits of app-skin-jobs.js lmSkinWant; 0: what a download of its kind makes) */
interface LmAppSkinJob extends LmSkinQueued { img: LmSkinCache; url: string; obj: LmSkinImage; animated: LmSkinAnim; want: number }
/* the download queue shared by all loadSkin calls (window._skinLoadQueue) and a waiting download */
interface LmSkinLoadTask { run: (done: () => void) => void; prio: boolean; cancel: (() => void) | undefined }
/* #74 PX-SKIN-REQUEST-OWNERSHIP: the network stage of one loadSkin request (app._lmSkinRequests, one per
 * canonical URL while open): its running attempt, its queued entry, its IndexedDB phase and whether
 * every network place failed (netDone) */
interface LmSkinRequest {
    url: string;
    state: 'open' | 'accepted' | 'failed' | 'blank' | 'superseded' | 'cancelled';
    attempt: LmSkinAttempt | null;
    queued: { index: number } | null;
    idb: '' | 'reading' | 'decoding' | 'done';
    netDone: boolean;
    /* Date.now() of the last explicit (priority) demand while the request is open */
    prioritySeen?: number;
    /* an official custom skin's CORS fetch failed with no HTTP answer (no Access-Control-Allow-Origin) */
    corsFailed?: boolean;
}
/* one place (netCands[index]) in its download slot: ended once, its local cleanups then its slot
 * (done); stop: asks a running fetch to stop (its slot is freed when it settles or at its deadline) */
interface LmSkinAttempt {
    index: number;
    ended: boolean;
    done: (() => void) | null;
    cleanup: Array<() => unknown>;
    stop?: (() => void) | null;
}
/* _lmSkinKeys: the map keys of a nick (cn: clean nick; n0 / c0: + "#000000"; nh / ch: + the lowered
 * colour hx; nc: + the colour col as given) */
interface LmSkinNickKeys { cn: string; n0: string; c0: string; hx: string | null; nh: string; ch: string; col: string | null; nc: string }
/* a minimap context (ogarioCtx: marks the contexts the old ogario drawing code made) */
interface LmOgarioCtx extends CanvasRenderingContext2D { ogarioCtx?: boolean }
interface LmApplication {
    loadSkin(img: LmSkinCache, url: string, animated?: LmSkinAnim, isPriority?: boolean): void;
    checkgraphics(): void;
    _lmSkinJobMax: number;
    _lmSkinDecodeMax: number;
    /* the deadline of one decode(); after the first missed one no decode() runs again (_lmSkinDecodeOff) */
    _lmSkinDecodeMs: number;
    _lmSkinDecodeOff?: boolean;
    /* decode() calls not settled yet, also after their deadline */
    _lmSkinDecodeLive?: number;
    _lmSkinJobAdd(img: LmSkinCache, url: string, imageObj: LmSkinImage, animated: LmSkinAnim, isPriority: boolean | undefined, want?: number): void;
    _lmSkinJobTrim(): void;
    _lmSkinJobDropOne(job: LmAppSkinJob): void;
    _lmSkinDecodeNext(): void;
    _lmSkinJobsSchedule(): void;
    _lmSkinJobRun(job: LmAppSkinJob): void;
    /* what a finished download of a kind makes (bits of lmSkinWant) */
    _lmSkinWantOf(animated: LmSkinAnim): number;
    _lmSkinCanvases(url: string, animated: LmSkinAnim, want?: number): void;
    cacheSkin(skinCache: LmSkinCache, animated: LmSkinAnim): void;
    cacheSkin2(skinCache: LmSkinCache): void;
    cacheSkin3(skinCache: LmSkinCache): void;
    cacheSkin4(skinCache: LmSkinCache): void;
    _lmCacheGameSkin(queueKey: 'cacheQueue' | 'cacheQueue3', purpose: 'cell-first' | 'cell-second', animated: LmSkinAnim): void;
    /* the variant of src for purpose at depth (sheet: src is a 2-frame sheet); a pure function */
    _lmSkinVariantOf(src: LmSkinPic, purpose: LmSkinPurpose, depth: number, sheet: boolean): LmSkinVariant;
    /* one skin canvas of url for purpose, published only when drawn (its size, the graphics size
     * _lmSkinDepth or 64 for the thumbnail, read inside its try) */
    _lmBuildSkinRaster(e: string, purpose: LmSkinPurpose, sheet: boolean, uploadKey: string | null): void;
    _lmIsFinishedGameSkin(src: unknown): boolean;
    /* marks a circle canvas made elsewhere (an animated skin frame) as a finished game skin */
    _lmMarkGameSkin(cv: LmAppSkinCanvas): void;
    _lmCacheWholeSkin(queue: string[], purpose: LmSkinPurpose): void;
    _lmSkinDepth(): number;
    /* the skin canvas size now (kept per graphics value; force: read again); 0 when unreadable */
    _lmSkinDepthNow(force?: boolean): number;
    _lmSkinDepthG?: unknown;
    _lmSkinDepthV?: number;
    /* a canvas of url wanted while its picture is loaded without it: made from it (job queue, no download) */
    _lmSkinVariantAsk(url: string, purpose: LmSkinPurpose): void;
    _lmSkinVarAsked?: WeakMap<object, Record<string, number>>;
    /* lmFbBadge: when each failed badge picture was last asked again */
    _lmFbRetryAt?: Map<string, number>;
    /* makes raster (a canvas of url) again when it was made at another graphics size */
    _lmSkinRedepth(url: string, raster: LmAppSkinCanvas): void;
    /* what the frame of url a cell draws needs (drawRender._lmSkinFrame): node, its picture */
    _lmSkinFrameNeed(url: string, node: LmSkinPic | null, second?: boolean): void;
    _lmSkinCircle(depth: number): LmAppSkinCanvas;
    _lmSkinCacheMax: number;
    _lmTouchSkin(url: string): void;
    _lmActiveSkinKeys(): string[];
    _lmSkinHex(color: string | null | undefined): string;
    _lmSkinKeys(nick: string, color: string | null | undefined, hexColor: string): LmSkinNickKeys;
    _lmUrlKeys(url: string): { c3: string; c: string };
    _lmTrimSkinCache(): void;
    /* the one deferred cache trim, in ms */
    _lmSkinTrimLater(ms: number): void;
    /* null: no usable picture yet */
    getCachedSkin(skinCache: LmSkinCache, skinMap: string | null | undefined): LmSkinPic | null;
    /* the 64 px thumbnail of url, asked for (made once, from the loaded picture); null until made */
    _lmSkinThumb(url: string): LmSkinPic | null;
    /* a ready picture of url (thumbnail, cell canvas or the picture); makes nothing */
    _lmSkinShown(url: string): LmSkinPic | null;
    /* url: only the entries that still hold this (own) skin go (#276 SKIN-R08) */
    clearOwnCustomSkin(nick: string, color?: string | null, url?: string | null): void;
    teamSkinUrl(nick: string, loose?: boolean, skinId?: string | null, color?: string | null): string | null;
    /* a skin URL another player sent, checked, when loadSkin can fetch it (http(s), host with a dot, not blank); else '' */
    _lmTeamSkinUrl(url: unknown): string;
    cacheCustomSkin(nick: string, color: string | null | undefined, skinUrl: string, vanilla?: boolean): void;
    _lmSkinSet(key: string, url: string, vanilla: boolean | undefined): void;
    _lmSkinAt(key: string, custom: boolean, vanilla: boolean): string | null;
    /* customSkinKey's pass (#270): a candidate, or null for a video with Video skins off (_lmLkVid);
     * _lmLkPassed: a Legend Mod skin was passed over, so the name's own agar.io skin may show */
    _lmLkOk(u: string | null | undefined): string | null;
    _lmSkinIsVideo(u: string): boolean;
    _lmLkVid?: boolean;
    _lmLkPassed?: boolean;
    checkSkinsMap(nick: string, color?: string | null): boolean;
    getCustomSkin(nick: string, color?: string | null, skinKey?: string | null, nameOnly?: boolean, own?: boolean): LmSkinPic | null;
    /* null: no skin */
    /* srvSkin: the server skin a profile skin URL replaced (_lmSrvSkin), the next candidate when that URL may not
     * show (#276 SKIN-R05); still: a picture only (portraits: a video is passed over for the next one, SKIN-R09) */
    customSkinKey(nick: string, color?: string | null, skinKey?: string | null, nameOnly?: boolean, own?: boolean, srvSkin?: string | null, still?: boolean): string | null;
    /* #276 SKIN-R01: the observed skin of a name (nickSkinSeen) when its kind may show, from the map key it came from */
    _lmSeenSkin(nick: string, hexColor: string, custom: boolean): string | null;
    _lmSkinCacheKey(skinUrl: string): string;
    _lmSkinMarkConfig?(keys: string[], url: string, id: string, kind: 'map' | 'free'): void;
    _lmRefreshConfigSkins?(): void;
    _lmReconcileSkinAliases?(): void;
    _lmScheduleSkinRecovery?(): void;
    _lmDrainSkinRecovery?(owner: { lm: LmConnection; indexedCells: LmConnection['indexedCells']; socket: LmConnection['socket']; connectSeq: number; protoEpoch: number; mapRef: Record<string, string> } | null): void;
    /* "A1".."E5" ('' while the map size is unknown) */
    calculateMapSector(t: number, xgh2: number, closeExpr?: boolean): string;
    /* a number below 1000, else "12.3k" (or the Mass format text) */
    shortMassFormat(value: number): number | string;
    updateDeathLocations(t: number, e: number): void;
    _lmMmSpecPE(): void;
    _lmMmSpecClick(e: MouseEvent): void;
    drawMiniMap(): void;
    /* the minimap canvases' pixel ratio (the game canvas's highDPI rule) */
    _lmMmDpr(): number;
    /* a minimap canvas w x h CSS px with its backing store at ratio k (force: set it even when equal);
     * true when the backing store was set (cleared) */
    _lmMmFit(cv: HTMLCanvasElement, ctx: CanvasRenderingContext2D, w: number, h: number, k: number, force?: boolean): boolean;
    /* contextlost / contextrestored of a minimap canvas paint its sectors again (once per canvas) */
    _lmMmCtxWatch(cv: HTMLCanvasElement): void;
    /* the sectors canvas is still painted for these inputs (see LmMiniMapSectorsMemo) */
    _lmMmSectorsCurrent(x: number, y: number, size: number, height: number, scale: number): boolean;
    drawMiniMapSectors(x: number, y: number, size: number, height: number, scale: number): void;
    resetMiniMapSectors(): void;
    /* the sector label's left edge (x) and the room the widest label takes from the right edge (lbl), #199 */
    _lmMmSectorLabel(t: number, w: number, max: number, circle: boolean, out?: { x: number; lbl: number }): { x: number; lbl: number };
    /* the sector label's measured widths and the toolbar variables last written (drawMiniMap, #199) */
    _lmMmLbl?: { txt: string; font: string; w: number; gridKey: string; max: number; vars: string; fonts: boolean;
        /* the label font of these inputs, the grid of gridKey, the inputs of vars and the reused label place */
        lf: string; lfW: unknown; lfE: number; lfF: unknown; gx: unknown; gy: unknown; ve: number; vl: number; pl: { x: number; lbl: number } };
    /* the connection views on the minimap (r, l: the map offsets, n: its scale, o: its map size in px) */
    _lmMmViews(ctx: CanvasRenderingContext2D, r: number, l: number, n: number, o: number): void;
    /* their boxes (b: n numbers, [minX, minY, maxX, maxY] each), gathered at `at` for connection seq */
    _lmMmView?: { at: number; seq: number; n: number; b: number[]; emit: LmViewEmit | null };
    /* team minimap drawings (Agile opcode 47 command 15): the state, made on first use */
    _lmMd?: LmMdState;
    _lmMdBound?: WeakSet<HTMLCanvasElement>;
    /* the menuVisibility hook of the drawings is listened to (once) */
    _lmMdMenuHook?: boolean;
    /* the projected points of the stroke being drawn (reused) */
    _lmMdXY?: number[];
    _lmMdState(): LmMdState;
    /* the command 15 payload of a stroke (kind 1 line, 2 arrow, 3 circle; rgb 24 bits; pts x, y in world
     * units), null when it breaks a limit */
    lmMdEncode(kind: number, rgb: number, pts: number[]): string | null;
    /* a payload back, null when malformed or over the limits */
    lmMdDecode(payload: string): { kind: number; rgb: number; pts: number[] } | null;
    _lmMdRate(list: number[], now: number, gap: number, max: number): boolean;
    _lmMdScope(st: LmMdState): void;
    _lmMdAdd(st: LmMdState, stroke: LmMdStroke): void;
    /* true in Practice and Replay (no drawings there) */
    _lmMdOff(): boolean;
    _lmMdWarn(key: string): void;
    lmMdReceive(nick: string, payload: string, senderPid?: number, chatPid?: number): boolean;
    lmMdSend(kind: number, pts: number[]): boolean;
    _lmMdFrame(): [number, number, number] | null;
    lmMdToWorld(px: number, py: number, f: readonly [number, number, number], out: [number, number]): [number, number];
    lmMdToMap(wx: number, wy: number, f: readonly [number, number, number], out: [number, number]): [number, number];
    lmMdToggle(on?: boolean): boolean;
    _lmMdBind(): void;
    _lmMdPointer(ev: PointerEvent): void;
    _lmMdFinish(): boolean;
    lmMdDraw(ctx: CanvasRenderingContext2D, r: number, l: number, n: number): void;
    _lmMdPath(ctx: CanvasRenderingContext2D, kind: number, p: readonly number[]): void;
    drawSelectedCell(ctx: CanvasRenderingContext2D): void;
    dTok(ctx: CanvasRenderingContext2D, size: number): void;
    setVirusColor(size: number): string;
    setVirusStrokeColor(size: number): string;
    /* the most cells a player can have, the one piece limit (app-cell-style.js: agar.io's configured value,
     * kept one second in _lmMaxCellsMemo; elsewhere the most own cells p's connection has shown, at least 16) */
    lmMaxPlayerCells(p?: LmConnection | LmMbUnit): number;
    /* teaches lmMaxPlayerCells: n own cells of p now (lmPieceSound) */
    lmPieceCount(p: LmConnection | LmMbUnit, n: number): void;
    _lmPieceGenOf(p: LmConnection | LmMbUnit): number;
    _lmMaxCellsMemo?: { at: number; type: string; mode: string; n: number; known: boolean };
    /* lmMaxPlayerCells(p) is agar.io's configured limit (else inferred: 16 or the most cells seen) */
    lmMaxPlayerCellsKnown(p?: LmConnection | LmMbUnit): boolean;
    setAutoHideCellInfo(t: number): boolean;
    setParty(): void;
    createParty(): void;
    joinParty(): void;
    leaveParty(): void;
    closeParty(): void;
    flushData(keepSkins?: boolean): void;
    /* the team relay's own data (#136 DEP-03): party, chat users, targeting; never ogario.play */
    _lmRelayFlush(): void;
    /* #266 FX-CHAT-05: the sent-state record of the relay socket; open: the socket opened (also the relay
     * wrapper's own reopen), a new record (nothing sent yet). A new socket gets a new one too */
    _lmRelaySent(open?: boolean): LmRelaySentState;
    _lmSentRec?: LmRelaySentState;
    flushPartyData(): void;
    /* #266 FX-CHAT-03: the teammate nicks, their Set and skins from the team list, built with it */
    _lmTeamDerivedSync(): void;
    flushCells(): void;
    sendResyncRequest(): boolean | void;
    flushSkinsMap(): void;
    flushChatData(): void;
    /* the connected server (null / empty: nothing changes; ws-client.js passes legendmod.ws) */
    getWS(ws: string | null): void;
    /* the address of a server token (null: none) */
    recreateWS(token: string): string | null;
    /* RP-PENDING (app-server-session.js): Replay Studio offers its join ticket for the replay token it is
     * about to join (the next recreateWS of that token attaches it to the request); cancelReplayJoin drops
     * the pending request and offer of that ticket (none given: any; core.disconnect, Practice) */
    offerReplayTicket(token: string, ticket: unknown): void;
    cancelReplayJoin(ticket?: unknown): void;
    createServerToken(): void;
    updateServerInfo(): void;
    gameServerConnect(ws: string): void;
    /* the WebSocket URL of a typed server address (ws:// for localhost and 127.0.0.1, else wss:// when it has no scheme) */
    gameServerAddress(ws: string): string;
    gameServerReconnect(): void;
    gameServerJoin(token: string): void;
    /* its fields (made by its methods when first needed) */
    /* original skin URL -> the key loadSkin keeps it under (_skinUrlAliasN: entries, started again at 2000) */
    _skinUrlAlias?: Record<string, string>;
    _skinUrlAliasN?: number;
    /* url -> Date.now() of its last failure / its failed retries so far */
    _failedSkinURLs?: Record<string, number>;
    _failedSkinRetries?: Record<string, number>;
    /* failed URLs whose last failure was CORS only (an official custom skin served without
     * Access-Control-Allow-Origin): a DOM <img> (the teamboard) still shows them */
    _failedSkinCors?: Record<string, number>;
    /* failed URLs whose last request found only blank pictures (#214 MS-R04): blank on the next request too, dropped for good */
    _failedSkinBlank?: Record<string, number>;
    /* URLs being downloaded or waiting for their canvases */
    _pendingSkinLoads?: Set<string>;
    /* the open network request of each URL (loadSkin) */
    _lmSkinRequests?: Map<string, LmSkinRequest>;
    /* the job map and queues: made by the first _lmSkinJobAdd, which every other job method runs
     * after (_lmSkinDecoding: set before the decode whose end lowers it) */
    _lmSkinJobMap: Map<string, LmAppSkinJob>;
    _lmSkinDecodeWait: LmAppSkinJob[];
    _lmSkinJobs: LmAppSkinJob[];
    _lmSkinDecoding: number;
    /* the animation frame or timer of the next job run (0: none; _lmSkinJobRafKind says which) */
    _lmSkinJobRaf?: number;
    _lmSkinJobRafKind?: 'raf' | 'timer';
    _lmSkinJobRunFn?: (job: LmAppSkinJob) => void;
    _lmSkinJobTick?: (stamp?: number) => void;
    _lmSkinJobLane?: LmSkinLane;
    _lmSkinVisHook?: boolean;
    /* url -> Date.now() of its last use; the active keys (rebuilt at most every 500 ms) */
    _lmSkinUse?: Map<string, number>;
    _lmActKeys?: string[];
    _lmActKeysAt?: number;
    _lmSkinKeyMemo?: Map<string, LmSkinNickKeys>;
    _lmUrlKeyMemo?: Map<string, { c3: string; c: string }>;
    /* checkSkinURL's result of each string (app-menu-visibility.js) */
    _lmSkinUrlMemo?: Map<string, string>;
    _lmSkinTrimAt?: number;
    /* the timer of the deferred trim (_lmSkinTrimLater); true while that trim runs */
    _lmSkinTrimWake?: ReturnType<typeof setTimeout> | null;
    _lmSkinTrimWaking?: boolean;
    _lmSkinBudget?: number;
    _lmLooseNickMemo?: Map<string, string>;
    _lastColor?: string;
    _lastColorLower?: string;
    /* 512 px divided by it is the skin canvas size (1, 2, 4, 8; unset: 512) */
    graphics?: number;
    _lmMmSpecOn?: boolean;
    _lmMmSpecEl?: HTMLElement;
    /* the minimap nodes that have the World Spectate click / hover listeners (once per node) */
    _lmMmSpecBound?: WeakSet<HTMLElement>;
    _miniMapCircle?: boolean;
    _lmTrailMap?: number;
    _lmTrailT?: number;
    /* never set on application (the connection has them): fallbacks calculateMapSector reads */
    mapOffsetFixed?: boolean;
    mapSize?: number;
    mapOffset?: number;
    mapOffsetX?: number | null;
    mapOffsetY?: number | null;
}
/* ogario/skinresolver.js (window.LMSkinResolver) or its stand-in: resolve gives the cache key and the places to try */
interface LmSkinResolver {
    resolve(u: string): { key: string; cands: string[]; path: string; kind: string } | null;
    key(u: string): string;
    /* id -> URL of the agar.io skins (runtime-globals.js _lmBuildVanillaSkinUrlMap) */
    buildVanillaMap(equippable: unknown, spineMap: unknown, freeSkins?: unknown): Record<string, string>;
    /* the URL of an agar.io skin picture, of a flag (name) skin ('' for none) */
    vanilla(image: string): string;
    flag(name: string): string;
    /* the kind of a skin id ('custom', 'level', 'premium', 'spine', ... 'unknown') and the URLs of an
     * uploaded custom, a level and any agar.io skin id ('' for none); world-cell-updates.js vanillaskins */
    classify(id: unknown): string;
    custom(id: unknown): string;
    officialCustomUrl(id: unknown): string;
    isOfficialCustomUrl(u: unknown): boolean;
    level(id: unknown): string;
    idUrl(id: string): string;
}
declare var _RE_CLAN_TAG: RegExp;                                              /* engine/core/boot/runtime-globals.js */
/* window.RecordedArenasSpecifications (runtime-globals.js): an array used as a map, protocol key -> recorded data */
declare var RecordedArenasSpecifications: Record<string, unknown[]>;
/* window.changeUrl (engine/core/input/input-handlers.js): /legendmod becomes / (the hash kept) */
declare function changeUrl(): void;
/* self.master (engine/master/master-client.js): the agar.io master client, untyped (compatibility boundary) */
/* window.LMHudHelpers (modules/hudhelpers.js): the Mass format text; massText, worldActive and frame:
 * the mass label and the world HUD the renderer draws (render-frame.js, render-pixi-label-atlas.js) */
declare var LMHudHelpers: {
    formatMass(mass: number, mode: number, shortMass: boolean): string;
    massText(mass: number, cell: LmCell): string;
    worldActive(LM: LmConnection): boolean;
    frame(render: DrawRender, ctx: CanvasRenderingContext2D, LM: LmConnection): void;
    /* the module's other functions (read by the tests) */
    [key: string]: unknown;
};
/* getActiveSpect: engine/core/multibox/mb-players.js (checked), typed by its JSDoc */
/* lmGhostListExpired (multibox/mb-ghosts.js), LM_MINIMAP_TRAIL_MS, lmMiniMapTrail and lmMbMiniMapMarkers
 * (multibox/mb-camera-hud.js): checked, typed by their JSDoc */

/* the inputs the minimap sectors canvas was last painted with (drawMiniMapSectors publishes it only
 * after a complete paint); _lmMmSectorsCurrent compares them each tick */
interface LmMiniMapSectorsMemo {
    canvas: HTMLCanvasElement; rev: number; pixelW: number; pixelH: number;
    /* k: the pixel ratio of its backing store */
    k: number;
    x: number; y: number; size: number; height: number; scale: number; grid: boolean; fixed: boolean;
    color: string; fontWeight: number; fontFamily: string;
}

/* fields and methods of the unchecked app files */
interface LmApplication {
    /* (app-skins.js) app-core.js: the skin caches and their canvas queues (url -> picture, nick -> url;
     * vanillaSkinKeys: the keys holding an agar.io skin; nickSkinSeen, world-cell-updates.js: the last
     * skin seen per name) */
    customSkinsCache: LmSkinCache;
    customSkinsMap: Record<string, string>;
    vanillaSkinKeys: Record<string, string>;
    nickSkinSeen?: Record<string, string>;
    /* the names in nickSkinSeen (it starts over at 5000) */
    _lmNickSkinSeenN: number;
    /* #276 SKIN-R01: per name of nickSkinSeen, the customSkinsMap key its skin came from (the skin id, or the
     * name for a name skin); valid for the nickSkinSeen object it was made for (_lmNickSkinSrcOf) */
    _lmNickSkinSrc?: Record<string, string>;
    _lmNickSkinSrcOf?: Record<string, string>;
    cacheQueue: string[];
    cacheQueue2: string[];
    cacheQueue3: string[];
    cacheQueue4: string[];
    /* (app-skins.js) render-frame.js: the frame's start time while a frame is drawn (0: none);
     * render-pixi-skin-gpu.js: the skin jobs' average ms (lmSkinJobsRun), shared with the GPU uploads */
    _lmTouchNow?: number;
    _lmSkinJobMs?: number;
    /* (app-skins.js) app-core.js: the minimap (null until drawMiniMap first runs; the context is read
     * only after it was made there) and its sectors canvas */
    miniMap: HTMLCanvasElement | null;
    miniMapCtx: LmOgarioCtx;
    miniMapSectors: HTMLCanvasElement | null;
    /* the paint inputs of miniMapSectors (null while nothing is published) and the one-time log latch of
     * a sectors paint that threw (cleared by the next complete paint) */
    _lmMmSectorsMemo?: LmMiniMapSectorsMemo | null;
    _lmMmSectorsErr?: boolean;
    /* the pixel ratio the minimap was last sized at (drawMiniMap; the sectors canvas follows it) */
    _lmMmK?: number;
    /* the minimap projection drawMiniMap draws with (lmCoords.minimapFrame), kept between frames */
    _lmMmFr?: LmMinimapFrame;
    currentSector: string;
    pi2: number;
    /* the camera position drawMiniMap and the teamboard last used */
    w: number;
    u: number;
    deathLocations: { x: number; y: number }[];
    lastDeath: number;
    /* P1's minimap trail (lmMiniMapTrail; app-menu.js clears it) */
    _lmTrail?: { x: number; y: number }[];
    selectBiggestCell: boolean;
    targetID: number;
    privateMiniMap: boolean;
    /* the teamboard's players (app-core.js) and the minimap teammates (app-ppv7.js: LmTeamMate) */
    top5: LmTop5Row[];
    teamPlayers: LmTeamMate[];
    /* (app-skins.js) app-core.js: the server and party state (ws: the game server address) */
    ws: string;
    gameMode: string;
    serverIP: string;
    serverArena: string;
    serverToken: string;
    partyToken: string;
    /* app-server-session.js createServerToken: the party_id of the game server's address ('' none); setParty
     * keeps it against a draft in the party box */
    _lmWsParty?: string;
    /* app-party-state.js: the party box's text ('' without it), read by the world core's spawn */
    readonly partyInput: string;
    tokenNeedToBtoa: boolean;
    skipServerData: boolean;
    lastSentNick: string;
    lastSentClanTag: string | null;
    lastSentSkinURL: string;
    lastSentCustomColor: string;
    lastSentPartyToken: string;
    lastSentServerToken: string;
    parties: string[];
    /* chat user id -> name */
    chatUsers: Record<string, string>;
    cells: Record<string, LmCell>;
    /* (app-skins.js) app-menu.js */
    syncQuickPanels(): void;
    /* (app-skins.js) app-core.js: a skin URL as loaded ('' for none or not a string) */
    checkSkinURL(url: unknown): string;
    /* (app-skins.js) exact skin-ID registration (no nickname aliases) */
    registerSkinId(skinId: string, skinUrl: string, vanilla?: boolean, animated?: LmSkinAnim): void;
    /* (app-chat-upload.js) app-core.js: the chat state (playerID: our relay chat id, null before the
     * relay gave one; chatMutedUsers: chat id -> nick; the histories feed the chat bubbles), the
     * chat sounds (null: no URL) and the teammate target (targetStatus 0 none, 1 alive, 2 dead) */
    playerID: number | null;
    chatMutedUsers: Record<string, string>;
    chatMutedUserIDs: LmChatUserId[];
    chatHistory: LmChatLine[];
    commandHistory: LmChatLine[];
    lastMessageSentTime: number;
    messageSound: HTMLAudioElement | null;
    commandSound: HTMLAudioElement | null;
    virusSoundurl: HTMLAudioElement | null;
    FacebookIDs: string | null;
    targeting: boolean;
    targetStatus: number;
    targetNick: string;
    targetSkinURL: string;
    /* ms between the teammate position updates */
    updateInterval: number;
    /* Date.now() of the last Expanding Land chat line sent (its 2 s limit); the lines sent there */
    _lmLegendChatLast?: number;
    _lmElSentChat?: LmElSentLine[];
    escapeHTML(string: unknown): string;
    /* Expanding Land drops chat sent within 2 s of the last line */
    lmLegendChatTooSoon(): boolean;
    /* a game-server chat packet (opcode 99) */
    buildChat99View(text: string): DataView;
    loadSettings(): void;
    setMiniMap(): void;
    setAutoResp(): void;
    setDisableChat(): void;
    setShowChatBox(): void;
    setTop5(): void;
    /* Settings > HUD Show Shortcuts / Show Everything (#203, app-visibility.js) */
    setShortcutsRow(): void;
    setShowEverything(): void;
    /* #199: closes the minimap's open row (LM.ui.closePanels) when code hides the rows */
    _lmClosePanels(): void;
    setTargetingHUD(): void;
    displayTime(): void;
    setCenteredLb(): void;
    setVanillaSkins(): void;
    setTweenMaxEffect(): void;
    _lmHudWithoutTilt<T>(fn: () => T): T;
    displayStats(): void;
    setBlockPopups(): void;
    /* (app-chat-upload.js) app-menu.js */
    loadProfiles(importMode?: { adoptSlots: boolean }): boolean;
    setLang(): void;
    setMenu(): void;
    setUI(): void;
    setShowQuickMenu(): void;
    setShowSkinsPanel(): void;
    setProfile(allocated?: boolean): void;
    setMainButtons(): void;
    setStreamMode(): void;
    setHideSkinUrl(): void;
    setProfileboxShadow(): void;
    /* (app-ppv7.js) app-core.js: the team relay URL, the region sent to it, the mass fallback, the
     * player's position (+ the map offset) and mass, the teamboard */
    publicIP: string;
    /* written by master.setRegionCopies only (master-client.js owns the region, STATE-8) */
    readonly region: string;
    playerMass: number;
    getPlayerX(): number;
    getPlayerY(): number;
    getMass(): number;
    displayTop5(): void;
}

/* window.LMEvents (lib-guard.js): what an event carries (frozen before the listeners get it; an
 * object gets .context) and a listener (_lmOrig: the listener a once() wrapper calls) */
type LmEventData = { [key: string]: unknown } | string | number | boolean | null | undefined;
type LmEventListener = ((data: LmEventData) => unknown) & { _lmOrig?: LmEventListener };

/* globals of other areas' files these files call by their bare name */
/* lmObsResetAll: engine/core/multibox/mb-food-store.js (checked), typed by its JSDoc */

/* app-helpers.js: skin layers, skin jobs, the WebGL text atlas */
/* LmSkinLayers, LmSkinLayerOwner, LmSkinJob (the GPU upload job) and the label atlas shapes
 * (LmAtlasAlloc / LmAtlasPage / LmAtlasShelf / LmAtlasSlot): render.d.ts. A skin job as the two
 * skin queues share it (cacheSkin canvases, GPU uploads): seen = Date.now() a draw last asked for
 * it (0: never), own: asked for by an own or multibox unit cell */
interface LmSkinQueued { seen: number; own?: boolean; video?: boolean }
/* the per-frame budget both skin queues share (lmSkinSlack) and a queue's lane (lmSkinJobsRun) */
interface LmSkinSlack { stamp: number | null; used: number }
interface LmSkinLane { starved?: boolean; lastVideo?: boolean }
interface LmSkinSlackFn { (): LmSkinSlack; s?: LmSkinSlack }

/* stats/history-badges.js */
/* lmHudBg: one box image being loaded (n: failed fetches so far, timer: the retry) */
interface LmHudBgState { url: string; css: string; el: HTMLElement; image: HTMLImageElement | null; n: number; timer: number; busy: boolean; failed: boolean }
/* an Expanding Land scheduled event (type 196, server JSON; start / end in server seconds) */
/* (server JSON: a missing start or end reads as 0 through +x || 0) */
interface LmElEvent { start: number | string; end: number | string; name?: string }
/* a match history record of this browser (localStorage lmMatchHistory) */
interface LmMatchRecord {
    t: number; mass: number; ms: number; server: string; mode: string;
    /* the multibox slot (older records have none: +undefined is NaN, no slot shown) */
    slot: number;
    killer: { nick: string; mass: number; virus: boolean } | null;
}
/* a game of the server match history (type 1081 reply, as _lmMatchHistoryServerReply keeps it) */
interface LmServerGame {
    time: number; aliveSecs: number; finalMass: number; highestMass: number; topPosition: number;
    playersEaten: number; virusesEaten: number; killerNick: string; killerMass: number;
    killerVirus: boolean; killerBot: boolean; killerKnown: boolean;
}
/* the Replays window's match history list (#lm-mh-view) */
interface LmMhView extends HTMLElement { _lmRepaint(): void; _lmServerRefresh(): void }

/* ui/team-panels.js: teammates' skins by nick (lmTeamSkinMap; loose: nick without spaces and symbols) */
interface LmTeamSkinEvidence { skinId: string; color: string; url: string }
interface LmTeamSkins { exact: Map<string, string>; loose: Map<string, string>; gameExact: Map<string, LmTeamSkinEvidence | null> }
/* the browsers' prefixed fullscreen API (older Safari, Firefox, IE) */
interface Document {
    webkitFullscreenElement?: Element | null; mozFullScreenElement?: Element | null; msFullscreenElement?: Element | null;
    mozCancelFullScreen?(): void; webkitExitFullscreen?(): void;
}
interface LmFullscreenElement extends HTMLElement {
    mozRequestFullScreen?(): void; webkitRequestFullscreen?(): void; msRequestFullscreen?(): void;
}

/* Legacy page globals: assigned without a declaration (or only as window.X) by several old files,
 * or set by the language packs; strings / objects of no contract (the page's compatibility boundary) */
declare var clanpass: string | null;      /* modules/boot/boot-state.js (?pass=) */
declare var MSGCOMMANDS: string;          /* modules/boot/boot-state.js, modules/chat/chat-embeds.js */
declare var MSGCOMMANDS2: string;         /* modules/chat/chat-embeds.js */
declare var MSGNICK: string;              /* modules/chat/chat-embeds.js */
declare var Premadeletter0: string;       /* the language packs */
declare var consoleMsgLM: string;         /* engine/core/boot/runtime-globals.js */
/* defined by engine/core/settings/map-settings.js and engine/master/master-config.js, which u-jsd-cfg
 * checks (its types win there): declared here only until those files are checked on this branch
 * too; DROP THIS BLOCK AT THE MERGE */
/* window.chatCommand (engine/master/master-config.js sets it on window only): the bare name needs this */
declare var chatCommand: Record<string, string>;

/* ui/gui-context-chat.js */
/* the constructor keeps one measuring context (minimapCell._measureCtx) */
interface LmMinimapCellCtor { _measureCtx?: CanvasRenderingContext2D }
/* an animated skin of modules/skins/animated-skins.js (nick -> skin; frames: imgur ids, delay in s:
 * that file writes it as text, e.g. '0.1', and gui-context-chat.js reads it with +) */
interface LmAnimatedSkin { id?: string; color: string; frames: { id: string; delay: number | string }[] }
interface LmAnimSkinJob { nick: string; skin: LmAnimatedSkin; at: number[]; shown: number }
interface LmAnimSkinsState { gen: number; timer: number | null; t0: number; period: number; jobs: LmAnimSkinJob[] }
/* animateCustomSkin keeps its by-id index on itself */
interface LmAnimateCustomSkinFn { _idx?: Record<string, LmAnimatedSkin>; _src?: Record<string, LmAnimatedSkin | null> }
/* Date.prototype.yyyymmdd, added by PreLcCelebration */
interface LmDateMmDd extends Date { yyyymmdd(): string }
/* null: an effect skin the shop turned off for that nick (shop/shopscript.js); the readers skip it */
declare var animatedskins: Record<string, LmAnimatedSkin | null>; /* modules/skins/animated-skins.js (window.animatedskins) */
declare var Premadeletter123: string;     /* the language packs */
/* vendor/context-menu.min.js */
declare class ContextMenu {
    /* the <menu> it built on <body> (its items: li > button > i + span.context-menu-<theme>-text) */
    readonly menu: HTMLElement;
    constructor(opts: { theme: string; items: { icon: string; readonly name: string; action: () => void }[] });
    isOpen(): boolean;
    show(x: number, y: number): void;
    hide(): void;
}
/* the Bots panel (ui/gui-context-chat.js setGUIEvents): its HTML is built before setGUIEvents runs
 * and never removed, so these ids are always found */
type LmBotsPanelInputId = 'botsAmount' | 'botsNameLM';
type LmBotsPanelId = 'startBots' | 'stopBots' | 'aiTextBots' | 'brFillLobby' | 'brStopFill';
interface Document {
    getElementById(elementId: LmBotsPanelInputId): HTMLInputElement;
    getElementById(elementId: LmBotsPanelId): HTMLElement;
}
/* ui/server-browser.js */
/* a known arena of a region + mode list (players: the last count, null: not counted yet; names: the
 * named players of its last leaderboard, to spot one arena listed under two addresses) */
interface LmSbEntry {
    host: string; endpoint: string; listKey: string; index: number; alias: string;
    players: number | null; bots?: number; checkedAt: number; status: string;
    queued: boolean; active: boolean; lastAttempt: number; fails: number; offline: boolean; seenScan: number;
    names?: string[] | null; namesAt?: number;
    /* #123: where players came from (the connection you are on, or a spectator count) and whether that list
     * was whole (reported) or the minimap list of at most 20 (estimated); rtt: the game round trip measured
     * while you played there (ms), rttAt: when (Date.now) */
    source?: LmSbMetricSource; popKind?: LmSbMetricKind; rtt?: number; rttAt?: number;
}
/* #123: one value of an arena with its provenance: live-protocol (the game connection you are on),
 * existing-probe (the finder's spectator count), history (your own past visits) */
type LmSbMetricSource = 'live-protocol' | 'existing-probe' | 'history';
type LmSbMetricKind = 'measured' | 'reported' | 'estimated';
interface LmSbMetric { readonly value: number; readonly observedAt: number; readonly source: LmSbMetricSource; readonly kind: LmSbMetricKind }
/* #123: one arena of the Browse servers window (key: 'agario:' + host key, the public arena identity) */
interface LmSbView {
    key: string; host: string; region: string; mode: string; name: string; label: string;
    rtt: LmSbMetric | null; population: LmSbMetric | null; bots: number;
    status: 'current' | 'known' | 'unreachable' | 'unknown';
    fav: boolean; recent: number; joinable: boolean; why: string; entry: LmSbEntry | null; samples: number;
}
type LmSbSortKey = 'name' | 'region' | 'rtt' | 'pop' | 'status' | 'recent';
interface LmSbFilter { tab: 'all' | 'favs' | 'recent'; query: string; region: string; mode: string }
/* #123: the Browse servers window (root: null while closed); details: the keys whose details are open */
interface LmSbViewState extends LmSbFilter {
    root: (HTMLDivElement & { _lmEsc?: boolean, _lmEscTop?: boolean }) | null;
    sort: LmSbSortKey; desc: boolean; details: Set<string>; sig: string; optSig: string; scanFromView: boolean;
}
/* #123: localStorage lmServerBrowser (version 1), public arena keys only. favs: k key, r region, m mode, l your
 * label, t added; recent: newest first, t its last confirmed connection; hist: per key at most 20 samples
 * (t time, o outcome, rtt: the first game round trip of that visit) */
interface LmSbFav { k: string; r: string; m: string; l: string; t: number }
interface LmSbRecent { k: string; r: string; m: string; t: number }
interface LmSbSample { t: number; o: 'ok' | 'timeout' | 'fail'; rtt?: number }
interface LmSbPrefs { v: 1; favs: LmSbFav[]; recent: LmSbRecent[]; hist: Record<string, LmSbSample[]> }
/* the list of one "region|mode" (servers by host key; aliasByHost keeps a forgotten server's number) */
interface LmSbList {
    key: string; region: string; mode: string; servers: Map<string, LmSbEntry>; nextAlias: number;
    autoScanned: boolean; scans: number; aliasByHost: Map<string, number>;
}
/* sbContext(): what the finder row shows and may do right now */
interface LmSbContext {
    visible: boolean; scannable: boolean; region: string; mode: string; key: string;
    currentHost: string; connected: boolean; alive: boolean; mainAlive: boolean;
}
/* the arena you are on (raw: its last player count, null: none yet; fromLb: counted from the leaderboard) */
/* #123: sincePerf: performance.now() when it became current (a ping measured before is another arena's);
 * rtt / rttAt: its last game round trip (ms) and when (Date.now); sample: this visit's history sample */
interface LmSbCurrent {
    host: string; key: string; since: number; raw: number | null; rawAt: number; bots: number; fromLb: boolean; names?: string[];
    sincePerf: number; rtt: number | null; rttAt: number; sample?: LmSbSample | null;
    /* #125 NET-04: the jitter (ms, null below two) and count of the connection's last round trips */
    jitter?: number | null; samples?: number;
}
/* doneAt: when the last scan ended (Date.now; #123 Updated in the Browse servers window) */
interface LmSbScan { token: number; running: boolean; key: string; attempt: number; error: string; timer: number | null; doneAt: number }
/* #123: id: the attempt number; generation: master.connectionGeneration of its connect; ready: connectionReady came on host */
interface LmSbJoin { id: number; host: string; key: string; alias: string; startedAt: number; generation: number; ready: boolean }
/* the hidden iframe whose WebSocket the probes use, the probe queue and the running probes' cancels */
interface LmSbProbeState { frame: HTMLIFrameElement | null; queue: LmSbEntry[]; active: number; cancels: Set<() => void>; lastCycle: number }
/* what a probe ends with */
type LmSbProbeResult =
    | { ok: true; count: number; bots: number; capped?: boolean; names?: string[] }
    | { ok: false; reason: string };
/* opcode 241: the server key, its version and the key of the incoming packets */
interface LmSbKeyPacket { serverKey: number; serverVersion: string; incomingKey: number }
/* one option of the finder dropdown */
interface LmSbItem { value: string; text: string; title: string; current: boolean; disabled?: boolean }
/* rooms/private-rooms.js */
/* window.lmCounters (engine/core/world/profiler.js); lmDebugReport reads the bare name only after checking window.lmCounters */
declare var lmCounters: LmCounters;
/* modules/smalltools.js (window.LMSmallTools); lmDebugReport checks it and redactReport before the call */
/* the module's other tools too, and _core (the pure parts, developers/tests/smalltools.js) */
/* keyCheck: a key the hotkeys window is given (hotkeys-setup.js setHotkey): null = fine, level 'block' =
 * the browser keeps it, 'warn' = the browser may still act on it; what: the reason, msg: the toast */
declare var LMSmallTools: {
    redactReport?(text: string): string;
    keyCheck?(key: string | null | undefined): { level: string; what: string; msg: string } | null;
    [key: string]: unknown;
};
/* #helloContainer keeps the observer that follows its data-logged-in */
interface LmHelloContainer extends HTMLElement { _lmVsObs?: MutationObserver }
/* _lmRoomState (window._lmRoomState): the joined room (code, password in memory, ticket url) and the owner key of a
 * room this device created; pendingTimer: the delayed connect's timer while it waits; closing / closeLost: a Close
 * room request is running / the room url whose connection ended meanwhile */
interface LmRoomState {
    code: string; pass: string; url: string; mode: string; name: string; lost: boolean; idleMin: number;
    ownerCode?: string; ownerKey?: string; pendingTimer?: number | null; closing?: boolean; closeLost?: string;
}
/* localStorage lmRoomOwnerKeys: room code -> { k: owner key, t: Date.now() when kept } */
interface LmRoomKey { k: string; t: number }
/* a room broker reply: the HTTP status (0: no answer) and its JSON (server JSON, null when not JSON) */
interface LmRoomReplyData {
    url?: unknown; code?: string | null; ownerKey?: unknown;
    mode?: unknown; name?: unknown; expiresIdleMin?: number | string; rooms?: unknown[];
}
interface LmRoomReply { status: number; data: LmRoomReplyData | null }
/* the body of POST join and of POST create */
interface LmRoomJoinBody { code?: string; id?: string; password?: string }
interface LmRoomCreateBody { mode: string; bots: number; tier: number; maxPlayers: number; public: boolean; password?: string; name?: string }
/* the room window (#lm-room-modal) and the handlers it keeps on itself */
interface LmRoomModal extends HTMLDivElement {
    _lmPaint?: (note?: string, isErr?: boolean) => void;
    _lmOnOpen?: () => void;
    /* (an Event when shop.d.ts's HTMLElement._lmClose form calls it) */
    _lmClose?: (replaced?: boolean | Event) => void;
    _lmEsc?: boolean;
    /* cancel the window's pending create / join / rejoin (a Join or Connect of another server); the window stays */
    _lmCancelJoin?: () => void;
}
/* the room window's sliders: _lmRoomOpen sets min, max, step and value as numbers (the DOM converts them) */
interface LmRoomRangeInput extends HTMLInputElement {
    get min(): string; set min(v: string | number);
    get max(): string; set max(v: string | number);
    get step(): string; set step(v: string | number);
    get value(): string; set value(v: string | number);
}

/* ---- TYPE-W2: the window names engine/core/ui, engine/core/rooms and engine/core/stats read or write,
 * each with the file that writes it ---- */
/* stats/history-badges.js: the Expanding Land events of this connection (off: local - server seconds) */
interface LmElEventState { off: number; events: LmElEvent[]; socket: WebSocket | null }
/* stats/history-badges.js: the box images of the HUD (lmHudBg) */
interface LmHudBgApi { apply(sel: string, url: string | null | undefined): void; restore(): void }
/* ui/server-browser.js: the server finder (window.LMServerBrowser) */
interface LmServerBrowserApi {
    settings: Readonly<Record<string, number>>;
    lists: Map<string, LmSbList>;
    scan(): boolean;
    refresh(): void;
    join(host: string): boolean;
    /* #123: the Browse servers window (built when opened, removed when closed) */
    open(): void;
    close(): void;
    helpers: Record<string, unknown>;
}
interface Window {
    /* ui/gui-context-chat.js: the Battle Royale lobby fill (filling, stop, reset: true when it ran)
     * and the Bots panel's calls of other files */
    _brFilling: boolean;
    _brResetFill: () => boolean;
    _brStopFilling: () => void;
    _brUpdateSection: () => void;
    _lmBotsServerPlayersRefresh: () => void;
    _lmBotsServerPlayersText: () => string;
    /* ui/gui-context-chat.js: the Bots panel's Start and Fill lobby (agar-actions.js connectionBots runs
     * the one that waited for the connection) */
    _lmBotsStart: () => void;
    _lmBrFill: () => void;
    /* ui/gui-context-chat.js: the map point the context menu opened at */
    _lmContextMenuX: number;
    _lmContextMenuY: number;
    /* ui/gui-context-chat.js (agar-config/agar-actions.js resets anualTop): the animated skins' state,
     * timer and period, the celebration of today (LMexpress/shop/shop.js reads it) */
    _lmAnimSkins?: LmAnimSkinsState;
    animateSkinsTimer: number | null;
    anualTop: number;
    celebrationDay: string;
    /* utils/ModAnniversary/ModAnniversaryBanner.js (#138): the banner script ran on this page (once at most) */
    _lmModAnniversaryRan?: boolean;
    /* ui/team-panels.js: the fullscreen state, the embed passed
     * once, the Team panel's rotation (manual choice, locked: world/ws-client.js resets both) and the
     * menu panels a window hid */
    fullornot: boolean;
    preEmbPass: boolean;
    manualRotation: number | undefined;
    manualRotationLocked: boolean;
    _lmMenuPanelsShown: LmJQuery | null;
    /* ui/server-browser.js: the server finder; the probe iframe's window gives its WebSocket */
    LMServerBrowser: LmServerBrowserApi;
    WebSocket: typeof WebSocket;
    /* rooms/private-rooms.js: the private rooms and the calls other files make */
    _lmInPrivateRoom: () => boolean;
    _lmRoomShopOff: () => boolean;
    _lmJoinPrevServer: () => boolean;
    _lmLastServerSet: (ws: string | null | undefined) => void;
    _lmRoomOnOpen: (ws: string | null | undefined) => void;
    _lmRoomOnClose: (ws: string | null | undefined) => void;
    /* (login field 19 or a leagues reply, server data; a method: world/proto-account.js passes the message) */
    _lmNoteLeaguesReset(info: unknown): void;
    _lmLeaguesResetAt: number;
    _lmPurchaseFailToast: (what: string, reason: unknown) => void;
    _lmTrimChatToasts: () => void;
    _lmRecentErrors: string[];
    /* the same errors grouped by a normalized signature (rooms/private-rooms.js, #254), in memory only */
    _lmErrorGroups: LmErrorGroups;
    /* #254: a typed diagnostic code of a subsystem boundary (counted only) and the error report sender's switch (the setting errorReports) */
    lmDiagCode: (code: string, why?: string, extra?: Record<string, string>, evidence?: LmDiagEvidenceMap, ep?: number, ownerState?: LmDiagOwnerState, origin?: LmDiagOrigin) => void;
    lmDiag: LmDiagApi;
    /* stats/history-badges.js */
    _lmLoginHint: () => string;
    _lmSplitDelay: (n?: number) => number;
    _lmPopSplitDelay: () => number;
    lmHudBg: LmHudBgApi;
    /* a logout forgets the last account and removes its Daily Challenges entry and window */
    _lmBadgesReset: () => void;
    /* #223 B6: the Daily Challenges window (tab: today, month, collection, history, legacy); with a day of the month
     * (1-31) and a trial (0: none) it opens that challenge's page in the window */
    _lmDailyOpen?: (tab?: string, day?: number, slot?: number) => void;
    /* #223 B6: the profile entry (when it shows) and an open Daily Challenges window read the ledger again (an award of this page) */
    _lmDailyRefresh?: () => void;
    /* #223: an open Today view updates its counters in place (live-game.ts calls it from its 500 ms tick, only when the tracked day changed and the page is visible; no ledger read) */
    _lmDailyProgress?: () => void;
    _lmEventState: LmElEventState | null;
    _lmEventTimer: number | null;
}

/* WF-3: the window names engine/core/stats writes that were still read through the Window index */
/* window._lmServerMatchHistory (stats/history-badges.js; agar-config/agar-auth.js clears it): the
 * server match history of the account (102 type 1081): asked at, answered at (at), its games */
interface LmServerMatchHistory {
    state: 'loading' | 'noreply' | 'done';
    askedAt: number;
    at?: number;
    games: LmServerGame[];
}
interface Window {
    /* stats/history-badges.js (unset until the first request or login) */
    _lmServerMatchHistory?: LmServerMatchHistory | null;
    /* app/app-skins.js loadSkin: the loaded skin pictures by URL, oldest first (at most 2000; unset
     * until the first skin; app-skin-lookup.js counts the ones nothing else holds) */
    _skinMemoryCache?: Map<string, LmSkinImage>;
    /* app/app-skins.js lmSkinBlobUrlKeep (#268): revokes the object URL of an accepted Blob skin picture once the
     * picture is collected (unset until the first one, or without FinalizationRegistry) */
    _lmSkinBlobUrls?: FinalizationRegistry<string>;
}

/* WF-5a: the special skin effect pictures (engine/core/settings/theme-presets.js loadIconSpecialSkins(name)
 * makes the Image and sets window[name]; engine/core/world/cell-model.js drawImageSpecialSkin reads it by
 * one of these names, the effects of LmCell.drawSpecialSkin). Unset until the first draw asks for it. */
type LmSpecialIconName =
    'iconSpecialSkinEffectsAbsolutVodka' | 'iconSpecialSkinEffectsBabyBoss' | 'iconSpecialSkinEffectsBabyBoss1' |
    'iconSpecialSkinEffectsBird' | 'iconSpecialSkinEffectsBobMarley' | 'iconSpecialSkinEffectsButterfly' |
    'iconSpecialSkinEffectsByzantium' | 'iconSpecialSkinEffectsChemistry' | 'iconSpecialSkinEffectsChristmasHat' | 'iconSpecialSkinEffectsChristmasTree' |
    'iconSpecialSkinEffectsClose' | 'iconSpecialSkinEffectsCoffee' | 'iconSpecialSkinEffectsCrown' |
    'iconSpecialSkinEffectsDdev' | 'iconSpecialSkinEffectsDeadTable' | 'iconSpecialSkinEffectsEagle' |
    'iconSpecialSkinEffectsEarth' | 'iconSpecialSkinEffectsEinstein' | 'iconSpecialSkinEffectsFootStep' |
    'iconSpecialSkinEffectsForward' | 'iconSpecialSkinEffectsFriendsForever' |
    'iconSpecialSkinEffectsFriendsForever2' | 'iconSpecialSkinEffectsFriendsForever3' |
    'iconSpecialSkinEffectsGladiator' | 'iconSpecialSkinEffectsHappyNewYear' | 'iconSpecialSkinEffectsHat3' |
    'iconSpecialSkinEffectsHeart' | 'iconSpecialSkinEffectsHero' | 'iconSpecialSkinEffectsHero1' |
    'iconSpecialSkinEffectsHero2' | 'iconSpecialSkinEffectsJapan' | 'iconSpecialSkinEffectsJapan2' |
    'iconSpecialSkinEffectsJellyFish' | 'iconSpecialSkinEffectsKebab' | 'iconSpecialSkinEffectsKey' |
    'iconSpecialSkinEffectsLegendclan' | 'iconSpecialSkinEffectsLegendclan2' | 'iconSpecialSkinEffectsMask' |
    'iconSpecialSkinEffectsMeditation' | 'iconSpecialSkinEffectsMetalOfHonor' | 'iconSpecialSkinEffectsModerator' |
    'iconSpecialSkinEffectsMouse' | 'iconSpecialSkinEffectsPanicAtDisco' | 'iconSpecialSkinEffectsPeaceMaker' |
    'iconSpecialSkinEffectsPolice' | 'iconSpecialSkinEffectsPolice2' | 'iconSpecialSkinEffectsSantaHat' |
    'iconSpecialSkinEffectsShiro' | 'iconSpecialSkinEffectsSmoke' | 'iconSpecialSkinEffectsSplash' |
    'iconSpecialSkinEffectsSunGlasses' | 'iconSpecialSkinEffectsSurvivor' | 'iconSpecialSkinEffectsSword' |
    'iconSpecialSkinEffectsThanksGivings' | 'iconSpecialSkinEffectsTiger' | 'iconSpecialSkinEffectsTurtle' |
    'iconSpecialSkinEffectsUnrest' | 'iconSpecialSkinEffectsUSA' | 'iconSpecialSkinEffectsUSAFlag4July' |
    'iconSpecialSkinEffectsVip' | 'iconSpecialSkinEffectsYoutube';
type LmSpecialIconGlobals = { [K in LmSpecialIconName]?: LmSkinImage };
interface Window extends LmSpecialIconGlobals {}
/* one media element's Web Audio graph in _lmAudioGraphMap (app-audio.js): its single source node and the
 * nodes its owner routes it through (the panner of the cue packs, the analyser and gain of Music FX) */
type LmAudioGraphEntry = { ctx: AudioContext; src: MediaElementAudioSourceNode; gain: GainNode | null; stereo: StereoPannerNode | null; hrtf: PannerNode | null; mode: string };