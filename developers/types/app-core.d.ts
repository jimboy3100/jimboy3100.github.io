/* engine/core/boot/core-init.js and engine/core/app/app-core.js (both checked): window.core, the
 * public API core-init.js merges into it, and the members of window.application that app-core.js
 * merges (LmApplication, one interface block; the other app files declare theirs in app.d.ts). */

/* render-pixi-deathfx.js lmElDeathUiLock (#253 A1-09): the one acquire / release owner of the
 * Expanding Land death UI lock (window._elDeathUiLockedUntil) */
interface LmElDeathUiLock {
    acquire(now: number, keepLonger: boolean): void;
    release(): void;
}

/* ---- engine/core/boot/core-init.js ---- */
/* the actions core.act sends: a method of both protocols (ws-client.js LM.send*, spect.js Spect.send*) */
type LmCoreAction = 'sendBotEject' | 'sendBotSplit' | 'sendEject' | 'sendSplit' | 'sendDoubleSplit' | 'sendTripleSplit' | 'sendQuadSplit';
/* the actions core.act calls on a multibox unit (lmActiveUnit(true).target): methods of Spect (engine/spect.js, checked) */
/* window.core: the manual actions and the server-facing calls of the UI, userscripts and the mobile
 * app. The action methods take the lmActiveUnit(true) record taken when a held or timed action
 * started (bound) and return whether it was sent. */
type LmSpawnDispatch =
    | { kind: 'waiting-ready' }
    | { kind: 'auth-pending' }
    | { kind: 'sent' }
    | { kind: 'refused'; reason: string };
/* application._lmMbStartResult (app-multibox.js): a unit opened, P2's profile question asked
 * first (nothing opened, the question showed the menu), or no unit (nothing changed) */
type LmMbStartResult =
    | { outcome: 'created'; unit: LmMbUnit }
    | { outcome: 'pending' | 'refused'; unit: null };
type LmQuickPhase = 'waiting-connection' | 'waiting-ready' | 'auth-pending' | 'waiting-ack';
type LmQuickResult = 'spawned' | 'cancelled' | 'failed';
type LmQuickReason = 'solo-dead' | 'solo-connecting' | 'solo-alive-restart' | 'mb-p1-dead' | 'profile-login';
interface LmQuickRequest {
    id: number;
    reason: LmQuickReason;
    target: LmConnection;
    socket: WebSocket | null;
    generation: number;
    life: number;
    sourceUrl: string;
    pendingConnect: boolean;
    phase: LmQuickPhase;
    startedAt: number;
    deadline: number;
    lastDispatch?: LmSpawnDispatch | null | undefined;
    /** A single deferred Play owned by the profile login transition, not a new respawn loop. */
    profileLogin?: { idx: number; binding: string; auth: number; account: string; selection: number; background: boolean; auto: boolean; quick: boolean };
}
/* what core.act compares with the player now (a bound action is refused when one differs):
 * lmActiveUnit(true) (LmActiveUnitLite) or the LmMacroId of an application macro */
