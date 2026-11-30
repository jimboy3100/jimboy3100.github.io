/* The application area (engine/core/app, boot, loader, stats, rooms, ui, replay): window.application
 * as merged from its files, the cell objects of cell-model.js, and the page globals these files use
 * by their bare name (with the file that defines them). */

/* window._lmMergeDescriptors (engine/core/boot/lib-guard.js): copies the property descriptors of
 * source onto target (getters stay getters). The source's methods are typed by the target's type
 * (`this` is the target), so an object merged into window.application (cast to LmApplication) gets
 * the parameter types of LmApplication; an `any` target keeps the old untyped call. NoInfer: the
 * target alone decides T. Same form as render.d.ts's in u-jsd-render (its LmMergeSource does this
 * for DrawRender only): at the merge one generic declaration is enough. */
type LmAppMergeSource<T> = 0 extends (1 & T) ? any : Partial<T> & ThisType<T>;
interface Window {
    _lmMergeDescriptors<T>(target: T, source: NoInfer<LmAppMergeSource<T>>): T;
}

/* A cell (engine/core/world/cell-model.js ogarbasicassembly, not checked: another session changes
 * its jelly points now). The fields its constructor sets that the checked files read; the world,
 * multibox, skin and render code add ~150 more, so any other key stays `any` (the compatibility
 * boundary until cell-model.js has its own contract). Same base as render.d.ts's LmCell in
 * u-jsd-render (interfaces merge: x, y, size have the same types there). */
interface LmCell {
    [key: string]: any;
    x: number;
    y: number;
    size: number;
    /* the u32 the server sent (main connection) */
    id: CellId;
    targetX: number;
    targetY: number;
    targetSize: number;
    color: string;
    nick: string;
    targetNick: string;
    mass: number;
    isFood: boolean;
    isVirus: boolean;
    isPlayerCell: boolean;
    removed: boolean;
    /* the jelly perimeter points and their velocities: their shape is being changed, read them loosely */
    points: unknown;
    pointsVel: unknown;
}

/* window.application as the checked app files see it (each casts its local `application` to
 * LmApplication): the members of the descriptor objects merged into it (one block per file below;
 * interfaces merge) and the fields their methods use. No index signature: a member a checked file
 * uses must be declared here. window.application itself keeps its looser type (lm-globals.d.ts) for
 * the files that are not checked. */
interface LmApplication extends LmApplicationMultibox {
}

/* engine/core/app/app-chat-upload.js */
/* a toastr kind (toastr[type]) */
type LmToastType = 'success' | 'info' | 'warning' | 'error';
/* a line of chatHistory / commandHistory: raw nick and text for the canvas chat bubbles (message is
 * the parsed markup when it has any), nickHtml / messageHtml escaped for the chat box; noBubble: the
 * sender's cells are not known; rp / rpi: the Replay session and packet of a replayed line (-1: live) */
interface LmChatLine { nick: string; message: string; nickHtml: string; messageHtml: string; time: number; noBubble?: boolean; rp: number; rpi: number }
/* a line this client sent on Expanding Land, to know the server's echo of it (team: sent as team chat 202) */
interface LmElSentLine { text: string; at: number; socket: WebSocket | null; team?: boolean }
/* parseSkinMeta: the fields of a skin's plist metadata that were found */
interface LmSkinMeta { name?: string; color?: number; colorHex?: string; creationDate?: string }
/* a mixer channel of the mod's sounds (LMNotifications.soundVolume) */
type LmSoundChannel = 'chat' | 'commands' | 'gameplay' | 'notifications';
/* defaultmapsettings.debug: the top bar debug switch (setDebug; render-frame.js and spect.js read it),
 * a runtime flag that is no setting of the schema, so not in LmSettingsValues */
