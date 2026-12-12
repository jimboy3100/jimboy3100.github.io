// @ts-check
/* Legend Mod shared utilities namespace.
 * Loaded before all other LM modules. Provides window.LM as the shared
 * object for extracted helpers and domain modules so every part of the
 * codebase stays modular, self-contained, and free of cross-file patches.
 *
 * Convention: each sub-namespace is created lazily by its owning module;
 * _namespace.js seeds the root so early code can rely on window.LM existing.
 * The load guard follows the same pattern across all modules.
 */
(function () {
    'use strict';
    /* The one dynamic page-global access: window[name] for a name built at run time (a fixed name is
     * declared on Window instead, developers/types). lmWinGet reads it as unknown, so the caller
     * narrows it (typeof, instanceof, LM.utils.asType); lmWinSet assigns it and, like an assignment in
     * strict code, throws a TypeError when the property cannot be written. This file is the first of
     * every module list, so the modules and the engine can use both; the loaders, which run before
     * it, read their [path, flag] lists through the declared flags (LmLoadFlag, types/loader.d.ts). */
    if (typeof window.lmWinGet !== 'function') {
        window.lmWinGet = function lmWinGet(name: string): unknown { return Reflect.get(window, name); };
    }
    if (typeof window.lmWinSet !== 'function') {
        window.lmWinSet = function lmWinSet(name: string, value: unknown): void {
            if (!Reflect.set(window, name, value)) throw new TypeError('Cannot assign to read only property \'' + name + '\' of window');
        };
    }
    /* The one copy of the small helpers the feature scripts share: storage reads and writes (a blocked
     * or full storage gives null / false; the keys stay with each feature), number and time formats,
     * clamp and the own-property test. A page global, as lmWinGet: feature-loaders.js can start a
     * feature script before LMexpress.js has loaded the other utils, and this file is first on every
     * page. LM.utils carries the same functions. The Node-run pure parts (practice-sim.js, lab.js and
     * the pure half of plugins.js) keep their own clamp / hasOwn: they run with no window. */
    if (!window.lmUtil) {
        var lsGet = function lsGet(k: string): string | null { try { return window.localStorage.getItem(k); } catch (e) { return null; } };
        var lsSet = function lsSet(k: string, v: string): boolean { try { window.localStorage.setItem(k, v); return true; } catch (e) { return false; } };
        /* #212: a read that tells a key that is not there ({ ok: true, value: null }) from a storage
         * that could not be read ({ ok: false }). An owner whose read failed runs on its defaults for
         * the session and writes its key again only when lsWritable says nothing unread would be
         * replaced: the key now reads as not there. */
        var lsRead = function lsRead(k: string): LmStorageRead { try { return { ok: true, value: window.localStorage.getItem(k) }; } catch (e) { return { ok: false, value: null }; } };
        /* #212: before an owner replaces a stored value it could not parse, or one that failed its check, it
         * keeps one raw copy: '<key>.lmBroken' = { t: when, n: the length there was, raw: at most
         * LS_BROKEN_MAX characters of it }. Only the latest copy (the same text again writes nothing), never
         * exported or synced (developers/audit/storage.json); putting it back is manual. The copy is best
         * effort: a full or blocked storage gives false and the owner's own load and save go on. */
        var LS_BROKEN_MAX = 65536;
        var lsKeepBroken = function lsKeepBroken(k: string, raw: string | null | undefined): boolean {
            if (typeof raw !== 'string' || !raw || /\.lmBroken$/.test(k)) return false;
            var cut = raw.length > LS_BROKEN_MAX ? raw.slice(0, LS_BROKEN_MAX) : raw, bk = k + '.lmBroken';
            try {
                var had: unknown = JSON.parse(window.localStorage.getItem(bk) || 'null');
                if (had && typeof had === 'object' && (had as { raw?: unknown }).raw === cut && (had as { n?: unknown }).n === raw.length) return true;
            } catch (e) { }
            try { window.localStorage.setItem(bk, JSON.stringify({ t: Date.now(), n: raw.length, raw: cut })); return true; } catch (e) { return false; }
        };
        var pad2 = function pad2(n: number): string { return (n < 10 ? '0' : '') + n; };
        /* fmtCount's number formats, one per locale and decimals */
        var fmtCountNf: Record<string, Intl.NumberFormat> = {};
        window.lmUtil = {
            lsGet: lsGet,
            lsSet: lsSet,
            lsRead: lsRead,
            lsWritable: function lsWritable(k: string): boolean { var r = lsRead(k); return r.ok && r.value === null; },
            lsKeepBroken: lsKeepBroken,
            /* stored JSON (untrusted: the caller checks it); null when missing, blocked or not JSON */
            lsGetJson: function lsGetJson(k: string): unknown { try { var r = lsGet(k); return r ? JSON.parse(r) : null; } catch (e) { return null; } },
            lsSetJson: function lsSetJson(k: string, v: unknown): boolean { try { return lsSet(k, JSON.stringify(v)); } catch (e) { return false; } },
            pad2: pad2,
            /* ms as m:ss or h:mm:ss (what is not a number is 0, below 0 is 0); whole seconds floored,
             * or rounded with round true */
            fmtDuration: function fmtDuration(ms: unknown, round?: boolean): string {
                var v = Math.max(0, Number(ms) || 0) / 1000, s = round ? Math.round(v) : Math.floor(v);
                var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
                s = s % 60;
                return (h ? h + ':' + pad2(m) : m) + ':' + pad2(s);
            },
            /* a rounded number with en-US thousands commas (what is not a number is 0, no -0) */
            fmtInt: function fmtInt(n: unknown): string {
                var v = Math.round(Number(n) || 0) || 0;
                if (!isFinite(v) || Math.abs(v) >= 1e21) return v.toLocaleString('en-US');
                var s = String(Math.abs(v)), out = '';
                while (s.length > 3) { out = ',' + s.slice(-3) + out; s = s.slice(0, -3); }
                return (v < 0 ? '-' : '') + s + out;
            },
            averageUint64: function averageUint64(score: unknown, games: unknown): string | null {
                try {
                    var divisor = Number(games);
                    if (!Number.isSafeInteger(divisor) || divisor <= 0 || divisor > 4294967295) return null;
                    if (score !== null && typeof score === 'object') {
                        var long = score as { toNumber?: () => number; toString(): string };
                        var digits = long.toString();
                        score = /^\d+$/.test(digits) ? digits : typeof long.toNumber === 'function' ? long.toNumber() : null;
                    }
                    if (typeof score === 'number') {
                        /* A decoder which already rounded an unsafe Number has lost the original
                         * bits; no formatter can reconstruct them. Do not claim an exact average. */
                        if (!Number.isSafeInteger(score) || score < 0) return null;
                        score = String(score);
                    }
                    if (typeof score !== 'string' || score.length > 64 || !/^\d+$/.test(score)) return null;
                    var raw = score.replace(/^0+(?=\d)/, '');
                    if (raw.length > 20 || (raw.length === 20 && raw > '18446744073709551615')) return null;
                    var rem = 0, out = '';
                    for (var i = 0; i < raw.length; i++) {
                        var value = rem * 10 + Number(raw.charAt(i));
                        out += String(Math.floor(value / divisor));
                        rem = value % divisor;
                    }
                    return out.replace(/^0+(?=\d)/, '');
                } catch (e) { return null; }
            },
            /* a count for the player in the chosen Legend Mod language (LMi18n.lang(); the browser's
             * language before it is known), with Latin digits: 113,708,143 in English, 113.708.143 in
             * German. Every digit is kept: a protobuf Long or a decimal string (uint64 above 2^53) is
             * grouped from its digits, never through Number. A number is rounded to fd decimals (0 when
             * omitted). Another string (a dash) reads as unknown, anything else as 0. Display only. */
            fmtCount: function fmtCount(v: unknown, fd?: number): string {
                var f = fd && fd > 0 ? Math.min(6, Math.floor(fd)) : 0;
                if (v !== null && typeof v === 'object') {
                    var o = v as { toNumber?: () => number; toString(): string };
                    var t = String(o);
                    v = /^\d+$/.test(t) ? t : typeof o.toNumber === 'function' ? o.toNumber() : null;
                }
                var code = '';
                try { code = window.LMi18n && typeof window.LMi18n.lang === 'function' ? String(window.LMi18n.lang() || '') : ''; } catch (e) { }
                var loc = /^[a-z]{2,3}$/.test(code) ? (code === 'zh' ? 'zh-Hant' : code === 'pt' ? 'pt-BR' : code) + '-u-nu-latn' : undefined;
                var key = (loc || '') + '|' + f, nf = fmtCountNf[key];
                if (!nf) {
                    var opts = { minimumFractionDigits: f, maximumFractionDigits: f };
                    try { nf = new Intl.NumberFormat(loc, opts); } catch (e) { nf = new Intl.NumberFormat(undefined, opts); }
                    fmtCountNf[key] = nf;
                }
                if (typeof v === 'string') {
                    if (!/^\d+$/.test(v)) return '—';
                    var raw = v.replace(/^0+(?=\d)/, '');
                    if (raw.length < 16) return nf.format(Number(raw));
                    try { if (typeof BigInt === 'function') return nf.format(BigInt(raw)); } catch (e) { }
                    /* no BigInt: the locale's group separator between groups of three digits */
                    var sep = ',';
                    try { nf.formatToParts(1000000).forEach(function (p) { if (p.type === 'group') sep = p.value; }); } catch (e) { }
                    return raw.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
                }
                return typeof v === 'number' && isFinite(v) ? nf.format(v) : nf.format(0);
            },
            clamp: function clamp(v: number, a: number, b: number): number { return v < a ? a : v > b ? b : v; },
            /* o has k as its own property (false for null and undefined) */
            hasOwn: function hasOwn(o: unknown, k: string | number): boolean { return o != null && Object.prototype.hasOwnProperty.call(o, k); }
        };
    }
    if (window._lmNamespaceLoaded) return;
    window._lmNamespaceLoaded = true;

    var LM: LmModules = window.LM = window.LM || {};

    /* Sub-namespace stubs — domain modules enrich these. */
    LM.utils       = LM.utils       || {};
    Object.assign(LM.utils, window.lmUtil);
    LM.auth        = LM.auth        || {};
    LM.chat        = LM.chat        || {};
    LM.skins       = LM.skins       || {};
    LM.theme       = LM.theme       || {};
    LM.ui          = LM.ui          || {};
    LM.i18n        = LM.i18n        || {};
    LM.dl          = LM.dl          || {};
    LM.server      = LM.server      || {};
    LM.admin       = LM.admin       || {};
    LM.settings    = LM.settings    || {};
    LM.shop        = LM.shop        || {};
    LM.leagues     = LM.leagues     || {};
    LM.social      = LM.social      || {};
    LM.economy     = LM.economy     || {};
    LM.store       = LM.store       || {};
    LM.profile     = LM.profile     || {};
    LM.userscripts = LM.userscripts || {};
    LM.voice       = LM.voice       || {};
    LM.boot        = LM.boot        || {};

    /* Module version: bumped when module architecture evolves */
    LM.VERSION = '0.7.0';
})();
