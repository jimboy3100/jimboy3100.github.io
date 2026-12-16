// @ts-check
/* app-visibility.js — The display toggles and the setters of the display settings, zoom (toggleSkins ..
 * toggleDeath).
 * Moved unchanged out of LMexpress/engine/core/app/app-core.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-input-actions.js, so the application object
 * keeps its member order.
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        /* ─── §4.3 UI Toggle Methods ─── */
        toggleSkins() {
            /* both through setSettings (the renderer reads defaultmapsettings): both -> custom only
             * -> agar.io only -> both; custom first, so the agar.io skins update
             * (setVanillaSkins) sees the new pair */
            var v = defaultmapsettings.vanillaSkins, c = defaultmapsettings.customSkins;
            this._lmSetSoon('customSkins', v && c ? true : !(!v && c));
            this._lmSetSoon('vanillaSkins', !(v && c));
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
            /* the old value put back (a repair of the one write, #232 ARCH-01: with its copy in ogario) */
            if (typeof v === 'boolean') lmSettingWrite(key, el && el.type === 'checkbox' ? !!el.checked : !v, 'repair');
            this._lmSetSoon(key, v);
        },
        /* A setting toggle of a hotkey, the gamepad or a HUD button: setSettings applies it at
         * once (its effect, its switch); the save and settingsChange follow once the toggles rest
         * (_lmSettingsSaveSoon, as a slider), so two keys of one toggle save once. Inside a
         * batch the batch saves. */
        _lmSetSoon(key, value) {
            var wasB = this._lmBatchSave;
            this._lmBatchSave = true;
            try { this.setSettings(key, value); } finally { this._lmBatchSave = wasB; }
            if (!wasB) this._lmSettingsSaveSoon();
        },
        /* the hotkey toggles below go through setSettings (_lmSetSoon): the setting's effect runs
         * once, then the save and settingsChange, and its switch follows silently */
        setShowTop5() {
            this._lmSetSoon('showTop5', !defaultmapsettings.showTop5);
        },
        setTop5() {
            if (defaultmapsettings.showTop5) {
                $('#top5-hud').show()
            } else {
                $('#top5-hud').hide();
            }
        },
        /* Settings > HUD "Show Shortcuts" (#203; the Tools tab button Show / Hide Shortcuts before): the
         * shortcut row; off also closes the panels it opens (panel-toggles.js hidePanel resets their flags,
         * so one press opens a row again). The old key SHOSHOBtn follows it (the Legend Mod export, older
         * copies), best effort: a full or blocked storage changes nothing here. Phones never show the row
         * (owner decision 2026-12-12: the touch controls replace it); the setting is kept for other devices. */
        setShortcutsRow() {
            var on = defaultmapsettings.showShortcuts !== false;
            if (on && window.isMobile !== true) {
                $('#shortcuts-hud').show();
                var ui = window.LM && window.LM.ui;
                if (ui && typeof ui.fitToolbarSoon === 'function') ui.fitToolbarSoon();
            }
            else {
                $('#shortcuts-hud, #images-hud, #scripting-hud, #msgcommands-hud, #yt-hud').hide();
                this._lmClosePanels();
            }
            try { if ((window.lmStore || window.localStorage).getItem('SHOSHOBtn') !== String(on)) (window.lmStore || window.localStorage).setItem('SHOSHOBtn', String(on)); } catch (eRow) { }
        },
        /* Settings > HUD "Show Everything" (#203; the Tools tab button Hide Everything before): off hides the HUD
         * boxes and the shortcut row's panels with one class (CSS, !important) and changes no box's own
         * display, so on again each shows as its own setting left it, also one changed meanwhile (Show
         * Shortcuts, minimap, stats...). The menu (Esc) and Settings are not hidden: the switch stays reachable. */
        setShowEverything() {
            /* what it hides: the HUD boxes the Tools tab button Hide Everything hid, and the shortcut row's panels; on a phone
             * also its stats line (#lm-stats, LMmobile.js), the stats box it shows in place of #stats-hud (#270: it stayed) */
            var hideSel = '#shortcuts-hud,#exp-bar,#time-hud,#leaderboard-hud,#minimap-hud,#stats-hud,#top5-hud,#target-hud,#target-panel-hud,#images-hud,#scripting-hud,#msgcommands-hud,#yt-hud,#lm-stats';
            if (!document.getElementById('lm-hide-everything-style')) {
                var st = document.createElement('style');
                st.id = 'lm-hide-everything-style';
                st.textContent = hideSel.split(',').map(function (s) { return 'html.lm-hide-everything ' + s; }).join(',') + '{display:none!important}';
                document.head.appendChild(st);
            }
            document.documentElement.classList.toggle('lm-hide-everything', defaultmapsettings.showEverything === false);
            if (defaultmapsettings.showEverything === false) this._lmClosePanels();
            else {
                /* shown again: the shortcut row is placed anew (panel-toggles.js fitToolbar skips a hidden minimap,
                 * so a resize or a minimap change made meanwhile was not fitted, #203 review) */
                var ui = window.LM && window.LM.ui;
                if (ui && typeof ui.fitToolbarSoon === 'function') ui.fitToolbarSoon();
            }
        },
        /* #199 MM-R05: a hide of the minimap's rows from code (Show Shortcuts / Show Everything / Minimap off, Show/hide
         * HUD) closes the open row through panel-toggles.js (LM.ui.closePanels): its flag, its trigger's state and its
         * dismissal listeners. A row left open while hidden came back open and its listeners took the next press on
         * the game. A Mini Scripts recording goes on (hidePanel closes only its view). */
        _lmClosePanels() {
            var ui = window.LM && window.LM.ui;
            if (ui && typeof ui.closePanels === 'function') ui.closePanels();
        },
        setTargetingHUD() {
            if (defaultmapsettings.showTargeting) {
                $('#target-panel-hud').show();
            } else {
                $('#target-panel-hud').hide();
            }
            /* #228: the target box only with a selected teammate or its open actions (app-targeting.js decides) */
            this._lmTargetHudSync();
        },
        setShowTime() {
            /* setSettings shows the clock (displayTime hides it when off) */
            this._lmSetSoon('showTime', !defaultmapsettings.showTime);
        },
        setShowSplitRange() {
            this._lmSetSoon('splitRange', !defaultmapsettings.splitRange);
        },
        /* the ghost cells hotkey (K): ghost cells on / off (they always show their nick and skin) */
        setShowGhostCellsInfo() {
            this._lmSetSoon('showGhostCells', !defaultmapsettings.showGhostCells);
        },
        setAutoPlay() {
            /* (false, not a toggle: a toggle would end autoplay itself and come back here) */
            if (legendmod.pause) {
                application && application.setPause(false)
            };
            if (window.autoPlay === false) {
                lmSetAutoPlay(true);
            } else {
                lmSetAutoPlay(false);
            }
            /* the pause HUD's owner shows Auto Play's note ('AI' first) or what it shows without it (#266 FX-INPUT-11) */
            application._lmSyncPauseHud();
        },
        setShowSplitInd() {
            /* from the settings themselves (the menu can change them): both on -> both off,
             * otherwise both on. A flag of its own got out of step and the first press did nothing. */
            this.showSplitInd = !(defaultmapsettings.splitRange && defaultmapsettings.oppRings);
            this._lmSetSoon('splitRange', this.showSplitInd);
            this._lmSetSoon('oppRings', this.showSplitInd);
        },
        setShowTeammatesInd() {
            this._lmSetSoon('teammatesInd', !defaultmapsettings.teammatesInd);
        },
        setShowOppColors() {
            this._lmSetSoon('oppColors', !defaultmapsettings.oppColors);
        },
        setShowSkins() {
            /* the "No skins" setting: its settingApplied listener below sets this.noSkins, the core's skins and LM */
            this._lmSetSoon('noSkins', !this.noSkins);
            /* "Skins: off", or the mode now shown ("Skins are visible!" did not say which) */
            if (!this.skinsModeMsg()) this.displayChatInfo(!this.noSkins, 'showSkinsMsg');
        },
        setShowStats() {
            /* the setting, not only the element: that showed a frozen HUD when "Show game stats"
             * was off (its 250 ms update stops then) */
            this._lmSetSoon('showStats', !defaultmapsettings.showStats);
        },
        setShowFood() {
            /* shown or hidden by the player now, not by Auto hide food: the opposite of the food
             * drawn (food Auto hide food hides comes back with one press) */
            ogario.showFood = !(ogario.showFood && !ogario._lmFoodAutoHid);
            ogario._lmFoodAutoHid = false;
        },
        /* Show/hide HUD (Alt+H) is the one HUD hide: with LMexpress/modules/smalltools.js (loaded at
         * start) it hides the whole HUD, also Legend Mod's own boxes, windows and popups, and keeps
         * only the game view and a small Capture / x chip (the former Screenshot mode); Alt+H again,
         * Esc or the x show it. Without that module the HUD box alone, as before. */
        setShowHUD() {
            var T = window.LMSmallTools;
            this._lmClosePanels();
            if (T && typeof T['shotToggle'] === 'function') { T['shotToggle'](); return; }
            $('#overlays-hud').toggle();
        },
        setShowGrid() {
            this._lmSetSoon('showGrid', !defaultmapsettings.showGrid);
        },
        setShowMiniMapGuides() {
            this._lmSetSoon('showMiniMapGuides', !defaultmapsettings.showMiniMapGuides);
        },
        setShowLb() {
            /* #276 A7-LIFE-06: the arena's mode (the connection's, legendmod.gameMode), not the menu's selection: Practice
             * entered from Teams plays FFA with the menu still on Teams, and the key did nothing */
            var lm = window.legendmod;
            if ((lm && lm.ws ? lm.gameMode : this.gameMode) === ':teams') {
                return;
            }
            $('#leaderboard-hud').toggle();
        },
        setShowBgSectors() {
            this._lmSetSoon('showBgSectors', !defaultmapsettings.showBgSectors);
        },
        toggleCustomMapBg() {
            this.setSettings('showCustomMapBg', defaultmapsettings.showCustomMapBg === false);
        },
        setHideSmallBots() {
            ogario.hideSmallBots = !ogario.hideSmallBots;
            this.displayChatInfo(!ogario.hideSmallBots, 'hideSmallBotsMsg');
        },
        setShowNames() {
            /* #276 A7-LIFE-02: the player's choice (saved), not the value a Replay Cinematic mask forces now */
            this._lmSetSoon('noNames', !lmSetting('noNames').saved());
        },
        setShowMass() {
            this._lmSetSoon('showMass', !defaultmapsettings.showMass);
        },
        setShowMiniMap() {
            this._lmSetSoon('showMiniMap', !defaultmapsettings.showMiniMap);
        },
        setMiniMap() {
            if (defaultmapsettings.showMiniMap) {
                $('#minimap-hud').show()
            } else {
                $('#minimap-hud').hide();
                this._lmClosePanels();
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
            this._lmSetSoon('autoZoom', !defaultmapsettings.autoZoom);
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
            var v = Number(value);
            if (!Number.isFinite(v)) return;
            ogario.zoomValue = Math.min(40, Math.max(0.01, v));
        },
        /* #266 FX-UI-29: the copies of the "No skins" setting (application.noSkins, LM.showCustomSkins / showCustomSkin)
         * derived in one place, from defaultmapsettings.noSkins: at the settings load (getDefaultSettings) and when
         * it is applied (settingApplied below) */
        _lmNoSkinsSync() {
            var off = !!defaultmapsettings.noSkins;
            this.noSkins = off;
            LM.showCustomSkins = !off;
            LM.showCustomSkin = !off;
        },
        toggleDeath() {
            this.lastDeath--;
            if (this.lastDeath < 0) {
                this.lastDeath = this.deathLocations.length - 1;
            }
        },
    });
    /* The "No skins" setting applied (Settings, setShowSkins above, a preset, an import, a script:
     * app-menu.js setSettings sends settingApplied), each real change once: the application's flag,
     * LM's custom skins and the core's skins follow it. */
    if (window._lmHooks) window._lmHooks.on('settingApplied', function (d) {
        if (d.key !== 'noSkins' || d.same) return;
        var off = !!d.value;
        application._lmNoSkinsSync();
        if (window.core && window.core.setSkins) window.core.setSkins(!off);
    });
    window._lmCore_app_visibility = true;
})();