type LmCoreBound = Pick<LmMacroId, 'target' | 'sock' | 'gen' | 'life' | 'lifeGen' | 'focus'>;
interface LmCore {
    connect(url: string): void;
    disconnect(): void;
    sendNick(nick: string): boolean;
    sendSpectate(): void;
    act(m: LmCoreAction, bound?: LmCoreBound | null): boolean;
    /* act's body (#225 3C): 0 queued, -1 applied by a Practice stand-in socket, 1..6 why it was refused */
    _lmActRun(m: LmCoreAction, bound?: LmCoreBound | null): number;
    Botseject(bound?: LmCoreBound | null): boolean;
    Botsplit(bound?: LmCoreBound | null): boolean;
    eject(bound?: LmCoreBound | null): boolean;
    split(bound?: LmCoreBound | null): boolean;
    doubleSplit(bound?: LmCoreBound | null): boolean;
    tripleSplit(bound?: LmCoreBound | null): boolean;
    quadSplit(bound?: LmCoreBound | null): boolean;
    specialOn(): void;
    specialOff(): void;
    sendFbToken(token: string): void;
    sendGplusToken(token: string): void;
    recaptchaHandlerResponse(token: string): void;
    recaptchaResponse(token: string): void;
    recaptchaBotResponse(token: string): void;
    setClientVersion(version: number, strVersion: string): void;
    /* a protobuf envelope (first byte 8) or an opcode 102 packet; true: sent */
    proxyMobileData(arr?: ArrayLike<number>): boolean;
    /* nick, (unused: a colour), skin URL, animated (loadSkin's flag; addons pass their own values) */
    registerSkin(a: string, b?: unknown, c?: string | null, d?: unknown): void;
    playerHasCells(): boolean;
    /* a raw packet (bytes) */
    proxy(data: number[]): void;
    /* agar.io's own core has it (agario/agario.core.js); core-init.js does not define it, so app-menu.js
     * calls it only when present */
    setSkins?(on: boolean): void;
}
interface Window {
    /* engine/core/boot/lib-guard.js makes it (the bare global core); core-init.js fills it */
    core: LmCore;
}
/* the page globals engine/core/app reads (app-hud.js, app-life-events.js), with the file that writes them */
interface Window {
    /* app-hud.js (a function declaration): the X (CSS px) of the team pie, for render-frame.js */
    _lmPieX(defaultX: number, pieWidth: number): number;
    /* modules/hudeditor.js, once loaded: the HUD layout editor (owns(component), place, adoptPending) */
    LMHudEditor?: HeApi;
    /* engine/core/settings/settings-theme.js: the clock's top offset (px) of the theme */
    _lmClockTop?: number;
    /* engine/core/boot/runtime-globals.js: the skin URLs found blank, for the page (app-skins.js marks them 1) */
    _lmBlankSkins: Record<string, number>;
    /* engine/core/boot/runtime-globals.js: the extra HTML a script puts after each top-5 row (by row) */
    externalScriptMassBar: string[];
    /* engine/core/agar-config/config-economy.js creates it, world/leaderboard.js fills it with copies of
     * legendmod.ghostCells that name their board row; the top-5 (app-hud.js) reads it by row */
    predictedGhostCells: LmGhostCell[];
    /* the Expanding Land death UI lock (Date.now() until which the menu stays away; written by
     * world/agar-world-updates.js, own-cell-lifecycle.js, render-pixi-deathfx.js, app-life-events.js) */
    _elDeathUiLockedUntil?: number;
    /* world/proto-arena.js: the Game Over stats held until that lock ends and the timer that shows them;
     * their one cancel is LM._lmElGameOverCancel (a new life, a new card) */
    _elPendingGameSessionStats?: LmSessionStats | null;
    _elGameOverStatsTimer?: ReturnType<typeof setTimeout> | null;
    /* a replay rebuild runs quietly (1: no sound or menu; 2: no chat either): written by
     * lmSetReplayQuiet (replay/replay-runtime.js) for modules/replaystudio.js */
    readonly _lmReplayQuiet?: 0 | 1 | 2;
    /* engine/core/boot/runtime-globals.js: one event of the life recording (type letter, value) */
    _lmRecEv: (type: string, v: number | string) => void;
    /* app-input-actions.js crazyDoubleSplit: the aim lock (lockPosition) and the player it holds (to) */
    lockPosition?: boolean;
    _lmLockBy?: { to: unknown } | null;
    /* engine/hotkeysCommand.js: the straight-line follow of the hotkey (app-life-events.js clears it) */
    followStraight?: boolean;
    /* a life recording runs: written by lmSetRecLive (world/ws-replay.js) */
    readonly _lmRecLive?: boolean | undefined;
    /* the main player died while multibox units play on; written only by lmMbPlayers.setMainHeld
     * (STATE-13; app-life-events.js sets it, app-play-entry.js, cell-identity-scan.js, ws-client.js and practice.js clear it) */
    mainPlayerDeadMbActive?: boolean;
    /* #186 MB-R05: clears the Expanding Land death cinematic, shake, overlay pixels and UI lock */
    lmClearElDeathEffects?: () => void;
    /* the Expanding Land death UI lock's owner (render-pixi-deathfx.js, #253 A1-09) */
    lmElDeathUiLock?: LmElDeathUiLock;
}
/* boot/core-init.js thelegendmodproject: the mass graph of the life, one point per stride seconds
 * (the highest mass of the stride; Acc / AccN: the stride being summed). app-menu.js resets it at a
 * spawn, ui/match-results.js draws it on the Game Over card. */
interface LmApplication {
    _lmMassHist?: number[];
    _lmMassStride?: number;
    _lmMassAcc?: number;
    _lmMassAccN?: number;
    /* app-menu.js: the switches read back from the page and the settings at start */
    getDefaultSettings(): void;
}
declare function ogarhusettingsImportExportMobile(): void;   /* engine/core/input/input-handlers.js */

/* ---- engine/core/app/app-core.js ---- */
/* who a split macro or held feed acts for: lmActiveUnit(true) (target null: nobody) with the main
 * socket and the session type (_lmMacroId); core.act compares its fields with the player now */
interface LmMacroId {
    target?: LmConnection | LmMbUnit | null;
    transport?: 'lm' | 'spect' | 'none';
    slotId?: PlayerSlotId | 0;
    sourceId?: number;
    sock?: WebSocket | null;
    gen?: number;
    life?: unknown;
    lifeGen?: number;
    alive?: boolean;
    focus?: number;
    main?: WebSocket | null;
    session?: string;
}
/* a held / permanent feed: the player it feeds (lmActiveUnit(true) at the press, then the same
 * player's new socket or life) */
interface LmFeedBind { to: LmActiveUnitLite | null }
/* a drag of the multibox roster box by its handle (_lmMbRosterDrag): the pointer, where it pressed
 * (x, y; dx, dy inside the box), the box size and scale (s), its place, the inline place before the
 * move (was: [value, priority] per PLACE property; null: not moved yet) and its one end */
interface LmMbRosterHeld {
    id: number; mouse: boolean; x: number; y: number; dx: number; dy: number; w: number; h: number; s: number;
    left: number; top: number; moved: boolean; was: string[][] | null; end: ((ok: boolean) => void) | null;
}
/* a mobile roster touch transaction captured on touchstart before delayed redraw */
/* what a roster tap does: control, remove, multibox off, add, or (#236) open / close an account's actions */
type LmMbRosterKind = 'select' | 'remove' | 'off' | 'add' | 'eco';
/* #236 item 2: a purchase the roster asked to confirm: the account (slot, unit, slot epoch, connection
 * generation, its economy object) and the offer shown (lmUnitEcoOffer) when it was asked */
/* acc: the saved account (its id) the confirmation names (#236 review ECO-R05); its shown name is read again at
 * each render (ECO-R08: Streamer Mode), never kept here */
