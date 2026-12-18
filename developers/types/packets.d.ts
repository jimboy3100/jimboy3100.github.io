/* The packet dispatcher: engine/core/world/packet-dispatcher.js and the protobuf handler files split out
 * of it, proto-economy.js, proto-account.js, proto-skins.js, proto-arena.js (checked). Their members of
 * window.legendmod (merged into LmConnection below, so the methods of its _lmMergeDescriptors literal
 * take these parameter types), the records its parsers build and the page globals it calls by their
 * bare name. The fields it reads and writes on `this` (playerCellIDs, indexedCells, leaderboard,
 * battleRoyale ...) are LmConnection's, declared in connection.d.ts with the files that share them.
 *
 * Ids and coordinates: the own cell id of opcode 32 is a CellId (the u32 the server gives cell.id,
 * world-cell-updates.js). Positions of the binary packets (opcode 69 ghost cells, 178 / 249 Battle
 * Royale border, 251 party friends, 252 minimap ghosts) are int32 in the connection's raw frame
 * (coords.d.ts RawServerPosition), kept as two plain numbers: the code never builds the
 * { space, x, y, source } record, so they are numbers here. */

/* opcode 178 (Battle Royale state) as _lmParseBr178 reads it: players and flags always; the area
 * when flags & 3; its target when flags & 2. x / y / targetX / targetY: the raw server frame (int32);
 * shrinkTime in ms (the packet sends seconds). */
interface LmBr178 {
    players: number;
    flags: number;
    state?: number;
    x?: number;
    y?: number;
    radius?: number;
    shrinkTime?: number;
    targetX?: number;
    targetY?: number;
    targetRadius?: number;
}

/* one record of opcode 5 (Facebook friends online, LM.fbOnline): the player id, the Facebook id and,
 * when the board has the player, the nick of his leaderboard row */
interface LmFbOnlineUser extends LmFbFriend {
    id: number;
    fbId: string;
    nick?: string;
}

/* A protobuf message as proto.decoder.js decodes it (window.decodeMobileData: the envelope, LmProtoEnvelope;
 * decodeCompressedMobileData, world/native-proto.js: the inflated message, LmProtoMessage, with its type
 * number). One record types every message of the schema (proto.decoder.js `proto`, the `Data` message
 * and the messages under it): the schema's fields the client reads, each optional (a field of another
 * message is not there), with its schema type (int32 / uint32 / float: number, bool: boolean, a
 * message: LmProtoFields or null, repeated: an array). protobufjs gives a field the message has but
 * the wire left out its default (0, '', false, null, []). */
