// @ts-check
/* app-menu.js — Application menu/UI setup, settings & profile switching, spawn/death hooks.
 */
(function () {
    var LM = window.legendmod = window.legendmod || /** @type {LmConnection} */ ({});
    var drawRender = window.drawRender;
    var application = /** @type {LmApplication} */ (window.application = window.application || /** @type {LmApplication} */ ({}));
    var Settings = window.Settings;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        importSettings() {
            /* a pending slider save would overwrite the imported settings before the reload */
            clearTimeout(this._lmSettingsSaveT);
            this._lmSettingsSaveT = null;
            /* the Legend Mod part of this import, written just before (settings-io.js): the keys it
             * wrote and their old values, rolled back with the rest when the import fails, and the
             * language it brought, switched to once the import is written, as the plugins of the user
             * script slots it switched off are stopped then */
            var _impIo = window.LM && window.LM.settings;
            /** @type {{ backup: Record<string, string | null>, touched: string[], lang?: string | null, off?: number[] } | null} */
            var _impLegend = _impIo && typeof _impIo.importTx === 'function' ? _impIo.importTx() : null;
            $('#import-settings').blur();
            let importValue = $('#import-settings').val();
            if (importValue) {
                try {
                    importValue = JSON.parse(importValue);
                } catch (parseErr) {
                    toastr.error(_lmG1tag('game1.tag.settings', 'game1.import.badJson'));
                    return;
                }
                if (!importValue || typeof importValue !== 'object' || Array.isArray(importValue)) {
                    toastr.error(_lmG1tag('game1.tag.settings', 'game1.import.badFormat'));
                    return;
                }
                /* Issue #2: validate imported setting values match expected types.
                 * Issue #3: snapshot all keys first; restore on failure (transactional import).
                 * Issue #14: use Object.prototype.hasOwnProperty.call to avoid prototype pollution.
                 * Issue #16: clear ogarioHotkeysKnown when importing hotkeys so new commands get default keys. */
                var importKeys = ['ogarioCommands', 'ogarioHotkeys', 'ogarioPlayerProfiles', 'ogarioSettings', 'ogarioThemeSettings'];
                /* Issue #2: type-validate ogarioSettings and ogarioThemeSettings */
                /* Values are checked against the frozen shipped defaults (the schema), not against
                 * the settings loaded now. A key the version does not know is dropped; a value
                 * that does not fit its setting is dropped too, so the default applies; a number
                 * is put on its range and step (LM_SETTINGS_SCHEMA, LM_THEME_SCHEMA) before it is
                 * stored. */
                /* An older export's places of the stats line (statsPosition, fpsAtTop, statsAtCenter)
                 * and the chat notices (theme chatPos): kept aside here (the check below drops them)
                 * and put into the HUD layout once the import is applied (lmHudAdoptOld, as the load does) */
                /** @type {LmStoredSettings | null} */
                var _impOldS = null;
                /** @type {LmStoredSettings | null} */
                var _impOldT = null;
                if (Object.prototype.hasOwnProperty.call(importValue, 'ogarioSettings') && importValue.ogarioSettings && typeof importValue.ogarioSettings === 'object') {
                    var _impS = importValue.ogarioSettings;
                    _impOldS = Object.assign({}, _impS);
                    lmFoldLegacySettings(_impS);
                    for (var _impK in _impS) {
                        if (!Object.prototype.hasOwnProperty.call(_impS, _impK)) continue;
                        var _impV = lmSettingValue(_impK, _impS[_impK]);
                        if (_impV === undefined) delete _impS[_impK];
                        else _impS[_impK] = _impV;
                    }
                }
                if (Object.prototype.hasOwnProperty.call(importValue, 'ogarioThemeSettings') && importValue.ogarioThemeSettings && typeof importValue.ogarioThemeSettings === 'object') {
                    var _impT = importValue.ogarioThemeSettings;
                    _impOldT = Object.assign({}, _impT);
                    /* the old Tools tab button Rounded / Square HUD (MAINBTBtn) of an older export,
                     * when its theme has no Rounded corners yet (settings-theme.js folds it on load) */
                    var _impMb = importValue.legendSettings && typeof importValue.legendSettings === 'object' ? importValue.legendSettings.MAINBTBtn : null;
                    if (!Object.prototype.hasOwnProperty.call(_impT, 'hudRoundedCorners') && (_impMb === 'true' || _impMb === 'false')) _impT.hudRoundedCorners = _impMb === 'true';
                    for (var _impTK in _impT) {
                        if (!Object.prototype.hasOwnProperty.call(_impT, _impTK)) continue;
                        var _impTV = lmThemeValue(_impTK, _impT[_impTK]);
                        if (_impTV === undefined) delete _impT[_impTK];
                        else _impT[_impTK] = _impTV;
                    }
                }
                /* Transaction: every storage key the import writes or removes is saved first and
                 * put back if any step fails. Before, the removal of the hidden profiles
                 * (ogarioPlayerProfilesExtra) and the hotkey list were outside it: a failed
                 * import said "all changes rolled back" with the hidden profiles gone. */
                /* a Theme Workshop preview ends first: nothing of it may be in what is kept */
                if (window.LMThemeWorkshop && window.LMThemeWorkshop.settle) { try { window.LMThemeWorkshop.settle(); } catch (eTw) { } }
                /** @type {Record<string, string | null>} */
                var _impBackup = {};
                /** @type {string[]} */
                var _impTouched = [];
                /* the Legend Mod part is in it too: "all changes rolled back" is then true */
                if (_impLegend) _impLegend.touched.forEach(function (k) {
                    if (Object.prototype.hasOwnProperty.call(_impBackup, k)) return;
                    _impBackup[k] = /** @type {NonNullable<typeof _impLegend>} */ (_impLegend).backup[k];
                    _impTouched.push(k);
                });
                /** @param {string} key */
                var _impKeep = function (key) {
                    if (Object.prototype.hasOwnProperty.call(_impBackup, key)) return;
                    _impBackup[key] = window.localStorage.getItem(key);
                    _impTouched.push(key);
                };
                /** @param {string} key @param {string} text */
                var _impSet = function (key, text) { _impKeep(key); window.localStorage.setItem(key, text); };
                /** @param {string} key */
                var _impRemove = function (key) { _impKeep(key); window.localStorage.removeItem(key); };
                /** @param {string} key @returns {boolean} */
                var _impSelected = function (key) {
                    return Object.prototype.hasOwnProperty.call(importValue, key) && $('#import-' + key).prop('checked');
                };
                var _impStep = '';
                try {
                    for (var _impI = 0; _impI < importKeys.length; _impI++) {
                        var value = importKeys[_impI];
                        if (!_impSelected(value)) continue;
                        _impStep = value;
                        _impSet(value, JSON.stringify(importValue[value]));
                        /* the import holds the hidden profiles too: keeping the old ones duplicated them */
                        if (value === 'ogarioPlayerProfiles') _impRemove('ogarioPlayerProfilesExtra');
                        /* the list of commands that existed when these hotkeys were saved: without it
                         * (an older export) the old list described other hotkeys, so it goes and
                         * addMissingDefaultHotkeys() starts a new one (binding nothing that time) */
                        if (value === 'ogarioHotkeys') {
                            if (Array.isArray(importValue.ogarioHotkeysKnown)) {
                                _impSet('ogarioHotkeysKnown', JSON.stringify(importValue.ogarioHotkeysKnown.filter(/** @param {unknown} k */ function (k) { return typeof k === 'string'; })));
                            } else {
                                _impRemove('ogarioHotkeysKnown');
                            }
                        }
                        /* The preset undo snapshot belongs to the
                         * gameplay settings: only with them, and the old one goes when the import
                         * has none (it described the settings being replaced). The configuration
                         * of the phone controls, the gamepad and the add-on windows only when the
                         * export has it (one from a computer has no phone controls and leaves this
                         * phone's as they are); each module checks its values on load. */
                        if (value === 'ogarioSettings') {
                            lmImportExtras(importValue, _impSet, _impRemove, /** @param {string} k */ function (k) { _impStep = k; });
                        }
                    }
                } catch (writeErr) {
                    /* free what the import wrote first, then put the old values back (the storage
                     * is full: writing an old value over a new one could fail again) */
                    /** @type {string[]} */
                    var _rbFailed = [];
                    _impTouched.forEach(function (k) { try { window.localStorage.removeItem(k); } catch (rbErr) { } });
                    _impTouched.forEach(function (k) {
                        if (_impBackup[k] === null) return;
                        try { window.localStorage.setItem(k, /** @type {string} */ (_impBackup[k])); } catch (rbErr) { _rbFailed.push(k); }
                    });
                    if (_rbFailed.length) {
                        toastr.error(_lmG1tag('game1.tag.settings', 'game1.import.fullNoRestore', [_lmG1e(_rbFailed.join(', '))]));
                        return;
                    }
                    toastr.error(_lmG1tag('game1.tag.settings', 'game1.import.fullRolledBack', [_lmG1e(_impStep)]));
                    return;
                }
                if (_impLegend && typeof _impLegend.lang === 'string' && _impIo && typeof _impIo.importLanguage === 'function') _impIo.importLanguage(_impLegend.lang);
                if (_impLegend && _impLegend.off && _impLegend.off.length && _impIo && typeof _impIo.importSwitchOff === 'function') _impIo.importSwitchOff(_impLegend.off);
                /* Applied at once, without reloading the page (owner, 2026-11-28): what was just
                 * written is put into the running game (_lmImportLive); a part that only takes
                 * effect at the next load offers a Reload button (_lmImportDone) */
                /** @type {string[]} */
                var _impFailed = [];
                var _impNeed = this._lmImportLive(importValue, _impSelected, _impBackup, _impTouched, _impFailed);
                /* after the HUD layouts the import brought were read again (_lmImportLive) */
                if (_impOldS && _impSelected('ogarioSettings')) { try { lmHudAdoptOld(_impOldS, false); } catch (eHa) { } }
                if (_impOldT && _impSelected('ogarioThemeSettings')) { try { lmHudAdoptOld(_impOldT, true); } catch (eHa) { } }
                if (Array.isArray(window._lmImportReload)) _impNeed = _impNeed.concat(window._lmImportReload);
                window._lmImportReload = null;
                this._lmImportDone(_impNeed, _impFailed);
            }
        },
        /* Import without a reload: the written values into the running game. Gameplay settings
         * through setSettings (their effects, the switch / list / slider, the save), the theme like a theme preset, the hotkeys into the Hotkeys
         * window (commands newer than the export get their default keys), commands and player
         * profiles read again, the phone controls and their layout through their reload. Returns
         * what takes effect only at the next load: anti-aliasing, the gamepad buttons, the voice
         * prefix / language and the director's options and bookmarks when they changed. failed (optional array): the
         * settings that threw while applied (stored, so also read at the next load) and an
         * anti-aliasing the browser refused. */
        _lmImportLive(v, sel, backup, touched, failed) {
            var app = this, need = /** @type {string[]} */ ([]);
            if (!Array.isArray(failed)) failed = [];
            /** @param {string} k */
            var fail = function (k) { if (failed.indexOf(k) === -1) failed.push(k); if (need.indexOf(k) === -1) need.push(k); };
            /** @param {string} k */
            var changed = function (k) {
                if (touched.indexOf(k) === -1) return false;
                var now = null;
                try { now = window.localStorage.getItem(k); } catch (e) { }
                return now !== backup[k];
            };
            /** @param {unknown} a @param {unknown} b */
            var same = function (a, b) { return a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9); };
            /** @param {unknown} o @param {string} k */
            var own = function (o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); };
            clearTimeout(this._lmSettingsSaveT);
            this._lmSettingsSaveT = null;
            /* What the import wrote for the player profiles and the Multibox players' profiles. A
             * setting applied below saves this device's over them before they are read: the
             * profile count (setProfileCount saves this device's list, resized, and the profiles
             * it cuts as the hidden ones), "Maximum Multibox players" (ensureMbSlots saves this
             * device's slots). They are put back once the settings are applied (putBack), so the
             * slots below and the profiles at the end load the imported ones. */
            /** @type {[string, string | null][]} */
            var kept = [];
            ['ogarioPlayerProfiles', 'ogarioPlayerProfilesExtra', 'lmMbProfileSlots'].forEach(function (k) {
                if (touched.indexOf(k) === -1) return;
                try { kept.push([k, window.localStorage.getItem(k)]); } catch (e) { }
            });
            var putBack = function () {
                kept.forEach(function (p) {
                    try {
                        if (window.localStorage.getItem(p[0]) === p[1]) return;
                        if (p[1] === null) window.localStorage.removeItem(p[0]);
                        else window.localStorage.setItem(p[0], p[1]);
                    } catch (e) { fail(p[0]); }
                });
            };
            if (sel('ogarioSettings') && v.ogarioSettings && typeof v.ogarioSettings === 'object') {
                var sv = v.ogarioSettings;
                var keys = Object.keys(sv).filter(function (k) { return own(defaultmapsettings, k); });
                /** @type {Record<string, LmAppSetter>} */
                var AFTER = { streamMode: 'setStreamMode', hideSkinUrl: 'setHideSkinUrl', showQuickMenu: 'setShowQuickMenu', showQuickBots: 'setShowQuickBots', showSkinsPanel: 'setShowSkinsPanel', hideChat: 'setHideChat' };
                var aa = false;
                /* one save at the end (setSettings saves each key otherwise) */
                var wasB = app._lmBatchSave;
                app._lmBatchSave = true;
                keys.forEach(function (k) {
                    if (same(/** @type {LmSettingsByName} */ (defaultmapsettings)[k], sv[k])) return;
                    try {
                        /* anti-aliasing is named in the import's own Reload notice (need below),
                         * so setSettings gives no second message for it */
                        app._lmImporting = true;
                        app.setSettings(k, sv[k]);
                    } catch (e) {
                        /** @type {LmSettingsByName} */ (defaultmapsettings)[k] = sv[k];
                        fail(k);
                    } finally {
                        app._lmImporting = false;
                    }
                    if (k === 'glAntialias') aa = true;
                    if (AFTER[k] && typeof app[AFTER[k]] === 'function') { try { app[AFTER[k]](); } catch (e) { fail(k); } }
                });
                app._lmBatchSave = wasB;
                putBack();
                try { this.saveSettings(defaultmapsettings, 'ogarioSettings'); } catch (e) { }
                /* the Undo preset copy the import wrote or removed (lmImportExtras) */
                if (typeof app._lmPresetUndoSync === 'function') { try { app._lmPresetUndoSync(); } catch (e) { } }
                /* anti-aliasing is fixed when the WebGL canvas is made */
                if (aa) {
                    var aaSt = 'reload';
                    try { if (typeof window.lmGlAAState === 'function') aaSt = window.lmGlAAState(); } catch (e) { }
                    if (aaSt === 'reload') { if (need.indexOf('glAntialias') === -1) need.push('glAntialias'); }
                    /* on, but the browser or GPU gave the context none: a reload does not help */
                    else if (aaSt === 'refused' && failed.indexOf('glAntialias') === -1) failed.push('glAntialias');
                }
                var MH = window._lmMobileHost, ME = window.LMMobileEditor;
                if (changed('lm-mobile-prefs') && MH) {
                    if (typeof MH.reloadPrefs === 'function') { try { MH.reloadPrefs(); } catch (e) { need.push('lm-mobile-prefs'); } }
                    else need.push('lm-mobile-prefs');
                }
                if (changed('lm-mobile-layouts') && MH) {
                    if (ME && typeof ME.reload === 'function') { try { ME.reload(); } catch (e) { need.push('lm-mobile-layouts'); } }
                    else need.push('lm-mobile-layouts');
                }
                /* the muted notification categories: the centre keeps its prefs in memory and its
                 * next save (the import's own toast) wrote the old ones back */
                var NF = window.LMNotifications;
                if (changed('lmNotificationPrefs') && NF) {
                    if (typeof NF.reloadPrefs === 'function') { try { NF.reloadPrefs(); } catch (e) { need.push('lmNotificationPrefs'); } }
                    else need.push('lmNotificationPrefs');
                }
                /* the Practice arena's settings: kept in memory and written back on its next Start */
                var PR = window.LMPractice;
                if (changed('lmPracticeCfg') && PR) {
                    if (typeof PR.reloadCfg === 'function') { try { PR.reloadCfg(); } catch (e) { need.push('lmPracticeCfg'); } }
                    else need.push('lmPracticeCfg');
                }
                /* the HUD layouts: the editor keeps its store in memory and its next save (a layout
                 * picked, the roster dragged) wrote the old layouts back; read again and drawn */
                var HE = window.LMHudEditor;
                if (changed('lmHudLayouts') && HE) {
                    if (HE._internal && typeof HE._internal.reset === 'function' && typeof HE.applyLayout === 'function') {
                        try { HE._internal.reset(); HE.applyLayout(HE.active(), true); } catch (e) { need.push('lmHudLayouts'); }
                    } else need.push('lmHudLayouts');
                }
                /* the director reads its options and camera bookmarks once, at load */
                ['lmGamepad', 'prefix', 'lang', 'lm-director', 'lm-director-bookmarks'].forEach(function (k) { if (changed(k)) need.push(k); });
                /* the Multibox players' profiles: P1 / P2 of the import become the selected pair,
                 * the open players keep playing (nothing opens or closes) */
                if (changed('lmMbProfileSlots')) {
                    try {
                        var keepSlots = app.mbSlots;
                        if (app._lmMbSlotsLoad(true)) {
                            app.setProfile();
                            if (defaultmapsettings.multiBoxShadow) app.setProfileboxShadow();
                        } else {
                            /* MB-R10: slots the import brought that are not usable emptied mbSlots:
                             * the players keep this device's (as an export without slots does),
                             * and every open player still gets a profile of its own (setProfile ->
                             * ensureMbSlots; it also saves them again) */
                            app.mbSlots = Array.isArray(keepSlots) ? keepSlots : [];
                            app.setProfile();
                            if (defaultmapsettings.multiBoxShadow) app.setProfileboxShadow();
                        }
                    } catch (e) { fail('lmMbProfileSlots'); }
                }
            }
            if (sel('ogarioThemeSettings') && v.ogarioThemeSettings && typeof v.ogarioThemeSettings === 'object') {
                var tv = v.ogarioThemeSettings;
                for (var name in tv) {
                    if (!own(tv, name) || !own(defaultSettings, name) || same(defaultSettings[name], tv[name])) continue;
                    defaultSettings[name] = tv[name];
                    if (own(ogario, name)) ogario[name] = tv[name];
                    try {
                        var pk = $('#theme .' + name + '-picker');
                        if (pk.length && pk.colorpicker) pk.colorpicker('setValue', tv[name]);
                        var sl = $('#' + name + '-slider');
                        if (sl.length) { sl.val(tv[name]).change(); $('#' + name + '-value').text(tv[name]); }
                        $('#theme input[type=text]#' + name + ', #theme select#' + name).val(tv[name]);
                    } catch (e) { }
                    defaultSettings[name] = tv[name];
                }
                try { if (Settings) { Settings.setTheme(); Settings.saveThemeSettings(); } } catch (e) { need.push('theme'); }
            }
            if (sel('ogarioHotkeys') && v.ogarioHotkeys && typeof v.ogarioHotkeys === 'object') {
                var h = JSON.parse(JSON.stringify(v.ogarioHotkeys));
                var cmds = window.hotkeysCommand;
                /* commands newer than the export: their default key, where it is free */
                if (Array.isArray(v.ogarioHotkeysKnown) && cmds && typeof cmds === 'object') {
                    var known = /** @type {Record<string, boolean>} */ ({}), bound = /** @type {Record<string, boolean>} */ ({});
                    v.ogarioHotkeysKnown.forEach(/** @param {unknown} c */ function (c) { if (typeof c === 'string') known[c] = true; });
                    for (var key in h) if (own(h, key) && key !== '' && key !== 'spec-messageKey' && key !== 'spec-freeSpectate') bound[h[key]] = true;
                    for (var c in cmds) {
                        if (!own(cmds, c) || known[c] || bound[c]) continue;
                        var dk = cmds[c] && cmds[c].defaultKey;
                        if (typeof dk === 'string' && dk && !own(h, dk)) h[dk] = c;
                    }
                }
                window.hotkeys = h;
                var hs = window.legendmod6;
                try { if (hs && hs.migrateBrowserSpecificHotkeys) hs.migrateBrowserSpecificHotkeys(); } catch (e) { }
                try { if (hs && hs.syncMessageKey) hs.syncMessageKey(); } catch (e) { }
                try { if (hs && typeof hs.migrateMouseControls === 'function') hs.migrateMouseControls(); } catch (e) { }
                try {
                    window.localStorage.setItem('ogarioHotkeys', JSON.stringify(window.hotkeys));
                    if (cmds && typeof cmds === 'object') window.localStorage.setItem('ogarioHotkeysKnown', JSON.stringify(Object.keys(cmds)));
                } catch (e) { }
                try { if (hs && hs.refreshHotkeysMenu) hs.refreshHotkeysMenu(); } catch (e) { }
            }
            /* chat commands, player profiles (also the skin links of an older export's skin
             * collections, which loadProfiles moves into them) */
            if (sel('ogarioCommands')) this._lmImportCommandsLive();
            if (sel('ogarioPlayerProfiles') || (sel('ogarioSettings') && touched.indexOf('lmSkinCollections') !== -1)) this._lmImportProfilesLive();
            return need;
        },
        /* Import: the chat commands that were just written, into the running commands and the
         * Hotkeys window's command boxes */
        _lmImportCommandsLive() {
            var stored = readLocalStorageJSON('ogarioCommands', null);
            if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return;
            for (var id in chatCommand) {
                if (Object.prototype.hasOwnProperty.call(chatCommand, id) && Object.prototype.hasOwnProperty.call(stored, id) && typeof stored[id] === 'string') chatCommand[id] = stored[id];
            }
            $('#hotkeys .command-in').each(/** @this {HTMLInputElement} */ function () {
                if (Object.prototype.hasOwnProperty.call(chatCommand, this.id)) $(this).val(chatCommand[this.id]);
            });
        },
        /* Import: the player profiles that were just written, loaded again with their skins list,
         * the selected profile's nick, tag, skin and colour, and the multibox slots */
        _lmImportProfilesLive() {
            this.loadProfiles();
            var list = $('#skins');
            if (list.length) {
                list.find('.skin-box').remove();
                for (var e = 0; e < profiles.length; e++) {
                    list.append('<div class="skin-box"><a href="#profile-' + e + '" id="profile-' + e + '" data-profile="' + e + '"></a></div>');
                    this.setSkinPreview(profiles[e].skinURL, 'profile-' + e);
                }
            }
            /* (loadProfiles read the Multibox players' profiles again: the import's or this device's) */
            this.setProfile();
            if (defaultmapsettings.multiBoxShadow) this.setProfileboxShadow();
            this.profiling();
        },
        /* Import finished without a reload. need: the parts that take effect at the next load
         * (a Reload button); failed: settings that could not be applied now (named, no "done") */
        _lmImportDone(need, failed) {
            if (failed && failed.length) toastr.warning(_lmG1tag('game1.tag.settings', 'pkg.hor9w.importNotApplied', [lmSettingNames(failed)]), '', { timeOut: 15000, extendedTimeOut: 5000 });
            if (need && need.length) {
                toastr.info(_lmG1tag('game1.tag.settings', 'game1.import.needsReload') +
                    ' <button type="button" class="btn btn-xs lm-import-reload" style="margin-left:4px;padding:0 6px;color:inherit;background:rgba(255,255,255,.2);border:1px solid rgba(255,255,255,.4);">' +
                    _lmTH('game1.import.reloadNow', 'Reload now') + '</button>', '', { timeOut: 15000, extendedTimeOut: 5000 });
                $(document).off('click.lmImportReload').on('click.lmImportReload', '.lm-import-reload', function () {
                    window._lmSettingsReload = true;
                    window.location.reload();
                });
            } else if (!(failed && failed.length)) {
                toastr.success(_lmG1tag('game1.tag.settings', 'game1.import.done'));
            }
        },
        restoreSettings() {
            /* a Theme Workshop preview ends first (its sounds are gameplay settings) */
            if (window.LMThemeWorkshop && window.LMThemeWorkshop.settle) { try { window.LMThemeWorkshop.settle(); } catch (eTw) { } }
            clearTimeout(this._lmSettingsSaveT);
            this._lmSettingsSaveT = null;
            /* the preset undo snapshot holds values of the settings being reset: kept, it puts
             * pre-reset values back later (Undo preset) */
            try {
                window.localStorage.removeItem('lmPresetUndo');
                /* an old Dying Light flag would turn the theme on again after the reload */
                window.localStorage.removeItem('dyinglight1load');
            } catch (e) { }
            if (window.localStorage.getItem('ogarioSettings') !== null) {
                window.localStorage.removeItem('ogarioSettings');
                window._lmSettingsReload = true;
                window.location.reload();
            }
        },
        setSettings(id, checked) {
            /* Mass format 0 of older scripts: "as Short mass", i.e. the 12.3k or exact it shows now.
             * Only the number 0 or the text "0": false, " " or [] also made 0 and switched an
             * auto mass format to 12.3k; they are refused below like any other wrong value. */
            if (id === 'massFormat' && (checked === 0 || (typeof checked === 'string' && checked.trim() !== '' && Number(checked) === 0))) checked = defaultmapsettings.massFormat === 1 ? 1 : 2;
            /* scripts call this too: a known setting takes only a value that fits it (LM_SETTINGS_SCHEMA) */
            if (null !== checked && Object.prototype.hasOwnProperty.call(LM_SETTINGS_DEFAULTS, id)) {
                checked = lmSettingValue(id, checked);
                if (checked === undefined) return;
            }
            if (defaultmapsettings.hasOwnProperty(id) && null !== checked) {
                //switch (defaultmapsettings[id] = checked, ogario.hasOwnProperty(id) && (ogario[id] = checked), id) {
                /* the value before this call: a press of a Settings switch sends its old value first
                 * (Switchery in a label), so a notice is given only for a real change */
                var _lmSetWas = /** @type {LmSettingsByName} */ (defaultmapsettings)[id];
                /** @type {LmSettingsByName} */ (defaultmapsettings)[id] = checked;
                if (ogario.hasOwnProperty(id)) {
                    ogario[id] = checked;
                }
                /* the same value again (a script, a profile, an older caller): the effects that
                 * belong to a change (canvas resize, HUD shown, notices) are not run again; the
                 * save below still stores it */
                var _lmSame = _lmSetWas === checked;
                /* its switch or dropdown shows the value without running anything (a slider: below) */
                this._lmOptionUi(id);
                switch (id) {
                    /* the optional sounds are loaded once they are on (also "true" from a script) */
                    case 'x16Sound':
                    case 'non16Sound':
                    case 'hudMergeSound':
                        if (checked) this._lmLoadOptSounds();
                        break;
                    case 'myCustomColor':
                        if (!checked && _lmSetWas && window.legendmod && legendmod._lmOwnColorsRestore) legendmod._lmOwnColorsRestore();
                        break;
                    /* turned off: its target goes (else it came back with the setting) */
                    case 'stickyCell':
                        if (!checked && window.legendmod) legendmod.selected = null;
                        break;
                    case 'gameOverStats':
                        if (window.LMDeathRecap) LMDeathRecap.sync();
                        break;
                    case 'autoResp':
                        this.setAutoResp();
                        break;
                    /* the sound URL boxes (addInputBox): an import, a profile or a script loads the
                     * new sound as typing in the box does (_lmOptionUi shows the URL) */
                    case 'messageSound':
                        if (!_lmSame) this.setMessageSound();
                        break;
                    case 'commandSound':
                        if (!_lmSame) this.setCommandSound();
                        break;
                    case 'virusSoundurl':
                        if (!_lmSame) this.setvirusSound();
                        break;
                    case 'noSkins':
                        /* "No skins" was listed but had no setting, so the menu dropped it */
                        this.noSkins = !!checked;
                        LM.showCustomSkins = !checked;
                        LM.showCustomSkin = !checked;
                        if (window.core && window.core.setSkins) {
                            window.core.setSkins(!checked);
                        }
                        break;
                    case 'highDPI':
                        if (_lmSame) break;
                        if (typeof drawRender !== 'undefined' && drawRender && drawRender.resizeCanvas) {
                            drawRender.resizeCanvas();
                        }
                        break;
                    case 'showMiniMap':
                        this.setMiniMap();
                        break;
                    case 'showMiniMapGrid':
                        if (!_lmSame) this.resetMiniMapSectors();
                        break;
                    /* Issue #19: clear trail data when the minimap trail is turned off */
                    case 'showMiniMapTrail':
                        if (!checked && this._lmTrail) this._lmTrail.length = 0;
                        if (!checked && typeof lmMbTrailsClear === 'function') lmMbTrailsClear(0);
                        break;
                    case 'disableChat':
                        this.setDisableChat();
                        break;
                    case 'autoHideFood':
                        /* turned off: the food it hid (spectating, over 1000 mass) comes back now, not at the
                         * next Play; turned on again in this life, it hides again over 1000 mass */
                        if (!checked) {
                            if (ogario._lmFoodAutoHid) ogario.showFood = true;
                            ogario._lmFoodAutoHid = false;
                            ogario.foodIsHidden = false;
                        }
                        break;
                    case 'mentionNotify':
                        if (checked && typeof Notification !== 'undefined' && Notification.permission === 'default') {
                            /* asked only right after a click or key of the player: a profile applied by
                             * its auto rule (or a script) asks nothing, the next switch-on asks. Blocked
                             * in the browser's prompt: told so. */
                            var _lmUa = window.navigator && navigator.userActivation;
                            if (!_lmUa || _lmUa.isActive) {
                                try {
                                    var _lmPerm = Notification.requestPermission();
                                    if (_lmPerm && typeof _lmPerm.then === 'function') _lmPerm.then(function (r) {
                                        if (r === 'denied' && window.toastr) toastr.warning(lmT('game1.notif.blocked'));
                                    }, function () { });
                                } catch (eP) { }
                            }
                        } else if (checked && (typeof Notification === 'undefined' || Notification.permission === 'denied') && window.toastr) {
                            toastr.warning(lmT('game1.notif.blocked'));
                        }
                        break;
                    /* notificationCentre: the save below announces it (settingsChange) and the
                     * notification centre shows or removes its bell then; no second call here */
                    case 'chatSounds':
                        this.setChatSoundsBtn();
                        break;
                    case 'showChatBox':
                        if (!_lmSame) this.setShowChatBox();
                        break;
                    case 'showTop5':
                        this.setTop5();
                        break;
                    case 'showTargeting':
                        this.setTargetingHUD();
                        break;
                    case 'showTime':
                        /* Show once when enabled from the settings checkbox (not on every
                         * 1 s tick, which would undo "Hide All"). */
                        if (defaultmapsettings.showTime) $('#time-hud').show();
                        this.displayTime();
                        break;
                    case 'centeredLb':
                        this.setCenteredLb();
                        break;
                    case 'vanillaSkins':
                        this.setVanillaSkins();
                        break;
                    case 'animatedRainbowColor':
                        this.setAnimatedRainbowColor();
                        break;
                    //case 'normalLb':
                    //this.setNormalLb();
                    //break;
                    /* "Short mass" is a copy of Mass format now: a script (or an older addon) setting
                     * it picks 12.3k or exact; it never had an effect in auto (3) */
                    case 'shortMass':
                        if (defaultmapsettings.massFormat !== 3) defaultmapsettings.massFormat = checked ? 2 : 1;
                        this._lmChoiceSync('massFormat');
                        break;
                    case 'massFormat':
                        this._lmChoiceSync('massFormat');
                        break;
                    /* the bubble is a look of Cursor tracking: choosing it turns Cursor tracking on, and
                     * Cursor tracking off takes it off too, so a save never holds the bubble alone
                     * (older versions drew it alone: lmFoldLegacySettings turns Cursor tracking on then) */
                    case 'cursorTracking':
                        if (!checked && defaultmapsettings.bubbleCursorTracker) {
                            defaultmapsettings.bubbleCursorTracker = false;
                            this._lmOptionUi('bubbleCursorTracker');
                        }
                        break;
                    case 'bubbleCursorTracker':
                        if (checked && !defaultmapsettings.cursorTracking) {
                            defaultmapsettings.cursorTracking = true;
                            this._lmOptionUi('cursorTracking');
                        }
                        break;
                    /* switched on: brew now if a slot holds an obtained potion and none is brewing (the
                     * potion events and their timers call it later); off: autobrew() returns at once */
                    case 'autobrewing':
                        if (checked && typeof LM.autobrew === 'function') LM.autobrew();
                        break;
                    /* the status friends see goes to agar.io for a change from any source: the
                     * switch (its change), an import, a settings profile, a script */
                    case 'onlineStatus':
                        if (!_lmSame) { try { Settings.switchOnlineStatus(); } catch (eOs) { } }
                        break;
                    /* one merge countdown or the other: the seconds merge timer (LMexpress/engine/mergetimer.js)
                     * and the merge progress rings are never on together */
                    case 'mergeTimer':
                        if (checked === true && defaultmapsettings.mergeRings !== false) {
                            defaultmapsettings.mergeRings = false;
                            this._lmOptionUi('mergeRings');
                        }
                        break;
                    case 'mergeRings':
                        if (checked && defaultmapsettings.mergeTimer === true) {
                            defaultmapsettings.mergeTimer = false;
                            this._lmOptionUi('mergeTimer');
                        }
                        break;
                    case 'tweenMaxEffect':
                        this.setTweenMaxEffect();
                        break;
                    /*case 'showPartyBots':
                        this.displayPartyBots();
                        break;*/
                    case 'showStats':
                        /* the same value again would show the stats HUD that Hide all (Alt+H) hid */
                        if (_lmSame) break;
                        this.displayStats();
                        /* displayStats() hides the HUD when the option is off; only show it when on. */
                        if (defaultmapsettings.showStats) $('#stats-hud').show();
                        break;
                    case 'blockPopups':
                        this.setBlockPopups();
                        break;
                    case 'glAntialias':
                        /* switched back to what the running GPU context has, no reload is needed;
                         * an import names it in its own Reload notice */
                        if (!_lmSame && window.toastr && !this._lmImporting) {
                            var _lmAA = lmGlAAState();
                            if (_lmAA === 'reload') toastr.info(lmT('game1.perf.aaReload'));
                            /* on, but the browser or GPU gave the context none */
                            else if (_lmAA === 'refused') toastr.warning(lmT('pkg.hor9w.aaRefused'));
                        }
                        break;
                    case 'multiBoxShadow':
                        if (checked) this.setProfileboxShadow();
                        else this.eraseProfileboxShadow();
                        break;
                    case 'multiboxAmount':
                        this.ensureMbSlots();
                        try { this.saveSettings(lmMbSlotsPack(this.mbSlots), 'lmMbProfileSlots'); } catch (e) { }
                        if (defaultmapsettings.multiBoxShadow) this.setProfileboxShadow();
                        else this.eraseProfileboxShadow();
                        break;
                }
                /* a merge feature switched (after the switch above: it may turn the other countdown
                 * off): with all of them off the merge tracking ends now, so one turned on again
                 * starts unknown, also without a world update in between (mergetimer.js
                 * settingsChanged); the seconds timer off stops its projection */
                if (!_lmSame && (id === 'mergeTimer' || id === 'mergeRings' || id === 'hudMergeSound') &&
                    window.MergeTimerController && typeof window.MergeTimerController.settingsChanged === 'function') window.MergeTimerController.settingsChanged();
                /* a setting with a slider (addSliderBox): the slider and its value show the value
                 * (no event), and the slider's callback runs, also for a script or a preset */
                var _lmSlCb = this._lmSliderCb;
                if (_lmSlCb && Object.prototype.hasOwnProperty.call(_lmSlCb, id)) {
                    $('#' + id + '-slider').val(checked);
                    $('#' + id + '-value').text(checked);
                    if (!this._lmSliderInput) this._lmSliderKnob(id);
                    if (_lmSlCb[id] && typeof this[/** @type {LmAppCallback} checked just before */ (_lmSlCb[id])] === 'function') this[/** @type {LmAppCallback} */ (_lmSlCb[id])]();
                }
                /* the save sends LMEvents 'settingsChange' when the value changed (lmSettingsCommit);
                 * a slider being dragged saves once it rests; a batch (a preset, its Undo, an
                 * import) saves once at its end, so every changed key is announced once */
                if (!this._lmSliderInput && !this._lmBatchSave) this.saveSettings(defaultmapsettings, 'ogarioSettings');
            }
        },
        /* A setting's switch (and its Switchery, which follows a change event that does not
         * bubble, so the settings handler is not run), dropdown or text box shows its value without
         * running anything; setSettings moves a slider itself. */
        _lmOptionUi(key) {
            if (typeof document === 'undefined' || !document.getElementById) return;
            var v = /** @type {LmSettingsByName} */ (defaultmapsettings)[key], el = /** @type {HTMLInputElement | null} a switch, or a dropdown (only its value is used) */ (document.getElementById(key));
            if (el && el.type === 'checkbox') {
                if (el.checked === !!v) return;
                el.checked = !!v;
                try { el.dispatchEvent(new Event('change', { bubbles: false })); } catch (e) { }
                /* the "Needs: ..." dimming of the Settings tab, once for a batch of changes */
                var app = this;
                if (typeof app._lmDepRefresh === 'function' && !app._lmDepT) app._lmDepT = setTimeout(function () { app._lmDepT = null; try { /** @type {() => void} checked when the timer was set */ (app._lmDepRefresh)(); } catch (e) { } }, 0);
            } else if (el && el.tagName === 'SELECT' && el.value !== String(v)) {
                el.value = String(v);
            } else if (el && el.tagName === 'INPUT' && el.type === 'text' && el.value !== (v == null ? '' : String(v))) {
                /* a text box of addInputBox (the sound URLs): its value, as a property (no HTML) */
                el.value = v == null ? '' : String(v);
            }
        },
        /* rangeslider.js moves a slider's knob only on its own events: a value set from code (a
         * preset, its Undo, an import, a profile, a script) moves it here, or touching the knob
         * saved the old value back. The plugin's 'input' for a value it rounds is not a drag
         * (_lmKnobSync); the slider keeps the setting's value. */
        _lmSliderKnob(id) {
            var sl = $('#' + id + '-slider');
            if (!sl.length || typeof sl.data !== 'function' || !sl.data('plugin_rangeslider')) return;
            var v = sl.val(), was = this._lmKnobSync;
            this._lmKnobSync = true;
            try { sl.rangeslider('update', true); } catch (e) { } finally { this._lmKnobSync = was; }
            if (sl.val() !== v) sl.val(v);
        },
        profiling() {
            if (defaultmapsettings.profileNumber < 15) {
                $('#skins-panel').css("width", "190px");
            } else if (defaultmapsettings.profileNumber < 20) {
                $('#skins-panel').css("width", "280px");
            } else if (defaultmapsettings.profileNumber < 30) {
                $('#skins-panel').css("width", "370px");
            } else if (defaultmapsettings.profileNumber < 35) {
                $('#skins-panel').css("width", "460px");
            } else if (defaultmapsettings.profileNumber < 55) {
                $('#skins-panel').css("width", "550px");
            }
            ogarhusettings();
            //ogarhusettingsImportExportMobile();
        },
        /* ─── §4.6 Profile Management ─── */
        loadProfiles() {
            /* an imported or damaged profile count (0, -1, "x") emptied the list and the
             * selected-profile maths (% 0) threw at every start: keep it in the slider range */
            var _lmPn = parseInt(/** @type {string} parseInt reads a number's text too */ (/** @type {unknown} */ (defaultmapsettings.profileNumber)), 10);
            defaultmapsettings.profileNumber = isFinite(_lmPn) ? Math.min(54, Math.max(10, _lmPn)) : 15;
            if (null !== window.localStorage.getItem('ogarioPlayerProfiles')) {
                profiles =
                    readLocalStorageJSON(
                        'ogarioPlayerProfiles',
                        []
                    );

                if (!Array.isArray(profiles)) {
                    profiles = [];
                }
                /* An imported or corrupted entry that is not an object (null, "x") made
                 * setMenu throw on every load: replace it with a default profile. */
                for (var pi = 0; pi < profiles.length; pi++) {
                    /* a profile without skinURL/nick (e.g. {"nick":"x"}) threw in setSkinPreview */
                    if (profiles[pi] && typeof profiles[pi] === 'object') {
                        if (typeof profiles[pi].nick !== 'string') profiles[pi].nick = 'Profile #' + (pi + 1);
                        if (typeof profiles[pi].clanTag !== 'string') profiles[pi].clanTag = '';
                        if (typeof profiles[pi].skinURL !== 'string') profiles[pi].skinURL = '';
                        /* only a colour the picker writes (#rrggbb) or none ('': the server colour): an imported file's colour went into the menu's HTML */
                        if (typeof profiles[pi].color !== 'string' || !/^(#[0-9a-fA-F]{6})?$/.test(profiles[pi].color)) profiles[pi].color = defaultSettings.mainColor;
                        /* the field of the removed favourite stars goes with this load's save */
                        delete profiles[pi].fav;
                    }
                    if (!profiles[pi] || typeof profiles[pi] !== 'object') {
                        profiles[pi] = {
                            'nick': 'Profile #' + (pi + 1),
                            'clanTag': '',
                            'skinURL': '',
                            'color': defaultSettings.mainColor
                        };
                    }
                }
                this._lmFitProfiles(defaultmapsettings.profileNumber);
            } else {
                //for (var t = 0; t < 15; t++) profiles.push({
                for (var t = 0; t < defaultmapsettings.profileNumber; t++) {
                    profiles.push({
                        'nick': 'Profile #' + (t + 1),
                        'clanTag': '',
                        'skinURL': '',
                        'color': defaultSettings.mainColor
                    });
                }
            }
            this._lmSkinCollectionsToProfiles();
            application.saveSettings(profiles, 'ogarioPlayerProfiles');
            setTimeout(function () {
                application.profiling();

            }, 200)
            this.selectedProfile = /** @type {ProfileId} a profile index, checked below */ (parseInt(
                readLocalStorageJSON(
                    'ogarioSelectedProfile',
                    this.selectedProfile || 0
                ),
                10
            ));

            this.selectedOldProfile = /** @type {ProfileId} a profile index, checked below */ (parseInt(
                readLocalStorageJSON(
                    'ogarioSelectedOldProfile',
                    this.selectedOldProfile || 0
                ),
                10
            ));

            if (
                !isFinite(this.selectedProfile) ||
                this.selectedProfile < 0 ||
                this.selectedProfile >= profiles.length
            ) {
                this.selectedProfile = /** @type {ProfileId} the first profile */ (0);
            }

            if (
                !isFinite(this.selectedOldProfile) ||
                this.selectedOldProfile < 0 ||
                this.selectedOldProfile >= profiles.length
            ) {
                this.selectedOldProfile =
                    this.selectedProfile;
            }
            /* the profiles of P3 on as they were saved (setProfile gives the free slots one) */
            this._lmMbSlotsLoad();
            if (profiles[this.selectedProfile]) {
                ogarcopythelb.nick = profiles[this.selectedProfile].nick;
                //changed
                ogarcopythelb.clanTag = profiles[this.selectedProfile].clanTag;
                //ogarcopythelb.clanTag = profiles[this.selectedProfile].clanTag + "@";
                ogarcopythelb.skinURL = profiles[this.selectedProfile].skinURL;
                ogarcopythelb.color = profiles[this.selectedProfile].color;
            }
        },
        /* Once, at the first load after the update: the skin links of the old Skin collections
         * window become player profiles (lmMergeSkinCollections; the selected profiles are not
         * used for them), then lmSkinCollections goes. An empty or broken value is just removed.
         * When the storage is full nothing is removed and the next load tries again (the links
         * already in a profile are not added twice). */
        _lmSkinCollectionsToProfiles() {
            var ls = window.localStorage, raw = null, col = null;
            try { raw = ls.getItem('lmSkinCollections'); } catch (e) { return; }
            if (raw === null) return;
            try { col = JSON.parse(raw); } catch (e) { col = null; }
            var extra = readLocalStorageJSON('ogarioPlayerProfilesExtra', []);
            if (!Array.isArray(extra)) extra = [];
            /** @type {(number | null)[]} */
            var keep = [readLocalStorageJSON('ogarioSelectedProfile', 0), readLocalStorageJSON('ogarioSelectedOldProfile', 0)].map(function (v) { return parseInt(v, 10); });
            /* nor those of the other Multibox players */
            keep = keep.concat(lmMbSlotsRead(readLocalStorageJSON('lmMbProfileSlots', null), profiles.length) || []);
            var res = lmMergeSkinCollections(col, profiles, extra, keep, defaultSettings.mainColor);
            try {
                if (res.hidden) ls.setItem('ogarioPlayerProfilesExtra', JSON.stringify(extra));
                if (res.added) ls.setItem('ogarioPlayerProfiles', JSON.stringify(profiles));
                ls.removeItem('lmSkinCollections');
            } catch (e) { return; }
            if (!res.added) return;
            setTimeout(function () {
                try {
                    if (window.toastr) toastr.info(lmT(res.hidden ? 'pkg.skcol.movedHidden' : 'pkg.skcol.moved', [res.added, res.hidden]));
                } catch (e) { }
            }, 4000);
        },
        /* The player profile list made as long as the profile count n. Profiles a lower count
         * cuts off are kept in 'ogarioPlayerProfilesExtra' (the ones just cut off first) and come
         * back, in order and with their skins, when the count is raised again; only then are new
         * default profiles added. */
        _lmFitProfiles(n) {
            /** @param {number} i */
            var make = function (i) {
                return { 'nick': 'Profile #' + (i + 1), 'clanTag': '', 'skinURL': '', 'color': defaultSettings.mainColor };
            };
            var extra = readLocalStorageJSON('ogarioPlayerProfilesExtra', []);
            if (!Array.isArray(extra)) extra = [];
            var extraChanged = false;
            while (profiles.length < n && extra.length) {
                var restored = extra.shift();
                extraChanged = true;
                if (!restored || typeof restored !== 'object') restored = make(profiles.length);
                /* a kept entry without nick/skin threw in setSkinPreview, as in loadProfiles */
                if (typeof restored.nick !== 'string') restored.nick = 'Profile #' + (profiles.length + 1);
                if (typeof restored.clanTag !== 'string') restored.clanTag = '';
                if (typeof restored.skinURL !== 'string') restored.skinURL = '';
                if (typeof restored.color !== 'string' || !/^(#[0-9a-fA-F]{6})?$/.test(restored.color)) restored.color = defaultSettings.mainColor;
                delete restored.fav;
                profiles.push(restored);
            }
            while (profiles.length < n) profiles.push(make(profiles.length));
            if (profiles.length > n) {
                extra = profiles.splice(n).concat(extra);
                extraChanged = true;
            }
            if (extraChanged) this.saveSettings(extra, 'ogarioPlayerProfilesExtra');
        },
        /* Profile count slider: the list changes at
         * once (it changed only on the next load). The typed nick/skin are kept first; a selected
         * profile that is cut off gives way to the first one, as at loading, and is selected again
         * when a higher count brings it back in the same session (30 -> 10 -> 30 while dragging);
         * the multibox slots follow. */
        setProfileCount() {
            var n = defaultmapsettings.profileNumber;
            if (!Array.isArray(profiles) || !profiles.length || profiles.length === n) return;
            if (!(n >= 10 && n <= 54) || n !== Math.floor(n)) return;
            if ($('#nick').length) this.saveProfileFields();
            /* MB-01: the profiles the open units play before the cut (the slots are emptied below,
             * before ensureMbSlots sees them): a unit whose profile changes shows the new one now */
            var mbWas = typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbProfilesNow === 'function' ? lmMbProfilesNow([]) : null;
            var old = profiles.length;
            this._lmFitProfiles(n);
            this.saveSettings(profiles, 'ogarioPlayerProfiles');
            var hid = this._lmHiddenSel;
            if (hid && this.selectedProfile === hid.fp && this.selectedOldProfile === hid.fo && hid.p < n) {
                this.selectedProfile = hid.p;
                this.selectedOldProfile = hid.o < n ? hid.o : hid.p;
                this._lmHiddenSel = hid = null;
            }
            var sp = this.selectedProfile, so = this.selectedOldProfile;
            if (!(sp >= 0 && sp < n)) this.selectedProfile = /** @type {ProfileId} the first profile */ (0);
            if (!(so >= 0 && so < n)) this.selectedOldProfile = this.selectedProfile;
            if (this.selectedProfile !== sp || this.selectedOldProfile !== so) {
                /* the first cut keeps the selection to come back to */
                this._lmHiddenSel = hid || { p: sp, o: so, fp: 0, fo: 0 };
                this._lmHiddenSel.fp = this.selectedProfile;
                this._lmHiddenSel.fo = this.selectedOldProfile;
            }
            /* the multibox slots follow: P1 / P2 from the selection again (ensureMbSlots), P3 on
             * keep their profile while it is still in the list */
            this.mbSlots = (Array.isArray(this.mbSlots) ? this.mbSlots : []).map(function (v, i) { return i >= 2 && /** @type {number} null compares as 0: an empty slot stays empty */ (v) >= 0 && /** @type {number} */ (v) < n ? v : null; });
            var list = $('#skins');
            if (list.length) {
                for (var i = n; i < old; i++) $('#profile-' + i).closest('.skin-box').remove();
                for (var j = old; j < n; j++) {
                    list.append('<div class="skin-box"><a href="#profile-' + j + '" id="profile-' + j + '" data-profile="' + j + '"></a></div>');
                    this.setSkinPreview(profiles[j].skinURL, 'profile-' + j);
                }
            }
            /* ensureMbSlots (setProfile) compares with these, not with the slots emptied above */
            this._lmMbWas = mbWas;
            try { this.setProfile(); } finally { this._lmMbWas = null; }
            if (defaultmapsettings.multiBoxShadow) this.setProfileboxShadow();
            this.profiling();
        },
        marqueeSkins(t) {
            const scrollingText = document.createElement('div');
            scrollingText.className = 'scrolling-text'; // Add a class to prevent duplication
            scrollingText.style.position = 'absolute';
            scrollingText.style.top = '50%'; // Center vertically
            scrollingText.style.width = '100%';
            scrollingText.style.textAlign = 'center';
            scrollingText.style.fontSize = '8px';
            scrollingText.style.whiteSpace = 'nowrap';
            scrollingText.style.overflow = 'hidden';
            scrollingText.style.color = 'white'; // White font color
            scrollingText.style.textShadow = '-1px 0 black, 0 1px black, 1px 0 black, 0 -1px black'; // Black outline

            // Create a marquee element for scrolling from right to left
            var marquee = document.createElement('marquee');
            marquee.direction = 'left';
            marquee.innerText = lmT('game1.skin.videoMarquee');
            scrollingText.appendChild(marquee);

            // Append the scrolling text to the anchor element
            $("#" + t).append(scrollingText);
        },
        changeSkinPreview(e, t) {
            //console.log(e,t);
            if (!t || !e) {
                return;
            }
            if ("skin-preview" === t) { //or if ("skin-preview" === e)
                //console.log(e,e.src);

                if (e.src.includes(".mp4") || e.src.includes(".webm") || e.src.includes(".ogg")) { //console.log("stage 3a videos");

                    $("#skin-preview").children().remove();
                    $("#skin-preview").removeClass("default");
                    /* Build with attributes, not string HTML: the skin URL may contain quotes. */
                    var _lmVidSrc = String(e.src);
                    $("#skin-preview").append($('<a href="#" id="skin-popover" data-toggle="popover" title="" data-html="true"></a>').attr('data-content', $('<div>').append($('<video width="350"></video>').attr('src', _lmVidSrc)).html()));
                    $("#skin-popover").append($('<video id="videoskinpreview" width="350" controls></video>').attr('src', _lmVidSrc));
                    //						$("#skin-popover").popover();
                    //$("#skin-preview").append('<a href="#" id="skin-popover" data-toggle="popover" title="" data-html="true" data-content="<video src=\'' + t.src + "' width='500'>\"></a>");
                } else {
                    //console.log("default settings for images on changeSkinPreview")
                    $("#skin-preview").removeClass("default");
                    $("#skin-preview").append($('<a href="#" id="skin-popover" data-toggle="popover" title="" data-html="true"></a>').attr('data-content', $('<div>').append($('<img width="500">').attr('src', String(e.src))).html()));
                }
                //e.style.width = $("#skin-popover").width();
                //e.style.height = $("#skin-popover").height();
                $("#skin-popover").append($(e).fadeIn(1000));
                $("#skin-popover").popover();
            } else {
                if (e.src.includes(".mp4") || e.src.includes(".webm") || e.src.includes(".ogg")) { //console.log("stage 3b videos");
                    /*if ((e.src).startsWith('https://i.imgur.com/') && (e.src).endsWith('.mp4')){
                        e.style.width = "180px" 
                        e.style.height = "180px";
                    }*/
                    /*if (/^https://i.imgur.com/.*.mp4$/i.test(e.src)) {
                        console.log('contains imgur');
                        e.src = e.src.replace('.mp4', '.gif');
                    }*/
                    //e.style.width=$("#skin-preview").width();
                    //e.style.height=$("#skin-preview").height();				
                    $("#" + t).removeClass("default");
                    $("#" + t).append($(e).fadeIn(1000));

                } else {
                    $("#" + t).removeClass("default");
                    $("#" + t).append($(e).fadeIn(1000));
                }
            }
        },
        setSkinPreview(t, e) {
            /* Loads finish asynchronously: only the latest request per container may append,
             * or a slow earlier load showed the wrong (or a duplicate) skin. */
            var previewReqs = this._lmSkinPreviewReq || (this._lmSkinPreviewReq = {});
            var req = previewReqs[e] = (previewReqs[e] || 0) + 1;
            /* clear the "could not load" mark from a previous attempt (only the one we set) */
            var _lmPv = $('#' + e);
            if (_lmPv.attr('data-lm-skin-err')) {
                _lmPv.removeClass('lm-skin-error').removeAttr('title').removeAttr('data-lm-skin-err');
            }
            if (t.includes && (t.includes(".mp4") || t.includes(".webm") || t.includes(".ogg"))) {
                //if (t.includes(".mp4") || t.includes(".webm") || t.includes(".ogg")) {
                //console.log("stage 1 videos");

                if ($('#' + e).empty().addClass('default'), t && 0 !== t.length) {
                    //console.log("stage 1 images/videos: " + t);
                    var app = this;
                    var o = new Video();
                    o.crossOrigin = 'anonymous';
                    o.referrerPolicy = 'no-referrer';
                    o.referrer = 'no-referrer';
                    o.src = t;
                    //o.style.width = "100%";
                    //o.style.height = "100%";
                    //this.marqueeSkins(e);
                    // o = new Image();

                    //o.style.borderRadius = "25px";
                    setTimeout(function () {
                        if (previewReqs[e] !== req) return;
                        //newo.onload = function() {
                        app.changeSkinPreview(o, e);
                        checkVideos3(o);
                        //};
                    }, 500);

                }
            } else {
                var checktypeImgVid = new Image();

                //console.log("stage 1 images");

                if ($('#' + e).empty().addClass('default'), t && 0 !== t.length) {
                    //console.log("stage 1 images/videos: " + t);
                    var app = this,
                        o = /** @type {Video} an <img> with the fields of new Video() */ (checktypeImgVid);
                    o.crossOrigin = 'anonymous';
                    o.referrerPolicy = 'no-referrer';
                    o.referrer = 'no-referrer';
                    o.src = t;
                    // o = new Image();

                    o.onload = function () {
                        if (previewReqs[e] !== req) return;
                        app.changeSkinPreview(o, e);
                    };
                    /* a dead link or a host that blocks cross-origin use failed silently */
                    o.onerror = function () {
                        if (previewReqs[e] !== req) return;
                        if (!document.getElementById('lm-skin-err-css')) {
                            var _lmCss = document.createElement('style');
                            _lmCss.id = 'lm-skin-err-css';
                            _lmCss.textContent = '.lm-skin-error{box-shadow:0 0 0 3px #e74c3c inset !important;}';
                            document.head.appendChild(_lmCss);
                        }
                        $('#' + e).addClass('lm-skin-error').attr('data-lm-skin-err', '1')
                            .attr('title', lmT('game1.skin.loadFailed'));
                    };
                }
            }
        },
        setProfile() {
            var t = (profiles.length + this.selectedProfile - 1) % profiles.length,
                e = (this.selectedProfile + 1) % profiles.length;

            this.setSkinPreview(profiles[t].skinURL, 'prev-profile');
            if (profiles[this.selectedProfile]) {
                this.setSkinPreview(profiles[this.selectedProfile].skinURL, 'skin-preview');
            }
            this.setSkinPreview(profiles[e].skinURL, 'next-profile');

            this.saveSettings(this.selectedProfile, 'ogarioSelectedProfile');
            this.saveSettings(this.selectedOldProfile, 'ogarioSelectedOldProfile');
            if (profiles[this.selectedProfile]) {
                $('#nick').val(profiles[this.selectedProfile].nick);
                $('#clantag').val(profiles[this.selectedProfile].clanTag);
                $('#skin').val(profiles[this.selectedProfile].skinURL);
                $('#color').val(profiles[this.selectedProfile].color);
                $('.skin').colorpicker('setValue', profiles[this.selectedProfile].color);
            }

            $('#skins a').removeClass('selected');
            $('#skins a[data-profile=\'' + this.selectedProfile + '\']').addClass('selected');
            /* the multibox slots follow the selected profiles, and are kept for the next load */
            this.ensureMbSlots();
            try { this.saveSettings(lmMbSlotsPack(this.mbSlots), 'lmMbProfileSlots'); } catch (e) { }
        },
        /* the saved profiles of the Multibox players (lmMbSlotsRead) into mbSlots, after the saved
         * pair is read. P1 / P2 are the pair: a pair an older version changed since wins, and a
         * later player that had one of its profiles gets another one (ensureMbSlots). adopt (an
         * import that brought them): P1 / P2 of the import become the pair. Nothing saved yet: the
         * pair alone (an older version's save), P3 on get theirs from ensureMbSlots. Opens nothing. */
        _lmMbSlotsLoad(adopt) {
            var n = Array.isArray(profiles) ? profiles.length : 0;
            var st = lmMbSlotsRead(readLocalStorageJSON('lmMbProfileSlots', null), n), i;
            if (!st) {
                this.mbSlots = [];
                return false;
            }
            if (adopt && st[0] != null) {
                this.selectedProfile = st[0];
                this.selectedOldProfile = st[1] != null ? st[1] : st[0];
                this.saveSettings(this.selectedProfile, 'ogarioSelectedProfile');
                this.saveSettings(this.selectedOldProfile, 'ogarioSelectedOldProfile');
            } else if (st[0] !== this.selectedProfile || (st[1] != null ? st[1] : st[0]) !== this.selectedOldProfile) {
                st[0] = this.selectedProfile;
                st[1] = this.selectedOldProfile !== this.selectedProfile ? this.selectedOldProfile : null;
                for (i = 2; i < st.length; i++) if (st[i] === st[0] || st[i] === st[1]) st[i] = null;
            }
            this.mbSlots = st;
            return true;
        },
        /* ─── mbSlots: player slot → profile index (index slot - 1: P1 0, P2 1 ... P6 5) ─── */
        ensureMbSlots() {
            /* P1 and P2 are the two selected profiles (the saved pair); P3 on keep the profile they
             * were given (saved, lmMbProfileSlots, an explicit choice) while it still exists. Owner
             * (MB-UI): a fresh setup has P1 and P2 only; P3..P6 stay unassigned until the user gives
             * them one (the right-click menu, Add Player's choice: application._lmMbAsk) or a player
             * is opened in them. Settings "Maximum Multibox players" (lmMbCapacity) is a limit for
             * Add Player and gives no slot a profile: a higher one assigns nothing, a lower one takes
             * nothing away. P2 without a usable profile and a slot open now (its player plays, or
             * addBox holds it for one) without one get the first profile no slot has. Only a slot
             * without a profile changes: no other player's moves. No profile left: the slot stays
             * without one (lmMbProfileIdx -1, the default look), it never shares another slot's
             * (MB-R10). */
            var max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
            var n = typeof profiles !== 'undefined' && profiles ? profiles.length : 0;
            var prev = Array.isArray(this.mbSlots) ? this.mbSlots : [], /** @type {(number | null)[]} */ out = [this.selectedProfile], i, p, last;
            /** @param {unknown} k */
            var ok = function (k) { return typeof k === 'number' && k >= 0 && k < n && k === Math.floor(k); };
            var reg = typeof lmMbPlayers !== 'undefined' && lmMbPlayers ? lmMbPlayers : null;
            /* open: a unit in the slot, or one being made for it (addBox holds the slot first) */
            /** @param {number} sl */
            var open = function (sl) { return !!reg && !!((reg.get && reg.get(sl)) || (reg.reserved && reg.reserved[sl])); };
            /* MB-01: the profile each open unit plays before this allocation (its look follows a
             * change); setProfileCount's, taken before it emptied the cut slots (_lmMbWas) */
            var was = this._lmMbWas || (reg && typeof lmMbProfilesNow === 'function' ? lmMbProfilesNow([]) : null);
            for (i = max; i > 2 && !open(i); i--);
            var top = i;
            // slot 0 has selectedProfile; a new P1: P2 is the second selected profile again
            var p2 = prev.length && prev[0] === this.selectedProfile && ok(prev[1]) ? prev[1] : this.selectedOldProfile;
            out.push(ok(p2) && p2 !== this.selectedProfile ? p2 : null);
            // P3 on: what they had (open or not), deduplicated against earlier slots
            var len = Math.min(max, Math.max(top, prev.length));
            for (i = 2; i < len; i++) out.push(ok(prev[i]) && out.indexOf(prev[i]) === -1 ? prev[i] : null);
            // P2, or a slot open now, without a profile: the first one no slot has
            for (i = 1; i < top; i++) {
                if (out[i] != null || (i >= 2 && !open(i + 1))) continue;
                for (p = 0; p < n && out.indexOf(p) !== -1; p++);
                if (p < n) out[i] = p;
            }
            for (last = out.length; last > 1 && out[last - 1] == null; last--);
            this.mbSlots = /** @type {(ProfileId | null)[]} profile indexes (ok(), p < n) */ (out.slice(0, last));
            /* Keep selectedOldProfile aligned with mbSlots[1] when ensureMbSlots fills it
             * so reload (_lmMbSlotsLoad) and setProfileboxShadow never diverge on fresh state. */
            if (this.mbSlots.length > 1 && this.mbSlots[1] != null && this.mbSlots[1] !== this.selectedOldProfile) {
                this.selectedOldProfile = this.mbSlots[1];
                if (typeof this.saveSettings === 'function') {
                    try { this.saveSettings(this.selectedOldProfile, 'ogarioSelectedOldProfile'); } catch (e) { }
                }
            }
            /* MB-01: a unit in play given another profile here (a free one for a slot that lost its
             * own: a load, an import, the profile count) shows it now, through its own refresh
             * (Spect._lmRefreshProfileSkin, as assignMbSlot): it kept the old skin until it died */
            if (was && typeof lmMbProfileLooksAgain === 'function') lmMbProfileLooksAgain(was);
            if (typeof document !== 'undefined' && typeof this.updateProfileSlotTags === 'function') {
                this.updateProfileSlotTags();
            }
        },
        syncFromMbSlots() {
            if (this.mbSlots && this.mbSlots.length > 0) {
                this.selectedProfile = /** @type {ProfileId} P1's slot always has a profile (ensureMbSlots) */ (this.mbSlots[0]);
                this.selectedOldProfile = (this.mbSlots.length > 1 && this.mbSlots[1] != null) ? this.mbSlots[1] : /** @type {ProfileId} */ (this.mbSlots[0]);
            }
        },
        eraseProfileboxShadow() {
            for (var i = 0; i < profiles.length; i++) {
                $("#profile-" + i).css('box-shadow', '');
            }
        },
        /* Owner (MB-UI): the state of player slot sl in the session now: 2 controlled
         * (lmMbPlayers.activeSlot; P1 when no unit has the focus), 1 plays, 0 does not. P1 always
         * plays; P2..P6 while a unit of ours holds the slot (lmMbPlayers.get, lmMbUnitValid): a
         * dead, respawning or reconnecting one still plays (its state is the roster's dot), a
         * removed one not. Settings "Maximum Multibox players" plays no part. The one test of the
         * profile badges, the glow and the right-click P1..P6 choices: it reads the registry and
         * keeps no list of its own. */
        _lmMbSlotState(sl) {
            var reg = typeof lmMbPlayers !== 'undefined' && lmMbPlayers ? lmMbPlayers : null;
            var u = sl !== 1 && reg ? reg.get(sl) : null;
            if (sl !== 1 && !(u && typeof lmMbUnitValid === 'function' && lmMbUnitValid(u))) return 0;
            return (reg ? +reg.activeSlot || 1 : 1) === sl ? 2 : 1;
        },
        /* "Players glow": the profile of each Multibox player that plays now (_lmMbSlotState) glows
         * in the profile list. P1 and P2 in their profile's colour, as always; P3 on in their slot's
         * colour, the one of their ring and roster chip (lmMbSlotColor). A slot that does
         * not play (not opened, removed) does not glow, whatever the maximum. A profile two players
         * have glows for the first of them. */
        setProfileboxShadow() {
            var i, slot, idx, /** @type {Record<number, boolean>} */ done = {}, col;
            for (i = 0; i < profiles.length; i++) {
                $("#profile-" + i).css('box-shadow', '');
            }
            var s = Array.isArray(this.mbSlots) ? this.mbSlots : [];
            for (slot = 1; slot <= Math.max(2, s.length); slot++) {
                idx = slot === 1 ? this.selectedProfile : slot === 2 ? this.selectedOldProfile : s[slot - 1];
                if (idx == null || done[idx] || !profiles[idx] || !this._lmMbSlotState(slot)) continue;
                done[idx] = true;
                col = slot <= 2 ? profiles[idx].color : (typeof lmMbSlotColor === 'function' && lmMbSlotColor(slot)) || profiles[idx].color;
                $("#profile-" + idx).css('box-shadow', slot <= 2 ? '0px 0px 20px' + col : '0px 0px 20px ' + col);
            }
        },
        /* The corner badges P1..P6 of the profile circles (#skins): one on the circle of each slot
         * that has a profile (lmMbProfileIdx, -1 none: an unassigned slot has no badge on any
         * circle), in its slot's colour (lmMbSlotColor, as the roster, the ring and the
         * minimap), in the slot's state (_lmMbSlotState): controlled lm-mb-slot-ctl (a stronger
         * outline), plays (as it is), does not play lm-mb-slot-off (dimmed, dashed). Owner (MB-UI):
         * the separate P1..P6 panel above the circles (GP-13) is gone; the circles and their
         * right-click P1..P6 menu are where a slot is given a profile. */
        updateProfileSlotTags() {
            if (typeof document === 'undefined' || typeof $ !== 'function' || typeof profiles === 'undefined' || !profiles) return;
            var list = $('#skins');
            if (!list || !list.length) return;
            if (!document.getElementById('lm-mb-slot-tag-css')) {
                var css = document.createElement('style');
                css.id = 'lm-mb-slot-tag-css';
                css.textContent = '.lm-mb-slot-tag{position:absolute;top:3px;right:3px;z-index:3;pointer-events:none;padding:1px 4px;border-radius:4px;background:rgba(12,16,24,.84);border:1px solid currentColor;font-family:Ubuntu,Arial,sans-serif;font-size:10px;font-weight:700;line-height:1.15;letter-spacing:.2px;user-select:none}' +
                    '.lm-mb-slot-menu{position:fixed;z-index:1200;display:flex;gap:4px;padding:4px 5px;border-radius:6px;background:rgba(16,20,28,.96);border:1px solid rgba(255,255,255,.18);box-shadow:0 4px 12px rgba(0,0,0,.45)}' +
                    '.lm-mb-slot-btn{appearance:none;background:transparent;border:1px solid rgba(255,255,255,.22);border-radius:4px;padding:2px 6px;font-family:Ubuntu,Arial,sans-serif;font-size:11px;font-weight:700;line-height:1.2;cursor:pointer}' +
                    '.lm-mb-slot-btn:hover,.lm-mb-slot-btn.active{background:rgba(255,255,255,.14);border-color:currentColor}' +
                    /* the three states of a slot (_lmMbSlotState), badges and menu buttons alike */
                    '.lm-mb-slot-off{opacity:.55;border-style:dashed}.lm-mb-slot-ctl{border:2px solid currentColor;box-shadow:0 0 5px currentColor}' +
                    '.lm-mb-slot-tag.lm-mb-slot-ctl{padding:0 3px}.lm-mb-slot-btn.lm-mb-slot-ctl{padding:1px 5px}';
                (document.head || document.documentElement).appendChild(css);
            }
            list.find('.lm-mb-slot-tag').remove();
            var max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
            var s = Array.isArray(this.mbSlots) ? this.mbSlots : [], app = this;
            var slotCol = typeof lmMbSlotColor === 'function' ? lmMbSlotColor : null;
            /** @type {Record<string, number[]>} */
            var byProf = {}, slot, idx;
            /* each slot's profile is the one its player plays (lmMbProfileIdx, -1 none): P2 without
             * a profile of its own is not tagged on P1's through the old selectedOldProfile */
            for (slot = 1; slot <= max; slot++) {
                idx = typeof lmMbProfileIdx === 'function' ? lmMbProfileIdx(slot === 1 ? null : /** @type {LmMbUnit} a stand-in: only its slotId is read (lmMbSlotOf) */ ({ slotId: slot })) :
                    slot === 1 ? this.selectedProfile : slot === 2 ? (s[1] != null ? s[1] : this.selectedOldProfile) : s[slot - 1];
                if (idx == null || idx < 0 || !profiles[idx]) continue;
                if (!byProf[idx]) byProf[idx] = [];
                byProf[idx].push(slot);
            }
            Object.keys(byProf).forEach(function (k) {
                var slots = byProf[k], primary = slots[0], st = 0, i;
                for (i = 0; i < slots.length; i++) st = Math.max(st, app._lmMbSlotState(slots[i]));
                var col = (slotCol && slotCol(primary)) || '#fff';
                var label = slots.map(function (n) { return 'P' + n; }).join('/');
                var $a = $('#profile-' + k);
                if (!$a.length) return;
                var $box = $a.closest('.skin-box');
                if (!$box.length) return;
                var $t = $('<span class="lm-mb-slot-tag"></span>').css('color', col).text(label);
                if (!st) $t.addClass('lm-mb-slot-off');
                else if (st === 2) $t.addClass('lm-mb-slot-ctl');
                $t.appendTo($box);
            });
        },
        /* Assigns a profile directly to Multibox slot (P1..P6) without cascading other slots;
         * swaps cleanly if another slot already holds that profile. */
        assignMbSlot(slot, value) {
            var idx = parseInt(/** @type {string} parseInt reads a number's text too */ (value), 10);
            var max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
            slot = parseInt(/** @type {string} parseInt reads a number's text too */ (slot), 10);
            if (!(slot >= 1 && slot <= max) || typeof profiles === 'undefined' || !profiles || !(idx >= 0 && idx < profiles.length)) return false;
            this.ensureMbSlots();
            /** @type {(number | null)[]} */
            var s = Array.isArray(this.mbSlots) ? this.mbSlots.slice() : [this.selectedProfile];
            while (s.length < slot) s.push(null);
            if (s[slot - 1] === idx) return true;
            var prev = s[slot - 1];
            var holder = s.indexOf(idx);
            /* GP-13: P1's profile given to a slot without one (the slot controls, the right-click
             * menu): P1 takes the first profile no slot has (ensureMbSlots' rule for a slot without
             * one) instead of none (selectedProfile null); no profile free: refused */
            if (holder === 0 && !(prev != null && prev >= 0 && prev < profiles.length)) {
                for (prev = 0; prev < profiles.length && s.indexOf(prev) !== -1; prev++);
                if (prev >= profiles.length) return false;
            }
            this._lmHiddenSel = null;
            if ((slot === 1 || holder === 0) && typeof this.setPlayerSettings === 'function') {
                this.setPlayerSettings();
            }
            if (holder !== -1 && holder !== slot - 1) {
                s[holder] = (prev != null && prev >= 0 && prev < profiles.length) ? prev : null;
            }
            s[slot - 1] = idx;
            this.mbSlots = /** @type {(ProfileId | null)[]} profile indexes (checked above) */ (s);
            this.syncFromMbSlots();
            this.setProfile();
            /* MB-R06: re-apply the profile skin to the unit's existing cells
             * so a mid-game profile change shows immediately. Refresh BOTH
             * the target slot and any swapped slot (the holder). */
            if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers) {
                /** @param {number} sl */
                var _refreshSlot = function (sl) {
                    if (sl === 1) {
                        application._lmRefreshP1ProfileSkin();
                    } else {
                        var _unit = (sl >= 2 && lmMbPlayers.slots[sl]) || null;
                        if (_unit && typeof _unit._lmRefreshProfileSkin === 'function') {
                            _unit._lmRefreshProfileSkin();
                        }
                    }
                };
                _refreshSlot(slot);
                if (holder !== -1 && holder !== slot - 1) {
                    _refreshSlot(holder + 1);
                }
            }
            if (defaultmapsettings.multiBoxShadow) this.setProfileboxShadow();
            else this.eraseProfileboxShadow();
            return true;
        },
        /* P1's live cells take its slot profile's skin again (assignMbSlot, and lmMbProfileLooksAgain
         * after the allocator moved P1's profile). P1's cells live in LM.playerCells (window.legendmod
         * is not a Spect), so this mirrors Spect._lmRefreshProfileSkin. */
        _lmRefreshP1ProfileSkin() {
            var _lm = window.legendmod;
            var _p1cells = _lm && _lm.playerCells;
            if (!_p1cells || !_p1cells.length) return;
            var _prof = typeof profiles !== 'undefined' && profiles
                ? profiles[typeof lmMbProfileIdx === 'function' ? lmMbProfileIdx(_lm) : (application.selectedProfile || 0)]
                : null;
            var _url = _prof && _prof.skinURL ? _prof.skinURL : '';
            /* MB-R02: no skin now: the custom skin P1 spawned with goes from its nick, as onPlayerSpawn
             * does for a profile without one. It stayed there, and after a swap it is the skin of the
             * player that took P1's profile (often the same nick): P1's cells, which look their skin
             * up by nick, showed it until they died. The owned vanilla skin stays (clearOwnCustomSkin). */
            if (!_url && typeof ogarcopythelb !== 'undefined' && ogarcopythelb && ogarcopythelb.skinURL && typeof this.clearOwnCustomSkin === 'function') {
                this.clearOwnCustomSkin(ogarcopythelb.nick, typeof ogario !== 'undefined' && ogario ? ogario.playerColor : null);
            }
            for (var ci = 0; ci < _p1cells.length; ci++) {
                var _c = _p1cells[ci];
                if (!_c || _c.removed) continue;
                /* MB-R06: a profile without a skin keeps P1's normal skin lookup (account /
                 * nick skin): only an earlier profile skin set here is undone; skin ''
                 * under _lmProfileSkin hid every skin until the next death */
                if (!_url) {
                    if (_c._lmProfileSkin) { _c.skin = _c._lmSrvSkin !== undefined ? _c._lmSrvSkin : null; _c._lmProfileSkin = false; }
                    continue;
                }
                if (!_c._lmProfileSkin) _c._lmSrvSkin = _c.skin;
                _c.skin = _url;
                _c._lmProfileSkin = true;
                if (typeof lmPreloadUnitSkin === 'function') lmPreloadUnitSkin(_url);
            }
        },
        /* MB-R08: the slot a profile click and the prev / next profile keys change: the player you
         * control (lmMbPlayers.activeSlot) while it is open, else P1, whatever the number of
         * players (with two players controlling P2 a click changed P1, with three P2). */
        _lmMbNavSlot() {
            var reg = typeof lmMbPlayers !== 'undefined' && lmMbPlayers ? lmMbPlayers : null;
            var sl = reg ? +reg.activeSlot || 1 : 1;
            return sl > 1 && /** @type {LmMbPlayers} sl > 1 only with reg */ (reg).get && /** @type {LmMbPlayers} */ (reg).get(sl) ? sl : 1;
        },
        prevProfile() {
            var slot = this._lmMbNavSlot(), n = profiles.length;
            var cur = slot > 1 && this.mbSlots ? this.mbSlots[slot - 1] : this.selectedProfile;
            /* a player without a profile of its own (none was free) starts from the end */
            this.assignMbSlot(slot, cur != null && cur >= 0 ? (n + cur - 1) % n : n - 1);
        },
        nextProfile() {
            var slot = this._lmMbNavSlot(), n = profiles.length;
            var cur = slot > 1 && this.mbSlots ? this.mbSlots[slot - 1] : this.selectedProfile;
            this.assignMbSlot(slot, cur != null && cur >= 0 ? (cur + 1) % n : 0);
        },
        /* A profile clicked in the list: the same rule as the keys (assignMbSlot): the controlled
         * player gets it, a slot that had it takes that player's profile; no other slot changes */
        selectProfile(value) {
            var idx = parseInt(/** @type {string} parseInt reads a number's text too */ (value), 10);
            if (typeof profiles === 'undefined' || !profiles || !(idx >= 0 && idx < profiles.length)) return;
            /* Add Player waits for a slot's profile (_lmMbAsk): the click gives it this one */
            if (this._lmMbAskSlot && this._lmMbAskPick(idx)) return;
            this.assignMbSlot(this._lmMbNavSlot(), idx);
        },
        /* Owner (MB-UI): Add Player (the roster's +: application.mbAddPlayer, _lmMbStart) for a slot
         * that has no profile of its own (application._lmMbAskFirst): the user chooses it first, in
         * the profile list. The menu opens on the profile circles with a notice naming the slot;
         * the next profile clicked there (selectProfile), or that slot chosen in a circle's
         * right-click P1..P6 menu, is given to it (_lmMbAskPick) and the player opens with it.
         * Nothing opens before. No profile free (every one has a slot): the notice offers a new
         * profile (the profile count one higher, setProfileCount) or the default look (opened
         * without a profile, lmMbProfileIdx -1). The wait ends with the notice (closed or timed
         * out) or once the slot is taken otherwise. slot: the lowest free slot (2..6). */
        _lmMbAsk(slot) {
            var app = this, s = Array.isArray(this.mbSlots) ? this.mbSlots : [], n = profiles.length, k, msg;
            for (k = 0; k < n && (s.indexOf(/** @type {ProfileId} */ (k)) !== -1 || k === this.selectedProfile); k++);
            this._lmMbAskSlot = slot;
            this._lmMbAskMenu = !!(typeof ogario !== 'undefined' && ogario && ogario.play);
            if (typeof this.showMenu === 'function') this.showMenu();
            if (typeof toastr === 'undefined' || !toastr || typeof toastr.info !== 'function') return;
            if (this._lmMbAskToast && typeof toastr.clear === 'function') toastr.clear(this._lmMbAskToast);
            msg = _lmG1tag('game2.tag.multibox', k < n ? 'game1.hud.mbAskPick' : 'game1.hud.mbAskNone', [slot]);
            if (k >= n) {
                msg += '<br>' + (n < 54 ? '<button type="button" class="btn btn-xs lm-mb-ask-new" style="margin:4px 4px 0 0;padding:0 6px;color:inherit;background:rgba(255,255,255,.2);border:1px solid rgba(255,255,255,.4);">' +
                    _lmTH('game1.hud.mbAskNew', 'New profile') + '</button>' : '') +
                    '<button type="button" class="btn btn-xs lm-mb-ask-plain" style="margin:4px 0 0;padding:0 6px;color:inherit;background:rgba(255,255,255,.2);border:1px solid rgba(255,255,255,.4);">' +
                    _lmTH('game1.hud.mbAskPlain', 'Default look') + '</button>';
                $(document).off('click.lmMbAsk').on('click.lmMbAsk', '.lm-mb-ask-new, .lm-mb-ask-plain', /** @this {HTMLElement} */ function () {
                    var sl = app._lmMbAskSlot, m = profiles.length;
                    if (!sl) return;
                    if (/lm-mb-ask-plain/.test(this.className)) {
                        /* the default look chosen for this slot: Add Player opens it without a profile */
                        app._lmMbPlain = sl;
                        app._lmMbAskEnd(true);
                        return;
                    }
                    if (m >= 54) return;
                    defaultmapsettings.profileNumber = m + 1;
                    app.saveSettings(defaultmapsettings, 'ogarioSettings');
                    $('#profileNumber-slider').val(m + 1);
                    $('#profileNumber-value').text(m + 1);
                    app._lmSliderKnob('profileNumber');
                    app.setProfileCount();
                    if (profiles.length > m) app._lmMbAskPick(m);
                });
            }
            /** @type {{ length: number } | null} */
            var note = null;
            /* the wait ends with its own notice (closed, timed out); a later question's stays */
            note = this._lmMbAskToast = toastr.info(msg, '', {
                timeOut: 30000, extendedTimeOut: 10000, closeButton: true, tapToDismiss: false,
                onHidden: function () {
                    if (app._lmMbAskToast !== note) return;
                    app._lmMbAskSlot = 0;
                    app._lmMbAskToast = null;
                }
            });
        },
        /* the profile idx chosen for the slot Add Player waits for (_lmMbAsk): given to it
         * (assignMbSlot) and the player opened. Never another playing player's profile: refused
         * with a notice, the wait goes on. A profile kept for a slot that does not play moves (that
         * slot is unassigned then, the right-click menu's rule). false: nothing waits (the slot was
         * taken otherwise meanwhile), the click is an ordinary one. */
        _lmMbAskPick(idx) {
            var slot = this._lmMbAskSlot, s = Array.isArray(this.mbSlots) ? this.mbSlots : [], k;
            if (!slot || typeof lmMbPlayers === 'undefined' || !lmMbPlayers || lmMbPlayers.get(slot) || (lmMbPlayers.reserved && lmMbPlayers.reserved[slot])) {
                this._lmMbAskSlot = 0;
                return false;
            }
            for (k = 1; k <= Math.max(1, s.length); k++) {
                if (k === slot || (k === 1 ? this.selectedProfile : s[k - 1]) !== idx || !this._lmMbSlotState(k)) continue;
                if (typeof toastr !== 'undefined' && toastr && typeof toastr.warning === 'function') {
                    toastr.warning(_lmG1tag('game2.tag.multibox', 'game1.hud.mbAskTaken', [k, slot]));
                }
                return true;
            }
            if (!this.assignMbSlot(slot, idx)) return true;
            this._lmMbAskEnd(true);
            return true;
        },
        /* the wait of _lmMbAsk ends; open: Add Player opens the slot now (its profile chosen) and the
         * menu that the question opened during play closes again */
        _lmMbAskEnd(open) {
            var menu = this._lmMbAskMenu;
            this._lmMbAskSlot = 0;
            this._lmMbAskMenu = false;
            if (this._lmMbAskToast && typeof toastr !== 'undefined' && toastr && typeof toastr.clear === 'function') toastr.clear(this._lmMbAskToast);
            this._lmMbAskToast = null;
            if (!open) return;
            this.mbAddPlayer();
            if (menu && typeof this.hideMenu === 'function') this.hideMenu();
        },
        /* ─── §4.7 UI Builder ─── */
        addOption(id, name, text, checked) {
            $(id).append('<label><input type=\"checkbox\" id=\"' + name + '\" class=\"js-switch\"> ' + text + '</label>');
            $('#' + name).prop('checked', checked);
        },
        /* A label, or its English text when the language has none (Polish showed "undefined"). */
        _lmMenuText(key) {
            return textLanguage[key] || (typeof displayText !== 'undefined' && displayText.en && displayText.en[key]) || key;
        },
        /* head: optional text key for the heading. The box keeps 'section' as its class, which
         * the probes and the modules use to find it. */
        addOptions(options, section, head) {
            if (options) {
                $('#og-options').append('<div class=\"options-box ' + section + '\"><h5 class=\"menu-main-color\" data-lm-key=\"' + (head || section) + '\">' + this._lmMenuText(head || section) + '</h5></div>');
                for (var i = 0; i < options.length; i++) {
                    var option = options[i];
                    if (defaultmapsettings.hasOwnProperty(option)) {
                        $('.' + section).append('<label data-lm-key=\"' + option + '\">' + this._lmMenuText(option) + ' <input type=\"checkbox\" class=\"js-switch\" id=\"' + option + '\"></label>');
                        $('#' + option).prop('checked', /** @type {LmSettingsByName} */ (defaultmapsettings)[option]);
                    }
                }
            }
        },
        /* One more switch in an options box made by addOptions (same markup). */
        addOptionTo(section, option) {
            if (!defaultmapsettings.hasOwnProperty(option)) return;
            $(section).append('<label data-lm-key=\"' + option + '\">' + this._lmMenuText(option) + ' <input type=\"checkbox\" class=\"js-switch\" id=\"' + option + '\"></label>');
            $('#' + option).prop('checked', /** @type {LmSettingsByName} */ (defaultmapsettings)[option]);
        },
        /* The gamepad in the Hotkeys window, above the keys: every input
         * binding is there and none is in Settings (owner's rule). Mouse buttons are bound in the
         * key fields themselves (hotkeysSetup.mouseKeys), gamepad buttons too ('PAD A', pressed on
         * the pad; LMexpress/engine/gamepad.js); gamepad support is always on. */
        buildHotkeysControls() {
            var cfg = $('#hotkeys-cfg');
            if (!cfg.length || document.getElementById('lm-hk-controls')) return;
            /* the first child is a heading, so the old row-index selectors of
             * LMexpress/utils/LanguagePackHandler.js (#hotkeys-cfg>div>div:nth-child(1)) still meet the key rows only */
            var box = $('<div id="lm-hk-controls"></div>');
            /** @param {string} key @param {string} sec */
            var head = function (key, sec) {
                return $('<h5 class="lm-hk-head menu-main-color"></h5>').attr({ 'data-i18n': key, 'data-lm-sec': sec }).text(lmT(key));
            };
            box.append(head('modules.gamepadui.title', 'lmHkGamepad'));
            /* Gamepad window: sensitivity, dead zone, triggers, vibration and a live test (the
             * buttons are bound in the key fields below; LMexpress/engine/gamepad.js loads
             * LMexpress/modules/gamepad-ui.js the first time it opens) */
            var gpRow = $('<div class="row lm-hk-ctl lm-hk-btnrow"></div>');
            $('<button type="button" id="lm-gamepad-btn" class="btn btn-sm btn-block btn-primary"></button>')
                .attr('data-i18n', 'settings.gamepadWindow').text(lmT('settings.gamepadWindow'))
                .appendTo(gpRow)
                .on('click', /** @param {Event} e */ function (e) {
                    e.preventDefault();
                    if (window.LMGamepad && typeof window.LMGamepad.openWindow === 'function') window.LMGamepad.openWindow();
                    else if (window.toastr) toastr.info(lmT('game1.set.gamepadLoading'));
                });
            box.append(gpRow);
            cfg.prepend(box);
            box.after(head('pkg.hk.keyboard', 'lmHkKeyboard'));
            if (!document.getElementById('lm-hk-controls-style')) {
                var st = document.createElement('style');
                st.id = 'lm-hk-controls-style';
                st.textContent = '#hotkeys-cfg .lm-hk-head{display:block;margin:0;padding:14px 2% 6px;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;border-bottom:2px solid currentColor}' +
                    '#hotkeys-cfg #lm-hk-controls{display:block;width:100%}' +
                    '#hotkeys-cfg div.row.lm-hk-btnrow{padding:8px 2%}' +
                    '#hotkeys-cfg .lm-hk-btnrow .btn{white-space:normal}' +
                    /* a key and mouse buttons in one field: smaller text, its title has it all */
                    '#hotkeys-cfg .custom-key-in{text-overflow:ellipsis}' +
                    '#hotkeys-cfg .custom-key-in[data-lm-two]{font-size:10px;padding-left:2px;padding-right:2px}';
                document.head.appendChild(st);
            }
        },
        addInputBox(id, name, holder, callback) {
            $(id).append('<div class=\"input-box\"><span class=\"title-box\">' + textLanguage[name] + '</span><input id=\"' + name + '\" class=\"form-control\" ' + _lmG1a('placeholder', holder) + ' /></div>');
            /* Set the value as a property: imported settings must not be parsed as HTML. */
            $('#' + name).val(defaultmapsettings[name] == null ? '' : String(defaultmapsettings[name]));
            var app = this;
            /* sound URL boxes: every key created a new Audio and fetched the half-typed URL
             * (media errors) and saved all settings; apply when typing pauses or on leaving */
            /** @type {number | null} */
            var _lmT = null;
            /** @param {HTMLInputElement} el */
            var apply = function (el) {
                clearTimeout(_lmT);
                _lmT = null;
                /** @type {LmSettingsByName} */ (defaultmapsettings)[/** @type {string} */ (name)] = el.value;
                app[callback]();
                app.saveSettings(defaultmapsettings, 'ogarioSettings');
            };
            $('#' + name).on('input', /** @this {HTMLInputElement} */ function () {
                var el = this;
                clearTimeout(_lmT);
                _lmT = setTimeout(function () { apply(el); }, 600);
            }).on('change', /** @this {HTMLInputElement} */ function () {
                apply(this);
            });
        },
        /* A setting with a few named values as one dropdown (Mass format, Game stats position). The select has the
         * setting's id, so the Settings search, the presets and the profiles
         * find it as they find a slider, and a change goes through setSettings like a switch.
         * choices: [[value, text key], ...]; label: the text key of its title. */
        addChoiceBox(id, name, label, choices) {
            if (!defaultmapsettings.hasOwnProperty(name) || document.getElementById(name)) return;
            var app = this, num = typeof LM_SETTINGS_DEFAULTS[name] === 'number';
            var box = $('<div class="input-box lm-choice-box"></div>');
            $('<span class="title-box"></span>').attr('data-i18n', label).text(lmT(label)).appendTo(box);
            var sel = $('<select class="form-control"></select>').attr('id', name).appendTo(box);
            choices.forEach(function (c) {
                $('<option></option>').attr({ value: String(c[0]), 'data-i18n': c[1] }).text(lmT(c[1])).appendTo(sel);
            });
            sel.val(String(defaultmapsettings[name]));
            sel.on('change', /** @this {HTMLSelectElement} */ function () {
                app.setSettings(name, num ? Number(this.value) : this.value);
            });
            $(id).append(box);
        },
        /* the old keys follow a choice (lmFoldLegacySettings), and its dropdown shows it */
        _lmChoiceSync(name) {
            lmFoldLegacySettings(defaultmapsettings);
            var sel = /** @type {HTMLSelectElement | null} used only when it is a SELECT */ (document.getElementById(name));
            if (sel && sel.tagName === 'SELECT' && sel.value !== String(defaultmapsettings[name])) sel.value = String(defaultmapsettings[name]);
        },
        addSliderBox(id, name, min, max, step, callback) {
            /* the range and step come from the settings schema, not from the call */
            var _lmRule = Object.prototype.hasOwnProperty.call(LM_SETTINGS_SCHEMA, name) && Array.isArray(LM_SETTINGS_SCHEMA[name].range) ? LM_SETTINGS_SCHEMA[name].range : null;
            if (_lmRule) { min = _lmRule[0]; max = _lmRule[1]; step = _lmRule[2] > 0 ? _lmRule[2] : 'any'; }
            $(id).append('<div class=\"slider-box\"><div class=\"box-label\"><span class=\"value-label\" data-lm-key=\"' + name + '\">' + textLanguage[name] + ': </span><span id=\"' + name + '-value\" class=\"value\"></span></div><input id=\"' + name + '-slider\" type=\"range\" min=\"' + min + '\" max=\"' + max + '\" step=\"' + step + '\"></div>');
            var app = this;
            /* The slider's range is the setting's valid range: a stored or imported value outside
             * it (animation delay -10, gamepad dead zone 4) or between its steps is brought onto
             * it and saved, so the game and the slider show the same value. */
            var _lmMin = Number(min), _lmMax = Number(max), _lmCur = defaultmapsettings[name];
            if (Object.prototype.hasOwnProperty.call(LM_SETTINGS_DEFAULTS, name) && Number.isFinite(_lmMin) && Number.isFinite(_lmMax) && _lmMin <= _lmMax) {
                var _lmFit = lmSettingValue(name, _lmCur);
                if (_lmFit === undefined) _lmFit = LM_SETTINGS_DEFAULTS[name];
                else if (!_lmRule && typeof _lmFit === 'number') _lmFit = Math.min(_lmMax, Math.max(_lmMin, _lmFit));
                if (_lmFit !== _lmCur) {
                    /** @type {LmSettingsByName} */ (defaultmapsettings)[/** @type {string} */ (name)] = _lmFit;
                    if (ogario.hasOwnProperty(name)) ogario[name] = _lmFit;
                    try { app.saveSettings(defaultmapsettings, 'ogarioSettings'); } catch (eFit) { }
                }
            }
            /* Values set as text/property: imported settings must not be parsed as HTML. */
            $('#' + name + '-value').text(defaultmapsettings[name]);
            $('#' + name + '-slider').val(defaultmapsettings[name]);
            /* dragging wrote all settings to localStorage dozens of times a second: save once
             * the slider rests (400 ms) and right away on release ('change') */
            var saveSoon = function () {
                clearTimeout(app._lmSettingsSaveT);
                app._lmSettingsSaveT = setTimeout(function () {
                    app._lmSettingsSaveT = null;
                    app.saveSettings(defaultmapsettings, 'ogarioSettings');
                }, 400);
            };
            $('#' + name + '-slider').on('change', function () {
                clearTimeout(app._lmSettingsSaveT);
                app._lmSettingsSaveT = null;
                app.saveSettings(defaultmapsettings, 'ogarioSettings');
            });
            /* setSettings shows a value set any other way on this slider and runs its callback */
            if (defaultmapsettings.hasOwnProperty(name)) (app._lmSliderCb || (app._lmSliderCb = {}))[name] = callback || null;
            $('#' + name + '-slider').on('input', /** @this {HTMLInputElement} */ function () {
                if (app._lmKnobSync) return;
                /* the schema again: a value set from a script (val() + input) may be off the steps */
                var t = parseFloat($(this).val());
                var fit = Object.prototype.hasOwnProperty.call(LM_SETTINGS_DEFAULTS, name) ? lmSettingValue(name, t) : (Number.isFinite(t) ? t : undefined);
                if (fit === undefined) return;
                t = /** @type {number} a slider's setting is a number */ (fit);
                if (app._lmSliderCb && Object.prototype.hasOwnProperty.call(app._lmSliderCb, name)) {
                    /* as a switch: the callback runs once there; the save waits until the slider rests */
                    var was = app._lmSliderInput;
                    app._lmSliderInput = true;
                    try { app.setSettings(name, t); } finally { app._lmSliderInput = was; }
                } else {
                    $('#' + name + '-value').text(t);
                    /** @type {LmSettingsByName} */ (defaultmapsettings)[/** @type {string} */ (name)] = t;
                    if (ogario.hasOwnProperty(name)) ogario[name] = t;
                    if (callback) app[callback]();
                }
                saveSoon();
            });
        },
        setLang() {
            /* agar.io's page texts (LMexpress/i18n.js) follow the chosen language themselves now (agario.json
             * has all of them); this copied the Polish labels over the English ones. */
        },
        setMenu() {
            const app = this;
            document.title = this.name;
            $("#mainPanel").before('<div id="exp-bar" class="agario-panel"><span class="ogicon-user"></span><div class="agario-exp-bar progress" style="transform: scale(0.9); transform-origin: center;"><span class="progress-bar-text">★★ <strong class="progress-bar-star3">0</strong></span><div class="progress-bar progress-bar-striped" style="width: 0%;"></div></div></div>' +
                '<div id="exp-bar" class="agario-panel"><div class="agario-exp-bar progress" style="transform: scale(0.9); transform-origin: center;"><span class="progress-bar-text">★★★ <strong class="progress-bar-star2">0</strong></span><div class="progress-bar progress-bar-striped2" style="width: 0%;"></div></div></div>' +
                '<div id="main-menu" class="agario-panel"><ul class="menu-tabs"><li class="start-tab active"><a href="#main-panel" class="active ogicon-home" data-toggle="tab-tooltip" title="' +
                textLanguage.start + '"></a></li><li class="settings-tab"><a href="#og-settings" class="ogicon-cog" data-toggle="tab-tooltip" title="' + textLanguage.settings + '"></a></li><li class="theme-tab"><a href="#theme" class="ogicon-droplet" data-toggle="tab-tooltip" title="' + textLanguage.theme + '"></a></li><li class="hotkeys-tab"><a href="#" class="hotkeys-link ogicon-keyboard" data-toggle="tab-tooltip" title="' +
                textLanguage.hotkeys + '"></a></li><li class="profile-tab"><a href="#profile" class="ogicon-user" data-toggle="tab-tooltip" title="' + textLanguage.profile + '"></a></li></ul><div id="main-panel" class="menu-panel"></div><div id="profile" class="menu-panel"></div><div id="og-settings" class="menu-panel"><div class="submenu-panel"></div></div><div id="theme" class="menu-panel"></div></div>');
            $("#main-panel").append('<a href="#" class="quick quick-menu ogicon-menu"></a><a href="#" class="quick quick-bots ogicon-trophy" style="display: none;"></a><a href="#" class="quick quick-br ogicon-target" style="display: none;"></a><a href="#" class="quick quick-custom-skin ogicon-trophy" style="display: none;"></a>' +
                '<a href="#" class="quick quick-replay ogicon-file-play"></a>' +
                '<a href="#" class="quick quick-skins ogicon-images"></a><div id="profiles"><div id="prev-profile"></div><div id="skin-preview"></div><div id="next-profile"></div></div>');
            $("#mainPanel div[role=form]").appendTo($("#main-panel"));
            $("#main-panel div[role=form] .form-group:first").remove();
            $("#nick").before('<input id="clantag" class="form-control" ' + _lmG1a('placeholder', 'game1.menu.clanTagPh') + ' maxlength="10"><div class="input-group nick"></div>');
            $("#nick").appendTo($(".nick"));
            $(".nick").append('<span class="input-group-btn"><button id="stream-mode" class="btn active ogicon-eye"' + _lmG1a('title', 'pkg.i.streamModeTip') + '></button></span>');
            $(".nick").after('<div class="input-group skin"><input id="skin" class="form-control" ' + _lmG1a('placeholder', 'game1.menu.skinUrlPh') + ' maxlength="150"><input type="hidden" id="color" maxlength="7" /><span class="input-group-addon"><i></i></span><span class="input-group-btn"><button id="hide-url" class="btn active ogicon-eye"' + _lmG1a('title', 'pkg.pt.hideSkinUrl') + ' style="display: none"></button></span></div>');
            /* the profile colour set as a value, not written into the HTML (a stored or imported one ran as markup) */
            $('#color').val(ogarcopythelb.color);
            $('#stream-mode').before('<button id="opennamechars" class="btn btn-info" style="background-color: transparent;" onclick="opennamechars();return false;"><i class="fa fa-language"></i></button>');
            $('#opennamechars').tooltip({
                title: function () { return lmT('game1.menu.nickFont'); },
                placement: "bottom"
            });
            $('#hide-url').before('<button id="openskinchanger" class="btn btn-info" style="background-color: transparent;" onclick="BeforeReportFakesSkin();return false;"><i class="fa fa-wpexplorer"></i></button>');
            $('#openskinchanger').attr('placeholder', lmT('game1.menu.name')).tooltip({
                title: function () { return lmT('game1.menu.flagFake'); },
                placement: "bottom"
            });
            $("#locationKnown, #locationUnknown").insertAfter($(".skin"));
            $("#region").before('<button class="btn btn-warning btn-server-info ogicon-cogs" style="display: none;"></button>');
            $(".btn-spectate, .btn-logout").appendTo("#agario-main-buttons");
            $("#agario-main-buttons").addClass("clearfix").before('<div id="server-info" class="form-group clearfix"><input id="server-ws" class="form-control" ' + _lmG1a('placeholder', 'game1.menu.serverWsPh') + ' style="display: none;">' +
                '<button id="server-reconnect" class="btn btn-primary ogicon-redo2" style="display: none;"></button><input id="server-token" class="form-control" ' + _lmG1a('placeholder', 'game1.menu.serverTokenPh') + '><button id="server-join" class="btn btn-success" data-itr="page_join_party">' + _lmG1e(lmT('agario.page_join_party')) + '</button></div>');
            $(".btn.btn-warning.btn-server-info.ogicon-cogs").after('<button id="server-reconnect" class="btn btn-success" style="display: inline-block; float: left; width: 11%; text-transform: capitalize;"><i class="fa fa-refresh"></i></button>');
            $("#server-join").after('<div id="ogario-party" class="clearfix"><input id="party-token" class="form-control" ' + _lmG1a('placeholder', 'game1.menu.partyTokenPh') + '></div>');
            $(".clearfix").show();
            /* LW: show server-reconnect and leaderboard on legendmod.ml too */
            //if (window.legendModFromWebsite && !window.expandingLand) {
            //    $("#server-reconnect").hide();
            $("#ogario-party").append('<button id="join-party-btn-2" class="btn btn-success" data-itr="page_join_party">' + _lmG1e(lmT('agario.page_join_party')) + '</button><button id="create-party-btn-2" class="btn btn-primary" data-itr="page_create_party" style="display: none;">' + _lmG1e(lmT('agario.page_create_party')) + '</button>');
            $("#pre-join-party-btn:first, #join-party-btn:first, #create-party-btn:first, #leave-party-btn:first, #joinPartyToken:first, .party-icon-back:first").appendTo($("#ogario-party"));
            $("#settingsChoice, #options").appendTo($("#og-settings .submenu-panel"));
            $("#stats").appendTo($("#main-menu")).addClass("menu-panel");
            $("#statsContinue").attr("id", "statsContinue2");
            /* On expanding.land, preserve login/play buttons before
             * #mainPanel is destroyed — they live inside it in play.html */
            if (window.expandingLand) {
                $(".btn-login-play, #socialLoginContainer").appendTo("#og-main");
                $(".btn-play, .btn-play-guest").appendTo("#og-main");
            }

            /*
             * CRITICAL: Preserve the Vue mount point BEFORE #mainPanel is destroyed.
             *
             * Timeline:
             *   1. Our mod (ogario.v4.js) runs  → destroys #mainPanel
             *   2. bundle_end.js mounts Vue on `el: '#home'` (AFTER us)
             *
             * #home is inside #mainPanel.  If we destroy #mainPanel first,
             * #home is gone and Vue silently fails to mount, so #mainui-app
             * (which contains the promo buttons) is never created.
             *
             * Fix: detach #home into a hidden container on body so Vue
             * can still find and mount on it later.
             */
            var homeEl = document.getElementById('home');
            var mainuiApp = document.getElementById('mainui-app');

            /* If #mainui-app already exists (Vue already mounted), save it directly */
            if (mainuiApp) {
                mainuiApp.style.position = 'fixed';
                mainuiApp.style.left = '-10000px';
                mainuiApp.style.top = '-10000px';
                mainuiApp.style.width = '1px';
                mainuiApp.style.height = '1px';
                mainuiApp.style.overflow = 'hidden';
                mainuiApp.style.pointerEvents = 'none';
                mainuiApp.setAttribute('aria-hidden', 'true');
                document.body.appendChild(mainuiApp);

                console.log(
                    '[LM] Preserved #mainui-app (already mounted) before #mainPanel destroy'
                );
            } else if (homeEl) {
                /*
                 * Vue hasn't mounted yet. Move #home to body (hidden)
                 * so Vue can mount on it after #mainPanel is destroyed.
                 */
                homeEl.style.position = 'fixed';
                homeEl.style.left = '-10000px';
                homeEl.style.top = '-10000px';
                homeEl.style.width = '1px';
                homeEl.style.height = '1px';
                homeEl.style.overflow = 'hidden';
                homeEl.style.pointerEvents = 'none';
                homeEl.setAttribute('aria-hidden', 'true');
                document.body.appendChild(homeEl);

                console.log(
                    '[LM] Preserved #home (Vue mount point) before #mainPanel destroy'
                );

                /*
                 * Watch for Vue to mount and create #mainui-app inside #home.
                 * Once it appears, we know the promo buttons will be available.
                 */
                var vueObserver = new MutationObserver(function(mutations) {
                    var app = document.getElementById('mainui-app');
                    if (app) {
                        vueObserver.disconnect();
                        console.log(
                            '[LM] Vue mounted #mainui-app — promo buttons now available'
                        );
                    }
                });
                vueObserver.observe(homeEl, {
                    childList: true,
                    subtree: true
                });
            } else {
                /*
                 * Neither #mainui-app nor #home exist yet.
                 * Create #home on body so Vue can mount on it
                 * when bundle_end.js runs later.
                 */
                var newHome = document.createElement('div');
                newHome.id = 'home';
                newHome.style.position = 'fixed';
                newHome.style.left = '-10000px';
                newHome.style.top = '-10000px';
                newHome.style.width = '1px';
                newHome.style.height = '1px';
                newHome.style.overflow = 'hidden';
                newHome.style.pointerEvents = 'none';
                newHome.setAttribute('aria-hidden', 'true');
                document.body.appendChild(newHome);



                /* Watch for Vue to mount on it */
                var placeholderObserver = new MutationObserver(function() {
                    var app = document.getElementById('mainui-app');
                    if (app) {
                        placeholderObserver.disconnect();
                        console.log(
                            '[LM] Vue mounted #mainui-app on placeholder #home'
                        );
                    }
                });
                placeholderObserver.observe(newHome, {
                    childList: true,
                    subtree: true
                });
            }

            $("#mainPanel").empty().remove();
            $(".center-container").addClass("ogario-menu");
            $(".center-container").append('<div id="menu-footer" class="menu-main-color"> <a href="https://www.legendmod.ml" target="_blank">jimboy3100.github.io</a> | ' + this.version + ' <a href="https://www.legendmod.ml" class="release ogicon-info" target="_blank"></a></div>');
            $("#leftPanel, #rightPanel").addClass("ogario-menu").removeAttr("id");
            $(".agario-profile-panel, .agario-panel-freecoins, .agario-panel-gifting, .agario-shop-panel, #dailyquests-panel").appendTo($("#profile")).removeClass("agario-side-panel");
            $(".agario-profile-panel").after('<div id="block-warn">' + textLanguage.blockWarn + '<br><a href="#" id="unblock-popups">' + textLanguage.unblockPopups + "</a></div>");
            $("#exp-bar").addClass("agario-profile-panel");

            $(".left-container").empty();
            //$(".agario-shop-panel").after('<div class="agario-panel ogario-yt-panel"><h5 class="menu-main-color">The Legend Mod Project</h5><div class="g-ytsubscribe" data-channelid="UCoj-ZStcJ0jLMOSK7FOBTbA" data-layout="full" data-theme="dark" data-count="default"></div></div>');

            $("#tags-container").appendTo($("#profile"));
            //$('.btn.btn-warning.btn-spectate.btn-needs-server').after('<button id="logoutbtn" onclick="logout(); return false;" class="btn btn-danger btn-logout" data-itr="page_logout">Logout</button>');
            //$(".btn-logout").appendTo($("#profile"));
            /* no Skins link here: the skins panel's "Add skins" button (#more-skins) opens the same page */
            $(".left-container").append('<div id="quick-menu" class="agario-panel agario-side-panel">' +
                //'<a href="https://www.youtube.com/watch?v=CnIfNSpCf70" class="quick-yt ogicon-youtube2" id="legendid" target="_blank" data-toggle="tab-tooltip" data-placement="left" title="Legend Promo Video"></a>' +
                '<a id="themesBtn" target="_blank" href="https://www.legendmod.ml/themes/" class="fa fa-tint" data-toggle="tab-tooltip" data-container="body" data-placement="left" title=""' + _lmG1a('data-original-title', 'game1.menu.themes') + '></a>' +
                //'<a id= "LegGoogleForm" class="fa fa-check-square-o" data-toggle="tab-tooltip" data-container="body" data-placement="left" title="" data-original-title="New Ideas & Statistics Form" onclick="legendformIframe();return false;"></a>' +
                '<a id="ModInfoQuick" class="fa fa-info" data-toggle="tab-tooltip" data-container="body" data-placement="left" title=""' + _lmG1a('data-original-title', 'game1.menu.modInfo') + ' onclick="openhelper();return false;"></a>' +
                (window.legendModFromWebsite ? '<a id="PrivacyLink" href="https://help.expanding.land/" target="_blank" class="fa fa-question-circle" data-toggle="tab-tooltip" data-container="body" data-placement="left" title=""' + _lmG1a('data-original-title', 'game1.menu.help') + '></a>' : ''));
            //'<a id= "LegendClanDiscord" href="https://discord.gg/JUfpR9k" target="_blank" class="fa fa-globe" data-toggle="tab-tooltip" data-container="body" data-placement="left" title="" data-original-title="Legend clan Discord"></a></div>');

            // i18n-ok: the bots panel below: "browser" and ws://localhost:1337 are values to type, every other text comes from the packs
            $(".left-container").append(`<div id="quick-bots" class="agario-panel agario-side-panel"><h2 id="botsInfo"></h2>
					<h5 id="botsAuthor" class="main-color">${_lmG1s('game1.bots.title')}</h5>
					<div id="botClient" style="margin-left:15px; margin-right:15px; font-family: Tahoma; color: rgb(255, 255, 255); z-index: 9999; border-radius: var(--lm-radius,6px); min-height: 16px; min-width: 200px; background-color: rgba(2, 0, 0, 0.4);">
					<div><b>${_lmG1s('game1.bots.count')}</b>: <span id="botCount" class="label label-info pull-right">${_lmG1e(lmT('game1.bots.waiting'))}</span></div>
					<div><b>${_lmG1s('game1.bots.onServer')}</b>: <span id="botsServerPlayers" class="label label-info pull-right">${_lmG1e(lmT('game1.bots.waiting'))}</span></div>
					</div>
					<span id="statusTextBots">${_lmG1s('game1.bots.status')} <b id="userStatus" data-i18n="game1.bots.disconnected">${_lmG1e(lmT('game1.bots.disconnected'))}</b></span>
					<span id="aiTextBots" role="button" tabindex="0" aria-pressed="false" aria-disabled="true" style="opacity:0.6">${_lmG1s('game1.bots.ai')} <b id="botsAI">${_lmG1e(lmT('game1.bots.disabled'))}</b></span>
					<br>
					<input type="text" id="botsNameLM" ${_lmG1a('placeholder', 'game1.bots.namePh')} maxlength="15" spellcheck="false" style="display:inline-block;">
					<input type="number" id="botsAmount" ${_lmG1a('placeholder', 'game1.bots.amountPh')} min="0" max="20" spellcheck="false">
					<br>
					<button id="startBots" class="btn btn-primary btn" data-i18n="game1.bots.start">${_lmG1e(lmT('game1.bots.start'))}</button>
					<button id="stopBots" class="btn btn-danger" disabled data-i18n="game1.bots.stop">${_lmG1e(lmT('game1.bots.stop'))}</button>
					</div>`);
            /* Battle Royale HUD: its own panel (opens by itself on agar.io Battle Royale, see syncQuickPanels); Fill lobby uses the bots settings above */
            $(".left-container").append(`<div id="quick-br" class="agario-panel agario-side-panel" style="display:none"><h2 id="brInfo"></h2>
					<h5 id="brHudTitle" class="main-color">${_lmG1s('game2.brHudTitle')}</h5>
					<div id="brBotsSection" style="display:none;margin:8px 15px;padding:8px;border-radius:var(--lm-radius,6px);background:var(--lm-pc2,rgba(0,0,0,0.3))">
					<b style="color:var(--lm-mc,#01d9cc)"><span data-i18n="game2.brLobbyTitle">${_lmG1e(lmT('game2.brLobbyTitle'))}</span></b><br>
					<span id="brLobbyStatus" style="font-size:12px" data-i18n="game2.brWaitingData">${_lmG1e(lmT('game2.brWaitingData'))}</span><br>
					<button id="brFillLobby" class="btn btn-warning btn-sm" style="margin-top:4px" data-i18n="game2.brFillLobby">${_lmG1e(lmT('game2.brFillLobby'))}</button>
					<button id="brStopFill" class="btn btn-danger btn-sm" style="margin-top:4px;display:none" data-i18n="game2.brStop">${_lmG1e(lmT('game2.brStop'))}</button>
					</div>
					</div>`);
            if (!this.protocolMode) $("#quick-menu").prepend('<a href="#" class="quick-shop ogicon-cart" data-toggle="tab-tooltip" data-placement="left" title="' + textLanguage.page_shop + '"></a><a href="#" class="quick-free-coins ogicon-coin-dollar" data-toggle="tab-tooltip" data-placement="left" title="' + textLanguage.page_menu_main_free_coins + '"></a><a href="#" class="quick-free-gifts ogicon-gift" data-toggle="tab-tooltip" data-placement="left" title="' + textLanguage.page_menu_main_gifts + '"></a><a href="#" class="quick-quests ogicon-trophy" data-toggle="tab-tooltip" data-placement="left" title="' + textLanguage.page_menu_main_dailyquests + '"></a>');
            $(".party-dialog, .partymode-info").remove();
            $(".agario-party-6").appendTo($(".center-container"));
            $(".right-container").empty();
            $(".right-container").append('<div class="agario-party"></div>');
            $(".agario-party-6").appendTo($(".agario-party")).addClass("agario-panel agario-side-panel");
            $(".agario-party h4, #cancel-party-btn").remove();
            $(".agario-party .btn").addClass("btn-sm");
            $(".right-container").append('<div id="skins-panel" class="agario-panel agario-side-panel"><div id="skins"></div><a href="https://www.legendmod.ml/skins/" id="more-skins" class="btn btn-block btn-success" target="_blank">' + textLanguage.moreSkins + "</a></div>");
            /* Skin editor removed — use the standalone Skin Checker & Editor at legendmod.ml/skins/skinchecker.html */
            $(".btn-settings, .text-muted, .tosBox, .agario-promo, #agario-web-incentive, span[data-itr='page_option_dark_theme'], #options #darkTheme").remove();
            /* ── Persistent Agario Ad Suppression ──
             * One-time hide is not enough — agario's code re-shows ads dynamically.
             * This uses multiple layers: DOM removal + function nooping + MutationObserver + CSS. */
            $("#advertisement, #adbg, #a320x250, #g320x250, #s320x250, #adsBottom, .agario-promo-container, #adContainer, #preroll-container").remove();
            /* Noop ad display functions if they exist on the Core/UI objects */
            try {
                if (window.Core && window.Core.ui && window.Core.ui.mainUI) {
                    window.Core.ui.mainUI.showAds = function () { };
                    if (window.Core.ui.mainUI.showInterstitial) window.Core.ui.mainUI.showInterstitial = function () { };
                }
            } catch (e) { }
            /* MutationObserver: catch dynamically injected ad containers */
            var _adSelectors = ['advertisement', 'adbg', 'a320x250', 'g320x250', 's320x250', 'adsBottom', 'adContainer', 'preroll-container', 'agario-promo-container'];
            var _adObserver = new MutationObserver(function (mutations) {
                for (var m = 0; m < mutations.length; m++) {
                    var added = mutations[m].addedNodes;
                    for (var n = 0; n < added.length; n++) {
                        var node = /** @type {Element} used only when nodeType is 1 (an element), checked next */ (added[n]);
                        if (node.nodeType !== 1) continue;
                        if (_adSelectors.indexOf(node.id) !== -1 || (node.className && typeof node.className === 'string' && (node.className.includes('agario-promo') || node.className.includes('ad-container')))) {
                            node.remove();
                        }
                    }
                }
            });
            _adObserver.observe(document.body, { childList: true, subtree: true });
            /* CSS safety net: hide any surviving ad elements */
            var _adStyle = document.createElement('style');
            _adStyle.textContent = '#advertisement,#adbg,#a320x250,#g320x250,#s320x250,#adsBottom,#adContainer,#preroll-container,.agario-promo-container,.agario-promo{display:none!important;visibility:hidden!important;width:0!important;height:0!important;overflow:hidden!important;pointer-events:none!important}';
            document.head.appendChild(_adStyle);
            /* Remove agar.io's native settings checkboxes that Legend Mod replaces with its own in #og-options.
             * Remove the whole label to avoid orphaned text. */
            $("#noNames, #noSkins, #noColors, #showMass").each(/** @this {HTMLElement} */ function () {
                var $el = $(this), $lbl = $el.closest('label');
                if ($lbl.length) $lbl.remove(); else $el.remove();
            });
            $("#og-settings .submenu-panel").append('<div id="og-options"></div>');
            /* Settings search: ~300 options in many sections. Typing hides the options (and
             * sections) whose text does not match; clearing the box shows everything again.
             * Display only: no setting is read or changed. */
            (function () {
                var ph = (window.lmT && window.lmT('searchSettings')) || 'Search settings...';
                var box = $('<div class="lm-settings-search-wrap" style="padding:6px 8px 2px;"></div>');
                var inp = $('<input type="search" id="lm-settings-search" class="form-control input-sm" autocomplete="off">').attr('placeholder', '\uD83D\uDD0D ' + ph);
                box.append(inp);
                $('#og-options').before(box);
                /** @type {number | null} */
                var timer = null;
                /** @param {string | null | undefined} s */
                var norm = function (s) {
                    s = String(s || '');
                    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { }
                    return s.toLowerCase();
                };
                /* the mouse buttons and gamepad are in the Hotkeys window: a match there is listed
                 * under the box, and a click opens that window at it (LMSmallTools.jump) */
                var hkHint = $('<div id="lm-ss-hk" style="display:none;padding:4px 0 0;font-size:11px;line-height:1.9;"></div>');
                box.append(hkHint);
                /** @param {string} q */
                var hkMatches = function (q) {
                    hkHint.empty();
                    /** @type {[string, string][]} */
                    var hits = [];
                    if (q) $('#lm-hk-controls .lm-hk-ctl').each(/** @this {HTMLElement} */ function () {
                        var r = $(this), ctl = r.find('input[id], button[id]').first();
                        var txt = $.trim(r.children('.key-label').text() || r.find('.btn').text());
                        if (ctl.length && txt && norm(txt).indexOf(q) >= 0) hits.push([ctl.attr('id'), txt]);
                    });
                    /* mouse buttons are bound in the key fields: the window's line that says how */
                    var mLab = lmT('pkg.mb.mouseButtons'), mInst = $('#hotkeys-inst [data-i18n="pkg.mb.hkInstMouse"]');
                    if (q && mInst.length && (norm(mLab).indexOf(q) >= 0 || (q.length >= 4 && norm(mInst.text()).indexOf(q) >= 0))) hits.push(['hotkeys-inst', mLab]);
                    /* gameplay settings whose slider is in the Theme tab (HUD text size, Theme > HUD):
                     * found here as before they moved, a click opens the Theme tab at them */
                    /** @type {[string, string][]} */
                    var thHits = [];
                    if (q) $('#theme .slider-box input[type="range"][id$="-slider"]').each(/** @this {HTMLInputElement} */ function () {
                        var k = this.id.slice(0, -7), txt = $.trim($(this).closest('.slider-box').find('.value-label').first().text()).replace(/:$/, '');
                        if (Object.prototype.hasOwnProperty.call(defaultmapsettings, k) && txt && norm(txt).indexOf(q) >= 0) thHits.push([k, txt]);
                    });
                    if (!hits.length && !thHits.length) { hkHint.hide(); return; }
                    /** @type {[[string, string][], string][]} */ ([[hits, 'pkg.hk.searchHint'], [thHits, 'pkg.r26bw.themeHint']]).forEach(function (g) {
                        if (!g[0].length) return;
                        hkHint.append($('<span style="margin-right:4px;"></span>').attr('data-i18n', g[1]).text(lmT(g[1])));
                        g[0].forEach(function (h) {
                            $('<button type="button" class="btn btn-xs btn-info lm-ss-hk-go" style="margin:0 4px 2px 0;white-space:normal;"></button>')
                                .attr('data-hk-id', h[0]).text(h[1]).appendTo(hkHint);
                        });
                    });
                    hkHint.show();
                };
                hkHint.on('click', '.lm-ss-hk-go', /** @this {HTMLElement} @param {Event} e */ function (e) {
                    e.preventDefault();
                    var id = this.getAttribute('data-hk-id');
                    var sl = document.getElementById(id + '-slider');
                    if (sl && $(sl).closest('#theme').length) $('.menu-tabs a[href="#theme"]').first().trigger('click');
                    else if (window.LMSmallTools && typeof window.LMSmallTools.jump === 'function') window.LMSmallTools.jump(id);
                    else $('.hotkeys-link').first().trigger('click');
                });
                var apply = function () {
                    var q = norm(inp.val()).trim();
                    hkMatches(q);
                    $('#og-options > .options-box').each(/** @this {HTMLElement} */ function () {
                        var sec = $(this);
                        var items = sec.children().not('h5');
                        if (!q) { items.removeClass('lm-ss-hide'); sec.removeClass('lm-ss-hide'); return; }
                        var headHit = !!q && norm(sec.children('h5').text()).indexOf(q) >= 0;
                        var any = false;
                        items.each(/** @this {HTMLElement} */ function () {
                            /* the option's own text only: a dropdown's choices (e.g. every hotkey command) matched everything */
                            var own = $(this).clone(); own.find('select, option, script, style').remove();
                            var hit = headHit || norm(own.text()).indexOf(q) >= 0;
                            $(this).toggleClass('lm-ss-hide', !hit);
                            if (hit) any = true;
                        });
                        sec.toggleClass('lm-ss-hide', !any && !headHit);
                    });
                };
                inp.on('input', function () { clearTimeout(timer); timer = setTimeout(apply, 120); });
                /* keys typed here are text, not hotkeys (the hotkey handler skips inputs) */
                if (!document.getElementById('lm-ss-style')) {
                    var st = document.createElement('style');
                    st.id = 'lm-ss-style';
                    st.textContent = '#og-options .lm-ss-hide{display:none!important}';
                    document.head.appendChild(st);
                }
                /* Presets, next to the search box. A preset changes only its own
                 * keys, after confirm(), through the same paths as the switches and sliders (so
                 * their side effects run); the old values are kept for Undo. Nothing changes
                 * without a click. */
                /** @param {string} k @param {string} en */
                var _lmTx = function (k, en) { var s = window.lmT && window.lmT(k); return (!s || s === k) ? en : s; };
                /* The one list of starter setups: this row applies one (application.lmPresets for
                 * scripts and checks). lbl: text keys of settings that have no menu label. */
                /** @type {Record<string, LmPreset>} */
                var presets = {
                    /* with the switches its options need: Stats for FPS / PPS; Cursor tracking (its
                     * line, with split prediction, or bubble look stays the player's) */
                    competitive: { key: 'lmPresetCompetitive', en: 'Competitive', set: { oppColors: true, oppRings: true, virColors: true, splitRange: true, virusesRange: true, virMassShots: true, showMass: true, mergeRings: true, showStats: true, showStatsFPS: true, showStatsPPS: true, cursorTracking: true } },
                    battery: { key: 'lmPresetBattery', en: 'Battery saver', set: { fpsLimit: 60, jellyPhisycs: false, videoSkins: false, animatedRainbowColor: false, rainbowMapBorders: false, borderGlow: false, virusGlow: false, suckAnimation: false, showGhostCells: false, hudBlur: 0, highDPI: false, showBgSectors: false } },
                    /* tip: what it changes and what it leaves (not a privacy guarantee: nothing drawn
                     * in the game is hidden) */
                    streamer: { key: 'lmPresetStreamer', en: 'Streamer', tip: 'pkg.pt.streamerTip', set: { hidecountry: true, showChat: false, showChatImages: false, showChatVideos: false, showDevConsole: false, streamMode: true, hideSkinUrl: true }, lbl: { streamMode: 'pkg.pt.streamMode', hideSkinUrl: 'pkg.pt.hideSkinUrl' } },
                    reducedMotion: { key: 'lmPresetReducedMotion', en: 'Reduced motion', set: { reducedMotion: true, jellyPhisycs: false, suckAnimation: false, animatedRainbowColor: false, rainbowMapBorders: false, tweenMaxEffect: false } },
                    cleanHud: { key: 'lmPresetCleanHud', en: 'Clean HUD', set: { showTop5: false, showTargeting: false, showTime: false, showLbData: false, top5skins: false, showStatsN16: false, showStatsWorldSize: false, showStatsDecayInfo: false, showStatsServerHz: false, showMiniMapGuides: false, showExtraMiniMapGuides: false } },
                    ffa: { key: 'pkg.pt.presetFfa', en: 'FFA', set: { oppColors: true, oppRings: true, splitRange: true, virusesRange: true, virMassShots: true, showMass: true, mergeRings: true, showTop5: false, showTargeting: false } },
                    teams: { key: 'pkg.pt.presetTeams', en: 'Teams', set: { showTop5: true, teammatesInd: true, showTargeting: true, showMiniMap: true, showMiniMapGhostCells: true, hideTeammatesNames: false, oneColoredTeammates: false, showChat: true } },
                    multibox: { key: 'pkg.pt.presetMultibox', en: 'Multibox', set: { mbSwitchAfterDeath: true, mbAutoRespawn: false, mbInactive: 'move', middleMultiViewWhenClose: true, cameraSmoothLerp: true } }
                };
                application.lmPresets = presets;
                /** @param {string} k @param {unknown} v */
                var setOpt = function (k, v) {
                    /* setSettings applies it with or without the menu: its effects, a slider's
                     * callback, the copy in ogario, the save; the switch, list or slider follows
                     * silently. Through a change event sent to the switch a failing handler gave
                     * no error back, and without the menu the value was only stored. */
                    if (/** @type {LmSettingsByName} */ (defaultmapsettings)[k] !== v) application.setSettings(k, v);
                    /* the eye buttons next to the nick and the skin (no switch in Settings) */
                    /** @type {'' | 'setStreamMode' | 'setHideSkinUrl'} */
                    var after = k === 'streamMode' ? 'setStreamMode' : k === 'hideSkinUrl' ? 'setHideSkinUrl' : '';
                    if (after && typeof application[after] === 'function') application[after]();
                };
                /* The values from before the first of consecutive presets, for Undo (Restore defaults
                 * removes them and reloads; an import, applied without a reload, replaces or removes
                 * them and calls _lmPresetUndoSync). Undo puts
                 * back the keys the presets set, also over a change by hand made since (the
                 * confirmation says so: "Undo puts them back"). */
                var undoKey = 'lmPresetUndo';
                /** @type {Record<string, unknown> | null} */
                var undoSnap = null;
                try { undoSnap = JSON.parse(window.localStorage.getItem(undoKey) || 'null'); } catch (e) { }
                if (!undoSnap || typeof undoSnap !== 'object') undoSnap = null;
                var row = $('<div class="lm-presets-row"></div>');
                /* data-i18n: the row follows a language change */
                row.append($('<span class="lm-presets-title"></span>').append($('<span data-i18n="lmPresets"></span>').text(_lmTx('lmPresets', 'Presets')), ':'));
                Object.keys(presets).forEach(function (id) {
                    var pBtn = $('<button type="button" class="btn btn-xs lm-preset-btn"></button>').attr({ 'data-preset': id, 'data-i18n': presets[id].key }).text(_lmTx(presets[id].key, presets[id].en)).appendTo(row);
                    if (presets[id].tip) pBtn.attr({ title: _lmTx(/** @type {string} checked just before */ (presets[id].tip), ''), 'data-i18n-title': presets[id].tip });
                });
                var undoBtn = $('<button type="button" class="btn btn-xs lm-preset-undo" data-i18n="lmPresetUndo"></button>').text(_lmTx('lmPresetUndo', 'Undo preset')).appendTo(row);
                undoBtn.toggle(!!undoSnap);
                /* the stored copy read again (after an import): Undo then puts back the imported
                 * copy, or nothing when the import had none, never the values from before it */
                application._lmPresetUndoSync = function () {
                    var s = null;
                    try { s = JSON.parse(window.localStorage.getItem(undoKey) || 'null'); } catch (e) { }
                    undoSnap = s && typeof s === 'object' && !Array.isArray(s) ? s : null;
                    undoBtn.toggle(!!undoSnap);
                };
                box.append(row);
                row.on('click', '.lm-preset-btn', /** @this {HTMLElement} */ function () {
                    var p = presets[$(this).attr('data-preset')];
                    if (!p) return false;
                    var keys = Object.keys(p.set).filter(function (k) { return defaultmapsettings.hasOwnProperty(k); });
                    var lines = keys.map(function (k) {
                        var v = p.set[k];
                        /* a choice (a dropdown): the text of its option, not the stored value */
                        var vOpt = typeof v === 'string' && document.getElementById(k) ? $('#' + k + ' option').filter(/** @this {HTMLOptionElement} */ function () { return this.value === v; }).first().text() : '';
                        return '- ' + String(textLanguage[k] || (p.lbl && p.lbl[k] && _lmTx(p.lbl[k], '')) || k).replace(/<[^>]*>/g, '').trim() + ': ' + (v === true ? lmT('modules.discovery.on') : v === false ? lmT('modules.discovery.off') : vOpt || v);
                    });
                    var tip = p.tip ? _lmTx(p.tip, '') : '';
                    if (!window.confirm(_lmTx(p.key, p.en) + '\n' + _lmTx('lmPresetConfirm', 'Apply this preset? These settings change (Undo puts them back):') + '\n\n' + lines.join('\n') + (tip ? '\n\n' + tip : ''))) return false;
                    /* a Theme Workshop preview ends first: the save below would store its sounds */
                    if (window.LMThemeWorkshop && window.LMThemeWorkshop.settle) { try { window.LMThemeWorkshop.settle(); } catch (eTw) { } }
                    /* a second preset keeps the values from before the first one */
                    var snap = undoSnap || {};
                    keys.forEach(function (k) { if (!snap.hasOwnProperty(k)) snap[k] = /** @type {LmSettingsByName} */ (defaultmapsettings)[k]; });
                    undoSnap = snap;
                    try { window.localStorage.setItem(undoKey, JSON.stringify(snap)); } catch (e) { }
                    /* every setting as it was: a preset key can change another one (the merge rings
                     * turn the seconds merge timer off), which Undo puts back too */
                    /** @type {Record<string, unknown>} */
                    var pBefore = {};
                    Object.keys(LM_SETTINGS_DEFAULTS).forEach(function (k) { pBefore[k] = /** @type {LmSettingsByName} */ (defaultmapsettings)[k]; });
                    /* one save for the whole preset (not one per key) */
                    var wasB = application._lmBatchSave;
                    application._lmBatchSave = true;
                    /* each key on its own: one that throws does not drop the rest; it is named */
                    /** @type {string[]} */
                    var pFailed = [];
                    try { keys.forEach(function (k) { try { setOpt(k, p.set[k]); } catch (e) { pFailed.push(k); } }); }
                    finally {
                        var pMore = false;
                        Object.keys(pBefore).forEach(function (k) {
                            var now = /** @type {LmSettingsByName} */ (defaultmapsettings)[k];
                            if (snap.hasOwnProperty(k) || now === pBefore[k] || JSON.stringify(now) === JSON.stringify(pBefore[k])) return;
                            snap[k] = pBefore[k];
                            pMore = true;
                        });
                        if (pMore) { try { window.localStorage.setItem(undoKey, JSON.stringify(snap)); } catch (e) { } }
                        application._lmBatchSave = wasB;
                        undoBtn.show();
                        try { application.saveSettings(defaultmapsettings, 'ogarioSettings'); } catch (e) { }
                    }
                    if (pFailed.length && window.toastr) toastr.warning(lmT('pkg.hor9w.notApplied', [lmSettingNames(pFailed)]));
                    return false;
                });
                undoBtn.on('click', function () {
                    if (window.LMThemeWorkshop && window.LMThemeWorkshop.settle) { try { window.LMThemeWorkshop.settle(); } catch (eTw) { } }
                    var snap = undoSnap;
                    /* the copy goes only once every value is back and saved: what failed stays for
                     * another Undo (the button stays) */
                    /** @type {Record<string, unknown>} */
                    var failed = {}, nFailed = 0;
                    if (snap) {
                        /* the snapshot can come from an import: only values that fit their setting
                         * (an older Multibox preset's copy has the old keep-moving switch) */
                        lmFoldMbInactive(snap);
                        var wasB = application._lmBatchSave;
                        application._lmBatchSave = true;
                        Object.keys(snap).forEach(function (k) {
                            var v = lmSettingValue(k, /** @type {Record<string, unknown>} checked above (if snap) */ (snap)[k]);
                            if (v === undefined || !defaultmapsettings.hasOwnProperty(k)) return;
                            try { setOpt(k, v); } catch (e) { failed[k] = /** @type {Record<string, unknown>} */ (snap)[k]; nFailed++; }
                        });
                        application._lmBatchSave = wasB;
                        try { application.saveSettings(defaultmapsettings, 'ogarioSettings'); } catch (e) { failed = snap; nFailed = 1; }
                    }
                    if (nFailed) {
                        undoSnap = failed;
                        try { window.localStorage.setItem(undoKey, JSON.stringify(failed)); } catch (e) { }
                        if (window.toastr) toastr.warning(lmT('pkg.hor9w.notApplied', [lmSettingNames(Object.keys(failed))]));
                        return false;
                    }
                    undoSnap = null;
                    try { window.localStorage.removeItem(undoKey); } catch (e) { }
                    undoBtn.hide();
                    return false;
                });
                /* the NEW badges and their "Show new options" toggle are gone: drop their stored flag */
                try { window.localStorage.removeItem('lmNewBadgesSeen'); } catch (e) { }
                if (!document.getElementById('lm-presets-style')) {
                    var st2 = document.createElement('style');
                    st2.id = 'lm-presets-style';
                    st2.textContent = '.lm-presets-row{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin-top:5px}' +
                        '.lm-presets-row .lm-presets-title{font-size:11px;opacity:.8;margin-right:2px}' +
                        '.lm-presets-row .btn{padding:1px 6px;font-size:11px;line-height:1.5;background:rgba(127,127,127,.15);color:inherit;border:1px solid rgba(127,127,127,.35);border-radius:var(--lm-radius-s,4px)}' +
                        '.lm-presets-row .btn:hover{background:rgba(127,127,127,.3)}' +
                        '.lm-presets-row .lm-preset-undo{border-color:#e6a23c}';
                    document.head.appendChild(st2);
                }
            })();
            //this.addOptions(["unlockedFPS"], "animationGroup");
            /* Settings menu layout: one place per option. Ids and stored keys did not change when
             * options moved (reducedMotion to Expanding Land, the gameplay
             * sounds to Sounds, merge options to Merging, click spectate and the stream overlay to
             * Spectating, jelly physics and the eat animation from Skins to Animation). */
            this.addOptions(["highDPI", "glAntialias", "jellyPhisycs", "suckAnimation"], "animationGroup");

            this.addOptions(["autoZoom", "centerWeightCamera"], "zoomGroup");
            this.addOptions([], "boardGroup");
            /* "Spawn special effects" is gone: its effect was taken out, and the switch only made every frame use the Canvas renderer */
            this.addOptions(["quickResp", "autoResp"], "respGroup");
            this.addOptions(["noNames", "optimizedNames", "autoHideNames", "hideMyName", "hideTeammatesNames", "namesStroke"], "namesGroup");
            this.addOptions(["showMass", "mergeTimer", "autoHideMass", "hideMyMass", "hideEnemiesMass", "virusSpikes", "virMassShots", "massStroke", "potionsDrinker", "autobrewing", "hudRelativeMass"], "massGroup");
            this.addOptions(["noSkins", "customSkins", "vanillaSkins", "ownVanillaSkin", "videoSkins", "videoDestorted", "videoSkinsMusic2", "videoOthersSkinSoundLevelproportion"], "skinsGroup");
            //this.addOptions(["optimizedFood", "autoHideFood", "autoHideFoodOnZoom", "rainbowFood"], "foodGroup");
            this.addOptions(["autoHideFood", "autoHideFoodOnZoom", "rainbowFood"], "foodGroup");
            this.addOptions(["noColors", "myCustomColor", "myTransparentSkin", "transparentSkins", "transparentCells", "transparentViruses", "virusGlow", 'cellContours', "showCellShadows", "animatedRainbowColor"], "transparencyGroup");
            this.addOptions(["showGrid", "showBgSectors", "showMapBorders", "borderGlow", "rainbowMapBorders"], "gridGroup");
            this.addOptions(["disableChat", "chatSounds", "chatEmoticons", "showChatImages", "showChatVideos", "showChatBox", "showChat", "showChatMyOwn", "showChatTranslation", "coloredNicks", "hidecountry", "agarToolTeam", "mentionNotify", "chatShowId"], "chatGroup");
            //this.addOptions(["disableChat", "chatSounds", "chatEmoticons", "showChatImages", "showChatVideos", "showChatBox", "showChat", "showChatMyOwn", "showChatTranslation", "coloredNicks", "hidecountry"], "chatGroup"); // OLD: without universalChat
            /* Sounds: each sound's switch, file and volume, and the master volume, applied where each
             * sound plays (playSound through the mixer of LMexpress/modules/notifications.js, lmSoundVolume
             * without it; the video skin volume timer); all 1 = unchanged, audio ducking off by default.
             * The virus sound is one switch: a virus shot, and an own cell popping or eating one
             * (the separate virusPopSound / virusEatSound switches became it, lmFoldLegacySettings). */
            this.addOptions(["virusSound", "x16Sound", "non16Sound", "audioDucking"], "soundsGroup");
            this.addSliderBox(".soundsGroup", "volMaster", 0, 1, 0.01);
            this.addSliderBox(".soundsGroup", "volChat", 0, 1, 0.01);
            this.addSliderBox(".soundsGroup", "volCommands", 0, 1, 0.01);
            this.addSliderBox(".soundsGroup", "volGameplay", 0, 1, 0.01);
            this.addSliderBox(".soundsGroup", "volNotifications", 0, 1, 0.01);
            /* no "Rotate Map" switch: it only started the old map orientation server (SLGconnect), long
             * gone; teammates' map orientation is matched without it */
            this.addOptions(["showMiniMap", "showMiniMapGrid", "showMiniMapGuides", "showExtraMiniMapGuides", "showMiniMapGhostCells", "showMiniMapTrail", "oneColoredTeammates"], "miniMapGroup");
            //            this.addOptions(["oppColors", "oppRings", "virColors", "splitRange", "qdsplitRange", "sdsplitRange", "virusesRange", "cursorTracking", "FBTracking", "bubbleInd", "bubbleCursorTracker", "onlineStatus", "teammatesInd", "showGhostCells", "showGhostCellsInfo", "reverseTrick", "showPartyBots"], "helpersGroup"); //Sonia2
            //this.addOptions(["oppColors", "oppRings", "virColors", "splitRange", "qdsplitRange", "sdsplitRange", "virusesRange", "cursorTracking", "FBTracking", "bubbleInd", "bubbleCursorTracker", "onlineStatus", "teammatesInd", "showGhostCells", "showGhostCellsInfo", "showPartyBots"], "helpersGroup"); //Sonia2
            this.addOptions(["oppColors", "oppRings", "virColors", "splitRange", "qdsplitRange", "sdsplitRange", "tripleSplitRange", "virusesRange", "cursorTracking", "bubbleCursorTracker", "FBTracking", "bubbleInd", "onlineStatus", "teammatesInd", "showGhostCells", "hudMoveDir", "hudEdgeTeammates", "hudEdgeThreats"], "helpersGroup"); //Sonia2
            /* Sticky cells: what the left and right button do on cells (a behaviour, not a binding,
             * so here and not in the Hotkeys window) */
            this.addOptionTo('.helpersGroup', 'stickyCell');
            /* Merging: sound and rings together, with what each needs from the server */
            this.addOptions(["hudMergeSound", "mergeRings"], "mergeGroup");
            /* The mouse buttons, sticky cells and gamepad support are in the Hotkeys window
             * (buildHotkeysControls): all input bindings live there, none in Settings. */
            //this.addOptions(["showTop5", "showTargeting", "showLbData", "centeredLb", "normalLb", "fpsAtTop", "tweenMaxEffect"], "hudGroup"),
            this.addOptions(["showTop5", "showTargeting", "showLbData", "lbHideBots", "lbPassToast", "centeredLb", "tweenMaxEffect", "top5skins", "notificationCentre"], "hudGroup");
            this.addOptions(["showStats", "showStatsMass", "showStatsESTE", "showStatsEMTE", "showStatsMTE", "showStatsSTE", "showStatsTTE", "showStatsPTE", "showStatsN16", "showStatsFPS", "showStatsFrameTime", "showStatsPPS", "showStatsAlive", "gameOverStats", "coachToast", "showTime", "showDevConsole"], "statsGroup");
            this.addOptions(["oneColoredSpectator", "multiBoxShadow", "middleMultiViewWhenClose", "middleMultiView", "mbSwitchAfterDeath", "mbAutoRespawn", "cameraSmoothLerp", "mbOffscreenArrows", "mbOffscreenDistance"], "multiBox");
            /* what the players you do not control do (the old switches "Inactive unit keeps moving"
             * and "Freeze inactive multibox unit", lmFoldMbInactive) */
            this.addChoiceBox(".multiBox", "mbInactive", "settings.mbInactive", [['target', 'settings.mbInactiveTarget'], ['move', 'settings.mbInactiveMove'], ['stay', 'settings.mbInactiveStay']]);
            /* Line split section; its key is set in Hotkeys ("Line split"). */
            this.addOptions([], "lineSplitGroup");
            this.addSliderBox(".lineSplitGroup", "lineSplitCount", 2, 4, 1);
            this.addSliderBox(".lineSplitGroup", "lineSplitHold", 0, 3000, 100);
            $(".lineSplitGroup").append(
                '<div class="line-split-help" style="margin-top:8px;padding:8px 10px;font-size:11px;line-height:1.45;opacity:.82;border-left:3px solid #ff2fd6;background:rgba(0,0,0,.18);">' +
                _lmG1h('game1.set.lineSplitHelp') +
                '</div>'
            );
            /* Expanding Land: options that do something only there. The world size, decay and
             * server Hz parts of the stats line (still dimmed while the stats line is off), and
             * Reduced motion (its death shake and particles, its entrance spin) */
            this.addOptions(["showStatsWorldSize", "showStatsDecayInfo", "showStatsServerHz", "reducedMotion"], "expandingLandGroup");
            /* Accessibility section (LMexpress/modules/accessibility.js applies these; all off = unchanged) */
            this.addOptions([], "accessibilityGroup");
            this.addSliderBox(".accessibilityGroup", "a11yTextScale", 1, 1.6, 0.05);
            /* HUD text size is in Theme > HUD, next to the HUD scale (setThemeMenu) */
            this.addOptions([], "macroGroup");
            /* Configuration: keeps the 'profiles' class (the probes find the section by it) */
            this.addOptions([], "profiles", "configGroup");
            if (!this.protocolMode) {
                this.addOptions(["blockPopups"], "extrasGroup");
            } else {
                /* noSkins and noColors are LM's own checkboxes (created by addOptions with
                 * class js-switch): they already get a Switchery from the js-switch loop.
                 * Adding js-switch-vanilla to them caused a SECOND Switchery (duplicate toggle).
                 * Only skipStats is a true agar.io vanilla checkbox here. */
                $("#skipStats").addClass("js-switch-vanilla");
                //$(".skinsGroup h5").after('<label class="noSkins">' + textLanguage.noSkins + " </label>");
                //$("#noSkins").appendTo($(".noSkins")); 
                //$(".transparencyGroup h5").after('<label class="noColors">' + textLanguage.noColors + " </label>");
                //$("#noColors").appendTo($(".noColors"));
                $(".extrasGroup h5").after('<label class="skipStats">' + textLanguage.skipStats + " </label>");
                $("#skipStats").appendTo($(".skipStats"));
                $("#options").remove();
                $("#settingsChoice").appendTo($(".extrasGroup")).addClass("select-wrapper");
            }
            this.addSliderBox(".animationGroup", "animation", 5, 200, 1);
            this.addSliderBox(".animationGroup", "fpsLimit", 0, 240, 10);
            /* one choice for the mass text ("Short mass" was a second switch for the same) */
            this.addChoiceBox(".massGroup", "massFormat", "settings.massFormat", [[1, 'pkg.mg.massExact'], [2, 'pkg.mg.massShort'], [3, 'pkg.mg.massAuto']]);
            this.addSliderBox(".hudGroup", "hudBlur", 0, 8, 1, "applyHudBlur");
            this.applyHudBlur();

            this.addSliderBox(".zoomGroup", "zoomSpeedValue2", -0.90, 0.90, 0.01);
            this.addSliderBox(".skinsGroup", "videoSkinSoundLevel", 0, 1, 0.01);
            this.addSliderBox(".boardGroup", "leaderboardlimit", 10, 30, 5);
            this.addSliderBox(".boardGroup", "teamboardlimit", 5, 40, 5);

            this.addSliderBox(".profiles", "profileNumber", 10, 54, 1, "setProfileCount");
            this.addSliderBox(".macroGroup", "macroFeeding", 1, 160, 1);
            this.addSliderBox(".macroGroup", "macroSplitDelay", 20, 120, 1);
            this.addSliderBox(".macroGroup", "macroPopSplitDelay", 100, 400, 10);
            /* no Hotkeys, mouse or gamepad controls here: they are only in the Hotkeys window (the
             * gamepad dead zone only in the Gamepad window) */
            /* Options that do something only while another option is on, or only on some servers.
             * They stay saved and can still be changed; while they have no effect they are dimmed
             * and say why. Nothing here changes a setting. */
            (function (app) {
                /** @type {Record<string, string[]>} */
                var DEPS = {
                    showStats: ['showStatsMass', 'showStatsWorldSize', 'showStatsDecayInfo', 'showStatsServerHz', 'showStatsESTE', 'showStatsEMTE', 'showStatsMTE', 'showStatsSTE', 'showStatsTTE', 'showStatsPTE', 'showStatsN16', 'showStatsFPS', 'showStatsPPS', 'showStatsAlive'],
                    showStatsFPS: ['showStatsFrameTime'],
                    showMiniMap: ['showMiniMapGrid', 'showMiniMapGuides', 'showExtraMiniMapGuides', 'showMiniMapGhostCells', 'showMiniMapTrail'],
                    /* not Mass format: it also sets the team list, leaderboard and target
                     * mass texts (shortMassFormat), which show with the cell mass off too */
                    showMass: ['autoHideMass', 'hideMyMass', 'hideEnemiesMass', 'hudRelativeMass'],
                    videoSkins: ['videoDestorted', 'videoSkinsMusic2', 'videoOthersSkinSoundLevelproportion', 'videoSkinSoundLevel'],
                    /* Settings > Helpers: the bubble style of the opponent rings and the bubble look of
                     * Cursor tracking are drawn only with these on */
                    oppRings: ['bubbleInd'],
                    cursorTracking: ['bubbleCursorTracker'],
                    /* the rainbow colour is used only where the map border is drawn */
                    showMapBorders: ['rainbowMapBorders']
                };
                /* the other way round: options that do nothing while this switch is ON. No skins
                 * hides every custom, agar.io and own agar.io skin (lmSkinsShown, the core's skins
                 * off); the Dying Light skins are not these options and still draw */
                /** @type {Record<string, string[]>} */
                var DEPS_ON = {
                    noSkins: ['customSkins', 'vanillaSkins', 'ownVanillaSkin']
                };
                /* option -> the server types it works on (checked against the code): the merge sound
                 * needs the merge times of agar.io or Expanding Land (hudhelpers.js mergeFrame:
                 * LM.integrity || LM.isLegendWorld) */
                /** @type {Record<string, string[]>} */
                var SRV = { hudMergeSound: ['agario', 'expandingland'], autobrewing: ['agario', 'expandingland'] };
                /* server type (window.legendmod.serverType) -> its name; private servers: pkg.n56.protoPriv */
                // i18n-ok: server proper names
                /** @type {Record<string, string>} */
                var SRV_NAMES = { agario: 'agar.io', expandingland: 'Expanding Land', senpa: 'Senpa', garix: 'Garix', sigmally: 'Sigmally', imsolo: 'Imsolo', agar2: 'Agar2', deltio: 'delt.io', private: '' };
                /** @type {Record<string, string>} */
                var parentOf = {}, /** @type {Record<string, string>} */ onParentOf = {}, /** @type {string[]} */ keys = [];
                Object.keys(DEPS).forEach(function (p) {
                    DEPS[p].forEach(function (c) { parentOf[c] = p; if (keys.indexOf(c) < 0) keys.push(c); });
                });
                Object.keys(DEPS_ON).forEach(function (p) {
                    DEPS_ON[p].forEach(function (c) { onParentOf[c] = p; if (keys.indexOf(c) < 0) keys.push(c); });
                });
                Object.keys(SRV).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
                /** @param {unknown} s */
                var plain = function (s) { return String(s == null ? '' : s).replace(/<[^>]*>/g, '').trim(); };
                /** @param {string} k */
                var itemOf = function (k) {
                    var el = document.getElementById(k + '-slider') || document.getElementById(k);
                    if (!el || !$(el).closest('#og-options').length) return null;
                    var it = $(el).closest('.slider-box, .input-box, label');
                    return it.length ? it : null;
                };
                /* the connected server's type ('' when unknown or not connected) */
                /** @param {LmConnection | null | undefined} LM */
                var srvType = function (LM) {
                    if (!LM || typeof LM !== 'object') return '';
                    if (LM.isLegendWorld === true) return 'expandingland';
                    var t = typeof LM.serverType === 'string' ? LM.serverType : '';
                    return Object.prototype.hasOwnProperty.call(SRV_NAMES, t) ? t : '';
                };
                /* why an option does nothing on the connected server ('' when it works there) */
                /** @param {string[]} types */
                var srvNote = function (types) {
                    var type = srvType(window.legendmod);
                    if (!type || types.indexOf(type) >= 0) return '';
                    return app._lmMenuText('lmDepServer') + ' (' + (SRV_NAMES[type] || lmT('pkg.n56.protoPriv')) + ')';
                };
                /** @param {LmJq} it the option's row @param {string} why */
                var mark = function (it, why) {
                    var was = it.hasClass('lm-dep-off');
                    if (!why) {
                        if (!was) return;
                        var t0 = it.attr('data-lm-title');
                        it.removeClass('lm-dep-off').removeAttr('data-lm-why').removeAttr('data-lm-title');
                        if (t0) it.attr('title', t0); else it.removeAttr('title');
                        return;
                    }
                    if (it.attr('data-lm-why') === why) return;
                    if (!was && it.attr('title')) it.attr('data-lm-title', it.attr('title'));
                    it.addClass('lm-dep-off').attr('data-lm-why', why).attr('title', why);
                };
                var refresh = function () {
                    keys.forEach(function (k) {
                        var it = itemOf(k);
                        if (!it) return;
                        /* the outermost switch that is off (FPS needs Stats too) */
                        var off = '', why = '';
                        for (var p = parentOf[k], n = 0; p && n < 5; p = parentOf[p], n++) {
                            if (defaultmapsettings.hasOwnProperty(p) && !/** @type {LmSettingsByName} */ (defaultmapsettings)[p]) off = p;
                        }
                        if (off) why = app._lmMenuText('lmDepNeeds') + ': ' + plain(app._lmMenuText(off));
                        else if (onParentOf[k] && /** @type {LmSettingsByName} */ (defaultmapsettings)[onParentOf[k]]) why = lmT('pkg.hor0w.depOffWhile', [plain(app._lmMenuText(onParentOf[k]))]);
                        else if (SRV[k]) why = srvNote(SRV[k]);
                        mark(it, why);
                    });
                };
                if (!document.getElementById('lm-dep-style')) {
                    var st = document.createElement('style');
                    st.id = 'lm-dep-style';
                    st.textContent = '#og-options .lm-dep-off{opacity:.5}#og-options .lm-dep-off:hover{opacity:.8}' +
                        '#og-options .lm-dep-off[data-lm-why]::after{content:attr(data-lm-why);display:block;font-size:10px;font-style:italic;line-height:1.3;padding-top:2px}';
                    document.head.appendChild(st);
                }
                /* the change handler that saves the setting may run after this one */
                $(document).on('change', '#og-options input[type="checkbox"]', function () { setTimeout(refresh, 0); });
                /* hotkeys, profiles and the server change it without a change event: check again on view */
                $('#og-settings').on('mouseenter', refresh);
                $(document).on('click', 'a[href="#og-settings"]', function () { setTimeout(refresh, 0); });
                try {
                    /* connectionReady (once per connection, the server type is known then); not serverChange:
                     * the common game events have no listener unless a feature is switched on */
                    if (window.LMEvents && typeof window.LMEvents.on === 'function') window.LMEvents.on('connectionReady', function () { setTimeout(refresh, 0); });
                } catch (e) { }
                app._lmDepRefresh = refresh;
                refresh();
            })(this);
            /* how many players Add Player may open (it opens nothing itself) */
            this.addSliderBox(".multiBox", "multiboxAmount", 2, 6, 1);
            //this.addSliderBox(".massGroup", "hideSizes", 0, 37, 1);
            $("#og-settings").append('<button class="btn btn-block btn-success btn-export">' + textLanguage.exportImport + "</button>");
            $("#og-settings").append('<div class="restore-settings"><a href="#" id="lm-restore-settings">' + textLanguage.restoreSettings + "</a></div>");
            /* Bug reports: copy versions, browser, GPU, server and the last errors to the
             * clipboard. Nothing is sent anywhere; the player pastes it into Discord. */
            $("#og-settings").append('<div class="restore-settings"><a href="#" id="lm-copy-debug">' + _lmG1s('game1.set.copyDebug') + '</a></div>');
            /* The sound files are in Settings > Sounds next to their switch or volume (one place for the
             * sounds; they were a separate Sounds panel in the old Youtube & Sounds tab). Same ids and keys. */
            this.addInputBox(".soundsGroup", "messageSound", "game1.ph.soundUrl", "setMessageSound");
            this.addInputBox(".soundsGroup", "commandSound", "game1.ph.soundUrl", "setCommandSound");
            this.addInputBox(".soundsGroup", "virusSoundurl", "game1.ph.soundUrl", "setvirusSound");
            $('#messageSound').closest('.input-box').insertAfter($('#volChat-slider').closest('.slider-box'));
            $('#commandSound').closest('.input-box').insertAfter($('#volCommands-slider').closest('.slider-box'));
            $('#virusSoundurl').closest('.input-box').insertAfter($('#virusSound').closest('label'));
            $("body").append('<div id="overlays-hud" data-gamemode=":ffa"><div id="stats-hud" class="hud hud-top stats-hud-color"></div> <div id="top5-hud" class="hud"><h5 class="hud-main-color" style="font-size: 19px">' + _lmG1s('game1.menu.team') + '<span class="team-top"></span></h5><ol id="top5-pos"></ol><div id="top5-total"><span class="hud-main-color ogicon-users"></span> ' + //<div class="hud-main-color team-top-menu"><a href="#" data-limit="5" class="team-top-limit active">5</a> | <a href="#" data-limit="10" class="team-top-limit">10</a> | <a href="#" data-limit="100" class="team-top-limit">100</a></div><ol id="top5-pos"></ol><div id="top5-total"><span class="hud-main-color ogicon-users"></span> ' +
                textLanguage.totalPartyPlayers + ': <span id="top5-total-players" class="top5-mass-color">0</span>   <span class="hud-main-color ogicon-pacman"></span> ' +
                textLanguage.totalPartyMass + ': <span id="top5-total-mass" class="top5-mass-color">0</span></div></div> <div id="time-hud" class="hud time-hud-color"></div> <div id="pause-hud" class="hud">' +
                //textLanguage.pause + '</div> <div id="leaderboard-hud" class="hud-b"><h5 class="hud-main-color">jimboy3100.github.io</h5><div id="leaderboard-data"></div><div id="leaderboard-positions"></div></div> <div id="btl-leaderboard-hud"><div class="hud hud-c"><span id="btl-players-status">Players ready</span>: <span id="btl-players-count">0</span></div></div> <div id="minimap-hud" class="hud-b"><canvas id="minimap-sectors"></canvas><canvas id="minimap"></canvas></div><div id="target-hud" class="hud"><div id="target-player"><span id="target-skin"><img src="https://www.legendmod.ml/LMexpress/assets/icons/static/img/blank.png" alt=""> </span><span id="target-nick"></span><span id="target-status" class="hud-main-color">' + //class="hud-main-color">[' +
                textLanguage.pause + '</div> <div id="leaderboard-hud" class="hud-b"><h5 class="hud-main-color">' + textLanguage.leaderboard + '</h5><div id="leaderboard-data"></div><div id="leaderboard-positions"></div></div> <div id="btl-leaderboard-hud"><div class="hud hud-c"></div></div> <div id="minimap-hud" class="hud-b"><canvas id="minimap-sectors"></canvas><canvas id="minimap"></canvas></div><div id="target-hud" class="hud"><div id="target-player"><span id="target-skin"><img src="https://www.legendmod.ml/LMexpress/assets/icons/static/img/blank.png" alt=""> </span><span id="target-nick"></span><span id="target-status" class="hud-main-color">' + //class="hud-main-color">[' +
                textLanguage.targetNotSet + '</span></div><div id="target-summary"></div></div><div id="target-panel-hud" class="hud">' +
                '<a href="#" id="set-debug" class="ogicon-location"></a>' +
                '<a href="#" id="set-fullSpectator" class="ogicon-eye"  style="display: none"></a>' +
                '<a href="#" id="set-ingameSpectator" class="ogicon-power"  style="display: none"></a>' +
                '<a href="#" id="fullscreenBtn" onclick="toggleFullScreen();"  class="ogicon-display"></a>' +
                '<a href="#" id="RotateLeft" onclick="rotateminimapsectors();"  class="ogicon-loop2"></a>' +
                '<a href="#" id="Bino" onclick="legendmod.sendFreeSpectate()"  class="ogicon-pacman"></a>' +
                '<a href="#" id="set-targeting" class="ogicon-target"></a>' +
                '<a href="#" id="set-private-minimap" class="ogicon-location2"></a>' +
                '<a href="#" id="cancel-targeting" class="ogicon-cancel-circle"></a>' +
                '<a href="#" id="change-target" class="ogicon-arrow-right"></a></div>' +
                '<div id="btl-hud" class="hud"></div></div>');
            /* the saved Theme > HUD images at once, not only at the end of LMexpress.js's start */
            try { window.lmHudBg.restore(); } catch (e) { }
            $('body').append('<ul id="messages"></ul>');
            /* LW: show debug/spectate buttons on legendmod.ml too */
            //if (window.legendModFromWebsite && !window.expandingLand) {
            //    $('#set-debug').hide();
            //    $('#set-fullSpectator').hide();
            //    $('#set-ingameSpectator').hide();
            //    $('#Bino').hide();
            //}
            $("body").append('<div id="message-box"><div id="chat-emoticons"></div><div id="message-menu"><a href="#" class="chat-sound-notifications ogicon-volume-high"></a><a href="#" class="chat-active-users ogicon-user-check"></a><a href="#" class="chat-muted-users ogicon-user-minus"></a><a href="#" class="show-chat-emoticons ogicon-smile"></a></div><input type="text" id="message" class="form-control" placeholder="' +
                textLanguage.enterChatMsg + '..." maxlength="80"></div>');
            $("body").append('<div id="chat-box"></div>');
            //$("#chat-emoticons").disMojiPicker();
            if ($("#chat-emoticons").disMojiPicker) $("#chat-emoticons").disMojiPicker();
            /* One handler for all browsers. The picker read only twemoji's <img alt> ("undefined"
             * was typed when the twemoji CDN was blocked), Opera got tab/whitespace text, and
             * the emoji was appended at the end past the 80-character limit. */
            $("#chat-emoticons").on("click", ".picker-emoji-content span", /** @this {HTMLElement} */ function () {
                var $s = $(this);
                var txt = $s.children("img").attr("alt") || $s.text();
                var el = /** @type {HTMLInputElement | null} the chat input */ (document.getElementById("message"));
                if (!txt || !el) return false;
                var s = typeof el.selectionStart === "number" ? el.selectionStart : el.value.length;
                var e = typeof el.selectionEnd === "number" ? el.selectionEnd : s;
                var v = el.value.slice(0, s) + txt + el.value.slice(e);
                if (el.maxLength > 0 && v.length > el.maxLength) return false;
                el.value = v;
                try { el.focus(); el.selectionStart = el.selectionEnd = s + txt.length; } catch (err) { }
                return false;
            });


            //var twemoji; if (twemoji) twemoji.parse(document.getElementsByClassName("emoji-content")[0]); this needs on LMexpress.sniff3.js
            //var twemoji; if (twemoji) twemoji.parse(document.body);
            /*
            for (const emoji in emoticonicons) {
                if (emoticonicons.hasOwnProperty(emoji)) {
                    $("#chat-emoticons").append('<img src="https://www.legendmod.ml/LMexpress/assets/icons/emoticons/' + emoticonicons[emoji] + '" alt="' + emoji + '" class="emoticon">');
                }
            }*/
            $("body").append('<div id="exp-imp"><div id="exp-imp-menu"><button id="close-exp-imp" class="btn btn-danger">' + textLanguage.close + '</button></div><div id="exp-imp-settings"></div></div>');
            /* ids: the language pack handler names these by id, not by position */
            $("#exp-imp-settings").append('<h1 id="lm-exp-title">' + textLanguage.exportSettings + '</h1><h2 id="lm-exp-info">' + textLanguage.exportInfo + "</h2>");
            this.addOption("#exp-imp-settings", "export-ogarioCommands", textLanguage.commands, true);
            this.addOption("#exp-imp-settings", "export-ogarioHotkeys", textLanguage.hotkeys, true);
            this.addOption("#exp-imp-settings", "export-ogarioPlayerProfiles",
                textLanguage.profiles, true), this.addOption("#exp-imp-settings", "export-ogarioSettings", textLanguage.settings, true);
            this.addOption("#exp-imp-settings", "export-ogarioThemeSettings", textLanguage.theme, true);
            $("#exp-imp-settings").append('<textarea id="export-settings" class="form-control" rows="14" cols="100" spellcheck="false" readonly></textarea><button id="export-settings-btn" class="btn btn-block btn-success">' + textLanguage.exportSettings + "</button>");
            $("#exp-imp-settings").append('<h1 id="lm-imp-title">' + textLanguage.importSettings + '</h1><h2 id="lm-imp-info">' +
                textLanguage.importInfo + "</h2>"), this.addOption("#exp-imp-settings", "import-ogarioCommands", textLanguage.commands, true);
            this.addOption("#exp-imp-settings", "import-ogarioHotkeys", textLanguage.hotkeys, true);
            this.addOption("#exp-imp-settings", "import-ogarioPlayerProfiles", textLanguage.profiles, true);
            this.addOption("#exp-imp-settings", "import-ogarioSettings", textLanguage.settings, true);
            this.addOption("#exp-imp-settings", "import-ogarioThemeSettings", textLanguage.theme, true);
            $("#exp-imp-settings").append('<textarea id="import-settings" class="form-control" rows="14" cols="100" spellcheck="false"></textarea><button id="import-settings-btn" class="btn btn-block btn-success">' +
                textLanguage.importSettings + "</button>");
            if (Settings) Settings.setThemeMenu();
            /* the Theme workshop's button, at the top of the Theme tab where the Theme preset list was:
             * the window (LMexpress/modules/themeworkshop.js) is loaded the first time it is opened
             * (feature-loaders.js LMThemeWorkshop) */
            $('<button type="button" class="btn btn-block btn-info lm-tw-open" data-i18n="modules.themeworkshop.title"></button>')
                .text(lmT('modules.themeworkshop.title')).prependTo('#theme-main')
                .on('click', /** @param {LmJqEvent} ev a jQuery event */ function (ev) {
                    ev.preventDefault();
                    if (window.LMThemeWorkshop && typeof window.LMThemeWorkshop.open === 'function') window.LMThemeWorkshop.open();
                });
            /** @type {number} */
            var e = 0;
            for (; e < profiles.length; e++) {
                $("#skins").append('<div class="skin-box"><a href="#profile-' + e + '" id="profile-' + e + '" data-profile="' + e + '"></a></div>');
                this.setSkinPreview(profiles[e].skinURL, "profile-" + e);
                if (e === this.selectedProfile) {
                    $("#profile-" + e).addClass("selected");
                }
            }
        },
        setUI() {
            var app = this;
            $(document).on("click", ".menu-tabs a", /** @this {HTMLElement} @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                app.switchMenuTabs($(this), "menu-panel");
            });
            $(document).on("click", ".submenu-tabs a", /** @this {HTMLElement} @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                app.switchMenuTabs($(this), "submenu-panel");
            });
            /* the three quick HUD buttons work as tabs (toggleQuickPanel); blur: no focus ring stays on a closed one */
            $(document).on("click", ".quick-menu, .quick-bots, .quick-br", /** @this {HTMLElement} @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                if (this.blur) this.blur();
                var $b = $(this);
                app.toggleQuickPanel($b.hasClass("quick-br") ? "br" : $b.hasClass("quick-bots") ? "bots" : "menu");
            });
            $(document).on("click", ".quick-replay", /** @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                if (typeof window.lmReplayStudio === 'function') window.lmReplayStudio('open');
            });
            $(document).on("click", ".quick-skins", /** @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                defaultmapsettings.showSkinsPanel = !defaultmapsettings.showSkinsPanel;
                app.saveSettings(defaultmapsettings, "ogarioSettings");
                app.setShowSkinsPanel();
            });
            $(document).on(`click`, `#buy-boost`, /** @param {LmJqEvent} event */ event => {
                event.preventDefault();
                buyBoost($("#s-boost").val());
            });
            $(document).on(`click`, `#use-boost`, /** @param {LmJqEvent} event */ event => {
                event.preventDefault();
                useBoost($("#s-boost").val());
            });
            $(document).on(`click`, `#potions`, /** @param {LmJqEvent} event */ event => {
                if (event.target.id === 'lm-potions-help-btn' || $(event.target).closest('#lm-potions-help-btn').length) {
                    return;
                }
                event.preventDefault();
                var id = /** @type {HTMLElement} the potion button's box */ (event.target.parentNode).id;
                if (id && LM.user && LM.user.potionsStatus && LM.user.potionsStatus.hasOwnProperty(id)) {
                    var potion = LM.user.potionsStatus[id];
                    if (potion.status === 1) {
                        window.brewPotion(potion.slot);
                    } else if (potion.status === 3 || (potion.status === 2 && potion.expires - Date.now() < 0)) {
                        window.openPotion(potion.slot);
                    }
                }
            });
            $(document).on(`click`, `#player-skins`, /** @param {LmJqEvent} event */ event => {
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
            $(document).on("change", "#region", /** @this {HTMLSelectElement} */ function () {
                app.region = this.value;
                if (typeof LM !== 'undefined' && LM) LM.isLegendWorld = false;
                if (typeof ogario !== 'undefined' && ogario) ogario.isLegendWorld = false;
                changeregion();
            });
            /* If Private was already selected before this handler was bound
             * (e.g. LMexpress set it on page load), swap gamemode now. */
            if ($('#region').val() === 'Private') {
                changeregion();
            }
            $(document).on("change", "#gamemode", /** @this {HTMLSelectElement} */ function () {
                var dummy = this.value;
                /* Private room (5003) only opens the room window: mode, party and quest stay */
                if (dummy === '5003') return;
                if (":party" !== dummy) {
                    app.leaveParty();
                }
                var modeVal = dummy;
                app.gameMode = ogario.gameMode = modeVal;
                /* the Battle Royale button and HUD follow the mode */
                app.syncQuickPanels();
                if (typeof LM !== 'undefined' && LM) LM.isLegendWorld = false;
                if (typeof ogario !== 'undefined' && ogario) ogario.isLegendWorld = false;
                // Don't call master.setGameMode for private/agar2 servers (numeric IDs) —
                // it triggers Core.ui.network.reconnect() which reconnects to agar.io
                // Only call for original agar.io modes (":ffa", ":teams", etc.)
                if (typeof dummy === 'string' && dummy.charAt(0) === ':') {
                    if (window.master && typeof window.master.setGameMode === 'function') {
                        window.master.setGameMode(modeVal);
                    }
                }
            });
            $(document).on("change", "#quality", /** @this {HTMLSelectElement} */ function () {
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
            var _lmSkinInputT = null;
            $(document).on(`input click`, `#skin`, /** @this {HTMLInputElement} @param {LmJqEvent} ev */ function (ev) {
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
            $(document).on(`click`, '.skin .example-url a', /** @this {HTMLAnchorElement} @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                $(`#skin`).val(this.href).click();
            });
            $(document).on(`click`, `#overlays`, () => {
                if (!$(`.skin:hover`).length && !$('.skin-switch:hover').length) {
                    $(`#skin`).popover(`hide`);
                }
            });
            $(document).off(`click.lmVanillaSkinShop`, `.vanilla-skin-preview`).on(`click.lmVanillaSkinShop`, `.vanilla-skin-preview`, /** @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                event.stopPropagation();
                if (typeof window.BeforeSpecialDeals === 'function') {
                    window.BeforeSpecialDeals('skins');
                } else if (typeof window.SpecialDeals === 'function') {
                    window.SpecialDeals('skins');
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
            $(document).on("click", "#skins a", /** @this {HTMLElement} @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                closeMbSlotMenu();
                app.selectProfile($(this).attr("data-profile"));
            });
            $(document).on("contextmenu", "#skins a", /** @this {HTMLElement} @param {LmJqEvent} event */ function (event) {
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
                            return /** @param {LmJqEvent} ev */ function (ev) {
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
                $(document).on('mousedown.lmMbSlotMenu', /** @param {LmJqEvent} ev */ function (ev) {
                    if (!$(ev.target).closest('.lm-mb-slot-menu').length) closeMbSlotMenu();
                }).on('keydown.lmMbSlotMenu', /** @param {LmJqEvent} ev */ function (ev) {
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
                /** @type {boolean} */
                defaultmapsettings.streamMode = !defaultmapsettings.streamMode;
                app.saveSettings(defaultmapsettings, "ogarioSettings");
                app.setStreamMode();
            });
            $(document).on("click", "#hide-url", function () {
                /** @type {boolean} */
                defaultmapsettings.hideSkinUrl = !defaultmapsettings.hideSkinUrl;
                app.saveSettings(defaultmapsettings, "ogarioSettings");
                app.setHideSkinUrl();
            });
            $(document).on("click", ".btn-server-info", function () {
                $("#server-info").toggle();
            });
            $(document).on("click", "#server-connect", function () {
                app.gameServerConnect($("#server-ws").val());
            });
            $(document).on("click", "#server-reconnect", function () {
                app.gameServerReconnect();
            });
            /* the token boxes no longer suggest recent values (their dropdown arrow is gone);
             * the lists an older version stored are dropped */
            try { localStorage.removeItem('lmRecentServers'); localStorage.removeItem('lmRecentParties'); } catch (e) { }
            /* Enter in a token box presses its Join button (it did nothing) */
            $(document).on("keydown", "#server-token, #party-token", /** @this {HTMLElement} @param {LmJqEvent} e */ function (e) {
                if (e.key !== "Enter" && e.keyCode !== 13) return;
                e.preventDefault();
                $(this.id === "server-token" ? "#server-join" : "#join-party-btn-2").first().trigger("click");
            });
            $(document).on("click", "#server-join", function () {
                app.gameServerJoin($("#server-token").val());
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
            var _lmProfColorT = null;
            $(document).on("changeColor.colorpicker", ".skin", function () {
                clearTimeout(_lmProfColorT);
                _lmProfColorT = setTimeout(function () { app.saveProfileFields(); }, 250);
            });
            $(document).on("change", "#og-options input[type='checkbox']", /** @this {HTMLElement} */ function () {
                var template = $(this);
                app.setSettings(template.attr("id"), template.prop("checked"));
            });
            $(document).on("change", ".js-switch-vanilla", /** @this {HTMLElement} */ function () {
                var template = $(this);
                var p = template.attr("id");
                if (void 0 !== /** @type {LmAppByName} the switch's id names a field of application (noSkins) */ (app)[p]) {
                    /** @type {LmAppByName} */ (app)[p] = template.prop("checked");
                    if ("noSkins" === p) {
                        LM.showCustomSkins = !app.noSkins;
                    }
                }
            });
            $(document).on("click", "#lm-copy-debug", /** @param {LmJqEvent} ev */ function (ev) {
                ev.preventDefault();
                ev.stopImmediatePropagation();
                lmCopyDebugInfo();
            });
            $(document).on("click", "#og-settings .restore-settings a", /** @this {HTMLElement} @param {LmJqEvent} result */ function (result) {
                if (this.id === 'lm-copy-debug') return;
                result.preventDefault();
                /* one click wiped all game settings and reloaded: ask first */
                if (!window.confirm(lmT('game1.set.resetAsk'))) return;
                app.restoreSettings();
            });
            $(document).on("click", "#og-settings .btn-export", /** @param {LmJqEvent} result */ function (result) {
                result.preventDefault();
                app.exportSettings();
                $("#exp-imp").fadeIn(500);
                $("#exp-imp-settings, #export-settings").perfectScrollbar("update");
            });
            $(document).on("click", "#close-exp-imp", /** @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                $("#exp-imp").fadeOut(500);
            });
            $(document).on("focus", "#export-settings", /** @this {HTMLElement} */ function () {
                $(this).select();
            }),
                $(document).on("click", "#export-settings-btn", /** @param {LmJqEvent} event */ function (event) {
                    event.preventDefault();
                    app.exportSettings();
                });
            $(document).on("click", "#import-settings-btn", /** @param {LmJqEvent} result */ function (result) {
                result.preventDefault();
                app.importSettings();
            });
            $(document).on("click", "#unblock-popups", /** @param {LmJqEvent} result */ function (result) {
                result.preventDefault();
                app.unblockPopups();
            });
            $(document).on("click", "#openfl-overlay.disabler", function () {
                if (defaultmapsettings.blockPopups) {
                    app.blockPopups();
                }
            });
            $(document).on("click", "#openfl-content", /** @this {HTMLElement} */ function () {
                if (defaultmapsettings.blockPopups) {
                    var container = $(this);
                    setTimeout(function () {
                        if (!container.is(":visible")) {
                            app.blockPopups();
                        }
                    }, 1000);
                }
            });
            $(document).on("click", ".quick-shop", /** @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                app.unblockPopups();
                if (window.MC && window.MC.openShop) {
                    window.MC.openShop();
                }
            });
            $(document).on("click", ".quick-free-coins", /** @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                app.unblockPopups();
                if (window.MC && window.MC.showFreeCoins) {
                    window.MC.showFreeCoins();
                }
            });
            $(document).on("click", ".quick-free-gifts", /** @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                app.unblockPopups();
                if (window.MC && window.MC.showGifting) {
                    window.MC.showGifting();
                }
            });
            $(document).on("click", ".quick-quests", /** @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                app.unblockPopups();
                if (window.MC && window.MC.showQuests) {
                    window.MC.showQuests();
                }
            });

            $(document).on("click", "#set-debug", /** @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                app.setDebug();
            });
            $(document).on("click", "#set-fullSpectator", /** @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                app.setFullSpectator();
            });
            $(document).on("click", "#set-ingameSpectator", /** @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                app.setIngameSpectator();
            });
            $(document).on("click", "#set-targeting", /** @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                app.setTargeting();
            });
            $(document).on("click", "#cancel-targeting", /** @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                app.cancelTargeting();
            });
            $(document).on("click", "#set-private-minimap", /** @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                app.setPrivateMiniMap();
            });
            $(document).on("click", "#change-target", /** @param {LmJqEvent} result */ function (result) {
                result.preventDefault();
                app.changeTarget();
            });
            $(document).on("click", "#top5-pos .set-target", /** @this {HTMLElement} @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                /* the team list with skins makes every row a target link: with Show targeting off it targets nothing (the plain list has no link then) */
                if (!defaultmapsettings.showTargeting) return;
                app.setTarget(parseInt($(this).attr("data-user-id")));
            });
            $(document).on("click", ".mute-user", /** @this {HTMLElement} @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                app.muteChatUser(parseInt($(this).attr("data-user-id")));
            });
            $(document).on("click", ".btn-mute-user", /** @this {HTMLElement} */ function () {
                var template = $(this);
                app.muteChatUser(parseInt(template.attr("data-user-id")));
                template.removeClass("btn-red btn-mute-user").addClass("btn-green btn-unmute-user").text(textLanguage.unmute);
            });
            $(document).on("click", ".btn-unmute-user", /** @this {HTMLElement} */ function () {
                var template = $(this);
                app.unmuteChatUser(parseInt(template.attr("data-user-id")));
                template.removeClass("btn-green btn-unmute-user").addClass("btn-red btn-mute-user").text(textLanguage.mute);
            });
            $(document).on("click", ".chat-sound-notifications", /** @param {LmJqEvent} result */ function (result) {
                result.preventDefault();
                /** @type {boolean} */
                /* setSettings sets the button and the settings switch, and saves */
                app.setSettings('chatSounds', !defaultmapsettings.chatSounds);
            });
            $(document).on("click", ".chat-active-users", /** @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                app.displayChatActiveUsers();
            });
            $(document).on("click", ".chat-muted-users", /** @param {LmJqEvent} event */ function (event) {
                event.preventDefault();
                app.displayChatMutedUsers();
            });
            $(document).on("click", ".show-chat-emoticons", /** @this {HTMLElement} @param {LmJqEvent} result */ function (result) {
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
            $(document).on("click", "#chat-emoticons .emoticon", /** @this {HTMLElement} */ function () {
                var d = $(this).attr("alt");
                var e = $("#message");
                var n = e.val();
                if (n.length + d.length <= 80) {
                    e.val(n + d);
                }
                e.focus();
            });
            this.statsHUD = /** @type {HTMLElement} setMenu added it to the page */ (document.getElementById("stats-hud"));
            this.activeParties = /** @type {HTMLElement} no file makes #active-parties: null here (displayParties would throw) */ (document.getElementById("active-parties"));
            this.top5pos = /** @type {HTMLElement} setMenu added it to the page */ (document.getElementById("top5-pos"));
            this.top5totalMass = /** @type {HTMLElement} setMenu added it to the page */ (document.getElementById("top5-total-mass"));
            this.top5totalPlayers = /** @type {HTMLElement} setMenu added it to the page */ (document.getElementById("top5-total-players"));
            this.leaderboardPositionsHUD = document.getElementById("leaderboard-positions");
            this.leaderboardDataHUD = document.getElementById("leaderboard-data");
            this.timeHUD = /** @type {HTMLElement} setMenu added it to the page */ (document.getElementById("time-hud"));
            $("#canvas").bind("contextmenu", function () {
                return false;
            });
            $(document).on("mouseup", ".btn", /** @this {HTMLElement} */ function () {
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
                    var t = /** @type {HTMLElement | null} an element when it has classList (checked next) */ (ev.target);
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
                var rs = null;
                $("input[type='range']").each(/** @this {HTMLElement} */ function () { if (!rs) rs = $(this).data('plugin_rangeslider') || null; });
                var P = rs && Object.getPrototypeOf(rs);
                if (!P || P._lmScaleFix || typeof P.getRelativePosition !== 'function' || typeof P.getPositionFromNode !== 'function') return;
                P._lmScaleFix = true;
                var rel0 = P.getRelativePosition, node0 = P.getPositionFromNode;
                var dimOf = /** @param {LmRangeSlider} s */ function (s) { return s.DIMENSION === 'height' ? 'Height' : 'Width'; };
                /* screen pixels per unscaled pixel of the track, and the track's start on screen */
                var scaleOf = /** @param {LmRangeSlider} s */ function (s) {
                    var r = s.$range && s.$range[0];
                    if (!r || !r.getBoundingClientRect) return null;
                    var b = r.getBoundingClientRect(), d = dimOf(s), o = r['offset' + d];
                    var k = o > 0 ? b[d.toLowerCase()] / o : 1;
                    return Math.abs(k - 1) < 0.001 || !(k > 0) ? null : { k: k, start: b[s.DIRECTION === 'top' ? 'top' : 'left'] };
                };
                P.getRelativePosition = /** @this {LmRangeSlider} */ function () {
                    var v = rel0.apply(this, arguments), sc = scaleOf(this);
                    return sc ? v / sc.k : v;
                };
                /* used for the knob: the track's start plus the knob's distance from it in unscaled pixels */
                P.getPositionFromNode = /** @this {LmRangeSlider} @param {HTMLElement | null} n */ function (n) {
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

        },
        switchMenuTabs(t, e) {
            var i = t.parent();
            if ('menu-panel' === e) {
                if (t.hasClass('hotkeys-link')) return;
                i.hasClass('profile-tab') && this.setBlockPopups();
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
                try {
                    $('.menu-panel').not(o).stop(true, true).css('display', 'none');
                } catch (error) { }
            }
            try {
                $(o).stop(true).fadeIn(1000);
            } catch (error) { }
            ogarhusettings();
            //ogarhusettingsImportExportMobile();
            $('.submenu-panel').perfectScrollbar('update');
        },
        getDefaultSettings() {
            //this.noSkins = $("#noSkins").prop("checked");
            //this.noColors = $("#noColors").prop("checked");
            this.skipStats = $("#skipStats").prop("checked");
            this.noSkins = !!defaultmapsettings.noSkins;
            LM.showCustomSkins = !defaultmapsettings.noSkins;
            LM.showCustomSkin = !defaultmapsettings.noSkins;
            if (null !== window.localStorage.getItem("scale_setting")) {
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
            if (null !== window.localStorage.getItem("location")) {
                this.region = /** @type {string} checked above (not null) */ (window.localStorage.getItem("location"));
                $("#region").val(this.region);
                if (window.MC && window.MC.setRegion) window.MC.setRegion(this.region)
            } else {
                this.region = $("#region").val()
            }
            this.setParty();
            if (":party" === this.gameMode && window.location.hash) $("#join-party-btn-2").click();
            Array.prototype.slice.call(document.querySelectorAll(".js-switch-vanilla")).forEach(function (remove) {
                new Switchery(remove, {
                    "color": defaultSettings.menuMainColor,
                    "size": "small"
                });
            });
            $("#nick").val(ogarcopythelb.nick).blur();
            /* #noNames is now the LM "No names" switch (not the inverted vanilla "Show names") */
            $("#noNames").prop("checked", !!defaultmapsettings.noNames);
            $("#showMass").prop("checked", defaultmapsettings.showMass);
            this.unlockButtons();
            this.setAutoResp();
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
        setStreamMode() {
            if (defaultmapsettings.streamMode) {
                /** @type {LmSettingsByName} a flag of setStreamMode on the settings object, no setting */ (defaultmapsettings).streamModeFlag = true;
                $("#stream-mode").addClass("ogicon-eye-blocked");
                //$("#clantag, #nick, #party-token").addClass("stream-mode");
                $("#clantag, #nick, #skin").foggy();
            }
            else {
                $("#stream-mode").removeClass("ogicon-eye-blocked");
                if (/** @type {LmSettingsByName} */ (defaultmapsettings).streamModeFlag) {
                    /** @type {LmSettingsByName} */ (defaultmapsettings).streamModeFlag = null;
                    //$("#clantag, #nick, #party-token").removeClass("stream-mode");
                    $("#clantag, #nick, #skin").foggy(false);
                }
            }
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
         * in Battle Royale stays. Shown and hidden at once (no queued fades). */
        _lmQuickIds: { menu: ['#quick-menu', '.quick.quick-menu'], bots: ['#quick-bots', '.quick.quick-bots'], br: ['#quick-br', '.quick.quick-br'] },
        /* the open HUD: 'menu', 'bots', 'br' or null */
        quickOpenPanel() {
            var s = defaultmapsettings;
            return this._lmQuickBR ? 'br' : s.showQuickBots ? 'bots' : s.showQuickMenu ? 'menu' : null;
        },
        applyQuickPanels() {
            var s = defaultmapsettings, ids = this._lmQuickIds;
            if (this._lmQuickBR) { s.showQuickMenu = false; s.showQuickBots = false; }
            else if (s.showQuickMenu && s.showQuickBots) s.showQuickBots = false;
            /* the bots panel only with its button: one saved open (a profile, an imported setting)
               stays closed and its flag off while the button is hidden */
            if (s.showQuickBots && !this._lmQuickBotsShown()) { s.showQuickBots = false; this.saveSettings(s, 'ogarioSettings'); }
            var open = this.quickOpenPanel();
            for (var k in ids) {
                $(ids[k][0]).stop(true, true).toggle(open === k);
                $(ids[k][1]).toggleClass('lm-quick-on', open === k);
            }
            /* the bots panel's players line is written while it is open only: fresh when it opens */
            if (open === 'bots' && typeof window._lmBotsServerPlayersRefresh === 'function') window._lmBotsServerPlayersRefresh();
        },
        /* open one HUD ('menu', 'bots', 'br') or none (null); the flags are saved when they change */
        setQuickPanel(which) {
            var s = defaultmapsettings, before = !!s.showQuickMenu + ',' + !!s.showQuickBots;
            s.showQuickMenu = which === 'menu';
            s.showQuickBots = which === 'bots';
            this._lmQuickBR = which === 'br';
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
        _lmQuickBefore(value) {
            try {
                if (value === undefined) { var v = localStorage.getItem('lmQuickBeforeBR'); return v === null ? undefined : v; }
                if (value === null) localStorage.removeItem('lmQuickBeforeBR');
                else localStorage.setItem('lmQuickBeforeBR', value);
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
        syncQuickPanels() {
            var lm = window.legendmod, agar = !!(lm && lm.integrity), known = !!(lm && lm.ws);
            var inBR = agar && known && lm.gameMode === ':battleroyale';
            var bots = this._lmQuickBotsShown();
            /* no cache: it runs on events only, and a button made after an earlier sync gets its state too */
            $('.quick.quick-bots.ogicon-trophy').toggle(bots);
            $('.quick.quick-br').toggle(inBR);
            if (known && inBR !== this._lmQuickInBR) this._lmQuickSwitchBR(inBR);
            if (known && !inBR && this._lmQuickBR) this.setQuickPanel(null);
            /* a hidden button: its panel is closed too (also after a settings import or a profile) */
            if (!bots && defaultmapsettings.showQuickBots) {
                defaultmapsettings.showQuickBots = false;
                this.saveSettings(defaultmapsettings, 'ogarioSettings');
                this.applyQuickPanels();
            }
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
        setShowSkinsPanel() {
            if (typeof this._lmCloseMbSlotMenu === 'function') this._lmCloseMbSlotMenu();
            if (defaultmapsettings.showSkinsPanel) {
                $("#skins-panel").fadeIn(500);
            } else {
                $("#skins-panel").fadeOut(500);
            }
        },
        unlockButtons() {
            $('.btn-play, .btn-play-guest, .btn-login-play, .btn-spectate').prop('disabled', false);
            /* not while the server does not work */
            if (typeof lmPlayGate === 'function') lmPlayGate(true);
        },
        setMainButtons() {
            var app = this;
            /** @param {unknown} u */
            var _elHost = function (u) {
                var s = typeof u === "string" ? u.trim() : "", h = "", parsed = false;
                if (!s) return false;
                if (typeof URL === "function") {
                    try {
                        var p = new URL(/^[a-z][a-z0-9+.-]*:\/[/]/i.test(s) ? s : (s.indexOf("//") === 0 ? "wss:" + s : "wss://" + s));
                        if (typeof p.hostname === "string") { parsed = true; h = p.hostname.toLowerCase().replace(/\.$/, ""); }
                    } catch (e) { parsed = true; }
                }
                if (!parsed) h = s.replace(/^(?:[a-z][a-z0-9+.-]*:)?\/[/]/i, "").split(/[\\\/?#]/)[0].replace(/^.*@/, "").replace(/:\d+$/, "").toLowerCase().replace(/\.$/, "");
                return h === "legendmod.ml" || h.slice(-13) === ".legendmod.ml" || h === "expanding.land" || h.slice(-15) === ".expanding.land";
            };
            $(document).on("click", ".btn-play", /** @this {HTMLElement} */ function () {
                /* Toast buttons reuse these classes for styling; they are not the menu buttons. */
                if ($(this).closest('#toast-container, .toast').length) return;
                var _lmConn = window.legendmod || {}; var isLegend = _lmConn.serverType === "expandingland" || !!_lmConn.isLegendWorld || _elHost(app.ws);
                /* app.play is the play() method; the alive flag lives on legendmod.play */
                if (isLegend && _lmConn.play === true) {
                    app.hideMenu();
                    return;
                }
                app.onPlay();
            });
            $(document).on("click", ".btn-play-guest", /** @this {HTMLElement} */ function () {
                /* Toast buttons reuse these classes for styling; they are not the menu buttons. */
                if ($(this).closest('#toast-container, .toast').length) return;
                var _lmConn = window.legendmod || {}; var isLegend = _lmConn.serverType === "expandingland" || !!_lmConn.isLegendWorld || _elHost(app.ws);
                /* app.play is the play() method; the alive flag lives on legendmod.play */
                if (isLegend && _lmConn.play === true) {
                    app.hideMenu();
                    return;
                }
                app.onPlay();
            });
            if ($(".btn-full-map-spec").length === 0) {
                /* World Spectate — same inline style as .btn-spectate needs:
                 * width:100% + margin overrides required by the parent container. */
                $(".btn-spectate").after('<button class="btn btn-warning btn-full-map-spec btn-needs-server" style="display:none; width:100%; margin-left:0; margin-top:2px; margin-bottom:5px;" ' + _lmG1a('title', 'game1.menu.worldSpectate') + '>' + _lmG1s('game1.menu.worldSpectate') + '</button>');

                /* Show/hide World Spectate button reactively as the user types the server URL.
                 * The connect() handler only fires after connecting — this runs immediately
                 * so the button is visible as soon as a LegendWorld URL is in the field. */
                /** @param {LmJq} $btn */
                function _applyWorldSpecStyle($btn) {
                    /* Match height of native Spectate button (tall due to glyphicon line-height) */
                    var specH = $(".btn-spectate").outerHeight();
                    $btn.html(_lmG1s('game1.menu.worldSpectate'))
                        .attr("title", lmT('game1.menu.worldSpectate')).attr("data-i18n-title", 'game1.menu.worldSpectate')
                        .attr("data-original-title", lmT('game1.menu.worldSpectate'));
                    if (specH && specH > 0) {
                        $btn.css({ "height": specH + "px", "line-height": specH + "px", "padding-top": "0", "padding-bottom": "0" });
                    }
                }
                function updateWorldSpecButton() {
                    /* Check URL field AND already-connected server type.
                     * This ensures the button appears on auto-connect from
                     * expanding.land even when the URL field is empty. */
                    /** @param {unknown} u */
                    var _isElAddr = function (u) {
                        var s = typeof u === "string" ? u.trim() : "", h = "", parsed = false;
                        if (!s) return false;
                        if (typeof URL === "function") {
                            try {
                                var p = new URL(/^[a-z][a-z0-9+.-]*:\/[/]/i.test(s) ? s : (s.indexOf("//") === 0 ? "wss:" + s : "wss://" + s));
                                if (typeof p.hostname === "string") { parsed = true; h = p.hostname.toLowerCase().replace(/\.$/, ""); }
                            } catch (e) { parsed = true; }
                        }
                        if (!parsed) h = s.replace(/^(?:[a-z][a-z0-9+.-]*:)?\/[/]/i, "").split(/[\\\/?#]/)[0].replace(/^.*@/, "").replace(/:\d+$/, "").toLowerCase().replace(/\.$/, "");
                        return h === "legendmod.ml" || h.slice(-13) === ".legendmod.ml" || h === "expanding.land" || h.slice(-15) === ".expanding.land";
                    };
                    /* the server boxes: the address (#server-ws) and the token / link one types (#server-token) */
                    var isEl = _isElAddr($("#server-ws").val()) || _isElAddr($("#server-token").val())
                        /* the connected server type and address are on legendmod (application has neither) */
                        || legendmod.serverType === "expandingland"
                        || _isElAddr(legendmod.ws);
                    if (isEl) {
                        var $btn = $(".btn-full-map-spec");
                        _applyWorldSpecStyle($btn);
                        $btn.show();
                    } else {
                        $(".btn-full-map-spec").hide();
                    }
                }
                /* Expose so onOpen() can trigger after auto-connect */
                window._lwUpdateWorldSpecBtn = updateWorldSpecButton;
                /* React to typing in the URL field */
                $(document).on("input change", "#server-ws, #server-token", updateWorldSpecButton);
                /* Also check once right now in case URL is already pre-filled */
                setTimeout(updateWorldSpecButton, 300);
            }
            $(document).on("click", ".btn-full-map-spec", function () {
                /** @param {unknown} u */
                var _isElSpecHost = function (u) {
                    var s = typeof u === "string" ? u.trim() : "", h = "", parsed = false;
                    if (!s) return false;
                    if (typeof URL === "function") {
                        try {
                            var p = new URL(/^[a-z][a-z0-9+.-]*:\/[/]/i.test(s) ? s : (s.indexOf("//") === 0 ? "wss:" + s : "wss://" + s));
                            if (typeof p.hostname === "string") { parsed = true; h = p.hostname.toLowerCase().replace(/\.$/, ""); }
                        } catch (e) { parsed = true; }
                    }
                    if (!parsed) h = s.replace(/^(?:[a-z][a-z0-9+.-]*:)?\/[/]/i, "").split(/[\\\/?#]/)[0].replace(/^.*@/, "").replace(/:\d+$/, "").toLowerCase().replace(/\.$/, "");
                    return h === "legendmod.ml" || h.slice(-13) === ".legendmod.ml" || h === "expanding.land" || h.slice(-15) === ".expanding.land";
                };
                var connUrl = legendmod.ws || (typeof app.ws === "string" ? app.ws : "") || "";
                /* the connection now is Expanding Land (as updateWorldSpecButton tells it) */
                var connEl = legendmod.serverType === "expandingland" || app.serverType === "expandingland" || _isElSpecHost(connUrl);
                var typedTok = String($("#server-token").val() || "");
                /* the address typed in the server box, or a server address typed in the token box */
                var typed = String($("#server-ws").val() || "") || (/^wss?:\/\//.test(typedTok) ? typedTok : "");
                /* connected elsewhere (agar.io): the Expanding Land address typed, joined below
                 * (the connected server's address is not Legend: the click did nothing) */
                var gameUrl = connEl ? (connUrl || typed) : (_isElSpecHost(typed) ? typed : "");

                if (!connEl && !gameUrl) {
                    return;
                }

                if (!gameUrl) {
                    gameUrl =
                        "wss://ffa.legendmod.ml:8080";
                }

                app.hideMenu();

                if (
                    connEl &&
                    legendmod.isSocketOpen() &&
                    legendmod._lmConnIs('live')
                ) {
                    legendmod._worldSpectatePending =
                        false;

                    legendmod._worldSpectatePendingUrl =
                        null;

                    legendmod.sendAction(
                        55
                    );
                    legendmod._isWorldSpectating = true;
                    /* World Spectate is its own mode: a free spectate before it is over (the next Q
                     * goes to the follow camera, sendFreeSpectate), and its follows stop */
                    legendmod.isFreeSpectate = false;
                    legendmod._worldSpecPanX = 0;
                    legendmod._worldSpecPanY = 0;
                } else {
                    legendmod._worldSpectatePending =
                        true;

                    legendmod._worldSpectatePendingUrl =
                        gameUrl;

                    var gameSocket =
                        legendmod.socket;

                    /* not on Expanding Land now: the typed server replaces the connection */
                    if (
                        !connEl ||
                        !gameSocket ||
                        gameSocket.readyState ===
                        WebSocket.CLOSING ||
                        gameSocket.readyState ===
                        WebSocket.CLOSED
                    ) {
                        if (window._lmIsRoomUrl && window._lmIsRoomUrl(gameUrl)) {
                            legendmod._worldSpectatePending = false;
                            legendmod._worldSpectatePendingUrl = null;
                            if (typeof window._lmRoomOpen === 'function') window._lmRoomOpen('rejoin');
                        } else
                        core.connect(
                            gameUrl
                        );
                    }
                }

                /* agar.io's own key handler is not installed (window.addKeyListeners below spectateBlind) */

                if (
                    defaultmapsettings.autoHideFood &&
                    ogario.showFood
                ) {
                    /* only food that is shown: food the player hid stays his (setShowFood) */
                    ogario.showFood =
                        false;
                    ogario._lmFoodAutoHid = true;
                }
            });
            $(document).on("click", ".btn-spectate", /** @this {HTMLElement} */ function () {
                /* Toast buttons reuse these classes for styling; they are not the menu buttons. */
                if ($(this).closest('#toast-container, .toast').length) return;
                app.onSpectate();
            });
            $(document).on("click", "#create-party-btn-2", function () {
                app.onCreate();
            });
            $(document).on("click", "#join-party-btn-2", function () {
                _lmTokenBoxDone('#party-token, .party-token');
                app.skipServerData = true;
                app.joinParty();
                app.onJoin();
            });
            $("#closePartyAlert").click(function () {
                $("#helloContainer").attr("data-party-state", "0");
                //$("#helloContainer").attr("data-party-state", "6");
            })
            $(document).on("click", "#statsContinue2", function () {
                var _lmConn = window.legendmod || {}; var isLegend = _lmConn.serverType === "expandingland" || !!_lmConn.isLegendWorld || _elHost(app.ws);
                /* a server that does not work: back to the menu, where Play says why it waits */
                if (isLegend && !(typeof lmPlayGate === 'function' && lmPlayGate(false))) {
                    // On private LW server: spawn and hide menu, same as spectate hides it
                    app.onPlay();
                } else {
                    $("#stats, #main-panel").toggle();
                }
            });
        },
        /* ─── §4.8 Game Flow ─── */
        play() {
            if (window.noOgarioSocket) {
                console.log('New Socket 3 data sent');
                if (window.noOgarioSocket) {
                    //Socket3.send(JSON.stringify({ com: "sendPlayerSkinURL", nick: ogarcopythelb.nick, token: application.serverToken, tag: ogarcopythelb.clanTag, skin: ogarcopythelb.skinURL, color: ogarcopythelb.color, id: customLMID, x: application.getPlayerX(), y: application.getPlayerY(), mass: legendmod.playerMass}));
                    /* where you are and that player's mass (lmMyPosition, as sendSocket3Position), not
                     * the camera; the frame of getPlayerX/Y (mapOffsetX/Y added) */
                    var _lmMe = typeof lmMyPosition === 'function' ? lmMyPosition() : null;
                    var temp = {
                        com: "sendPlayerSkinURL",
                        nick: ogarcopythelb.nick,
                        token: application.serverToken,
                        tag: ogarcopythelb.clanTag,
                        skin: ogarcopythelb.skinURL,
                        color: ogarcopythelb.color,
                        //id: customLMID,
                        //id: application.playerID,
                        id: window.unescape(window.encodeURIComponent(application.lastSentNick)),
                        x: _lmMe ? _lmMe.x + ogario.mapOffsetX : application.getPlayerX(),
                        y: _lmMe ? _lmMe.y + ogario.mapOffsetY : application.getPlayerY(),
                        mass: _lmMe ? _lmMe.mass : application.getMass()
                    };
                    if (Socket3 && Socket3.readyState === 1) {
                        Socket3.send(JSON.stringify({
                            //"toH": "legendmod",
                            "toH": $("#server-token").val() + "3",
                            "msg": temp
                        }));
                    }

                }
            }
            this.setPlayerSettings();
            this.setParty();
            if (this.isSocketOpen()) this.sendPartyData();
            else {
                this.connect();
                var app = this;
                setTimeout(function () {
                    app.sendPartyData();
                }, 1000);
            }
        },
        onPlay() {
            //                this.play(), this.hideMenu(), window.addKeyListeners && window.addKeyListeners(), defaultmapsettings.autoHideFood && (i.showFood = true), window['ga'] && window['ga']('create', 'UA-92655864-7', 'auto', 'ogarioTracker'), window['ga'] && window['ga']('ogarioTracker.send', 'pageview');

            /* ── Grey-cell fix: spawn transit gate ──
             * The server does NOT send ClearAll (opcode 0x12) during
             * World-Spectate → Play because that triggers a client reconnect.
             * Instead it sets force_full_diff on the next tick.  But between
             * clicking Play and receiving opcode 32 (spawn), regular cell
             * updates (opcode 16) can inject stale spectate-viewport cells
             * that appear grey (no color data in UPDATE-only records).
             *
             * Fix: gate all opcode-16 processing until opcode 32 arrives.
             * At opcode-32 time we flush everything, so the very next
             * cell update (the server's force_full_diff) starts from a
             * clean slate with full ADD records including color/skin/name.
             *
             * Only for a dead player on Expanding Land (or in World Spectate):
             * on other servers, or when Play is pressed while alive, no
             * opcode 32 may follow, and the gate would blank the world for 3s.
             * Never in a replay: Play spawns nobody there, and the gate emptied
             * the replayed world and dropped its cell updates (opcode 16) for 3s. */
            var _lmIsLegend = legendmod.serverType === "expandingland" || !!legendmod.isLegendWorld || (typeof this.ws === "string" && (/** @param {string} u */ function (u) {
                var s = u.trim(), h = "", parsed = false;
                if (!s) return false;
                if (typeof URL === "function") {
                    try {
                        var p = new URL(/^[a-z][a-z0-9+.-]*:\/[/]/i.test(s) ? s : (s.indexOf("//") === 0 ? "wss:" + s : "wss://" + s));
                        if (typeof p.hostname === "string") { parsed = true; h = p.hostname.toLowerCase().replace(/\.$/, ""); }
                    } catch (e) { parsed = true; }
                }
                if (!parsed) h = s.replace(/^(?:[a-z][a-z0-9+.-]*:)?\/[/]/i, "").split(/[\\\/?#]/)[0].replace(/^.*@/, "").replace(/:\d+$/, "").toLowerCase().replace(/\.$/, "");
                return h === "legendmod.ml" || h.slice(-13) === ".legendmod.ml" || h === "expanding.land" || h.slice(-15) === ".expanding.land";
            })(this.ws));
            var _lmInReplay = String(legendmod.ws || '').indexOf('replay') !== -1;
            if (!_lmInReplay && !legendmod.play && (_lmIsLegend || legendmod._isWorldSpectating)) {
                legendmod._spawnTransitGate = true;
                /* Keep the multibox/spectator units' cells (spectator > 0): their sockets are not
                 * respawning, and wiping them made a living unit look dead (playerCellsMulti stale). */
                legendmod.cells = lmIdxFilter(legendmod.cells, '_cellsIdx', function (c) { return c && c.spectator > 0; });
                /** @type {Record<string, LmCell>} */
                var _lmKeptCells = {};
                for (var _lmK in legendmod.indexedCells) {
                    if (legendmod.indexedCells[_lmK] && legendmod.indexedCells[_lmK].spectator > 0) _lmKeptCells[_lmK] = legendmod.indexedCells[_lmK];
                }
                legendmod.indexedCells = _lmKeptCells;
                legendmod.removedCells = [];
                legendmod.food = lmIdxClear(legendmod.food, '_foodIdx');
                if (typeof lmFoodRebuild === 'function') lmFoodRebuild(); /* the units' pellets stay in the food list, the main socket's go */
                /* the units' viruses stay listed (spect.js lists a virus once, when it is added) */
                legendmod.viruses = lmIdxFilter(legendmod.viruses, '_virusIdx', function (c) { return c && c.spectator > 0; });
                legendmod.playerCells = lmIdxClear(legendmod.playerCells, '_playerIdx');
                if (legendmod._cellsDirty !== undefined) legendmod._cellsDirty = true;

                /* Safety timeout: auto-clear the gate after 3s in case the server
                 * never responds with opcode 32 (e.g. spawn failure, packet loss).
                 * Without this, a failed spawn would permanently block cell updates.
                 * A refused join (room full, join throttle, failed spawn: no opcode 32) let the
                 * server re-send its view under the gate, which dropped it: the server counts
                 * those cells as known and sends no pellet, virus or still mass again. Still
                 * dead on the same socket, the timer asks Expanding Land for a resync (opcode
                 * 206: ClearAll, the border and every cell added again). */
                if (legendmod._spawnGateTimer) clearTimeout(legendmod._spawnGateTimer);
                var _lmGateSocket = legendmod.socket;
                legendmod._spawnGateTimer = setTimeout(function () {
                    var _lmGateWasOn = !!legendmod._spawnTransitGate;
                    legendmod._spawnTransitGate = false;
                    legendmod._spawnGateTimer = null;
                    if (_lmGateWasOn && !legendmod.play && _lmGateSocket && legendmod.socket === _lmGateSocket &&
                        String(legendmod.ws || '').indexOf('replay') === -1) application.sendResyncRequest();
                }, 3000);
            }

            this.play();
            this.hideMenu();
            /* agar.io's own key handler is not installed (window.addKeyListeners below spectateBlind) */
            /* the food Auto hide food hid comes back; food the player hid himself stays hidden */
            if (defaultmapsettings.autoHideFood && ogario._lmFoodAutoHid) {
                ogario.showFood = true
                ogario._lmFoodAutoHid = false;
            };

        },
        onSpectate() {
            /* Spectating needs the main socket's cell updates (see onPlayerDeath). */
            window.mainPlayerDeadMbActive = false;
            this.onJoin();
            this.sendPlayerJoin();
            this.hideMenu();
            /* agar.io's own key handler is not installed (window.addKeyListeners below spectateBlind) */
            if (defaultmapsettings.autoHideFood && ogario.showFood) {
                ogario.showFood = false;
                ogario._lmFoodAutoHid = true;
            }
        },
        join() {
            this.setParty();
            this.setPlayerSettings();
            this.sendPartyData();
            this.sendPlayerDeath();
        },
        onJoin() {
            this.setParty();
            if (this.isSocketOpen()) this.join();
            else {
                this.connect();
                var app = this;
                setTimeout(function () {
                    app.join();
                    app.sendPlayerJoin();
                }, 1000);
            }
        },
        create() {
            this.setParty()
            if (this.partyToken) {
                this._lmCreateTries = 0;
                this.onJoin();
                return;
            }
            /* One pending poll at a time, and give up after ~10 s without a party token. */
            if ((this._lmCreateTries = (this._lmCreateTries || 0) + 1) > 100) {
                this._lmCreateTries = 0;
                return;
            }
            var app = this;
            clearTimeout(this._lmCreateTimer);
            this._lmCreateTimer = setTimeout(function () {
                app.create();
            }, 100);
        },
        onCreate() {
            this._lmCreateTries = 0;
            this.create();
        },
        onPlayerSpawn() {
            /* a spawn Replay Studio handles again to rebuild (lmReplayChatCut): the playing state
             * only, no spawn handling, effects, events or retries */
            if (window._lmReplayQuiet) { ogario.play = true; this._lmLastDeathAt = 0; return; }
            ogario.play =
                true;
            /* a new life: its death must be handled even within 3 s of the previous one
             * (the 3 s window only merges the two reports of the SAME death; a spawn-kill
             * got no death handling: no auto-respawn, no menu) */
            this._lmLastDeathAt = 0;
            if (window.legendmod) legendmod._lmKiller = null;
            if (window.legendmod) { legendmod._lmSpecLb = null; legendmod._lmSpecCell = null; }
            if (!this._lmLifeStartAt) { this._lmLifeStartAt = Date.now(); this._lmMassHist = []; this._lmMassStride = 1; this._lmMassAcc = 0; this._lmMassAccN = 0; }
            /* the previous life's time alive is over: this one counts from its first own cell */
            if (window.legendmod && legendmod._lmAliveEnd) lmTimeAlive(legendmod, -1);

            /* The Game Over card (screen centre, top z-index) took the mouse and stayed for 12 s
             * after a quick respawn. Keep it readable but let the mouse through to the game (its
             * close button stays clickable) and close it 3 s after spawning. It belongs to the
             * protocol object (window.legendmod.showSessionStats), whose timer is replaced here. */
            var _lmGoCard = document.getElementById('lm-gameover-modal');
            if (_lmGoCard) {
                _lmGoCard.style.pointerEvents = 'none';
                var _lmGoX = document.getElementById('lm-go-close');
                if (_lmGoX) _lmGoX.style.pointerEvents = 'auto';
                if (window.legendmod) {
                    if (window.legendmod._gameOverDismissTimer) clearTimeout(window.legendmod._gameOverDismissTimer);
                    window.legendmod._gameOverDismissTimer = setTimeout(function () {
                        window.legendmod._gameOverDismissTimer = null;
                        var _lmGoNow = /** @type {HTMLElement} null is not _lmGoCard (compared next) */ (document.getElementById('lm-gameover-modal'));
                        if (_lmGoNow === _lmGoCard && _lmGoNow.parentNode) {
                            _lmGoNow.style.transition = 'opacity .3s';
                            _lmGoNow.style.opacity = '0';
                            setTimeout(function () { if (_lmGoNow.parentNode) _lmGoNow.parentNode.removeChild(_lmGoNow); }, 350);
                        }
                    }, 3000);
                }
            }


            /*
             * NEW EXPANDING LAND LIFE
             *
             * Never carry the previous death's visual, modal or UI lock
             * into the next spawn.
             */
            if (
                typeof legendmod !==
                    'undefined' &&
                legendmod &&
                _isExpandingLandClient(
                    legendmod
                )
            ) {
                window
                    ._elDeathUiLockedUntil =
                    0;


                window
                    ._elPendingGameSessionStats =
                    null;


                window
                    ._elPendingGameSessionStatsForced =
                    false;


                /*
                 * A new life invalidates any Game Stats callback
                 * belonging to the previous death.
                 */
                if (
                    window
                        ._elGameOverStatsTimer
                ) {
                    clearTimeout(
                        window
                            ._elGameOverStatsTimer
                    );


                    window
                        ._elGameOverStatsTimer =
                        null;
                }


                _elDeathVisual =
                    null;




                if (
                    window.drawRender &&
                    window.drawRender
                        .overlayCanvas
                ) {
                    window
                        .drawRender
                        .overlayCanvas
                        .style
                        .display =
                        'none';
                }
            }


            window.mainPlayerDeadMbActive =
                false; // Re-enable main client cell updates
            if (ogario.playerColor) {
                this._lmSpawnTries = 0;
                this.sendPlayerSpawn();
                if (!ogarcopythelb.skinURL) this.clearOwnCustomSkin(ogarcopythelb.nick, ogario.playerColor);
                if (!(defaultmapsettings.ownVanillaSkin && (!ogarcopythelb.skinURL || ogarcopythelb.skinURL === ''))) {
                    this.cacheCustomSkin(ogarcopythelb.nick, ogario.playerColor, ogarcopythelb.skinURL);
                }
            } else {
                /* Wait for the first own cell (playerColor), but stop after a death or ~5 s. */
                const app = this;
                const spawnGen = app._lmSpawnGen || 0;
                app._lmSpawnTries = (app._lmSpawnTries || 0) + 1;
                if (app._lmSpawnTries > 50) {
                    app._lmSpawnTries = 0;
                    return;
                }
                setTimeout(() => {
                    if ((app._lmSpawnGen || 0) !== spawnGen) return;
                    app.onPlayerSpawn();
                }, 100);
                return;
            }
            if (window.LMEvents._has('spawn') && this._lmEvSpawnLife !== this._lmLifeStartAt) {
                this._lmEvSpawnLife = this._lmLifeStartAt;
                window.LMEvents.emit('spawn', { time: Date.now() });
            }
            /* P1's life for the multibox player events (once per life, LM._lmLife) */
            if (typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerSpawned', window.legendmod);
            if (window._lmRecLive && this._lmRecSpawnLife !== this._lmLifeStartAt) {
                this._lmRecSpawnLife = this._lmLifeStartAt;
                window._lmRecEv('s', 0);
            }
            LegendModSpawn();


            /*
             * ============================================================
             * DO NOT START THE SERVER-JOIN WORLD ENTRANCE HERE
             * ============================================================
             *
             * The original working server-join effect is already triggered
             * by the LW beacon.
             *
             * Keep only the separate player-centered spawn burst here,
             * exactly as the working morning version did.
             */


            /* Expanding Land: trigger spawn burst animation, at P1's own centre (lmPlayerPoint(true),
             * in the frame of getPlayerX/Y: mapOffsetX/Y added), not getPlayerX/Y: that is the
             * camera, which with "View on middle of the players" sits between the players */
            if (typeof drawRender !== 'undefined' && drawRender.triggerSpawnEffect) {
                var _app = this;
                var _lmSpawnPt = function () {
                    var p = typeof lmPlayerPoint === 'function' ? lmPlayerPoint(true, false, { x: 0, y: 0, mass: 0 }) : null;
                    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return { x: p.x + (ogario.mapOffsetX || 0), y: p.y + (ogario.mapOffsetY || 0) };
                    return { x: _app.getPlayerX ? _app.getPlayerX() : 0, y: _app.getPlayerY ? _app.getPlayerY() : 0 };
                };
                var _spawnAt = _lmSpawnPt();
                /* Position may be 0 on first frame — retry after a short delay */
                if (_spawnAt.x === 0 && _spawnAt.y === 0) {
                    setTimeout(function () {
                        var at = _lmSpawnPt();
                        drawRender.triggerSpawnEffect(at.x, at.y, ogario.playerColor || '#00ccff');
                    }, 150);
                } else {
                    drawRender.triggerSpawnEffect(_spawnAt.x, _spawnAt.y, ogario.playerColor || '#00ccff');
                }
            }

            // Force re-register skins for main player and all multibox profiles on spawn
            var self = this;
            setTimeout(function () {
                // Main player skin
                /* MB-R02: only a skin P1's profile still has (as spect.js case 103): a swap in these
                 * 200 ms gave it to another player, often with the same nick, and P1's cells showed
                 * it by their nick until P1 died (_lmRefreshP1ProfileSkin had cleared it) */
                var _p1Prof = profiles[self.selectedProfile];
                if (ogarcopythelb.nick && ogarcopythelb.skinURL && (!_p1Prof || _p1Prof.skinURL === ogarcopythelb.skinURL)) {
                    self.cacheCustomSkin(ogarcopythelb.nick, ogario.playerColor || '#000000', ogarcopythelb.skinURL);
                    if (typeof core !== 'undefined' && core && typeof core.registerSkin === 'function') {
                        core.registerSkin(ogarcopythelb.nick, null, ogarcopythelb.skinURL, null);
                    }
                }
                // All mbSlots profile skins: the units' (slot 2 on) only by their link, as their
                // cells carry them; under the profile's nick they replaced the main player's skin.
                // P1, P2 and the slots Add Player may open (lmMbCapacity) or open now: a slot above
                // the capacity keeps its profile but plays nobody (a preload, not a participation state)
                if (self.mbSlots) {
                    var _msCap = typeof lmMbCapacity === 'function' ? lmMbCapacity() : 2;
                    for (var _ms = 0; _ms < self.mbSlots.length; _ms++) {
                        if (_ms >= 2 && _ms + 1 > _msCap && !(typeof lmMbPlayers !== 'undefined' && lmMbPlayers && lmMbPlayers.get(_ms + 1))) continue;
                        var _prof = profiles[/** @type {ProfileId} a slot without one (null) finds no profile */ (self.mbSlots[_ms])];
                        if (_ms > 0) {
                            if (_prof && _prof.skinURL && typeof lmPreloadUnitSkin === 'function') lmPreloadUnitSkin(_prof.skinURL);
                            continue;
                        }
                        if (_prof && _prof.nick && _prof.skinURL) {
                            self.cacheCustomSkin(_prof.nick, _prof.color || '#000000', _prof.skinURL);
                            if (typeof core !== 'undefined' && core && typeof core.registerSkin === 'function') {
                                core.registerSkin(_prof.nick, null, _prof.skinURL, null);
                            }
                        }
                    }
                }
            }, 200);
        },
        onPlayerDeath() {
            /* Cancels a pending onPlayerSpawn() retry from this life. */
            this._lmSpawnGen = (this._lmSpawnGen || 0) + 1;
            this._lmSpawnTries = 0;
            /* a death Replay Studio handles again to rebuild (lmReplayChatCut): the playing state
             * only, no death handling, events or respawn */
            if (window._lmReplayQuiet) {
                ogario.play = false; ogario.playerColor = null; ogario.playerMass = 0; ogario.playerScore = 0;
                this._lmLifeStartAt = 0;
                return;
            }
            /* updateCells (last own cell removed) and the official game-over packet
             * (protobuf 62) both report the same death; handle it once. */
            var _lmNow = Date.now();
            if (this._lmLastDeathAt && _lmNow - this._lmLastDeathAt < 3000 && !ogario.play) return;
            this._lmLastDeathAt = _lmNow;
            /* this life's time alive: first own cell to none left (the game-over packet can come
             * before the last cell goes; the life ends here then) */
            var _lmAliveMs = lmTimeAlive(window.legendmod, 0, _lmNow);
            //
            pauseVideos();
            /* a practice arena life (LMexpress/modules/practice.js) is not a game: no session stats,
             * personal bests or match history for it. Nor is a death in a replay (Replay Studio
             * handles it again at every seek and every step played backwards) */
            var _lmPracticeLife = !!(window.LMPractice && window.LMPractice.on) || !!window._lmEvReplayOn;
            /* session summary: this life's best mass and time alive */
            if (!_lmPracticeLife) try { _lmSessionStats({ best: ogario.playerScore, ms: _lmAliveMs }); } catch (e) { }
            if (!_lmPracticeLife) {
                try {
                    this._lmNewBest = _lmPersonalBests({ best: ogario.playerScore, ms: _lmAliveMs });
                    this._lmNewBest.at = Date.now();
                    if ((this._lmNewBest.mass || this._lmNewBest.time) && window.LMEvents._has('personalBest')) {
                        window.LMEvents.emit('personalBest', {
                            time: _lmNow, mass: Math.round(+ogario.playerScore || 0), msAlive: _lmAliveMs,
                            massRecord: !!this._lmNewBest.mass, timeRecord: !!this._lmNewBest.time
                        });
                    }
                    if (window.legendmod && typeof legendmod._lmRefreshBestRow === 'function') legendmod._lmRefreshBestRow();
                } catch (e) { }
            }
            /* match history (every life but practice): one record per life (server host only, no tokens) */
            if (!_lmPracticeLife) {
                try {
                    var _lmMhK = lmKillerShown(_lmNow);
                    _lmMatchHistory(/** @type {LmMatchRecord} P1's record has no slot (none shown) */ ({
                        t: _lmNow,
                        mass: Math.round(+ogario.playerScore || 0),
                        ms: Math.min(_lmAliveMs, 6 * 3600 * 1000),
                        /* mass 0: not known (the recap named another player than _lmKiller) */
                        killer: _lmMhK ? { nick: _lmMhK.nick.slice(0, 40), mass: ~~/** @type {number} ~~null is 0: not known */ (_lmMhK.mass), virus: _lmMhK.virus } : null,
                        server: _lmHostOnly(window.legendmod && legendmod.ws),
                        mode: String(($('#gamemode option:selected').text() || '').trim() || $('#gamemode').val() || '').slice(0, 30)
                    }));
                    _lmMatchHistoryRefreshOpen();
                } catch (e) { }
            }
            if (window._lmRecLive) window._lmRecEv('d', +ogario.playerScore || 0);
            if (window.LMEvents._has('death')) {
                /* unit 0: the main player; scope 'unit' while a multibox unit still lives (no Game
                 * Over: only the main player was lost), 'all' when nothing of ours lives */
                window.LMEvents.emit('death', {
                    time: _lmNow,
                    mass: Math.round(+ogario.playerScore || 0),
                    msAlive: _lmAliveMs,
                    unit: 0,
                    scope: lmDeathScope(0)
                });
            }
            if (typeof lmMbPlayerEvent === 'function') lmMbPlayerEvent('playerDied', window.legendmod, 'death', { mass: Math.round(+ogario.playerScore || 0), msAlive: _lmAliveMs, scope: lmDeathScope(0) });
            /* steering a living multibox unit: Pause, permanent feed and the keys go on with it */
            var _lmSteer = +/** @type {number} +null is 0: the main player */ (window.multiboxPlayerEnabled) ? getActiveSpect(+/** @type {number} */ (window.multiboxPlayerEnabled)) : null;
            var _lmSteerOn = !!(_lmSteer && lmMbAlive(_lmSteer));
            this._lmLifeStartAt = 0;
            ogario.play = false;
            ogario.playerColor = null;
            ogario.foodIsHidden = false;
            ogario.playerMass = 0;
            ogario.playerScore = 0;
            ogario.playerSplitCells = 0;
            if (!_lmSteerOn) this._lmLifeInputEnd();
            //this.showMenu(300);
            this.sendPlayerDeath();
            /* where P1 died (its last own centre), not playerX/Y: the camera, between the players
             * with "View on middle of the players" */
            var _lmDp = (typeof lmPlayerPoint === 'function' && lmPlayerPoint(true, false, { x: 0, y: 0, mass: 0 })) || { x: ogario.playerX, y: ogario.playerY };
            this.updateDeathLocations(_lmDp.x, _lmDp.y);
            this.unlockButtons();
            if (typeof celltimerstop === 'function') celltimerstop();
            if (window.MergeTimerController && typeof window.MergeTimerController.reset === 'function') window.MergeTimerController.reset();

            // Auto-switch to surviving multibox spect if any (only when "Auto-switch focus after death" is on)
            /* also with it off while you already steer a living unit (lmMbSteersLiving: a background
             * death of the main player): that unit keeps the focus and the dead main viewport is
             * flushed the same way, no respawn of the main player behind it (autoResp) */
            if ((defaultmapsettings.mbSwitchAfterDeath || (typeof lmMbSteersLiving === 'function' && lmMbSteersLiving())) && typeof spects !== 'undefined' && spects && spects.length > 0) {
                /* the living unit you control keeps the focus, else the first living unit in slot
                 * order (P2, P3 ...); never a spectator */
                var _lmMbU = typeof lmMbUnits === 'function' ? lmMbUnits() : spects, _lmMbF = getActiveSpect(+/** @type {number} +null is 0: the main player */ (window.multiboxPlayerEnabled) || 0);
                if (lmMbAlive(_lmMbF)) _lmMbU = [/** @type {LmMbUnit} lmMbAlive: not null */ (_lmMbF)];
                /* one that can be steered first (lmMbCanSteer); a living one with its orientation not
                 * verified yet only when no other lives, and it takes the focus once its place is
                 * known (lmMbFocusLater): the focus never goes to a unit the camera and the cursor
                 * cannot place */
                else if (typeof lmMbCanSteer === 'function') _lmMbU = _lmMbU.filter(lmMbCanSteer).concat(_lmMbU.filter(function (u) { return !lmMbCanSteer(u); }));
                for (var _i = 0; _i < _lmMbU.length; _i++) {
                    /* a living unit, never a spectator */
                    if (lmMbAlive(_lmMbU[_i])) {
                        /* multiboxPlayerEnabled is the unit number, not index + 1 (units can be spliced) */
                        if (_lmMbU[_i] === _lmMbF || typeof lmMbCanSteer !== 'function' || lmMbCanSteer(_lmMbU[_i])) lmMbPlayers.selectPlayer(_lmMbU[_i], 'death');
                        else lmMbFocusLater(_lmMbU[_i]);
                        console.log('[MB] Main player died, auto-switched to spect ' + window.multiboxPlayerEnabled);

                        // Flush main client's cells (spectator=0 or undefined) so its dead viewport stops
                        /* Its pellets and viruses go too (as the spawn flush in onPlay): left in LM.food /
                         * LM.viruses without an index entry, the server's later remove records could not
                         * find them (ghosts for good) and a pellet sent again was there twice.
                         * The socket stays open and the server still counts the other cells as ours: it
                         * sends them later as plain updates, without colour or name, so what they were
                         * added with is kept in the connection's cell identities (updateCells _lmIdMem,
                         * kept current while dropped by _lmCellIdentityScan). Expanding Land keeps them
                         * anyway; on agar.io (same record format) they start here. */
                        var _lmIdKeep = legendmod._lmCellIdentity || (legendmod.connectionIntegrity && !legendmod.isLegendWorld ? (legendmod._lmCellIdentity = new Map()) : null);
                        legendmod.playerCells = lmIdxClear(legendmod.playerCells, '_playerIdx');
                        /* an empty entry (null hole) goes with the main connection's cells (it threw here
                         * and the switch to the living unit stopped half way) */
                        legendmod.cells = lmIdxFilter(legendmod.cells, '_cellsIdx', function (c) { return c && c.spectator > 0; });
                        for (var _cid in legendmod.indexedCells) {
                            var _lmDc = legendmod.indexedCells[_cid];
                            if (!_lmDc) { delete legendmod.indexedCells[_cid]; continue; }
                            if (!_lmDc.spectator || _lmDc.spectator === 0) {
                                if (_lmIdKeep && !_lmDc.isFood && !_lmDc.isVirus && !_lmDc.isEjected && !_lmIdKeep.has(+_cid)) {
                                    var _lmDn = _lmDc._lmSrvName || _lmDc.targetNick || '';
                                    _lmIdKeep.set(+_cid, { color: _lmDc.color || null, skin: _lmDc.skin || null, name: _lmDn, named: !!_lmDn });
                                }
                                delete legendmod.indexedCells[_cid];
                            }
                        }
                        legendmod.food = lmIdxClear(legendmod.food, '_foodIdx');
                        if (typeof lmFoodRebuild === 'function') lmFoodRebuild(); /* the units' pellets stay in the food list */
                        /* the units' viruses stay listed (spect.js lists a virus once, when it is added) */
                        legendmod.viruses = lmIdxFilter(legendmod.viruses, '_virusIdx', function (c) { return c && c.spectator > 0; });
                        /* with their slots (_removedIdx): a kept copy with a stale slot never left the list (its
                         * fade end and the hidden-copy clean-up check the slot) */
                        legendmod.removedCells = legendmod.removedCells ? lmIdxFilter(legendmod.removedCells, '_removedIdx', function (c) { return c && c.spectator > 0; }) : [];
                        if (typeof legendmod.clearJellyIndex === 'function') legendmod.clearJellyIndex();
                        if (legendmod._cellsDirty !== undefined) legendmod._cellsDirty = true;
                        // Flag to suppress main client adding spectator cells
                        window.mainPlayerDeadMbActive = true;
                        legendmod._lmMultiCellsSeenAt = Date.now();

                        return; // don't show menu or autoResp
                    }
                }
            }

            // No surviving spects — solo death handling
            this.autoResp();
        },
        /* The life of the player you control ended (the main player's or a multibox unit's,
         * spect.js terminate), or nothing of ours lives any more: Pause (R) and permanent feed end
         * with it and the spectate key handler is set again. Not called while you steer another
         * player that still lives: its Pause, feed and keys go on. Also when that life ends without
         * a death (lost: its socket closed, it was removed, Multibox turned off or the server
         * changed, spect.js terminate / LM._lmMbStop / LM.flushSpecsData): the player the focus
         * moved to does not take them over. A crazy double split's aim lock goes too, and with
         * lost the phone's held Feed (a death ends that one itself, LMmobile.js feedDeath; it
         * would have followed the focus to that player). Held keys and buttons stay held: their
         * actions are bound to the player they started on (window.core.act). */
        _lmLifeInputEnd(lost) {
            /* Pause (R) ends with the life: after a respawn the new cell was still
             * held at the old target, with the pause HUD shown. */
            if (this.pause) {
                this.pause = false;
                ogario.pause = false;
                $('#pause-hud').hide();
            }
            /* Permanent feed (toggle) ends with the life too: it kept ejecting while dead
             * and fed the new cell away right after respawn */
            if (this.feedIntervalPerm) {
                clearTimeout(this.feedIntervalPerm);
                this.feedIntervalPerm = null;
            }
            if (window._lmLockBy) {
                window._lmLockBy = null;
                window.lockPosition = false;
            }
            if (lost === true && typeof window._lmMobileFeedHeld === 'function' && window._lmMobileFeedHeld() && typeof window._lmMobileFeedStop === 'function') {
                try { window._lmMobileFeedStop(); } catch (e) { }
            }
            resetonkeydown();
        },
        /* The player you control changed (lmSetMbUnit: the switch keys, a roster choice, the switch
         * after a death, a removed unit): what is held ends on the player switched away from and
         * nothing of it goes on with the one switched to. As at the end of a life (Pause, permanent
         * feed, the crazy split's aim lock, the phone's held Feed), and the held macro feed and bot
         * feed loops, dance, Limit position, Scan Trick and a running line split. The keys, mouse
         * and pad buttons and the finger stay held (keyBlind, holdActive): that gives no new press,
         * so the action starts on the new player only when pressed again. Split macros and other
         * bound actions are refused by window.core.act / _lmMacroSame (focus). */
        _lmFocusInputEnd() {
            this._lmLifeInputEnd(true);
            if (this.macroFeedActive) {
                this.macroFeedActive = false;
                if (this.macroFeedFrame != null) {
                    window.cancelAnimationFrame(this.macroFeedFrame);
                    this.macroFeedFrame = null;
                }
            }
            if (this.macrobotFeedActive) this.macrobotFeed(false);
            var lm = window.legendmod;
            if (lm) {
                lm.dance = false;
                if (lm.lineSplitActive && typeof lm.stopLineSplit === 'function') lm.stopLineSplit();
                if (lm.scanTrickHeld && typeof lm.setScanTrickHeld === 'function') lm.setScanTrickHeld(false);
            }
            window.followStraight = false;
        },
        findOwnedVanillaSkin() {
            let player, freeImage = '';
            const isFlag = legendflags.includes(LowerCase(ogarcopythelb.nick));
            /* free-skin ids keep their case in the configuration (Pika, Sonic): compared ignoring
             * case, as other cells' names are (vanillaskins). The only own free-skin registration */
            for (player = 0; !isFlag && !freeImage && window.FreeSkins && player < window.FreeSkins.length; player++) {
                if (window.FreeSkins[player] && LowerCase(String(window.FreeSkins[player].id)) === LowerCase(ogarcopythelb.nick)) freeImage = window.FreeSkins[player].image;
            }
            if (isFlag) {
                core.registerSkin(ogarcopythelb.nick, null, _lmSkinRes().flag(LowerCase(ogarcopythelb.nick)), null);
            } else if (freeImage) {
                core.registerSkin(ogarcopythelb.nick, null, _lmSkinRes().vanilla(freeImage), null);
            } else if (!ogarcopythelb.skinURL && (defaultmapsettings.vanillaSkins || defaultmapsettings.ownVanillaSkin) && window.UserVanillaSkin && window.EquippableSkins && !application.customSkinsMap[ogarcopythelb.nick]) {
                //console.log("1. skin_" + window.UserVanillaSkin);
                if (window.UserVanillaSkin.includes("skin_custom")) {
                    application._lmSkinSet(ogarcopythelb.nick, window.UserVanillaSkin + (window.UserVanillaSkin.includes('?') ? '' : '?'), true);
                    application.loadSkin(application.customSkinsCache, window.UserVanillaSkin + (window.UserVanillaSkin.includes('?') ? '' : '?'));
                    //core.registerSkin(ogarcopythelb.nick, null, window.UserVanillaSkin, null);
                    //window.UserVanillaSkin=null;
                } else {
                    var ownSkinKey = '%' + window.UserVanillaSkin;
                    var ownSkinUrl = window.VanillaSkinUrlMap && window.VanillaSkinUrlMap[ownSkinKey];
                    if (ownSkinUrl) {
                        window.lastusednameforskin = ogarcopythelb.nick;
                        application._lmSkinSet(ogarcopythelb.nick, ownSkinUrl, true);
                        application.loadSkin(application.customSkinsCache, ownSkinUrl);
                    }
                }
            } else {
                //console.log('findOwnedVanillaSkin failed execution')				
                if (!window.EquippableSkins && !window.findOwnedVanillaSkinOnce) {
                    window.findOwnedVanillaSkinOnce = true;
                    //console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' findOwnedVanillaSkin: window.EquippableSkins not loaded');
                    setTimeout(function () {
                        application.findOwnedVanillaSkin();
                    }, 4000);
                }
            }
        },
        saveProfileFields() {
            var profile = profiles[this.selectedProfile];
            if (!profile) return;
            var nick = $('#nick').val();
            var tag = $('#clantag').val();
            var skin = $('#skin').val();
            var color = $('#color').val();
            if (typeof nick === 'string') profile.nick = nick;
            if (typeof tag === 'string') profile.clanTag = tag.trim();
            if (typeof skin === 'string') profile.skinURL = this.checkSkinURL(skin.trim());
            if (typeof color === 'string' && 7 === color.length) profile.color = color;
            this.saveSettings(profiles, 'ogarioPlayerProfiles');
        },
        /* Expanding Land: send clan tag to game server via opcode 203 (0xCB),
         * [203][UTF-8 tag bytes][0x00]; server stores it in player->clan_tag.
         * Each connection starts without a tag, so the LW beacon sends it again
         * (onlyIfSet); otherwise the server drops team chat (202) until the next Play. */
        sendElClanTag(onlyIfSet) {
            if (LM.isLegendWorld && legendmod.isSocketOpen()) {
                var tagStr = ogarcopythelb.clanTag || '';
                if (onlyIfSet && !tagStr) return;
                /* Real UTF-8 (was masked to 7 bits, so "Ⓜ" became "B"). The server keeps
                 * 15 bytes; cut on a character boundary so no partial character is sent. */
                var tagBytes = new TextEncoder().encode(tagStr);
                var tagLen = Math.min(tagBytes.length, 15);
                while (tagLen > 0 && tagLen < tagBytes.length && (tagBytes[tagLen] & 0xC0) === 0x80) tagLen--;
                var tagView = legendmod.createView(2 + tagLen);
                tagView.setUint8(0, 203); // opcode 0xCB
                for (var ci = 0; ci < tagLen; ci++) {
                    tagView.setUint8(1 + ci, tagBytes[ci]);
                }
                tagView.setUint8(1 + tagLen, 0); // null terminator
                legendmod.sendMessage(tagView);
            }
        },
        setPlayerSettings() {
            /* Prevent name/skin changes while alive — server ignores the join
             * anyway, but this also prevents the relay/minimap from showing
             * the updated nick to other LM users mid-game. */
            if (ogario.play) return;
            var nick = $('#nick').val();
            var tag = $('#clantag').val();
            var skin = $('#skin').val();
            var color = $('#color').val();
            ogarcopythelb.nick = nick;
            //changed
            ogarcopythelb.clanTag = tag.trim();
            //ogarcopythelb.clanTag = tag.trim() + "@";
            ogarcopythelb.skinURL = this.checkSkinURL(skin.trim());
            if (!ogarcopythelb.skinURL) this.clearOwnCustomSkin(ogarcopythelb.nick, ogario.playerColor);
            if (7 === color.length) {
                ogarcopythelb.color = color;
            }
            if (ogarcopythelb.clanTag.length > 0) {
                ogario.clanTag = ogarcopythelb.clanTag;
            }
            this.sendElClanTag();
            if (profiles[this.selectedProfile]) {
                profiles[this.selectedProfile].nick = ogarcopythelb.nick;
                profiles[this.selectedProfile].clanTag = ogarcopythelb.clanTag;
                profiles[this.selectedProfile].skinURL = ogarcopythelb.skinURL;
                profiles[this.selectedProfile].color = ogarcopythelb.color;
            }
            this.saveSettings(profiles, 'ogarioPlayerProfiles');
            this.findOwnedVanillaSkin();
        },
        /* ─── §4.9 Skin Loading ─── */
        /* ─── §4.9 High-Performance Skin Loading ─── */
    });
    window._lmCore_app_menu = true;
})();
