// @ts-check
/* Legend Mod — Shared Modal Chrome, Theme Palette, Escaping & Overlay Routing.
 *
 * Consolidates shared UI/theme helpers previously duplicated across
 * lm_extended_ui.js and storefront modals:
 *   - getModalTheme() (using getShopTheme / lmThemeEffective + compat aliases)
 *   - ensureModalCSS() (window._lmEnsureModalCSS, invokes lmUiKit + #lm-extended-ui-styles)
 *   - createModalOverlay(), createStoreHeader(), formatPrice(), getWalletBalances()
 *   - closeModalOverlay(): the one idempotent close / dispose route of a modal window (#232 ARCH-05)
 *   - disposeModalOverlays(): every window of an id through that route, one window per id (#232 ARCH-R01)
 *   - restoreWhenPurchaseSettled() (window._lmRestoreWhenPurchaseSettled)
 *   - Global .lm-modal-overlay backdrop click + Escape close routing
 *   - trapFocus(): Tab / Shift+Tab kept inside a modal window (LM.ui.trapFocus)
 */
(function () {
    'use strict';
    if (window._lmModalChromeLoaded) return;
    window._lmModalChromeLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.theme = LM.theme || {};
    LM.ui    = LM.ui    || {};

    /* the translation helper, taken by name from its owner (i18n/i18n-bridge.js loads before this file
     * in every list that has it, developers/tests/helperowners.js) */
    var ur: typeof _lmUR = window._lmUR || String;

    /* ---- Soft-purchase settle poller ------------------------------------ */

    /** @param {unknown} purchaseId passed on to _lmHasPendingSoftPurchase @param {() => void} restore */
    function restoreWhenPurchaseSettled(purchaseId: unknown, restore: () => void) {
        var started = Date.now();
        var timer = setInterval(function () {
            var pending = typeof window._lmHasPendingSoftPurchase === 'function' &&
                window._lmHasPendingSoftPurchase(purchaseId);
            if (!pending || Date.now() - started > 30000) {
                clearInterval(timer);
                try { restore(); } catch (e) { }
            }
        }, 500);
    }

    LM.ui.restoreWhenPurchaseSettled = restoreWhenPurchaseSettled;
    window._lmRestoreWhenPurchaseSettled = restoreWhenPurchaseSettled;

    /* ---- Canonical theme palette for modals ----------------------------- */

    /** @returns {LmModalTheme} */
    function getModalTheme(): LmModalTheme {
        var ds = (typeof window.lmThemeEffective === 'function' && window.lmThemeEffective()) ||
                 window.defaultSettings || {};
        /* getShopTheme(): the shop's theme (shop config, untyped), colour strings by key */
        /** @type {Partial<LmShopTheme> & { bg?: string, panelBg?: string, tc1?: string, cardBg?: string, border?: string }} */
        var external: Partial<LmShopTheme> & { bg?: string, panelBg?: string, tc1?: string, cardBg?: string, border?: string } = {};

        if (typeof window.getShopTheme === 'function') {
            try { external = window.getShopTheme() || {}; }
            catch (themeError) {
                console.warn('[LM UI] getShopTheme() failed:', themeError);
                external = {};
            }
        }

        /** @type {LmShopTheme} */
        var base: LmShopTheme = {
            mc:  external.mc  || ds.menuMainColor    || '#01d9cc',
            pc:  external.pc  || external.bg          || ds.menuPanelColor  || '#00243e',
            pc2: external.pc2 || external.panelBg     || ds.menuPanelColor2 || '#002f52',
            tc:  external.tc  || external.tc1         || ds.menuTextColor   || '#ffffff',
            tc2: external.tc2 || ds.menuTextColor2    || '#8096a7',
            b1:  external.b1  || ds.btn1Color         || '#018cf6',
            b1h: external.b1h || ds.btn1Color2        || '#0176ce',
            b2:  external.b2  || ds.btn2Color         || '#00b9e8',
            b3:  external.b3  || ds.btn3Color         || '#8d5fe6',
            b4:  external.b4  || ds.btn4Color         || '#bf00aa',
            b4h: external.b4h || ds.btn4Color2        || '#a80096',
            btc: external.btc || ds.menuBtnTextColor  || '#ffffff'
        };

        /* Compatibility aliases for storefront renderers (added to the same object) */
        return Object.assign(base, {
            bg:      external.bg      || base.pc,
            panelBg: external.panelBg || base.pc2,
            cardBg:  external.cardBg  || base.pc,
            tc1:     external.tc1     || base.tc,
            border:  external.border  || 'rgba(255,255,255,0.12)'
        });
    }

    LM.theme.getModalTheme = getModalTheme;

    /* ---- Wallet & price formatting helpers ------------------------------ */

    function getWalletBalances() {
        var u = (LM.auth && typeof LM.auth.getAppUser === 'function' && LM.auth.getAppUser()) ||
                (window.application && window.application.user) ||
                (window.legendmod && window.legendmod.user) || {};
        return {
            dna:      u.dna !== undefined && u.dna !== null ? Number(u.dna) || 0 : (Number(window.userDna) || 0),
            coins:    u.coins !== undefined && u.coins !== null ? Number(u.coins) || 0 : (Number(window.userCoins) || 0),
            trophies: u.trophy !== undefined && u.trophy !== null ? Number(u.trophy) || 0 : (Number(u['trophies']) || 0)
        };
    }

    /** @param {unknown} price @param {string} [currency] @param {string} [fallbackText] @returns {string} */
    function formatPrice(price: unknown, currency?: string, fallbackText?: string): string {
        if (price !== null && price !== undefined) {
            if (typeof window.formatAgarCurrency === 'function') {
                return window.formatAgarCurrency(price, currency);
            }
            return String(price) + (currency ? (' ' + currency) : '');
        }
        return fallbackText !== undefined ? fallbackText : '';
    }

    LM.theme.getWalletBalances = getWalletBalances;
    LM.theme.formatPrice       = formatPrice;

    /* ---- Shared Modal CSS Injection ------------------------------------- */

    function ensureModalCSS() {
        if (typeof window.lmUiKit === 'function') window.lmUiKit();
        if (document.getElementById('lm-extended-ui-styles')) return;

        var style = document.createElement('style');
        style.id = 'lm-extended-ui-styles';
        style.textContent = // i18n-ok: stylesheet CSS only, no UI text
            '.lm-modal-overlay{' +
                'position:fixed;top:0;left:0;width:100vw;height:100vh;' +
                'background:rgba(0,5,15,0.75);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);' +
                'z-index:999990;display:flex;align-items:center;justify-content:center;' +
                'animation:lmFadeIn 0.25s ease-out;' +
            '}' +
            '@keyframes lmFadeIn{from{opacity:0;transform:scale(0.96)}to{opacity:1;transform:scale(1)}}' +
            '@keyframes spin{to{transform:rotate(360deg)}}' +
            '.lm-modal-overlay .lm-modal-container{' + // i18n-ok: CSS selector/rules only
                'width:620px;max-width:94vw;max-height:85vh;' +
                'border-radius:var(--lm-radius,6px) !important;box-shadow:0 8px 32px rgba(0,0,0,0.5);' +
                'border:1px solid var(--lm-pc2,rgba(255,255,255,0.12)) !important;' +
                'border-top:3px solid var(--lm-mc,#01d9cc) !important;' +
                /* #198: the main menu panel's look (Themes' menu picture over the panel colour, ui-kit.js
                 * --lm-w-bg) over the plain panel colour the stores, leagues and profile put inline */
                'background:var(--lm-w-bg,var(--lm-pc,#00243e)) !important;' +
                'display:flex;flex-direction:column;overflow:hidden;' +
                'font-family:var(--lm-hud-font,\'Ubuntu\',\'Inter\',sans-serif);' +
            '}' +
            '.lm-modal-header{' +
                'padding:10px 20px 8px;display:flex;align-items:center;justify-content:space-between;' +
                'border-bottom:1px solid var(--lm-pc2,rgba(255,255,255,0.1));' +
                /* #200: the title bar of the windows (ui-kit.js --lm-w-head): panel colour 2 fading into
                 * the window, so the menu picture shows through as on the other windows */
                'background:var(--lm-w-head,linear-gradient(180deg,var(--lm-pc2,#002f52) 0%,var(--lm-pc,#00243e) 100%));' +
            '}' +
            '.lm-modal-title{' +
                'font-size:16px;font-weight:700;display:flex;align-items:center;gap:10px;' +
                'letter-spacing:1px;text-transform:uppercase;color:var(--lm-mc,#01d9cc);' +
            '}' +
            '.lm-modal-close{' +
                'background:rgba(255,255,255,0.05);border:none;color:var(--lm-tc2,#8096a7);' +
                'width:28px;height:28px;border-radius:var(--lm-radius-s,4px);font-size:18px;cursor:pointer;' +
                'transition:all 0.2s;display:flex;align-items:center;justify-content:center;font-weight:400;line-height:1;' +
            '}' +
            '.lm-modal-close:hover{background:rgba(255,255,255,0.12);color:var(--lm-tc,#fff);}' +
            '.lm-modal-body{padding:20px;overflow-y:auto;flex:1;}' +
            '.lm-modal-body::-webkit-scrollbar{width:6px;}' +
            '.lm-modal-body::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.2);border-radius:var(--lm-radius,6px);}' +
            '.lm-modal-footer{' +
                'padding:10px 20px;border-top:1px solid var(--lm-pc2,rgba(255,255,255,0.1));' +
                'display:flex;align-items:center;justify-content:center;gap:8px;' +
            '}' +
            '.lm-league-card{' +
                'display:flex;align-items:center;justify-content:space-between;padding:12px 16px;margin-bottom:8px;' +
                'border-radius:var(--lm-radius,6px);background:rgba(255,255,255,0.04);' +
                'border:1px solid rgba(255,255,255,0.06);transition:transform 0.15s,background 0.15s;' +
            '}' +
            '.lm-league-card:hover{background:rgba(255,255,255,0.08);transform:translateX(4px);}' +
            '.lm-rank-badge{width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;}' +
            '.lm-rank-1{background:linear-gradient(135deg,#ffd700,#ffaa00);color:#000;box-shadow:0 0 10px rgba(255,215,0,0.5);}' +
            '.lm-rank-2{background:linear-gradient(135deg,#e0e0e0,#9e9e9e);color:#000;}' +
            '.lm-rank-3{background:linear-gradient(135deg,#cd7f32,#8c531b);color:#fff;}' +
            '.lm-rank-other{background:rgba(255,255,255,0.1);color:#aaa;}' +
            '.lm-friend-card{' +
                'display:flex;align-items:center;justify-content:space-between;padding:12px 16px;margin-bottom:8px;' +
                'border-radius:var(--lm-radius,6px);background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.06);' +
            '}' +
            '.lm-status-dot{width:10px;height:10px;border-radius:50%;display:inline-block;margin-right:8px;}' +
            '.lm-status-online{background:#00ff88;box-shadow:0 0 8px #00ff88;}' +
            '.lm-status-offline{background:#ff3355;}' +
            '#br-hud-banner{' +
                'position:fixed;top:20px;left:50%;transform:translateX(-50%);z-index:99990;padding:10px 24px;pointer-events:none;' +
                'border-radius:30px;background:rgba(20,0,10,0.85);border:2px solid #ff2255;' +
                'box-shadow:0 0 20px rgba(255,34,85,0.4);color:#ffffff;font-weight:700;font-size:15px;' +
                'letter-spacing:1px;display:none;align-items:center;gap:10px;animation:lmPulseBR 2s infinite ease-in-out;' +
            '}' +
            '@keyframes lmPulseBR{0%,100%{box-shadow:0 0 15px rgba(255,34,85,0.4);}50%{box-shadow:0 0 30px rgba(255,34,85,0.8);}}' +
            '.lm-stats-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:12px;}' +
            '.lm-stat-card{' +
                'padding:16px;border-radius:var(--lm-radius,6px);background:rgba(255,255,255,0.04);' +
                'border:1px solid rgba(255,255,255,0.08);display:flex;flex-direction:column;' +
                'align-items:center;justify-content:center;text-align:center;' +
            '}' +
            '.lm-stat-value{font-size:22px;font-weight:800;margin-top:6px;}' +
            '.lm-stat-label{font-size:12px;opacity:0.7;text-transform:uppercase;letter-spacing:0.5px;}' +
            '#profile .agario-profile-panel .agario-exp-bar{margin-left:0 !important;transform:none !important;}';
        (document.head || document.documentElement).appendChild(style);
    }

    /*
     * #232 ARCH-05: the one close / dispose route of a modal window (an .lm-modal-overlay or another window root).
     * Replacement by id, Esc, the backdrop, the store header's close and the account reset (agar-auth.js) all close
     * through it. A window with a close callback (_lmCloseCallback, e.g. the league dialogs: their focus trap,
     * timers, disposer and focus return) is closed by that callback, once: a second close of the same element, also
     * one asked from inside its callback, does nothing. A callback that throws is logged and its window removed. A
     * window without one is removed (the plain ones release their own state when taken off the page). dispose: the
     * element is taken off the page in any case (a callback that keeps it, a confirmation, does not keep it then).
     * Only this element is touched: a window its callback opens again (the same id) stays, and this one is then taken
     * off the page when its callback returns (one window per id, #232 ARCH-R01: see disposeModalOverlays).
     * Returns false when there was nothing to close (no element, already closed or closing).
     */
    /* the windows whose close callback runs; true once a newer window of the same id was opened from inside that
     * callback (disposeModalOverlays met it): it is taken off the page when the callback returns */
    var closingOverlays = new WeakMap<HTMLElement, boolean>();
    function closeModalOverlay(el: (HTMLElement & { _lmCloseCallback?: (why: string) => void }) | null | undefined, why?: string, dispose?: boolean): boolean {
        if (!el || closingOverlays.has(el)) return false;
        var callback = el._lmCloseCallback;
        if (typeof callback !== 'function') {
            if (el.isConnected === false) return false;
            el.remove();
            return true;
        }
        closingOverlays.set(el, false);
        var failed = false;
        try {
            callback.call(el, why || 'close');
        } catch (closeError) {
            failed = true;
            console.error('[LM MODAL] Close callback failed:', closeError);
        }
        if (failed || dispose || closingOverlays.get(el) === true || !el.isConnected) {
            /* closed (or disposed, or superseded by a reopen): its callback is not run again by a later close */
            if (el._lmCloseCallback === callback) delete el._lmCloseCallback;
            if (el.isConnected !== false) el.remove();
        } else {
            /* the callback kept its window open (a confirmation): a later close asks it again */
            closingOverlays.delete(el);
        }
        return true;
    }

    /*
     * #232 ARCH-R01: one window per id. Takes every window of this id off the page through the close route (dispose:
     * each one's close callback once). Replacement (createModalOverlay) and the account reset (agar-auth.js) use it.
     * A window that a retired window's close callback opens synchronously under the same id is retired too, so after
     * a replacement the caller's new window (the one createModalOverlay returns) is the only one of the id, and after
     * a reset none is left for the next account. Called from inside a close callback of a window of this id (the
     * callback reopens its window): that closing window is superseded (taken off when its callback returns) and the
     * reopened one stays. Bounded, no recursion: a nested call stops at the window whose close runs; after
     * MODAL_RETIRE_MAX callbacks a window that keeps reopening is removed without its callback (logged).
     * Returns how many windows were taken off.
     * #232 ARCH-R03: a callback that reopens its window more than once (two createModalOverlay calls, or another open
     * path that ends in one) leaves only the latest: the earlier reopens of that closing window (reopenedDuring) are
     * retired through their own callbacks, once each, when the next one is made, also when such a retired one reopens
     * again. The bound (MODAL_RETIRE_MAX) removes a window without its callback, so the resources its callback owns
     * stay held: no consumer's close callback opens its own id again (the league dialogs' onClose only closes the
     * other league windows), so only a faulty callback that reopens without end meets it, and it is logged.
     */
    var MODAL_RETIRE_MAX = 8;
    /* the windows createModalOverlay made while a window of the same id was closing (its callback reopened it) */
    var reopenedDuring = new WeakMap<HTMLElement, HTMLElement[]>();
    var lastClosingMet: HTMLElement | null = null;
    function disposeModalOverlays(id: string, why?: string): number {
        var n = 0;
        var met: HTMLElement | null = null;
        function retire(w: HTMLElement & { _lmCloseCallback?: (why: string) => void }) {
            if (n < MODAL_RETIRE_MAX) {
                closeModalOverlay(w, why || 'replace', true);
            } else {
                if (n === MODAL_RETIRE_MAX) console.warn('[LM MODAL] ' + id + ': a close callback keeps reopening its window; removed without it');
                delete w._lmCloseCallback;
                if (w.isConnected !== false) w.remove();
            }
            n++;
        }
        var el = document.getElementById(id) as (HTMLElement & { _lmCloseCallback?: (why: string) => void }) | null;
        while (el) {
            if (closingOverlays.has(el)) {
                /* its close callback runs (further up this stack): the window opened now replaces it */
                if (el.isConnected !== false) closingOverlays.set(el, true);
                /* ARCH-R03: and the windows that callback reopened before this one: the latest reopen owns the id
                 * (one a retired reopen opens again joins the list and is retired too, within the bound) */
                var earlier = reopenedDuring.get(el);
                while (earlier && earlier.length) retire(earlier.shift() as HTMLElement);
                met = el;
                break;
            }
            retire(el);
            var next = document.getElementById(id) as (HTMLElement & { _lmCloseCallback?: (why: string) => void }) | null;
            if (next === el) break; /* it could not be taken off the page */
            el = next;
        }
        /* createModalOverlay reads it right after this call (a nested call set its own before) */
        lastClosingMet = met;
        return n;
    }

    /* #266 FX-UI-21: who waits for the windows to leave (the config popup queue: no popup over a window the player
     * uses) is told by the owner of those windows. Every .lm-modal-overlay is made by createModalOverlay (#266
     * FX-UI-18) and is a child of <body>: while someone waits, one observer sees <body>'s children leave and these
     * windows' style, class or hidden change (a window hidden, not removed, frees the wait too); the waiting code
     * asks again, once per batch of changes (a microtask). Nothing runs while nobody waits. The queue had its own
     * observer of every attribute in the whole page for it. */
    class LmOverlayWatch {
        private readonly fns: Array<() => void> = [];
        private mo: MutationObserver | null = null;
        private queued = false;
        /* fn runs after a change; the returned function ends the watch (idempotent) */
        watch(fn: () => void): () => void {
            this.fns.push(fn);
            this.start();
            var done = false;
            return (): void => {
                if (done) return;
                done = true;
                var i = this.fns.indexOf(fn);
                if (i >= 0) this.fns.splice(i, 1);
                if (!this.fns.length && this.mo) { this.mo.disconnect(); this.mo = null; this.queued = false; }
            };
        }
        adopt(el: HTMLElement): void {
            if (this.mo) this.mo.observe(el, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
        }
        private start(): void {
            if (this.mo || typeof MutationObserver !== 'function' || !document.body) return;
            var mo = this.mo = new MutationObserver((): void => { this.changed(); });
            mo.observe(document.body, { childList: true });
            var open = document.body.children;
            for (var i = 0; i < open.length; i++) if (open[i]!.classList.contains('lm-modal-overlay')) this.adopt(open[i] as HTMLElement);
        }
        private changed(): void {
            if (this.queued) return;
            this.queued = true;
            Promise.resolve().then((): void => {
                if (!this.queued) return;
                this.queued = false;
                this.fns.slice().forEach(function (f) { try { f(); } catch (e) { console.error('[LM MODAL] watcher failed:', e); } });
            });
        }
    }
    var overlayWatch = new LmOverlayWatch();
    LM.ui.watchOverlays = function (fn: () => void): () => void { return overlayWatch.watch(fn); };

    /**
     * Create a fresh modal overlay by id, closing any prior instance through its close route and
     * ensuring shared styles are active.
     * @param {string} id
     * @param {number | string | null} [zIndex]
     * @returns {HTMLDivElement}
     */
    function createModalOverlay(id: string, zIndex?: number | string | null): HTMLDivElement {
        ensureModalCSS();
        /* #232 ARCH-05: an open one of this id is closed by its owner (its close callback ran zero times when removed here);
         * ARCH-R01: also one its callback opened again meanwhile, so the window returned here is the only one of the id */
        disposeModalOverlays(id, 'replace');
        var reopenOf = lastClosingMet;
        lastClosingMet = null;

        var modal = /** @type {HTMLDivElement & { _lmEsc?: boolean, _lmEscTop?: boolean, _lmCloseCallback?: (why: string) => void }} */ ((document.createElement('div')) as HTMLDivElement & { _lmEsc?: boolean, _lmEscTop?: boolean, _lmCloseCallback?: (why: string) => void });
        /* ARCH-R03: made from inside the close callback of a window of this id: a later reopen from it retires this one */
        if (reopenOf) {
            var reopens = reopenedDuring.get(reopenOf);
            if (reopens) reopens.push(modal); else reopenedDuring.set(reopenOf, [modal]);
        }
        modal.id = id;
        modal.className = 'lm-modal-overlay';
        if (zIndex !== undefined && zIndex !== null) {
            modal.style.zIndex = String(zIndex);
        }
        /* it closes on Esc (the keydown.lmModal handler below): with a window open that closes on Esc,
         * only the one in front closes (winstack.js); above the windows' tier (999992) it takes the Esc first */
        modal._lmEsc = true;
        if (Number(zIndex) > 999992) modal._lmEscTop = true;
        overlayWatch.adopt(modal);
        modal.addEventListener('click', function (e) {
            if (e.target !== modal) return;
            /* an overlay with a close callback closes through it: the delegated click.lmModal handler
             * below calls it. Removed here first, that handler no longer found the overlay on the page
             * and the callback was never called (#146 LM-B85). */
            if (typeof modal._lmCloseCallback === 'function' && modalCloseRouted) return;
            closeModalOverlay(modal, 'backdrop');
        });
        return modal;
    }

    LM.ui.ensureModalCSS     = ensureModalCSS;
    LM.ui.createModalOverlay = createModalOverlay;
    LM.ui.closeModalOverlay  = closeModalOverlay;
    LM.ui.disposeModalOverlays = disposeModalOverlays;

    /**
     * Build a standard store modal header element (back button, title, DNA/Coins badges, close button).
     * @param {LmShopStoreHeaderOptions} opts
     * @returns {HTMLDivElement}
     */
    function createStoreHeader(opts: LmShopStoreHeaderOptions): HTMLDivElement {
        var t = opts.theme || getModalTheme();
        var bal = getWalletBalances();

        var header = document.createElement('div');
        header.style.cssText =
            'padding:16px 24px;display:flex;align-items:center;justify-content:space-between;' +
            'border-bottom:1px solid ' + t.border + ';background:var(--lm-w-head,transparent);';

        var leftBox = document.createElement('div');
        leftBox.style.cssText = 'display:flex;align-items:center;gap:12px;';

        if (typeof opts.onBack === 'function') {
            var back = document.createElement('button');
            back.type = 'button';
            back.textContent = '\u2039';
            back.title = opts.backTitle || ur('lmx.ui.backToShop');
            back.style.cssText =
                'width:32px;height:32px;border-radius:50%;background:' + (opts.backColor || '#00d3ff') + ';' +
                'color:#fff;border:none;font-weight:900;font-size:18px;cursor:pointer;';
            back.onclick = opts.onBack;
            leftBox.appendChild(back);
        }

        var heading = document.createElement('div');
        /* #200 review 7657309104: the live text colour over the live title bar (--lm-w-head), the snapshot only its
         * fallback, so the title follows a theme change while the store window is open */
        heading.style.cssText = 'font-size:22px;font-weight:900;color:var(--lm-tc,' + t.tc1 + ');';
        heading.textContent = opts.title || '';
        leftBox.appendChild(heading);

        var rightBox = document.createElement('div');
        rightBox.style.cssText = 'display:flex;align-items:center;gap:10px;';

        if (opts.showDna !== false) {
            var dnaEl = document.createElement('div');
            dnaEl.style.cssText =
                'background:' + t.cardBg + ';border:2px solid #8bc34a;padding:4px 12px;' +
                'border-radius:20px;font-size:13px;font-weight:800;color:#558b2f;';
            dnaEl.textContent = '\uD83E\uDDEC ' + bal.dna.toLocaleString();
            rightBox.appendChild(dnaEl);
        }

        if (opts.showCoins !== false) {
            var coinsEl = document.createElement('div');
            coinsEl.style.cssText =
                'background:' + t.cardBg + ';border:2px solid #fbc02d;padding:4px 12px;' +
                'border-radius:20px;font-size:13px;font-weight:800;color:#f57f17;';
            coinsEl.textContent = '\uD83D\uDCB0 ' + bal.coins.toLocaleString();
            rightBox.appendChild(coinsEl);
        }

        var closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.textContent = '\u00D7';
        closeBtn.style.cssText =
            'background:none;border:none;font-size:24px;color:var(--lm-tc2,' + t.tc2 + ');' +
            'cursor:pointer;font-weight:900;';
        closeBtn.onclick = opts.onClose || function () {
            var ov = header.closest('.lm-modal-overlay');
            if (ov instanceof HTMLElement) closeModalOverlay(ov, 'button');
        };
        rightBox.appendChild(closeBtn);

        header.appendChild(leftBox);
        header.appendChild(rightBox);
        return header;
    }

    LM.ui.createStoreHeader  = createStoreHeader;
    window._lmEnsureModalCSS = ensureModalCSS;

    /* ---- Modal keyboard confinement ------------------------------------- */

    /* the controls Tab reaches (a disabled, hidden or tabindex=-1 one is left out below) */
    var TAB_STOPS = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex], [contenteditable="true"]';
    /** Keep Tab / Shift+Tab inside a modal window (role=dialog, aria-modal=true) while it is the window in front
     * (LMWinStack.escFor, winstack.js): Tab on its last control goes to the first, Shift+Tab on the first to the
     * last, and a Tab pressed while the focus is outside it (on the page, or on a control the window just removed)
     * goes into it. The controls are read at each Tab, so a part added later (a preview, a confirmation) counts.
     * A Tab it moves is taken (prevented, not passed on): the game's handler never sees it (Tab is a gameplay
     * key). Returns the release (idempotent); a window taken off the page releases it at its next Tab.
     * @param {HTMLElement} box the dialog @param {HTMLElement} [win] its window in the stack (its backdrop), the box by default
     * @returns {() => void} */
    function trapFocus(box: HTMLElement, win?: HTMLElement): () => void {
        var root = win || box, done = false;
        function release() {
            if (done) return;
            done = true;
            document.removeEventListener('keydown', onTab, true);
        }
        /** @param {KeyboardEvent} e */
        function onTab(e: KeyboardEvent) {
            if (e.key !== 'Tab' && e.keyCode !== 9) return;
            if (!box.isConnected) { release(); return; }
            var ws = window.LMWinStack;
            if (ws && typeof ws.escFor === 'function' && !ws.escFor(root)) return;
            var stops = Array.prototype.filter.call(box.querySelectorAll(TAB_STOPS), function (el: HTMLElement & { disabled?: boolean }) {
                return !el.disabled && el.tabIndex >= 0 && el.getClientRects().length > 0;
            }) as HTMLElement[];
            var at = document.activeElement, inside = !!at && at !== box && box.contains(at);
            var to: HTMLElement | null = null;
            if (!stops.length) to = box;
            else if (e.shiftKey) { if (!inside || at === stops[0]) to = stops[stops.length - 1] as HTMLElement; }
            else if (!inside || at === stops[stops.length - 1]) to = stops[0] as HTMLElement;
            if (!to) return;
            e.preventDefault();
            e.stopPropagation();
            try { to.focus({ preventScroll: true }); } catch (err) { }
        }
        document.addEventListener('keydown', onTab, true);
        return release;
    }
    LM.ui.trapFocus = trapFocus;

    /* ---- Window controller (#253 RC-11, #267) --------------------------- */

    /* The focus goes back to the element that had it before a window opened (#209 SHOP-F08, now every window's
     * rule): only while the focus is still the window's (in it, or nowhere) and no other window is in front of it
     * (a late close under another dialog leaves that dialog's focus alone), and only to an opener still on the
     * page and shown. */
    function focusBack(root: HTMLElement | null, back: HTMLElement | null): void {
        if (!back || !back.isConnected || back.getClientRects().length === 0 || typeof back.focus !== 'function') return;
        var at = document.activeElement;
        if (at && at !== document.body && !(root && root.contains(at))) return;
        var ws = window.LMWinStack;
        if (root && root.isConnected && ws && typeof ws.escFor === 'function' && !ws.escFor(root)) return;
        try { back.focus({ preventScroll: true }); } catch (e) { }
    }
    LM.ui.focusBack = focusBack;

    /* ---- Close route (#266 FX-INPUT-06, FX-UI-19, FX-UI-21) ------------- */

    type LmCloseEv = KeyboardEvent & { _lmEscTaken?: boolean, _lmCloseCmd?: boolean };
    /* One listener of the close key for every Legend window (capture, on window: before the game's handler, which
     * opens the menu on Escape). A press goes, in this order, to:
     * 1. the menu brought in front of windows (LMWinStack.menuEsc): the windows come back in front;
     * 2. the windows that listen (LmWindowControl.listen / opened), the stack picking the one in front
     *    (LMWinStack.escFor), in the order they started listening;
     * 3. the windows with their own front rule (stack: false: a press inside them, or their own test);
     * 4. the .lm-modal-overlay windows (all made by createModalOverlay, #266 FX-UI-18): the
     *    one in front closes, the press goes on to the game as before.
     * One press closes one window. A mouse or gamepad button bound to "Close window" is one press (press(): no key
     * event, nothing reaches the game's key handler). The windows each had a listener, the order they were added in
     * decided between them, and the command sent a made-up key event for the buttons. */
    class LmCloseRoute {
        private readonly list: LmWindowControl[] = [];
        private on = false;
        /* the listener is added with the first window (the userscripts window, for the page's life, at its load) */
        add(c: LmWindowControl): void {
            if (this.list.indexOf(c) < 0) this.list.push(c);
            if (this.on) return;
            this.on = true;
            window.addEventListener('keydown', (e: KeyboardEvent): void => { this.route(e); }, true);
        }
        remove(c: LmWindowControl): void { var i = this.list.indexOf(c); if (i >= 0) this.list.splice(i, 1); }
        route(e: LmCloseEv): boolean {
            if (!e || e._lmEscTaken) return false;
            var ws = window.LMWinStack;
            if (ws && typeof ws.menuEsc === 'function' && ws.menuEsc(e)) return true;
            var all = this.list.slice();
            for (var pass = 0; pass < 2; pass++) {
                for (var i = 0; i < all.length; i++) {
                    var c = all[i]!;
                    if (c.ownRule() === (pass === 1) && c.take(e)) return true;
                }
            }
            return overlayEsc(e);
        }
        /* the press "Close window" makes for a mouse or gamepad button: at the focused element (the page when that
         * is a text field, whose own rules would keep it); true: a window took it */
        press(): boolean {
            var at = document.activeElement as HTMLElement | null;
            if (!at || at.tagName === 'INPUT' || at.tagName === 'TEXTAREA' || at.tagName === 'SELECT' || at.isContentEditable) at = document.body;
            var noop = function (): void { };
            return this.route({ type: 'keydown', key: '', keyCode: 0, which: 0, repeat: false, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false,
                target: at, _lmCloseCmd: true, preventDefault: noop, stopPropagation: noop, stopImmediatePropagation: noop } as unknown as LmCloseEv);
        }
    }
    /* step 4: the overlays (with the window stack the newest one whose press it is: the one in front, an older one
     * brought to the front, a store detail over its modal; without it the newest) */
    function overlayEsc(e: LmCloseEv): boolean {
        if (typeof window.$ !== 'function') return false;
        var ws = window.LMWinStack;
        if (!(ws && typeof ws.closeKey === 'function' ? ws.closeKey(e) : e.key === 'Escape' || e.keyCode === 27 || !!e._lmCloseCmd)) return false;
        var overlays: (HTMLElement & { _lmCloseCallback?: (why: string) => void })[] = $('.lm-modal-overlay').toArray().reverse();
        if (ws && typeof ws.escFor === 'function') {
            for (var j = 0; j < overlays.length; j++) {
                var ov = overlays[j];
                if (!ov || !ws.escFor(ov, e)) continue;
                closeModalOverlay(ov, 'escape');
                return true;
            }
            return false;
        }
        if (!overlays[0]) return false;
        closeModalOverlay(overlays[0], 'escape');
        return true;
    }
    var closeRoute = new LmCloseRoute();
    LM.ui.closePress = function (): boolean { return closeRoute.press(); };

    /* One window's close key, focus and Tab, on the close route above, the window stack (winstack.js, looked up at
     * each press: it may load later) and trapFocus. Each window keeps its own build, open, close and look; this owns:
     * - the close key: the Hotkeys window's "Close window" command (LMWinStack.closeKey; Escape without the stack,
     *   plainEsc: the Escape default without Ctrl, Alt or Meta), only while the window is shown and in front
     *   (LMWinStack.escFor, which takes the press: one press closes one window; stack: false, its own rule: inside,
     *   a press inside it only, accept, its own test); that press is prevented and not passed on (passOn: it goes on
     *   to the game's keys), then the window's own close runs;
     * - its place on the close route: for the page's life (listen) or while open (opened / closed);
     * - a modal window (modal): the focus goes into it when it opens, Tab stays inside (trapFocus), and the focus
     *   goes back to what had it when it closes (focusBack).
     * The windows used to repeat the close key test, the stack question and the listener each (#253 RC-11). */
    class LmWindowControl implements LmWindowControlApi {
        private readonly o: LmWindowControlOptions;
        private untrap: (() => void) | null = null;
        private back: HTMLElement | null = null;
        constructor(o: LmWindowControlOptions) {
            this.o = o;
        }
        ownRule(): boolean { return this.o.stack === false; }
        isCloseKey(e: LmCloseEv): boolean {
            /* a held key's auto-repeat is the same press (also without the window stack) */
            if (!e || e._lmEscTaken || e.repeat) return false;
            var ws = window.LMWinStack, plain = !!this.o.plainEsc;
            var key = ws && typeof ws.closeKey === 'function' ? ws.closeKey(e, plain)
                : !!e._lmCloseCmd || (e.key === 'Escape' || e.keyCode === 27) && !(plain && (e.ctrlKey || e.altKey || e.metaKey));
            if (!key) return false;
            var t = e.target as HTMLElement | null;
            if (this.o.fieldsKeepEsc && t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return false;
            var root = this.o.root();
            if (!root || !(this.o.shown ? this.o.shown() : root.isConnected !== false && root.style.display !== 'none')) return false;
            if (this.o.inside && !(t && typeof t.nodeType === 'number' && root.contains(t))) return false;
            if (this.o.accept && !this.o.accept(e)) return false;
            return this.o.stack === false || !(ws && typeof ws.escFor === 'function' && !ws.escFor(root, e));
        }
        /* the press is this window's: taken, prevented, not passed on (passOn: it goes on), and the window closes */
        take(e: LmCloseEv): boolean {
            if (!this.isCloseKey(e)) return false;
            e._lmEscTaken = true;
            e.preventDefault();
            if (!this.o.passOn) e.stopPropagation();
            this.o.close(e);
            return true;
        }
        listen(): void { closeRoute.add(this); }
        opened(): void {
            this.listen();
            var root = this.o.root();
            if (!this.o.modal || !root || this.untrap) return;
            var at = document.activeElement as HTMLElement | null;
            this.back = at && at !== document.body && !root.contains(at) ? at : null;
            if (!root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1');
            try { root.focus({ preventScroll: true }); } catch (e) { }
            this.untrap = trapFocus(root);
        }
        closed(): void {
            closeRoute.remove(this);
            if (this.untrap) { this.untrap(); this.untrap = null; }
            var back = this.back;
            this.back = null;
            focusBack(this.o.root(), back);
        }
    }
    LM.ui.windowControl = function (o: LmWindowControlOptions): LmWindowControlApi { return new LmWindowControl(o); };
    /* A div control the keyboard reaches and presses as well (#253 UI5-03, UI5-06): its role, focusable (tabindex 0),
     * Enter or Space runs its click (the press is not passed on to the game's keys). Once per element. */
    LM.ui.pressable = function (b: HTMLElement & { _lmPressable?: boolean }, role?: string): void {
        if (!b || b._lmPressable) return;
        b._lmPressable = true;
        b.setAttribute('role', role || 'button');
        if (!b.hasAttribute('tabindex')) b.tabIndex = 0;
        b.addEventListener('keydown', function (e: KeyboardEvent) {
            if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
            e.preventDefault();
            e.stopPropagation();
            b.click();
        });
    };

    /* ---- Global LM Modal Close Routing ---------------------------------- */

    /* the delegated close handlers below are installed (createModalOverlay leaves the callbacks to them) */
    var modalCloseRouted = typeof window.$ === 'function';
    if (modalCloseRouted) {
        $(document)
            .off('click.lmModal', '.lm-modal-overlay')
            .on('click.lmModal', '.lm-modal-overlay', /** @this {HTMLElement & { _lmCloseCallback?: (why: string) => void }} @param {{ target: unknown }} e jQuery event */ function (this: HTMLElement & { _lmCloseCallback?: (why: string) => void }, e: { target: unknown }) {
                if (e.target !== this) return;
                closeModalOverlay(this, 'backdrop');
            });
        /* the close key: the close route (overlayEsc) */
    }
})();