/* a uint64 field: a number, or a Long when the page has long.js (protobufjs util.Long) */
interface LmProtoLong { toNumber(): number; }
type LmProtoFields = {
    __for?: number;
    accountAge?: number;
    actionCounters?: LmProtoActionCounters | null;
    actionCountersUpdateField?: LmProtoActionCounters | null;
    activateBoostResponseField?: LmProtoFields | null;
    activateQuestResponseField?: LmProtoFields | null;
    activateRewardLinkResponseField?: LmProtoFields | null;
    activateTimedEventResponseField?: LmProtoFields | null;
    activateUserRewardsResponseField?: LmProtoFields | null;
    active?: boolean | number[];
    allTimeScore?: number | LmProtoLong;
    _lmAllTimeScoreExact?: string; // local decoder metadata, never a protobuf field
    amount?: number;
    area?: LmProtoFields | null;
    auth?: string;
    avatarUrl?: string | undefined;
    bot?: boolean;
    brewPotionForSlotResponseField?: LmProtoFields | null;
    cellId?: number;
    center?: LmProtoFields | null;
    claimGiftsResponseField?: LmProtoSingleUpdate | null;
    claimable?: LmProtoFields[];
    code?: string;
    configurationChangeField?: LmProtoFields | null;
    consumeRequestsField?: LmProtoFields | null;
    country?: LmProtoFields[];
    deltaAmount?: number;
    disconnectField?: LmProtoFields | null;
    displayName?: string;
    eventId?: string;
    events?: LmProtoFields[];
    expiresInSeconds?: number;
    facebookInvitationRewardUpdatesField?: LmProtoSingleUpdate | null;
    finalLevel?: number;
    finalXpForLevel?: number;
    friends?: LmProtoFields[];
    gameArenaCurrentSafeAreaField?: LmProtoFields | null;
    gameArenaPartyCellUpdatesField?: LmProtoFields | null;
    gameArenaPartyCells?: LmProtoFields[];
    gameArenaPartyLeaderboardEntriesUpdatesField?: LmProtoFields | null;
    gameArenaPartyLeaderboardEntries?: LmProtoFields[];
    gameBattleRoyaleArenaPhaseField?: LmProtoFields | null;
    gameEnterResponseField?: LmProtoFields | null;
    gameOverField?: LmProtoFields | null;
    gameSessionStats?: LmProtoFields | null;
    gameType?: number;
    games?: LmProtoFields[];
    gamesPlayed?: number;
    genericVideoAdRewardTokenResponseField?: LmProtoFields | null;
    goal?: number;
    highestMass?: number;
    inappPurchaseResponseField?: LmProtoFields | null;
    isNewUser?: boolean;
    key?: number;
    latestConfiguration?: number;
    latestCountryCode?: string;
    league?: LmProtoFields[];
    leagueRequestType?: number;
    leagueType?: number;
    level?: number;
    lmDailyChallengesField?: LmProtoFields | null;
    lmKiller?: LmProtoFields | null;
    lmMatchHistoryResponseField?: LmProtoFields | null;
    lmServerEventsField?: LmProtoFields | null;
    loginResponseField?: LmProtoLoginResponse | null;
    longestTimeAlive?: number;
    mass?: number;
    massConsumed?: number | LmProtoLong;
    _lmMassConsumedExact?: string; // local decoder metadata, never a protobuf field
    member?: LmProtoFields | null;
    mostCellsEaten?: number;
    newUserPotion?: LmProtoFields | null;
    nextAvailableInSeconds?: number;
    nick?: string;
    nickname?: string;
    noProperResponseField?: LmProtoFields | null;
    offerBundleResponseField?: LmProtoFields | null;
    openPotionForProductResponseField?: LmProtoFields | null;
    openPotionForSlotResponseField?: LmProtoFields | null;
    origin?: number;
    ownerId?: number;
    pingId?: number;
    playerPosition?: number;
    playerThatPassed?: LmProtoFields | null;
    playerThatWasPassed?: LmProtoFields | null;
    pongField?: LmProtoFields | null;
    potionInfo?: LmProtoFields | null;
    potionsObtained?: number;
    productId?: string;
    productUpdates?: LmProtoFields[];
    purchaseId?: string;
    purchaseWalletUpdatesField?: LmProtoFields | null;
    questsCompleted?: number;
    radius?: number;
    rank?: number;
    realm?: number | undefined;
    realmId?: string | undefined;
    realmInfo?: LmProtoFields | null;
    reason?: number;
    requestGiftsField?: LmProtoFields | null;
    result?: number;
    /* #236: a potion slot (userPotions, newUserPotion) and a game over's potionInfo */
    secondsRemaining?: number;
    slot?: number;
    status?: number;
    wouldHaveWonPotion?: boolean;
    serverTime?: number;
    skinId?: string;
    skinsCreated?: number;
    softPurchaseResponseField?: LmProtoFields | null;
    token?: string;
    tokens?: LmProtoFields | null;
    totalOnlineFriends?: number;
    totalPartyMembersInArena?: number;
    transactionId?: number | LmProtoLong;
    type?: number | string;
    updateType?: number;
    updateUserSettingsResponseField?: LmProtoFields | null;
    updatedUserSettings?: LmProtoUserSetting[];
    userActiveQuests?: LmProtoUserQuest[];
    userBoostItem?: LmProtoFields | null;
    userBoosts?: LmProtoFields[];
    userFriendListUpdateField?: LmProtoFields | null;
    userFriends?: LmProtoFields[];
    userGifts?: LmProtoFields | null;
    userId?: string;
    userInfo?: LmProtoUserInfo | null;
    userLeaguesInfo?: LmProtoFields | null;
    userLeaguesInfoResponseField?: LmProtoFields | null;
    userLeaguesPassUpdateField?: LmProtoFields | null;
    userPartyMember?: LmProtoFields | null;
    userPartyMembershipUpdateField?: LmProtoFields | null;
    userPotions?: LmProtoFields[];
    userQuest?: LmProtoUserQuest | null;
    userSessionId?: string;
    userSettings?: LmProtoUserSetting[];
    userSettingsUpdates?: LmProtoUserSetting[];
    userSkinsCreateResponseField?: LmProtoFields | null;
    userSkinsDeleteField?: LmProtoFields | null;
    userStats?: LmProtoFields | null;
    userStatsResponseField?: LmProtoFields | null;
    userSubscriptions?: LmProtoFields | null;
    userTimedEvent?: LmProtoFields | null;
    userTimedEventUpdatesField?: LmProtoFields | null;
    userTimedEvents?: LmProtoFields[];
    userUnapprovedSkinsIds?: string[];
    userWallet?: LmProtoWalletItem[];
    userWalletItem?: LmProtoWalletItem | null;
    valueInt32?: number;
    valueString?: string;
    virus?: boolean;
    walletUpdates?: LmProtoFields | null;
    walletUpdatesField?: LmProtoFields | null;
    world?: LmProtoFields[];
    x?: number;
    xp?: number;
    xpLevelUpdates?: LmProtoFields[];
    xsolla?: string;
    y?: number;
    /* not schema fields: the leagues list sets isLastWeek on the response it dispatches
     * (leaguesInfoUpdate); the agar.io core's own decoded subscriptions object has a getter for
     * active (get_active); a product update's wallet item and its product id under the older names
     * (walletItem, id) */
    isLastWeek?: boolean;
    /* #227: a typed 131 reply no request waited for, taken whole for this account and week (proto-account.js) */
    unrequested?: boolean;
    get_active?: () => number[] | null | undefined;
    walletItem?: LmProtoFields | null;
    id?: string;
};
type LmProtoMessage = LmProtoFields & {
    type: number;
};
/* the account sub-messages the handlers take as typed records (updateWalletInfo, updateUserSettings,
 * displayActiveQuests, updateUserInfo, the action counters): protobufjs gives a decoded message every
 * scalar and list of its own type (its default when the wire left it out), so those are always there */
