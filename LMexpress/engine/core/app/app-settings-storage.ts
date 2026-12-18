// @ts-check
/* app-settings-storage.js — Settings persistence (loadSettings, saveSettings, exportSettings).
 * Moved unchanged out of LMexpress/engine/core/app/app-core.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-menu-visibility.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var Settings = window.Settings;

    window._lmMergeDescriptors(application, {
        loadSettings() {
            this._lmSettingsLoadPending = false;
            let rawSettings: unknown = null;
            /* #212 review: the text this load reads (or its migration writes), what a save compares with (lmBagLoad) */
            var _lmRead: { raw: string | null } = { raw: null };
            try { rawSettings = readLocalStorageJSON('ogarioSettings', null, true, _lmRead); }
            catch (e) {
                this._lmSettingsReadBlocked = true;
                console.warn('[LM] Gameplay settings unavailable; persistence paused until reload or explicit import.');
            }

            let settings: LmStoredSettings | null = lmStoredObjectView(rawSettings) && !Array.isArray(rawSettings) ? rawSettings : null;
            /* #212 review: the keys stored before the folds (a key a fold takes out is retired, never written back) */
            var _lmStoredKeys = settings ? Object.keys(settings) : [];
            /* #212: JSON that is no settings object (the defaults replace it at the next save): one raw copy first */
            if (rawSettings !== null && !settings) { try { window.lmUtil.lsKeepBroken('ogarioSettings', (window.lmStore || window.localStorage).getItem('ogarioSettings')); } catch (eKeep) { } }
            /* #264 DCE-03: a saved settings value that is no settings object, and a failed migration below (counts only) */
            if (rawSettings !== null && !settings && typeof window.lmDiagCode === 'function') window.lmDiagCode('caught.settings', 'broken-save', undefined, { stage: 'load', outcome: 'corrupt', obj: 'settings' });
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
                    if (!Object.prototype.hasOwnProperty.call(settings, '_hiDpiOn') && (settings['highDPI'] === false || settings['highDPI'] === 'false')) {
                        // The preset undo copy can explain a deliberately disabled High DPI.
                        var rawUndo = (window.lmStore || window.localStorage).getItem('lmPresetUndo');
                        try { undo = JSON.parse(rawUndo || 'null'); } catch (e) { undo = null; }
                    }
                    /* the old Tools tab button Show / Hide Shortcuts, once (lmFoldShortcutsRow, #203) */
                    var _lmOldRow: string | null = null;
                    if (!Object.prototype.hasOwnProperty.call(settings, 'showShortcuts')) { try { _lmOldRow = (window.lmStore || window.localStorage).getItem('SHOSHOBtn'); } catch (eRow) { } }
                    if (/** @type {number} */ ((/** @type {unknown} */ (((lmFoldLegacySettings(settings, undo))) as unknown)) as number) | /** @type {number} */ ((/** @type {unknown} */ (((lmHudAdoptOld(settings, false, true))) as unknown)) as number) | /** @type {number} */ ((/** @type {unknown} */ (((_lmPerfGone)) as unknown)) as number) | /** @type {number} */ ((/** @type {unknown} */ (((lmFoldShortcutsRow(settings, _lmOldRow))) as unknown)) as number)) {
                        try {
                            var _lmFolded = JSON.stringify(settings);
                            (window.lmStore || window.localStorage).setItem('ogarioSettings', _lmFolded);
                            _lmRead.raw = _lmFolded;
                            /* #264: keep the old performance backup until the migrated settings reach physical storage. */
                            if (window.lmStore && window.lmStore.flush() !== true) _lmMigrationSaved = false;
                        }
                        catch (e) { _lmMigrationSaved = false; }
                    }
                } catch (e) {
                    _lmMigrationSaved = false;
                    this._lmSettingsReadBlocked = true;
                    console.warn('[LM] Gameplay migration unavailable; persistence paused.');
                    if (typeof window.lmDiagCode === 'function') window.lmDiagCode('caught.settings', 'migration', undefined, { stage: 'migrate', outcome: 'error', obj: 'settings' }, undefined, undefined, { error: e });
                }
            }
            if (_lmMigrationSaved) {
                try { ['lmPerfBackup', 'lmPerfDiagPos', 'lmNetHistory'].forEach(function (k) { window.localStorage.removeItem(k); }); } catch (e) { }
            }
            for (const option in defaultmapsettings) {
                if (defaultmapsettings.hasOwnProperty(option)) {
                    /* #232 ARCH-01: through the one validated write (lmSettingWrite, setting-writer.js) as a load:
                     * a stored "false" was truthy and a stored NaN broke the maths, so a value that does not fit
                     * keeps the default; a key a session override holds keeps its forced value unless the
                     * player's stored value changed (STATE-10); the copy on ogario follows */
                    if (settings && Object.prototype.hasOwnProperty.call(settings, option) && lmSettingWrite(option, settings[option], 'load')) continue;
                    /* not stored, refused or kept: the copy on ogario still shows the value in effect */
                    lmSettingMirror(/** @type {LmSettingKey} */ ((option) as LmSettingKey));
                }
            }
            /* the key of the removed stopwatch (the old Tools tab button "Show Timer Calc.") is not used any more */
            if (!this._lmSettingsReadBlocked) { try { window.localStorage.removeItem('TIMEcalBtn'); } catch (eTc) { } }
            /* the loaded values are the ones later changes are compared with (settingsChange) */
            _lmSettingsSeen = null;
            lmSettingsCommit(lmSettingsUserView());
            /* #212: the store and this tab's values as read: what a save compares with (lmBagText); the stored keys
             * this version does not know are written back as they are, those its folds took out are not */
            if (!this._lmSettingsReadBlocked && typeof lmBagLoad === 'function') {
                const _lmKept: LmStoredSettings | null = settings;
                lmBagLoad('ogarioSettings', _lmRead.raw, lmBagRows(lmSettingsUserView()), _lmKept, _lmStoredKeys.filter(function (k) { return !_lmKept || !Object.prototype.hasOwnProperty.call(_lmKept, k); }));
            }
            /* a save with "Renderer: PixiJS" off: the renderer is Automatic now (lmFoldLegacySettings) */
            this._lmRenderBackendNotice(lmRenderBackendNote());
        },
        /* The one-time notice of the renderer fold (lmRenderBackendNote): "Renderer: PixiJS" off of a save
         * or an import became renderBackend Automatic; another renderer is chosen in Settings. due: the
         * fold did it (the load, the import once it is applied). */
        _lmRenderBackendNotice(due) {
            if (!due) return;
            try {
                if (!window.toastr) return;
                /** @type {LmToastr} */
                var t: LmToastr = toastr;
                t.info(lmT('settings.renderBackendNote'));
            } catch (e) { }
        },
        /* The one pending save of the gameplay settings: a slider while it is dragged and the
         * setting toggles of the hotkeys, the gamepad and the HUD buttons (_lmSetSoon) save once
         * they rest (400 ms), so settingsChange comes then too; the value is in effect at once.
         * A save of the settings before then takes its place; pagehide writes it at once. */
        _lmSettingsSaveSoon() {
            var app = this;
            clearTimeout(app._lmSettingsSaveT);
            app._lmSettingsSaveT = setTimeout(function () {
                app._lmSettingsSaveT = null;
                app.saveSettings(defaultmapsettings, 'ogarioSettings');
            }, 400);
            if (!app._lmSettingsSaveHook) {
                app._lmSettingsSaveHook = true;
                window.addEventListener('pagehide', function () {
                    if (app._lmSettingsSaveT == null) return;
                    /* #264: lmStore's pagehide listener may have run before this deferred save. */
                    try { app._lmSettingsSaveFlush(); }
                    finally { if (window.lmStore) window.lmStore.flush(); }
                });
            }
        },
        /* the pending save (_lmSettingsSaveSoon) now; none pending: nothing */
        _lmSettingsSaveFlush() {
            if (this._lmSettingsSaveT == null) return;
            this.saveSettings(defaultmapsettings, 'ogarioSettings');
        },
        saveSettings(option, name) {
            if (name === 'ogarioSettings' && this._lmSettingsLoadPending) return false;
            if (name === 'ogarioSettings' && option === defaultmapsettings) {
                /* this save writes what a pending one would (_lmSettingsSaveSoon) */
                clearTimeout(this._lmSettingsSaveT);
                this._lmSettingsSaveT = null;
                /* the shared change path: the save announces what changed (lmSettingsCommit),
                 * also when the storage is full (the change is in effect all the same).
                 * An active Theme Workshop preview must not leak unconfirmed preview sounds (#146 LM-ORG-12): its sounds
                 * are an override (lmSettingsOverride), so the player's view leaves them out. */
                var view = lmSettingsUserView(), saved = false;
                try {
                    if (!this._lmSettingsReadBlocked) {
                        /* #212: another tab's changes stay (lmBagText); a refused read or write notes nothing */
                        if (typeof lmBagText === 'function') {
                            var rows = lmBagRows(view), io = window.LM && window.LM.settings;
                            var v2Save = window.lmStore && typeof window.lmStore.syncV2Snapshot === 'function' && window.lmStoreRules && window.lmStoreRules.syncV2 && io && io.syncV2SaveGameplay;
                            var w = v2Save ? v2Save(view, rows, this._lmSaveLocal) : lmBagText(name, (window.lmStore || window.localStorage).getItem(name), view, rows);
                            if (!w) throw new Error('[LM] Versioned gameplay settings save refused.');
                            if (!v2Save && w.text !== null) (window.lmStore || window.localStorage).setItem(name, w.text);
                            lmBagNote(name, w.text, rows, w.kept, w.gone, w.extra);
                            saved = true;
                            /* #212 review: the history records what was written (a merge: from the stored copy it went over) */
                            lmBagHistory('ogarioSettings', w, view);
                        } else {
                            (window.lmStore || window.localStorage).setItem(name, JSON.stringify(view));
                            saved = true;
                            var _histMod = window.LM && window.LM.settings;
                            if (_histMod && typeof _histMod.recordHistory === 'function') _histMod.recordHistory('ogarioSettings', view, true);
                        }
                    }
                } finally {
                    /* in effect but not kept: the player is told once until a save works again;
                     * the caller still gets the error and the next save writes every setting */
                    if (!saved && !_lmSettingsUnsaved) { try { if (window.toastr) toastr.warning(lmT(this._lmSettingsReadBlocked ? 'game1.storage.settingsPaused' : 'modules.smalltools.storageFull')); } catch (eW) { } }
                    /* #254: a typed diagnostic code, once per run of failed saves */
                    if (!saved && !_lmSettingsUnsaved && typeof window.lmDiagCode === 'function') {
                        var _saveEp = (window as unknown as { _lmActiveSettingEp?: number })._lmActiveSettingEp || (window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.ep === 'function' ? window.lmDiag.ep() : 0);
                        window.lmDiagCode('settings.save-failed', undefined, undefined, {
                            stage: 'write', outcome: this._lmSettingsReadBlocked ? 'forbidden' : 'refused', obj: 'settings'
                        }, _saveEp || undefined);
                    }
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
            var _lmSyncTrack = name === 'ogarioPlayerProfiles' || name === 'scale_setting' || name === 'ogarioCommands' || name === 'languagemod';
            var _lmSyncPrev: string | null = null;
            if (name === 'ogarioPlayerProfiles') {
                /* #265 CRIT-PROFILE-PERSIST: a list another tab stored since this tab read it is not written over (the
                 * stored profiles are loaded again, _lmProfilesStale); an unreadable store gets no unchecked list */
                try { _lmSyncPrev = (window.lmStore || window.localStorage).getItem(name); } catch (eGet) { this._lmProfileStorageFailed(); return undefined; }
                if (Array.isArray(option) && typeof this._lmProfilesStale === 'function' && this._lmProfilesStale(_lmSyncPrev, option)) return undefined;
            } else if (_lmSyncTrack) { try { _lmSyncPrev = (window.lmStore || window.localStorage).getItem(name); } catch (eGet) { } }
            try {
                var _lmSyncNext = JSON.stringify(option);
                var v2io = window.lmStore && typeof window.lmStore.syncV2Snapshot === 'function' && window.lmStoreRules && window.lmStoreRules.syncV2 && window.LM && window.LM.settings;
                if (name === 'ogarioPlayerProfiles' && v2io && v2io.syncV2SaveProfilePlan) {
                    if (!v2io.syncV2SaveProfilePlan([{ key: name, raw: _lmSyncPrev, text: _lmSyncNext }], _lmSyncPrev !== _lmSyncNext)) throw new Error('[LM] Versioned profile save refused.');
                } else if (name === 'scale_setting' && v2io && v2io.syncV2SaveScale) {
                    if (!v2io.syncV2SaveScale(_lmSyncNext)) throw new Error('[LM] Versioned scale save refused.');
                } else (window.lmStore || window.localStorage).setItem(name, _lmSyncNext);
                if (name === 'ogarioPlayerProfiles' && typeof lmBagNote === 'function') lmBagNote(name, _lmSyncNext, {});
                if (_lmSyncTrack && _lmSyncPrev !== _lmSyncNext && window.LM && window.LM.settings && typeof window.LM.settings.syncPushNow === 'function') {
                    window.LM.settings.syncPushNow(false);
                }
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
                    var rawHidden = (window.lmStore || window.localStorage).getItem('ogarioPlayerProfilesExtra');
                    hidden = rawHidden === null ? [] : JSON.parse(rawHidden);
                    if (!Array.isArray(hidden)) throw new Error('Invalid hidden profile list');
                }
                /* Issue #12: the big minimap is not exported: it is no theme value (settings-theme.js lmMiniMapW,
                 * #253 ROOT-A11-03), defaultSettings keeps the chosen width.
                 * Exclude unconfirmed Theme Workshop preview values from exports (#146 LM-ORG-12). */
                var _expTw = window.LMThemeWorkshop;
                var _expTheme = _expTw && typeof _expTw.cleanThemeView === 'function' ? _expTw.cleanThemeView(defaultSettings) : defaultSettings;
                /** @type {Record<string, unknown> | string | null} the export, then its JSON */
                let options: Record<string, unknown> | string | null = {
                    ogarioCommands: chatCommand,
                    ogarioHotkeys: hotkeys,
                    /* profiles hidden by a lower profile count were left out (lost on a new browser) */
                    ogarioPlayerProfiles: profiles.concat(hidden),
                    ogarioSettings: lmSettingsUserView(), /* the player's values, not an override's (STATE-10) */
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
                if (options['ogarioHotkeys']) options['ogarioHotkeysKnown'] = Object.keys(hotkeysCommand);
                /* Issue #15: include the preset undo snapshot so it survives a browser wipe.
                 * It holds gameplay settings, so they go with those only (the import reads them only
                 * with those too). The configuration of the phone controls, the gamepad and the add-on
                 * windows (LM_EXPORT_KEYS) goes with them as well. */
                if (options['ogarioSettings']) {
                    Object.assign(options, lmExportExtras(window.lmStore || window.localStorage, true));
                }
                /* #269: the export is the stored document's exportable sections: a secret or a meta section (the store's
                 * and the sync's) never leaves this device (utils/_namespace.js lmStoreRules, the rule sync uses too) */
                for (const sec of Object.keys(options)) if (!window.lmStoreRules.exportable(sec)) delete options[sec];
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

    window._lmCore_app_settings_storage = true;
})();