type LmDebugSettings = LmSettingsValues & { debug?: boolean };
interface LmApplication {
    /* t: a relay packet (Delta chat, type 1 / 2) */
    readDeltaChatMessage(t: DataView): void;
    /* t: a relay chat packet (101 chat, 102 command) */
    readChatMessage(t: DataView): void;
    /* true: sent; false: rate limit, empty or no chat socket; undefined: Expanding Land's 2 s limit */
    sendChatMessage(type: number, message: string): boolean | undefined;
    prepareCommand(command: string): string;
    /* command: the number n of the quick chat command chatCommand['comm' + n] */
    sendCommand(command: number): void;
    addChatUser(id: number, name: string): void;
    /* the chat id given to a nick of game-server chat (from 0x40000001 up) */
    serverChatUserId(nick: string): number;
    /* '' when not known */
    getChatUserNick(id: number): string;
    /* toastr[type](message, title, options), also shown when the Notification centre mutes it */
    _lmAskedToast(type: LmToastType, message: string, title?: string, options?: Record<string, unknown>): unknown;
    muteChatUser(id: number): void;
    unmuteChatUser(id: number): void;
    isChatUserMuted(id: number): boolean;
    /* the chat text as HTML (escaped; an image / video tag or emoticons) */
    parseMessage(string: string): string;
    parseEmoticons(string: string): string;
    /* caseof: 101 chat, 102 command; plId: the sender's chat id (0: none); unnamed / srvName: see the method */
    displayChatMessage(time: string, caseof: number, plId: number, msg: string, unnamed?: string | null, srvName?: string | null): void;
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
    /* null: no URL */
    setSound(audioUrl: string | null | undefined): HTMLAudioElement | null;
    playSound(audio: HTMLAudioElement | null | undefined): void;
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
    updateTarget(nick: string | null | undefined, skinUrl: string | null | undefined, x: number, y: number, mass: number, color: string | null | undefined, lbgpi?: number | null): void;
    /* protobuf varint bytes */
    writeVarint(value: number): number[];
    /* the plist footer field of a skin upload: [tag 18, length varint, XML bytes] */
    generateStrictFooter(name: string, colorHex: string): number[];
    /* opcode 70 (DNA buy); false: not sent */
    softPurchase(purchaseId: string): boolean;
    /* the account requests (sendProto): false when not sent */
    claimGifts(giftIds: string[]): boolean;
    /* slot: the potion slot (a number or its text) */
    brewPotion(slot: number | string): boolean;
    openPotion(slot: number | string, isUserAction?: boolean): boolean;
    activateTimedEvent(eventId: string): boolean;
    activateQuest(productId: string): boolean;
    activateBoost(productId: string): boolean;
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
    sendProto(type: number, payload: Record<string, unknown>): boolean;
    /* a 512x512 PNG8; false: refused or not sent */
    uploadCustomSkin(imageUint8Array: Uint8Array, skinName: string, skinColorHex: string): boolean;
    setupSkinUploadInterface(): void;
    init(): void;
    /* the agar.io account as the server last sent it (window.legendmod.user, server JSON read through
     * Number()), else a stand-in kept in _user (a getter / setter of this file) */
    user: Record<string, unknown>;
    /* fields this file makes when first needed: the muted nicks, chat id -> nick (last 300), the
     * game-server chat ids by nick and the last one given, the last mention notification (Date.now()),
     * init()'s intervals started, the point object lmPlayerPoint fills, the target's quadrant info */
    _lmMutedNicks?: Set<string>;
    _lmChatNicks?: Map<number, string>;
    _lmSrvChatIds?: Map<string, number>;
    _lmSrvChatNext?: number;
    _lmMentionNotifAt?: number;
    _lmIntervalsSet?: boolean;
    _lmSecPt?: { x?: number; y?: number };
    targetLbgpi?: number;
}
declare var emoticonicons: Record<string, string>;                             /* engine/core/settings/theme-presets.js */
declare function lmSoundVolume(key: string): number;                            /* engine/core/agar-config/agar-actions.js */
declare var Languageletter369: string;                                          /* the language packs ("dead") */
/* window.SpecialDeals (modules/shop/shop-modal.js): the shop window, opened on a tab (undefined until it loads) */
declare var SpecialDeals: ((defaultTab?: string) => void) | undefined;

/* engine/core/app/app-ppv7.js (the team relay socket application.socket, Protocol v7 reader,
 * wave pings, VNR rotation) */
/* the team relay socket (ogarioWS: marks the mod's relay socket) */
interface LmRelaySocket extends WebSocket { ogarioWS?: boolean }
/* a way to the team relay: window.ogarioWS (the standby-server wrapper, page global) or our socket */
interface LmRelayRoute { readonly readyState: number; send(data: ArrayBuffer): void }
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
}
type LmTeamMate = InstanceType<typeof minimapCell> & LmTeamMateExtra;
/* a row of application.top5: the teamboard players (updateTeamPlayers adds the teammate's id,
 * colour, skin URL and map fingerprint) */