type LmProtoWalletItem = LmProtoFields & { type: number; productId: string; amount: number; };
type LmProtoUserSetting = LmProtoFields & { key: number; valueString: string; valueInt32: number; };
type LmProtoUserQuest = LmProtoFields & { type: string; gameType: number; goal: number; productId: string; expiresInSeconds: number; };
type LmProtoActionCounters = LmProtoFields & { questsCompleted: number; potionsObtained: number; skinsCreated: number; };
type LmProtoUserInfo = LmProtoFields & {
    userId: string; level: number; displayName: string; realmInfo: LmProtoFields | null; xp: number; isNewUser: boolean;
    actionCounters: LmProtoActionCounters | null; latestCountryCode: string; accountAge: number;
};
type LmProtoLoginResponse = LmProtoFields & {
    userInfo: LmProtoUserInfo | null; userWallet: LmProtoWalletItem[]; userSettings: LmProtoUserSetting[];
    userActiveQuests: LmProtoUserQuest[]; userSessionId: string;
};
/* #141 item 14: a multibox unit's own account economy as its socket's 102 answers gave it, read only
 * (world/economy-handlers.js lmEconomyRead, shown in the roster by lmEconomySummary). gen: the socket
 * generation of the login it came with (another socket of the unit shows none until its own login);
 * coins / dna: null until a wallet item said; boosts: the boost inventory by product id; active: the
 * running boosts; quests: the active quests (until: Date.now() ms of their end) */
