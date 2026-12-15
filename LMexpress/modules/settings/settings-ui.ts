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
     var LM: LmModules = window.LM = window.LM || {};
    LM.settings = LM.settings || {};
    var xT = window._lmxT || String;
    var xE = window._lmxE || String;
    /** Initialize the Legend Mod export/import toggles and file buttons inside the Settings modal. */
    function LegendSettingsfirst() {
        $('#export-settings').before('<label><input type="checkbox" id="export-LegendSettings" class="js-switch" data-switchery="true" checked style="display: none;"> <span data-i18n="lmx.ex.legendModSettings">' + xE('lmx.ex.legendModSettings') + '</span></label>');
        var elemLegendSwitch = document.querySelector('#export-LegendSettings');
        var ogarioswitchbackcolor = $('input#export-ogarioThemeSettings.js-switch').next().css('background-color');
        if (elemLegendSwitch) {
            window.switcheryLegendSwitch = new Switchery(elemLegendSwitch, {
                size: 'small',
                color: ogarioswitchbackcolor,
                jackColor: 'rgb(250, 250, 250)'
            });
            /* #233 DLM-15: focusable, a named switch with its state, as the Settings switches */
            if (window.application && typeof window.application._lmSwitchA11y === 'function') window.application._lmSwitchA11y(elemLegendSwitch);
        }
        $('#import-settings').before('<label><input type="checkbox" id="import-LegendSettings" class="js-switch" data-switchery="true" checked style="display: none;"> <span data-i18n="lmx.ex.legendModSettings">' + xE('lmx.ex.legendModSettings') + '</span></label>');
        var elemLegendSwitch2 = document.querySelector('#import-LegendSettings');
        if (elemLegendSwitch2) {
            window.switcheryLegendSwitch2 = new Switchery(elemLegendSwitch2, {
                size: 'small',
                color: ogarioswitchbackcolor,
                jackColor: 'rgb(250, 250, 250)'
            });
            if (window.application && typeof window.application._lmSwitchA11y === 'function') window.application._lmSwitchA11y(elemLegendSwitch2);
        }
        try {
            window.LegendJSON = JSON.parse(((document.getElementById('export-settings')) as HTMLTextAreaElement).value);
        } catch (e) {
            console.warn('Invalid settings JSON:', e);
        }
        LegendSettingsfirstAPI(window.LegendJSON, window.switcheryLegendSwitch);
        $('#export-settings-btn').click(function () {
            /* ogario's export handler runs on document after this click, rewriting the textarea without API keys.
             * It counts its attempts (application._lmExportGen): only this click's attempt is completed
             * and copied, not the text of an earlier or a later click (a core without the count: as before) */
            var gen = exportGen();
            setTimeout(function () {
                var now = exportGen();
                if (now !== null && now !== (gen || 0) + 1) return;
                if (!LegendSettingsfirstAPI(window.LegendJSON, window.switcheryLegendSwitch)) return;
                if (typeof window.copy !== 'function') return;
                /* #264 DCE-08a: a copy the browser refused is told (the export stays in the box above and Download saves it) */
                var copied = window.copy($('#export-settings').val());
                if (window.toastr) { if (copied) toastr.success(xT('lmx.ex.settingsCopied')); else toastr.warning(xT('game2.copyFailed')); }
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
                    var url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
                    try {
                        a.href = url;
                        a.download = 'legendmod-settings.json';
                        document.body.appendChild(a);
                        a.click();
                    } finally {
                        a.remove();
                        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
                    }
                });
            $('<button id="lm-settings-history-btn" class="btn btn-block btn-info" type="button" data-i18n="lmx.ex.historyBtn">' + xE('lmx.ex.historyBtn') + '</button>')
                .insertAfter('#lm-export-download')
                .on('click', function () { openHistoryModal(); });
            var fileIn = $('<input type="file" accept=".json,.txt,application/json,text/plain" style="display:none">');
            $('<button id="lm-import-file" class="btn btn-block btn-primary" type="button" data-i18n="lmx.ex.loadSettingsFile">' + xE('lmx.ex.loadSettingsFile') + '</button>')
                .insertBefore('#import-settings')
                .on('click', function () { fileIn.val(''); fileIn.trigger('click'); });
            var activeReader: FileReader | null = null;
            fileIn.insertBefore('#import-settings').on('change', function (this: HTMLInputElement) {
                if (activeReader) {
                    var old = activeReader;
                    activeReader = null;
                    old.onload = old.onerror = old.onabort = null;
                    if (old.readyState === FileReader.LOADING) old.abort();
                }
                var file = this.files && this.files[0];
                const candidate = document.getElementById('import-settings') as HTMLTextAreaElement | null;
                if (!file || !candidate) return;
                const field: HTMLTextAreaElement = candidate;
                var input = this, original = field.value;
                var reader = activeReader = new FileReader();
                function finish() {
                    if (activeReader !== reader) return false;
                    activeReader = null;
                    reader.onload = reader.onerror = reader.onabort = null;
                    return input.isConnected && document.getElementById('import-settings') === field &&
                        field.value === original;
                }
                reader.onload = function () {
                    if (!finish()) return;
                    field.value = String(reader.result || '');
                    if (window.toastr) toastr.info(xT('lmx.ex.fileLoaded'));
                };
                reader.onerror = function () {
                    if (finish() && window.toastr) toastr.error(xT('lmx.ex.fileReadError'));
                };
                reader.onabort = function () { finish(); };
                try { reader.readAsText(file); }
                catch (e) { if (finish() && window.toastr) toastr.error(xT('lmx.ex.fileReadError')); }
            });
        }
        $('#import-settings-btn').clone().insertAfter('#import-settings-btn').attr('id', 'import-settings-btn2');
        $('#import-settings-btn').hide();
        $('#import-settings-btn2').click(function () {
            LegendSettingsImport(window.switcheryLegendSwitch2);
            return window.switcheryLegendSwitch, window.switcheryLegendSwitch2;
        });
    }
    /* the core export's attempt count, null when the core does not count them */
    function exportGen(): number | null {
        var app = window.application;
        return app && typeof app._lmExportGen === 'number' ? app._lmExportGen : null;
    }
    /* the settings JSON (JSON.parse result) a Switchery instance */
    function LegendSettingsfirstAPI(_LegendJSON: unknown, switcheryLegendSwitch: { isChecked?(): boolean } | undefined) {
        var field = document.getElementById('export-settings') as HTMLTextAreaElement | null;
        if (!field || !field.value) return;
        var parsed: Record<string, unknown>;
        try {
            var raw = JSON.parse(field.value);
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError('Invalid export root');
            parsed = raw;
            if (switcheryLegendSwitch && typeof switcheryLegendSwitch.isChecked === 'function' && switcheryLegendSwitch.isChecked()) {
                if (typeof window.parseLegendJSONAPI !== 'function') throw new Error('Legend export unavailable');
                window.parseLegendJSONAPI(parsed);
            } else delete parsed['legendSettings'];
            field.value = JSON.stringify(parsed, null, 4);
            window.LegendJSON = parsed;
        } catch (e) {
            field.value = '';
            console.warn('[LM] Settings export incomplete; no export produced.');
            if (window.toastr) toastr.warning(xT('game1.export.failed'), '', { timeOut: 15000, extendedTimeOut: 5000 });
            return;
        }
        return parsed;
    }
    /* an import waiting for its 100 ms timer: a second click (a double click on Import) wrote the
     * Legend Mod part again over the first one's transaction (no language switch, no Reload offer,
     * the wrong backup) and ran the main import twice */
    var importPending = false;
    /* #232 ARCH-04: what waits for the end of the import in its transaction (a cloud download that came
     * meanwhile: cloud-settings.ts), told once it completed or was rolled back and its consent cleared, in
     * the order they came; at most IMPORT_WAITERS_MAX (the oldest goes: only the latest download imports) */
    var IMPORT_WAITERS_MAX = 4;
    var importWaiters: Array<() => void> = [];
    /* fn now when no import waits for its timer, else at its end; returns what takes fn off the list */
    function afterImport(fn: () => void): () => void {
        if (!importPending) { fn(); return function () { }; }
        importWaiters.push(fn);
        if (importWaiters.length > IMPORT_WAITERS_MAX) importWaiters.shift();
        return function () { importWaiters = importWaiters.filter(function (f) { return f !== fn; }); };
    }
    function importSettled() {
        var ws = importWaiters;
        importWaiters = [];
        for (var i = 0; i < ws.length; i++) {
            try { ws[i]!(); } catch (e) { }
        }
    }
    /* a Switchery instance; current (#232 ARCH-R02): the transaction the import came from (a cloud download:
     * cloud-settings.ts, its login and download generation), asked when the 100 ms timer runs and again before the
     * main import: false (a logout, another account, a newer download meanwhile) imports nothing and the finally
     * below rolls the transaction back. Without it (a local import) nothing is asked. */
    function LegendSettingsImport(switcheryLegendSwitch2: { isChecked?(): boolean } | undefined, current?: () => boolean) {
        if (importPending) return;
        /* a transaction left by a direct saveLegendJSONAPI() call (a userscript or addon) that
         * no main import took: dropped, or this file's part would not be written and the main
         * import (with the Legend Mod switch on or off) would take the stale one: a rollback of
         * the addon's write, its language and plugin stops (no import of ours waits here:
         * importPending is false) */
        if (LM.settings && typeof LM.settings.importTx === 'function') LM.settings.importTx();
        if (switcheryLegendSwitch2 && typeof switcheryLegendSwitch2.isChecked === 'function' && switcheryLegendSwitch2.isChecked()) {
            var field =  ((document.getElementById('import-settings')) as HTMLTextAreaElement);
            var snapshot = field.value;
            var parsed: Record<string, unknown>;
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
                    if (current && !current()) return;
                    var shown =  ((document.getElementById('import-settings')) as HTMLTextAreaElement | null);
                    if (!shown || shown.value !== snapshot) {
                        if (window.toastr) toastr.error(xT('lmx.ex.importInvalid'));
                        return;
                    }
                    // Both import phases read the same snapshot in the same event-loop turn.
                    var confirmedSnapshot = window._lmCloudConfirmedScripts;
                    window.LegendJSON = parsed;
                    window._lmImportReload = [];
                    window._lmCloudConfirmedScripts = confirmedSnapshot;
                    if (typeof window.saveLegendJSONAPI === 'function' && window.saveLegendJSONAPI() === false) { window._lmImportReload = null; return; }
                    var afterConfirm =  ((document.getElementById('import-settings')) as HTMLTextAreaElement | null);
                    if (!afterConfirm || afterConfirm.value !== snapshot) {
                        if (window.toastr) toastr.error(xT('lmx.ex.importInvalid'));
                        return;
                    }
                    if (current && !current()) return;
                    $('#import-settings-btn').click();
                } finally {
                    importPending = false;
                    // If the main handler never took ownership, undo this partial import.
                    if (LM.settings && typeof LM.settings.importTx === 'function') LM.settings.importTx(true);
                    window._lmCloudConfirmedScripts = {};
                    importSettled();
                }
            }, 100);
        } else {
            window._lmImportReload = null;
            window._lmCloudConfirmedScripts = {};
            $('#import-settings-btn').click();
        }
    }
    /* a colour value of the settings or the theme (#rgb, #rrggbb, #rrggbbaa, rgb() / rgba()) */
    var HIST_COLOR = /^(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\([\d\s.,%]+\))$/i;
    /** The name a history row shows for a setting: its label in the chosen language (the Settings
     * and Theme rows' own names, textLanguage), the key itself when it has none. A hotkey binding's
     * key is the keyboard key, shown as it is.
     * @param {LmSettingsHistoryBag} bag @param {string} key */
    function histKeyLabel(bag: LmSettingsHistoryBag, key: string): string {
        if (bag === 'ogarioHotkeys') return key;
        var tl = window.textLanguage, s = tl ? tl[key] : undefined;
        return typeof s === 'string' && s ? s : key;
    }
    /** @param {LmSettingsHistoryBag} bag @param {unknown} v */
    function fmtHistVal(bag: LmSettingsHistoryBag, v: unknown): string {
        if (v === null || v === undefined || v === '') return '—';
        if (typeof v === 'boolean') return v ? xT('lmx.ex.historyOn') : xT('lmx.ex.historyOff');
        /* a hotkey binding is a command id: its name in the Hotkeys window */
        if (bag === 'ogarioHotkeys' && typeof v === 'string' && typeof hotkeysCommand !== 'undefined' && hotkeysCommand && hotkeysCommand[v]) {
            try { var hl = hotkeysCommand[v].label; if (hl) return hl; } catch (eL) { }
        }
        var s = typeof v === 'string' ? v : JSON.stringify(v);
        if (s === undefined) return '—';
        return s.length > 40 ? s.slice(0, 37) + '...' : s;
    }
    /** A value of a history line: its text, after a swatch when it is a colour.
     * @param {LmSettingsHistoryBag} bag @param {unknown} v @returns {HTMLSpanElement} */
    function histValNode(bag: LmSettingsHistoryBag, v: unknown): HTMLSpanElement {
        var span = document.createElement('span');
        span.className = 'lm-hist-val';
        if (typeof v === 'string' && HIST_COLOR.test(v.trim())) {
            var sw = document.createElement('span');
            sw.className = 'lm-hist-sw';
            sw.style.backgroundColor = v.trim();
            span.appendChild(sw);
        }
        span.appendChild(document.createTextNode(fmtHistVal(bag, v)));
        return span;
    }
    /** One change: "<name>: <before> → <after>" (the key as its tooltip).
     * @param {LmSettingsHistoryBag} bag @param {string} key @param {unknown} from @param {unknown} to */
    function histLine(bag: LmSettingsHistoryBag, key: string, from: unknown, to: unknown): HTMLDivElement {
        var line = document.createElement('div');
        line.className = 'lm-hist-line';
        var name = document.createElement('span');
        name.className = 'lm-hist-key';
        name.textContent = histKeyLabel(bag, key) + ': ';
        name.title = key;
        line.appendChild(name);
        line.appendChild(histValNode(bag, from));
        line.appendChild(document.createTextNode(' → '));
        line.appendChild(histValNode(bag, to));
        return line;
    }

    /** @param {LmSettingsHistoryBag} bag */
    function histBagLabel(bag: LmSettingsHistoryBag): string {
        if (bag === 'ogarioThemeSettings') return xT('lmx.ex.historyBagTheme');
        if (bag === 'ogarioHotkeys') return xT('lmx.ex.historyBagHotkeys');
        return xT('lmx.ex.historyBagSettings');
    }

    function ensureHistoryStyle() {
        if (document.getElementById('lm-history-style')) return;
        var st = document.createElement('style');
        st.id = 'lm-history-style';
        /* #200: the window has the main menu panel's look and the shared window chrome (ui-kit.js --lm-w-*: the
         * menu picture over the panel colour, title bar, separators, buttons, accent; --lm-radius: Rounded / Square
         * HUD). It had fixed dark grey and blue colours of its own. */
        if (typeof window.lmUiKit === 'function') window.lmUiKit();
        st.textContent =
            '#lm-history-backdrop{position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.68);display:flex;align-items:center;justify-content:center;padding:16px}' +
            '#lm-history-box{width:min(620px,96vw);max-height:82vh;display:flex;flex-direction:column;background:var(--lm-w-bg,var(--lm-pc,#00243e));color:var(--lm-tc,#fff);font-size:var(--lm-w-fs,12px);border:1px solid var(--lm-pc2,#002f52);border-top:3px solid var(--lm-mc,#01d9cc);border-radius:var(--lm-radius,6px);box-shadow:0 8px 32px rgba(0,0,0,.5);overflow:hidden}' +
            '#lm-history-head{display:flex;align-items:center;justify-content:space-between;padding:var(--lm-w-hpad,4px 6px 4px 12px);background:var(--lm-w-head,transparent);border-bottom:1px solid var(--lm-w-sep,rgba(255,255,255,.1))}' +
            '#lm-history-head h3{margin:0;font-size:var(--lm-w-title,14px);font-weight:700;color:var(--lm-w-acc,var(--lm-mc,#01d9cc))}' +
            '#lm-history-head .lm-hist-x{min-width:var(--lm-w-x,36px);min-height:var(--lm-w-ctl,28px);padding:0;border:0;border-radius:var(--lm-radius-s,4px);background:var(--lm-w-btn,rgba(255,255,255,.06));color:var(--lm-tc2,#8096a7);font-size:18px;line-height:1;cursor:pointer}' +
            '#lm-history-head .lm-hist-x:hover{background:var(--lm-w-btn-h,rgba(255,255,255,.14));color:var(--lm-tc,#fff)}' +
            '#lm-history-list{flex:1;overflow:auto;padding:var(--lm-w-pad,8px 12px);display:flex;flex-direction:column;gap:var(--lm-w-gap,6px)}' +
            /* #200 UI200-R02: a row is backed by the field colour (panel colour 2 at the windows' opacity), not the 6% button
             * shade, so its text stays readable over a bright or busy menu picture */
            '.lm-hist-row{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:6px 10px;border-radius:var(--lm-radius-s,4px);background:var(--lm-w-field,var(--lm-pc2,#002f52));border:1px solid var(--lm-w-sep,rgba(255,255,255,.08))}' +
            '.lm-hist-meta{font-size:11px;opacity:.75;display:flex;align-items:center;gap:6px;margin-bottom:4px}' +
            '.lm-hist-bag{padding:1px 6px;border-radius:var(--lm-radius-s,4px);background:var(--lm-w-btn-h,rgba(255,255,255,.14));color:var(--lm-w-acc,var(--lm-mc,#01d9cc));font-weight:700;text-transform:uppercase;font-size:10px}' +
            '.lm-hist-diffs{font-size:12px;line-height:1.45;word-break:break-word}' +
            '.lm-hist-key{opacity:.8}' +
            '.lm-hist-sw{display:inline-block;width:11px;height:11px;margin-right:3px;border-radius:2px;border:1px solid rgba(255,255,255,.45);vertical-align:-1px}' +
            '.lm-hist-more{background:none;border:0;padding:0;color:var(--lm-w-acc,var(--lm-mc,#01d9cc));cursor:pointer;font-size:11px}' +
            '.lm-hist-preview{margin-top:7px;padding:7px 9px;border-radius:var(--lm-radius-s,4px);background:rgba(255,193,7,.08);border:1px solid rgba(255,193,7,.35);font-size:12px}' +
            '.lm-hist-preview-head{font-weight:600;margin-bottom:4px}' +
            '.lm-hist-plist{max-height:180px;overflow:auto;margin-bottom:6px}' +
            '.lm-hist-pbtns{display:flex;gap:6px;justify-content:flex-end}' +
            /* #200 UI200-R02 browser check: Cancel (btn-default) was white on white (the themed .btn text over Bootstrap's
             * white face): it takes the window's button face and text colour */
            '.lm-hist-pbtns .btn-default{background:var(--lm-w-btn,rgba(255,255,255,.06));border:1px solid var(--lm-w-sep,rgba(255,255,255,.12));color:var(--lm-tc,#fff)}' +
            '.lm-hist-pbtns .btn-default:hover,.lm-hist-pbtns .btn-default:focus{background:var(--lm-w-btn-h,rgba(255,255,255,.14));color:var(--lm-tc,#fff)}' +
            '.lm-hist-empty{padding:26px 12px;text-align:center;opacity:.7;font-size:13px}' +
            '#lm-history-foot{display:flex;justify-content:flex-end;gap:var(--lm-w-gap,6px);padding:var(--lm-w-pad,8px 12px);border-top:1px solid var(--lm-w-sep,rgba(255,255,255,.1))}';
        document.head.appendChild(st);
    }

    var activeHistoryClose: (() => void) | null = null;
    function openHistoryModal() {
        ensureHistoryStyle();
        if (activeHistoryClose) activeHistoryClose();
        var old = document.getElementById('lm-history-backdrop');
        if (old) old.remove();

        /* #200 review UI200-R04: a dialog (its name the title), Esc for the window in front only (winstack.js),
         * the keys typed in it kept from the game, the focus in it and back where it was, its words in the
         * language of now */
        var back = document.activeElement as HTMLElement | null;
        var backdrop = document.createElement('div') as HTMLDivElement & { _lmEsc?: boolean };
        backdrop.id = 'lm-history-backdrop';
        backdrop._lmEsc = true;
        var box = document.createElement('div');
        box.id = 'lm-history-box';
        /* #209 browser check: a window of the window stack (winstack.js tracks a body child that holds a
         * .lm-modal-container). Untracked, one Esc over the Shop closed the Shop under it and left this open */
        box.className = 'lm-w lm-modal-container';
        box.setAttribute('role', 'dialog');
        box.setAttribute('aria-modal', 'true');
        box.setAttribute('aria-labelledby', 'lm-history-title');
        var head = document.createElement('div');
        head.id = 'lm-history-head';
        var title = document.createElement('h3');
        title.id = 'lm-history-title';
        title.textContent = xT('lmx.ex.historyTitle');
        var closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        /* the close button of the other windows (a plain ✕ in the title bar) */
        closeBtn.className = 'lm-hist-x';
        closeBtn.textContent = '✕';
        closeBtn.title = xT('core.close');
        closeBtn.setAttribute('aria-label', closeBtn.title);
        head.appendChild(title);
        head.appendChild(closeBtn);

        var listEl = document.createElement('div');
        listEl.id = 'lm-history-list';

        var foot = document.createElement('div');
        foot.id = 'lm-history-foot';
        var clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'btn btn-sm btn-warning';
        clearBtn.textContent = xT('lmx.ex.historyClear');
        foot.appendChild(clearBtn);

        box.appendChild(head);
        box.appendChild(listEl);
        box.appendChild(foot);
        backdrop.appendChild(box);
        document.body.appendChild(backdrop);

        var offLang: (() => void) | null = null;
        /* #200 review UI200-R04 follow-up: Tab / Shift+Tab stay in the window while it is in front (the shared
         * modal trap, modal-chrome.js); a part it removes (the Restore preview, the rows) hands the focus back
         * to a control of the window (focusIn), never to the page, where a key would reach the game */
        var untrap = LM.ui && typeof LM.ui.trapFocus === 'function' ? LM.ui.trapFocus(box, backdrop) : null;
        /* the Restore button whose preview is open: the focus goes back there when the preview closes */
        var pvBack: HTMLElement | null = null;
        /** @param {HTMLElement | null} [el] the control to focus (the close button when it is gone) */
        function focusIn(el?: HTMLElement | null) {
            if (!backdrop.isConnected) return;
            var to = el && el.isConnected ? el : closeBtn;
            try { to.focus({ preventScroll: true }); } catch (e) { }
        }
        /** @param {Element} pv the open preview: closed, the focus back on its Restore button when it was in it */
        function closePreview(pv: Element) {
            var at = document.activeElement;
            var hadFocus = !at || at === document.body || pv.contains(at);
            pv.remove();
            if (hadFocus) focusIn(pvBack);
        }
        function close() {
            if (activeHistoryClose === close) activeHistoryClose = null;
            window.removeEventListener('keydown', onKey, true);
            if (untrap) { untrap(); untrap = null; }
            if (offLang) { offLang(); offLang = null; }
            backdrop.remove();
            if (back && back !== document.body && back.isConnected && typeof back.focus === 'function') { try { back.focus({ preventScroll: true }); } catch (e) { } }
        }
        activeHistoryClose = close;
        /* Esc: an open Restore preview first, then the window; only when it is the window in front (on window in
         * the capture phase: before the game's handler, which opens the menu on Esc) */
        /** @param {KeyboardEvent} ev */
        function onKey(ev: KeyboardEvent) {
            var ws = window.LMWinStack;
            /* the Hotkeys window's "Close window" key (#233), Escape without the window stack */
            if (!(ws && typeof ws.closeKey === 'function' ? ws.closeKey(ev) : ev.key === 'Escape' || ev.keyCode === 27)) return;
            if (!backdrop.isConnected) { window.removeEventListener('keydown', onKey, true); return; }
            if (ws && typeof ws.escFor === 'function' && !ws.escFor(backdrop, ev)) return;
            ev.preventDefault();
            ev.stopPropagation();
            var pvOpen = listEl.querySelector('.lm-hist-preview');
            if (pvOpen) closePreview(pvOpen);
            else close();
        }
        window.addEventListener('keydown', onKey, true);
        /* the other keys typed in it never reach the game hotkeys (keyup passes: a held game key is released) */
        box.addEventListener('keydown', function (ev) { if (ev.key !== 'Escape') ev.stopPropagation(); });
        if (window.LMi18n && typeof window.LMi18n.onChange === 'function') offLang = window.LMi18n.onChange(function () {
            if (!backdrop.isConnected) return;
            title.textContent = xT('lmx.ex.historyTitle');
            closeBtn.title = xT('core.close');
            closeBtn.setAttribute('aria-label', closeBtn.title);
            clearBtn.textContent = xT('lmx.ex.historyClear');
            var lost = listEl.contains(document.activeElement);
            renderRows();
            if (lost) focusIn();
        });
        closeBtn.addEventListener('click', close);
        backdrop.addEventListener('click', function (ev) { if (ev.target === backdrop) close(); });

        function renderRows() {
            listEl.textContent = '';
            var items = LM.settings && typeof LM.settings.getHistory === 'function' ? LM.settings.getHistory() : [];
            clearBtn.style.display = items.length ? '' : 'none';
            if (!items.length) {
                var empty = document.createElement('div');
                empty.className = 'lm-hist-empty';
                empty.textContent = xT('lmx.ex.historyEmpty');
                listEl.appendChild(empty);
                return;
            }
            for (var i = 0; i < items.length; i++) {
                (function (entry: LmSettingsHistoryEntry) {
                    var row = document.createElement('div');
                    row.className = 'lm-hist-row';
                    var info = document.createElement('div');
                    info.style.minWidth = '0';
                    var meta = document.createElement('div');
                    meta.className = 'lm-hist-meta';
                    var badge = document.createElement('span');
                    badge.className = 'lm-hist-bag';
                    badge.textContent = histBagLabel(entry.bag);
                    var ts = document.createElement('span');
                    ts.textContent = new Date(entry.t).toLocaleString();
                    meta.appendChild(badge);
                    meta.appendChild(ts);

                    /* the first 3 changes; "+N more" shows all of them, "Show less" the 3 again */
                    var diffs = document.createElement('div');
                    diffs.className = 'lm-hist-diffs';
                    var dKeys = Object.keys(entry.diff);
                    var expanded = false;
                    var fillDiffs = function () {
                        diffs.textContent = '';
                        var shown = expanded ? dKeys.length : Math.min(3, dKeys.length);
                        for (var j = 0; j < shown; j++) {
                            var pair = entry.diff[dKeys[j]];
                            diffs.appendChild(histLine(entry.bag, dKeys[j], pair ? pair[0] : null, pair ? pair[1] : null));
                        }
                        if (dKeys.length > 3) {
                            var more = document.createElement('button');
                            more.type = 'button';
                            more.className = 'lm-hist-more';
                            more.textContent = expanded ? xT('lmx.ex.historyShowLess') : xT('lmx.ex.historyMore', [String(dKeys.length - shown)]);
                            more.addEventListener('click', function () { expanded = !expanded; fillDiffs(); });
                            diffs.appendChild(more);
                        }
                    };
                    fillDiffs();

                    info.appendChild(meta);
                    info.appendChild(diffs);

                    var btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'btn btn-xs btn-success';
                    btn.textContent = xT('lmx.ex.historyRestore');
                    /* Restore first shows what it would change (previewRollback); Apply restores */
                    btn.addEventListener('click', function () {
                        var openPv = listEl.querySelector('.lm-hist-preview');
                        if (openPv) openPv.remove();
                        var changes = LM.settings && typeof LM.settings.previewRollback === 'function' ? LM.settings.previewRollback(entry.id) : [];
                        if (!changes) { renderRows(); focusIn(); return; }
                        pvBack = btn;
                        var pv = document.createElement('div');
                        pv.className = 'lm-hist-preview';
                        var pvHead = document.createElement('div');
                        pvHead.className = 'lm-hist-preview-head';
                        pvHead.textContent = !changes.length ? xT('lmx.ex.historyNothing')
                            : changes.length === 1 ? xT('lmx.ex.historyPreviewOne') : xT('lmx.ex.historyPreview', [String(changes.length)]);
                        pv.appendChild(pvHead);
                        var pvList = document.createElement('div');
                        pvList.className = 'lm-hist-plist';
                        for (var c = 0; c < changes.length; c++) pvList.appendChild(histLine(changes[c].bag, changes[c].key, changes[c].from, changes[c].to));
                        pv.appendChild(pvList);
                        var pvBtns = document.createElement('div');
                        pvBtns.className = 'lm-hist-pbtns';
                        var cancel = document.createElement('button');
                        cancel.type = 'button';
                        cancel.className = 'btn btn-xs btn-default';
                        cancel.textContent = xT('lmx.ex.historyCancel');
                        cancel.addEventListener('click', function () { closePreview(pv); });
                        var apply = document.createElement('button');
                        apply.type = 'button';
                        apply.className = 'btn btn-xs btn-success';
                        apply.textContent = xT('lmx.ex.historyApply');
                        apply.addEventListener('click', function () {
                            if (LM.settings && typeof LM.settings.rollbackHistory === 'function' && LM.settings.rollbackHistory(entry.id)) {
                                if (window.toastr) toastr.success(xT('lmx.ex.historyRestored'));
                            } else if (window.toastr) {
                                /* #264 DCE-08e: refused (the entry is gone, the settings changed meanwhile, the storage refused):
                                 * the restore is all or nothing, so nothing changed; the rows are drawn again */
                                toastr.warning(xT('lmx.ex.historyNotRestored'));
                            }
                            renderRows();
                            focusIn();
                        });
                        pvBtns.appendChild(cancel);
                        pvBtns.appendChild(apply);
                        pv.appendChild(pvBtns);
                        info.appendChild(pv);
                    });
                    row.appendChild(info);
                    row.appendChild(btn);
                    listEl.appendChild(row);
                })(items[i]);
            }
        }

        clearBtn.addEventListener('click', function () {
            /* #264 DCE-08d: a removal the storage refused keeps the rows and says so (it looked like a dead button) */
            if (LM.settings && typeof LM.settings.clearHistory === 'function' && LM.settings.clearHistory() === false && window.toastr) toastr.warning(xT('lmx.ex.historyNotCleared'));
            renderRows();
            focusIn();
        });

        renderRows();
        try { closeBtn.focus({ preventScroll: true }); } catch (e) { }
    }

    LM.settings.initUI         = LegendSettingsfirst;
    LM.settings.isImportPending = function () { return importPending; };
    LM.settings.afterImport    = afterImport;
    LM.settings.firstAPI       = LegendSettingsfirstAPI;
    LM.settings.importSettings = LegendSettingsImport;
    if (typeof window.LegendSettingsfirst !== 'function')    window.LegendSettingsfirst    = LegendSettingsfirst;
    if (typeof window.LegendSettingsfirstAPI !== 'function') window.LegendSettingsfirstAPI = LegendSettingsfirstAPI;
    if (typeof window.LegendSettingsImport !== 'function')   window.LegendSettingsImport   = LegendSettingsImport;
})();