interface LmTop5Row { nick: string; x: number; y: number; mass: number; id?: number | string; color?: string | null; skin?: string; lbgpi?: number }
/* lmWaveStats: the team wave counters of Copy debug info (route: the way the last wave went) */
interface LmWaveStats {
    received: number; shown: number; rendered: number; expired: number; ownEcho: number; duplicate: number;
    noMap: number; malformed: number; sent: number; notSent: number; route: string;
}
/* the last 8 waves sent (lo / hi: the halves of our ID) and received (u / p: user and player ID); t: Date.now() */
interface LmWaveSentRec { lo: number; hi: number; type: number; x: number; y: number; t: number }
interface LmWaveRecvRec { u: number; p: number; type: number; x: number; y: number; t: number }
/* lmPlayerPoint's out object and result */
interface LmPlayerPoint { x: number; y: number; mass: number }
/* the lastSent* fields sendPlayerData compares and keeps */
type LmLastSentKey = 'lastSentNick' | 'lastSentClanTag' | 'lastSentSkinURL' | 'lastSentCustomColor' | 'lastSentPartyToken' | 'lastSentServerToken';
interface LmApplication {
    /* the team relay socket (null before the first connect and after closeConnection) */
    socket: LmRelaySocket | null;
    /* the relay URL the socket was opened to, the reconnect state (retries: drops in a row; the
     * retry timer; the 60 s slow poll after 20 drops; reconnecting: the next connect is a reconnect) */
    _lmRelayTarget?: string;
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
    connect(): void;
    Socket3connect(srv: unknown): void;
    SLGconnect(srv: unknown): void;
    SLGconnect2(srv: unknown): void;
    closeConnection(): void;
    closeSLGConnection(): void;
    reconnect(): void;
    isSocketOpen(): boolean;
    isSLGSocketOpen(): boolean;
    /* appends value as a varint (7 bits per byte) */
    writeUint32(data: number[], value: number): void;
    createView(value: number): DataView;
    /* opcode + UTF-16 string */
    strToBuff(offset: number, str: string): DataView;
    sendBuffer(value: DataView): void;
    sendSLG(i: unknown, t: unknown): void;
    handleMessage(message: MessageEvent): void;
    handleSLGMessage(message: unknown): void;
    readMessage(message: DataView): void;
    readPlayerRemove(view: DataView): void;
    /* false: 250 teammates and none of them can be dropped */
    _lmTeamRoom(): boolean;
    readPpv7(view: DataView): void;
    requestQuadrant(targetPlayerID: number): void;
    readQuadrantRequest(view: DataView): void;
    readQuadrantResponse(view: DataView): void;
    lmWaveStats(): LmWaveStats;
    lmWaveOffsetX(): number;
    lmWaveOffsetY(): number;
    /* axis 0: x, 1: y */
    lmTeamScale(axis: number): number;
    lmTeamWorldOut(view: DataView): LmPlayerPoint;
    lmTeamWorldIn(tm: LmTeamMate, x: number, y: number): boolean;
    lmWaveSeen(userID: number, playerID: number, type: number, x: number, y: number, now: number): boolean;
    lmWaveSenderIndex(playerID: number, id32: number): number | null;
    readWavePing(view: DataView): void;
    /* null: not a typed ping (5..8) */
    lmPingLabel(type: number): string | null;
    /* color: anything but a #rrggbb text is replaced */
    addLmPing(x: number, y: number, type: number, color: unknown): void;
    /* [x, y]; null: no cursor position */
    lmMarkerPoint(): [number, number] | null;
    sendTeamPing(type: number): void;
    drawLmPingsMiniMap(ctx: CanvasRenderingContext2D, offX: number, offY: number, scale: number): void;
    sendTeamWave(): void;
    lmWaveRoute(): LmRelayRoute | null;
    /* false: not sent */
    sendWavePing(wx: number, wy: number, type: number): boolean;
    /* 1 spawn, 2 death, 3 join */
    sendPlayerState(state: number): void;
    sendPlayerSpawn(): void;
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
    sendDeltaRoom(): void;
    sendPartyData(): void;
    sendPlayerUpdate(): void;
    sendPlayerPosition(): void;
    /* an object sent hidden in a game-server chat line (opcode 99) */
    sendChatInvisibleData(dataObj: Record<string, unknown>): void;
    sendSocket3Info(type: string, message: unknown): void;
    sendSocket3Position(): void;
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
    /* b: a teammate's map fingerprint 0..3; false: not usable */
    setvnr(b: number): boolean;
    _retranslateAllOnFlip(oldFlipX: boolean, oldFlipY: boolean, newMat: [boolean, boolean]): void;
    /* b: an absolute vnr 0..3 (window.manualRotation); false: not one */
    settechvnr(b: number): boolean;
    updatevnr(): void;
    updateTeamPlayers(): void;
    updateParties(t: DataView): void;
}
/* engine/core/multibox/mb-camera-hud.js: where the player you control is (fills out's x, y, mass and
 * returns it; null: no client) */