interface LmUnitEconomy {
    gen: number;
    coins: number | null;
    dna: number | null;
    boosts: Record<string, number>;
    active: { productId: string; until: number }[];
    quests: { type: string; goal: number; until: number }[];
    /* #236: the timed events (hourlyBonus, dailyQuest, potionSkipBrew) -> the Date.now() ms each is
     * available again; the quest activation items (wallet type 4) and the skip-brew tokens (type 9) by
     * product id; the potion slots 1-3 as the server last listed them (null: not listed); when a game
     * over said a potion would have dropped with a free slot; the login's new-user flag */
    events: Record<string, number>;
    questItems: Record<string, number>;
    skipTokens: Record<string, number>;
    potions: Record<number, LmPotionPick> | null;
    potionMissedAt: number;
    newUser: boolean;
    /* #236: this account's own requests: one pending per kind (lmUnitEcoSend), the last confirmed result
     * of each kind (code: the server's result, -1 timed out), the time a refused or timed-out automatic
     * kind is asked again, the brew each slot's free skip token was tried on (lmPotionAutoPick), and the
     * skip-brew timed event owed after a confirmed brew */
    pending: Partial<Record<LmUnitEcoOp, LmUnitEcoPending>>;
    /* ECO-R01: a request that timed out and is still out (lmUnitEcoExpire): its kind is not sent again
     * until its late answer settles it or this account's next login starts a new economy */
    unanswered: Partial<Record<LmUnitEcoOp, LmUnitEcoPending>>;
    results: Partial<Record<LmUnitEcoOp, LmUnitEcoResult>>;
    holdUntil: Partial<Record<LmUnitEcoOp, number>>;
    skipTried: Record<string, number>;
    skipEventDue?: boolean;
}
/* #236: a potion slot as the brew / open choices read it (P1's potionsStatus entries and a unit's
 * LmUnitEconomy.potions): status 1 obtained, 2 brewing (until readyAt, Date.now() ms), 3 ready */
interface LmPotionPick { slot: number | string; status: number; readyAt?: number; productId?: string }
/* #236: the kinds of account request a Multibox account sends on its own socket */
type LmUnitEcoOp = 'hourly' | 'dailyQuest' | 'skipEvent' | 'quest' | 'boost' | 'buy' | 'brew' | 'open';
interface LmUnitEcoArg { slot?: number; productId?: string; purchaseId?: string; price?: number; currency?: string }
interface LmUnitEcoPending { op: LmUnitEcoOp; at: number; slot: number; productId: string; purchaseId: string; price: number; currency: string }
/* code: the server's result (purchase, brew, open), -1 not answered yet; timed events (no result of their
 * own): 1 reward confirmed by its wallet items, 3 not available yet, 0 answered without a confirmed outcome.
 * late: the answer came after its 30 s (it still belongs to that request: its slot and product) */
interface LmUnitEcoResult { ok: boolean; code: number; at: number; productId: string; slot: number; late: boolean }
/* #236 ECO-R03: why a Multibox account may not send a request of a kind now ('' it may): lmUnitEcoBlock */
type LmUnitEcoBlock = '' | 'pending' | 'unanswered' | 'busy' | 'hold';
/* #236 item 2: a boost's price for one Multibox account as the shop configuration gives it now
 * (lmUnitEcoOffer): its purchase id, the price in coins or DNA, the account's balance of that
 * currency (null unknown) and whether it is enough */
interface LmUnitEcoOffer { productId: string; purchaseId: string; price: number; currency: 'coin' | 'dna'; balance: number | null; enough: boolean }
/* economy/quests.js lmQuestDescribe: a quest's 'Visual - Quests' row, its goal as the server sent it and
 * converted by the row's divisor, and the description with that goal */
interface LmQuestDescription { visual: LmAgarConfigRow | null; divisor: number; rawGoal: number; displayGoal: number; description: string }
/* #236 item 3 (economy/quests.js): one running quest's progress estimate, for one account and quest instance. best: the
 * best value of one finished game (raw, as the goal; a position: the lowest above 0), null before a counted game;
 * games: the finished games counted; reachedAt: when the estimate reached the goal (0: not); listedAfterReach: a
 * later server quest list still had the quest */
