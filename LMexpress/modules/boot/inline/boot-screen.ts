/* Native owner of the synchronous game boot screen. Preserve startup barriers and timers. */
(function (): void {
    type ScriptState = 'pending' | 'load' | 'error' | 'execution-error';
    interface ScriptObservation {
        required: boolean;
        state: ScriptState;
        path: string;
        /* the state an acknowledged recovery (_lmBootRecover) replaced: kept for the diagnostics */
        originalFailure?: 'pending' | 'error';
    }
    /* the barrier's counts and the _lmBoot* hooks are page globals (LmBootStatus, runtime-globals.d.ts) */
    interface BootScreenRuntime {
        LM?: {boot?: {initState?: string; requiredFailed?: string}};
        init?: {_lmStubFailed?: boolean};
        lmT?: (key: string, vars?: unknown) => string;
    }
    const w = window as Window & BootScreenRuntime;
    // Keep the structural check compatible with existing VM fixtures
    // and classic script events; no reliance on a global DOM constructor.
    function scriptTag(value: unknown): value is HTMLScriptElement {
        if (!value || typeof value !== 'object') return false;
        return 'tagName' in value && value.tagName === 'SCRIPT' &&
            'src' in value && typeof value.src === 'string';
    }
    function bootRecord(value: unknown): Record<string, unknown> {
        return typeof value === 'object' && value !== null
            ? value as Record<string, unknown> : {};
    }
    /* added to <html> itself, next to <head>: the parser stays in <head> for the stylesheets */
    var boot = document.createElement('div');
    boot.id = 'lm-boot';
    boot.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483647;pointer-events:auto;background:#00243e;color:#fff;font:15px/1.5 Ubuntu,Arial,sans-serif;display:flex;align-items:center;justify-content:center;transition:opacity .4s;';
    boot.innerHTML = '<div style="width:min(360px,80vw);text-align:center;">' +
        '<div style="font-size:26px;font-weight:700;letter-spacing:1px;">Legend Mod</div>' +
        '<div id="lm-boot-text" style="margin:10px 0 12px;opacity:.85;"></div>' +
        '<div style="height:6px;border-radius:3px;background:rgba(255,255,255,.15);overflow:hidden;">' +
        '<div id="lm-boot-bar" style="height:100%;width:0%;border-radius:3px;background:#01d9cc;transition:width .25s;"></div></div>' +
        '<div id="lm-boot-file" style="margin-top:8px;font-size:12px;opacity:.6;min-height:18px;word-break:break-all;"></div></div>';
    document.documentElement.appendChild(boot);
    const barNode = boot.querySelector<HTMLElement>('#lm-boot-bar');
    const textNode = boot.querySelector<HTMLElement>('#lm-boot-text');
    const fileNode = boot.querySelector<HTMLElement>('#lm-boot-file');
    if (!barNode || !textNode || !fileNode) throw Error('Boot screen: missing generated controls');
    const bar: HTMLElement = barNode, text: HTMLElement = textNode, file: HTMLElement = fileNode;
    /* the language chosen in Legend Mod (localStorage languagemod: 1 English, 2 Greek ... 16 Italian,
     * as in the Choose Language list); never chosen: the browser's language, else English.
     * The Legend Express extension's loading screen (LMexpress/extension/content.js) has the same list. */
    var LANG_TEXT = _lmBootLoadingTexts;
    var langN = 0;
    try { langN = parseInt(localStorage.getItem('languagemod') || '', 10) || 0; } catch (e) { }
    if (!(langN >= 1 && langN <= LANG_TEXT.length)) {
        const numbers: Record<string, number> = { en: 1, el: 2, es: 3, bg: 4, fr: 5, ar: 6, zh: 7, ru: 8, de: 9, tr: 10, pl: 11, nl: 12, pt: 13, id: 14, 'in': 14, ja: 15, it: 16 };
        /* the first supported entry of the browser's list (navigator.languages in order, then
         * navigator.language), as LMi18n's browserLang in developers/i18n/runtime.ts */
        var navLangs: unknown[] = [];
        try { if (navigator.languages && navigator.languages.length) navLangs = Array.prototype.slice.call(navigator.languages); } catch (e) { }
        navLangs.push(navigator.language);
        langN = 0;
        for (var li = 0; li < navLangs.length && !langN; li++) {
            var two = String(navLangs[li] || '').slice(0, 2).toLowerCase();
            langN = Object.prototype.hasOwnProperty.call(numbers, two) ? numbers[two] || 0 : 0;
        }
        if (!langN) langN = 1;
    }
    text.textContent = LANG_TEXT[langN - 1];
    if (langN === 6) text.dir = 'rtl';
    w._lmBootLang = langN;
    /* the player's own menu colours, when saved */
    try {
        var th = bootRecord(JSON.parse(localStorage.getItem('ogarioThemeSettings') || '{}') as unknown);
        const panel = th.menuPanelColor, main = th.menuMainColor;
        if (typeof panel === 'string' && /^#[0-9a-f]{3,8}$/i.test(panel)) boot.style.background = panel;
        if (typeof main === 'string' && /^#[0-9a-f]{3,8}$/i.test(main)) bar.style.background = main;
    } catch (e) { }
    /* Actual discovered required scripts, not a previous visit's guessed total. */
    var scripts = new Map<HTMLScriptElement, ScriptObservation>(), gone = false, stuck = false, fatalStuck = false, parsed = false;
    var launchHref = location.href, retrying = false;
    var inertBody: HTMLElement | null = null;
    var now = function () { return window.performance && typeof window.performance.now === 'function' ? window.performance.now() : Date.now(); };
    var startedAt = now(), lastProgress = startedAt;
    var wait: number | null = null, maxTimer: number | null = null, recoveryWait: number | null = null;
    var activity: Animation | null = null;
    try { sessionStorage.removeItem('lmx-boot-resources'); } catch (e) { }
    var stopActivity = function () { if (activity) { activity.cancel(); activity = null; } };
    /* No total is known while the HTML parser is still discovering scripts. */
    if (bar.animate && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
        activity = bar.animate([{ transform: 'translateX(-100%)' }, { transform: 'translateX(400%)' }], { duration: 1200, iterations: Infinity });
    }
    var name = function (src: string): string { return String(src || '').split(/[?#]/)[0].split('/').pop() || ''; };
    var isRequiredBootScript = function (t: HTMLScriptElement): boolean {
        var src = String((t && t.src) || '');
        if (!src || t.async || (t.hasAttribute && t.hasAttribute('data-optional'))) return false;
        try {
            var u = new URL(src, location.href), p = u.pathname;
            if (!/^(www\.)?legendmod\.ml$|^jimboy3100\.github\.io$/i.test(u.hostname)) return false;
            if (p.indexOf('/LMexpress/') !== 0 && p.indexOf('/lib/jquery-') !== 0 && !/^\/languages\/lm-(?:i18n|en)\.js$/i.test(p)) return false;
            if (p.indexOf('/LMexpress/addons/') === 0 || p === '/LMexpress/lm_extended_ui.js') return false;
            if (/\/LMexpress\/engine\/(?:skinregistry|skinresolver|quadtree|wasm_quadtree|mergetimer)\.js$/i.test(p)) return false;
            if (/\/LMexpress\/modules\/(?:dyinglight\/dyinglight|ui\/(?:promo|effects))\.js$/i.test(p)) return false;
            return true;
        } catch (e) { return false; }
    };
    var bootState = function () { return w.LM && w.LM.boot; };
    var bootInitFailed = function () {
        var state = bootState();
        return !!((state && (state.initState === 'failed' || state.requiredFailed)) || (w.init && w.init._lmStubFailed));
    };
    var observe = function (t: HTMLScriptElement): void {
        if (!t || !t.src || scripts.has(t)) return;
        var path = name(t.src);
        try {
            var u = new URL(t.src, location.href);
            if (/^https?:$/.test(u.protocol)) path = /^(?:www\.)?legendmod\.ml$|^jimboy3100\.github\.io$|^delt\.io$|^connect\.facebook\.net$/i.test(u.hostname) ? u.hostname + u.pathname : u.hostname;
            else path = u.protocol;
        } catch (e) { path = 'unknown'; }
        scripts.set(t, { required: isRequiredBootScript(t), state: 'pending', path: path });
    };
    var snapshot = function (stage?: LmBootStage): LmBootStatus {
        var all = document.scripts || [], queued = 0;
        for (var i = 0; i < all.length; i++) {
            observe(all[i]);
            /* Only required ordered-runner placeholders hold back discovery; optional placeholders can defer cleanly. */
            if (!all[i].src && all[i].type === 'application/x-lmx-pending' && all[i].hasAttribute('data-lmx-script') && !all[i].hasAttribute('data-optional')) queued++;
        }
        var counts: LmBootStatus = { stage: stage || 'loading', parsed: parsed, required: 0, loaded: 0, failed: 0, executionFailed: 0, pending: 0, queued: queued, optionalFailed: 0, failures: [], executionFailures: [], waiting: [], optionalFailures: [], recovered: 0, recoveries: [], elapsedMs: Math.max(0, Math.round(now() - startedAt)), initState: 'idle', menuPresent: false, reason: '' };
        scripts.forEach(function (r) {
            if (r.originalFailure) { counts.recovered++; if (counts.recoveries.length < 20) counts.recoveries.push({ path: r.path, originalFailure: r.originalFailure }); }
            if (!r.required) {
                if (r.state === 'error' || r.state === 'execution-error') { counts.optionalFailed++; if (counts.optionalFailures.length < 20) counts.optionalFailures.push(r.path); }
                return;
            }
            counts.required++;
            if (r.state === 'load') counts.loaded++;
            else if (r.state === 'error') { counts.failed++; if (counts.failures.length < 20) counts.failures.push(r.path); }
            else if (r.state === 'execution-error') { counts.executionFailed++; if (counts.executionFailures.length < 20) counts.executionFailures.push(r.path); }
            else { counts.pending++; if (counts.waiting.length < 20) counts.waiting.push(r.path); }
        });
        if (!stage && !counts.pending && !counts.queued && parsed) counts.stage = 'initializing';
        var state = bootState();
        counts.initState = state && state.initState || 'idle';
        counts.menuPresent = !!document.getElementById('main-menu');
        counts.reason = counts.failed ? 'required-resource-failed' : counts.executionFailed ? 'required-script-execution-failed' : bootInitFailed() ? 'initialization-failed' : counts.pending || counts.queued ? 'required-resources-pending' : counts.initState !== 'ready' ? 'initialization-pending' : !counts.menuPresent ? 'menu-missing' : '';
        w._lmBootStatus = counts;
        return counts;
    };
    var ready = function (counts: LmBootStatus): boolean {
        var state = bootState();
        return !counts.failed && !counts.executionFailed && !counts.pending && !counts.queued && !bootInitFailed() && !!state && state.initState === 'ready' && counts.menuPresent;
    };
    var showProgress = function (counts: LmBootStatus): void {
        /* The denominator grows as dependencies are discovered. This is not a byte estimate. */
        if (!parsed || counts.queued) bar.style.width = '25%'; // indeterminate: never claim a percentage before discovery
        else {
            stopActivity();
            bar.style.width = (counts.required ? Math.min(95, 95 * counts.loaded / counts.required) : 0) + '%';
        }
        var ratio = counts.loaded + '/' + counts.required;
        if (counts.failed || counts.executionFailed) ratio += ' (!' + (counts.failed + counts.executionFailed) + ')';
        file.textContent = ratio + (counts.waiting.length ? ' · ' + name(counts.waiting[0]) + ' …' : '');
    };
    var escalateStallToFailed = function (cur: LmBootStatus): void {
        fatalStuck = true;
        cur = snapshot('failed');
        try { sessionStorage.setItem('lmx-boot-resources', JSON.stringify(cur)); } catch (e) { }
        clearTimersAndListeners();
        scripts.clear();
        renderStallUi(cur, false);
    };
    var onLoad = function (e: Event): void {
        var t = e.target;
        if (gone || !scriptTag(t) || !t.src || (e.type !== 'load' && e.type !== 'error')) return;
        observe(t);
        var r = scripts.get(t);
        if (!r || r.state !== 'pending') return;
        r.state = e.type;
        if (r.required) lastProgress = now();
        var cur = snapshot();
        if (stuck) {
            if (!fatalStuck) {
                if (cur.failed || cur.executionFailed || bootInitFailed()) escalateStallToFailed(cur);
                else if (ready(cur)) completeReady();
            }
            return;
        }
        showProgress(cur);
    };
    /* A script load event can still follow an uncaught evaluation exception. Attribute only an
     * exception from the currently executing script (or a matching not-yet-settled tag).
     * Do not turn unrelated callbacks, extension errors or opaque cross-origin errors into false failures. */
    var onExecutionError = function (e: ErrorEvent): void {
        if (gone || fatalStuck || !e.filename) return;
        var current = document.currentScript;
        var t: HTMLScriptElement | null = scriptTag(current) ? current : null;
        if (!t || !t.src || t.src !== e.filename) {
            t = null;
            var all = document.scripts || [];
            for (var i = 0; i < all.length; i++) {
                if (all[i].src !== e.filename) continue;
                observe(all[i]);
                if (scripts.get(all[i])?.state !== 'pending') continue;
                if (t) return; // ambiguous duplicate URL; do not guess attribution
                t = all[i];
            }
        }
        if (!t) return;
        observe(t);
        var r = scripts.get(t);
        if (!r || r.state !== 'pending') return;
        r.state = 'execution-error';
        if (r.required) lastProgress = now();
        var cur = snapshot();
        if (stuck) {
            if (!fatalStuck && (cur.failed || cur.executionFailed || bootInitFailed())) escalateStallToFailed(cur);
            return;
        }
        showProgress(cur);
    };
    window.addEventListener('error', onExecutionError);
    document.addEventListener('load', onLoad, true);
    document.addEventListener('error', onLoad, true);
    var onDcl = function () {
        parsed = true;
        lastProgress = now();
        var cur = snapshot();
        if (stuck) {
            if (!fatalStuck) {
                if (cur.failed || cur.executionFailed || bootInitFailed()) escalateStallToFailed(cur);
                else if (ready(cur)) completeReady();
            }
            return;
        }
        showProgress(cur);
    };
    var clearTimersAndListeners = function () {
        stopActivity();
        if (wait !== null) clearInterval(wait); wait = null;
        if (maxTimer !== null) clearTimeout(maxTimer); maxTimer = null;
        if (recoveryWait !== null) clearInterval(recoveryWait); recoveryWait = null;
        window.removeEventListener('error', onExecutionError);
        document.removeEventListener('load', onLoad, true);
        document.removeEventListener('error', onLoad, true);
        document.removeEventListener('DOMContentLoaded', onDcl);
    };
    var completeReady = function () {
        if (gone) return;
        gone = true;
        stuck = false;
        /* #121: the menu takes taps from here (user timing mark, once: gone) */
        try { performance.mark('lm:boot-screen-hidden'); } catch (eMark) { }
        var finalStatus = snapshot('ready');
        try { sessionStorage.setItem('lmx-boot-resources', JSON.stringify(finalStatus)); } catch (e) { }
        clearTimersAndListeners();
        scripts.clear();
        bar.style.width = '100%';
        boot.style.opacity = '0';
        boot.style.pointerEvents = 'none';
        if (inertBody) inertBody.inert = false;
        setTimeout(function () { if (boot.parentNode) boot.parentNode.removeChild(boot); }, 450);
    };
    var hide = function () {
        if (gone || fatalStuck) return;
        var counts = snapshot();
        if (!ready(counts)) return;
        completeReady();
    };
    w._lmBootHide = hide;
    w._lmBootRecover = function (srcPath: string): boolean {
        if (gone || fatalStuck || !srcPath) return false;
        snapshot();
        var changed = false;
        scripts.forEach(function (r, t) {
            var cleanS = String((t && t.src) || '').split(/[?#]/)[0];
            if (r.state !== 'load' && r.state !== 'execution-error' && (cleanS.slice(-srcPath.length) === srcPath || r.path.slice(-srcPath.length) === srcPath)) {
                r.originalFailure = r.state;
                r.state = 'load';
                changed = true;
            }
        });
        if (changed) {
            lastProgress = now();
            var next = snapshot();
            if (stuck && ready(next)) { completeReady(); return true; }
            showProgress(next);
        }
        return changed;
    };
    snapshot(); // publish the current page barrier before any loader can report readiness
    wait = setInterval(function () {
        if (gone || stuck) return;
        var counts = snapshot();
        if (ready(counts)) { hide(); return; }
        showProgress(counts);
        if (parsed && ((!counts.pending && (counts.failed || counts.executionFailed || bootInitFailed())) || now() - lastProgress >= 30000)) giveUp();
    }, 200);
    /* no menu, required files that did not load, or failed init(): keep the boot screen and show Reload */
    var renderStallUi = function (counts: LmBootStatus, includeButton: boolean) {
        var tr = typeof w.lmT === 'function' ? w.lmT : null;
        if (counts.failed > 0) {
            text.textContent = tr ? tr.call(window, 'boot.failed', counts.failed) : counts.failed + ' files did not load. Check your connection, then reload the page.'; // i18n-ok: lmT is not there when its own file did not load
        } else {
            text.textContent = tr ? tr.call(window, 'boot.stalled') : 'Startup did not finish. Reload the page or check browser extensions.'; // i18n-ok: lmT may not be there when startup stalls
        }
        var host = file && file.parentNode;
        if (!host || (boot.isConnected === false) || (boot.contains && !boot.contains(file))) return;
        if (counts.failures.length || counts.executionFailures.length) {
            var details = counts.failures.length ? [counts.failures.map(name).join(', ')] : [];
            if (counts.executionFailures.length) details.push('JS: ' + counts.executionFailures.map(name).join(', '));
            file.textContent = details.join('; ');
        }
        else if (bootInitFailed() && w.LM && w.LM.boot && w.LM.boot.requiredFailed) file.textContent = name(w.LM.boot.requiredFailed);
        else file.textContent = counts.waiting.length ? counts.waiting.slice(0, 5).map(name).join(', ') + ' …' : '';
        if (!includeButton) return;
        if (document.body && !document.body.inert && !document.body.contains(boot)) {
            inertBody = document.body;
            inertBody.inert = true;
        }
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = tr ? tr.call(window, 'boot.reload') : 'Reload'; // i18n-ok: as above
        btn.style.cssText = 'pointer-events:auto;cursor:pointer;margin-top:14px;padding:6px 22px;border:0;border-radius:4px;color:#fff;font:inherit;background:' + (bar.style.background || '#01d9cc') + ';';
        btn.onclick = function (e) {
            e.preventDefault();
            e.stopPropagation();
            if (retrying) return;
            retrying = true;
            btn.disabled = true;
            try { sessionStorage.setItem('lmx-boot-retry', '1'); } catch (err) { }
            if (location.href !== launchHref) location.replace(launchHref);
            else location.reload();
        };
        host.appendChild(btn);
        if (btn.focus) btn.focus();
    };
    var giveUp = function () {
        if (gone || stuck) return;
        var counts = snapshot();
        if (ready(counts)) { hide(); return; }
        stuck = true;
        fatalStuck = !!(counts.failed || counts.executionFailed || bootInitFailed());
        counts = snapshot(fatalStuck ? 'failed' : 'stalled');
        if (wait !== null) clearInterval(wait); wait = null;
        if (maxTimer !== null) clearTimeout(maxTimer); maxTimer = null;
        if (fatalStuck) {
            clearTimersAndListeners();
            scripts.clear();
        } else {
            stopActivity();
            recoveryWait = setInterval(function () {
                if (gone || fatalStuck) return;
                var cur = snapshot('stalled');
                if (cur.failed || cur.executionFailed || bootInitFailed()) { escalateStallToFailed(cur); return; }
                if (ready(cur)) completeReady();
            }, 500);
        }
        try { sessionStorage.setItem('lmx-boot-resources', JSON.stringify(counts)); } catch (e) { }
        renderStallUi(counts, true);
    };
    /* DOMContentLoaded closes parser discovery, but dynamic modules can still arrive. */
    document.addEventListener('DOMContentLoaded', onDcl);
    /* never stays for good: transition to explicit Reload UI rather than abandoning broken state */
    maxTimer = setTimeout(giveUp, 120000);
})();
