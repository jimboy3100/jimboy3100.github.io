// @ts-check
/* app-menu.js — The menu's settings: import, restore and live application; the skin preview. The
 * other menu owners load right after it (#80 E2): app-menu-controls.js, app-menu-build.js (setMenu),
 * app-ui-bindings.js (setUI), app-menu-panels.js, app-play-controls.js; then the user actions
 * app-play-entry.js, app-life-events.js and app-profile-identity.js.
 */
(function () {
    var LM = window.legendmod;
    var drawRender = window.drawRender;
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var Settings = window.Settings;
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        importSettings() {
            /* a pending slider save would overwrite the imported settings before the reload: it is
             * written now, before the import, not dropped (#146 LM-ORG-09). Dropped, a rejected
             * import (damaged JSON) or one without the gameplay settings lost that change. */
            if (this._lmSettingsSaveT != null) { try { this._lmSettingsSaveFlush(); } catch (eFlush) { } }
            clearTimeout(this._lmSettingsSaveT);
            this._lmSettingsSaveT = null;
            /* the Legend Mod part of this import, written just before (settings-io.js): the keys it
             * wrote and their old values, rolled back with the rest when the import fails, and the
             * language it brought, switched to once the import is written, as the plugins of the user
             * script slots it switched off are stopped then */
            var _impIo = window.LM && window.LM.settings;
            /** @type {{ backup: Record<string, string | null>, touched: string[], writtenValues?: Record<string, string | null>, lang?: string | null, off?: number[] } | null} */
            var _impLegend: { backup: Record<string, string | null>, touched: string[], writtenValues?: Record<string, string | null>, lang?: string | null, off?: number[] } | null = null;
            var _impAbort = function () {
                if (_impIo && typeof _impIo.importTx === 'function') _impIo.importTx(true);
                window._lmImportReload = null;
            };
            $('#import-settings').blur();
            const rawImportText = $('#import-settings').val();
            if (rawImportText) {
                let parsedImport: unknown;
                try {
                    parsedImport = JSON.parse(rawImportText);
                } catch (parseErr) {
                    _impAbort();
                    toastr.error(_lmG1tag('game1.tag.settings', 'game1.import.badJson'));
                    return;
                }
                if (!lmStoredObjectView(parsedImport) || Array.isArray(parsedImport)) {
                    _impAbort();
                    toastr.error(_lmG1tag('game1.tag.settings', 'game1.import.badFormat'));
                    return;
                }
                const importValue: LmStoredSettings = parsedImport;
                /* Issue #2: validate imported setting values match expected types.
                 * Issue #3: snapshot all keys first; restore on failure (transactional import).
                 * Issue #14: use Object.prototype.hasOwnProperty.call to avoid prototype pollution.
                 * Issue #16: clear ogarioHotkeysKnown when importing hotkeys so new commands get default keys. */
                var importKeys = ['ogarioCommands', 'ogarioHotkeys', 'ogarioPlayerProfiles', 'ogarioSettings', 'ogarioThemeSettings'];
                /* #269: a section that does not fit (its shape here, a value its section refuses when it is written) is
                 * refused alone: this device keeps its own, as if it were not selected, and the others are imported */
                /** @type {string[]} */
                var _impRefused: string[] = [];
                var _impWanted = 0;
                for (var section of importKeys) {
                    if (!Object.prototype.hasOwnProperty.call(importValue, section) || !$('#import-' + section).prop('checked')) continue;
                    _impWanted++;
                    var sectionValue = importValue[section];
                    if (!sectionValue || typeof sectionValue !== 'object' ||
                        Array.isArray(sectionValue) !== (section === 'ogarioPlayerProfiles')) _impRefused.push(section);
                }
                /* every selected section damaged: the file is no settings export, nothing of it is imported */
                if (_impWanted && _impRefused.length === _impWanted) {
                    _impAbort();
                    toastr.error(_lmG1tag('game1.tag.settings', 'game1.import.badFormat'));
                    return;
                }
                // Command and key-binding dictionaries contain strings only. Keep legacy
                // names for migration, but never let a file shadow object methods.
                ['ogarioCommands', 'ogarioHotkeys'].forEach(function (key) {
                    const dict = importValue[key];
                    if (!lmStoredObjectView(dict) || Array.isArray(dict)) return;
                    Object.keys(dict).forEach(function (k) {
                        if (typeof dict[k] !== 'string' || Object.prototype.hasOwnProperty.call(Object.prototype, k) ||
                            k === 'prototype') delete dict[k];
                    });
                });
                /* #301: opt-in import rollout. When syncV2ImportBundle is installed,
                 * coordinate all converted domains, local resources and HUD adoption;
                 * otherwise syncV2ImportCommands alone keeps refusing unconverted sections. */
                if (window.lmStore && typeof window.lmStore.syncV2Snapshot === 'function' && window.lmStoreRules && window.lmStoreRules.syncV2 && _impIo?.syncV2ImportBundle) {
                    var _impPick = importKeys.filter(function (k) {
                        return Object.prototype.hasOwnProperty.call(importValue, k) && $('#import-' + k).prop('checked') && _impRefused.indexOf(k) < 0;
                    });
                    var _impBun = _impIo.syncV2ImportBundle(this, importValue, _impPick, { hs: window.legendmod6 || window.hotkeysSetup, settings: window.Settings });
                    if (!_impBun) {
                        _impAbort();
                        toastr.error(_lmG1tag('game1.tag.settings', 'game1.import.badFormat'));
                        return;
                    }
                    _impLegend = _impIo && typeof _impIo.importTx === 'function' ? _impIo.importTx() : null;
                    _impRefused = _impRefused.concat(_impBun.refused.filter(function (r) { return _impRefused.indexOf(r) < 0; }));
                    if (_impRefused.length) toastr.warning(_lmG1tag('game1.tag.settings', 'game1.import.refusedAlone', [_lmG1e(_impRefused.join(', '))]), '', { timeOut: 15000, extendedTimeOut: 5000 });
                    if (_impIo && typeof _impIo.recordHistory === 'function') {
                        (['ogarioSettings', 'ogarioThemeSettings', 'ogarioHotkeys'] as const).forEach(function (hk) {
                            if (_impBun!.imported.indexOf(hk) !== -1 && lmStoredObjectView(importValue[hk])) _impIo!.recordHistory!(hk, importValue[hk], false);
                        });
                    }
                    if (_impLegend && _impLegend.off && _impLegend.off.length && _impIo && typeof _impIo.importSwitchOff === 'function') _impIo.importSwitchOff(_impLegend.off);
                    var _bNeed = _impBun.need.slice();
                    if (Array.isArray(window._lmImportReload)) _bNeed = _bNeed.concat(window._lmImportReload);
                    window._lmImportReload = null;
                    if (_impBun.glowClamped && _impBun.imported.indexOf('ogarioThemeSettings') !== -1) toastr.info(_lmG1tag('game1.tag.settings', 'game1.import.borderGlowClamped'), '', { timeOut: 15000, extendedTimeOut: 5000 });
                    if (!_impWanted || _impRefused.length < _impWanted || (_impLegend && _impLegend.touched.length) || _bNeed.length || _impBun.failed.length) this._lmImportDone(_bNeed, _impBun.failed);
                    if (_impBun.imported.indexOf('ogarioSettings') !== -1) this._lmRenderBackendNotice(_impBun.rbNote);
                    return;
                }
                if (window.lmStore && typeof window.lmStore.syncV2Snapshot === 'function' && window.lmStoreRules && window.lmStoreRules.syncV2 && _impIo?.syncV2ImportCommands) {
                    _impAbort();
                    for (var key of importKeys) {
                        if (key !== 'ogarioCommands' && Object.prototype.hasOwnProperty.call(importValue, key) &&
                            $('#import-' + key).prop('checked') && _impRefused.indexOf(key) < 0) _impRefused.push(key);
                    }
                    var commandSelected = Object.prototype.hasOwnProperty.call(importValue, 'ogarioCommands') &&
                        $('#import-ogarioCommands').prop('checked') && _impRefused.indexOf('ogarioCommands') < 0;
                    var committed: string | null = null;
                    if (commandSelected && lmStoredObjectView(importValue['ogarioCommands'])) {
                        var hs = window.legendmod6 || window.hotkeysSetup;
                        try {
                            if (hs && typeof hs.flushSave === 'function') hs.flushSave();
                            if (!hs || !hs._lmSaveFailed) committed = _impIo.syncV2ImportCommands(importValue['ogarioCommands']);
                        } catch (e) { }
                        if (committed === null) _impRefused.push('ogarioCommands');
                    }
                    if (_impRefused.length) toastr.warning(_lmG1tag('game1.tag.settings', 'game1.import.refusedAlone', [_lmG1e(_impRefused.join(', '))]), '', { timeOut: 15000, extendedTimeOut: 5000 });
                    if (committed !== null) {
                        /* A partial input-box refresh must never let a later autosave
                         * overwrite the already committed command choices. */
                        hotkeysSetup._lmCommandsReadBlocked = true;
                        try {
                            this._lmImportCommandsLive(committed);
                        } catch (e) {
                            this._lmImportDone(['ogarioCommands'], ['ogarioCommands']);
                            return;
                        }
                        hotkeysSetup._lmCommandsReadBlocked = false;
                        this._lmImportDone([], []);
                    }
                    return;
                }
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
                var _impOldS: LmStoredSettings | null = null;
                /** @type {LmStoredSettings | null} */
                var _impOldT: LmStoredSettings | null = null;
                /* D8 (#74): a border glow blur above 40 (the slider maximum; reachable only by an
                 * import) is put on 40 below, as every theme number is put on its range, and named once */
                var _impGlowClamped = false;
                var _impRbNote = false;
                if (Object.prototype.hasOwnProperty.call(importValue, 'ogarioSettings') && lmStoredObjectView(importValue['ogarioSettings'])) {
                    var _impS = importValue['ogarioSettings'];
                    _impOldS = Object.assign(Object.create(null), _impS);
                    /* the old Tools tab button Show / Hide Shortcuts (SHOSHOBtn) of an older export, when its
                     * settings have no Show Shortcuts yet (as the load: lmFoldShortcutsRow, #203) */
                    lmFoldShortcutsRow(_impS, lmStoredObjectView(importValue['legendSettings']) ? importValue['legendSettings']['SHOSHOBtn'] : null);
                    /* the preset Undo copy the import brings with the settings (or none: it removes the stored one) */
                    lmFoldLegacySettings(_impS, Object.prototype.hasOwnProperty.call(importValue, 'lmPresetUndo') ? importValue['lmPresetUndo'] : null);
                    /* an older export with "Renderer: PixiJS" off: told once the import is applied */
                    _impRbNote = lmRenderBackendNote();
                    for (var _impK in _impS) {
                        if (!Object.prototype.hasOwnProperty.call(_impS, _impK)) continue;
                        var _impV = lmSettingValue(_impK, _impS[_impK]);
                        if (_impV === undefined) delete _impS[_impK];
                        else _impS[_impK] = _impV;
                    }
                }
                if (Object.prototype.hasOwnProperty.call(importValue, 'ogarioThemeSettings') && lmStoredObjectView(importValue['ogarioThemeSettings'])) {
                    var _impT = importValue['ogarioThemeSettings'];
                    _impOldT = Object.assign(Object.create(null), _impT);
                    /* the old Tools tab button Rounded / Square HUD (MAINBTBtn) of an older export,
                     * when its theme has no Rounded corners yet (settings-theme.js folds it on load) */
                    var _impMb = lmStoredObjectView(importValue['legendSettings']) ? importValue['legendSettings']['MAINBTBtn'] : null;
                    if (!Object.prototype.hasOwnProperty.call(_impT, 'hudRoundedCorners') && (_impMb === 'true' || _impMb === 'false')) _impT['hudRoundedCorners'] = _impMb === 'true';
                    /* #236: an export older than a theme key keeps its look (the x8 opponent colour: its x4 one) */
                    if (typeof lmThemeInherit === 'function') lmThemeInherit(_impT, _impT);
                    for (var _impTK in _impT) {
                        if (!Object.prototype.hasOwnProperty.call(_impT, _impTK)) continue;
                        if (_impTK === 'borderGlowSize' && (lmSchemaNumber(_impT[_impTK]) || 0) > 40) _impGlowClamped = true;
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
                var _impBackup: Record<string, string | null> = {};
                /** @type {string[]} */
                var _impTouched: string[] = [];
                /** @type {string[]} */
                var _impWritten: string[] = [];
                /** @type {Record<string, string | null>} */
                var _impWrittenValues: Record<string, string | null> = Object.create(null);
                /** @type {Record<string, boolean>} */
                var _impHasOwner: Record<string, boolean> = Object.create(null);
                _impLegend = _impIo && typeof _impIo.importTx === 'function' ? _impIo.importTx() : null;
                /* the Legend Mod part is in it too: "all changes rolled back" is then true */
                if (_impLegend) _impLegend.touched.forEach(function (k) {
                    if (Object.prototype.hasOwnProperty.call(_impBackup, k)) return;
                    _impBackup[k] = /** @type {NonNullable<typeof _impLegend>} */ ((_impLegend) as NonNullable<typeof _impLegend>).backup[k];
                    _impTouched.push(k);
                    _impWritten.push(k);
                    if (_impLegend && _impLegend.writtenValues && Object.prototype.hasOwnProperty.call(_impLegend.writtenValues, k)) {
                        _impWrittenValues[k] = _impLegend.writtenValues[k];
                        _impHasOwner[k] = true;
                    }
                });
                /** @param {string} key */
                var _impKeep = function (key: string) {
                    if (Object.prototype.hasOwnProperty.call(_impBackup, key)) return;
                    _impBackup[key] = (window.lmStore || window.localStorage).getItem(key);
                    _impTouched.push(key);
                };
                /** @param {string} key @param {string} text */
                var _impSet = function (key: string, text: string) {
                    _impKeep(key);
                    _impUnitNote(key);
                    if (Object.prototype.hasOwnProperty.call(_impWrittenValues, key) || _impWritten.indexOf(key) !== -1) {
                        if (!_impHasOwner[key]) throw new Error('Missing import ownership for ' + key);
                        if ((window.lmStore || window.localStorage).getItem(key) !== _impWrittenValues[key]) {
                            throw new Error('Peer modified ' + key + ' during import');
                        }
                    }
                    (window.lmStore || window.localStorage).setItem(key, text);
                    if (_impWritten.indexOf(key) === -1) _impWritten.push(key);
                    _impWrittenValues[key] = text;
                    _impHasOwner[key] = true;
                };
                /** @param {string} key */
                var _impRemove = function (key: string) {
                    _impKeep(key);
                    _impUnitNote(key);
                    if (Object.prototype.hasOwnProperty.call(_impWrittenValues, key) || _impWritten.indexOf(key) !== -1) {
                        if (!_impHasOwner[key]) throw new Error('Missing import ownership for ' + key);
                        if ((window.lmStore || window.localStorage).getItem(key) !== _impWrittenValues[key]) {
                            throw new Error('Peer modified ' + key + ' during import');
                        }
                    }
                    (window.lmStore || window.localStorage).removeItem(key);
                    if (_impWritten.indexOf(key) === -1) _impWritten.push(key);
                    _impWrittenValues[key] = null;
                    _impHasOwner[key] = true;
                };
                /** @param {string} key @returns {boolean} */
                var _impSelected = function (key: string): boolean {
                    return Object.prototype.hasOwnProperty.call(importValue, key) && $('#import-' + key).prop('checked') && _impRefused.indexOf(key) < 0;
                };
                /* #269: one section's writes, so a refused one is put back alone: each key's value before the section
                 * touched it, and whether the import had written it before (null outside a section) */
                /** @type {{ prev: Record<string, string | null>, had: Record<string, boolean>, order: string[], mark: number } | null} */
                var _impUnit: { prev: Record<string, string | null>, had: Record<string, boolean>, order: string[], mark: number } | null = null;
                var _impUnitNote = function (key: string) {
                    var u = _impUnit;
                    if (!u || Object.prototype.hasOwnProperty.call(u.prev, key)) return;
                    u.prev[key] = (window.lmStore || window.localStorage).getItem(key);
                    u.had[key] = _impWritten.indexOf(key) !== -1;
                    u.order.push(key);
                };
                /* the section's keys back as they were before it (a key changed meanwhile by someone else: the whole import
                 * is rolled back instead, throw) */
                var _impUnitUndo = function (u: { prev: Record<string, string | null>, had: Record<string, boolean>, order: string[], mark: number }) {
                    for (var ui = u.order.length - 1; ui >= 0; ui--) {
                        var uk = u.order[ui]!, cur = (window.lmStore || window.localStorage).getItem(uk);
                        if (!Object.prototype.hasOwnProperty.call(_impWrittenValues, uk) || cur !== _impWrittenValues[uk]) {
                            if (cur === u.prev[uk]) continue;
                            throw new Error('Peer modified ' + uk + ' during import');
                        }
                        var pv = u.prev[uk]!;
                        if (pv === null) (window.lmStore || window.localStorage).removeItem(uk); else (window.lmStore || window.localStorage).setItem(uk, pv);
                        if (u.had[uk]) { _impWrittenValues[uk] = pv; continue; }
                        var wi = _impWritten.indexOf(uk);
                        if (wi !== -1) _impWritten.splice(wi, 1);
                        delete _impWrittenValues[uk];
                        delete _impHasOwner[uk];
                    }
                    /* the keys first met in this section are as they were before the import again: not part of it */
                    _impTouched.splice(u.mark).forEach(function (tk) { delete _impBackup[tk]; });
                };
                var _impStep = '';
                var _impHudStaged = false;
                try {
                    for (var _impI = 0; _impI < importKeys.length; _impI++) {
                        var value = importKeys[_impI];
                        if (!_impSelected(value)) continue;
                        _impStep = value;
                        var _impU = _impUnit = { prev: Object.create(null), had: Object.create(null), order: [], mark: _impTouched.length };
                        try {
                            if (value === 'ogarioHotkeys' && (!importValue[value] || typeof importValue[value] !== 'object' || Array.isArray(importValue[value]))) throw new Error('Invalid imported hotkey map');
                            /* #240 review PACC-R08: the accounts given to this device's profiles (spect/mb-login.js) go
                             * before the imported list is stored, in this transaction: a refused step rolls the whole
                             * import back, so no tab or later start finds them with the new list, and a rollback gives
                             * the old list its accounts back. The import replaces the hidden profiles too (below), so
                             * none is kept (hiddenSame false: the counts do not matter). */
                            if (value === 'ogarioPlayerProfiles' && typeof window.lmMbPaccForeignText === 'function') {
                                var _impPacc = window.lmMbPaccForeignText(0, 0, false);
                                if (!_impPacc) throw new Error('Profile accounts unreadable');
                                if (_impPacc.key !== undefined) {
                                    _impStep = _impPacc.key;
                                    if (_impPacc.next === null) _impRemove(_impPacc.key); else _impSet(_impPacc.key, _impPacc.next);
                                    _impStep = value;
                                }
                            }
                            _impSet(value, JSON.stringify(importValue[value]));
                            /* the import holds the hidden profiles too: keeping the old ones duplicated them */
                            if (value === 'ogarioPlayerProfiles') _impRemove('ogarioPlayerProfilesExtra');
                            /* the list of commands that existed when these hotkeys were saved: without it
                             * (an older export) the old list described other hotkeys, so it goes and
                             * addMissingDefaultHotkeys() starts a new one (binding nothing that time) */
                            if (value === 'ogarioHotkeys') {
                                if (Array.isArray(importValue['ogarioHotkeysKnown'])) {
                                    _impSet('ogarioHotkeysKnown', JSON.stringify(importValue['ogarioHotkeysKnown'].filter(/** @param {unknown} k */ function (k: unknown) { return typeof k === 'string'; })));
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
                                lmImportExtras(importValue, function (key, text) {
                                    if (key === 'lmMbProfileSlots') {
                                        // Commit a usable imported pair in the same raw transaction,
                                        // so a later refused redundant save cannot revive the old pair.
                                        var importedSettings = importValue['ogarioSettings'];
                                        var pn = lmStoredObjectView(importedSettings) && typeof importedSettings['profileNumber'] === 'number' ? importedSettings['profileNumber'] : defaultmapsettings.profileNumber;
                                        var slots = lmMbSlotsRead(JSON.parse(text), pn);
                                        if (slots && slots[0] != null && slots[1] != null && slots[0] !== slots[1]) {
                                            _impStep = 'ogarioSelectedProfile';
                                            _impKeep(_impStep);
                                            _impStep = 'ogarioSelectedOldProfile';
                                            _impKeep(_impStep);
                                            _impStep = key;
                                            _impKeep(key);
                                            _impStep = 'ogarioSelectedProfile';
                                            _impSet(_impStep, JSON.stringify(slots[0]));
                                            _impStep = 'ogarioSelectedOldProfile';
                                            _impSet(_impStep, JSON.stringify(slots[1]));
                                        }
                                    }
                                    _impStep = key;
                                    _impSet(key, text);
                                }, _impRemove, /** @param {string} k */ function (k: string) { _impStep = k; }, function (k: string) {
                                    _impKeep(k);
                                    return _impBackup[k];
                                });
                            }
                        } catch (unitErr) {
                            /* #269: the section is refused alone (its writes put back, this device keeps its own) and the
                             * import goes on; a key someone else changed meanwhile rolls the whole import back */
                            _impUnit = null;
                            if (/^(?:Peer modified|Missing import ownership)/.test(String(unitErr && (unitErr as Error).message))) throw unitErr;
                            _impUnitUndo(_impU);
                            _impRefused.push(value);
                        }
                        _impUnit = null;
                    }
                    // Stage legacy HUD placement in the same raw transaction as its source.
                    /** @type {string | null | undefined} */
                    var hudRaw: string | null | undefined;
                    var hudTx = {
                        get: function (/** @type {string} */ k: string) { _impStep = k; _impKeep(k); return hudRaw === undefined ? _impBackup[k] : hudRaw; },
                        set: function (/** @type {string} */ k: string, /** @type {string} */ text: string) { _impStep = k; _impSet(k, text); hudRaw = text; _impHudStaged = true; }
                    };
                    if (_impOldS && _impSelected('ogarioSettings')) lmHudAdoptOld(_impOldS, false, true, hudTx);
                    if (_impOldT && _impSelected('ogarioThemeSettings')) lmHudAdoptOld(_impOldT, true, true, hudTx);
                    /* #269: the import is kept as a whole before it is applied (the store writes in batches) */
                    if (window.lmStore && !window.lmStore.flush()) throw new Error('Storage refused the import');
                } catch (writeErr) {
                    /* Reclaim newly created keys first. Never remove an existing value merely
                     * to restore it: if restoration is refused, retain the recoverable value.
                     * A failed individual write did not mutate its key. */
                    /** @type {string[]} */
                    var _rbFailed: string[] = [];
                    /** @type {string[]} */
                    var _rbConflict: string[] = [];
                    var _rbKeys = _impWritten.slice().reverse();
                    var _rbCanRestore = function (k: string): boolean {
                        if (!_impHasOwner[k]) {
                            _rbConflict.push(k);
                            return false;
                        }
                        var cur: string | null = null;
                        try { cur = (window.lmStore || window.localStorage).getItem(k); } catch (rbGetErr) { _rbFailed.push(k); return false; }
                        if (cur !== _impWrittenValues[k]) {
                            _rbConflict.push(k);
                            return false;
                        }
                        return true;
                    };
                    _rbKeys.forEach(function (k) {
                        if (_impBackup[k] !== null) return;
                        if (!_rbCanRestore(k)) return;
                        try { (window.lmStore || window.localStorage).removeItem(k); } catch (rbErr) { _rbFailed.push(k); }
                    });
                    _rbKeys.forEach(function (k) {
                        if (_impBackup[k] === null) return;
                        if (!_rbCanRestore(k)) return;
                        try { (window.lmStore || window.localStorage).setItem(k, /** @type {string} */ ((_impBackup[k]) as string)); } catch (rbErr) { _rbFailed.push(k); }
                    });
                    /* #269: the put-back kept now too (best effort: a refused one is written with the next batch) */
                    try { if (window.lmStore) window.lmStore.flush(); } catch (eRbF) { }
                    if (_rbConflict.length) {
                        toastr.error(_lmG1tag('game1.tag.settings', 'game1.import.notRestored', [_lmG1e(_rbFailed.concat(_rbConflict).join(', '))]));
                        return;
                    }
                    if (_rbFailed.length) {
                        toastr.error(_lmG1tag('game1.tag.settings', 'game1.import.fullNoRestore', [_lmG1e(_rbFailed.join(', '))]));
                        return;
                    }
                    toastr.error(_lmG1tag('game1.tag.settings', 'game1.import.fullRolledBack', [_lmG1e(_impStep)]));
                    return;
                }
                /* #269: the sections refused alone, named once (the others are imported) */
                if (_impRefused.length) toastr.warning(_lmG1tag('game1.tag.settings', 'game1.import.refusedAlone', [_lmG1e(_impRefused.join(', '))]), '', { timeOut: 15000, extendedTimeOut: 5000 });
                // A successfully committed explicit replacement can release its own read guard.
                if (_impSelected('ogarioSettings')) this._lmSettingsReadBlocked = false;
                if (_impSelected('ogarioThemeSettings') && window.Settings) window.Settings._lmThemeReadBlocked = false;
                if (window.legendmod6 && _impSelected('ogarioHotkeys')) window.legendmod6._lmHotkeysReadBlocked = false;
                if (window.legendmod6 && _impSelected('ogarioCommands')) window.legendmod6._lmCommandsReadBlocked = false;
                if (_impIo && typeof _impIo.recordHistory === 'function') {
                    if (_impSelected('ogarioSettings') && lmStoredObjectView(importValue['ogarioSettings'])) _impIo.recordHistory('ogarioSettings', importValue['ogarioSettings'], false);
                    if (_impSelected('ogarioThemeSettings') && lmStoredObjectView(importValue['ogarioThemeSettings'])) _impIo.recordHistory('ogarioThemeSettings', importValue['ogarioThemeSettings'], false);
                    if (_impSelected('ogarioHotkeys') && lmStoredObjectView(importValue['ogarioHotkeys'])) _impIo.recordHistory('ogarioHotkeys', importValue['ogarioHotkeys'], false);
                }
                if (_impLegend && typeof _impLegend.lang === 'string' && _impIo && typeof _impIo.importLanguage === 'function') _impIo.importLanguage(_impLegend.lang);
                if (_impLegend && _impLegend.off && _impLegend.off.length && _impIo && typeof _impIo.importSwitchOff === 'function') _impIo.importSwitchOff(_impLegend.off);
                /* Applied at once, without reloading the page (owner, 2026-11-28): what was just
                 * written is put into the running game (_lmImportLive); a part that only takes
                 * effect at the next load offers a Reload button (_lmImportDone) */
                /** @type {string[]} */
                var _impFailed: string[] = [];
                var _impNeed = this._lmImportLive(importValue, _impSelected, _impBackup, _impTouched, _impFailed);
                /* Consume staged placement only after the imported HUD layouts have been read. */
                if (_impHudStaged) {
                    try {
                        if (window.LMHudEditor && typeof window.LMHudEditor.adoptPending === 'function') window.LMHudEditor.adoptPending();
                        if ((window.lmStore || window.localStorage).getItem('lmHudAdopt') !== null) throw new Error('Pending HUD placement');
                    } catch (eHa) {
                        if (_impFailed.indexOf('lmHudAdopt') === -1) _impFailed.push('lmHudAdopt');
                        if (_impNeed.indexOf('lmHudAdopt') === -1) _impNeed.push('lmHudAdopt');
                    }
                }
                if (Array.isArray(window._lmImportReload)) _impNeed = _impNeed.concat(window._lmImportReload);
                window._lmImportReload = null;
                if (_impGlowClamped && _impSelected('ogarioThemeSettings')) toastr.info(_lmG1tag('game1.tag.settings', 'game1.import.borderGlowClamped'), '', { timeOut: 15000, extendedTimeOut: 5000 });
                /* every selected section refused and no Legend Mod part: nothing was imported, the warning above says so */
                if (!_impWanted || _impRefused.length < _impWanted || (_impLegend && _impLegend.touched.length) || _impNeed.length || _impFailed.length) this._lmImportDone(_impNeed, _impFailed);
                if (_impSelected('ogarioSettings')) this._lmRenderBackendNotice(_impRbNote);
            } else _impAbort();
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
            var app = this, need = /** @type {string[]} */ (([]) as string[]);
            if (!Array.isArray(failed)) failed = [];
            /** @param {string} k */
            var fail = function (k: string) { if (failed.indexOf(k) === -1) failed.push(k); if (need.indexOf(k) === -1) need.push(k); };
            /** @param {string} k */
            var changed = function (k: string) {
                if (touched.indexOf(k) === -1) return false;
                var now = null;
                try { now = (window.lmStore || window.localStorage).getItem(k); } catch (e) { }
                return now !== backup[k];
            };
            /* the theme / settings value equality (theme-presets.js) */
            var same = lmThemeValueEqual;
            /** @param {unknown} o @param {string} k */
            var own = function (o: unknown, k: string) { return !!o && Object.prototype.hasOwnProperty.call(o, k); };
            clearTimeout(this._lmSettingsSaveT);
            this._lmSettingsSaveT = null;
            var _impHs = window.legendmod6;
            if (_impHs && _impHs._lmSaveT != null && (sel('ogarioHotkeys') || sel('ogarioCommands'))) {
                clearTimeout(/** @type {number | undefined} */ ((_impHs._lmSaveT) as number | undefined));
                _impHs._lmSaveT = null;
            }
            // Imported records already belong to this transaction. Never overwrite them
            // with the device's old profile partition or slots just to restore them later.
            var importedProfiles = sel('ogarioPlayerProfiles');
            var adoptImportedSlots = touched.indexOf('lmMbProfileSlots') !== -1;
            function verifyImportedSelection() {
                // saveSettings intentionally permits session-only profile changes. An import
                // must report a mismatched persisted selection rather than claim success.
                /** @type {[string, string][]} */
                var expected: [string, string][] = [
                    ['ogarioSelectedProfile', JSON.stringify(app.selectedProfile)],
                    ['ogarioSelectedOldProfile', JSON.stringify(app.selectedOldProfile)],
                    ['lmMbProfileSlots', JSON.stringify(lmMbSlotsPack(app.mbSlots))]
                ];
                var ok = true;
                expected.forEach(function (p) {
                    try { if ((window.lmStore || window.localStorage).getItem(p[0]) === p[1]) return; } catch (e) { }
                    ok = false;
                    fail(p[0]);
                });
                if (!ok) app._lmProfileStorageFailed();
            }
            function applyImportedProfiles() {
                try {
                    var applied = app._lmImportProfilesLive(adoptImportedSlots, true, true) !== false;
                    verifyImportedSelection();
                    if (applied) return;
                } catch (e) { app._lmProfileStorageFailed(); }
                fail('ogarioPlayerProfiles');
                if (adoptImportedSlots) fail('lmMbProfileSlots');
                if (Array.isArray(profiles) && profiles.length >= 10 && profiles.length <= 54) {
                    if (defaultmapsettings.profileNumber !== profiles.length) fail('profileNumber');
                    /* with its copy in ogario (lmSettingWrite) */
                    lmSettingSet('profileNumber', profiles.length, 'import', false);
                    try { app._lmSliderShow('profileNumber', profiles.length, true); } catch (e) { }
                }
            }
            var hasSettings = sel('ogarioSettings') && lmStoredObjectView(v['ogarioSettings']);
            var wasProfilesPending = app._lmImportProfilesPending;
            var wasSlotsPending = app._lmImportSlotsPending;
            app._lmImportProfilesPending = importedProfiles || !!wasProfilesPending;
            app._lmImportSlotsPending = adoptImportedSlots || !!wasSlotsPending;
            try {
                if (hasSettings && lmStoredObjectView(v['ogarioSettings'])) {
                    /* folded already (importSettings: lmFoldLegacySettings), so an export from before the
                     * cell physics choice has the choice its old switch gives, literally (#126) */
                    var sv = v['ogarioSettings'];
                    var keys = Object.keys(sv).filter(function (k) { return own(defaultmapsettings, k); });
                    /** @type {Record<string, LmAppSetter>} */
                    /* (the skins panel, the quick panels and the skin URL eye: setSettings shows them, for every source) */
                    var AFTER: Record<string, LmAppSetter> = { streamMode: 'setStreamMode', hideChat: 'setHideChat' };
                    var aa = false;
                    /* one save at the end (setSettings saves each key otherwise) */
                    var wasB = app._lmBatchSave;
                    app._lmBatchSave = true;
                    try {
                        keys.forEach(function (k) {
                            /* an unchanged value can still match an active override: record it as the player's choice */
                            if (k !== 'cellPhysicsMode' && same(/** @type {LmSettingsByName} */ ((defaultmapsettings) as LmSettingsByName)[k], sv[k])) {
                                if (typeof lmSettingsHeldChoice === 'function') lmSettingsHeldChoice(k, sv[k]);
                                return;
                            }
                            try {
                                /* anti-aliasing is named in the import's own Reload notice (need below),
                                 * so setSettings gives no second message for it */
                                app._lmImporting = true;
                                app.setSettings(k, sv[k]);
                                /* the count's transaction (setProfileCount) refused: the count stays as it was */
                                if (k === 'profileNumber' && !importedProfiles && (app._lmProfileWriteBlocked || defaultmapsettings.profileNumber !== lmSettingValue('profileNumber', sv[k]))) fail(k);
                            } catch (e) {
                                /* its effects threw: the value is still taken, through the one validated write
                                 * (#232 ARCH-01: the raw imported value was written here, unchecked) */
                                lmSettingWrite(k, sv[k], 'user');
                                fail(k);
                            } finally {
                                app._lmImporting = false;
                            }
                            if (k === 'glAntialias') aa = true;
                            if (AFTER[k] && typeof app[AFTER[k]] === 'function') { try { app[AFTER[k]](); } catch (e) { fail(k); } }
                        });
                    } finally {
                        app._lmBatchSave = wasB;
                    }
                    if (!importedProfiles) { try { this.saveSettings(defaultmapsettings, 'ogarioSettings'); } catch (e) { } }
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
                    if ((changed('lmPracticeCfg') || changed('lmPracticeStore')) && PR) {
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
                    /* (the watch list too; the special effect is read once, when the page starts, #212) */
                    ['lmGamepad', 'prefix', 'lang', 'lm-director', 'lm-director-bookmarks', 'lm-director-watch', 'isActualUsingSpecialEffectsSkin'].forEach(function (k) { if (changed(k)) need.push(k); });
                    /* the Multibox players' profiles: P1 / P2 of the import become the selected pair,
                     * the open players keep playing (nothing opens or closes) */
                    if (!importedProfiles && adoptImportedSlots) {
                        app._lmImportSlotsPending = wasSlotsPending;
                        if (app._lmProfileWriteBlocked) fail('lmMbProfileSlots');
                        else try {
                            var keepSlots = app.mbSlots;
                            var importedSlots = app._lmReadProfileValue('lmMbProfileSlots', null);
                            var oldWas = app._lmMbWas;
                            app._lmMbWas = typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbProfilesNow === 'function' ? lmMbProfilesNow([]) : null;
                            try {
                                if (app._lmMbSlotsLoad(true, importedSlots)) {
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
                            } finally {
                                if (oldWas === undefined) delete app._lmMbWas;
                                else app._lmMbWas = oldWas;
                            }
                            verifyImportedSelection();
                        } catch (e) { app._lmProfileStorageFailed(); fail('lmMbProfileSlots'); }
                    }
                }
                if (sel('ogarioThemeSettings') && lmStoredObjectView(v['ogarioThemeSettings'])) {
                    var tv = v['ogarioThemeSettings'], ds: LmThemeByName = defaultSettings, tChg: Record<string, unknown> = {};
                    for (var name in tv) {
                        if (!own(tv, name) || !own(defaultSettings, name) || same(ds[name], tv[name])) continue;
                        tChg[name] = tv[name];
                    }
                    /* #212 review: the import sets each of its values, also one this tab had already */
                    if (typeof lmBagTouch === 'function') lmBagTouch('ogarioThemeSettings', Object.keys(tv).filter(function (n) { return own(defaultSettings, n); }));
                    /* the theme's one application (Settings.lmThemeApply, #253 ROOT-A11-01): each value through the one theme
                     * write (lmThemeWrite: fitted, with its ogario copy; the fitted value stays, the imported one was written
                     * over it), its controls, then setTheme */
                    try { if (Settings) { Settings.lmThemeApply(tChg, 'fit'); Settings.saveThemeSettings(); } } catch (e) { need.push('theme'); }
                }
                if (sel('ogarioHotkeys') && v['ogarioHotkeys'] && typeof v['ogarioHotkeys'] === 'object' && !Array.isArray(v['ogarioHotkeys'])) {
                    var h: Record<string, string> = JSON.parse(JSON.stringify(v['ogarioHotkeys']));
                    lmRenameOldHotkeys(h);
                    var cmds = window.hotkeysCommand;
                    /* commands newer than the export: their default key, where it is free */
                    if (Array.isArray(v['ogarioHotkeysKnown']) && cmds && typeof cmds === 'object') {
                        var known = /** @type {Record<string, boolean>} */ ((Object.create(null)) as Record<string, boolean>), bound = /** @type {Record<string, boolean>} */ ((Object.create(null)) as Record<string, boolean>);
                        v['ogarioHotkeysKnown'].forEach(/** @param {unknown} c */ function (c: unknown) { if (typeof c === 'string') known[c] = true; });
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
                    /* Imported old Free Spectate aliases cannot overlap another command.
                     * Respect modern imports that already list hk-freeSpectate. */
                    try {
                        var importedKnown = v['ogarioHotkeysKnown'];
                        if (hs && typeof hs.normalizeFreeSpectate === 'function')
                            hs.normalizeFreeSpectate(!Array.isArray(importedKnown) || importedKnown.indexOf('hk-freeSpectate') === -1);
                    } catch (e) { }
                    try {
                        if (hs && typeof hs._lmCommitBindings === 'function') {
                            /* #212 review: the imported bindings replace every binding (a merge kept another tab's) */
                            if (typeof lmBagTouch === 'function') lmBagTouch('ogarioHotkeys');
                            if (!hs._lmCommitBindings()) fail('ogarioHotkeys');
                        } else {
                            (window.lmStore || window.localStorage).setItem('ogarioHotkeys', JSON.stringify(window.hotkeys));
                            if (cmds && typeof cmds === 'object') (window.lmStore || window.localStorage).setItem('ogarioHotkeysKnown', JSON.stringify(Object.keys(cmds)));
                        }
                    } catch (e) { fail('ogarioHotkeys'); }
                    try { if (hs && hs.refreshHotkeysMenu) hs.refreshHotkeysMenu(); } catch (e) { }
                }
                /* chat commands, player profiles (also the skin links of an older export's skin
                 * collections, which loadProfiles moves into them) */
                if (sel('ogarioCommands')) { try { this._lmImportCommandsLive(); } catch (e) { fail('ogarioCommands'); } }
                if (importedProfiles) {
                    // The imported theme is now in effect, including profile color defaults.
                    app._lmImportProfilesPending = wasProfilesPending;
                    app._lmImportSlotsPending = wasSlotsPending;
                    applyImportedProfiles();
                    // Publish the validated settings only after the actual profile count is settled.
                    if (hasSettings) { try { this.saveSettings(defaultmapsettings, 'ogarioSettings'); } catch (e) { } }
                } else if (sel('ogarioSettings') && touched.indexOf('lmSkinCollections') !== -1) {
                    // An older export's skin collections: a failed migration or a profile latch
                    // keeps them for the next load and is reported, not claimed as done.
                    try { if (this._lmImportProfilesLive() === false || app._lmSkinColWait) fail('lmSkinCollections'); }
                    catch (e) { app._lmProfileStorageFailed(); fail('lmSkinCollections'); }
                }
            } finally {
                app._lmImportProfilesPending = wasProfilesPending;
                app._lmImportSlotsPending = wasSlotsPending;
            }
            return need;
        },
        /* Import: the chat commands that were just written, into the running commands and the
         * Hotkeys window's command boxes */
        _lmImportCommandsLive(committed?: string) {
            var stored: Record<string, string> | null;
            try { stored = committed === undefined ? readLocalStorageJSON('ogarioCommands', null, true) : JSON.parse(committed); }
            catch (e) { if (window.legendmod6) window.legendmod6._lmCommandsReadBlocked = true; throw e; }
            if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return;
            /* A committed versioned map is the complete durable view, not the
             * incoming partial file. Reset defaults before merging so a peer-deleted
             * command cannot remain live in a stale tab. Legacy imports keep their old semantics. */
            if (committed !== undefined) defineChatCommand();
            hotkeysSetup._lmCommandsMerge(stored);
            if (committed !== undefined) {
                var rows = lmBagRows(chatCommand), gone: Record<string, true> = Object.create(null);
                for (var k of Object.keys(rows)) if (!Object.prototype.hasOwnProperty.call(stored, k)) gone[k] = true;
                lmBagLoad('ogarioCommands', committed, rows, stored);
                lmBagNote('ogarioCommands', committed, rows, true, gone);
            }
            $('#hotkeys .command-in').each(/** @this {HTMLInputElement} */ function (this: HTMLInputElement) {
                if (Object.prototype.hasOwnProperty.call(chatCommand, this.id)) $(this).val(chatCommand[this.id]);
            });
        },
        /* Import: the player profiles that were just written, loaded again with their skins list,
         * the selected profile's nick, tag, skin and colour, and the multibox slots */
        /** @param {boolean} [adoptSlots] @param {boolean} [strict] @param {boolean} [foreign] the list came
         * from outside this device's own one (an import, a cloud pull) */
        _lmImportProfilesLive(adoptSlots?: boolean, strict?: boolean, foreign?: boolean) {
            var mbWas = typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbProfilesNow === 'function' ? lmMbProfilesNow([]) : null;
            /* #240: the profiles before, for the accounts given to them on this device (spect/mb-login.js
             * lmMbPaccRemap; review PACC-R03: a foreign list keeps none, the hidden places keep theirs only
             * while the hidden profiles are unchanged; undefined: not readable, so not the same) */
            var before = Array.isArray(profiles) ? profiles.map(function (p) { return Object.assign({}, p); }) : [];
            var hiddenRaw = function (): string | null | undefined {
                try { return (window.lmStore || window.localStorage).getItem('ogarioPlayerProfilesExtra'); } catch (e) { return undefined; }
            };
            var hiddenBefore = hiddenRaw();
            if (this.loadProfiles(strict ? { adoptSlots: !!adoptSlots } : undefined) === false) return false;
            var hiddenAfter = hiddenRaw();
            /* #240 review 7707592464 PACC-R08 residual: this device's own rewrite (no foreign list: the old skin
             * collections of an older export) kept every binding with its profile in its own transaction
             * (app-profiles.js _lmSkinCollectionsToProfiles, lmMbPaccLocalStep): nothing to remap after it */
            if (foreign && typeof window.lmMbPaccRemap === 'function') window.lmMbPaccRemap(before, profiles, true, hiddenBefore !== undefined && hiddenBefore === hiddenAfter);
            if (strict) this._lmHiddenSel = null;
            var list = $('#skins');
            if (list.length) {
                list.find('.skin-box').remove();
                for (var e = 0; e < profiles.length; e++) {
                    list.append(this._lmProfileBoxHtml(e));
                    this.setSkinPreview(profiles[e].skinURL, 'profile-' + e);
                }
            }
            /* (loadProfiles read the Multibox players' profiles again: the import's or this device's) */
            var previousWas = this._lmMbWas;
            this._lmMbWas = mbWas;
            try { this.setProfile(); } finally {
                if (previousWas === undefined) delete this._lmMbWas;
                else this._lmMbWas = previousWas;
            }
            if (defaultmapsettings.multiBoxShadow) this.setProfileboxShadow();
            this.profiling();
            return !this._lmProfileWriteBlocked;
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
        /** @param {string[]} keys primary key first, then its obsolete recovery records
         * @param {() => boolean | void} [removedHook] runs once the keys are removed, before the reload; false (or a
         * throw): its part of the reset was refused (#210 SET-R15), the removed keys come back and nothing reloads */
        _lmResetStoredSettings(keys: string[], removedHook?: () => boolean | void) {
            var v2 = window.lmStore && typeof window.lmStore.syncV2Snapshot === 'function' && window.lmStoreRules && window.lmStoreRules.syncV2 && window.LM && window.LM.settings && window.LM.settings.syncV2ResetStored;
            if (v2) {
                var ok = false;
                try { ok = v2(keys); } catch (e) { }
                if (!ok) {
                    try { if (window.toastr) toastr.warning(lmT('modules.smalltools.storageFull')); } catch (eW) { }
                    return false;
                }
                window._lmSettingsReload = true;
                window.location.reload();
                return true;
            }
            /** @type {Record<string, string | null>} */
            var backup: Record<string, string | null> = Object.create(null);
            /** @type {string[]} */
            var removed: string[] = [];
            var restore = function () {
                var failed = false;
                removed.slice().reverse().forEach(function (k) {
                    /* #276 A5-PERSIST-12: only a key still removed comes back: one another tab wrote meanwhile is newer */
                    try { if ((window.lmStore || window.localStorage).getItem(k) === null) (window.lmStore || window.localStorage).setItem(k, /** @type {string} */ ((backup[k]) as string)); }
                    catch (eR) { failed = true; }
                });
                if (failed) console.error('[LM] Settings reset rollback incomplete.');
                try { if (window.toastr) toastr.warning(lmT('modules.smalltools.storageFull')); } catch (eW) { }
            };
            try {
                keys.forEach(function (k) { backup[k] = (window.lmStore || window.localStorage).getItem(k); });
                // Remove the primary last; retain all recoverable originals on failure.
                keys.slice().reverse().forEach(function (k) {
                    if (backup[k] === null) return;
                    (window.lmStore || window.localStorage).removeItem(k);
                    removed.push(k);
                });
                /* #269: the reset is kept before the reload (the store writes in batches) */
                if (removed.length && window.lmStore && !window.lmStore.flush()) throw new Error('Storage refused the reset');
            } catch (e) {
                restore();
                return false;
            }
            if (!removed.length) return false;
            if (removedHook) {
                var hookOk = false;
                try { hookOk = removedHook() !== false; } catch (eHook) { }
                if (!hookOk) { restore(); return false; }
            }
            window._lmSettingsReload = true;
            window.location.reload();
            return true;
        },
        restoreSettings() {
            /* a Theme Workshop preview ends first (its sounds are gameplay settings) */
            if (window.LMThemeWorkshop && window.LMThemeWorkshop.settle) { try { window.LMThemeWorkshop.settle(); } catch (eTw) { } }
            /* a slider change waiting for its save (400 ms): not saved over the reset; saved again when the reset
             * is refused and nothing reloads (#265 MED-SETTINGS-RESET-PENDING: it was lost, also at pagehide) */
            var pendingSave = this._lmSettingsSaveT != null;
            clearTimeout(this._lmSettingsSaveT);
            this._lmSettingsSaveT = null;
            /* lm-mobile-prefs: the phone settings of Settings > Mobile / Touch (LMmobile.js, #198) are reset
             * with the rest of the Settings tab; the edited control layouts (lm-mobile-layouts) stay */
            /* with cross-domain sync on, the reset is stamped as the newest change: the pull after the
             * reload must not bring back an older copy from another site (settings-io.js syncNoteReset) */
            var reset = this._lmResetStoredSettings(['ogarioSettings', 'lmPresetUndo', 'dyinglight1load', 'lm-mobile-prefs'], function () {
                var ls = window.LM && window.LM.settings;
                return ls && typeof ls.syncNoteReset === 'function' ? ls.syncNoteReset() : true;
            });
            if (!reset && pendingSave) this._lmSettingsSaveSoon();
        },
        setSettings(id, checked) {
            /* a gameplay setting's name: a key of LM_SETTINGS_DEFAULTS (map-settings.js). Declared here,
             * not beside this object: the tests run this method on its own. */
            /** @param {string} k @returns {k is LmSettingKey} */
            function isSettingKey(k: string): k is LmSettingKey {
                return Object.prototype.hasOwnProperty.call(LM_SETTINGS_DEFAULTS, k);
            }
            /* #232 ARCH-01: the one validated write (lmSettingWrite, setting-writer.js) maps the old keys and
             * values ("Jelly physics" of older scripts, imports and Undo copies: the cell physics choice it
             * gives, #126; Mass format 0: the 12.3k or exact it shows now), fits the value to the setting
             * (scripts call this too: LM_SETTINGS_SCHEMA), writes it with its copies (the old switch, ogario)
             * and keeps it as the player's choice under a session override; a value it refuses changes
             * nothing. This method adds what a change by the player does: the effects, settingApplied, the
             * slider and the save. */
            var _lmW = null === checked ? null : lmSettingWrite(id, checked, 'user');
            if (_lmW) {
                id = _lmW.key;
                checked = _lmW.value;
                /* the value before this call: a press of a Settings switch sends its old value first
                 * (Switchery in a label), so a notice is given only for a real change */
                var _lmSetWas = _lmW.previous;
                /* the same value again (a script, a profile, an older caller): the effects that
                 * belong to a change (canvas resize, HUD shown, notices) are not run again; the
                 * save below still stores it */
                var _lmSame = _lmW.same;
                /* its switch or dropdown shows the value without running anything (a slider: below) */
                this._lmOptionUi(id);
                switch (id) {
                    /* the optional sounds are loaded once they are on (also "true" from a script) */
                    case 'x16Sound':
                    case 'non16Sound':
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
                        /* turned off: an open Game Over card goes (#270 RESP-04) */
                        if (!checked && window.legendmod && legendmod._lmGameOverCard) legendmod._lmGameOverCard.retire(true);
                        break;
                    /* the HEX fields of the in-game colour pickers: off, they go at once; on, an open picker gets one */
                    case 'hexColorFields':
                        if (window.Settings && typeof window.Settings._lmHexFieldsApply === 'function') window.Settings._lmHexFieldsApply();
                        break;
                    case 'autoResp':
                    case 'mbAutoRespawn':
                        if (id === 'autoResp') this.setAutoResp();
                        if (!(typeof lmEffectiveAutoRespawn === 'function' ? lmEffectiveAutoRespawn() :
                            (defaultmapsettings.autoResp === true && defaultmapsettings.mbAutoRespawn === true))) {
                            if (window.legendmod && legendmod._lmSpawnAutoRetry) {
                                legendmod._lmSpawnRetrySeq = (legendmod._lmSpawnRetrySeq || 0) + 1;
                                legendmod._lmSpawnAutoRetry = false;
                            }
                            var _lmAuUnits = typeof lmMbUnits === 'function' ? lmMbUnits() : null;
                            for (var _lmAuI = 0; _lmAuUnits && _lmAuI < _lmAuUnits.length; _lmAuI++) {
                                /* the unit's own transition (#253 ROOT-A02-07, spect/unit-spawn.js) */
                                var _lmAuU = _lmAuUnits[_lmAuI];
                                if (_lmAuU && typeof _lmAuU._lmAutoRespOff === 'function') _lmAuU._lmAutoRespOff();
                            }
                        }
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
                    case 'highDPI':
                        if (_lmSame) break;
                        if (typeof drawRender !== 'undefined' && drawRender && drawRender.resizeCanvas) {
                            drawRender.resizeCanvas();
                        }
                        break;
                    case 'showMiniMap':
                        this.setMiniMap();
                        break;
                    /* #270: the panels these flags open follow a change from any source (a sync pull, a history
                     * Restore, a settings profile, an import): only the import showed it, the others left the old
                     * panel on screen and the next press of its button only put the flag back */
                    case 'showSkinsPanel':
                        if (!_lmSame) this.setShowSkinsPanel();
                        break;
                    case 'showQuickMenu':
                    case 'showQuickBots':
                        /* #276 A7-LIFE-08: Show Quick Menu turned on (the switch, a profile, an import) while the Battle Royale or
                         * Delta HUD is open is the player's choice, as its button is: the Quick Menu opens in their place (the
                         * HUD before Battle Royale is not brought back over it). applyQuickPanels wrote it off again. */
                        if (!_lmSame && id === 'showQuickMenu' && checked === true && (this._lmQuickBR || this._lmQuickDelta)) {
                            if (this._lmQuickInBR) this._lmQuickBefore(null);
                            this.setQuickPanel('menu');
                        } else if (!_lmSame) this.applyQuickPanels();
                        break;
                    case 'hideSkinUrl':
                        if (!_lmSame) this.setHideSkinUrl();
                        break;
                    case 'showMiniMapGrid':
                        if (!_lmSame) this.resetMiniMapSectors();
                        break;
                    case 'customBgSectorsSymbol':
                        if (!_lmSame) this.setCustomBgSectorsSymbol();
                        break;
                    case 'showCustomMapBg':
                        if (typeof drawRender !== 'undefined' && drawRender) drawRender._lmBgDirty = true;
                        break;
                    case 'lbRightAlign':
                        this.setLbAlign();
                        break;
                    case 'settingsAutoSync':
                        /* on: a pull first; off: the running exchanges end at once (#210 SET-R11) */
                        if (window.LM && window.LM.settings && typeof window.LM.settings.initAutoSync === 'function') {
                            window.LM.settings.initAutoSync();
                        }
                        break;
                    case 'legendRanking':
                        /* #259 "Show me in the Legend ranking": off ends the career sync at once (waiting work dropped,
                         * the profile unpublished); on is a new enrolment (legend-legacy.js, loaded on demand) */
                        if (!_lmSame) {
                            var _lmLegOn = !!checked, _lmLeg = window.LMLegendLegacy;
                            if (_lmLeg) _lmLeg.setEnabled(_lmLegOn);
                            else if (window._lmLoader && typeof window._lmLoader.load === 'function') {
                                window._lmLoader.load('legendLegacy', 'https://www.legendmod.ml/LMexpress/modules/leagues/legend-legacy.js').then(function () {
                                    var M = window.LMLegendLegacy;
                                    if (M && defaultmapsettings.legendRanking === _lmLegOn) M.setEnabled(_lmLegOn);
                                }, function () { /* a failed load: nothing was sending either */ });
                            }
                        }
                        break;
                    case 'errorReports':
                        /* #254 "Send anonymous error reports": off stops the sender at once (rooms/private-rooms.js lmDiag);
                         * BGI-R10: once off, only the player's own switch turns it on again: an import, a sync pull, a
                         * history Restore or a script that brings it back on is refused and the setting stays off */
                        if (window.lmDiag && !window.lmDiag.setting(!!checked, _lmSetWas)) {
                            lmSettingWrite('errorReports', false, 'repair');
                            this._lmOptionUi('errorReports');
                            checked = false;
                            _lmSame = true;
                        }
                        break;
                    /* Issue #19: clear trail data when the minimap trail is turned off */
                    case 'showMiniMapTrail':
                        if (!checked && this._lmTrail) this._lmTrail.length = 0;
                        if (!checked && typeof lmMbTrailsClear === 'function') lmMbTrailsClear(0);
                        break;
                    case 'disableChat':
                        /* #270 CHAT-02: the same value again (a profile, a script) leaves Hide chat as the player set it */
                        if (!_lmSame) this.setDisableChat();
                        break;
                    /* #270 PRIV-01: Streamer Mode and Hide chat follow a change from any source (a history Restore, a sync
                     * pull, a settings profile, Undo, a script), not only an import (its AFTER list): the saved value and
                     * what is on screen (the privacy layer, the chat) stay one */
                    case 'streamMode':
                        if (!_lmSame) this.setStreamMode();
                        break;
                    case 'hideChat':
                        if (!_lmSame) this.setHideChat();
                        break;
                    /* #193 SH-V01: switched off, the chat videos (their players stop) or pictures already
                     * shown go at once; the history does not bring them back */
                    case 'showChatVideos':
                    case 'showChatImages':
                        if (!checked && typeof this._lmHideChatMedia === 'function') this._lmHideChatMedia(id === 'showChatVideos' ? 'video' : 'image');
                        break;
                    case 'autoHideFood':
                        /* turned off: the food it hid (spectating, over 1000 mass) comes back now, not at the
                         * next Play; turned on again in this life, it hides again over 1000 mass */
                        if (!checked) {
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
                    case 'showShortcuts':
                        this.setShortcutsRow();
                        break;
                    case 'showEverything':
                        this.setShowEverything();
                        break;
                    case 'showTargeting':
                        this.setTargetingHUD();
                        break;
                    case 'showTime':
                        /* Show once when enabled from the settings checkbox (not on every 1 s tick). The setting
                         * writes only the box's own display: Show Everything off, Show/hide HUD and the phone
                         * stylesheet hide over it with their classes (#266 FX-UI-31), so a show here undoes none */
                        if (defaultmapsettings.showTime) $('#time-hud').show();
                        this.displayTime();
                        break;
                    case 'timeHudTemplate':
                        this._lmChoiceSync('timeHudTemplate');
                        this.displayTime();
                        break;
                    case 'showLbSectors':
                        if (window.legendmod && typeof window.legendmod._lmRefreshLbGhostData === 'function') {
                            window.legendmod._lmRefreshLbGhostData();
                        }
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
                    /* the choices whose old switches are their copies (lmSettingWrite writes the copies,
                     * also in ogario, and maps a write of a copy to its choice: "Short mass" picks 12.3k or
                     * exact, the virus mass shots switch Full or the mass). The cell physics (#126): the
                     * renderer reads it per frame (render-frame.js _lmFrameJelly), so a switch needs no
                     * reload. Here only their dropdowns. */
                    case 'massFormat':
                    case 'cellPhysicsMode':
                    case 'virMassType':
                        this._lmChoiceSync(id);
                        break;
                    case 'showStatsPING':
                    case 'showStatsScore':
                        if (!_lmSame && defaultmapsettings.showStats) this.displayStats();
                        break;
                    case 'hideUserForms':
                        this.setHideUserForms();
                        break;
                    /* the bubble is a look of Cursor tracking: choosing it turns Cursor tracking on, and
                     * Cursor tracking off takes it off too, so a save never holds the bubble alone
                     * (older versions drew it alone: lmFoldLegacySettings turns Cursor tracking on then) */
                    case 'cursorTracking':
                        if (!checked && defaultmapsettings.bubbleCursorTracker) {
                            lmSettingSet('bubbleCursorTracker', false, 'cursorTracking', false);
                            this._lmOptionUi('bubbleCursorTracker');
                        }
                        break;
                    case 'bubbleCursorTracker':
                        if (checked && !defaultmapsettings.cursorTracking) {
                            lmSettingSet('cursorTracking', true, 'bubbleCursorTracker', false);
                            this._lmOptionUi('cursorTracking');
                        }
                        break;
                    /* switched on: brew now if a slot holds an obtained potion and none is brewing (the
                     * potion events and their timers call it later); off: autobrew() returns at once */
                    case 'autobrewing':
                        if (checked && typeof LM.autobrew === 'function') LM.autobrew();
                        /* #236: each logged-in Multibox account brews on its own socket too */
                        if (checked && typeof LM.lmUnitEcoAll === 'function') LM.lmUnitEcoAll();
                        break;
                    /* #236 item 5: switched on, P1 (_lmPotionAuto) and each Multibox account check now;
                     * off: nothing more is opened */
                    case 'autoOpenFullPotions':
                    case 'autoSkipBrewTokens':
                        if (checked && typeof LM._lmPotionAuto === 'function') LM._lmPotionAuto();
                        if (checked && typeof LM.lmUnitEcoAll === 'function') LM.lmUnitEcoAll();
                        break;
                    /* the status friends see goes to agar.io for a change from any source: the
                     * switch (its change), an import, a settings profile, a script */
                    case 'onlineStatus':
                        if (!_lmSame) { try { Settings.switchOnlineStatus(); } catch (eOs) { } }
                        break;
                    case 'tweenMaxEffect':
                        this.setTweenMaxEffect();
                        break;
                    /*case 'showPartyBots':
                        this.displayPartyBots();
                        break;*/
                    case 'showStats':
                        /* the same value again: nothing to do (a change's effects only; the HUD hides of Show
                         * Everything, Show/hide HUD and the phone are classes over this display, #266 FX-UI-31) */
                        if (_lmSame) break;
                        this.displayStats();
                        /* displayStats() hides the HUD when the option is off; only show it when on. */
                        if (defaultmapsettings.showStats) $('#stats-hud').show();
                        break;
                    case 'blockPopups':
                        this.setBlockPopups();
                        break;
                    /* the GPU context's anti-aliasing (render-backend-pref.js) */
                    case 'glAntialias':
                        lmGlAASet(this, _lmSame);
                        break;
                    case 'multiBoxShadow':
                        if (checked) this.setProfileboxShadow();
                        else this.eraseProfileboxShadow();
                        break;
                    case 'multiboxAmount':
                        if (this._lmImportProfilesPending || this._lmImportSlotsPending) break;
                        this.ensureMbSlots();
                        if (defaultmapsettings.multiBoxShadow) this.setProfileboxShadow();
                        else this.eraseProfileboxShadow();
                        break;
                }
                /* settingApplied (window._lmHooks, LmHookMap): a setting's owner reacts to it
                 * itself, synchronously, before the slider and the save below: the merge settings
                 * (mergeTimer, mergeRings, hudMergeSound) in mergetimer.js, noSkins in
                 * app-visibility.js, the renderer (renderBackend with its read-only copies
                 * pixiRenderer and webgl2Acceleration) in render-backend-pref.js. Sent for every applied setting, the same value again too (same:
                 * true; an owner that reacts only to a change returns then). */
                var _lmHk = window._lmHooks;
                if (_lmHk && isSettingKey(id) && _lmHk.has('settingApplied')) _lmHk.emit('settingApplied', { key: id, value: checked, previous: _lmSetWas, same: _lmSame });
                /* a setting with a slider (addSliderBox): the slider and its value show the value
                 * (no event), and the slider's callback runs, also for a script or a preset */
                var _lmSlCb = this._lmSliderCb;
                if (_lmSlCb && Object.prototype.hasOwnProperty.call(_lmSlCb, id)) {
                    this._lmSliderShow(id, checked, !this._lmSliderInput);
                    if (_lmSlCb[id] && typeof this[/** @type {LmAppCallback} checked just before */ ((_lmSlCb[id]) as LmAppCallback)] === 'function') this[/** @type {LmAppCallback} */ ((_lmSlCb[id]) as LmAppCallback)]();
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
            var v = /** @type {LmSettingsByName} */ ((defaultmapsettings) as LmSettingsByName)[key], el = /** @type {HTMLInputElement | null} a switch, or a dropdown (only its value is used) */ ((document.getElementById(key)) as HTMLInputElement | null);
            if (el && el.type === 'checkbox') {
                if (el.checked === !!v) return;
                el.checked = !!v;
                /* #243 MFX-R25: while this change runs the box is marked as only showing a value set elsewhere (an
                 * import, a profile, a sync, an Undo); a listener that acts on the player's own toggle (the Music FX
                 * switch starts the radio) leaves it alone */
                var shown = el as HTMLInputElement & { _lmShown?: boolean };
                shown._lmShown = true;
                try { el.dispatchEvent(new Event('change', { bubbles: false })); } catch (e) { } finally { shown._lmShown = false; }
                /* the "Needs: ..." notes follow settingApplied (app-menu-build.js, #266 FX-UI-37) */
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
        /* #253 ROOT-A11-05: the one presentation refresh of a Settings slider (addSliderBox) by its writers (setSettings,
         * the profile count): the slider and its value text show v, and with knob its rangeslider knob follows (not
         * while the player drags it). No event: nothing runs or saves for it. */
        _lmSliderShow(id: string, v: unknown, knob: boolean) {
            $('#' + id + '-slider').val(v);
            $('#' + id + '-value').text(v);
            if (knob) this._lmSliderKnob(id);
        },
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

                    this._lmSkinPopoverMedia($("#skin-popover"), false);
                    $("#skin-preview").children().remove();
                    $("#skin-preview").removeClass("default");
                    /* Build with attributes, not string HTML: the skin URL may contain quotes. The enlarged
                     * video's autoplay muted loop are in data-content (the popover's sanitizer allows them,
                     * popover-video.js), so it plays silent from its first frame (#241). data-animation false
                     * (Bootstrap reads it as the animation option, this anchor only: the image preview keeps
                     * its fade): show and hide complete at once, so the shown / hidden callbacks of a fade
                     * still running (a quick close and reopen, the menu hidden while it opened) cannot detach
                     * the tip of the next opening or play its video again (VP-R04). */
                    var _lmVidSrc = String(e.src);
                    $("#skin-preview").append($('<a href="#" id="skin-popover" data-toggle="popover" title="" data-html="true" data-animation="false"></a>').attr('data-content', $('<div>').append($('<video width="350" autoplay muted loop></video>').attr('src', _lmVidSrc)).html()));
                    $("#skin-popover").append($('<video id="videoskinpreview" width="350" controls></video>').attr('src', _lmVidSrc));
                    this._lmSkinPopoverMedia($("#skin-popover"), true);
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
        /* #241 the enlarged video of the video skin preview's popover (a: #skin-popover). bind false: its
         * popover video (only this anchor's) is paused and freed and the handlers below are removed; bind
         * true then adds them once (namespace .lmSkinPv): on show a playing thumbnail of the anchor is paused
         * (not resumed after: the player starts it again) and, while the enlarged view is open, a thumbnail
         * started again (its own controls, a tap on a phone) is paused at once (VP-R03); on inserted (the
         * tip just put in the page, in the same task as its markup: before any autoplay can start) the
         * enlarged video is made muted and inline (VP-R01: playsinline is not in the sanitizer's list, so it
         * is set on the live element; at shown it came after the fade); on shown it plays (a refused play()
         * is ignored, no retry); on hide it is paused and freed. Hiding the menu or leaving its tab closes
         * the enlarged view (_lmSkinPopoverClose, VP-R02). */
        _lmSkinPopoverMedia(a, bind) {
            var app = this;
            var tipOpen = function (): boolean {
                var pop = a.data<{ $tip?: LmJQuery } | null | undefined>('bs.popover');
                return !!(pop && pop.$tip && pop.$tip.hasClass('in'));
            };
            var videos = function (): HTMLVideoElement[] {
                var pop = a.data<{ $tip?: LmJQuery } | null | undefined>('bs.popover');
                return pop && pop.$tip ? (pop.$tip.find('.popover-content video').toArray() as HTMLVideoElement[]) : [];
            };
            var quiet = function (v: HTMLVideoElement) {
                v.defaultMuted = true;
                v.muted = true;
                v.loop = true;
                v.playsInline = true;
                v.setAttribute('playsinline', '');
            };
            var release = function () {
                videos().forEach(function (v) {
                    try { v.pause(); } catch (eP) { }
                    v.removeAttribute('src');
                    try { v.load(); } catch (eL) { }
                });
            };
            /* also at shown: the click that opened it on the thumbnail's controls can start that one after show */
            var pauseThumbs = function () {
                a.children('video').each(function () {
                    var v = this as HTMLVideoElement;
                    if (!v.paused) { try { v.pause(); } catch (eP) { } }
                });
            };
            var thumbsOff = function () { a.children('video').off('.lmSkinPv'); };
            release();
            thumbsOff();
            a.off('.lmSkinPv');
            if (!bind) return;
            /* once per page: the menu hidden (Play, Spectate, Escape, any direct writer: the one detector) */
            if (!app._lmSkinPvMenuHook && typeof window !== 'undefined' && window._lmHooks) {
                app._lmSkinPvMenuHook = true;
                window._lmHooks.on('menuVisibility', function (d) { if (!d.visible) app._lmSkinPopoverClose(); });
            }
            a.on('show.bs.popover.lmSkinPv', function (ev) {
                if (ev.target !== a[0]) return;
                pauseThumbs();
                thumbsOff();
                a.children('video').on('play.lmSkinPv', function (this: HTMLElement) {
                    var v = this as HTMLVideoElement;
                    if (tipOpen()) { try { v.pause(); } catch (eP) { } }
                });
            }).on('inserted.bs.popover.lmSkinPv', function (ev) {
                if (ev.target === a[0]) videos().forEach(quiet);
            }).on('shown.bs.popover.lmSkinPv', function (ev) {
                if (ev.target !== a[0] || !tipOpen()) return;
                pauseThumbs();
                videos().forEach(function (v) {
                    quiet(v);
                    try {
                        var p = v.play();
                        if (p && typeof p.catch === 'function') p.catch(function () { });
                    } catch (eP) { }
                });
            }).on('hide.bs.popover.lmSkinPv', function (ev) {
                if (ev.target !== a[0]) return;
                release();
                thumbsOff();
            });
        },
        /* #241 VP-R02: closes the open enlarged view of the video skin preview (its hide frees the video,
         * the anchor keeps its handlers for the next open). Bootstrap's click toggle is told it is closed
         * (inState.click), or the next click on the thumbnail would only close it again. Nothing open:
         * nothing. Called on menuVisibility (hidden) and when the menu leaves the Home tab. Only the video
         * preview's anchor (its own #videoskinpreview thumbnail): the image preview has the same id and keeps
         * its own open state and fade, never closed from here (VP-R05). */
        _lmSkinPopoverClose() {
            var a = $('#skin-popover');
            if (!a.children('#videoskinpreview').length) return;
            var pop = a.data<{ $tip?: LmJQuery; inState?: { click?: boolean } } | null | undefined>('bs.popover');
            if (!pop || !pop.$tip || !pop.$tip.hasClass('in')) return;
            if (pop.inState) pop.inState.click = false;
            try { a.popover('hide'); } catch (eH) { }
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
            /* the preview is emptied below: its enlarged popover video stops and is freed first (#241) */
            if (e === 'skin-preview') this._lmSkinPopoverMedia($('#skin-popover'), false);
            if (t.includes && (t.includes(".mp4") || t.includes(".webm") || t.includes(".ogg"))) {
                //if (t.includes(".mp4") || t.includes(".webm") || t.includes(".ogg")) {
                //console.log("stage 1 videos");

                if ($('#' + e).empty().addClass('default'), t && 0 !== t.length) {
                    //console.log("stage 1 images/videos: " + t);
                    var app = this;
                    var o = new (/** @type {typeof Video & { new(): Video }} */ (((Video)) as typeof Video & { new(): Video }))();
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
                        o = /** @type {Video} an <img> with the fields of new Video() */ ((checktypeImgVid) as Video);
                    o.crossOrigin = 'anonymous';
                    o.referrerPolicy = 'no-referrer';
                    o.referrer = 'no-referrer';
                    /* an Imgur skin through the proxy when imgurProxy is on (skinresolver.js, kind 'proxy'),
                     * Imgur itself if the proxy fails; any other skin from its own URL */
                    var pv = _lmSkinRes().resolve(t), pvTry = !!(pv && pv.kind === 'proxy' && pv.cands[0]);
                    o.src = pvTry && pv ? pv.cands[0] : t;
                    // o = new Image();

                    o.onload = function () {
                        if (previewReqs[e] !== req) return;
                        app.changeSkinPreview(o, e);
                    };
                    /* a dead link or a host that blocks cross-origin use failed silently */
                    o.onerror = function () {
                        if (previewReqs[e] !== req) return;
                        if (pvTry) { pvTry = false; o.src = t; return; }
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
        setHideUserForms() {
            if (typeof document === 'undefined' || !document.head) return;
            var id = 'lm-hide-user-forms-css';
            var el = document.getElementById(id);
            if (!defaultmapsettings.hideUserForms) {
                if (el && el.parentNode) el.parentNode.removeChild(el);
                return;
            }
            if (!el) {
                el = document.createElement('style');
                el.id = id;
                el.textContent = '#profile .agario-profile-panel:not(#exp-bar),#profile .agario-panel-freecoins,#profile .agario-panel-gifting,#profile .agario-shop-panel,#profile #dailyquests-panel,#main-panel .btn-login-play{display:none!important}#main-panel .btn-play-guest{width:100%!important}';
                document.head.appendChild(el);
            }
        },
        setCustomBgSectorsSymbol() {
            if (typeof drawRender !== 'undefined' && drawRender) {
                drawRender._lmBgDirty = true;
            }
            if (typeof this.resetMiniMapSectors === 'function') {
                this.resetMiniMapSectors();
            }
        },
    });
    window._lmCore_app_menu = true;
})();