interface LmQuestEstimate {
    account: string; type: string; goal: number; productId: string; expiresAt: number;
    best: number | null; games: number; reachedAt: number; listedAfterReach: boolean;
}
/* claimGiftsResponseField and facebookInvitationRewardUpdatesField: one product update, not a list */
type LmProtoSingleUpdate = Omit<LmProtoFields, 'productUpdates'> & {
    productUpdates?: LmProtoFields | null;
};
/* the envelope unpackageMessage takes (the schema's Data message): the decoded one (onMobileData), or
 * the one it makes around an inflated message (contentType 1, with the protocol inventory's session of
 * that inflation) */
type LmProtoEnvelope = {
    contentType?: number;
    uncompressedData?: LmProtoMessage | null;
    compressedData?: Uint8Array | null;
    uncompressedSize?: number;
    _lmAuditEpoch?: number | undefined;
    _lmFromLife?: number;
    _lmAccountOk?: boolean;
};

/* the _lmOp<N> methods the opcode tables of _lmHandlePacket name (packet-dispatcher.js) */
type LmPacketOp =
    | '_lmOp5'
    | '_lmOp16'
    | '_lmOp17'
    | '_lmOp18'
    | '_lmOp20'
    | '_lmOp21'
    | '_lmOp32'
    | '_lmOp49'
    | '_lmOp50'
    | '_lmOp53'
    | '_lmOp64'
    | '_lmOp69'
    | '_lmOp85'
    | '_lmOp87'
    | '_lmOp99'
    | '_lmOp101'
    | '_lmOp102'
    | '_lmOp103'
    | '_lmOp104'
    | '_lmOp112'
    | '_lmOp114'
    | '_lmOp118'
    | '_lmOp128'
    | '_lmOp131'
    | '_lmOp160'
    | '_lmOp161'
    | '_lmOp172'
    | '_lmOp176'
    | '_lmOp177'
    | '_lmOp178'
    | '_lmOp179'
    | '_lmOp180'
    | '_lmOp200'
    | '_lmOp201'
    | '_lmOp203'
    | '_lmOp220'
    | '_lmOp222'
    | '_lmOp226'
    | '_lmOp241'
    | '_lmOp242'
    | '_lmOp249'
    | '_lmOp250'
    | '_lmOp251'
    | '_lmOp252'
    | '_lmOp253'
    | '_lmOp254'
    | '_lmOp255';
