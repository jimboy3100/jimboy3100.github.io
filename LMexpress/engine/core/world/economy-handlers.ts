// @ts-check
/* economy-handlers.js — Wallet, session stats, potions, boosts, quests, match results, submessages.
 * Extracted from LMexpress/engine/ogario.v4.js legendmod (updateWalletInfo..isInView).
 */
(function () {
    /** @typedef {HTMLElement & { _lmCardReady?: boolean, _lmBusy?: boolean }} LmShareBtn */
    /** @typedef {{ playersEaten?: number, topPosition?: number, finalPosition?: number, highestMass?: number, finalMass?: number, timeTotal?: number, longestTimeAlive?: number, timeInLeaderboard?: number, massConsumed?: number, foodEaten?: number, normalCellsEaten?: number, virusesEaten?: number }} LmSessionStats */
    type LmShareBtn = HTMLElement & { _lmCardReady?: boolean, _lmBusy?: boolean };
    type LmSessionStats = { playersEaten?: number, topPosition?: number, finalPosition?: number, highestMass?: number, finalMass?: number, timeTotal?: number, longestTimeAlive?: number, timeInLeaderboard?: number, massConsumed?: number, foodEaten?: number, normalCellsEaten?: number, virusesEaten?: number };
    var LM = window.legendmod = window.legendmod || /** @type {LmConnection} */ (({}) as LmConnection);
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(LM, {
        /** @param {Array<{ type?: number, productId: string, amount: number }>} items */
        updateWalletInfo(items: Array<{ type?: number, productId: string, amount: number }>) {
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
        showSessionStats(u: LmSessionStats | null | undefined) {
            /* no Game Over card for a death Replay Studio handles again to rebuild (lmReplayChatCut) */
            if (!u || window._lmReplayQuiet) return;
            if (window.LMEvents._has('gameStats')) {
                window.LMEvents.emit('gameStats', {
                    time: Date.now(), playersEaten: ~~/** @type {number} */ ((u.playersEaten) as number), topPosition: ~~/** @type {number} */ ((u.topPosition) as number), highestMass: ~~/** @type {number} */ ((u.highestMass) as number),
                    finalMass: ~~/** @type {number} */ ((u.finalMass) as number), secondsAlive: ~~/** @type {number} */ ((u.timeTotal || u.longestTimeAlive) as number)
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
            function fmtTime(secs: number | string | null | undefined) {
                if (!secs && secs !== 0) return '—';
                var s = parseInt(/** @type {string} */ ((secs) as string), 10);
                if (s < 60) return s + 's';
                var m = Math.floor(s / 60);
                var r = s % 60;
                return m + 'm ' + r + 's';
            }

            /* Format mass helper */
            /** @param {number | string | null | undefined} m */
            function fmtMass(m: number | string | null | undefined) {
                if (!m && m !== 0) return '0';
                m = parseInt(/** @type {string} */ ((m) as string), 10);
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
            var modal = /** @type {HTMLElement} */ ((container.firstChild) as HTMLElement);
            document.body.appendChild(modal);
            /* Death recap (LMexpress/modules/deathrecap.js): the last 20 s beside the card */
            try { if (window.LMDeathRecap) LMDeathRecap.card(modal, { mc: mc, pc: pc, pc2: pc2, tc: tc, tc2: tc2 }); } catch (e) { }

            if (_lmGraph) {
                try {
                    var gc = /** @type {HTMLCanvasElement} */ ((document.getElementById('lm-go-graph')) as HTMLCanvasElement), gx = /** @type {CanvasRenderingContext2D} */ ((gc.getContext('2d')) as CanvasRenderingContext2D);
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
                var b = (fresh && (/** @type {LmNewBest} */ (((nb)) as LmNewBest)).best) || _lmPersonalBests().best;
                if (!b || !b.g) return;
                var row = document.getElementById('lm-go-best');
                if (!row) {
                    row = document.createElement('div');
                    row.id = 'lm-go-best';
                    row.style.cssText = 'padding:0 12px 10px;font-size:11px;text-align:center;color:' + tc2 + ';';
                    card.appendChild(row);
                }
                var rec = fresh && ((/** @type {LmNewBest} */ (((nb)) as LmNewBest)).mass || (/** @type {LmNewBest} */ (((nb)) as LmNewBest)).time);
                row.textContent = (rec ? '\ud83c\udfc5 ' + ((/** @type {LmNewBest} */ (((nb)) as LmNewBest)).mass && (/** @type {LmNewBest} */ (((nb)) as LmNewBest)).time ? lmT('game2.newBestBoth') : ((/** @type {LmNewBest} */ (((nb)) as LmNewBest)).mass ? lmT('game2.newBestMass') : lmT('game2.newBestTime'))) + ' \u00b7 ' : '') +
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
                var done = function (ok: boolean) { if (window.toastr) ok ? toastr.success(_lmTH('copyStats', '') + ' ✓') : toastr.warning(_lmTH('game2.copyFailed', '')); };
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
            var shareBtn: LmShareBtn | null = document.getElementById('lm-go-share');
            /* The share sheet needs the tap itself (a browser refuses it a moment later, Safari at
             * once), so the card is drawn before: while the Game Over card is shown, just after it
             * has appeared (a tap before that waits for it). One share at a time: the button waits
             * until the sheet is closed. When the sheet refuses (other than the player cancelling),
             * nothing else opens by itself (a second sheet or a tweet without a tap is blocked):
             * the next tap tries the text and the link, then a tweet. The card then stays until it
             * is closed (no auto-dismiss after a tap on Share). */
            var shareCard = /** @type {File | null} */ ((null) as File | null), shareStep = 0, cardState = 0, cardWait = /** @type {Array<() => void>} */ (([]) as Array<() => void>);
            var canShareFile = !!((/** @type {Partial<Navigator>} */ (((navigator)) as Partial<Navigator>)).share && (/** @type {Partial<Navigator>} */ (((navigator)) as Partial<Navigator>)).canShare && typeof File === 'function');
            /** @param {() => void} cb */
            var drawCard = function (cb: () => void) {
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
            if (shareBtn && canShareFile) setTimeout(function () { if ((/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn)).isConnected) drawCard(function () { }); }, 300);
            if (shareBtn) shareBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                if ((/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn))._lmBusy) return;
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
                    (/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn))._lmBusy = true;
                    (/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn)).style.opacity = '0.5';
                    drawCard(function () { (/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn))._lmBusy = false; openSheet(); });
                    return;
                }
                openSheet();
                function openSheet() {
                var withFile = /** @type {ShareData | null} */ ((null) as ShareData | null);
                if (shareStep === 0 && shareCard) {
                    try { if (navigator.canShare({ files: [shareCard] })) withFile = { title: data.title, text: data.text, url: data.url, files: [shareCard] }; } catch (err) { withFile = null; }
                }
                var sheet = withFile || (shareStep <= 1 && (/** @type {Partial<Navigator>} */ (((navigator)) as Partial<Navigator>)).share ? data : null);
                if (!sheet) { tweet(); return; }
                var done = function () { (/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn))._lmBusy = false; (/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn)).style.opacity = ''; };
                /** @param {unknown} err */
                var refused = function (err: unknown) {
                    done();
                    /* i18n-ok: AbortError is an error name */ if (err && (/** @type {{ name?: unknown }} */ (((err)) as { name?: unknown })).name === 'AbortError') return;
                    shareStep = withFile ? 1 : 2;
                    if (window.toastr) toastr.info(lmT('pkg.hf.shareAgain'));
                };
                (/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn))._lmBusy = true;
                (/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn)).style.opacity = '0.5';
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
            function _lmRenderMatchCard(callback: (blob: Blob | null, canvas?: HTMLCanvasElement) => void) {
                var W = 1200, H = 630;
                var c = document.createElement('canvas');
                c.width = W; c.height = H;
                var ctx = /** @type {CanvasRenderingContext2D} */ ((c.getContext('2d')) as CanvasRenderingContext2D);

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
                    { label: window.lmT('highestMass'), value: fmtMass((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).highestMass || (/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).finalMass), icon: '👑' },
                    { label: lmT('game2.bestRank'), value: (/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).topPosition ? '#' + (/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).topPosition : '—', icon: '🏆' },
                    { label: lmT('game2.survival'), value: fmtTime((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).timeTotal || (/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).longestTimeAlive || 0), icon: '⏱️' },
                    { label: lmT('game2.eliminations'), value: String((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).playersEaten || 0), icon: '⚔️' }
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
                    { label: window.lmT('foodEaten'), value: String((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).foodEaten || 0) },
                    { label: window.lmT('massConsumed'), value: fmtMass((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).massConsumed || 0) },
                    { label: window.lmT('virusesEaten'), value: String((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).virusesEaten || 0) }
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
            function _lmRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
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
            var dlCardBtn: LmShareBtn | null = document.getElementById('lm-go-dlcard');
            if (dlCardBtn) dlCardBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                /* one save at a time, as Share: a quick second tap while the image is encoded saved it twice */
                if ((/** @type {LmShareBtn} */ (((dlCardBtn)) as LmShareBtn))._lmBusy) return;
                if (goSelf && goSelf._gameOverDismissTimer) { clearTimeout(goSelf._gameOverDismissTimer); goSelf._gameOverDismissTimer = null; }
                (/** @type {LmShareBtn} */ (((dlCardBtn)) as LmShareBtn))._lmBusy = true;
                (/** @type {LmShareBtn} */ (((dlCardBtn)) as LmShareBtn)).style.opacity = '0.5';
                _lmRenderMatchCard(function (blob) {
                    (/** @type {LmShareBtn} */ (((dlCardBtn)) as LmShareBtn))._lmBusy = false;
                    (/** @type {LmShareBtn} */ (((dlCardBtn)) as LmShareBtn)).style.opacity = '';
                    if (!blob) { if (window.toastr) toastr.warning(_lmTH('game2.cardFailed', '')); return; }
                    var url = URL.createObjectURL(blob);
                    var a = document.createElement('a');
                    try {
                        a.href = url;
                        a.download = 'legend-mod-match-' + Date.now() + '.png';
                        document.body.appendChild(a);
                        a.click();
                    } finally {
                        a.remove();
                        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
                    }
                    if (window.toastr) toastr.success(_lmTH('game2.cardDownloaded', '') + ' 📸');
                });
            });

            /* Referral / invite link: populate and wire up */
            var refLinkEl = document.getElementById('lm-go-reflink');
            var refUrlEl = /** @type {HTMLInputElement | null} */ ((document.getElementById('lm-go-refurl')) as HTMLInputElement | null);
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
                                (/** @type {HTMLInputElement} */ (((refUrlEl)) as HTMLInputElement)).select();
                                document.execCommand('copy');
                                if (window.toastr) toastr.success(_lmTH('game2.inviteCopied', '') + ' 🔗');
                            });
                        } else {
                            (/** @type {HTMLInputElement} */ (((refUrlEl)) as HTMLInputElement)).select();
                            document.execCommand('copy');
                            if (window.toastr) toastr.success(_lmTH('game2.inviteCopied', '') + ' 🔗');
                        }
                    } catch(err) {
                        (/** @type {HTMLInputElement} */ (((refUrlEl)) as HTMLInputElement)).select();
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
        updateEvents(event: Array<{ eventId?: string, nextAvailableInSeconds?: number | string } | null | undefined> | null | undefined) {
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
        newPotion(s: { productId?: string, slot?: number | string, status?: number | string, secondsRemaining?: number | string } | null | undefined) {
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
                    /** @type {string} */ ((s.slot) as string),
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
        updatePotions(slots: Array<{ productId?: string, slot?: number | string, status?: number | string, secondsRemaining?: number | string } | null | undefined> | null | undefined) {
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
                        /** @type {string} */ ((s.slot) as string),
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
                Object.values<LmPotionSlot & { slot: number | string } | null | undefined>(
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
                Object.values<LmPotionSlot & { slot: number | string } | null | undefined>(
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
        updateUserSettings(s: Array<{ key?: number, valueString?: string, valueInt32?: number }>) {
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
        getImg(url: string, name: string, callback: (img: HTMLImageElement) => void, tryIndex?: number) {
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
            var _srGet = _lmSkinRes();
            var _isOff = typeof _srGet.isOfficialCustomUrl === 'function' && _srGet.isOfficialCustomUrl(src);
            var _srcHost = (src.replace(/^[a-z]+:\/\/([^/:?#]+).*$/i, '$1') || '').toLowerCase();
            var isCorsBlocked = !_isOff && (_srcHost === 'agario.miniclippt.com' || _srcHost.endsWith('.agario.miniclippt.com'));
            if (isCorsBlocked) {
                img.referrerPolicy = 'no-referrer';
            } else {
                img.crossOrigin = 'anonymous';
                if (src.includes('imgur.com')) img.referrerPolicy = 'no-referrer';
            }
            img.setAttribute("alt", name);
            img.onload = function () {
                if ((/** @type {HTMLImageElement} */ (((this)) as HTMLImageElement)).complete && (/** @type {HTMLImageElement} */ (((this)) as HTMLImageElement)).width && (/** @type {HTMLImageElement} */ (((this)) as HTMLImageElement)).height) {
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
        getLink(link: string | null | undefined): [string, string] | void {
            var type = "premium";
            if (link != null) {

                if ((/** @type {{ includes?: unknown }} */ (((/** @type {unknown} */ ((((link))) as unknown))) as { includes?: unknown })).includes && link.includes("custom_")) {
                    type = "custom";
                    return [window.LM_CUSTOM_SKINS_CDN + "/" + link + ".png", type];
                } else if ((/** @type {{ includes?: unknown }} */ (((/** @type {unknown} */ ((((link))) as unknown))) as { includes?: unknown })).includes && link.includes("_level_")) {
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
            var callback = function (img: HTMLImageElement) {
                if (gen !== app._skinsHtmlGen) return;
                (/** @type {{ style: unknown }} */ (((/** @type {unknown} */ ((((img))) as unknown))) as { style: unknown })).style = "display:inline-block;width:100px;height:100px;border-radius: 50px;";
                $("#player-skins").append(img);
            };
            var seen = /** @type {Record<string, boolean>} */ (({}) as Record<string, boolean>);
            var seenUrl = /** @type {Record<string, boolean>} */ (({}) as Record<string, boolean>);
            for (var [key, value] of Object.entries<LmOwnedSkinItem & { url?: string } | null | undefined>(s)) {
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
        displayActiveBoosts(items: Array<{ productId?: string | number, expiresInSeconds?: number | string, _lmExpiresAt?: number | string } | null | undefined> | null | undefined) {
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
        displayActiveQuests(items: Array<{ type?: string, goal?: number | string, progress?: number | string, expiresInSeconds?: number | string, _lmExpiresAt?: number | string } | null | undefined> | null | undefined) {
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
        displayStats(s: { allTimeScore?: number | { toNumber?: () => number }, massConsumed?: number | { toNumber?: () => number }, gamesPlayed?: number | string, highestMass?: number | string, longestTimeAlive?: number | string, mostCellsEaten?: number | string } | null | undefined) {
            if (!s) s = {}; /* guard: protobuf may not decode userStats */
            /* allTimeScore and massConsumed are uint64 → protobuf.js returns Long objects.
             * Convert to Number so arithmetic and template literals work correctly. */
            var rawAllTimeScore = null;
            if (s.allTimeScore !== undefined && s.allTimeScore !== null) {
                rawAllTimeScore = (typeof s.allTimeScore === 'object' && s.allTimeScore.toNumber) ? s.allTimeScore.toNumber() : Number(s.allTimeScore);
            } else if (window.application && window.application.user && window.application.user.stats && (/** @type {{ allTimeScore?: unknown }} */ (((window.application.user.stats)) as { allTimeScore?: unknown })).allTimeScore !== undefined) {
                rawAllTimeScore = Number((/** @type {{ allTimeScore?: unknown }} */ (((window.application.user.stats)) as { allTimeScore?: unknown })).allTimeScore);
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
        updateUserInfo(i: { level?: number | string, xp?: number | string, userId?: string, realmInfo?: { realmId?: string, avatarUrl?: string } | null, displayName?: string, actionCounters?: { potionsObtained?: number, questsCompleted?: number, skinsCreated?: number } | null, accountAge?: number | string, isNewUser?: boolean, latestCountryCode?: string } | null | undefined) {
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
                    var pics = /** @type {NodeListOf<HTMLImageElement>} */ ((document.querySelectorAll('.agario-profile-picture')) as NodeListOf<HTMLImageElement>);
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
        renderUserInfoPanel(i: { displayName?: string, actionCounters?: { potionsObtained?: number, questsCompleted?: number, skinsCreated?: number } | null, accountAge?: number | string, isNewUser?: boolean, latestCountryCode?: string } | null | undefined) {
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
        agarExp(q: number) {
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
        handleSubmessage(message: DataView | LmPacketBuffer) {
            var e = 0;

            try {
                message =
                    this.decompressMessage(/** @type {DataView} */ ((message) as DataView));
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
        }
    });
    window._lmCore_economy_handlers = true;
})();
