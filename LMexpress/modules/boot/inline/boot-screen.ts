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
    boot.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:auto;background:#14171e;color:#fff;font:15px/1.5 system-ui,sans-serif;display:flex;align-items:center;justify-content:center;transition:opacity .4s;isolation:isolate;overflow:hidden;';
    // The paint is optional CSS decoration; only the real script observer owns startup readiness.
    boot.innerHTML = "<style>#lm-boot,#lm-boot *{box-sizing:border-box}\n#lm-boot .lm-boot-art{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}\n#lm-boot .lm-boot-panel{position:relative;text-align:center;width:min(520px,92vw);max-height:100%;overflow:auto;padding:16px 8px}\n#lm-boot .lm-boot-logo{display:block;width:100%;height:auto;margin:0 auto 26px;mix-blend-mode:screen;object-fit:contain}\n#lm-boot .lm-boot-label{font:500 12px/1.5 system-ui,sans-serif;letter-spacing:1.9px;color:#c1c7d2;margin:0 0 15px}\n#lm-boot .lm-boot-files{width:min(410px,100%);margin:0 auto}\n#lm-boot .lm-boot-track{height:5px;border-radius:4px;background:#ffffff20;overflow:hidden}\n#lm-boot .lm-boot-fill{height:100%;width:0;background:linear-gradient(90deg,#2386c0,#ff821b,#ffd24f);border-radius:4px;transition:width 80ms linear}\n#lm-boot .lm-boot-count{font:11px/1.5 system-ui,sans-serif;color:#c1c7d2;margin:10px 0 15px;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}\n#lm-boot .lm-boot-heading{display:flex;justify-content:space-between;font:10px/1.5 system-ui,sans-serif;letter-spacing:1px;color:#b1bac8;text-align:start;padding:8px 0 2px}\n#lm-boot .lm-boot-row{height:34px;display:flex;align-items:center;gap:9px;min-width:0;border-bottom:1px solid #ffffff0d;font:12px/1.5 ui-monospace,monospace;text-align:start;color:#c6cbd6}\n#lm-boot .lm-boot-mark{width:15px;flex:none;text-align:center}\n#lm-boot .lm-boot-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1}\n#lm-boot .lm-boot-state{font:10px/1.5 system-ui,sans-serif;flex:none}\n#lm-boot .lm-boot-row[data-state=\"pending\"]{color:#ffc149}\n#lm-boot .lm-boot-row[data-state=\"load\"],#lm-boot .lm-boot-row[data-state=\"recovered\"]{color:#61d0a6}\n#lm-boot .lm-boot-row[data-state=\"error\"],#lm-boot .lm-boot-row[data-state=\"execution-error\"]{color:#ff7373}\n#lm-boot .lm-boot-row[data-state=\"empty\"]{visibility:hidden}\n@media(max-height:500px){#lm-boot .lm-boot-logo{width:62%;margin-bottom:8px}#lm-boot .lm-boot-row{height:24px}#lm-boot .lm-boot-heading{padding-top:4px}#lm-boot .lm-boot-count{margin:5px 0}#lm-boot .lm-boot-panel{padding:10px 8px}}\n@media(prefers-reduced-motion:reduce){#lm-boot,#lm-boot .lm-boot-fill{transition:none!important}}</style><div id=\"lm-boot-art\" class=\"lm-boot-art\" aria-hidden=\"true\"></div><div class=\"lm-boot-panel\"><img class=\"lm-boot-logo\" src=\"https://www.legendmod.ml/LMexpress/assets/icons/public-webp/iconmod3.webp\" alt=\"Legend Mod\" width=\"649\" height=\"133\" loading=\"lazy\" decoding=\"async\" fetchpriority=\"low\"><div id=\"lm-boot-text\" class=\"lm-boot-label\" role=\"status\"></div><div class=\"lm-boot-files\"><div class=\"lm-boot-track\" dir=\"ltr\"><div id=\"lm-boot-bar\" class=\"lm-boot-fill\"></div></div><div id=\"lm-boot-file\" class=\"lm-boot-count\"></div><div class=\"lm-boot-heading\" id=\"lm-boot-pending-heading\"></div><div id=\"lm-boot-pending-0\" class=\"lm-boot-row\" data-state=\"empty\"><span id=\"lm-boot-pending-0-mark\" class=\"lm-boot-mark\"></span><span id=\"lm-boot-pending-0-name\" class=\"lm-boot-name\"></span><span id=\"lm-boot-pending-0-state\" class=\"lm-boot-state\"></span></div><div id=\"lm-boot-pending-1\" class=\"lm-boot-row\" data-state=\"empty\"><span id=\"lm-boot-pending-1-mark\" class=\"lm-boot-mark\"></span><span id=\"lm-boot-pending-1-name\" class=\"lm-boot-name\"></span><span id=\"lm-boot-pending-1-state\" class=\"lm-boot-state\"></span></div><div id=\"lm-boot-pending-2\" class=\"lm-boot-row\" data-state=\"empty\"><span id=\"lm-boot-pending-2-mark\" class=\"lm-boot-mark\"></span><span id=\"lm-boot-pending-2-name\" class=\"lm-boot-name\"></span><span id=\"lm-boot-pending-2-state\" class=\"lm-boot-state\"></span></div><div class=\"lm-boot-heading\" id=\"lm-boot-recent-heading\"></div><div id=\"lm-boot-recent-0\" class=\"lm-boot-row\" data-state=\"empty\"><span id=\"lm-boot-recent-0-mark\" class=\"lm-boot-mark\"></span><span id=\"lm-boot-recent-0-name\" class=\"lm-boot-name\"></span><span id=\"lm-boot-recent-0-state\" class=\"lm-boot-state\"></span></div><div id=\"lm-boot-recent-1\" class=\"lm-boot-row\" data-state=\"empty\"><span id=\"lm-boot-recent-1-mark\" class=\"lm-boot-mark\"></span><span id=\"lm-boot-recent-1-name\" class=\"lm-boot-name\"></span><span id=\"lm-boot-recent-1-state\" class=\"lm-boot-state\"></span></div><div id=\"lm-boot-recent-2\" class=\"lm-boot-row\" data-state=\"empty\"><span id=\"lm-boot-recent-2-mark\" class=\"lm-boot-mark\"></span><span id=\"lm-boot-recent-2-name\" class=\"lm-boot-name\"></span><span id=\"lm-boot-recent-2-state\" class=\"lm-boot-state\"></span></div></div></div>";
    document.documentElement.appendChild(boot);
    const barNode = boot.querySelector<HTMLElement>('#lm-boot-bar');
    const textNode = boot.querySelector<HTMLElement>('#lm-boot-text');
    const fileNode = boot.querySelector<HTMLElement>('#lm-boot-file');
    if (!barNode || !textNode || !fileNode) throw Error('Boot screen: missing generated controls');
    const bar: HTMLElement = barNode, text: HTMLElement = textNode, file: HTMLElement = fileNode;
    const paint = boot.querySelector<HTMLElement>('#lm-boot-art');
    const stopPaint = function (): void {
        if (paint) {
            paint.style.display = 'none';
            paint.replaceChildren();
        }
    };
    const pendingHeading = boot.querySelector<HTMLElement>('#lm-boot-pending-heading');
    const recentHeading = boot.querySelector<HTMLElement>('#lm-boot-recent-heading');
    type Row = { row: HTMLElement | null; mark: HTMLElement | null; name: HTMLElement | null; state: HTMLElement | null };
    const rows = (section: string): Row[] => [0, 1, 2].map(function (i) {
        const id = '#lm-boot-' + section + '-' + i;
        return { row: boot.querySelector<HTMLElement>(id), mark: boot.querySelector<HTMLElement>(id + '-mark'),
            name: boot.querySelector<HTMLElement>(id + '-name'), state: boot.querySelector<HTMLElement>(id + '-state') };
    });
    const pendingRows = rows('pending'), recentRows = rows('recent');
    const recent: ScriptObservation[] = [];
    // The existing event owner records completion order, including explicitly acknowledged recovery.
    const remember = function (r: ScriptObservation): void {
        if (!r.required) return;
        recent.unshift(r);
        if (recent.length > 3) recent.length = 3;
    };
    const setText = function (node: HTMLElement | null, value: string): void {
        if (node && node.textContent !== value) node.textContent = value;
    };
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
    var displayedProgress = 0;
    try { sessionStorage.removeItem('lmx-boot-resources'); } catch (e) { }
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
        // Never sweep, reset or fabricate progress. The ordered runner is appended after
        // all of its placeholders; otherwise wait for parser discovery to finish.
        const planVisible = parsed || !!document.getElementById('lmx-script-runner');
        const knownTotal = planVisible && !counts.queued;
        if (planVisible) {
            // Queued placeholders are unfinished boot work (some are inline steps).
            // Reserve one final unit for the real initialization/menu readiness barrier.
            const total = counts.required + counts.queued + 1;
            const candidate = Math.min(99, Math.floor(100 * counts.loaded / total));
            // Late dependencies can expand the workload; freeze the presentation until
            // actual completion catches up. Raw file counts below remain authoritative.
            displayedProgress = Math.max(displayedProgress, candidate);
        }
        const width = displayedProgress + '%';
        if (bar.style.width !== width) bar.style.width = width;
        const tr = typeof w.lmT === 'function' ? w.lmT : null;
        const translated = function (key: string, fallback: string): string {
            const value = tr ? tr.call(window, key) : '';
            return value && value !== key ? value : fallback;
        };
        // Early boot runs before the language runtime; fall back to the English pack text.
        const loadedLabel = translated('boot.resourceLoaded', 'Loaded'); // i18n-ok: early boot fallback
        const pendingLabel = translated('boot.resourcePending', 'Pending'); // i18n-ok: early boot fallback
        const errorLabel = translated('boot.resourceError', 'Failed'); // i18n-ok: early boot fallback
        const executionLabel = translated('boot.resourceExecutionError', 'JS error'); // i18n-ok: early boot fallback
        const recoveredLabel = translated('boot.resourceRecovered', 'Recovered'); // i18n-ok: early boot fallback
        const put = function (row: Row, path: string, state: string, mark: string, label: string): void {
            if (row.row && row.row.dataset.state !== state) row.row.dataset.state = state;
            setText(row.mark, mark);
            setText(row.name, path ? name(path) : '');
            if (row.name && row.name.title !== path) row.name.title = path;
            setText(row.state, label);
        };
        const active: Array<{ path: string; state: string; mark: string; label: string }> = [];
        for (const path of counts.executionFailures) {
            if (active.length === 3) break;
            active.push({ path, state: 'execution-error', mark: '!', label: executionLabel });
        }
        for (const path of counts.failures) {
            if (active.length === 3) break;
            active.push({ path, state: 'error', mark: '!', label: errorLabel });
        }
        for (const path of counts.waiting) {
            if (active.length === 3) break;
            active.push({ path, state: 'pending', mark: '\u25cc', label: pendingLabel });
        }
        const failures = counts.failed + counts.executionFailed;
        const activeLabel = failures ? translated('boot.resourcesAttention', 'Needs attention') : translated('boot.resourcesWaiting', 'Awaiting completion'); // i18n-ok: early boot fallback
        setText(pendingHeading, activeLabel + '  ' + (counts.pending + failures));
        setText(recentHeading, translated('boot.resourcesRecent', 'Recently loaded') + '  ' + counts.loaded); // i18n-ok: early boot fallback
        pendingRows.forEach(function (row, i) {
            const item = active[i];
            if (item) put(row, item.path, item.state, item.mark, item.label);
            else put(row, '', 'empty', '', '');
        });
        recentRows.forEach(function (row, i) {
            const item = recent[i];
            if (item) put(row, item.path, item.originalFailure ? 'recovered' : 'load', item.originalFailure ? '\u21bb' : '\u2713', item.originalFailure ? recoveredLabel : loadedLabel);
            else put(row, '', 'empty', '', '');
        });
        if (counts.stage === 'initializing') setText(text, translated('boot.initializingClient', 'Initializing Legend Mod')); // i18n-ok: early boot fallback
        else setText(text, LANG_TEXT[langN - 1]);
        var ratio = counts.loaded + '/' + (knownTotal ? counts.required : '\u2026');
        if (failures) ratio += ' (!' + failures + ')';
        ratio += '  \u00b7  ' + displayedProgress + '%';
        setText(file, ratio);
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
        if (r.state === 'load') remember(r);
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
        recent.length = 0;
        stopPaint();
        displayedProgress = 100;
        bar.style.transition = 'none';
        bar.style.width = '100%';
        setText(file, finalStatus.loaded + '/' + finalStatus.required + '  \u00b7  100%');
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
                remember(r);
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
    showProgress(snapshot()); // publish the current page barrier before any loader can report readiness
    wait = setInterval(function () {
        if (gone || stuck) return;
        var counts = snapshot();
        if (ready(counts)) { hide(); return; }
        showProgress(counts);
        if (parsed && ((!counts.pending && (counts.failed || counts.executionFailed || bootInitFailed())) || now() - lastProgress >= 30000)) giveUp();
    }, 200);
    /* no menu, required files that did not load, or failed init(): keep the boot screen and show Reload */
    var renderStallUi = function (counts: LmBootStatus, includeButton: boolean) {
        stopPaint();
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
    // Load non-render-blocking decoration only. No animation JS, timers or readiness dependencies.
    // On a slow connection the normal boot overlay is usable before the stylesheet arrives.
    if (paint && paint.isConnected && !gone && !stuck) {
        const sheet = document.createElement('link');
        sheet.rel = 'stylesheet';
        sheet.media = 'print';
        sheet.href = 'https://www.legendmod.ml/LMexpress/modules/boot/inline/boot-wall-paint.css?v=7cda2b77539b';
        sheet.setAttribute('fetchpriority', 'low');
        sheet.onload = function () {
            sheet.onload = null;
            sheet.onerror = null;
            if (gone || stuck || !paint.isConnected || sheet.parentNode !== paint) return;
            sheet.media = 'all';
            paint.insertAdjacentHTML('beforeend', [
                "<div class=\"lmwp-wall\" aria-hidden=\"true\"><div class=\"lmwp-art\">",
                "<div class=\"lmwp-cluster lmwp-g0\"><div class=\"lmwp-angled\"><div class=\"lmwp-incoming\"></div><div class=\"lmwp-body\"><i class=\"lmwp-pool lmwp-g1\"></i><i class=\"lmwp-wet lmwp-g2\"></i><i class=\"lmwp-wet lmwp-g3\"></i><i class=\"lmwp-glint lmwp-g4\"></i><i class=\"lmwp-glint lmwp-g5\"></i><i class=\"lmwp-glint lmwp-g6\"></i><i class=\"lmwp-glint lmwp-g7\"></i><i class=\"lmwp-glint lmwp-g8\"></i><i class=\"lmwp-glint lmwp-g9\"></i><i class=\"lmwp-glint lmwp-g10\"></i><i class=\"lmwp-glint lmwp-g11\"></i><i class=\"lmwp-glint lmwp-g12\"></i><i class=\"lmwp-glint lmwp-g13\"></i><i class=\"lmwp-glint lmwp-g14\"></i><i class=\"lmwp-glint lmwp-g15\"></i><i class=\"lmwp-glint lmwp-g16\"></i><i class=\"lmwp-glint lmwp-g17\"></i><i class=\"lmwp-glint lmwp-g18\"></i><i class=\"lmwp-glint lmwp-g19\"></i><i class=\"lmwp-glint lmwp-g20\"></i><i class=\"lmwp-glint lmwp-g21\"></i><i class=\"lmwp-glint lmwp-g22\"></i><i class=\"lmwp-glint lmwp-g23\"></i></div><div class=\"lmwp-spray\"><i class=\"lmwp-drop lmwp-g24\"></i><i class=\"lmwp-drop lmwp-g25\"></i><i class=\"lmwp-drop lmwp-g26\"></i><i class=\"lmwp-drop lmwp-g27\"></i><i class=\"lmwp-drop lmwp-g28\"></i><i class=\"lmwp-drop lmwp-g29\"></i><i class=\"lmwp-drop lmwp-g30\"></i><i class=\"lmwp-drop lmwp-g31\"></i><i class=\"lmwp-drop lmwp-g32\"></i><i class=\"lmwp-drop lmwp-g33\"></i><i class=\"lmwp-drop lmwp-g34\"></i><i class=\"lmwp-drop lmwp-g35\"></i><i class=\"lmwp-drop lmwp-g36\"></i><i class=\"lmwp-drop lmwp-g37\"></i><i class=\"lmwp-drop lmwp-g38\"></i><i class=\"lmwp-drop lmwp-g39\"></i><i class=\"lmwp-drop lmwp-g40\"></i><i class=\"lmwp-drop lmwp-g41\"></i><i class=\"lmwp-drop lmwp-g42\"></i><i class=\"lmwp-drop lmwp-g43\"></i><i class=\"lmwp-drop lmwp-g44\"></i><i class=\"lmwp-drop lmwp-g45\"></i><i class=\"lmwp-drop lmwp-g46\"></i><i class=\"lmwp-drop lmwp-g47\"></i><i class=\"lmwp-drop lmwp-g48\"></i><i class=\"lmwp-drop lmwp-g49\"></i><i class=\"lmwp-drop lmwp-g50\"></i><i class=\"lmwp-drop lmwp-g51\"></i><i class=\"lmwp-drop lmwp-g52\"></i><i class=\"lmwp-drop lmwp-g53\"></i><i class=\"lmwp-drop lmwp-g54\"></i><i class=\"lmwp-drop lmwp-g55\"></i><i class=\"lmwp-drop lmwp-g56\"></i><i class=\"lmwp-drop lmwp-g57\"></i><i class=\"lmwp-drop lmwp-g58\"></i><i class=\"lmwp-drop lmwp-g59\"></i><i class=\"lmwp-drop lmwp-g60\"></i><i class=\"lmwp-drop lmwp-g61\"></i><i class=\"lmwp-drop lmwp-g62\"></i><i class=\"lmwp-drop lmwp-g63\"></i><i class=\"lmwp-drop lmwp-g64\"></i><i class=\"lmwp-drop lmwp-g65\"></i><i class=\"lmwp-drop lmwp-g66\"></i><i class=\"lmwp-drop lmwp-g67\"></i><i class=\"lmwp-drop lmwp-g68\"></i><i class=\"lmwp-mist lmwp-g69\"></i><i class=\"lmwp-mist lmwp-g70\"></i><i class=\"lmwp-mist lmwp-g71\"></i><i class=\"lmwp-mist lmwp-g72\"></i></div></div><div class=\"lmwp-runs\"><i class=\"lmwp-drip lmwp-g73\"></i><i class=\"lmwp-drip lmwp-g74\"></i><i class=\"lmwp-drip lmwp-g75\"></i></div></div>",
                "<div class=\"lmwp-cluster lmwp-g76\"><div class=\"lmwp-angled\"><div class=\"lmwp-incoming\"></div><div class=\"lmwp-body\"><i class=\"lmwp-pool lmwp-g77\"></i><i class=\"lmwp-pool lmwp-g78\"></i><i class=\"lmwp-pool lmwp-g79\"></i><i class=\"lmwp-pool lmwp-g80\"></i><i class=\"lmwp-pool lmwp-g81\"></i><i class=\"lmwp-wet lmwp-g82\"></i><i class=\"lmwp-wet lmwp-g83\"></i><i class=\"lmwp-wet lmwp-g84\"></i><i class=\"lmwp-wet lmwp-g85\"></i><i class=\"lmwp-wet lmwp-g86\"></i><i class=\"lmwp-glint lmwp-g87\"></i><i class=\"lmwp-glint lmwp-g88\"></i><i class=\"lmwp-glint lmwp-g89\"></i><i class=\"lmwp-glint lmwp-g90\"></i><i class=\"lmwp-glint lmwp-g91\"></i><i class=\"lmwp-glint lmwp-g92\"></i><i class=\"lmwp-glint lmwp-g93\"></i><i class=\"lmwp-glint lmwp-g94\"></i><i class=\"lmwp-glint lmwp-g95\"></i><i class=\"lmwp-glint lmwp-g96\"></i><i class=\"lmwp-glint lmwp-g97\"></i><i class=\"lmwp-glint lmwp-g98\"></i><i class=\"lmwp-glint lmwp-g99\"></i><i class=\"lmwp-glint lmwp-g100\"></i><i class=\"lmwp-glint lmwp-g101\"></i><i class=\"lmwp-glint lmwp-g102\"></i><i class=\"lmwp-glint lmwp-g103\"></i><i class=\"lmwp-glint lmwp-g104\"></i><i class=\"lmwp-glint lmwp-g105\"></i><i class=\"lmwp-glint lmwp-g106\"></i><i class=\"lmwp-glint lmwp-g107\"></i><i class=\"lmwp-glint lmwp-g108\"></i></div><div class=\"lmwp-spray\"><i class=\"lmwp-drop lmwp-g109\"></i><i class=\"lmwp-drop lmwp-g110\"></i><i class=\"lmwp-drop lmwp-g111\"></i><i class=\"lmwp-drop lmwp-g112\"></i><i class=\"lmwp-drop lmwp-g113\"></i><i class=\"lmwp-drop lmwp-g114\"></i><i class=\"lmwp-drop lmwp-g115\"></i><i class=\"lmwp-drop lmwp-g116\"></i><i class=\"lmwp-drop lmwp-g117\"></i><i class=\"lmwp-drop lmwp-g118\"></i><i class=\"lmwp-drop lmwp-g119\"></i><i class=\"lmwp-drop lmwp-g120\"></i><i class=\"lmwp-drop lmwp-g121\"></i><i class=\"lmwp-drop lmwp-g122\"></i><i class=\"lmwp-drop lmwp-g123\"></i><i class=\"lmwp-drop lmwp-g124\"></i><i class=\"lmwp-drop lmwp-g125\"></i><i class=\"lmwp-drop lmwp-g126\"></i><i class=\"lmwp-drop lmwp-g127\"></i><i class=\"lmwp-drop lmwp-g128\"></i><i class=\"lmwp-drop lmwp-g129\"></i><i class=\"lmwp-drop lmwp-g130\"></i><i class=\"lmwp-drop lmwp-g131\"></i><i class=\"lmwp-drop lmwp-g132\"></i><i class=\"lmwp-drop lmwp-g133\"></i><i class=\"lmwp-drop lmwp-g134\"></i><i class=\"lmwp-drop lmwp-g135\"></i><i class=\"lmwp-drop lmwp-g136\"></i><i class=\"lmwp-drop lmwp-g137\"></i><i class=\"lmwp-drop lmwp-g138\"></i><i class=\"lmwp-drop lmwp-g139\"></i><i class=\"lmwp-drop lmwp-g140\"></i><i class=\"lmwp-drop lmwp-g141\"></i><i class=\"lmwp-drop lmwp-g142\"></i><i class=\"lmwp-drop lmwp-g143\"></i><i class=\"lmwp-drop lmwp-g144\"></i><i class=\"lmwp-drop lmwp-g145\"></i><i class=\"lmwp-drop lmwp-g146\"></i><i class=\"lmwp-drop lmwp-g147\"></i><i class=\"lmwp-drop lmwp-g148\"></i><i class=\"lmwp-drop lmwp-g149\"></i><i class=\"lmwp-drop lmwp-g150\"></i><i class=\"lmwp-drop lmwp-g151\"></i><i class=\"lmwp-drop lmwp-g152\"></i><i class=\"lmwp-drop lmwp-g153\"></i><i class=\"lmwp-mist lmwp-g154\"></i><i class=\"lmwp-mist lmwp-g155\"></i><i class=\"lmwp-mist lmwp-g156\"></i><i class=\"lmwp-mist lmwp-g157\"></i></div></div><div class=\"lmwp-runs\"><i class=\"lmwp-drip lmwp-g158\"></i><i class=\"lmwp-drip lmwp-g159\"></i></div></div>",
                "<div class=\"lmwp-cluster lmwp-g160\"><div class=\"lmwp-angled\"><div class=\"lmwp-incoming\"></div><div class=\"lmwp-body\"><i class=\"lmwp-pool lmwp-g161\"></i><i class=\"lmwp-pool lmwp-g162\"></i><i class=\"lmwp-pool lmwp-g163\"></i><i class=\"lmwp-pool lmwp-g164\"></i><i class=\"lmwp-pool lmwp-g165\"></i><i class=\"lmwp-pool lmwp-g166\"></i><i class=\"lmwp-pool lmwp-g167\"></i><i class=\"lmwp-pool lmwp-g168\"></i><i class=\"lmwp-wet lmwp-g169\"></i><i class=\"lmwp-wet lmwp-g170\"></i><i class=\"lmwp-wet lmwp-g171\"></i><i class=\"lmwp-wet lmwp-g172\"></i><i class=\"lmwp-wet lmwp-g173\"></i><i class=\"lmwp-wet lmwp-g174\"></i><i class=\"lmwp-wet lmwp-g175\"></i><i class=\"lmwp-wet lmwp-g176\"></i><i class=\"lmwp-wet lmwp-g177\"></i><i class=\"lmwp-wet lmwp-g178\"></i><i class=\"lmwp-glint lmwp-g179\"></i><i class=\"lmwp-glint lmwp-g180\"></i><i class=\"lmwp-glint lmwp-g181\"></i><i class=\"lmwp-glint lmwp-g182\"></i><i class=\"lmwp-glint lmwp-g183\"></i><i class=\"lmwp-glint lmwp-g184\"></i><i class=\"lmwp-glint lmwp-g185\"></i><i class=\"lmwp-glint lmwp-g186\"></i><i class=\"lmwp-glint lmwp-g187\"></i><i class=\"lmwp-glint lmwp-g188\"></i><i class=\"lmwp-glint lmwp-g189\"></i><i class=\"lmwp-glint lmwp-g190\"></i><i class=\"lmwp-glint lmwp-g191\"></i><i class=\"lmwp-glint lmwp-g192\"></i><i class=\"lmwp-glint lmwp-g193\"></i><i class=\"lmwp-glint lmwp-g194\"></i><i class=\"lmwp-glint lmwp-g195\"></i><i class=\"lmwp-glint lmwp-g196\"></i><i class=\"lmwp-glint lmwp-g197\"></i><i class=\"lmwp-glint lmwp-g198\"></i></div><div class=\"lmwp-spray\"><i class=\"lmwp-drop lmwp-g199\"></i><i class=\"lmwp-drop lmwp-g200\"></i><i class=\"lmwp-drop lmwp-g201\"></i><i class=\"lmwp-drop lmwp-g202\"></i><i class=\"lmwp-drop lmwp-g203\"></i><i class=\"lmwp-drop lmwp-g204\"></i><i class=\"lmwp-drop lmwp-g205\"></i><i class=\"lmwp-drop lmwp-g206\"></i><i class=\"lmwp-drop lmwp-g207\"></i><i class=\"lmwp-drop lmwp-g208\"></i><i class=\"lmwp-drop lmwp-g209\"></i><i class=\"lmwp-drop lmwp-g210\"></i><i class=\"lmwp-drop lmwp-g211\"></i><i class=\"lmwp-drop lmwp-g212\"></i><i class=\"lmwp-drop lmwp-g213\"></i><i class=\"lmwp-drop lmwp-g214\"></i><i class=\"lmwp-drop lmwp-g215\"></i><i class=\"lmwp-drop lmwp-g216\"></i><i class=\"lmwp-drop lmwp-g217\"></i><i class=\"lmwp-drop lmwp-g218\"></i><i class=\"lmwp-drop lmwp-g219\"></i><i class=\"lmwp-drop lmwp-g220\"></i><i class=\"lmwp-drop lmwp-g221\"></i><i class=\"lmwp-drop lmwp-g222\"></i><i class=\"lmwp-drop lmwp-g223\"></i><i class=\"lmwp-drop lmwp-g224\"></i><i class=\"lmwp-drop lmwp-g225\"></i><i class=\"lmwp-drop lmwp-g226\"></i><i class=\"lmwp-drop lmwp-g227\"></i><i class=\"lmwp-drop lmwp-g228\"></i><i class=\"lmwp-drop lmwp-g229\"></i><i class=\"lmwp-drop lmwp-g230\"></i><i class=\"lmwp-drop lmwp-g231\"></i><i class=\"lmwp-drop lmwp-g232\"></i><i class=\"lmwp-drop lmwp-g233\"></i><i class=\"lmwp-drop lmwp-g234\"></i><i class=\"lmwp-drop lmwp-g235\"></i><i class=\"lmwp-drop lmwp-g236\"></i><i class=\"lmwp-drop lmwp-g237\"></i><i class=\"lmwp-drop lmwp-g238\"></i><i class=\"lmwp-drop lmwp-g239\"></i><i class=\"lmwp-drop lmwp-g240\"></i><i class=\"lmwp-drop lmwp-g241\"></i><i class=\"lmwp-drop lmwp-g242\"></i><i class=\"lmwp-drop lmwp-g243\"></i><i class=\"lmwp-mist lmwp-g244\"></i><i class=\"lmwp-mist lmwp-g245\"></i><i class=\"lmwp-mist lmwp-g246\"></i><i class=\"lmwp-mist lmwp-g247\"></i></div></div><div class=\"lmwp-runs\"><i class=\"lmwp-drip lmwp-g248\"></i><i class=\"lmwp-drip lmwp-g249\"></i><i class=\"lmwp-drip lmwp-g250\"></i></div></div>",
                "<div class=\"lmwp-cluster lmwp-g251\"><div class=\"lmwp-angled\"><div class=\"lmwp-incoming\"></div><div class=\"lmwp-body\"><i class=\"lmwp-pool lmwp-g252\"></i><i class=\"lmwp-pool lmwp-g253\"></i><i class=\"lmwp-pool lmwp-g254\"></i><i class=\"lmwp-pool lmwp-g255\"></i><i class=\"lmwp-pool lmwp-g256\"></i><i class=\"lmwp-pool lmwp-g257\"></i><i class=\"lmwp-wet lmwp-g258\"></i><i class=\"lmwp-wet lmwp-g259\"></i><i class=\"lmwp-wet lmwp-g260\"></i><i class=\"lmwp-wet lmwp-g261\"></i><i class=\"lmwp-wet lmwp-g262\"></i><i class=\"lmwp-wet lmwp-g263\"></i><i class=\"lmwp-glint lmwp-g264\"></i><i class=\"lmwp-glint lmwp-g265\"></i><i class=\"lmwp-glint lmwp-g266\"></i><i class=\"lmwp-glint lmwp-g267\"></i><i class=\"lmwp-glint lmwp-g268\"></i><i class=\"lmwp-glint lmwp-g269\"></i><i class=\"lmwp-glint lmwp-g270\"></i><i class=\"lmwp-glint lmwp-g271\"></i><i class=\"lmwp-glint lmwp-g272\"></i><i class=\"lmwp-glint lmwp-g273\"></i><i class=\"lmwp-glint lmwp-g274\"></i><i class=\"lmwp-glint lmwp-g275\"></i><i class=\"lmwp-glint lmwp-g276\"></i><i class=\"lmwp-glint lmwp-g277\"></i><i class=\"lmwp-glint lmwp-g278\"></i><i class=\"lmwp-glint lmwp-g279\"></i><i class=\"lmwp-glint lmwp-g280\"></i><i class=\"lmwp-glint lmwp-g281\"></i><i class=\"lmwp-glint lmwp-g282\"></i></div><div class=\"lmwp-spray\"><i class=\"lmwp-drop lmwp-g283\"></i><i class=\"lmwp-drop lmwp-g284\"></i><i class=\"lmwp-drop lmwp-g285\"></i><i class=\"lmwp-drop lmwp-g286\"></i><i class=\"lmwp-drop lmwp-g287\"></i><i class=\"lmwp-drop lmwp-g288\"></i><i class=\"lmwp-drop lmwp-g289\"></i><i class=\"lmwp-drop lmwp-g290\"></i><i class=\"lmwp-drop lmwp-g291\"></i><i class=\"lmwp-drop lmwp-g292\"></i><i class=\"lmwp-drop lmwp-g293\"></i><i class=\"lmwp-drop lmwp-g294\"></i><i class=\"lmwp-drop lmwp-g295\"></i><i class=\"lmwp-drop lmwp-g296\"></i><i class=\"lmwp-drop lmwp-g297\"></i><i class=\"lmwp-drop lmwp-g298\"></i><i class=\"lmwp-drop lmwp-g299\"></i><i class=\"lmwp-drop lmwp-g300\"></i><i class=\"lmwp-drop lmwp-g301\"></i><i class=\"lmwp-drop lmwp-g302\"></i><i class=\"lmwp-drop lmwp-g303\"></i><i class=\"lmwp-drop lmwp-g304\"></i><i class=\"lmwp-drop lmwp-g305\"></i><i class=\"lmwp-drop lmwp-g306\"></i><i class=\"lmwp-drop lmwp-g307\"></i><i class=\"lmwp-drop lmwp-g308\"></i><i class=\"lmwp-drop lmwp-g309\"></i><i class=\"lmwp-drop lmwp-g310\"></i><i class=\"lmwp-drop lmwp-g311\"></i><i class=\"lmwp-drop lmwp-g312\"></i><i class=\"lmwp-drop lmwp-g313\"></i><i class=\"lmwp-drop lmwp-g314\"></i><i class=\"lmwp-drop lmwp-g315\"></i><i class=\"lmwp-drop lmwp-g316\"></i><i class=\"lmwp-drop lmwp-g317\"></i><i class=\"lmwp-drop lmwp-g318\"></i><i class=\"lmwp-drop lmwp-g319\"></i><i class=\"lmwp-drop lmwp-g320\"></i><i class=\"lmwp-drop lmwp-g321\"></i><i class=\"lmwp-drop lmwp-g322\"></i><i class=\"lmwp-drop lmwp-g323\"></i><i class=\"lmwp-drop lmwp-g324\"></i><i class=\"lmwp-drop lmwp-g325\"></i><i class=\"lmwp-drop lmwp-g326\"></i><i class=\"lmwp-drop lmwp-g327\"></i><i class=\"lmwp-mist lmwp-g328\"></i><i class=\"lmwp-mist lmwp-g329\"></i><i class=\"lmwp-mist lmwp-g330\"></i><i class=\"lmwp-mist lmwp-g331\"></i></div></div><div class=\"lmwp-runs\"><i class=\"lmwp-drip lmwp-g332\"></i><i class=\"lmwp-drip lmwp-g333\"></i><i class=\"lmwp-drip lmwp-g334\"></i></div></div>",
                "<div class=\"lmwp-cluster lmwp-g335\"><div class=\"lmwp-angled\"><div class=\"lmwp-incoming\"></div><div class=\"lmwp-body\"><i class=\"lmwp-pool lmwp-g336\"></i><i class=\"lmwp-pool lmwp-g337\"></i><i class=\"lmwp-pool lmwp-g338\"></i><i class=\"lmwp-pool lmwp-g339\"></i><i class=\"lmwp-pool lmwp-g340\"></i><i class=\"lmwp-pool lmwp-g341\"></i><i class=\"lmwp-pool lmwp-g342\"></i><i class=\"lmwp-pool lmwp-g343\"></i><i class=\"lmwp-pool lmwp-g344\"></i><i class=\"lmwp-pool lmwp-g345\"></i><i class=\"lmwp-pool lmwp-g346\"></i><i class=\"lmwp-pool lmwp-g347\"></i><i class=\"lmwp-pool lmwp-g348\"></i><i class=\"lmwp-pool lmwp-g349\"></i><i class=\"lmwp-wet lmwp-g350\"></i><i class=\"lmwp-wet lmwp-g351\"></i><i class=\"lmwp-wet lmwp-g352\"></i><i class=\"lmwp-wet lmwp-g353\"></i><i class=\"lmwp-wet lmwp-g354\"></i><i class=\"lmwp-wet lmwp-g355\"></i><i class=\"lmwp-wet lmwp-g356\"></i><i class=\"lmwp-wet lmwp-g357\"></i><i class=\"lmwp-wet lmwp-g358\"></i><i class=\"lmwp-wet lmwp-g359\"></i><i class=\"lmwp-wet lmwp-g360\"></i><i class=\"lmwp-wet lmwp-g361\"></i><i class=\"lmwp-glint lmwp-g362\"></i><i class=\"lmwp-glint lmwp-g363\"></i><i class=\"lmwp-glint lmwp-g364\"></i><i class=\"lmwp-glint lmwp-g365\"></i><i class=\"lmwp-glint lmwp-g366\"></i><i class=\"lmwp-glint lmwp-g367\"></i><i class=\"lmwp-glint lmwp-g368\"></i><i class=\"lmwp-glint lmwp-g369\"></i><i class=\"lmwp-glint lmwp-g370\"></i><i class=\"lmwp-glint lmwp-g371\"></i><i class=\"lmwp-glint lmwp-g372\"></i><i class=\"lmwp-glint lmwp-g373\"></i><i class=\"lmwp-glint lmwp-g374\"></i><i class=\"lmwp-glint lmwp-g375\"></i><i class=\"lmwp-glint lmwp-g376\"></i><i class=\"lmwp-glint lmwp-g377\"></i><i class=\"lmwp-glint lmwp-g378\"></i><i class=\"lmwp-glint lmwp-g379\"></i><i class=\"lmwp-glint lmwp-g380\"></i><i class=\"lmwp-glint lmwp-g381\"></i><i class=\"lmwp-glint lmwp-g382\"></i><i class=\"lmwp-glint lmwp-g383\"></i><i class=\"lmwp-glint lmwp-g384\"></i><i class=\"lmwp-glint lmwp-g385\"></i></div><div class=\"lmwp-spray\"><i class=\"lmwp-drop lmwp-g386\"></i><i class=\"lmwp-drop lmwp-g387\"></i><i class=\"lmwp-drop lmwp-g388\"></i><i class=\"lmwp-drop lmwp-g389\"></i><i class=\"lmwp-drop lmwp-g390\"></i><i class=\"lmwp-drop lmwp-g391\"></i><i class=\"lmwp-drop lmwp-g392\"></i><i class=\"lmwp-drop lmwp-g393\"></i><i class=\"lmwp-drop lmwp-g394\"></i><i class=\"lmwp-drop lmwp-g395\"></i><i class=\"lmwp-drop lmwp-g396\"></i><i class=\"lmwp-drop lmwp-g397\"></i><i class=\"lmwp-drop lmwp-g398\"></i><i class=\"lmwp-drop lmwp-g399\"></i><i class=\"lmwp-drop lmwp-g400\"></i><i class=\"lmwp-drop lmwp-g401\"></i><i class=\"lmwp-drop lmwp-g402\"></i><i class=\"lmwp-drop lmwp-g403\"></i><i class=\"lmwp-drop lmwp-g404\"></i><i class=\"lmwp-drop lmwp-g405\"></i><i class=\"lmwp-drop lmwp-g406\"></i><i class=\"lmwp-drop lmwp-g407\"></i><i class=\"lmwp-drop lmwp-g408\"></i><i class=\"lmwp-drop lmwp-g409\"></i><i class=\"lmwp-drop lmwp-g410\"></i><i class=\"lmwp-drop lmwp-g411\"></i><i class=\"lmwp-drop lmwp-g412\"></i><i class=\"lmwp-drop lmwp-g413\"></i><i class=\"lmwp-drop lmwp-g414\"></i><i class=\"lmwp-drop lmwp-g415\"></i><i class=\"lmwp-drop lmwp-g416\"></i><i class=\"lmwp-drop lmwp-g417\"></i><i class=\"lmwp-drop lmwp-g418\"></i><i class=\"lmwp-drop lmwp-g419\"></i><i class=\"lmwp-drop lmwp-g420\"></i><i class=\"lmwp-drop lmwp-g421\"></i><i class=\"lmwp-drop lmwp-g422\"></i><i class=\"lmwp-drop lmwp-g423\"></i><i class=\"lmwp-drop lmwp-g424\"></i><i class=\"lmwp-drop lmwp-g425\"></i><i class=\"lmwp-drop lmwp-g426\"></i><i class=\"lmwp-drop lmwp-g427\"></i><i class=\"lmwp-drop lmwp-g428\"></i><i class=\"lmwp-drop lmwp-g429\"></i><i class=\"lmwp-drop lmwp-g430\"></i><i class=\"lmwp-mist lmwp-g431\"></i><i class=\"lmwp-mist lmwp-g432\"></i><i class=\"lmwp-mist lmwp-g433\"></i><i class=\"lmwp-mist lmwp-g434\"></i></div></div><div class=\"lmwp-runs\"><i class=\"lmwp-drip lmwp-g435\"></i><i class=\"lmwp-drip lmwp-g436\"></i></div></div>",
                "<div class=\"lmwp-cluster lmwp-g437\"><div class=\"lmwp-angled\"><div class=\"lmwp-incoming\"></div><div class=\"lmwp-body\"><i class=\"lmwp-pool lmwp-g438\"></i><i class=\"lmwp-pool lmwp-g439\"></i><i class=\"lmwp-pool lmwp-g440\"></i><i class=\"lmwp-pool lmwp-g441\"></i><i class=\"lmwp-pool lmwp-g442\"></i><i class=\"lmwp-wet lmwp-g443\"></i><i class=\"lmwp-wet lmwp-g444\"></i><i class=\"lmwp-wet lmwp-g445\"></i><i class=\"lmwp-wet lmwp-g446\"></i><i class=\"lmwp-wet lmwp-g447\"></i><i class=\"lmwp-glint lmwp-g448\"></i><i class=\"lmwp-glint lmwp-g449\"></i><i class=\"lmwp-glint lmwp-g450\"></i><i class=\"lmwp-glint lmwp-g451\"></i><i class=\"lmwp-glint lmwp-g452\"></i><i class=\"lmwp-glint lmwp-g453\"></i><i class=\"lmwp-glint lmwp-g454\"></i><i class=\"lmwp-glint lmwp-g455\"></i><i class=\"lmwp-glint lmwp-g456\"></i><i class=\"lmwp-glint lmwp-g457\"></i><i class=\"lmwp-glint lmwp-g458\"></i><i class=\"lmwp-glint lmwp-g459\"></i><i class=\"lmwp-glint lmwp-g460\"></i><i class=\"lmwp-glint lmwp-g461\"></i><i class=\"lmwp-glint lmwp-g462\"></i><i class=\"lmwp-glint lmwp-g463\"></i><i class=\"lmwp-glint lmwp-g464\"></i><i class=\"lmwp-glint lmwp-g465\"></i><i class=\"lmwp-glint lmwp-g466\"></i></div><div class=\"lmwp-spray\"><i class=\"lmwp-drop lmwp-g467\"></i><i class=\"lmwp-drop lmwp-g468\"></i><i class=\"lmwp-drop lmwp-g469\"></i><i class=\"lmwp-drop lmwp-g470\"></i><i class=\"lmwp-drop lmwp-g471\"></i><i class=\"lmwp-drop lmwp-g472\"></i><i class=\"lmwp-drop lmwp-g473\"></i><i class=\"lmwp-drop lmwp-g474\"></i><i class=\"lmwp-drop lmwp-g475\"></i><i class=\"lmwp-drop lmwp-g476\"></i><i class=\"lmwp-drop lmwp-g477\"></i><i class=\"lmwp-drop lmwp-g478\"></i><i class=\"lmwp-drop lmwp-g479\"></i><i class=\"lmwp-drop lmwp-g480\"></i><i class=\"lmwp-drop lmwp-g481\"></i><i class=\"lmwp-drop lmwp-g482\"></i><i class=\"lmwp-drop lmwp-g483\"></i><i class=\"lmwp-drop lmwp-g484\"></i><i class=\"lmwp-drop lmwp-g485\"></i><i class=\"lmwp-drop lmwp-g486\"></i><i class=\"lmwp-drop lmwp-g487\"></i><i class=\"lmwp-drop lmwp-g488\"></i><i class=\"lmwp-drop lmwp-g489\"></i><i class=\"lmwp-drop lmwp-g490\"></i><i class=\"lmwp-drop lmwp-g491\"></i><i class=\"lmwp-drop lmwp-g492\"></i><i class=\"lmwp-drop lmwp-g493\"></i><i class=\"lmwp-drop lmwp-g494\"></i><i class=\"lmwp-drop lmwp-g495\"></i><i class=\"lmwp-drop lmwp-g496\"></i><i class=\"lmwp-drop lmwp-g497\"></i><i class=\"lmwp-drop lmwp-g498\"></i><i class=\"lmwp-drop lmwp-g499\"></i><i class=\"lmwp-drop lmwp-g500\"></i><i class=\"lmwp-drop lmwp-g501\"></i><i class=\"lmwp-drop lmwp-g502\"></i><i class=\"lmwp-drop lmwp-g503\"></i><i class=\"lmwp-drop lmwp-g504\"></i><i class=\"lmwp-drop lmwp-g505\"></i><i class=\"lmwp-drop lmwp-g506\"></i><i class=\"lmwp-drop lmwp-g507\"></i><i class=\"lmwp-drop lmwp-g508\"></i><i class=\"lmwp-drop lmwp-g509\"></i><i class=\"lmwp-drop lmwp-g510\"></i><i class=\"lmwp-drop lmwp-g511\"></i><i class=\"lmwp-mist lmwp-g512\"></i><i class=\"lmwp-mist lmwp-g513\"></i><i class=\"lmwp-mist lmwp-g514\"></i><i class=\"lmwp-mist lmwp-g515\"></i></div></div><div class=\"lmwp-runs\"><i class=\"lmwp-drip lmwp-g516\"></i><i class=\"lmwp-drip lmwp-g517\"></i><i class=\"lmwp-drip lmwp-g518\"></i></div></div>",
                "<div class=\"lmwp-cluster lmwp-g519\"><div class=\"lmwp-angled\"><div class=\"lmwp-incoming\"></div><div class=\"lmwp-body\"><i class=\"lmwp-pool lmwp-g520\"></i><i class=\"lmwp-pool lmwp-g521\"></i><i class=\"lmwp-pool lmwp-g522\"></i><i class=\"lmwp-pool lmwp-g523\"></i><i class=\"lmwp-pool lmwp-g524\"></i><i class=\"lmwp-pool lmwp-g525\"></i><i class=\"lmwp-wet lmwp-g526\"></i><i class=\"lmwp-wet lmwp-g527\"></i><i class=\"lmwp-wet lmwp-g528\"></i><i class=\"lmwp-wet lmwp-g529\"></i><i class=\"lmwp-wet lmwp-g530\"></i><i class=\"lmwp-glint lmwp-g531\"></i><i class=\"lmwp-glint lmwp-g532\"></i><i class=\"lmwp-glint lmwp-g533\"></i><i class=\"lmwp-glint lmwp-g534\"></i><i class=\"lmwp-glint lmwp-g535\"></i><i class=\"lmwp-glint lmwp-g536\"></i><i class=\"lmwp-glint lmwp-g537\"></i><i class=\"lmwp-glint lmwp-g538\"></i><i class=\"lmwp-glint lmwp-g539\"></i><i class=\"lmwp-glint lmwp-g540\"></i><i class=\"lmwp-glint lmwp-g541\"></i><i class=\"lmwp-glint lmwp-g542\"></i><i class=\"lmwp-glint lmwp-g543\"></i><i class=\"lmwp-glint lmwp-g544\"></i><i class=\"lmwp-glint lmwp-g545\"></i><i class=\"lmwp-glint lmwp-g546\"></i><i class=\"lmwp-glint lmwp-g547\"></i><i class=\"lmwp-glint lmwp-g548\"></i><i class=\"lmwp-glint lmwp-g549\"></i><i class=\"lmwp-glint lmwp-g550\"></i><i class=\"lmwp-glint lmwp-g551\"></i><i class=\"lmwp-glint lmwp-g552\"></i><i class=\"lmwp-glint lmwp-g553\"></i><i class=\"lmwp-glint lmwp-g554\"></i><i class=\"lmwp-glint lmwp-g555\"></i><i class=\"lmwp-glint lmwp-g556\"></i></div><div class=\"lmwp-spray\"><i class=\"lmwp-drop lmwp-g557\"></i><i class=\"lmwp-drop lmwp-g558\"></i><i class=\"lmwp-drop lmwp-g559\"></i><i class=\"lmwp-drop lmwp-g560\"></i><i class=\"lmwp-drop lmwp-g561\"></i><i class=\"lmwp-drop lmwp-g562\"></i><i class=\"lmwp-drop lmwp-g563\"></i><i class=\"lmwp-drop lmwp-g564\"></i><i class=\"lmwp-drop lmwp-g565\"></i><i class=\"lmwp-drop lmwp-g566\"></i><i class=\"lmwp-drop lmwp-g567\"></i><i class=\"lmwp-drop lmwp-g568\"></i><i class=\"lmwp-drop lmwp-g569\"></i><i class=\"lmwp-drop lmwp-g570\"></i><i class=\"lmwp-drop lmwp-g571\"></i><i class=\"lmwp-drop lmwp-g572\"></i><i class=\"lmwp-drop lmwp-g573\"></i><i class=\"lmwp-drop lmwp-g574\"></i><i class=\"lmwp-drop lmwp-g575\"></i><i class=\"lmwp-drop lmwp-g576\"></i><i class=\"lmwp-drop lmwp-g577\"></i><i class=\"lmwp-drop lmwp-g578\"></i><i class=\"lmwp-drop lmwp-g579\"></i><i class=\"lmwp-drop lmwp-g580\"></i><i class=\"lmwp-drop lmwp-g581\"></i><i class=\"lmwp-drop lmwp-g582\"></i><i class=\"lmwp-drop lmwp-g583\"></i><i class=\"lmwp-drop lmwp-g584\"></i><i class=\"lmwp-drop lmwp-g585\"></i><i class=\"lmwp-drop lmwp-g586\"></i><i class=\"lmwp-drop lmwp-g587\"></i><i class=\"lmwp-drop lmwp-g588\"></i><i class=\"lmwp-drop lmwp-g589\"></i><i class=\"lmwp-drop lmwp-g590\"></i><i class=\"lmwp-drop lmwp-g591\"></i><i class=\"lmwp-drop lmwp-g592\"></i><i class=\"lmwp-drop lmwp-g593\"></i><i class=\"lmwp-drop lmwp-g594\"></i><i class=\"lmwp-drop lmwp-g595\"></i><i class=\"lmwp-drop lmwp-g596\"></i><i class=\"lmwp-drop lmwp-g597\"></i><i class=\"lmwp-drop lmwp-g598\"></i><i class=\"lmwp-drop lmwp-g599\"></i><i class=\"lmwp-drop lmwp-g600\"></i><i class=\"lmwp-drop lmwp-g601\"></i><i class=\"lmwp-mist lmwp-g602\"></i><i class=\"lmwp-mist lmwp-g603\"></i><i class=\"lmwp-mist lmwp-g604\"></i><i class=\"lmwp-mist lmwp-g605\"></i></div></div><div class=\"lmwp-runs\"><i class=\"lmwp-drip lmwp-g606\"></i><i class=\"lmwp-drip lmwp-g607\"></i><i class=\"lmwp-drip lmwp-g608\"></i></div></div>",
                "<div class=\"lmwp-cluster lmwp-g609\"><div class=\"lmwp-angled\"><div class=\"lmwp-incoming\"></div><div class=\"lmwp-body\"><i class=\"lmwp-pool lmwp-g610\"></i><i class=\"lmwp-pool lmwp-g611\"></i><i class=\"lmwp-pool lmwp-g612\"></i><i class=\"lmwp-pool lmwp-g613\"></i><i class=\"lmwp-pool lmwp-g614\"></i><i class=\"lmwp-pool lmwp-g615\"></i><i class=\"lmwp-pool lmwp-g616\"></i><i class=\"lmwp-pool lmwp-g617\"></i><i class=\"lmwp-pool lmwp-g618\"></i><i class=\"lmwp-pool lmwp-g619\"></i><i class=\"lmwp-wet lmwp-g620\"></i><i class=\"lmwp-wet lmwp-g621\"></i><i class=\"lmwp-wet lmwp-g622\"></i><i class=\"lmwp-wet lmwp-g623\"></i><i class=\"lmwp-wet lmwp-g624\"></i><i class=\"lmwp-wet lmwp-g625\"></i><i class=\"lmwp-wet lmwp-g626\"></i><i class=\"lmwp-wet lmwp-g627\"></i><i class=\"lmwp-glint lmwp-g628\"></i><i class=\"lmwp-glint lmwp-g629\"></i><i class=\"lmwp-glint lmwp-g630\"></i><i class=\"lmwp-glint lmwp-g631\"></i><i class=\"lmwp-glint lmwp-g632\"></i><i class=\"lmwp-glint lmwp-g633\"></i><i class=\"lmwp-glint lmwp-g634\"></i><i class=\"lmwp-glint lmwp-g635\"></i><i class=\"lmwp-glint lmwp-g636\"></i><i class=\"lmwp-glint lmwp-g637\"></i><i class=\"lmwp-glint lmwp-g638\"></i><i class=\"lmwp-glint lmwp-g639\"></i><i class=\"lmwp-glint lmwp-g640\"></i><i class=\"lmwp-glint lmwp-g641\"></i><i class=\"lmwp-glint lmwp-g642\"></i><i class=\"lmwp-glint lmwp-g643\"></i><i class=\"lmwp-glint lmwp-g644\"></i><i class=\"lmwp-glint lmwp-g645\"></i><i class=\"lmwp-glint lmwp-g646\"></i><i class=\"lmwp-glint lmwp-g647\"></i><i class=\"lmwp-glint lmwp-g648\"></i><i class=\"lmwp-glint lmwp-g649\"></i><i class=\"lmwp-glint lmwp-g650\"></i><i class=\"lmwp-glint lmwp-g651\"></i><i class=\"lmwp-glint lmwp-g652\"></i><i class=\"lmwp-glint lmwp-g653\"></i></div><div class=\"lmwp-spray\"><i class=\"lmwp-drop lmwp-g654\"></i><i class=\"lmwp-drop lmwp-g655\"></i><i class=\"lmwp-drop lmwp-g656\"></i><i class=\"lmwp-drop lmwp-g657\"></i><i class=\"lmwp-drop lmwp-g658\"></i><i class=\"lmwp-drop lmwp-g659\"></i><i class=\"lmwp-drop lmwp-g660\"></i><i class=\"lmwp-drop lmwp-g661\"></i><i class=\"lmwp-drop lmwp-g662\"></i><i class=\"lmwp-drop lmwp-g663\"></i><i class=\"lmwp-drop lmwp-g664\"></i><i class=\"lmwp-drop lmwp-g665\"></i><i class=\"lmwp-drop lmwp-g666\"></i><i class=\"lmwp-drop lmwp-g667\"></i><i class=\"lmwp-drop lmwp-g668\"></i><i class=\"lmwp-drop lmwp-g669\"></i><i class=\"lmwp-drop lmwp-g670\"></i><i class=\"lmwp-drop lmwp-g671\"></i><i class=\"lmwp-drop lmwp-g672\"></i><i class=\"lmwp-drop lmwp-g673\"></i><i class=\"lmwp-drop lmwp-g674\"></i><i class=\"lmwp-drop lmwp-g675\"></i><i class=\"lmwp-drop lmwp-g676\"></i><i class=\"lmwp-drop lmwp-g677\"></i><i class=\"lmwp-drop lmwp-g678\"></i><i class=\"lmwp-drop lmwp-g679\"></i><i class=\"lmwp-drop lmwp-g680\"></i><i class=\"lmwp-drop lmwp-g681\"></i><i class=\"lmwp-drop lmwp-g682\"></i><i class=\"lmwp-drop lmwp-g683\"></i><i class=\"lmwp-drop lmwp-g684\"></i><i class=\"lmwp-drop lmwp-g685\"></i><i class=\"lmwp-drop lmwp-g686\"></i><i class=\"lmwp-drop lmwp-g687\"></i><i class=\"lmwp-drop lmwp-g688\"></i><i class=\"lmwp-drop lmwp-g689\"></i><i class=\"lmwp-drop lmwp-g690\"></i><i class=\"lmwp-drop lmwp-g691\"></i><i class=\"lmwp-drop lmwp-g692\"></i><i class=\"lmwp-drop lmwp-g693\"></i><i class=\"lmwp-drop lmwp-g694\"></i><i class=\"lmwp-drop lmwp-g695\"></i><i class=\"lmwp-drop lmwp-g696\"></i><i class=\"lmwp-drop lmwp-g697\"></i><i class=\"lmwp-drop lmwp-g698\"></i><i class=\"lmwp-mist lmwp-g699\"></i><i class=\"lmwp-mist lmwp-g700\"></i><i class=\"lmwp-mist lmwp-g701\"></i><i class=\"lmwp-mist lmwp-g702\"></i></div></div><div class=\"lmwp-runs\"><i class=\"lmwp-drip lmwp-g703\"></i><i class=\"lmwp-drip lmwp-g704\"></i></div></div>",
                "<div class=\"lmwp-cluster lmwp-g705\"><div class=\"lmwp-angled\"><div class=\"lmwp-incoming\"></div><div class=\"lmwp-body\"><i class=\"lmwp-pool lmwp-g706\"></i><i class=\"lmwp-pool lmwp-g707\"></i><i class=\"lmwp-pool lmwp-g708\"></i><i class=\"lmwp-pool lmwp-g709\"></i><i class=\"lmwp-pool lmwp-g710\"></i><i class=\"lmwp-pool lmwp-g711\"></i><i class=\"lmwp-pool lmwp-g712\"></i><i class=\"lmwp-wet lmwp-g713\"></i><i class=\"lmwp-wet lmwp-g714\"></i><i class=\"lmwp-wet lmwp-g715\"></i><i class=\"lmwp-wet lmwp-g716\"></i><i class=\"lmwp-wet lmwp-g717\"></i><i class=\"lmwp-wet lmwp-g718\"></i><i class=\"lmwp-wet lmwp-g719\"></i><i class=\"lmwp-glint lmwp-g720\"></i><i class=\"lmwp-glint lmwp-g721\"></i><i class=\"lmwp-glint lmwp-g722\"></i><i class=\"lmwp-glint lmwp-g723\"></i><i class=\"lmwp-glint lmwp-g724\"></i><i class=\"lmwp-glint lmwp-g725\"></i><i class=\"lmwp-glint lmwp-g726\"></i><i class=\"lmwp-glint lmwp-g727\"></i><i class=\"lmwp-glint lmwp-g728\"></i><i class=\"lmwp-glint lmwp-g729\"></i><i class=\"lmwp-glint lmwp-g730\"></i><i class=\"lmwp-glint lmwp-g731\"></i></div><div class=\"lmwp-spray\"><i class=\"lmwp-drop lmwp-g732\"></i><i class=\"lmwp-drop lmwp-g733\"></i><i class=\"lmwp-drop lmwp-g734\"></i><i class=\"lmwp-drop lmwp-g735\"></i><i class=\"lmwp-drop lmwp-g736\"></i><i class=\"lmwp-drop lmwp-g737\"></i><i class=\"lmwp-drop lmwp-g738\"></i><i class=\"lmwp-drop lmwp-g739\"></i><i class=\"lmwp-drop lmwp-g740\"></i><i class=\"lmwp-drop lmwp-g741\"></i><i class=\"lmwp-drop lmwp-g742\"></i><i class=\"lmwp-drop lmwp-g743\"></i><i class=\"lmwp-drop lmwp-g744\"></i><i class=\"lmwp-drop lmwp-g745\"></i><i class=\"lmwp-drop lmwp-g746\"></i><i class=\"lmwp-drop lmwp-g747\"></i><i class=\"lmwp-drop lmwp-g748\"></i><i class=\"lmwp-drop lmwp-g749\"></i><i class=\"lmwp-drop lmwp-g750\"></i><i class=\"lmwp-drop lmwp-g751\"></i><i class=\"lmwp-drop lmwp-g752\"></i><i class=\"lmwp-drop lmwp-g753\"></i><i class=\"lmwp-drop lmwp-g754\"></i><i class=\"lmwp-drop lmwp-g755\"></i><i class=\"lmwp-drop lmwp-g756\"></i><i class=\"lmwp-drop lmwp-g757\"></i><i class=\"lmwp-drop lmwp-g758\"></i><i class=\"lmwp-drop lmwp-g759\"></i><i class=\"lmwp-drop lmwp-g760\"></i><i class=\"lmwp-drop lmwp-g761\"></i><i class=\"lmwp-drop lmwp-g762\"></i><i class=\"lmwp-drop lmwp-g763\"></i><i class=\"lmwp-drop lmwp-g764\"></i><i class=\"lmwp-drop lmwp-g765\"></i><i class=\"lmwp-drop lmwp-g766\"></i><i class=\"lmwp-drop lmwp-g767\"></i><i class=\"lmwp-drop lmwp-g768\"></i><i class=\"lmwp-drop lmwp-g769\"></i><i class=\"lmwp-drop lmwp-g770\"></i><i class=\"lmwp-drop lmwp-g771\"></i><i class=\"lmwp-drop lmwp-g772\"></i><i class=\"lmwp-drop lmwp-g773\"></i><i class=\"lmwp-drop lmwp-g774\"></i><i class=\"lmwp-drop lmwp-g775\"></i><i class=\"lmwp-drop lmwp-g776\"></i><i class=\"lmwp-mist lmwp-g777\"></i><i class=\"lmwp-mist lmwp-g778\"></i><i class=\"lmwp-mist lmwp-g779\"></i><i class=\"lmwp-mist lmwp-g780\"></i></div></div><div class=\"lmwp-runs\"><i class=\"lmwp-drip lmwp-g781\"></i><i class=\"lmwp-drip lmwp-g782\"></i><i class=\"lmwp-drip lmwp-g783\"></i></div></div>",
                "<div class=\"lmwp-cluster lmwp-g784\"><div class=\"lmwp-angled\"><div class=\"lmwp-incoming\"></div><div class=\"lmwp-body\"><i class=\"lmwp-pool lmwp-g785\"></i><i class=\"lmwp-pool lmwp-g786\"></i><i class=\"lmwp-pool lmwp-g787\"></i><i class=\"lmwp-pool lmwp-g788\"></i><i class=\"lmwp-pool lmwp-g789\"></i><i class=\"lmwp-pool lmwp-g790\"></i><i class=\"lmwp-pool lmwp-g791\"></i><i class=\"lmwp-pool lmwp-g792\"></i><i class=\"lmwp-pool lmwp-g793\"></i><i class=\"lmwp-pool lmwp-g794\"></i><i class=\"lmwp-pool lmwp-g795\"></i><i class=\"lmwp-pool lmwp-g796\"></i><i class=\"lmwp-wet lmwp-g797\"></i><i class=\"lmwp-wet lmwp-g798\"></i><i class=\"lmwp-wet lmwp-g799\"></i><i class=\"lmwp-wet lmwp-g800\"></i><i class=\"lmwp-wet lmwp-g801\"></i><i class=\"lmwp-wet lmwp-g802\"></i><i class=\"lmwp-wet lmwp-g803\"></i><i class=\"lmwp-wet lmwp-g804\"></i><i class=\"lmwp-wet lmwp-g805\"></i><i class=\"lmwp-wet lmwp-g806\"></i><i class=\"lmwp-glint lmwp-g807\"></i><i class=\"lmwp-glint lmwp-g808\"></i><i class=\"lmwp-glint lmwp-g809\"></i><i class=\"lmwp-glint lmwp-g810\"></i><i class=\"lmwp-glint lmwp-g811\"></i><i class=\"lmwp-glint lmwp-g812\"></i><i class=\"lmwp-glint lmwp-g813\"></i><i class=\"lmwp-glint lmwp-g814\"></i><i class=\"lmwp-glint lmwp-g815\"></i><i class=\"lmwp-glint lmwp-g816\"></i><i class=\"lmwp-glint lmwp-g817\"></i><i class=\"lmwp-glint lmwp-g818\"></i><i class=\"lmwp-glint lmwp-g819\"></i><i class=\"lmwp-glint lmwp-g820\"></i><i class=\"lmwp-glint lmwp-g821\"></i><i class=\"lmwp-glint lmwp-g822\"></i><i class=\"lmwp-glint lmwp-g823\"></i><i class=\"lmwp-glint lmwp-g824\"></i><i class=\"lmwp-glint lmwp-g825\"></i><i class=\"lmwp-glint lmwp-g826\"></i><i class=\"lmwp-glint lmwp-g827\"></i><i class=\"lmwp-glint lmwp-g828\"></i></div><div class=\"lmwp-spray\"><i class=\"lmwp-drop lmwp-g829\"></i><i class=\"lmwp-drop lmwp-g830\"></i><i class=\"lmwp-drop lmwp-g831\"></i><i class=\"lmwp-drop lmwp-g832\"></i><i class=\"lmwp-drop lmwp-g833\"></i><i class=\"lmwp-drop lmwp-g834\"></i><i class=\"lmwp-drop lmwp-g835\"></i><i class=\"lmwp-drop lmwp-g836\"></i><i class=\"lmwp-drop lmwp-g837\"></i><i class=\"lmwp-drop lmwp-g838\"></i><i class=\"lmwp-drop lmwp-g839\"></i><i class=\"lmwp-drop lmwp-g840\"></i><i class=\"lmwp-drop lmwp-g841\"></i><i class=\"lmwp-drop lmwp-g842\"></i><i class=\"lmwp-drop lmwp-g843\"></i><i class=\"lmwp-drop lmwp-g844\"></i><i class=\"lmwp-drop lmwp-g845\"></i><i class=\"lmwp-drop lmwp-g846\"></i><i class=\"lmwp-drop lmwp-g847\"></i><i class=\"lmwp-drop lmwp-g848\"></i><i class=\"lmwp-drop lmwp-g849\"></i><i class=\"lmwp-drop lmwp-g850\"></i><i class=\"lmwp-drop lmwp-g851\"></i><i class=\"lmwp-drop lmwp-g852\"></i><i class=\"lmwp-drop lmwp-g853\"></i><i class=\"lmwp-drop lmwp-g854\"></i><i class=\"lmwp-drop lmwp-g855\"></i><i class=\"lmwp-drop lmwp-g856\"></i><i class=\"lmwp-drop lmwp-g857\"></i><i class=\"lmwp-drop lmwp-g858\"></i><i class=\"lmwp-drop lmwp-g859\"></i><i class=\"lmwp-drop lmwp-g860\"></i><i class=\"lmwp-drop lmwp-g861\"></i><i class=\"lmwp-drop lmwp-g862\"></i><i class=\"lmwp-drop lmwp-g863\"></i><i class=\"lmwp-drop lmwp-g864\"></i><i class=\"lmwp-drop lmwp-g865\"></i><i class=\"lmwp-drop lmwp-g866\"></i><i class=\"lmwp-drop lmwp-g867\"></i><i class=\"lmwp-drop lmwp-g868\"></i><i class=\"lmwp-drop lmwp-g869\"></i><i class=\"lmwp-drop lmwp-g870\"></i><i class=\"lmwp-drop lmwp-g871\"></i><i class=\"lmwp-drop lmwp-g872\"></i><i class=\"lmwp-drop lmwp-g873\"></i><i class=\"lmwp-mist lmwp-g874\"></i><i class=\"lmwp-mist lmwp-g875\"></i><i class=\"lmwp-mist lmwp-g876\"></i><i class=\"lmwp-mist lmwp-g877\"></i></div></div><div class=\"lmwp-runs\"><i class=\"lmwp-drip lmwp-g878\"></i><i class=\"lmwp-drip lmwp-g879\"></i><i class=\"lmwp-drip lmwp-g880\"></i></div></div>",
                "<div class=\"lmwp-cluster lmwp-g881\"><div class=\"lmwp-angled\"><div class=\"lmwp-incoming\"></div><div class=\"lmwp-body\"><i class=\"lmwp-pool lmwp-g882\"></i><i class=\"lmwp-pool lmwp-g883\"></i><i class=\"lmwp-wet lmwp-g884\"></i><i class=\"lmwp-wet lmwp-g885\"></i><i class=\"lmwp-wet lmwp-g886\"></i><i class=\"lmwp-wet lmwp-g887\"></i><i class=\"lmwp-glint lmwp-g888\"></i><i class=\"lmwp-glint lmwp-g889\"></i><i class=\"lmwp-glint lmwp-g890\"></i><i class=\"lmwp-glint lmwp-g891\"></i><i class=\"lmwp-glint lmwp-g892\"></i><i class=\"lmwp-glint lmwp-g893\"></i><i class=\"lmwp-glint lmwp-g894\"></i><i class=\"lmwp-glint lmwp-g895\"></i><i class=\"lmwp-glint lmwp-g896\"></i><i class=\"lmwp-glint lmwp-g897\"></i><i class=\"lmwp-glint lmwp-g898\"></i><i class=\"lmwp-glint lmwp-g899\"></i><i class=\"lmwp-glint lmwp-g900\"></i><i class=\"lmwp-glint lmwp-g901\"></i><i class=\"lmwp-glint lmwp-g902\"></i><i class=\"lmwp-glint lmwp-g903\"></i><i class=\"lmwp-glint lmwp-g904\"></i><i class=\"lmwp-glint lmwp-g905\"></i><i class=\"lmwp-glint lmwp-g906\"></i><i class=\"lmwp-glint lmwp-g907\"></i><i class=\"lmwp-glint lmwp-g908\"></i><i class=\"lmwp-glint lmwp-g909\"></i><i class=\"lmwp-glint lmwp-g910\"></i></div><div class=\"lmwp-spray\"><i class=\"lmwp-drop lmwp-g911\"></i><i class=\"lmwp-drop lmwp-g912\"></i><i class=\"lmwp-drop lmwp-g913\"></i><i class=\"lmwp-drop lmwp-g914\"></i><i class=\"lmwp-drop lmwp-g915\"></i><i class=\"lmwp-drop lmwp-g916\"></i><i class=\"lmwp-drop lmwp-g917\"></i><i class=\"lmwp-drop lmwp-g918\"></i><i class=\"lmwp-drop lmwp-g919\"></i><i class=\"lmwp-drop lmwp-g920\"></i><i class=\"lmwp-drop lmwp-g921\"></i><i class=\"lmwp-drop lmwp-g922\"></i><i class=\"lmwp-drop lmwp-g923\"></i><i class=\"lmwp-drop lmwp-g924\"></i><i class=\"lmwp-drop lmwp-g925\"></i><i class=\"lmwp-drop lmwp-g926\"></i><i class=\"lmwp-drop lmwp-g927\"></i><i class=\"lmwp-drop lmwp-g928\"></i><i class=\"lmwp-drop lmwp-g929\"></i><i class=\"lmwp-drop lmwp-g930\"></i><i class=\"lmwp-drop lmwp-g931\"></i><i class=\"lmwp-drop lmwp-g932\"></i><i class=\"lmwp-drop lmwp-g933\"></i><i class=\"lmwp-drop lmwp-g934\"></i><i class=\"lmwp-drop lmwp-g935\"></i><i class=\"lmwp-drop lmwp-g936\"></i><i class=\"lmwp-drop lmwp-g937\"></i><i class=\"lmwp-drop lmwp-g938\"></i><i class=\"lmwp-drop lmwp-g939\"></i><i class=\"lmwp-drop lmwp-g940\"></i><i class=\"lmwp-drop lmwp-g941\"></i><i class=\"lmwp-drop lmwp-g942\"></i><i class=\"lmwp-drop lmwp-g943\"></i><i class=\"lmwp-drop lmwp-g944\"></i><i class=\"lmwp-drop lmwp-g945\"></i><i class=\"lmwp-drop lmwp-g946\"></i><i class=\"lmwp-drop lmwp-g947\"></i><i class=\"lmwp-drop lmwp-g948\"></i><i class=\"lmwp-drop lmwp-g949\"></i><i class=\"lmwp-drop lmwp-g950\"></i><i class=\"lmwp-drop lmwp-g951\"></i><i class=\"lmwp-drop lmwp-g952\"></i><i class=\"lmwp-drop lmwp-g953\"></i><i class=\"lmwp-drop lmwp-g954\"></i><i class=\"lmwp-drop lmwp-g955\"></i><i class=\"lmwp-mist lmwp-g956\"></i><i class=\"lmwp-mist lmwp-g957\"></i><i class=\"lmwp-mist lmwp-g958\"></i><i class=\"lmwp-mist lmwp-g959\"></i></div></div><div class=\"lmwp-runs\"><i class=\"lmwp-drip lmwp-g960\"></i><i class=\"lmwp-drip lmwp-g961\"></i></div></div>",
                "<div class=\"lmwp-cluster lmwp-g962\"><div class=\"lmwp-angled\"><div class=\"lmwp-incoming\"></div><div class=\"lmwp-body\"><i class=\"lmwp-pool lmwp-g963\"></i><i class=\"lmwp-pool lmwp-g964\"></i><i class=\"lmwp-pool lmwp-g965\"></i><i class=\"lmwp-pool lmwp-g966\"></i><i class=\"lmwp-wet lmwp-g967\"></i><i class=\"lmwp-wet lmwp-g968\"></i><i class=\"lmwp-wet lmwp-g969\"></i><i class=\"lmwp-wet lmwp-g970\"></i><i class=\"lmwp-wet lmwp-g971\"></i><i class=\"lmwp-glint lmwp-g972\"></i><i class=\"lmwp-glint lmwp-g973\"></i><i class=\"lmwp-glint lmwp-g974\"></i><i class=\"lmwp-glint lmwp-g975\"></i><i class=\"lmwp-glint lmwp-g976\"></i><i class=\"lmwp-glint lmwp-g977\"></i><i class=\"lmwp-glint lmwp-g978\"></i><i class=\"lmwp-glint lmwp-g979\"></i><i class=\"lmwp-glint lmwp-g980\"></i><i class=\"lmwp-glint lmwp-g981\"></i><i class=\"lmwp-glint lmwp-g982\"></i></div><div class=\"lmwp-spray\"><i class=\"lmwp-drop lmwp-g983\"></i><i class=\"lmwp-drop lmwp-g984\"></i><i class=\"lmwp-drop lmwp-g985\"></i><i class=\"lmwp-drop lmwp-g986\"></i><i class=\"lmwp-drop lmwp-g987\"></i><i class=\"lmwp-drop lmwp-g988\"></i><i class=\"lmwp-drop lmwp-g989\"></i><i class=\"lmwp-drop lmwp-g990\"></i><i class=\"lmwp-drop lmwp-g991\"></i><i class=\"lmwp-drop lmwp-g992\"></i><i class=\"lmwp-drop lmwp-g993\"></i><i class=\"lmwp-drop lmwp-g994\"></i><i class=\"lmwp-drop lmwp-g995\"></i><i class=\"lmwp-drop lmwp-g996\"></i><i class=\"lmwp-drop lmwp-g997\"></i><i class=\"lmwp-drop lmwp-g998\"></i><i class=\"lmwp-drop lmwp-g999\"></i><i class=\"lmwp-drop lmwp-g1000\"></i><i class=\"lmwp-drop lmwp-g1001\"></i><i class=\"lmwp-drop lmwp-g1002\"></i><i class=\"lmwp-drop lmwp-g1003\"></i><i class=\"lmwp-drop lmwp-g1004\"></i><i class=\"lmwp-drop lmwp-g1005\"></i><i class=\"lmwp-drop lmwp-g1006\"></i><i class=\"lmwp-drop lmwp-g1007\"></i><i class=\"lmwp-drop lmwp-g1008\"></i><i class=\"lmwp-drop lmwp-g1009\"></i><i class=\"lmwp-drop lmwp-g1010\"></i><i class=\"lmwp-drop lmwp-g1011\"></i><i class=\"lmwp-drop lmwp-g1012\"></i><i class=\"lmwp-drop lmwp-g1013\"></i><i class=\"lmwp-drop lmwp-g1014\"></i><i class=\"lmwp-drop lmwp-g1015\"></i><i class=\"lmwp-drop lmwp-g1016\"></i><i class=\"lmwp-drop lmwp-g1017\"></i><i class=\"lmwp-drop lmwp-g1018\"></i><i class=\"lmwp-drop lmwp-g1019\"></i><i class=\"lmwp-drop lmwp-g1020\"></i><i class=\"lmwp-drop lmwp-g1021\"></i><i class=\"lmwp-drop lmwp-g1022\"></i><i class=\"lmwp-drop lmwp-g1023\"></i><i class=\"lmwp-drop lmwp-g1024\"></i><i class=\"lmwp-drop lmwp-g1025\"></i><i class=\"lmwp-drop lmwp-g1026\"></i><i class=\"lmwp-drop lmwp-g1027\"></i><i class=\"lmwp-mist lmwp-g1028\"></i><i class=\"lmwp-mist lmwp-g1029\"></i><i class=\"lmwp-mist lmwp-g1030\"></i><i class=\"lmwp-mist lmwp-g1031\"></i></div></div><div class=\"lmwp-runs\"><i class=\"lmwp-drip lmwp-g1032\"></i><i class=\"lmwp-drip lmwp-g1033\"></i><i class=\"lmwp-drip lmwp-g1034\"></i></div></div></div><div class=\"lmwp-shade\"></div></div>"
            ].join(''));
        };
        sheet.onerror = function () {
            sheet.onload = null;
            sheet.onerror = null;
            sheet.remove();
        };
        paint.appendChild(sheet);
    }
})();