interface LmMbEcoConfirm { slot: number; unit: LmMbUnit; epoch: number; gen: number; eco: LmUnitEconomy; offer: LmUnitEcoOffer; at: number; acc: string }
interface LmMbRosterTap {
    id: number; x: number; y: number;
    kind: LmMbRosterKind;
    slot: number; node: Element;
    main: LmConnection; session: number;
    p: LmConnection | LmMbUnit | null;
    epoch: number; gen: number; revision: number; count: number;
}
/* a leaderboard column element with the HTML last written to it */
type LmLbHud = HTMLElement & { _lmHtml?: string };
/* engine/core/app/app-skins.js: a teamboard picture is an image or a cached canvas; a canvas has no
 * complete / src (_lmTeamboardSkinSrc reads them: undefined on a canvas) */
interface LmAppSkinCanvas { complete?: undefined; src?: undefined }
/* app-ppv7.js updateTeamPlayers / team-panels.js: the teamboard row's skin as resolved (displayTop5)
 * and a teammate shown from the temporary socket */
interface LmTop5Row { skinURL?: string; temp?: boolean }
/* what app-core.js reads on a unit (Spect, engine/spect.js; respawn / sendFreeSpectate: its methods) */
interface Spect {
    isSpectateEnabled?: boolean | undefined;
    /* written only by lmSetFreeSpectate (lib-guard.js, through LmFreeSpectateWrite) */
    readonly isFreeSpectate?: boolean | undefined;
    /* an extra player does not take the focus at its first spawn (mbAddPlayer, _lmMbFocus) */
    _lmFocusClaimed?: boolean;
    /* the stats line: own cells and the split / eat masses (world-cell-updates.js names) */
    playerSplitCells?: number;
    BSTE?: number; BMTE?: number; MTE?: number; STE?: number; TTE?: number; PTE?: number;
}
interface LmApplication {
    /* the camera position of the spectated ghost (getghostX / getghostY) */
    ghostX: number;
    ghostY: number;
    /* the feed macros: the permanent feed's timer (null: none), the timers of the held and bot feed loops */
    feedIntervalPerm: number | null;
    _lmPermFeedTok?: object | null;
    macroFeedActive?: boolean;
    macroFeedTimer?: number | null;
    macrobotFeedActive?: boolean;
    macrobotFeedTimer?: number | null;
    _lmBotFeedTok?: number;
    _lmHeldFeedTok?: number;
    _lmStartMacroFeedLoop(activeKey: 'macrobotFeedActive' | 'macroFeedActive', timerKey: 'macrobotFeedTimer' | 'macroFeedTimer', tokKey: '_lmBotFeedTok' | '_lmHeldFeedTok', feedKind: 'bot' | 'held', initSend: (to: LmActiveUnitLite) => void): void;
    /* #266 FX-INPUT-09: the one stop of the held or bot feed loop (its token, flag and timer) */
    _lmStopFeed(kind: 'bot' | 'held'): void;
    /* the time (ms) from one macro feed to the next: max(10, macroFeeding) */
    _lmMacroFeedGap(): number;
    feed(bound?: LmMacroId | null): boolean;
    _lmFeedTick(bind: LmFeedBind, mode: 'bot' | 'perm' | 'held'): boolean;
    macroFeedPerm(on?: boolean): void;
    macrobotFeed(on?: boolean): void;
    dance(on?: boolean): void;
    /* #266 FX-INPUT-08: the aim modes' owner (Limit position, the crazy double split's lock, their end) */
    limitPosition(on: boolean): void;
    _lmAimLock(to: unknown): () => void;
    _lmAimEnd(focus: boolean): void;
    Botsplit(bound?: LmMacroId | null): boolean;
    Botseject(bound?: LmMacroId | null): boolean;
    _lmMacroId(): LmMacroId;
    _lmMacroSame(a: LmMacroId, b: LmMacroId): boolean;
    /* gaps[k]: ms from the first split to split k; send gets the macro id (null without guard) and returns
     * false when nothing went out (the macro ends: #146 LM-B05) */
    _lmSplitRun(gaps: number[], send: (id: LmMacroId | null) => boolean, guard: boolean, done?: () => void): void;
    /* while a split macro runs (performance.now() ms, 0 when none): autoplay adds no split or eject (#129) */
    _lmSplitBusyUntil?: number;
    /* the running split macros' deadlines (one entry each; _lmSplitBusyUntil is the latest, #146 LM-B34) */
    _lmSplitRuns?: { busy: number }[];
    /* the skins hotkeys' toast text ('' when none was shown); the toast (toastr's jQuery element) */
    skinsModeMsg(modeChanged?: boolean): string;
    _lmSkinsToast?: { length: number };
    syncHotkeyOption(key: LmSettingKey): void;
    /* a setting toggle of a hotkey, the gamepad or a HUD button: applied at once, saved soon (_lmSettingsSaveSoon) */
    _lmSetSoon(key: string, value: unknown): void;
    /* engine/core/app/app-ui-bindings.js setUI: closes the multibox slot menu */
    _lmCloseMbSlotMenu?: () => void;
    /* info + 'A' / 'B': the textLanguage key of the on / off toast */
    displayChatInfo(on: boolean, info: string): void;
    resetZoom(on?: boolean): void;
    setZoom(value: number): void;
    /* quick respawn: single active intent, timer, sequence & internal hooks */
    _lmQuickReq?: LmQuickRequest | null;
    _lmQuickTimer?: number | null;
    _lmQuickSeq?: number;
    _lmQuickConnecting?: boolean;
    _lmBackgroundPlayDispatch?: boolean;
    _lmAutoRespDispatch?: boolean;
    _lmManualPlayDispatch?: boolean;
    _lmProfilePlayDispatch?: boolean;
    _lmPlayButton(sel: string): HTMLElement | null;
    _lmTriggerMenuPlay(): boolean;
    _lmQuickStartFor(reason: LmQuickReason, target: LmConnection, socket: WebSocket | null, sourceUrl: string): void;
    _lmQuickStart(r: LmQuickRequest): void;
    _lmQuickPump(r: LmQuickRequest): void;
    _lmQuickValid(r: LmQuickRequest): boolean;
    _lmQuickAlive(r: LmQuickRequest): boolean;
    _lmQuickReady(r: LmQuickRequest): boolean;
    _lmClearSpawnDispatch(lm?: LmConnection | null): void;
    _lmQuickDispatchPlayOnce(r: LmQuickRequest): 'queued' | 'waiting' | 'refused';
    _lmQuickFinish(r: LmQuickRequest, result: LmQuickResult, why?: string): void;
    _lmQuickCancel(why?: string): void;
    _lmQuickWake(conn?: LmConnection): void;
    _lmQuickOnConnect(conn: LmConnection, seq: number, url: string): void;
    _lmQuickOnSocket(conn: LmConnection, seq: number, sock: WebSocket | null): void;
    _lmQuickNotifySpawn(conn?: LmConnection): void;
    /* the auth owner (a captcha) takes the pending request; its answer, checked against the request id */
    _lmQuickAuthPending(conn: LmConnection): ((ok: boolean) => void) | null;
    _lmQuickAudit(r: LmQuickRequest, outcome: LmQuickResult, detail?: string): void;
    /* Date.now() auto-respawn pressed Play (app-menu-visibility.js _lmMenuAwaitRespawn) */
    _lmAutoRespAt?: number;
    /* app-respawn.js: whether auto-respawn presses Play for P1 after a death now (the effective policy) */
    _lmAutoRespawnDue(): boolean;
    /* #276 A4-HUD-08: its last Play found no enabled Play button (true): that death respawns by hand, its Game Over card shows */
    _lmAutoRespRefused?: boolean;
    /* app-menu-visibility.js: drops the menu's put-off show; auto-respawn's Play (hide: the menu goes now) */
    _lmMenuCancelPending?(): void;
    _lmMenuAwaitRespawn(hide: boolean): void;
    _lmMenuRev?: number;
    _lmGameOverMenuPending(): boolean;
    _lmGameOverMenuHold(card: LmGameOverCardControl): boolean;
    _lmGameOverMenuRelease(card: LmGameOverCardControl, reopen: boolean): void;
    _lmMenuVisibleNow?(): boolean;
    skipStats: boolean;
    _lmSkipStatsByAutoResp?: boolean;
    agarStatsAfterDeath(): boolean;
    showSplitInd: boolean;
    spectatorFollow: boolean;
    /* the "No skins" setting: set by its settingApplied listener (app-visibility.js) and at the menu's start (app-menu-panels.js) */
    noSkins: boolean;
    /* multibox: the unit opened (null: none), the players (P1 the main one, slot numbers) */
    _lmMbStart(): LmMbUnit | null;
    /* the same start with its outcome (#146 LM-B02): created, the profile question pending, or refused */
    _lmMbStartResult(): LmMbStartResult;
    /* the menu opened by hand (Esc) is the player's: clears the multibox death menu latch (app-multibox.js) */
    _lmMbMenuByHand(): void;
    mbEnable(): LmMbUnit | null;
    /* the number of units closed (LM._lmMbStop, world-session.js) */
    mbDisable(): number;
    mbAddPlayer(): LmMbUnit | null;
    /* true: the next slot has no profile, the user is asked first (application._lmMbAsk), nothing opened */
    _lmMbAskFirst(): boolean;
    /* the slot the user chose the default look for (Add Player opens it without a profile); 0: none */
    _lmMbPlain?: number;
    mbRemovePlayer(slot: number | string): boolean;
    mbSelectPlayer(slot: number | string): boolean;
    mbSelectAdjacent(dir: number): boolean;
    multiboxchange(): boolean;
    /* the multibox roster box: its chips' HTML, the box (null without a page), its listeners and
     * style once (On), the chips last written, its size under a HUD layout, its place from the
     * handle, the drag going on and the last tap on the handle */
    _lmMbRosterHtml(): string;
    _lmMbRosterBind(): void;
    _lmMbRosterBox(): HTMLElement | null;
    _lmMbRosterPaint(h: string): void;
    _lmMbRosterAction(target: Element | null): { kind: LmMbRosterKind; slot: number; node: Element } | null;
    /* #236 item 2: one account's actions under the roster (its slot and slot epoch, the boost price list
     * open, the purchase waiting for its confirmation, the last notice) */
    _lmMbEcoHtml(): string;
    _lmMbEcoWhy(snap: LmUnitEconomy, op: LmUnitEcoOp, now: number): string;
    _lmMbEcoToggle(slot: number): void;
    _lmMbEcoMine(u: LmMbUnit | null): boolean;
    _lmMbEcoAccOf(u: LmMbUnit): { id: string; label: string };
    /* #236 review ECO-R11: Streamer Mode changed: a waiting purchase confirmation is cancelled and taken off the screen now */
    _lmMbEcoPrivacy(): void;
    /* #236 review ECO-R05: the login the open account panel belongs to (its connection and economy) */
    _lmMbEcoGen?: number;
    _lmMbEcoSnap?: LmUnitEconomy | null;
    _lmMbEcoAct(act: string, arg: string, slot: number): void;
    _lmMbEcoSlot?: number;
    _lmMbEcoEpoch?: number;
    _lmMbEcoBuy?: boolean;
    _lmMbEcoConfirm?: LmMbEcoConfirm | null;
    _lmMbEcoNote?: { slot: number; text: string; at: number } | null;
    _lmMbRosterTapValid(k: LmMbRosterTap | null | undefined): boolean;
    _lmMbRosterTapCancel(): void;
    _lmMbRosterTapCommit(k: LmMbRosterTap): boolean;
    _lmMbRosterDrag(e: PointerEvent): void;
    _lmMbRosterReset(): void;
    _lmMbRosterFree(): void;
    _lmMbRosterOn?: boolean;
    _lmMbMobileRoster?: boolean;
    _lmMbRosterEl?: HTMLElement;
    _lmMbRosterLast?: string | null;
    _lmMbRosterAt?: { left: number; top: number } | null;
    _lmMbTeamFit(el: HTMLElement | null): void;
    _lmMbTeamDy?: number;
    /* #276 A4-HUD-14: the board moved beside a roster too high to go below (margin-left) */
    _lmMbTeamDx?: number;
    _lmMbRosterHeld?: LmMbRosterHeld | null;
    _lmMbRosterTap?: LmMbRosterTap | null;
    _lmMbRosterTapAt?: number;
    _lmRainbowApplied?: boolean;
    blockPopups(): void;
    unblockPopups(): void;
    /* the HUD elements (app-ui-bindings.js setUI finds them; null before it, read only after it ran) */
    statsHUD: HTMLElement;
    timeHUD: HTMLElement;
    activeParties: HTMLElement;
    top5pos: HTMLElement;
    top5totalMass: HTMLElement;
    top5totalPlayers: HTMLElement;
    leaderboardPositionsHUD: LmLbHud | null;
    leaderboardDataHUD: LmLbHud | null;
    displayLeaderboardData(data: string): void;
    /* #266 FX-UI-09: the compact leaderboard's row limit (0: every row), applied by the rows' writer */
    _lmLbSetRows(limit: number): void;
    _lmLbApplyRows(): void;
    _lmLbRowLimit?: number;
    _lmLbRowsHid?: boolean;
    /* #266 FX-UI-10: the phone's full stats line open (<html>.lm-stats-open) */
    _lmStatsOpen?: boolean;
    _lmStatsToggle(open?: boolean): boolean;
    /* the stats line: the HTML and element last written, the 250 ms / 1 s timers (null: off) */
    _statsHUDLastHTML?: string | null;
    _statsHUDLastEl?: HTMLElement;
    _displayStatsInterval?: number | null;
    _displayTimeInterval?: number | null;
    /* n: the player's own-cell count (undefined: lmTimeAlive only reads) */
    _lmAliveText(p: LmConnection | LmMbUnit, n?: number): string;
    /* the clock and leaderboard fit: phone (no fit), the minimap rows' top, the leaderboard observer */
    _lmClockPhone?: boolean;
    _lmClockClear(): void;
    /* the clock's place to be redone (_lmLbFit), and the base top and inline top / right its last
     * complete placing used and wrote (displayTime places it again only when they differ) */
    _lmClockDirty?: boolean;
    _lmClockBase?: number;
    _lmClockTopW?: string;
    _lmClockRightW?: string;
    /* col: only the minimap and rows under that column (Infinity when none is) */
    _lmMmRowsTop(mm: HTMLElement, m: DOMRect, col?: { left: number; right: number }): number;
    _lmLbFitWatch(lb: HTMLElement, mm: HTMLElement | null): void;
    _lmLbFitRo?: ResizeObserver;
    _lastTop5Html?: string;
    /* the teamboard list's element when _lastTop5Html was written (_lmTop5Write: stored only after the write) */
    _lastTop5El?: HTMLElement;
    /* approx (#255 R12): the team total holds a row whose sum is not of one proven send (written with a leading ~) */
    _lmTop5Write(html: string, mass: number, players: number, approx?: boolean): void;
    /* #255 R12: a row's mass as the team list shows it: a leading ~ when the sum is not of one proven send */
    _lmTop5Mass(p: LmTop5Row): string;
    /* #255 R13: the mass of all our living players (the team total's own part), 0 for none */
    _lmTop5Own(): number;
    /* #257 TT-R26: the accessible name of row o's target link */
    _lmTop5TargetLabel(o: number): string;
    /* the URL the teamboard shows for a teammate's skin (its picture's own URL or the canonical key once
     * ready); '' for no loadable skin URL, while it loads and after it failed (the Legend icon) */
    _lmTeamboardSkinSrc(skinUrl: unknown): string;
    /* the skin URL of a teamboard row: its Legend Mod skin, else the one its cells show (customSkinKey) */
    _lmTeamboardSkinUrl(p: LmTop5Row): string;
    /* the sector cell of a teamboard row (both list styles); pgExpired: the ghost list is too old to read */
    _lmTop5SectorHtml(p: LmTop5Row, pgExpired: boolean): string;
    /* Legend Voice: the speaking mark after a teamboard row's nick ('' when not speaking or ambiguous) */
    _lmTop5SpeakingHtml(p: LmTop5Row): string;
    /* #257 TT-R02: the row is the selected Team Target teammate's (by relay id, Show targeting on); the mark's colour */
    _lmTop5Selected(row: LmTop5Row | null | undefined): boolean;
    _lmTop5TargetColor(): string;
    displayChatHistory(on: boolean): void;
    clearChatHistory(on: boolean): void;
    setHideChat(): void;
    /* the echo of a line this socket sent: true, 'team' for a team line, false: not ours */
    _lmElOwnChatEcho(text: string, socket: WebSocket | null): boolean | 'shown';
}
interface LmApplication {
    /* the base state of app-core.js's literal: name and version of the client, the minimap update
     * ticks, the FPS counter (fpsLastRequest: its last second, null before), the teamboard rows
     * shown, the minimap text, the canvas scale and the colour, sound and skin lists */
    name: string;
    version: string;
    updateTick: number;
    updateMaxTick: number;
    rFps: number;
    renderedFrames: number;
    fpsLastRequest: number | null;
    top5limit: number;
    minimapText: string;
    noColors: boolean;
    virusSound: HTMLAudioElement | null;
    blacklist: string[];
    /* skin URL -> 1: skins that do not load */
    brokenSkins: Record<string, number>;
    /* the old replay buffer (not filled any more: Replay Studio keeps its own) */
    replayData: unknown[];
    replays: { r: unknown[] };
    replayMode: boolean;
    /* the spectated ghost's position (+ the map offset), kept in ghostX / ghostY */
    getghostX(): number;
    getghostY(): number;
    /* hotkeys, macros and menu actions without a value */
    doubleBotSplit(): void;
    tripleBotSplit(): void;
    popBotSplit(): void;
    splitBot16(): void;
    splitBot32(): void;
    crazyDoubleSplit(): void;
    popSplit(): void;
    tripleSplit(): void;
    toggleSkins(): void;
    toggleCells(): void;
    setShowTop5(): void;
    setShowTime(): void;
    setShowSplitRange(): void;
    setShowGhostCellsInfo(): void;
    setShowSplitInd(): void;
    setShowTeammatesInd(): void;
    setShowOppColors(): void;
    setShowSkins(): void;
    setShowStats(): void;
    setShowFood(): void;
    setShowHUD(): void;
    setShowGrid(): void;
    setShowMiniMapGuides(): void;
    setShowLb(): void;
    setShowBgSectors(): void;
    setHideSmallBots(): void;
    setShowNames(): void;
    setShowMass(): void;
    setShowMiniMap(): void;
    setShowFullSpectator(): void;
    setShowIngameSpectator(): void;
    toggleAutoZoom(): void;
    toggleDeath(): void;
    /* #266 FX-UI-29: noSkins, LM.showCustomSkins and LM.showCustomSkin from defaultmapsettings.noSkins */
    _lmNoSkinsSync(): void;
    autoResp(): void;
    toggleAutoResp(): void;
    changeSpectatorMode(): void;
    multiboxback(): boolean;
    _lmMbStep(dir: number): boolean;
    multiboxFollowMouse(): void;
    setAnimatedRainbowColor(): void;
    displayPartyBots(): void;
    tempUnblockPopups(): void;
    applyHudBlur(): void;
    displayParties(): void;
    hideChat(): void;
    exportSettings(): void;
}
/* addBox, lmPreloadUnitSkin: engine/spect.js (checked), typed by its JSDoc */
declare function play(): void;                          /* modules/server/server-search.js (window.play) */
declare var Languageletter366: string;                  /* the language packs */
/* modules/ui/copy-tools.js (window.tcm2): the animated canvas text hooks */
declare var tcm2: { f?: { override?: () => void; restore?: () => void } } | undefined;

