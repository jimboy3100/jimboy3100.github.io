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
     * used: this file can run before it (LMexpress.sniff2.js / legend.sniff2.js), then the owner's output from the fallback */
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

    /** @param {number} n */
    function _lmUserscriptEnabled(n: number) {
        try {
            if (localStorage.getItem('UserscriptEnabledInit') !== '1') {
                for (var i = 1; i <= 5; i++) {
                    var u = localStorage.getItem('Userscript' + i);
                    var c = localStorage.getItem('Userscripttexture' + i);
                    if (localStorage.getItem('UserscriptEnabled' + i) === null &&
                        ((u && u !== 'null') || (c && c !== 'null'))) {
                        localStorage.setItem('UserscriptEnabled' + i, '1');
                    }
                }
                localStorage.setItem('UserscriptEnabledInit', '1');
            }
            return localStorage.getItem('UserscriptEnabled' + n) === '1';
        } catch (e) {
            return false;
        }
    }

    /** @param {number} n @param {boolean} on */
    function _lmUserscriptSetEnabled(n: number, on: boolean) {
        try {
            localStorage.setItem('UserscriptEnabled' + n, on ? '1' : '0');
        } catch (e) {}
    }

    /** @param {number} n @param {{ isTrigger?: boolean, _lmWaited?: boolean } | undefined} e the click (a jQuery event) or the wait marker
     * @param {() => void} run */
    function _lmUsGateRun(n: number, e: { isTrigger?: boolean, _lmWaited?: boolean } | undefined, run: () => void) {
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
        if (!trig || (e && e._lmWaited)) {
            run();
            return;
        }
        _lmUsWaitChecks(n, function () { return typeof window._lmUsGate === 'function'; }, function () {
            _lmUsGateRun(n, { isTrigger: true, _lmWaited: true }, run);
        });
    }

    /* plugins.js (the script check _lmUsGate, and LMPlugins with the address check safeUrl) loads
     * on its own, after this file at the page start: what needs it waits for it, at most 8 s */
    /** @param {number} n the slot @param {() => boolean} ready @param {() => void} then */
    function _lmUsWaitChecks(n: number, ready: () => boolean, then: () => void) {
        var t0 = Date.now();
        (function wait() {
            if (ready()) {
                then();
                return;
            }
            if (Date.now() - t0 > 8000) {
                /* fail closed: the automatic start never runs a script without its check (plugins.js) */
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
        if (window.$ && $.fn && typeof $.fn.tooltip === 'function') {
            $('[data-toggle="tooltip"]').tooltip();
        }
    }

    function closeuserscripts() {
        $('#main-menu').show();
        $('#skins-panel').show();
        $('#quick-menu').show();
        $('#exp-bar').show();
        $('#userscripts').hide();
    }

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
        if (slot < 1 || slot > 5) return;
        var letter = LETTERS[slot - 1];
        $('#Userscripttexture' + slot).val('');
        localStorage.setItem('Userscripttexture' + slot, '');
        $('#Userscriptpages3>option:nth-child(' + slot + ')').text(_lmUsDefaultName(slot));
        $('#Userscripttext' + letter).val('');
        localStorage.setItem('Userscripttext1' + slot, '');
        $('#Userscript' + letter).val('');
        localStorage.setItem('Userscript' + slot, '');
        window.lmWinSet('Userscript' + slot, '');
        if (window._lmUsRan) delete window._lmUsRan[slot];
        _lmUserscriptSetEnabled(slot, false);
    }

    /** @param {number} slot */
    function _makeSlotNameHandler(slot: number) {
        var letter = LETTERS[slot - 1];
        return function () {
            var name = $('#Userscripttext' + letter).val();
            localStorage.setItem('Userscripttext1' + slot, name);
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
                _lmUsWaitChecks(slot, function () { return !!_lmUsSafeUrl(); }, function () { onUrl(e); });
                return false;
            }
            var newUrl = $('#Userscript' + letter).val();
            var prevUrl = window.lmWinGet(urlKey);
            var fetchable = !!safeUrl(String(newUrl || ''));
            if (!e.isTrigger && newUrl !== '' && newUrl !== prevUrl) {
                _lmUserscriptSetEnabled(slot, fetchable);
                window._lmUsAsk[slot] = fetchable;
            }
            if (newUrl === '' && prevUrl) {
                window.lmWinSet(urlKey, '');
                localStorage.setItem(urlKey, '');
            } else if (newUrl !== '' && newUrl !== prevUrl) {
                window.lmWinSet(urlKey, newUrl);
                localStorage.setItem(urlKey, newUrl);
                if (fetchable) $.get(newUrl, null, /** @param {string} code */ function (code: string) {
                    $('#Userscripttexture' + slot).val(code);
                    $('#userscriptBtn' + slot).click();
                }, 'text');
            }
            return false;
        }
        $('#Userscript' + letter).blur(onUrl);

        $('#Userscripttexture' + slot).blur(function () {
            var code = $('#Userscripttexture' + slot).val();
            if (code !== '') {
                if (code !== localStorage.getItem(texKey) && code !== window._lmUsRan[slot]) {
                    if (window._lmUsRan) delete window._lmUsRan[slot];
                    _lmUserscriptSetEnabled(slot, false);
                }
                window.lmWinSet(texKey, code);
                localStorage.setItem(texKey, code);
            } else if (!$('#Userscript' + letter).val() && localStorage.getItem(texKey)) {
                /* the pasted code of a slot without a URL cleared: saved, and the slot off (the old
                 * code ran again at the next start) */
                window.lmWinSet(texKey, '');
                localStorage.setItem(texKey, '');
                if (window._lmUsRan) delete window._lmUsRan[slot];
                _lmUserscriptSetEnabled(slot, false);
            }
        });

        $('#userscriptBtn' + slot).click(/** @param {{ isTrigger?: boolean, _lmWaited?: boolean }} e */ function (e: { isTrigger?: boolean, _lmWaited?: boolean }) {
            _lmUsGateRun(slot, e, function () {
                var code = $('#Userscripttexture' + slot).val();
                window._lmUsRan[slot] = code;
                if (e && !e.isTrigger) {
                    localStorage.setItem(texKey, code);
                    _lmUserscriptSetEnabled(slot, true);
                }
                var scriptEl = document.createElement('script');
                scriptEl.type = 'text/javascript';
                scriptEl.text = code;
                $('head').append(scriptEl);
            });
        });

        /* the stored values: null (not stored) makes the box empty */
        var storedName = localStorage.getItem(nameKey);
        /** @type {HTMLInputElement} */ ((document.getElementById('Userscripttext' + letter)) as HTMLInputElement).value = /** @type {string} */ ((storedName) as string);
        /* the slot list shows the stored name too (its option took it only when the box lost focus) */
        var nameHandler = storedName ? window.lmWinGet(nameKey) : null;
        if (typeof nameHandler === 'function') nameHandler.call(window);
        $('#Userscript' + letter).val(localStorage.getItem(urlKey));
        if (!_lmUserscriptEnabled(slot)) {
            window.lmWinSet(urlKey, $('#Userscript' + letter).val());
            /** @type {HTMLTextAreaElement} */ ((document.getElementById('Userscripttexture' + slot)) as HTMLTextAreaElement).value = /** @type {string} */ ((localStorage.getItem(texKey)) as string);
        } else if ($('#Userscript' + letter).val() !== '') {
            $('#Userscript' + letter).blur();
        } else {
            /** @type {HTMLTextAreaElement} */ ((document.getElementById('Userscripttexture' + slot)) as HTMLTextAreaElement).value = /** @type {string} */ ((localStorage.getItem(texKey)) as string);
            $('#userscriptBtn' + slot).click();
        }
    }

    function _setupUserscripts() {
        if (document.getElementById('userscripts') || !document.getElementById('menu-footer')) {
            return;
        }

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

        for (var n2 = 1; n2 <= 5; n2++) {
            _bindSlotEvents(n2);
        }

        datatooltipfix();
    }

    (function _initUserscripts() {
        var initialized = false;
        function initializeOnce() {
            if (initialized || document.getElementById('userscripts')) return;
            if (!document.getElementById('menu-footer')) return;
            initialized = true;
            _setupUserscripts();
        }
        if (document.getElementById('menu-footer')) {
            initializeOnce();
            return;
        }
        if (!document.body || typeof MutationObserver === 'undefined') {
            document.addEventListener('DOMContentLoaded', function () {
                if (document.getElementById('menu-footer')) initializeOnce();
            }, { once: true });
            return;
        }
        var observer = new MutationObserver(function () {
            if (document.getElementById('menu-footer')) {
                observer.disconnect();
                initializeOnce();
            }
        });
        observer.observe(document.body, { childList: true, subtree: true });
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
