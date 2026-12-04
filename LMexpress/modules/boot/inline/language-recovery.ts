/* On agar.io this page is written with document.write and Chrome may refuse such scripts. The runtime and
 * the English texts (the fallback of every text, read while the mod starts) then come synchronously; the
 * chosen language comes asynchronously and is applied when it is there, like a language picked in the
 * menu (LMi18n.setLang: texts, old globals, the menus). Nothing happens when they are there.
 * Keep the synchronous fallback before the core boot scripts. No new URL,
 * network path, language-selection semantics or changes to required boot policy.
 * Page-specific failure handling is explicitly selected by the inline tag. */
(function (): void {
    interface RecoveryLanguage {
        loaded(code: string): boolean;
        lang(): string;
        setLang(code: string, opts: {save: boolean; force: boolean},
            callback: () => void): unknown;
    }
    interface RecoveryBoot {
        requiredFailed?: string;
        initState?: string;
        initError?: string;
    }
    interface RecoveryInit {
        _lmStub?: boolean;
        _lmStubFailed?: boolean;
    }
    interface RecoveryWindow {
        LMi18n?: RecoveryLanguage;
        LM?: {boot?: RecoveryBoot};
        init?: RecoveryInit;
        _lmBootRecover?: (path: string) => void;
        lmApplyLanguagePack?: () => void;
    }
    // This local structural view avoids the legacy Window any index signature
    // and does not redeclare the incomplete public-site LMi18n interface.
    const w: RecoveryWindow = window;
    const mode = document.currentScript?.getAttribute('data-lm-startup');
    if (mode !== 'current' && mode !== 'legacy') return;
    const current = mode === 'current';
    const en = document.querySelector<HTMLScriptElement>('script[src*="/languages/lm-en.js"]');
    const q = en ? (/\?v=[^&#]+/.exec(en.src) || [''])[0] : '';
    function failRequired(file: string): void {
        if (!current) return;
        var lm = w.LM = w.LM || {};
        var boot = lm.boot = lm.boot || {};
        if (!boot.requiredFailed) boot.requiredFailed = 'languages/' + file;
        if (!boot.initState || boot.initState === 'idle' || boot.initState === 'waiting' ||
            boot.initState === 'running') {
            boot.initState = 'failed';
            if (!boot.initError) boot.initError = 'Required script failed: ' + boot.requiredFailed;
        }
        if (w.init && w.init._lmStub) w.init._lmStubFailed = true;
    }
    function need(file: string, ok: () => boolean): boolean {
        try {
            var x = new XMLHttpRequest();
            x.open('GET', 'https://www.legendmod.ml/languages/' + file + q, false);
            x.send();
            if (x.status !== 200) return false;
            var s = document.createElement('script');
            s.text = x.responseText;
            (document.head || document.documentElement).appendChild(s);
            if (!current) return true;
            if (ok() && typeof w._lmBootRecover === 'function')
                w._lmBootRecover('/languages/' + file);
            return ok();
        } catch (_) { return false; }
    }
    if (!w.LMi18n) need('lm-i18n.js', function () { return !!w.LMi18n; });
    const L = w.LMi18n;
    if (!L) { failRequired('lm-i18n.js'); return; }
    if (!L.loaded('en')) need('lm-en.js', function () { return !!L.loaded('en'); });
    // Preserve current-page fail-closed boot behavior. Old LMexpress.html
    // did not have this additional English-pack readiness barrier.
    if (current && !L.loaded('en')) { failRequired('lm-en.js'); return; }
    var c = L.lang();
    /* the menus filled by id (languages/LanguagePackHandler.js) too, when it ran before the file came */
    if (c !== 'en' && !L.loaded(c)) L.setLang(c, { save: false, force: true }, function () {
        if (typeof w.lmApplyLanguagePack === 'function') {
            try { w.lmApplyLanguagePack(); } catch (_) {}
        }
    });
})();