/* ---- TYPE-W2: the window names engine/core/app, engine/core/account and engine/core/economy read or
 * write, each with the file that writes it ---- */
/* economy/boosts.js: a running boost by product id (expiresAt: ms) */
interface LmActiveBoost { productId?: string; type?: string | null; expiresAt: number; [field: string]: unknown }
/* app/app-skins.js: the download queue all skin loads share */
interface LmSkinLoadQueue {
    queue: LmSkinLoadTask[];
    activeCount: number;
    maxConcurrent: number;
    maxQueued: number;
    processing: boolean;
    push(task: (done: () => void) => void, priority: boolean | undefined, cancel: () => void): void;
    dropQueued(): void;
    cancelAll(list: LmSkinLoadTask[]): void;
    process(): void;
}
/* app/app-skin-upload.js: the custom skin create request waiting for its answer */
type LmSkinCreatePending = { createdAt: number; skinName: string; timeoutId: number | null; ownerCurrent?: (() => boolean) | null; sock?: WebSocket | null; seq?: number };
/* app/xp-panel.js getOfficialAgarXpState: the level and XP the panels show */
interface LmOfficialXpState { level: number; currentXp: number; totalXp: number; percent: number }
interface Window {
    /* app/app-skins.js: the queue all skin downloads share (made by the first loadSkin, which checks it) */
    _skinLoadQueue: LmSkinLoadQueue;
    /* app/app-skin-upload.js: the leagues request type asked last (1 current, 2 last week), the
     * player opened it (not the auto brew) and the skin create request */
    _leaguesRequestType: number;
    /* the potion open requests sent and not answered yet, oldest first (app-skin-upload.js openPotion,
     * world/proto-economy.js reads them; at most 3, each for 15 s) */
    _lmPotionOpens?: LmPotionOpenEntry[];
    _userInitiatedPotionOpen: boolean;
    _lmSkinCreatePending: LmSkinCreatePending | null;
    /* app/app-ppv7.js: the waves received, the old team socket is off */
    _lmWavesReceived: number;
    /* app/app-server-session.js: the replay token of the replay being joined */
    replayToken: string | null;
    /* app/app-server-session.js: the server identity of a game address (its token: the address bar's
     * ?sip= and the Join box; an agar.io arena id, a private server's host), for windows naming a server */
    _lmServerIdentity?: (ws: string, isRoomUrl: ((url: string) => boolean) | undefined) => { text: string | null | undefined, needBtoa: boolean, serverIP?: string, serverArena?: string };
    /* app/app-play-controls.js: the Expanding Land spectate button follows the world */
    _lwUpdateWorldSpecBtn: () => void;
    /* app/app-profile-identity.js: the owned agar.io skin is looked up once; the nick it was set for */
    findOwnedVanillaSkinOnce: boolean;
    lastusednameforskin: string;
    /* Date.now() when a multibox death opened the menu (0: none); written only by
     * lmMbPlayers.setDeathMenuAt (STATE-13; callers: app-multibox.js, input-handlers.js, mb-players.js, spect.js) */
    _lmMbDeathMenuAt: number;
    /* app/app-visual-controls.js: the multibox units follow the mouse; the animated skins' check period */
    multiboxFollowMouse: boolean | null;
    preSetanimateSkincheck: number;
    /* app/app-ui-bindings.js: the switch keys are bound */
    _lmSwitchKeys: boolean;
    /* app/xp-panel.js: the XP panels */
    getOfficialAgarXpState(fallbackLevel?: unknown, fallbackXp?: unknown, fallbackLimit?: unknown): LmOfficialXpState;
    updateLegendXpPanel: () => void;
    updateOfficialXpPanel: (level?: string | number | null, expPercent?: string | number | null) => void;
    /* the account's level, XP and the XP of the next level: accessors of agar-config/agar-identity.js,
     * written through lmIdentitySet (STATE-9b; undefined until the account's first level) */
    agarioLEVEL: number;
    agarioXP: number;
    agarioNextXP: number;
    /* account/user-info.js (agar-config/agar-auth.js, agar-identity.js): the account */
    _lastAllTimeScore: number;
    _lastAllTimeScoreExact?: string | undefined;
    agarioID: string;
    agarioProfileName: string;
    expandingLandUID: string;
    googlePic: string;
    /* account/user-settings.js (world/packet-dispatcher.js, modules/shop/skin-equip.js): the agar.io skin
     * the account wears, the one the server equipped, and the equip the player asked for */
    UserVanillaSkin: string | null;
    serverEquippedSkinId: string | undefined;
    _lmSkinEquipEpoch?: number | undefined;
    _lmLastSkinMismatchLogAt: number;
    _lmSkinEquipId: string | null;
    _lmSkinEquipTime: number;
    /* economy/boosts.js, quests.js, potions.js (agar-config/agar-auth.js resets them): the running boosts
     * and quests and their repaint timers, the auto brew timer */
    _lmActiveBoosts: Record<string, LmActiveBoost>;
    _lmBoostTicker: number | null;
    _lmActiveQuests: LmActiveQuest[];
    _lmQuestTicker: number | null;
    autobrewTimer: number | null;
    /* #236 item 5 (economy/potions.js _lmPotionAuto): its check after a potion packet, and the brew end each slot's free skip token was tried on */
    _lmPotionAutoTimer?: number;
    /* #236 review ECO-R10: for the confirmed P1 account they were tried by (who: 'a:' agarioUID / 'e:' expandingLandUID) */
    /** #236 ECO-R12: the skip-token tries per confirmed P1 account, most recent first, at most 8 */
    _lmPotionSkipTried?: Array<{ who: string; tried: Record<string, number> }>;
    /* challenges/core/live-game.js (#140): the live daily trophy collector, set only while a published
     * day is tracked (undefined otherwise: the world update and leaderboard sites check it once) */
    _lmLive?: LmLiveHooks | undefined;
    /* challenges/core/live-game.js: the activation and UI of live daily trophies (loaded by
     * feature-loaders.js at the first eligible spawn, or by the Profile's trophy line) */
    LMLiveGame?: LmLiveGameApi | undefined;
    /* stats/history-badges.js (#140): fills the Profile's daily trophy line (the profile stats opened) */
    _lmLiveTrophiesProfile?: (() => void) | undefined;
    /* challenges/core/live-game.js (#221): the Clan Warfare participants source (core/clan-ffa.js), set
     * only while a day requiring observe.clan-ffa is tracked; app-ppv7.js readAgileCommand hands it
     * every Agile command 16 of the relay room (one property check otherwise) */
    _lmClanFfa?: LmClanFfaReceiver | undefined;
}
interface LmClanFfaReceiver {
    receive(senderPid: number, payload: string, relayGen: number, roomSeq: number): void;
}
/* The collector's entry points in the world update (agar-world-updates.js) and the leaderboard
 * (packet-dispatcher.js). Each is called for the main connection only, never throws into the parser
 * and does bounded work: begin snapshots the own cells, eat stages one eat record (before the eat
 * changes the victim), commit publishes what was staged after a committed update (after the own
 * death check), fault discards it, board reads a committed leaderboard. */
