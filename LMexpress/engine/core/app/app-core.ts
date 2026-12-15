// @ts-check
/* app-core.js — Application base state and the targeting getters (name .. getghostY). Its other
 * owners load right after it (#80 E2): app-input-actions, app-visibility, app-respawn,
 * app-spectator-controls, app-multibox, app-multibox-roster, app-visual-controls, app-hud,
 * app-chat-state, app-menu-visibility, app-settings-storage.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        name: 'LM express',
        version: 'v1',
        /* true until loadSettings reads the stored gameplay settings: a save before that (a script,
         * a module that starts earlier) wrote the defaults over them, so it is refused */
        _lmSettingsLoadPending: true,
        protocolMode: true,
        /* canonical Delta team relay endpoint (legacy OGARio host replaced, SOCK-10) */
        publicIP: 'wss://chat.delt.io/ws',
        updateInterval: 1000,
        updateTick: 0,
        updateMaxTick: 2,
        currentSector: '',
        miniMap: null,
        /* null until drawMiniMap (app-skins.js) makes it; read only after that */
        miniMapCtx: /** @type {LmOgarioCtx} */ ((/** @type {unknown} */ (((null)) as unknown)) as LmOgarioCtx),
        miniMapSectors: null,
        pi2: 2 * Math.PI,
        socket: null,
        cells: {},
        teamPlayers: [],
        parties: [],
        chatHistory: [],
        commandHistory: [],
        chatUsers: {},
        chatMutedUsers: {},
        chatMutedUserIDs: [],
        customSkinsCache: {},
        /* nick -> skin URL; no prototype, so nicks such as "constructor" or "__proto__" find
         * nothing (they found Object's members and every frame threw on them) */
        customSkinsMap: Object.create(null),
        /* key -> URL for the customSkinsMap entries that are agar.io skins (see _lmSkinSet) */
        vanillaSkinKeys: Object.create(null),
        cacheQueue: [],
        cacheQueue2: [],
        cacheQueue3: [],
        cacheQueue4: [],
        deathLocations: [],
        playerID: null,
        playerMass: 0,
        /* profile 0 (P1's) */
        selectedProfile: /** @type {ProfileId} */ ((0) as ProfileId),
        selectedOldProfile: /** @type {ProfileId} */ ((0) as ProfileId),
        lastDeath: 0,
        skipServerData: false,
        gameMode: ':ffa',
        region: '',
        partyToken: '',
        ws: '',
        serverIP: '',
        serverArena: '',
        tokenNeedToBtoa: false,
        serverToken: '',
        /* what the relay socket holds of nick, tag, skin, colour and tokens: its sent-state record
         * (#266 FX-CHAT-05, app-party-state.js _lmRelaySent); these names stay for their readers and scripts */
        get lastSentNick() { return this._lmRelaySent().held.lastSentNick as string; },
        set lastSentNick(v) { this._lmRelaySent().held.lastSentNick = v; },
        get lastSentClanTag() { return this._lmRelaySent().held.lastSentClanTag; },
        set lastSentClanTag(v) { this._lmRelaySent().held.lastSentClanTag = v; },
        get lastSentSkinURL() { return this._lmRelaySent().held.lastSentSkinURL as string; },
        set lastSentSkinURL(v) { this._lmRelaySent().held.lastSentSkinURL = v; },
        get lastSentCustomColor() { return this._lmRelaySent().held.lastSentCustomColor as string; },
        set lastSentCustomColor(v) { this._lmRelaySent().held.lastSentCustomColor = v; },
        get lastSentPartyToken() { return this._lmRelaySent().held.lastSentPartyToken as string; },
        set lastSentPartyToken(v) { this._lmRelaySent().held.lastSentPartyToken = v; },
        get lastSentServerToken() { return this._lmRelaySent().held.lastSentServerToken as string; },
        set lastSentServerToken(v) { this._lmRelaySent().held.lastSentServerToken = v; },
        lastMessageSentTime: Date.now(),
        rFps: 0,
        renderedFrames: 0,
        fpsLastRequest: null,
        /* the HUD elements: null until setUI (app-menu.js) finds them; read only after it ran */
        statsHUD: /** @type {HTMLElement} */ ((/** @type {unknown} */ (((null)) as unknown)) as HTMLElement),
        leaderboardPositionsHUD: null,
        leaderboardDataHUD: null,
        activeParties: /** @type {HTMLElement} */ ((/** @type {unknown} */ (((null)) as unknown)) as HTMLElement),
        top5pos: /** @type {HTMLElement} */ ((/** @type {unknown} */ (((null)) as unknown)) as HTMLElement),
        top5totalMass: /** @type {HTMLElement} */ ((/** @type {unknown} */ (((null)) as unknown)) as HTMLElement),
        top5totalPlayers: /** @type {HTMLElement} */ ((/** @type {unknown} */ (((null)) as unknown)) as HTMLElement),
        top5limit: 5,
        timeHUD: /** @type {HTMLElement} */ ((/** @type {unknown} */ (((null)) as unknown)) as HTMLElement),
        minimapText: '',
        canvasScale: 1,
        selectBiggestCell: true,
        noColors: false,
        skipStats: false,
        showSplitInd: false,
        pause: false,
        spectatorFollow: false,
        targetID: 0,
        targetStatus: 0,
        targetNick: '',
        targetSkinURL: '',
        targeting: false,
        privateMiniMap: false,
        messageSound: null,
        commandSound: null,
        virusSound: null,
        virusSoundurl: null,
        FacebookIDs: null,
        feedInterval: null,
        blacklist: ['Senpa', 'Admin', 'xAzz', 'obobemnai'],
        brokenSkins: {
            'https://raw.githubusercontent.com/Yahnych/vanilla_skins/master/agar/Guitarist.png': 1,
            'https://raw.githubusercontent.com/Yahnych/vanilla_skins/master/agar/Dancer.png': 1
        },

        replayData: [],

        replays: {
            r: []
        },
        replayMode: false,

        /* ─── §4.2 Player Actions ─── */
        getPlayerX() {

            return ogario.playerX + ogario.mapOffsetX;
        },
        getPlayerY() {

            return ogario.playerY + ogario.mapOffsetY;
        },
        getMass() {

            return legendmod.playerMass
        },
        //for SPECT
        getghostX() {
            if (legendmod.playerPosition === 1 || legendmod.ghostCells.length === 0) { //Yahnych
                this.ghostX = legendmod.playerX + legendmod.mapOffsetX;
            } else { //Yahnych
                this.ghostX = legendmod.ghostCells[0].x + legendmod.mapOffsetX;
            }
            return this.ghostX;
        },
        getghostY() {
            if (legendmod.playerPosition === 1 || legendmod.ghostCells.length === 0) { //Yahnych
                this.ghostY = legendmod.playerY + legendmod.mapOffsetY;
            } else { //Yahnych
                this.ghostY = legendmod.ghostCells[0].y + legendmod.mapOffsetY;
            }
            return this.ghostY;
        },
    });

    window._lmCore_app_core = true;
})();