interface LmNativePartyMember {
    displayName: string;
    userId: string;
}
interface LmNativePartyState {
    seq: number;
    ownerIds: Set<number>;
    lbOwnerIds: Set<number>;
    members: Map<number, LmNativePartyMember>;
    lbPositions: Map<number, number>;
    totalInArena: number;
}
interface LmConnection {
    /* opcode 203 Section 2 (the personal decay stats) at offset into target, for the main connection and
     * the multibox units; false (target's danger tail cleared, nothing else) when too short or its 4-byte
     * danger tail is cut */
    _lmReadElDecay(data: DataView, offset: number, target: LmElDecayInfo): boolean;
    /* opcode 178 read into a new record; null when the packet is cut inside a part its flags announce */
    _lmParseBr178(data: DataView): LmBr178 | null;
    /* the zero-terminated UTF-8 string of a packet at s: str, s past its 0 byte (or the packet end), cut
     * when the packet ended before a 0 byte */
    _lmPacketStr(data: DataView, s: number): { str: string; s: number; cut: boolean };
    /* one binary packet of the main connection (ws-packet-guard.js handleMessage, after the cipher) */
    _lmHandlePacket(data: DataView): void;
    /* opcode -> its _lmOp<N> method, two families with disjoint keys: agar.io and the Ogar servers,
     * and the private servers and Expanding Land (54 is read as 53 before the lookup) */
    _lmOpsAgar: Readonly<Partial<Record<number, LmPacketOp>>>;
    _lmOpsPrivate: Readonly<Partial<Record<number, LmPacketOp>>>;
    /* one opcode each, the packet as _lmHandlePacket got it (its first byte is the opcode) */
    _lmOp5(data: DataView): void; _lmOp16(data: DataView): void; _lmOp17(data: DataView): void; _lmOp18(data: DataView): void;
    _lmOp20(data: DataView): void; _lmOp21(data: DataView): void; _lmOp32(data: DataView): void; _lmOp49(data: DataView): void;
    _lmOp50(data: DataView): void; _lmOp53(data: DataView): void; _lmOp64(data: DataView): void; _lmOp69(data: DataView): void;
    _lmOp85(data: DataView): void; _lmOp87(data: DataView): void; _lmOp99(data: DataView): void; _lmOp101(data: DataView): void;
    _lmOp102(data: DataView): void; _lmOp103(data: DataView): void; _lmOp104(data: DataView): void; _lmOp112(data: DataView): void;
    _lmOp114(data: DataView): void; _lmOp118(data: DataView): void; _lmOp128(data: DataView): void; _lmOp131(data: DataView): void;
    /* #257: the Facebook friend position every view draws, or null (setting off, hidden, another
     * connection, no number, older than 30 s) */
    _lmFbArrowLive(now?: number): LmFbArrow | null;
    _lmOp160(data: DataView): void; _lmOp161(data: DataView): void; _lmOp172(data: DataView): void; _lmOp176(data: DataView): void;
    _lmOp177(data: DataView): void; _lmOp178(data: DataView): void; _lmOp179(data: DataView): void; _lmOp180(data: DataView): void;
    _lmOp200(data: DataView): void; _lmOp201(data: DataView): void; _lmOp203(data: DataView): void; _lmOp220(data: DataView): void;
    _lmOp222(data: DataView): void; _lmOp226(data: DataView): void; _lmOp241(data: DataView): void; _lmOp242(data: DataView): void;
    _lmOp249(data: DataView): void; _lmOp250(data: DataView): void; _lmOp251(data: DataView): void; _lmOp252(data: DataView): void;
    _lmOp253(data: DataView): void; _lmOp254(data: DataView): void; _lmOp255(data: DataView): void;
    /* an opcode without a method (Garix captcha 230, the EL beacon 240, the older map event 200 form, ...) */
    _lmOpDefault(data: DataView): void;
    /* opcode 102: the raw-text agar.io login parse and the protobuf message node; its message types
     * (option) in three ranges, each switch with the same default; type 62 is the Game Over */
    _lmOp102Raw(data: DataView): void;
    _lmOp102Node(data: DataView): void;
    _lmOp102Msg1(node: LmPbNode, option: number, response: number): void;
    _lmOp102Msg60(node: LmPbNode, option: number): void;
    _lmOp102Msg100(node: LmPbNode, option: number): void;
    _lmOp102GameOver(node: LmPbNode): void;
    /* the packets per second counter (pps, totalPackets) */
    countPps(): void;
    /* window.agarioLEVEL of the raw account response (proto-arena.js), through lmIdentitySet (STATE-9b) */
    _lmSetAgarioLevel(level: number): void;
    /* opcode 102: the protobuf bytes after the opcode (null / undefined: nothing to read) */
    onMobileData(msg: Uint8Array | null | undefined): void;
    unpackageMessage(r: LmProtoEnvelope | null | undefined): void;
    /* a disconnect reason of the protobuf messages (1-16; any other number or none: unknown) */
    disconnectMessage(type: number | undefined): void;
    /* the product updates of a protobuf message (the wallet items among them) */
    updateProducts(prod: ArrayLike<LmProtoFields> | null | undefined): void;
    _lmProtoStillCurrent(seq: number, sock: unknown, epoch: number): boolean;
    /* a 102 the session could not keep (its own queue full, or the shared inflate queue: #146 LM-B55): the
     * queue's epoch ends and a live socket is dropped as a lost connection */
    _lmProtoOverflow(seq: number, epoch: number, why: string, n: number): void;
    _lmAccountResponseEpoch?: number;
    /* the returned check: true while the account is the same; loginResponse: a type-11 reply of the same login */
    _lmAccountResponseContext(): (loginResponse?: boolean) => boolean;
    _lmRefreshPurchaseUi(withSkins: boolean, withDeals?: boolean): void;
    _lmShopHookLater(name: 'shopSkinsChanged' | 'shopDealsChanged', delay: number): void;
    /* a toast and a DOM event of the page, as the uiNotice / uiDocEvent hooks (EV-8, proto-economy.js) */
    _lmUiNotice(kind: LmToastType, message: string, title?: string, options?: object): void;
    _lmUiDocEvent(name: LmUiDocEventName, detail: unknown): void;
    _lmProtoIapResponse(iap: LmProtoFields | null | undefined): void;
    _lmProtoWalletUpdate(wu: LmProtoFields | null | undefined): void;
    _lmProtoPurchaseWallet(pwu: LmProtoFields | null | undefined): void;
    _lmProtoOfferBundle(ob: LmProtoFields | null | undefined): void;
    _lmProtoDisconnect(u: LmProtoFields | null | undefined): void;
    _lmProtoNoProperResponse(npr: LmProtoFields | null | undefined): void;
    _lmProtoPong(pong: LmProtoFields | null | undefined): void;
    /* the main connection's round trip as the stats line and the server browser read it (drawRender.ping...;
     * proto-account.js): the one writer for the agar.io pong and the Sigmally pong (#253 ROOT-A01-07) */
    _lmMainPingRecord(rtt: number, at: number, approx: boolean, jitter: number | null, samples: number): void;
    _lmProtoConfigChange(cc: LmProtoFields | null | undefined): void;
    _lmProtoUserSettings(u: LmProtoFields | null | undefined): void;
    _lmProtoUserStats(st: LmProtoFields | null | undefined): void;
    _lmProtoClaimGifts(cg: LmProtoSingleUpdate | null | undefined): void;
    _lmProtoConsumeGifts(cgr: LmProtoFields | null | undefined): void;
    _lmProtoRequestGifts(rgr: LmProtoFields | null | undefined): void;
    _lmProtoInviteReward(fbr: LmProtoSingleUpdate | null | undefined): void;
    _lmProtoTimedEvent(te: LmProtoFields | null | undefined): void;
    _lmProtoBoost(ba: LmProtoFields | null | undefined): void;
    _lmProtoQuest(qa: LmProtoFields | null | undefined): void;
    _lmProtoTimedEventUpdates(teu: LmProtoFields | null | undefined): void;
    _lmProtoUserRewards(urr: LmProtoFields | null | undefined): void;
    _lmProtoOpenPotionForProduct(oppr: LmProtoFields | null | undefined): void;
    _lmProtoBrewPotion(u: LmProtoFields | null | undefined): void;
    _lmProtoOpenPotion(u: LmProtoFields | null | undefined): void;
    _lmProtoFriendList(flu: LmProtoFields | null | undefined): void;
    _lmProtoLeaguesInfo(lr: LmProtoFields | null | undefined): void;
    /* #227: why an unrequested typed 131 reply is dropped ('' = taken) */
    _lmLeaguesReplyFault(lr: LmProtoFields): string;
    /* #227 R03: a newer request of that type still waits after a reply took the oldest one */
    _lmLeagueOlderAnswer(type: number): boolean;
    /* #232 ARCH-06: the one accepted-snapshot commit of a week (its metadata and the compatibility aliases) */
    _lmCommitLeaguesSnapshot(lr: LmLeaguesInfoDetail, type: number): void;
    _lmProtoLeaguesPass(lpu: LmProtoFields | null | undefined): void;
    _lmProtoPartyMembership(pmu: LmProtoFields | null | undefined): void;
    _lmProtoGameEnterResponse(ger: LmProtoFields | null | undefined, fromReplay?: boolean): void;
    _lmPartyState(): LmNativePartyState;
    _lmProtoPartyCellUpdates(pcu: LmProtoFields | null | undefined): void;
    _lmProtoPartyLeaderboard(plu: LmProtoFields | null | undefined): void;
    _lmProtoMatchHistory(lmh: LmProtoFields | null | undefined): void;
    _lmProtoDailyChallenges(dch: LmProtoFields | null | undefined): void;
    _lmProtoServerEvents(lmEv: LmProtoFields | null | undefined): void;
    _lmProtoSkinDelete(sdr: LmProtoFields | null | undefined): void;
    _lmProtoActionCounters(u: LmProtoActionCounters | null | undefined): void;
    _lmProtoRewardLink(rlr: LmProtoFields | null | undefined): void;
    _lmProtoAdRewardToken(vatr: LmProtoFields | null | undefined): void;
    _lmProtoSoftPurchase(sp: LmProtoFields | null | undefined): void;
    _lmProtoSkinCreate(skinResp: LmProtoFields | null | undefined): void;
    _lmProtoSafeArea(saMsg: LmProtoFields | null | undefined): void;
    _lmProtoArenaPhase(brp: LmProtoFields | null | undefined): void;
    _lmProtoLogin(u: LmProtoLoginResponse | null | undefined): void;
    _lmProtoGameOver(u: LmProtoFields | null | undefined, fromPrevLife?: boolean, accountOk?: boolean): void;
    /* #266 FX-MB-12: the one cancel of the put-off Expanding Land game-over card (proto-arena.js) */
    _lmElGameOverCancel(): void;
    _lmProtoTail?: Promise<void> | null;
    _lmProtoTailKey?: string;
    _lmProtoTailLen?: number;
    /* Fields only the dispatcher writes, each with the connection (_connectSeq || 0) it belongs to.
     * the last whole leaderboard (opcode 53 / 54): spectator/spect-controller.js _lmFullMapCrowdCheck */
    _lmLbSeq?: ConnectionGeneration | 0;
    /* the connection the server called this client outdated on (opcode 128): ws-client.js onClose */
    _lmClientOutdated?: ConnectionGeneration | 0;
    /* the safe area of the protobuf game arena message (gameArenaCurrentSafeAreaField; its centre:
     * the raw server frame) and when it came (performance.now()) */
    _lmNativeSafeArea?: { seq: ConnectionGeneration | 0; at: number; x: number; y: number; radius: number };
    _lmNativePartyState?: LmNativePartyState | null;
}

