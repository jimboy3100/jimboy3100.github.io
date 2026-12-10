// @ts-check
// Welcome! require() some modules from npm (like you were using browserify)
// and then hit Run Code to run your code on the right side.
// Modules get downloaded from browserify-cdn and bundled in your browser.
if (typeof protobuf === "undefined") { console.error("[LM] protobuf library not loaded — proto.decoder.js cannot initialize. Reload the page."); }
var Root  = typeof protobuf !== "undefined" ? protobuf.Root : undefined,
    Type  = typeof protobuf !== "undefined" ? protobuf.Type : undefined,
    Field = typeof protobuf !== "undefined" ? protobuf.Field : undefined;


var proto = `syntax="proto3";
message Data {
  int32 contentType = 1;
  uncompressedData uncompressedData = 2;
  bytes compressedData = 3; // zlib (RFC 1950) of an uncompressedData message when contentType != 1
  uint32 uncompressedSize = 4;
}
message uncompressedData {
                int32 type = 1;
  
                loginRequestField loginRequestField = 10;///
  
                loginResponseField loginResponseField = 11;///
  
                realmUpgradeRequestField realmUpgradeRequestField = 12;
  
                realmUpgradeResponseField realmUpgradeResponseField = 13;
  
                connectRequestField connectRequestField = 14;
  
                connectResponseField connectResponseField = 15;
  
                deviceTokenUpdateField deviceTokenUpdateField = 16;
  
                disconnectField disconnectField = 20;
  
                reconnectField reconnectField = 21;
  
                noProperResponseField noProperResponseField = 22;

                pingField pingField = 30;

                pongField pongField = 31;

                udpHandshakeField udpHandshakeField = 32;

                configurationChangeField configurationChangeField = 33;

                serverGoingOfflineField serverGoingOfflineField = 34;

                gameEnterRequestField gameEnterRequestField = 40;

                gameEnterResponseField gameEnterResponseField = 41;

                gameJoinedField gameJoinedField = 42;

                gameLobbyEnterRequestField gameLobbyEnterRequestField = 44;

                gameLobbyEnterResponseField gameLobbyEnterResponseField = 45;

                gameLobbyQueueUpdateField gameLobbyQueueUpdateField = 47;
 
                gameArenaDirectionVectorField gameArenaDirectionVectorField = 50;

                gameContinueUpdateRequestField gameContinueUpdateRequestField = 54;

                gameContinueUpdateResponseField gameContinueUpdateResponseField = 55;

                gameArenaLeaderboardField gameArenaLeaderboardField = 60;

                gameArenaStateField gameArenaStateField = 61;

                gameOverField gameOverField = 62;///

                gameArenaPartyCellUpdatesField gameArenaPartyCellUpdatesField = 63;

                gameArenaPartyLeaderboardEntriesUpdatesField gameArenaPartyLeaderboardEntriesUpdatesField = 64;

                gameArenaEventField gameArenaEventField = 65;

                gameArenaCurrentSafeAreaField gameArenaCurrentSafeAreaField = 66;

                gameContinueInfoField gameContinueInfoField = 67;

                gameBattleRoyaleArenaPhaseField gameBattleRoyaleArenaPhaseField = 68;

                gameSessionHighestMassField gameSessionHighestMassField = 69;

                softPurchaseRequestField softPurchaseRequestField = 70;///

                softPurchaseResponseField softPurchaseResponseField = 71;///

                appleInappPurchaseRequestField appleInappPurchaseRequestField = 72;///

                googleInappPurchaseRequestField googleInappPurchaseRequestField = 73;///

                inappPurchaseResponseField inappPurchaseResponseField = 74;///

                walletUpdatesField walletUpdatesField = 75;///

                purchaseWalletUpdatesField purchaseWalletUpdatesField = 76;///

                offerBundleRequestField offerBundleRequestField = 77;

                offerBundleResponseField offerBundleResponseField = 78;

                subscriptionWalletUpdatesField subscriptionWalletUpdatesField = 79;///

                updateUserSettingsRequestField updateUserSettingsRequestField = 80;///

                updateUserSettingsResponseField updateUserSettingsResponseField = 81;///

                userStatsRequestField userStatsRequestField = 82;///

                userStatsResponseField userStatsResponseField = 83;///

                serverToServerGameOverWrapperField serverToServerGameOverWrapperField = 90;

                claimGiftsRequestField claimGiftsRequestField = 100;

                claimGiftsResponseField claimGiftsResponseField = 101;

                sendGiftsField sendGiftsField = 102;

                consumeRequestsField consumeRequestsField = 103;

                requestGiftsField requestGiftsField = 104;

                facebookInvitationRewardUpdatesField facebookInvitationRewardUpdatesField = 105;

                activateTimedEventRequestField activateTimedEventRequestField = 110;///

                activateTimedEventResponseField activateTimedEventResponseField = 111;///

                activateBoostRequestField activateBoostRequestField = 112;///

                activateBoostResponseField activateBoostResponseField = 113;///

                activateQuestRequestField activateQuestRequestField = 114;///

                activateQuestResponseField activateQuestResponseField = 115;///

                userTimedEventUpdatesField userTimedEventUpdatesField = 116;///

                activateUserRewardsRequestField activateUserRewardsRequestField = 117;

                activateUserRewardsResponseField activateUserRewardsResponseField = 118;

                openPotionForProductRequestField openPotionForProductRequestField = 120;///

                openPotionForProductResponseField openPotionForProductResponseField = 121;///

                brewPotionForSlotRequestField brewPotionForSlotRequestField = 122;///

                brewPotionForSlotResponseField brewPotionForSlotResponseField = 123;///

                openPotionForSlotRequestField openPotionForSlotRequestField = 124;///

                openPotionForSlotResponseField openPotionForSlotResponseField = 125;///

                userLeaguesInfoRequestField userLeaguesInfoRequestField = 130;

                userLeaguesInfoResponseField userLeaguesInfoResponseField = 131;

                userLeaguesPassUpdateField userLeaguesPassUpdateField = 132;

                userPartyCreateResponseField userPartyCreateResponseField = 141;

                userPartyJoinRequestField userPartyJoinRequestField = 142;

                userPartyJoinResponseField userPartyJoinResponseField = 143;

                userPartyMembershipUpdateField userPartyMembershipUpdateField = 145;

                userPartyFacebookInviteField userPartyFacebookInviteField = 146;

                userFriendListUpdateField userFriendListUpdateField = 147;

                userSkinsCreateRequestField userSkinsCreateRequestField = 150;///

                userSkinsCreateResponseField userSkinsCreateResponseField = 151;///

                userSkinsDeleteField userSkinsDeleteField = 152;

                automationRequestUpdateField automationRequestUpdateField = 160;

                actionCountersUpdateField actionCountersUpdateField = 170;

                userAbTestGroupsUpdateField userAbTestGroupsUpdateField = 171;

                userRewardsTokenRequestField userRewardsTokenRequestField = 180;

                userRewardsTokenResponseField userRewardsTokenResponseField = 181;

                userRewardsUpdatesField userRewardsUpdatesField = 182;

                activateRewardLinkRequestField activateRewardLinkRequestField = 183;

                activateRewardLinkResponseField activateRewardLinkResponseField = 184;

                genericVideoAdRewardTokenRequestField genericVideoAdRewardTokenRequestField = 185;

                genericVideoAdRewardTokenResponseField genericVideoAdRewardTokenResponseField = 186;

                lmMatchHistoryRequestField lmMatchHistoryRequestField = 1080;// Expanding Land only, after our opcode 240 caps bit 3 (not official)

                lmMatchHistoryResponseField lmMatchHistoryResponseField = 1081;// Expanding Land only (not official)
                lmDailyChallengesField lmDailyChallengesField = 220;// Expanding Land only, after our opcode 240 caps bit 1 (not official)

                lmDailyChallengeRequestField lmDailyChallengeRequestField = 221;// Expanding Land only (not official)
                lmServerEventsField lmServerEventsField = 196;// Expanding Land only, after our opcode 240 caps bit 0x04 (not official)
}
message lmMatchHistoryRequestField {
}
message lmMatchHistoryResponseField {
  repeated lmMatchRecord games = 1;// oldest first, at most 50, this account's own games
  uint32 serverTime = 2;
}
message lmMatchRecord {
  uint32 time = 1;// unix seconds
  uint32 aliveSecs = 2;
  uint32 finalMass = 3;
  uint32 highestMass = 4;
  uint32 topPosition = 5;// 0 = never on the leaderboard
  uint32 playersEaten = 6;
  uint32 virusesEaten = 7;
  string killerNick = 8;
  uint32 killerMass = 9;
  bool killerVirus = 10;
  bool killerBot = 11;
  bool killerKnown = 12;
}
message loginRequestField{
  int32 realm = 1;
  device device = 2;
  tokens tokens = 3;
  string clientIp = 4;
}
message device{
  int32 platform = 1;
  string version = 2;
  uint32 width = 3;
  uint32 height = 4;
}

message loginResponseField {
  tokens tokens = 1;
  int32 currentGameState = 2;
  optional int32 currentGameType = 3;
  optional userParty userParty = 4;
  uint32 latestConfiguration = 5;
  serverInfo serverInfo = 6;
  userInfo userInfo = 7;
  userStats userStats = 8;
  repeated userWallet userWallet = 9;
  repeated userSettings userSettings = 10;
  repeated userBoosts userBoosts = 11;
  repeated userTimedEvents userTimedEvents = 12;
  userGifts userGifts = 13;
  softUpgrade softUpgrade = 14;
  repeated userAbTestGroups userAbTestGroups = 15;
  repeated userActiveQuests userActiveQuests = 16;
  repeated userPotions userPotions = 17;
  string userSessionId = 18;
  optional userLeaguesInfo userLeaguesInfo = 19;
  userSubscriptions userSubscriptions = 20;
  repeated userRewards userRewards = 21;
  repeated string userUnapprovedSkinsIds = 22;
}
message realmUpgradeRequestField{
///
}
message realmUpgradeResponseField{
///
}
message connectRequestField {
///
}
  
message connectResponseField {
///
}
  
message deviceTokenUpdateField {
///
}
  
message disconnectField {
  int32 reason = 1;
///
}
  
message reconnectField {
  optional string host = 1;
  optional uint32 tcpPort = 2;
  int32 reconnectWith = 3;
  optional string connectToken = 4;
}
  
message noProperResponseField {
  int32 __for = 1; // request type the server could not answer (official No_proper_response)
}

message pingField {
///
}

message pongField {
  uint32 pingId = 1;
}

message udpHandshakeField {
///
}

message configurationChangeField {
///
}

message serverGoingOfflineField {
  uint32 secondsRemaining = 1;
}

message gameEnterRequestField {
///
}

message gameEnterResponseField {
  int32 result = 1;
}

message gameJoinedField {
  int32 gameType = 1;
  gameArenaStateField gameArenaState = 2;
  float gameArenaSideLength = 3;
  optional uint32 secondsRemaining = 4;
  uint32 playersAlive = 5;
  gameBattleRoyaleArenaPhaseField battleRoyaleArenaPhase = 6;
}

message gameLobbyEnterRequestField {
///
}

message gameLobbyEnterResponseField {
  int32 result = 1;
}

message gameLobbyQueueUpdateField {
  int32 lobbyType = 1;
  uint32 playersWaitingToBeMatched = 2;
  optional uint32 matchingOccursInSeconds = 3;
}
 
message gameArenaDirectionVectorField {
  float x = 1;
  float y = 2;
}

message gameContinueUpdateRequestField {
///
}

message gameContinueUpdateResponseField {
  repeated productUpdates productUpdates = 1;
  gameOverField gameOver = 2;
}

message gameArenaLeaderboardField {
  repeated leaderboardEntries leaderboardEntries = 1;
  uint32 playerPosition = 2;
}

message gameArenaStateField {
  uint32 orderId = 1;
  repeated lmArenaCellState appeared = 2;
  repeated lmArenaCellState changed = 3;
  repeated uint32 disappeared = 4;
  repeated lmArenaCellDeath died = 5;
  optional bool isDead = 6;
}

message gameOverField {
  int32 gameType = 1;
  int32 reason = 2;
  repeated productUpdates productUpdates = 3;
  repeated xpLevelUpdates xpLevelUpdates = 4;
  userStats userStats = 5;
  gameSessionStats gameSessionStats = 6;
  potionInfo potionInfo = 7;
  leaderboard leaderboard = 8;
  lmKiller lmKiller = 40;// Expanding Land only, after our opcode 240 caps bit 0 (not official)
}
message lmKiller {
  string nick = 1;
  uint32 mass = 2;
  bool virus = 3;
  bool bot = 4;
  uint32 cellId = 5;// Expanding Land: the eating cell's id (Watch killer), newer servers only
}
message lmDailyChallengesField {
  uint32 day = 1;// UTC day number (unix / 86400)
  uint32 secondsLeft = 2;// until the next rotation
  repeated lmDailyChallenge challenges = 3;
  uint32 claimSlot = 4;// only in the reply to a claim
  int32 claimResult = 5;// 0 ok, 1 not complete, 2 already claimed, 3 invalid (slot or day)
}
message lmDailyChallenge {
  uint32 slot = 1;
  string type = 2;// players_eaten, time_alive (seconds), top_position, viruses_eaten
  uint32 goal = 3;
  uint32 progress = 4;// best of the day (top_position: best place, 0 = none)
  bool lowerIsBetter = 5;
  uint32 rewardCoins = 6;
  uint32 rewardDna = 7;
  bool completed = 8;
  bool claimed = 9;
}
message lmDailyChallengeRequestField {
  uint32 slot = 1;// 0 = send the list, 1..n = claim that slot
  uint32 day = 2;// day of the claimed list (a changed day is refused)
}
message lmServerEventsField {// Expanding Land scheduled events (events.tsv)
  uint32 serverTime = 1;// unix seconds
  repeated lmServerEvent events = 2;// active ones first, then the next one
}
message lmServerEvent {
  string name = 1;
  string kind = 2;// xp, potion, food, virus
  uint32 start = 3;// unix seconds
  uint32 end = 4;
  bool active = 5;
  uint32 multiplier = 6;// x100
}
message productUpdates {
  int32 origin = 1;
  userWalletItem userWalletItem = 2;
  int32 deltaAmount = 3;//not enum
}
message potionInfo {
    newUserPotion newUserPotion = 1;
    bool wouldHaveWonPotion = 2;
}
message leaderboard {
    repeated leaderboardEntries leaderboardEntries = 1;
    uint32 playerPosition = 2;
}
message leaderboardEntries {
    uint32 ownerId = 1;
    uint32 playerPosition = 2;
    string nickname = 3;
}
message newUserPotion {
    int32 slot = 1;
    int32 status = 2;
    uint32 secondsRemaining = 3;
    string productId = 4;
}
message xpLevelUpdates {
  uint32 finalXpForLevel = 1;
  uint32 deltaXp = 2;
  uint32 finalLevel = 3;
  uint32 deltaLevel = 4;
}
message gameSessionStats {
  uint32 massConsumed = 1;
  uint32 timeTotal = 2;
  uint32 timeInLeaderboard = 3;
  uint32 topPosition = 4;
  uint32 finalPosition = 5;
  uint32 longestTimeAlive = 6;
  uint32 finalMass = 7;
  uint32 highestMass = 8;
  uint32 normalCellsEaten = 9;
  uint32 foodEaten = 10;
  uint32 virusesEaten = 11;
  uint32 playersEaten = 12;
}
message gameArenaPartyCellUpdatesField {
  repeated lmArenaPartyCell gameArenaPartyCells = 1;
  uint32 totalPartyMembersInArena = 2;
}

message gameArenaPartyLeaderboardEntriesUpdatesField {
  repeated leaderboardEntries gameArenaPartyLeaderboardEntries = 1;
}

message gameArenaEventField {
  int32 reason = 1;
  lmArenaAttacker gameArenaAttacker = 2;
  string victimNickname = 3;
  uint32 playersAlive = 4;
}

message gameArenaCurrentSafeAreaField {
  lmArenaSafeArea area = 1;
}

message gameContinueInfoField {
  uint32 massUponContinue = 1;
  bool massIsKept = 2;
  string gameContinueToken = 3;
}

message gameBattleRoyaleArenaPhaseField {
  int32 phaseId = 1;
  optional uint32 timeToNext = 2;
  lmArenaSafeArea currentSafeArea = 3;
  lmArenaSafeArea nextSafeArea = 4;
}

// Layouts read from the original client's serialisers (agario/mc/agario.js).
message lmArenaPoint {
  float x = 1;
  float y = 2;
}
message lmArenaSafeArea {
  lmArenaPoint center = 1;
  float radius = 2;
}
message lmArenaPartyCell {
  uint32 ownerId = 1;
  lmArenaPoint coordinate = 2;
  optional string nickname = 4;
  members userPartyMember = 5;
}
message lmArenaAttacker {
  string nickname = 1;
  bool itsMe = 2;
}
message lmArenaCellState {
  int32 type = 1;
  uint32 cellId = 2;
  lmArenaPoint coordinate = 3;
  float radius = 4;
  optional string nickname = 5;
  optional uint32 userLevel = 6;
  optional uint32 skinGameplayId = 7;
  optional string skinId = 8;
  optional bool playerOwned = 9;
  optional uint32 ownerId = 10;
}
message lmArenaCellDeath {
  uint32 victimId = 1;
  uint32 attackerId = 2;
}
message gameSessionHighestMassField {
  uint32 highestMass = 1;
}

message softPurchaseRequestField {
    string purchaseId = 1;
///
}

message softPurchaseResponseField {
    int32 result = 1;
    string purchaseId = 2;
    repeated productUpdates productUpdates = 3;
///
}

message appleInappPurchaseRequestField {
    uint64 transactionId = 1;
    string receiptData = 2;
    string purchaseToken = 3;
///
}

message googleInappPurchaseRequestField {
    uint64 transactionId = 1;
    string receiptData = 2;
    string signature = 3;
///
}

message inappPurchaseResponseField {
    int32 result = 1;
    uint64 transactionId = 2;
    repeated productUpdates productUpdates = 3;
///
}

message walletUpdatesField {
    string originPlatform = 1;
    repeated productUpdates productUpdates = 2;
///
}

message purchaseWalletUpdatesField {
    string purchaseId = 1;
    walletUpdates walletUpdates = 2;
///
}
message walletUpdates {
    string originPlatform = 1;
    repeated productUpdates productUpdates = 2;
///
}
message offerBundleRequestField {
    string bundleId = 1;
}

message offerBundleResponseField {
    int32 result = 1;
    string bundleId = 2;
    repeated productUpdates productUpdates = 3;
}

message subscriptionWalletUpdatesField {
    int32 subscriptionType = 1;
    repeated productUpdates productUpdates = 2;
///
}

message updateUserSettingsRequestField {
    repeated userSettingsUpdates userSettingsUpdates = 1;
///
}
message userSettingsUpdates {
    int32 type = 1;
    int32 key = 2;
    string valueString = 3;
    int32 valueInt32 = 4;//not enum
///
}
message updatedUserSettings {
    int32 type = 1;
    int32 key = 2;
    string valueString = 3;
    int32 valueInt32 = 4;//not enum
///
}
message updateUserSettingsResponseField {
    repeated updatedUserSettings updatedUserSettings = 1;
///
}
message userStatsRequestField {
    string userId = 1;
///
}

message userStatsResponseField {
    string userId = 1;
    userStats userStats = 2;
    uint32 lifetimeTrophies = 3;
    uint32 level = 4;
///
}

message serverToServerGameOverWrapperField {
///
}

message claimGiftsRequestField {
    repeated string giftIds = 1;
///
}

message claimGiftsResponseField {
   productUpdates productUpdates = 1;
///
}

message sendGiftsField {
   repeated string giftIds = 1;
///
}

message consumeRequestsField {
   repeated string requestIds = 1;
///
}

message requestGiftsField {
   repeated string giftIds = 1;
///
}

message facebookInvitationRewardUpdatesField {
   repeated string facebookIdsFrom = 1;
   productUpdates productUpdates = 2;
///
}

message activateTimedEventRequestField {
    string eventId = 1;
///
}

message activateTimedEventResponseField {
    userTimedEvent userTimedEvent = 1;
    repeated productUpdates productUpdates = 2;
///
}
message userTimedEvent {
    string eventId = 1;
    uint32 nextAvailableInSeconds = 2;
///
}
message activateBoostRequestField {
    string productId = 1;
///
}

message activateBoostResponseField {
    userBoostItem userBoostItem = 1;
    repeated productUpdates productUpdates = 2;
///
}
message userBoostItem {
    string productId = 1;
    uint32 expiresInSeconds = 2;
///
}
message activateQuestRequestField {
    string productId = 1;
///
}

message activateQuestResponseField {
    userQuest userQuest = 1;
    repeated productUpdates productUpdates = 2;
///
}
message userQuest {
    int32 gameType = 1;
    string productId = 2;
    string type = 3;
    uint32 goal = 4;
    uint32 expiresInSeconds = 5;
///
}
message userTimedEventUpdatesField {
    repeated userTimedEvents userTimedEvents = 1;
///
}

message activateUserRewardsRequestField {
    int32 __for = 1; // rewards_for: 1 = progressive_video
///
}

message activateUserRewardsResponseField {
    userRewards userRewards = 1;
    repeated productUpdates productUpdates = 2;
///
}

message openPotionForProductRequestField {
    string productId = 1;
///
}

message openPotionForProductResponseField {
    int32 result = 1;
    string productId = 2;
    repeated productUpdates productUpdates = 3;
}

message brewPotionForSlotRequestField {
    int32 slot = 1;
}

message brewPotionForSlotResponseField {
    int32 result = 1;
    repeated userPotions userPotions = 2;
}

message openPotionForSlotRequestField {
    int32 slot = 1;
}

message openPotionForSlotResponseField {
    int32 result = 1;
    repeated productUpdates productUpdates = 2;
    repeated userPotions userPotions = 3;
}

message userLeaguesInfoRequestField {
  int32 leagueRequestType = 1;
///
}

message userLeaguesPlayerInfo {
  string userId = 1;
  string displayName = 2;
  string leagueName = 3;
  string countryCode = 4;
  uint32 rank = 5;
  uint32 level = 6;
  uint32 trophies = 7;
  realmInfo realmInfo = 8;
}

message userLeaguesRewardUpdate {
  int32 type = 1;
}

message userLeaguesInfoResponseField {
  int32 leagueRequestType = 1;
  repeated userLeaguesPlayerInfo league = 2;
  repeated userLeaguesPlayerInfo country = 3;
  repeated userLeaguesPlayerInfo world = 4;
  repeated userLeaguesPlayerInfo friends = 5;
  userLeaguesInfo userLeaguesInfo = 6;
  repeated productUpdates rewardsHandedOut = 7;
}

message userLeaguesPassUpdateField {
  int32 leagueType = 1;
  userLeaguesPlayerInfo playerThatPassed = 2;
  userLeaguesPlayerInfo playerThatWasPassed = 3;
///
}

message userPartyCreateResponseField {
  userParty userParty = 1;
}

message userPartyJoinRequestField {
  string code = 1;
}

message userPartyJoinResponseField {
  int32 result = 1; // 1 success, 2 expired, 3 invalid, 4 full, 5 incompatible
  userParty userParty = 2;
}

message userPartyMembershipUpdateField {
  int32 updateType = 1; // 1 joined, 2 left, 3 invited_you
  members member = 2;
  string code = 3;
}

message userPartyFacebookInviteField {
  repeated string facebookIds = 1;
///
}

message userFriendListUpdateField {
  repeated userFriend userFriends = 1;
  uint32 totalOnlineFriends = 2;
///
}

message userFriend {
  uint32 status = 1;
  string userId = 2;
  realmInfo realmInfo = 3;
}

message userSkinsCreateRequestField {
    bytes content = 1;
    string meta = 2;
///
}

message userSkinsCreateResponseField {
  int32 result = 1;
  repeated productUpdates productUpdates = 2;
///
}

message userSkinsDeleteField {
  string skinId = 1;
///
}

message automationRequestUpdateField {
  string eventFinished = 1;
///
}

message actionCountersUpdateField {
  uint32 questsCompleted = 1;
  uint32 potionsObtained = 2;
  uint32 skinsCreated = 3;
///
}

message userAbTestGroupsUpdateField {
///
}

message userRewardsTokenRequestField {
    int32 __for = 1;
///
}

message userRewardsTokenResponseField {
    int32 __for = 1;
    string token = 2;
///
}

message userRewardsUpdatesField {
    int32 __for = 1;
    uint32 activeSlot = 2;
    repeated productUpdates productUpdates = 3;
///
}

message activateRewardLinkRequestField {
    string token = 1;
}

message activateRewardLinkResponseField {
    int32 result = 1;
    repeated productUpdates productUpdates = 2;
}

message genericVideoAdRewardTokenRequestField {
}

message genericVideoAdRewardTokenResponseField {
    string token = 1;
}

message tokens{
  string auth = 1;
  string alt = 2;
  string gdpr = 3;
  string xsolla = 4;
}
message userParty{
  string code = 1;
  uint32 endsInSeconds = 2;
  repeated members members = 3;
}
message members{
  string displayName = 1;
  realmInfo realmInfo = 2;
  optional string userId = 3;
}
message realmInfo{
  int32 realm = 1;
  string realmId = 2;
  string avatarUrl = 3;
}
message serverInfo{
  string host = 1;
  uint32 tcpPort = 2;
  uint32 udpPort = 3;
  string awsRegion = 4;
}
message userInfo{
  string userId = 1;
  string displayName = 2;
  uint32 xp = 3;
  uint32 level = 4;
  bool isPayingUser = 5;
  bool hasLoggedIntoMobile = 6;
  bool isNewUser = 7;
  realmInfo realmInfo = 8;
  uint32 extraInitialMass = 9;
  actionCounters actionCounters = 10;
  string latestCountryCode = 11;
  uint32 accountAge = 12;
}
message actionCounters{
  uint32 questsCompleted = 1;
  uint32 potionsObtained = 2;
  uint32 skinsCreated = 3;
}
message userStats{
  uint32 gamesPlayed = 1;
  uint64 massConsumed = 2;
  uint64 allTimeScore = 3;
  uint32 highestMass = 4;
  uint32 longestTimeAlive = 5;
  uint32 mostCellsEaten = 6;
}
message userWallet{
  int32 type = 1;
  string productId = 2;
  uint32 amount = 3;
}
message userSettings{
  int32 type = 1;
  int32 key = 2;
  optional string valueString = 3;
  optional int32 valueInt32 = 4;
}
message userBoosts{
  string productId = 1;
  uint32 expiresInSeconds = 2;
}
message userTimedEvents{
  string eventId = 1;
  uint32 nextAvailableInSeconds = 2;
}
message userGifts{
  repeated claimable claimable = 1;
  repeated string claimedFrom = 2;
  repeated string sentTo = 3;
  repeated string requestedTo = 4;
  repeated string requestedFrom = 5;
}
message claimable{
  string facebookIdFrom = 1;
  userWalletItem userWalletItem = 2;
}
message userWalletItem{
  int32 type = 1;
  string productId = 2;
  uint32 amount = 3;
}
message softUpgrade{
  bool isAvailable = 1;
  bool rewardWasHandedOut = 2;
}
message userAbTestGroups{
  string testId = 1;
  string testGroup = 2;
}
message userActiveQuests{
  int32 gameType = 1;
  string productId = 2;
  string type = 3;
  uint32 goal = 4;
  uint32 expiresInSeconds = 5;
}
message userPotions{
  int32 slot = 1;
  int32 status = 2;
  uint32 secondsRemaining = 3;
  string productId = 4;
}
message userLeaguesInfo{
  uint32 secondsUntilReset = 1;
}
message userSubscriptions{
  repeated int32 active = 1;
}
message userRewards{
  int32 __for = 1;
  uint32 activeSlot = 2;
  repeated userWalletItem userWalletItems = 3;
}
`;

