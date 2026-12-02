// @ts-check
/* Settings Export/Import UI controls (Switchery toggles, Download JSON, Load from file).
 * Extracted from LMexpress.js (L1559-1643, L1874-1893).
 *
 * Depends on: settings/settings-io.js (parseLegendJSONAPI, saveLegendJSONAPI),
 *             utils/clipboard.js (copy), i18n/i18n-bridge.js (_lmxT, _lmxE)
 */
(function () {
    'use strict';
    if (window._lmSettingsUILoaded) return;
    window._lmSettingsUILoaded = true;

    /** @type {LmModules} */ var LM = window.LM = window.LM || {};
    LM.settings = LM.settings || {};

    var xT = window._lmxT || String;
    var xE = window._lmxE || String;

    /** Initialize the Legend Mod export/import toggles and file buttons inside the Settings modal. */
    function LegendSettingsfirst() {
        $('#export-settings').before('<label><input type="checkbox" id="export-LegendSettings" class="js-switch" data-switchery="true" checked style="display: none;"> <span data-i18n="lmx.ex.legendModSettings">' + xE('lmx.ex.legendModSettings') + '</span></label>');
        var elemLegendSwitch = document.querySelector('#export-LegendSettings');
        var ogarioswitchbackcolor = $('input#export-ogarioThemeSettings.js-switch').next().css('background-color');
        window.switcheryLegendSwitch = new Switchery(elemLegendSwitch, {
            size: 'small',
            color: ogarioswitchbackcolor,
            jackColor: 'rgb(250, 250, 250)'
        });

        $('#import-settings').before('<label><input type="checkbox" id="import-LegendSettings" class="js-switch" data-switchery="true" checked style="display: none;"> <span data-i18n="lmx.ex.legendModSettings">' + xE('lmx.ex.legendModSettings') + '</span></label>');
        var elemLegendSwitch2 = document.querySelector('#import-LegendSettings');
        window.switcheryLegendSwitch2 = new Switchery(elemLegendSwitch2, {
            size: 'small',
            color: ogarioswitchbackcolor,
            jackColor: 'rgb(250, 250, 250)'
        });

        try {
            window.LegendJSON = JSON.parse(/** @type {HTMLTextAreaElement} */ (document.getElementById('export-settings')).value);
        } catch (e) {
            console.warn('Invalid settings JSON:', e);
        }
        LegendSettingsfirstAPI(window.LegendJSON, window.switcheryLegendSwitch);

        $('#export-settings-btn').click(function () {
            /* ogario's export handler runs on document after this click, rewriting the textarea without API keys */
            setTimeout(function () {
                LegendSettingsfirstAPI(window.LegendJSON, window.switcheryLegendSwitch);
                if (typeof window.copy === 'function' && window.copy($('#export-settings').val()) && window.toastr) {
                    toastr.success(xT('lmx.ex.settingsCopied'));
                }
            }, 0);
        });

        if (!document.getElementById('lm-export-download')) {
            $('<button id="lm-export-download" class="btn btn-block btn-primary" type="button" data-i18n="lmx.ex.downloadSettings">' + xE('lmx.ex.downloadSettings') + '</button>')
                .insertAfter('#export-settings-btn')
                .on('click', function () {
                    var text = $('#export-settings').val() || '';
                    if (!text) {
                        if (window.toastr) toastr.warning(xT('lmx.ex.pressExportFirst'));
                        return;
                    }
                    var a = document.createElement('a');
                    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
                    a.download = 'legendmod-settings.json';
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
                });

            var fileIn = $('<input type="file" accept=".json,.txt,application/json,text/plain" style="display:none">');
            $('<button id="lm-import-file" class="btn btn-block btn-primary" type="button" data-i18n="lmx.ex.loadSettingsFile">' + xE('lmx.ex.loadSettingsFile') + '</button>')
                .insertBefore('#import-settings')
                .on('click', function () { fileIn.val(''); fileIn.trigger('click'); });
            fileIn.insertBefore('#import-settings').on('change', /** @this {HTMLInputElement} */ function () {
                var file = this.files && this.files[0];
                if (!file) return;
                var reader = new FileReader();
                reader.onload = function () {
                    $('#import-settings').val(String(reader.result || ''));
                    if (window.toastr) toastr.info(xT('lmx.ex.fileLoaded'));
                };
                reader.onerror = function () {
                    if (window.toastr) toastr.error(xT('lmx.ex.fileReadError'));
                };
                reader.readAsText(file);
            });
        }

        $('#import-settings-btn').clone().insertAfter('#import-settings-btn').attr('id', 'import-settings-btn2');
        $('#import-settings-btn').hide();
        $('#import-settings-btn2').click(function () {
            LegendSettingsImport(window.switcheryLegendSwitch2);
            return window.switcheryLegendSwitch, window.switcheryLegendSwitch2;
        });
    }

    /** @param {any} LegendJSON the settings JSON (JSON.parse result) @param {{ isChecked(): boolean } | undefined} switcheryLegendSwitch a Switchery instance */
    function LegendSettingsfirstAPI(LegendJSON, switcheryLegendSwitch) {
        if (switcheryLegendSwitch && switcheryLegendSwitch.isChecked()) {
            try { LegendJSON = JSON.parse(/** @type {HTMLTextAreaElement} */ (document.getElementById('export-settings')).value); }
            catch (e) { console.warn('Invalid settings JSON:', e); return; }
            window.LegendJSON = LegendJSON;
            if (typeof window.parseLegendJSONAPI === 'function') window.parseLegendJSONAPI(LegendJSON);
            /** @type {HTMLTextAreaElement} */ (document.getElementById('export-settings')).value = JSON.stringify(LegendJSON, null, 4);
        } else {
            try { LegendJSON = JSON.parse(/** @type {HTMLTextAreaElement} */ (document.getElementById('export-settings')).value); }
            catch (e) { console.warn('Invalid settings JSON:', e); return; }
            window.LegendJSON = LegendJSON;
            if (typeof window.parseLegendJSONAPI === 'function') window.parseLegendJSONAPI(LegendJSON);
            delete LegendJSON.legendSettings;
            /** @type {HTMLTextAreaElement} */ (document.getElementById('export-settings')).value = JSON.stringify(LegendJSON, null, 4);
        }
        return LegendJSON;
    }

    /* an import waiting for its 100 ms timer: a second click (a double click on Import) wrote the
     * Legend Mod part again over the first one's transaction (no language switch, no Reload offer,
     * the wrong backup) and ran the main import twice */
    var importPending = false;

    /** @param {{ isChecked(): boolean } | undefined} switcheryLegendSwitch2 a Switchery instance */
    function LegendSettingsImport(switcheryLegendSwitch2) {
        if (importPending) return;
        /* a transaction left by a direct saveLegendJSONAPI() call (a userscript or addon) that
         * no main import took: dropped, or this file's part would not be written and the main
         * import (with the Legend Mod switch on or off) would take the stale one: a rollback of
         * the addon's write, its language and plugin stops (no import of ours waits here:
         * importPending is false) */
        if (LM.settings && typeof LM.settings.importTx === 'function') LM.settings.importTx();
        if (switcheryLegendSwitch2 && switcheryLegendSwitch2.isChecked()) {
            var field = /** @type {HTMLTextAreaElement} */ (document.getElementById('import-settings'));
            var snapshot = field.value;
            /** @type {Record<string, unknown>} */
            var parsed;
            try {
                parsed = JSON.parse(snapshot);
                if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new TypeError('Invalid import root');
            } catch (e) {
                window._lmCloudConfirmedScripts = {};
                console.warn('Invalid import JSON:', e);
                if (window.toastr) toastr.error(xT('lmx.ex.importInvalid'));
                return;
            }
            importPending = true;
            setTimeout(function () {
                try {
                    var current = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('import-settings'));
                    if (!current || current.value !== snapshot) {
                        if (window.toastr) toastr.error(xT('lmx.ex.importInvalid'));
                        return;
                    }
                    // Both import phases read the same snapshot in the same event-loop turn.
                    window.LegendJSON = parsed;
                    window._lmImportReload = [];
                    if (typeof window.saveLegendJSONAPI === 'function' && window.saveLegendJSONAPI() === false) { window._lmImportReload = null; return; }
                    var afterConfirm = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('import-settings'));
                    if (!afterConfirm || afterConfirm.value !== snapshot) {
                        if (window.toastr) toastr.error(xT('lmx.ex.importInvalid'));
                        return;
                    }
                    $('#import-settings-btn').click();
                } finally {
                    importPending = false;
                    // If the main handler never took ownership, undo this partial import.
                    if (LM.settings && typeof LM.settings.importTx === 'function') LM.settings.importTx(true);
                    window._lmCloudConfirmedScripts = {};
                }
            }, 100);
        } else {
            window._lmImportReload = null;
            $('#import-settings-btn').click();
        }
    }

    LM.settings.initUI         = LegendSettingsfirst;
    LM.settings.firstAPI       = LegendSettingsfirstAPI;
    LM.settings.importSettings = LegendSettingsImport;

    if (typeof window.LegendSettingsfirst !== 'function')    window.LegendSettingsfirst    = LegendSettingsfirst;
    if (typeof window.LegendSettingsfirstAPI !== 'function') window.LegendSettingsfirstAPI = LegendSettingsfirstAPI;
    if (typeof window.LegendSettingsImport !== 'function')   window.LegendSettingsImport   = LegendSettingsImport;
})();
