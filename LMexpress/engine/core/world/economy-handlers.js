// @ts-check
/* economy-handlers.js — Wallet, session stats, potions, boosts, quests, leaderboard, map flush/offset.
 * Extracted from LMexpress/engine/ogario.v4.js legendmod (updateWalletInfo..isInView).
 */
(function () {
    /** @typedef {HTMLElement & { _lmCardReady?: boolean, _lmBusy?: boolean }} LmShareBtn */
    /** @typedef {{ playersEaten?: number, topPosition?: number, finalPosition?: number, highestMass?: number, finalMass?: number, timeTotal?: number, longestTimeAlive?: number, timeInLeaderboard?: number, massConsumed?: number, foodEaten?: number, normalCellsEaten?: number, virusesEaten?: number }} LmSessionStats */
    var LM = window.legendmod = window.legendmod || /** @type {LmConnection} */ ({});
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(LM, {
        /** @param {Array<{ type?: number, productId: string, amount: number }>} items */
        updateWalletInfo(items) {
            for (var i = 0; i < items.length; i++) {
                var type = items[i].type;
                switch (type) {
                    case 1:
                        var name = items[i].productId;
                        switch (name) {
                            case "coin":
                                this.user.coins = items[i].amount;
                                $("#coins").html(`💰` + this.user.coins);
                                if (typeof window.updateShopLoginState === 'function') window.updateShopLoginState();
                                break;
                            case "dna":
                                this.user.dna = items[i].amount;
                                $("#dna").html(`🧬` + this.user.dna);
                                if (typeof window.updateShopLoginState === 'function') window.updateShopLoginState();
                                break;
                            case "create_skin_token":
                                this.user.skinCreateTokens = items[i].amount;
                                console.log("[LM] Skin creation tokens: " + items[i].amount);
                                break;
                            case "create_skin_token_for_vip_weekly":
                                this.user.skinCreateVIPTokens = items[i].amount;
                                console.log("[LM] VIP skin creation tokens: " + items[i].amount);
                                break;
                            default:
                                console.log("unknown item", items[i])
                        }
                        break;
                    case 2:
                        /*
                         * ═══════════════════════════════════════════════════════════
                         * NORMAL BOOST INVENTORY
                         * ═══════════════════════════════════════════════════════════
                         */

                        var boostWalletProductId =
                            String(
                                items[i]
                                    .productId ||
                                ''
                            );


                        var boostWalletAmount =
                            Math.max(
                                0,
                                Number(
                                    items[i]
                                        .amount
                                ) || 0
                            );


                        this.user
                            .boosts[
                                boostWalletProductId
                            ] =
                            boostWalletAmount;


                        if (
                            typeof window
                                .initBoostDropdown ===
                                'function'
                        ) {
                            window
                                .initBoostDropdown(
                                    true
                                );
                        }


                        /*
                         * Any open dedicated Boost Shop can now repaint immediately.
                         */
                        try {
                            document.dispatchEvent(
                                new CustomEvent(
                                    'lm-boost-inventory-updated',
                                    {
                                        detail: {
                                            productId:
                                                boostWalletProductId,

                                            amount:
                                                boostWalletAmount
                                        }
                                    }
                                )
                            );
                        } catch (
                            boostInventoryEventError
                        ) {
                        }


                        break;


                    case 3:
                        /*var name = items[i].productId;
                        if (name.includes && name.includes("_level_")) {
                          var level = name[name.length-1],
                              s = name.slice(0,name.length-1);
                          console.log(s, level)
                          if(level == "1") {
                            if(this.user.skins.hasOwnProperty(s+"2")) {break;}
                            if(this.user.skins.hasOwnProperty(s+"3")) {break;}
                          } else if(level == "2") {
                            if(this.user.skins.hasOwnProperty(s+"1")) {
                              //this.user.skins[name+"1"].disabled = true;
                              delete this.user.skins[s+"1"];}
                            if(this.user.skins.hasOwnProperty(s+"3")) {break;}
                          } else if(level == "3") {
                            if(this.user.skins.hasOwnProperty(s+"1")) {
                              //this.user.skins[name+"2"].disabled = true;
                              delete this.user.skins[s+"1"];}
                            if(this.user.skins.hasOwnProperty(s+"2")) {
                              //this.user.skins[name+"2"].disabled = true;
                              delete this.user.skins[s+"2"];}
                          }
                        }*/
                        var skin = this.getLink(items[i].productId);
                        if (skin) {
                            var url = this.urlReplaces.hasOwnProperty(skin[0]) ? this.urlReplaces[skin[0]] : skin[0],
                                pID = items[i].productId;
                            if (pID.includes("_level_") && this.user.skins.hasOwnProperty(skin[0])) {
                                if (Number(pID[pID.length - 1]) < Number(this.user.skins[skin[0]].productId[pID.length - 1])) {
                                    pID = this.user.skins[skin[0]].productId;
                                }
                            }
                            this.user.skins[skin[0]] = {
                                amount: items[i].amount,
                                type: skin[1],
                                url: url,
                                productId: pID
                            };
                            /* Also store by productId for fast ownership lookup */
                            this.user.skins[pID] = this.user.skins[skin[0]];
                        } else {
                            /* Fallback: getLink failed (skin not in VanillaSkinUrlMap)
                             * Store by productId anyway so ownership detection works */
                            var fbPID = items[i].productId;
                            this.user.skins[fbPID] = {
                                amount: items[i].amount,
                                type: 'premium',
                                url: '',
                                productId: fbPID
                            };

                        };
                        break;
                    case 4:
                        /*
                         * Activate each quest item once per connection. Every wallet
                         * update used to re-send activateQuest, and its own reply
                         * contains a wallet update (loop -> "too many operations").
                         */
                        if (!this._questActivationSent) this._questActivationSent = {};
                        var _questKey = items[i].productId || 'quest';
                        if (items[i].amount > 0) {
                            if (!this._questActivationSent[_questKey] && !this._lmLoginQuestActive) {
                                /* Only remember it if the request was actually sent. */
                                if (window.activateQuest() !== false) {
                                    this._questActivationSent[_questKey] = true;
                                }
                            }
                        } else {
                            /* Consumed: a later item (next day, New Quest purchase) activates again. */
                            delete this._questActivationSent[_questKey];
                        }
                        break;
                    case 5:
                        /*
                         * ═══════════════════════════════════════════════════════════
                         * RUSH BOOST INVENTORY
                         * ═══════════════════════════════════════════════════════════
                         */

                        var rushWalletProductId =
                            String(
                                items[i]
                                    .productId ||
                                ''
                            );


                        var rushWalletAmount =
                            Math.max(
                                0,
                                Number(
                                    items[i]
                                        .amount
                                ) || 0
                            );


                        this.user
                            .rushBoosts[
                                rushWalletProductId
                            ] =
                            rushWalletAmount;


                        try {
                            document.dispatchEvent(
                                new CustomEvent(
                                    'lm-rush-inventory-updated',
                                    {
                                        detail: {
                                            productId:
                                                rushWalletProductId,

                                            amount:
                                                rushWalletAmount
                                        }
                                    }
                                )
                            );
                        } catch (
                            rushInventoryEventError
                        ) {
                        }


                        break;
                    case 6:
                        this.user.potions[items[i].productId] = items[i].amount;
                        break;
                    case 7:
                        this.user.trophy = items[i].amount;
                        $("#trophy").html(`🏅` + this.user.trophy);
                        break;
                    case 8:
                        this.user.skinPieces[items[i].productId] = items[i].amount;
                        break;
                    case 9:
                        this.user.skipBrew[items[i].productId] = items[i].amount;
                        break;
                    case 10:
                        /* skin_create_token wallet type: create_skin_token */
                        if (items[i].productId === "create_skin_token") {
                            this.user.skinCreateTokens = items[i].amount;
                            console.log("[LM] Skin creation tokens: " + items[i].amount);
                        }
                        break;
                    case 11:
                        var skin = this.getLink(items[i].productId);
                        if (skin) {
                            var url = this.urlReplaces.hasOwnProperty(skin[0]) ? this.urlReplaces[skin[0]] : skin[0];
                            this.user.skins[skin[0]] = {
                                amount: items[i].amount,
                                type: skin[1],
                                url: url,
                                productId: items[i].productId
                            };
                            this.user.skins[items[i].productId] = this.user.skins[skin[0]];
                        } else {
                            var fbPID = items[i].productId;
                            this.user.skins[fbPID] = {
                                amount: items[i].amount,
                                type: 'premium',
                                url: '',
                                productId: fbPID
                            };
                        }
                        break;
                    case 12:
                        //this.user.gameContinueToken = items[i].amount;
                        break;
                    case 13:
                        var name = items[i].productId;
                        switch (name) {
                            case "arena_event_token":
                                //this.user.arenaEventToken = items[i].amount;
                                break;
                            case "season_token":
                                //this.user.seasonToken = items[i].amount;
                                break;
                            default:
                                console.log("unknown item", items[i])
                        }
                        break;
                    case 14:
                        //this.user.videoRewards = items[i].amount;
                        break;
                    default:
                        console.log("unknown item", items[i])
                }
            }
        },
        /** @param {LmSessionStats | null | undefined} u */
        showSessionStats(u) {
            /* no Game Over card for a death Replay Studio handles again to rebuild (lmReplayChatCut) */
            if (!u || window._lmReplayQuiet) return;
            if (window.LMEvents._has('gameStats')) {
                window.LMEvents.emit('gameStats', {
                    time: Date.now(), playersEaten: ~~/** @type {number} */ (u.playersEaten), topPosition: ~~/** @type {number} */ (u.topPosition), highestMass: ~~/** @type {number} */ (u.highestMass),
                    finalMass: ~~/** @type {number} */ (u.finalMass), secondsAlive: ~~/** @type {number} */ (u.timeTotal || u.longestTimeAlive)
                });
            }

            /* On Expanding Land, #main-panel must remain visible when showing game-over stats */
            if (
                typeof legendmod !== 'undefined' &&
                legendmod &&
                legendmod.serverType === 'expandingland'
            ) {
                $('#main-panel').stop(true, true).show();
            }

            /* Remove any previous modal */
            var old = document.getElementById('lm-gameover-modal');
            if (old) old.remove();

            /* Theme colors from user settings */
            /* the colours shown (a theme Dying Light shows for a while included) */
            var _ts = lmThemeEffective();
            var mc = _ts.menuMainColor || '#01d9cc';
            var pc = _ts.menuPanelColor || '#00243e';
            var pc2 = _ts.menuPanelColor2 || '#002f52';
            var tc = _ts.menuTextColor || '#ffffff';
            var tc2 = _ts.menuTextColor2 || '#8096a7';

            /* Format time helper */
            /** @param {number | string | null | undefined} secs */
            function fmtTime(secs) {
                if (!secs && secs !== 0) return '—';
                var s = parseInt(/** @type {string} */ (secs), 10);
                if (s < 60) return s + 's';
                var m = Math.floor(s / 60);
                var r = s % 60;
                return m + 'm ' + r + 's';
            }

            /* Format mass helper */
            /** @param {number | string | null | undefined} m */
            function fmtMass(m) {
                if (!m && m !== 0) return '0';
                m = parseInt(/** @type {string} */ (m), 10);
                /* Settings > Mass > Mass format Exact: the whole number on the card and its image too */
                if (defaultmapsettings.massFormat === 1) return m.toLocaleString();
                if (m >= 1000000) return (m / 1000000).toFixed(1) + 'M';
                if (m >= 10000) return (m / 1000).toFixed(1) + 'K';
                return m.toLocaleString();
            }

            /* Stat rows data */
            var stats = [
                { icon: '💀', k: 'finalMass', label: _lmTH('finalMass', ''),       value: fmtMass(u.finalMass),        accent: true },
                { icon: '👑', k: 'highestMass', label: _lmTH('highestMass', ''),     value: fmtMass(u.highestMass),       accent: true },
                { icon: '🏆', k: 'topPosition', label: _lmTH('topPosition', ''),     value: u.topPosition ? '#' + u.topPosition : '—' },
                { icon: '📍', k: 'finalPosition', label: _lmTH('finalPosition', ''),   value: u.finalPosition ? '#' + u.finalPosition : '—' },
                { icon: '⏱️', k: 'timeAlive', label: _lmTH('timeAlive', ''),       value: fmtTime(u.timeTotal || u.longestTimeAlive) },
                { icon: '📊', k: 'timeOnLb', label: _lmTH('timeOnLb', ''),       value: fmtTime(u.timeInLeaderboard) },
                { icon: '🍽️', k: 'massConsumed', label: _lmTH('massConsumed', ''),    value: fmtMass(u.massConsumed) },
                { icon: '🔵', k: 'foodEaten', label: _lmTH('foodEaten', ''),       value: (u.foodEaten || 0).toLocaleString() },
                { icon: '⚔️', k: 'playersEaten', label: _lmTH('playersEaten', ''),    value: (u.playersEaten || 0).toLocaleString() },
                { icon: '🟢', k: 'cellsEaten', label: _lmTH('cellsEaten', ''),      value: (u.normalCellsEaten || 0).toLocaleString() },
                { icon: '🦠', k: 'virusesEaten', label: _lmTH('virusesEaten', ''),    value: (u.virusesEaten || 0).toLocaleString() }
            ];

            /* who ate me, when known (lmKillerShown: the death recap's rule while it records eats) */
            var _lmK = this._lmKiller, _lmKS = lmKillerShown();
            if (_lmKS) {
                var _lmKName = _lmKS.virus ? _lmTH('game2.virus', '') : (_lmKS.nick ? application.escapeHTML(_lmKS.nick) : _lmTH('game2.unnamedCell', ''));
                stats.unshift({ icon: '\ud83d\udde1\ufe0f', k: 'eatenBy', label: _lmTH('eatenBy', ''), value: _lmKName + (_lmKS.virus || _lmKS.mass == null ? '' : ' (' + fmtMass(_lmKS.mass) + ')'), accent: true });
            }
            /* "Watch killer": only when the server sent the eating cell's id (lmKiller field 5) */
            var _lmKWatch = _lmK && Date.now() - _lmK.at < 15000 && _lmK.cellId && !_lmK.virus;
            /* the mass graph of the life that just ended, when it has enough points */
            var _lmGraph = window.application && application._lmMassHist && application._lmMassHist.length >= 3 ? application._lmMassHist.slice() : null;
            /* Build HTML */
            var rows = '';
            for (var i = 0; i < stats.length; i++) {
                var s = stats[i];
                var valColor = s.accent ? mc : tc;
                var delay = (i * 0.06).toFixed(2);
                rows += '<div class="lm-go-row" style="animation-delay:' + delay + 's">' +
                    '<span class="lm-go-icon">' + s.icon + '</span>' +
                    /* data-i18n: the card follows a language change while it is open */
                    '<span class="lm-go-label"' + (s.k ? ' data-i18n="' + s.k + '"' : '') + '>' + s.label + '</span>' +
                    '<span class="lm-go-value" style="color:' + valColor + '">' + s.value + '</span>' +
                    '</div>';
            }

            var html = '<div id="lm-gameover-modal" class="lm-modal-container" style="' +
                'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);' +
                'width:300px;max-width:calc(100vw - 16px);box-sizing:border-box;z-index:999990;pointer-events:auto;' +
                'animation:lmGoSlideIn 0.4s cubic-bezier(.22,1,.36,1) forwards;' +
                'opacity:0;font-family:inherit;">' +

                /* Card */
                '<div class="lm-go-card" style="' +
                'background:' + pc + ';border:1px solid ' + pc2 + ';' +
                'border-top:3px solid ' + mc + ';border-radius:var(--lm-radius,6px);' +
                /* never taller than the screen (a 915x412 phone): the card scrolls instead */
                'box-shadow:0 8px 32px rgba(0,0,0,0.5);overflow-x:hidden;overflow-y:auto;max-height:calc(100vh - 8px);box-sizing:border-box;">' +

                /* Header with close button */
                '<div style="' +
                'padding:12px 16px 8px;text-align:center;position:relative;' +
                'border-bottom:1px solid ' + pc2 + ';' +
                'background:linear-gradient(180deg,' + pc2 + ' 0%,' + pc + ' 100%);">' +
                '<div id="lm-go-close" style="' +
                'position:absolute;top:8px;right:12px;cursor:pointer;' +
                'font-size:18px;color:' + tc2 + ';line-height:1;' +
                'transition:color 0.15s;width:24px;height:24px;' +
                'display:flex;align-items:center;justify-content:center;' +
                'border-radius:var(--lm-radius-s,4px);background:rgba(255,255,255,0.05);"' +
                ' onmouseover="this.style.color=\'' + mc + '\';this.style.background=\'rgba(255,255,255,0.1)\'"' +
                ' onmouseout="this.style.color=\'' + tc2 + '\';this.style.background=\'rgba(255,255,255,0.05)\'"' +
                '>✕</div>' +
                '<div id="lm-go-copy" data-i18n-title="copyStats" title="' + _lmTH('copyStats', '') + '" style="' +
                'position:absolute;top:8px;left:12px;cursor:pointer;' +
                'font-size:13px;color:' + tc2 + ';line-height:1;' +
                'width:24px;height:24px;display:flex;align-items:center;justify-content:center;' +
                'border-radius:var(--lm-radius-s,4px);background:rgba(255,255,255,0.05);">📋</div>' +
                '<div id="lm-go-share" data-i18n-title="shareStats" title="' + _lmTH('shareStats', '') + '" style="' +
                'position:absolute;top:8px;left:40px;cursor:pointer;' +
                'font-size:13px;color:' + tc2 + ';line-height:1;' +
                'width:24px;height:24px;display:flex;align-items:center;justify-content:center;' +
                'border-radius:var(--lm-radius-s,4px);background:rgba(255,255,255,0.05);">\ud83d\udd17</div>' + // i18n-ok: an icon
                '<div id="lm-go-dlcard" data-i18n-title="game2.downloadCard" title="' + _lmTH('game2.downloadCard', '') + '" style="' +
                'position:absolute;top:8px;left:68px;cursor:pointer;' +
                'font-size:13px;color:' + tc2 + ';line-height:1;' +
                'width:24px;height:24px;display:flex;align-items:center;justify-content:center;' +
                'border-radius:var(--lm-radius-s,4px);background:rgba(255,255,255,0.05);">📸</div>' +
                '<div style="font-size:18px;font-weight:700;color:' + mc + ';letter-spacing:1px;text-transform:uppercase;">' +
                '☠️ ' + '<span data-i18n="gameOver">' + _lmTH('gameOver', '') + '</span></div>' +
                '</div>' +

                /* Stats */
                '<div style="padding:8px 12px 12px;">' + rows + '</div>' +
                (_lmKWatch ? '<div style="padding:0 12px 10px;text-align:center;"><button id="lm-go-watch" type="button" style="background:' + mc + ';color:var(--lm-btn-tc,#fff);border:0;border-radius:var(--lm-radius-s,4px);padding:5px 14px;font-size:12px;font-weight:700;cursor:pointer;">\ud83d\udc41\ufe0f <span data-i18n="watchKiller">' + _lmTH('watchKiller', '') + '</span></button></div>' : '') + // i18n-ok: an icon before the translated label
                (_lmGraph ? '<div style="padding:0 12px 12px;"><canvas id="lm-go-graph" width="276" height="60" style="width:276px;height:60px;display:block;max-width:100%;border-radius:var(--lm-radius-s,4px);background:rgba(0,0,0,0.2);"></canvas></div>' : '') +

                /* referral link (hidden on very small viewports to keep card compact); sharing the
                 * match card is the share icon in the header */
                '<div class="lm-go-extra">' +

                /* Referral / invite link */
                '<div style="padding:0 12px 10px;text-align:center;">' +
                '<div id="lm-go-reflink" style="' +
                'display:flex;align-items:center;gap:6px;background:rgba(0,0,0,0.2);' +
                'border-radius:var(--lm-radius-s,6px);padding:4px 8px;cursor:pointer;' +
                'transition:background 0.15s;" ' +
                'onmouseover="this.style.background=\'rgba(0,0,0,0.35)\'" ' +
                'onmouseout="this.style.background=\'rgba(0,0,0,0.2)\'">' +
                '<span style="font-size:11px;">🔗</span>' +
                '<input id="lm-go-refurl" readonly style="' +
                'flex:1;background:transparent;border:0;color:' + tc2 + ';' +
                'font-size:10px;font-family:monospace;cursor:pointer;outline:0;' +
                'overflow:hidden;text-overflow:ellipsis;" value="">' +
                '<span style="font-size:10px;color:' + mc + ';font-weight:700;white-space:nowrap;" data-i18n="game2.copy">' + _lmTH('game2.copy', '') + '</span>' +
                '</div></div>' +
                '</div>' + /* close .lm-go-extra */

                '</div></div>';

            /* Dismiss helper */
            function dismissGameOver() {
                var el = document.getElementById('lm-gameover-modal');
                if (!el) return;
                el.style.animation = 'lmGoSlideOut 0.3s ease forwards';
                setTimeout(function () { if (el && el.parentNode) el.parentNode.removeChild(el); }, 350);
            }

            /* Inject keyframes if not yet */
            if (!document.getElementById('lm-go-keyframes')) {
                var style = document.createElement('style');
                style.id = 'lm-go-keyframes';
                style.textContent =
                    '@keyframes lmGoSlideIn{from{opacity:0;transform:translate(-50%,-50%) scale(0.92)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}' +
                    '@keyframes lmGoSlideOut{from{opacity:1;transform:translate(-50%,-50%) scale(1)}to{opacity:0;transform:translate(-50%,-50%) scale(0.92)}}' +
                    '@keyframes lmGoRowIn{from{opacity:0;transform:translateX(20px)}to{opacity:1;transform:translateX(0)}}' +
                    /* i18n-ok: CSS */ '.lm-go-row{display:flex;align-items:center;padding:4px 4px;border-radius:var(--lm-radius-s,4px);' +
                    'animation:lmGoRowIn 0.35s ease forwards;opacity:0;transition:background 0.15s}' +
                    '.lm-go-row:hover{background:rgba(255,255,255,0.05)}' +
                    '.lm-go-icon{font-size:14px;width:24px;text-align:center;flex-shrink:0}' +
                    /* i18n-ok: CSS */ '.lm-go-label{flex:1;font-size:11px;color:' + tc2 + ';padding-left:6px}' +
                    '.lm-go-value{font-size:13px;font-weight:700;text-align:right;min-width:60px}' +
                    '@media(max-height:500px){.lm-go-extra{display:none}.lm-go-row{padding:2px 4px}}';
                document.head.appendChild(style);
            }

            /* Inject into DOM */
            var container = document.createElement('div');
            container.innerHTML = html;
            var modal = /** @type {HTMLElement} */ (container.firstChild);
            document.body.appendChild(modal);
            /* Death recap (LMexpress/modules/deathrecap.js): the last 20 s beside the card */
            try { if (window.LMDeathRecap) LMDeathRecap.card(modal, { mc: mc, pc: pc, pc2: pc2, tc: tc, tc2: tc2 }); } catch (e) { }

            if (_lmGraph) {
                try {
                    var gc = /** @type {HTMLCanvasElement} */ (document.getElementById('lm-go-graph')), gx = /** @type {CanvasRenderingContext2D} */ (gc.getContext('2d'));
                    var gw = gc.width, gh = gc.height, gmax = 1;
                    for (var gi = 0; gi < _lmGraph.length; gi++) if (_lmGraph[gi] > gmax) gmax = _lmGraph[gi];
                    gx.beginPath();
                    for (gi = 0; gi < _lmGraph.length; gi++) {
                        var px = gi / (_lmGraph.length - 1) * (gw - 2) + 1, py = gh - 2 - _lmGraph[gi] / gmax * (gh - 14);
                        if (gi) gx.lineTo(px, py); else gx.moveTo(px, py);
                    }
                    gx.strokeStyle = mc; gx.lineWidth = 1.5; gx.stroke();
                    gx.lineTo(gw - 1, gh - 1); gx.lineTo(1, gh - 1); gx.closePath();
                    gx.globalAlpha = 0.18; gx.fillStyle = mc; gx.fill(); gx.globalAlpha = 1;
                    gx.fillStyle = tc2; gx.font = '10px sans-serif'; gx.textAlign = 'right';
                    gx.fillText(fmtMass(gmax), gw - 4, 10);
                } catch (e) { }
            }
            this._lmRefreshBestRow = function () {
                var md = document.getElementById('lm-gameover-modal');
                var card = md && md.querySelector('.lm-go-card');
                if (!card) return;
                var nb = window.application && application._lmNewBest;
                var fresh = nb && Date.now() - (nb.at || 0) < 8000;
                var b = (fresh && (/** @type {LmNewBest} */ (nb)).best) || _lmPersonalBests().best;
                if (!b || !b.g) return;
                var row = document.getElementById('lm-go-best');
                if (!row) {
                    row = document.createElement('div');
                    row.id = 'lm-go-best';
                    row.style.cssText = 'padding:0 12px 10px;font-size:11px;text-align:center;color:' + tc2 + ';';
                    card.appendChild(row);
                }
                var rec = fresh && ((/** @type {LmNewBest} */ (nb)).mass || (/** @type {LmNewBest} */ (nb)).time);
                row.textContent = (rec ? '\ud83c\udfc5 ' + ((/** @type {LmNewBest} */ (nb)).mass && (/** @type {LmNewBest} */ (nb)).time ? lmT('game2.newBestBoth') : ((/** @type {LmNewBest} */ (nb)).mass ? lmT('game2.newBestMass') : lmT('game2.newBestTime'))) + ' \u00b7 ' : '') +
                    lmT('game2.allTime', [fmtMass(b.m), fmtTime(Math.round(b.t / 1000)), b.g]);
                row.style.color = rec ? mc : tc2;
            };
            this._lmRefreshBestRow();
            /* Attach close button click */
            var closeBtn = document.getElementById('lm-go-close');
            if (closeBtn) closeBtn.addEventListener('click', function(e) { e.stopPropagation(); dismissGameOver(); });
            var watchBtn = document.getElementById('lm-go-watch'), _lmGoWatchSelf = this;
            if (watchBtn) watchBtn.addEventListener('click', function (e) { e.stopPropagation(); if (_lmGoWatchSelf._lmWatchKiller()) dismissGameOver(); });
            var copyBtn = document.getElementById('lm-go-copy');
            if (copyBtn) copyBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                var lines = [];
                var rowsEl = modal.querySelectorAll('.lm-go-row');
                for (var ri = 0; ri < rowsEl.length; ri++) {
                    var lb = rowsEl[ri].querySelector('.lm-go-label'), vl = rowsEl[ri].querySelector('.lm-go-value');
                    if (lb && vl) lines.push(lb.textContent + ': ' + vl.textContent);
                }
                var text = 'Legend Mod - ' + window.lmT('gameOver') + '\n' + lines.join('\n');
                /** @param {boolean} ok */
                var done = function (ok) { if (window.toastr) ok ? toastr.success(_lmTH('copyStats', '') + ' ✓') : toastr.warning(_lmTH('game2.copyFailed', '')); };
                try {
                    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
                    else done(false);
                } catch (err) { done(false); }
            });
            /* Share (the one share button; there was also a "Share match card" button): the match card
             * image with the text and your link through the phone/browser share sheet, the text and
             * link alone where files cannot be shared, else a tweet in a new tab. Cancelling the sheet
             * is no error. Saving the image is the camera icon. */
            /** @type {LmShareBtn | null} */
            var shareBtn = document.getElementById('lm-go-share');
            /* The share sheet needs the tap itself (a browser refuses it a moment later, Safari at
             * once), so the card is drawn before: while the Game Over card is shown, just after it
             * has appeared (a tap before that waits for it). One share at a time: the button waits
             * until the sheet is closed. When the sheet refuses (other than the player cancelling),
             * nothing else opens by itself (a second sheet or a tweet without a tap is blocked):
             * the next tap tries the text and the link, then a tweet. The card then stays until it
             * is closed (no auto-dismiss after a tap on Share). */
            var shareCard = /** @type {File | null} */ (null), shareStep = 0, cardState = 0, cardWait = /** @type {Array<() => void>} */ ([]);
            var canShareFile = !!((/** @type {Partial<Navigator>} */ (navigator)).share && (/** @type {Partial<Navigator>} */ (navigator)).canShare && typeof File === 'function');
            /** @param {() => void} cb */
            var drawCard = function (cb) {
                if (cardState === 2) { cb(); return; }
                cardWait.push(cb);
                if (cardState === 1) return;
                cardState = 1;
                _lmRenderMatchCard(function (blob) {
                    try { shareCard = blob ? new File([blob], 'legend-mod-match.png', { type: 'image/png' }) : null; } catch (err) { shareCard = null; }
                    cardState = 2;
                    /* readable flag only (the tests wait for it instead of a fixed delay) */
                    if (shareBtn) shareBtn._lmCardReady = true;
                    var w = cardWait;
                    cardWait = [];
                    w.forEach(function (f) { f(); });
                });
            };
            if (shareBtn && canShareFile) setTimeout(function () { if ((/** @type {LmShareBtn} */ (shareBtn)).isConnected) drawCard(function () { }); }, 300);
            if (shareBtn) shareBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                if ((/** @type {LmShareBtn} */ (shareBtn))._lmBusy) return;
                /* no auto-dismiss while the card is drawn and the sheet is open */
                if (goSelf && goSelf._gameOverDismissTimer) { clearTimeout(goSelf._gameOverDismissTimer); goSelf._gameOverDismissTimer = null; }
                var where = '';
                try { where = [$('#region').val() === 'Private' ? '' : $('#region option:selected').text(), $('#gamemode option:selected').text()].map(function (v) { return String(v || '').trim(); }).filter(Boolean).join(' '); } catch (err) { }
                var text = (where ? lmT('game2.shareTextOn', [fmtMass(u.highestMass || u.finalMass), fmtTime(u.timeTotal || u.longestTimeAlive || 0), where.slice(0, 60)]) : lmT('game2.shareText', [fmtMass(u.highestMass || u.finalMass), fmtTime(u.timeTotal || u.longestTimeAlive || 0)])) + ' - Legend Mod';
                var _sNick = '';
                try { _sNick = String($('#nick').val() || '').trim().replace(/[^A-Za-z0-9_\-]/g, '').slice(0, 30); } catch(e2) {}
                var url = 'https://www.legendmod.ml/' + (_sNick ? '?ref=' + _sNick : '');
                var tweet = function () { window.open('https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(url), '_blank', 'noopener'); };
                /* i18n-ok: Legend Mod is the name */ var data = { title: 'Legend Mod - ' + lmT('game2.matchCompleteTitle'), text: text, url: url };
                /* tapped before the card is ready: it is finished first (the browser still counts
                 * the tap for a moment; a refusal goes to the text and link on the next tap) */
                if (shareStep === 0 && canShareFile && cardState !== 2) {
                    (/** @type {LmShareBtn} */ (shareBtn))._lmBusy = true;
                    (/** @type {LmShareBtn} */ (shareBtn)).style.opacity = '0.5';
                    drawCard(function () { (/** @type {LmShareBtn} */ (shareBtn))._lmBusy = false; openSheet(); });
                    return;
                }
                openSheet();
                function openSheet() {
                var withFile = /** @type {ShareData | null} */ (null);
                if (shareStep === 0 && shareCard) {
                    try { if (navigator.canShare({ files: [shareCard] })) withFile = { title: data.title, text: data.text, url: data.url, files: [shareCard] }; } catch (err) { withFile = null; }
                }
                var sheet = withFile || (shareStep <= 1 && (/** @type {Partial<Navigator>} */ (navigator)).share ? data : null);
                if (!sheet) { tweet(); return; }
                var done = function () { (/** @type {LmShareBtn} */ (shareBtn))._lmBusy = false; (/** @type {LmShareBtn} */ (shareBtn)).style.opacity = ''; };
                /** @param {unknown} err */
                var refused = function (err) {
                    done();
                    /* i18n-ok: AbortError is an error name */ if (err && (/** @type {{ name?: unknown }} */ (err)).name === 'AbortError') return;
                    shareStep = withFile ? 1 : 2;
                    if (window.toastr) toastr.info(lmT('pkg.hf.shareAgain'));
                };
                (/** @type {LmShareBtn} */ (shareBtn))._lmBusy = true;
                (/** @type {LmShareBtn} */ (shareBtn)).style.opacity = '0.5';
                try {
                    var pr = navigator.share(sheet);
                    if (pr && typeof pr.then === 'function') pr.then(done, refused);
                    else done();
                } catch (err) { refused(err); }
                }
            });

            /* ═══ MATCH CARD RENDERER ═══ */
            /* Generates a branded 1200×630 canvas image with player stats */
            /** @param {(blob: Blob | null, canvas?: HTMLCanvasElement) => void} callback */
            function _lmRenderMatchCard(callback) {
                var W = 1200, H = 630;
                var c = document.createElement('canvas');
                c.width = W; c.height = H;
                var ctx = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));

                /* Background gradient */
                var bg = ctx.createLinearGradient(0, 0, W, H);
                bg.addColorStop(0, '#0a1628');
                bg.addColorStop(0.5, '#0d2137');
                bg.addColorStop(1, '#0a1628');
                ctx.fillStyle = bg;
                ctx.fillRect(0, 0, W, H);

                /* Subtle grid pattern */
                ctx.strokeStyle = 'rgba(1,217,204,0.04)';
                ctx.lineWidth = 1;
                for (var gx = 0; gx < W; gx += 40) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
                for (var gy = 0; gy < H; gy += 40) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }

                /* Top accent bar */
                var accent = ctx.createLinearGradient(0, 0, W, 0);
                accent.addColorStop(0, mc);
                accent.addColorStop(1, '#7c3aed');
                ctx.fillStyle = accent;
                ctx.fillRect(0, 0, W, 5);

                /* "LEGEND MOD" header */
                ctx.fillStyle = mc;
                ctx.font = 'bold 18px "Segoe UI", Arial, sans-serif';
                ctx.textAlign = 'center';
                ctx.letterSpacing = '4px';
                ctx.fillText('☠ LEGEND MOD', W / 2, 50);

                /* "MATCH COMPLETE" title */
                ctx.fillStyle = '#ffffff';
                ctx.font = 'bold 42px "Segoe UI", Arial, sans-serif';
                ctx.letterSpacing = '2px';
                ctx.fillText(lmT('game2.matchComplete'), W / 2, 100);

                /* Divider line */
                var divGrad = ctx.createLinearGradient(200, 0, W - 200, 0);
                divGrad.addColorStop(0, 'rgba(1,217,204,0)');
                divGrad.addColorStop(0.5, mc);
                divGrad.addColorStop(1, 'rgba(1,217,204,0)');
                ctx.fillStyle = divGrad;
                ctx.fillRect(200, 118, W - 400, 2);

                /* Stat cards — 2×2 grid */
                var cardStats = [
                    { label: window.lmT('highestMass'), value: fmtMass((/** @type {LmSessionStats} */ (u)).highestMass || (/** @type {LmSessionStats} */ (u)).finalMass), icon: '👑' },
                    { label: lmT('game2.bestRank'), value: (/** @type {LmSessionStats} */ (u)).topPosition ? '#' + (/** @type {LmSessionStats} */ (u)).topPosition : '—', icon: '🏆' },
                    { label: lmT('game2.survival'), value: fmtTime((/** @type {LmSessionStats} */ (u)).timeTotal || (/** @type {LmSessionStats} */ (u)).longestTimeAlive || 0), icon: '⏱️' },
                    { label: lmT('game2.eliminations'), value: String((/** @type {LmSessionStats} */ (u)).playersEaten || 0), icon: '⚔️' }
                ];

                var cardW = 240, cardH = 150, gapX = 40, gapY = 30;
                var startX = (W - (cardW * 2 + gapX)) / 2;
                var startY = 150;

                for (var ci = 0; ci < 4; ci++) {
                    var col = ci % 2, row = Math.floor(ci / 2);
                    var cx = startX + col * (cardW + gapX);
                    var cy = startY + row * (cardH + gapY);

                    /* Card background */
                    ctx.fillStyle = 'rgba(0,36,62,0.7)';
                    _lmRoundRect(ctx, cx, cy, cardW, cardH, 10);
                    ctx.fill();

                    /* Card border */
                    ctx.strokeStyle = 'rgba(1,217,204,0.2)';
                    ctx.lineWidth = 1;
                    _lmRoundRect(ctx, cx, cy, cardW, cardH, 10);
                    ctx.stroke();

                    /* Icon */
                    ctx.font = '28px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
                    ctx.textAlign = 'center';
                    ctx.fillText(cardStats[ci].icon, cx + cardW / 2, cy + 40);

                    /* Value */
                    ctx.fillStyle = mc;
                    ctx.font = 'bold 36px "Segoe UI", Arial, sans-serif';
                    ctx.fillText(cardStats[ci].value, cx + cardW / 2, cy + 85);

                    /* Label */
                    ctx.fillStyle = '#8096a7';
                    ctx.font = '14px "Segoe UI", Arial, sans-serif';
                    ctx.fillText(cardStats[ci].label, cx + cardW / 2, cy + 115);
                }

                /* Additional stats row */
                var extraStats = [
                    { label: window.lmT('foodEaten'), value: String((/** @type {LmSessionStats} */ (u)).foodEaten || 0) },
                    { label: window.lmT('massConsumed'), value: fmtMass((/** @type {LmSessionStats} */ (u)).massConsumed || 0) },
                    { label: window.lmT('virusesEaten'), value: String((/** @type {LmSessionStats} */ (u)).virusesEaten || 0) }
                ];
                var extraY = startY + 2 * (cardH + gapY) + 10;
                var extraW = (cardW * 2 + gapX) / 3 - 10;
                for (var ei = 0; ei < 3; ei++) {
                    var ex = startX + ei * (extraW + 15);
                    ctx.fillStyle = 'rgba(0,36,62,0.5)';
                    _lmRoundRect(ctx, ex, extraY, extraW, 50, 6);
                    ctx.fill();
                    ctx.fillStyle = '#8096a7';
                    ctx.font = '11px "Segoe UI", Arial, sans-serif';
                    ctx.textAlign = 'center';
                    ctx.fillText(extraStats[ei].label, ex + extraW / 2, extraY + 18);
                    ctx.fillStyle = '#ffffff';
                    ctx.font = 'bold 18px "Segoe UI", Arial, sans-serif';
                    ctx.fillText(extraStats[ei].value, ex + extraW / 2, extraY + 40);
                }

                /* "Can you beat my score?" */
                ctx.fillStyle = '#ffffff';
                ctx.font = 'italic 22px "Segoe UI", Arial, sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(lmT('game2.beatMyScore'), W / 2, H - 70);

                /* Bottom bar with URL */
                ctx.fillStyle = 'rgba(0,0,0,0.3)';
                ctx.fillRect(0, H - 45, W, 45);
                var urlGrad = ctx.createLinearGradient(0, 0, W, 0);
                urlGrad.addColorStop(0, mc);
                urlGrad.addColorStop(1, '#7c3aed');
                ctx.fillStyle = urlGrad;
                ctx.fillRect(0, H - 45, W, 2);

                ctx.fillStyle = mc;
                ctx.font = 'bold 16px "Segoe UI", Arial, sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('www.legendmod.ml', W / 2, H - 16);

                /* Convert to blob and callback */
                try {
                    c.toBlob(function (blob) {
                        callback(blob, c);
                    }, 'image/png');
                } catch (err) {
                    callback(null, c);
                }
            }

            /* Rounded rect helper (no built-in roundRect in older Chrome) */
            /**
             * @param {CanvasRenderingContext2D} ctx
             * @param {number} x
             * @param {number} y
             * @param {number} w
             * @param {number} h
             * @param {number} r
             */
            function _lmRoundRect(ctx, x, y, w, h, r) {
                ctx.beginPath();
                ctx.moveTo(x + r, y);
                ctx.lineTo(x + w - r, y);
                ctx.quadraticCurveTo(x + w, y, x + w, y + r);
                ctx.lineTo(x + w, y + h - r);
                ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
                ctx.lineTo(x + r, y + h);
                ctx.quadraticCurveTo(x, y + h, x, y + h - r);
                ctx.lineTo(x, y + r);
                ctx.quadraticCurveTo(x, y, x + r, y);
                ctx.closePath();
            }

            /* Download card button (📸 icon in header) */
            /** @type {LmShareBtn | null} */
            var dlCardBtn = document.getElementById('lm-go-dlcard');
            if (dlCardBtn) dlCardBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                /* one save at a time, as Share: a quick second tap while the image is encoded saved it twice */
                if ((/** @type {LmShareBtn} */ (dlCardBtn))._lmBusy) return;
                if (goSelf && goSelf._gameOverDismissTimer) { clearTimeout(goSelf._gameOverDismissTimer); goSelf._gameOverDismissTimer = null; }
                (/** @type {LmShareBtn} */ (dlCardBtn))._lmBusy = true;
                (/** @type {LmShareBtn} */ (dlCardBtn)).style.opacity = '0.5';
                _lmRenderMatchCard(function (blob) {
                    (/** @type {LmShareBtn} */ (dlCardBtn))._lmBusy = false;
                    (/** @type {LmShareBtn} */ (dlCardBtn)).style.opacity = '';
                    if (!blob) { if (window.toastr) toastr.warning(_lmTH('game2.cardFailed', '')); return; }
                    var url = URL.createObjectURL(blob);
                    var a = document.createElement('a');
                    a.href = url;
                    a.download = 'legend-mod-match-' + Date.now() + '.png';
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
                    if (window.toastr) toastr.success(_lmTH('game2.cardDownloaded', '') + ' 📸');
                });
            });

            /* Referral / invite link: populate and wire up */
            var refLinkEl = document.getElementById('lm-go-reflink');
            var refUrlEl = /** @type {HTMLInputElement | null} */ (document.getElementById('lm-go-refurl'));
            if (refLinkEl && refUrlEl) {
                /* Build referral URL using player nick or a generated ID */
                var _refNick = '';
                try { _refNick = String($('#nick').val() || '').trim().replace(/[^A-Za-z0-9_\-]/g, '').slice(0, 30); } catch(e) {}
                if (!_refNick) _refNick = 'player' + Math.floor(Math.random() * 90000 + 10000);
                var _refUrl = 'https://www.legendmod.ml/?ref=' + _refNick;
                refUrlEl.value = _refUrl;
                refLinkEl.addEventListener('click', function(e) {
                    e.stopPropagation();
                    try {
                        if (navigator.clipboard && navigator.clipboard.writeText) {
                            navigator.clipboard.writeText(_refUrl).then(function() {
                                if (window.toastr) toastr.success(_lmTH('game2.inviteCopiedShare', ''));
                            }, function() {
                                (/** @type {HTMLInputElement} */ (refUrlEl)).select();
                                document.execCommand('copy');
                                if (window.toastr) toastr.success(_lmTH('game2.inviteCopied', '') + ' 🔗');
                            });
                        } else {
                            (/** @type {HTMLInputElement} */ (refUrlEl)).select();
                            document.execCommand('copy');
                            if (window.toastr) toastr.success(_lmTH('game2.inviteCopied', '') + ' 🔗');
                        }
                    } catch(err) {
                        (/** @type {HTMLInputElement} */ (refUrlEl)).select();
                        try { document.execCommand('copy'); } catch(e2) {}
                    }
                });
            }

            /* Auto-dismiss after 12 seconds. Cancel the previous modal's timer so it
             * does not close this one early (dismissGameOver looks the modal up by id).
             * Interaction with share/download buttons clears this timer. */
            if (this._gameOverDismissTimer) clearTimeout(this._gameOverDismissTimer);
            var goSelf = this;
            /* The main player died while Multibox units still play: the card (screen centre, top
             * z-index) sat over the unit being controlled and took its aim and clicks for 12 s.
             * As after a respawn (app-menu.js spawn): the mouse goes through to the game, its close
             * button stays clickable, and it closes after 3 s. */
            var goUnits = typeof lmMbLiving === 'function' && lmMbLiving() - (lmMbAlive(window.legendmod) ? 1 : 0) > 0;
            if (goUnits) {
                modal.style.pointerEvents = 'none';
                if (closeBtn) closeBtn.style.pointerEvents = 'auto';
            }
            this._gameOverDismissTimer = setTimeout(function () {
                goSelf._gameOverDismissTimer = null;
                dismissGameOver();
            }, goUnits ? 3000 : 12000);
        },
        /** @param {Array<{ eventId?: string, nextAvailableInSeconds?: number | string } | null | undefined> | null | undefined} event */
        updateEvents(event) {
            /*
             * Preserve server-authoritative timed-event state.
             *
             * GameConfiguration tells us:
             *     WHAT the event means
             *
             * Server protobuf tells us:
             *     WHEN it becomes available
             */

            if (
                !Array.isArray(
                    event
                )
            ) {
                event = [];
            }


            if (
                !window
                    ._lmTimedEventState
            ) {
                window
                    ._lmTimedEventState =
                    Object.create(
                        null
                    );
            }


            var receivedAt =
                Date.now();


            for (
                var i = 0;
                i < event.length;
                i++
            ) {
                var e =
                    event[i];


                if (
                    !e ||
                    !e.eventId
                ) {
                    continue;
                }


                var eventId =
                    e.eventId;


                var seconds =
                    Math.max(
                        0,
                        Number(
                            e
                                .nextAvailableInSeconds
                        ) || 0
                    );


                var milliseconds =
                    seconds *
                    1000;


                window
                    ._lmTimedEventState[
                        eventId
                    ] = {
                        eventId:
                            eventId,

                        nextAvailableInSeconds:
                            seconds,

                        receivedAt:
                            receivedAt,

                        readyAt:
                            receivedAt +
                            milliseconds,

                        raw:
                            e
                    };


                switch (
                    eventId
                ) {
                    case 'dailyQuest':

                        if (
                            window
                                .dailyQuestTimer
                        ) {
                            clearTimeout(
                                window
                                    .dailyQuestTimer
                            );
                        }


                        window
                            .dailyQuestTimer =
                            setTimeout(
                                function () {
                                    if (
                                        typeof window
                                            .questActivationReq ===
                                            'function'
                                    ) {
                                        window
                                            .questActivationReq();
                                    }
                                },
                                milliseconds
                            );

                        break;


                    case 'hourlyBonus':

                        window
                            .hourlyBonusFinalTimer =
                            receivedAt +
                            milliseconds;


                        if (
                            window
                                .coinsTimer
                        ) {
                            clearTimeout(
                                window
                                    .coinsTimer
                            );
                        }


                        window
                            .coinsTimer =
                            setTimeout(
                                function () {
                                    if (
                                        typeof window
                                            .autocoins ===
                                            'function'
                                    ) {
                                        window
                                            .autocoins();
                                    }
                                },
                                milliseconds
                            );

                        break;


                    case 'potionSkipBrew':

                        /*
                         * Generic event state only.
                         *
                         * Exact potion pricing comes from:
                         *
                         *     potionId
                         *     +
                         *     slot
                         *     +
                         *     secondsRemaining
                         *
                         * through getAgarPotionInfo().
                         */
                        break;


                    default:

                        /*
                         * Keep unknown future events in _lmTimedEventState.
                         * Do not throw them away just because LM has no
                         * dedicated UI yet.
                         */
                        break;
                }
            }


            try {
                document.dispatchEvent(
                    new CustomEvent(
                        'lm-timed-events-updated',
                        {
                            detail:
                                window
                                    ._lmTimedEventState
                        }
                    )
                );
            } catch (
                eventDispatchError
            ) {
            }
        },


        freeCoinTimeLeft() {
            /*
             * Existing compatibility API returns milliseconds.
             */

            if (
                window
                    .hourlyBonusFinalTimer
            ) {
                var delta =
                    window
                        .hourlyBonusFinalTimer -
                    Date.now();


                return (
                    delta > 0
                        ? delta
                        : 0
                );
            }


            var state =
                window
                    ._lmTimedEventState &&
                window
                    ._lmTimedEventState
                    .hourlyBonus;


            if (
                state &&
                state.readyAt
            ) {
                return Math.max(
                    0,
                    state.readyAt -
                    Date.now()
                );
            }


            return 0;
        },


        /** @param {{ productId?: string, slot?: number | string, status?: number | string, secondsRemaining?: number | string } | null | undefined} s */
        newPotion(s) {
            if (
                !s ||
                !this.user
            ) {
                return;
            }


            if (
                !this.user
                    .potionsStatus
            ) {
                this.user
                    .potionsStatus =
                    {};
            }


            var productId =
                s.productId ||
                '';


            var slot =
                parseInt(
                    /** @type {string} */ (s.slot),
                    10
                );


            if (
                !slot ||
                slot < 1 ||
                slot > 3
            ) {
                return;
            }


            var status =
                Number(
                    s.status
                ) || 0;


            var secondsRemaining =
                Math.max(
                    0,
                    Number(
                        s
                            .secondsRemaining
                    ) || 0
                );


            var receivedAt =
                Date.now();


            var readyAt =
                receivedAt +
                secondsRemaining *
                1000;


            var expires =
                new Date(
                    readyAt
                );


            var potionKey =
                'potion' +
                slot;


            this.user
                .potionsStatus[
                    potionKey
                ] = {
                    type:
                        productId,

                    productId:
                        productId,

                    status:
                        status,

                    slot:
                        slot,

                    secondsRemaining:
                        secondsRemaining,

                    receivedAt:
                        receivedAt,

                    readyAt:
                        readyAt,

                    expires:
                        expires,

                    raw:
                        s
                };


            $(
                '#' +
                potionKey +
                ' img'
            )
                .attr(
                    'src',
                    'https://www.legendmod.ml/LMexpress/assets/icons/' +
                    productId +
                    '.png'
                );


            if (
                status === 1
            ) {
                $(
                    '#' +
                    potionKey +
                    ' img'
                )
                    .css(
                        'border-color',
                        'red'
                    );


                $(
                    '#' +
                    potionKey +
                    ' div'
                )
                    .css(
                        'border-color',
                        'red'
                    )
                    .text(
                        'brew'
                    );


                /* the one autobrew path (the setting, the login gate, never while another slot
                 * brews); _lmArmPotionTimer below calls it again when a running brew ends */
                this.autobrew();
            }


            if (
                status === 2
            ) {
                /*
                 * Compatibility mirror only.
                 *
                 * Per-slot readyAt is authoritative from now on.
                 */
                this.user
                    .brewingEnd =
                    expires;


                $(
                    '#' +
                    potionKey +
                    ' img'
                )
                    .css(
                        'border-color',
                        'yellow'
                    );


                $(
                    '#' +
                    potionKey +
                    ' div'
                )
                    .css(
                        'border-color',
                        'yellow'
                    )
                    .text(
                        expires
                            .toTimeString()
                            .replace(
                                /^(\d{2}:\d{2}).*/,
                                '$1'
                            )
                    );
            }


            if (
                status === 3
            ) {
                this.user
                    .brewedSlots =
                    (
                        Number(
                            this.user
                                .brewedSlots
                        ) || 0
                    ) +
                    1;


                $(
                    '#' +
                    potionKey +
                    ' img'
                )
                    .css(
                        'border-color',
                        'green'
                    );


                $(
                    '#' +
                    potionKey +
                    ' div'
                )
                    .css(
                        'border-color',
                        'green'
                    )
                    .text(
                        'open'
                    );
            }


            /*
             * Recompute rather than blindly decrementing.
             */
            var occupiedCount =
                Object.keys(
                    this.user
                        .potionsStatus
                )
                    .length;


            this.user
                .emptySlots =
                Math.max(
                    0,
                    3 -
                    occupiedCount
                );


            this._lmArmPotionTimer();


            try {
                document.dispatchEvent(
                    new CustomEvent(
                        'lm-potions-updated',
                        {
                            detail:
                                this.user
                                    .potionsStatus
                        }
                    )
                );
            } catch (
                potionEventError
            ) {
            }
        },


        /*
         * The one autobrew timer of both potion packets. The server sends nothing when a brew
         * ends, so only this timer promotes the expired brewing slot to status 3 and calls
         * autobrew(). It is re-armed from every slot after each potion packet: a packet about
         * another slot (a new potion after a game) must not leave a brewing slot without it.
         */
        _lmArmPotionTimer() {
            if (
                window
                    .autobrewTimer
            ) {
                clearTimeout(
                    window
                        .autobrewTimer
                );

                window
                    .autobrewTimer =
                    null;
            }


            var earliestBrewingReadyAt = 0;
            var armStatuses = (this.user && this.user.potionsStatus) || {};
            var armKeys = Object.keys(armStatuses);
            for (var ai = 0; ai < armKeys.length; ai++) {
                var armPotion = armStatuses[armKeys[ai]];
                var armReadyAt = armPotion && armPotion.status === 2 ? Number(armPotion.readyAt) || 0 : 0;
                if (armReadyAt > 0 && (!earliestBrewingReadyAt || armReadyAt < earliestBrewingReadyAt)) {
                    earliestBrewingReadyAt = armReadyAt;
                }
            }


            if (
                earliestBrewingReadyAt
            ) {
                window
                    .autobrewTimer =
                    setTimeout(
                        function () {
                            /*
                             * Locally promote any expired brewing slots
                             * from status=2 to status=3 ("open").
                             *
                             * The server does not push a status-change
                             * packet when brewing finishes.
                             */
                            var promoted =
                                false;


                            /*
                             * A slot that still brews after this one (two brews at once: a manual
                             * brew or the server's list) gets its own timer below; autobrew()
                             * returns early while it brews, so no packet would re-arm it.
                             */
                            var stillBrewing =
                                false;


                            window
                                .autobrewTimer =
                                null;


                            var promoteNow =
                                Date.now();


                            var statuses =
                                (
                                    LM && /* local LM; window.LM is only a UI stub */
                                    LM.user &&
                                    LM.user
                                        .potionsStatus
                                ) ||
                                {};


                            var keys =
                                Object.keys(
                                    statuses
                                );


                            for (
                                var pi = 0;
                                pi <
                                    keys.length;
                                pi++
                            ) {
                                var pk =
                                    keys[pi];


                                var pv =
                                    statuses[pk];


                                if (
                                    !pv ||
                                    pv.status !==
                                        2
                                ) {
                                    continue;
                                }


                                var pReadyAt =
                                    Number(
                                        pv.readyAt
                                    ) || 0;


                                if (
                                    pReadyAt >
                                        promoteNow
                                ) {
                                    stillBrewing =
                                        true;
                                }


                                if (
                                    pReadyAt > 0 &&
                                    pReadyAt <=
                                        promoteNow
                                ) {
                                    pv.status = 3;

                                    promoted =
                                        true;


                                    /*
                                     * Update legacy DOM.
                                     */
                                    $(
                                        '#' +
                                        pk +
                                        ' img'
                                    )
                                        .css(
                                            'border-color',
                                            'green'
                                        );


                                    $(
                                        '#' +
                                        pk +
                                        ' div'
                                    )
                                        .css(
                                            'border-color',
                                            'green'
                                        )
                                        .text(
                                            'open'
                                        );
                                }
                            }


                            if (
                                promoted
                            ) {
                                try {
                                    document
                                        .dispatchEvent(
                                            new CustomEvent(
                                                'lm-potions-updated',
                                                {
                                                    detail:
                                                        statuses
                                                }
                                            )
                                        );
                                } catch (
                                    promoteEventErr
                                ) {
                                }
                            }


                            if (
                                LM && /* local LM; window.LM is only a UI stub */
                                typeof LM
                                    .autobrew ===
                                    'function'
                            ) {
                                LM
                                    .autobrew();
                            }


                            /*
                             * Only a slot whose end is still ahead is timed again (expired
                             * ones were promoted above, so this never re-fires at 0 ms);
                             * nothing left brewing keeps the old behaviour: no timer.
                             */
                            if (
                                stillBrewing &&
                                LM &&
                                typeof LM
                                    ._lmArmPotionTimer ===
                                    'function'
                            ) {
                                LM
                                    ._lmArmPotionTimer();
                            }
                        },
                        Math.max(
                            0,
                            earliestBrewingReadyAt -
                            Date.now()
                        )
                    );
            } else {
                /*
                 * No brew currently active.
                 * Check whether an obtained potion should now be started.
                 */
                window
                    .autobrewTimer =
                    setTimeout(
                        function () {
                            if (
                                LM && /* local LM; window.LM is only a UI stub */
                                typeof LM
                                    .autobrew ===
                                    'function'
                            ) {
                                LM
                                    .autobrew();
                            }
                        },
                        3000
                    );
            }
        },


        /** @param {Array<{ productId?: string, slot?: number | string, status?: number | string, secondsRemaining?: number | string } | null | undefined> | null | undefined} slots */
        updatePotions(slots) {
            if (
                !Array.isArray(
                    slots
                ) ||
                !this.user
            ) {
                return;
            }


            if (
                !this.user
                    .potionsStatus
            ) {
                this.user
                    .potionsStatus =
                    {};
            }


            var empty = [
                'potion1',
                'potion2',
                'potion3'
            ];


            this.user
                .brewedSlots =
                0;


            var now =
                Date.now();


            var earliestBrewingReadyAt =
                0;


            for (
                var i = 0;
                i < slots.length;
                i++
            ) {
                var s =
                    slots[i];


                if (!s) {
                    continue;
                }


                var slot =
                    parseInt(
                        /** @type {string} */ (s.slot),
                        10
                    );


                if (
                    !slot ||
                    slot < 1 ||
                    slot > 3
                ) {
                    continue;
                }


                var potionKey =
                    'potion' +
                    slot;


                var emptyIndex =
                    empty.indexOf(
                        potionKey
                    );


                if (
                    emptyIndex !== -1
                ) {
                    empty.splice(
                        emptyIndex,
                        1
                    );
                }


                var productId =
                    s.productId ||
                    '';


                var status =
                    Number(
                        s.status
                    ) || 0;


                var secondsRemaining =
                    Math.max(
                        0,
                        Number(
                            s
                                .secondsRemaining
                        ) || 0
                    );


                var readyAt =
                    now +
                    secondsRemaining *
                    1000;


                var expires =
                    new Date(
                        readyAt
                    );


                this.user
                    .potionsStatus[
                        potionKey
                    ] = {
                        type:
                            productId,

                        productId:
                            productId,

                        status:
                            status,

                        slot:
                            slot,

                        secondsRemaining:
                            secondsRemaining,

                        receivedAt:
                            now,

                        readyAt:
                            readyAt,

                        expires:
                            expires,

                        raw:
                            s
                    };


                $(
                    '#' +
                    potionKey +
                    ' img'
                )
                    .attr(
                        'src',
                        'https://www.legendmod.ml/LMexpress/assets/icons/' +
                        productId +
                        '.png'
                    );


                if (
                    status === 1
                ) {
                    $(
                        '#' +
                        potionKey +
                        ' img'
                    )
                        .css(
                            'border-color',
                            'red'
                        );


                    $(
                        '#' +
                        potionKey +
                        ' div'
                    )
                        .css(
                            'border-color',
                            'red'
                        )
                        .text(
                            'brew'
                        );
                }


                if (
                    status === 2
                ) {
                    /*
                     * The server does not push a separate status-change
                     * when a brew finishes. If the timer has already expired,
                     * promote to status=3 locally so the UI, autobrew, and
                     * economy panel all see "open".
                     */
                    if (
                        readyAt > 0 &&
                        readyAt <=
                            now
                    ) {
                        status = 3;

                        this.user
                            .potionsStatus[
                                potionKey
                            ].status =
                            3;

                    } else {
                        if (
                            !earliestBrewingReadyAt ||
                            readyAt <
                                earliestBrewingReadyAt
                        ) {
                            earliestBrewingReadyAt =
                                readyAt;
                        }


                        $(
                            '#' +
                            potionKey +
                            ' img'
                        )
                            .css(
                                'border-color',
                                'yellow'
                            );


                        $(
                            '#' +
                            potionKey +
                            ' div'
                        )
                            .css(
                                'border-color',
                                'yellow'
                            )
                            .text(
                                expires
                                    .toTimeString()
                                    .replace(
                                        /^(\d{2}:\d{2}).*/,
                                        '$1'
                                    )
                            );
                    }
                }


                if (
                    status === 3
                ) {
                    this.user
                        .brewedSlots++;


                    $(
                        '#' +
                        potionKey +
                        ' img'
                    )
                        .css(
                            'border-color',
                            'green'
                        );


                    $(
                        '#' +
                        potionKey +
                        ' div'
                    )
                        .css(
                            'border-color',
                            'green'
                        )
                        .text(
                            'open'
                        );
                }
            }


            this.user
                .emptySlots =
                empty.length;


            /*
             * Remove slots no longer present in the authoritative server list.
             */
            for (
                var e = 0;
                e < empty.length;
                e++
            ) {
                var emptyPotion =
                    empty[e];


                delete this.user
                    .potionsStatus[
                        emptyPotion
                    ];


                $(
                    '#' +
                    emptyPotion +
                    ' img'
                )
                    .attr(
                        'src',
                        'https://www.legendmod.ml/LMexpress/assets/icons/potion_empty.png'
                    )
                    .css(
                        'border-color',
                        'grey'
                    );


                $(
                    '#' +
                    emptyPotion +
                    ' div'
                )
                    .css(
                        'border-color',
                        'grey'
                    )
                    .text(
                        'empty'
                    );
            }


            /*
             * Keep legacy property for old callers.
             * Never use this value for deciding a particular slot's readiness.
             */
            this.user
                .brewingEnd =
                earliestBrewingReadyAt
                    ? new Date(
                        earliestBrewingReadyAt
                    )
                    : new Date(
                        0
                    );


            this._lmArmPotionTimer();


            try {
                document.dispatchEvent(
                    new CustomEvent(
                        'lm-potions-updated',
                        {
                            detail:
                                this.user
                                    .potionsStatus
                        }
                    )
                );
            } catch (
                potionEventError
            ) {
            }
        },


        autobrew() {
            if (
                !defaultmapsettings
                    .autobrewing ||
                /* any login session: agar.io Facebook/Google, Expanding Land Discord/Google/Facebook
                 * (agar-auth.js; a guest has none) */
                typeof window
                    ._lmHasLoginSession !==
                    'function' ||
                !window
                    ._lmHasLoginSession()
            ) {
                return;
            }


            var statuses =
                (
                    LM.user &&
                    LM.user
                        .potionsStatus
                ) ||
                {};


            var values =
                Object.values(
                    statuses
                );


            /*
             * Never begin another brew if one slot is still brewing.
             */
            for (
                var runningIndex = 0;
                runningIndex <
                    values.length;
                runningIndex++
            ) {
                var runningPotion =
                    values[
                        runningIndex
                    ];


                if (
                    runningPotion &&
                    runningPotion.status ===
                        2 &&
                    Number(
                        runningPotion
                            .readyAt
                    ) >
                        Date.now()
                ) {
                    return;
                }
            }


            /*
             * Start the first unbrewed potion.
             */
            for (
                var i = 0;
                i < values.length;
                i++
            ) {
                var potion =
                    values[i];


                if (
                    potion &&
                    potion.status ===
                        1
                ) {
                    if (
                        typeof window
                            .brewPotion ===
                            'function'
                    ) {
                        window
                            .brewPotion(
                                potion.slot
                            );
                    }

                    break;
                }
            }
        },


        getPotionForOpen() {
            if (
                /* any login session: agar.io Facebook/Google, Expanding Land Discord/Google/Facebook
                 * (agar-auth.js; a guest has none) */
                typeof window
                    ._lmHasLoginSession !==
                    'function' ||
                !window
                    ._lmHasLoginSession()
            ) {
                return;
            }


            var now =
                Date.now();


            var statuses =
                (
                    LM.user &&
                    LM.user
                        .potionsStatus
                ) ||
                {};


            var values =
                Object.values(
                    statuses
                );


            for (
                var i = 0;
                i < values.length;
                i++
            ) {
                var potion =
                    values[i];


                if (!potion) {
                    continue;
                }


                var readyAt =
                    Number(
                        potion
                            .readyAt
                    ) || 0;


                if (
                    !readyAt &&
                    potion.expires &&
                    typeof potion
                        .expires
                        .getTime ===
                        'function'
                ) {
                    readyAt =
                        potion
                            .expires
                            .getTime();
                }


                var slotReady =
                    potion.status ===
                        3 ||
                    (
                        potion.status ===
                            2 &&
                        readyAt > 0 &&
                        readyAt <=
                            now
                    );


                if (
                    slotReady
                ) {
                    if (
                        typeof window
                            .openPotion ===
                            'function'
                    ) {
                        window
                            .openPotion(
                                potion.slot,
                                false
                            );
                    }

                    break;
                }
            }
        },

        /** @param {Array<{ key?: number, valueString?: string, valueInt32?: number }>} s */
        updateUserSettings(s) {
            for (var i = 0; i < s.length; i++) {
                var key = s[i].key;
                switch (key) {
                    case 1:
                        var skinVal = s[i].valueString || '';
                        // Guard: if we recently sent an equip (opcode 80), and the
                        // server's opcode 81 response has a DIFFERENT skin, this is
                        // a stale response from the login settings sync racing
                        // against our equip request. Skip the overwrite and re-send.
                        var recentEquipAge = (window._lmSkinEquipTime) ? (Date.now() - window._lmSkinEquipTime) : Infinity;
                        var weJustEquipped = window._lmSkinEquipId && recentEquipAge < 10000;

                        if (weJustEquipped && skinVal !== window._lmSkinEquipId) {
                            /*
                             * Ignore an older server settings value while the requested skin
                             * is pending, but NEVER send another equip request from inside
                             * the server-response handler.
                             *
                             * Calling changeSkin() here creates an opcode 80 → opcode 81 →
                             * changeSkin() feedback loop and continuously resets
                             * _lmSkinEquipTime, preventing the 10s expiry from ever firing.
                             */
                            var mismatchLogTime = Date.now();
                            if (!window._lmLastSkinMismatchLogAt || mismatchLogTime - window._lmLastSkinMismatchLogAt >= 1000) {
                                window._lmLastSkinMismatchLogAt = mismatchLogTime;
                                console.warn('[SKIN] Ignoring stale server skin response. Server=' + skinVal + ', pending=' + window._lmSkinEquipId + ', elapsed=' + recentEquipAge + 'ms. No recursive resend.');
                            }
                            break;
                        }

                        // Server confirmed our skin (or no recent equip) — accept it
                        if (weJustEquipped && skinVal === window._lmSkinEquipId) {
                            console.log('[SKIN] Server confirmed equip: ' + skinVal + ' (' + recentEquipAge + 'ms)');
                            window._lmSkinEquipId = null;
                            window._lmSkinEquipTime = 0;
                            window._lmLastSkinMismatchLogAt = 0;
                        }

                        window.serverEquippedSkinId = skinVal;
                        /* Expanding Land: the join packet (<%skin>nick) and the own-skin lookup read
                         * UserVanillaSkin, which only the agar.io raw login parse set. Custom skins: none,
                         * the server applies the equipped one when the join carries no skin. */
                        if (LM.isLegendWorld || this.serverType === 'expandingland') {
                            var _elVs = String(skinVal).replace(/^skin_/, '').replace(/\W+/g, '');
                            window.UserVanillaSkin = (_elVs && _elVs !== 'empty' && _elVs.indexOf('custom') === -1) ? _elVs : null;
                        }
                        if (!skinVal || skinVal === 'skin_empty') {
                            localStorage.removeItem('equippedSkinId');
                            localStorage.removeItem('equippedSkinImage');
                        } else {
                            localStorage.setItem('equippedSkinId', skinVal);
                        }
                        if (typeof window.updateEquippedSkinUI === 'function') {
                            try { window.updateEquippedSkinUI(); } catch (e) { }
                        }
                        try { _lmVanillaPreviewSync(); } catch (e) { }
                        break;
                    case 2:
                        //stop moving on relise (1,0)
                        break;
                    case 3:
                        //direction on touch (1,0)
                        break;
                    case 4:
                        //touch button position (string)
                        break;
                    case 5:
                        //show mass (1,0)
                        break;
                    case 6:
                        //show arrow(to cursor) (1,0)
                        break;
                    case 7:
                        //dark theme (1,0)
                        break;
                    case 8:
                        //show level (1,0)
                        break;
                    case 9:
                        //language (string)
                        break;
                    case 10:
                        //game sounds (1,0)
                        break;
                    case 11:
                        //menu sounds (1,0)
                        break;
                    case 12:
                        //show quest (1,0)
                        break;
                    case 13:
                        //show quest (1,0)
                        this.user.showOnline = s[i].valueInt32; //FIX IT
                        break;
                    default:
                        console.log("unknown settings", s[i])
                }
            }
        },
        urlReplaces: {},
        /**
         * @param {string} url
         * @param {string} name
         * @param {(img: HTMLImageElement) => void} callback
         * @param {number=} tryIndex
         */
        getImg(url, name, callback, tryIndex) {
            const app = this;
            /* the places to try come from LMexpress/engine/skinresolver.js, the same list loadSkin uses (it
             * used to turn any failed legendmod.ml URL into a vanilla skin URL by file name only) */
            var res = _lmSkinRes().resolve(url);
            var cands = res && res.cands && res.cands.length ? res.cands : [url];
            var at = tryIndex || 0;
            var src = cands[at] || url;
            var img = new Image();
            /* same rules as loadSkin's network path (see there): imgur and www.legendmod.ml
             * support CORS; jimboy3100.github.io is requested on www.legendmod.ml directly */
            var isCorsBlocked = src.includes('agario.miniclippt.com');
            if (isCorsBlocked) {
                img.referrerPolicy = 'no-referrer';
            } else {
                img.crossOrigin = 'anonymous';
                if (src.includes('imgur.com')) img.referrerPolicy = 'no-referrer';
            }
            img.setAttribute("alt", name);
            img.onload = function () {
                if ((/** @type {HTMLImageElement} */ (this)).complete && (/** @type {HTMLImageElement} */ (this)).width && (/** @type {HTMLImageElement} */ (this)).height) {
                    callback(img);
                }
            };
            img.onerror = function () {
                var newURL = cands[at + 1];
                if (!newURL) {
                    if (application.brokenSkins && !application.brokenSkins.hasOwnProperty(url)) {
                        application.brokenSkins[url] = 1;
                    }
                    return null;
                }
                app.urlReplaces[url] = newURL;
                if (app.user && app.user.skins && app.user.skins[url]) {
                    app.user.skins[url].url = newURL;
                }
                app.getImg(url, name, callback, at + 1);
                return newURL;
            };
            img.src = src.indexOf('https://jimboy3100.github.io/') === 0
                ? 'https://www.legendmod.ml/' + src.slice('https://jimboy3100.github.io/'.length)
                : src;
        },
        /**
         * @param {string | null | undefined} link
         * @returns {[string, string] | void}
         */
        getLink(link) {
            var type = "premium";
            if (link != null) {

                if ((/** @type {{ includes?: unknown }} */ (/** @type {unknown} */ (link))).includes && link.includes("custom_")) {
                    type = "custom";
                    return [window.LM_CUSTOM_SKINS_CDN + "/" + link + ".png", type];
                } else if ((/** @type {{ includes?: unknown }} */ (/** @type {unknown} */ (link))).includes && link.includes("_level_")) {
                    type = "potion";
                    /* the configuration's picture (VanillaSkinUrlMap), else the base skin's name (LMexpress/engine/skinresolver.js) */
                    return [_lmSkinRes().idUrl(link) || _lmSkinRes().level(link), type];
                } else if (window.VanillaSkinUrlMap) {
                    var mapKey = link.replace('skin_', '%');
                    var mapUrl = window.VanillaSkinUrlMap[mapKey]
                        || window.VanillaSkinUrlMap[mapKey.toLowerCase()]
                        || window.VanillaSkinUrlMap[link]
                        || window.VanillaSkinUrlMap[link.toLowerCase()];
                    if (mapUrl) { return [mapUrl, type]; }
                }
            }
        },
        createSkinsHTML() {
            const s = this.user.skins;
            $("#player-skins").html(``);
            /* Image callbacks of an earlier call must not append after this clear. */
            var app = this;
            var gen = this._skinsHtmlGen = (this._skinsHtmlGen || 0) + 1;
            /** @param {HTMLImageElement} img */
            var callback = function (img) {
                if (gen !== app._skinsHtmlGen) return;
                (/** @type {{ style: unknown }} */ (/** @type {unknown} */ (img))).style = "display:inline-block;width:100px;height:100px;border-radius: 50px;";
                $("#player-skins").append(img);
            };
            var seen = /** @type {Record<string, boolean>} */ ({});
            var seenUrl = /** @type {Record<string, boolean>} */ ({});
            for (var [key, value] of Object.entries(s)) {
                if (!value || !value.productId) continue;
                /* Skip duplicates (skins are dual-keyed by URL and productId; a replaced
                 * lower level keeps its old productId key but has the same url) */
                if (seen[value.productId]) continue;
                seen[value.productId] = true;
                if (value.url && seenUrl[value.url]) continue;
                if (value.url) seenUrl[value.url] = true;
                if (value.url) {
                    this.getImg(value.url, value.productId, callback);
                }
            }
        },
        /*
         * ═══════════════════════════════════════════════════════════════
         * ACTIVE BOOSTS
         * ═══════════════════════════════════════════════════════════════
         *
         * LIVE SERVER:
         *
         *      productId
         *      expiresInSeconds
         *
         * GAMECONFIGURATION:
         *
         *      type
         *      multiplier
         *      configured duration
         *
         * Do not derive XP/Mass type from the first character anymore.
         */
        /** @param {Array<{ productId?: string | number, expiresInSeconds?: number | string, _lmExpiresAt?: number | string } | null | undefined> | null | undefined} items */
        displayActiveBoosts(items) {
            $('#xp-active')
                .empty();


            $('#mass-active')
                .empty();


            $('#coin-active')
                .empty();


            if (
                !Array.isArray(
                    items
                )
            ) {
                items = [];
            }


            window._lmActiveBoosts =
                Object.create(
                    null
                );


            var receivedAt =
                Date.now();


            for (
                var i = 0;
                i < items.length;
                i++
            ) {
                var item =
                    items[i];


                if (
                    !item ||
                    !item.productId
                ) {
                    continue;
                }


                var productId =
                    String(
                        item.productId
                    );


                var info =
                    typeof window
                        .getAgarBoostInfo ===
                        'function'
                        ? window
                            .getAgarBoostInfo(
                                productId
                            )
                        : null;


                var secondsRemaining =
                    Math.max(
                        0,
                        Number(
                            item
                                .expiresInSeconds
                        ) ||
                        0
                    );


                var expiresAt =
                    Number(item._lmExpiresAt) > 0
                        ? Number(item._lmExpiresAt)
                        : receivedAt +
                            secondsRemaining *
                            1000;


                var displayName =
                    typeof window
                        .formatAgarProduct ===
                        'function'
                        ? window
                            .formatAgarProduct(
                                productId,
                                1
                            )
                        : productId;


                var remainingText =
                    typeof window
                        .formatAgarDurationSeconds ===
                        'function'
                        ? window
                            .formatAgarDurationSeconds(
                                secondsRemaining,
                                true
                            )
                        : (
                            secondsRemaining +
                            's'
                        );


                var displayText =
                    displayName +
                    ' \u2014 ' +
                    remainingText +
                    ' remaining';


                var boostType =
                    info &&
                    info.type
                        ? String(
                            info.type
                        )
                            .toLowerCase()
                        : '';


                /*
                 * Save server state regardless of whether this client knows
                 * how to render a newly introduced product.
                 */
                window
                    ._lmActiveBoosts[
                        productId
                    ] = {
                        productId:
                            productId,

                        type:
                            boostType ||
                            null,

                        multiplier:
                            info
                                ? (
                                    Number(
                                        info.multiplier
                                    ) ||
                                    1
                                )
                                : 1,

                        configuredDurationMins:
                            info
                                ? (
                                    Number(
                                        info.durationMins
                                    ) ||
                                    0
                                )
                                : 0,

                        expiresInSeconds:
                            secondsRemaining,

                        receivedAt:
                            receivedAt,

                        expiresAt:
                            expiresAt,

                        displayName:
                            displayName,

                        config:
                            info,

                        raw:
                            item
                    };


                if (
                    boostType ===
                    'xp'
                ) {
                    $('#xp-active')
                        .text(
                            displayText
                        );


                    continue;
                }


                if (
                    boostType ===
                    'mass'
                ) {
                    $('#mass-active')
                        .text(
                            displayText
                        );


                    continue;
                }


                /*
                 * coin-active is retained for compatibility with older
                 * server products, but it is NOT classified as an XP/Mass
                 * gameplay boost.
                 */
                if (
                    boostType ===
                    'coin'
                ) {
                    $('#coin-active')
                        .text(
                            displayText
                        );


                    continue;
                }


                /*
                 * Unknown future product:
                 *
                 * retain state, but never invent gameplay semantics.
                 */
                console.warn(
                    '[LM BOOST] Active product has no configured boost type:',
                    productId,
                    item
                );
            }


            /*
             * The remaining time is written once per server message; repaint it
             * from expiresAt every 30 s and drop boosts that have run out.
             */
            if (window._lmBoostTicker) {
                clearInterval(window._lmBoostTicker);
                window._lmBoostTicker = null;
            }
            if (Object.keys(window._lmActiveBoosts).length) {
                var boostTickerApp = this;
                window._lmBoostTicker = setInterval(function () {
                    var tickList = [];
                    var tickNow = Date.now();
                    var tickActive = window._lmActiveBoosts || {};
                    for (var tickId in tickActive) {
                        var tickExpiresAt = Number(tickActive[tickId] && tickActive[tickId].expiresAt) || 0;
                        var tickLeft = Math.ceil((tickExpiresAt - tickNow) / 1000);
                        /* Carry the exact expiry: rebuilding it from the rounded-up seconds
                         * pushed it up to 1 s later on every 30 s tick. */
                        if (tickLeft > 0) tickList.push({ productId: tickId, expiresInSeconds: tickLeft, _lmExpiresAt: tickExpiresAt });
                    }
                    boostTickerApp.displayActiveBoosts(tickList);
                }, 30000);
            }


            /*
             * Wallet/active state may have changed.
             *
             * initBoostDropdown() itself avoids unnecessary DOM rebuilding.
             */
            if (
                typeof window
                    .initBoostDropdown ===
                    'function'
            ) {
                try {
                    window
                        .initBoostDropdown(
                            false
                        );
                } catch (
                    boostSelectorError
                ) {
                    console.warn(
                        '[LM BOOST] Could not refresh configured boost selector:',
                        boostSelectorError
                    );
                }
            }


            try {
                document.dispatchEvent(
                    new CustomEvent(
                        'lm-active-boosts-updated',
                        {
                            detail:
                                window
                                    ._lmActiveBoosts
                        }
                    )
                );
            } catch (
                boostEventError
            ) {
            }
        },


        /*
         * ═══════════════════════════════════════════════════════════════
         * ACTIVE QUESTS
         * ═══════════════════════════════════════════════════════════════
         *
         * LIVE SERVER:
         *
         *      type
         *      goal
         *      expiresInSeconds
         *
         * GAMECONFIGURATION / Visual - Quests:
         *
         *      questType
         *      description
         *      serverConversionDivisor
         *
         * No manual /60 conversion.
         * No quest-specific numeric conversion in LM.
         */
        /** @param {Array<{ type?: string, goal?: number | string, progress?: number | string, expiresInSeconds?: number | string, _lmExpiresAt?: number | string } | null | undefined> | null | undefined} items */
        displayActiveQuests(items) {
            var questContainer =
                $('#quest-active');


            questContainer
                .empty();


            if (
                !Array.isArray(
                    items
                )
            ) {
                items = [];
            }


            window._lmActiveQuests =
                [];


            /* Stop the previous repaint ticker before the empty-list return: once every
             * quest has run out it must not keep firing empty updates every 30 s. */
            if (window._lmQuestTicker) {
                clearInterval(window._lmQuestTicker);
                window._lmQuestTicker = null;
            }


            if (
                items.length ===
                0
            ) {
                try {
                    document.dispatchEvent(
                        new CustomEvent(
                            'lm-active-quests-updated',
                            {
                                detail:
                                    window
                                        ._lmActiveQuests
                            }
                        )
                    );
                } catch (
                    emptyQuestEventError
                ) {
                }


                return;
            }


            var receivedAt =
                Date.now();


            for (
                var i = 0;
                i < items.length;
                i++
            ) {
                var item =
                    items[i];


                if (
                    !item ||
                    !item.type
                ) {
                    continue;
                }


                var type =
                    String(
                        item.type
                    );


                var visual =
                    typeof window
                        .getAgarVisualQuest ===
                        'function'
                        ? window
                            .getAgarVisualQuest(
                                type
                            )
                        : null;


                /*
                 * GameConfiguration owns conversion.
                 */
                var divisor =
                    visual
                        ? Number(
                            visual
                                .serverConversionDivisor
                        )
                        : 1;


                if (
                    !Number.isFinite(
                        divisor
                    ) ||
                    divisor <= 0
                ) {
                    divisor =
                        1;
                }


                var rawGoal =
                    Number(
                        item.goal
                    );


                if (
                    !Number.isFinite(
                        rawGoal
                    )
                ) {
                    rawGoal =
                        0;
                }


                var displayGoal =
                    rawGoal /
                    divisor;


                /*
                 * Keep valid fractional conversions while removing
                 * floating-point garbage.
                 */
                var nearestInteger =
                    Math.round(
                        displayGoal
                    );


                if (
                    Math.abs(
                        displayGoal -
                        nearestInteger
                    ) <
                    0.000001
                ) {
                    displayGoal =
                        nearestInteger;
                } else {
                    displayGoal =
                        Math.round(
                            displayGoal *
                            100
                        ) /
                        100;
                }


                var secondsRemaining =
                    Math.max(
                        0,
                        Number(
                            item
                                .expiresInSeconds
                        ) ||
                        0
                    );


                /* The ticker below carries the exact expiry (_lmExpiresAt): rebuilding it from
                 * whole seconds lost up to 1 s on every 30 s repaint. */
                var expiresAt =
                    Number(item._lmExpiresAt) > 0
                        ? Number(item._lmExpiresAt)
                        : receivedAt +
                            secondsRemaining *
                            1000;


                var remainingText =
                    typeof window
                        .formatAgarDurationSeconds ===
                        'function'
                        ? window
                            .formatAgarDurationSeconds(
                                secondsRemaining,
                                true
                            )
                        : (
                            secondsRemaining +
                            's'
                        );


                var description =
                    '';


                /*
                 * Prefer the exact configured user-facing description.
                 */
                if (
                    visual &&
                    visual.description
                ) {
                    description =
                        String(
                            visual.description
                        );


                    if (
                        description.indexOf(
                            '{0}'
                        ) !== -1
                    ) {
                        description =
                            description.replace(
                                /\{0\}/g,
                                String(
                                    displayGoal
                                )
                            );
                    } else {
                        description +=
                            ' ' +
                            displayGoal;
                    }

                } else {
                    /*
                     * Generic fallback only.
                     *
                     * Do not duplicate a second hardcoded quest catalogue.
                     */
                    var readableType =
                        type
                            .replace(
                                /_/g,
                                ' '
                            )
                            .replace(
                                /\b\w/g,
                                function (
                                    character
                                ) {
                                    return character
                                        .toUpperCase();
                                }
                            );


                    description =
                        readableType +
                        ': ' +
                        displayGoal;
                }


                var fullText =
                    description +
                    ' \u2014 ' +
                    remainingText +
                    ' remaining';


                /*
                 * Use text(), not html(), because quest/config strings
                 * should never be interpreted as markup.
                 *
                 * A separate <div> also means multiple active quests do
                 * not overwrite each other.
                 */
                $('<div>')
                    .text(
                        fullText
                    )
                    .appendTo(
                        questContainer
                    );


                window
                    ._lmActiveQuests
                    .push({
                        type:
                            type,

                        rawGoal:
                            rawGoal,

                        displayGoal:
                            displayGoal,

                        serverConversionDivisor:
                            divisor,

                        expiresInSeconds:
                            secondsRemaining,

                        receivedAt:
                            receivedAt,

                        expiresAt:
                            expiresAt,

                        description:
                            description,

                        visual:
                            visual,

                        raw:
                            item
                    });
            }


            /* The "... remaining" text was built once and never counted down (boosts redraw every
             * 30 s). Redraw the quests the same way from expiresAt; expired ones drop out.
             * (The previous ticker was stopped at the top.) */
            if (window._lmActiveQuests.length) {
                var _lmQuestApp = this;
                window._lmQuestTicker = setInterval(function () {
                    if (document.hidden) return;
                    var list = window._lmActiveQuests || [];
                    var now = Date.now(), raws = [];
                    for (var qi = 0; qi < list.length; qi++) {
                        var q = list[qi];
                        if (!q || !q.raw) continue;
                        var qExpiresAt = Number(q.expiresAt) || 0;
                        var left = Math.ceil((qExpiresAt - now) / 1000);
                        if (left <= 0) continue;
                        raws.push(Object.assign({}, q.raw, { expiresInSeconds: left, _lmExpiresAt: qExpiresAt }));
                    }
                    _lmQuestApp.displayActiveQuests(raws);
                }, 30000);
            }

            try {
                document.dispatchEvent(
                    new CustomEvent(
                        'lm-active-quests-updated',
                        {
                            detail:
                                window
                                    ._lmActiveQuests
                        }
                    )
                );
            } catch (
                questEventError
            ) {
            }
        },

        /**
         * @param {{ allTimeScore?: number | { toNumber?: () => number }, massConsumed?: number | { toNumber?: () => number }, gamesPlayed?: number | string, highestMass?: number | string, longestTimeAlive?: number | string, mostCellsEaten?: number | string } | null | undefined} s
         */
        displayStats(s) {
            if (!s) s = {}; /* guard: protobuf may not decode userStats */
            /* allTimeScore and massConsumed are uint64 → protobuf.js returns Long objects.
             * Convert to Number so arithmetic and template literals work correctly. */
            var rawAllTimeScore = null;
            if (s.allTimeScore !== undefined && s.allTimeScore !== null) {
                rawAllTimeScore = (typeof s.allTimeScore === 'object' && s.allTimeScore.toNumber) ? s.allTimeScore.toNumber() : Number(s.allTimeScore);
            } else if (window.application && window.application.user && window.application.user.stats && (/** @type {{ allTimeScore?: unknown }} */ (window.application.user.stats)).allTimeScore !== undefined) {
                rawAllTimeScore = Number((/** @type {{ allTimeScore?: unknown }} */ (window.application.user.stats)).allTimeScore);
            }

            /* Only update LMscore when we have a real positive allTimeScore.
             * rawAllTimeScore === 0 means the server sent no data or a new account —
             * do NOT overwrite a previously known score. */
            if (rawAllTimeScore !== null && !isNaN(rawAllTimeScore) && rawAllTimeScore > 0) {
                window._lastAllTimeScore = rawAllTimeScore;
                window.LMscore = Math.trunc(rawAllTimeScore / 2000000);
            }


            var allTimeScore = window._lastAllTimeScore || 0;
            var lmScoreVal = window.LMscore || 0;
            var massConsumed = (typeof s.massConsumed === 'object' && s.massConsumed.toNumber) ? s.massConsumed.toNumber() : Number(s.massConsumed) || 0;
            var gamesPlayed = Number(s.gamesPlayed) || 0;
            var highestMass = Number(s.highestMass) || 0;
            var longestTimeAlive = Number(s.longestTimeAlive) || 0;
            /* seconds -> "1h 05m 09s" (was "0.083 H") */
            var _lmLta = Math.max(0, Math.floor(longestTimeAlive));
            var _lmLtaText = (_lmLta >= 3600 ? Math.floor(_lmLta / 3600) + 'h ' : '') + ('0' + Math.floor(_lmLta % 3600 / 60)).slice(-2) + 'm ' + ('0' + _lmLta % 60).slice(-2) + 's';
            var mostCellsEaten = Number(s.mostCellsEaten) || 0;
            /* Official "Average mass reached": allTimeScore / gamesPlayed; a dash without games. */
            var _lmAvgMass = (gamesPlayed > 0 && rawAllTimeScore !== null && !isNaN(rawAllTimeScore)) ? Math.floor(rawAllTimeScore / gamesPlayed) : '\u2014';

            if (lmScoreVal > 40) {
                PremiumUsersLMscore();
            }

            /* Delegate to the shared updater so the progress bar and star stay in sync */
            window.updateLegendXpPanel();

            $("#stats-content").html(`
<span data-i18n="game2.stAllTime">${lmT('game2.stAllTime')}</span> : ${allTimeScore}<br/>
<span data-i18n="game2.stGames">${lmT('game2.stGames')}</span> : ${gamesPlayed}<br/>
<span data-i18n="avgMass">${_lmTH('avgMass', '')}</span> : ${_lmAvgMass}<br/>
<span data-i18n="game2.stHighest">${lmT('game2.stHighest')}</span> : ${highestMass}<br/>
<span data-i18n="game2.stLongest">${lmT('game2.stLongest')}</span> : ${_lmLtaText}<br/>
<span data-i18n="game2.stConsumed">${lmT('game2.stConsumed')}</span> : ${massConsumed}<br/>
<span data-i18n="game2.stMostCells">${lmT('game2.stMostCells')}</span> : ${mostCellsEaten}
      `)
            /* badges grid in the profile and at most one "Badge unlocked" toast (computed after this update) */
            try { if (typeof window._lmBadgesSchedule === 'function') window._lmBadgesSchedule(s, this.user); } catch (e) { }
        },
        /** @param {{ level?: number | string, xp?: number | string, userId?: string, realmInfo?: { realmId?: string, avatarUrl?: string } | null, displayName?: string, actionCounters?: { potionsObtained?: number, questsCompleted?: number, skinsCreated?: number } | null, accountAge?: number | string, isNewUser?: boolean, latestCountryCode?: string } | null | undefined} i */
        updateUserInfo(i) {
            if (!i) i = {}; /* guard: protobuf may not decode userInfo */
            var level = Number(i.level) || (this.user && this.user.level) || window.agarioLEVEL || 1;
            var xp = (i.xp !== undefined && i.xp !== null) ? Number(i.xp) : ((this.user && this.user.xp) || window.agarioXP || 0);
            var gcEntry = window.getAgarXpEntry
                ? window.getAgarXpEntry(level)
                : null;
            /*
             * The config value for THIS level wins. The cached user.nextLevelXp is
             * seeded with 1000 (or the previous level's value) at login, which made
             * the bar show e.g. 2000% for a level-30 player.
             */
            var nextLevelXp =
                (gcEntry && gcEntry.xpToNextLevel > 0
                    ? gcEntry.xpToNextLevel
                    : 0)
                || (this.user && this.user.level === level && this.user.nextLevelXp)
                || this.agarExp(level);
            var exp = level >= 150 ? 100 : (nextLevelXp > 0 ? ~~(xp * 100 / nextLevelXp) : 0);

            if (this.user) {
                this.user.level =
                    level;

                this.user.xp =
                    xp;

                this.user.nextLevelXp =
                    nextLevelXp;

                this.user.actionCounters =
                    i.actionCounters;

                /*
                 * Keep the actual account identity on the shared user model.
                 *
                 * window.agarioID remains a realm/social ID and must never be
                 * treated as the display name.
                 */
                if (i.userId) {
                    this.user.userId =
                        String(
                            i.userId
                        ).trim();
                }

                if (i.displayName) {
                    this.user.displayName =
                        String(
                            i.displayName
                        ).trim();

                    this.user.name =
                        this.user
                            .displayName;
                }

                if (i.latestCountryCode) {
                    this.user.country =
                        String(
                            i.latestCountryCode
                        ).trim()
                        .toLowerCase();

                    this.user.countryCode =
                        this.user.country;
                }

                if (
                    i.realmInfo &&
                    i.realmInfo.avatarUrl
                ) {
                    this.user.picture =
                        i.realmInfo
                            .avatarUrl;

                    this.user.avatarUrl =
                        i.realmInfo
                            .avatarUrl;
                }
            }

            /*
             * Store the real display name in the dedicated profile-name
             * variable. Do not store it in window.agarioID.
             */
            if (i.displayName) {
                window.agarioProfileName =
                    String(
                        i.displayName
                    ).trim();

                /* Populate userfirstname/userlastname from the server-confirmed
                 * display name when they aren't already set (e.g. Discord login,
                 * or any provider that doesn't go through doFB/doGl). */
                if (!localStorage.getItem('userfirstname')) {
                    var _dnParts = window.agarioProfileName.split(/\s+/);
                    try { localStorage.setItem('userfirstname', _dnParts[0] || ''); } catch (e) {}
                    try { localStorage.setItem('userlastname', _dnParts.slice(1).join(' ') || ''); } catch (e) {}
                }
            }
            window.agarioLEVEL = level;
            window.agarioXP = xp;
            window.agarioNextXP = nextLevelXp;

            window.updateOfficialXpPanel(level, exp);

            /* LW: Extract UID and social ID from decoded protobuf userInfo.
             * Server sends userId="provider$UUID" (e.g. "discord$abc-123-def").
             * This is the clean parsed path — no raw text splitting needed. */
            if (
                (
                    LM.isLegendWorld ||
                    this.serverType === 'expandingland'
                ) &&
                i.userId
            ) {
                var parts = i.userId.split('$');
                if (parts.length >= 2) {
                    window.expandingLandUID =
                        parts[1].substr(0, 36);
                    $("#UserProfileUUID1").val(
                        window.expandingLandUID
                    );
                    console.log(
                        '[LW 102] Expanding Land UID from protobuf:',
                        window.expandingLandUID
                    );
                }
                /* realmInfo.realmId (field 2) is the social ID; realmInfo has no userId field. */
                if (i.realmInfo && i.realmInfo.realmId) {
                    window.agarioID = i.realmInfo.realmId;
                    try { localStorage.setItem("agarioID", window.agarioID); } catch (e) { }
                    console.log('[LW 102] Social ID from protobuf:', window.agarioID);
                }
                /* Profile picture from realmInfo.avatarUrl */
                if (i.realmInfo && i.realmInfo.avatarUrl) {
                    window.googlePic = i.realmInfo.avatarUrl;
                    var pics = /** @type {NodeListOf<HTMLImageElement>} */ (document.querySelectorAll('.agario-profile-picture'));
                    for (var pi = 0; pi < pics.length; pi++) pics[pi].src = i.realmInfo.avatarUrl;
                }
                /*
                 * Display name is separate from realmInfo.userId.
                 */
                if (i.displayName) {
                    window.agarioProfileName =
                        String(
                            i.displayName
                        ).trim();

                    var profileName =
                        document.querySelector(
                            '.agario-profile-name'
                        );

                    if (profileName) {
                        profileName.textContent =
                            window
                                .agarioProfileName;
                    }
                }
            }

            this.renderUserInfoPanel(i);
        },
        /* #user-info text; also repainted when opcode 170 pushes new action counters. */
        /** @param {{ displayName?: string, actionCounters?: { potionsObtained?: number, questsCompleted?: number, skinsCreated?: number } | null, accountAge?: number | string, isNewUser?: boolean, latestCountryCode?: string } | null | undefined} i */
        renderUserInfoPanel(i) {
            if (!i) i = {};
            /* Null-safe access to actionCounters (protobuf may not decode nested submessage) */
            var ac = i.actionCounters || {};
            var potions = Number(ac.potionsObtained) || 0;
            var quests = Number(ac.questsCompleted) || 0;
            var skins = Number(ac.skinsCreated) || 0;
            /* uint32 accountAge: the official web client never shows it, so its unit is not
             * documented. Expanding Land sends seconds (seconds/86400 = days). A value no larger
             * than the days since agar.io launched (2015-04-28) cannot be an account older than
             * ~75 minutes in seconds, so read it as days unless the account is new. */
            var accountAgeRaw = Math.max(0, Number(i.accountAge) || 0);
            var accountAgeMaxDays = Math.ceil((Date.now() - Date.UTC(2015, 3, 28)) / 86400000);
            var accountAge = (accountAgeRaw > 0 && accountAgeRaw <= accountAgeMaxDays && !i.isNewUser)
                ? Math.floor(accountAgeRaw)
                : ~~(accountAgeRaw / 3600 / 24);
            /* server strings: escape before .html() */
            var country = application.escapeHTML(String(i.latestCountryCode || lmT('game2.na')));
            var gameName = application.escapeHTML(String(i.displayName || lmT('game2.player')));

            $("#user-info").html(
                '<span data-i18n="game2.uiAccountAge">' + lmT('game2.uiAccountAge') + '</span> : ' + lmT('game2.uiDays', [accountAge]) + '<br/>' +
                '<span data-i18n="game2.uiPotions">' + lmT('game2.uiPotions') + '</span> : ' + potions + '<br/>' +
                '<span data-i18n="game2.uiQuests">' + lmT('game2.uiQuests') + '</span> : ' + quests + '<br/>' +
                '<span data-i18n="game2.uiSkins">' + lmT('game2.uiSkins') + '</span> : ' + skins + '<br/>' +
                '<span data-i18n="game2.uiCountry">' + lmT('game2.uiCountry') + '</span> : ' + country + '<br/>' +
                '<span data-i18n="game2.uiGameName">' + lmT('game2.uiGameName') + '</span> : ' + gameName + '<br/>'
            )
        },
        /* ── LW: Agar.io-style login success notification ──────────── */
        /* Called after confirmed protobuf type-11 login response from server.
         * Styled to visually match agar.io's native blue notification panel.
         * Uses only server-confirmed data (provider, displayName). */
        /*
         * LEGACY FALLBACK — Hardcoded XP formula.
         *
         * Prefer getAgarXpEntry(level).xpToNextLevel from
         * GameConfiguration when available. This method is
         * retained only for offline/config-unavailable scenarios.
         */
        /** @param {number} q */
        agarExp(q) {
            var s = {};
            var i = 0,
                exp = 0;
            for (i = 1; i <= q; i++) {
                exp += i * 100;
            }
            exp -= 500;
            if (q <= 4) {
                exp = q === 1 ? 50 : q === 2 ? 125 : q === 3 ? 250 : 500;
            }
            return exp
        },
        /** @param {DataView | LmPacketBuffer} message */
        handleSubmessage(message) {
            var e = 0;

            try {
                message =
                    this.decompressMessage(/** @type {DataView} */ (message));
            } catch (error) {
                console.warn(
                    "[LM] Rejected invalid compressed packet:",
                    error
                );
                /* not a valid packet (lastValidPacket stays) */
                window.lmCounters && window.lmCounters.inc('invalidPackets');
                this._lmWuBadN = (this._lmWuBadN || 0) + 1;
                return;
            }

            if (!message || message.length < 1) {
                console.warn(
                    "[LM] Rejected empty decompressed packet"
                );
                window.lmCounters && window.lmCounters.inc('invalidPackets');
                this._lmWuBadN = (this._lmWuBadN || 0) + 1;
                return;
            }

            var innerOpcode = message.readUInt8(e++);
            /* AP-23: protocol inventory of the inner opcodes (off: this one check) */
            if (window._lmProtocolAuditEnabled && window.lmProtocolAudit) window.lmProtocolAudit.add(this, 'sub', innerOpcode, message.length);
            switch (innerOpcode) {
                case 16:
                    /* Same as uncompressed opcode 16: agar.io sends most cell updates
                     * here, so the dead main client's viewport must be dropped too. */
                    var _lmMbHeldZ = !!(window.mainPlayerDeadMbActive && this._lmKeepMainSuppressed());
                    if (this._lmND) this._lmWuRx();
                    if (_lmMbHeldZ || this._spawnTransitGate) {
                        if (this._lmCellIdentity) this._lmCellIdentityScan(message, e);
                        break;
                    }
                    var _tPkt = performance.now();
                    this.updateCells(message, e);
                    this.countPps();
                    if (window.clientProfiler) window.clientProfiler.recordPacket(performance.now() - _tPkt);
                    /* the main role's world update in the role timing (profiler.js clientProfiler.net) */
                    if (window.clientProfiler && window.clientProfiler.netOn) window.clientProfiler.net.apply(this, _tPkt);
                    break;
                case 64:
                    /* a cut-short border is dropped whole instead of half-stored */
                    if (message.length < e + 32) break;
                    this._lmOnServerBorder(message.readDoubleLE(e), message.readDoubleLE(e + 8), message.readDoubleLE(e + 16), message.readDoubleLE(e + 24), 'compressed');
                    break;
                default:
                    console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Unknown sub opcode:', message.readUInt8(0));
            }
        },
        handleLeaderboard() {
            var _tLb = performance.now();
            /* the bots panel's "On this server" count, only while that panel is open (no timer) */
            if (this === window.legendmod && window._lmBotsServerPlayersRefresh) window._lmBotsServerPlayersRefresh();
            if (this === window.legendmod) this._lmFullMapCrowdCheck();
            if (window.LMEvents._has('leaderboard')) {
                var _lmEvLb = [];
                for (var _lmEvI = 0; _lmEvI < this.leaderboard.length && _lmEvI < 100; _lmEvI++) _lmEvLb.push({ nick: String(this.leaderboard[_lmEvI].nick || '').slice(0, 60), pos: _lmEvI + 1 });
                window.LMEvents.emit('leaderboard', { position: ~~this.playerPosition, entries: _lmEvLb });
            }
            /*                for (var t = '', e = '', i = 0; i < this.leaderboard.length && defaultmapsettings.leaderboardlimit != i; i++) {
                                var s = '<span>';
                                'isPlayer' === this.leaderboard[i].id ? s = '<span class=\"me\">' : ogarcopythelb.clanTag.length && 0 == this.leaderboard[i].nick.indexOf(ogarcopythelb.clanTag) && (s = '<span class=\"teammate\">'), t += s + (i + 1) + '. ' + application.escapeHTML(this.leaderboard[i].nick) + '</span>';
                            } */
            window.teammatenicks = [];
            window.teammatelegendmodnicks = [];
            if (application.top5) {
                for (var i = 0; i < application.top5.length; i++) {
                    window.teammatelegendmodnicks.push(application.top5[i].nick);
                }
            }
            window.teammatenicks = window.teammatelegendmodnicks;
            /* Set copy for the per-cell, per-frame teammate check; the array stays for its other readers */
            window._lmTeammateNickSet = new Set(window.teammatenicks);
            /* teammates' cells draw the skin their team list row shows (application.teamSkinUrl) */
            window._lmTeamSkins = lmTeamSkinMap(application.top5, function (u) { return application.checkSkinURL(u); }, window._lmBlankSkins);
            let text = '';
            let teamText = '';

            this.playerPositionMulti = null;
            /* optional: a nick seen 3+ times (bots, same rule as the bot counter) is listed once
             * as "name x N"; own, teammate and friend rows are never collapsed */
            /* rows of our multibox units, from each unit's own leaderboard (lmMbLeaderboardRows; was
             * any row with player 2's profile nick, and one unit at most) */
            var _lmMbRows = this._lmMbLbRows || (this._lmMbLbRows = []);
            if (LM.multiBoxPlayerExists) lmMbLeaderboardRows(this.leaderboard, _lmMbRows);
            else _lmMbRows.length = 0;
            /* LB-R16: _lmBotOwn counts a nick's never-collapsed rows (own, multibox unit, teammate,
             * friend: the name loop's rule), so "xN" shows only the rows the collapsed line stands
             * for; the 3+ threshold still counts every row (same rule as the bot counter) */
            var _lmBotCnt = null, _lmBotOwn = null, _lmBotSeen = null, _lmLbHidden = null;
            if (defaultmapsettings.lbHideBots) {
                _lmBotCnt = Object.create(null); _lmBotOwn = Object.create(null); _lmBotSeen = Object.create(null); _lmLbHidden = Object.create(null);
                for (var _lmBi = 0; _lmBi < this.leaderboard.length; _lmBi++) {
                    var _lmBe = this.leaderboard[_lmBi];
                    var _lmBk = '#' + _lmBe.nick;
                    _lmBotCnt[_lmBk] = (_lmBotCnt[_lmBk] || 0) + 1;
                    if (_lmBe.id === 'isPlayer' || (_lmMbRows.length && _lmMbRows.indexOf(_lmBi) >= 0) ||
                        (ogarcopythelb.clanTag.length && window.teammatenicks.includes(_lmBe.nick)) || _lmBe.isFriend) {
                        _lmBotOwn[_lmBk] = (_lmBotOwn[_lmBk] || 0) + 1;
                    }
                }
            }
            /* LB-R16: same stop as the data column (_lmBuildLbGhostData): row < limit */
            for (var temp = 0; temp < this.leaderboard.length && temp < defaultmapsettings.leaderboardlimit; temp++) {
                var html = '<span>';
                if (this.leaderboard[temp].id === 'isPlayer') {
                    html = '<span class=\"me\">';
                } else if (_lmMbRows.length && _lmMbRows.indexOf(temp) >= 0) {
                    html = '<span class=\"me\">';
                } else {
                    if (ogarcopythelb.clanTag.length && 0 != window.teammatenicks.includes(this.leaderboard[temp].nick)) {
                        html = '<span class=\"teammate\">';
                    } else if (this.leaderboard[temp].isFriend) {
                        html = '<span class=\"teammate\">';
                    }

                }
                var _lmBotSuffix = '';
                if (_lmBotCnt && html === '<span>') {
                    var _lmBk2 = '#' + this.leaderboard[temp].nick;
                    if (_lmBotCnt[_lmBk2] > 2) {
                        if (_lmBotSeen[_lmBk2]) { _lmLbHidden[temp] = 1; continue; }
                        _lmBotSeen[_lmBk2] = 1;
                        var _lmBotN = _lmBotCnt[_lmBk2] - (_lmBotOwn[_lmBk2] || 0); /* LB-R16 */
                        if (_lmBotN > 1) _lmBotSuffix = ' <span class="top5-mass-color">\u00d7' + _lmBotN + '</span>';
                    }
                }
                /* <bdi>: a name's right-to-left text or direction marks stay inside the name (rank and bot count keep their place) */
                teamText += html + (temp + 1) + '. <bdi>' + application.escapeHTML(this.leaderboard[temp].nick) + '</bdi>' + _lmBotSuffix + '</span>';
            }
            /* own rows past the shown limit, in rank order: the main player's (playerPosition is
             * 1-based) and each unit's (0-based rows, shown as +1); playerPositionMulti = the first unit row.
             * A row is an extra row exactly when it is not visible: 0-based row >= limit (the name loop
             * shows row < limit), so a fractional limit never lists the own row twice */
            this.playerPositionMulti = _lmMbRows.length ? _lmMbRows[0] : null;
            var _lmLbLimit = defaultmapsettings.leaderboardlimit, _lmMainPos = this.playerPosition > 0 && this.playerPosition - 1 >= _lmLbLimit ? this.playerPosition : 0;
            /* LB-R12: collect the extra row indexes (in name-column order) so the data
             * column can produce corresponding entries for owned players beyond the limit. */
            var _lmLbExtra = null, _lmLbNoRows = false;
            for (var _lmMr = 0; _lmMr < _lmMbRows.length; _lmMr++) {
                var _lmRow = _lmMbRows[_lmMr];
                if (_lmRow < _lmLbLimit || _lmRow + 1 === this.playerPosition) continue;
                if (_lmMainPos && _lmMainPos < _lmRow + 1) {
                    teamText += '<span class=\"me\">' + _lmMainPos + '. <bdi>' + application.escapeHTML(this.playerNick) + '</bdi></span>';
                    if (!_lmLbExtra) _lmLbExtra = [];
                    _lmLbExtra.push(this.playerPosition - 1); /* 0-based row index */
                    _lmMainPos = 0;
                }
                teamText += '<span class=\"me\">' + (_lmRow + 1) + '. <bdi>' + application.escapeHTML(this.leaderboard[_lmRow].nick) + '</bdi></span>';
                if (!_lmLbExtra) _lmLbExtra = [];
                _lmLbExtra.push(_lmRow);
            }
            if (_lmMainPos) {
                teamText += '<span class=\"me\">' + _lmMainPos + '. <bdi>' + application.escapeHTML(this.playerNick) + '</bdi></span>';
                if (!_lmLbExtra) _lmLbExtra = [];
                _lmLbExtra.push(this.playerPosition - 1);
            }


            // Expanding Land: Use server-sent player/bot counts (opcode 203)
            // Only active when currently connected to Expanding Land
            if (LM.isLegendWorld && typeof ogario.elPlayerCount !== 'undefined' && ogario.elPlayerCount !== null) {
                teamText += '<span class="me">' + Languageletter313 + ': ' + ogario.elPlayerCount + ' ' + lmT('game2.bots') + ': ' + ogario.elBotCount + '</span>';
            }
            // Standard Agar.io or non-Expanding Land servers
            else if (legendmod.gameMode != ":battleroyale" && LM.ws) {
                if (LM.integrity) {
                    let counter = 0;
                    let key = "nick";
                    let counterNicks = 0;
                    var botcounter = 0;
                    var howmanytypesofbots = 0;
                    var ArrayLeaderboardCount = findOcc(legendmod.leaderboard, key);
                    /* Rebuild every update so bot groups that left do not linger. */
                    legendmod.botNicks = [];
                    ArrayLeaderboardCount.forEach((element) => {

                        botcounter = element.occurrence;
                        if (botcounter > 2) {
                            counterNicks += botcounter;
                            howmanytypesofbots++;
                            legendmod.botNicks[counter] = element;
                            counter++;
                        }
                    });
                    if (botcounter === 0) legendmod.botNicks = [];
                    /* everyone on the board minus the bot groups: counting distinct names made two
                     * players with the same name one player (the server list counts the same way) */
                    var totalRealPlayers = legendmod.leaderboard.length - counterNicks;
                    if (counterNicks > 0) {
                        teamText += '<span class="me">' + Languageletter313 + ': ' + totalRealPlayers + ' ' + lmT('game2.bots') + ': ' + counterNicks + '</span>';
                    }
                    else {
                        teamText += '<span class="me">' + Premadeletter130 + ': ' + this.leaderboard.length + '</span>';
                    }

                    if (defaultmapsettings.FBTracking && legendmod.friends && legendmod.friends > 0) {
                        teamText += '<span class="teammate">' + lmT('game2.friends') + ': ' + legendmod.friends + '</span>';
                    }
                } else {
                    teamText += '<span class="me">' + Premadeletter130 + ': ' + this.leaderboard.length + '</span>';
                }
            } else if (legendmod.gameMode === ":battleroyale") {
                /* LB-R16: battle royale drops every name row (incl. the LB-R12 extra rows), so
                 * the data column has no rows either (_lmLbNoRows, also honoured on opcode 69) */
                teamText = '<span>';
                _lmLbExtra = null;
                _lmLbNoRows = true;
                /* shrinkTime is in ms (server time): shown only while the zone still shrinks */
                /* AP-04: the server's clock from the opcode-242 monotonic anchor (lmNativeServerNow);
                 * without one of this connection (replay, private servers, an old anchor) the
                 * wall-clock estimate as before */
                var _lmBrNow = legendmod.battleRoyale.shrinkTime && typeof lmNativeServerNow === 'function' ? lmNativeServerNow(legendmod, performance.now()) : null;
                if (_lmBrNow === null) _lmBrNow = Date.now() - (legendmod.serverTimeDiff || 0);
                var _lmBrLeft = legendmod.battleRoyale.shrinkTime ? ~~((legendmod.battleRoyale.shrinkTime - _lmBrNow) / 1000) : 0;
                if (_lmBrLeft > 0) {
                    teamText += '<span>' + lmT('game2.shrinkTime') + ': ' + _lmBrLeft + '</span>';
                }
                teamText += '<span class="me">' + Languageletter313 + ': ' + legendmod.battleRoyale.players + '</span>';
                teamText += '</span>';
            }
            if (defaultmapsettings.showLbData && !_lmLbNoRows) {
                text = this._lmBuildLbGhostData(_lmLbHidden, _lmLbExtra);
            }
            /* Save the visible-row projection so _lmRefreshLbGhostData can reuse it
             * without reconstructing it (LB-R01: the original hides own/teammate/friend
             * rows; a separate reconstruction would mis-align the data column).
             * LB-R12: also save the extra owned-player rows beyond the limit. */
            this._lmLbHidden = _lmLbHidden;
            this._lmLbExtra = _lmLbExtra;
            this._lmLbNoRows = _lmLbNoRows; /* LB-R16 */
            this._lmLbHiddenSeq = this._connectSeq || 0;
            /* optional: toast when you move up 1-3 places while playing (bigger jumps are
             * respawns, multibox swaps or server changes, not passes) */
            if (defaultmapsettings.lbPassToast) {
                var _lmLbPos = this.play ? (this.playerPosition | 0) : 0;
                /* the previous position counts only on the same connection: another server or a
                 * reconnect (_connectSeq) starts again, like the director's lbGate */
                var _lmLbSeq = this._connectSeq || 0;
                var _lmLbPrev = this._lmPrevLbSeq === _lmLbSeq ? this._lmPrevLbPos | 0 : 0;
                if (_lmLbPos > 0 && _lmLbPrev > 0 && _lmLbPos < _lmLbPrev && _lmLbPrev - _lmLbPos <= 3 && window.toastr) {
                    var _lmLbBelow = this.leaderboard[_lmLbPos];
                    toastr.info('\u25B2 #' + _lmLbPos + (_lmLbBelow && _lmLbBelow.nick ? ' (' + application.escapeHTML(_lmLbBelow.nick) + ')' : ''));
                }
                this._lmPrevLbPos = _lmLbPos;
                this._lmPrevLbSeq = _lmLbSeq;
            } else this._lmPrevLbPos = 0;
            application.displayLeaderboard(teamText, text);
            if (this._lmSpecLb != null) this._lmSpecLbCheck();
            //application['displayPartyBots']();




            ///////////////// establish core.registerSkin
            if (window.customskinsname != null && window.customskinsarray && window.customskinsarray[window.customskinsname] && window.customskinsarray[window.customskinsname].customskinsurl != null) {
                var cSkinUrl = window.customskinsarray[window.customskinsname].customskinsurl;
                var cSkinAnim = window.customskinsarray[window.customskinsname].customskinanimated;
                application.cacheCustomSkin(window.customskinsname, '#000000', cSkinUrl);
                application.loadSkin(application.customSkinsCache, cSkinUrl, cSkinAnim);
                window.customskinsname = null;
            }
            //if ($("#ao2t-capture").length && $("#ao2t-capture").hasClass("connected")) { //if existed and connected and visible
            /* Copy instead of aliasing: the map-rotation handler flips ghostCells and
             * predictedGhostCells separately, so shared objects were flipped twice. */
            this._lmRefreshPredictedGhosts();
            if (window.clientProfiler) window.clientProfiler.recordLeaderboard(performance.now() - _tLb);
        },
        /* Build the ghost-dependent mass/sector text for the leaderboard data column.
         * Separated from handleLeaderboard so opcode 69 can refresh it independently.
         * Returns the HTML string for the data column.
         * LB-R02: expired ghost data produces blank rows.
         * LB-R03/R04/R10: the list's size, its connection and a board cut short are
         * lmGhostRowLevel's checks (through lmGhostObsAtRow).
         * LB-R06: always produces one entry per visible board row.
         * LB-R07: an entry needs both a mass and a place.
         * LB-R12: also produces entries for owned-player rows beyond the limit.
         * LB-R17: every entry (visible rows, then the extra rows, one loop) is read by
         * lmGhostObsAtRow, the one reading of a row's observation (identity: lmGhostAtRow;
         * the list's connection and size: lmGhostRowLevel). Shown: a resolved ghost
         * (clickable), or an approximate one ("~", not clickable) only where the list's own
         * evidence narrows that ghost to two players and this row is one of them
         * (LM_OBS_NEAR); never the list's ghost of the row's rank by the rank alone. */
        /**
         * @param {Record<number, boolean> | boolean[] | null | undefined} _lmLbHidden
         * @param {number[] | null | undefined} _lmLbExtra
         */
        _lmBuildLbGhostData(_lmLbHidden, _lmLbExtra) {
            var text = '';
            if (!this.leaderboard) return text;
            /* LB-R02: expired ghost data should not be shown at all.
             * LB-R13: an empty/missing or expired ghost list still emits one placeholder
             * per visible row (same row rule as below) so the data column stays aligned
             * with the name column; _lmNoG forces the placeholder branch. */
            var _lmNoG = !this.ghostCells || !this.ghostCells.length || lmGhostListExpired(this, Date.now());
            /* LB-R06: always one data position per visible board row (row < limit, the name
             * column's stop), then one per LB-R12 extra row */
            var _lmLbN = this.leaderboard.length, _lmLbVis = 0, _lmLbEn = _lmLbExtra ? _lmLbExtra.length : 0;
            while (_lmLbVis < _lmLbN && _lmLbVis < defaultmapsettings.leaderboardlimit) _lmLbVis++;
            /* LB-R17: one observation, reused for every row (no allocation per row) */
            var _lmOb = this._lmLbObs || (this._lmLbObs = { at: -1, gi: -1, mass: null, x: null, y: null, status: 0 });
            for (var _lmLi = 0; _lmLi < _lmLbVis + _lmLbEn; _lmLi++) {
                var l2ngth = _lmLi < _lmLbVis ? _lmLi : (/** @type {number[]} */ (_lmLbExtra))[_lmLi - _lmLbVis];
                if (_lmLi < _lmLbVis && _lmLbHidden && _lmLbHidden[l2ngth]) continue; /* row collapsed (lbHideBots) */
                var _lmSt = LM_OBS_UNAVAILABLE;
                if (!_lmNoG) _lmSt = lmGhostObsAtRow(this, l2ngth, _lmOb, true).status; /* LB-R13 */
                /* LB-R07: an entry needs a mass (0 is one) and a place */
                if ((_lmSt !== LM_OBS_RESOLVED && _lmSt !== LM_OBS_NEAR) || _lmOb.mass === null) {
                    text += '<span class=\"lb-data\">&nbsp;</span>'; continue;
                }
                if (_lmSt === LM_OBS_NEAR) {
                    /* approximate: visible but not clickable, slightly dimmed */
                    text += '<span class=\"lb-data\" style=\"opacity:0.75;cursor:default;\">';
                    text += '<span class=\"top5-mass-color\">[~' + application.shortMassFormat(_lmOb.mass) + ']</span>';
                } else {
                    text += '<span class=\"lb-data\" id= "' + 'leaderboardtargeting' + l2ngth + '" style="pointer-events: auto;" onclick="window.legendmod.targetingLead(' + l2ngth + ');">';
                    text += '<span class=\"top5-mass-color\">[' + application.shortMassFormat(_lmOb.mass) + ']</span>';
                }
                text += '<span class=\"hud-main-color\">[' + application.calculateMapSector(_lmOb.x + legendmod.mapOffsetX, _lmOb.y + legendmod.mapOffsetY) + ']</span></span>';
            }
            return text;
        },
        /* Refresh only the ghost-dependent data column of the leaderboard.
         * Called from opcode 69 so newly available ghost data shows immediately
         * without re-running the full handleLeaderboard.
         * LB-R01: reuses the hidden-row projection saved by handleLeaderboard
         * instead of reconstructing it (the original protects own/teammate/friend
         * rows; a separate reconstruction would mis-align the data column). */
        _lmRefreshLbGhostData() {
            /* LB-R01: reuse the last handleLeaderboard's hidden map if it belongs
             * to the current connection; otherwise null (no rows hidden). */
            var _lmLbHidden = null, _lmLbExtra = null, _lmLbNoRows = false;
            if ((this._lmLbHiddenSeq || 0) === (this._connectSeq || 0)) {
                if (this._lmLbHidden) _lmLbHidden = this._lmLbHidden;
                if (this._lmLbExtra) _lmLbExtra = this._lmLbExtra;
                _lmLbNoRows = !!this._lmLbNoRows; /* LB-R16: battle royale shows no name rows */
            }
            if (defaultmapsettings.showLbData) {
                var data = _lmLbNoRows ? '' : this._lmBuildLbGhostData(_lmLbHidden, _lmLbExtra);
                application.displayLeaderboardData(data);
            }
            /* LB-R08: refresh predictedGhostCells independently of showLbData */
            this._lmRefreshPredictedGhosts();
            /* LB-R18: blank the column once this list expires, even when no packet comes again */
            this._lmLbGhostExpiryArm();
        },
        /* LB-R18: the data column and predictedGhostCells are rebuilt only by opcode 49
         * (handleLeaderboard) and opcode 69 (_lmRefreshLbGhostData); when both stop (a stalled
         * connection), an expired list (lmGhostListExpired) stayed on screen. One pending timer
         * per instance (_lmLbExpT, armed for connection _lmLbExpSeq), armed here only while none
         * is pending: a fresh list starts no timer of its own, the pending one moves itself to the
         * newest list's deadline when it fires (_lmLbGhostExpiryFire). Only a list that can expire
         * (an agar.io list: time and rawX) and has not yet; an expired one is already blank. */
        _lmLbGhostExpiryArm() {
            if (this !== window.legendmod) return;
            var seq = this._connectSeq || 0;
            if (this._lmLbExpT) {
                if (this._lmLbExpSeq === seq) return;
                clearTimeout(this._lmLbExpT);
                this._lmLbExpT = null;
            }
            var gc = this.ghostCells, now = Date.now();
            if (!(this.ghostCellsTime > 0) || !gc || !gc[0] || gc[0].rawX === undefined || lmGhostListExpired(this, now)) return;
            var ms = this.ghostCellsTime + LM_GHOST_LIST_MAX_AGE + 50 - now;
            if (!this._lmLbExpFn) {
                /* one callback per instance; resolves the method when it runs (a reloaded handler) */
                var self = this;
                this._lmLbExpFn = function () { self._lmLbGhostExpiryFire(); };
            }
            this._lmLbExpSeq = seq;
            this._lmLbExpT = setTimeout(this._lmLbExpFn, ms < 16 ? 16 : ms);
        },
        /* LB-R18: the list's deadline passed. Another connection: nothing (connect() cleared the
         * board, its own lists arm again). A fresh list came meanwhile: wait for its deadline.
         * Otherwise (expired, or emptied by a closed socket's flushCellsData) rebuild once: one
         * placeholder per row, predictedGhostCells cleared; that rebuild arms nothing. */
        _lmLbGhostExpiryFire() {
            this._lmLbExpT = null;
            if ((this._connectSeq || 0) !== this._lmLbExpSeq) return;
            var gc = this.ghostCells;
            if (gc && gc.length && !lmGhostListExpired(this, Date.now())) {
                this._lmLbGhostExpiryArm();
                return;
            }
            this._lmRefreshLbGhostData();
        },
        /* LB-R08: build predictedGhostCells from the current ghost list.
         * Each copy names the ghost's player only as the list's rows do (lmGhostRowOf /
         * lmGhostName): the current board's row of its rank was another player's once
         * ranks moved. Not known: no nick. Approximate rank-based identities are never
         * assigned (only strict identity). Called from handleLeaderboard and from
         * _lmRefreshLbGhostData (opcode 69). */
        _lmRefreshPredictedGhosts() {
            if (!legendmod.ghostCells) return;
            /* LB-R11: expired ghost observations should not populate the teamboard.
             * Clear the array so the teamboard falls back to its own position data. */
            if (lmGhostListExpired(legendmod, Date.now())) {
                window.predictedGhostCells.length = 0;
                return;
            }
            for (var e = 0; e < legendmod.ghostCells.length; e++) {
                var _lmPg = window.predictedGhostCells[e] = Object.assign({}, legendmod.ghostCells[e]);
                var _lmPgRow = lmGhostRowOf(legendmod, e), _lmPgName = lmGhostName(legendmod, e);
                if (_lmPgRow) {
                    _lmPg.id = _lmPgRow.id;
                    _lmPg.nick = _lmPgRow.nick;
                    _lmPg.isFriend = _lmPgRow.isFriend;
                } else if (_lmPgName !== null) {
                    _lmPg.id = _lmPg.cid;
                    _lmPg.nick = _lmPgName;
                }
            }
            /* Drop entries beyond the current ghost count (or from the previous server). */
            window.predictedGhostCells.length = legendmod.ghostCells.length;
        },
        /** @param {number} o */
        targetingLead(o) {
            /* the click is on row o's mass and sector: the ghost of that row's player (lmGhostAtRow,
             * checked again now: a list may have come since the line was written), never the list's
             * ghost of that rank when it is not known to be his (another player was targeted) */
            var _lmRow = legendmod.leaderboard && legendmod.leaderboard[o];
            var _lmGi = _lmRow ? lmGhostAtRow(legendmod, o) : -1;
            var _lmG = _lmGi >= 0 ? legendmod.ghostCells[_lmGi] : null;
            if (!_lmG) return;
            window.targetingLeadX = _lmG.x;
            window.targetingLeadY = _lmG.y;
            legendmod.drawCommander2 = true;
            /* while spectating the camera follows that player (a second click on him stops): his row,
             * of this connection (_lmSpecLbRow / _lmSpecLbSeq; the follow looks his ghost up by it).
             * He is the player followed only when the followed row's one ghost now (lmGhostOfRow) is
             * the ghost clicked: never by the rank (ranks move: another player is at the old one) nor
             * by the nick alone (players of one nick and id 0 are not told apart: a click on one of
             * them follows that one). The hotkey's follow (a rank, no row): the ghost of that rank. */
            if (!legendmod.play && legendmod._lmSpecFree()) {
                var _lmFi = legendmod._lmSpecLb == null ? -1 : !legendmod._lmSpecLbRow ? legendmod._lmSpecLb :
                    (legendmod._lmSpecLbSeq || 0) === (legendmod._connectSeq || 0) ? lmGhostOfRow(legendmod, legendmod._lmSpecLbRow) : -1;
                legendmod._lmSpecLb = _lmFi >= 0 && _lmFi === _lmGi ? null : _lmGi;
                legendmod._lmSpecLbRow = legendmod._lmSpecLb != null ? _lmRow : null;
                legendmod._lmSpecLbSeq = legendmod._connectSeq || 0;
                legendmod._lmSpecLbPt = legendmod._lmSpecLb != null ? { x: _lmG.x, y: _lmG.y } : null;
                if (legendmod._lmSpecLb != null) legendmod._lmSpecCell = null; /* one follow at a time */
                legendmod._lmSpecLbCheck();
            }
        },
        /* The ghost the leaderboard follow steers to this frame, or null. A follow of a clicked row
         * (_lmSpecLbRow) goes to the ghost of that row's player (lmGhostOfRow: his rank may have
         * moved) and holds his last place while no ghost is known to be his but one may be (the board
         * moved since the list: until the next list); it ends when none of the list can be his, or
         * on another connection. The hotkey's follow (no row: "the next leaderboard player") is of
         * the list's rank, as before. */
        _lmSpecLbGhost() {
            var i = this._lmSpecLb, gc = this.ghostCells;
            if (i == null || this.play || !this.isFreeSpectate || !gc) return null;
            var row = this._lmSpecLbRow;
            if (!row) return gc[i] || null;
            var at = (this._lmSpecLbSeq || 0) === (this._connectSeq || 0) ? lmGhostOfRow(this, row, i) : -1;
            if (at >= 0) {
                this._lmSpecLb = at;
                var p = this._lmSpecLbPt || (this._lmSpecLbPt = { x: 0, y: 0 });
                p.x = gc[at].x; p.y = gc[at].y;
                return gc[at];
            }
            return at === -2 && this._lmSpecLbPt ? this._lmSpecLbPt : null;
        },
        /* The follows steer the free spectate camera (the cursor sent is the followed player). A follow
         * picked in the follow camera (Spectate) or in Expanding Land World Spectate switches to free
         * spectate first, as Watch killer does: outside free spectate the clicks did nothing at all.
         * Not while a multibox unit plays on (Q is blocked then too). True when free spectate is on. */
        _lmSpecFree() {
            if (this.play) return false;
            if (this.isFreeSpectate) return true;
            if (!this.isSpectateEnabled && !this._isWorldSpectating) return false;
            if (lmMultiboxControlledPlayer() !== 1) return false;
            /* from World Spectate Q goes to the follow camera: Spectate first leaves it */
            if (this._isWorldSpectating) this.sendSpectate();
            /* the main connection's sendFreeSpectate toggles (no argument): only from off (a
             * Sigmally Spectate above may have turned it on already) */
            if (!this.isFreeSpectate) this.sendFreeSpectate();
            return !!this.isFreeSpectate;
        },
        /* the leaderboard follow (_lmSpecLb = ghostCells index) ends when free spectate ends or the
         * entry is gone (_lmSpecLbGhost: for a clicked row, no ghost of the list can be his) */
        _lmSpecLbCheck() {
            var i = this._lmSpecLb;
            if (i != null && !this._lmSpecLbGhost()) this._lmSpecLb = null;
            if (this._lmSpecLb == null) this._lmSpecLbRow = this._lmSpecLbPt = null;
        },
        /* Free spectate following a clicked player: _lmSpecCell = {nick, color} plus the last centre,
         * mass and time it was seen. Clicking empty space stops. */
        /**
         * @param {number} x
         * @param {number} y
         */
        _lmSpecCellPick(x, y) {
            var cs = this.cells || [], best = /** @type {LmCell | null} */ (null);
            for (var i = 0; i < cs.length; i++) {
                var c = cs[i];
                if (!c || c.removed || c.isFood || c.isVirus || c.isEjected || !(c.size > 0)) continue;
                var dx = x - c.x, dy = y - c.y;
                if (dx * dx + dy * dy <= c.size * c.size && (!best || c.size > best.size)) best = c;
            }
            if (!best) {
                /* empty space stops a follow; it never starts free spectate */
                if (this.isFreeSpectate) { this._lmSpecLb = null; this._lmSpecCell = null; }
                return null;
            }
            var pick = { nick: best.nick || '', color: best.color, x: best.x, y: best.y, mass: ~~(best.size * best.size / 100), at: Date.now(), seq: this._connectSeq || 0 };
            if (!this._lmSpecFree()) return null; /* (switching clears a previous follow) */
            this._lmSpecLb = null; /* one follow at a time */
            this._lmSpecCell = pick;
            return this._lmSpecCell;
        },
        /* A left click on the game canvas (desktop) or a short single tap on it (phone, LMmobile) while
         * spectating: the player cell under it is followed, empty space stops (_lmSpecCellPick). Never
         * while playing, on the HUD or with the menu open. A tap passes its screen point (a phone has
         * no mouse cursor). True when the click or tap was taken. With onlyCheck nothing is picked: true
         * when a click there would be taken (LMmobile blocks the browser's emulated click of a touch that
         * was not a tap). */
        /**
         * @param {Element | null | undefined} target
         * @param {number=} clientX
         * @param {number=} clientY
         * @param {boolean=} onlyCheck
         */
        _lmSpecClickAt(target, clientX, clientY, onlyCheck) {
            if (this.play || !(this.isFreeSpectate || this.isSpectateEnabled || this._isWorldSpectating)) return false;
            /* the main player spectates while you steer a living multibox unit: the click or tap is
             * that unit's (its mouse button command; a tap moved its aim to the tap point) */
            if (typeof lmMbSteersLiving === 'function' && lmMbSteersLiving()) return false;
            if (!target || target.tagName !== 'CANVAS' || (target.closest && target.closest('.hud, .hud-b, #overlays')) || $("#overlays").is(":visible")) return false;
            if (onlyCheck) return true;
            if (Number.isFinite(clientX) && Number.isFinite(clientY)) {
                this.clientX = clientX; this.clientY = clientY;
                this.getCursorPosition();
            }
            this._lmSpecCellPick(this.cursorX, this.cursorY);
            return true;
        },
        _lmSpecCellPos() {
            var t = this._lmSpecCell;
            if (!t) return null;
            /* a follow is of its connection (_connectSeq): on the next server its nick is someone else's */
            if (this.play || !this.isFreeSpectate || (t.seq || 0) !== (this._connectSeq || 0)) { this._lmSpecCellStop(); return null; }
            var now = Date.now(), cs = this.cells || [], ws = 0, wx = 0, wy = 0;
            /* Watch killer: the killer's cell id until it is seen, then its nick + colour like a click */
            if (t.id) {
                var ic = this.indexedCells && this.indexedCells[t.id];
                if (ic && !ic.removed && !ic.isFood && !ic.isVirus && !ic.isEjected && ic.size > 0) {
                    t.nick = ic.nick || ''; t.color = ic.color; t.id = 0; t.anyColor = false; t.wait = 0;
                }
            }
            for (var i = 0; i < cs.length; i++) {
                var c = cs[i];
                if (!c || c.removed || c.isFood || c.isVirus || c.isEjected || !(c.size > 0)) continue;
                if ((c.nick || '') !== t.nick || (t.anyColor ? !t.nick : c.color !== t.color)) continue;
                var w = c.size * c.size;
                ws += w; wx += c.x * w; wy += c.y * w;
            }
            if (ws > 0) {
                t.x = wx / ws; t.y = wy / ws; t.mass = ~~(ws / 100); t.at = now; t.vd = null;
            } else {
                /* out of view: the one leaderboard ghost with the same nick (lmGhostOfName /
                 * lmGhostName: the list's own row, not the current board's row of its rank); two
                 * ghosts of that nick: either may be his, so the last spot is held (never the first
                 * of the list); none: the last spot is held for 2 s */
                var gj = t.nick ? lmGhostOfName(this, t.nick) : -1;
                var g = gj >= 0 ? this.ghostCells[gj] : null;
                /* a free camera still on its way there holds the spot too: free spectate starts
                 * elsewhere (Expanding Land: at the biggest player, then 35 units a tick), and a
                 * player clicked far away in World Spectate was dropped after 2 s on the way */
                var _lmVd = Number.isFinite(this.viewXTrue) && Number.isFinite(this.viewYTrue) ? Math.abs(t.x - this.viewXTrue) + Math.abs(t.y - this.viewYTrue) : null;
                if (_lmVd != null && t.vd != null && _lmVd < t.vd - 1) t.at = now;
                t.vd = _lmVd;
                if (g) { t.x = g.x; t.y = g.y; if (g.mass) t.mass = g.mass; t.at = now; }
                else if (gj === -2) t.at = now;
                else if (now - t.at > (t.wait || 2000)) {
                    if (t.id && window.toastr) toastr.info(_lmTH('watchKillerGone', ''));
                    this._lmSpecCellStop(); return null;
                }
            }
            return t;
        },
        _lmSpecCellStop() {
            this._lmSpecCell = null;
        },
        /* "Watch killer" (Game Over card, lmKiller.cellId): free spectate following the cell that ate
         * me; when it is gone, the killer's biggest visible cell (or leaderboard entry) by nick. */
        _lmWatchKiller() {
            var k = this._lmKiller;
            if (!k || !k.cellId || k.virus || this.play) return false;
            /** @param {LmCell | null | undefined} c */
            var live = function (c) { return !!(c && !c.removed && !c.isFood && !c.isVirus && !c.isEjected && c.size > 0); };
            var cs = this.cells || [], ic = this.indexedCells && this.indexedCells[k.cellId], best = live(ic) ? ic : null;
            if (!best && k.nick) {
                for (var i = 0; i < cs.length; i++) if (live(cs[i]) && cs[i].nick === k.nick && (!best || cs[i].size > best.size)) best = cs[i];
            }
            if (window.application && typeof application.onSpectate === 'function' && $('#overlays').is(':visible')) application.onSpectate();
            /* from World Spectate Q goes to the follow camera: Spectate first leaves it */
            if ((!this.isSpectateEnabled || this._isWorldSpectating) && !this.isFreeSpectate) this.sendSpectate();
            /* both stop a previous follow (set again below); the main connection's sendFreeSpectate
             * toggles (no argument): only from off, or Watch killer turned free spectate off */
            if (!this.isFreeSpectate) this.sendFreeSpectate();
            this._lmSpecLb = null; /* one follow at a time */
            var vx = Number.isFinite(this.viewXTrue) ? this.viewXTrue : (this.playerX || 0), vy = Number.isFinite(this.viewYTrue) ? this.viewYTrue : (this.playerY || 0);
            this._lmSpecCell = best ? { nick: best.nick || '', color: best.color, x: best.x, y: best.y, mass: ~~(best.size * best.size / 100), at: Date.now(), seq: this._connectSeq || 0 } :
                /* not in view yet: wait up to 4 s for that id (or a cell / leaderboard entry with the nick) */
                { id: k.cellId, nick: k.nick || '', anyColor: true, x: vx, y: vy, mass: ~~k.mass, at: Date.now(), wait: 4000, seq: this._connectSeq || 0 };
            return true;
        },
        /** @param {boolean=} preserveMapGeometry */
        flushCellsData(preserveMapGeometry) {
            /*
             * Called without an argument only for connection changes (connect,
             * socket error/close). Packet-driven flushes (ClearAll 18/20,
             * Expanding Land respawn) pass a boolean and must keep the multibox
             * and spectator sockets alive.
             */
            var _connectionLevelFlush = arguments.length === 0;
            preserveMapGeometry = preserveMapGeometry === true;
            this.time = Date.now(); // prevent stale timestamp on first frame after switch
            if (!LM.isLegendWorld) {
                this.mapOffsetFixed = false;
                LM.mapOffsetFixed = false;
                if (typeof ogario !== 'undefined') ogario.mapOffsetFixed = false;
            }
            if (_connectionLevelFlush) {
                /* back to P1 through the selection operation (automatic, no spawn: lmSetMbUnit) */
                if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers.selectPlayer) lmMbPlayers.selectPlayer(null, 'session');
                else lmSetMbUnit(0);
                /* the Expanding Land spawn gate (onPlay) waits for opcode 32 of this connection:
                 * left on, it dropped the next connection's world updates for up to 3 s and its
                 * opcode 32 wiped that world */
                this._spawnTransitGate = false;
                if (this._spawnGateTimer) {
                    clearTimeout(this._spawnGateTimer);
                    this._spawnGateTimer = null;
                }
            }
            /* the life ends with its connection (server change, lost connection, practice arena):
             * the score (best mass of the life) was only reset by a death, so the next life showed
             * and recorded the old life's best; its start is cleared at once (the 1 s check misses
             * a spawn on the new connection within a second) */
            if (_connectionLevelFlush && this === window.legendmod) {
                this.playerScore = 0;
                this.playerMass = 0;
                if (window.application) window.application._lmLifeStartAt = 0;
                lmTimeAlive(this, -1);
            }
            /* cell identities (updateCells _lmIdMem) belong to this connection; the Expanding Land
             * respawn wipe (true) keeps them: the server still counts those cells as ours */
            if (_connectionLevelFlush && this._lmCellIdentity) {
                /* elsewhere they exist only from a multibox death switch on this connection */
                if (_isExpandingLandClient(this)) this._lmCellIdentity.clear();
                else this._lmCellIdentity = null;
            }
            /* the colour remembered per nick (updateCells, spect.js) belongs to this server: on the
             * next one the same nick is mostly someone else, and a colour once wrong (black) stayed
             * for the whole page session. A respawn on this server keeps it. */
            if (_connectionLevelFlush) this.cellcolors = Object.create(null);
            /* Reset camera so the render view doesn't stay at the old server's position.
             * Without this, the camera drifts slowly (1/30 per frame) to the new view
             * which causes "ghost" old content when the tab is backgrounded. */
            if (typeof drawRender !== 'undefined') {
                drawRender.camX = 0;
                drawRender.camY = 0;
                /* Invalidate cached grid pattern — canvas context may change on reconnect */
                drawRender._staticGridPattern = null;
            }
            /* A ClearAll packet or a respawn flush clears only this socket's world: the multibox
             * and spectator sockets stay open and their servers cleared nothing (each sends a
             * pellet, a virus, a name once), so their cells stay, as the spawn gate keeps them.
             * Dropped here, a static Full Map tile showed no food, viruses or names again. */
            var _lmKeepSp = !_connectionLevelFlush && this === window.legendmod;
            /** @param {LmCell | null | undefined} c */
            var _lmIsSp = function (c) { return c && c.spectator > 0; };
            if (_lmKeepSp) {
                var _lmKeptIdx = /** @type {Record<string, LmCell>} */ ({});
                for (var _lmKi in this.indexedCells) {
                    if (_lmIsSp(this.indexedCells[_lmKi])) _lmKeptIdx[_lmKi] = this.indexedCells[_lmKi];
                }
                this.indexedCells = _lmKeptIdx;
                this.cells = lmIdxFilter(this.cells || [], '_cellsIdx', _lmIsSp);
            } else {
                this.indexedCells = {};
                this.cells = [];
            }
            /* the jelly point grid (and the frame's jelly list) still hold the old world's
             * cells; a tab that is hidden or disconnected may not draw another frame */
            if (typeof this.clearJellyIndex === 'function') this.clearJellyIndex();
            if (typeof drawRender !== 'undefined' && drawRender && drawRender._jellyCellsScratch) drawRender._jellyCellsScratch.length = 0;
            if (_lmKeepSp) this.playerCells = lmIdxClear(this.playerCells, '_playerIdx');
            else this.playerCells = [];
            if (!_lmKeepSp) this.playerCellsMulti = []; //for multi fix
            this.playerCellIDs = [];
            if (this._playerCellIDSet) this._playerCellIDSet.clear();
            /* the Sticky cell target (a cell id) was of this world: the next one (a server change,
             * ClearAll, a respawn wipe) reuses ids, and its ring and right-button aim went to
             * whatever cell got that id */
            if (this === window.legendmod) this.selected = null;
            /* the merge timing of the cells that left ends here, also when no accepted update
             * follows (ClearAll, a respawn flush, a connection change; the units: their own flush) */
            if (window.MergeTimerController && typeof window.MergeTimerController.reset === 'function') window.MergeTimerController.reset();
            /* Clear stale server-color → team-color mappings to prevent
             * colors from a previous server leaking into a new one */
            if (this._colorByRawMap) this._colorByRawMap.clear();
            if (this._colorByRawNick) this._colorByRawNick.clear();
            /* LB-R18: a new connection (connect() and Practice raise _connectSeq before this) drops
             * the old list's expiry timer; a closed socket keeps it, so its emptied list blanks the
             * data column once */
            if (this._lmLbExpT && this._lmLbExpSeq !== (this._connectSeq || 0)) {
                clearTimeout(this._lmLbExpT);
                this._lmLbExpT = null;
            }
            this.ghostCells = [];
            if (_lmKeepSp) {
                this.food = lmIdxClear(this.food, '_foodIdx');
                /* the other connections' pellets stay in the food list, this socket's go */
                if (typeof lmFoodRebuild === 'function') lmFoodRebuild();
                this.viruses = lmIdxFilter(this.viruses || [], '_virusIdx', _lmIsSp);
            } else {
                this.food = [];
                this.foodMulti = []; //for multi fix
                /* every connection's cells left the world above: per-connection index and food list too */
                if (typeof lmObsResetAll === 'function') lmObsResetAll();
                this.viruses = [];
            }
            this.removedCells = [];
            /* Only a connection-level flush resets the multibox units. A ClearAll packet or
             * the Expanding Land respawn flush keeps their sockets, so their own-cell IDs
             * and spectate state must survive (they come back only with opcode 32). */
            if (_connectionLevelFlush && typeof spects !== "undefined" && spects) {
                for (var s = 0; s < spects.length; s++) {
                    /* one that throws must not keep the flush below (flushSpecsData) from closing them all */
                    if (spects[s] && typeof spects[s].flushCellsData === "function") {
                        try { spects[s].flushCellsData(); } catch (e) { console.error('[SPECT] flush of connection ' + spects[s].number + ' failed:', e); }
                    }
                }
            }
            /*
             * A ClearAll packet is primarily an entity-store reset.
             *
             * Expanding Land has a dynamic authoritative border.  During an
             * in-session tab resync, resetting that border to ±7071 corrupts the
             * current tier until the server happens to resize the map again.
             *
             * Real connection/server changes still call flushCellsData() without
             * preserveMapGeometry, so stale borders are still removed there.
             */
            /* agar.io sends its full border only at the handshake: a ClearAll on the same socket
             * keeps it (the view rects that follow used to become the map) */
            var _lmKeepFull = !preserveMapGeometry && !_connectionLevelFlush && !LM.isLegendWorld && this.connectionIntegrity &&
                this.serverType !== 'deltio' && this._lmFullBorderNow();
            if (_lmKeepFull) {
                this._lmApplyFullBorder(_lmKeepFull.minX, _lmKeepFull.minY, _lmKeepFull.maxX, _lmKeepFull.maxY);
                this.mapOffsetFixed = true;
                if (typeof ogario !== 'undefined') ogario.mapOffsetFixed = true;
                this.viewX = this.mapMidX;
                this.viewY = this.mapMidY;
            } else if (!preserveMapGeometry) {
                if (this.connectionIntegrity) {
                    this.mapMinX = 0;
                    this.mapMinY = 0;
                    this.mapMaxX = 14142;
                    this.mapMaxY = 14142;
                    this.mapMidX = 7071;
                    this.mapMidY = 7071;
                    this.mapOffsetX = -7071;
                    this.mapOffsetY = -7071;
                } else {
                    this.mapMinX = -7071;
                    this.mapMinY = -7071;
                    this.mapMaxX = 7071;
                    this.mapMaxY = 7071;
                    this.mapMidX = 0;
                    this.mapMidY = 0;
                    this.mapOffsetX = 0;
                    this.mapOffsetY = 0;
                }

                this.viewX = (this.mapMinX + this.mapMaxX) / 2;
                this.viewY = (this.mapMinY + this.mapMaxY) / 2;
            }
            this.Waves = [];

            //for SPECT
            //this.ghostCellsStep = 0;
            if (_connectionLevelFlush) {
                this.flushSpecsData();
            }
        },
        /* Spectator toggles: the spectator mode, set here only: 'off', 'ingame' (one spectator following the cursor)
         * or 'full' (the Full Map tiles). window.lmSpecMode holds it, window.fullSpectator /
         * ingameSpectator follow it for their readers. The two are exclusive: pressing the active
         * mode's hotkey or button turns it off, pressing the other one switches to it (Full Map
         * already shows what the in-game spectator would; with the flags set independently,
         * in-game on then Full Map on opened no grid, and in-game off then closed the grid).
         * A change closes only the spectators of another role (tile set: Full Map tile; no tile:
         * the in-game spectator), never a multibox unit, and leaves the main connection's own
         * spectate state alone (it went through flushSpecsData when no unit was open). Full Map is
         * checked before anything closes: refused (a private server: the toast; a replay or
         * Practice: quietly), the previous mode stays (the in-game spectator was closed first).
         * Without the spectator licence (_lmSpecEligible) no mode goes on, quietly: the hotkey set
         * the mode with its buttons hidden and nothing opened, and the grid opened at the next
         * border packet once the licence or clan tag was there, without a key press. */
        /** @param {string} mode */
        _lmSpecSetMode(mode) {
            if (mode !== 'ingame' && mode !== 'full') mode = 'off';
            if (mode !== 'off' && !this._lmSpecEligible()) return;
            /* MB-R28 (removed): the in-game spectator is now compatible with
             * multibox units — the tests explicitly verify that the spectator
             * starts beside a unit and the multibox switch keys skip it.
             * Full Map is likewise compatible (it feeds the dedup engine). */
            if (mode === 'full' && window.lmSpecMode !== 'full') {
                if (this._lmSpecLocal()) return;
                if (this._lmFullMapModeOff()) {
                    toastr.warning(lmT('pkg.fmg4w.fullMapModeOff'));
                    return;
                }
                if (!this.integrity || !(typeof lmFullMapTilePlan === 'function' && lmFullMapTilePlan())) {
                    toastr.error(lmT('game2.spPrivateNoFull'));
                    return;
                }
            }
            window.lmSpecMode = mode;
            window.fullSpectator = mode === 'full';
            window.ingameSpectator = mode === 'ingame';
            /* MB-R40 (here and in the close loops below, as flushSpecsData): a close that throws (its
             * socket is closed anyway, Spect.closeConnection) is reported and does not stop the
             * loop: it skipped the connections after it and the compaction of spects */
            var sp = window.spects || [], keep = [], units = 0;
            for (var i = 0; i < sp.length; i++) {
                var s = sp[i];
                if (!s) continue;
                if (s.player) { keep.push(s); units++; continue; }
                if ((s.tile != null ? 'full' : 'ingame') === mode) { keep.push(s); continue; }
                try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); }
            }
            if (keep.length !== sp.length) window.spects = keep;
            /* no unit left: a stale "a multibox player exists" made the next death spawn one */
            if (typeof lmMbSyncExists === 'function') lmMbSyncExists();
            else if (!units && this.multiBoxPlayerExists) {
                this.multiBoxPlayerExists = false;
                if (window.legendmod) window.legendmod.multiBoxPlayerExists = false;
            }
            /* MB-R27: only open a new spectator when the mode has none of its kind yet.
             * Without this check, calling _lmSpecSetMode('ingame') when an in-game
             * spectator already exists would keep the existing one AND add another. */
            if (mode !== 'off') {
                var hasKind = keep.some(function (s) { return !s.player && (s.tile != null ? 'full' : 'ingame') === mode; });
                if (!hasKind) this.addSpect();
            }
        },
        /* Full Map only on a server with at most LM_FULLMAP_MAX_PLAYERS players (owner: its 15 extra
         * connections must not overload a crowded server), counted as the whole agar.io leaderboard
         * (opcode 53 lists every player; the bots panel counts the same). Once over, it opens again at
         * LM_FULLMAP_REOPEN_PLAYERS or fewer (no flapping at the limit). _lmFullMapCrowd: undefined
         * until the first leaderboard of a server, then true / false; the grid is re-checked only when
         * it changes. An empty list is a count only when a whole board of this connection came with
         * nobody in it (opcode 53, _lmLbSeq): 0 players, the grid may open. Before the first board
         * (the list connect() emptied) it is no count, as before; it was the same for both, so a
         * server with nobody listed never opened the grid. */
        _lmFullMapCrowdCheck() {
            var n = this.leaderboard ? this.leaderboard.length : 0;
            if (!n && this._lmLbSeq !== (this._connectSeq || 0)) return;
            var max = typeof LM_FULLMAP_MAX_PLAYERS === 'number' ? LM_FULLMAP_MAX_PLAYERS : 180;
            var reopen = typeof LM_FULLMAP_REOPEN_PLAYERS === 'number' ? LM_FULLMAP_REOPEN_PLAYERS : 170;
            var crowd = this._lmFullMapCrowd === true ? n > reopen : n > max;
            if (crowd === this._lmFullMapCrowd) return;
            this._lmFullMapCrowd = crowd;
            if (window.lmSpecMode === 'full') this._lmSpecReconcile();
        },
        /* Teams and Battle Royale: no Full Map grid until a recording shows it works there (owner) */
        _lmFullMapModeOff() {
            return this.gameMode === ':teams' || this.gameMode === ':battleroyale';
        },
        /* a replay or Practice session (no game server to spectate) */
        _lmSpecLocal() {
            var ws = typeof this.ws === 'string' ? this.ws : '';
            return !!((window.LMPractice && window.LMPractice.on) || window._lmEvReplayOn ||
                ws.indexOf('replay') >= 0 || ws.indexOf('lm-practice:') === 0);
        },
        /* Opens what the spectator mode lacks (LM.addSpect: every main border packet and mode
         * change). In-game: one in-game spectator if there is none. Full Map: once the main border
         * is fixed, a tile for every planned index without a spectator, at most LM_FULLMAP_MAX
         * spectator sockets; a tile whose index left the plan is closed. A tile that gave up
         * (failed), was refused (114) or asked for a captcha (85) keeps its slot and is not opened
         * again here (a failed one retries itself every 3 min, spect.js onclose, and
         * window.lmFullMapRetry reconnects it at once; off / on starts over). It
         * checked only "is any spectator open": one lost tile was never replaced, and with a tile
         * removed (captcha) the grid stayed one short. */
        _lmSpecReconcile() {
            var mode = window.lmSpecMode, sp = window.spects || [], i, s;
            /* MB-R26: mode 'off' — close all residual non-player spectator connections that
             * somehow survived. A mode switch to 'off' (_lmSpecSetMode) already closes them,
             * but a reconciliation call in mode 'off' should clean up any leak. */
            if (mode !== 'ingame' && mode !== 'full') {
                if (mode === 'off' || !mode) {
                    var _offKeep = [];
                    for (i = 0; i < sp.length; i++) {
                        s = sp[i];
                        if (s && !s.player) { try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); } }
                        else if (s) _offKeep.push(s);
                    }
                    if (_offKeep.length !== sp.length) window.spects = _offKeep;
                }
                return;
            }
            /* a replay or Practice is no game server: open nothing and keep the mode quietly (the
             * "private server" toast turned Full Map off, so it stayed off back on agar.io; an
             * in-game spectator threw on every Practice border or connected to the replay URL).
             * A spectator of the live server still open here is closed: the connection flush of
             * Practice and of the replay join closes them all, this keeps it so if a way in skips it
             * (its cells would be drawn over the replay or the arena); multibox units stay */
            /* Sigmally / Senpa the same: spect.js has no protocol for them (addSpect hides the buttons).
             * An Expanding Land private room too: its URL holds a spent single-use ticket (a spectator
             * opening it was refused and retried every 3 min for ever) */
            if (this._lmSpecLocal() || this.serverType === 'sigmally' || this.serverType === 'senpa' ||
                (window._lmIsRoomUrl && window._lmIsRoomUrl(this.ws))) {
                var lk = [];
                for (i = 0; i < sp.length; i++) {
                    s = sp[i];
                    if (s && !s.player) { try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); } }
                    else if (s) lk.push(s);
                }
                if (lk.length !== sp.length) window.spects = lk;
                return;
            }
            if (mode === 'ingame') {
                /* MB-R27: close any Full Map tiles that shouldn't be here in in-game mode,
                 * and enforce exactly one ordinary spectator (close extras). MB-R40: the kept
                 * ones go to a new list (nulls written into the live spects stayed there when a
                 * close threw before the compaction) */
                var _igKeep = [], _igOrd = null;
                for (i = 0; i < sp.length; i++) {
                    s = sp[i];
                    if (!s) continue;
                    if (!s.player && s.tile != null) {
                        try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); }
                        continue;
                    }
                    if (!s.player) {
                        /* second ordinary spectator: close it */
                        if (_igOrd) { try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); } continue; }
                        _igOrd = s;
                    }
                    _igKeep.push(s);
                }
                if (_igKeep.length !== sp.length) window.spects = _igKeep;
                if (!_igOrd) addSpectator();
                return;
            }
            /* Full Map on and the player moved to Teams / Battle Royale, or the server has too many
             * players or no count yet (_lmFullMapCrowdCheck): its tiles close, quietly, the mode stays
             * and the grid opens again when it may (FFA, Experimental or Party; few enough players).
             * MB-R27: an ordinary spectator (no tile) closes too, as in the open grid below: the
             * in-game mode is off while Full Map is the mode, so none belongs here (it survived).
             * A1: a private server (no integrity) the same: its "private server" toast and mode
             * off here turned Full Map off for good after a visit (the user's own press still gets
             * the toast, _lmSpecSetMode) */
            if (this._lmFullMapModeOff() || !this.integrity || this._lmFullMapCrowd !== false) {
                var kept = [];
                for (i = 0; i < sp.length; i++) {
                    s = sp[i];
                    if (s && !s.player) { try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); } }
                    else if (s) kept.push(s);
                }
                if (kept.length !== sp.length) window.spects = kept;
                return;
            }
            if (!this.mapOffsetFixed) return;
            var plan = typeof lmFullMapTilePlan === 'function' ? lmFullMapTilePlan() : null;
            if (!plan) {
                toastr.error(lmT('game2.spPrivateNoFull'));
                this._lmSpecSetMode('off');
                return;
            }
            var max = typeof LM_FULLMAP_MAX === 'number' ? LM_FULLMAP_MAX : 15;
            var n = plan.tiles.length, have = this._lmSpecHave || (this._lmSpecHave = []), keep = [], open = 0;
            for (i = 0; i < n; i++) have[i] = false;
            for (i = 0; i < sp.length; i++) {
                s = sp[i];
                if (!s) continue;
                if (!s.player && s.tile != null) {
                    if (!(s.tile >= 0 && s.tile < n) || have[s.tile]) {
                        try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); }
                        continue;
                    }
                    have[s.tile] = true;
                    open++;
                } else if (!s.player) {
                    /* MB-R27: ordinary spectators do not belong in Full Map mode.
                     * Close them so they do not count against the tile limit. */
                    try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); }
                    continue;
                }
                keep.push(s);
            }
            if (keep.length !== sp.length) window.spects = keep;
            for (i = 0; i < n && open < max; i++) {
                if (have[plan.tiles[i].index]) continue;
                addFullSpectator(plan.tiles[i].index);
                open++;
            }
        },
        /* Ends multibox: closes the multibox units only (player true) and gives the focus back to
         * the main player. Full Map tiles and the in-game spectator stay open, and so does the
         * main connection's own state (flushSpecsData, which closes everything, is for a server
         * change or a lost main connection). With the main player not in a game the menu opens,
         * as after the death of the last player. Their slots are freed (application.mbDisable). */
        _lmMbStop() {
            var sp = window.spects || [], keep = /** @type {LmMbUnit[]} */ ([]), closed = 0, gone = /** @type {LmMbUnit[]} */ ([]);
            /* the units' lives end here without terminate: lifeEnd when one was the player you
             * steer, or a unit lived and the main player does not (nothing of ours lives after) */
            var lifeEnd = typeof lmMbSteersLiving === 'function' && lmMbSteersLiving();
            for (var i = 0; i < sp.length; i++) {
                var s = sp[i];
                if (!s) continue;
                if (!s.player) { keep.push(s); continue; }
                if (lmMbAlive(s) && !this.play) lifeEnd = true;
                s._lmRemoved = true;
                try { if (typeof s.closeConnection === 'function') s.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + s.number + ' failed:', e); }
                gone.push(s);
                closed++;
            }
            if (keep.length !== sp.length) window.spects = keep;
            if (typeof lmMbPlayers !== 'undefined') lmMbPlayers.releaseAll();
            /* lmMbSyncExists: the one writer of multiBoxPlayerExists (no unit is left) */
            if (typeof lmMbSyncExists === 'function') lmMbSyncExists();
            else { this.multiBoxPlayerExists = false; if (window.legendmod) window.legendmod.multiBoxPlayerExists = false; }
            /* back to P1 through the selection operation (automatic, no spawn: lmSetMbUnit) */
            if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers.selectPlayer) lmMbPlayers.selectPlayer(null, 'stop');
            else lmSetMbUnit(0);
            /* Pause, permanent feed, the aim lock, the phone's held Feed: not taken over by P1 */
            if (lifeEnd && window.application && typeof window.application._lmLifeInputEnd === 'function') window.application._lmLifeInputEnd(true);
            for (var g = 0; g < gone.length; g++) if (typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerRemoved', gone[g], 'disabled');
            if (closed && !this.play && window.application && typeof window.application.showMenu === 'function') window.application.showMenu();
            return closed;
        },
        flushSpecsData() {
            this.isSpectateEnabled = false;
            this.isFreeSpectate = false;
            this._isWorldSpectating = false;
            this._worldSpecPanX = 0;
            this._worldSpecPanY = 0;
            var gone = /** @type {LmMbUnit[]} */ ([]);
            if (window.spects) {
                /* every connection runs its closing path (socket, timers, generation): one that
                 * throws left the ones after it open on the old server, still in spects */
                window.spects.forEach((spect) => {
                    if (!spect) return;
                    if (spect.player) { spect._lmRemoved = true; gone.push(spect); }
                    try { spect.closeConnection(); } catch (e) { console.error('[SPECT] close of connection ' + spect.number + ' failed:', e); }
                })
                window.spects = [];
            }
            /* every player slot is free again (the profiles keep their slots, application.mbSlots) */
            if (typeof lmMbPlayers !== 'undefined') lmMbPlayers.releaseAll();
            /* No multibox player exists any more; a stale true made every later
             * death silently spawn a new multibox unit instead of the death menu.
             * lmMbSyncExists is its one writer. */
            if (typeof lmMbSyncExists === 'function') lmMbSyncExists();
            else { this.multiBoxPlayerExists = false; if (window.legendmod) window.legendmod.multiBoxPlayerExists = false; }
            /* every unit is closed: a focus left on one froze the main cell and camera
             * (HUD "[MB 2/1]"); back to P1 through the selection operation (automatic: lmSetMbUnit) */
            if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers.selectPlayer) lmMbPlayers.selectPlayer(null, 'session');
            else lmSetMbUnit(0);
            /* a server change or a lost main connection (flushCellsData of the main connection, which
             * also ends the main player's life and already gave it the focus) with multibox units:
             * every life of ours ended, so the Pause, permanent feed, aim lock and the phone's held
             * Feed of the unit you steered are not taken over by the next life (a main player alone
             * keeps its old behaviour) */
            if (gone.length && window.application && typeof window.application._lmLifeInputEnd === 'function') window.application._lmLifeInputEnd(true);
            for (var g = 0; g < gone.length; g++) if (typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerRemoved', gone[g], 'closed');
        },
        /* A map border is four finite numbers with max above min on both axes. */
        /**
         * @param {number} minX
         * @param {number} minY
         * @param {number} maxX
         * @param {number} maxY
         */
        _lmBorderValid(minX, minY, maxX, maxY) {
            return Number.isFinite(minX) && Number.isFinite(minY) && Number.isFinite(maxX) && Number.isFinite(maxY) &&
                maxX - minX >= 1 && maxY - minY >= 1;
        },
        /* Opcode 64 (map border), plain and compressed. The server's raw border is kept as a frozen
         * snapshot of this connection (_lmServerBorder, epoch = connect sequence); the beacon and the
         * tab-return restore re-apply only that, never a box derived from food, camera or viewport.
         * A NaN, infinite, reversed or empty border is dropped before mapSize or the tier change. */
        /**
         * @param {number} minX
         * @param {number} minY
         * @param {number} maxX
         * @param {number} maxY
         * @param {string=} src
         */
        _lmOnServerBorder(minX, minY, maxX, maxY, src) {
            if (!this._lmBorderValid(minX, minY, maxX, maxY)) {
                if (!(this._lmBorderWarnAt > Date.now() - 5000)) {
                    this._lmBorderWarnAt = Date.now();
                    console.warn('[Protocol] Ignoring an invalid map border:', minX, minY, maxX, maxY);
                }
                return false;
            }
            this.viewMinX = minX; this.viewMinY = minY; this.viewMaxX = maxX; this.viewMaxY = maxY;
            this._lmServerBorder = Object.freeze({ minX: minX, minY: minY, maxX: maxX, maxY: maxY, epoch: this._connectSeq || 0 });
            this.setMapOffset(minX, minY, maxX, maxY);
            /* Bot frame: the player's own connection only (a multibox unit or spectator has its own frame).
             * agar.io gives every connection its own map: the full border is 14073..14210 wide and high
             * (a scale per axis) with its own centre, and playing connections also get small view-rect
             * borders (about 4250 x 2560) that are not the map. The first border wider and taller than
             * 14000 on this connection is its map; the bots get the mouse and the ghost cells in canonical
             * units, (raw - centre) * 14142.135623730952 / width, and map them into their own map. */
            if (maxX - minX > 14000 && maxY - minY > 14000 && window.userBots && this === window.legendmod &&
                !(window.userBots.offsetFixed && window.userBots.offsetSeq === (this._connectSeq || 0))) {
                window.userBots.offsetX = (minX + maxX) / 2;
                window.userBots.offsetY = (minY + maxY) / 2;
                window.userBots.scaleX = 14142.135623730952 / (maxX - minX);
                window.userBots.scaleY = 14142.135623730952 / (maxY - minY);
                window.userBots.offsetSeq = this._connectSeq || 0;
                window.userBots.offsetFixed = true;
                /* this server is ready: bots stopped by the server change start again here (once) */
                if (window._lmBotsResume && typeof window._lmBotsTryResume === 'function') setTimeout(window._lmBotsTryResume, 0);
            }
            return true;
        },
        /* this connection's last valid border, or null (none yet, or from an earlier socket) */
        _lmServerBorderNow() {
            var b = this._lmServerBorder;
            return b && b.epoch === (this._connectSeq || 0) ? b : null;
        },
        /* Re-derive the map from the snapshot. always=false: only when the map no longer matches it
         * (offset, size or bounds), so a normal tab return leaves the camera and map alone. */
        /**
         * @param {string=} why
         * @param {boolean=} always
         */
        _lmReapplyServerBorder(why, always) {
            var b = this._lmServerBorderNow();
            if (!b) return false;
            if (!always && this.mapOffset === 0 && this.mapSize === ~~(b.maxX - b.minX) &&
                this.mapMinX === b.minX && this.mapMinY === b.minY && this.mapMaxX === b.maxX && this.mapMaxY === b.maxY) return false;
            this.mapOffsetFixed = false;
            this.setMapOffset(b.minX, b.minY, b.maxX, b.maxY);
            return true;
        },
        /*
         * agar.io's full map border (the first opcode 64 over 14000 x 14000; it comes twice at the
         * handshake and never changes; the ~4250 x 2560 view rects sent while playing never count).
         * Every connection gets its own offset, mirror and scale per axis: borders 14073..14211
         * wide and 14072..14199 high, so the real edges are used, not mapOffset 7071 - right
         * (which put mapMinX 47.6 off the real edge on a 14189.6 wide border). Cells stay in the
         * raw frame; raw + mapOffsetX is the centred coordinate (map centre 0) the minimap,
         * sectors, death markers, waves and the team relay use; mapMidX/Y = the exact centre, so
         * Rotate Map (translateX/Y) mirrors about it; mapSize / mapOffset stay 14142 / 7071 (the
         * minimap and sector scale; an edge is at most 0.2% past it). C and k of spect.js's
         * transform: world = k * (raw - C), the full map 14142.1356 wide edge to edge.
         * Kept for the connection (_lmFullBorder): a ClearAll restores it (flushCellsData).
         */
        /**
         * @param {number} left
         * @param {number} top
         * @param {number} right
         * @param {number} bottom
         */
        _lmApplyFullBorder(left, top, right, bottom) {
            this.mapOffsetX = -(left + right) / 2;
            this.mapOffsetY = -(top + bottom) / 2;
            this.mapMinX = left;
            this.mapMinY = top;
            this.mapMaxX = right;
            this.mapMaxY = bottom;
            this.mapMidX = (left + right) / 2;
            this.mapMidY = (top + bottom) / 2;
            this._lmBorderCX = (left + right) / 2;
            this._lmBorderCY = (top + bottom) / 2;
            this._lmBorderKX = 14142.135623730952 / (right - left);
            this._lmBorderKY = 14142.135623730952 / (bottom - top);
            this._lmFullBorder = Object.freeze({ minX: left, minY: top, maxX: right, maxY: bottom, epoch: this._connectSeq || 0 });
        },
        /* this connection's agar.io full border, or null (none yet, or from an earlier socket) */
        _lmFullBorderNow() {
            var b = this._lmFullBorder;
            return b && b.epoch === (this._connectSeq || 0) ? b : null;
        },
        /**
         * @param {number} left
         * @param {number} top
         * @param {number} right
         * @param {number} bottom
         */
        setMapOffset(left, top, right, bottom) {
            /* a NaN, infinite, reversed or empty border changes nothing (see _lmOnServerBorder) */
            if (!this._lmBorderValid(left, top, right, bottom)) return;
            /* LMEvents 'connectionReady': once per connection, at its first map border (it comes
             * right after the handshake on every server type), sent after this packet is read:
             * { server: host, mode: game mode, session: lmSessionType() } */
            if (this === window.legendmod && this._lmReadySeq !== this._connectSeq) {
                this._lmReadySeq = this._connectSeq;
                var _lmRdy = this, _lmRdySeq = this._connectSeq;
                setTimeout(function () {
                    if (_lmRdy._connectSeq !== _lmRdySeq || !window.LMEvents._has('connectionReady')) return;
                    window.LMEvents.emit('connectionReady', {
                        server: typeof _lmHostOnly === 'function' ? _lmHostOnly(_lmRdy.ws) : '',
                        mode: String(_lmRdy.gameMode || '').replace(/^:/, ''),
                        session: typeof window.lmSessionType === 'function' ? window.lmSessionType() : ''
                    });
                }, 0);
            }
            var temp, temp2;
            if ($("#server-token").val().includes("replay^")) {
                temp = $("#server-token").val().replace('replay^', '').split('(')[0].split('.lm')[0];
                if (temp.length === 7) {
                    temp2 = true;
                }
            }

            var pWidth = Math.abs(right - left);
            var pHeight = Math.abs(bottom - top);

            if (LM.isLegendWorld) {
                /* Expanding Land: dynamic sizing from border values */
                var newMapSize = ~~pWidth;
                this.mapOffset = 0;
                LM.mapOffset = 0;
                if (this.mapOffsetFixed && this.mapSize && newMapSize !== this.mapSize) {
                    this.mapOffsetFixed = false;
                }
                this.mapSize = newMapSize;

                /* The server uses a circular map: border diameter = 2 * size / √π.
                 * Convert back to the internal map size before comparing
                 * against tier thresholds so the display matches the server. */
                var internalSize = newMapSize * Math.sqrt(Math.PI) / 2;
                var tierSizes = [7071, 10000, 14142, 20000, 28284, 40000, 56569, 80000, 113137, 160000, 226274, 320000, 452548];
                var derivedTier = 0;
                for (var ti = tierSizes.length - 1; ti >= 0; ti--) {
                    if (internalSize >= tierSizes[ti] - 2) { derivedTier = ti; break; }
                }
                LM.mapTier = derivedTier;
            } else if ((this.connectionIntegrity && this.serverType !== 'deltio') || temp2) {
                /* agar.io standard server: hardcoded 14142 */
                this.mapSize = 14142;
                this.mapOffset = this.mapSize / 2;
                LM.mapOffset = this.mapOffset;
            } else {
                /*
                 * MultiOgar / generic private servers:
                 *
                 * Opcode 64 is the authoritative border for THIS connection.
                 *
                 * NEVER inherit mapSize from the previous arena.
                 * In particular, switching from Expanding Land can leave mapSize at
                 * 80000 / 160000 / etc. The old "only grow" test then makes a normal
                 * MultiOgar map appear in the bottom-right corner.
                 */
                if (
                    Number.isFinite(pWidth) &&
                    pWidth > 0 &&
                    Number.isFinite(pHeight) &&
                    pHeight > 0
                ) {
                    this.mapSize = Math.max(pWidth, pHeight);
                }

                this.mapOffset = this.mapSize / 2;
                LM.mapOffset = this.mapOffset;
            }

            /*
             * Every opcode-64 packet from a generic MultiOgar/private server is an
             * authoritative map-border packet.
             */
            var isGenericPrivate =
                !LM.isLegendWorld &&
                (!this.connectionIntegrity || this.serverType === 'deltio') &&
                !temp2;

            /*
             * Official agar.io (as in Delta): only a border larger than
             * 14000 x 14000 is the full map, and once it is fixed later opcode 64
             * packets on this connection are ignored (agar.io also sends smaller
             * ones during play, which shifted the offset).
             */
            var isFullPacket =
                (this.connectionIntegrity && !LM.isLegendWorld && this.serverType !== 'deltio')
                    ? (!this.mapOffsetFixed && pWidth > 14000 && pHeight > 14000)
                    : (isGenericPrivate ||
                        (pWidth > 6000 && pHeight > 6000) ||
                        (pWidth >= (this.mapSize - 500)));

            if (!this.mapOffsetFixed || isFullPacket) {
                if (LM.isLegendWorld) {
                    /* Expanding Land: centred coordinates, every border packet taken as it is, so the
                     * map grows and shrinks with the server. Kept apart from the agar.io branch below,
                     * whose offset math with mapOffset 0 gives min = max (an EL replay with a
                     * 7-character token, or an EL socket counted as integrity). The minimap omits
                     * LM.mapOffset for EL. */
                    this.mapOffsetX = this.mapSize / 2;
                    this.mapOffsetY = this.mapSize / 2;
                    this.mapMinX = left;
                    this.mapMinY = top;
                    this.mapMaxX = right;
                    this.mapMaxY = bottom;
                    /* spect.js: Expanding Land units share this frame (no centre or scale needed) */
                    this._lmBorderCX = this._lmBorderCY = this._lmBorderKX = this._lmBorderKY = null;
                } else if ((this.connectionIntegrity && this.serverType !== 'deltio') || temp2) {
                    var _lmFull = isFullPacket ? null : this._lmFullBorderNow();
                    if (isFullPacket) {
                        this._lmApplyFullBorder(left, top, right, bottom);
                    } else if (_lmFull) {
                        /* a view rect after a ClearAll (mapOffsetFixed off): the full border stays */
                        this._lmApplyFullBorder(_lmFull.minX, _lmFull.minY, _lmFull.maxX, _lmFull.maxY);
                        this.mapOffsetFixed = true;
                    } else {
                        /* no full border on this connection yet (a replay that starts later):
                         * provisional from this one, as before */
                        this.mapOffsetX = this.mapOffset - right;
                        this.mapOffsetY = this.mapOffset - bottom;
                        this.mapMinX = -this.mapOffset - this.mapOffsetX;
                        this.mapMinY = -this.mapOffset - this.mapOffsetY;
                        this.mapMaxX = this.mapOffset - this.mapOffsetX;
                        this.mapMaxY = this.mapOffset - this.mapOffsetY;
                    }
                } else {
                    var currentWidth =
                        (this.mapMaxX != null && this.mapMinX != null)
                            ? (this.mapMaxX - this.mapMinX)
                            : 0;

                    if (
                        isGenericPrivate ||
                        !this.mapOffsetFixed ||
                        pWidth >= currentWidth
                    ) {
                        /*
                         * Private servers derive their origin from the actual
                         * border packet. Their minimap adds LM.mapOffset, so
                         * hardcoding another half-map here double-shifts
                         * coordinates toward the lower-right.
                         * Centre each axis on its own midpoint. Same value as
                         * mapOffset - right/bottom for the axis equal to mapSize,
                         * but a shorter axis of a non-square border was
                         * bottom-aligned before.
                         */
                        this.mapOffsetX =
                            -(left + right) / 2;
                        this.mapOffsetY =
                            -(top + bottom) / 2;
                        this._lmBorderCX = (left + right) / 2;
                        this._lmBorderCY = (top + bottom) / 2;
                        this._lmBorderKX = this._lmBorderKY = 1;

                        this.mapMinX = left;
                        this.mapMinY = top;
                        this.mapMaxX = right;
                        this.mapMaxY = bottom;
                    }
                }
                this.mapMidX = (this.mapMaxX + this.mapMinX) / 2;
                this.mapMidY = (this.mapMaxY + this.mapMinY) / 2;
                if (!this.mapOffsetFixed) {
                    this.viewX = (right + left) / 2;
                    this.viewY = (bottom + top) / 2;
                }
                if (isFullPacket) {
                    this.mapOffsetFixed = true;
                }
            }

            /* Synchronize legendmod (LM) map boundary state */
            LM.mapSize = this.mapSize;
            LM.mapOffset = this.mapOffset;
            LM.mapOffsetX = this.mapOffsetX;
            LM.mapOffsetY = this.mapOffsetY;
            LM.mapMinX = this.mapMinX;
            LM.mapMinY = this.mapMinY;
            LM.mapMaxX = this.mapMaxX;
            LM.mapMaxY = this.mapMaxY;
            LM.mapMidX = this.mapMidX;
            LM.mapMidY = this.mapMidY;
            LM.mapOffsetFixed = this.mapOffsetFixed;
            if (typeof ogario !== 'undefined') ogario.mapOffsetFixed = this.mapOffsetFixed;
            this.addSpect();
        },
        addSpect() {
            /* a unit / spectator border that came before the main one (spect.js setMapOffset) */
            var pend = this.mapOffsetFixed && window.spects;
            if (pend) for (var pi = 0; pi < pend.length; pi++) {
                var pb = pend[pi] && pend[pi]._lmPendingBorder;
                if (pb && typeof pend[pi].setMapOffset === 'function') pend[pi].setMapOffset(pb[0], pb[1], pb[2], pb[3]);
            }
            if (this._lmSpecEligible()) {
                /* no spectator on Sigmally / Senpa (_lmSpecReconcile opens nothing there) */
                var noSp = this.serverType === 'sigmally' || this.serverType === 'senpa';
                $('#set-fullSpectator')[noSp ? 'hide' : 'show']();
                $('#set-ingameSpectator')[noSp ? 'hide' : 'show']();
                this._lmSpecReconcile();
            } else {
                $('#set-fullSpectator').hide();
                $('#set-ingameSpectator').hide();
                /* the licence or the clan tag went away while a mode was on: its spectators closed
                 * with the hidden buttons (they stayed open with no button to turn them off, and
                 * the grid opened again once the licence came back); multibox units stay */
                if (window.lmSpecMode === 'full' || window.lmSpecMode === 'ingame') this._lmSpecSetMode('off');
            }
        },
        /* The spectator modes (in-game spectator, Full Map) are for a licence or the clan tag with
         * a '?' in the nick: the gate of the buttons (addSpect) and of the mode (_lmSpecSetMode) */
        _lmSpecEligible() {
            var nick = $("#nick").val();
            return !!((typeof nick === 'string' && nick.includes('?') && $("#clantag").val() === window.clanTagLc) || window.proLicenceUID);
        },
        /**
         * @param {number} x
         * @param {number} y
         * @param {number} size
         */
        isInView(x, y, size) {
            var x2s = this.canvasWidth / 2 / this.scale;
            var y2s = this.canvasHeight / 2 / this.scale;
            //console.log("x:" + x + " y:" + y + " i:" + i  + " result:" + !(x + i < this.viewX - s || y + i < this.viewY - o || x - i > this.viewX + s || y - i > this.viewY + o));
            if (x + size < this.viewX - x2s || y + size < this.viewY - y2s || x - size > this.viewX + x2s || y - size > this.viewY + y2s) {
                return false;
            } else {
                return true;
            }
            //return !(x + size < this.viewX - x2s || y + size < this.viewY - y2s || x - size > this.viewX + x2s || y - size > this.viewY + y2s);
        }
    });
    window._lmCore_economy_handlers = true;
})();