declare function lmPlayerPoint<T extends { x?: number; y?: number; mass?: number }>(mainOnly: boolean, screen: boolean, out: T): (T & LmPlayerPoint) | null;
/* engine/core/multibox/mb-camera-hud.js: the units' minimap trails by slot (pts: drawn coordinates) */
interface LmMbTrail { pts: { x: number; y: number }[]; p: unknown }
declare var _lmMbTrails: (LmMbTrail | null)[];
/* engine/core/multibox/mb-food-dedup.js: every pellet placed again, and the pellet box (rev: its changes) */
declare function lmFoodReplaceAll(): void;
declare var _lmFoodBox: { arr: unknown; len: number; ok: boolean; rev: number; x0: number; y0: number; x1: number; y1: number };

/* engine/core/app/app-skins.js */
/* a picture of customSkinsCache: the downloaded image (_failed: this candidate was rejected, _lmBlob:
 * the blob it was decoded from, which lets the WebGL skin upload decode off the main thread;
 * videoWidth / videoHeight: it is a <video> of loadSkin's video branch, see Video below) or one
 * of its circle canvases (_lmSrc / _lmSrcRect: the source picture and the part of it drawn, for the
 * WebGL upload; _lmCircle: already cut to a circle) */
interface LmSkinImage extends HTMLImageElement { _failed?: boolean; _lmBlob?: Blob; videoWidth?: number; videoHeight?: number }
interface LmSkinCanvas extends HTMLCanvasElement { _failed?: boolean; _lmSrc?: LmSkinPic; _lmSrcRect?: number[]; _lmCircle?: boolean }
type LmSkinPic = LmSkinImage | LmSkinCanvas;
/* url (+ '_cached', '_cached2', '_cached3', '_cached4') -> picture */
type LmSkinCache = Record<string, LmSkinPic>;
/* loadSkin's third argument: true (a 2-frame sheet), 'animatedSkins', 'fbSkin' or none */
type LmSkinAnim = boolean | 'animatedSkins' | 'fbSkin' | undefined;
/* a loaded skin waiting for its canvases (_lmSkinJobAdd) */
interface LmAppSkinJob extends LmSkinJob { img: LmSkinCache; url: string; obj: LmSkinImage; animated: LmSkinAnim }
/* the download queue shared by all loadSkin calls (window._skinLoadQueue) and a waiting download */
interface LmSkinLoadTask { run: (done: () => void) => void; prio: boolean; cancel: (() => void) | undefined }
/* _lmSkinKeys: the map keys of a nick (cn: clean nick; n0 / c0: + "#000000"; nh / ch: + the lowered
 * colour hx; nc: + the colour col as given) */
