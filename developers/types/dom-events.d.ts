/* The custom page events Legend Mod dispatches, typed for addEventListener (improvement EV-7):
 * document.addEventListener('leaguesInfoUpdate', function (e) { e.detail.isLastWeek; }) gets the
 * event's detail type without a cast. The registry with each event's owner, listeners and, for the ones
 * nothing in Legend Mod listens to, the reason it is dispatched is developers/tests/fixtures/dom-events.json;
 * developers/tests/domevents.js keeps the keys below equal to it (a new dispatched name fails until it is
 * registered there and typed here). The public ones are documented in developers/LMEvents.md (Page events).
 * Server data keeps the decoder's untyped fields (LmProtoFields, packets.d.ts); a detail whose shape the
 * listeners do not rely on is unknown. jQuery's lm:serverTokenReady is not a DOM event and is not here. */

/* leaguesInfoUpdate: the decoded leagues response (opcode 131, world/proto-account.js) or the legacy
 * bridge's rows (agar-config/config-economy.js: leagueEntries only) */
interface LmLeaguesInfoDetail extends LmProtoFields {
    isLastWeek?: boolean;
    leagueRequestType?: number;
    /* #227: a typed reply no request waited for, checked whole for this account and week (proto-account.js) */
    unrequested?: boolean;
    /* #232 ARCH-06: set by its accepted-snapshot commit (proto-account.js _lmCommitLeaguesSnapshot): the account it
     * was accepted for ('' before the league files loaded or without a confirmed account: not usable as the
     * window's cache) and the weekly reset deadline known then */
    _lmAccountKey?: string;
    _lmResetAt?: number;
    /* the legacy bridge's rows: league table rows (LmLeagueEntry, shop.d.ts) */
    leagueEntries?: LmLeagueEntry[];
}
/* battleRoyalePhaseUpdate: the decoded Battle Royale phase (world/proto-arena.js); null when a new
 * server is joined (world/ws-client.js) */
interface LmBattleRoyalePhaseDetail extends LmProtoFields {
    phaseId?: number;
}
/* lm-vip-status-updated: a status as window.refreshAgarVipStatus keeps it (agar-config/config-evaluators.js) */
interface LmVipStatusDetail {
    known: boolean;
    active: boolean;
    source: string;
    subscription: unknown;
    raw: unknown;
}

interface DocumentEventMap {
    /* agar-config/agar-auth.js: the account's domain changed (logout or another login) */
    'accountDomainRuntimeReset': CustomEvent<{ previousDomain: unknown }>;
    'battleRoyalePhaseUpdate': CustomEvent<LmBattleRoyalePhaseDetail | null>;
    'gameEnterResponse': CustomEvent<LmProtoFields>;
    'partyCellUpdates': CustomEvent<LmProtoFields>;
    'partyLeaderboardUpdates': CustomEvent<LmProtoFields>;
    /* world/proto-account.js (opcode 102 friend list), app/app-skin-upload.js (the cached list again) */
    'friendListUpdate': CustomEvent<{ friends: LmProtoFields[]; totalOnline: number } | null>;
    'leaguesInfoUpdate': CustomEvent<LmLeaguesInfoDetail>;
    'leaguesPassUpdate': CustomEvent<LmProtoFields>;
    /* economy/boosts.js: window._lmActiveBoosts (product id -> its state) */
    'lm-active-boosts-updated': CustomEvent<Record<string, unknown>>;
    /* economy/quests.js: window._lmActiveQuests */
    'lm-active-quests-updated': CustomEvent<LmActiveQuest[]>;
    /* agar-config/config-economy.js: the GameConfiguration is indexed */
    'lm-agar-config-index-ready': CustomEvent<LmGameConfiguration>;
    'lm-boost-inventory-updated': CustomEvent<{ productId: unknown; amount: unknown }>;
    'lm-challenges-evaluated': CustomEvent<unknown>;
    /* modules/ui/popup-queue.js: the queue entry's id and fields */
    'lm-config-popup-closed': CustomEvent<Record<string, unknown>>;
    'lm-config-popup-enqueued': CustomEvent<Record<string, unknown>>;
    'lm-config-popup-opened': CustomEvent<Record<string, unknown>>;
    'lm-configured-boost-purchased': CustomEvent<{ productId: unknown; purchaseId: unknown; response: unknown; pendingPurchase: unknown }>;
    'lm-daily-challenges-updated': CustomEvent<LmDailyChallengesState | null>;
    /* boot/core-init.js: the engine's start-up work is done (a plain Event) */
    'lm-engine-startup-settled': Event;
    'lm-potion-reward': CustomEvent<{ rewards: LmPotionReward[] }>;
    /* economy/potions.js, world/proto-economy.js: the potion slots (LM.user.potionsStatus) */
    'lm-potions-updated': CustomEvent<Record<string, LmPotionSlot | null | undefined>>;
    'lm-premium-potion-purchase-finished': CustomEvent<{ state: unknown; info: unknown; extra: unknown }>;
    'lm-rush-boost-purchased': CustomEvent<{ info: unknown; response: unknown; pendingPurchase: unknown }>;
    'lm-rush-inventory-updated': CustomEvent<{ productId: unknown; amount: unknown }>;
    /* world/economy-handlers.js: window._lmTimedEventState; agar-config/agar-auth.js: none (null) after a reset */
    'lm-timed-events-updated': CustomEvent<unknown>;
    'lm-vip-status-updated': CustomEvent<{ current: LmVipStatusDetail; previous: LmVipStatusDetail | null }>;
    /* written into the page by the lmx-shared bootstrap (developers/loader/shared.ts): plain Events */
    'lmx-init-missing': Event;
    'lmx-init-ok': Event;
    /* agar-config/agar-auth.js (no detail); agar.io's own page may send one too */
    'logout': CustomEvent<unknown>;
    /* world/proto-account.js: opcode 102 type 22 and the leagues request it answers */
    'noProperResponse': CustomEvent<{ forType: number; leagueRequestType: unknown }>;
    'partyMembershipUpdate': CustomEvent<LmProtoFields>;
    /* agar-config/agar-actions.js -> agar.io's PotionsController (no detail) */
    'refresh_slots': CustomEvent<null>;
    /* agar-config/agar-actions.js -> agar.io's PotionsController and agar-actions.js itself */
    'update_potion': CustomEvent<{ id?: string; name?: unknown; asset?: unknown; skipPrice?: unknown; [key: string]: unknown } | null>;
    'userRewardsActivated': CustomEvent<LmProtoFields>;
}

interface WindowEventMap {
    /* master/master-config.js: window.LMGameConfiguration is loaded */
    'lm-game-configuration-ready': CustomEvent<LmGameConfiguration | null | undefined>;
    /* extension/content.js -> extension/writer.js: the page HTML to write (cancelable: the writer claims it) */
    'lmx-write-page': CustomEvent<string>;
}
