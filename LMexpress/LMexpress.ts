/* Legend Express v1.96 by Jimboy3100 (email:jimboy3100@hotmail.com)
 *
 * Thin bootloader for LMexpress/modules/.
 * Preserves synchronous window.init(modVersion, loaderName) contract required by
 * LMexpress.user.js, extension/content.js, and play.html.
 *
 * - When boot/init.js has already loaded (a page that loads the modules itself, or a second load of this
 *   file), it runs LM.boot.runImmediateStartup() immediately.
 * - On play.html (no static module <script> tags), it synchronously exposes a queueing
 *   window.init(), loads the domain modules in strict dependency order (async = false),
 *   and boot/init.js completes startup + drains any queued init() call.
 */
(function () {
    'use strict';

    var MODULES: (string | [string, LmLoadFlag?])[] = [
        'utils/_namespace.js',
        'utils/html-escape.js',
        'utils/clipboard.js',
        'utils/css-color.js',
        'utils/object.js',
        'utils/inject.js',
        'auth/auth.js',
        'i18n/i18n-bridge.js',
        'i18n/chat-translation.js',
        'boot/premium.js',
        'boot/boot-state.js',
        'boot/version.js',
        'skins/skin-utils.js',
        'theme/hud-bg.js',
        'theme/theme-data.js',
        'theme/theme-sync.js',
        'theme/ui-kit.js',
        'theme/modal-chrome.js',
        'dyinglight/dyinglight.js',
        'ui/menu.js',
        'ui/panel-toggles.js',
        'ui/leaderboard-skins.js',
        'ui/skin-changer.js',
        'ui/button-hover.js',
        'ui/promo.js',
        'ui/effects.js',
        'ui/copy-tools.js',
        'ui/mini-scripts.js',
        'chat/chat-media.js',
        'chat/chat-panel-toggles.js',
        'chat/chat-commands.js',
        'chat/chat-emphasis.js',
        'chat/chat-embeds.js',
        'voice/voice-core.js',
        'voice/voice-room.js',
        'voice/camera-skins.js',
        'server/snez-api.js',
        'server/snez-relay.js',
        'server/server-search.js',
        'server/auto-join.js',
        'server/agar-versions.js',
        'ui/hud-logs.js',
        'settings/settings-io.js',
        'settings/settings-ui.js',
        'settings/cloud-settings.js',
        'admin/ban-system.js',
        'admin/admin.js',
        'shop/shop-loader.js',
        'boot/dom-setup.js',
        'boot/event-bindings.js',
        'boot/init.js'
    ];

    if (window._lmBootInitLoaded && window.LM && window.LM.boot && typeof window.LM.boot.runImmediateStartup === 'function') {
        window.LM.boot.runImmediateStartup();
        return;
    }

    if (window._lmExpressBooting || markRequiredFailure('', true)) return;
    window._lmExpressBooting = true;
    window._lmBootLoaderQueued = true;

    if (typeof window.init !== 'function') {
        window.init = function (modVersion: string, loaderName?: string) {
            window._lmPendingInitArgs = [modVersion, loaderName];
        };
        /* a stand-in until modules/boot/init.js replaces it: the loaders' init call (developers/loader/shared.js
         * lmxAddInitCall) reports the mod started only once the real init is there, missing when that file failed */
        window.init._lmStub = true;
    }

    /* lm-loader bootstrap (begin): generated region, edit it only in engine/core/loader/feature-loaders.ts;
     * node developers/loader/build.js --core copies it into every public loader (LMexpress,
     * lm_extended_ui, engine/ogario.v4) and loader-contract.js fails on a hand-edited copy.
     * Each of them can be the first Legend Mod file a page, userscript or extension loads, so none can
     * wait for a shared file: the first one to run installs window._lmLoader, the others use it. */
    var L = window._lmLoader || (window._lmLoader = {
        /* folder of the running loader (ver: always '', no version query on any URL): document.currentScript
         * when its file name matches re, else the last <script> that does, else dflt */
        self: function (re, dflt) {
            var src = dflt, cs = document.currentScript, all = document.scripts || [], i = all.length, u;
            if (cs && 'src' in cs && re.test(cs.src || '')) src = cs.src;
            else while (i--) if (re.test(all[i].src || '')) { src = all[i].src; break; }
            try { u = new URL(src, location.href); } catch (e) { u = new URL(dflt); }
            return { dir: u.origin + u.pathname.replace(/[^/]*$/, ''), ver: '' };
        },
        /* one <script>; ordered ones (async = false) run in the order they were added */
        script: function (src, ordered, onload, onerror) {
            var s = document.createElement('script');
            s.charset = 'utf-8';
            s.async = !ordered;
            s.onload = onload || null;
            s.onerror = onerror || null;
            s.src = src;
            (document.head || document.documentElement).appendChild(s);
            return s;
        },
        /* ordered scripts base + path + ver for each path or [path, flag] (skipped while
         * window[flag] is set); returns the added ones by path */
        add: function (base, list, ver) {
            var out: Record<string, HTMLScriptElement> = {};
            for (var i = 0; i < list.length; i++) {
                var item = list[i], p = typeof item === 'string' ? item : item[0], f = typeof item === 'string' ? undefined : item[1];
                if (!(f && window[f])) out[p] = this.script(base + p + ver, true);
            }
            return out;
        }
    });
    /* lm-loader bootstrap (end) */
    var me = L.self(/\/LMexpress\.js(?:[?#]|$)/i, 'https://www.legendmod.ml/LMexpress/LMexpress.js');
    /* The optional MODULES (lmScriptPolicy below): dyinglight, promo and effects; Legend Voice (MODULES is its one
     * load path, play.html has no static tag for it, every caller checks LM.voice; #246: voice-core.js is its shared
     * engine, also of the standalone page /voice/, and voice-room.js stays off without it); #245 live camera skins
     * (an adapter of voice-core.js with its own relay connection); and the extras every reader checks (init.js:
     * findUserLang, startTranslating and LM.ui.bluebtns; hud-logs.js: LM.ui.fakeSkinReport; app-visual-controls.js:
     * tcm2; proto-account.js and the shop: _lmAddAgarVersion, AgarVersionDestinations and agarversionDestinations;
     * the shop buttons and the shop hub: BeforeSpecialDeals and BeforeLegendmodShop) */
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
    /* lm-required-failure:begin */
    /* generated region: edit it only in engine/core/loader/feature-loaders.ts, then build.js --core */
    function markRequiredFailure(path: string, checkOnly?: boolean): boolean {
        var curBoot = window.LM && window.LM.boot, bs = window._lmBootStatus;
        var rootEl = typeof document !== 'undefined' ? document.documentElement : null;
        var rootMissing = !!(rootEl && typeof rootEl.getAttribute === 'function' && rootEl.getAttribute('data-lmx-init') === 'missing');
        if (checkOnly && !rootMissing && !(curBoot && (curBoot.requiredFailed || curBoot.initState === 'failed')) &&
            !(bs && (bs.stage === 'failed' || bs.stage === 'stalled' || (bs.failed || 0) > 0 || (bs.executionFailed || 0) > 0))) return false;
        var LM: LmModules = window.LM = window.LM || {};
        var boot: LmBoot = LM.boot = LM.boot || {};
        if (path && !boot.requiredFailed) boot.requiredFailed = path;
        boot.initState = 'failed';
        var reason = rootMissing && rootEl && typeof rootEl.getAttribute === 'function' ? rootEl.getAttribute('data-lmx-init-reason') : '';
        if (!boot.initError) boot.initError = path ? ('Required module failed to load: ' + path) : ('Page boot failure: ' + (reason || (bs && (bs.reason || bs.stage)) || 'failed'));
        if (window.init && window.init._lmStub) window.init._lmStubFailed = true;
        return true;
    }
    /* lm-required-failure:end */
    if (markRequiredFailure('', true)) return;
    var added: Record<string, HTMLScriptElement>;
    try { added = L.add(me.dir + 'modules/', MODULES, me.ver); }
    catch (e) {
        markRequiredFailure('LMexpress.js');
        console.error('[LM] Application batch scheduling failed:', e);
        return;
    }
    MODULES.forEach(function (entry) {
        var path = typeof entry === 'string' ? entry : entry[0];
        if (lmScriptPolicy('', '/LMexpress/modules/' + path) === 'optional') return;
        var tag = added[path];
        if (!tag || typeof tag.addEventListener !== 'function') return;
        var cleanup = function () {
            if (typeof tag.removeEventListener === 'function') {
                tag.removeEventListener('load', onLoad);
                tag.removeEventListener('error', onError);
            }
        };
        var onLoad = function () {
            cleanup();
            /* These synchronous exports are mandatory; a load event alone is not registration. */
            var boot = window.LM && window.LM.boot;
            if ((path === 'boot/dom-setup.js' && (!boot || typeof boot.buildDom !== 'function')) ||
                (path === 'boot/event-bindings.js' && (!boot || typeof boot.bindEvents !== 'function')) ||
                (path === 'boot/init.js' && (!boot || typeof boot.init !== 'function' || window.init !== boot.init || typeof boot.runImmediateStartup !== 'function'))) {
                markRequiredFailure(path);
            }
        };
        var onError = function () { cleanup(); markRequiredFailure(path); };
        tag.addEventListener('load', onLoad);
        tag.addEventListener('error', onError);
    });
})();
