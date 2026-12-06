// @ts-check
/* Legend Mod — Settings export/import key registry (extracted from LMexpress.js L1645-2013).
 *
 * Replaces ~370 lines of copy-pasted localStorage.getItem/setItem blocks
 * with a data-driven key descriptor array.  parseLegendJSONAPI and
 * saveLegendJSONAPI iterate over the array instead of one block per key.
 *
 * The frozen LMexpress.js defines parseLegendJSONAPI/saveLegendJSONAPI as
 * globals; this module provides canonical versions that the frozen file's
 * own definitions will shadow (which is fine — they do the same thing,
 * just with copy-pasted code).
 *
 * Exposes on LM.settings:
 *   KEYS, getSafe, parseLegendJSON, saveLegendJSON, importSet, importLanguage
 *
 * Depends on: jQuery ($), LM namespace (_namespace.js),
 *             changeModLanguage (i18n-bridge.js or LMexpress.js)
 */
(function () {
    'use strict';
    if (window._lmSettingsIOLoaded) return;
    window._lmSettingsIOLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM || (window.LM = {});
    LM.settings = LM.settings || {};

    /* ---- key descriptor ------------------------------------------------ */

    /**
     * Each entry: [localStorage key, JSON property name (under legendSettings), default value]
     * When the JSON property differs from the localStorage key, both are listed.
     * When they're the same, the JSON property is the same as the localStorage key.
     */

    /* Simple keys: same name in localStorage and legendSettings */
    var SIMPLE_KEYS = [
        'checkonlyonce', 'previousnickname', 'timesopened',
        'minimapbckimg', 'teambimg', 'canvasbimg',
        'leadbtext', 'leadbimg', 'teambtext',
        'imgUrl', 'imgHref',
        'discwebhook1', 'discwebhook2'
    ];

    /* Discord webhook URLs are bearer secrets (anyone holding one can post to the channel): a file,
     * clipboard or cloud export (the cloud upload sends the export box) leaves them out, so the
     * importing device keeps its own. An older export that has them still imports them, asked
     * first (importWebhooks). */
    /** @type {Record<string, number>} */
    var WEBHOOK_KEYS: Record<string, number> = { discwebhook1: 1, discwebhook2: 1 };

    /* Keys where localStorage name differs from JSON property name */
    var MAPPED_KEYS = [
        { ls: 'gamemode',   json: 'previousMode' },
        { ls: 'showTK',     json: 'showToken' },
        { ls: 'showPlayer', json: 'showPlayer' },
        { ls: 'SHOSHOBtn',  json: 'SHOSHOBtn' },
        { ls: 'lastIP',     json: 'lastIP' },
        { ls: 'languagemod', json: 'languagemod' }
    ];

    /* Numbered slot keys (pic1-6, yt1-6 for url and data) */
    var SLOT_TYPES = ['pic', 'yt'];
    var SLOT_SUFFIXES = ['urlimg', 'dataimg'];
    var SLOT_COUNT = 6;

    /* Note keys (note1-7) */
    var NOTE_COUNT = 7;

    /* Userscript keys (Userscript1-5, Userscripttexture1-5) */
    var SCRIPT_COUNT = 5;

    /* ---- helpers -------------------------------------------------------- */

    /** Get a localStorage value, returning '' for null/"null"/missing. @param {string} key */
    function getSafe(key: string) {
        var v = null;
        try { v = localStorage.getItem(key); } catch (e) { }
        return (v == null || v === 'null') ? '' : v;
    }

    /* ---- export (parseLegendJSONAPI) ----------------------------------- */

    /* A key this device never stored is left out of the export: as '' (or a placeholder) it wiped
     * the importing device's value (its chosen language, its last server). A stored '' (a cleared
     * note or user script) is exported. */
    /** @param {Record<string, unknown>} obj the settings export object (JSON of the export box) */
    function parseLegendJSON(obj: Record<string, unknown>) {
        /** @type {Record<string, string>} */
        var ls: Record<string, string> = {};
        /** @param {string} json @param {string} key */
        var put = function (json: string, key: string) {
            var v = localStorage.getItem(key);
            if (v != null && v !== 'null') ls[json] = v;
        };

        /* Mapped keys */
        MAPPED_KEYS.forEach(function (m) { put(m.json, m.ls); });

        /* Simple keys (not the Discord webhooks: kept on this device) */
        SIMPLE_KEYS.forEach(function (k) {
            if (!WEBHOOK_KEYS[k]) put(k, k);
        });

        /* Notes 1-7 */
        for (var n = 1; n <= NOTE_COUNT; n++) put('note' + n, 'note' + n);

        /* Slots: pic1urlimg..pic6urlimg, pic1dataimg..pic6dataimg, yt1urlimg..yt6urlimg, etc. */
        SLOT_TYPES.forEach(function (type) {
            SLOT_SUFFIXES.forEach(function (suffix) {
                for (var i = 1; i <= SLOT_COUNT; i++) put(type + i + suffix, type + i + suffix);
            });
        });

        /* Userscripts */
        for (var s = 1; s <= SCRIPT_COUNT; s++) {
            put('Userscript' + s, 'Userscript' + s);
            put('Userscripttexture' + s, 'Userscripttexture' + s);
            /* its on/off switch and name (a script turned off stays off on the other device) */
            put('UserscriptEnabled' + s, 'UserscriptEnabled' + s);
            put('Userscripttext1' + s, 'Userscripttext1' + s);
        }

        obj.legendSettings = ls;
        return obj;
    }

    /* ---- import helpers ------------------------------------------------ */

    /** @type {Record<string, number>} */
    var IMPORT_LIVE_KEYS: Record<string, number> = { gamemode: 1, checkonlyonce: 1, previousnickname: 1, timesopened: 1, lastIP: 1 };

    /* what an older export wrote for a key its device never stored: nothing to import (it wiped
     * this device's language and last server) */
    /** @param {string} key @param {unknown} value */
    function importEmpty(key: string, value: unknown) {
        var v = String(value);
        if (key === 'lastIP') return v === '' || v === '0.0.0.0:0';
        if (key !== 'languagemod') return false;
        var I = window.LMi18n;
        return I && typeof I.code === 'function' ? !I.code(v) : !/^\d{1,2}$/.test(v);
    }

    /* The Legend Mod part of an import is written just before the main import (app-menu.js
     * importSettings) and belongs to its transaction: while saveLegendJSON runs, each key's old
     * value is kept the first time it is written (null: none). A full storage rolls the part back
     * here; once written, the main import takes the backup (importTx) and a failure of its own
     * rolls back both. The language is switched by the main import once it succeeded (importTx hands
 * it over): a rolled-back import leaves the language as it was. The same for the plugins of the
 * user script slots the import switches off (off: stopped by importSwitchOff). */
    /** @type {{ backup: Record<string, string | null>, touched: string[], lang: string | null, off: number[] } | null} */
    var tx: { backup: Record<string, string | null>, touched: string[], written: string[], lang: string | null, off: number[] } | null = null;
    /** @param {string} key @param {unknown} value */
    function txSet(key: string, value: unknown) {
        if (tx && !Object.prototype.hasOwnProperty.call(tx.backup, key)) {
            tx.backup[key] = localStorage.getItem(key);
            tx.touched.push(key);
        }
        (localStorage.setItem as (key: string, value: unknown) => void)(key, value);
        if (tx && tx.written.indexOf(key) === -1) tx.written.push(key);
    }
    /* what the part wrote goes first (the storage is full), then the old values back; returns the
     * keys that could not be put back */
    /** @param {{ backup: Record<string, string | null>, touched: string[] }} t */
    function txRollback(t: { backup: Record<string, string | null>, written: string[] }) {
        /** @type {string[]} */
        var failed: string[] = [];
        var keys = t.written.slice().reverse();
        keys.forEach(function (k) {
            if (t.backup[k] !== null) return;
            try { localStorage.removeItem(k); } catch (e) { failed.push(k); }
        });
        keys.forEach(function (k) {
            var old = t.backup[k];
            if (old === null) return;
            try { localStorage.setItem(k, old); } catch (e) { failed.push(k); }
        });
        return failed;
    }

    /** @param {string} key @param {unknown} value a value of an imported settings file (JSON; stored as text) */
    function importSet(key: string, value: unknown) {
        // localStorage is a text boundary, not a generic object serializer.
        if (typeof value !== 'string' && typeof value !== 'boolean' &&
            !(typeof value === 'number' && Number.isFinite(value))) return;
        if (importEmpty(key, value)) return;
        var before = localStorage.getItem(key);
        txSet(key, value);
        if (String(value) === String(before == null ? '' : before)) return;
        if (key === 'languagemod') { if (tx) tx.lang = String(value); else importLanguage(String(value)); return; }
        if (!IMPORT_LIVE_KEYS[key] && Array.isArray(window._lmImportReload)) window._lmImportReload.push(key);
    }

    /** @param {string} n */
    function importLanguage(n: string) {
        try {
            if ($('#legendlanguages').length) {
                $('#legendlanguages').val(n);
                if (typeof window.changeModLanguage === 'function') window.changeModLanguage(false);
            } else if (window.LMi18n && typeof window.LMi18n.setLang === 'function') {
                window.LMi18n.setLang(n);
            }
        } catch (e) { }
    }

    /* Discord webhooks (WEBHOOK_KEYS): the server link, clan tag and profile are posted there, so a
     * shared settings file must not change them silently (the cloud download asks the same,
     * cloud-settings.js) */

    /** @param {Record<string, unknown>} ls the legendSettings of an imported settings file (JSON) */
    function importWebhooks(ls: Record<string, unknown>) {
        var changed = Object.keys(WEBHOOK_KEYS).filter(function (k) {
            var v = ls[k];
            if (typeof v !== 'string') return false;
            var cur = localStorage.getItem(k);
            return String(v) !== (cur === null ? '' : String(cur));
        });
        if (!changed.length) return;
        var confirmed = window._lmCloudConfirmedScripts || {};
        var ask = changed.some(function (k) {
            var v = String(ls[k]);
            return v !== '' && v !== 'null' && confirmed[k] !== v;
        });
        var askMsg = typeof window._lmxT === 'function'
            ? window._lmxT('lmx.ex.importWebhooksAsk', [changed.join(', ')])
            : 'Import Discord webhooks: ' + changed.join(', ') + '?';
        if (ask && !confirm(askMsg)) return;
        changed.forEach(function (k) { importSet(k, ls[k]); });
    }

    /** @param {Record<string, unknown>} ls the legendSettings of an imported settings file (JSON) */
    function importUserscripts(ls: Record<string, unknown>) {
        /** @type {string[]} */
        var changed: string[] = [];
        for (var n = 1; n <= SCRIPT_COUNT; n++) {
            ['Userscript' + n, 'Userscripttexture' + n].forEach(function (k) {
                var v = ls[k];
                if (typeof v !== 'string') return;
                var cur = localStorage.getItem(k);
                if (String(v) === (cur === null ? '' : String(cur))) return;
                changed.push(k);
            });
        }
        if (changed.length) {
            var confirmed = window._lmCloudConfirmedScripts || {};
            var ask = changed.some(function (k) {
                var v = String(ls[k]);
                return v !== '' && v !== 'null' && confirmed[k] !== v;
            });
            var askMsg = typeof window._lmxT === 'function'
                ? window._lmxT('lmx.ex.importScriptsAsk', [changed.join(', ')])
                : 'Import user scripts: ' + changed.join(', ') + '?';
            /* declined: the slots stay as they are, their names and switches too */
            if (ask && !confirm(askMsg)) return;
        }
        /* the slot names are text, no code: imported as any setting, with the scripts */
        for (var m = 1; m <= SCRIPT_COUNT; m++) importSet('Userscripttext1' + m, ls['Userscripttext1' + m]);
        /* a switch the file has off turns the slot off even when its code is unchanged (turning off
         * runs nothing; turning on is asked about, above or in the Plugins view) */
        /** @type {number[]} */
        var off: number[] = [];
        for (var s = 1; s <= SCRIPT_COUNT; s++) {
            var f = ls['UserscriptEnabled' + s];
            if (f !== undefined && f !== null && String(f) === '0' && localStorage.getItem('UserscriptEnabled' + s) !== '0') off.push(s);
        }
        off.forEach(function (k) { txSet('UserscriptEnabled' + k, '0'); });
        changed.forEach(function (k) {
            txSet(k, ls[k]);
            var slot = k.charAt(k.length - 1);
            var v = String(ls[k]);
            /* the file's switch when it has one (only '1' turns on); an older export had none: on */
            var on = ls['UserscriptEnabled' + slot];
            if (v !== '' && v !== 'null') txSet('UserscriptEnabled' + slot, on === undefined || on === null || String(on) === '1' ? '1' : '0');
        });
        /* a plugin running in this page stops as when it is switched off in the Plugins view; in an
         * import, once it is written (importTx hands the slots over): a rolled-back import leaves
         * the switch on and the plugin running */
        if (tx) tx.off = tx.off.concat(off); else importSwitchOff(off);
        if (!changed.length) return;
        /* a user script runs when the page loads: the import offers a Reload */
        if (Array.isArray(window._lmImportReload)) window._lmImportReload.push('userscripts');
    }

    /** @param {number[]} slots user script slots (1-based) whose running plugin stops */
    function importSwitchOff(slots: number[]) {
        var pl = window.LMPlugins;
        if (pl && typeof pl.setEnabled === 'function') for (var i = 0; i < slots.length; i++) pl.setEnabled(slots[i], false);
    }

    /* ---- import (saveLegendJSONAPI) ------------------------------------ */

    /* false: the part failed (the storage is full, or another error); it was rolled back and the
     * error shown (the main import does not run then, settings-ui.js) */
    function saveLegendJSON() {
        var json = window.LegendJSON;
        if (!json || typeof json !== 'object' || json.legendSettings == undefined) return;
        /* the part of an import still waiting for its main import (importTx): written again, its
         * backup held the values just imported and the language it brings was lost. The import
         * button's timer drops a transaction no main import took (settings-ui.js). */
        if (tx) return true;
        var t = tx = { backup: {}, touched: [], written: [], lang: null, off: [] };
        try {
            if (!json.legendSettings || typeof json.legendSettings !== 'object' || Array.isArray(json.legendSettings)) throw new TypeError('Invalid legendSettings section');
            writeLegend(json.legendSettings);
        } catch (err) {
            tx = null;
            var failed = txRollback(t);
            var G = window._lmG1tag;
            /** @param {string} k @param {string[]} v */
            var msg = function (k: string, v: string[]) { return typeof G === 'function' ? G('game1.tag.settings', k, v) : window._lmxT(k, v); };
            /* only a storage quota error is "the storage is full" */
            var e = /** @type {{ name?: unknown, code?: unknown } | null} */ ((err && typeof err === 'object' ? err : null) as { name?: unknown, code?: unknown } | null);
            var full = !!e && (/quota/i.test(String(e.name || '')) || e.code === 22 || e.code === 1014);
            if (!full) console.error('[Settings] Legend Mod import part failed:', err);
            if (window.toastr) {
                if (failed.length) window.toastr.error(msg('game1.import.fullNoRestore', [failed.join(', ')]));
                else if (full) window.toastr.error(msg('game1.import.fullRolledBack', [t.touched[t.touched.length - 1] || '']));
                else window.toastr.error(msg('game1.import.failedRolledBack', []));
            }
            return false;
        }
        return true;
    }
    /* the main import takes the backup of the part just written (once; null when none), the
     * language it switches to once it succeeded (null: unchanged) and the user script slots whose
     * plugins it stops then (importSwitchOff) */
    function importTx(rollback = false) {
        var t = tx;
        tx = null;
        if (t && rollback) {
            var failed = txRollback(t);
            if (failed.length && window.toastr) {
                var G = window._lmG1tag;
                window.toastr.error(typeof G === 'function' ? G('game1.tag.settings', 'game1.import.fullNoRestore', [failed.join(', ')]) : window._lmxT('game1.import.fullNoRestore', [failed.join(', ')]));
            }
            return null;
        }
        return t ? { backup: t.backup, touched: t.touched, lang: t.lang, off: t.off } : null;
    }

    /** @param {Record<string, unknown>} ls the legendSettings of an imported settings file (JSON; each value checked by importSet) */
    function writeLegend(ls: Record<string, unknown>) {
        /* Mapped keys */
        MAPPED_KEYS.forEach(function (m) {
            importSet(m.ls, ls[m.json]);
        });

        /* Additional mapped keys for import only */
        importSet('MAINBTBtn', ls.MAINBTBtn);
        importSet('dyinglight1load', ls.dyinglight1load);

        /* Simple keys (the Discord webhooks are asked about below) */
        SIMPLE_KEYS.forEach(function (k) {
            if (!WEBHOOK_KEYS[k]) importSet(k, ls[k]);
        });
        importWebhooks(ls);

        /* Notes */
        for (var n = 1; n <= NOTE_COUNT; n++) {
            importSet('note' + n, ls['note' + n]);
        }

        /* Slots */
        SLOT_TYPES.forEach(function (type) {
            SLOT_SUFFIXES.forEach(function (suffix) {
                for (var i = 1; i <= SLOT_COUNT; i++) {
                    importSet(type + i + suffix, ls[type + i + suffix]);
                }
            });
        });

        /* User scripts: ask first (they're code that runs in this page) */
        importUserscripts(ls);
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.settings.KEYS              = { SIMPLE_KEYS: SIMPLE_KEYS, MAPPED_KEYS: MAPPED_KEYS, SLOT_TYPES: SLOT_TYPES, SLOT_SUFFIXES: SLOT_SUFFIXES };
    LM.settings.getSafe           = getSafe;
    LM.settings.parseLegendJSON   = parseLegendJSON;
    LM.settings.saveLegendJSON    = saveLegendJSON;
    LM.settings.importSet         = importSet;
    LM.settings.importLanguage    = importLanguage;
    LM.settings.importTx          = importTx;
    LM.settings.importSwitchOff   = importSwitchOff;
    LM.settings.importUserscripts = importUserscripts;
    LM.settings.IMPORT_LIVE_KEYS  = IMPORT_LIVE_KEYS;

    /* ---- backward-compat window globals -------------------------------- */

    /** @type {Record<string, unknown>} */
    var globals: Record<string, unknown> = {
        parseLegendJSONAPI:   parseLegendJSON,
        saveLegendJSONAPI:    saveLegendJSON,
        _lmImportSet:         importSet,
        _lmImportLanguage:    importLanguage,
        _lmImportUserscripts: importUserscripts,
        _LM_IMPORT_LIVE_KEYS: IMPORT_LIVE_KEYS
    };
    Object.keys(globals).forEach(function (name) {
        if (typeof window.lmWinGet(name) === 'undefined') window.lmWinSet(name, globals[name]);
    });
})();
