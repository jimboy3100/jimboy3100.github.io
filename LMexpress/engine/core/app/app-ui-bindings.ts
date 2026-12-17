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
                if (defaultmapsettings.menuSounds && typeof app.playMenuSound === 'function') app.playMenuSound();
                app.switchMenuTabs($(this), "menu-panel");
            });
            $(document).on("click", ".submenu-tabs a", /** @this {HTMLElement} @param {LmJqEvent} event */ function (this: HTMLElement, event: LmJqEvent) {
                event.preventDefault();
                if (defaultmapsettings.menuSounds && typeof app.playMenuSound === 'function') app.playMenuSound();
                /* #248: a Hotkeys category, a filter of the one list (#hotkeys-cfg) as the Settings category below */
                var hkCat = this.getAttribute('data-lm-hk-cat'), hs = window.hotkeysSetup;
                if (hkCat !== null) { if (hs && typeof hs._lmHkCategory === 'function') hs._lmHkCategory(hkCat); return; }
                /* #226: a Settings category is a filter of the one list (#og-options), not a panel of its own */
                var cat = this.getAttribute('data-lm-cat');
                if (cat !== null) { if (typeof app._lmSettingsCategory === 'function') app._lmSettingsCategory(cat); return; }
                app.switchMenuTabs($(this), "submenu-panel");
            });
            /* #248 review HK248-R01: a category row (a .submenu-tabs row with role tablist: Settings, Hotkeys) by the
             * keyboard, as a tablist: Left / Right the previous / next category (wrapping), Home / End the first / last,
             * Space the focused one (Enter is the link's own click). The focus moves with the category, which opens
             * through the click handler above (one navigation owner). Only while the menu is shown: input-handlers.js
             * (_lmTabNavKey, _isInteractiveUi) keeps these keys from the gameplay hotkeys then, and the menu hidden they play. */
            var TAB_SEL = ".submenu-tabs[role='tablist'] a[role='tab']";
            $(document).on("keydown", TAB_SEL, /** @this {HTMLElement} @param {LmJqEvent} event */ function (this: HTMLElement, event: LmJqEvent) {
                var k = event.key;
                if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
                var dir = k === 'ArrowLeft' || k === 'Left' ? -1 : k === 'ArrowRight' || k === 'Right' ? 1 : 0;
                var space = k === ' ' || k === 'Spacebar';
                if (!dir && !space && k !== 'Home' && k !== 'End') return;
                if (typeof app._lmMenuVisibleNow === 'function' && !app._lmMenuVisibleNow()) return;
                event.preventDefault();
                if (space) { $(this).trigger('click'); return; }
                var tabs = $(this).closest("[role='tablist']").find("a[role='tab']"), n = tabs.length, i = tabs.index(this);
                var next = tabs[k === 'Home' ? 0 : k === 'End' ? n - 1 : (i + dir + n) % n];
                if (!next || next === this) return;
                next.focus();
                $(next).trigger('click');
            });
            /* the category's name (its tip) on a keyboard focus too, not only on a hover: the icons say nothing alone */
            $(document).on("focusin focusout", TAB_SEL, /** @this {HTMLElement} @param {LmJqEvent} event */ function (this: HTMLElement, event: LmJqEvent) {
                var t = $(this);
                if (!t.data('bs.tooltip')) return;
                if (event.type === 'focusout') { t.tooltip('hide'); return; }
                /* a mouse or touch focus keeps the hover tip as it was */
                var kb = false;
                try { kb = this.matches(':focus-visible'); } catch (e) { }
                if (kb) t.tooltip('show');
            });
            /* the three quick HUD buttons work as tabs (toggleQuickPanel); blur: no focus ring stays on a closed one */
            $(document).on("click", ".quick-menu, .quick-bots, .quick-br, .quick-purchase", /** @this {HTMLElement} @param {LmJqEvent} event */ function (this: HTMLElement, event: LmJqEvent) {
                event.preventDefault();
                if (this.blur) this.blur();
                var $b = $(this);
                app.toggleQuickPanel($b.hasClass("quick-br") ? "br" : $b.hasClass("quick-bots") ? "bots" : $b.hasClass("quick-purchase") ? "delta" : "menu");
            });
            /* the Delta HUD's buttons: LM.delta's actions (protocols/deltio.ts sends them; nothing while it is absent) */
            $(document).on("click", "#quick-delta .lm-delta-act", /** @this {HTMLElement} @param {LmJqEvent} event */ function (this: HTMLElement, event: LmJqEvent) {
                event.preventDefault();
                var api = window.LM && window.LM.delta, act = this.getAttribute('data-delta-act'), id = Number(this.getAttribute('data-delta-id')) || 0;
                if (!api || typeof window.lmMbPaccRealm !== 'function' || window.lmMbPaccRealm() !== 'deltio') return;
                /* the Google popup opens inside this click (a popup opened later is blocked) */
                if (act === 'google') { app._lmDeltaMsg = ''; api.account.signInGoogle().then((r: LmDeltaResult) => { app._lmDeltaResult(r); }); app.renderDeltaHud(); }
                else if (act === 'signout') { app._lmDeltaMsg = ''; api.account.signOut(); }
                else if (act === 'use') api.useItem(id);
                else if (act === 'unuse') api.unuseItem(id);
                else if (act === 'toggle') api.toggleBuff(id);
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
                        /* #229 E3: the potion panel's in-flight mark (_lmPotionBusy, 5 s or until
                         * lm-potions-updated), so the strip, the panel and autobrew send one opcode 122 */
                        var brewSlot = Number(potion.slot);
                        var busy = window._lmPotionBusy = window._lmPotionBusy || {};
                        var busyAge = Date.now() - (busy[brewSlot] || 0);
                        if (busyAge >= 0 && busyAge < 5000) return;
                        busy[brewSlot] = Date.now();
                        if (window.brewPotion(potion.slot) === false) delete busy[brewSlot];
                    } else if (potion.status === 3 || (potion.status === 2 && Number(potion.expires) - Date.now() < 0)) {
                        window.openPotion(potion.slot);
                    }
                }
            });
            $(document).on(`click`, `#player-skins`, /** @param {LmJqEvent} event */ (event: LmJqEvent) => {
                event.preventDefault();
                window.changeSkin(event.target.getAttribute("alt"))
            });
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
                /* the application's copy first, then legendmod's (world-state.js owns the mode, STATE-5).
                 * A Private list entry (5001, 10020, ...): the application's copy keeps the entry (the
                 * chat server is told it), legendmod's mode stays the one the list's own handler
                 * (runtime-globals.js deleteGamemode, run just before this one) gave it, e.g. ':party'
                 * for party.delt.io, not the raw number (#229 F12). An ImSolo entry (6-10) keeps its raw
                 * number in legendmod too, as on 2026-12-11 (6618586cc; owner 2026-12-13, #231) */
                lmSetGameMode.copy(modeVal, 'app', app);
                if (!/^\d+$/.test(String(dummy)) || (+dummy >= 6 && +dummy <= 10)) lmSetGameMode(modeVal, 'mode pick');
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
                /* #265 MED-PROFILE-PREVIEW / #254 BGI-R28: the profile typed into; a list an import or a sync pull
                 * loaded within the 300 ms has other profiles there, whose previews stay */
                const prof = typeof profiles !== 'undefined' && profiles ? profiles[idx] : undefined;
                clearTimeout(_lmSkinInputT);
                var show = function () {
                    if (typeof profiles === 'undefined' || !profiles || profiles[idx] !== prof) return;
                    if (idx === app.selectedProfile) app.setSkinPreview(value, `skin-preview`);
                    app.setSkinPreview(value, `profile-` + idx);
                };
                if (ev && ev.type === 'input') _lmSkinInputT = setTimeout(show, 300); else show();
            });
            $(document).on(`click`, '.skin .example-url a', /** @this {HTMLAnchorElement} @param {LmJqEvent} event */ function (this: HTMLAnchorElement, event: LmJqEvent) {
                event.preventDefault();
                $(`#skin`).val(this.href).click();
                /* the profile keeps it (#254 BGI-R26: only typing saved the field; a reload brought the old skin back) */
                app.saveProfileFields();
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
                    /* the Legend Mod daily trophy line (history-badges.js, #140): read as the stats open */
                    if (typeof window._lmLiveTrophiesProfile === 'function') window._lmLiveTrophiesProfile();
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
                /* MB-R07: always show every slot's button, independently of the
                 * active playing capacity. Profile assignment is a configuration
                 * action — it should not be limited by how many players are open.
                 * #240 (owner 2026-12-14): as many slots as profiles (lmMbSlotCount:
                 * 15 profiles = P1..P15), and a slot above them that still plays.
                 * Each in its slot's state (_lmMbSlotState, as the badges): the one
                 * controlled outlined, a slot that does not play dimmed and dashed,
                 * still assignable. The buttons wrap (several rows) and have the
                 * badges' one theme colour (updateProfileSlotTags). */
                var hardSlot = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
                var maxSlot = typeof lmMbSlotCount === 'function' ? lmMbSlotCount() : hardSlot;
                for (var hs = hardSlot; hs > maxSlot; hs--) if (app._lmMbSlotState(hs)) { maxSlot = hs; break; }
                var $menu = $('<div class="lm-mb-slot-menu"></div>');
                for (var sl = 1; sl <= maxSlot; sl++) {
                    var curIdx = sl === 1 ? app.selectedProfile : (app.mbSlots && app.mbSlots[sl - 1] != null ? app.mbSlots[sl - 1] : null);
                    var st = app._lmMbSlotState(sl);
                    var $btn = $('<button type="button" class="lm-mb-slot-btn"></button>')
                        .toggleClass('active', curIdx === profIdx)
                        .toggleClass('lm-mb-slot-off', !st)
                        .toggleClass('lm-mb-slot-ctl', st === 2)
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
                    /* the "Close window" key (Escape by default, LMWinStack.closeKey) */
                    var wsS = window.LMWinStack;
                    if (wsS && typeof wsS.closeKey === 'function' ? wsS.closeKey(ev as unknown as KeyboardEvent) : ev.key === 'Escape' || ev.keyCode === 27) closeMbSlotMenu();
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
            /* #240: a profile's account badge (application._lmProfileAccBadges): its own small menu, in the slot
             * menu's look (.lm-mb-slot-menu), for that profile only: Automatic (as before), Guest, a saved account
             * of the bank (spect/mb-login.js; Settings > Multibox lists the same ones), add an account (its
             * provider's own sign-in), sign in again, and show the account in the Profiles tab (read only).
             * A choice is saved on this device only and opens nothing; a profile that plays now as P2-P6 asks
             * first and takes it at its next login (never in the middle of a life). The badge's pointer and
             * touch events stop at it: no profile selection, slot menu or drag. */
            var paccMenuEpoch = 0;
            var closeAccMenu = function () {
                $('.lm-pacc-menu').remove();
                $(document).off('mousedown.lmPaccMenu keydown.lmPaccMenu');
            };
            $(document).on('mousedown touchstart contextmenu', '#skins .lm-pacc', function (ev: LmJqEvent) {
                ev.stopPropagation();
                if (ev.type === 'contextmenu') ev.preventDefault();
            });
            $(document).on('click', '#skins .lm-pacc', /** @this {HTMLElement} */ function (this: HTMLElement, ev: LmJqEvent) {
                ev.preventDefault();
                ev.stopPropagation();
                closeMbSlotMenu();
                closeAccMenu();
                var menuEpoch = ++paccMenuEpoch;
                var badge = this, idx = parseInt(badge.getAttribute('data-lm-pacc') || '', 10);
                var realm = typeof window.lmMbPaccRealm === 'function' ? window.lmMbPaccRealm() : 'none';
                if (realm === 'none') return;
                var openedConn = window.legendmod, openedReq = openedConn && openedConn._lmConnReq, openedSeq = openedConn && openedConn._connectSeq;
                var realmCurrent = function () {
                    return window.legendmod === openedConn && !!openedConn &&
                        openedConn._lmConnReq === openedReq && openedConn._connectSeq === openedSeq &&
                        typeof window.lmMbPaccRealm === 'function' && window.lmMbPaccRealm() === realm;
                };
                if (!(idx >= 0) || typeof profiles === 'undefined' || !profiles || !profiles[idx] || typeof window.lmMbPaccView !== 'function') return;
                /* owner report 2026-12-15: a "sign-in needed" badge (its account's silent sign-in refused or waiting)
                 * starts that account's own sign-in with this click (the provider's popup needs it); its menu opens
                 * too, every choice still there */
                // Opening the menu only inspects the profile. Reauthentication
                // belongs to the explicit selection of its saved account below.
                var L = function (k: string, a?: unknown[]): string { return String(lmT(k, a)); };
                var nameOf = window.lmMbPaccName as (a: LmMbAccount | null, p: string) => string;
                var p = profiles[idx], pName = ((p.clanTag ? '[' + p.clanTag + '] ' : '') + (p.nick || '')).trim() || '#' + (idx + 1);
                /* #240 review PACC-R04: the state the menu was opened on (this profile object, its choice as
                 * localStorage holds it); a choice is saved only while both are still so, and while the
                 * player that plays the profile is the one the menu asked about (PACC-R10: the same unit on
                 * the same connection, not only the same slot number: a unit replaced in that slot, or its
                 * reconnect, makes the menu stale) */
                var getB = window.lmMbPaccGet as (i: number, fresh?: boolean) => LmMbProfAcc | null;
                var openBind = JSON.stringify(getB(idx, true) || null);
                var $menu = $('<div class="lm-mb-slot-menu lm-pacc-menu" role="menu"></div>');
                $menu.css({ flexDirection: 'column', alignItems: 'stretch', maxWidth: '260px', maxHeight: '70vh', overflowY: 'auto', color: '#e8edf3' });
                var line = function (text: string, bold?: boolean) {
                    $('<div></div>').css({ fontSize: '11px', fontWeight: bold ? 700 : 400, opacity: bold ? 1 : 0.8, padding: '1px 2px', overflowWrap: 'anywhere' }).text(text).appendTo($menu);
                };
                var item = function (dotTone: 'ok' | 'bad' | 'off' | null, iconProv: string, text: string, statusText: string, active: boolean, act: () => void, disabled?: boolean) {
                    var cls = dotTone ? 'lm-mb-slot-btn lm-pacc-' + dotTone : 'lm-mb-slot-btn';
                    var $btn = $('<button type="button" role="menuitem"></button>').addClass(cls)
                        .css({ display: 'flex', alignItems: 'center', gap: '5px', textAlign: 'left', color: '#e8edf3', fontWeight: active ? 700 : 400, opacity: disabled ? 0.58 : 1, cursor: disabled ? 'not-allowed' : 'pointer' })
                        .toggleClass('active', active).attr('aria-checked', active ? 'true' : 'false');
                    if (disabled) $btn.prop('disabled', true).attr('aria-disabled', 'true');
                    if (dotTone) $('<span class="lm-pacc-dot" aria-hidden="true"></span>').appendTo($btn);
                    if (iconProv === 'google' || iconProv === 'facebook') $('<i aria-hidden="true"></i>').addClass('fa fa-' + iconProv).appendTo($btn);
                    else if (iconProv === 'discord') $('<span aria-hidden="true"></span>').text('D').appendTo($btn);
                    $('<span></span>').css({ flex: '1', minWidth: '0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }).text((active ? '✓ ' : '') + text).appendTo($btn);
                    if (statusText) $('<span></span>').css({ fontSize: '10px', opacity: 0.78, whiteSpace: 'nowrap' }).text(statusText).appendTo($btn);
                    $btn.on('click', function (e2: LmJqEvent) { e2.preventDefault(); e2.stopPropagation(); if (disabled) return; if (!realmCurrent()) { closeAccMenu(); return; } act(); }).appendTo($menu);
                };
                var fill = function () {
                    $menu.empty();
                    var v = (window.lmMbPaccView as (i: number) => LmMbProfAccView)(idx);
                    var vGen = v.unit ? v.unit.connectionGeneration : -1;
                    line(L('game2.pacc.menu', [pName + (v.slot ? ' (P' + v.slot + ')' : '')]), true);
                    var isEl = realm === 'expandingland';
                    if (realm === 'deltio') {
                        item('off', v.provider, L('lmx.dh.title'), (window.lmMbPaccStateText as (s: LmMbProfAccView['state']) => string)(v.state),
                            true, function () {
                                closeAccMenu();
                                if (window.application && typeof window.application.setQuickPanel === 'function') window.application.setQuickPanel('delta');
                            });
                        return;
                    }
                    /* Reopen the existing menu only for the original, still-current profile. */
                    var openProvider = function (prov: 'google' | 'facebook', want?: string) {
                        var expected = JSON.stringify(getB(idx, true) || null);
                        lmMbAccAdd(prov, want, function () {
                            if (menuEpoch !== paccMenuEpoch || !realmCurrent() || !badge.isConnected ||
                                typeof profiles === 'undefined' || !profiles || profiles[idx] !== p || JSON.stringify(getB(idx, true) || null) !== expected) return false;
                            var now = (window.lmMbPaccView as (i: number) => LmMbProfAccView)(idx);
                            if (now.slot !== v.slot || now.unit !== v.unit || (v.unit && v.unit.connectionGeneration !== vGen)) return false;
                            badge.click();
                            return true;
                        });
                    };
                    var choose = function (val: LmMbProfAcc | null, what: string, reauthProv?: 'google' | 'facebook', reauthId?: string) {
                        var now0 = (window.lmMbPaccView as (i: number) => LmMbProfAccView)(idx);
                        var staleNow = typeof profiles === 'undefined' || !profiles || profiles[idx] !== p || JSON.stringify(getB(idx, true) || null) !== openBind || now0.slot !== v.slot ||
                            now0.unit !== v.unit || (!!v.unit && v.unit.connectionGeneration !== vGen);
                        if (reauthProv && reauthId && v.wantId === reauthId) {
                            closeAccMenu();
                            if (staleNow) {
                                if (typeof toastr !== 'undefined' && toastr) toastr.warning(_lmG1tag('game2.tag.multibox', 'game2.pacc.stale'));
                                if (badge.isConnected) badge.focus();
                                return;
                            }
                            if (typeof lmMbAccAdd === 'function') openProvider(reauthProv, reauthId);
                            return;
                        }
                        if (v.slot >= 2) {
                            $menu.empty();
                            line(L('game2.pacc.confirm', ['P' + v.slot, what]), true);
                            item(null, '', L('game2.pacc.confirmYes'), '', false, function () { done(val, reauthProv, reauthId); });
                            item(null, '', L('game2.pacc.cancel'), '', false, function () { fill(); });
                            ($menu.find('button')[0] as HTMLElement | undefined)?.focus();
                            return;
                        }
                        done(val, reauthProv, reauthId);
                    };
                    var done = function (val: LmMbProfAcc | null, reauthProv?: 'google' | 'facebook', reauthId?: string) {
                        closeAccMenu();
                        var now = (window.lmMbPaccView as (i: number) => LmMbProfAccView)(idx);
                        if (typeof profiles === 'undefined' || !profiles || profiles[idx] !== p || JSON.stringify(getB(idx, true) || null) !== openBind || now.slot !== v.slot ||
                            now.unit !== v.unit || (!!v.unit && v.unit.connectionGeneration !== vGen)) {
                            if (typeof toastr !== 'undefined' && toastr) toastr.warning(_lmG1tag('game2.tag.multibox', 'game2.pacc.stale'));
                            if (badge.isConnected) badge.focus();
                            return;
                        }
                        var ok = typeof window.lmMbPaccSet === 'function' && (window.lmMbPaccSet as (i: number, x: LmMbProfAcc | null) => boolean)(idx, val);
                        if (!ok && typeof toastr !== 'undefined' && toastr) toastr.warning(_lmG1tag('game2.tag.multibox', 'game2.pacc.notSaved'));
                        if (ok && reauthProv && reauthId && typeof lmMbAccAdd === 'function') openProvider(reauthProv, reauthId);
                        else badge.focus();
                    };
                    if (v.slot === 1) {
                        /* #290: P1 / single player selector has only Automatic (Home HUD main login) and Guest, never secondary accounts or Add buttons.
                         * On Expanding Land, agar-auth.ts owns native Home HUD sign-in/logout (_lwAuth / opcode 207); show native Automatic without forcing Agar.io Guest switching. */
                        var mainDot: 'ok' | 'bad' | 'off' = v.policy === 'auto' && v.state === 'reauth' ? 'bad' :
                            v.policy === 'auto' && v.state === 'signedIn' && !v.pending && !v.anon ? 'ok' : 'off';
                        var mainStatus = v.policy === 'auto' && (v.state === 'signedIn' || v.state === 'connecting' || v.state === 'reauth') ? (window.lmMbPaccStateText as (s: LmMbProfAccView['state']) => string)(v.state) : '';
                        if (isEl) {
                            item(mainDot, v.provider, L('game2.pacc.auto'), mainStatus, true, function () { closeAccMenu(); });
                            line(L('game2.pacc.elGame'));
                        } else {
                            var chooseMain = function (mode: 'auto' | 'guest') {
                                closeAccMenu();
                                var nowMain = (window.lmMbPaccView as (i: number) => LmMbProfAccView)(idx);
                                if (typeof profiles === 'undefined' || !profiles || profiles[idx] !== p || nowMain.slot !== 1) {
                                    if (typeof toastr !== 'undefined' && toastr) toastr.warning(_lmG1tag('game2.tag.multibox', 'game2.pacc.stale'));
                                    if (badge.isConnected) badge.focus();
                                    return;
                                }
                                if (typeof window.lmMbPaccMainSet === 'function') window.lmMbPaccMainSet(mode);
                                if (badge.isConnected) badge.focus();
                            };
                            item(mainDot, v.policy === 'auto' ? v.provider : '', L('game2.pacc.auto'), mainStatus, v.policy === 'auto', function () { chooseMain('auto'); });
                            item('off', '', L('game2.pacc.guest'), '', v.policy === 'guest', function () { chooseMain('guest'); });
                        }
                        return;
                    }
                    if (isEl) {
                        item('off', '', L('game2.pacc.guest'), '', true, function () { closeAccMenu(); }, true);
                        line(L('game2.pacc.elGame'));
                        return;
                    }
                    item('off', '', L('game2.pacc.guest'), '', v.policy !== 'acc', function () { choose({ k: 'guest' }, L('game2.pacc.guest')); });
                    var mine = getB(idx), mineId = mine && mine.k === 'acc' ? mine.id : '';
                    var accs = typeof lmMbAccList === 'function' ? lmMbAccList() : [], given = v.wantId, nowMs = Date.now();
                    var visible: Array<{ a: LmMbAccount; user: string; active: boolean }> = [];
                    accs.forEach(function (a) {
                        var user = typeof lmMbAccUser === 'function' ? lmMbAccUser(a, v.unit) : '';
                        var active = a.id === (given || mineId);
                        // Shared saved preferences are allowed; live session ownership remains exclusive.
                        visible.push({ a: a, user: user, active: active });
                    });
                    var rawAliases = visible.map(function (entry) { return nameOf(entry.a, entry.a.provider); });
                    var aliasCounts: Record<string, number> = {};
                    for (var ai = 0; ai < visible.length; ai++) {
                        var ak = visible[ai]!.a.provider + '\0' + rawAliases[ai];
                        aliasCounts[ak] = (aliasCounts[ak] || 0) + 1;
                    }
                    var aliasSeen: Record<string, number> = {};
                    visible.forEach(function (entry, aIdx) {
                        var a = entry.a, user = entry.user, active = entry.active;
                        var ak = a.provider + '\0' + rawAliases[aIdx];
                        var ord = aliasCounts[ak] > 1 ? (aliasSeen[ak] = (aliasSeen[ak] || 0) + 1) : 0;
                        var alias = ord ? rawAliases[aIdx] + ' (' + ord + ')' : rawAliases[aIdx];
                        if (user) {
                            var unavailDot: 'bad' | 'off' = active && v.held === 'inUse' ? 'bad' : 'off';
                            item(unavailDot, a.provider, alias, L('game2.mbAcc.inUse', [user]), active, function () {
                                if (active) closeAccMenu();
                                else choose({ k: 'acc', id: a.id }, alias);
                            });
                            return;
                        }
                        var sess = typeof window.lmMbAccSessionState === 'function' ? window.lmMbAccSessionState(a, v.unit) : (typeof lmMbAccValid === 'function' && lmMbAccValid(a, nowMs) && !a.failAt ? 'inactive' : 'failed');
                        var dot: 'ok' | 'bad' | 'off' = sess === 'confirmed' ? 'ok' : sess === 'failed' ? 'bad' : 'off';
                        var st = v.acc && v.acc.id === a.id && v.state === 'signedIn' && !v.anon && v.slot ? L('game2.pacc.st.signedIn') + ' (P' + v.slot + ')'
                            : sess === 'connecting' ? L('game2.pacc.st.connecting')
                            : sess === 'failed' ? L('game2.mbAcc.expired') : L('game2.mbAcc.free');
                        var needReauth = sess === 'failed' || (active && (v.state === 'reauth' || (v.state === 'held' && v.held !== 'inUse')));
                        item(dot, a.provider, alias, st, active, function () {
                            choose({ k: 'acc', id: a.id }, alias, needReauth ? a.provider : undefined, needReauth ? a.id : undefined);
                        });
                    });
                    if (mineId && !accs.some(function (a) { return a.id === mineId; })) line(L('game2.pacc.st.missing'));
                    if (typeof lmMbAccAdd === 'function') {
                        var add = function (prov: 'google' | 'facebook', want?: string) { closeAccMenu(); openProvider(prov, want); };
                        item(null, 'facebook', L('game2.mbAcc.addFacebook'), '', false, function () { add('facebook'); });
                        item(null, 'google', L('game2.mbAcc.addGoogle'), '', false, function () { add('google'); });
                    }
                };
                fill();
                $('body').append($menu);
                var r = badge.getBoundingClientRect();
                var mw = $menu.outerWidth() || 160, mh = $menu.outerHeight() || 120;
                var vw = window.innerWidth || document.documentElement.clientWidth || 800;
                var vh = window.innerHeight || document.documentElement.clientHeight || 600;
                $menu.css({ left: Math.max(6, Math.min(r.left, vw - mw - 6)) + 'px', top: Math.max(6, Math.min(r.bottom + 4, vh - mh - 6)) + 'px' });
                ($menu.find('button')[0] as HTMLElement | undefined)?.focus();
                $(document).on('mousedown.lmPaccMenu', function (e3: LmJqEvent) {
                    if (!$(e3.target).closest('.lm-pacc-menu').length) closeAccMenu();
                }).on('keydown.lmPaccMenu', function (e3: LmJqEvent) {
                    var wsA = window.LMWinStack;
                    if (wsA && typeof wsA.closeKey === 'function' ? wsA.closeKey(e3 as unknown as KeyboardEvent) : e3.key === 'Escape' || e3.keyCode === 27) { closeAccMenu(); badge.focus(); }
                });
            });
            $(document).on("click", "#prev-profile", function () {
                app.prevProfile();
            });
            $(document).on("click", "#next-profile", function () {
                app.nextProfile();
            });
            /* #253 UI5-06: the profile arrows are buttons for the keyboard too (Tab reaches them, Enter or Space
             * picks the profile; LM.ui.pressable, modal-chrome.js) */
            var _lmPress = window.LM && window.LM.ui && window.LM.ui.pressable;
            ['prev-profile', 'next-profile'].forEach(function (id) {
                var arrow = document.getElementById(id);
                if (arrow && _lmPress) _lmPress(arrow);
            });
            /* the one Streamer Mode (#195): its owner (LM.ui.streamer, modules/ui/mini-scripts.js) saves
             * streamMode and shows it; the Mini Scripts button calls the same toggle */
            $(document).on("click", "#stream-mode", function () {
                var s = window.LM && window.LM.ui && window.LM.ui.streamer;
                if (s) s.toggle();
                /* #240: the account badges name the accounts or only their provider */
                if (typeof window.lmMbPaccRefresh === 'function') window.lmMbPaccRefresh();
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
                /* and the pending launch joins (auto-join.js: the player search, the room and replay timers):
                 * none connects over this choice later (#146 LM-B40) */
                var srv = window.LM && window.LM.server;
                if (srv && typeof srv.supersedeLaunchWork === "function") srv.supersedeLaunchWork();
            }
            $(document).on("click", "#server-connect", /** @param {LmJqEvent} _event @param {unknown} [origin] */ function (_event: LmJqEvent, origin?: unknown) {
                var destination = $("#server-ws").val();
                supersedeRoomRequest(origin, destination);
                /* Install the address/session wait after superseding old work and before the
                 * connection can emit its ready token synchronously. */
                if (typeof destination === "string" && destination.trim() && typeof window.adres === "function") window.adres('lm-join', null, null);
                app.gameServerConnect(destination);
            });
            $(document).on("click", "#server-reconnect", function () {
                app.gameServerReconnect();
            });
            /* the token boxes no longer suggest recent values (their dropdown arrow is gone);
             * the lists an older version stored are dropped */
            try { localStorage.removeItem('lmRecentServers'); localStorage.removeItem('lmRecentParties'); } catch (e) { }
            /* Enter in a server or token box presses its Connect/Join button */
            $(document).on("keydown", "#server-ws, #server-token, #party-token", /** @this {HTMLElement} @param {LmJqEvent} e */ function (this: HTMLElement, e: LmJqEvent) {
                if (e.key !== "Enter" && e.keyCode !== 13) return;
                e.preventDefault();
                $(this.id === "server-ws" ? "#server-connect" : this.id === "server-token" ? "#server-join" : "#join-party-btn-2").first().trigger("click");
            });
            $(document).on("click", "#server-join", /** @param {LmJqEvent} _event @param {unknown} [origin] */ function (_event: LmJqEvent, origin?: unknown) {
                var destination = $("#server-token").val();
                supersedeRoomRequest(origin, destination);
                if (typeof destination === "string" && destination.trim() && typeof window.adres === "function") window.adres('lm-join', null, null);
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
                /* the profile tab showing a profile sets the picker: not a pick (#253 ROOT-A11-11, _lmProfileShow) */
                if (app._lmProfColorQuiet) return;
                clearTimeout(app._lmProfColorT);
                app._lmProfColorT = setTimeout(function () {
                    app._lmProfColorT = null;
                    app.saveProfileFields();
                }, 250);
            });
            /* #270 PROFILE-01: a colour picked within those 250 ms before the page goes (a reload) is saved now and written
             * with the store's batch (the store's own pagehide write can come first; the timer never runs) */
            window.addEventListener('pagehide', function () {
                if (!app._lmProfColorT) return;
                app.saveProfileFields();
                try { if (window.lmStore) window.lmStore.flush(); } catch (eF) { }
            });
            $(document).on("change", "#og-options input[type='checkbox']", /** @this {HTMLElement} */ function (this: HTMLElement) {
                var template = $(this);
                var optId = template.attr("id"), optVal = template.prop("checked");
                if (optId === 'errorReports' && window.lmDiag && typeof window.lmDiag.withSwitchIntent === 'function') {
                    window.lmDiag.withSwitchIntent(function () { app.setSettings(optId, optVal); });
                } else {
                    app.setSettings(optId, optVal);
                }
            });
            $(document).on("change", ".js-switch-vanilla", /** @this {HTMLElement} */ function (this: HTMLElement) {
                var template = $(this);
                var p = template.attr("id");
                if (void 0 !== /** @type {LmAppByName} the switch's id names a field of application (noSkins) */ ((app) as LmAppByName)[p]) {
                    /** @type {LmAppByName} */ ((app) as LmAppByName)[p] = template.prop("checked");
                    /* (#noSkins is LM's own switch, not a vanilla one: its copies follow settingApplied, #266 FX-UI-29) */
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
            $(document).on("click", "#set-ingameSpectator", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                app.setIngameSpectator();
            });
            /* #228 Team Target: one entry (#lm-target-btn) opens its actions below the target box */
            $(document).on("click", "#lm-target-btn", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                app.toggleTargetMenu();
            });
            $(document).on("click", "#set-targeting", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                app.setTargeting();
            });
            $(document).on("click", "#cancel-targeting", /** @param {LmJqEvent} event */ function (event: LmJqEvent) {
                event.preventDefault();
                app.cancelTargeting();
                /* the Team Target actions close with the cancel (owner 2026-12-15) */
                app.closeTargetMenu();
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
                /* chatUserIdOf: an AgarTool teammate's id is text (parseInt made it NaN) */
                app.setTarget(app.chatUserIdOf($(this).attr("data-user-id")));
            });
            $(document).on("click", ".mute-user", /** @this {HTMLElement} @param {LmJqEvent} event */ function (this: HTMLElement, event: LmJqEvent) {
                event.preventDefault();
                /* chatUserIdOf: an AgarTool player's id is text (parseInt made it NaN) */
                app.muteChatUser(app.chatUserIdOf($(this).attr("data-user-id")));
            });
            $(document).on("click", ".btn-mute-user", /** @this {HTMLElement} */ function (this: HTMLElement) {
                var template = $(this);
                app.muteChatUser(app.chatUserIdOf(template.attr("data-user-id")));
                template.removeClass("btn-red btn-mute-user").addClass("btn-green btn-unmute-user").text(textLanguage['unmute']);
            });
            $(document).on("click", ".btn-unmute-user", /** @this {HTMLElement} */ function (this: HTMLElement) {
                var template = $(this);
                app.unmuteChatUser(app.chatUserIdOf(template.attr("data-user-id")));
                template.removeClass("btn-green btn-unmute-user").addClass("btn-red btn-mute-user").text(textLanguage['mute']);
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
                var n: string = e.val();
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
            /* the switches of a settings sub-panel are made when it is first shown (_lmLazyWidgets),
             * in the colour of now; a switch made then is focusable too (the line below meets
             * only the switches made now) */
            var swColor = defaultSettings.menuMainColor;
            this._lmLazyWidgets(document.querySelectorAll(".js-switch"), 'switch', function (el) {
                new Switchery(el, {
                    "color": swColor,
                    "size": "small"
                });
                app._lmSwitchA11y(el);
            });
            /* Switchery hides the real checkbox, so the switches could not be used with the
             * keyboard: make them focusable and toggle them with Space / Enter. Handled in the
             * capture phase on window and stopped there, so the key never reaches the game's
             * hotkeys (Space = split). */
            $('.switchery').each(function () { var box = this.previousElementSibling; if (box && box.tagName === 'INPUT') app._lmSwitchA11y(box); });
            if (!window._lmSwitchKeys) {
                window._lmSwitchKeys = true;
                /* #233 DLM-15: a switch's aria-checked follows its box: a click, the label and a value set from code
                 * (_lmOptionUi, a non-bubbling change: seen in the capture phase) all send change on the box */
                document.addEventListener('change', function (ev) {
                    var box = /** @type {HTMLInputElement | null} */ ((ev.target) as HTMLInputElement | null), sw = box && box.nextElementSibling;
                    if (sw && sw.classList && sw.classList.contains('switchery') && sw.getAttribute('role') === 'switch') sw.setAttribute('aria-checked', String(!!box!.checked));
                }, true);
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
            /* The menu is shrunk with a CSS transform on phones and short windows. The slider library
             * measures the pointer in screen pixels but the knob in unscaled pixels, so the knob lagged
             * behind the pointer and a click set a value away from it: give it both in unscaled pixels.
             * Unscaled sliders keep the library's own code. Patched once, on the plugin's prototype,
             * when the first slider is made. */
            var scaleFix = /** @param {LmRangeSlider | null} rs the rangeslider plugin of a slider */ function (rs: LmRangeSlider | null) {
                /* the plugin's prototype (the methods every slider shares) */
                var P: LmRangeSlider | null = rs && Object.getPrototypeOf(rs);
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
                    var v = rel0.apply(this, arguments as unknown as unknown[]), sc = scaleOf(this);
                    return sc ? v / sc.k : v;
                };
                /* used for the knob: the track's start plus the knob's distance from it in unscaled pixels */
                P.getPositionFromNode = /** @this {LmRangeSlider} @param {HTMLElement | null} n */ function (this: LmRangeSlider, n: HTMLElement | null) {
                    var sc = scaleOf(this);
                    if (!sc || !n || !n.getBoundingClientRect) return node0.apply(this, arguments as unknown as Parameters<LmRangeSlider['getPositionFromNode']>);
                    return sc.start + (n.getBoundingClientRect()[this.DIRECTION === 'top' ? 'top' : 'left'] - sc.start) / sc.k;
                };
            };
            /* the sliders of a settings sub-panel are made when it is first shown (_lmLazyWidgets) */
            this._lmLazyWidgets(document.querySelectorAll("input[type='range']"), 'slider', function (el) {
                var sl = $(el);
                sl.rangeslider({
                    "polyfill": false
                });
                scaleFix(sl.data('plugin_rangeslider') || null);
            });
            toastr.options = {
                "newestOnTop": false,
                "positionClass": "toast-bottom-left",
                "timeOut": 15000
            };

        },
        /* #233 DLM-15: the Switchery switch made for box el (the span after it) is reached with Tab, is a switch
         * for assistive technology, says whether it is on (aria-checked; kept by the change listener of setUI) and is
         * named by its label (aria-labelledby: the label's text, so it follows a language change). Every maker
         * (the Settings and Theme switches, the vanilla ones) calls it once per switch. */
        _lmSwitchA11y(el) {
            var sw = el && el.nextElementSibling;
            if (!sw || !sw.classList.contains('switchery')) return;
            sw.setAttribute('tabindex', '0');
            sw.setAttribute('role', 'switch');
            sw.setAttribute('aria-checked', String(!!(el as HTMLInputElement).checked));
            var lab = typeof el.closest === 'function' ? el.closest('label') : null;
            if (lab && !sw.hasAttribute('aria-labelledby')) {
                if (!lab.id) lab.id = 'lm-swl-' + (el.id || String(this._lmSwitchN = (this._lmSwitchN || 0) + 1));
                sw.setAttribute('aria-labelledby', lab.id);
            }
        },
        /* #248 review HK248-R02: a category row (a role tablist .submenu-tabs: Settings, Hotkeys) marks the tab whose attr
         * is value: active, aria-selected, and the row's one Tab stop (a roving tabindex: the others -1, still reached by the
         * arrows of setUI's keydown above). Each tab controls the one filtered list (aria-controls), and that list is the
         * tabpanel named by the selected tab (aria-labelledby: the tab's translated aria-label). Both rows' only marker. */
        _lmTabsMark(nav, attr, value, panel) {
            if (!nav) return;
            var tabs = nav.querySelectorAll("a[role='tab']");
            for (var i = 0; i < tabs.length; i++) {
                var a = tabs[i] as HTMLElement, on = a.getAttribute(attr) === value;
                a.classList.toggle('active', on);
                a.setAttribute('aria-selected', String(on));
                a.setAttribute('tabindex', on ? '0' : '-1');
                if (a.parentElement) a.parentElement.classList.toggle('active', on);
                if (!panel || !panel.id) continue;
                if (!a.id) a.id = 'lm-tab-' + panel.id + '-' + (a.getAttribute(attr) || String(i));
                a.setAttribute('aria-controls', panel.id);
                if (on) panel.setAttribute('aria-labelledby', a.id);
            }
            if (panel && panel.id) panel.setAttribute('role', 'tabpanel');
        },
        /* Switchery and rangeslider read the layout once for each widget they make (a forced
         * layout each, about 250 while the mod started). A widget inside a settings sub-panel
         * (.submenu-panel: the Settings tab, the Theme tabs) waits, marked data-lm-lazy, until
         * that panel is first shown: switchMenuTabs makes it then, and a ResizeObserver when the
         * panel shows any other way (before it is painted). Both widgets read the box's state
         * when they are made, so a value set before (a profile, an import, a hotkey, a script)
         * shows. The widgets outside the sub-panels are made now, and all of them without a
         * ResizeObserver. kind names the maker (it keeps the options of its call). */
        _lmLazyWidgets(els, kind, make) {
            var app = this, RO = typeof ResizeObserver === 'function' ? ResizeObserver : null;
            (app._lmWidgetMake || (app._lmWidgetMake = {}))[kind] = make;
            for (var i = 0; i < els.length; i++) {
                var el = els[i], panel = RO && typeof el.closest === 'function' ? el.closest('.submenu-panel') : null;
                if (!panel || !RO) { make(el); continue; }
                el.setAttribute('data-lm-lazy', kind);
                var ro = app._lmPanelRO || (app._lmPanelRO = new RO(function (list) {
                    list.forEach(function (en) { if (en.contentRect.width > 0 || en.contentRect.height > 0) app._lmPanelWidgets(en.target); });
                }));
                ro.observe(panel);
            }
        },
        /* Makes the waiting widgets inside root (a menu panel or sub-panel being shown), once;
         * those of a hidden sub-panel of root keep waiting. */
        /* #253 UI5-04: a box of the Settings and Theme builders (addInputBox, addChoiceBox, addSliderBox and the Theme
         * tab's preset, colour, slider, text and font boxes) holds one field and its title: the field is named by
         * that title (aria-labelledby, so it follows a language change), as the switches are (_lmSwitchA11y). One
         * pass for every builder, when a panel is shown; a field that already has a name keeps it. */
        _lmLabelControls(root) {
            if (!root || typeof root.querySelectorAll !== 'function') return;
            var boxes = root.querySelectorAll('.input-box, .slider-box, .preset-box, .color-box, .font-box');
            for (var i = 0; i < boxes.length; i++) {
                var box = boxes[i]!;
                var ctl = box.querySelector('select, input:not([type="checkbox"]):not([type="hidden"])');
                if (!ctl || !ctl.id || ctl.hasAttribute('aria-labelledby') || ctl.hasAttribute('aria-label')) continue;
                var title = box.querySelector('.title-box, .value-label');
                if (!title) continue;
                if (!title.id) title.id = ctl.id + '-lbl';
                ctl.setAttribute('aria-labelledby', title.id);
            }
        },
        _lmPanelWidgets(root) {
            var make = this._lmWidgetMake, ro = this._lmPanelRO;
            this._lmLabelControls(root);
            if (!make || !root || typeof root.querySelectorAll !== 'function') return;
            var list = root.querySelectorAll('[data-lm-lazy]');
            if (!list.length) { if (ro) ro.unobserve(root); return; }
            /* a sub-panel of root: shown (its own display; root is being shown) */
            var shown = new Map<Element, boolean>();
            /* #226: a section of the Settings tab another category or the search hides, and a row the search
             * hides, keep their widgets waiting (made when they show: the category or search, _lmSettingsCategory) */
            var secShown = new Map<Element, boolean>();
            /* #264 LoAF: batch all visibility/style reads before any removeAttribute or widget creation writes DOM */
            var ready: Array<{ el: Element; kind: string }> = [];
            for (var i = 0; i < list.length; i++) {
                var el = list[i], panel = el.closest('.submenu-panel');
                if (panel && panel !== root) {
                    var on = shown.get(panel);
                    if (on === undefined) { on = getComputedStyle(panel).display !== 'none'; shown.set(panel, on); }
                    if (!on) continue;
                }
                var sec = el.closest('.options-box');
                if (sec) {
                    var sOn = secShown.get(sec);
                    if (sOn === undefined) { sOn = getComputedStyle(sec).display !== 'none'; secShown.set(sec, sOn); }
                    if (!sOn) continue;
                }
                if (el.closest('.lm-ss-hide')) continue;
                ready.push({ el: el, kind: el.getAttribute('data-lm-lazy') || '' });
            }
            for (var j = 0; j < ready.length; j++) ready[j]!.el.removeAttribute('data-lm-lazy');
            for (var k = 0; k < ready.length; k++) {
                var item = ready[k]!, fn = make[item.kind];
                if (fn) try { fn(item.el); } catch (e) { }
            }
            if (!ro) return;
            var seen = [root];
            shown.forEach(function (on, p) { if (on) seen.push(p); });
            for (var j = 0; j < seen.length; j++) if (!seen[j].querySelector('[data-lm-lazy]')) ro.unobserve(seen[j]);
        },
    });
    window._lmCore_app_ui_bindings = true;
})();
