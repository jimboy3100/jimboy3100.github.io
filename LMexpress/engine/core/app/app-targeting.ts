// @ts-check
/* app-targeting.js — Targeting and the related spectator and minimap actions (setFBIDs .. updateTarget).
 * Moved unchanged out of LMexpress/engine/core/app/app-chat-upload.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-audio.js, so the application object
 * keeps its member order.
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        /* ─── §4.20 Targeting & Spectator ─── */
        setFBIDs() {
            this.FacebookIDs = defaultmapsettings.FacebookIDs;
            return this.FacebookIDs;
        },
        setDebug() {
            if (/** @type {LmDebugSettings} */ ((defaultmapsettings) as LmDebugSettings).debug) {
                /** @type {LmDebugSettings} */ ((defaultmapsettings) as LmDebugSettings).debug = false
            } else {
                /** @type {LmDebugSettings} */ ((defaultmapsettings) as LmDebugSettings).debug = true
            }
        },
        /* top bar buttons set-fullSpectator / set-ingameSpectator, as the hotkeys */
        setFullSpectator() {
            return this.setShowFullSpectator();
        },
        setIngameSpectator() {
            var wasFull = window.lmSpecMode === 'full';
            LM._lmSpecSetMode(window.lmSpecMode === 'ingame' ? 'off' : 'ingame');
            if (wasFull && typeof lmWorldDom === 'function') lmWorldDom('specStatus');
        },
        setTargeting() {
            if (this.targetID) {
                this.targeting = !this.targeting;
                ogario.targeting = this.targeting;
                this.setTargetingInfo();
            }
        },
        setTargetingInfo() {
            if (this.targeting) {
                $('#set-targeting').addClass('active');
                $('#target-status').show();
                if (this.targetStatus != 2) {
                    $('#target-summary').show();
                }
            } else {
                $('#set-targeting').removeClass('active');
                $('#target-summary, #target-status').hide();
            }
        },
        cancelTargeting() {
            this.setTargetStatus(0);
        },
        setPrivateMiniMap() {
            if (!this.targetID) {
                return;
            }
            this.privateMiniMap = !this.privateMiniMap;
            if (this.privateMiniMap) {
                $('#set-private-minimap').addClass('active');
            } else {
                $('#set-private-minimap').removeClass('active');
            }
        },
        setTarget(id) {
            const userId = this.checkPlayerID(id);
            if (userId !== null && this.teamPlayers[userId]) {
                const teamPlayer = this.teamPlayers[userId];
                var prevTargetId = this.targetID;
                this.targetID = /** @type {number} */ ((teamPlayer.id) as number); /* the relay's teammate ids are numbers (app-ppv7.js) */
                if (this.targetID !== prevTargetId) {
                    this._targetRequestedSkin = '';
                    this.targetLbgpi = (teamPlayer.lbgpi !== undefined && teamPlayer.lbgpi !== null) ? teamPlayer.lbgpi : undefined;
                }
                this.updateTarget(teamPlayer.nick, teamPlayer.skinURL, teamPlayer.x, teamPlayer.y, teamPlayer.mass, teamPlayer.color, teamPlayer.lbgpi);
                if (!teamPlayer.alive) {
                    this.setTargetStatus(2);
                    return;
                }
                this.setTargetStatus(1);
            } else {
                this.setTargetStatus(0);
            }
        },
        setTargetStatus(type) {
            switch (type) {
                case 0:
                    this.targetStatus = 0;
                    this.targetID = 0;
                    this.targetNick = '';
                    this.targetSkinURL = '';
                    this._targetRequestedSkin = '';
                    this.targetLbgpi = undefined;
                    this.targeting = false;
                    ogario.targeting = false;
                    this.privateMiniMap = false;
                    $('#target-skin, #target-nick, #target-summary').hide();
                    $("#target-hud").hide();
                    $('#target-status').show().text(textLanguage.targetNotSet);
                    $('#target-panel-hud a').removeClass('active'); //$('#target-status').show().text('[' + textLanguage.targetNotSet + ']'), $('#target-panel-hud a').removeClass('active');
                    break;
                case 1:
                    this.targetStatus = 1;
                    if (!this.targeting) {
                        this.targeting = true;
                        ogario.targeting = true;
                        /* the target HUD only with Show targeting on (Settings): a later target change showed it again */
                        if (defaultmapsettings.showTargeting) $("#target-hud").show();
                        this.setTargetingInfo();
                    }
                    $('#target-skin, #target-nick, #target-status, #target-summary').show();
                    break;
                case 2:
                    //this.targetStatus = 2, $('#target-summary').hide(), $("#target-hud").show(), $('#target-status').show().text('[' + textLanguage.targetDead + ']'), i.resetTargetPosition();
                    this.targetStatus = 2;
                    $('#target-summary').hide();
                    if (defaultmapsettings.showTargeting) $("#target-hud").show();
                    $('#target-status').show().text('[' + Languageletter369 + ']');
                    ogario.resetTargetPosition();
            }
        },
        changeTarget() {
            var targetId = this.checkPlayerID(this.targetID);
            var list = this.teamPlayers || [];
            var firstAlive = null;
            var nextAlive = null;
            for (var i = 0; i < list.length; i++) {
                var tp = list[i];
                if (!tp || !tp.alive) continue;
                if (firstAlive === null) firstAlive = i;
                if (targetId !== null && i > targetId) {
                    nextAlive = i;
                    break;
                }
            }
            var chosen = nextAlive !== null ? nextAlive : firstAlive;
            if (chosen !== null && list[chosen]) {
                this.setTarget(list[chosen].id);
            } else {
                this.setTargetStatus(0);
            }
        },

        /*
         * Update the selected teammate target HUD and target coordinates.
         *
         * This method was still called by setTarget() and
         * updateTeamPlayerPosition(), but its implementation had been removed.
         */
        updateTarget(
            nick,
            skinUrl,
            x,
            y,
            mass,
            color,
            lbgpi
        ) {
            var safeX =
                Number(x);

            var safeY =
                Number(y);

            var safeMass =
                Number(mass);

            if (
                !Number.isFinite(
                    safeX
                )
            ) {
                safeX =
                    0;
            }

            if (
                !Number.isFinite(
                    safeY
                )
            ) {
                safeY =
                    0;
            }

            if (
                !Number.isFinite(
                    safeMass
                ) ||
                safeMass < 0
            ) {
                safeMass =
                    0;
            }

            /*
             * Keep the targeting vector used by the game renderer and HUD.
             */
            if (
                ogario &&
                typeof ogario
                    .setTargetPosition ===
                    'function'
            ) {
                ogario.setTargetPosition(
                    safeX,
                    safeY
                );
            }

            var safeNick =
                nick == null
                    ? ''
                    : String(nick);

            if (
                this.targetNick !==
                safeNick
            ) {
                this.targetNick =
                    safeNick;

                $('#target-nick')
                    .html(
                        this.escapeHTML(
                            safeNick
                        )
                    );
            }

            var safeColor =
                color ||
                '#000000';

            $('#target-skin')
                .css(
                    'background-color',
                    safeColor
                );

            /*
             * Resolve whichever skin-cache representation is currently ready.
             */
            var cachedSkin = null;
            /* the key loadSkin keeps it under (ogario/skinresolver.js: another spelling or a
             * copy of the same file is cached under its canonical URL) */
            var skinKeyUrl = skinUrl && this._lmSkinCacheKey ? this._lmSkinCacheKey(skinUrl) : skinUrl;
            if (skinUrl && this.customSkinsCache && !(this.customSkinsCache[skinKeyUrl + '_cached2'] || this.customSkinsCache[skinKeyUrl + '_cached'] || this.customSkinsCache[/** @type {string} */ ((skinKeyUrl) as string)])) {
                try {
                    var _resKey = window.LMSkinResolver && typeof window.LMSkinResolver.key === 'function' ? window.LMSkinResolver.key(skinUrl) : '';
                    if (_resKey) skinKeyUrl = _resKey;
                } catch (eR) { }
            }

            if (skinUrl) {
                cachedSkin =
                    this.customSkinsCache[skinKeyUrl + '_cached2'] ||
                    this.customSkinsCache[skinKeyUrl + '_cached'] ||
                    this.customSkinsCache[/** @type {string} */ ((skinKeyUrl) as string)] ||
                    null;
            }
            var blankSkinUrl = 'https://www.legendmod.ml/LMexpress/assets/icons/static/img/blank.png';
            var reqKey = /** @type {string} */ ((skinKeyUrl || skinUrl || '') as string);

            if (skinUrl && cachedSkin && !cachedSkin._failed) {
                var readySrc = /** @type {string} */ ((skinKeyUrl) as string);
                if ($('#target-skin img').attr('src') !== readySrc) {
                    $('#target-skin img').attr('src', readySrc);
                }
                if (typeof this._lmTouchSkin === 'function') this._lmTouchSkin(readySrc);
                this.targetSkinURL = skinUrl;
                this._targetRequestedSkin = '';
            } else if (skinUrl) {
                /* Track requested URL separately from targetSkinURL so position updates don't spam
                 * loadSkin or blank src mutations while loading/on cooldown; allow retry after backoff. */
                var pendingSet = this._pendingSkinLoads;
                var failedMap = this._failedSkinURLs;
                var isPending = !!(pendingSet && (pendingSet.has(reqKey) || pendingSet.has(skinUrl)));
                var failTime = failedMap ? (failedMap[reqKey] || failedMap[skinUrl]) : 0;
                var failRetries = (this._failedSkinRetries && (this._failedSkinRetries[reqKey] || this._failedSkinRetries[skinUrl])) || 0;
                var retryReady = !!(failTime && (Date.now() - failTime) >= Math.min(30000 * Math.pow(2, failRetries), 600000));
                if (!isPending && (this._targetRequestedSkin !== reqKey || retryReady) && (!failTime || retryReady)) {
                    this._targetRequestedSkin = reqKey;
                    if (typeof this.loadSkin === 'function') {
                        this.loadSkin(this.customSkinsCache, skinUrl);
                    }
                }
                if ($('#target-skin img').attr('src') !== blankSkinUrl) {
                    $('#target-skin img').attr('src', blankSkinUrl);
                }
                this.targetSkinURL = '';
            } else {
                if ($('#target-skin img').attr('src') !== blankSkinUrl) {
                    $('#target-skin img').attr('src', blankSkinUrl);
                }
                this.targetSkinURL = '';
                this._targetRequestedSkin = '';
            }

            $('#target-status')
                .text(
                    '[' +
                    this.shortMassFormat(
                        safeMass
                    ) +
                    ']'
                );

            var mapSector =
                this.calculateMapSector(
                    safeX,
                    safeY
                );

            var targetDistance =
                ogario &&
                Number.isFinite(
                    Number(
                        ogario
                            .targetDistance
                    )
                )
                    ? Number(
                        ogario
                            .targetDistance
                    )
                    : 0;

            var summaryHtml =
                textLanguage
                    .targetDistance +
                ': <span class="hud-main-color">' +
                targetDistance +
                ' [' +
                mapSector +
                ']</span>';

            if (
                ogario &&
                ogario.play
            ) {
                var playerMass =
                    Number(
                        ogario
                            .playerMass
                    );

                if (
                    !Number.isFinite(
                        playerMass
                    )
                ) {
                    playerMass =
                        0;
                }

                summaryHtml +=
                    ' | ' +
                    textLanguage
                        .targetMass +
                    ': <span class="hud-main-color">' +
                    this.shortMassFormat(
                        safeMass +
                        playerMass
                    ) +
                    '</span>';
            }

            /*
             * Preserve the optional source/quadrant information for callers
             * that supply lbgpi, without making it required.
             */
            if (
                lbgpi !==
                    undefined &&
                lbgpi !==
                    null
            ) {
                this.targetLbgpi =
                    lbgpi;
            }

            $('#target-summary')
                .html(
                    summaryHtml
                );

            if (
                this.targetStatus !==
                1
            ) {
                this.setTargetStatus(
                    1
                );
            }
        },
    });
    window._lmCore_app_targeting = true;
})();
