/* The packet dispatcher: engine/core/world/packet-dispatcher.js and the protobuf handler files split out
 * of it, proto-economy.js, proto-account.js, proto-skins.js, proto-arena.js (checked). Their members of
 * window.legendmod (merged into LmConnection below, so the methods of its _lmMergeDescriptors literal
 * take these parameter types), the records its parsers build and the page globals it calls by their
 * bare name. The fields it reads and writes on `this` stay LmConnection's index signature (`any`):
 * playerCellIDs, indexedCells, leaderboard, battleRoyale ... are shared with the unchecked world files
 * (ws-client.js, world-cell-updates.js, spect.js) and typing them is their work.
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

/* A protobuf message as proto.decoder.js decodes it (window.decodeMobileData: the envelope;
 * decodeCompressedMobileData, world/native-proto.js: the inflated message): its type number and
 * the fields the server sent. The server's message is not typed here: every field of it is `any`
 * (the compatibility boundary: untyped server data, read with the checks the dispatcher makes). */
interface LmProtoFields {
    [field: string]: any;
}
interface LmProtoMessage extends LmProtoFields {
    type: number;
}
/* the envelope unpackageMessage takes: the decoded one (onMobileData), or the one it makes around an
 * inflated message (contentType 1, with the protocol inventory's session of that inflation) */
interface LmProtoEnvelope extends LmProtoFields {
    contentType?: number;
    uncompressedData?: LmProtoMessage | null;
    compressedData?: Uint8Array | null;
    _lmAuditEpoch?: number | undefined;
}

interface LmConnection {
    /* opcode 178 read into a new record; null when the packet is cut inside a part its flags announce */
    _lmParseBr178(data: DataView): LmBr178 | null;
    /* one binary packet of the main connection (ws-packet-guard.js handleMessage, after the cipher) */
    _lmHandlePacket(data: DataView): void;
    /* the packets per second counter (pps, totalPackets) */
    countPps(): void;
    /* the one writer of window.agarioLEVEL (proto-arena.js) */
    _lmSetAgarioLevel(level: number): void;
    /* opcode 102: the protobuf bytes after the opcode (null / undefined: nothing to read) */
    onMobileData(msg: Uint8Array | null | undefined): void;
    unpackageMessage(r: LmProtoEnvelope | null | undefined): void;
    /* a disconnect reason of the protobuf messages (1-16; any other number: unknown) */
    disconnectMessage(type: number): void;
    /* the product updates of a protobuf message (the wallet items among them) */
    updateProducts(prod: ArrayLike<LmProtoFields> | null | undefined): void;
    _lmProtoStillCurrent(seq: number, sock: unknown, epoch: number): boolean;
    _lmAccountResponseEpoch?: number;
    _lmAccountResponseContext(): () => boolean;
    _lmRefreshPurchaseUi(withSkins: boolean, withDeals?: boolean): void;
    _lmShopHookLater(name: 'shopSkinsChanged' | 'shopDealsChanged', delay: number): void;
    _lmProtoIapResponse(iap: LmProtoFields | null | undefined): void;
    _lmProtoWalletUpdate(wu: LmProtoFields | null | undefined): void;
    _lmProtoPurchaseWallet(pwu: LmProtoFields | null | undefined): void;
    _lmProtoOfferBundle(ob: LmProtoFields | null | undefined): void;
    _lmProtoDisconnect(u: LmProtoFields | null | undefined): void;
    _lmProtoNoProperResponse(npr: LmProtoFields | null | undefined): void;
    _lmProtoPong(pong: LmProtoFields | null | undefined): void;
    _lmProtoConfigChange(cc: LmProtoFields | null | undefined): void;
    _lmProtoUserSettings(u: LmProtoFields | null | undefined): void;
    _lmProtoUserStats(st: LmProtoFields | null | undefined): void;
    _lmProtoClaimGifts(cg: LmProtoFields | null | undefined): void;
    _lmProtoConsumeGifts(cgr: LmProtoFields | null | undefined): void;
    _lmProtoRequestGifts(rgr: LmProtoFields | null | undefined): void;
    _lmProtoInviteReward(fbr: LmProtoFields | null | undefined): void;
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
    _lmProtoLeaguesPass(lpu: LmProtoFields | null | undefined): void;
    _lmProtoPartyMembership(pmu: LmProtoFields | null | undefined): void;
    _lmProtoMatchHistory(lmh: LmProtoFields | null | undefined): void;
    _lmProtoDailyChallenges(dch: LmProtoFields | null | undefined): void;
    _lmProtoServerEvents(lmEv: LmProtoFields | null | undefined): void;
    _lmProtoSkinDelete(sdr: LmProtoFields | null | undefined): void;
    _lmProtoActionCounters(u: LmProtoFields | null | undefined): void;
    _lmProtoRewardLink(rlr: LmProtoFields | null | undefined): void;
    _lmProtoAdRewardToken(vatr: LmProtoFields | null | undefined): void;
    _lmProtoSoftPurchase(sp: LmProtoFields | null | undefined): void;
    _lmProtoSkinCreate(skinResp: LmProtoFields | null | undefined): void;
    _lmProtoSafeArea(saMsg: LmProtoFields | null | undefined): void;
    _lmProtoArenaPhase(brp: LmProtoFields | null | undefined): void;
    _lmProtoLogin(u: LmProtoFields | null | undefined): void;
    _lmProtoGameOver(u: LmProtoFields | null | undefined): void;
    /* Fields only the dispatcher writes, each with the connection (_connectSeq || 0) it belongs to.
     * the last whole leaderboard (opcode 53 / 54): spectator/spect-controller.js _lmFullMapCrowdCheck */
    _lmLbSeq?: ConnectionGeneration | 0;
    /* the connection the server called this client outdated on (opcode 128): ws-client.js onClose */
    _lmClientOutdated?: ConnectionGeneration | 0;
    /* the safe area of the protobuf game arena message (gameArenaCurrentSafeAreaField; its centre:
     * the raw server frame) and when it came (performance.now()) */
    _lmNativeSafeArea?: { seq: ConnectionGeneration | 0; at: number; x: number; y: number; radius: number };
}

/* Page globals the dispatcher uses by their bare name. legendmod5 (window.legendmod5 =
 * defaultmapsettings, settings/settings-theme.js) and UIDcontroller are lets here, so that
 * window.legendmod5 / window.UIDcontroller keep their own (any) type in the files that use them
 * through window. */
declare let legendmod5: LmSettingsValues;
/* modules/admin/ban-system.js (window.UIDcontroller); tested before UIDfunction runs */
declare let UIDcontroller: (() => void) | undefined;
/* callEveryFullHourCoinDigger, LegendModDeath, UIDfunction: agar-config/agar-actions.js (checked) */
declare var UIDInstructions: string;                 /* agar-config/agar-actions.js: implicit global for UIDfunction */

/* the loaded flags of the protobuf handler files split out of packet-dispatcher.js (ARCH-A5) */
interface Window {
    _lmCore_proto_economy?: boolean;
    _lmCore_proto_account?: boolean;
    _lmCore_proto_skins?: boolean;
    _lmCore_proto_arena?: boolean;
    /* the loaded flag of engine/core/protocols/opcode-readers.js (ARCH-A13) */
    _lmCore_opcode_readers?: boolean;
}
/* String.prototype.replace turns a replacement that is not a function into text (ToString): the
 * dispatcher fills '{0}' of a translation with a number of minutes */
interface String {
    replace(searchValue: string | RegExp, replaceValue: number): string;
}