interface LmLiveHooks {
    competitionPie?(conn: LmConnection, shares: readonly number[], colors: readonly string[] | null): void;
    competitionBR?(conn: LmConnection, phase: 'start' | 'state' | 'result' | 'invalid', value: number): void;
    begin(conn: LmConnection): void;
    /* #143 (contract 1.3.0 cell deltas): read once per update after begin; only while it is true the
     * world update calls rec for each applied cell record (isNew: the record made a new cell object)
     * and gone for each cell of the remove list it is about to remove */
    deltas(): boolean;
    rec(conn: LmConnection, id: number, cell: LmCell, isNew: boolean): void;
    gone(conn: LmConnection, id: number, cell: LmCell): void;
    /* victim undefined: the eat record's victim is not in view */
    eat(conn: LmConnection, eaterRaw: number, eater: LmCell | undefined, victimRaw: number, victim: LmCell | undefined): void;
    commit(conn: LmConnection): void;
    fault(conn: LmConnection): void;
    board(conn: LmConnection): void;
}
interface LmLiveGameApi {
    /* the main player spawned (feature-loaders.js, hook spawnAcked) */
    spawn(conn: LmConnection): void;
    /* '' while tracking, otherwise why not (unpublished, server, mode, practice, replay, assisted, ...) */
    reason(): string;
    /* ends tracking (saves what was observed); the next eligible spawn activates again */
    stop(): Promise<void>;
    /* writes the Profile's Daily Challenges entry lines (today of 5 and 15, month, year, all time) into el; never rejects */
    profile(el: HTMLElement): Promise<void>;
    /* #221, #223: the controlled staging path (challenges/LIVE.md "Staging"): track the package days/<date>/r<revision>
     * (published or not) into a separate ledger database, no production trophy; null ends it. Developer console only. */
    stage(date: string | null, revision?: number): boolean;
    /* #223 B6: the entry's window reads its data here (read only, on request) */
    readonly daily: LmDailyApi;
}
/* #223 B6: the Daily Challenges data of the current scope (challenges/core/live-game.js). Every result
 * names the scope it was read for: a view shows it only while that is still the current scope. */