/* without protobuf only the error above is logged: root and AwesomeMessage stay undefined */
var root: ReturnType<typeof protobuf.parse>["root"] | undefined = typeof protobuf !== "undefined" ? protobuf.parse(proto, { keepCase: true }).root : undefined;
var AwesomeMessage: LmProtobufType<LmProtoEnvelope> | undefined = root ? root.lookupType("Data") : undefined;
/* the one parse of the schema: native-proto.js takes its message types from it */
/* The bundled protobuf.js can decode uint64 as a rounded Number when Long is absent.
 * Preserve only the exact score needed by account analytics. The original decoded field and every
 * other message keep their existing types. Nested and inflated messages share this reflected type. */
(function () {
    if (!root || !protobuf.Reader || typeof protobuf.Reader.create !== 'function') return;
    var Reader = protobuf.Reader;
    try {
        var stats = root.lookupType('userStats');
        if (typeof stats.setup !== 'function') return;
        stats.setup();
        var decode = stats.decode;
        function exactStats(data: Uint8Array): { score?: string; mass?: string } | null {
            /* Normal userStats is tiny. Do not scan arbitrarily large extension payloads. */
            if (data.length > 4096) return null;
            var scan = Reader.create(data), exact: { score?: string; mass?: string } = {};
            while (scan.pos < scan.len) {
                var tag = scan.uint32(), field = tag >>> 3, wire = tag & 7;
                if (field !== 2 && field !== 3) { scan.skipType(wire); continue; }
                if (wire !== 0) return null;
                var start = scan.pos;
                scan.uint64(); // use the existing reader to advance across the varint
                var end = scan.pos, count = end - start;
                if (count < 1 || count > 10 || (count === 10 && data[end - 1] > 1) || (data[end - 1] & 128)) return null;
                /* Decode only these known varint bytes as base-128 digits. Decimal digit arithmetic
                 * is exact on older browsers without BigInt; the uint64 bound is 20 digits. */
                var digits = [0];
                for (var i = end - 1; i >= start; i--) {
                    var carry = data[i] & 127;
                    for (var j = 0; j < digits.length; j++) {
                        var value = digits[j] * 128 + carry;
                        digits[j] = value % 10; carry = Math.floor(value / 10);
                    }
                    while (carry) { digits.push(carry % 10); carry = Math.floor(carry / 10); }
                }
                if (field === 2) exact.mass = digits.reverse().join(''); // repeated singular fields: last value wins
                else exact.score = digits.reverse().join('');
            }
            return exact;
        }
        stats.decode = function (data, length) {
            var reader = 'pos' in data ? data : Reader.create(data);
            var start = reader.pos, msg = decode.call(stats, reader, length), end = reader.pos;
            var needMass = typeof msg.massConsumed === 'number' && !Number.isSafeInteger(msg.massConsumed);
            var needScore = typeof msg.allTimeScore === 'number' && !Number.isSafeInteger(msg.allTimeScore);
            if ((needMass || needScore) &&
                start >= 0 && end >= start && end <= reader.len && (length === undefined || end === start + length)) {
                try {
                    var exact = exactStats(reader.buf.subarray(start, end));
                    if (exact && needMass && exact.mass !== undefined) msg._lmMassConsumedExact = exact.mass;
                    if (exact && needScore && exact.score !== undefined) msg._lmAllTimeScoreExact = exact.score;
                } catch (e) { /* never reject an otherwise decoded message for optional statistics */ }
            }
            return msg;
        };
    } catch (e) { /* an older protobuf build keeps the original decode path */ }
})();
window._lmProtoRoot = root;


  //var buffer = AwesomeMessage.encode(message).finish();
  //console.log(`buffer `,buffer);
  /** @param {Uint8Array} data */
  window.decodeMobileData = function decodeMobileData(data: Uint8Array): LmProtoEnvelope {
        if (!AwesomeMessage) throw new Error("[LM] protobuf library not loaded");
        return AwesomeMessage.decode(data)//ag))
  };
