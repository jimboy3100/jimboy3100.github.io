// @ts-check
/* userscripts.js — 5-slot User Scripts manager UI, persistence, and plugin gate.
 *
 * Extracted and deduplicated from LMexpress.sniff2.js.
 * Preserves localStorage keys (Userscript1..5, Userscripttext11..15, Userscripttexture1..5,
 * UserscriptEnabled1..5, UserscriptEnabledInit), DOM IDs, and window globals expected by
 * LMexpress/modules/plugins.js and HTML inline handlers.
 */
(function () {
    'use strict';
    if (window._lmUserscriptsLoaded) return;
    window._lmUserscriptsLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM = window.LM || {};
    LM.userscripts = LM.userscripts || {};

    var LETTERS = ['A', 'B', 'C', 'D', 'E'];

    /** @param {string} k @param {LmShopI18nVars} [v] */
    function _lmsnT(k: string, v?: LmShopI18nVars) {
        return window.lmT ? window.lmT(k, v) : String(k);
    }

    /* the text escaped by the one escaper, LM.utils.escapeHtml (utils/html-escape.js), looked up when
     * used: this file can run before it (an old page or saved copy), then the owner's output from the fallback */
    /** @param {string} k @param {LmShopI18nVars} [v] */
    function _lmsnE(k: string, v?: LmShopI18nVars) {
        var e = LM.utils && LM.utils.escapeHtml, s = _lmsnT(k, v);
        return e ? e(s) : s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); /* owner: utils/html-escape.js */
    }

    /** @param {number} n */
    function _lmUsDefaultName(n: number) {
        return _lmsnT('lmx.sn.scriptN', [n]);
    }

    window._lmUsRan = window._lmUsRan || {};
    window._lmUsAsk = window._lmUsAsk || {};

    /** @param {string} k @returns {string | null} */
    function _usLsGet(k: string): string | null {
        try { return (window.lmStore || window.localStorage).getItem(k); } catch (e) { return null; }
    }
    /** @param {string} k @param {string} v @returns {boolean} */
    function _usLsSet(k: string, v: string): boolean {
        try { (window.lmStore || window.localStorage).setItem(k, v); return true; } catch (e) { return false; }
    }

    /* #253 A6-04: the one owner of a slot's download. A domain keeps, per slot, the request generation and the
     * transfer's controller; `text` is the one transfer (no cache, no credentials, 15 s, refused redirect, an
     * empty body refused only when the consumer asks). Two domains: this file's (the code box's address) and the
     * plugin window's (plugins.js, `linked()`), whose cancel also cancels this one, as before. The consumers keep
     * their own outcome handling (status, toast, console). */
    class LmSlotFetch implements LmSlotFetchApi {
        private readonly gens: Record<number, number> = {};
        private readonly ctls: Record<number, AbortController | null> = {};
        private readonly also: LmSlotFetchApi | null;
        constructor(also: LmSlotFetchApi | null) { this.also = also; }
        gen(n: number): number { return this.gens[n] || 0; }
        cancel(n: number): void {
            this.gens[n] = this.gen(n) + 1;
            var ac = this.ctls[n];
            this.ctls[n] = null;
            if (ac) { try { ac.abort(); } catch (e) { } }
            if (this.also) this.also.cancel(n);
        }
        open(n: number): AbortController | null {
            var ac = typeof AbortController === 'function' ? new AbortController() : null;
            this.ctls[n] = ac;
            return ac;
        }
        close(n: number, ac: AbortController | null): void { if (this.ctls[n] === ac) this.ctls[n] = null; }
        text(url: string, ac: AbortController | null, opts: LmSlotFetchOpts): Promise<string> {
            return new Promise<string>(function (resolve, reject) {
                var done = false;
                /* a timeout ends the transfer too: its own controller only, never a newer request's */
                var timer = setTimeout(function () {
                    if (done) return;
                    done = true;
                    if (ac) { try { ac.abort(); } catch (eAb) { } }
                    reject(new Error('timeout'));
                }, 15000);
                var ok = function (t: unknown) {
                    if (done) return;
                    done = true;
                    clearTimeout(timer);
                    var body = typeof t === 'string' ? t : String(t || '');
                    if (opts.emptyFails && !body.trim()) { reject(new Error('empty')); return; }
                    resolve(body);
                };
                var bad = function (e: unknown) { if (done) return; done = true; clearTimeout(timer); reject(e || new Error('failed')); };
                try {
                    fetch(url, { cache: 'no-store', credentials: 'omit', signal: ac ? ac.signal : null }).then(function (r) {
                        if (!r.ok) throw new Error('HTTP ' + r.status);
                        /* a redirect to another host or down to http is refused (#133 A7) */
                        if (!opts.redirectOk(url, r.url, r.redirected)) throw new Error('redirected');
                        return r.text();
                    }).then(ok, bad);
                } catch (e) { bad(e); }
            });
        }
        linked(): LmSlotFetchApi { return new LmSlotFetch(this); }
    }
    var _usFetch: LmSlotFetchApi = window._lmUsFetch = window._lmUsFetch || new LmSlotFetch(null);
    /** @type {Record<number, number>} */
    var _usDraftRev: Record<number, number> = window._lmUsDraftRev = window._lmUsDraftRev || {};
    /** @type {Record<number, string>} */
    var _usDraftLast: Record<number, string> = {};

    /** @param {number} slot */
    function _lmUsSyncDraftRev(slot: number): number {
        var ta = /** @type {HTMLTextAreaElement | null} */ ((document.getElementById('Userscripttexture' + slot)) as HTMLTextAreaElement | null);
        if (ta && typeof ta.value === 'string') {
            var val = ta.value;
            if (!Object.prototype.hasOwnProperty.call(_usDraftLast, slot)) {
                _usDraftLast[slot] = val;
            } else if (_usDraftLast[slot] !== val) {
                _usDraftLast[slot] = val;
                _usDraftRev[slot] = (_usDraftRev[slot] || 0) + 1;
            }
        }
        return _usDraftRev[slot] || 0;
    }
    /** @param {number} slot @param {string} code */
    function _lmUsAcceptFetchedDraft(slot: number, code: string) {
        _usDraftLast[slot] = code;
    }
    window._lmUsSyncDraftRev = _lmUsSyncDraftRev;
    window._lmUsAcceptFetchedDraft = _lmUsAcceptFetchedDraft;

    /** @param {number} n */
    function _lmUsCancelFetch(n: number) {
        _usFetch.cancel(n);
    }
    window._lmUsCancelFetch = _lmUsCancelFetch;

    /** @param {number} n */
    function _lmUserscriptEnabled(n: number) {
        try {
            if (_usLsGet('UserscriptEnabledInit') !== '1') {
                for (var i = 1; i <= 5; i++) {
                    var u = _usLsGet('Userscript' + i);
                    var c = _usLsGet('Userscripttexture' + i);
                    if (_usLsGet('UserscriptEnabled' + i) === null &&
                        ((u && u !== 'null') || (c && c !== 'null'))) {
                        _usLsSet('UserscriptEnabled' + i, '1');
                    }
                }
                _usLsSet('UserscriptEnabledInit', '1');
            }
            return _usLsGet('UserscriptEnabled' + n) === '1';
        } catch (e) {
            return false;
        }
    }

    /** @param {number} n @param {boolean} on */
    function _lmUserscriptSetEnabled(n: number, on: boolean) {
        _usLsSet('UserscriptEnabled' + n, on ? '1' : '0');
    }

    /** @param {number} n @param {{ isTrigger?: boolean, _lmWaited?: boolean, _lmFetchGen?: number } | undefined} e the click (a jQuery event) or the wait marker
     * @param {() => void} run */
    function _lmUsGateRun(n: number, e: { isTrigger?: boolean, _lmWaited?: boolean, _lmFetchGen?: number } | undefined, run: () => void) {
        n = Number(n);
        if (!Number.isInteger(n) || n < 1 || n > 5) return;
        var trig = !!(e && e.isTrigger);
        if (typeof window._lmUsGate === 'function') {
            var ask = !trig || !!window._lmUsAsk[n];
            var fromUrl = !!window._lmUsAsk[n];
            window._lmUsAsk[n] = false;
            var ok = false;
            try {
                ok = window._lmUsGate(n, $('#Userscripttexture' + n).val(), ask);
            } catch (err) {
                /* fail closed: a broken check must not let the script run */
                ok = false;
                if (window.console) console.warn('[Legend Mod] user script ' + n + ' not run: the check failed', err);
            }
            if (ok) {
                run();
            } else if (fromUrl) {
                _lmUserscriptSetEnabled(n, false);
            }
            return;
        }
        /* Fail closed across ALL paths (automatic & manual) when the security gate never loaded (#133 A2). */
        if (e && e._lmWaited) {
            if (window.console) console.warn('[Legend Mod] user script ' + n + ' not run: the script check did not load');
            return;
        }
        var waitGen = _usFetch.gen(n);
        _lmUsWaitChecks(n, function () { return typeof window._lmUsGate === 'function'; }, function () {
            if (_usFetch.gen(n) !== waitGen) return;
            _lmUsGateRun(n, { isTrigger: trig, _lmWaited: true }, run);
        }, function () { return _usFetch.gen(n) === waitGen; });
    }

    /* plugins.js (the script check _lmUsGate, and LMPlugins with the address check safeUrl) loads
     * on its own, after this file at the page start: what needs it waits for it, at most 8 s */
    /** @param {number} n the slot @param {() => boolean} ready @param {() => void} then @param {() => boolean} [stillValid] */
    function _lmUsWaitChecks(n: number, ready: () => boolean, then: () => void, stillValid?: () => boolean) {
        var t0 = Date.now();
        (function wait() {
            if (stillValid && !stillValid()) return;
            if (ready()) {
                then();
                return;
            }
            if (Date.now() - t0 > 8000) {
                /* fail closed: never run a script without its check (plugins.js) */
                if (window.console) console.warn('[Legend Mod] user script ' + n + ' not started: the script check did not load');
                if (window.toastr && typeof toastr.warning === 'function') toastr.warning(_lmsnE('lmx.sn.gateMissing', [n]));
                return;
            }
            setTimeout(wait, 200);
        })();
    }

    /* the address check of plugins.js (null before it is loaded) */
    function _lmUsSafeUrl() {
        var pu = window.LMPlugins && window.LMPlugins._pure;
        return pu && typeof pu.safeUrl === 'function' ? pu.safeUrl : null;
    }

    function datatooltipfix() {
        if (window.$ && $.fn && typeof $.fn['tooltip'] === 'function') {
            $('[data-toggle="tooltip"]').tooltip();
        }
    }

    /* the window first, then only the menu panels that were shown when it opened (team-panels.js
     * lmMenuPanelsRestore): it showed all four, also a skins panel turned off in the settings */
    function closeuserscripts() {
        $('#userscripts').hide();
        if (typeof lmMenuPanelsRestore === 'function') lmMenuPanelsRestore();
        else $('#main-menu, #skins-panel, #quick-menu, #exp-bar').show();
    }

    /* #233: the Hotkeys window's "Close window" key (Escape by default) closes User Scripts as it closes Mod
     * Info, when it is the window in front (winstack.js escFor: a window over it, Mod Info included, closes
     * first) and no other window took the press. Not while typing in a slot's editor or another field: Esc
     * there keeps its meaning (it closed nothing before). Escape without the window stack. */
    /* DLM-R04: no Ctrl, Alt or Meta with the Escape default; a bound combination (ALT+X) closes it. The shared
     * window controller (LM.ui.windowControl, modal-chrome.js) on the close route for the page's life: made now, or
     * at the first key press when this file loads before modal-chrome.js (the route's listener comes after that
     * one, so the press is routed) */
    var usCtl: LmWindowControlApi | null = null;
    function _lmUsCloseKey(): void {
        var usLm = window.LM && window.LM.ui;
        if (!usCtl && usLm && usLm.windowControl) {
            usCtl = usLm.windowControl({
                root: function () { return document.getElementById('userscripts'); },
                shown: function () { var u = document.getElementById('userscripts'); return !!u && u.style.display !== 'none' && u.getClientRects().length > 0; },
                close: function () { closeuserscripts(); },
                plainEsc: true,
                fieldsKeepEsc: true
            });
            usCtl.listen();
        }
        if (usCtl && typeof window.removeEventListener === 'function') window.removeEventListener('keydown', _lmUsCloseKey, true);
    }
    _lmUsCloseKey();
    if (!usCtl && typeof window.addEventListener === 'function') window.addEventListener('keydown', _lmUsCloseKey, true);

    function userscriptpages() {
        var selected = Number($('#Userscriptpages3').val()) || 1;
        for (var i = 1; i <= 5; i++) {
            var letter = LETTERS[i - 1];
            var show = i === selected;
            $('#Userscript' + letter).toggle(show);
            $('#Userscripttext' + letter).toggle(show);
            $('#Userscripttexture' + i).toggle(show);
            $('#userscriptBtn' + i).toggle(show);
        }
    }

    function erasescripter() {
        var slot = Number($('#Userscriptpages3').val()) || 1;
        if (!Number.isInteger(slot) || slot < 1 || slot > 5) return;
        var letter = LETTERS[slot - 1];
        _lmUsCancelFetch(slot);
        /* Invoke active plugin disable cleanup synchronously BEFORE erasing _lmUsRan (#133 A5). */
        if (typeof window._lmUsOnSlotErase === 'function') {
            try { window._lmUsOnSlotErase(slot); } catch (e) { }
        }
        $('#Userscripttexture' + slot).val('');
        _usLsSet('Userscripttexture' + slot, '');
        _lmUsSyncDraftRev(slot);
        $('#Userscriptpages3>option:nth-child(' + slot + ')').text(_lmUsDefaultName(slot));
        $('#Userscripttext' + letter).val('');
        _usLsSet('Userscripttext1' + slot, '');
        $('#Userscript' + letter).val('');
        _usLsSet('Userscript' + slot, '');
        window.lmWinSet('Userscript' + slot, '');
        if (window._lmUsRan) delete window._lmUsRan[slot];
        if (window._lmUsAsk) delete window._lmUsAsk[slot];
        _lmUserscriptSetEnabled(slot, false);
        if (window.LMPlugins && typeof window.LMPlugins._refresh === 'function') window.LMPlugins._refresh();
    }

    /** @param {number} slot */
    function _makeSlotNameHandler(slot: number) {
        var letter = LETTERS[slot - 1];
        return function () {
            var name = String($('#Userscripttext' + letter).val() || '');
            _usLsSet('Userscripttext1' + slot, name);
            /* a cleared name gives the slot its default name back (it kept the old one) */
            $('#Userscriptpages3>option:nth-child(' + slot + ')').text(name !== '' ? name : _lmUsDefaultName(slot));
        };
    }

    for (var s = 1; s <= 5; s++) {
        window.lmWinSet('Userscripttext1' + s, _makeSlotNameHandler(s));
    }

    /** @param {number} slot */
    function _bindSlotEvents(slot: number) {
        var letter = LETTERS[slot - 1];
        var urlKey = 'Userscript' + slot;
        var texKey = 'Userscripttexture' + slot;
        var nameKey = 'Userscripttext1' + slot;

        /** @param {{ isTrigger?: boolean, _lmWaited?: boolean }} e */
        function onUrl(e: { isTrigger?: boolean, _lmWaited?: boolean }) {
            /* only the address plugins.js runs is fetched (its safeUrl: http(s) only, so no //host,
             * \\host or https:\\host reaching a third party, and no space, quote, user:password@ or
             * overlong address, refused there only after the fetch); before plugins.js is loaded
             * (the page start) the address waits for that check */
            var safeUrl = _lmUsSafeUrl();
            if (!safeUrl) {
                var waitUrlGen = _usFetch.gen(slot);
                _lmUsWaitChecks(slot, function () { return !!_lmUsSafeUrl(); }, function () {
                    if (_usFetch.gen(slot) === waitUrlGen) onUrl(e);
                }, function () { return _usFetch.gen(slot) === waitUrlGen; });
                return false;
            }
            var newUrl = String($('#Userscript' + letter).val() || '').trim();
            var prevUrl = String(window.lmWinGet(urlKey) || '');
            var canonical = safeUrl(newUrl);
            var fetchable = !!canonical;
            if (!e.isTrigger && newUrl !== '' && newUrl !== prevUrl) {
                _lmUserscriptSetEnabled(slot, fetchable);
                window._lmUsAsk[slot] = fetchable;
            }
            if (newUrl === '' && prevUrl) {
                _lmUsCancelFetch(slot);
                window.lmWinSet(urlKey, '');
                _usLsSet(urlKey, '');
            } else if (newUrl !== '' && (newUrl !== prevUrl || (e.isTrigger && fetchable))) {
                _lmUsCancelFetch(slot);
                window.lmWinSet(urlKey, newUrl);
                _usLsSet(urlKey, newUrl);
                if (fetchable) {
                    var fetchGen = _usFetch.gen(slot);
                    /* the code box revision + value when the download started: an edit (including ABA A->B->A)
                     * since is newer than the download, which then replaces nothing and runs nothing (#146 RA-20-05) */
                    var draftRevAtStart = _lmUsSyncDraftRev(slot);
                    var draftAtStart = String($('#Userscripttexture' + slot).val() || '');
                    var ac = _usFetch.open(slot);
                    if (typeof window._lmUsSetFetchState === 'function') window._lmUsSetFetchState(slot, 'loading');
                    _usFetch.text(canonical, ac, {
                        /* the address check of plugins.js (loaded: the address passed its safeUrl above) */
                        redirectOk: function (u: string, finalUrl: string, redirected: boolean) {
                            var pu = window.LMPlugins && window.LMPlugins._pure;
                            return !!pu && typeof pu.redirectOk === 'function' && pu.redirectOk(u, finalUrl, redirected);
                        }
                    }).then(function (code) {
                        _usFetch.close(slot, ac);
                        if (_usFetch.gen(slot) !== fetchGen) return;
                        if (String($('#Userscript' + letter).val() || '').trim() !== newUrl) return;
                        if (_lmUsSyncDraftRev(slot) !== draftRevAtStart || String($('#Userscripttexture' + slot).val() || '') !== draftAtStart) {
                            if (typeof window._lmUsSetFetchState === 'function') window._lmUsSetFetchState(slot, '');
                            return;
                        }
                        if (!code || !code.trim()) {
                            if (typeof window._lmUsSetFetchState === 'function') window._lmUsSetFetchState(slot, 'error');
                            if (window.console) console.warn('[Legend Mod] user script ' + slot + ' fetch returned empty body');
                            return;
                        }
                        $('#Userscripttexture' + slot).val(code);
                        _lmUsAcceptFetchedDraft(slot, code);
                        _usLsSet(texKey, code);
                        window.lmWinSet(texKey, code);
                        $('#userscriptBtn' + slot).trigger($.Event('click', { _lmFetchGen: fetchGen }));
                    }, function (err: Error | null | undefined) {
                        _usFetch.close(slot, ac);
                        if (_usFetch.gen(slot) !== fetchGen) return;
                        if (typeof window._lmUsSetFetchState === 'function') window._lmUsSetFetchState(slot, 'error');
                        /* an abort and the 15 s timeout say nothing in the console (as before) */
                        if (window.console && !(err && (err.name === 'AbortError' || err.message === 'timeout'))) console.warn('[Legend Mod] user script ' + slot + ' fetch failed:', err);
                    });
                }
            }
            return false;
        }
        $('#Userscript' + letter).blur(onUrl);

        var taEl = document.getElementById('Userscripttexture' + slot);
        if (taEl && typeof taEl.addEventListener === 'function') {
            taEl.addEventListener('input', function () {
                _lmUsSyncDraftRev(slot);
            });
        }
        $('#Userscripttexture' + slot).blur(function () {
            /* Draft edit saves without invalidating running-instance ownership or disabling (#133 J11). */
            var code = String($('#Userscripttexture' + slot).val() || '');
            window.lmWinSet(texKey, code);
            _usLsSet(texKey, code);
            _lmUsSyncDraftRev(slot);
            if (window.LMPlugins && typeof window.LMPlugins._refresh === 'function') window.LMPlugins._refresh();
        });

        $('#userscriptBtn' + slot).click(/** @param {{ isTrigger?: boolean, _lmWaited?: boolean, _lmFetchGen?: number }} e */ function (e: { isTrigger?: boolean, _lmWaited?: boolean, _lmFetchGen?: number }) {
            if (!e || !e.isTrigger) {
                /* Manual click supersedes any pending URL fetch */
                _lmUsCancelFetch(slot);
            }
            _lmUsGateRun(slot, e, function () {
                if (e && e._lmFetchGen != null && _usFetch.gen(slot) !== e._lmFetchGen) return;
                var code = String($('#Userscripttexture' + slot).val() || '');
                if (!code.trim()) return;
                window._lmUsRan[slot] = code;
                if (e && !e.isTrigger) {
                    _usLsSet(texKey, code);
                    _lmUserscriptSetEnabled(slot, true);
                }
                var execGen = (window._lmUsExecGen = (window._lmUsExecGen || 0) + 1);
                var scriptEl = document.createElement('script');
                scriptEl.type = 'text/javascript';
                scriptEl.setAttribute('data-lm-slot', String(slot));
                scriptEl.setAttribute('data-lm-gen', String(execGen));
                scriptEl.text = code;
                var curPageUrl = typeof location !== 'undefined' && location.href ? String(location.href).split('#')[0] : '';
                window._lmUsExecSlot = { slot: slot, gen: execGen };
                _usLastExec = { slot: slot, gen: execGen, at: Date.now(), pageUrl: curPageUrl };
                _usSyncCspGen = 0;
                var ranOk = false, execErr = false;
                var onExecErr = function (ev: ErrorEvent) {
                    if (!window._lmUsExecSlot || window._lmUsExecSlot.gen !== execGen) return;
                    /* Ignore unrelated external <script src="..."> errors during inline insertion (#133 S4/T5). */
                    var fn = ev && ev.filename ? String(ev.filename).split('#')[0] : '';
                    if (fn && curPageUrl && fn !== curPageUrl) return;
                    execErr = true;
                };
                if (typeof window.addEventListener === 'function') window.addEventListener('error', onExecErr, true);
                try {
                    var headEl = $('head');
                    if (document.head && typeof document.head.appendChild === 'function') {
                        document.head.appendChild(scriptEl);
                        /* Self-removing scripts (e.g. currentScript.remove()) execute inside appendChild and detach themselves cleanly (#133 R11 follow-up). */
                        ranOk = !execErr && _usSyncCspGen !== execGen;
                    } else if (headEl && headEl.length) {
                        headEl.append(scriptEl);
                        ranOk = !execErr && _usSyncCspGen !== execGen;
                    }
                } catch (_appendErr) {
                    ranOk = false;
                } finally {
                    if (typeof window.removeEventListener === 'function') window.removeEventListener('error', onExecErr, true);
                    if (!ranOk) {
                        if (_usLastExec && _usLastExec.gen === execGen) _usLastExec = null;
                        if (window._lmUsRan) delete window._lmUsRan[slot];
                    }
                    if (window._lmUsExecSlot && window._lmUsExecSlot.gen === execGen) window._lmUsExecSlot = null;
                    if (typeof window._lmUsOnSlotResult === 'function') {
                        try { window._lmUsOnSlotResult(slot, ranOk, execGen); } catch (eRes) { }
                    }
                }
            });
        });

        /* the stored values: null (not stored) makes the box empty */
        var storedName = _usLsGet(nameKey);
        /** @type {HTMLInputElement} */ ((document.getElementById('Userscripttext' + letter)) as HTMLInputElement).value = storedName != null ? storedName : '';
        /* the slot list shows the stored name too (its option took it only when the box lost focus) */
        var nameHandler = storedName ? window.lmWinGet(nameKey) : null;
        if (typeof nameHandler === 'function') nameHandler.call(window);
        $('#Userscript' + letter).val(_usLsGet(urlKey) || '');
        if (!_lmUserscriptEnabled(slot) || window._lmUsRan[slot]) {
            window.lmWinSet(urlKey, $('#Userscript' + letter).val());
            var storedCodeOff = _usLsGet(texKey);
            /** @type {HTMLTextAreaElement} */ ((document.getElementById('Userscripttexture' + slot)) as HTMLTextAreaElement).value = storedCodeOff != null ? storedCodeOff : '';
            _lmUsSyncDraftRev(slot);
        } else if ($('#Userscript' + letter).val() !== '') {
            _lmUsSyncDraftRev(slot);
            $('#Userscript' + letter).blur();
        } else {
            var storedCodeOn = _usLsGet(texKey);
            /** @type {HTMLTextAreaElement} */ ((document.getElementById('Userscripttexture' + slot)) as HTMLTextAreaElement).value = storedCodeOn != null ? storedCodeOn : '';
            _lmUsSyncDraftRev(slot);
            $('#userscriptBtn' + slot).click();
        }
    }

    var _usLastExec: { slot: number; gen: number; at: number; pageUrl: string } | null = null;
    var _usSyncCspGen = 0;
    var _usCspBound = false;
    function _bindUserscriptCspMonitor() {
        if (_usCspBound || !document || typeof document.addEventListener !== 'function') return;
        _usCspBound = true;
        document.addEventListener('securitypolicyviolation', function (ev: SecurityPolicyViolationEvent) {
            var target = (window._lmUsExecSlot && _usLastExec && window._lmUsExecSlot.gen === _usLastExec.gen)
                ? _usLastExec
                : (_usLastExec && (Date.now() - _usLastExec.at) <= 250 ? _usLastExec : null);
            if (!target) return;
            var dir = String((ev && (ev.effectiveDirective || ev.violatedDirective)) || '');
            if (dir && dir.indexOf('script-src') === -1) return;
            var blocked = String((ev && ev.blockedURI) || '');
            if (blocked && blocked !== 'inline' && blocked !== "'inline'" && blocked !== target.pageUrl) return;
            var sf = ev && ev.sourceFile ? String(ev.sourceFile).split('#')[0] : '';
            if (sf && target.pageUrl && sf !== target.pageUrl) return;
            if (window._lmUsExecSlot && window._lmUsExecSlot.gen === target.gen) {
                _usSyncCspGen = target.gen;
                return;
            }
            /* Late asynchronous CSP delivery after inline appendChild: transition slot to error (#133 T5). */
            var failSlot = target.slot, failGen = target.gen;
            _usLastExec = null;
            if (window._lmUsRan) delete window._lmUsRan[failSlot];
            if (typeof window._lmUsOnSlotResult === 'function') {
                try { window._lmUsOnSlotResult(failSlot, false, failGen); } catch (_ce) { }
            }
        }, true);
    }

    function _setupUserscripts() {
        if (document.getElementById('userscripts') || !document.getElementById('menu-footer')) {
            return;
        }
        _bindUserscriptCspMonitor();

        var _legbgpic = String((typeof window.legbgpic !== 'undefined') ? window.legbgpic : ($('#menuBg').val() || ''))
            .replace(/["'()<>\\\s`]/g, '');
        var _legbgcolor = String((typeof window.legbgcolor !== 'undefined') ? window.legbgcolor : ($('#menuPanelColor').val() || ''))
            .replace(/[^#a-zA-Z0-9(),.%\s-]/g, '');

        var areas = '', buttons = '', options = '', names = '', urls = '';
        for (var n = 1; n <= 5; n++) {
            var shown = n === 1 ? 'block' : 'none';
            var vars = ' data-i18n-vars=\'{"0":"' + n + '"}\'';
            areas += '<textarea id="Userscripttexture' + n + '" class="form-control ps-container ps-theme-default" rows="14" cols="100" spellcheck="false" align="middle" style="display: ' + shown + ';"></textarea>';
            buttons += '<button id="userscriptBtn' + n + '" type="button" class="btn btn-block btn-info" data-toggle="button" aria-pressed="false" autocomplete="off" style="margin-top: 2px; display: ' + shown + ';"><i class="fa fa-code"></i><span data-i18n="pack.loadScriptFromTextarea">' + _lmsnE('pack.loadScriptFromTextarea') + '</span></button>';
            options += '<option value="' + n + '">' + _lmsnE('lmx.sn.scriptN', [n]) + '</option>';
            names += '<input id="Userscripttext' + LETTERS[n - 1] + '" class="form-control" placeholder="' + _lmsnE('lmx.sn.scriptNameN', [n]) + '" data-i18n-placeholder="lmx.sn.scriptNameN"' + vars + ' value="" style="margin-top: 2px; display: ' + shown + ';" onblur="Userscripttext1' + n + '();" >';
            urls += '<input id="Userscript' + LETTERS[n - 1] + '" class="form-control" placeholder="' + _lmsnE('lmx.sn.scriptUrlN', [n]) + '" data-i18n-placeholder="lmx.sn.scriptUrlN"' + vars + ' style="margin-top: 2px; display: ' + shown + ';" data-toggle="tooltip" data-placement="top" data-original-title="' + _lmsnE('lmx.sn.scriptUrlTip') + '" data-i18n-data-original-title="lmx.sn.scriptUrlTip" >';
        }

        $('#menu-footer').after(
            '<div id="userscripts" style="background-image: url(' + _legbgpic + '); background-color: ' + _legbgcolor + '; border: 1px solid black; height: 600px; width: 600px; max-width: calc(100vw - 16px); max-height: calc(100vh - 16px); overflow: auto;">' + // i18n-ok: CSS
            '<div id="Userscriptshud" style="display:block; margin-left: 10px; margin-right: 10px;">' +
            '<div id="Userscriptshud2" align="middle"><h5 class="main-color" data-i18n="lmx.sn.title">' + _lmsnE('lmx.sn.title') + '</h5>' +
            '<p id="userscripter1" style="color:white; font-size:12px;" align="middle" data-i18n="pack.pasteYourScriptIn">' + _lmsnE('pack.pasteYourScriptIn') + '</p>' +
            areas + buttons +
            '<br>' +
            '<div class="input-box" style="color:white; font-size:12px; text-align: center; margin-top: 4px; padding: 4px 0 6px 0;"><span id="userscriptpages" class="title" data-i18n="lmx.sn.chooseScript">' + _lmsnE('lmx.sn.chooseScript') + '</span> ' +
            '<select id="Userscriptpages3" class="form-control" onchange="userscriptpages();" required="" data-original-title="" title="" style="display:inline; width: 40%" >' + options + '</select>' +
            '<button id="EraseScripter" align="left" onclick="erasescripter(); return false" class="btn btn-primary btn" data-original-title="" title="" style="display:inline; margin-top: -4px; margin-left: 60px; width: 30%; " data-i18n="pack.eraseScript">' + _lmsnE('pack.eraseScript') + '</button>' +
            names + urls +
            '</div>' +
            '</div>' +
            '</div>'
        );
        $('#Userscriptshud').after('<button id="Backtomenu" onclick="closeuserscripts(); return false" class="btn btn-danger" style="margin-left: 10px;" data-original-title="" title="" data-i18n="close">' + _lmsnE('close') + '</button>');

        if (window.LMi18n) {
            window.LMi18n.onChange(function () {
                for (var i = 1; i <= 5; i++) {
                    var named = $('#Userscripttext' + LETTERS[i - 1]).val();
                    if (!named) {
                        $('#Userscriptpages3>option:nth-child(' + i + ')').text(_lmUsDefaultName(i));
                    }
                }
            });
        }

        $('#userscripts').hide();

        try {
            for (var n2 = 1; n2 <= 5; n2++) {
                _bindSlotEvents(n2);
            }
            datatooltipfix();
        } catch (err) {
            var partial = document.getElementById('userscripts');
            if (partial && partial.parentNode) partial.parentNode.removeChild(partial);
            throw err;
        }
    }

    (function _initUserscripts() {
        var initialized = false;
        var observer: MutationObserver | null = null;
        function initializeOnce() {
            if (initialized || document.getElementById('userscripts')) return;
            if (!document.getElementById('menu-footer')) return;
            try {
                _setupUserscripts();
                initialized = true;
                if (observer) { observer.disconnect(); observer = null; }
            } catch (e) {
                initialized = false;
                if (window.console) console.error('[Legend Mod] user scripts setup failed:', e);
            }
        }
        function startObserve() {
            if (initialized) return;
            if (document.getElementById('menu-footer')) { initializeOnce(); return; }
            if (observer || !document.body || typeof MutationObserver === 'undefined') return;
            observer = new MutationObserver(function () {
                if (document.getElementById('menu-footer')) {
                    initializeOnce();
                }
            });
            observer.observe(document.body, { childList: true, subtree: true });
        }
        if (document.getElementById('menu-footer')) {
            initializeOnce();
            return;
        }
        if (document.body && typeof MutationObserver !== 'undefined') {
            startObserve();
            return;
        }
        document.addEventListener('DOMContentLoaded', function () {
            if (document.getElementById('menu-footer')) initializeOnce();
            else startObserve();
        }, { once: true });
    })();

    /* ---- Namespace exports ---- */
    LM.userscripts.setup              = _setupUserscripts;
    LM.userscripts.close              = closeuserscripts;
    LM.userscripts.selectSlot         = userscriptpages;
    LM.userscripts.eraseSlot          = erasescripter;
    LM.userscripts.isSlotEnabled      = _lmUserscriptEnabled;
    LM.userscripts.setSlotEnabled     = _lmUserscriptSetEnabled;
    LM.userscripts.gateRun            = _lmUsGateRun;
    LM.userscripts.fixTooltips        = datatooltipfix;

    /* ---- Backward-compat globals ---- */
    window._lmsnT                  = _lmsnT;
    window._lmsnE                  = _lmsnE;
    window._lmUsDefaultName        = _lmUsDefaultName;
    window._lmUsGateRun            = _lmUsGateRun;
    window._lmUserscriptEnabled    = _lmUserscriptEnabled;
    window._lmUserscriptSetEnabled = _lmUserscriptSetEnabled;
    window._setupUserscripts       = _setupUserscripts;
    window.closeuserscripts        = closeuserscripts;
    window.userscriptpages         = userscriptpages;
    window.erasescripter           = erasescripter;
    window.datatooltipfix          = datatooltipfix;
})();
