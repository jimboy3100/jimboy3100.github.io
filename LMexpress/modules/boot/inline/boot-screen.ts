/* Native owner of the synchronous game boot screen. Preserve startup barriers and timers. */
(function (): void {
    type ScriptState = 'pending' | 'load' | 'error' | 'execution-error';
    interface ScriptObservation {
        required: boolean;
        state: ScriptState;
        path: string;
        /* the URL path without host and query (lmScriptPolicy 'recoverable') */
        pathname: string;
        /* a failed vendor file lib-guard.js downloads again: pending until its verdict (_lmBootRecover) or giveUp */
        awaitingRecovery?: boolean;
        /* the state an acknowledged recovery (_lmBootRecover) replaced: kept for the diagnostics */
        originalFailure?: 'pending' | 'error';
    }
    /* the barrier's counts and the _lmBoot* hooks are page globals (LmBootStatus, runtime-globals.d.ts) */
    interface BootScreenRuntime {
        LM?: {boot?: {initState?: string; requiredFailed?: string}};
        init?: {_lmStubFailed?: boolean};
        lmT?: (key: string, vars?: unknown) => string;
        _lmEngineBootReady?: boolean;
        _lmRunnerAbort?: (() => void) | null;
        _lmErrorListenerReady?: boolean;
        _lmEarlyResources?: Array<{ file: string; tag: string; rel: string; at: number; online: boolean | undefined }>;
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
    boot.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:auto;background:#282a33;color:#bbbbbb;background-size:100vw 100vh;background-position:center;background-repeat:no-repeat;font:15px/1.5 system-ui,sans-serif;display:flex;align-items:center;justify-content:center;transition:opacity .4s;isolation:isolate;overflow:hidden;';
    // Use the player's persisted menu theme; do not request decorative paint assets.
    boot.innerHTML = "<style>#lm-boot,#lm-boot *{box-sizing:border-box}\n#lm-boot .lm-boot-panel{position:relative;text-align:center;width:min(520px,92vw);max-height:100%;overflow:auto;padding:20px 16px;background:var(--lm-boot-panel);border-radius:var(--lm-boot-radius);opacity:var(--lm-boot-opacity);backdrop-filter:var(--lm-boot-blur)}\n#lm-boot .lm-boot-logo{display:block;width:100%;height:auto;margin:0 auto 26px;object-fit:contain}\n#lm-boot .lm-boot-label{font:500 12px/1.5 system-ui,sans-serif;letter-spacing:1.9px;color:var(--lm-boot-muted);margin:0 0 15px}\n#lm-boot .lm-boot-files{width:min(410px,100%);margin:0 auto}\n#lm-boot .lm-boot-track{height:5px;border-radius:var(--lm-boot-small-radius);background:var(--lm-boot-secondary);overflow:hidden}\n#lm-boot .lm-boot-fill{height:100%;width:0;background:var(--lm-boot-accent);border-radius:var(--lm-boot-small-radius);transition:width 80ms linear}\n#lm-boot .lm-boot-count{font:11px/1.5 system-ui,sans-serif;color:var(--lm-boot-muted);margin:10px 0 15px;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}\n#lm-boot .lm-boot-heading{display:flex;justify-content:space-between;font:10px/1.5 system-ui,sans-serif;letter-spacing:1px;color:var(--lm-boot-muted);text-align:start;padding:8px 0 2px}\n#lm-boot .lm-boot-row{height:34px;display:flex;align-items:center;gap:9px;min-width:0;border-bottom:1px solid var(--lm-boot-secondary);font:12px/1.5 ui-monospace,monospace;text-align:start;color:var(--lm-boot-text)}\n#lm-boot .lm-boot-mark{width:15px;flex:none;text-align:center}\n#lm-boot .lm-boot-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1}\n#lm-boot .lm-boot-state{font:10px/1.5 system-ui,sans-serif;flex:none}\n#lm-boot .lm-boot-row[data-state=\"pending\"]{color:var(--lm-boot-pending)}\n#lm-boot .lm-boot-row[data-state=\"load\"],#lm-boot .lm-boot-row[data-state=\"recovered\"]{color:var(--lm-boot-loaded)}\n#lm-boot .lm-boot-row[data-state=\"error\"],#lm-boot .lm-boot-row[data-state=\"execution-error\"]{color:var(--lm-boot-error)}\n#lm-boot .lm-boot-row[data-state=\"empty\"]{visibility:hidden}\n@media(max-height:500px){#lm-boot .lm-boot-logo{width:62%;margin-bottom:8px}#lm-boot .lm-boot-row{height:24px}#lm-boot .lm-boot-heading{padding-top:4px}#lm-boot .lm-boot-count{margin:5px 0}#lm-boot .lm-boot-panel{padding:10px 8px}}\n@media(prefers-reduced-motion:reduce){#lm-boot,#lm-boot .lm-boot-fill{transition:none!important}}</style><div class=\"lm-boot-panel\"><img class=\"lm-boot-logo\" src=\"https://www.legendmod.ml/LMexpress/assets/icons/public-webp/iconmod3.webp\" alt=\"Legend Mod\" width=\"649\" height=\"133\" loading=\"lazy\" decoding=\"async\" fetchpriority=\"low\"><div id=\"lm-boot-text\" class=\"lm-boot-label\" role=\"status\"></div><div class=\"lm-boot-files\"><div class=\"lm-boot-track\" dir=\"ltr\"><div id=\"lm-boot-bar\" class=\"lm-boot-fill\"></div></div><div id=\"lm-boot-file\" class=\"lm-boot-count\" dir=\"ltr\"></div><div class=\"lm-boot-heading\" id=\"lm-boot-pending-heading\"></div><div id=\"lm-boot-pending-0\" class=\"lm-boot-row\" data-state=\"empty\"><span id=\"lm-boot-pending-0-mark\" class=\"lm-boot-mark\"></span><span id=\"lm-boot-pending-0-name\" class=\"lm-boot-name\" dir=\"ltr\"></span><span id=\"lm-boot-pending-0-state\" class=\"lm-boot-state\"></span></div><div id=\"lm-boot-pending-1\" class=\"lm-boot-row\" data-state=\"empty\"><span id=\"lm-boot-pending-1-mark\" class=\"lm-boot-mark\"></span><span id=\"lm-boot-pending-1-name\" class=\"lm-boot-name\" dir=\"ltr\"></span><span id=\"lm-boot-pending-1-state\" class=\"lm-boot-state\"></span></div><div id=\"lm-boot-pending-2\" class=\"lm-boot-row\" data-state=\"empty\"><span id=\"lm-boot-pending-2-mark\" class=\"lm-boot-mark\"></span><span id=\"lm-boot-pending-2-name\" class=\"lm-boot-name\" dir=\"ltr\"></span><span id=\"lm-boot-pending-2-state\" class=\"lm-boot-state\"></span></div><div class=\"lm-boot-heading\" id=\"lm-boot-recent-heading\"></div><div id=\"lm-boot-recent-0\" class=\"lm-boot-row\" data-state=\"empty\"><span id=\"lm-boot-recent-0-mark\" class=\"lm-boot-mark\"></span><span id=\"lm-boot-recent-0-name\" class=\"lm-boot-name\" dir=\"ltr\"></span><span id=\"lm-boot-recent-0-state\" class=\"lm-boot-state\"></span></div><div id=\"lm-boot-recent-1\" class=\"lm-boot-row\" data-state=\"empty\"><span id=\"lm-boot-recent-1-mark\" class=\"lm-boot-mark\"></span><span id=\"lm-boot-recent-1-name\" class=\"lm-boot-name\" dir=\"ltr\"></span><span id=\"lm-boot-recent-1-state\" class=\"lm-boot-state\"></span></div><div id=\"lm-boot-recent-2\" class=\"lm-boot-row\" data-state=\"empty\"><span id=\"lm-boot-recent-2-mark\" class=\"lm-boot-mark\"></span><span id=\"lm-boot-recent-2-name\" class=\"lm-boot-name\" dir=\"ltr\"></span><span id=\"lm-boot-recent-2-state\" class=\"lm-boot-state\"></span></div></div></div>";
    document.documentElement.appendChild(boot);
    const barNode = boot.querySelector<HTMLElement>('#lm-boot-bar');
    const textNode = boot.querySelector<HTMLElement>('#lm-boot-text');
    const fileNode = boot.querySelector<HTMLElement>('#lm-boot-file');
    if (!barNode || !textNode || !fileNode) throw Error('Boot screen: missing generated controls');
    const bar: HTMLElement = barNode, text: HTMLElement = textNode, file: HTMLElement = fileNode;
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
    boot.dir = langN === 6 ? 'rtl' : 'ltr';
    // Match the canonical menu defaults in theme-presets.ts. These values are available
    // before the engine/theme owner loads; never wait for the theme runtime.
    let th: Record<string, unknown> = {};
    /* #269: the theme is a section of the one stored document (lmStore, read here before its owner loads); a theme
     * not moved in yet (or left for its owner's recovery) is still under its old key */
    try {
        let doc: unknown = null;
        try { doc = JSON.parse(localStorage.getItem('lmStore') || 'null') as unknown; } catch (e) { }
        const own = doc && typeof doc === 'object' && Object.prototype.hasOwnProperty.call(doc, 'ogarioThemeSettings') ? (doc as Record<string, unknown>)['ogarioThemeSettings'] : undefined;
        th = bootRecord(own !== undefined ? own : JSON.parse(localStorage.getItem('ogarioThemeSettings') || '{}') as unknown);
    } catch (e) { }
    const themeColor = function (key: string, fallback: string): string {
        const value = th[key];
        return typeof value === 'string' && value.length <= 60 &&
            /^(#[0-9a-f]{3,8}|rgba?\([0-9.,%\s]+\)|[a-z]+)$/i.test(value) &&
            (typeof CSS === 'undefined' || CSS.supports('color', value)) ? value : fallback;
    };
    const themeNumber = function (key: string, lo: number, hi: number, fallback: number): number {
        const raw = th[key];
        if (typeof raw !== 'number' && (typeof raw !== 'string' || !raw.trim())) return fallback;
        const value = Number(raw);
        return isFinite(value) ? Math.min(hi, Math.max(lo, value)) : fallback;
    };
    const panel = themeColor('menuPanelColor', '#282a33');
    const main = themeColor('menuMainColor', '#505a85');
    const ink = themeColor('menuTextColor', '#bbbbbb');
    const buttonText = themeColor('menuBtnTextColor', '#ffffff');
    const rounded = th['hudRoundedCorners'] !== false && th['hudRoundedCorners'] !== 'false';
    boot.style.backgroundColor = panel;
    boot.style.color = ink;
    // Same quoted URL policy as _lmCssUrl: use CSSOM, never inject a saved URL into HTML.
    /* the default menu picture from Legend Mod's own server: Imgur refuses it on agar.io (403), so a saved theme
     * that names its Imgur address gets the same picture from here too */
    const bootImage = 'https://www.legendmod.ml/LMexpress/assets/icons/static/img/menu-bg.webp';
    const savedBg = typeof th['menuBg'] === 'string' ? th['menuBg'].trim() : bootImage;
    const bg = /^https:\/\/i\.imgur\.com\/oNKOdq4\.png$/i.test(savedBg) ? bootImage : savedBg;
    if (bg && !/[\u0000-\u001f\u007f\\]/.test(bg) &&
        (!/^[a-z][a-z0-9+.-]*:/i.test(bg) || /^(?:https?:|blob:|data:image\/)/i.test(bg))) {
        boot.style.backgroundImage = 'url("' + bg.replace(/"/g, '\\"') + '")';
    }
    const themeVars: Record<string, string> = {
        panel, accent: main, text: ink, muted: themeColor('menuTextColor2', '#bbbbbb'),
        secondary: themeColor('menuPanelColor2', '#333642'),
        loaded: themeColor('btn2Color', '#6d728a'), pending: themeColor('btn3Color', '#474b5c'),
        error: themeColor('btn4Color', '#c9302c'),
        radius: rounded ? '10px' : '0px', 'small-radius': rounded ? '5px' : '0px',
        opacity: String(themeNumber('menuOpacity', 0.1, 1, 1)),
        blur: 'blur(' + themeNumber('menuBlur', 0, 8, 0) + 'px)'
    };
    for (const key of Object.keys(themeVars)) boot.style.setProperty('--lm-boot-' + key, themeVars[key]);
    bar.style.background = main;
    const bootMessage = function (key: string, count?: number): string {
        const row = _lmBootMessages[key];
        const value = row ? row[langN - 1] || row[0] : key;
        return count === undefined ? value : value.replace(/\{0\}/g, String(count));
    };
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
    /* lm-script-policy:begin */
    /* #253 ROOT-A10-01: the one declaration of which Legend Mod scripts the page needs. Canonical in the boot
     * screen (modules/boot/inline/boot-screen.ts); LMexpress.ts and the loaders' ordered runner (developers/loader/shared.ts)
     * hold generated copies: node developers/loader/build.js --core, then build-typescript.js --write and build.js.
     * 'required': a failed download fails the boot. 'recoverable': a vendor plugin engine/core/boot/lib-guard.js
     * downloads again (owner decision 2026-12-12): a failed tag waits for that verdict (_lmBootRecover) instead of
     * failing the boot before lib-guard.js runs. 'optional': no gameplay path waits for it, every reader checks
     * what it uses (LM-R01); so is every script outside the Legend Mod hosts and folders. host '': a relative URL. */
    function lmScriptPolicy(host: string, path: string): 'required' | 'recoverable' | 'optional' {
        if (host && !/^(?:www\.)?legendmod\.ml$|^jimboy3100\.github\.io$/i.test(host)) return 'optional';
        if (path.indexOf('/LMexpress/') !== 0 && path.indexOf('/lib/jquery-') !== 0 && !/^\/languages\/lm-(?:i18n|en)\.js$/i.test(path)) return 'optional';
        if (path.indexOf('/LMexpress/addons/') === 0 || path === '/LMexpress/lm_extended_ui.js') return 'optional';
        if (/\/LMexpress\/engine\/(?:skinregistry|skinresolver|quadtree|wasm_quadtree|mergetimer)\.js$/i.test(path)) return 'optional';
        if (/\/LMexpress\/modules\/(?:dyinglight\/dyinglight|ui\/(?:promo|effects|leaderboard-skins|skin-changer|button-hover|copy-tools)|voice\/(?:voice-(?:core|room)|camera-skins)|i18n\/chat-translation|server\/agar-versions|shop\/shop-loader)\.js$/i.test(path)) return 'optional';
        if (/^\/LMexpress\/vendor\/(?:perfect-scrollbar\.jquery|bootstrap-colorpicker|rangeslider|bootstrap-3\.4\.1|toastr|switchery)\.min\.js$/i.test(path)) return 'recoverable';
        return 'required';
    }
    /* lm-script-policy:end */
    var isRequiredBootScript = function (t: HTMLScriptElement): boolean {
        var src = String((t && t.src) || '');
        if (!src || t.async || (t.hasAttribute && t.hasAttribute('data-optional'))) return false;
        try {
            var u = new URL(src, location.href);
            /* a resolved URL without a host (file:, data:) is not the page's own */
            return !!u.hostname && lmScriptPolicy(u.hostname, u.pathname) !== 'optional';
        } catch (e) { return false; }
    };
    /* no verdict by giveUp: a failure waiting for its recovery stands (true: one did) */
    var expireRecoveries = function (): boolean {
        var expired = false;
        scripts.forEach(function (r) {
            if (r.awaitingRecovery && r.state === 'pending') { r.awaitingRecovery = false; r.state = 'error'; expired = true; }
        });
        return expired;
    };
    var bootState = function () { return w.LM && w.LM.boot; };
    var bootInitFailed = function () {
        var state = bootState();
        return !!((state && (state.initState === 'failed' || state.requiredFailed)) || (w.init && w.init._lmStubFailed));
    };
    var observe = function (t: HTMLScriptElement): void {
        if (!t || !t.src || scripts.has(t)) return;
        var path = name(t.src), pathname = '';
        try {
            var u = new URL(t.src, location.href);
            if (/^https?:$/.test(u.protocol)) { path = /^(?:www\.)?legendmod\.ml$|^jimboy3100\.github\.io$|^delt\.io$|^connect\.facebook\.net$/i.test(u.hostname) ? u.hostname + u.pathname : u.hostname; pathname = u.pathname; }
            else path = u.protocol;
        } catch (e) { path = 'unknown'; }
        scripts.set(t, { required: isRequiredBootScript(t), state: 'pending', path: path, pathname: pathname });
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
        if ((counts.reason === 'required-resources-pending' || !stage) && missedLoadsReady(counts)) {
            if (!stage) counts.stage = 'ready';
            counts.reason = '';
        }
        w._lmBootStatus = counts;
        return counts;
    };
    var missedLoadsReady = function (counts: LmBootStatus): boolean {
        return (parsed || document.readyState === 'interactive' || document.readyState === 'complete') &&
            !counts.failed && !counts.executionFailed && !counts.queued && !bootInitFailed() &&
            counts.loaded === 0 && counts.pending > 0 && counts.initState === 'ready' &&
            counts.menuPresent && w._lmEngineBootReady === true;
    };
    var ready = function (counts: LmBootStatus): boolean {
        var state = bootState();
        return !counts.failed && !counts.executionFailed && (!counts.pending || missedLoadsReady(counts)) && !counts.queued && !bootInitFailed() && !!state && state.initState === 'ready' && counts.menuPresent;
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
        const loadedLabel = bootMessage('boot.resourceLoaded');
        const pendingLabel = bootMessage('boot.resourcePending');
        const errorLabel = bootMessage('boot.resourceError');
        const executionLabel = bootMessage('boot.resourceExecutionError');
        const recoveredLabel = bootMessage('boot.resourceRecovered');
        const put = function (row: Row, path: string, state: string, mark: string, label: string): void {
            if (row.row && row.row.dataset['state'] !== state) row.row.dataset['state'] = state;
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
        const activeLabel = failures ? bootMessage('boot.resourcesAttention') : bootMessage('boot.resourcesWaiting');
        setText(pendingHeading, activeLabel + '  ' + (counts.pending + failures));
        setText(recentHeading, bootMessage('boot.resourcesRecent') + '  ' + counts.loaded);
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
        if (counts.stage === 'initializing') setText(text, bootMessage('boot.initializingClient'));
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
        try { if (typeof w._lmRunnerAbort === 'function') w._lmRunnerAbort(); } catch (e) { }
        renderStallUi(cur, false);
    };
    var onLoad = function (e: Event): void {
        var t = e.target;
        if (gone || !scriptTag(t) || !t.src || (e.type !== 'load' && e.type !== 'error')) return;
        observe(t);
        var r = scripts.get(t);
        if (!r || r.state !== 'pending' || r.awaitingRecovery) return;
        if (e.type === 'error' && !stuck && r.required && lmScriptPolicy('', r.pathname) === 'recoverable') r.awaitingRecovery = true;
        else r.state = e.type;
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
    var onEarlyResource = function (e: Event): void {
        if (w._lmErrorListenerReady) {
            document.removeEventListener('error', onEarlyResource, true);
            return;
        }
        var ev = e as Event & { message?: unknown };
        if (!ev || ev.message) return;
        var t = ev.target as (Element & { src?: unknown; href?: unknown; rel?: unknown; tagName?: unknown }) | null;
        if (!t || t === (w as unknown) || typeof t.tagName !== 'string') return;
        var file = typeof t.src === 'string' ? t.src : typeof t.href === 'string' ? t.href : '';
        if (!file) return;
        var list = w._lmEarlyResources || (w._lmEarlyResources = []);
        if (list.length >= 64) return;
        var low = t.tagName.toLowerCase();
        var rel = low === 'link' && typeof t.rel === 'string' ? t.rel : low;
        list.push({
            file: file,
            tag: t.tagName,
            rel: rel,
            at: Date.now(),
            online: typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : undefined
        });
    };
    if (!w._lmErrorListenerReady) document.addEventListener('error', onEarlyResource, true);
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
    /* ok false: the recovery of srcPath failed, a failure waiting for it (awaitingRecovery) stands */
    w._lmBootRecover = function (srcPath: string, ok?: boolean): boolean {
        if (gone || fatalStuck || !srcPath) return false;
        snapshot();
        var changed = false;
        scripts.forEach(function (r, t) {
            var cleanS = String((t && t.src) || '').split(/[?#]/)[0];
            if (!(cleanS.slice(-srcPath.length) === srcPath || r.path.slice(-srcPath.length) === srcPath)) return;
            if (ok === false) {
                if (r.awaitingRecovery && r.state === 'pending') { r.awaitingRecovery = false; r.state = 'error'; changed = true; }
                return;
            }
            if (r.state !== 'load' && r.state !== 'execution-error') {
                r.originalFailure = r.awaitingRecovery ? 'error' : r.state;
                r.awaitingRecovery = false;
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
        text.textContent = counts.failed > 0 ? bootMessage('boot.failed', counts.failed) : bootMessage('boot.stalled');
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
        btn.textContent = bootMessage('boot.reload');
        btn.style.cssText = 'pointer-events:auto;cursor:pointer;margin-top:14px;padding:6px 22px;border:0;border-radius:var(--lm-boot-small-radius);font:inherit;color:' + buttonText + ';background:' + main + ';';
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
        if (expireRecoveries()) counts = snapshot();
        fatalStuck = !!(counts.failed || counts.executionFailed || bootInitFailed());
        counts = snapshot(fatalStuck ? 'failed' : 'stalled');
        if (wait !== null) clearInterval(wait); wait = null;
        if (maxTimer !== null) clearTimeout(maxTimer); maxTimer = null;
        if (fatalStuck) {
            clearTimersAndListeners();
            scripts.clear();
            try { if (typeof w._lmRunnerAbort === 'function') w._lmRunnerAbort(); } catch (e) { }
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
})();
