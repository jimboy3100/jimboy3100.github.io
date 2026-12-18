// @ts-check
/* app-menu-panels.js — The menu tabs, the default settings, display quality and canvas scale, stream mode,
 * the hidden skin URL and the quick panels (switchMenuTabs .. _lmQuickSwitchBR).
 * Moved unchanged out of LMexpress/engine/core/app/app-menu.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-ui-bindings.js, so the application object
 * keeps its member order.
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        switchMenuTabs(t, e) {
            var i = t.parent();
            /* every main tab goes this one way, API/Tools (#legend) and Hotkeys (#hotkeys) too (#197) */
            if ('menu-panel' === e && i.hasClass('profile-tab')) {
                this.setBlockPopups();
                /* the Daily Challenges entry (history-badges.js): made as the Profile tab opens, since logged out on
                 * agar.io or Expanding Land the account part of the profile panel is hidden (ogario.v3.css) with the
                 * picture that opens the stats; once made it stays, so a later logout on this tab shows it too */
                if (typeof window._lmLiveTrophiesProfile === 'function') {
                    try { window._lmLiveTrophiesProfile(); } catch (error) { }
                }
            }
            t.addClass('active'),
                i.addClass('active'),
                i.siblings().removeClass('active'),
                i.siblings().find('a').removeClass('active');
            var o = t.attr('href');
            /* stop: a tab clicked again within the 1 s fade had its fade queued, and that fade showed
             * it later next to the tab picked after it (two panels at once, a menu twice as tall) */
            if ('submenu-panel' === e) {
                var a = $(o).parent().attr('id');
                $('#' + a + ' .submenu-panel').not(o).stop(true, true).css('display', 'none');
            } else {
                /* #241 VP-R02: the Home tab (#main-panel, the skin preview's) is hidden: its enlarged
                 * video skin preview closes (no hidden video loops on) */
                if (o !== '#main-panel' && typeof this._lmSkinPopoverClose === 'function') {
                    try { this._lmSkinPopoverClose(); } catch (error) { }
                }
                try {
                    $('.menu-panel').not(o).stop(true, true).css('display', 'none');
                } catch (error) { }
            }
            try {
                $(o).stop(true).fadeIn(1000);
            } catch (error) { }
            /* the switches and sliders of the panel now shown, the first time (_lmLazyWidgets);
             * before the scroll bar measures it */
            try {
                this._lmPanelWidgets($(o).get(0));
            } catch (error) { }
            ogarhusettings();
            //ogarhusettingsImportExportMobile();
            $('.submenu-panel').perfectScrollbar('update');
            /* #253 ROOT-A12-05: the one main tab transition says which panel is shown now (the Hotkeys tab's owner
             * enters or leaves its keys on it, whatever opened the tab: a click, the keyboard, a script) */
            if ('menu-panel' === e && window._lmHooks && typeof o === 'string') window._lmHooks.emit('menuTab', { panel: o });
        },
        getDefaultSettings() {
            //this.noSkins = $("#noSkins").prop("checked");
            //this.noColors = $("#noColors").prop("checked");
            this.skipStats = $("#skipStats").prop("checked");
            this._lmNoSkinsSync();
            /* a blocked storage throws: null, as nothing stored (a throw stopped the boot step). Inline:
             * ogario.v4.js can load this file before utils/_namespace.js (window.lmUtil) */
            var _lmSavedScale: string | null = null, _lmSavedRegion: string | null = null;
            try {
                _lmSavedScale = (window.lmStore || window.localStorage).getItem("scale_setting");
                _lmSavedRegion = window.localStorage.getItem("location");
            } catch (e) { }
            if (null !== _lmSavedScale) {
                var parseScaleSettings = Number(
                    readLocalStorageJSON(
                        "scale_setting",
                        NaN
                    )
                );

                if (
                    isFinite(parseScaleSettings) &&
                    parseScaleSettings > 0
                ) {
                    this.setCanvasScale(
                        parseScaleSettings
                    );
                } else {
                    var quality = $("#quality").val();
                    this.getQuality(quality);
                }
            } else {
                var quality = $("#quality").val();
                this.getQuality(quality);
            }
            if (null !== _lmSavedRegion) {
                /* the saved region: application.region and the #region list (master-client.js owns them, STATE-8) */
                master.setRegionCopies(_lmSavedRegion, ['app', 'list'], this);
                if (window.MC && window.MC.setRegion) window.MC.setRegion(this.region)
            } else {
                master.setRegionCopies($("#region").val(), ['app'], this);
            }
            this.setParty();
            if (":party" === this.gameMode && window.location.hash) $("#join-party-btn-2").click();
            /* #skipStats is in the Settings tab: made when it is first shown (_lmLazyWidgets) */
            var swColor = defaultSettings.menuMainColor, swApp = this;
            this._lmLazyWidgets(document.querySelectorAll(".js-switch-vanilla"), 'vanilla', function (el) {
                new Switchery(el, {
                    "color": swColor,
                    "size": "small"
                });
                swApp._lmSwitchA11y(el);
            });
            $("#nick").val(ogarcopythelb.nick).blur();
            /* #noNames is now the LM "No names" switch (not the inverted vanilla "Show names") */
            $("#noNames").prop("checked", !!defaultmapsettings.noNames);
            $("#showMass").prop("checked", defaultmapsettings.showMass);
            this.unlockButtons();
            this.setAutoResp();
            this.setLbAlign();
        },
        setLbAlign() {
            var lb = document.getElementById('leaderboard-hud');
            if (!lb) return;
            if (!document.getElementById('lm-lb-align-style') && document.head) {
                var st = document.createElement('style');
                st.id = 'lm-lb-align-style';
                st.textContent = '#leaderboard-hud:where(.lm-lb-left){right:auto!important;left:10px!important;transform-origin:top left}';
                document.head.appendChild(st);
            }
            var left = defaultmapsettings.lbRightAlign === false;
            lb.classList.toggle('lm-lb-left', left);
        },
        getQuality(value) {
            const ration = 'devicePixelRatio' in window;
            var defaultValue = 1;
            if (ration) {
                defaultValue = window.devicePixelRatio;
            }
            switch (value) {
                case 'High':
                    this.setCanvasScale(1);
                    break;
                case 'Medium':
                    this.setCanvasScale(0.9);
                    break;
                case 'Low':
                    this.setCanvasScale(0.75);
                    break;
                case 'VeryLow':
                    this.setCanvasScale(0.5);
                    break;
                default:
                    this.setCanvasScale(defaultValue);
            }
        },
        setCanvasScale(e) {
            if (
                typeof e !== "number" ||
                !isFinite(e) ||
                e <= 0
            ) {
                return;
            }

            /* #266 FX-UI-13: the choice (Quality, scale_setting) is kept; the scale used is at most Power Saver's limit
             * (LMmobile.js, _lmSetPowerCap below), so the choice comes back by itself when the limit ends */
            this._lmScaleChoice = e;
            var cap = this._lmPowerCap;
            if (typeof cap === "number" && cap > 0 && e > cap) e = cap;
            this.canvasScale = e;
            if (typeof ogario !== "undefined" && ogario) {
                ogario.canvasScale = e;
            }

            if (
                typeof LM !== "undefined" &&
                LM &&
                LM.gameReady &&
                typeof LM.targetCanvasScale === "number" &&
                isFinite(LM.targetCanvasScale) &&
                LM.targetCanvasScale > 0 &&
                LM.targetCanvasScale !== e
            ) {
                var o = LM.targetCanvasScale / e;

                if (isFinite(o) && o > 0) {
                    if (typeof this.viewX === "number") this.viewX *= o;
                    if (typeof this.viewY === "number") this.viewY *= o;
                }

                LM.targetCanvasScale = e;
            }

            /* The renderer reads canvasScale in resizeCanvas (before it is
             * initialised, its first resizeCanvas picks the value up). */
            if (
                window.drawRender &&
                window.drawRender.canvas &&
                typeof window.drawRender.resizeCanvas === "function"
            ) {
                window.drawRender.resizeCanvas();
            }
        },
        /* Power Saver's limit of the canvas scale (LMmobile.js syncPowerSaver: 0.75 while it is on, null off): the
         * scale chosen is applied again under it */
        _lmSetPowerCap(cap) {
            this._lmPowerCap = typeof cap === "number" && cap > 0 ? cap : null;
            if (typeof this._lmScaleChoice === "number") this.setCanvasScale(this._lmScaleChoice);
        },
        /* The one Streamer Mode (#195, owner decision 2026-12-12): the saved streamMode is its state and
         * LM.ui.streamer (modules/ui/mini-scripts.js) its one owner, which shows it: the eye's
         * ogicon-eye-blocked, the Mini Scripts button, the status chip, the private layer and the old
         * blur of the nick, clan tag and skin URL. Every writer of streamMode other than its two buttons
         * calls this afterwards (the start, an import, a preset and its Undo). */
        setStreamMode() {
            var s = window.LM && window.LM.ui && window.LM.ui.streamer;
            if (s && typeof s.sync === 'function') s.sync();
        },
        setHideSkinUrl() {
            /* the eye button is shown while the address is hidden: the Streamer preset
             * turns this on, and nothing else in the menu turns it off */
            if (defaultmapsettings.hideSkinUrl) {
                $("#hide-url").addClass("ogicon-eye-blocked").show();
                $("#skin").addClass("hide-url");
            } else {
                $("#hide-url").removeClass("ogicon-eye-blocked").hide();
                $("#skin").removeClass("hide-url");
            }
        },
        /* ─── Quick HUDs: the quick menu, the bots panel and the Battle Royale panel ───
         * They share one place, so they work like tabs: at most one is open. A click on a closed
         * one's button opens it and closes the others; a click on the open one's button closes it.
         * Its button has the active ring (lm-quick-on) only while it is open. The saved flags
         * (showQuickMenu, showQuickBots) always equal what is shown. The Battle Royale HUD is not
         * saved: it opens by itself on agar.io Battle Royale, and the HUD open before it
         * (localStorage lmQuickBeforeBR, kept apart from the flags) comes back when the player
         * leaves Battle Royale with it still open or closed by hand; a HUD the player opened himself
         * in Battle Royale stays. The Delta HUD (its button: Purchase) is not saved either: it opens from
         * its button on a delt.io server only and closes when the main connection leaves delt.io.
         * Shown and hidden at once (no queued fades). */
        _lmQuickIds: { menu: ['#quick-menu', '.quick.quick-menu'], bots: ['#quick-bots', '.quick.quick-bots'], br: ['#quick-br', '.quick.quick-br'], delta: ['#quick-delta', '.quick.quick-purchase'] },
        /* the open HUD: 'menu', 'bots', 'br', 'delta' or null */
        quickOpenPanel() {
            var s = defaultmapsettings;
            return this._lmQuickBR ? 'br' : this._lmQuickDelta ? 'delta' : s.showQuickBots ? 'bots' : s.showQuickMenu ? 'menu' : null;
        },
        applyQuickPanels() {
            var s = defaultmapsettings, ids = this._lmQuickIds;
            if (this._lmQuickBR || this._lmQuickDelta) { lmSettingSet('showQuickMenu', false, 'quick panels', false); lmSettingSet('showQuickBots', false, 'quick panels', false); }
            else if (s.showQuickMenu && s.showQuickBots) lmSettingSet('showQuickBots', false, 'quick panels', false);
            /* the bots panel only with its button: one saved open (a profile, an imported setting)
               stays closed and its flag off while the button is hidden */
            if (s.showQuickBots && !this._lmQuickBotsShown()) lmSettingSet('showQuickBots', false, 'quick panels');
            var open = this.quickOpenPanel();
            for (var k in ids) {
                $(ids[k][0]).stop(true, true).toggle(open === k);
                $(ids[k][1]).toggleClass('lm-quick-on', open === k);
            }
            /* the bots panel's players line is written while it is open only: fresh when it opens */
            if (open === 'bots' && typeof window._lmBotsServerPlayersRefresh === 'function') window._lmBotsServerPlayersRefresh();
            /* the Delta HUD is drawn while it is open only: fresh when it opens, its timer stopped when it closes */
            this.renderDeltaHud();
        },
        /* The Delta HUD (#quick-delta), as Delta's own client shows it on delt.io (DeltaItems.tsx, DeltaAccount.tsx):
         * the Delta account (signed out: email sign-in, or Create Delta account; signed in: its name and Sign out),
         * Open Delta shop (Delta's page in a new tab: the purchase is made there, signed in there), the active buffs
         * and P1's items with Use. Data and actions: LM.delta (protocols/deltio.ts, its one owner; events 'account'
         * and 'items'). Nothing is drawn while it is closed; while it is open a 1 s timer redraws the items (never the
         * sign-in form) as long as a cooldown or a buff counts down. part 'items': the items only. */
        renderDeltaHud(part) {
            var app = this, box = document.getElementById('quick-delta');
            var open = !!box && this.quickOpenPanel() === 'delta' &&
                typeof window.lmMbPaccRealm === 'function' && window.lmMbPaccRealm() === 'deltio';
            if (this._lmDeltaHudTimer) { clearInterval(this._lmDeltaHudTimer); this._lmDeltaHudTimer = null; }
            var api = window.LM && window.LM.delta;
            if (api && !this._lmDeltaHudSubs) {
                this._lmDeltaHudSubs = true;
                api.on('account', () => {
                    app.renderDeltaHud();
                    if (typeof window.lmMbPaccRefresh === 'function') window.lmMbPaccRefresh();
                });
                api.on('items', () => { app._lmDeltaUseNote(); app.renderDeltaHud('items'); });
            }
            // A native sign-in's pending flag can change before the event.
            if (part !== 'items' && typeof window.lmMbPaccRefresh === 'function') window.lmMbPaccRefresh();
            if (!box || !open) return;
            var now = Date.now(), e = _lmG1e, h = '';
            /* the menu's own buttons (Join, Add skins; the Bots and Battle Royale HUDs): .btn with a theme colour
             * class (setMenuButtons), the theme corners; Sign out neutral (btn-default) as the menu's small grey
             * Logout; the account and shop buttons full width (size 'block'),
             * the buttons of an item row small (size 'sm'); fa an optional Font Awesome icon before the text */
            var btn = (act: string, id: number, text: string, off?: boolean, cls?: string, size?: string, fa?: string) => '<button type="button" class="btn ' + (cls || 'btn-primary') + ' btn-' + (size || 'sm') + ' lm-delta-act"' + (off ? ' disabled' : '') + ' data-delta-act="' + act + '" data-delta-id="' + id + '">' + (fa ? '<i class="fa ' + fa + '" aria-hidden="true"></i> ' : '') + e(text) + '</button>';
            if (part !== 'items') {
                var acc = api ? api.account : null, busy = !api || !!(acc && acc.pending);
                if (acc && acc.signedIn) h += '<div>' + e(lmT('lmx.dh.signedIn', [acc.name || acc.email])) + '</div>' + btn('signout', 0, lmT('lmx.dh.signOut'), false, 'btn-default', 'block');
                /* Google is Delta's only sign-in (i.delt.io/login "Continue with Google"; its email sign-up answers
                 * "not enabled"): the same Delta account as Delta's own client, created at the first sign-in */
                else {
                    h += btn('google', 0, lmT('lmx.dh.google'), busy, '', 'block', 'fa-google');
                    if (!api || (acc && acc.pending)) h += '<div class="lm-delta-msg" role="status">' + e(lmT(api ? 'lmx.dh.signingIn' : 'lmx.dh.unavailable')) + '</div>';
                    h += '<a class="btn btn-default btn-block" href="https://i.delt.io/login" target="_blank" rel="noopener noreferrer">' + e(lmT('lmx.dh.officialSignIn')) + '</a>';
                    h += '<div class="lm-delta-msg">' + e(lmT('lmx.dh.officialSignInNote')) + '</div>';
                }
                if (this._lmDeltaMsg) h += '<div class="lm-delta-msg" role="status">' + e(this._lmDeltaMsg) + '</div>';
                var accBox = box.querySelector('.lm-delta-acc');
                if (accBox) accBox.innerHTML = h;
                h = '';
            }
            var icon = (n: string | undefined) => 'fa ' + (/^fa-[a-z0-9-]+$/.test(String(n || '')) ? n : 'fa-circle');
            var left = (at: number) => at > now ? Math.ceil((at - now) / 1000) * 1000 : 0;
            var fmt = (ms: number) => window.lmUtil && typeof window.lmUtil.fmtDuration === 'function' ? window.lmUtil.fmtDuration(ms) : String(Math.ceil(ms / 1000));
            var inv = api ? api.inventory : null, buffs = inv ? inv.buffs.filter((b) => b.itemId !== 0) : [], items = inv ? inv.items : [], ticking = false;
            h += '<a class="btn btn-warning btn-block lm-delta-shop" href="' + e(api ? api.shopUrl : 'https://i.delt.io/shop') + '" target="_blank" rel="noopener noreferrer"' + _lmG1a('title', 'lmx.dh.shopTip') + '><i class="fa fa-gift"></i> ' + e(lmT('lmx.dh.shop')) + '</a>';
            h += '<h5 class="main-color">' + e(lmT('lmx.dh.buffs')) + '</h5>';
            if (!buffs.length) h += '<div class="lm-delta-empty">' + e(lmT('lmx.dh.noBuffs')) + '</div>';
            buffs.forEach((b) => {
                var l = left(b.expiresAt);
                if (l) ticking = true;
                h += '<div class="lm-delta-row' + (b.canToggle && !b.enabled ? ' lm-delta-off' : '') + '"><i class="' + icon(b.icon) + '"></i> <span>' + e(b.title) + '</span> <small>' + e(b.familyTitle || '') + ' ' + (l ? fmt(l) : '-') + '</small>' +
                    (b.canToggle ? ' ' + btn('toggle', b.family, lmT(b.enabled ? 'lmx.dh.off' : 'lmx.dh.on')) : '') + (b.canUnuse ? ' ' + btn('unuse', b.itemId, lmT('lmx.dh.unuse')) : '') + '</div>';
            });
            h += '<h5 class="main-color">' + e(lmT('lmx.dh.inventory')) + '</h5>';
            if (!items.length) h += '<div class="lm-delta-empty">' + e(lmT('lmx.dh.noItems')) + '</div>';
            items.forEach((it) => {
                var w = left(it.readyAt);
                if (w) ticking = true;
                h += '<div class="lm-delta-row"><i class="' + icon(it.icon) + '"></i> <span>' + e(it.title) + '</span> <small>x' + (+it.count || 0) + '</small>' +
                    (it.familyBusy ? '' : ' ' + (w ? btn('use', it.id, fmt(w), true) : btn('use', it.id, lmT('lmx.dh.use')))) + '</div>';
            });
            var itBox = box.querySelector('.lm-delta-items');
            if (itBox) itBox.innerHTML = h;
            if (ticking) this._lmDeltaHudTimer = window.setInterval(() => { app.renderDeltaHud('items'); }, 1000);
        },
        /* a sign-in, sign-up or refresh answered: its short note under the form (none when it worked) */
        _lmDeltaResult(r) {
            if (r.code === 'ok' || r.code === 'cancelled') {
                this._lmDeltaMsg = '';
                this.renderDeltaHud();
                return;
            }
            var keys: Partial<Record<LmDeltaResultCode, string>> = { network: 'lmx.dh.err.network', refused: 'lmx.dh.err.refused', busy: 'lmx.dh.err.busy' };
            var k = r.code === 'refused' && r.message ? '' : keys[r.code] || 'lmx.dh.err.failed';
            this._lmDeltaMsg = k ? lmT(k) : r.message;
            this.renderDeltaHud();
        },
        /* Delta's use result (DeltaItems.tsx: a toast per new result): Used / Removed / on / off, or why it failed */
        _lmDeltaUseNote() {
            var api = window.LM && window.LM.delta, inv = api ? api.inventory : null, last = inv ? inv.lastUse : null;
            if (!api || !inv || !last || last === this._lmDeltaUseShown) return;
            this._lmDeltaUseShown = last;
            if (typeof toastr === 'undefined') return;
            var u: LmDeltaUse = last;
            var item = inv.items.filter((i) => i.id === u.itemId)[0], buff = inv.buffs.filter((b) => b.family === u.family)[0];
            var name = item ? item.title : buff ? buff.title : '#' + last.itemId;
            if (last.code === 0) toastr.success(lmT(last.action === 'unuse' ? 'lmx.dh.removed' : last.action === 'toggle' ? (buff && buff.enabled ? 'lmx.dh.turnedOn' : 'lmx.dh.turnedOff') : 'lmx.dh.used', [name]));
            else toastr.error(lmT(['', 'lmx.dh.useFail.unknown', 'lmx.dh.useFail.notOwned', 'lmx.dh.useFail.busy', 'lmx.dh.useFail.cooldown', 'lmx.dh.useFail.unusable',
                'lmx.dh.useFail.notActive', 'lmx.dh.useFail.notEnough', 'lmx.dh.useFail.syncing'][last.code] || 'lmx.dh.useFail.unknown') + ' · ' + name);
        },
        /* open one HUD ('menu', 'bots', 'br', 'delta') or none (null); the flags are saved when they change */
        setQuickPanel(which) {
            if (which === 'delta' && (typeof window.lmMbPaccRealm !== 'function' || window.lmMbPaccRealm() !== 'deltio')) return;
            var s = defaultmapsettings, before = !!s.showQuickMenu + ',' + !!s.showQuickBots;
            lmSettingSet('showQuickMenu', which === 'menu', 'quick panels', false);
            lmSettingSet('showQuickBots', which === 'bots', 'quick panels', false);
            this._lmQuickBR = which === 'br';
            this._lmQuickDelta = which === 'delta';
            if (before !== s.showQuickMenu + ',' + s.showQuickBots) this.saveSettings(s, 'ogarioSettings');
            this.applyQuickPanels();
        },
        toggleQuickPanel(which) {
            var next = this.quickOpenPanel() === which ? null : which;
            /* the player opens another HUD in Battle Royale: his choice stays when he leaves it */
            if (this._lmQuickInBR && (next === 'menu' || next === 'bots')) this._lmQuickBefore(null);
            this.setQuickPanel(next);
        },
        setShowQuickMenu() {
            this.applyQuickPanels();
        },
        setShowQuickBots() {
            this.applyQuickPanels();
        },
        /* the HUD open before Battle Royale: no argument reads it (undefined: none kept), null forgets it */
        /** @param {string | null} [value] @returns {string | undefined | void} (void: when it writes) */
        _lmQuickBefore(value?: string | null): string | undefined | void {
            /* #265 MED-QUICK-HUD-RESTORE-01: this page's own choice is kept in memory too: a storage that refuses
             * it lost the Quick Menu after Battle Royale; the stored one is for a reload in Battle Royale */
            if (value === undefined && this._lmQuickBeforeOwn) return this._lmQuickBeforeVal;
            if (value !== undefined) {
                this._lmQuickBeforeOwn = true;
                this._lmQuickBeforeVal = value === null ? undefined : value;
            }
            try {
                if (value === undefined) { var v = (window.lmStore || window.localStorage).getItem('lmQuickBeforeBR'); return v === null ? undefined : v; }
                if (value === null) (window.lmStore || window.localStorage).removeItem('lmQuickBeforeBR');
                else (window.lmStore || window.localStorage).setItem('lmQuickBeforeBR', value);
            } catch (e) { }
        },
        /* The buttons and the automatic Battle Royale HUD follow the game server. The bots button
         * is hidden on every server (the owner's choice, 2026-11-27 and again 2026-11-28; the bots
         * work on agar.io arenas only: legendmod.integrity), so the bots panel stays closed and its
         * flag off; the bot connection still serves Fill lobby. The Battle Royale button shows on
         * agar.io Battle Royale only.
         * No timer: runs on every connect (displayPartyBots, right where integrity is set) and when
         * the agar.io mode changes (the mode select, setParty); a Battle Royale lobby packet updates
         * the Battle Royale HUD itself (brUpdateSection). */
        _lmQuickBotsButton: false,
        /* the bots button is shown: only with _lmQuickBotsButton, on agar.io */
        _lmQuickBotsShown() {
            var lm = window.legendmod;
            return !!this._lmQuickBotsButton && !!(lm && lm.integrity);
        },
        // Reuse the native panel's existing owner from connection-state updates
        // without changing the saved Quick Menu or Battle Royale policy.
        _lmSyncDeltaHud(available) {
            $('.quick.quick-purchase').toggle(available);
            if (available) {
                if (!this._lmDeltaHudSubs) this.renderDeltaHud();
            } else if (this._lmQuickDelta) this.setQuickPanel(null);
        },
        syncQuickPanels() {
            var lm = window.legendmod, agar = !!(lm && lm.integrity), known = !!(lm && lm.ws);
            var inBR = agar && known && lm.gameMode === ':battleroyale';
            var bots = this._lmQuickBotsShown();
            /* no cache: it runs on events only, and a button made after an earlier sync gets its state too */
            $('.quick.quick-bots.ogicon-trophy').toggle(bots);
            $('.quick.quick-br').toggle(inBR);
            /* Purchase (the Delta HUD): on a delt.io server only, as Delta's own client shows its account and items there;
             * its HUD closes when the main connection leaves delt.io */
            this._lmSyncDeltaHud(typeof window.lmMbPaccRealm === 'function' && window.lmMbPaccRealm() === 'deltio');
            if (known && inBR !== this._lmQuickInBR) this._lmQuickSwitchBR(inBR);
            if (known && !inBR && this._lmQuickBR) this.setQuickPanel(null);
            /* #266 FX-UI-33: a saved open bots panel is checked once, where the setting is applied (applyQuickPanels:
             * the load, an import, a profile, a change), not again at every connect: the bots button is hidden on
             * every server (_lmQuickBotsButton). Decided (reversible): the setting is kept; a button shown again
             * needs applyQuickPanels when it hides. */
            /* the Battle Royale HUD's lobby line and Fill state follow the server and the mode */
            if (typeof window._brUpdateSection === 'function') window._brUpdateSection();
        },
        /* entering or leaving agar.io Battle Royale */
        _lmQuickSwitchBR(inBR) {
            var first = this._lmQuickInBR === undefined;
            this._lmQuickInBR = inBR;
            var before = this._lmQuickBefore();
            if (inBR) {
                /* entering: remember the HUD open now (after a reload in Battle Royale the first one stays) */
                if (before === undefined) this._lmQuickBefore(this.quickOpenPanel() || 'none');
                this.setQuickPanel('br');
            } else if (before !== undefined) {
                /* leaving (or the first server after a reload in Battle Royale): the HUD from before comes back,
                   also when the player closed the Battle Royale HUD; one a profile opened meanwhile stays */
                this._lmQuickBefore(null);
                if (this._lmQuickBR || first || !this.quickOpenPanel()) this.setQuickPanel(before === 'menu' || before === 'bots' ? before : null);
            }
        },
    });
    window._lmCore_app_menu_panels = true;
})();