interface LmDailyTotals { readonly trophies: number; readonly awards: number }
interface LmDailySummary {
    readonly scope: string;
    readonly year: number;
    /* today's UTC MM-DD */
    readonly date: string;
    /* today's completed trials (1-5) and the trophies a day can give */
    readonly todaySlots: readonly number[];
    readonly dayMax: number;
    readonly today: LmDailyTotals;
    readonly month: LmDailyTotals;
    readonly yearTotals: LmDailyTotals;
    readonly all: LmDailyTotals;
    /* per badge 'D|slot' (D: the day of the month, 1-31): how often it was earned (all time, this year, this
     * month), its last dates (YYYY-MM-DD, newest first, at most 12), the oldest date read and the rule
     * revisions it was earned under (at most 8) */
    readonly badges: Readonly<Record<string, LmDailyBadgeStat>>;
    /* this month's completed trials per day of the month ('DD' -> slots) */
    readonly monthDays: Readonly<Record<string, readonly number[]>>;
    /* the history was longer than the pages read (readMax awards, the newest): the totals and counts are a
     * lower bound, and a badge earned only before the oldest date read (oldest) is not in badges */
    readonly capped: boolean;
    readonly readMax: number;
    readonly oldest: string;
    /* the page's ledger epoch the summary was read at (LmDailyApi.epoch) */
    readonly epoch: number;
}
interface LmDailyBadgeStat {
    readonly n: number;
    readonly year: number;
    readonly month: number;
    readonly dates: readonly string[];
    readonly first: string;
    readonly revisions: readonly number[];
}
interface LmDailyTrial { readonly slot: number; readonly title: string; readonly instructions: string; readonly trophies: number }
interface LmDailyDescription {
    readonly category: string; readonly title: string; readonly banner: string; readonly trials: readonly LmDailyTrial[];
    /* the package's challenge page (banner/index.html), its introduction and its rule revision */
    readonly page?: string; readonly introduction?: string; readonly revision?: number;
    /* the category's player-facing introduction (manifest.json `summary`, #234): shown below the title; display only */
    readonly summary?: string;
}
/* today's evaluators as this page tracks them (LmDailyApi.live) */
/* joined (#238 DC-V01): the running life was already running when tracking began (or, in Teams, a Multibox unit played in it) */
interface LmDailyLive { readonly scope: string; readonly year: number; readonly date: string; readonly state: string; readonly slots: readonly LmDailySlotView[]; readonly joined: boolean }
interface LmDailySlotView {
    readonly slot: number;
    readonly completed: boolean;
    readonly disabled: string;
    readonly progress: readonly Readonly<{ label: string; current: number; target: number; done: boolean; unit?: string }>[];
}
interface LmDailyToday {
    readonly scope: string;
    readonly year: number;
    readonly date: string;
    /* the next UTC midnight (ms) */
    readonly resetAt: number;
    /* null: no published day today (or it could not be read) */
    readonly day: LmDailyDescription | null;
    /* the trials of today stored in the ledger */
    readonly awarded: readonly number[];
    /* the evaluators' counters while this page tracks today, else null */
    readonly live: readonly LmDailySlotView[] | null;
    readonly state: string;
    /* #238 DC-V01: the running life is a joined one (live only; false without it) */
    readonly joined: boolean;
    /* why today is not tracked here ('' while it is) */
    readonly reason: string;
    /* the page's ledger epoch when the read started (#251 MED-DC-LEDGER-EPOCH: an award committed during it moves past it) */
    readonly epoch?: number;
}
interface LmDailyAward { readonly id: string; readonly year: number; readonly date: string; readonly slot: number; readonly trophies: number; readonly at: number; readonly revision?: number }
interface LmDailyPage { readonly scope: string; readonly awards: readonly LmDailyAward[]; readonly next: string | null }
interface LmDailyApi {
    scope(): string;
    /* fresh: read the ledger again, not the cached totals (#251 MED-DC-LEDGER-EPOCH: Today found another ledger state) */
    summary(fresh?: boolean): Promise<LmDailySummary>;
    today(): Promise<LmDailyToday>;
    /* one page (1-50) of awards, newest first, after the id before (null: the newest) */
    history(before: string | null, limit: number): Promise<LmDailyPage>;
    /* one day's description (MM-DD: a date or a monthly category '01-DD'); null when not published */
    describe(date: string): Promise<LmDailyDescription | null>;
    /* a badge's mark (HTML of numbers only): its category's emblem (the day of the month, one SVG sprite put into the page once) in its trial's tier ring */
    badge(day: number, slot: number, earned: boolean, px?: number, chip?: boolean): string;
    /* today's counters and state as this page tracks them, synchronous (null: not tracked here) */
    live(): LmDailyLive | null;
    /* moves with every award committed on this page: a view read at an older epoch reads again */
    epoch(): number;
}
