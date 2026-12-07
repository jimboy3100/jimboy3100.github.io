// @ts-check
/* app-ui-bindings.js — setUI: the page UI bindings.
 * Moved unchanged out of LMexpress/engine/core/app/app-menu.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-menu-build.js, so the application object
 * keeps its member order.
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        setUI() {
            var app = this;
            $(document).on("click", ".menu-tabs a", /** @this {HTMLElement} @param {LmJqEvent} event */ function (this: HTMLElement, event: LmJqEvent) {
                event.preventDefault();
                app.switchMenuTabs($(this), "menu-panel");
            });
            $(document).on("click", ".submenu-tabs a", /** @this {HTMLElement} @param {LmJqEvent} event */ function (this: HTMLElement, event: LmJqEvent) {
                event.preventDefault();
                app.switchMenuTabs($(this), "submenu-panel");
            });
            /* the three quick HUD buttons work as tabs (toggleQuickPanel); blur: no focus ring stays on a closed one */
            $(document).on("click", ".quick-menu, .quick-bots, .quick-br", /** @this {HTMLElement} @param {LmJqEvent} event */ function (this: HTMLElement, event: LmJqEvent) {
                event.preventDefault();
                if (this.blur) this.blur();
                var $b = $(this);
                app.toggleQuickPanel($b.hasClass("quick-br") ? "br" : $b.hasClass("quick-bots") ? "bots" : "menu");
            });
            $(document).on("click", ".quick-replay", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                if (typeof window.lmReplayStudio === 'function') window.lmReplayStudio('open');
            });
            $(document).on("click", ".quick-skins", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                lmSettingSet('showSkinsPanel', !defaultmapsettings.showSkinsPanel, 'button');
                app.setShowSkinsPanel();
            });
            $(document).on(`click`, `#buy-boost`, /** @param {LmJqEvent} event */ (event: LmJqEvent) => {
                event.preventDefault();
                buyBoost($("#s-boost").val());
            });
            $(document).on(`click`, `#use-boost`, /** @param {LmJqEvent} event */ (event: LmJqEvent) => {
                event.preventDefault();
                useBoost($("#s-boost").val());
            });
            $(document).on(`click`, `#potions`, /** @param {LmJqEvent} event */ (event: LmJqEvent) => {
                if (event.target.id === 'lm-potions-help-btn' || $(event.target).closest('#lm-potions-help-btn').length) {
                    return;
                }
                event.preventDefault();
                var id = /** @type {HTMLElement} the potion button's box */ ((event.target.parentNode) as HTMLElement).id;
                if (id && LM.user && LM.user.potionsStatus && LM.user.potionsStatus.hasOwnProperty(id)) {
                    var potion = LM.user.potionsStatus[id];
                    if (!potion) return;
                    if (potion.status === 1) {
                        window.brewPotion(potion.slot);
                    } else if (potion.status === 3 || (potion.status === 2 && Number(potion.expires) - Date.now() < 0)) {
                        window.openPotion(potion.slot);
                    }
                }
            });
            $(document).on(`click`, `#player-skins`, /** @param {LmJqEvent} event */ (event: LmJqEvent) => {
                event.preventDefault();
                window.changeSkin(event.target.getAttribute("alt"))
            });
            /*$(document).on(`click`, `#copy-accID`, event => {
                event.preventDefault();
                const input = $(`<input>`);
                $(`body`).append(input);
                input.val($('.user-profile-id').text()).select();
                toastr.info("Copying ID to clipboard");
                try {
                   document.execCommand(`copy`);
                } catch (error) {
                   console.log("can't copy..")
                }
                input.remove();

            });	*/
            /* the one handler of a region pick (the pages' #region has no inline onchange):
             * changeregion runs once, after the region and the Expanding Land flag are set */
            $(document).on("change", "#region", /** @this {HTMLSelectElement} */ function (this: HTMLSelectElement) {
                master.setRegionCopies(this.value, ['app'], app);   /* master-client.js owns the region (STATE-8) */
                if (typeof LM !== 'undefined' && LM) lmSetLegendWorld(false, 'region pick', LM);
                if (typeof ogario !== 'undefined' && ogario) lmSetLegendWorld(false, 'region pick', ogario);
                changeregion();
            });
            /* If Private was already selected before this handler was bound
             * (e.g. LMexpress set it on page load), swap gamemode now. */
            if ($('#region').val() === 'Private') {
                changeregion();
            }
            $(document).on("change", "#gamemode", /** @this {HTMLSelectElement} */ function (this: HTMLSelectElement) {
                var dummy = this.value;
                /* Private room (5003) only opens the room window: mode, party and quest stay */
                if (dummy === '5003') return;
                if (":party" !== dummy) {
                    app.leaveParty();
                }
                var modeVal = dummy;
                /* the application's copy first, then legendmod's (world-state.js owns the mode, STATE-5) */
                lmSetGameMode.copy(modeVal, 'app', app);
                lmSetGameMode(modeVal, 'mode pick');
                /* the Battle Royale button and HUD follow the mode */
                app.syncQuickPanels();
                if (typeof LM !== 'undefined' && LM) lmSetLegendWorld(false, 'mode pick', LM);
                if (typeof ogario !== 'undefined' && ogario) lmSetLegendWorld(false, 'mode pick', ogario);
                // Don't call master.setGameMode for private/agar2 servers (numeric IDs) —
                // it triggers Core.ui.network.reconnect() which reconnects to agar.io
                // Only call for original agar.io modes (":ffa", ":teams", etc.)
                if (typeof dummy === 'string' && dummy.charAt(0) === ':') {
                    if (window.master && typeof window.master.setGameMode === 'function') {
                        window.master.setGameMode(modeVal);
                    }
                }
            });
            $(document).on("change", "#quality", /** @this {HTMLSelectElement} */ function (this: HTMLSelectElement) {
                app.getQuality(this.value);
                ogarhusettings();
                //ogarhusettingsImportExportMobile();
            });
            $(`#skin`).popover({
                html: true,
                placement: `bottom`,
                trigger: 'manual',
                animation: false
            });
            /* typing: wait 300 ms before loading two preview images (it loaded them on every key) */
            /** @type {number | null} */
            var _lmSkinInputT: number | null = null;
            $(document).on(`input click`, `#skin`, /** @this {HTMLInputElement} @param {LmJqEvent} ev */ function (this: HTMLInputElement, ev: LmJqEvent) {
                /* the address the skin is saved and played with (checkSkinURL): a link typed
                 * without https:// (i.imgur.com/..., an imgur page) loaded as a path on this
                 * site, so the previews stayed empty for a skin that works */
                const value = app.checkSkinURL(this.value);
                /* the profile typed into: switching profile within the 300 ms showed this skin
                 * on the newly selected profile */
                const idx = app.selectedProfile;
                clearTimeout(_lmSkinInputT);
                var show = function () {
                    if (idx === app.selectedProfile) app.setSkinPreview(value, `skin-preview`);
                    app.setSkinPreview(value, `profile-` + idx);
                };
                if (ev && ev.type === 'input') _lmSkinInputT = setTimeout(show, 300); else show();
            });
            $(document).on(`click`, '.skin .example-url a', /** @this {HTMLAnchorElement} @param {LmJqEvent} event */ function (this: HTMLAnchorElement, event: LmJqEvent) {
                event.preventDefault();
                $(`#skin`).val(this.href).click();
            });
            $(document).on(`click`, `#overlays`, () => {
                if (!$(`.skin:hover`).length && !$('.skin-switch:hover').length) {
                    $(`#skin`).popover(`hide`);
                }
            });
            $(document).off(`click.lmVanillaSkinShop`, `.vanilla-skin-preview`).on(`click.lmVanillaSkinShop`, `.vanilla-skin-preview`, /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                event.stopPropagation();
                /* modules/shop/shop-loader.js opens the shop on its skins tab (shopOpen, DEP-D3a) */
                var H = window._lmHooks;
                if (H && H.has('shopOpen')) {
                    H.emit('shopOpen', { tab: 'skins' });
                } else if (window.toastr) {
                    toastr.error(_lmG1tag('game1.tag.shop', 'game1.shop.notReady'));
                }
                return false;
            });
            $(document).on(`click`, `.agario-profile-picture`, () => {
                if ($("#user-stats").is(":visible")) {
                    $("#user-stats").hide();
                } else {
                    $('#user-stats').show();
                }
            });
            $(document).on(`click`, `#close-stats`, () => {
                $("#user-stats").hide();
            });
            /* (a second "input" handler for #skin was removed: the "input click" one above
             * already updates both previews, so each keystroke loaded every skin twice) */
            var closeMbSlotMenu = this._lmCloseMbSlotMenu = function () {
                $('.lm-mb-slot-menu').remove();
                $(document).off('mousedown.lmMbSlotMenu keydown.lmMbSlotMenu');
            };
            $(document).on("click", "#skins a", /** @this {HTMLElement} @param {LmJqEvent} event */ function (this: HTMLElement, event: LmJqEvent) {
                event.preventDefault();
                closeMbSlotMenu();
                app.selectProfile($(this).attr("data-profile"));
            });
            $(document).on("contextmenu", "#skins a", /** @this {HTMLElement} @param {LmJqEvent} event */ function (this: HTMLElement, event: LmJqEvent) {
                event.preventDefault();
                event.stopPropagation();
                closeMbSlotMenu();
                var profIdx = parseInt($(this).attr("data-profile"), 10);
                if (!Number.isFinite(profIdx) || typeof profiles === 'undefined' || !profiles || !profiles[profIdx]) return;
                app.ensureMbSlots();
                /* MB-R07: always show 6 profile buttons, independently of the
                 * active playing capacity. Profile assignment is a configuration
                 * action — it should not be limited by how many players are open.
                 * Each in its slot's state (_lmMbSlotState, as the badges): the one
                 * controlled outlined, a slot that does not play dimmed and dashed,
                 * still assignable. */
                var maxSlot = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
                var slotCol = typeof lmMbSlotColor === 'function' ? lmMbSlotColor : null;
                var $menu = $('<div class="lm-mb-slot-menu"></div>');
                for (var sl = 1; sl <= maxSlot; sl++) {
                    var curIdx = sl === 1 ? app.selectedProfile : (app.mbSlots && app.mbSlots[sl - 1] != null ? app.mbSlots[sl - 1] : null);
                    var col = (slotCol && slotCol(sl)) || '#fff', st = app._lmMbSlotState(sl);
                    var $btn = $('<button type="button" class="lm-mb-slot-btn"></button>')
                        .toggleClass('active', curIdx === profIdx)
                        .toggleClass('lm-mb-slot-off', !st)
                        .toggleClass('lm-mb-slot-ctl', st === 2)
                        .css('color', col)
                        .text('P' + sl)
                        .on('click', (function (targetSlot) {
                            return /** @param {LmJqEvent} ev */ function (ev: LmJqEvent) {
                                ev.preventDefault();
                                ev.stopPropagation();
                                closeMbSlotMenu();
                                /* the slot Add Player waits for (_lmMbAsk): given and opened */
                                if (app._lmMbAskSlot === targetSlot && app._lmMbAskPick(profIdx)) return;
                                app.assignMbSlot(targetSlot, profIdx);
                            };
                        })(sl));
                    $menu.append($btn);
                }
                $('body').append($menu);
                var mw = $menu.outerWidth() || 80, mh = $menu.outerHeight() || 28;
                var vw = window.innerWidth || document.documentElement.clientWidth || 800;
                var vh = window.innerHeight || document.documentElement.clientHeight || 600;
                var mx = Math.max(6, Math.min((event.clientX || 0) + 4, vw - mw - 6));
                var my = Math.max(6, Math.min((event.clientY || 0) + 4, vh - mh - 6));
                $menu.css({ left: mx + 'px', top: my + 'px' });
                $(document).on('mousedown.lmMbSlotMenu', /** @param {LmJqEvent} ev */ function (ev: LmJqEvent) {
                    if (!$(ev.target).closest('.lm-mb-slot-menu').length) closeMbSlotMenu();
                }).on('keydown.lmMbSlotMenu', /** @param {LmJqEvent} ev */ function (ev: LmJqEvent) {
                    if (ev.key === 'Escape' || ev.keyCode === 27) closeMbSlotMenu();
                });
            });
            if (!app._lmMbSlotEv && window.LMEvents && typeof window.LMEvents.on === 'function') {
                app._lmMbSlotEv = true;
                var refreshMbSlotUi = function () {
                    closeMbSlotMenu();
                    if (typeof app.updateProfileSlotTags === 'function') app.updateProfileSlotTags();
                    if (defaultmapsettings.multiBoxShadow && typeof app.setProfileboxShadow === 'function') app.setProfileboxShadow();
                };
                window.LMEvents.on('playerAdded', refreshMbSlotUi);
                window.LMEvents.on('playerRemoved', refreshMbSlotUi);
                /* the controlled player changed (Tab, a chip, a death's switch): the badges' outline */
                window.LMEvents.on('multiboxSwap', function () {
                    if (typeof app.updateProfileSlotTags === 'function') app.updateProfileSlotTags();
                });
            }
            $(document).on("click", "#prev-profile", function () {
                app.prevProfile();
            });
            $(document).on("click", "#next-profile", function () {
                app.nextProfile();
            });
            $(document).on("click", "#stream-mode", function () {
                lmSettingSet('streamMode', !defaultmapsettings.streamMode, 'button');
                app.setStreamMode();
            });
            $(document).on("click", "#hide-url", function () {
                lmSettingSet('hideSkinUrl', !defaultmapsettings.hideSkinUrl, 'button');
                app.setHideSkinUrl();
            });
            $(document).on("click", ".btn-server-info", function () {
                $("#server-info").toggle();
            });
            /* a Join or Connect of a server (not empty) is a new choice: it cancels the pending connection
             * request of an open private room window (private-rooms.js), which stays open. The automatic
             * starts (a ?sip= link, the player search: auto-join.js) pass the origin 'lm-launch' and keep it */
            /** @param {unknown} origin @param {unknown} destination */
            function supersedeRoomRequest(origin: unknown, destination: unknown) {
                if (origin === "lm-launch" || typeof destination !== "string" || !destination.trim()) return;
                var modal = /** @type {LmRoomModal | null} */ ((document.getElementById("lm-room-modal")) as LmRoomModal | null);
                if (modal && modal._lmCancelJoin) modal._lmCancelJoin();
            }
            $(document).on("click", "#server-connect", /** @param {LmJqEvent} _event @param {unknown} [origin] */ function (_event: LmJqEvent, origin?: unknown) {
                var destination = $("#server-ws").val();
                supersedeRoomRequest(origin, destination);
                app.gameServerConnect(destination);
            });
            $(document).on("click", "#server-reconnect", function () {
                app.gameServerReconnect();
            });
            /* the token boxes no longer suggest recent values (their dropdown arrow is gone);
             * the lists an older version stored are dropped */
            try { localStorage.removeItem('lmRecentServers'); localStorage.removeItem('lmRecentParties'); } catch (e) { }
            /* Enter in a token box presses its Join button (it did nothing) */
            $(document).on("keydown", "#server-token, #party-token", /** @this {HTMLElement} @param {LmJqEvent} e */ function (this: HTMLElement, e: LmJqEvent) {
                if (e.key !== "Enter" && e.keyCode !== 13) return;
                e.preventDefault();
                $(this.id === "server-token" ? "#server-join" : "#join-party-btn-2").first().trigger("click");
            });
            $(document).on("click", "#server-join", /** @param {LmJqEvent} _event @param {unknown} [origin] */ function (_event: LmJqEvent, origin?: unknown) {
                var destination = $("#server-token").val();
                supersedeRoomRequest(origin, destination);
                app.gameServerJoin(destination);
            });
            /* Profile edits were written to the profile only by setPlayerSettings (Play),
             * which returns while alive: a reload or a profile switch lost them. Store
             * the fields in the selected profile as they change, without the Play side
             * effects (tag packet, live nick/skin). */
            $(document).on("input change", "#nick, #clantag, #skin, #color", function () {
                app.saveProfileFields();
            });
            /* the colour picker of the skin field writes #color without an input or change
             * event, so a picked profile colour was lost on a reload; saved once the picking
             * pauses (the event comes for every step of a drag) */
            /** @type {number | null} */
            app._lmProfColorT = null;
            $(document).on("changeColor.colorpicker", ".skin", function () {
                clearTimeout(app._lmProfColorT);
                app._lmProfColorT = setTimeout(function () {
                    app._lmProfColorT = null;
                    app.saveProfileFields();
                }, 250);
            });
            $(document).on("change", "#og-options input[type='checkbox']", /** @this {HTMLElement} */ function (this: HTMLElement) {
                var template = $(this);
                app.setSettings(template.attr("id"), template.prop("checked"));
            });
            $(document).on("change", ".js-switch-vanilla", /** @this {HTMLElement} */ function (this: HTMLElement) {
                var template = $(this);
                var p = template.attr("id");
                if (void 0 !== /** @type {LmAppByName} the switch's id names a field of application (noSkins) */ ((app) as LmAppByName)[p]) {
                    /** @type {LmAppByName} */ ((app) as LmAppByName)[p] = template.prop("checked");
                    if ("noSkins" === p) {
                        LM.showCustomSkins = !app.noSkins;
                    }
                }
            });
            $(document).on("click", "#lm-copy-debug", /** @param {LmJqEvent} ev */ function (ev: LmJqEvent) {
                ev.preventDefault();
                ev.stopImmediatePropagation();
                lmCopyDebugInfo();
            });
            $(document).on("click", "#og-settings .restore-settings a", /** @this {HTMLElement} @param {LmJqEvent} result */ function (this: HTMLElement, result: LmJqEvent) {
                if (this.id === 'lm-copy-debug') return;
                result.preventDefault();
                /* one click wiped all game settings and reloaded: ask first */
                if (!window.confirm(lmT('game1.set.resetAsk'))) return;
                app.restoreSettings();
            });
            $(document).on("click", "#og-settings .btn-export", /** @param {LmJqEvent} result */ function (result: LmJqEvent) {
                result.preventDefault();
                app.exportSettings();
                if (typeof window.ogarhusettingsImportExportMobile === "function") window.ogarhusettingsImportExportMobile();
                $("#exp-imp").fadeIn(500);
                $("#exp-imp-settings, #export-settings").perfectScrollbar("update");
            });
            $(document).on("click", "#close-exp-imp", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                $("#exp-imp").fadeOut(500);
            });
            $(document).on("focus", "#export-settings", /** @this {HTMLElement} */ function (this: HTMLElement) {
                $(this).select();
            }),
                $(document).on("click", "#export-settings-btn", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                    event.preventDefault();
                    app.exportSettings();
                });
            $(document).on("click", "#import-settings-btn", /** @param {LmJqEvent} result */ function (result: LmJqEvent) {
                result.preventDefault();
                app.importSettings();
            });
            $(document).on("click", "#unblock-popups", /** @param {LmJqEvent} result */ function (result: LmJqEvent) {
                result.preventDefault();
                app.unblockPopups();
            });
            $(document).on("click", "#openfl-overlay.disabler", function () {
                if (defaultmapsettings.blockPopups) {
                    app.blockPopups();
                }
            });
            $(document).on("click", "#openfl-content", /** @this {HTMLElement} */ function (this: HTMLElement) {
                if (defaultmapsettings.blockPopups) {
                    var container = $(this);
                    setTimeout(function () {
                        if (!container.is(":visible")) {
                            app.blockPopups();
                        }
                    }, 1000);
                }
            });
            $(document).on("click", ".quick-shop", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                app.unblockPopups();
                if (window.MC && window.MC.openShop) {
                    window.MC.openShop();
                }
            });
            $(document).on("click", ".quick-free-coins", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                app.unblockPopups();
                if (window.MC && window.MC.showFreeCoins) {
                    window.MC.showFreeCoins();
                }
            });
            $(document).on("click", ".quick-free-gifts", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                app.unblockPopups();
                if (window.MC && window.MC.showGifting) {
                    window.MC.showGifting();
                }
            });
            $(document).on("click", ".quick-quests", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                app.unblockPopups();
                if (window.MC && window.MC.showQuests) {
                    window.MC.showQuests();
                }
            });

            $(document).on("click", "#set-debug", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                app.setDebug();
            });
            $(document).on("click", "#set-fullSpectator", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                app.setFullSpectator();
            });
            $(document).off('change.lmSpecAccess', '#nick,#clantag')
                .on('change.lmSpecAccess', '#nick,#clantag', function () {
                    if (typeof window.lmSpecAccessRefresh === 'function') {
                        window.lmSpecAccessRefresh();
                    }
                });
            $(document).on("click", "#set-ingameSpectator", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                app.setIngameSpectator();
            });
            $(document).on("click", "#set-targeting", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                app.setTargeting();
            });
            $(document).on("click", "#cancel-targeting", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                app.cancelTargeting();
            });
            $(document).on("click", "#set-private-minimap", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                app.setPrivateMiniMap();
            });
            $(document).on("click", "#change-target", /** @param {LmJqEvent} result */ function (result: LmJqEvent) {
                result.preventDefault();
                app.changeTarget();
            });
            $(document).on("click", "#top5-pos .set-target", /** @this {HTMLElement} @param {LmJqEvent} event */ function (this: HTMLElement, event: LmJqEvent) {
                event.preventDefault();
                /* the team list with skins makes every row a target link: with Show targeting off it targets nothing (the plain list has no link then) */
                if (!defaultmapsettings.showTargeting) return;
                app.setTarget(parseInt($(this).attr("data-user-id")));
            });
            $(document).on("click", ".mute-user", /** @this {HTMLElement} @param {LmJqEvent} event */ function (this: HTMLElement, event: LmJqEvent) {
                event.preventDefault();
                app.muteChatUser(parseInt($(this).attr("data-user-id")));
            });
            $(document).on("click", ".btn-mute-user", /** @this {HTMLElement} */ function (this: HTMLElement) {
                var template = $(this);
                app.muteChatUser(parseInt(template.attr("data-user-id")));
                template.removeClass("btn-red btn-mute-user").addClass("btn-green btn-unmute-user").text(textLanguage.unmute);
            });
            $(document).on("click", ".btn-unmute-user", /** @this {HTMLElement} */ function (this: HTMLElement) {
                var template = $(this);
                app.unmuteChatUser(parseInt(template.attr("data-user-id")));
                template.removeClass("btn-green btn-unmute-user").addClass("btn-red btn-mute-user").text(textLanguage.mute);
            });
            $(document).on("click", ".chat-sound-notifications", /** @param {LmJqEvent} result */ function (result: LmJqEvent) {
                result.preventDefault();
                /** @type {boolean} */
                /* setSettings sets the button and the settings switch, and saves */
                app.setSettings('chatSounds', !defaultmapsettings.chatSounds);
            });
            $(document).on("click", ".chat-active-users", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                app.displayChatActiveUsers();
            });
            $(document).on("click", ".chat-muted-users", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                app.displayChatMutedUsers();
            });
            $(document).on("click", ".show-chat-emoticons", /** @this {HTMLElement} @param {LmJqEvent} result */ function (this: HTMLElement, result: LmJqEvent) {
                result.preventDefault();
                var template = $(this);
                var p = $("#chat-emoticons");
                p.toggle();
                if (p.is(":visible")) {
                    template.addClass("active");
                } else {
                    template.removeClass("active");
                    $("#message").focus();
                }
            });
            $(document).on("click", "#chat-emoticons .emoticon", /** @this {HTMLElement} */ function (this: HTMLElement) {
                var d = $(this).attr("alt");
                var e = $("#message");
                var n = e.val();
                if (n.length + d.length <= 80) {
                    e.val(n + d);
                }
                e.focus();
            });
            this.statsHUD = /** @type {HTMLElement} setMenu added it to the page */ ((document.getElementById("stats-hud")) as HTMLElement);
            this.activeParties = /** @type {HTMLElement} no file makes #active-parties: null here (displayParties would throw) */ ((document.getElementById("active-parties")) as HTMLElement);
            this.top5pos = /** @type {HTMLElement} setMenu added it to the page */ ((document.getElementById("top5-pos")) as HTMLElement);
            this._lastTop5Html = '';
            delete this._lastTop5El;
            this.top5totalMass = /** @type {HTMLElement} setMenu added it to the page */ ((document.getElementById("top5-total-mass")) as HTMLElement);
            this.top5totalPlayers = /** @type {HTMLElement} setMenu added it to the page */ ((document.getElementById("top5-total-players")) as HTMLElement);
            this.leaderboardPositionsHUD = document.getElementById("leaderboard-positions");
            this.leaderboardDataHUD = document.getElementById("leaderboard-data");
            this.timeHUD = /** @type {HTMLElement} setMenu added it to the page */ ((document.getElementById("time-hud")) as HTMLElement);
            $("#canvas").bind("contextmenu", function () {
                return false;
            });
            $(document).on("mouseup", ".btn", /** @this {HTMLElement} */ function (this: HTMLElement) {
                $(this).blur();
            });
            $("[data-toggle='tab-tooltip']").tooltip({
                "trigger": "hover"
            });
            $(".submenu-panel, #chat-box, #exp-imp-settings, #export-settings, #import-settings").perfectScrollbar({
                "suppressScrollX": true
            });
            Array.prototype.slice.call(document.querySelectorAll(".js-switch")).forEach(function (remove) {
                new Switchery(remove, {
                    "color": defaultSettings.menuMainColor,
                    "size": "small"
                });
            });
            /* Switchery hides the real checkbox, so the switches could not be used with the
             * keyboard: make them focusable and toggle them with Space / Enter. Handled in the
             * capture phase on window and stopped there, so the key never reaches the game's
             * hotkeys (Space = split). */
            $('.switchery').attr({ tabindex: '0', role: 'switch' });
            if (!window._lmSwitchKeys) {
                window._lmSwitchKeys = true;
                window.addEventListener('keydown', function (ev) {
                    var t = /** @type {HTMLElement | null} an element when it has classList (checked next) */ ((ev.target) as HTMLElement | null);
                    if (!t || !t.classList || !t.classList.contains('switchery')) return;
                    if (ev.key === ' ' || ev.key === 'Enter' || ev.keyCode === 32 || ev.keyCode === 13) {
                        ev.preventDefault();
                        ev.stopPropagation();
                        t.click();
                    }
                }, true);
            }
            $("input[type='range']").rangeslider({
                "polyfill": false
            });
            /* The menu is shrunk with a CSS transform on phones and short windows. The slider library
             * measures the pointer in screen pixels but the knob in unscaled pixels, so the knob lagged
             * behind the pointer and a click set a value away from it: give it both in unscaled pixels.
             * Unscaled sliders keep the library's own code. */
            (function () {
                /** @type {LmRangeSlider | null} the rangeslider plugin of a slider */
                var rs = null as LmRangeSlider | null;
                $("input[type='range']").each(/** @this {HTMLElement} */ function (this: HTMLElement) { if (!rs) rs = $(this).data('plugin_rangeslider') || null; });
                var P = rs && Object.getPrototypeOf(rs);
                if (!P || P._lmScaleFix || typeof P.getRelativePosition !== 'function' || typeof P.getPositionFromNode !== 'function') return;
                P._lmScaleFix = true;
                var rel0 = P.getRelativePosition, node0 = P.getPositionFromNode;
                var dimOf = /** @param {LmRangeSlider} s */ function (s: LmRangeSlider) { return s.DIMENSION === 'height' ? 'Height' : 'Width'; };
                /* screen pixels per unscaled pixel of the track, and the track's start on screen */
                var scaleOf = /** @param {LmRangeSlider} s */ function (s: LmRangeSlider) {
                    var r = s.$range && s.$range[0];
                    if (!r || !r.getBoundingClientRect) return null;
                    var b = r.getBoundingClientRect(), d = dimOf(s), o = r['offset' + d];
                    var k = o > 0 ? b[d.toLowerCase()] / o : 1;
                    return Math.abs(k - 1) < 0.001 || !(k > 0) ? null : { k: k, start: b[s.DIRECTION === 'top' ? 'top' : 'left'] };
                };
                P.getRelativePosition = /** @this {LmRangeSlider} */ function (this: LmRangeSlider) {
                    var v = rel0.apply(this, arguments), sc = scaleOf(this);
                    return sc ? v / sc.k : v;
                };
                /* used for the knob: the track's start plus the knob's distance from it in unscaled pixels */
                P.getPositionFromNode = /** @this {LmRangeSlider} @param {HTMLElement | null} n */ function (this: LmRangeSlider, n: HTMLElement | null) {
                    var sc = scaleOf(this);
                    if (!sc || !n || !n.getBoundingClientRect) return node0.apply(this, arguments);
                    return sc.start + (n.getBoundingClientRect()[this.DIRECTION === 'top' ? 'top' : 'left'] - sc.start) / sc.k;
                };
            })();
            toastr.options = {
                "newestOnTop": false,
                "positionClass": "toast-bottom-left",
                "timeOut": 15000
            };
            /* the toasts fade by CSS (_lmToastFades); without the two methods jQuery's fades stay */
            if (app._lmToastFades(window.jQuery ? $.fn : null)) {
                toastr.options.showMethod = 'lmToastIn';
                toastr.options.hideMethod = 'lmToastOut';
            }

        },
        /* The toast fades (toastr's showMethod / hideMethod, set in setUI; 115 G08): a CSS opacity
         * animation in place of jQuery's fadeIn / fadeOut, whose ticks wrote the opacity from script on
         * every frame (a chat burst: inside the game's frame time). The same 300 ms in and 1 s out on
         * the same swing curve, from and to the toast's stylesheet opacity (.8, 1 while hovered); a timer
         * ends the fade, also in a hidden tab, as jQuery's did. As jQuery's stop(true, true) did, a new
         * fade first finishes the running one (its complete runs: a hover during the fade-out still ends
         * that toast); a fade-out asked during the fade-in waits for it, as jQuery's fx queue did; a fade
         * to the state the toast is already in only waits its time. fn: jQuery's $.fn; true when the two
         * methods are in place. */
        _lmToastFades(fn) {
            if (!fn) return false;
            if (fn.lmToastIn && fn.lmToastOut) return true;
            if (!document.getElementById('lm-toast-fade-css')) {
                var st = document.createElement('style');
                st.id = 'lm-toast-fade-css';
                st.textContent = '@keyframes lmToastIn{from{opacity:0}}@keyframes lmToastOut{to{opacity:0}}';
                (document.head || document.documentElement).appendChild(st);
            }
            var end = function (el: LmToastFadeEl) {
                var f = el._lmFade;
                if (!f) return;
                clearTimeout(f.t);
                el._lmFade = null;
                el.style.animation = '';
                if (f.out) el.style.display = 'none';
                if (f.done) f.done.call(el);
            };
            var start = function (el: LmToastFadeEl, out: boolean, o: LmToastFadeOpts | undefined) {
                var cur = el._lmFade;
                if (out && cur && !cur.out) { cur.next = o || {}; return; }
                end(el);
                var ms = o && typeof o.duration === 'number' && o.duration >= 0 ? o.duration : out ? 1000 : 300;
                var shown = el.style.display !== 'none';
                var f: LmToastFade = { out: out, t: 0, done: o && typeof o.complete === 'function' ? o.complete : null, next: null };
                el._lmFade = f;
                if (out ? shown : !shown) {
                    if (!out) el.style.display = '';
                    el.style.animation = (out ? 'lmToastOut ' : 'lmToastIn ') + ms + 'ms ' + (o && o.easing === 'linear' ? 'linear' : 'cubic-bezier(.37,0,.63,1)') + (out ? ' forwards' : '');
                }
                f.t = setTimeout(function () {
                    if (el._lmFade !== f) return;
                    var next = f.next;
                    end(el);
                    if (next) start(el, true, next);
                }, ms);
            };
            fn.lmToastIn = function (this: LmJQuery, o?: LmToastFadeOpts) { return this.each(function (this: HTMLElement) { start(this, false, o); }); };
            fn.lmToastOut = function (this: LmJQuery, o?: LmToastFadeOpts) { return this.each(function (this: HTMLElement) { start(this, true, o); }); };
            return true;
        },
    });
    window._lmCore_app_ui_bindings = true;
})();