interface LmSkinNickKeys { cn: string; n0: string; c0: string; hx: string | null; nh: string; ch: string; col: string | null; nc: string }
/* a minimap context (ogarioCtx: marks the contexts the old ogario drawing code made) */
interface LmOgarioCtx extends CanvasRenderingContext2D { ogarioCtx?: boolean }
/* navigator.deviceMemory (Chromium only: undefined elsewhere) */
interface Navigator { deviceMemory?: number }
interface LmApplication {
    loadSkin(img: LmSkinCache, url: string, animated?: LmSkinAnim, isPriority?: boolean): void;
    checkgraphics(): void;
    _lmSkinJobMax: number;
    _lmSkinDecodeMax: number;
    _lmSkinJobAdd(img: LmSkinCache, url: string, imageObj: LmSkinImage, animated: LmSkinAnim, isPriority: boolean | undefined): void;
    _lmSkinJobTrim(): void;
    _lmSkinJobDropOne(job: LmAppSkinJob): void;
    _lmSkinDecodeNext(): void;
    _lmSkinJobsSchedule(): void;
    _lmSkinJobRun(job: LmAppSkinJob): void;
    _lmSkinCanvases(url: string, animated: LmSkinAnim): void;
    cacheSkin(skinCache: LmSkinCache, animated: LmSkinAnim): void;
    cacheSkin2(skinCache: LmSkinCache): void;
    cacheSkin3(skinCache: LmSkinCache): void;
    cacheSkin4(skinCache: LmSkinCache): void;
    cacheSkinAnimated(skinCache: LmSkinCache, animated: LmSkinAnim): void;
    _lmCacheWholeSkin(queue: string[], suffix: string): void;
    _lmSkinDepth(): number;
    _lmSkinCircle(depth: number): LmSkinCanvas;
    _lmSkinCacheMax: number;
    _lmTouchSkin(url: string): void;
    _lmActiveSkinKeys(): string[];
    _lmSkinKeys(nick: string, color: string | null | undefined, hexColor: string): LmSkinNickKeys;
    _lmUrlKeys(url: string): { c3: string; c: string };
    _lmTrimSkinCache(): void;
    /* null: no usable picture yet */
    getCachedSkin(skinCache: LmSkinCache, skinMap: string | null | undefined): LmSkinPic | null;
    clearOwnCustomSkin(nick: string, color?: string | null): void;
    teamSkinUrl(nick: string, loose?: boolean): string | null;
    cacheCustomSkin(nick: string, color: string | null | undefined, skinUrl: string, vanilla?: boolean): void;
    _lmSkinSet(key: string, url: string, vanilla: boolean | undefined): void;
    _lmSkinAt(key: string, custom: boolean, vanilla: boolean): string | null;
    checkSkinsMap(nick: string, color?: string | null): boolean;
    getCustomSkin(nick: string, color?: string | null, skinKey?: string | null, nameOnly?: boolean, own?: boolean): LmSkinPic | null;
    /* null: no skin */
    customSkinKey(nick: string, color?: string | null, skinKey?: string | null, nameOnly?: boolean, own?: boolean): string | null;
    _lmSkinCacheKey(skinUrl: string): string;
    /* "A1".."E5" ('' while the map size is unknown) */
    calculateMapSector(t: number, xgh2: number, closeExpr?: boolean): string;
    /* a number below 1000, else "12.3k" (or the Mass format text) */
    shortMassFormat(value: number): number | string;
    updateDeathLocations(t: number, e: number): void;
    _lmMmSpecPE(): void;
    _lmMmSpecClick(e: MouseEvent): void;
    drawMiniMap(): void;
    drawMiniMapSectors(x: number, y: number, size: number, height: number, scale: number): void;
    resetMiniMapSectors(): void;
    drawSelectedCell(ctx: CanvasRenderingContext2D): void;
    dTok(ctx: CanvasRenderingContext2D, size: number): void;
    setVirusColor(size: number): string;
    setVirusStrokeColor(size: number): string;
    setAutoHideCellInfo(t: number): boolean;
    setParty(): void;
    createParty(): void;
    joinParty(): void;
    leaveParty(): void;
    closeParty(): void;
    flushData(): void;
    _lmResetSentPartyData(): void;
    flushPartyData(): void;
    flushCells(): void;
    sendResyncRequest(): void;
    flushSkinsMap(): void;
    flushChatData(): void;
    getWS(ws: string): void;
    /* the address of a server token (null: none) */
    recreateWS(token: string): string | null;
    createServerToken(): void;
    updateServerInfo(): void;
    gameServerConnect(ws: string): void;
    gameServerReconnect(): void;
    gameServerJoin(token: string): void;
    /* its fields (made by its methods when first needed) */
    /* original skin URL -> the key loadSkin keeps it under (_skinUrlAliasN: entries, started again at 2000) */
    _skinUrlAlias?: Record<string, string>;
    _skinUrlAliasN?: number;
    /* url -> Date.now() of its last failure / its failed retries so far */
    _failedSkinURLs?: Record<string, number>;
    _failedSkinRetries?: Record<string, number>;
    /* URLs being downloaded or waiting for their canvases */
    _pendingSkinLoads?: Set<string>;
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
    _lmSkinTrimAt?: number;
    _lmSkinBudget?: number;
    _lmLooseNickMemo?: Map<string, string>;
    _lastColor?: string;
    _lastColorLower?: string;
    /* 512 px divided by it is the skin canvas size (1, 2, 4, 8; unset: 512) */
    graphics?: number;
    _lmMmSpecOn?: boolean;
    _lmMmSpecEl?: HTMLElement;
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
declare function _lmSkinRes(): LmSkinResolver;                                  /* engine/core/boot/runtime-globals.js */
/* ogario/skinresolver.js (window.LMSkinResolver) or its stand-in: resolve gives the cache key and the places to try */
interface LmSkinResolver { resolve(u: string): { key: string; cands: string[]; path: string; kind: string } | null }
declare function _lmSkinLooksEmpty(img: CanvasImageSource): boolean;            /* engine/core/boot/runtime-globals.js */
declare function _isValidSkin(s: LmSkinPic | null | undefined): boolean;        /* engine/core/boot/runtime-globals.js */
declare var _RE_CLAN_TAG: RegExp;                                              /* engine/core/boot/runtime-globals.js */
declare function _lmSetTokenBox(sel: string, value: string): void;             /* engine/core/boot/runtime-globals.js */
declare function _lmTokenBoxDone(sel: string): void;                           /* engine/core/boot/runtime-globals.js */
declare function deleteGamemode(temp?: boolean, restoreLast?: boolean): void;  /* engine/core/boot/runtime-globals.js */
/* the arena token packing (runtime-globals.js): region index + IPv4 bytes <-> one number */
declare function fromLong(packed: number): number[];
declare function toLong(ip: number[]): number;
declare const awsRegions: string[];
declare const ranges: number[];
/* window.RecordedArenasSpecifications (runtime-globals.js): an array used as a map, protocol key -> recorded data */
declare var RecordedArenasSpecifications: Record<string, unknown[]>;
/* window.changeUrl (engine/core/input/input-handlers.js): takes no argument (the one createServerToken passes is ignored) */
declare function changeUrl(ignored?: string): void;
/* self.master (engine/master/master-client.js): the agar.io master client, untyped (compatibility boundary) */
declare var master: any;
/* window.LMHudHelpers (modules/hudhelpers.js): the Mass format text */
declare var LMHudHelpers: { formatMass(mass: number, mode: number, shortMass: boolean): string };
declare function getActiveSpect(unitNumber: number | null): LmMbUnit | null;    /* engine/core/multibox/mb-players.js */
declare function lmGhostListExpired(lm: LmConnection, now: number): boolean;   /* engine/core/multibox/mb-ghosts.js */
/* engine/core/multibox/mb-camera-hud.js: the minimap trail and the multibox dots (false: none drawn) */
declare var LM_MINIMAP_TRAIL_MS: number;
declare var LM_MB_RING_DEFAULT_COLORS: Record<number, string>;
declare function lmMiniMapTrail(ctx: CanvasRenderingContext2D, tr: { x: number; y: number }[], x: number, y: number, tick: boolean,
    mapSize: number, r: number, l: number, n: number, col: string): void;
declare function lmMbMiniMapMarkers(ctx: CanvasRenderingContext2D, r: number, l: number, n: number, th: unknown, trail: boolean): boolean;
declare function _lmElTeamsActive(client: unknown): boolean;                    /* engine/core/settings/theme-presets.js */
declare function _isExpandingLandClient(client: unknown): boolean;              /* engine/core/settings/theme-presets.js */
/* engine/core/boot/runtime-globals.js: a <video> (src, appended to the page when append is true).
 * loadSkin's video branch keeps it where the images go and reads it through the fields they share */
declare var Video: new (src?: string, append?: boolean) => LmSkinImage;

/* fields and methods of the unchecked app files */
interface LmApplication {
    /* (app-skins.js) app-core.js: the skin caches and their canvas queues (url -> picture, nick -> url;
     * vanillaSkinKeys: the keys holding an agar.io skin; nickSkinSeen, world-cell-updates.js: the last
     * skin seen per name) */
    customSkinsCache: LmSkinCache;
    customSkinsMap: Record<string, string>;
    vanillaSkinKeys: Record<string, string>;
    nickSkinSeen?: Record<string, string>;
    cacheQueue: string[];
    cacheQueue2: string[];
    cacheQueue3: string[];
    cacheQueue4: string[];
    cacheQueueSkinAnimated: string[];
    /* (app-skins.js) render-frame.js: the frame's start time while a frame is drawn (0: none);
     * render-webgl-shaders.js: the skin jobs' average ms (lmSkinJobsRun), shared with the GPU uploads */
    _lmTouchNow?: number;
    _lmSkinJobMs?: number;
    /* (app-skins.js) app-core.js: the minimap (null until drawMiniMap first runs; the context is read
     * only after it was made there) and its sectors canvas */
    miniMap: HTMLCanvasElement | null;
    miniMapCtx: LmOgarioCtx;
    miniMapSectors: HTMLCanvasElement | null;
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
    /* (app-chat-upload.js) app-core.js: the chat state (playerID: our relay chat id, null before the
     * relay gave one; chatMutedUsers: chat id -> nick; the histories feed the chat bubbles), the
     * chat sounds (null: no URL) and the teammate target (targetStatus 0 none, 1 alive, 2 dead) */
    playerID: number | null;
    chatMutedUsers: Record<string, string>;
    chatMutedUserIDs: number[];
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
    setTargetingHUD(): void;
    displayTime(): void;
    setCenteredLb(): void;
    setVanillaSkins(): void;
    setTweenMaxEffect(): void;
    displayStats(): void;
    setBlockPopups(): void;
    /* (app-chat-upload.js) app-menu.js */
    loadProfiles(): void;
    setLang(): void;
    setMenu(): void;
    setUI(): void;
    setShowQuickMenu(): void;
    setShowSkinsPanel(): void;
    setProfile(): void;
    setMainButtons(): void;
    setStreamMode(): void;
    setHideSkinUrl(): void;
    setProfileboxShadow(): void;
    /* (app-ppv7.js) app-core.js: the team relay URL, the region sent to it, the mass fallback, the
     * player's position (+ the map offset) and mass, the teamboard */
    publicIP: string;
    region: string;
    playerMass: number;
    getPlayerX(): number;
    getPlayerY(): number;
    getMass(): number;
    displayTop5(): void;
}

/* vendor jQuery: untyped library (compatibility boundary) */
declare var $: any;

/* window.LMEvents (lib-guard.js): what an event carries (frozen before the listeners get it; an
 * object gets .context) and a listener (_lmOrig: the listener a once() wrapper calls) */
type LmEventData = { [key: string]: unknown } | string | number | boolean | null | undefined;
type LmEventListener = ((data: LmEventData) => unknown) & { _lmOrig?: LmEventListener };

/* globals of other areas' files these files call by their bare name */
declare function lmMyPosition(): { x: number; y: number; mass: number } | null; /* engine/core/multibox/mb-camera-hud.js */
declare function _lmElTeamChat(client: unknown): boolean;                       /* engine/core/settings/theme-presets.js */
declare function lmObsResetAll(): void;                                         /* engine/core/multibox/mb-food-dedup.js */

/* app-helpers.js: skin layers, skin jobs, the WebGL text atlas */
/* the layers of the WebGL skin texture array: used[layer] = frame it was last drawn (-1: free),
 * owner[layer] = what uploaded it (the renderer's keys; null: nobody) */
interface LmSkinLayers { max: number; next: number; used: number[]; owner: unknown[] }
/* a skin job (cacheSkin canvases, GPU uploads): seen = Date.now() a draw last asked for it (0: never),
 * own: asked for by an own or multibox unit cell */
interface LmSkinJob { seen: number; own?: boolean }
/* the per-frame budget both skin queues share (lmSkinSlack) and a queue's lane (lmSkinJobsRun) */
interface LmSkinSlack { stamp: number | null; used: number }
interface LmSkinLane { starved?: boolean }
interface LmSkinSlackFn { (): LmSkinSlack; s?: LmSkinSlack }
interface LmTextShelf { y: number; h: number; used: number; free: number[] }
interface LmTextPage { top: number; shelves: LmTextShelf[] }
interface LmTextAtlas { w: number; h: number; maxPages: number; pages: LmTextPage[]; freed: number }
interface LmTextSlot { page: number; x: number; y: number; cw: number; h: number; shelf: LmTextShelf; freed?: boolean }

/* stats/history-badges.js */
/* lmHudBg: one box image being loaded (n: failed fetches so far, timer: the retry) */
interface LmHudBgState { url: string; css: string; n: number; timer: number; busy: boolean; failed: boolean }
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
/* a badge (m: the metric it needs, n: how much) and the numbers they are checked against (null: unknown) */
interface LmBadgeDef { id: string; m: string; nameKey: string; name: string; reqKey: string; req: string; icon: string; n: number; tier: string; col: string }
type LmBadgeMetrics = Record<string, number | null>;
/* localStorage lmBadges per account: earned ids, metrics seen, last update */
interface LmBadgeRec { e: string[]; f: string[]; t?: number }

/* ui/team-panels.js: teammates' skins by nick (lmTeamSkinMap; loose: nick without spaces and symbols) */
interface LmTeamSkins { exact: Map<string, string>; loose: Map<string, string> }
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
declare var temp: any;                    /* repeatSendingSpecialSkins, many old handlers */
declare var Socket3: any;                 /* engine/core/agar-config/agar-actions.js: the team relay socket */
declare var customLMID: number;           /* engine/core/agar-config/agar-actions.js */
declare var SpecialEffectPlayers: Record<string, string>; /* engine/core/agar-config/agar-actions.js: nick -> effect */
declare var clanpass: string | null;      /* modules/boot/boot-state.js (?pass=) */
declare var MSGCOMMANDS: string;          /* modules/boot/boot-state.js, modules/chat/chat-embeds.js */
declare var MSGCOMMANDS2: string;         /* modules/chat/chat-embeds.js */
declare var MSGNICK: string;              /* modules/chat/chat-embeds.js */
declare var Premadeletter0: string;       /* the language packs */
declare var consoleMsgLM: string;         /* engine/core/boot/runtime-globals.js */
/* defined by engine/core/settings/map-settings.js and engine/master/master-config.js, which u-jsd-cfg
 * checks (its types win there): declared here only until those files are checked on this branch
 * too; DROP THIS BLOCK AT THE MERGE */
declare var ogarcopythelb: any;
declare var textLanguage: Record<string, string>;
declare var profiles: { nick: string; clanTag: string; skinURL: string; color: string }[];
declare function fancyCount2(str: string | null | undefined): number;
/* window.chatCommand (engine/master/master-config.js sets it on window only): the bare name needs this */
declare var chatCommand: Record<string, string>;

/* ui/gui-context-chat.js */
/* the constructor keeps one measuring context (minimapCell._measureCtx) */
interface LmMinimapCellCtor { _measureCtx?: CanvasRenderingContext2D }
/* an animated skin of modules/skins/animated-skins.js (nick -> skin; frames: imgur ids, delay in s) */
interface LmAnimatedSkin { id?: string; color: string; frames: { id: string; delay: number }[] }
interface LmAnimSkinJob { nick: string; skin: LmAnimatedSkin; at: number[]; shown: number }
interface LmAnimSkinsState { gen: number; timer: number | null; t0: number; period: number; jobs: LmAnimSkinJob[] }
/* animateCustomSkin keeps its by-id index on itself */
interface LmAnimateCustomSkinFn { _idx?: Record<string, LmAnimatedSkin>; _src?: Record<string, LmAnimatedSkin> }
/* Date.prototype.yyyymmdd, added by PreLcCelebration */
interface LmDateMmDd extends Date { yyyymmdd(): string }
declare var animatedskins: Record<string, LmAnimatedSkin>; /* modules/skins/animated-skins.js (window.animatedskins) */
declare var Premadeletter123: string;     /* the language packs */
/* vendor/context-menu.min.js */
declare class ContextMenu {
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
declare function _lmG2Tag(tag: string): string;  /* engine/core/world/profiler.js: '<b>[tag]:</b> ' */
/* a known arena of a region + mode list (players: the last count, null: not counted yet; names: the
 * named players of its last leaderboard, to spot one arena listed under two addresses) */
interface LmSbEntry {
    host: string; endpoint: string; listKey: string; index: number; alias: string;
    players: number | null; bots?: number; checkedAt: number; status: string;
    queued: boolean; active: boolean; lastAttempt: number; fails: number; offline: boolean; seenScan: number;
    names?: string[] | null; namesAt?: number;
}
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
interface LmSbCurrent { host: string; key: string; since: number; raw: number | null; rawAt: number; bots: number; fromLb: boolean; names?: string[] }
interface LmSbScan { token: number; running: boolean; key: string; attempt: number; error: string; timer: number | null }
interface LmSbJoin { host: string; key: string; alias: string; startedAt: number }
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
declare var LMSmallTools: { redactReport?(text: string): string };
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
interface LmRoomReply { status: number; data: any }
/* the body of POST join and of POST create */
interface LmRoomJoinBody { code?: string; id?: string; password?: string }
interface LmRoomCreateBody { mode: string; bots: number; tier: number; maxPlayers: number; public: boolean; password?: string; name?: string }
/* the room window (#lm-room-modal) and the handlers it keeps on itself */
interface LmRoomModal extends HTMLDivElement {
    _lmPaint?: (note?: string, isErr?: boolean) => void;
    _lmOnOpen?: () => void;
    _lmClose?: (replaced?: boolean) => void;
    _lmEsc?: boolean;
}
/* the room window's sliders: _lmRoomOpen sets min, max, step and value as numbers (the DOM converts them) */
interface LmRoomRangeInput extends HTMLInputElement {
    get min(): string; set min(v: string | number);
    get max(): string; set max(v: string | number);
    get step(): string; set step(v: string | number);
    get value(): string; set value(v: string | number);
}
