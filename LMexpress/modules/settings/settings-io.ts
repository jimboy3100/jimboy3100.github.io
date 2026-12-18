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
     * first (importWebhooks). The webhook keys and the secret rule are the one copy of
     * utils/_namespace.js (window.lmStoreRules: webhooks, isSecret, exportable; #269). */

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
        try { v = (window.lmStore || window.localStorage).getItem(key); } catch (e) { }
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
            /* a secret (the webhooks, lmStoreRules.isSecret) never leaves this device */
            if (!window.lmStoreRules.exportable(key)) return;
            var v = (window.lmStore || window.localStorage).getItem(key);
            if (v != null && v !== 'null') ls[json] = v;
        };

        /* Mapped keys */
        MAPPED_KEYS.forEach(function (m) { put(m.json, m.ls); });

        /* Simple keys (not the Discord webhooks: kept on this device) */
        SIMPLE_KEYS.forEach(function (k) { put(k, k); });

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

        obj['legendSettings'] = ls;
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
        /* the start counter boot-state.js counts up with ++: any other text became NaN there and
         * stayed NaN at every later start (the menu showed NaN, its tips never came again) */
        if (key === 'timesopened') return !/^\d{1,9}$/.test(v);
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
    /** @type {{ backup: Record<string, string | null>, touched: string[], written: string[], writtenValues: Record<string, string | null>, lang: string | null, off: number[] } | null} */
    var tx: { backup: Record<string, string | null>, touched: string[], written: string[], writtenValues: Record<string, string | null>, lang: string | null, off: number[] } | null = null;
    /** @param {string} key @param {unknown} value */
    function txSet(key: string, value: unknown) {
        if (tx && !Object.prototype.hasOwnProperty.call(tx.backup, key)) {
            tx.backup[key] = (window.lmStore || window.localStorage).getItem(key);
            tx.touched.push(key);
        }
        var text = String(value);
        if (tx && Object.prototype.hasOwnProperty.call(tx.writtenValues, key)) {
            var cur = (window.lmStore || window.localStorage).getItem(key);
            if (cur !== tx.writtenValues[key]) throw new Error('Peer modified ' + key + ' during import');
        }
        (window.lmStore || window.localStorage).setItem(key, text);
        if (tx) {
            if (tx.written.indexOf(key) === -1) tx.written.push(key);
            tx.writtenValues[key] = text;
        }
    }
    /* what the part wrote goes first (the storage is full), then the old values back; returns the
     * keys that could not be put back */
    /** @param {{ backup: Record<string, string | null>, written: string[], writtenValues?: Record<string, string | null> }} t */
    function txRollback(t: { backup: Record<string, string | null>, written: string[], writtenValues?: Record<string, string | null> }) {
        /** @type {string[]} */
        var failed: string[] = [];
        /** @type {string[]} */
        var conflict: string[] = [];
        var keys = t.written.slice().reverse();
        var canRestore = function (k: string): boolean {
            if (!t.writtenValues || !Object.prototype.hasOwnProperty.call(t.writtenValues, k)) {
                conflict.push(k);
                return false;
            }
            var cur: string | null = null;
            try { cur = (window.lmStore || window.localStorage).getItem(k); } catch (e) { failed.push(k); return false; }
            if (cur !== t.writtenValues[k]) {
                conflict.push(k);
                return false;
            }
            return true;
        };
        keys.forEach(function (k) {
            if (t.backup[k] !== null) return;
            if (!canRestore(k)) return;
            try { (window.lmStore || window.localStorage).removeItem(k); } catch (e) { failed.push(k); }
        });
        keys.forEach(function (k) {
            var old = t.backup[k];
            if (old === null) return;
            if (!canRestore(k)) return;
            try { (window.lmStore || window.localStorage).setItem(k, old); } catch (e) { failed.push(k); }
        });
        return { failed: failed, conflict: conflict };
    }

    /** @param {string} key @param {unknown} value a value of an imported settings file (JSON; stored as text) */
    function importSet(key: string, value: unknown) {
        // localStorage is a text boundary, not a generic object serializer.
        if (typeof value !== 'string' && typeof value !== 'boolean' &&
            !(typeof value === 'number' && Number.isFinite(value))) return;
        if (importEmpty(key, value)) return;
        var before = (window.lmStore || window.localStorage).getItem(key);
        txSet(key, value);
        if (String(value) === String(before == null ? '' : before)) return;
        if (key === 'languagemod') {
            if (LM.settings?.syncV2ImportBundle) return;
            if (tx) tx.lang = String(value); else importLanguage(String(value));
            return;
        }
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

    /* Discord webhooks (lmStoreRules.webhooks): the server link, clan tag and profile are posted there, so a
     * shared settings file must not change them silently (the cloud download asks the same,
     * cloud-settings.js) */

    /** @param {Record<string, unknown>} ls the legendSettings of an imported settings file (JSON) */
    function importWebhooks(ls: Record<string, unknown>) {
        var changed = window.lmStoreRules.webhooks.filter(function (k) {
            var v = ls[k];
            if (typeof v !== 'string') return false;
            var cur = (window.lmStore || window.localStorage).getItem(k);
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
                var cur = (window.lmStore || window.localStorage).getItem(k);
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
            if (f !== undefined && f !== null && String(f) === '0') off.push(s);
        }
        off.forEach(function (k) {
            if ((window.lmStore || window.localStorage).getItem('UserscriptEnabled' + k) !== '0') txSet('UserscriptEnabled' + k, '0');
        });
        changed.forEach(function (k) {
            txSet(k, ls[k]);
            var slot = k.charAt(k.length - 1);
            var v = String(ls[k]);
            /* the file's switch when it has one (only '1' turns on); an older export had none: on */
            var on = ls['UserscriptEnabled' + slot];
            if (v !== '' && v !== 'null') {
                var nextFlag = on === undefined || on === null || String(on) === '1' ? '1' : '0';
                if ((window.lmStore || window.localStorage).getItem('UserscriptEnabled' + slot) !== nextFlag) txSet('UserscriptEnabled' + slot, nextFlag);
            }
        });
        /* a plugin running in this page stops as when it is switched off in the Plugins view; in an
         * import, once it is written (importTx hands the slots over): a rolled-back import leaves
         * the switch on and the plugin running */
        if (tx) {
            for (var oi = 0; oi < off.length; oi++) {
                if (tx.off.indexOf(off[oi]) === -1) tx.off.push(off[oi]);
            }
        } else importSwitchOff(off);
        if (!changed.length) return;
        /* a user script runs when the page loads: the import offers a Reload */
        if (Array.isArray(window._lmImportReload)) window._lmImportReload.push('userscripts');
    }

    /** @param {number[]} slots user script slots (1-based) whose running plugin stops */
    function importSwitchOff(slots: number[]) {
        var pl = window.LMPlugins;
        if (!pl || typeof pl.setEnabled !== 'function') return;
        for (var i = 0; i < slots.length; i++) {
            var slot = slots[i];
            var flag: string | null = null;
            try {
                flag = (window.lmStore || window.localStorage).getItem('UserscriptEnabled' + slot);
            } catch (e) {
                if (Array.isArray(window._lmImportReload) && window._lmImportReload.indexOf('userscripts') === -1) {
                    window._lmImportReload.push('userscripts');
                }
                continue;
            }
            if (flag !== '0') continue;
            pl.setEnabled(slot, false);
            if (typeof pl.list === 'function' && Array.isArray(window._lmImportReload) && window._lmImportReload.indexOf('userscripts') === -1) {
                try {
                    if (pl.list().some(function (it) { return it.slot === slot && it.status === 'reloadOn'; })) {
                        window._lmImportReload.push('userscripts');
                    }
                } catch (eList) { }
            }
        }
    }

    /* ---- import (saveLegendJSONAPI) ------------------------------------ */

    /* false: the part failed (the storage is full, or another error); it was rolled back and the
     * error shown (the main import does not run then, settings-ui.js) */
    function saveLegendJSON() {
        var json = window.LegendJSON;
        if (!json || typeof json !== 'object' || json.legendSettings == undefined) return;
        /* #301: the opt-in commands import alone cannot coordinate the Legend Mod
         * pre-phase (including raw language). When syncV2ImportBundle is installed,
         * importLanguage updates languagemod through the versioned v2 owner instead. */
        if (LM.settings?.syncV2ImportCommands && !LM.settings?.syncV2ImportBundle) {
            if (window.toastr) {
                var G = window._lmG1tag;
                toastr.warning(typeof G === 'function' ? G('game1.tag.settings', 'game1.import.refusedAlone', ['legendSettings']) : window._lmxT('game1.import.refusedAlone', ['legendSettings']));
            }
            return true;
        }
        /* the part of an import still waiting for its main import (importTx): written again, its
         * backup held the values just imported and the language it brings was lost. The import
         * button's timer drops a transaction no main import took (settings-ui.js). */
        if (tx) return true;
        var t = tx = { backup: {}, touched: [], written: [], writtenValues: Object.create(null), lang: null, off: [] };
        try {
            if (!json.legendSettings || typeof json.legendSettings !== 'object' || Array.isArray(json.legendSettings)) throw new TypeError('Invalid legendSettings section');
            writeLegend(json.legendSettings);
        } catch (err) {
            tx = null;
            var rb = txRollback(t);
            var G = window._lmG1tag;
            /** @param {string} k @param {string[]} v */
            var msg = function (k: string, v: string[]) { return typeof G === 'function' ? G('game1.tag.settings', k, v) : window._lmxT(k, v); };
            /* only a storage quota error is "the storage is full" */
            var e = /** @type {{ name?: unknown, code?: unknown } | null} */ ((err && typeof err === 'object' ? err : null) as { name?: unknown, code?: unknown } | null);
            var full = !!e && (/quota/i.test(String(e.name || '')) || e.code === 22 || e.code === 1014);
            if (!full) console.error('[Settings] Legend Mod import part failed:', err);
            if (rb.conflict.length || rb.failed.length) {
                if (window.toastr) {
                    if (rb.conflict.length) window.toastr.error(msg('game1.import.notRestored', [rb.failed.concat(rb.conflict).join(', ')]));
                    else window.toastr.error(msg('game1.import.fullNoRestore', [rb.failed.join(', ')]));
                }
                return false;
            }
            /* #269: put back as a whole, the Legend Mod part is refused alone (this device keeps its own) and the main
             * import goes on with the other sections */
            if (window.toastr) window.toastr.warning(msg('game1.import.refusedAlone', ['legendSettings']));
            return true;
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
            var rb = txRollback(t);
            if ((rb.conflict.length || rb.failed.length) && window.toastr) {
                var G = window._lmG1tag;
                var errKey = rb.conflict.length ? 'game1.import.notRestored' : 'game1.import.fullNoRestore';
                var errKeys = rb.conflict.length ? rb.failed.concat(rb.conflict).join(', ') : rb.failed.join(', ');
                window.toastr.error(typeof G === 'function' ? G('game1.tag.settings', errKey, [errKeys]) : window._lmxT(errKey, [errKeys]));
            }
            return null;
        }
        return t ? { backup: t.backup, touched: t.touched, writtenValues: t.writtenValues, lang: t.lang, off: t.off } : null;
    }

    /** @param {Record<string, unknown>} ls the legendSettings of an imported settings file (JSON; each value checked by importSet) */
    function writeLegend(ls: Record<string, unknown>) {
        /* Mapped keys */
        MAPPED_KEYS.forEach(function (m) {
            importSet(m.ls, ls[m.json]);
        });

        /* Additional mapped keys for import only */
        importSet('MAINBTBtn', ls['MAINBTBtn']);
        importSet('dyinglight1load', ls['dyinglight1load']);

        /* Simple keys (the Discord webhooks are asked about below) */
        var hooks = window.lmStoreRules.webhooks;
        SIMPLE_KEYS.forEach(function (k) {
            if (hooks.indexOf(k) < 0) importSet(k, ls[k]);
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

    /* ---- settings history journal & rollback ---------------------------- */

    var HISTORY_KEY = 'lmSettingsHistory';
    var HISTORY_MAX = 60;
    var HISTORY_BURST_MS = 1000;
    var HISTORY_BAGS: LmSettingsHistoryBag[] = ['ogarioSettings', 'ogarioThemeSettings', 'ogarioHotkeys'];
    var _histPaused = false;
    var _histSeq = 0;
    /** @type {Partial<Record<LmSettingsHistoryBag, Record<string, unknown>>>} */
    var _histBaseline: Partial<Record<LmSettingsHistoryBag, Record<string, unknown>>> = {};

    /** @param {unknown} v */
    function isPlainRecord(v: unknown): v is Record<string, unknown> {
        return !!v && typeof v === 'object' && !Array.isArray(v);
    }

    /** @param {string} k */
    function isSafeHistKey(k: string): boolean {
        return !!k && k.charAt(0) !== '_' && !Object.prototype.hasOwnProperty.call(Object.prototype, k) && k !== 'prototype';
    }

    /** @param {unknown} v */
    function cloneHistVal(v: unknown): unknown {
        if (v === null || v === undefined || typeof v === 'boolean' || typeof v === 'number' || typeof v === 'string') return v;
        try { return JSON.parse(JSON.stringify(v)); } catch (e) { return String(v); }
    }

    /** @param {unknown} a @param {unknown} b */
    function sameHistVal(a: unknown, b: unknown): boolean {
        if (a === b) return true;
        if (typeof a !== typeof b) return false;
        try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; }
    }

    /** @param {object} src */
    function snapshotHistBag(src: object): Record<string, unknown> {
        /** @type {Record<string, unknown>} */
        var out: Record<string, unknown> = Object.create(null);
        var keys = Object.keys(src);
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            if (!isSafeHistKey(k)) continue;
            out[k] = cloneHistVal((src as Record<string, unknown>)[k]);
        }
        return out;
    }

    /** @param {LmSettingsHistoryBag} bag */
    function readStoredBag(bag: LmSettingsHistoryBag): Record<string, unknown> {
        try {
            var raw = (window.lmStore || window.localStorage).getItem(bag);
            if (!raw) return Object.create(null);
            var parsed: unknown = JSON.parse(raw);
            return isPlainRecord(parsed) ? snapshotHistBag(parsed) : Object.create(null);
        } catch (e) {
            return Object.create(null);
        }
    }

    // Seed baselines from what localStorage holds at load before live edits run.
    (function initHistoryBaselines() {
        for (var i = 0; i < HISTORY_BAGS.length; i++) {
            var bag = HISTORY_BAGS[i];
            try {
                if ((window.lmStore || window.localStorage).getItem(bag) !== null) _histBaseline[bag] = readStoredBag(bag);
            } catch (e) { }
        }
    })();

    /** @param {string | null} [rawInput] @returns {LmSettingsHistoryEntry[]} */
    function readHistory(rawInput?: string | null): LmSettingsHistoryEntry[] {
        try {
            var raw = rawInput === undefined ? (window.lmStore || window.localStorage).getItem(HISTORY_KEY) : rawInput;
            if (!raw) return [];
            var parsed: unknown = JSON.parse(raw);
            if (!Array.isArray(parsed)) return [];
            /** @type {LmSettingsHistoryEntry[]} */
            var out: LmSettingsHistoryEntry[] = [];
            for (var i = 0; i < parsed.length && out.length < HISTORY_MAX; i++) {
                var item: unknown = parsed[i];
                if (!isPlainRecord(item)) continue;
                var bag = item['bag'];
                if (bag !== 'ogarioSettings' && bag !== 'ogarioThemeSettings' && bag !== 'ogarioHotkeys') continue;
                if (typeof item['id'] !== 'string' || typeof item['t'] !== 'number' || !Number.isFinite(item['t']) || !isPlainRecord(item['diff'])) continue;
                /* each change is a [before, after] pair: a damaged one (null, a number) made Restore and
                 * its preview throw for this entry and every older one; it is left out. #276 A5-PERSIST-15: so is
                 * an array of another length ([] read as "before: none" took the setting back to its default) */
                var diff: Record<string, [unknown, unknown]> = Object.create(null), dn = 0;
                for (var dk in item['diff']) {
                    var pair = item['diff'][dk];
                    if (Object.prototype.hasOwnProperty.call(item['diff'], dk) && Array.isArray(pair) && pair.length === 2) { diff[dk] = pair as [unknown, unknown]; dn++; }
                }
                if (dn) out.push({ id: item['id'], t: item['t'], bag: bag, diff: diff });
            }
            return out;
        } catch (e) {
            return [];
        }
    }

    /** @param {LmSettingsHistoryEntry[]} list */
    function writeHistory(list: LmSettingsHistoryEntry[]) {
        var copy = list.slice(0, HISTORY_MAX);
        while (copy.length >= 0) {
            try {
                if (copy.length) (window.lmStore || window.localStorage).setItem(HISTORY_KEY, JSON.stringify(copy));
                else (window.lmStore || window.localStorage).removeItem(HISTORY_KEY);
                return;
            } catch (e) {
                if (!copy.length) return;
                copy.pop();
            }
        }
    }

    /* base (#212 review): the stored object a save that merged another tab's rows was put over (map-settings.js
     * lmBagHistory): the change is counted from it, not from this tab's last copy, so an entry's "before" is what was
     * stored and another tab's rows are no change of this tab */
    /** @param {LmSettingsHistoryBag} bag @param {object} current @param {boolean} [coalesce] @param {object} [base] */
    function recordHistory(bag: LmSettingsHistoryBag, current: object, coalesce?: boolean, base?: object) {
        if (_histPaused || !current || typeof current !== 'object') return;
        var nextSnap = snapshotHistBag(current);
        var prevSnap = base && typeof base === 'object' ? snapshotHistBag(base) : _histBaseline[bag];
        if (!prevSnap) {
            _histBaseline[bag] = nextSnap;
            /* #210: the first copy of this bag stored here (none at load, a first change of a new player) is this
             * site's change all the same: sent on (held, and so kept over a peer's copy, before the start's pull) */
            syncPushNow(false);
            return;
        }
        /** @type {Record<string, [unknown, unknown]>} */
        var diff: Record<string, [unknown, unknown]> = Object.create(null);
        var hasDiff = false;
        var nextKeys = Object.keys(nextSnap);
        for (var i = 0; i < nextKeys.length; i++) {
            var k = nextKeys[i];
            var had = Object.prototype.hasOwnProperty.call(prevSnap, k);
            var oldV = had ? prevSnap[k] : undefined;
            var newV = nextSnap[k];
            if (!had || !sameHistVal(oldV, newV)) {
                diff[k] = [oldV === undefined ? null : oldV, newV];
                hasDiff = true;
            }
        }
        var prevKeys = Object.keys(prevSnap);
        for (var j = 0; j < prevKeys.length; j++) {
            var pk = prevKeys[j];
            if (!Object.prototype.hasOwnProperty.call(nextSnap, pk)) {
                diff[pk] = [prevSnap[pk], null];
                hasDiff = true;
            }
        }
        _histBaseline[bag] = nextSnap;
        if (!hasDiff) return;
        var now = Date.now();
        /* #276 A5-PERSIST-06: a refused read of the history is no empty history: this change is not recorded,
         * the stored entries stay (written over by the new one alone, they were lost) */
        var rawList: string | null;
        try { rawList = (window.lmStore || window.localStorage).getItem(HISTORY_KEY); } catch (eRh) { syncPushNow(false); return; }
        var list = readHistory(rawList);
        if (coalesce !== false && list.length > 0 && list[0].bag === bag && now - list[0].t >= 0 && now - list[0].t <= HISTORY_BURST_MS) {
            var head = list[0];
            var dKeys = Object.keys(diff);
            for (var m = 0; m < dKeys.length; m++) {
                var dk = dKeys[m];
                if (Object.prototype.hasOwnProperty.call(head.diff, dk)) {
                    var origBefore = head.diff[dk][0];
                    if (sameHistVal(origBefore, diff[dk][1])) delete head.diff[dk];
                    else head.diff[dk][1] = diff[dk][1];
                } else {
                    head.diff[dk] = diff[dk];
                }
            }
            head.t = now;
            if (!Object.keys(head.diff).length) list.shift();
        } else {
            /* #276 A5-PERSIST-25: unique also beside another tab's entry of the same millisecond (each tab counts from 0) */
            var nid = String(now) + '-' + (++_histSeq);
            while (list.some(function (x) { return x.id === nid; })) nid = String(now) + '-' + (++_histSeq) + Math.random().toString(36).slice(2, 6);
            list.unshift({ id: nid, t: now, bag: bag, diff: diff });
            if (list.length > HISTORY_MAX) list.length = HISTORY_MAX;
        }
        writeHistory(list);
        syncPushNow(false);
    }

    /** @param {string[]} keys @param {Record<string, unknown>} liveT */
    function syncThemeLiveAndUi(keys: string[], liveT: Record<string, unknown>) {
        /* the theme's one application (Settings.lmThemeApply, #253 ROOT-A11-01): the live values (already checked by
         * the theme load or the history) with their ogario copies, their controls, then setTheme (which also marks the
         * map background and the cursor list) */
        var st = window.Settings;
        if (!st || typeof st.lmThemeApply !== 'function') return;
        var vals: Record<string, unknown> = {};
        for (var i = 0; i < keys.length; i++) vals[keys[i]!] = liveT[keys[i]!];
        st.lmThemeApply(vals, 'as-is');
    }

    function refreshHotkeysLive() {
        /* restored or pulled bindings (an older version's or device's) get the migrations of the stored
         * hotkeys' load (loadHotkeys): keys of merged or removed commands, old browser key names */
        var liveHk = window.hotkeys as Record<string, unknown> | undefined;
        try { if (liveHk && typeof lmRenameOldHotkeys === 'function') lmRenameOldHotkeys(liveHk); } catch (eRn) { }
        var hs = window.legendmod6 || window.hotkeysSetup;
        if (!hs) return;
        try { if (typeof hs.migrateBrowserSpecificHotkeys === 'function') hs.migrateBrowserSpecificHotkeys(); } catch (eMb) { }
        try { if (typeof hs.syncMessageKey === 'function') hs.syncMessageKey(); } catch (eSm) { }
        try { if (typeof hs.refreshHotkeysMenu === 'function') hs.refreshHotkeysMenu(); } catch (eRh) { }
    }

    /** The stored bags as a restore of the entry at idx (of the newest-first list) would write
     * them: each entry from the newest down to it undone. Deleted: the keys it takes back to the
     * default. Reads localStorage only; nothing is written.
     * @param {LmSettingsHistoryEntry[]} list @param {number} idx */
    function rollbackTargets(list: LmSettingsHistoryEntry[], idx: number, sources?: Partial<Record<LmSettingsHistoryBag, Record<string, unknown>>>) {
        /** @type {Partial<Record<LmSettingsHistoryBag, Record<string, unknown>>>} */
        var targets: Partial<Record<LmSettingsHistoryBag, Record<string, unknown>>> = Object.create(null);
        /** @type {Partial<Record<LmSettingsHistoryBag, Record<string, boolean>>>} */
        var deletedByBag: Partial<Record<LmSettingsHistoryBag, Record<string, boolean>>> = Object.create(null);
        for (var r = 0; r <= idx; r++) {
            var entry = list[r];
            var bag = entry.bag;
            var cur = targets[bag] || (targets[bag] = sources ? snapshotHistBag(sources[bag]!) : readStoredBag(bag));
            var del = deletedByBag[bag] || (deletedByBag[bag] = Object.create(null) as Record<string, boolean>);
            var dKeys = Object.keys(entry.diff);
            for (var j = 0; j < dKeys.length; j++) {
                var dk = dKeys[j];
                if (!isSafeHistKey(dk)) continue;
                var beforeVal = entry.diff[dk][0];
                if (beforeVal === null || beforeVal === undefined) {
                    delete cur[dk];
                    del[dk] = true;
                } else {
                    cur[dk] = cloneHistVal(beforeVal);
                    delete del[dk];
                }
            }
            /* an entry from before the cell physics choice (#126): its old switch gives the choice */
            if (bag === 'ogarioSettings' && typeof lmCellPhysicsRollback === 'function') lmCellPhysicsRollback(entry.diff, cur, del);
            /* A legacy history entry describes the old choice, not a new alias
             * mirror of the current canonical setting. Fold it before preview and commit. */
            if (bag === 'ogarioSettings' && window.lmStore && typeof window.lmStore.syncV2Snapshot === 'function' && window.lmStoreRules && window.lmStoreRules.syncV2 && LM.settings?.syncV2CommitHistory) {
                for (var pair of [['virMassShots', 'virMassType'], ['shortMass', 'massFormat']]) {
                    var alias = pair[0]!, canonical = pair[1]!;
                    if (!Object.prototype.hasOwnProperty.call(entry.diff, alias) || Object.prototype.hasOwnProperty.call(entry.diff, canonical)) continue;
                    var prior = entry.diff[alias]![0];
                    if (prior === null || prior === undefined) { delete cur[canonical]; del[canonical] = true; continue; }
                    var oldChoice = lmSchemaBoolean(prior);
                    if (oldChoice !== undefined) { cur[canonical] = oldChoice ? 2 : 1; delete del[canonical]; }
                }
                /* A partial legacy entry is a choice of its named member. Apply the same
                 * coupled implications as the live owners before preview or projection. */
                var changed = function (k: string) { return Object.prototype.hasOwnProperty.call(entry.diff, k); };
                var choice = function (k: 'cursorTracking' | 'bubbleCursorTracker' | 'mergeTimer' | 'mergeRings') {
                    return lmSchemaBoolean(cur[k]) ?? LM_SETTINGS_DEFAULTS[k];
                };
                var derived = function (k: string, value: boolean) { cur[k] = value; delete del[k]; };
                if (changed('cursorTracking') || changed('bubbleCursorTracker')) {
                    if (changed('cursorTracking') && !changed('bubbleCursorTracker') && !choice('cursorTracking')) {
                        if (choice('bubbleCursorTracker')) derived('bubbleCursorTracker', false);
                    } else if (choice('bubbleCursorTracker') && !choice('cursorTracking')) derived('cursorTracking', true);
                }
                if (changed('mergeTimer') || changed('mergeRings')) {
                    if (changed('mergeRings') && !changed('mergeTimer') && choice('mergeRings')) {
                        if (choice('mergeTimer')) derived('mergeTimer', false);
                    } else if (choice('mergeTimer') && choice('mergeRings')) derived('mergeRings', false);
                }
            }
        }
        return { targets: targets, deletedByBag: deletedByBag };
    }

    /* #276 A5-PERSIST-05: a change of the Theme or Settings tab still waiting for its auto-save is saved before a
     * restore is shown or applied: the restore is planned from the stored copy, so a waiting change was silently
     * lost; saved, it is an entry of the history the preview lists */
    function flushPendingEdits() {
        var st = window.Settings, app = window.application;
        try { if (st && typeof st.lmFlushThemeSave === 'function') st.lmFlushThemeSave(); } catch (eFt) { }
        try { if (app && app._lmSettingsSaveT != null && typeof app._lmSettingsSaveFlush === 'function') app._lmSettingsSaveFlush(); } catch (eFs) { }
    }

    /** @param {string} id @returns {number} the entry's place in the list, -1 when it is gone */
    function historyIndex(list: LmSettingsHistoryEntry[], id: string): number {
        var at = -1;
        for (var i = 0; i < list.length; i++) {
            if (list[i].id !== id) continue;
            /* #276 A5-PERSIST-25: an id two entries share (two tabs' first entries in one millisecond, before ids were
             * made unique) names no single restore: none (the window draws the rows again) */
            if (at >= 0) return -1;
            at = i;
        }
        return at;
    }

    /** What Restore of an entry would change, before it applies: each setting whose stored value
     * differs from the one it would get (a key taken back to its default shows the default; a
     * theme value fitted as the restore fits it). null when the entry is gone.
     * @param {string} id @returns {LmSettingsRollbackChange[] | null} */
    function previewRollback(id: string, snap?: LmSyncStorageSnapshot): LmSettingsRollbackChange[] | null {
        if (!snap) flushPendingEdits();
        if (window.lmStore && typeof window.lmStore.syncV2Snapshot === 'function' && window.lmStoreRules && window.lmStoreRules.syncV2 && LM.settings?.syncV2CommitHistory && !snap) {
            var latest = window.lmStore?.syncV2Snapshot();
            if (!latest) return null;
            snap = latest;
        }
        var list = readHistory(snap ? snap.sections[HISTORY_KEY] ?? null : undefined);
        var idx = historyIndex(list, id);
        if (idx < 0) return null;
        var sources: Partial<Record<LmSettingsHistoryBag, Record<string, unknown>>> | undefined;
        if (snap) {
            sources = Object.create(null) as Partial<Record<LmSettingsHistoryBag, Record<string, unknown>>>;
            try {
                for (var i = 0; i <= idx; i++) {
                    var sb = list[i]!.bag;
                    if (sources[sb]) continue;
                    var parsed: unknown = JSON.parse(snap.sections[sb] ?? '{}');
                    if (!isPlainRecord(parsed)) return null;
                    sources[sb] = snapshotHistBag(parsed);
                }
            } catch (e) { return null; }
        }
        var plan = rollbackTargets(list, idx, sources);
        /* The versioned history owner cannot replace the profile partition. */
        if (snap && plan.targets.ogarioSettings && sources?.ogarioSettings?.['profileNumber'] !== plan.targets.ogarioSettings['profileNumber']) return null;
        /** @type {LmSettingsRollbackChange[]} */
        var out: LmSettingsRollbackChange[] = [];
        for (var b = 0; b < HISTORY_BAGS.length; b++) {
            var bag = HISTORY_BAGS[b];
            var tgt = plan.targets[bag];
            if (!tgt) continue;
            var cur = sources ? sources[bag]! : readStoredBag(bag);
            var del = plan.deletedByBag[bag] || {};
            var defs = bag === 'ogarioSettings' ? (typeof LM_SETTINGS_DEFAULTS !== 'undefined' ? (LM_SETTINGS_DEFAULTS as Record<string, unknown>) : null)
                : bag === 'ogarioThemeSettings' ? (typeof LM_THEME_DEFAULTS !== 'undefined' ? (LM_THEME_DEFAULTS as Record<string, unknown>) : null) : null;
            var seen: Record<string, boolean> = Object.create(null);
            var keys = Object.keys(tgt).concat(Object.keys(del), Object.keys(cur));
            for (var k = 0; k < keys.length; k++) {
                var key = keys[k];
                if (seen[key]) continue;
                seen[key] = true;
                var has = Object.prototype.hasOwnProperty.call(tgt, key);
                /* a key the bag never had and the restore does not touch stays as it is */
                if (!has && !del[key]) continue;
                var to: unknown = has ? tgt[key] : (defs && Object.prototype.hasOwnProperty.call(defs, key) ? defs[key] : null);
                if (has && bag === 'ogarioThemeSettings' && defs && Object.prototype.hasOwnProperty.call(defs, key) && typeof lmThemeValue === 'function') {
                    var fit = lmThemeValue(key, to);
                    to = fit === undefined ? defs[key] : fit;
                }
                /* a binding that is not a command name is left out by the restore: unbound */
                if (bag === 'ogarioHotkeys' && typeof to !== 'string') to = null;
                var from: unknown = Object.prototype.hasOwnProperty.call(cur, key) ? cur[key] : (defs && Object.prototype.hasOwnProperty.call(defs, key) ? defs[key] : null);
                if (sameHistVal(from, to)) continue;
                out.push({ bag: bag, key: key, from: from === undefined ? null : from, to: to === undefined ? null : to });
            }
        }
        return out;
    }

    /** @param {LmSettingsHistoryEntry[]} list @returns {boolean} */
    function writeHistoryExact(list: LmSettingsHistoryEntry[]): boolean {
        try {
            if (list.length) (window.lmStore || window.localStorage).setItem(HISTORY_KEY, JSON.stringify(list));
            else (window.lmStore || window.localStorage).removeItem(HISTORY_KEY);
            return true;
        } catch (e) {
            return false;
        }
    }

    /** @param {string} id @param {LmSettingsRollbackChange[] | null} [confirmed] @returns {boolean} */
    function rollbackHistory(id: string, confirmed?: LmSettingsRollbackChange[] | null): boolean {
        /* #276 A5-PERSIST-02: a Theme Workshop preview ends first (as the other restores): its Revert or timer put its
         * snapshot back over a restored value equal to the previewed one */
        var twH = window.LMThemeWorkshop;
        if (twH && typeof twH.settle === 'function') { try { twH.settle(); } catch (eTw) { } }
        /* #276 A5-PERSIST-07: the restore the player confirmed, or none: another tab's change since (coalesced into
         * the same entry, or a newer entry) would be restored unseen; refused, the window shows the rows again */
        var v2History = window.lmStore && typeof window.lmStore.syncV2Snapshot === 'function' && window.lmStoreRules && window.lmStoreRules.syncV2 ? LM.settings?.syncV2CommitHistory : undefined;
        var v2Snap: LmSyncStorageSnapshot | null = null;
        if (v2History) {
            flushPendingEdits();
            v2Snap = window.lmStore?.syncV2Snapshot() ?? null;
            if (!v2Snap) return false;
        }
        if (confirmed) {
            var nowPlan = previewRollback(id, v2Snap ?? undefined);
            if (!nowPlan || JSON.stringify(nowPlan) !== JSON.stringify(confirmed)) return false;
        } else if (!v2History) flushPendingEdits();
        var rawHistory: string | null;
        try {
            rawHistory = v2Snap ? v2Snap.sections[HISTORY_KEY] ?? null : (window.lmStore || window.localStorage).getItem(HISTORY_KEY);
        } catch (eReadHistory) {
            return false;
        }
        var list = readHistory(rawHistory);
        var idx = historyIndex(list, id);
        if (idx < 0) return false;
        /** @type {Record<string, string | null>} */
        var backupLs: Record<string, string | null> = Object.create(null);
        /** @type {Partial<Record<LmSettingsHistoryBag, Record<string, unknown>>>} */
        var sources: Partial<Record<LmSettingsHistoryBag, Record<string, unknown>>> = Object.create(null);
        var backupKeys: string[] = [];
        try {
            for (var si = 0; si <= idx; si++) {
                var sb = list[si].bag;
                if (Object.prototype.hasOwnProperty.call(backupLs, sb)) continue;
                var rawBag = v2Snap ? v2Snap.sections[sb] ?? null : (window.lmStore || window.localStorage).getItem(sb);
                var parsedBag: unknown = rawBag === null ? {} : JSON.parse(rawBag);
                if (!isPlainRecord(parsedBag)) return false;
                backupLs[sb] = rawBag;
                sources[sb] = snapshotHistBag(parsedBag);
                backupKeys.push(sb);
            }
            backupLs[HISTORY_KEY] = rawHistory;
            backupKeys.push(HISTORY_KEY);
        } catch (eRead) {
            return false;
        }
        var plan = rollbackTargets(list, idx, sources);
        var targets = plan.targets, deletedByBag = plan.deletedByBag;
        var app = window.application;
        if (targets.ogarioSettings && app && (app._lmSettingsReadBlocked || app._lmSettingsLoadPending)) return false;
        /* Prepare all domain payloads before touching storage or live state so partial writes
         * or a failed history commit cannot leave domains out of sync (#146 LM-ORG-07). */
        var defT = typeof LM_THEME_DEFAULTS !== 'undefined' ? (LM_THEME_DEFAULTS as Record<string, unknown>) : null;
        if (targets.ogarioThemeSettings) {
            var tsPrep = targets.ogarioThemeSettings;
            if (defT && typeof lmThemeValue === 'function') {
                var tDelBag = deletedByBag.ogarioThemeSettings || (deletedByBag.ogarioThemeSettings = Object.create(null) as Record<string, boolean>);
                var tCheck = Object.keys(tsPrep);
                for (var tc = 0; tc < tCheck.length; tc++) {
                    if (!Object.prototype.hasOwnProperty.call(defT, tCheck[tc])) continue;
                    var tFit = lmThemeValue(tCheck[tc], tsPrep[tCheck[tc]]);
                    if (tFit === undefined) { delete tsPrep[tCheck[tc]]; tDelBag[tCheck[tc]] = true; }
                    else tsPrep[tCheck[tc]] = tFit;
                }
            }
        }
        if (targets.ogarioHotkeys) {
            var hkPrep = targets.ogarioHotkeys;
            Object.keys(hkPrep).forEach(function (k) { if (typeof hkPrep[k] !== 'string') delete hkPrep[k]; });
        }
        var liveG = window.defaultmapsettings as LmSettingsByName | undefined;
        var liveT = window.defaultSettings as Record<string, unknown> | undefined;
        var liveHk = window.hotkeys as Record<string, unknown> | undefined;
        var ogObj = window.ogario as unknown as Record<string, unknown> | undefined;
        var prevLiveG = liveG ? snapshotHistBag(liveG) : null;
        var prevOgG = ogObj && targets.ogarioSettings ? snapshotHistBag(ogObj) : null;
        var prevLiveT = liveT ? snapshotHistBag(liveT) : null;
        var prevLiveHk = liveHk ? snapshotHistBag(liveHk) : null;
        /** @type {Partial<Record<LmSettingsHistoryBag, Record<string, unknown>>>} */
        var prevBase: Partial<Record<LmSettingsHistoryBag, Record<string, unknown>>> = Object.create(null);
        for (var pbi = 0; pbi < HISTORY_BAGS.length; pbi++) {
            var pbb = HISTORY_BAGS[pbi];
            if (_histBaseline[pbb]) prevBase[pbb] = snapshotHistBag(_histBaseline[pbb]!);
        }
        var prevHeld = typeof lmSettingsHeldSnapshot === 'function' ? lmSettingsHeldSnapshot() : null;
        /** @type {Record<string, string | null>} */
        var writtenLs: Record<string, string | null> = Object.create(null);
        var themeAttempted: string[] = [];
        function rollbackTx() {
            for (var ri = backupKeys.length - 1; ri >= 0; ri--) {
                var rk = backupKeys[ri];
                if (!Object.prototype.hasOwnProperty.call(writtenLs, rk)) continue;
                var oldV = backupLs[rk];
                var expW = writtenLs[rk];
                try {
                    if ((window.lmStore || window.localStorage).getItem(rk) !== expW) continue;
                    if (oldV === null || oldV === undefined) (window.lmStore || window.localStorage).removeItem(rk);
                    else (window.lmStore || window.localStorage).setItem(rk, oldV);
                } catch (eRb) { }
            }
            /* #264: a restore can fail after its physical commit. Undo the physical write too,
             * not merely its staged copy (the page might leave before another flush). */
            try { if (window.lmStore) window.lmStore.flush(); } catch (eFlushBack) { }
            if (prevHeld && typeof lmSettingsHeldRestore === 'function') lmSettingsHeldRestore(prevHeld);
            for (var bbi = 0; bbi < HISTORY_BAGS.length; bbi++) {
                var bbb = HISTORY_BAGS[bbi];
                var prevBaseEntry = prevBase[bbb];
                if (prevBaseEntry) _histBaseline[bbb] = prevBaseEntry;
                else delete _histBaseline[bbb];
            }
            if (liveG && prevLiveG) {
                Object.keys(prevLiveG).forEach(function (k) {
                    if (Object.prototype.hasOwnProperty.call(liveG!, k)) liveG![k] = prevLiveG![k];
                });
            }
            if (ogObj && prevOgG) {
                Object.keys(prevOgG).forEach(function (k) {
                    if (Object.prototype.hasOwnProperty.call(ogObj!, k)) ogObj![k] = prevOgG![k];
                });
            }
            if (liveT && prevLiveT) {
                Object.keys(prevLiveT).forEach(function (k) {
                    if (Object.prototype.hasOwnProperty.call(liveT!, k)) liveT![k] = prevLiveT![k];
                });
            }
            /* A theme setter can throw after changing controls or CSS. Restore the actual theme
             * through its owner, using only the keys this transaction attempted to apply. */
            if (liveT && prevLiveT && themeAttempted.length) {
                try { syncThemeLiveAndUi(themeAttempted, liveT); }
                catch (eThemeBack) {
                    try { if (typeof window.lmDiagCode === 'function') window.lmDiagCode('caught.settings', 'history-rollback', undefined, { stage: 'other', outcome: 'error', obj: 'settings' }, undefined, undefined, { error: eThemeBack }); } catch (eDiag) { }
                }
            }
            if (liveHk && prevLiveHk) {
                Object.keys(liveHk).forEach(function (k) { delete liveHk![k]; });
                Object.keys(prevLiveHk).forEach(function (k) { liveHk![k] = prevLiveHk![k]; });
            }
        }
        function assertHistoryOwned(k: string) {
            /* v2 checks the entire durable snapshot at commit, not this tab's cached sections. */
            if (v2Snap) return;
            if ((window.lmStore || window.localStorage).getItem(k) !== backupLs[k]) {
                throw new Error('Settings changed during history preparation');
            }
        }
        try {
            for (var ci = 0; ci < backupKeys.length; ci++) assertHistoryOwned(backupKeys[ci]);
        } catch (eConflict) {
            return false;
        }
        /* #301: the opt-in v2 history path stages the exact previewed restore.
         * Live effects run only after durable commit; a committed revision cannot
         * be undone by writing an old unversioned bag on a subsequent UI error. */
        var v2Updates: Record<string, string | null> = Object.create(null);
        var v2Touched: Partial<Record<LmSettingsHistoryBag, string[]>> = Object.create(null);
        var v2Committed = false;
        /* The live tab may still hold unrelated older rows. Keep the merge
         * path active on its next save, and remember intentional absences. */
        function noteVersionedRestore(bag: LmSettingsHistoryBag, view: object) {
            var raw = v2Updates[bag]!, stored = JSON.parse(raw || '{}') as Record<string, unknown>;
            var rows = lmBagRows(view), gone: Record<string, true> = Object.create(null);
            for (var k of Object.keys(rows)) if (!Object.prototype.hasOwnProperty.call(stored,k)) gone[k] = true;
            lmBagLoad(bag, raw, rows, stored);
            lmBagNote(bag, raw, rows, true, gone);
        }
        if (v2History) {
            for (var i = 0; i <= idx; i++) {
                var entry = list[i]!;
                var touched = v2Touched[entry.bag] || (v2Touched[entry.bag] = []);
                for (var k of Object.keys(entry.diff)) if (isSafeHistKey(k) && touched.indexOf(k) < 0) touched.push(k);
            }
            /* Include derived changes produced by the existing legacy history fold. */
            for (var bag of HISTORY_BAGS) {
                var target = targets[bag], old = sources[bag];
                if (!target || !old) continue;
                var keys = v2Touched[bag] || (v2Touched[bag] = []);
                for (var k of new Set(Object.keys(target).concat(Object.keys(old))))
                    if (!sameHistVal(target[k], old[k]) && keys.indexOf(k) < 0) keys.push(k);
            }
        }
        _histPaused = true;
        var hudUndo: (() => void) | null = null;
        try {
            if (targets.ogarioSettings) {
                assertHistoryOwned('ogarioSettings');
                var gStr = JSON.stringify(targets.ogarioSettings);
                if (v2History) v2Updates['ogarioSettings'] = gStr;
                else {
                    (window.lmStore || window.localStorage).setItem('ogarioSettings', gStr);
                    writtenLs['ogarioSettings'] = gStr;
                }
            }
            if (targets.ogarioThemeSettings) {
                assertHistoryOwned('ogarioThemeSettings');
                var tStr = JSON.stringify(targets.ogarioThemeSettings);
                /* #276 A5-PERSIST-03: the own keys of the HUD pictures and titles (they win at the next load) are
                 * committed with the theme by the theme owner (_lmHudKeep, as its save does); a refused one throws */
                var stH = window.Settings;
                if (stH && typeof stH._lmHudKeep === 'function') {
                    var hudView: Record<string, unknown> = Object.assign({}, targets.ogarioThemeSettings);
                    var hudDel = deletedByBag.ogarioThemeSettings ? Object.keys(deletedByBag.ogarioThemeSettings) : [];
                    for (var hdi = 0; hdi < hudDel.length; hdi++) if (defT && Object.prototype.hasOwnProperty.call(defT, hudDel[hdi])) hudView[hudDel[hdi]] = defT[hudDel[hdi]];
                    if (v2History) {
                        /* Only restored HUD fields may alter independent mirrors. */
                        for (var hudKey of Object.keys(hudView)) if ((v2Touched.ogarioThemeSettings || []).indexOf(hudKey) < 0) delete hudView[hudKey];
                        hudUndo = stH._lmHudKeep(hudView as LmThemeByName, { sections: v2Snap!.sections, updates: v2Updates, touched: v2Touched.ogarioThemeSettings || [] });
                    } else hudUndo = stH._lmHudKeep(hudView as LmThemeByName);
                }
                if (v2History) v2Updates['ogarioThemeSettings'] = tStr;
                else {
                    (window.lmStore || window.localStorage).setItem('ogarioThemeSettings', tStr);
                    writtenLs['ogarioThemeSettings'] = tStr;
                }
            }
            if (targets.ogarioHotkeys) {
                assertHistoryOwned('ogarioHotkeys');
                var hStr = JSON.stringify(targets.ogarioHotkeys);
                if (v2History) {
                    /* The existing migrations operate synchronously on the map.
                     * Normalize a temporary candidate before storing its revision. */
                    var original = window.hotkeys, candidate = JSON.parse(hStr) as typeof window.hotkeys;
                    try {
                        window.hotkeys = candidate;
                        if (typeof lmRenameOldHotkeys === 'function') lmRenameOldHotkeys(candidate);
                        var setup = window.legendmod6 || window.hotkeysSetup;
                        if (setup && typeof setup.migrateBrowserSpecificHotkeys === 'function') setup.migrateBrowserSpecificHotkeys();
                        if (setup && typeof setup.syncMessageKey === 'function') setup.syncMessageKey();
                        if (setup && typeof setup.normalizeFreeSpectate === 'function') {
                            var known = JSON.parse(v2Snap!.sections['ogarioHotkeysKnown'] || '[]') as string[];
                            setup.normalizeFreeSpectate(known.indexOf('hk-freeSpectate') < 0);
                        }
                        v2Updates['ogarioHotkeys'] = JSON.stringify(candidate);
                    } finally { window.hotkeys = original; }
                }
                else {
                    (window.lmStore || window.localStorage).setItem('ogarioHotkeys', hStr);
                    writtenLs['ogarioHotkeys'] = hStr;
                }
            }
            var nextHist = list.slice(idx + 1);
            assertHistoryOwned(HISTORY_KEY);
            if (v2History) {
                v2Updates[HISTORY_KEY] = nextHist.length ? JSON.stringify(nextHist) : null;
                if (!v2History(v2Snap!, v2Updates, v2Touched)) throw new Error('Versioned history restore refused');
                v2Committed = true;
                for (var bag of HISTORY_BAGS) if (targets[bag]) {
                    var normalized = JSON.parse(v2Updates[bag] || '{}') as Record<string, unknown>;
                    /* Apply only confirmed changes and their canonical derivatives, not a stale full live snapshot. */
                    var priorBag = sources[bag] || {}, changed = new Set(v2Touched[bag] || []);
                    for (var k of new Set(Object.keys(priorBag).concat(Object.keys(normalized))))
                        if (isSafeHistKey(k) && !sameHistVal(priorBag[k], normalized[k])) changed.add(k);
                    if (bag === 'ogarioHotkeys') targets[bag] = normalized;
                    else {
                        var partial: Record<string, unknown> = Object.create(null), deleted: Record<string, boolean> = Object.create(null);
                        for (var k of changed) {
                            if (Object.prototype.hasOwnProperty.call(normalized,k)) partial[k] = normalized[k];
                            else deleted[k] = true;
                        }
                        targets[bag] = partial;
                        deletedByBag[bag] = deleted;
                    }
                }
                tStr = v2Updates['ogarioThemeSettings'] || '';
            } else {
                if (!writeHistoryExact(nextHist)) throw new Error('History write failed');
                writtenLs[HISTORY_KEY] = nextHist.length ? JSON.stringify(nextHist) : null;
                /* #276 A5-PERSIST-24: a refused physical write leaves the history entry. */
                if (window.lmStore && window.lmStore.flush() !== true) throw new Error('Storage refused the restore');
            }
            if (targets.ogarioSettings) {
                var gs = targets.ogarioSettings;
                if (liveG) {
                    var wasBatch = app ? app._lmBatchSave : undefined;
                    if (app) app._lmBatchSave = true;
                    try {
                        var gKeys = Object.keys(gs);
                        for (var gi = 0; gi < gKeys.length; gi++) {
                            var gk = gKeys[gi];
                            /* a key a session override holds keeps its forced value unless the restore changes the player's value (STATE-10) */
                            if (typeof lmSettingsHeldKeep === 'function' && lmSettingsHeldKeep(gk, gs[gk])) continue;
                            if (Object.prototype.hasOwnProperty.call(liveG, gk)) {
                                if (app && typeof app.setSettings === 'function') app.setSettings(gk, gs[gk]);
                                else liveG[gk] = gs[gk];
                            }
                        }
                        var gDelKeys = deletedByBag.ogarioSettings ? Object.keys(deletedByBag.ogarioSettings) : [];
                        var defG = typeof LM_SETTINGS_DEFAULTS !== 'undefined' ? (LM_SETTINGS_DEFAULTS as Record<string, unknown>) : null;
                        for (var gd = 0; gd < gDelKeys.length; gd++) {
                            var gdk = gDelKeys[gd];
                            if (defG && typeof lmSettingsHeldKeep === 'function' && lmSettingsHeldKeep(gdk, defG[gdk])) continue;
                            if (defG && Object.prototype.hasOwnProperty.call(liveG, gdk) && Object.prototype.hasOwnProperty.call(defG, gdk)) {
                                if (app && typeof app.setSettings === 'function') app.setSettings(gdk, defG[gdk]);
                                else liveG[gdk] = defG[gdk];
                            }
                        }
                    } finally {
                        if (app) app._lmBatchSave = wasBatch;
                    }
                    if (v2Committed) {
                        if (typeof lmBagNote === 'function') noteVersionedRestore('ogarioSettings', lmSettingsUserView());
                        lmSettingsCommit(lmSettingsUserView());
                    } else if (app && typeof app.saveSettings === 'function') {
                        if (app.saveSettings(window.defaultmapsettings, 'ogarioSettings') === false) throw new Error('Settings save refused');
                    }
                }
                _histBaseline.ogarioSettings = readStoredBag('ogarioSettings');
            }
            if (targets.ogarioThemeSettings) {
                var ts = targets.ogarioThemeSettings;
                if (liveT) {
                    var tApplied: string[] = [];
                    var tKeys = Object.keys(ts);
                    for (var ti = 0; ti < tKeys.length; ti++) {
                        var tk = tKeys[ti];
                        if (Object.prototype.hasOwnProperty.call(liveT, tk)) {
                            liveT[tk] = ts[tk];
                            tApplied.push(tk);
                        }
                    }
                    var tDelKeys = deletedByBag.ogarioThemeSettings ? Object.keys(deletedByBag.ogarioThemeSettings) : [];
                    for (var td = 0; td < tDelKeys.length; td++) {
                        var tdk = tDelKeys[td];
                        if (defT && Object.prototype.hasOwnProperty.call(liveT, tdk) && Object.prototype.hasOwnProperty.call(defT, tdk)) {
                            liveT[tdk] = defT[tdk];
                            tApplied.push(tdk);
                        }
                    }
                    themeAttempted = tApplied;
                    try { syncThemeLiveAndUi(tApplied, liveT); }
                    catch (eThemeApply) {
                        try { if (typeof window.lmDiagCode === 'function') window.lmDiagCode('caught.settings', 'history-apply', undefined, { stage: 'other', outcome: 'error', obj: 'settings' }, undefined, undefined, { error: eThemeApply }); } catch (eDiag) { }
                        throw eThemeApply;
                    }
                    /* #276 A5-PERSIST-04: the restored store is what the next theme save compares with (lmBagText): from
                     * the old note, every restored value counted as this tab's change and went over another tab's newer one */
                    if (typeof lmBagNote === 'function' && typeof lmBagRows === 'function') {
                        if (v2Committed) noteVersionedRestore('ogarioThemeSettings', liveT);
                        else lmBagNote('ogarioThemeSettings', tStr!, lmBagRows(liveT));
                    }
                }
                _histBaseline.ogarioThemeSettings = readStoredBag('ogarioThemeSettings');
            }
            if (targets.ogarioHotkeys) {
                var hk = targets.ogarioHotkeys;
                if (liveHk) {
                    var curHkKeys = Object.keys(liveHk);
                    for (var hi = 0; hi < curHkKeys.length; hi++) delete liveHk[curHkKeys[hi]];
                    var nextHkKeys = Object.keys(hk);
                    for (var hj = 0; hj < nextHkKeys.length; hj++) liveHk[nextHkKeys[hj]] = hk[nextHkKeys[hj]];
                }
                refreshHotkeysLive();
                if (v2Committed && liveHk && JSON.stringify(liveHk) !== v2Updates['ogarioHotkeys']) throw new Error('Hotkey restore live migration mismatch');
                if (v2Committed && liveHk && typeof lmBagNote === 'function') {
                    var hs = window.legendmod6 || window.hotkeysSetup;
                    if (hs && typeof hs._lmHotkeyRows === 'function') lmBagNote('ogarioHotkeys', v2Updates['ogarioHotkeys']!, hs._lmHotkeyRows(window.hotkeys));
                }
                _histBaseline.ogarioHotkeys = readStoredBag('ogarioHotkeys');
            }
            syncPushNow(false);
            return true;
        } catch (e) {
            if (v2Committed) {
                /* Persistence succeeded. Reload the verified values instead of
                 * restoring old bytes under newer revision metadata. */
                window._lmSettingsReload = true;
                try { window.location.reload(); } catch (eReload) { }
                return true;
            }
            /* An auxiliary HUD undo must not prevent the main transaction from rolling back. */
            if (hudUndo) { try { hudUndo(); } catch (eHudBack) { } }
            rollbackTx();
            return false;
        } finally {
            _histPaused = false;
        }
    }

    /* #264 DCE-08d: false when the storage refused the removal (the history stays; the window says so) */
    function clearHistory(): boolean {
        var hs = window.lmStore || window.localStorage, was: string | null = null;
        try { was = hs.getItem(HISTORY_KEY); hs.removeItem(HISTORY_KEY); } catch (e) { return false; }
        /* #276 A5-PERSIST-24: cleared once the store wrote it; a refused write puts the history back (shown as it stays) */
        if (!window.lmStore || window.lmStore.flush() === true) return true;
        try { if (was !== null && hs.getItem(HISTORY_KEY) === null) hs.setItem(HISTORY_KEY, was); } catch (eBack) { }
        return false;
    }

    /* ---- cross-domain settings auto-sync (legendmod.ml <-> github.io <-> expanding.land) */

    var SYNC_ORIGINS = [
        'https://www.legendmod.ml',
        'https://legendmod.ml',
        'https://jimboy3100.github.io',
        'https://expanding.land'
    ];
    var SYNC_HUB_PATH = '/LMexpress/settings-sync.html';
    var SYNC_ALLOW_KEYS = [
        'ogarioSettings',
        'ogarioThemeSettings',
        'ogarioHotkeys',
        /* the commands the key bindings were saved with (hotkeys-setup.js _lmCommitBindings): with
         * the bindings only, the next load read them against this device's older list and bound a
         * command the other site had unbound on purpose (#146 LM-ORG-04) */
        'ogarioHotkeysKnown',
        'ogarioPlayerProfiles',
        'ogarioCommands',
        'languagemod',
        'scale_setting'
    ];
    /* the section rules (the stored JSON shape of a synced section, the secrets, the coupled pairs, the size limits) are
     * the one copy of utils/_namespace.js, window.lmStoreRules (#269), which the sync frame uses too */
    var SYNC_META_KEY = '_lmSyncMeta';
    var _syncTimer: ReturnType<typeof setTimeout> | null = null;
    var _syncStarted = false;
    /* the page's own start call of initAutoSync (the end of this file) has run: a later first start is a
     * switch-on in this page (sync off at load), treated as a resumed sync */
    var _syncBootDone = false;
    var _syncReceiving = false;
    /* #210 SET-R05: auto-sync switched on again in this page: a pull first (the newer copy wins), and
     * the pushes asked for meanwhile wait for it (the switch's own save would otherwise stamp this
     * site's older values as the newest and send them over a newer copy of another site) */
    var _syncHoldPush = false;
    var _syncPushDeferred = false;
    /* a start waits for the page body (its peer frames need one): once, at DOMContentLoaded */
    var _syncWaitBody = false;
    /* #210 SET-R11: the peer frames of the exchanges running now (each entry ends its frame as interrupted:
     * frame, listener and timer go). Sync switched off ends them at once, so a switch-on before their
     * answer starts a new exchange instead of letting the old frames go on */
    var _syncLive: Array<() => void> = [];
    /* #210 SET-R13: the start's pull while it waits for the page load and its 1.5 s: the function that cancels it.
     * The pushes are held from the start on (a save before that pull is stamped and sent after it, as after a
     * switch-on); sync switched off cancels it, so a switch-on meanwhile runs the only pull */
    var _syncBootWait: (() => void) | null = null;
    /* the stored values when the start's hold began: a save that asked for a push before its pull is this site's
     * newer change, kept over the pulled copy as one saved during the pull (SET-R12) and sent on after it */
    var _syncBootBase: Record<string, string> | null = null;
    /* #210 SET-R14: a pulled copy was not completely stored (the storage refused a key or the revision): its
     * revision. Until a pull stores it (or a newer one) nothing is stamped or sent, so the incomplete copy is never
     * offered as the newest; the values saved here since that pull began are kept for the next one (base: the
     * stored values when it ended) */
    var _syncPendingAt = 0;
    var _syncRetry: { base: Record<string, string>; edits: Record<string, SyncLocalEdit> } | null = null;
    /* #210 SET-R16/R17: refused local stamps (not sent) and peers that did not store what was sent (counts) */
    var _syncStampRefused = 0, _syncPeerRefused = 0;

    /** @param {unknown} origin */
    function isAllowedSyncOrigin(origin: unknown): boolean {
        return typeof origin === 'string' && SYNC_ORIGINS.indexOf(origin) >= 0;
    }

    /** @param {string} k @param {string} text the stored text fits the section's shape (lmStoreRules.usable) */
    function syncValueUsable(k: string, text: string): boolean {
        return window.lmStoreRules.usable(k, text);
    }

    /** @param {Record<string, string>} raw */
    function stripSecretsFromSyncBag(raw: Record<string, string>): Record<string, string> {
        /** @type {Record<string, string>} */
        var clean: Record<string, string> = {};
        for (var i = 0; i < SYNC_ALLOW_KEYS.length; i++) {
            var k = SYNC_ALLOW_KEYS[i];
            if (window.lmStoreRules.isSecret(k)) continue;
            if (Object.prototype.hasOwnProperty.call(raw, k) && typeof raw[k] === 'string' && syncValueUsable(k, raw[k])) {
                clean[k] = raw[k];
            }
        }
        return clean;
    }

    function readSyncUpdatedAt(): number {
        try {
            var raw = (window.lmStore || window.localStorage).getItem(SYNC_META_KEY);
            if (!raw) return 0;
            var obj = JSON.parse(raw) as { updatedAt?: unknown };
            return typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0 ? obj.updatedAt : 0;
        } catch (e) {
            return 0;
        }
    }

    /* false: the storage refused the revision */
    function touchSyncTimestamp(at?: number, srcOrigin?: string): boolean {
        try {
            var nextAt = typeof at === 'number' && at > 0 ? at : Math.max(Date.now(), readSyncUpdatedAt() + 1);
            (window.lmStore || window.localStorage).setItem(SYNC_META_KEY, JSON.stringify({
                updatedAt: nextAt,
                origin: srcOrigin || (typeof window !== 'undefined' && window.location ? window.location.origin : '')
            }));
            return true;
        } catch (e) {
            return false;
        }
    }
    /* a pulled copy is waiting to be stored (SET-R14) */
    function syncPullPending(): boolean {
        return _syncPendingAt > 0 && readSyncUpdatedAt() < _syncPendingAt;
    }

    function collectSyncPayload(): Record<string, string> {
        /** @type {Record<string, string>} */
        var raw: Record<string, string> = {};
        for (var i = 0; i < SYNC_ALLOW_KEYS.length; i++) {
            var k = SYNC_ALLOW_KEYS[i];
            try {
                var val = (window.lmStore || window.localStorage).getItem(k);
                if (typeof val === 'string') raw[k] = val;
            } catch (e) { }
        }
        return stripSecretsFromSyncBag(raw);
    }

    function syncEnabled(): boolean {
        if (typeof window === 'undefined' || !window.location || !isAllowedSyncOrigin(window.location.origin)) return false;
        var ms = window.defaultmapsettings;
        return !ms || ms.settingsAutoSync !== false;
    }

    /* #210 SET-R12: a value saved here while a pull runs is newer than the peer's copy that pull takes (the copy
     * was made before). Per stored key: the change since the pull began (the pull's start copy, base), as rows
     * of an object store (a setting, a theme value, a command) or the whole value of any other key. */
    type SyncLocalEdit = { whole?: string | null; rows?: Record<string, { v: unknown } | null> };
    /** @param {Record<string, string>} base @param {Record<string, SyncLocalEdit>} edits */
    function syncNoteLocalEdits(base: Record<string, string>, edits: Record<string, SyncLocalEdit>) {
        var now = collectSyncPayload();
        for (var i = 0; i < SYNC_ALLOW_KEYS.length; i++) {
            var k = SYNC_ALLOW_KEYS[i];
            var had = Object.prototype.hasOwnProperty.call(base, k), has = Object.prototype.hasOwnProperty.call(now, k);
            if (had === has && (!has || base[k] === now[k])) continue;
            var shapes = window.lmStoreRules.shapes, shape = Object.prototype.hasOwnProperty.call(shapes, k) ? shapes[k] : null;
            var prev = edits[k];
            /* #210: the settings or theme stored here for the first time (none when the pull began, a new player's first
             * change): the change is counted from the defaults it was made over, so only the changed rows are kept over
             * the peer's copy (the whole first copy put this site's defaults over every other value of the peer) */
            var defs = had || !has ? null : k === 'ogarioSettings' ? (typeof LM_SETTINGS_DEFAULTS !== 'undefined' ? (LM_SETTINGS_DEFAULTS as Record<string, unknown>) : null)
                : k === 'ogarioThemeSettings' ? (typeof LM_THEME_DEFAULTS !== 'undefined' ? (LM_THEME_DEFAULTS as Record<string, unknown>) : null) : null;
            if ((had || defs) && has && (shape === 'object' || shape === 'dict') && !(prev && prev.whole !== undefined)) {
                /* both texts passed syncValueUsable (collectSyncPayload): plain objects */
                var b = defs ? defs : JSON.parse(base[k]) as Record<string, unknown>, n = JSON.parse(now[k]) as Record<string, unknown>;
                var rows = prev && prev.rows ? prev.rows : Object.create(null) as Record<string, { v: unknown } | null>;
                /* from the defaults: a default the copy has no row for is no change */
                var names = (defs ? [] : Object.keys(b)).concat(Object.keys(n));
                for (var j = 0; j < names.length; j++) {
                    var p = names[j];
                    if (JSON.stringify(b[p]) === JSON.stringify(n[p])) continue;
                    rows[p] = Object.prototype.hasOwnProperty.call(n, p) ? { v: n[p] } : null;
                }
                edits[k] = { rows: rows };
            } else {
                edits[k] = { whole: has ? now[k] : null };
            }
        }
    }
    /** The peer's copy with the values saved here during the pull put over it. Coupled keys stay together: the
     * profile list with its count (profileNumber) and the key bindings with their command list.
     * @param {Record<string, string>} remote @param {Record<string, SyncLocalEdit>} edits */
    function syncKeepLocalEdits(remote: Record<string, string>, edits: Record<string, SyncLocalEdit>): Record<string, string> {
        var out: Record<string, string> = Object.assign({}, remote);
        var keys = Object.keys(edits);
        if (!keys.length) return out;
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i], e = edits[k];
            if (e.whole !== undefined) {
                if (e.whole === null) delete out[k];
                else out[k] = e.whole;
                continue;
            }
            /* the peer's copy has no such key: this site's stays as it is */
            if (!e.rows || !Object.prototype.hasOwnProperty.call(out, k) || !syncValueUsable(k, out[k])) continue;
            var r = JSON.parse(out[k]) as Record<string, unknown>;
            var names = Object.keys(e.rows);
            for (var j = 0; j < names.length; j++) {
                var row = e.rows[names[j]];
                if (row) r[names[j]] = row.v;
                else delete r[names[j]];
            }
            out[k] = JSON.stringify(r);
        }
        var now = collectSyncPayload();
        var takeLocal = function (key: string) {
            if (Object.prototype.hasOwnProperty.call(now, key)) out[key] = now[key];
            else delete out[key];
        };
        var setE = edits['ogarioSettings'];
        if (edits['ogarioPlayerProfiles'] || (setE && setE.rows && Object.prototype.hasOwnProperty.call(setE.rows, 'profileNumber'))) {
            takeLocal('ogarioPlayerProfiles');
            if (Object.prototype.hasOwnProperty.call(out, 'ogarioSettings') && Object.prototype.hasOwnProperty.call(now, 'ogarioSettings')) {
                var os = JSON.parse(out['ogarioSettings']) as Record<string, unknown>, ns = JSON.parse(now['ogarioSettings']) as Record<string, unknown>;
                if (Object.prototype.hasOwnProperty.call(ns, 'profileNumber')) os['profileNumber'] = ns['profileNumber'];
                else delete os['profileNumber'];
                out['ogarioSettings'] = JSON.stringify(os);
            }
        }
        if (edits['ogarioHotkeys'] || edits['ogarioHotkeysKnown']) {
            takeLocal('ogarioHotkeys');
            takeLocal('ogarioHotkeysKnown');
        }
        return out;
    }

    /** @param {string | null} text a stored profile list @returns {number} its profiles (0: none or not a list) */
    function syncProfileCount(text: string | null): number {
        if (text === null) return 0;
        try { var a: unknown = JSON.parse(text); return Array.isArray(a) ? a.length : 0; } catch (e) { return 0; }
    }
    /** @param {string | null} oldText @param {string} nextText @returns {LmMbPaccListStep | false} the step done
     * (for paccUndoPulledList); false: refused, the pulled list must not be stored (taken again at the next pull) */
    /* #240 review PACC-R08: the accounts given to this device's profiles (spect/mb-login.js lmMbPaccForeignText)
     * change before a pulled list is stored, so no tab or later start finds them with the new list. The hidden
     * profiles are not part of a pull: theirs stay while the count stays. */
    function paccBeforePulledList(oldText: string | null, nextText: string): LmMbPaccListStep | false {
        var f = window.lmMbPaccForeignText;
        if (typeof f !== 'function') return {};
        var step = f(syncProfileCount(oldText), syncProfileCount(nextText), true);
        if (!step) return false;
        if (step.key === undefined) return step;
        try {
            if (step.next === null) (window.lmStore || window.localStorage).removeItem(step.key); else (window.lmStore || window.localStorage).setItem(step.key, step.next);
        } catch (e) { return false; }
        return step;
    }
    /** @param {LmMbPaccListStep | false} step @param {string} nextText */
    /* the pulled list was not stored after all: its profiles' accounts back, unless the list is stored anyway (a
     * failed rollback) or the accounts changed meanwhile */
    function paccUndoPulledList(step: LmMbPaccListStep | false, nextText: string) {
        if (!step || step.key === undefined) return;
        try {
            if ((window.lmStore || window.localStorage).getItem('ogarioPlayerProfiles') === nextText || (window.lmStore || window.localStorage).getItem(step.key) !== step.next) return;
            (window.lmStore || window.localStorage).setItem(step.key, step.prev);
        } catch (e) { console.warn('[Settings] Profile account rollback incomplete.'); }
    }

    /** false (#210 SET-R14): a key or the revision was refused by the storage, the copy is taken again at the next
     * pull; a copy that is no valid snapshot is not taken (true: nothing to store again)
     * @param {Record<string, string>} payload @param {number} remoteAt @param {string} srcOrigin */
    function applyPulledSync(payload: Record<string, string>, remoteAt: number, srcOrigin: string): boolean {
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return true;
        if (typeof remoteAt !== 'number' || !Number.isFinite(remoteAt) || remoteAt <= 0) return true;
        /* #269: a section that does not fit (its shape, or the store's size limit) is refused alone, the device keeps its
         * own value; a coupled pair (the profiles and the settings, the bindings and their command list) is refused
         * together. A copy over the document's size limit is not taken at all. */
        var refused = window.lmStoreRules.refused(payload, SYNC_ALLOW_KEYS, window.lmStore && window.lmStore.limits);
        if (!refused) return true;
        var taken: Record<string, string> = {};
        for (var tk in payload) if (Object.prototype.hasOwnProperty.call(payload, tk) && !refused[tk]) taken[tk] = payload[tk]!;
        var clean = stripSecretsFromSyncBag(taken);
        var keys = Object.keys(clean);
        if (!keys.length) return true;
        var stored = false;
        _syncReceiving = true;
        _histPaused = true;
        /** @type {Record<string, boolean>} */
        var changedKeys: Record<string, boolean> = Object.create(null);
        var changed = false;
        /* a key the storage refused: the revision stays, so the same snapshot is taken again at the
         * next exchange instead of being taken as complete (#146 LM-ORG-02) */
        var writeFailed = false;
        try {
            /* The profile list is authoritative when the same snapshot contains gameplay
             * settings. Store it first, so a refused list cannot leave a newly committed count
             * resizing the old list (#146 RA-16-05). Other independent bags still retry as before. */
            var pairedProfiles = Object.prototype.hasOwnProperty.call(clean, 'ogarioPlayerProfiles') &&
                Object.prototype.hasOwnProperty.call(clean, 'ogarioSettings');
            var profilesAccepted = false;
            if (pairedProfiles) {
                keys = keys.filter(function (k) { return k !== 'ogarioPlayerProfiles' && k !== 'ogarioSettings'; });
                var oldProfiles: string | null = null;
                var oldSettings: string | null = null;
                var wroteProfiles = false;
                var pairPacc: LmMbPaccListStep | false = {};
                try {
                    oldProfiles = (window.lmStore || window.localStorage).getItem('ogarioPlayerProfiles');
                    oldSettings = (window.lmStore || window.localStorage).getItem('ogarioSettings');
                    if (oldProfiles !== clean['ogarioPlayerProfiles']) {
                        pairPacc = paccBeforePulledList(oldProfiles, clean['ogarioPlayerProfiles']);
                        if (pairPacc === false) throw new Error('Profile accounts refused');
                        (window.lmStore || window.localStorage).setItem('ogarioPlayerProfiles', clean['ogarioPlayerProfiles']);
                        wroteProfiles = true;
                    }
                    if (oldSettings !== clean['ogarioSettings']) {
                        (window.lmStore || window.localStorage).setItem('ogarioSettings', clean['ogarioSettings']);
                        changed = true; changedKeys['ogarioSettings'] = true;
                    }
                    /* #269: the pair is kept now, before the profile conflict guard sees it (the store writes in batches) */
                    if (window.lmStore && !window.lmStore.flush()) throw new Error('Storage refused the profiles');
                    profilesAccepted = true;
                    if (wroteProfiles) { changed = true; changedKeys['ogarioPlayerProfiles'] = true; }
                } catch (ePair) {
                    writeFailed = true;
                    // The list and count are one live dependency. If the second write fails,
                    // undo only the list value this attempt still owns. Never fit it to the old count.
                    if (wroteProfiles) {
                        try {
                            if ((window.lmStore || window.localStorage).getItem('ogarioPlayerProfiles') === clean['ogarioPlayerProfiles']) {
                                if (oldProfiles === null) (window.lmStore || window.localStorage).removeItem('ogarioPlayerProfiles');
                                else (window.lmStore || window.localStorage).setItem('ogarioPlayerProfiles', oldProfiles);
                            }
                        } catch (eRollback) { console.warn('[Settings] Profile sync rollback incomplete; retry required.'); }
                    }
                    paccUndoPulledList(pairPacc, clean['ogarioPlayerProfiles']);
                }
            }
            var hotkeysWriteFailed = false;
            if (Object.prototype.hasOwnProperty.call(clean, 'ogarioHotkeys') &&
                Object.prototype.hasOwnProperty.call(clean, 'ogarioHotkeysKnown')) {
                var pairHkKeys = ['ogarioHotkeys', 'ogarioHotkeysKnown'];
                keys = keys.filter(function (k) { return k !== 'ogarioHotkeys' && k !== 'ogarioHotkeysKnown'; });
                /** @type {Array<{ k: string, prev: string | null, next: string }>} */
                var hkWrote: Array<{ k: string; prev: string | null; next: string }> = [];
                try {
                    for (var hi0 = 0; hi0 < pairHkKeys.length; hi0++) {
                        var hkKey = pairHkKeys[hi0];
                        var hkNext = clean[hkKey];
                        var hkPrev = (window.lmStore || window.localStorage).getItem(hkKey);
                        if (hkPrev !== hkNext) {
                            (window.lmStore || window.localStorage).setItem(hkKey, hkNext);
                            hkWrote.push({ k: hkKey, prev: hkPrev, next: hkNext });
                        }
                    }
                    for (var hi1 = 0; hi1 < hkWrote.length; hi1++) {
                        changed = true;
                        changedKeys[hkWrote[hi1].k] = true;
                    }
                } catch (eHkPair) {
                    writeFailed = true;
                    hotkeysWriteFailed = true;
                    for (var hri = hkWrote.length - 1; hri >= 0; hri--) {
                        var hw = hkWrote[hri];
                        try {
                            if ((window.lmStore || window.localStorage).getItem(hw.k) === hw.next) {
                                if (hw.prev === null) (window.lmStore || window.localStorage).removeItem(hw.k);
                                else (window.lmStore || window.localStorage).setItem(hw.k, hw.prev);
                            }
                        } catch (eHkRb) { }
                    }
                }
            }
            for (var i = 0; i < keys.length; i++) {
                var k = keys[i];
                var prev: string | null = null;
                try { prev = (window.lmStore || window.localStorage).getItem(k); } catch (e) { }
                var accepted = prev === clean[k];
                if (!accepted) {
                    var kPacc: LmMbPaccListStep | false = k === 'ogarioPlayerProfiles' ? paccBeforePulledList(prev, clean[k]) : {};
                    if (kPacc === false) { writeFailed = true; continue; }
                    try { (window.lmStore || window.localStorage).setItem(k, clean[k]); changed = true; changedKeys[k] = true; accepted = true; }
                    catch (eSet) { writeFailed = true; if (k === 'ogarioHotkeys') hotkeysWriteFailed = true; paccUndoPulledList(kPacc, clean[k]); }
                }
            }
            /* #276 A5-PERSIST-09: the own keys of the HUD pictures and titles the pulled theme names win at the next load
             * (settings-theme.js _lmHudFold): they get the pulled values with the theme, else this device's old picture
             * came back while the revision was taken. A theme without them (an older version's) leaves them. */
            if (changedKeys['ogarioThemeSettings'] && typeof LM_THEME_HUD_KEYS !== 'undefined' && typeof lmThemeValue === 'function') {
                var pulledHud = readStoredBag('ogarioThemeSettings');
                for (var hudK in LM_THEME_HUD_KEYS) {
                    if (!Object.prototype.hasOwnProperty.call(pulledHud, hudK)) continue;
                    var hudFit = lmThemeValue(hudK, pulledHud[hudK]);
                    if (typeof hudFit !== 'string') continue;
                    var hudKey = LM_THEME_HUD_KEYS[hudK as keyof typeof LM_THEME_HUD_KEYS];
                    var hudRd = window.lmUtil.lsRead(hudKey);
                    if (hudRd.ok && (hudRd.value === hudFit || (hudRd.value === null && hudFit === ''))) continue;
                    if (!hudRd.ok || !window.lmUtil.lsSet(hudKey, hudFit)) writeFailed = true;
                }
            }
            /* Settle only a preview whose domain actually committed, before the live loads.
             * A refused write leaves the preview running. If gameplay was replaced, reverting
             * its temporary sounds must not save the old gameplay bag over the new one. */
            var tw = window.LMThemeWorkshop;
            if (tw && typeof tw.settle === 'function' && (changedKeys['ogarioThemeSettings'] || changedKeys['ogarioSettings'])) {
                try { tw.settle(!!changedKeys['ogarioSettings']); } catch (eTw) { }
            }
            var liveG = window.defaultmapsettings as LmSettingsByName | undefined;
            var prevG = liveG ? snapshotHistBag(liveG) : null;
            var prevView = liveG && typeof lmSettingsUserView === 'function' ? Object.assign({}, lmSettingsUserView()) : null;
            var liveT = window.defaultSettings as Record<string, unknown> | undefined;
            var prevT = liveT ? snapshotHistBag(liveT) : null;
            /* bindings of a peer that sent no command list (an older version): this device's list
             * does not describe them, so none is kept and the next load binds nothing new, as an
             * import without the list does (app-menu.js importSettings) */
            if (Object.prototype.hasOwnProperty.call(clean, 'ogarioHotkeys') &&
                !Object.prototype.hasOwnProperty.call(clean, 'ogarioHotkeysKnown') &&
                !hotkeysWriteFailed) {
                var bindingsStored = !!changedKeys['ogarioHotkeys'];
                if (!bindingsStored) {
                    try { bindingsStored = (window.lmStore || window.localStorage).getItem('ogarioHotkeys') === clean['ogarioHotkeys']; } catch (eGet) { bindingsStored = false; }
                }
                if (bindingsStored) {
                    var hadKnown = false;
                    try { hadKnown = (window.lmStore || window.localStorage).getItem('ogarioHotkeysKnown') !== null; } catch (eHk) { hadKnown = true; }
                    if (hadKnown) {
                        try {
                            (window.lmStore || window.localStorage).removeItem('ogarioHotkeysKnown');
                            changed = true;
                            changedKeys['ogarioHotkeys'] = true;
                        } catch (eKn) { writeFailed = true; }
                    }
                }
            }
            /* #269: the revision moves only once the pulled sections are kept */
            if (!writeFailed && window.lmStore && !window.lmStore.flush()) writeFailed = true;
            /* #269: with a section refused the copy is not this device's state: the revision stays (no retry is due: the
             * next pull of the same copy stores the same sections, and this device's next change is sent over it) */
            if (!writeFailed && Object.keys(refused).length) stored = true;
            else if (!writeFailed) stored = touchSyncTimestamp(remoteAt, srcOrigin);
            else if (pairedProfiles && !profilesAccepted) {
                try { if (window.toastr) window.toastr.warning(window._lmxT('lmx.sync.profileRetry')); } catch (eWarn) { }
            }
            if (changed) {
                applyPulledLiveEffects(changedKeys, srcOrigin, !!(pairedProfiles && profilesAccepted && changedKeys['ogarioSettings']), !!changedKeys['ogarioPlayerProfiles'], liveG, prevG, prevView, liveT, prevT, false);
            }
        } finally {
            _histPaused = false;
            _syncReceiving = false;
        }
        return stored;
    }

    function applyPulledLiveEffects(
        changedKeys: Record<string, boolean>,
        srcOrigin: string,
        pairedSetProfiles: boolean,
        detachedProfiles: boolean,
        liveG: LmSettingsByName | undefined,
        prevG: Record<string, unknown> | null,
        prevView: LmSettingsValues | null,
        liveT: Record<string, unknown> | undefined,
        prevT: Record<string, unknown> | null,
        skipSettingsSave: boolean
    ) {
        var app = window.application;
        var applyProfiles = !!changedKeys['ogarioPlayerProfiles'] || !!pairedSetProfiles;
        var profilesHeldBy: LmApplication | null = null, wasProfilesPending: boolean | undefined;
        if (applyProfiles && app) {
            profilesHeldBy = app;
            wasProfilesPending = app._lmImportProfilesPending;
            app._lmImportProfilesPending = true;
        }
        try {
            if (changedKeys['ogarioSettings'] && app && typeof app.loadSettings === 'function') {
                app.loadSettings();
                if (liveG && prevG) {
                    var wasB = app._lmBatchSave;
                    app._lmBatchSave = true;
                    try {
                        var nextG = Object.assign({}, liveG) as LmSettingsByName;
                        var pulledG = readStoredBag('ogarioSettings');
                        var defG2 = typeof LM_SETTINGS_DEFAULTS !== 'undefined' ? (LM_SETTINGS_DEFAULTS as Record<string, unknown>) : null;
                        if (defG2) for (var dg in defG2) {
                            if (Object.prototype.hasOwnProperty.call(defG2, dg) && Object.prototype.hasOwnProperty.call(nextG, dg) && !Object.prototype.hasOwnProperty.call(pulledG, dg)) nextG[dg] = defG2[dg] as never;
                        }
                        var sKeys = Object.keys(nextG);
                        for (var si = 0; si < sKeys.length; si++) {
                            var sk = sKeys[si];
                            var nextVal = nextG[sk];
                            if (!sameHistVal(prevG[sk], nextVal)) {
                                liveG[sk] = prevG[sk];
                                if (typeof app.setSettings === 'function') app.setSettings(sk, nextVal);
                                else liveG[sk] = nextVal;
                            }
                        }
                    } finally {
                        app._lmBatchSave = wasB;
                    }
                }
                if (prevView && typeof lmSettingsCommit === 'function') {
                    _lmSettingsSeen = null;
                    lmSettingsCommit(prevView);
                    if (skipSettingsSave) {
                        if (typeof lmSettingsUserView === 'function') lmSettingsCommit(lmSettingsUserView());
                    } else if (typeof app.saveSettings === 'function') {
                        try { app.saveSettings(window.defaultmapsettings, 'ogarioSettings'); } catch (eSave) { }
                    }
                }
            }
            if (changedKeys['ogarioThemeSettings'] && liveT) {
                var st = window.Settings;
                var pulledT = readStoredBag('ogarioThemeSettings');
                var defT2 = typeof LM_THEME_DEFAULTS !== 'undefined' ? (LM_THEME_DEFAULTS as Record<string, unknown>) : null;
                if (defT2) for (var dt in defT2) {
                    if (Object.prototype.hasOwnProperty.call(defT2, dt) && Object.prototype.hasOwnProperty.call(liveT, dt) && !Object.prototype.hasOwnProperty.call(pulledT, dt)) liveT[dt] = defT2[dt];
                }
                if (st && typeof st.loadThemeSettings === 'function') st.loadThemeSettings();
                var tChanged: string[] = [];
                var tAllKeys = Object.keys(liveT);
                for (var ti = 0; ti < tAllKeys.length; ti++) {
                    var tk = tAllKeys[ti];
                    if (!prevT || !sameHistVal(prevT[tk], liveT[tk])) tChanged.push(tk);
                }
                syncThemeLiveAndUi(tChanged, liveT);
            }
            if (changedKeys['ogarioHotkeys']) {
                var pulledHk = readStoredBag('ogarioHotkeys');
                var liveHk = window.hotkeys as Record<string, unknown> | undefined;
                if (liveHk) {
                    var oldHk = Object.keys(liveHk);
                    for (var hi = 0; hi < oldHk.length; hi++) delete liveHk[oldHk[hi]];
                    var newHk = Object.keys(pulledHk);
                    for (var hj = 0; hj < newHk.length; hj++) {
                        if (typeof pulledHk[newHk[hj]] === 'string') liveHk[newHk[hj]] = pulledHk[newHk[hj]];
                    }
                }
                refreshHotkeysLive();
            }
            if (changedKeys['ogarioCommands'] && app && typeof app._lmImportCommandsLive === 'function') {
                try { app._lmImportCommandsLive(); } catch (eCmd) { }
            }
            if (profilesHeldBy) {
                profilesHeldBy._lmImportProfilesPending = wasProfilesPending;
                profilesHeldBy = null;
            }
            if (applyProfiles && app && typeof app._lmImportProfilesLive === 'function') {
                try { app._lmImportProfilesLive(false, false, detachedProfiles); } catch (eProf) { }
            }
            if (window.drawRender) window.drawRender._lmBgDirty = true;
            for (var b = 0; b < HISTORY_BAGS.length; b++) {
                _histBaseline[HISTORY_BAGS[b]] = readStoredBag(HISTORY_BAGS[b]);
            }
            if (window.toastr && typeof window._lmxT === 'function') {
                var msg = window._lmxT('lmx.sync.pulled');
                if (msg && msg !== 'lmx.sync.pulled') {
                    window.toastr.info(msg.replace('{origin}', srcOrigin.replace(/^https?:\/\//, '')));
                }
            }
        } finally {
            if (profilesHeldBy) profilesHeldBy._lmImportProfilesPending = wasProfilesPending;
        }
    }

    function syncV2Ready(): boolean {
        return !!(LM.settings && LM.settings.syncV2ExportRemote && LM.settings.syncV2CommitRemote && window.lmStore && typeof window.lmStore.syncV2Snapshot === 'function' && !window.lmStore.blocked && window.lmStoreRules && window.lmStoreRules.syncV2);
    }

    function syncV2StatesEqual(a: LmSyncState, b: LmSyncState): boolean {
        var ak = Object.keys(a.rows), bk = Object.keys(b.rows);
        if (ak.length !== bk.length) return false;
        for (var i = 0; i < ak.length; i++) {
            var k = ak[i]!, ar = a.rows[k], br = b.rows[k];
            if (!ar || !br || ar.value !== br.value) return false;
            if (!!ar.stamp !== !!br.stamp) return false;
            if (ar.stamp && (ar.stamp[0] !== br.stamp![0] || ar.stamp[1] !== br.stamp![1])) return false;
        }
        return true;
    }

    function syncV2ChangedKeys(changed: readonly string[]): Record<string, boolean> {
        var out: Record<string, boolean> = Object.create(null);
        for (var i = 0; i < changed.length; i++) {
            var r = changed[i]!;
            if (r.indexOf('settings.') === 0) out['ogarioSettings'] = true;
            else if (r.indexOf('theme.') === 0) out['ogarioThemeSettings'] = true;
            else if (r === 'input.bindings') out['ogarioHotkeys'] = true;
            else if (r.indexOf('commands.') === 0) out['ogarioCommands'] = true;
            else if (r === 'profiles.visible') { out['ogarioPlayerProfiles'] = true; out['ogarioSettings'] = true; }
            else if (r === 'display.scale') out['scale_setting'] = true;
            else if (r === 'locale.language') out['languagemod'] = true;
        }
        return out;
    }

    function applyPulledSyncV2(remoteMeta: unknown, remoteSections: Record<string, string> | null, remoteAt: number, srcOrigin: string): boolean {
        if (!syncV2Ready()) return false;
        if (!remoteMeta && !remoteSections) return true;
        var liveG = window.defaultmapsettings as LmSettingsByName | undefined;
        var prevG = liveG ? snapshotHistBag(liveG) : null;
        var prevView = liveG && typeof lmSettingsUserView === 'function' ? Object.assign({}, lmSettingsUserView()) : null;
        var liveT = window.defaultSettings as Record<string, unknown> | undefined;
        var prevT = liveT ? snapshotHistBag(liveT) : null;
        var stored = false;
        _syncReceiving = true;
        _histPaused = true;
        try {
            if (remoteSections) {
                var secRef = window.lmStoreRules.refused(remoteSections, SYNC_ALLOW_KEYS, window.lmStore && window.lmStore.limits);
                if (!secRef || SYNC_ALLOW_KEYS.some(function (sk) { return !!secRef![sk]; })) return true;
            }
            var lms = LM.settings!;
            var res = remoteMeta
                ? lms.syncV2CommitRemote!(remoteMeta, null)
                : (remoteSections && lms.syncV2CommitLegacyPull ? lms.syncV2CommitLegacyPull!(remoteSections) : null);
            if (res === null) return true;
            if (!res.applied) {
                var hadProfiles = !!(remoteSections && Object.prototype.hasOwnProperty.call(remoteSections, 'ogarioPlayerProfiles'));
                if (!hadProfiles && remoteMeta && typeof remoteMeta === 'object') {
                    var rs = (remoteMeta as { state?: { rows?: Record<string, unknown> } }).state?.rows;
                    hadProfiles = !!(rs && Object.prototype.hasOwnProperty.call(rs, 'profiles.visible'));
                }
                if (hadProfiles && window.toastr) {
                    try { window.toastr.warning(window._lmxT('lmx.sync.profileRetry')); } catch (eWarn) { }
                }
                return false;
            }
            var curRev = readSyncUpdatedAt();
            var targetRev = remoteAt > 0 && Number.isFinite(remoteAt) ? remoteAt : 0;
            if (res.changed.length > 0 && targetRev <= curRev) targetRev = Math.max(Date.now(), curRev + 1);
            stored = targetRev > curRev ? touchSyncTimestamp(targetRev, srcOrigin) : true;
            if (res.changed.length > 0) {
                var changedKeys = syncV2ChangedKeys(res.changed);
                var tw = window.LMThemeWorkshop;
                if (tw && typeof tw.settle === 'function' && (changedKeys['ogarioThemeSettings'] || changedKeys['ogarioSettings'])) {
                    try { tw.settle(!!changedKeys['ogarioSettings']); } catch (eTw) { }
                }
                applyPulledLiveEffects(changedKeys, srcOrigin, false, !!changedKeys['ogarioPlayerProfiles'], liveG, prevG, prevView, liveT, prevT, true);
            }
        } finally {
            _histPaused = false;
            _syncReceiving = false;
        }
        return stored;
    }

    function adoptBridgeQueuedV2() {
        if (!syncV2Ready()) return;
        try {
            var raw = (window.lmStore || window.localStorage).getItem(SYNC_META_KEY);
            if (!raw) return;
            var obj = JSON.parse(raw) as { metaV2?: unknown; updatedAt?: unknown; origin?: unknown } | null;
            if (!obj || typeof obj !== 'object' || obj.metaV2 === undefined) return;
            var at = typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now();
            var from = typeof obj.origin === 'string' ? obj.origin : (window.location ? window.location.origin : '');
            if (applyPulledSyncV2(obj.metaV2, null, at, from)) {
                touchSyncTimestamp(Math.max(readSyncUpdatedAt(), at > 0 ? at : 1), from);
            }
        } catch (eAdopt) { }
    }

    /** @param {'pull' | 'push'} mode @param {(interrupted: boolean) => void} [onDone] once every peer
     * frame has ended (answered, failed or timed out after 4.5 s); interrupted: auto-sync was switched
     * off during the exchange, which then ended early */
    function runBridgeExchange(mode: 'pull' | 'push', onDone?: (interrupted: boolean) => void) {
        if (typeof document === 'undefined' || !document.body || !syncEnabled()) { if (onDone) onDone(true); return; }
        var myOrigin = window.location.origin;
        var useV2 = syncV2Ready();
        if (useV2) adoptBridgeQueuedV2();
        var pending = 0, interrupted = false, started = false, v2PeerBehind = false;
        var peerEnded = function () {
            pending--;
            if (!started || pending !== 0) return;
            if (mode === 'pull') {
                /* SET-R14: a copy not completely stored waits for the next pull, with what was saved here meanwhile */
                if (failedAt > _syncPendingAt) _syncPendingAt = failedAt;
                if (syncPullPending()) {
                    if (base) syncNoteLocalEdits(base, edits);
                    _syncRetry = { base: collectSyncPayload(), edits: edits };
                } else {
                    _syncPendingAt = 0;
                    _syncRetry = null;
                }
            }
            /* values saved here were kept over a pulled copy: they are this site's newest change, sent on
             * (syncPushNow holds it while a pulled copy is waiting to be stored) */
            if (keptLocal && !interrupted && syncEnabled()) {
                if (_syncHoldPush) _syncPushDeferred = true;
                else syncPushNow(false);
            } else if (mode === 'pull' && !interrupted && syncEnabled() && !_syncPushDeferred && !syncPullPending()) {
                var nowAt = readSyncUpdatedAt();
                if ((tookAt > 0 && nowAt >= tookAt && peerRevs.some(function (r) { return r < nowAt; })) || v2PeerBehind) runBridgeExchange('push');
            }
            if (onDone) onDone(interrupted);
        };
        var v2Api = useV2 ? LM.settings! : null;
        var v2Pkg = mode === 'push' && v2Api ? v2Api.syncV2ExportRemote!() : null;
        var payload = mode === 'push' ? (useV2 ? (v2Pkg ? v2Pkg.sections : null) : syncPushPayload()) : null;
        /* #210 SET-R16: a copy without the settings a reset needs (syncPushPayload null) is not sent: a peer would
         * take its revision and keep its old settings. The revision stays this site's newest, so the next push or
         * pull sends it again */
        if (mode === 'push' && !payload) { if (onDone) onDone(false); return; }
        /* #210 SET-R12: this site's stored values as the pull began, and what was saved here since */
        var base = mode === 'pull' ? collectSyncPayload() : null;
        var edits: Record<string, SyncLocalEdit> = Object.create(null) as Record<string, SyncLocalEdit>;
        /* SET-R14: the values saved here since an earlier pull whose copy was not stored stay this site's */
        if (mode === 'pull' && _syncRetry) {
            edits = _syncRetry.edits;
            syncNoteLocalEdits(_syncRetry.base, edits);
            _syncRetry = null;
        }
        /* SET-R13: the start's pull: what was saved (and held) while it waited */
        if (mode === 'pull' && _syncBootBase) {
            if (_syncPushDeferred) syncNoteLocalEdits(_syncBootBase, edits);
            _syncBootBase = null;
        }
        var keptLocal = false, failedAt = 0;
        /* #210 SET-R17: the revision each answering peer holds after its exchange, and the newest copy stored here */
        var peerRevs: number[] = [], tookAt = 0;
        var takePulled = function (remote: Record<string, string>, at: number, from: string) {
            if (!base) return;
            syncNoteLocalEdits(base, edits);
            var mine = Object.keys(edits).length > 0;
            var candidate = mine ? syncKeepLocalEdits(remote, edits) : remote;
            var storedOk = useV2 ? applyPulledSyncV2(null, candidate, at, from) : applyPulledSync(candidate, at, from);
            if (!storedOk) { if (at > failedAt) failedAt = at; }
            else if (at > tookAt) tookAt = at;
            base = collectSyncPayload();
            if (mine) keptLocal = true;
        };
        var updatedAt = readSyncUpdatedAt();
        if (mode === 'push' && !updatedAt) {
            updatedAt = Date.now();
            /* SET-R16: an unstamped copy is not sent (its revision would not be this site's) */
            if (!touchSyncTimestamp(updatedAt, myOrigin)) { if (onDone) onDone(false); return; }
        }

        for (var i = 0; i < SYNC_ORIGINS.length; i++) {
            (function (peerOrigin: string) {
                if (peerOrigin === myOrigin) return;
                var frame = document.createElement('iframe');
                frame.style.cssText = 'position:fixed;width:1px;height:1px;left:-9999px;top:-9999px;opacity:0;pointer-events:none;border:0;';
                frame.setAttribute('aria-hidden', 'true');
                frame.tabIndex = -1;
                var done = false;
                /* SET-R17: the revision sent to this peer (0: none) and the one it holds as far as known (-1: no answer) */
                var sentAt = 0, peerAt = -1;
                var cleanupTimer: ReturnType<typeof setTimeout> | null = null;
                pending++;
                var abort = function () { interrupted = true; finish(); };
                _syncLive.push(abort);
                function finish() {
                    if (done) return;
                    done = true;
                    if (cleanupTimer) clearTimeout(cleanupTimer);
                    window.removeEventListener('message', onMsg);
                    var li = _syncLive.indexOf(abort);
                    if (li >= 0) _syncLive.splice(li, 1);
                    try { frame.remove(); } catch (eRm) { }
                    if (peerAt >= 0) peerRevs.push(peerAt);
                    peerEnded();
                }
                function onMsg(ev: MessageEvent) {
                    if (ev.origin !== peerOrigin || ev.source !== frame.contentWindow) return;
                    var msg = ev.data as { ns?: unknown; type?: unknown; updatedAt?: unknown; payload?: unknown; metaV2?: unknown; off?: unknown } | null;
                    if (!msg || typeof msg !== 'object' || msg.ns !== 'lm-sync') return;
                    /* auto-sync switched off after this exchange began: it ends here and writes or
                     * sends nothing more (#146 LM-ORG-03) */
                    if (!syncEnabled()) { interrupted = true; finish(); return; }
                    /* the other site has its own sync off (settings-sync-frame.js hostSyncOn, #212):
                     * nothing is taken from it or sent to it */
                    if (msg.off === true) { finish(); return; }
                    if (msg.type === 'ready') {
                        var rAt = typeof msg.updatedAt === 'number' && Number.isFinite(msg.updatedAt) ? msg.updatedAt : 0;
                        peerAt = rAt;
                        if (mode === 'pull') {
                            var lAt = readSyncUpdatedAt();
                            var rPayload = msg.payload && typeof msg.payload === 'object' && !Array.isArray(msg.payload) ? msg.payload as Record<string, string> : null;
                            if (useV2 && msg.metaV2) {
                                var v2Ok = applyPulledSyncV2(msg.metaV2, rPayload, rAt, peerOrigin);
                                if (!v2Ok) { if (rAt > failedAt || !failedAt) failedAt = Math.max(rAt, 1); }
                                else if (rAt > tookAt) tookAt = rAt;
                                var backV2 = v2Api!.syncV2ExportRemote!();
                                var sv2Read = window.lmStoreRules.syncV2;
                                var peerMetaObj = msg.metaV2 as { v?: unknown; replica?: unknown; state?: unknown };
                                var peerState = sv2Read && peerMetaObj && peerMetaObj.v === 2 && peerMetaObj.state
                                    ? sv2Read.read(peerMetaObj.state, function () { return true; }) : null;
                                if (backV2 && frame.contentWindow && !failedAt && !syncPullPending() &&
                                    (!peerState || !syncV2StatesEqual(backV2.meta.state, peerState))) {
                                    var pushBackAt = Math.max(readSyncUpdatedAt(), rAt + 1, Date.now());
                                    sentAt = pushBackAt;
                                    frame.contentWindow.postMessage({
                                        ns: 'lm-sync', type: 'push', updatedAt: pushBackAt, payload: backV2.sections, metaV2: backV2.meta
                                    }, peerOrigin);
                                    return;
                                }
                            } else if (rAt > lAt && rPayload) {
                                takePulled(rPayload, rAt, peerOrigin);
                            } else if (lAt > rAt && frame.contentWindow && !failedAt && !syncPullPending()) {
                                /* SET-R16: only a complete copy (else the peer stays as it is until the next exchange) */
                                var backPkg = v2Api ? v2Api.syncV2ExportRemote!() : null;
                                var back = useV2 ? (backPkg ? backPkg.sections : null) : syncPushPayload();
                                if (back) {
                                    sentAt = lAt;
                                    var readyPushMsg: Record<string, unknown> = { ns: 'lm-sync', type: 'push', updatedAt: lAt, payload: back };
                                    if (useV2 && backPkg) readyPushMsg['metaV2'] = backPkg.meta;
                                    frame.contentWindow.postMessage(readyPushMsg, peerOrigin);
                                    return;
                                }
                            }
                            finish();
                        } else if (frame.contentWindow) {
                            sentAt = updatedAt;
                            var pushMsg: Record<string, unknown> = { ns: 'lm-sync', type: 'push', updatedAt: updatedAt, payload: payload };
                            if (useV2 && v2Pkg) pushMsg['metaV2'] = v2Pkg.meta;
                            frame.contentWindow.postMessage(pushMsg, peerOrigin);
                        }
                    } else if (msg.type === 'dump' && mode === 'pull') {
                        var dAt = typeof msg.updatedAt === 'number' && Number.isFinite(msg.updatedAt) ? msg.updatedAt : 0;
                        var dPayload = msg.payload && typeof msg.payload === 'object' && !Array.isArray(msg.payload) ? msg.payload as Record<string, string> : null;
                        if (useV2 && msg.metaV2) {
                            var dOk = applyPulledSyncV2(msg.metaV2, dPayload, dAt, peerOrigin);
                            if (!dOk) { if (dAt > failedAt || !failedAt) failedAt = Math.max(dAt, 1); }
                            else {
                                if (dAt > tookAt) tookAt = dAt;
                                var dumpBackV2 = v2Api!.syncV2ExportRemote!();
                                var sv2Dump = window.lmStoreRules.syncV2;
                                var dumpPeerMeta = msg.metaV2 as { v?: unknown; state?: unknown };
                                var dumpPeerState = sv2Dump && dumpPeerMeta && dumpPeerMeta.v === 2 && dumpPeerMeta.state
                                    ? sv2Dump.read(dumpPeerMeta.state, function () { return true; }) : null;
                                if (dumpBackV2 && (!dumpPeerState || !syncV2StatesEqual(dumpBackV2.meta.state, dumpPeerState))) v2PeerBehind = true;
                            }
                        } else if (dAt > readSyncUpdatedAt() && dPayload) {
                            takePulled(dPayload, dAt, peerOrigin);
                        }
                        finish();
                    } else if (msg.type === 'ack') {
                        /* SET-R17: the ack names the revision the peer holds now: below the one sent, its storage
                         * refused the copy (a peer with sync off answers off, above, and is not one) */
                        var kAt = typeof msg.updatedAt === 'number' && Number.isFinite(msg.updatedAt) ? msg.updatedAt : 0;
                        if (sentAt > 0) peerAt = kAt;
                        if (sentAt > 0 && kAt < sentAt) {
                            _syncPeerRefused++;
                            console.warn('[LM] Settings sync: ' + peerOrigin + ' did not store the settings sent (it takes them at its next pull).');
                        }
                        finish();
                    }
                }
                window.addEventListener('message', onMsg);
                frame.addEventListener('error', finish);
                cleanupTimer = setTimeout(finish, 4500);
                frame.src = peerOrigin + SYNC_HUB_PATH;
                document.body.appendChild(frame);
            })(SYNC_ORIGINS[i]);
        }
        started = true;
        if (pending === 0 && onDone) onDone(interrupted);
    }

    /* #210 SET-R06: the copy sent to the other sites. After Restore default settings the gameplay settings are
     * not stored until the next save; a copy without them took the newer revision at the peer and left its old
     * settings there (and its next change brought them back here). The defaults now in effect are stored
     * first (the normal save), so the reset reaches the other sites. */
    /* #210 SET-R16: null when the settings stay missing (not stored and the save of the defaults refused, or not
     * readable): a copy without them is not sent (runBridgeExchange), so no peer takes the reset's revision with
     * its old settings; the revision stays this site's newest and the next exchange tries again */
    function syncPushPayload(): Record<string, string> | null {
        var out = collectSyncPayload();
        if (Object.prototype.hasOwnProperty.call(out, 'ogarioSettings')) return out;
        var app = window.application;
        var stored: string | null = null;
        try { stored = (window.lmStore || window.localStorage).getItem('ogarioSettings'); } catch (eGet) { return null; }
        /* stored but not usable (syncValueUsable): no reset, sent without it as before */
        if (stored !== null) return out;
        if (!app || app._lmSettingsReadBlocked || app._lmSettingsLoadPending ||
            typeof app.saveSettings !== 'function' || !window.defaultmapsettings) return null;
        var wasR = _syncReceiving;
        _syncReceiving = true;
        try { app.saveSettings(window.defaultmapsettings, 'ogarioSettings'); } catch (eSave) { }
        finally { _syncReceiving = wasR; }
        var full = collectSyncPayload();
        return Object.prototype.hasOwnProperty.call(full, 'ogarioSettings') ? full : null;
    }

    function syncPushNow(immediate?: boolean) {
        if (_syncReceiving || !syncEnabled()) return;
        /* a resumed sync's pull is running: this push (stamp and send) follows it */
        if (_syncHoldPush) { _syncPushDeferred = true; return; }
        /* SET-R14: a pulled copy waits to be stored: a pull first (one at a time), this push after it stored the copy */
        if (syncPullPending()) { _syncPushDeferred = true; initAutoSync(); return; }
        /* #210 SET-R16: a refused stamp is no publication: nothing is sent under the old revision (a planned push
         * of an earlier stamp still goes); the next save stamps and sends again */
        if (!touchSyncTimestamp()) {
            _syncStampRefused++;
            return;
        }
        if (_syncTimer) {
            clearTimeout(_syncTimer);
            _syncTimer = null;
        }
        if (immediate) {
            runBridgeExchange('push');
        } else {
            _syncTimer = setTimeout(function () {
                _syncTimer = null;
                runBridgeExchange('push');
            }, 1200);
        }
    }

    /* At the start: one held pull 1.5 s after the page has loaded (the pushes wait for it, #210 SET-R13). Switched on again later in the same page
     * (Settings > HUD, Cross-domain settings sync; it was a no-op then, so the newer copy of another
     * site was never taken): a pull at once, the pushes held until it ends (bounded by its 4.5 s frame
     * timeout), then the held push. Only one such pull runs at a time; one interrupted by switching
     * sync off again is started again when sync is on at its end. The local revision is not moved
     * while sync is off: this site's hub frame still answers the other sites then, and must not offer
     * values changed here meanwhile as newer than theirs. */
    function initAutoSync() {
        if (typeof window === 'undefined' || typeof document === 'undefined') return;
        /* #210 SET-R11: switched off (app-menu.js setSettings calls this for both states): every running
         * exchange ends now, as interrupted (its frames, listeners and timers go; a late answer finds no
         * listener), and a planned push is dropped */
        if (!syncEnabled()) {
            if (_syncTimer) { clearTimeout(_syncTimer); _syncTimer = null; }
            /* SET-R13: the start's pull has not begun: it never will (a switch-on starts the only one) */
            if (_syncBootWait) { _syncBootWait(); _syncBootWait = null; _syncBootBase = null; _syncHoldPush = false; _syncPushDeferred = false; }
            var live = _syncLive.splice(0);
            for (var li = 0; li < live.length; li++) live[li]();
            return;
        }
        if (!_syncStarted) {
            _syncStarted = true;
            /* sync on at load: one pull after the page has loaded. Off at load and switched on now: as
             * switched on again below (the switch's own save would otherwise be stamped and pushed before
             * the pull, over a newer copy of another site) */
            if (!_syncBootDone) {
                /* SET-R13: the same held pull as a switch-on, 1.5 s after the load; the pushes are held from now */
                var bootTimer: ReturnType<typeof setTimeout> | null = null;
                var cancelBoot = function () {
                    if (bootTimer) clearTimeout(bootTimer);
                    bootTimer = null;
                    window.removeEventListener('load', onBootLoad);
                };
                var onBootLoad = function () {
                    if (_syncBootWait === cancelBoot) bootTimer = setTimeout(function () {
                        if (_syncBootWait !== cancelBoot) return;
                        _syncBootWait = null;
                        _syncHoldPush = false;
                        initAutoSync();
                    }, 1500);
                };
                _syncBootWait = cancelBoot;
                _syncBootBase = collectSyncPayload();
                _syncHoldPush = true;
                if (document.readyState === 'complete') onBootLoad();
                else window.addEventListener('load', onBootLoad, { once: true });
                return;
            }
        }
        if (_syncHoldPush) return;
        /* no body: the exchange would end at once as interrupted and start this again without end; one
         * start at DOMContentLoaded while the page loads, else none (the next switch-on asks again) */
        if (!document.body) {
            if (!_syncWaitBody && document.readyState === 'loading' && typeof document.addEventListener === 'function') {
                _syncWaitBody = true;
                document.addEventListener('DOMContentLoaded', function () { _syncWaitBody = false; initAutoSync(); }, { once: true });
            }
            return;
        }
        _syncHoldPush = true;
        if (_syncTimer) { clearTimeout(_syncTimer); _syncTimer = null; _syncPushDeferred = true; }
        runBridgeExchange('pull', function (interrupted) {
            _syncHoldPush = false;
            if (!syncEnabled()) { _syncPushDeferred = false; return; }
            if (interrupted) { initAutoSync(); return; }
            /* SET-R14: the pulled copy is still not stored: the held push waits for the next pull (the next save asks) */
            if (syncPullPending()) return;
            if (_syncPushDeferred) { _syncPushDeferred = false; syncPushNow(false); }
        });
    }
    /* Restore default settings (app-menu.js restoreSettings), after the stored settings were removed and
     * before the reload: with sync on, the reset is this site's newest change, so the pull after the
     * reload does not bring back an older copy of another site; the first copy sent stores and sends the
     * defaults (syncPushPayload). With sync off nothing is stamped (see initAutoSync).
     * false (#210 SET-R15): the storage refused the stamp or the opt-out, the reset must not go on */
    function syncNoteReset(): boolean {
        if (syncEnabled()) return touchSyncTimestamp();
        /* #210 SET-R06: sync off: the reset keeps the player's choice to keep this site out of the sync. Without
         * it the default (on) came back with the reload, unstamped, and the first pull brought back another site's
         * older settings. Only that one setting is stored; everything else is the default. */
        if (typeof window === 'undefined' || !window.location || !isAllowedSyncOrigin(window.location.origin)) return true;
        try {
            (window.lmStore || window.localStorage).setItem('ogarioSettings', JSON.stringify({ settingsAutoSync: false }));
            return true;
        } catch (eKeep) {
            return false;
        }
    }

    /* #276 A5-PERSIST-13: Restore theme (settings-theme.js restoreThemeSettings), after the stored theme was removed and
     * before the reload: with sync on, the reset is this site's newest change and is sent as an empty theme (all
     * defaults; the HUD pictures' own keys stay, as a reset leaves them), so neither the pull after the reload nor a
     * peer keeps the old theme. A removed theme was sent as nothing: the pull brought the peer's old copy back.
     * false: refused (the stored theme comes back and nothing reloads) */
    function syncNoteThemeReset(): boolean {
        if (!syncEnabled()) return true;
        var store = window.lmStore || window.localStorage;
        try {
            store.setItem('ogarioThemeSettings', '{}');
            if (window.lmStore && !window.lmStore.flush()) throw new Error('Storage refused the theme reset');
        } catch (eSet) {
            try { store.removeItem('ogarioThemeSettings'); } catch (eRm) { }
            return false;
        }
        if (touchSyncTimestamp()) return true;
        try { store.removeItem('ogarioThemeSettings'); } catch (eRm2) { }
        return false;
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
    LM.settings.recordHistory     = recordHistory;
    LM.settings.getHistory        = readHistory;
    LM.settings.rollbackHistory   = rollbackHistory;
    LM.settings.previewRollback   = previewRollback;
    LM.settings.clearHistory      = clearHistory;
    LM.settings.initAutoSync      = initAutoSync;
    LM.settings.syncPushNow       = syncPushNow;
    LM.settings.syncNoteReset     = syncNoteReset;
    LM.settings.syncNoteThemeReset = syncNoteThemeReset;
    LM.settings._syncHelpers      = {
        isAllowedSyncOrigin: isAllowedSyncOrigin,
        stripSecretsFromSyncBag: stripSecretsFromSyncBag,
        /* developers/tests/settings.js: a pull without the frames of another site */
        applyPulledSync: applyPulledSync,
        applyPulledSyncV2: applyPulledSyncV2,
        /* developers/tests/settings.js: an exchange with a peer frame (pull or push) */
        runBridgeExchange: runBridgeExchange,
        /* SET-R16/R17: refused stamps and refusing peers so far */
        refusals: function () { return { stamp: _syncStampRefused, peer: _syncPeerRefused }; },
        ALLOWED_ORIGINS: SYNC_ORIGINS
    };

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
    initAutoSync();
    _syncBootDone = true;
})();