/* Page globals the dispatcher uses by their bare name. legendmod5 (window.legendmod5 =
 * defaultmapsettings, settings/settings-theme.js) and UIDcontroller are lets here, so that
 * window.legendmod5 / window.UIDcontroller keep their own (any) type in the files that use them
 * through window. */
declare let legendmod5: LmSettingsValues;
/* modules/admin/ban-system.js (window.UIDcontroller); tested before UIDfunction runs */
declare let UIDcontroller: (() => void) | undefined;
/* callEveryFullHourCoinDigger, LegendModDeath, UIDfunction: agar-config/agar-actions.js (checked) */

/* the loaded flags of the protobuf handler files split out of packet-dispatcher.js (ARCH-A5) */
interface Window {
    _lmCore_proto_economy?: boolean; /* engine/core/world/proto-economy.js */
    _lmCore_proto_account?: boolean; /* engine/core/world/proto-account.js */
    _lmCore_proto_skins?: boolean; /* engine/core/world/proto-skins.js */
    _lmCore_proto_arena?: boolean; /* engine/core/world/proto-arena.js */
    /* the loaded flag of engine/core/protocols/opcode-readers.js (ARCH-A13) */
    _lmCore_opcode_readers?: boolean;
    /* engine/core/world/native-proto.js: the opcode 102 message reader (a class: packet-dispatcher.js calls it with new) */
    _lmPbNode: new (view: DataView, offset: number) => LmPbNode;
}
/* native-proto.js LmPbNode (window._lmPbNode, packet-dispatcher.js): a protobuf varint reader over a
 * DataView from offset (moved on by each read); readU32Varint is the strict uint32 varint (at most 5
 * bytes, the 5th at most 15; -1 for a longer, larger or cut one before end), readUint32 throws a
 * RangeError where it gives -1 */
interface LmPbNode {
    view: DataView;
    offset: number;
    contentType: number;
    uncompressedSize: number;
    setContentType(): void;
    setUncompressedSize(): void;
    compareBytesGt(bytes1: number, bytes2: number): boolean;
    skipByte(): void;
    readByte(): number;
    readU32Varint(end: number): number;
    readUint32(): number;
    readFlag(): number;
}
/* String.prototype.replace turns a replacement that is not a function into text (ToString): the
 * dispatcher fills '{0}' of a translation with a number of minutes */
interface String {
    replace(searchValue: string | RegExp, replaceValue: number): string;
}
