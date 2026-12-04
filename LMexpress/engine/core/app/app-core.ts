// @ts-check
/* app-core.js — Application base state, targeting getters, stats & top5 overlays.
 * Extracted from LMexpress/engine/ogario.v4.js application (name..exportSettings).
 */
(function () {
    var LM = window.legendmod = window.legendmod || /** @type {LmConnection} */ (({}) as LmConnection);
    var application = /** @type {LmApplication} */ ((window.application = window.application || /** @type {LmApplication} */ (({}) as LmApplication)) as LmApplication);
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        name: 'LM express',
        version: 'v1',
        /* true until loadSettings reads the stored gameplay settings: a save before that (a script,
         * a module that starts earlier) wrote the defaults over them, so it is refused */
        _lmSettingsLoadPending: true,
        protocolMode: true,
        publicIP: 'wss://wss.ogario.eu:3443',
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
        cacheQueueSkinAnimated: [],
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
        lastSentNick: '',
        lastSentClanTag: null,
        lastSentSkinURL: '',
        lastSentCustomColor: '',
        lastSentPartyToken: '',
        lastSentServerToken: '',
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
        //
        feed(bound) {
            return !!(window.core && window.core.eject && window.core.eject(bound));
        },
        /* One feed of a held or permanent feed. It feeds the player it started on (bind.to,
         * lmActiveUnit(true) at the press) and ends (false) when that player is gone: switched
         * away, dead, reconnected (window.core.act refuses). The phone's held Feed button ends
         * at a switch too (application._lmFocusInputEnd), at a game over or server change
         * (LMmobile.js feedDeath) and when the life of the player you control ends otherwise
         * (_lmLifeInputEnd(true)); without a switch it waits on the same player (a new socket or
         * life of it): a unit number no one has any more (a removed or closed unit) feeds nobody
         * until the focus is on a player again. */
        _lmFeedTick(bind, mode) {
            /** @type {'Botseject' | 'feed'} */
            var send: 'Botseject' | 'feed' = mode === 'bot' ? 'Botseject' : 'feed';
            if (this[send](bind.to)) return true;
            if (mode !== 'held' || typeof window._lmMobileFeedHeld !== 'function' || !window._lmMobileFeedHeld()) return false;
            /* +null is 0 (the main player) */
            var n = +/** @type {number} */ ((window.multiboxPlayerEnabled) as number) || 0, to = lmActiveUnit(true);
            if (to && bind.to && to.focus !== bind.to.focus) return false;
            if (!to || to.target !== (n ? getActiveSpect(n) : window.legendmod)) return true;
            bind.to = to;
            this[send](bind.to);
            return true;
        },
        macroFeedPerm(on) {
            if (on) {
                if (this.feedIntervalPerm) {
                    clearTimeout(this.feedIntervalPerm);
                    this.feedIntervalPerm = null
                    return;
                }
                var app = this, bind = { to: lmActiveUnit(true) };
                this.feed();
                /* at most one feed per 10 ms: the 1 ms setting reached ~250 feeds/s,
                 * about 500 packets/s with the cursor packet each feed sends.
                 * The delay is read again for every feed, so a change of the
                 * "Macro feed" slider applies while permanent feed runs (the
                 * interval kept the delay it was started with). */
                var permDelay = function () {
                    return Math.max(10, Number(defaultmapsettings.macroFeeding) || 10);
                };
                var permTick = function () {
                    if (!app.feedIntervalPerm) return;
                    if (!app._lmFeedTick(bind, 'perm')) { app.feedIntervalPerm = null; return; }
                    app.feedIntervalPerm = setTimeout(permTick, permDelay());
                };
                this.feedIntervalPerm = setTimeout(permTick, permDelay());
            }
        },
        macrobotFeed(on) {
            if (on) {
                if (this.macrobotFeedActive) {
                    return;
                }

                this.macrobotFeedActive = true;

                var app = this, bind = { to: lmActiveUnit(true) };
                /* the first feed was just sent: time the next one from now */
                var lastFeedTime = performance.now();

                this.Botseject();

                /** @param {number} now */
                function loop(now: number) {
                    if (!app.macrobotFeedActive) {
                        app.macrobotFeedFrame = null;
                        return;
                    }

                    var delay =
                        Number(defaultmapsettings.macroFeeding) || 10;

                    if (delay < 1) {
                        delay = 1;
                    }

                    if (now - lastFeedTime >= delay) {
                        /* advance by the delay (not to now): the slider rate is kept instead of
                         * snapping to whole frames (20 ms at 60 fps fed 30/s); resync after a stall */
                        lastFeedTime = (now - lastFeedTime > 4 * delay) ? now : lastFeedTime + delay;
                        if (!app._lmFeedTick(bind, 'bot')) {
                            app.macrobotFeedActive = false;
                            app.macrobotFeedFrame = null;
                            return;
                        }
                    }

                    app.macrobotFeedFrame =
                        window.requestAnimationFrame(loop);
                }

                this.macrobotFeedFrame =
                    window.requestAnimationFrame(loop);
            } else {
                this.macrobotFeedActive = false;

                if (this.macrobotFeedFrame != null) {
                    window.cancelAnimationFrame(
                        this.macrobotFeedFrame
                    );
                    this.macrobotFeedFrame = null;
                }

                if (this.feedInterval) {
                    clearInterval(this.feedInterval);
                    this.feedInterval = null;
                }
            }
        },
        macroFeed(on) {
            if (on) {
                if (this.macroFeedActive) {
                    return;
                }

                this.macroFeedActive = true;

                var app = this, bind = { to: lmActiveUnit(true) };
                /* the first feed was just sent: time the next one from now */
                var lastFeedTime = performance.now();

                this.feed();

                /** @param {number} now */
                function loop(now: number) {
                    if (!app.macroFeedActive) {
                        app.macroFeedFrame = null;
                        return;
                    }

                    var delay =
                        Number(defaultmapsettings.macroFeeding) || 10;

                    if (delay < 1) {
                        delay = 1;
                    }

                    if (now - lastFeedTime >= delay) {
                        /* advance by the delay (not to now): the slider rate is kept instead of
                         * snapping to whole frames (20 ms at 60 fps fed 30/s); resync after a stall */
                        lastFeedTime = (now - lastFeedTime > 4 * delay) ? now : lastFeedTime + delay;
                        if (!app._lmFeedTick(bind, 'held')) {
                            app.macroFeedActive = false;
                            app.macroFeedFrame = null;
                            return;
                        }
                    }

                    app.macroFeedFrame =
                        window.requestAnimationFrame(loop);
                }

                this.macroFeedFrame =
                    window.requestAnimationFrame(loop);
            } else {
                /* E and a mouse button bound to macro feed share this loop: releasing
                 * one stopped the feed while the other was still held */
                if (typeof window._lmMacroFeedHeld === 'function' && window._lmMacroFeedHeld()) {
                    return;
                }
                this.macroFeedActive = false;

                if (this.macroFeedFrame != null) {
                    window.cancelAnimationFrame(
                        this.macroFeedFrame
                    );
                    this.macroFeedFrame = null;
                }

                if (this.feedInterval) {
                    clearInterval(this.feedInterval);
                    this.feedInterval = null;
                }
            }
        },
        dance(on) {
            if (on) {
                LM.dance = true;
            } else {
                LM.dance = false;
            }
        },

        Botsplit(bound) {
            return !!(window.core && window.core.Botsplit && window.core.Botsplit(bound));
        },
        Botseject(bound) {
            return !!(window.core && window.core.Botseject && window.core.Botseject(bound));
        },
        /*Botsmacroeject() {
            if (window.core && window.core.Botsmacroeject) window.core.Botsmacroeject();
        },*/

        /* Who a split macro acts for, as window.core picks it: lmActiveUnit(true) (the player,
         * its socket, connection and life) with the main socket and the session type. */
        _lmMacroId() {
            /* the record gets main and session below */
            var lm = window.legendmod || null, id = /** @type {LmMacroId} */ ((lmActiveUnit(true) || { target: null }) as LmMacroId);
            id.main = lm ? lm.socket : null;
            id.session = typeof window.lmSessionType === 'function' ? window.lmSessionType() : '';
            return id;
        },
        _lmMacroSame(a, b) {
            return a.target === b.target && a.sock === b.sock && a.gen === b.gen && a.main === b.main &&
                a.life === b.life && a.lifeGen === b.lifeGen && a.session === b.session && a.focus === b.focus;
        },
        /* The splits of a split macro, one after the other. gaps[k]: ms from the first split to
         * split k (gaps[0] = 0). Split k is due at its time from the start, as when all timers
         * were set at once (same timing when nothing stalls), but never closer than half its gap
         * to the split really sent before it. A split more than 150 ms late (a stalled tab) ends
         * the macro instead of sending the rest at once; with guard, so does another unit,
         * socket, connection, life or session (a reconnect, server switch, death or replay), and
         * any switch of the player you control (focus, lmMbPlayers.focusSeq): switched away and
         * back between two splits the rest is not sent either, to anyone. That is checked when
         * each split is due. done() runs once at the end, also when the macro is ended early. */
        _lmSplitRun(gaps, send, guard, done) {
            var app = this, id = guard ? this._lmMacroId() : null;
            var now = lmClockMs;
            var t0 = now(), last = t0, k = 1, ended = false;
            var end = function () { if (ended) return; ended = true; if (done) done(); };
            /** @param {number} i */
            var dueOf = function (i: number) { return Math.max(t0 + gaps[i], last + (gaps[i] - gaps[i - 1]) / 2); };
            var step = function () {
                if (id && !app._lmMacroSame(id, app._lmMacroId())) { end(); return; }
                var tn = now(), due = dueOf(k);
                if (tn < due) { setTimeout(step, Math.max(1, Math.ceil(due - tn))); return; }
                if (tn - due > 150) { end(); return; }
                send(id);
                last = tn;
                if (++k >= gaps.length) { end(); return; }
                setTimeout(step, Math.max(0, dueOf(k) - now()));
            };
            send(id);
            if (gaps.length < 2) { end(); return; }
            setTimeout(step, gaps[1]);
        },
        doubleBotSplit() {
            var app = this;
            this._lmSplitRun([0, window._lmSplitDelay(1)], function (id) { app.Botsplit(id); }, true);
        },
        popBotSplit() {
            var app = this;
            this._lmSplitRun([0, window._lmPopSplitDelay()], function (id) { app.Botsplit(id); }, true);
        },
        splitBot16() {
            var app = this;
            this._lmSplitRun([0, window._lmSplitDelay(1), window._lmSplitDelay(2), window._lmSplitDelay(3)], function (id) { app.Botsplit(id); }, true);
        },
        /* application.split forwards to core.split (core-init.js, sends to the player you control); doubleSplit here is the timed macro */
        split(bound) {
            if (window.core && window.core.split) window.core.split(bound);
        },
        doubleSplit() {
            var app = this;
            // Imsolo/Agar2: use dedicated server-side atomic double split opcode
            if (LM.serverType === 'imsolo' || LM.serverType === 'agar2') {
                if (window.core && window.core.doubleSplit) window.core.doubleSplit();
                return;
            }
            /* another unit, socket or life since the macro started: the rest is not sent */
            this._lmSplitRun([0, window._lmSplitDelay(1)], function (id) { app.split(id); }, true);
        },
        /* The aim lock (window.lockPosition) is the last crazy double split's (window._lmLockBy):
         * an earlier one that ends after it started does not unlock it; the end of the life of
         * the player you control releases it (_lmLifeInputEnd) */
        crazyDoubleSplit() {
            /* to: the player it is pressed for (lmActiveUnit), whose aim it holds (LM.sendPosition,
             * spect.js _lmAimHeld): switched away meanwhile, the player switched to is not held */
            var _lmTo = typeof lmActiveUnit === 'function' ? lmActiveUnit(true) : null;
            var app = this, lock = window._lmLockBy = { to: _lmTo && _lmTo.target || null };
            var unlock = function () { if (window._lmLockBy !== lock) return; window._lmLockBy = null; window.lockPosition = false; };
            // Imsolo/Agar2: use dedicated server-side atomic double split opcode
            if (LM.serverType === 'imsolo' || LM.serverType === 'agar2') {
                window.lockPosition = true;
                if (window.core && window.core.doubleSplit) window.core.doubleSplit();
                setTimeout(unlock, window._lmSplitDelay(1));
                return;
            }
            window.lockPosition = true
            this._lmSplitRun([0, window._lmSplitDelay(1)], function (id) { app.split(id); }, true, unlock);
        },
        popSplit() {
            var app = this;
            this._lmSplitRun([0, window._lmPopSplitDelay()], function (id) { app.split(id); }, true);
        },
        tripleSplit() {
            var app = this;
            // Imsolo/Agar2: use dedicated server-side atomic triple split opcode
            if (LM.serverType === 'imsolo' || LM.serverType === 'agar2') {
                if (window.core && window.core.tripleSplit) window.core.tripleSplit();
                return;
            }
            this._lmSplitRun([0, window._lmSplitDelay(1), window._lmSplitDelay(2)], function (id) { app.split(id); }, true);
        },
        split16() {
            var app = this;
            // Imsolo/Agar2: use dedicated server-side atomic quad split opcode
            if (LM.serverType === 'imsolo' || LM.serverType === 'agar2') {
                if (window.core && window.core.quadSplit) window.core.quadSplit();
                return;
            }
            this._lmSplitRun([0, window._lmSplitDelay(1), window._lmSplitDelay(2), window._lmSplitDelay(3)], function (id) { app.split(id); }, true);
        },
        /* ─── §4.3 UI Toggle Methods ─── */
        toggleSkins() {
            /* both through setSettings (the renderer reads defaultmapsettings): both -> custom only
             * -> agar.io only -> both; custom first, so the agar.io skins update
             * (setVanillaSkins) sees the new pair */
            var v = defaultmapsettings.vanillaSkins, c = defaultmapsettings.customSkins;
            this.setSettings('customSkins', v && c ? true : !(!v && c));
            this.setSettings('vanillaSkins', !(v && c));
        },
        /* The skins hotkeys name the mode they just entered ("vanilla only" was read as "vanilla
         * off"). Not called by toggleSkins itself: the timed skin toggle (LMexpress) runs that every
         * second. A press replaces the previous message, so fast presses leave one toast; it goes
         * through toastr.
         * modeChanged: the custom/agar.io mode changed while "No skins" may still hide them all. */
        skinsModeMsg(modeChanged) {
            var ms = defaultmapsettings, hidden = !!(this.noSkins || ms.noSkins);
            var off = 'pkg.q4.skinsOff';
            var key = hidden && !modeChanged ? off : ms.customSkins && ms.vanillaSkins ? 'pkg.q4.skinsBoth' :
                ms.customSkins ? 'pkg.q4.skinsCustom' : ms.vanillaSkins ? 'pkg.q4.skinsVanilla' : off;
            /* no text when the language packs did not load (lmT then returns the key) */
            /** @param {string} k */
            var t = function (k: string) { var s = typeof lmT === 'function' ? lmT(k) : ''; return s && s !== k ? s : ''; };
            var text = t(key), note = t('pkg.q4.skinsHidden');
            if (!text || typeof toastr === 'undefined' || !toastr || typeof toastr.info !== 'function') return '';
            if (hidden && modeChanged && note) text += ' (' + note + ')';
            var prev = this._lmSkinsToast;
            /* clear() without a toast would clear every toast on screen */
            if (prev && prev.length && typeof toastr.clear === 'function') {
                try { toastr.clear(prev); } catch (e) { }
            }
            this._lmSkinsToast = key === off ? toastr.error(text) : toastr.info(text);
            return text;
        },
        toggleCells() {
            this.selectBiggestCell = !this.selectBiggestCell;
            ogario.selectBiggestCell = this.selectBiggestCell;
        },
        /* For older callers and scripts that store a new value themselves and then call this
         * (the hotkeys of the core call setSettings). The value goes through setSettings once
         * (its effects, the save, settingsChange) with the old value put back first, so the
         * handler sees the change: the switch still shows the old value, and without a switch
         * a toggled on/off value had the opposite one. A bubbling change event at the switch
         * ran setSettings after the caller had applied the value already: effects twice, and
         * the handler never saw the old value. */
        syncHotkeyOption(key) {
            if (!defaultmapsettings.hasOwnProperty(key)) return;
            /* the setting's switch (an input) */
            var v = defaultmapsettings[key], el = /** @type {HTMLInputElement | null} */ ((document.getElementById(key)) as HTMLInputElement | null);
            if (typeof v === 'boolean') {
                /** @type {Record<LmSettingKey, unknown>} */ ((defaultmapsettings) as Record<LmSettingKey, unknown>)[key] = el && el.type === 'checkbox' ? !!el.checked : !v;
                if (ogario.hasOwnProperty(key)) ogario[key] = defaultmapsettings[key];
            }
            this.setSettings(key, v);
        },
        /* the hotkey toggles below go through setSettings: the setting's effect runs once,
         * then the save and settingsChange, and its switch follows silently */
        setShowTop5() {
            this.setSettings('showTop5', !defaultmapsettings.showTop5);
        },
        setTop5() {
            if (defaultmapsettings.showTop5) {
                $('#top5-hud').show()
            } else {
                $('#top5-hud').hide();
            }
        },
        setTargetingHUD() {
            if (defaultmapsettings.showTargeting) {
                $('#target-hud, #target-panel-hud').show();
            } else {
                $('#target-hud, #target-panel-hud').hide();
            }
        },
        setShowTime() {
            /* setSettings shows the clock (displayTime hides it when off) */
            this.setSettings('showTime', !defaultmapsettings.showTime);
        },
        setShowSplitRange() {
            this.setSettings('splitRange', !defaultmapsettings.splitRange);
        },
        /* the ghost cells hotkey (K): ghost cells on / off (they always show their nick and skin) */
        setShowGhostCellsInfo() {
            this.setSettings('showGhostCells', !defaultmapsettings.showGhostCells);
        },
        setAutoPlay() {
            if (legendmod.pause) {
                application && application.setPause()
            };
            if (window.autoPlay === false) {
                window.autoPlay = true;
                $('#pause-hud').text('AI');
                $('#pause-hud').show();
            } else {
                window.autoPlay = false;
                $('#pause-hud').text(textLanguage.pause);
                $('#pause-hud').hide();
            }
        },
        setShowSplitInd() {
            /* from the settings themselves (the menu can change them): both on -> both off,
             * otherwise both on. A flag of its own got out of step and the first press did nothing. */
            this.showSplitInd = !(defaultmapsettings.splitRange && defaultmapsettings.oppRings);
            this.setSettings('splitRange', this.showSplitInd);
            this.setSettings('oppRings', this.showSplitInd);
        },
        setShowTeammatesInd() {
            this.setSettings('teammatesInd', !defaultmapsettings.teammatesInd);
        },
        setShowOppColors() {
            this.setSettings('oppColors', !defaultmapsettings.oppColors);
        },
        setShowSkins() {
            /* the "No skins" setting: setSettings sets this.noSkins, the core's skins and LM */
            this.setSettings('noSkins', !this.noSkins);
            /* "Skins: off", or the mode now shown ("Skins are visible!" did not say which) */
            if (!this.skinsModeMsg()) this.displayChatInfo(!this.noSkins, 'showSkinsMsg');
        },
        setShowStats() {
            /* the setting, not only the element: that showed a frozen HUD when "Show game stats"
             * was off (its 250 ms update stops then) */
            this.setSettings('showStats', !defaultmapsettings.showStats);
        },
        setShowFood() {
            ogario.showFood = !ogario.showFood;
            /* shown or hidden by the player now, not by Auto hide food */
            ogario._lmFoodAutoHid = false;
        },
        /* Show/hide HUD (Alt+H) is the one HUD hide: with LMexpress/modules/smalltools.js (loaded at
         * start) it hides the whole HUD, also Legend Mod's own boxes, windows and popups, and keeps
         * only the game view and a small Capture / x chip (the former Screenshot mode); Alt+H again,
         * Esc or the x show it. Without that module the HUD box alone, as before. */
        setShowHUD() {
            var T = window.LMSmallTools;
            if (T && typeof T.shotToggle === 'function') { T.shotToggle(); return; }
            $('#overlays-hud').toggle();
        },
        setShowGrid() {
            this.setSettings('showGrid', !defaultmapsettings.showGrid);
        },
        setShowMiniMapGuides() {
            this.setSettings('showMiniMapGuides', !defaultmapsettings.showMiniMapGuides);
        },
        setShowLb() {
            if (this.gameMode === ':teams') {
                return;
            }
            $('#leaderboard-hud').toggle();
        },
        setShowBgSectors() {
            this.setSettings('showBgSectors', !defaultmapsettings.showBgSectors);
        },
        setHideSmallBots() {
            ogario.hideSmallBots = !ogario.hideSmallBots;
            this.displayChatInfo(!ogario.hideSmallBots, 'hideSmallBotsMsg');
        },
        setShowNames() {
            this.setSettings('noNames', !defaultmapsettings.noNames);
        },
        setShowMass() {
            this.setSettings('showMass', !defaultmapsettings.showMass);
        },
        setShowMiniMap() {
            this.setSettings('showMiniMap', !defaultmapsettings.showMiniMap);
        },
        setMiniMap() {
            if (defaultmapsettings.showMiniMap) {
                $('#minimap-hud').show()
            } else {
                $('#minimap-hud').hide();
            }
        },
        /* toggles of the Full / In-game spectator modes (hotkey V toggles Full Map); the top
         * bar buttons call setFullSpectator / setIngameSpectator using the same mode controller */
        setShowFullSpectator() {
            var lm = window.legendmod;
            if (!lm || typeof lm._lmSpecSetMode !== 'function') {
                toastr.error(lmT('pkg.fmg4w.fmNotReady'));
                return;
            }
            lm._lmSpecSetMode(window.lmSpecMode === 'full' ? 'off' : 'full');
            if (typeof lmWorldDom === 'function') lmWorldDom('specStatus');
        },
        setShowIngameSpectator() {
            var wasFull = window.lmSpecMode === 'full';
            LM._lmSpecSetMode(window.lmSpecMode === 'ingame' ? 'off' : 'ingame');
            if (wasFull && typeof lmWorldDom === 'function') lmWorldDom('specStatus');
        },
        toggleAutoZoom() {
            this.setSettings('autoZoom', !defaultmapsettings.autoZoom);
            this.displayChatInfo(defaultmapsettings.autoZoom, 'autoZoomMsg');
        },
        resetZoom(on) {
            if (on) {
                ogario.zoomResetValue = 1;
                ogario.zoomValue = 1;
            } else {
                ogario.zoomResetValue = 0;
            }
        },
        setZoom(value) {
            ogario.zoomValue = value;
        },
        toggleDeath() {
            this.lastDeath--;
            if (this.lastDeath < 0) {
                this.lastDeath = this.deathLocations.length - 1;
            }
        },
        _lmPlayButton(sel: string): HTMLElement | null {
            if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return null;
            var list = document.querySelectorAll(sel), i, el: HTMLButtonElement;
            for (i = 0; i < list.length; i++) {
                el = /** @type {HTMLButtonElement} */ ((list[i]) as HTMLButtonElement);
                if (el.closest && el.closest('#toast-container, .toast')) continue;
                if (el.classList && el.classList.contains('btn-login-play')) continue;
                if (el.disabled) continue;
                if (typeof getComputedStyle === 'function') {
                    try {
                        if (getComputedStyle(el).display === 'none') continue;
                    } catch (e) { }
                } else if (el.style && el.style.display === 'none') {
                    continue;
                }
                return el;
            }
            return null;
        },
        _lmTriggerMenuPlay(): boolean {
            var hc = typeof document !== 'undefined' && document.getElementById ? document.getElementById('helloContainer') : null;
            var loggedInAttr = hc && hc.getAttribute ? hc.getAttribute('data-logged-in') : null;
            var auth = loggedInAttr === '1' || (loggedInAttr !== '0' && Boolean((typeof window.master === 'object' && window.master && window.master.accessToken) || window.loggedIn));
            var guestBtn = this._lmPlayButton('.btn-play-guest');
            var playBtn = this._lmPlayButton('.btn-play');
            var chosen = auth ? (playBtn || guestBtn) : (guestBtn || playBtn);
            if (chosen) {
                if (typeof $ === 'function') {
                    try {
                        $(chosen).click();
                        return true;
                    } catch (e) { }
                }
                if (typeof chosen.click === 'function') {
                    chosen.click();
                    return true;
                }
            }
            /* no enabled menu Play button: nothing is pressed (never every match, a disabled one or
             * one chosen by :visible while the menu is hidden) */
            return false;
        },
        _lmQuickAudit(r, outcome, detail) {
            if (typeof window !== 'undefined' && window.lmCounters && typeof window.lmCounters.inc === 'function') {
                window.lmCounters.inc(outcome === 'spawned' ? 'quickRespSpawned' : outcome === 'cancelled' ? 'quickRespCancelled' : 'quickRespFailed');
            }
            if (typeof window !== 'undefined' && window._lmProtocolAuditEnabled) {
                console.log('[QuickRespawn]', {
                    id: r.id,
                    reason: r.reason,
                    slot: 1,
                    generation: r.generation,
                    life: r.life,
                    phase: r.phase,
                    dispatch: r.lastDispatch ? r.lastDispatch.kind : null,
                    outcome: outcome,
                    detail: detail || null,
                    elapsedMs: Date.now() - r.startedAt
                });
            }
        },
        _lmQuickValid(r) {
            if (this._lmQuickReq !== r) return false;
            if (typeof defaultmapsettings === 'undefined' || defaultmapsettings.quickResp !== true) return false;
            var sess = typeof window.lmSessionType === 'function' ? window.lmSessionType() : '';
            if (sess === 'practice' || sess === 'replay' || window._lmEvReplayOn || window._lmReplayQuiet) return false;
            var units = typeof lmMbUnits === 'function' ? lmMbUnits() : null;
            if (units && units.length) {
                var au = typeof lmActiveUnit === 'function' ? lmActiveUnit(true) : null;
                if (!au || au.transport !== 'lm') return false;
            }
            var lm = window.legendmod;
            if (!lm || lm !== r.target) return false;
            if (r.pendingConnect) return true;
            if ((lm._connectSeq || 0) !== r.generation) return false;
            if (r.socket && lm.socket !== r.socket) return false;
            if (lm.isSpectateEnabled || lm._isWorldSpectating) return false;
            return true;
        },
        _lmQuickAlive(r) {
            if (r.pendingConnect) return false;
            var lm = window.legendmod;
            if (!lm || lm !== r.target) return false;
            if ((lm._connectSeq || 0) !== r.generation) return false;
            if (r.socket && lm.socket !== r.socket) return false;
            if (!lm.play) return false;
            if ((+lm._lmLife || 0) > r.life) return true;
            return lm._lmLife === undefined && r.phase === 'waiting-ack';
        },
        _lmQuickReady(r) {
            if (r.pendingConnect) return false;
            var lm = r.target;
            if (!lm) return false;
            if (typeof lm._lmSpawnReady === 'function') return lm._lmSpawnReady();
            return !!(lm.isSocketOpen ? lm.isSocketOpen() : (lm.socket && lm.socket.readyState === 1)) &&
                (!lm.connectionIntegrity || !!lm.clientKey);
        },
        _lmQuickDispatchPlayOnce(r) {
            var lm = r.target;
            if (lm) lm._lmLastSpawnDispatch = null;
            /* the play gate holds Play while the server connects, is closed or stalls: wait for it,
             * never press past it (master.setNick below would) */
            if (typeof lmPlayGate === 'function' && lmPlayGate(false)) {
                r.lastDispatch = { kind: 'waiting-ready' };
                return 'waiting';
            }
            var clicked = this._lmTriggerMenuPlay();
            var d: LmSpawnDispatch | null = (lm && lm._lmLastSpawnDispatch) || null;
            if (!clicked && typeof window.master === 'object' && window.master && typeof window.master.setNick === 'function') {
                var sentOk = window.master.setNick();
                d = (lm && lm._lmLastSpawnDispatch) || (sentOk === true ? { kind: 'sent' } : { kind: 'waiting-ready' });
                if (sentOk === true && (!d || d.kind === 'sent') && typeof this.onPlay === 'function') this.onPlay();
            } else if (clicked && !d) {
                /* #play-btn dispatched synchronously without touching ws-client (e.g. legacy handler or mock click) */
                d = { kind: 'sent' };
            } else if (!clicked && !d) {
                d = { kind: 'refused', reason: 'no-play-button' };
            }
            r.lastDispatch = d;
            if (!d || d.kind === 'waiting-ready') return 'waiting';
            if (d.kind === 'sent' || d.kind === 'auth-pending') return 'queued';
            return 'refused';
        },
        _lmQuickFinish(r, result, why) {
            if (this._lmQuickReq !== r) return;
            if (this._lmQuickTimer != null) {
                clearTimeout(this._lmQuickTimer);
                this._lmQuickTimer = null;
            }
            this._lmQuickReq = null;
            /* a captcha answer still kept for it has nothing left to answer (sendRecaptcha) */
            if (r.target && r.target._lmQuickAuthDone) r.target._lmQuickAuthDone = null;
            this._lmQuickAudit(r, result, why);
            if (result === 'failed') {
                var lm = window.legendmod;
                var mbAlive = typeof lmMbUnits === 'function' && lmMbUnits().length && typeof lmMbLiving === 'function' && lmMbLiving();
                if ((!lm || !lm.play) && !mbAlive) {
                    if (lm) lm._spawnTransitGate = false;
                    if (typeof this.unlockButtons === 'function') this.unlockButtons();
                    if (typeof this.showMenu === 'function') this.showMenu(0);
                    /* why, in the player's language: no spawn in time, no connection, or not sent */
                    var failKey = why === 'deadline' ? 'game1.qresp.timeout' :
                        why === 'gave-up' || why === 'outdated' || why === 'idle' ? 'game1.qresp.noConnection' : 'game1.qresp.refused';
                    if (typeof toastr !== 'undefined' && toastr && typeof toastr.warning === 'function') toastr.warning(lmT(failKey));
                }
            }
        },
        _lmQuickStart(r) {
            var old = this._lmQuickReq;
            if (old && this._lmQuickValid(old) && old.target === r.target &&
                ((old.pendingConnect && r.pendingConnect) || (old.generation === r.generation && old.life === r.life))) {
                if (old.phase === 'waiting-ready') this._lmQuickPump(old);
                return;
            }
            this._lmQuickCancel('superseded');
            this._lmQuickReq = r;
            this._lmQuickPump(r);
        },
        _lmQuickPump(r) {
            if (this._lmQuickReq !== r) return;
            if (this._lmQuickAlive(r)) {
                this._lmQuickFinish(r, 'spawned', 'spawn-ack');
                return;
            }
            if (!this._lmQuickValid(r)) {
                this._lmQuickFinish(r, 'cancelled', 'invalid');
                return;
            }
            var now = Date.now();
            /* a captcha the server asked for has it (auth-pending): its own bounds and answer decide,
             * the deadline does not drop the player back to the menu mid-captcha */
            if (r.phase !== 'auth-pending' && now >= r.deadline) {
                this._lmQuickFinish(r, 'failed', 'deadline');
                return;
            }
            var lm = r.target;
            if (!r.pendingConnect && lm && lm._lmConnState &&
                (lm._lmConnState === 'gave-up' || lm._lmConnState === 'outdated' || lm._lmConnState === 'idle') &&
                !(lm.socket && (lm.socket.readyState === 0 || lm.socket.readyState === 1))) {
                this._lmQuickFinish(r, 'failed', lm._lmConnState);
                return;
            }
            if (r.phase === 'waiting-ready' && this._lmQuickReady(r)) {
                r.phase = 'waiting-ack';
                var outcome = this._lmQuickDispatchPlayOnce(r);
                if (this._lmQuickReq !== r) return;
                if (outcome === 'refused') {
                    this._lmQuickFinish(r, 'failed', r.lastDispatch && r.lastDispatch.kind === 'refused' ? r.lastDispatch.reason : 'refused');
                    return;
                }
                if (outcome === 'waiting') r.phase = 'waiting-ready';
                if (this._lmQuickAlive(r)) {
                    this._lmQuickFinish(r, 'spawned', 'sync-spawn');
                    return;
                }
            }
            if (this._lmQuickReq !== r) return;
            if (this._lmQuickTimer != null) clearTimeout(this._lmQuickTimer);
            var app = this;
            var stepMs = r.phase === 'auth-pending' ? 1000 : Math.min(r.phase === 'waiting-ack' ? 1000 : 150, Math.max(0, r.deadline - Date.now()));
            this._lmQuickTimer = setTimeout(function () {
                if (app._lmQuickReq !== r) return;
                app._lmQuickTimer = null;
                app._lmQuickPump(r);
            }, stepMs);
        },
        _lmQuickCancel(why) {
            var r = this._lmQuickReq;
            if (r) this._lmQuickFinish(r, 'cancelled', why || 'cancelled');
        },
        _lmQuickWake(conn) {
            var r = this._lmQuickReq;
            if (!r) return;
            if (conn && conn !== r.target) return;
            if (this._lmQuickTimer != null) {
                clearTimeout(this._lmQuickTimer);
                this._lmQuickTimer = null;
            }
            this._lmQuickPump(r);
        },
        _lmQuickOnConnect(conn, seq, url) {
            var r = this._lmQuickReq;
            if (!r) return;
            if (!this._lmQuickConnecting) {
                if (conn === r.target) this._lmQuickFinish(r, 'cancelled', 'superseded-connect');
                return;
            }
            if (r.target === conn && r.pendingConnect && (!r.sourceUrl || !url || url === r.sourceUrl)) {
                r.generation = seq;
                r.socket = conn.socket || null;
                r.life = +conn._lmLife || 0;
                r.phase = r.socket ? 'waiting-ready' : 'waiting-connection';
            }
        },
        _lmQuickOnSocket(conn, seq, sock) {
            var r = this._lmQuickReq;
            if (!r || r.target !== conn || r.generation !== seq) return;
            r.socket = sock;
            r.pendingConnect = false;
            if (r.phase === 'waiting-connection') r.phase = 'waiting-ready';
        },
        _lmQuickNotifySpawn(conn) {
            var r = this._lmQuickReq;
            if (!r || (conn && conn !== r.target)) return;
            this._lmQuickWake(conn);
        },
        /* the server asked this connection for a captcha after the Play of the pending request went
         * out: the request is the captcha's (auth-pending), Play is not pressed again. The returned
         * callback (null: no request of this connection) is its answer: true, the token went out, the
         * spawn is waited for again; false, it failed, the menu comes back. An answer for an older
         * request (another id) does nothing. */
        _lmQuickAuthPending(conn) {
            var r = this._lmQuickReq;
            if (!r || r.target !== conn || r.pendingConnect || (r.phase !== 'waiting-ack' && r.phase !== 'auth-pending')) return null;
            if (!this._lmQuickValid(r)) return null;
            r.phase = 'auth-pending';
            r.lastDispatch = { kind: 'auth-pending' };
            var app = this, id = r.id;
            return function (ok: boolean) {
                var cur = app._lmQuickReq;
                if (!cur || cur.id !== id || cur.phase !== 'auth-pending') return;
                if (!ok) {
                    app._lmQuickFinish(cur, 'failed', 'auth-failed');
                    return;
                }
                cur.phase = 'waiting-ack';
                cur.lastDispatch = { kind: 'sent' };
                cur.deadline = Date.now() + 15000;
                app._lmQuickWake(cur.target);
            };
        },
        quickResp() {
            if (defaultmapsettings.quickResp !== true) return;
            /* Practice and replays run on no server of their own: this.ws is still the real
             * server before them, and the reconnect below ended the session for Play there.
             * A replay has no player to spawn; Practice starts its run again (Play, the spawn
             * packet, restarts it the same way when the player is dead) */
            var session = typeof window.lmSessionType === 'function' ? window.lmSessionType() : '';
            if (session === 'replay' || window._lmEvReplayOn || window._lmReplayQuiet) {
                this._lmQuickCancel('replay');
                return;
            }
            if (session === 'practice') {
                this._lmQuickCancel('practice');
                this.hideMenu();
                if (window.LMPractice && typeof window.LMPractice.restart === 'function') window.LMPractice.restart();
                return;
            }
            /* multibox units open: only the dead player you control respawns cleanly (no MB flush) */
            var sp = typeof spects !== 'undefined' && spects ? spects : [], i;
            for (i = 0; i < sp.length && !(sp[i] && sp[i].player); i++);
            if (i < sp.length) {
                var u = lmActiveUnit(true);
                if (!u || u.transport === 'none' || !u.target || u.alive) return;
                if (u.transport === 'spect') {
                    if (typeof u.target.respawn === 'function') u.target.respawn();
                    return;
                }
                if (u.transport !== 'lm') return;
                this.hideMenu();
                var lmMb = window.legendmod;
                if (!lmMb) return;
                if (lmMb.socket && (lmMb.socket.readyState === 0 || lmMb.socket.readyState === 1)) {
                    this._lmQuickStart({
                        id: this._lmQuickSeq = (this._lmQuickSeq || 0) + 1,
                        reason: 'mb-p1-dead',
                        target: lmMb,
                        socket: lmMb.socket,
                        generation: lmMb._connectSeq || 0,
                        life: +lmMb._lmLife || 0,
                        sourceUrl: String(lmMb.ws || ''),
                        pendingConnect: false,
                        phase: 'waiting-ready',
                        startedAt: Date.now(),
                        deadline: Date.now() + 15000
                    });
                } else if (typeof lmMb._lmReopenLost === 'function' && lmMb._lmReopenLost()) {
                    return;
                } else if (typeof this.showMenu === 'function') {
                    this.showMenu(0);
                }
                return;
            }
            /* private room: its single-use ticket is spent, a reconnect would drop the player.
             * Dead: Play on the same connection; alive: the room window asks for a new ticket */
            var curLm = window.legendmod || /** @type {LmConnection} test fallback */ ((ogario) as LmConnection);
            if (window._lmIsRoomUrl && window._lmIsRoomUrl(this.ws)) {
                if (ogario.play) {
                    if (typeof window._lmRoomOpen === 'function') window._lmRoomOpen('rejoin');
                    return;
                }
                this.hideMenu();
                this._lmQuickStart({
                    id: this._lmQuickSeq = (this._lmQuickSeq || 0) + 1,
                    reason: 'solo-dead',
                    target: curLm,
                    socket: curLm.socket || null,
                    generation: curLm._connectSeq || 0,
                    life: +curLm._lmLife || 0,
                    sourceUrl: String(this.ws || ''),
                    pendingConnect: false,
                    phase: 'waiting-ready',
                    startedAt: Date.now(),
                    deadline: Date.now() + 15000
                });
                return;
            }
            var oldReq = this._lmQuickReq;
            if (oldReq && this._lmQuickValid(oldReq) && !ogario.play) {
                this._lmQuickStart(oldReq);
                return;
            }
            /* Dead on a healthy or connecting socket: spawn once on this connection without reconnecting */
            if (!ogario.play && curLm && curLm.socket && (curLm.socket.readyState === 0 || curLm.socket.readyState === 1)) {
                this.hideMenu();
                this._lmQuickStart({
                    id: this._lmQuickSeq = (this._lmQuickSeq || 0) + 1,
                    reason: curLm.socket.readyState === 0 ? 'solo-connecting' : 'solo-dead',
                    target: curLm,
                    socket: curLm.socket,
                    generation: curLm._connectSeq || 0,
                    life: +curLm._lmLife || 0,
                    sourceUrl: String(curLm.ws || this.ws || ''),
                    pendingConnect: false,
                    phase: 'waiting-ready',
                    startedAt: Date.now(),
                    deadline: Date.now() + 15000
                });
                return;
            }
            var targetWs = this.ws || (curLm && curLm.ws) || '';
            if (!targetWs && !(typeof window.master === 'object' && window.master && window.master.serverIP)) {
                this._lmQuickCancel('no-server');
                if (typeof this.showMenu === 'function') this.showMenu(0);
                return;
            }
            this.hideMenu();
            var plannedNow = Date.now();
            var plannedReq: LmQuickRequest = {
                id: this._lmQuickSeq = (this._lmQuickSeq || 0) + 1,
                reason: ogario.play ? 'solo-alive-restart' : 'solo-dead',
                target: curLm,
                socket: null,
                generation: -1,
                life: -1,
                sourceUrl: String(targetWs),
                pendingConnect: true,
                phase: 'waiting-connection',
                startedAt: plannedNow,
                deadline: plannedNow + 15000
            };
            this._lmQuickCancel('superseded');
            this._lmQuickReq = plannedReq;
            this._lmQuickConnecting = true;
            try {
                if (!ogario.play && curLm && curLm._lmConnState === 'gave-up' && typeof curLm._lmReopenLost === 'function' && curLm._lmReopenLost()) {
                    // handled via _lmReopenLost -> connect()
                } else if (targetWs) {
                    this.gameServerConnect(targetWs);
                } else if (typeof window.master === 'object' && window.master && typeof window.master.reconnect === 'function') {
                    window.master.reconnect(true, 'quick-respawn');
                }
            } finally {
                this._lmQuickConnecting = false;
            }
            if (this._lmQuickReq === plannedReq && !plannedReq.pendingConnect) {
                if (plannedReq.phase === 'waiting-connection' || (plannedReq.phase === 'waiting-ready' && this._lmQuickTimer == null)) {
                    this._lmQuickPump(plannedReq);
                }
            } else if (this._lmQuickReq === plannedReq && plannedReq.generation < 0 && curLm && curLm.socket && curLm.socket.readyState === 1) {
                plannedReq.generation = curLm._connectSeq || 0;
                plannedReq.socket = curLm.socket;
                plannedReq.life = +curLm._lmLife || 0;
                plannedReq.pendingConnect = false;
                plannedReq.phase = 'waiting-ready';
                this._lmQuickPump(plannedReq);
            } else if (this._lmQuickReq === plannedReq && this._lmQuickTimer == null && plannedReq.phase !== 'waiting-ack') {
                this._lmQuickPump(plannedReq);
            }
        },
        autoResp() {
            /* a death Replay Studio handles again to rebuild is no reason to respawn (lmReplayChatCut) */
            if (defaultmapsettings.autoResp !== true || window._lmReplayQuiet) {
                return;
            }
            /* multibox units open: the main player is one of the players, and "Background
             * auto-respawn" decides for it as for the units (the Multibox preset leaves auto-respawn
             * on: P1 respawned by itself after every death). Selecting it still spawns it (_lmMbFocus). */
            var mbUnits = typeof lmMbUnits === 'function' ? lmMbUnits() : null;
            if (mbUnits && mbUnits.length && defaultmapsettings.mbAutoRespawn !== true) {
                return;
            }
            this.setAutoResp();
            /* the death callers run showMenu(300) right after this: see showMenu */
            this._lmAutoRespAt = Date.now();
            var bg = !!(mbUnits && mbUnits.length);
            if (!bg) $('#overlays').stop().hide();
            this._lmBackgroundPlayDispatch = bg;
            try {
                this._lmTriggerMenuPlay();
            } finally {
                this._lmBackgroundPlayDispatch = false;
            }
        },
        setAutoResp() {
            /* agar.io keeps #skipStats across a reload: so does the note that auto-respawn ticked it
             * (memory only, auto-respawn turned off after a reload left the box ticked) */
            if (this._lmSkipStatsByAutoResp === undefined) {
                try { this._lmSkipStatsByAutoResp = window.localStorage.getItem('lmSkipStatsByAutoResp') === '1'; } catch (e) { this._lmSkipStatsByAutoResp = false; }
            }
            if (defaultmapsettings.autoResp) {
                if (!$('#skipStats').prop('checked')) {
                    $('#skipStats').click();
                    this.skipStats = true;
                    /* turned on for auto-respawn only: turned off again with it */
                    this._lmSkipStatsByAutoResp = true;
                    try { window.localStorage.setItem('lmSkipStatsByAutoResp', '1'); } catch (e) { }
                }
            } else if (this._lmSkipStatsByAutoResp) {
                this._lmSkipStatsByAutoResp = false;
                try { window.localStorage.removeItem('lmSkipStatsByAutoResp'); } catch (e) { }
                if ($('#skipStats').prop('checked')) $('#skipStats').click();
            }
        },
        /* agar.io's own stats panel (#stats) after a death: it lists the same game stats as the
         * Game Over card, so with the card on it is skipped (one stats screen, not the card on
         * top of the panel and a second click on its Continue); with the card off the vanilla
         * "Skip stats after death" box decides as before */
        agarStatsAfterDeath() {
            return !this.skipStats && !defaultmapsettings.gameOverStats;
        },
        toggleAutoResp() {
            /* setSettings runs setAutoResp */
            this.setSettings('autoResp', !defaultmapsettings.autoResp);
            this.displayChatInfo(defaultmapsettings.autoResp, 'autoRespMsg');
        },
        /* a board (leaderboard-positions, top5-pos) as text, one row per line: .text() ran the
         * rows together ("1. Alice2. Bob3. ..."). A row made only of other rows (the battle
         * royale lines) is split into them; line breaks inside a row become spaces. */
        boardText(id) {
            /** @type {string[]} */
            var rows: string[] = [];
            /** @param {Element} box */
            var add = function (box: Element) {
                for (var c = box.firstElementChild; c; c = c.nextElementSibling) {
                    var own = false;
                    for (var n = c.firstChild; n && !own; n = n.nextSibling) own = n.nodeType === 3 && /\S/.test(/** @type {string} */ ((n.nodeValue) as string)); /* a text node's value */
                    if (!own && c.tagName === 'SPAN' && c.firstElementChild && c.firstElementChild.tagName === 'SPAN') { add(c); continue; }
                    var s = String(c.textContent || '').replace(/\s*\n\s*/g, ' ').trim();
                    if (s) rows.push(s);
                }
            };
            var el = document.getElementById(id);
            if (el) add(el);
            return rows.join('\n');
        },
        copyLb() {
            /* a textarea keeps the line breaks (an input drops them) */
            var input = $('<textarea style="position:fixed;left:-9999px;top:0;">');
            $('body').append(input);
            input.val(this.boardText('leaderboard-positions')).select();
            try {
                document.execCommand('copy');
            } catch (ogarcopierlbcather) { }
            input.remove();
        },
        changeSpectatorMode() {
            /* the in-game spectator when one is open (a multibox unit opened before it is spects[0]),
             * else the first connection as before */
            var list = typeof spects !== 'undefined' && spects ? spects : [];
            var sp0 = list[0];
            for (var _sm = 0; _sm < list.length; _sm++) {
                if (list[_sm] && !list[_sm].player && list[_sm].staticX == null) { sp0 = list[_sm]; break; }
            }
            /* nothing spectating (no spectator, a Full Map tile, a playing unit): change nothing; the
             * flag used to flip anyway and the next press, with a spectator open, did nothing */
            if (!sp0 || sp0.staticX != null || typeof sp0.sendFreeSpectate !== 'function' || (sp0.isSpectateEnabled !== true && sp0.isFreeSpectate !== true)) return;
            /* from the spectator's own mode (a spectator opened later starts following);
             * turning it off must leave free spectate too (the unit kept following the cursor) */
            this.spectatorFollow = sp0.isFreeSpectate !== true;
            ogario.spectatorFollow = this.spectatorFollow;
            sp0.sendFreeSpectate();
        },
        setPause() {
            if (window.autoPlay) {
                if (application) application.setAutoPlay()
            };
            this.pause = !this.pause;
            ogario.pause = this.pause;
            if (this.pause) {
                ogario.resetTargetPosition();
                $('#pause-hud').show();
            } else {
                $('#pause-hud').hide();
            }
        },
        multiboxswap() {
            this.multiboxchange();
        },
        /* Starts multibox: one unit (a playing connection) beside the main player, controlled from
         * its first spawn on. The in-game spectator ends (a mode change, LM._lmSpecSetMode: its
         * camera cannot sit beside a playing one, and its switch goes off with its socket); Full Map
         * tiles stay open as they are (same sockets, same numbers). The focus goes to the unit addBox
         * returned: its number is whatever spects held before (16 or more while Full Map runs), it was always 1
         * only because every spectator socket was closed first (LM.flushSpecsData, which is the
         * server change / lost connection shutdown, not this). No unit (addBox missing or the
         * connection could not be made): nothing changes, the main session goes on. */
        _lmMbStart() {
            var add = typeof window.addBox === "function" ? window.addBox : (typeof addBox === "function" ? addBox : null), unit = null;
            /* P2 without a profile of its own: the user chooses it first (_lmMbAskFirst) */
            if (add && this._lmMbAskFirst()) return null;
            try {
                unit = add ? add() : null;
            } catch (e) {
                console.error('[MULTIBOX] The multibox unit could not be opened:', e);
            }
            if (!unit || !unit.number) return null;
            /* MB-R29: the in-game spectator ends only once the unit is there; closed before addBox, a
             * start that opened nothing (capacity reached, a socket that failed) had already ended it */
            if (window.lmSpecMode === 'ingame' || window.ingameSpectator) LM._lmSpecSetMode('off');
            /* the focus goes to it at its first spawn (Spect.beforecalculation), once it has a place
             * on this map (orientation verified; Spect._lmSpawnHold waits 3 s at most, and a hold
             * that runs out leaves the focus waiting for the place, _lmFocusWait): given here the
             * camera sat on its mirrored place, or on the main player that was no longer steered.
             * Until then the main player stays controlled. */
            if (!legendmod.play) {
                play();
            }
            return unit;
        },
        /* Multibox players, one implementation for the switch keys, the roster and scripts:
         *   mbEnable()            multibox on with exactly one unit (P2), as the switch key starts
         *                         it; once on, it opens nothing more
         *   mbDisable()           the units (P2..P6) close and the focus is back on P1; Full Map and
         *                         the in-game spectator stay (LM._lmMbStop)
         *   mbAddPlayer()         one more unit in the lowest free slot, up to Settings "Maximum
         *                         Multibox players" (lmMbCapacity, six at most); with multibox off it is mbEnable.
         *                         It is controlled once chosen, its spawn does not take the focus
         *   mbRemovePlayer(slot)  that unit closes; the others keep their slots and the slot is
         *                         free for the next Add (with a new slotEpoch)
         *   mbSelectPlayer(slot)  the focus to that player; a dead one spawns again
         *   mbSelectAdjacent(dir) the next (1) or previous (-1) player in slot order (the switch keys)
         * Nothing here opens a connection unless asked: enable and Add Player only. */
        mbEnable() {
            var u = lmMbUnits();
            if (u.length) return u[0];
            return this._lmMbStart();
        },
        mbDisable() {
            this._lmMbMobileRoster = false;
            return LM._lmMbStop();
        },
        mbAddPlayer() {
            if (!lmMbUnits().length) return this.mbEnable();
            if (lmMbPlayers.count() >= lmMbCapacity()) return null;
            var add = typeof window.addBox === "function" ? window.addBox : null, unit = null;
            /* the next slot without a profile of its own: the user chooses it first (_lmMbAskFirst) */
            if (add && this._lmMbAskFirst()) return null;
            try {
                unit = add ? add() : null;
            } catch (e) {
                console.error('[MULTIBOX] The multibox unit could not be opened:', e);
            }
            /* an extra player (P3 on, or a slot added again while multibox runs) does not take the
             * focus at its first spawn: the player you control keeps it until you choose the new
             * one (Spect.beforecalculation, _lmFocusClaimed). P2 of mbEnable / the switch key does. */
            if (unit) unit._lmFocusClaimed = true;
            return unit || null;
        },
        /* Owner (MB-UI): the slot Add Player opens next (the lowest free one, as lmMbPlayers.reserve
         * takes it) keeps the profile it has (saved, lmMbProfileSlots: P3 removed and added again
         * plays its own again); without one the user chooses it first (application._lmMbAsk, the
         * profile list) and it opens then: true, nothing opened now. A higher maximum, a free
         * profile or another player's never chooses for the user. Opened as before (false): a slot
         * with a profile, the default look chosen for it (_lmMbPlain), no slot free, no profile
         * list to choose from (or no page to ask on), or no unit allowed on this server
         * (Spect._lmNoUnitServer: addBox refuses it with its toast, no profile question first). */
        _lmMbAskFirst() {
            if (typeof Spect !== 'undefined' && typeof Spect._lmNoUnitServer === 'function' && Spect._lmNoUnitServer()) return false;
            var reg = lmMbPlayers, sl;
            for (sl = 2; sl <= LM_MB_MAX_PLAYERS && (reg.slots[sl] || reg.reserved[sl]); sl++);
            if (sl > LM_MB_MAX_PLAYERS || typeof this._lmMbAsk !== 'function' || typeof profiles === 'undefined' || !profiles || !profiles.length) return false;
            if (this._lmMbPlain === sl) {
                this._lmMbPlain = 0;
                return false;
            }
            if (lmMbProfileIdx(/** @type {LmMbUnit} a stand-in: only its slotId is read (lmMbSlotOf) */ (({ slotId: sl }) as LmMbUnit)) >= 0) return false;
            if (reg.count() >= lmMbCapacity()) return false;
            if (this._lmMbAskSlot === sl && this._lmMbAskToast) return true;
            this._lmMbAsk(sl);
            return true;
        },
        mbRemovePlayer(slot) {
            var sp = lmMbPlayers.get(+slot);
            if (!sp || sp === window.legendmod) return false;
            /* not the main player (checked): a unit */
            return lmMbRemoveUnit(/** @type {LmMbUnit} */ ((sp) as LmMbUnit), 'removed');
        },
        /* the roster chip: the user's choice through the one selection operation (lmMbPlayers.selectPlayer) */
        mbSelectPlayer(slot) {
            return lmMbPlayers.selectPlayer(+slot || 1, 'roster');
        },
        /* Switch keys advance only to another living player; with no alternative living target
         * they leave the current focus (or death/roster UI) untouched without sending a respawn. */
        mbSelectAdjacent(dir) {
            dir = dir < 0 ? -1 : 1;
            var units = lmMbUnits(), n = 1 + units.length, cur = 0, i, k, pend = lmMbPendingUnit();
            var at = pend ? +pend.number : +/** @type {number} */ ((window.multiboxPlayerEnabled) as number) || 0;
            if (n < 2) return false;
            if (at) {
                for (i = 0; i < units.length; i++) {
                    if (+units[i].number === at) { cur = i + 1; break; }
                }
            }
            var next = -1;
            for (k = 1; k < n; k++) {
                i = (cur + dir * k + n * k) % n;
                if (lmMbAlive(i ? units[i - 1] : window.legendmod)) { next = i; break; }
            }
            if (next < 0) return false;
            lmMbPlayers.selectPlayer(next ? units[next - 1] : null, 'switch');
            return true;
        },
        /* The user's choice of lmMbPlayers.selectPlayer (its 'roster' / 'switch' / 'api' branch: call
         * that, not this): the focus to a unit (sp) or to the main player (null); the one chosen spawns when dead.
         * A unit's profile skin is only loaded by its link (its own cells carry it): stored under
         * the profile's nick it replaced the main player's skin when both have that nick. Nothing
         * is written under a nick here, so the main player's skin is not registered again on a
         * switch back (its spawn registers it). The choice wins over the next spawn of the other
         * units (Spect.beforecalculation): the first spawn of one not spawned yet (_lmFocusClaimed;
         * that spawn waits up to 3 s for its place on the map, Spect._lmSpawnHold, and took the
         * focus back from the player chosen meanwhile), the spawn of one chosen before
         * (_lmFocusOnSpawn: P1 -> dead P2 -> P1 gave the focus to P2 at its spawn), and a spawn
         * that went on unverified and waits for its place on the map to take the focus
         * (_lmFocusWait).
         * A unit is controlled at once when it can be steered (lmMbCanSteer), or when it already
         * is the one in focus. Else the choice waits (lmMbPendingUnit, the roster marks it) while
         * the player in focus can be steered, or whenever the unit lives (it cannot be placed or
         * steered yet): the player in control keeps the mouse, keys and camera, and the unit takes
         * them once, when it can (Spect.beforecalculation): a dead one spawns again
         * (respawn: _lmFocusOnSpawn), a spawn being held at its end (_lmFocusOnSpawn), a living
         * one with its orientation not verified once it is (_lmFocusWait 1). No timer ever takes
         * a guessed orientation for a verified one. Nothing of ours to keep the control (the main
         * player dead too): a dead unit chosen is controlled at once and spawns again, as before.
         * A newer choice ends the earlier one; the end of that unit's life or socket ends it too
         * (Spect.terminate, onclose), and a unit removed or replaced in its slot is another
         * object that never had it. false: sp is no unit of ours (removed, a spectator). */
        _lmMbFocus(sp) {
            var focusCtx = typeof lmMbPlayers !== 'undefined' && lmMbPlayers && lmMbPlayers._lmFocusCtx ? lmMbPlayers._lmFocusCtx : null;
            if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers) lmMbPlayers._lmFocusCtx = null;
            if (sp && !lmMbUnitValid(sp)) return false;
            var selectOnly = !!(focusCtx && focusCtx.origin === 'select-only');
            var /** @type {LmRespawnOrigin | null} */ selOrigin: LmRespawnOrigin | null = focusCtx && focusCtx.origin === 'selection' ? 'selection' : null;
            var selSeq = focusCtx ? focusCtx.selectionSeq : 0;
            var others = lmMbUnits(), f = +/** @type {number} */ ((window.multiboxPlayerEnabled) as number) || 0;
            if (sp) sp._lmFocusWait = 0;
            for (var i = 0; i < others.length; i++) {
                if (others[i] === sp) continue;
                others[i]._lmFocusOnSpawn = false;
                others[i]._lmFocusWait = 0;
                if (typeof others[i]._lmCancelSelectionResp === 'function') others[i]._lmCancelSelectionResp();
                /* the dead unit in focus keeps the grace of its own respawn (Spect.beforecalculation) */
                if (+others[i].number !== f) others[i]._lmWantFocusAt = 0;
                if (!others[i]._lmSpawnedOnce) others[i]._lmFocusClaimed = true;
            }
            if (sp) {
                sp._lmFocusClaimed = false;
                if (typeof this._lmQuickCancel === 'function') this._lmQuickCancel('focus-switch');
            }
            /* the focus leaves the dead unit in focus: the grace of its respawn goes with it */
            var pf = f ? getActiveSpect(f) : null;
            if (!sp) {
                if (pf) pf._lmWantFocusAt = 0;
                /* the choice's focus write (automatic 'chosen': lmSetMbUnit; selectWhy stays the user's) */
                lmMbPlayers.selectPlayer(null, 'chosen');
                if (selectOnly) return true;
                /* a listener of the swap that chose another player meanwhile keeps its choice */
                if (!legendmod.play && !window.multiboxPlayerEnabled) {
                    play();
                }
                return true;
            }
            var prof = profiles[lmMbProfileIdx(sp)];
            if (prof && prof.skinURL && typeof lmPreloadUnitSkin === 'function') lmPreloadUnitSkin(prof.skinURL);
            var cur = lmMbFocused();
            /* everything is set before the swap event (lmSetMbUnit last) */
            if (cur !== sp && !lmMbCanSteer(sp) && (sp.active === true || lmMbCanSteer(cur))) {
                if (selectOnly && !sp.active) {
                    lmMbPlayers.selectPlayer(sp, 'chosen');
                    return true;
                }
                sp._lmWantFocusAt = Date.now();
                if (sp.active !== true || sp.openSecond === false) sp._lmFocusOnSpawn = true;
                else sp._lmFocusWait = 1;
                if (sp.active !== true) {
                    if (selOrigin) sp._lmPendingSelAuth = { origin: selOrigin, selectionSeq: selSeq, slotEpoch: sp.slotEpoch, connectionGeneration: sp.connectionGeneration, life: +sp._lmLife || 0 };
                    sp.respawn();
                }
                return true;
            }
            if (pf && pf !== sp) pf._lmWantFocusAt = 0;
            if (!sp.active && !selectOnly) {
                if (selOrigin) sp._lmPendingSelAuth = { origin: selOrigin, selectionSeq: selSeq, slotEpoch: sp.slotEpoch, connectionGeneration: sp.connectionGeneration, life: +sp._lmLife || 0 };
                sp.respawn();
            }
            lmMbPlayers.selectPlayer(sp, 'chosen');
            return true;
        },
        /* the switch keys: no unit yet (Full Map tiles do not count) starts multibox, else the
         * next / previous living player (mbSelectAdjacent). The menu goes on switch; a no-op
         * leaves focus and the death/roster menu intact. */
        multiboxchange() {
            if (!lmMbUnits().length) {
                this.hideMenu();
                this._lmMbStart();
                return true;
            }
            var dead = !lmMbLiving();
            if (!this.mbSelectAdjacent(1)) return false;
            var t = window.multiboxPlayerEnabled ? lmMbFocused() : null;
            if (dead && t && !lmMbAlive(t)) window._lmMbDeathMenuAt = Date.now();
            else this.hideMenu();
            return true;
        },
        multiboxback() {
            if (!lmMbUnits().length) {
                this.hideMenu();
                this._lmMbStart();
                return true;
            }
            var dead = !lmMbLiving();
            if (!this.mbSelectAdjacent(-1)) return false;
            var t = window.multiboxPlayerEnabled ? lmMbFocused() : null;
            if (dead && t && !lmMbAlive(t)) window._lmMbDeathMenuAt = Date.now();
            else this.hideMenu();
            return true;
        },
        /* The multibox roster (its own box under the stats HUD, _lmMbRosterBox), only while multibox is on: one chip per open player
         * in slot order (its colour, a dot for alive / dead / connecting / offline, its mass; the
         * player you control outlined), '+' (Add Player) until Settings "Maximum Multibox players" is reached
         * and 'x' on P3 on (Remove Player); P2 gets its 'x' once it is the only other player left,
         * and that one is multibox off (mbDisable: the other players close, Full Map stays, P1 is
         * controlled). A click (a tap on the phone) controls that player; nothing of it reaches the
         * game below. */
        _lmMbRosterHtml() {
            this._lmMbRosterBind();
            var units = lmMbUnits(_lmMbList), cur = window.multiboxPlayerEnabled ? lmMultiboxControlledPlayer() : 1, h = '<div class="lm-mb-roster">', i, p, slot, st, mass;
            /* the player chosen that waits to take the control (application._lmMbFocus): marked apart
             * from the one controlled */
            var pend = lmMbPendingUnit(), pendSlot = pend ? lmMbSlotOf(pend) : 0;
            for (i = -1; i < units.length; i++) {
                p = i < 0 ? legendmod : units[i];
                slot = lmMbSlotOf(p);
                /* a unit's offline (grey dot) is its written lifecycle state, FAILED / REMOVED
                 * (lmMbPlayers.unitTo), no longer its flags (ingamespect.js 36 keeps both equal) */
                st = lmMbStatus(p, true);
                mass = st === 'alive' ? Math.round(+p.playerMass || 0) : 0;
                var col = lmMbSlotColor(slot) || '#fff', tip = 'P' + slot + ': ' + lmT(st === 'alive' ? 'game1.hud.mbAlive' : st === 'dead' ? 'game1.hud.mbDead' : st === 'connecting' ? 'game1.hud.mbConnecting' : 'game1.hud.mbOffline');
                h += '<span class="lm-mb-chip lm-mb-' + st + (slot === cur ? ' lm-mb-sel' : slot === pendSlot ? ' lm-mb-pend' : '') + '" data-lm-mb-slot="' + slot + '" role="button" title="' + _lmG1e(tip) + '" aria-label="' + _lmG1e(tip) +
                    '" style="border-color:' + col + '"><i class="lm-mb-dot"></i><b style="color:' + col + '">P' + slot + '</b>' + (mass ? ' ' + mass : '') +
                    (p.slotId >= 3 ? '<span class="lm-mb-x" data-lm-mb-rm="' + slot + '" role="button" title="' + _lmG1e(lmT('game1.hud.mbRemove')) + '">×</span>' :
                        i >= 0 && units.length === 1 ? '<span class="lm-mb-x" data-lm-mb-off="1" role="button" title="' + _lmG1e(lmT('game1.hud.mbOff')) + '">×</span>' : '') + '</span>';
            }
            if (lmMbPlayers.count() < lmMbCapacity()) h += '<span class="lm-mb-chip lm-mb-add" data-lm-mb-add="1" role="button" title="' + _lmG1e(lmT('game1.hud.mbAdd')) + '">+</span>';
            return h + '</div>';
        },
        /** @param {Element | null} target @returns {{ kind: 'select' | 'remove' | 'off' | 'add', slot: number, node: Element } | null} */
        _lmMbRosterAction(target: Element | null): { kind: 'select' | 'remove' | 'off' | 'add', slot: number, node: Element } | null {
            var box = this._lmMbRosterEl;
            if (!box || !target || !target.closest || !box.contains(target)) return null;
            var chip = target.closest('.lm-mb-chip');
            if (!chip || !box.contains(chip)) return null;
            var off = target.closest('[data-lm-mb-off]');
            if (off && !box.contains(off)) off = null;
            var rm = target.closest('[data-lm-mb-rm]');
            if (rm && !box.contains(rm)) rm = null;
            var kind = /** @type {'select' | 'remove' | 'off' | 'add'} */ ((off ? 'off' : rm ? 'remove' : chip.hasAttribute('data-lm-mb-add') ? 'add' : 'select') as 'select' | 'remove' | 'off' | 'add');
            var slot = kind === 'add' ? 0 : Number((rm || chip).getAttribute(rm ? 'data-lm-mb-rm' : 'data-lm-mb-slot'));
            if (kind !== 'add' && (!Number.isInteger(slot) || slot < 1 || slot > 6)) return null;
            if (kind === 'remove' && slot < 3) return null;
            if (kind === 'off' && (slot < 2 || lmMbUnits(_lmMbList).length !== 1)) return null;
            return { kind: kind, slot: slot, node: /** @type {Element} */ ((off || rm || chip) as Element) };
        },
        /** @param {LmMbRosterTap | null | undefined} k @returns {boolean} */
        _lmMbRosterTapValid(k: LmMbRosterTap | null | undefined): boolean {
            if (!k || (typeof document !== 'undefined' && document.hidden) || !this._lmMbRosterEl ||
                this._lmMbRosterEl.style.display === 'none' ||
                (this._lmMbRosterEl.getClientRects && !this._lmMbRosterEl.getClientRects().length) ||
                !this._lmMbRosterEl.contains(k.node)) return false;
            var lm = /** @type {LmConnection | undefined} */ ((typeof legendmod !== 'undefined' ? legendmod : window.legendmod) as LmConnection | undefined);
            var reg = typeof lmMbPlayers !== 'undefined' ? lmMbPlayers : window.lmMbPlayers;
            if (!lm || !reg || lm !== k.main || +(lm._connectSeq || 0) !== k.session) return false;
            if (k.kind === 'add') return reg.revision === k.revision && reg.count() === k.count && reg.count() < lmMbCapacity();
            if (k.kind === 'off' && (reg.revision !== k.revision || reg.count() !== 2 || k.count !== 2 || k.slot < 2)) return false;
            var p = /** @type {LmConnection | LmMbUnit | null} */ ((k.slot ? reg.get(k.slot) : null) as LmConnection | LmMbUnit | null);
            if (!p || p !== k.p) return false;
            var epoch = k.slot === 1 ? 0 : (+/** @type {LmMbUnit} */ ((p) as LmMbUnit).slotEpoch || 0);
            var gen = k.slot === 1 ? +(lm._connectSeq || 0) : (+/** @type {LmMbUnit} */ ((p) as LmMbUnit).connectionGeneration || 0);
            if (epoch !== k.epoch || gen !== k.gen) return false;
            if (k.kind === 'select' && lmMbStatus(p, true) === 'offline') return false;
            return true;
        },
        _lmMbRosterTapCancel() {
            this._lmMbRosterTap = null;
            var off = /** @type {{ _lmMbRosterBlurOff?: (() => void) | null }} */ ((/** @type {unknown} */ (((this)) as unknown)) as { _lmMbRosterBlurOff?: (() => void) | null })._lmMbRosterBlurOff;
            if (typeof off === 'function') {
                /** @type {{ _lmMbRosterBlurOff?: (() => void) | null }} */ ((/** @type {unknown} */ (((this)) as unknown)) as { _lmMbRosterBlurOff?: (() => void) | null })._lmMbRosterBlurOff = null;
                off();
            }
        },
        /** @param {LmMbRosterTap} k @returns {boolean} */
        _lmMbRosterTapCommit(k: LmMbRosterTap): boolean {
            if (!this._lmMbRosterTapValid(k)) return false;
            if (k.kind === 'off') this.mbDisable();
            else if (k.kind === 'remove') this.mbRemovePlayer(k.slot);
            else if (k.kind === 'add') this.mbAddPlayer();
            else this.mbSelectPlayer(k.slot);
            this._statsHUDLastHTML = this._lmMbRosterLast = null;
            return true;
        },
        /* once: the roster's style (the HUD's font and scale, the theme's text colour) and one
         * listener for every chip (the HUD is written again every 250 ms) */
        _lmMbRosterBind() {
            if (this._lmMbRosterOn || typeof document === 'undefined' || !document.addEventListener) return;
            this._lmMbRosterOn = true;
            var css = document.createElement('style');
            css.id = 'lm-mb-roster-css';
            css.textContent = '.lm-mb-roster{margin-top:2px;white-space:nowrap}' +
                '.lm-mb-chip{display:inline-block;white-space:nowrap;pointer-events:auto;cursor:pointer;border:1px solid;border-radius:8px;padding:0 6px;margin:0 4px 0 0;line-height:1.6;font-size:90%;touch-action:manipulation;user-select:none}' +
                '.lm-mb-chip.lm-mb-sel{box-shadow:0 0 0 2px currentColor inset;font-weight:bold}' +
                '.lm-mb-chip.lm-mb-pend{outline:2px dashed;outline-offset:-2px}' +
                '.lm-mb-dot{display:inline-block;width:6px;height:6px;border-radius:50%;margin-right:4px;vertical-align:middle;background:#4f4}' +
                '.lm-mb-dead .lm-mb-dot{background:#f44}.lm-mb-connecting .lm-mb-dot{background:#ff0}.lm-mb-offline .lm-mb-dot{background:#888}' +
                '.lm-mb-dead,.lm-mb-offline{opacity:.6}.lm-mb-connecting{border-style:dashed}' +
                '.lm-mb-x{margin-left:6px;opacity:.8}.lm-mb-x:hover{opacity:1}.lm-mb-add{border-style:dashed;font-weight:bold}' +
                /* MB3: its own box (_lmMbRosterBox) with a handle to move it (_lmMbRosterDrag) */
                '#lm-mb-roster{white-space:nowrap}#lm-mb-roster .lm-mb-roster{margin-top:0}.lm-mb-chips{display:inline-block;vertical-align:middle}' +
                /* GP-13: as wide as its one row, at most the screen: six chips that do not fit wrap
                 * (chip by chip, the handle first) instead of reaching past the edge; the handle and the
                 * chips in one line of text, so a row is never broken early by where the box stands */
                '#lm-mb-roster{width:max-content;max-width:100vw;box-sizing:border-box}#lm-mb-roster .lm-mb-chips,#lm-mb-roster .lm-mb-roster{display:inline;white-space:normal}' +
                '.lm-mb-grip{display:inline-block;vertical-align:middle;pointer-events:auto;cursor:move;touch-action:none;user-select:none;padding:0 6px 0 0;line-height:1.6;opacity:.7}.lm-mb-grip:hover{opacity:1}';
            (document.head || document.documentElement).appendChild(css);
            /* the target: an element, or the document / window (no closest) */
            var app = this, chip = /** @param {Event} e */ function (e: Event) { var t = /** @type {Element | null} */ ((e.target) as Element | null); return t && t.closest ? t.closest('.lm-mb-chip') : null; };
            var grip = /** @param {Event} e */ function (e: Event) { var t = /** @type {Element | null} */ ((e.target) as Element | null); return t && t.closest ? t.closest('.lm-mb-grip') : null; };
            var rosterTouchMode = function () { return !!window.LM_IS_MOBILE && !!(typeof lmMbPlayers !== 'undefined' ? lmMbPlayers : window.lmMbPlayers); };
            /** @param {TouchList} list @param {number} id @returns {Touch | null} */
            var rosterFinger = function (list: TouchList, id: number): Touch | null {
                for (var fi = 0; fi < list.length; fi++) if (list[fi].identifier === id) return list[fi];
                return null;
            };
            /** @param {Event} e */
            var rosterConsume = function (e: Event) {
                if (e.cancelable) e.preventDefault();
                e.stopPropagation();
            };
            /** @param {TouchEvent} e */
            var rosterDown = function (e: TouchEvent) {
                if (!rosterTouchMode()) return;
                var a = app._lmMbRosterAction(/** @type {Element | null} */ ((e.target) as Element | null));
                if (!a) return;
                rosterConsume(e);
                if (app._lmMbRosterTap || e.changedTouches.length !== 1) return;
                var lm = /** @type {LmConnection | undefined} */ ((typeof legendmod !== 'undefined' ? legendmod : window.legendmod) as LmConnection | undefined);
                var reg = typeof lmMbPlayers !== 'undefined' ? lmMbPlayers : window.lmMbPlayers;
                if (!lm || !reg) return;
                var t = e.changedTouches[0];
                var p = /** @type {LmConnection | LmMbUnit | null} */ ((a.slot ? reg.get(a.slot) : null) as LmConnection | LmMbUnit | null);
                /** @type {LmMbRosterTap} */
                var k: LmMbRosterTap = {
                    id: t.identifier,
                    x: t.clientX,
                    y: t.clientY,
                    kind: a.kind,
                    slot: a.slot,
                    node: a.node,
                    main: lm,
                    session: +(lm._connectSeq || 0),
                    p: p,
                    epoch: p && a.slot > 1 ? (+/** @type {LmMbUnit} */ ((p) as LmMbUnit).slotEpoch || 0) : 0,
                    gen: a.slot === 1 ? +(lm._connectSeq || 0) : p ? (+/** @type {LmMbUnit} */ ((p) as LmMbUnit).connectionGeneration || 0) : 0,
                    revision: reg.revision,
                    count: reg.count()
                };
                if (app._lmMbRosterTapValid(k)) {
                    app._lmMbRosterTap = k;
                    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' &&
                        typeof window.removeEventListener === 'function') {
                        var onWinBlur = function () { if (typeof app._lmMbRosterTapCancel === 'function') app._lmMbRosterTapCancel(); };
                        window.addEventListener('blur', onWinBlur);
                        /** @type {{ _lmMbRosterBlurOff?: (() => void) | null }} */ ((/** @type {unknown} */ (((app)) as unknown)) as { _lmMbRosterBlurOff?: (() => void) | null })._lmMbRosterBlurOff = function () {
                            window.removeEventListener('blur', onWinBlur);
                        };
                    }
                }
            };
            /** @param {TouchEvent} e */
            var rosterMove = function (e: TouchEvent) {
                var k = app._lmMbRosterTap, t = k ? rosterFinger(e.changedTouches, k.id) : null;
                if (!k || !t) return;
                rosterConsume(e);
                var dx = t.clientX - k.x, dy = t.clientY - k.y;
                if (dx * dx + dy * dy > 100) app._lmMbRosterTapCancel();
            };
            /** @param {TouchEvent} e */
            var rosterUp = function (e: TouchEvent) {
                var k = app._lmMbRosterTap, t = k ? rosterFinger(e.changedTouches, k.id) : null;
                if (!k || !t) return;
                rosterConsume(e);
                app._lmMbRosterTapCancel();
                var dx = t.clientX - k.x, dy = t.clientY - k.y;
                if (dx * dx + dy * dy > 100 || !app._lmMbRosterTapValid(k)) return;
                var pt = typeof document.elementFromPoint === 'function' ? document.elementFromPoint(t.clientX, t.clientY) : /** @type {Element | null} */ ((e.target) as Element | null);
                var a = app._lmMbRosterAction(pt);
                if (!a || a.node !== k.node || a.kind !== k.kind || a.slot !== k.slot) return;
                app._lmMbRosterTapCommit(k);
            };
            /** @param {TouchEvent} e */
            var rosterCancel = function (e: TouchEvent) {
                var k = app._lmMbRosterTap;
                if (k && rosterFinger(e.changedTouches, k.id)) app._lmMbRosterTapCancel();
            };
            /* the game below never sees the press (no split, no feed, no aim); a press on the handle
             * starts moving the box */
            ['mousedown', 'pointerdown'].forEach(function (type) {
                document.addEventListener(type, function (e) {
                    if (chip(e)) e.stopPropagation();
                    else if (grip(e)) {
                        e.stopPropagation();
                        if (type === 'pointerdown') app._lmMbRosterDrag(/** @type {PointerEvent} */ ((e) as PointerEvent));
                    }
                }, { capture: true, passive: true });
            });
            document.addEventListener('touchstart', function (e) {
                if (chip(e)) {
                    if (rosterTouchMode()) rosterDown(/** @type {TouchEvent} */ ((e) as TouchEvent));
                    else e.stopPropagation();
                } else if (grip(e)) e.stopPropagation();
            }, { capture: true, passive: false });
            document.addEventListener('touchmove', /** @type {EventListener} */ ((rosterMove) as EventListener), { capture: true, passive: false });
            document.addEventListener('touchend', /** @type {EventListener} */ ((rosterUp) as EventListener), { capture: true, passive: false });
            document.addEventListener('touchcancel', /** @type {EventListener} */ ((rosterCancel) as EventListener), { capture: true, passive: true });
            document.addEventListener('visibilitychange', function () {
                if (document.hidden && typeof app._lmMbRosterTapCancel === 'function') app._lmMbRosterTapCancel();
            }, true);
            document.addEventListener('click', function (e) {
                var c = chip(e);
                if (!c) {
                    if (grip(e)) e.stopPropagation();
                    return;
                }
                e.stopPropagation();
                if (rosterTouchMode() && e.detail !== 0 && typeof window.lmIsEmulatedMouse === 'function' && window.lmIsEmulatedMouse(e)) {
                    if (e.cancelable) e.preventDefault();
                    return;
                }
                /* on a chip (c): an element */
                var rm = /** @type {Element} */ ((e.target) as Element).closest('[data-lm-mb-rm]');
                if (/** @type {Element} */ ((e.target) as Element).closest('[data-lm-mb-off]')) app.mbDisable();
                /* the attributes the chips are made with (_lmMbRosterHtml) */
                else if (rm) app.mbRemovePlayer(+/** @type {string} */ ((rm.getAttribute('data-lm-mb-rm')) as string));
                else if (c.hasAttribute('data-lm-mb-add')) app.mbAddPlayer();
                else app.mbSelectPlayer(+/** @type {string} */ ((c.getAttribute('data-lm-mb-slot')) as string));
                app._statsHUDLastHTML = app._lmMbRosterLast = null;
            }, true);
        },
        /* MB3: the roster is a box of its own (#lm-mb-roster), no longer the end of the stats line,
         * so it can be moved (owner: "the thing showing multibox players should be draggable"): in
         * #overlays-hud with the stats line's classes (the HUD font and scale, the theme's colours),
         * a handle (_lmMbRosterDrag) and the chips. The HUD editor knows it as "Multibox players"
         * (hudeditor.js mbRoster). Made on first use; null without a page. */
        _lmMbRosterBox() {
            if (this._lmMbRosterEl) return this._lmMbRosterEl;
            if (typeof document === 'undefined' || !document.getElementById || !document.createElement) return null;
            var host = document.getElementById('overlays-hud') || document.body;
            if (!host) return null;
            var el = document.createElement('div');
            el.id = 'lm-mb-roster';
            el.className = 'hud stats-hud-color';
            el.innerHTML = '<span class="lm-mb-grip" role="button">⠿</span><div class="lm-mb-chips"></div>';
            host.appendChild(el);
            return (this._lmMbRosterEl = el);
        },
        /* The roster box with displayStats (every 250 ms): h its chips (_lmMbRosterHtml), '' hides
         * it. Shown only while the stats line is (hidden on a phone until its stats are tapped, as
         * when it was part of the line); the chips are written only when they changed. It sits
         * under the stats line (above it when there is no room below), on the screen, unless a HUD
         * layout or its handle placed it. */
        _lmMbRosterPaint(h) {
            var el = h ? this._lmMbRosterBox() : this._lmMbRosterEl, st = this.statsHUD;
            var mobileOn = !!(this._lmMbMobileRoster && h);
            if (!el) return;
            if (!h || (!mobileOn && (!st || !st.getClientRects || !st.getClientRects().length))) {
                /* GP-13: a drag of the box ends with it (put back, nothing saved) */
                if (this._lmMbRosterHeld && this._lmMbRosterHeld.end) this._lmMbRosterHeld.end(false);
                if (typeof this._lmMbRosterTapCancel === 'function') this._lmMbRosterTapCancel();
                if (el.style.display !== 'none') el.style.display = 'none';
                return;
            }
            if (this._lmMbRosterTap) {
                if (typeof this._lmMbRosterTapValid === 'function' && this._lmMbRosterTapValid(this._lmMbRosterTap)) return;
                if (typeof this._lmMbRosterTapCancel === 'function') this._lmMbRosterTapCancel();
            }
            if (this._lmMbRosterLast !== h) {
                /* the box's handle and chips (_lmMbRosterBox) */
                /** @type {HTMLElement} */ ((el.lastChild) as HTMLElement).innerHTML = h;
                /** @type {HTMLElement} */ ((el.firstChild) as HTMLElement).title = lmT('game1.hud.mbMove');
                this._lmMbRosterLast = h;
            }
            if (el.style.display !== 'block') el.style.display = 'block';
            var ed = window.LMHudEditor;
            if (this._lmMbRosterHeld) return;
            var vw = window.innerWidth || 0, vh = window.innerHeight || 0, w = el.offsetWidth || 0, eh = el.offsetHeight || 0;
            /* GP-13 (MB-UI-02): a placed box stays on the screen when its size changes (a player added or
             * removed, more mass digits, the HUD scale) or the screen does (resize, rotation). A HUD
             * layout's place: the editor clamps it (also on resize / rotation), at once on a size change
             * instead of on its next 1 s check. The handle's own place (_lmMbRosterAt, no layout took
             * it): clamped here, the saved place kept for when there is room again */
            if (ed && typeof ed.owns === 'function' && ed.owns('mbRoster')) {
                var size = w + 'x' + eh;
                if (this._lmMbRosterSize !== size) {
                    this._lmMbRosterSize = size;
                    if (typeof ed.refresh === 'function') ed.refresh();
                }
                return;
            }
            this._lmMbRosterSize = null;
            var at = this._lmMbRosterAt;
            if (at) {
                var b = el.getBoundingClientRect();
                var al = Math.round(Math.max(0, Math.min(at.left, vw - b.width))) + 'px', at2 = Math.round(Math.max(0, Math.min(at.top, vh - b.height))) + 'px';
                if (el.style.getPropertyValue('left') !== al) el.style.setProperty('left', al, 'important');
                if (el.style.getPropertyValue('top') !== at2) el.style.setProperty('top', at2, 'important');
                return;
            }
            var r = !mobileOn || (st && st.getClientRects && st.getClientRects().length) ? st.getBoundingClientRect() : null;
            /** @type {number | string} the px value, then its CSS text */
            var top: number | string = r ? r.bottom + 2 : 40;
            if (r && top + eh > vh && r.top - eh - 2 >= 0) top = r.top - eh - 2;
            var baseLeft = r ? r.left : 4;
            if (!r) {
                var t5 = document.getElementById('top5-hud');
                if (t5 && t5.getClientRects && t5.getClientRects().length) top = t5.getBoundingClientRect().bottom + 4;
            }
            var left = Math.round(Math.max(0, Math.min(baseLeft, vw - w))) + 'px';
            top = Math.round(Math.max(0, Math.min(top, vh - eh))) + 'px';
            if (el.style.left !== left) el.style.left = left;
            if (el.style.top !== top) el.style.top = top;
        },
        /* The handle moves the roster box: it follows the pointer, kept on the screen, and on release
         * its place goes into the active HUD layout (LMHudEditor.place: the editor's store and
         * stylesheet, a new layout "Custom" when none is active), so the HUD editor shows, moves and
         * resets it like the other boxes and it is there again on the next visit; without the HUD
         * editor it keeps the place for this visit. A box locked in the editor, or the editor open,
         * does not move. Two clicks or taps on the handle without a move (a double click) put it
         * back under the stats line (_lmMbRosterReset).
         * GP-13 (MB-UI-02): the drag is the gesture of the pointer that pressed the handle (its
         * pointerId, captured on the handle where the browser can): only that pointer's moves and
         * release move and end it and are kept from the game (no aim, split or feed); another finger
         * or pointer keeps all its events. Of the mouse / touch copies only that gesture's go to
         * nobody: a touch's are aimed at the handle (a touch keeps the element it started on), a
         * mouse's are the moves while it is held and the one mouseup right after its release (a
         * press ends that wait; before, every release for 400 ms). One end (end): a release saves
         * the place; a cancel, a lost capture, the window's blur, a hidden page or the box hidden
         * (_lmMbRosterPaint) put the box back where it was, save nothing and are no tap. */
        _lmMbRosterDrag(e) {
            var el = this._lmMbRosterEl, ed = window.LMHudEditor, app = this;
            if (!el || this._lmMbRosterHeld || e.button > 0 || typeof window.addEventListener !== 'function') return;
            var en = ed && typeof ed.entry === 'function' ? ed.entry('mbRoster') : null;
            if ((en && en.lock) || (ed && typeof ed.isEditing === 'function' && ed.isEditing())) return;
            if (typeof this._lmMbRosterTapCancel === 'function') this._lmMbRosterTapCancel();
            /* cap: the element pressed, when it can capture the pointer */
            var r = el.getBoundingClientRect(), grip = el.firstChild, cap = e.target && typeof /** @type {Element} */ ((e.target) as Element).setPointerCapture === 'function' ? /** @type {Element} */ ((e.target) as Element) : null;
            /** @type {LmMbRosterHeld} */
            var d: LmMbRosterHeld = this._lmMbRosterHeld = { id: e.pointerId, mouse: e.pointerType !== 'touch', x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height,
                s: en && en.s > 0 ? en.s : 1, left: r.left, top: r.top, moved: false, was: null, end: null };
            /* el: checked above (the closures below do not keep that) */
            /** @param {string} k @param {string} v */
            var put = function (k: string, v: string) { /** @type {HTMLElement} */ ((el) as HTMLElement).style.setProperty(k, v, 'important'); };
            var PLACE = ['left', 'top', 'right', 'bottom', 'margin', 'transform', 'transform-origin'];
            var HOLD = ['pointermove', 'pointerup', 'pointercancel', 'lostpointercapture', 'mousemove', 'mouseup', 'touchmove', 'touchend', 'touchcancel', 'blur', 'visibilitychange'];
            var TAIL = ['pointerdown', 'mousedown', 'mouseup', 'touchend', 'touchcancel'];
            /** @param {string[]} list @param {EventListener} fn @param {boolean} on */
            var listen = function (list: string[], fn: EventListener, on: boolean) {
                for (var i = 0; i < list.length; i++) {
                    if (on) window.addEventListener(list[i], fn, true);
                    else window.removeEventListener(list[i], fn, true);
                }
            };
            /** @param {Event} ev */
            var onGrip = function (ev: Event) { var t = /** @type {Element | null} */ ((ev.target) as Element | null); return !!(grip && t && t.closest && t.closest('.lm-mb-grip') === grip); };
            /* the gesture's own mouse / touch copy (see above) */
            /** @param {Event} ev */
            var copy = function (ev: Event) { return onGrip(ev) || (d.mouse && (ev.type === 'mousemove' || ev.type === 'mouseup')); };
            var tail = 0;
            /** @param {Event} ev */
            var late = function (ev: Event) {
                if (ev.type === 'pointerdown' || ev.type === 'mousedown') {
                    if (d.mouse) quit();
                    return;
                }
                if (!copy(ev)) return;
                ev.stopPropagation();
                if (d.mouse && ev.type === 'mouseup') quit();
            };
            var quit = function () {
                if (!tail) return;
                clearTimeout(tail);
                tail = 0;
                listen(TAIL, late, false);
            };
            /** @param {Event} ev a pointer event once the other types returned */
            var hold = function (ev: Event) {
                var t = ev.type;
                /* the window's own blur (a field's blur reaches this capture listener too) */
                if (t === 'blur') { if (ev.target === window) end(false); return; }
                if (t === 'visibilitychange') { if (typeof document !== 'undefined' && document.hidden) end(false); return; }
                if (t.charAt(0) === 'm' || t.charAt(0) === 't') {
                    if (copy(ev)) ev.stopPropagation();
                    return;
                }
                if (/** @type {PointerEvent} */ ((ev) as PointerEvent).pointerId !== d.id) return;
                ev.stopPropagation();
                if (t === 'pointerup') return end(true);
                if (t !== 'pointermove') return end(false);
                if (!d.moved && Math.abs(/** @type {PointerEvent} */ ((ev) as PointerEvent).clientX - d.x) + Math.abs(/** @type {PointerEvent} */ ((ev) as PointerEvent).clientY - d.y) < 4) return;
                if (!d.moved) {
                    /* over the layout's !important place while it moves (the stylesheet takes over on
                     * release); the inline place before it comes back if the drag is cancelled */
                    d.moved = true;
                    d.was = PLACE.map(function (k) { return [/** @type {HTMLElement} */ ((el) as HTMLElement).style.getPropertyValue(k), /** @type {HTMLElement} */ ((el) as HTMLElement).style.getPropertyPriority(k)]; });
                    put('right', 'auto'); put('bottom', 'auto'); put('margin', '0');
                    put('transform-origin', 'left top'); put('transform', 'scale(' + d.s + ')');
                }
                var vw = window.innerWidth || 0, vh = window.innerHeight || 0;
                d.left = Math.round(Math.max(0, Math.min(/** @type {PointerEvent} */ ((ev) as PointerEvent).clientX - d.dx, vw - d.w)));
                d.top = Math.round(Math.max(0, Math.min(/** @type {PointerEvent} */ ((ev) as PointerEvent).clientY - d.dy, vh - d.h)));
                put('left', d.left + 'px'); put('top', d.top + 'px');
            };
            var end = d.end = function (ok) {
                if (app._lmMbRosterHeld !== d) return;
                app._lmMbRosterHeld = null;
                listen(HOLD, hold, false);
                if (cap && typeof cap.releasePointerCapture === 'function') {
                    try { if (typeof cap.hasPointerCapture !== 'function' || cap.hasPointerCapture(d.id)) cap.releasePointerCapture(d.id); } catch (eR) { }
                }
                if (!ok) {
                    app._lmMbRosterTapAt = 0;
                    if (d.was) {
                        for (var i = 0; i < PLACE.length; i++) {
                            if (d.was[i][0]) /** @type {HTMLElement} */ ((el) as HTMLElement).style.setProperty(PLACE[i], d.was[i][0], d.was[i][1]);
                            else /** @type {HTMLElement} */ ((el) as HTMLElement).style.removeProperty(PLACE[i]);
                        }
                    }
                    return;
                }
                listen(TAIL, late, true);
                tail = setTimeout(quit, 400);
                if (!d.moved) {
                    var now = Date.now();
                    if (now - (app._lmMbRosterTapAt || 0) < 400) { app._lmMbRosterTapAt = 0; app._lmMbRosterReset(); }
                    else app._lmMbRosterTapAt = now;
                    return;
                }
                app._lmMbRosterTapAt = 0;
                var saved = false;
                if (ed && typeof ed.place === 'function' && ed.core && typeof ed.core.entryFromRect === 'function') {
                    try { saved = ed.place('mbRoster', ed.core.entryFromRect({ left: d.left, top: d.top, width: d.w, height: d.h }, { w: window.innerWidth || 0, h: window.innerHeight || 0 }, d.s)) === true; } catch (eP) { saved = false; }
                }
                if (saved) { app._lmMbRosterAt = null; app._lmMbRosterFree(); }
                else app._lmMbRosterAt = { left: d.left, top: d.top };
            };
            listen(HOLD, hold, true);
            if (cap) { try { cap.setPointerCapture(e.pointerId); } catch (eC) { cap = null; } }
        },
        /* the roster box back under the stats line: out of the HUD layout (a hidden flag stays) */
        _lmMbRosterReset() {
            var ed = window.LMHudEditor;
            if (ed && typeof ed.place === 'function') { try { ed.place('mbRoster', null); } catch (e) { } }
            this._lmMbRosterAt = null;
            this._lmMbRosterFree();
            if (legendmod.multiBoxPlayerExists) this._lmMbRosterPaint(this._lmMbRosterHtml());
        },
        /* the inline place the handle gave (the layout or the stats line places it again) */
        _lmMbRosterFree() {
            var el = this._lmMbRosterEl;
            if (el) ['left', 'top', 'right', 'bottom', 'margin', 'transform', 'transform-origin'].forEach(function (k) { /** @type {HTMLElement} */ ((el) as HTMLElement).style.removeProperty(k); });
        },
        multiboxFollowMouse() {
            if (!window.multiboxFollowMouse) {
                window.multiboxFollowMouse = true
            } else {
                window.multiboxFollowMouse = null
            }
        },
        setCenteredLb() {
            if (defaultmapsettings.centeredLb) {
                $('#leaderboard-hud').addClass('hud-text-center');
            } else {
                $('#leaderboard-hud').removeClass('hud-text-center');
            }
        },
        setVanillaSkins() {
            /* cancels every pending frame of the animated skins (a new generation) */
            animateSkinsStop();

            if (defaultmapsettings.vanillaSkins) {
                animateSkincheck();
            } else {
                /* The skins map is kept: customSkinKey leaves out the agar.io skins while the
                 * option is off. Emptying it also dropped the own custom skin (until the next
                 * spawn) and the teammates' ones, and the agar.io skins came back with the next
                 * cell update. */
                window.preSetanimateSkincheck = 6000;
            }
        },
        setAnimatedRainbowColor() {
            /* Called on every connect: act only when the setting changed, or restore()
             * also removed fillText hooks installed later (Edit game names). */
            var want = !!defaultmapsettings.animatedRainbowColor;
            if (want === !!this._lmRainbowApplied) return;
            if (typeof tcm2 === 'undefined' || !tcm2 || !tcm2.f) return; /* retry on the next call */
            this._lmRainbowApplied = want;
            if (typeof tcm2 !== 'undefined' && defaultmapsettings.animatedRainbowColor && tcm2 && tcm2.f && typeof tcm2.f.override === 'function') {
                tcm2.f.override();
            } else if (typeof tcm2 !== 'undefined' && tcm2 && tcm2.f && typeof tcm2.f.restore === 'function') {
                tcm2.f.restore();
            }
        },
        //setNormalLb() {
        //defaultmapsettings.normalLb ? $('#leaderboard-hud h5').html(textLanguage.leaderboard) : $('#leaderboard-hud h5').html('legendmod');
        //},
        setTweenMaxEffect() {
            if (defaultmapsettings.tweenMaxEffect) initTilt()
            else stopTilt();
            //defaultmapsettings.tweenMaxEffect ? initTilt() : console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Restart needed...');
        },
        /* ─── §4.4 Display Methods ─── */
        /* On every server switch (LM.connect, right where integrity is set): the bots button (hidden,
           its panel closed and its flag saved off), the Battle Royale button and HUD (syncQuickPanels). */
        displayPartyBots() {
            this.syncQuickPanels();
        },
        setBlockPopups() {
            if (this.protocolMode) {
                $('#block-warn').hide();
                return;
            }
            if (defaultmapsettings.blockPopups) {
                this.blockPopups();
            } else {
                this.unblockPopups();
            }
        },
        blockPopups() {
            $('#openfl-content, #openfl-overlay').hide();
            $('#openfl-content, #openfl-overlay').addClass('block-popups');
            $('#freeCoins, #gifting, #openShopBtn, #dailyQuests').prop('disabled', true);
            $('#block-warn').show();
        },
        unblockPopups() {
            $('#openfl-overlay.disabler').click();
            $('#openfl-content, #openfl-overlay').hide();
            $('#openfl-content, #openfl-overlay').removeClass('block-popups');
            $('#freeCoins, #gifting, #openShopBtn, #dailyQuests').prop('disabled', false);
            $('#block-warn').hide();
        },
        tempUnblockPopups() {
            if (defaultmapsettings.blockPopups) {
                this.unblockPopups();
            }
        },
        displayLeaderboard(position, data = '') {
            if (!this.leaderboardPositionsHUD) {
                return;
            }
            /* Unchanged leaderboard: skip the two innerHTML rewrites (runs on every packet) */
            /* cache lives on the element, so a rebuilt HUD element always gets its first write */
            if (this.leaderboardPositionsHUD._lmHtml !== position) {
                this.leaderboardPositionsHUD.innerHTML = position;
                this.leaderboardPositionsHUD._lmHtml = position;
            }
            this.displayLeaderboardData(data);
        },
        /* Ghost-data-only refresh: updates only the mass/sector column without
         * touching the name column. Called from opcode 69 (ghost list) so
         * newly resolved identities show immediately. */
        displayLeaderboardData(data) {
            if (!this.leaderboardDataHUD) return;
            if (this.leaderboardDataHUD._lmHtml !== data) {
                this.leaderboardDataHUD.innerHTML = data;
                this.leaderboardDataHUD._lmHtml = data;
            }
        },
        /* ' | m:ss' time alive of a player for the stats line (lmTimeAlive; n: its own-cell count) */
        _lmAliveText(p, n) {
            /* n undefined: lmTimeAlive only reads it */
            var s = Math.floor(lmTimeAlive(p, /** @type {number} */ ((n) as number)) / 1000);
            return ' | \u23F1 ' + Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
        },
        displayStats() {
            if (defaultmapsettings.showStats) {
                var t = '';
                /* a multibox unit's time alive runs from its first own cell to its death or lost
                 * socket (spect.js _lmAdoptOwn / terminate), whether this line is shown or not */
                /* the unit you control, resolved once per refresh (no cache kept between refreshes) */
                var controlledUnit = window.multiboxPlayerEnabled ? getActiveSpect(window.multiboxPlayerEnabled) : null;
                if (controlledUnit) {
                    if (defaultmapsettings.showStatsMass && controlledUnit.playerMass) {
                        //t += textLanguage.mass + ': ' + i.playerMass + ' | '
                        t += Languageletter49 + ': ' + controlledUnit.playerMass + ' | '
                    }
                    if (controlledUnit.playerScore) {
                        //t += textLanguage.score + ': ' + i.playerScore
                        t += Languageletter366 + ': ' + controlledUnit.playerScore
                    }
                    /* the controlled unit's own time alive */
                    if (defaultmapsettings.showStatsAlive && controlledUnit._lmAliveAt && !controlledUnit._lmAliveEnd) {
                        t += this._lmAliveText(controlledUnit);
                    }
                    if (defaultmapsettings.showStatsN16 && controlledUnit.playerSplitCells) {
                        t += ' | ' + controlledUnit.playerSplitCells + '/16'
                    }
                    if (defaultmapsettings.showStatsESTE && controlledUnit.BSTE) {
                        t += ' | ◎◎➛◉: ' + controlledUnit.BSTE //Sonia6
                    }
                    if (defaultmapsettings.showStatsEMTE && controlledUnit.BMTE) {
                        t += ' | ◎➛◉: ' + controlledUnit.BMTE //Sonia6
                    }
                    if (defaultmapsettings.showStatsMTE && controlledUnit.MTE) {
                        t += ' | ◉➛◎: ' + controlledUnit.MTE //Sonia6
                    }
                    if (defaultmapsettings.showStatsSTE && controlledUnit.STE) {
                        t += ' | ◉◉➛◎: ' + controlledUnit.STE //Sonia6
                    }
                    if (defaultmapsettings.showStatsTTE && controlledUnit.TTE) {
                        t += ' | ◉➚◉: ' + controlledUnit.TTE //Sonia6
                    }
                    if (defaultmapsettings.showStatsPTE && controlledUnit.PTE) {
                        t += ' | ➚◎➘: ' + controlledUnit.PTE //Sonia6
                    }
                    if (defaultmapsettings.showStatsFPS) {
                        t += ' | '
                    }
                } else if (ogario.play) {
                    if (defaultmapsettings.showStatsMass && ogario.playerMass) {
                        //t += textLanguage.mass + ': ' + i.playerMass + ' | '
                        t += Languageletter49 + ': ' + ogario.playerMass + ' | '
                    }

                    if (ogario.playerScore) {
                        //t += textLanguage.score + ': ' + i.playerScore
                        t += Languageletter366 + ': ' + ogario.playerScore
                    }
                    /* from the first own cell; nothing before it (spawning, spectating, menu) */
                    if (defaultmapsettings.showStatsAlive && ogario.playerCells && ogario.playerCells.length) {
                        t += this._lmAliveText(ogario);
                    }
                    if (defaultmapsettings.showStatsN16 && ogario.playerSplitCells) {
                        t += ' | ' + ogario.playerSplitCells + '/16'
                    }
                    if (defaultmapsettings.showStatsESTE && ogario.BSTE) {
                        t += ' | ◎◎➛◉: ' + ogario.BSTE //Sonia6
                    }
                    if (defaultmapsettings.showStatsEMTE && ogario.BMTE) {
                        t += ' | ◎➛◉: ' + ogario.BMTE //Sonia6
                    }
                    if (defaultmapsettings.showStatsMTE && ogario.MTE) {
                        t += ' | ◉➛◎: ' + ogario.MTE //Sonia6
                    }
                    if (defaultmapsettings.showStatsSTE && ogario.STE) {
                        t += ' | ◉◉➛◎: ' + ogario.STE //Sonia6
                    }
                    if (defaultmapsettings.showStatsTTE && ogario.TTE) {
                        t += ' | ◉➚◉: ' + ogario.TTE //Sonia6
                    }
                    if (defaultmapsettings.showStatsPTE && ogario.PTE) {
                        t += ' | ➚◎➘: ' + ogario.PTE //Sonia6
                    }
                    if (defaultmapsettings.showStatsFPS) {
                        t += ' | '
                    }
                }
                if (defaultmapsettings.showStatsWorldSize && LM.isLegendWorld && LM.mapTier >= 0) {
                    var tierLabel = '🌎: ' + lmT('game1.hud.tier', LM.mapTier);
                    if (LM.mapEvent && LM.mapEvent.active) {
                        if (LM.mapEvent.phase === 1) tierLabel += ' +++';
                        else if (LM.mapEvent.phase === 2) tierLabel += ' -';
                        else if (LM.mapEvent.phase === 3) tierLabel += ' --';
                        else if (LM.mapEvent.phase === 4) tierLabel += ' ---';
                    }
                    if (t) t += tierLabel + ' | ';
                    else t += tierLabel + ' | ';
                }
                var _sHz = ogario.serverHz || LM.serverHz || 0;
                if (defaultmapsettings.showStatsServerHz && _sHz > 0) {
                    var hzColor = _sHz >= 25 ? '#4f4' : _sHz >= 20 ? '#ff0' : '#f44';
                    t += '⚡ Hz: <span style="color:' + hzColor + '">' + _sHz + '</span> | '; /* i18n-ok: Hz, a unit */
                }
                if (defaultmapsettings.showStatsDecayInfo && LM.isLegendWorld && LM.decayInfo && LM.decayInfo.active) {
                    var di = LM.decayInfo;
                    var atStr = '';

                    /* Server sends:
                     *   di.decayScore  = base decay rate ×100  (e.g. 80 = 0.80%)
                     *   di.multiplier  = effective multiplier ×100  (e.g. 100 = 1.00×,
                     *                    150 = 1.50× when anti has built up)
                     *   di.decayIntervalSecs = interval in seconds (e.g. 4)
                     * Show: "−0.80%/4s" baseline, orange badge if multiplier > 1× */
                    var basePct = (di.decayScore / 100).toFixed(2);
                    var mult = di.multiplier / 100;   // e.g. 1.00, 1.50

                    var _decayInt = di.decayIntervalSecs > 0 ? '/' + di.decayIntervalSecs + 's' : '';
                    if (mult > 1.005) {
                        /* Anti is active — show effective (amplified) decay rate */
                        var effectivePct = (parseFloat(basePct) * mult).toFixed(2);
                        atStr += '<span style="color:#ff4c4c">\u2697 ' + _lmG1e(lmT('game1.hud.anti')) + ' \u2212' + effectivePct + '%' + _decayInt + ' (' + mult.toFixed(2) + '\u00d7)</span>';
                    } else {
                        /* Normal decay — just baseline */
                        atStr += '\u221e \u2212' + basePct + '%' + _decayInt;
                    }

                    if (di.inDangerZone) {
                        atStr += ' | <span style="color:#ff4c4c">\u26a0 ' + _lmG1e(lmT('game1.hud.zone')) + ' ' + di.dangerPhaseSecs + 's</span>';
                    }

                    if (t) t += atStr + ' | ';
                    else t += atStr + ' | ';
                }
                if (defaultmapsettings.showDevConsole && defaultmapsettings.showStatsFPS) {
                    var color = '';
                    if (drawRender.averageRenderTime > 70) color = 'color:red'
                    else if (drawRender.averageRenderTime > 50) color = 'color:yellow'
                    else if (drawRender.averageRenderTime <= 50) color = 'color:green'
                    t += '💻: <span style=' + color + '>' + drawRender.averageRenderTime + '%</span>'
                    if (defaultmapsettings.showStatsFPS) {
                        t += ' | '
                    }
                }
                if (defaultmapsettings.showStatsFPS) {
                    /* FPS: 60 by default; with showStatsFrameTime the frame time in its place: the average
                     * over the frames counted in the last second (countFps), e.g. 16.7 ms; -- until the
                     * first second is counted */
                    if (defaultmapsettings.showStatsFrameTime) t += drawRender.fps > 0 ? (1000 / drawRender.fps).toFixed(1) + ' ms' : '-- ms';
                    else t += 'FPS: ' + drawRender.fps;
                    var activeSpect = typeof spects !== 'undefined' ? controlledUnit : null;
                    var currentPing = (activeSpect && activeSpect.ping != null) ? activeSpect.ping : drawRender.ping;
                    /* no ping while a replay plays: its recorded pongs answer no ping of this page
                     * (they read e.g. 31349 ms); AP-03: ~ when the main ping is approximate (a pong
                     * without an id, matched to the only ping waiting); ? when the main ping is stale:
                     * ReqPing goes out every 3000 ms (pingInterval), so no pong for 9000 ms (pingAt)
                     * is three missed in a row and the value is an old one */
                    if (currentPing && !(LM.ws && String(LM.ws).indexOf('replay') !== -1)) t += ' | PING: ' + (drawRender.pingApprox && !(activeSpect && activeSpect.ping != null) ? '~' : '') + currentPing + (!(activeSpect && activeSpect.ping != null) && drawRender.pingAt > 0 && performance.now() - drawRender.pingAt > 9000 ? '?' : '');
                    /* [MB slot/players]: the slot of the player you control (P1 the main one) and how
                     * many players are open, in that player's colour */
                    if (window.multiboxPlayerEnabled || legendmod.multiBoxPlayerExists) {
                        var _lmMbSl = window.multiboxPlayerEnabled ? lmMultiboxControlledPlayer() : 1;
                        t += ' | <span style="color:' + (lmMbSlotColor(_lmMbSl) || '#fff') + ';font-weight:bold">[MB ' + _lmMbSl + '/' + (lmMbUnits(_lmMbList).length + 1) + ']</span>';
                    }
                }
                if (defaultmapsettings.showStatsPPS && LM.pps > 0) {
                    if (defaultmapsettings.showStatsFPS || ogario.play) t += ' | ';
                    var color = '';
                    if (LM.pps < 23 || LM.pps > 29) color = 'color:#ff4c4c';
                    if (LM.pps < 20 || LM.pps > 32) color = 'color:red';
                    t += 'PPS: <span style="' + color + '">' + LM.pps + '</span>'; /* i18n-ok: PPS (packets per second), a technical abbreviation */
                }
                /* Runs every 250 ms: skip the HTML re-parse when the text has not changed. */
                if (this._statsHUDLastHTML !== t || this._statsHUDLastEl !== this.statsHUD) {
                    this.statsHUD.innerHTML = t;
                    this._statsHUDLastHTML = t;
                    this._statsHUDLastEl = this.statsHUD;
                }
                /* the multibox roster: its own box under this line (MB3, _lmMbRosterPaint) */
                if (legendmod.multiBoxPlayerExists || this._lmMbRosterEl) this._lmMbRosterPaint(legendmod.multiBoxPlayerExists ? this._lmMbRosterHtml() : '');
                //this.statsHUD.textContent = t;
                if (!this._displayStatsInterval) {
                    var app = this;
                    this._displayStatsInterval = setInterval(function () {
                        app.displayStats();
                    }, 250);
                }

            } else {
                $('#stats-hud').hide();
                if (this._lmMbMobileRoster && legendmod.multiBoxPlayerExists) this._lmMbRosterPaint(this._lmMbRosterHtml());
                else if (this._lmMbRosterEl) this._lmMbRosterPaint('');
                if (this._displayStatsInterval) {
                    clearInterval(this._displayStatsInterval);
                    this._displayStatsInterval = null;
                }
            }
        },
        /* "HUD background blur": frosted-glass panels (leaderboard, minimap, stats, team...) */
        applyHudBlur() {
            var px = Math.max(0, Math.min(8, +defaultmapsettings.hudBlur || 0));
            var st = document.getElementById('lm-hud-blur');
            /* the style found in the page has a parent */
            if (!px) { if (st) /** @type {Node} */ ((st.parentNode) as Node).removeChild(st); return; }
            if (!st) { st = document.createElement('style'); st.id = 'lm-hud-blur'; document.head.appendChild(st); }
            st.textContent = '.hud,.hud-b,.hud-c{-webkit-backdrop-filter:blur(' + px + 'px);backdrop-filter:blur(' + px + 'px)}';
        },
        displayTime() {
            if (defaultmapsettings.showTime) {
                this.timeHUD.textContent = new Date().toLocaleString();
                this._lmClockClear();
                if (!this._displayTimeInterval) {
                    var app = this;
                    this._displayTimeInterval = setInterval(function () {
                        app.displayTime();
                    }, 1000);
                }
            } else {
                $('#time-hud').hide();
                if (this._displayTimeInterval) {
                    clearInterval(this._displayTimeInterval);
                    this._displayTimeInterval = null;
                }
            }
        },
        /* The clock has a fixed top (setHudScale) and the minimap is at the bottom of the window: on a
         * lower window the minimap and its button rows above it (shortcuts, timer, images...) came over
         * the clock and hid it. Then the clock goes just above them, or, when the leaderboard reaches down
         * there too, next to the minimap on its left; elsewhere it stays where it was. A HUD layout that
         * places the clock keeps its place. Runs with the clock's 1 s update. */
        _lmClockClear() {
            var t = this.timeHUD, mm = document.getElementById('minimap-hud');
            if (!t || !mm || t.style.display === 'none' || !t.getClientRects().length) return;
            if (window.LMHudEditor && typeof window.LMHudEditor.owns === 'function' && window.LMHudEditor.owns('time')) return;
            /* phones place the clock themselves (LMmobile.js, loaded for touch-only devices like this) */
            /* an old browser may have no matchMedia */
            if (this._lmClockPhone === undefined) this._lmClockPhone = !!(/** @type {Window['matchMedia'] | undefined} */ ((window.matchMedia) as Window['matchMedia'] | undefined) && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);
            if (this._lmClockPhone) return;
            var base = window._lmClockTop;
            if (!(base >= 0)) return;
            var top = base, right = '', m = mm.getBoundingClientRect();
            if (m.height && mm.getClientRects().length) {
                var rowsTop = this._lmMmRowsTop(mm, m);
                var h = t.offsetHeight;
                if (base + h + 4 > rowsTop) {
                    var lb = document.getElementById('leaderboard-hud'), lbBottom = 0;
                    if (lb && lb.getClientRects().length) lbBottom = lb.getBoundingClientRect().bottom;
                    if (rowsTop - h - 4 >= lbBottom + 4) top = Math.floor(rowsTop - h - 4);
                    else { top = Math.max(0, Math.floor(m.top)); right = Math.max(0, Math.round(window.innerWidth - m.left + 6)) + 'px'; }
                }
            }
            if (t.style.top !== top + 'px') t.style.top = top + 'px';
            if (t.style.right !== right) t.style.right = right;
        },
        /* the top of the minimap with the button rows shown above it (shortcuts, timer, images...) */
        _lmMmRowsTop(mm, m) {
            var rowsTop = m.top;
            for (var c = mm.firstElementChild; c; c = c.nextElementSibling) {
                /* the minimap's rows are HTML elements */
                if (/** @type {HTMLElement} */ ((c) as HTMLElement).offsetTop >= 0 || !c.getClientRects().length) continue;
                var r = c.getBoundingClientRect();
                if (r.height && r.top < rowsTop) rowsTop = r.top;
            }
            return rowsTop;
        },
        /* A long leaderboard (20 rows on a 768 px high window, e.g. on Expanding Land) reached down over
         * the minimap and its button rows: then it is drawn smaller from its top right corner until it
         * ends above them (at most down to half the HUD scale; it is never hidden), and at the HUD scale
         * again once it fits. A HUD layout that moves the leaderboard or the minimap keeps its own place
         * and size; phones fit their leaderboard themselves (LMmobile.js). Runs when the leaderboard, the
         * minimap or the window changes size and with setHudScale, never per frame. */
        _lmLbFit() {
            var lb = document.getElementById('leaderboard-hud'), mm = document.getElementById('minimap-hud');
            if (!lb || lb.style.getPropertyPriority('transform') === 'important') return;
            /* an old browser may have no matchMedia */
            if (this._lmClockPhone === undefined) this._lmClockPhone = !!(/** @type {Window['matchMedia'] | undefined} */ ((window.matchMedia) as Window['matchMedia'] | undefined) && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);
            if (this._lmClockPhone) return;
            this._lmLbFitWatch(lb, mm);
            var hs = _lmHudScaleNow(), s = hs, ed = window.LMHudEditor;
            var owned = ed && typeof ed.owns === 'function' && (ed.owns('leaderboard') || ed.owns('minimap'));
            if (!owned && mm && lb.getClientRects().length && mm.getClientRects().length) {
                var r = lb.getBoundingClientRect(), m = mm.getBoundingClientRect(), oh = lb.offsetHeight;
                if (oh && m.height && r.left < m.right && r.right > m.left) {
                    var room = this._lmMmRowsTop(mm, m) - 6 - r.top;
                    if (oh * hs > room) s = Math.max(hs / 2, Math.floor(room / oh * 1000) / 1000);
                }
            }
            var v = 'scale(' + s + ')';
            if (lb.style.transform !== v) lb.style.transform = v;
        },
        /* once: a size change of the leaderboard (rows), the minimap or its button rows, or of the
         * window refits it in the next frame (the scale itself changes no observed size) */
        _lmLbFitWatch(lb, mm) {
            if (this._lmLbFitRo || typeof ResizeObserver !== 'function') return;
            var app = this, raf = 0;
            var queue = function () {
                if (raf) return;
                raf = requestAnimationFrame(function () { raf = 0; app._lmLbFit(); });
            };
            this._lmLbFitRo = new ResizeObserver(queue);
            this._lmLbFitRo.observe(lb);
            if (mm) {
                this._lmLbFitRo.observe(mm);
                for (var c = mm.firstElementChild; c; c = c.nextElementSibling) this._lmLbFitRo.observe(c);
                /* the button rows (shortcuts, images...) are added to the minimap later
                 * (LMexpress): watched once added, so showing or hiding one refits the leaderboard */
                if (typeof MutationObserver === 'function') {
                    var ro = this._lmLbFitRo;
                    new MutationObserver(function (list) {
                        for (var i = 0; i < list.length; i++) {
                            for (var n = list[i].addedNodes, k = 0; k < n.length; k++) if (n[k].nodeType === 1) ro.observe(/** @type {Element} */ ((n[k]) as Element));
                        }
                        queue();
                    }).observe(mm, { childList: true });
                }
            }
            window.addEventListener('resize', queue);
        },
        displayParties() {
            let text = '';
            for (let length = 0; length < this.parties.length; length++) {
                text += '<li><a href=\"https://agar.io/#' + this.parties[length] + '\" onclick=\"$(\'#party-token\').val(\'' + this.parties[length] + '\'); $(\'#join-party-btn-2\').click();\">https://agar.io/#' + this.parties[length] + '</a></li>';
            }
            if (text === '') {
                this.activeParties.className = 'no-parties';
            } else {
                this.activeParties.className = '';
            }
            this.activeParties.innerHTML = text;
        },
        /*
                    displayTop5() {
                        if (defaultmapsettings.showTop5) {
                            //console.log(.top5.length);
                            //console.log(.teamPlayers.length);
                            for (var t = '', e = 0, s = this.top5.length, o = 0; o < s; o++) e += this.top5[o].mass, o >= this['top5limit'] || (t += '<li><span class=\"cell-counter\" style=\"background-color: ' + this.top5[o].color + '\">' + (o + 1) + '</span>', defaultmapsettings.showTargeting && (t += '<a href=\"#\" data-user-id=\"' + this.escapeHTML(this.top5[o].id) + '\" class=\"set-target ogicon-target\"></a> '), t += '<span class=\"hud-main-color\">[' + this.calculateMapSector(this.top5[o].x, this.top5[o].y) + ']</span>', t += 					'<span class=\"top5-mass-color\">[' + this.shortMassFormat(this.top5[o].mass) + ']</span> ' + this.escapeHTML(this.top5[o].nick) + '</li>');
                            this['top5pos'].innerHTML = t, i.play && i.playerMass && (e += i.playerMass, s++), this.top5totalMass.textContent= this.shortMassFormat(e), this.top5totalPlayers.textContent= s;
                        }
                    },
                    setTop5limit(t) {
                        t && (this['top5limit'] = t);
                    },

                displayTop5() {
                  if (defaultmapsettings.showTop5) {
                    var pix_color = "";
                    var bufferString = 0;
                    var PL$29 = this.top5.length;
                    var entityType = 0;
                    for (; entityType < PL$29; entityType++) {
                      bufferString = bufferString + this.top5[entityType].mass;
                      if (!(entityType >= defaultmapsettings["limTP"])) {
                        pix_color = pix_color + ('<li id="player"><span id="pos-skin" style="background-color: ' + this.top5[entityType].color + '; width: 30px; height:30px; display: inline-block;"><img style="position: absolute; margin-left: 2px; margin-top: 2px; width: 26px; height:26px; display: inline-block;"  src = ' + (this.top5[entityType]["skin"] ? this.top5[entityType]["skin"] : "https://www.legendmod.ml/LMexpress/assets/icons/icon32croped.ico.gif") + '" alt=""> ' +
                        '<span class=\"top5-mass-color\">[' + this.shortMassFormat(this.top5[entityType].mass) + ']</span> ' + this.escapeHTML(this.top5[entityType].nick) + '</span><span class=\"hud-main-color\">[' + this.calculateMapSector(this.top5[entityType].x, this.top5[entityType].y) +']</span><span id= "top5mass" class=""> ' +
                        this.shortMassFormat(this.top5[entityType].mass) + '</span></li>');
                      }
                    }
                    this.top5pos.innerHTML = pix_color;
                    if (i["play"] && i.playerMass) {
                      bufferString = bufferString + i.playerMass;
                      PL$29++;
                    }
                    this.top5totalMass.textContent= this.shortMassFormat(bufferString);
                    this.top5totalPlayers.textContent= PL$29;
                  }
                },
        */
        displayTop5() {
            if (defaultmapsettings.top5skins != true) {
                if (defaultmapsettings.showTop5) {
                    /* LB-R11: an expired ghost list (lmGhostListExpired) may still sit in
                     * predictedGhostCells until the next refresh: its positions are not read,
                     * the teammate's own position is shown instead. Checked once per call. */
                    var lmPgExpired = typeof lmGhostListExpired === 'function' && lmGhostListExpired(window.legendmod, Date.now());
                    //console.log(.top5.length);
                    //console.log(.teamPlayers.length);
                    for (var t = '', e = 0, s = this.top5.length, o = 0; o < s; o++) {
                        e += this.top5[o].mass;
                        if (!(o >= defaultmapsettings.teamboardlimit && this.top5[o].mass > 1)) {
                            t = t + '<li style=\"height: 16px;"\><span>' + (o + 1) + '. </span>';
                            defaultmapsettings.showTargeting && (t += '<a href=\"#\" data-user-id=\"' + this.escapeHTML(this.top5[o].id) + '\" class=\"set-target ogicon-target\"></a> ');
                            //
                            this.w = this.top5[o].x;
                            this.u = this.top5[o].y;
                            /*
                            this.w = window.legendmod.vector[window.legendmod.vnr][0] ? legendmod.translateX(this.top5[o].x) : this.top5[o].x;
                            this.u = window.legendmod.vector[window.legendmod.vnr][1] ? legendmod.translateY(this.top5[o].y) : this.top5[o].y;   
                            */
                            //
                            var flag = false;
                            for (var et = 0; !lmPgExpired && et < legendmod.ghostCells.length; et++) {
                                /* the ghost named so by its list's rows (predictedGhostCells, handleLeaderboard), not by the current board's row of its rank */
                                if (window.predictedGhostCells[et] && this.top5[o].nick === window.predictedGhostCells[et].nick) {
                                    if (flag === false && window.predictedGhostCells[et]) {
                                        //
                                        var w = window.predictedGhostCells[et].x;
                                        var u = window.predictedGhostCells[et].y;
                                        /*
                                        w = window.legendmod.vector[window.legendmod.vnr][0] ? legendmod.translateX(window.predictedGhostCells[e].x) : window.predictedGhostCells[e].x;
                                        u = window.legendmod.vector[window.legendmod.vnr][1] ? legendmod.translateY(window.predictedGhostCells[e].y) : window.predictedGhostCells[e].y;  		
                                        */
                                        //									
                                        //t = t + ('<span class="hud-main-color">[' + this.calculateMapSector(window.predictedGhostCells[e].x, window.predictedGhostCells[e].y) + "]</span>");	
                                        t = t + ('<span class="hud-main-color">[' + this.calculateMapSector(w + legendmod.mapOffsetX, u + legendmod.mapOffsetY) + "]</span>");
                                        flag = true;
                                    }
                                }
                            }                            //t += '<span class=\"hud-main-color\">[' + this.calculateMapSector(this.top5[o].x, this.top5[o].y) + ']</span>';

                            /* no lbgpi: undefined >= 0 is false */
                            if (flag === false && ((/** @type {number} */ ((this.top5[o].lbgpi) as number) >= 0) || !LM.integrity)) {
                                t = t + ('<span class="hud-main-color">[' + this.calculateMapSector(this.top5[o].x, this.top5[o].y) + "]</span>");
                            }
                            else if (flag === false && (this.calculateMapSector(this.top5[o].x, this.top5[o].y) === "C3" || legendmod.gameMode === ":party")) {
                                t = t + ('<span class="hud-main-color">[' + this.calculateMapSector(this.top5[o].x, this.top5[o].y) + "]</span>");
                            }
                            //temporary socket 3
                            else if (flag === false && this.top5[o].lbgpi === -2) {
                                if (this.top5[o].temp === true) {
                                    t = t + ('<span class="hud-main-color">[' + 'Temp. Socket' + "]</span>");
                                } else {
                                    t = t + ('<span class="hud-main-color">[' + this.calculateMapSector(this.top5[o].x, this.top5[o].y) + "]</span>");
                                }
                            }
                            t += '<span class=\"top5-mass-color\">[' + this.shortMassFormat(this.top5[o].mass) + ']</span> ' + this.escapeHTML(this.top5[o].nick) + '</li>';
                        }
                    }
                    /* After the loop: inside it, s++ ran past the last entry (TypeError on
                     * top5[s]) and an empty team never cleared the list. */
                    if (ogario.play && ogario.playerMass) {
                        e += ogario.playerMass;
                        s++;
                    }
                    this._lmTop5Write(t, e, s);
                }
            }
            else {
                if (defaultmapsettings.showTop5) {
                    /* LB-R11: as above, an expired ghost list's positions are not read */
                    var lmPgExpired = typeof lmGhostListExpired === 'function' && lmGhostListExpired(window.legendmod, Date.now());
                    //temp
                    lmTop5TempTeammates(application.teamPlayers, application.top5, new Date().getTime());
                    //
                    var t = "";
                    var e = 0;
                    var s = this.top5.length;
                    var o = 0;
                    var totalMass, barColor, textColor;
                    for (; o < s; o++) {
                        e = e + this.top5[o].mass;
                        if (!(o >= defaultmapsettings.teamboardlimit && this.top5[o].mass > 1)) {
                            var p = this.top5[o];
                            /* top5 entries carry the teammate's own skin as .skin (updateTeamPlayers);
                             * the nick lookups picked another player's skin when nicks repeat. */
                            var skinUrl = p.skinURL || p.skin || application.customSkinsMap[p.nick] || application.customSkinsMap[p.nick + "#000000"] || (p.color ? application.customSkinsMap[p.nick + p.color] : null);
                            /* a blank (transparent or black) skin shows the Legend icon instead */
                            var isValidSkinUrl = skinUrl && typeof skinUrl === 'string' && (/^(https?:\/\/|data:image\/)/i.test(skinUrl)) && !window._lmBlankSkins[skinUrl];
                            /* the image is kept under the resolved key (another spelling of the same file) */
                            /* isValidSkinUrl: skinUrl is a string and tbKey its key */
                            var tbKey = isValidSkinUrl ? application._lmSkinCacheKey(/** @type {string} */ ((skinUrl) as string)) : null;
                            if (isValidSkinUrl) {
                                if (!p.skinURL) p.skinURL = /** @type {string} */ ((skinUrl) as string);
                                if (!this.customSkinsCache[/** @type {string} */ ((tbKey) as string)]) {
                                    application.loadSkin(this.customSkinsCache, /** @type {string} */ ((skinUrl) as string));
                                }
                            }
                            var teamboardskin = isValidSkinUrl ? (this.customSkinsCache[tbKey + "_cached2"] || this.customSkinsCache[tbKey + "_cached"] || this.customSkinsCache[/** @type {string} */ ((tbKey) as string)]) : null;
                            var teamboardImgSrc;
                            if (teamboardskin && teamboardskin.complete && teamboardskin.width) {
                                teamboardImgSrc = teamboardskin.src;
                            } else {
                                teamboardImgSrc = isValidSkinUrl ? skinUrl : "https://www.legendmod.ml/LMexpress/assets/icons/icon32croped.ico.gif";
                            }
                            var rowColor = typeof p.color === 'string' && LM_THEME_COLOR.test(p.color) ? p.color : 'transparent';
                            t = t + ('<li><a href="#" id="pos-skin" class="set-target" data-user-id="' + this.escapeHTML(p.id) + '" style="background-color: ' + this.escapeHTML(rowColor) +
                                '; width: 30px; height:30px; display: inline-block;"><span style="position: absolute; margin-left: 2px; margin-top: 2px; width: 26px; height:26px; display: inline-block;" alt=""><img src="' + this.escapeHTML(teamboardImgSrc) + '" style="width: 26px; height: 26px; border-radius: 50%; object-fit: cover;" alt=""/></span></a><div style="margin-top: -30px; margin-left: 32px;">');
                            // t = t + ('<div><img src=' + teamboardskin.src + 'class="player-skin" style="border: solid 3px' + this.top5[o].color + '">' + '</a><div style="margin-top: -30px; margin-left: 32px;">');

                            /* if (defaultmapsettings["showTargeting"]) {
                              t = t + ('<a href="#" data-user-id="' + this.top5[o].id + '" class="set-target ogicon-target"></a> ');
                            } */
                            var flag = false;
                            for (var et = 0; !lmPgExpired && et < legendmod.ghostCells.length; et++) {
                                /* the ghost named so by its list's rows (predictedGhostCells, handleLeaderboard), not by the current board's row of its rank */
                                if (window.predictedGhostCells[et] && this.top5[o].nick === window.predictedGhostCells[et].nick) {
                                    if (flag === false && window.predictedGhostCells[et]) {
                                        //
                                        var w = window.predictedGhostCells[et].x;
                                        var u = window.predictedGhostCells[et].y;
                                        /*
                                        w = window.legendmod.vector[window.legendmod.vnr][0] ? legendmod.translateX(window.predictedGhostCells[e].x) : window.predictedGhostCells[e].x;
                                        u = window.legendmod.vector[window.legendmod.vnr][1] ? legendmod.translateY(window.predictedGhostCells[e].y) : window.predictedGhostCells[e].y;  		
                                        */
                                        //									
                                        //t = t + ('<span class="hud-main-color">[' + this.calculateMapSector(window.predictedGhostCells[e].x, window.predictedGhostCells[e].y) + "]</span>");	
                                        t = t + ('<span class="hud-main-color">[' + this.calculateMapSector(w + legendmod.mapOffsetX, u + legendmod.mapOffsetY) + "]</span>");
                                        flag = true;
                                    }
                                }
                            }
                            /* no lbgpi: undefined >= 0 is false */
                            if (flag === false && ((/** @type {number} */ ((this.top5[o].lbgpi) as number) >= 0) || !LM.integrity)) {
                                t = t + ('<span class="hud-main-color">[' + this.calculateMapSector(this.top5[o].x, this.top5[o].y) + "]</span>");
                            }
                            else if (flag === false && (this.calculateMapSector(this.top5[o].x, this.top5[o].y) === "C3" || legendmod.gameMode === ":party")) {
                                t = t + ('<span class="hud-main-color">[' + this.calculateMapSector(this.top5[o].x, this.top5[o].y) + "]</span>");
                            }
                            //temporary socket 3
                            else if (flag === false && this.top5[o].lbgpi === -2) {
                                if (this.top5[o].temp === true) {
                                    t = t + ('<span class="hud-main-color">[' + 'Temp. Socket' + "]</span>");
                                } else {
                                    t = t + ('<span class="hud-main-color">[' + this.calculateMapSector(this.top5[o].x, this.top5[o].y) + "]</span>");
                                }
                            }
                            //t = t + ('<span class="hud-main-color">[' + this.calculateMapSector(this.top5[o].x, this.top5[o].y) + "]</span>");
                            //external script
                            if (!window.externalScriptMassBar[o]) window.externalScriptMassBar[o] = ""
                            // t = t + ('<span class="top5-mass-color">[' + this.shortMassFormat(this.top5[o].mass) + "]</span> " + this.escapeHTML(this.top5[o].nick) + "</div></li>" + window.externalScriptMassBar[o]);

                            let playersNickName = this.escapeHTML(this.top5[o].nick)

                            /* the team total and the bar colour are the same for every row:
                             * worked out on the first row instead of once per row */
                            if (totalMass === undefined) {
                                totalMass = this.top5.map(top5 => top5.mass).reduce((accumulator, playerMass) => accumulator + playerMass);
                                /* the HUD colour as shown (an expansion's while it is on) */
                                var hudTheme = lmThemeEffective();
                                barColor = typeof hudTheme.hudMainColor === 'string' && LM_THEME_COLOR.test(hudTheme.hudMainColor) ? hudTheme.hudMainColor : '#01d9cc';
                                textColor = typeof hudTheme.hudTextColor === 'string' && LM_THEME_COLOR.test(hudTheme.hudTextColor) ? hudTheme.hudTextColor : '#ffffff';
                            }

                            t += (`<span class="top5-mass-color">
                                        [` + this.shortMassFormat(this.top5[o].mass) + `]
                                        <div style="color: ` + this.escapeHTML(textColor) + `; display: inline-block">` + playersNickName + `</div>
                                        <div class="top5-mass-bar-container">
                                            <div class="top5-mass-bar" style="width: ` + (Number.isFinite(totalMass) && totalMass > 0 && Number.isFinite(p.mass) ? p.mass / totalMass * 100 : 0) + `%; background-color:` + this.escapeHTML(barColor) + `"></div>
                                        </div>
                                        </span>
                                    </div>`);
                        }
                    }
                    if (ogario.play && ogario.playerMass) {
                        e = e + ogario.playerMass;
                        s++;
                    }
                    this._lmTop5Write(t, e, s);
                }
            }
        },
        /* Teamboard DOM writes, skipped when nothing changed: rebuilding the list destroys and
         * recreates the skin images (blinking) and costs a layout each second. The totals are
         * compared with what the element shows because the server packet also writes the
         * player count. */
        _lmTop5Write(html, mass, players) {
            if (this._lastTop5Html !== html) {
                this._lastTop5Html = html;
                this.top5pos.innerHTML = html;
            }
            var m = String(this.shortMassFormat(mass));
            if (this.top5totalMass.textContent !== m) this.top5totalMass.textContent = m;
            var n = String(players);
            if (this.top5totalPlayers.textContent !== n) this.top5totalPlayers.textContent = n;
        },
        /*
                    setTop5limit(t) {
                        t && (this['top5limit'] = t);
                    },
                    setTop5limit(canCreateDiscussions) {
                        if (canCreateDiscussions) {
                            this["top5limit"] = canCreateDiscussions;
                        }
                    }, */

        displayChatHistory(on) {
            if (on) {
                this.clearChatHistory(true);
                for (let length = 0; length < this.chatHistory.length; length++) {
                    var he = this.chatHistory[length];
                    var heNick = he.nickHtml != null ? he.nickHtml : this.escapeHTML(String(he.nick || ''));
                    var heMsg = he.messageHtml != null ? he.messageHtml : this.escapeHTML(String(he.message || ''));
                    $('#messages').append('<li><span class="message-nick">' + heNick + ': </span><span class="message-text">' + heMsg + '</span></li>');
                }
                return;
            }
            this.clearChatHistory(false);
        },
        clearChatHistory(on) {
            $('#messages').empty();
            if (on) {
                toastr.clear();
                if (defaultmapsettings.showChatBox) {
                    $('#chat-box .message').remove();
                    this.chatHistory.length = 0;
                }
            }
        },
        displayChatInfo(on, info) {
            if (on) {
                toastr.info(textLanguage[info + 'A']);
            } else {
                toastr.error(textLanguage[info + 'B']);
            }
        },
        setDisableChat() {
            defaultmapsettings.hideChat = defaultmapsettings.disableChat;
            this.setHideChat();
        },
        hideChat() {
            defaultmapsettings.hideChat = !defaultmapsettings.hideChat;
            this.setHideChat();
            this.displayChatInfo(!defaultmapsettings.hideChat, 'hideChatMsg');
        },
        setHideChat() {
            if (defaultmapsettings.hideChat) {
                $('#message-box').hide();
            }
            this.setShowChatBox();
        },
        setShowChatBox() {
            if (!defaultmapsettings.hideChat && defaultmapsettings.showChatBox) {
                $('#chat-box').show();
            } else {
                $('#chat-box').hide();
            }
        },
        /*
         * Opcode 99 chat packet. Expanding Land guesses the encoding from the first
         * code unit (UTF-16 only if its high byte is 0), so non-Latin-1 text sent as
         * UTF-16 was decoded as garbage there: send UTF-8 to Expanding Land. Other
         * private servers keep UTF-16LE.
         */
        buildChat99View(text) {
            var view;
            if (LM.isLegendWorld) {
                /* every caller sends this view on LM's socket right away: Expanding Land echoes it
                 * back as opcode 99 under the server's name with no sender id, so remember what this
                 * socket sent to know that echo as our own line (_lmElOwnChatEcho) */
                var _lmSent = application._lmElSentChat || (application._lmElSentChat = []);
                _lmSent.push({ text: String(text), at: Date.now(), socket: LM.socket });
                if (_lmSent.length > 8) _lmSent.shift();
                var bytes = new TextEncoder().encode(text);
                view = application.createView(3 + bytes.length);
                view.setUint8(0, 99);
                view.setUint8(1, 0);
                for (var i = 0; i < bytes.length; i++) view.setUint8(2 + i, bytes[i]);
                view.setUint8(2 + bytes.length, 0);
                return view;
            }
            view = application.createView(4 + 2 * text.length);
            view.setUint8(0, 99);
            view.setUint8(1, 0);
            for (var length = 0; length < text.length; length++) {
                view.setUint16(2 + length * 2, text.charCodeAt(length), true);
            }
            view.setUint16(2 + text.length * 2, 0, true);
            return view;
        },
        /* true once for the echo of a line this socket sent in the last 5 s (same text); the
         * echo then counts as our own line: no sound, mute button or mention.
         * 'team' for a team line (202), which is already shown when it is sent */
        _lmElOwnChatEcho(text, socket) {
            var q = this._lmElSentChat;
            if (!q || !q.length || !socket) return false;
            var now = Date.now();
            for (var i = 0; i < q.length; i++) {
                if (now - q[i].at > 5000 || q[i].socket !== socket) { q.splice(i--, 1); continue; }
                if (q[i].text === text) { var _lmTeam = q[i].team; q.splice(i, 1); return _lmTeam ? 'team' : true; }
            }
            return false;
        },
        lmLegendChatTooSoon() {
            return !!(LM.isLegendWorld && this._lmLegendChatLast && Date.now() - this._lmLegendChatLast < 2100);
        },
        enterChatMessage() {
            var messageBox = $('#message-box');
            var message = $('#message');
            if (messageBox.is(':visible')) {
                /* spaces only: nothing to send (it sent "Nick:    " and used the rate window) */
                const value = message.val().trim();
                if (value.length) {

                    /* Expanding Land drops chat (99/202) sent within 2 s of the previous
                     * attempt and restarts its window even for dropped messages. Keep the
                     * text and tell the user instead of sending a message that is lost. */
                    if (this.lmLegendChatTooSoon()) {
                        toastr.warning(_lmG1tag('game1.tag.chat', 'game1.chat.slowDown2s'));
                        return;
                    }
                    /* sendChatMessage drops messages within 500 ms of the previous one: keep
                     * the text instead of clearing it (and do not send the opcode 99 copy). */
                    if (Date.now() - this.lastMessageSentTime < 500) {
                        toastr.warning(_lmG1tag('game1.tag.chat', 'game1.chat.slowDown'));
                        return;
                    }

                    var sent99 = false;
                    //
                    //if (LM.ws.includes("imsolo.pro") && $("#clantag").val() === ""){
                    if (!LM.integrity && LM.serverType !== 'sigmally' && LM.serverType !== 'senpa' && $("#clantag").val() === "" && !_lmElTeamChat(LM)) { /* EL with a stored tag (or in Teams) goes through team chat 202 (sendChatMessage); Sigmally/Senpa have no chat 99 */
                        var view = application.buildChat99View(value);
                        legendmod.sendMessage(view);
                        sent99 = true;
                        if (LM.isLegendWorld) this._lmLegendChatLast = Date.now();
                    }
                    //

                    /* AgarTool team (LMexpress/modules/agartool.js): the line goes to AgarTool's server too.
                     * Sent after the relay, which shows our own line; else AgarTool's echo shows it. */
                    var sentRelay = this.sendChatMessage(101, value);
                    var sentAT = !!(window.LMAgarTool && window.LMAgarTool.sendChat(value, sentRelay || sent99));
                    if (!sentRelay && !sent99 && !sentAT) {
                        toastr.warning(_lmG1tag('game1.tag.chat', 'game1.chat.notConnected'));
                        return;
                    }
                    /* Up/Down in an empty chat box recalls these (session only) */
                    var _lmSh = this._lmSentHist || (this._lmSentHist = []);
                    if (_lmSh[_lmSh.length - 1] !== value) _lmSh.push(value);
                    if (_lmSh.length > 20) _lmSh.shift();
                    this._lmSentIdx = null;
                    message.blur();
                    messageBox.hide();
                } else {
                    message.blur();
                    messageBox.hide();
                }
                message.val('');
            } else {
                messageBox.show();
                message.focus();
                message.val('');
            }
        },
        /* ─── §4.5 Menu & Settings ─── */
        showMenu(value) {
            /* not for a death Replay Studio handles again to rebuild (lmReplayChatCut) */
            if (window._lmReplayQuiet) return;
            /* auto-respawn just pressed Play: the death handlers' showMenu(300) faded the menu
            * back in over the respawn (for the whole captcha / round trip). Skip it; if the
            * respawn did not happen within 3 s, show the menu after all. */
            if (defaultmapsettings.autoResp && this._lmAutoRespAt && Date.now() - this._lmAutoRespAt < 1000 && !ogario.play) {
                var _lmApp = this;
                clearTimeout(/** @type {number | undefined} clearTimeout(null) does nothing */ ((this._lmAutoRespMenuT) as number | undefined));
                this._lmAutoRespMenuT = setTimeout(function () {
                    _lmApp._lmAutoRespAt = 0;
                    if (!ogario.play) _lmApp.showMenu(value);
                }, 3000);
                return;
            }
            /*
             * ============================================================
             * EXPANDING LAND CINEMATIC LOCK
             * ============================================================
             *
             * While a 600 ms death absorption, particle burst or screen
             * shake is playing, showMenu() MUST NOT interrupt the canvas by
             * prematurely fading in overlays or statistics.
             */
            if (
                typeof legendmod !==
                    'undefined' &&
                legendmod &&
                _isExpandingLandClient(
                    legendmod
                ) &&
                Number(
                    window
                        ._elDeathUiLockedUntil
                ) >
                    Date.now()
            ) {
                console.log(
                    '[EL DEATH] showMenu() ignored during cinematic window'
                );

                return;
            }

            if (window.MC && window.MC.showNickDialog) {
                $('.ogario-menu').show();

                if (!ogario.play && this.agarStatsAfterDeath()) {
                    $('#stats').show();
                }
                window.MC.showNickDialog(300);
                if ($('#oferwallContainer').is(':visible')) window.closeOfferwall();
                if ($('#videoContainer').is(':visible')) window.closeVideoContainer();
                return;
            }
            if (value) {
                $('#overlays').fadeIn(value);
            } else {
                $('#overlays').show();
            }
            $('#helloContainer').show();
        },
        hideMenu(value) {
            /* not for a spawn Replay Studio handles again to rebuild (lmReplayChatCut) */
            if (window._lmReplayQuiet) return;
            if (typeof this._lmCloseMbSlotMenu === 'function') this._lmCloseMbSlotMenu();
            if (window.MC && window.MC.showNickDialog) {
                $('.ogario-menu').hide();
                $('#helloContainer').hide();
                return;
            }
            if (value) {
                $('#overlays').fadeOut(value);
            } else {
                $('#overlays').hide();
            }
            $('#helloContainer').hide();
        },
        escapeHTML: function (string) {
            return String(string).replace(/[&<>"'\/]/g, function (event) {
                /* one of the characters the pattern matches */
                return escapeChar[/** @type {keyof typeof escapeChar} */ ((event) as keyof typeof escapeChar)];
            });
        },
        /* url: any value; its union type (unknown is none) lets url = url.trim() narrow to a string */
        /** @param {string | number | boolean | bigint | symbol | object | null | undefined} url */
        checkSkinURL: function (url: string | number | boolean | bigint | symbol | object | null | undefined) {
            if (!url || typeof url !== 'string') return '';
            url = url.trim();
            if (!url) return '';
            /* imgur page link (imgur.com/<id>) is an HTML page, not the image */
            var imgurPage = /^(?:https?:\/\/)?(?:www\.|m\.)?imgur\.com\/([a-zA-Z0-9]{5,8})\/?(?:[?#].*)?$/i.exec(url);
            if (imgurPage) return 'https://i.imgur.com/' + imgurPage[1] + '.png';
            if (url.startsWith('http://')) return url.replace('http://', 'https://');
            if (url.startsWith('https://') || url.startsWith('data:')) return url;
            if (url.startsWith('//')) return 'https:' + url;
            if (url.includes('imgur.com') || url.includes('hizliresim.com')) return 'https://' + url;
            if (/^[a-zA-Z0-9]{5,12}(\.(png|jpg|jpeg|gif))?$/i.test(url)) {
                var hash = url.split('.')[0];
                return 'https://i.imgur.com/' + hash + '.png';
            }
            return 'https://' + url;
        },
        loadSettings() {
            this._lmSettingsLoadPending = false;
            let settings: LmStoredSettings | null = null;
            try { settings = readLocalStorageJSON('ogarioSettings', null, true); }
            catch (e) {
                this._lmSettingsReadBlocked = true;
                console.warn('[LM] Gameplay settings unavailable; persistence paused until reload or explicit import.');
            }

            if (
                settings !== null &&
                (
                    typeof settings !== 'object' ||
                    Array.isArray(settings)
                )
            ) {
                settings = null;
            }
            /* the old second video volume (folded into the level) and the settings that became one
             * choice (lmFoldLegacySettings): the save is rewritten, so it is folded once */
            /* the old Game stats position: a place other than the top goes once into the HUD layout */
            /* Performance mode gone: the effects it had turned off come back once (lmEndPerfMode);
             * before the fold, whose one-time High DPI step keeps the High DPI the mode had */
            var _lmPerfGone = false;
            if (!this._lmSettingsReadBlocked) {
                try { _lmPerfGone = lmEndPerfMode(settings); }
                catch (e) {
                    this._lmSettingsReadBlocked = true;
                    console.warn('[LM] Legacy gameplay settings unavailable; persistence paused.');
                }
            }
            /* | runs all three (no short circuit): booleans as numbers */
            var _lmMigrationSaved = !this._lmSettingsReadBlocked;
            if (!this._lmSettingsReadBlocked && settings) {
                try {
                    var undo: unknown;
                    if (!Object.prototype.hasOwnProperty.call(settings, '_hiDpiOn') && (settings.highDPI === false || settings.highDPI === 'false')) {
                        // The preset undo copy can explain a deliberately disabled High DPI.
                        var rawUndo = window.localStorage.getItem('lmPresetUndo');
                        try { undo = JSON.parse(rawUndo || 'null'); } catch (e) { undo = null; }
                    }
                    if (/** @type {number} */ ((/** @type {unknown} */ (((lmFoldLegacySettings(settings, undo))) as unknown)) as number) | /** @type {number} */ ((/** @type {unknown} */ (((lmHudAdoptOld(settings, false, true))) as unknown)) as number) | /** @type {number} */ ((/** @type {unknown} */ (((_lmPerfGone)) as unknown)) as number)) {
                        try { window.localStorage.setItem('ogarioSettings', JSON.stringify(settings)); }
                        catch (e) { _lmMigrationSaved = false; }
                    }
                } catch (e) {
                    _lmMigrationSaved = false;
                    this._lmSettingsReadBlocked = true;
                    console.warn('[LM] Gameplay migration unavailable; persistence paused.');
                }
            }
            if (_lmMigrationSaved) {
                try { ['lmPerfBackup', 'lmPerfDiagPos', 'lmNetHistory'].forEach(function (k) { window.localStorage.removeItem(k); }); } catch (e) { }
            }
            for (const option in defaultmapsettings) {
                if (defaultmapsettings.hasOwnProperty(option)) {
                    if (settings && Object.prototype.hasOwnProperty.call(settings, option)) {
                        /* a stored "false" was truthy and a stored NaN broke the maths: such a value keeps the default */
                        var _lmLoaded = lmSettingValue(option, settings[option]);
                        /* option: a key of defaultmapsettings (hasOwnProperty) */
                        if (_lmLoaded !== undefined) /** @type {Record<LmSettingKey, unknown>} */ ((defaultmapsettings) as Record<LmSettingKey, unknown>)[/** @type {LmSettingKey} */ ((option) as LmSettingKey)] = _lmLoaded;
                    }
                    if (ogario.hasOwnProperty(option)) {
                        ogario[option] = defaultmapsettings[/** @type {LmSettingKey} */ ((option) as LmSettingKey)];
                    }
                }
            }
            /* the key of the removed stopwatch (the old Tools tab button "Show Timer Calc.") is not used any more */
            if (!this._lmSettingsReadBlocked) { try { window.localStorage.removeItem('TIMEcalBtn'); } catch (eTc) { } }
            /* the loaded values are the ones later changes are compared with (settingsChange) */
            _lmSettingsSeen = null;
            lmSettingsCommit(lmSettingsUserView());
        },
        saveSettings(option, name) {
            if (name === 'ogarioSettings' && this._lmSettingsLoadPending) return false;
            if (name === 'ogarioSettings' && option === defaultmapsettings) {
                /* the shared change path: the save announces what changed (lmSettingsCommit),
                 * also when the storage is full (the change is in effect all the same) */
                var view = lmSettingsUserView(), saved = false;
                try {
                    if (!this._lmSettingsReadBlocked) {
                        window.localStorage.setItem(name, JSON.stringify(view));
                        saved = true;
                    }
                } finally {
                    /* in effect but not kept: the player is told once until a save works again;
                     * the caller still gets the error and the next save writes every setting */
                    if (!saved && !_lmSettingsUnsaved) { try { if (window.toastr) toastr.warning(lmT(this._lmSettingsReadBlocked ? 'game1.storage.settingsPaused' : 'modules.smalltools.storageFull')); } catch (eW) { } }
                    _lmSettingsUnsaved = !saved;
                    lmSettingsCommit(view);
                }
                if (this._lmSettingsReadBlocked) return false;
                return undefined;
            }
            if (name === 'ogarioSettings' && this._lmSettingsReadBlocked) return false;
            if (this._lmImportSlotsPending && (name === 'ogarioSelectedProfile' || name === 'ogarioSelectedOldProfile' || name === 'lmMbProfileSlots')) return undefined;
            if ((this._lmProfileWriteBlocked || this._lmImportProfilesPending) && (name === 'ogarioPlayerProfiles' || name === 'ogarioPlayerProfilesExtra' || name === 'ogarioSelectedProfile' || name === 'ogarioSelectedOldProfile' || name === 'lmMbProfileSlots')) return undefined;
            /* the other keys (profiles, the selected profile, ...): a full or blocked storage
             * keeps the value for this session only; the player is told once, the caller
             * (play, setProfile, loadProfiles) goes on */
            try {
                window.localStorage.setItem(name, JSON.stringify(option));
            } catch (eS) {
                if (!this._lmStorageFullShown) {
                    this._lmStorageFullShown = true;
                    try { if (window.toastr) toastr.warning(lmT('modules.smalltools.storageFull')); } catch (eW) { }
                }
            }
            return undefined;
        },
        exportSettings() {
            // Never leave an older or incomplete export available after a failed attempt.
            $('#export-settings').val('');
            /* the attempts counted: the Legend Mod part (settings-ui.js, after this click handler)
             * completes and copies only the text of its own click's attempt */
            this._lmExportGen = (this._lmExportGen || 0) + 1;
            /* a selected part whose stored copy could not be read at load (its saving paused) */
            var unavailable = false;
            try {
                var wantProfiles = $('#export-ogarioPlayerProfiles').prop('checked');
                var wantSettings = $('#export-ogarioSettings').prop('checked');
                var wantTheme = $('#export-ogarioThemeSettings').prop('checked');
                if ((wantProfiles && this._lmProfileWriteBlocked) || (wantSettings && this._lmSettingsReadBlocked) || (wantTheme && Settings._lmThemeReadBlocked)) { unavailable = true; throw new Error('Selected configuration unavailable'); }
                var hs = window.legendmod6;
                if (hs && (($('#export-ogarioHotkeys').prop('checked') && hs._lmHotkeysReadBlocked) || ($('#export-ogarioCommands').prop('checked') && hs._lmCommandsReadBlocked))) { unavailable = true; throw new Error('Selected input configuration unavailable'); }
                var hidden: LmPlayerProfile[] = [];
                if (wantProfiles) {
                    var rawHidden = window.localStorage.getItem('ogarioPlayerProfilesExtra');
                    hidden = rawHidden === null ? [] : JSON.parse(rawHidden);
                    if (!Array.isArray(hidden)) throw new Error('Invalid hidden profile list');
                }
                /* Issue #12: if the minimap is enlarged via hotkey, export the original width.
                 * The hotkey keeps it on Settings (this is application, which has no such field). */
                var _expTheme = defaultSettings;
                var _expMiniOrig = Settings._lmMiniBigOrig;
                if (_expMiniOrig) {
                    _expTheme = $.extend({}, defaultSettings);
                    _expTheme.miniMapWidth = _expMiniOrig;
                    _expTheme.miniMapTop = Math.round(20 * _expMiniOrig / 200);
                }
                /** @type {Record<string, unknown> | string | null} the export, then its JSON */
                let options: Record<string, unknown> | string | null = {
                    ogarioCommands: chatCommand,
                    ogarioHotkeys: hotkeys,
                    /* profiles hidden by a lower profile count were left out (lost on a new browser) */
                    ogarioPlayerProfiles: profiles.concat(hidden),
                    ogarioSettings: defaultmapsettings,
                    ogarioThemeSettings: _expTheme

                };
                for (const option in options) {
                    if (options.hasOwnProperty(option)) {
                        const checked = $('#export-' + option).prop('checked');
                        if (!checked) {
                            delete options[option];
                        }
                    }
                }
                if (options.ogarioHotkeys) options.ogarioHotkeysKnown = Object.keys(hotkeysCommand);
                /* Issue #15: include the preset undo snapshot so it survives a browser wipe.
                 * It holds gameplay settings, so they go with those only (the import reads them only
                 * with those too). The configuration of the phone controls, the gamepad and the add-on
                 * windows (LM_EXPORT_KEYS) goes with them as well. */
                if (options.ogarioSettings) {
                    Object.assign(options, lmExportExtras(window.localStorage, true));
                }
                options = JSON.stringify(options);
                $('#export-settings').val(options);
                $('#import-settings').val('');
                options = null;
            } catch (e) {
                console.warn('[LM] Settings export incomplete; no export produced.');
                try { if (window.toastr) toastr.warning(lmT(unavailable ? 'game1.export.unavailable' : 'game1.export.failed'), '', { timeOut: 15000, extendedTimeOut: 5000 }); } catch (eW) { }
            }
        }
    });

    window._lmCore_app_core = true;
})();
