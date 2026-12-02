// @ts-check
/* Legend Mod — Shared Modal Chrome, Theme Palette, Escaping & Overlay Routing.
 *
 * Consolidates shared UI/theme helpers previously duplicated across
 * lm_extended_ui.js and storefront modals:
 *   - _lmUR / _lmUE (backed by window.lmT and LM.utils.escapeHtml)
 *   - getModalTheme() (using getShopTheme / lmThemeEffective + compat aliases)
 *   - ensureModalCSS() (window._lmEnsureModalCSS, invokes lmUiKit + #lm-extended-ui-styles)
 *   - createModalOverlay(), createStoreHeader(), formatPrice(), getWalletBalances()
 *   - restoreWhenPurchaseSettled() (window._lmRestoreWhenPurchaseSettled)
 *   - Global .lm-modal-overlay backdrop click + Escape close routing
 */
(function () {
    'use strict';
    if (window._lmModalChromeLoaded) return;
    window._lmModalChromeLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.theme = LM.theme || {};
    LM.ui    = LM.ui    || {};
    LM.i18n  = LM.i18n  || {};

    /* ---- Canonical i18n text + escape shims ----------------------------- */

    /** @param {string} k @param {LmShopI18nVars} [v] @returns {string} */
    function ur(k: string, v?: LmShopI18nVars): string {
        return window.lmT ? window.lmT(k, v) : String(k);
    }

    /* the one HTML escaper (utils/html-escape.js loads before this file in every list that has it,
     * developers/tests/helperowners.js) */
    var escapeText = /** @type {(v: unknown) => string} */ ((LM.utils && LM.utils.escapeHtml) as (v: unknown) => string);

    /** @param {string} k @param {LmShopI18nVars} [v] @returns {string} */
    function ue(k: string, v?: LmShopI18nVars): string {
        return escapeText(ur(k, v));
    }

    LM.i18n.ur = ur;
    LM.i18n.ue = ue;
    if (typeof window._lmUR !== 'function') window._lmUR = ur;
    if (typeof window._lmUE !== 'function') window._lmUE = ue;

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

    function getModalTheme() {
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

        /** @type {Record<string, string>} */
        var theme: Record<string, string> = {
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

        /* Compatibility aliases for storefront renderers */
        theme.bg      = external.bg      || theme.pc;
        theme.panelBg = external.panelBg || theme.pc2;
        theme.cardBg  = external.cardBg  || theme.pc;
        theme.tc1     = external.tc1     || theme.tc;
        theme.border  = external.border  || 'rgba(255,255,255,0.12)';

        return theme;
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
            trophies: u.trophy !== undefined && u.trophy !== null ? Number(u.trophy) || 0 : (Number(u.trophies) || 0)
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
                'display:flex;flex-direction:column;overflow:hidden;' +
                'font-family:var(--lm-hud-font,\'Ubuntu\',\'Inter\',sans-serif);' +
            '}' +
            '.lm-modal-header{' +
                'padding:10px 20px 8px;display:flex;align-items:center;justify-content:space-between;' +
                'border-bottom:1px solid var(--lm-pc2,rgba(255,255,255,0.1));' +
                'background:linear-gradient(180deg,var(--lm-pc2,#002f52) 0%,var(--lm-pc,#00243e) 100%);' +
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

    /**
     * Create a fresh modal overlay by id, removing any prior instance and
     * ensuring shared styles are active.
     * @param {string} id
     * @param {number | string | null} [zIndex]
     * @returns {HTMLDivElement}
     */
    function createModalOverlay(id: string, zIndex?: number | string | null): HTMLDivElement {
        ensureModalCSS();
        var old = document.getElementById(id);
        if (old) old.remove();

        var modal = /** @type {HTMLDivElement & { _lmEsc?: boolean, _lmEscTop?: boolean }} */ ((document.createElement('div')) as HTMLDivElement & { _lmEsc?: boolean, _lmEscTop?: boolean });
        modal.id = id;
        modal.className = 'lm-modal-overlay';
        if (zIndex !== undefined && zIndex !== null) {
            modal.style.zIndex = String(zIndex);
        }
        /* it closes on Esc (the keydown.lmModal handler below): with a window open that closes on Esc,
         * only the one in front closes (winstack.js); above the windows' tier (999992) it takes the Esc first */
        modal._lmEsc = true;
        if (Number(zIndex) > 999992) modal._lmEscTop = true;
        modal.addEventListener('click', function (e) {
            if (e.target === modal) modal.remove();
        });
        return modal;
    }

    LM.ui.ensureModalCSS     = ensureModalCSS;
    LM.ui.createModalOverlay = createModalOverlay;

    /**
     * Build a standard store modal header element (back button, title, DNA/Coins badges, close button).
     * @param {{ theme?: Record<string, string>, onBack?: (this: GlobalEventHandlers, ev: MouseEvent) => unknown, backTitle?: string, backColor?: string, title?: string,
     *   showDna?: boolean, showCoins?: boolean, onClose?: ((this: GlobalEventHandlers, ev: MouseEvent) => unknown) | null }} opts
     * @returns {HTMLDivElement}
     */
    function createStoreHeader(opts: { theme?: Record<string, string>, onBack?: (this: GlobalEventHandlers, ev: MouseEvent) => unknown, backTitle?: string, backColor?: string, title?: string,
  showDna?: boolean, showCoins?: boolean, onClose?: ((this: GlobalEventHandlers, ev: MouseEvent) => unknown) | null }): HTMLDivElement {
        var t = opts.theme || getModalTheme();
        var bal = getWalletBalances();

        var header = document.createElement('div');
        header.style.cssText =
            'padding:16px 24px;display:flex;align-items:center;justify-content:space-between;' +
            'border-bottom:1px solid ' + t.border + ';';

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
        heading.style.cssText = 'font-size:22px;font-weight:900;color:' + t.tc1 + ';';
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
            'background:none;border:none;font-size:24px;color:' + t.tc2 + ';' +
            'cursor:pointer;font-weight:900;';
        closeBtn.onclick = opts.onClose || function () {
            var ov = header.closest('.lm-modal-overlay');
            if (ov) ov.remove();
        };
        rightBox.appendChild(closeBtn);

        header.appendChild(leftBox);
        header.appendChild(rightBox);
        return header;
    }

    LM.ui.createStoreHeader  = createStoreHeader;
    window._lmEnsureModalCSS = ensureModalCSS;

    /* ---- Global LM Modal Close Routing ---------------------------------- */

    if (typeof window.$ === 'function') {
        $(document)
            .off('click.lmModal', '.lm-modal-overlay')
            .on('click.lmModal', '.lm-modal-overlay', /** @this {HTMLElement & { _lmCloseCallback?: (why: string) => void }} @param {{ target: unknown }} e jQuery event */ function (this: HTMLElement & { _lmCloseCallback?: (why: string) => void }, e: { target: unknown }) {
                if (e.target !== this) return;
                var overlay = this;
                if (typeof overlay._lmCloseCallback === 'function') {
                    try {
                        overlay._lmCloseCallback('backdrop');
                    } catch (closeError) {
                        console.error('[LM MODAL] Queue close callback failed:', closeError);
                        $(overlay).remove();
                    }
                    return;
                }
                $(overlay).remove();
            });

        $(document)
            .off('keydown.lmModal')
            .on('keydown.lmModal', /** @param {{ which: number, key: string, originalEvent?: Event }} e jQuery event */ function (e: { which: number, key: string, originalEvent?: Event }) {
                if (e.which !== 27 && e.key !== 'Escape') return;
                var overlays = $('.lm-modal-overlay').toArray().reverse();
                /* with the window stack (winstack.js): the newest overlay whose Esc it is closes, i.e. the
                 * one in front (an older overlay brought to the front, a store detail over its modal); a
                 * window in front of all of them closes instead. escFor takes the key press, so only one
                 * closes; it was asked of the newest overlay only, and then Esc closed nothing */
                var ws = window.LMWinStack && typeof window.LMWinStack.escFor === 'function' ? window.LMWinStack : null;
                if (ws) {
                    for (var j = 0; j < overlays.length; j++) {
                        var ov = overlays[j];
                        if (!ov || !ws.escFor(ov, e.originalEvent)) continue;
                        if (typeof ov._lmCloseCallback === 'function') {
                            try {
                                ov._lmCloseCallback('escape');
                                return;
                            } catch (stackEscapeError) {
                                console.error('[LM MODAL] Queue ESC close failed:', stackEscapeError);
                            }
                        }
                        $(ov).remove();
                        return;
                    }
                    return;
                }
                for (var i = 0; i < overlays.length; i++) {
                    var overlay = overlays[i];
                    if (!overlay || typeof overlay._lmCloseCallback !== 'function') continue;
                    try {
                        overlay._lmCloseCallback('escape');
                    } catch (queueEscapeError) {
                        console.error('[LM MODAL] Queue ESC close failed:', queueEscapeError);
                        $(overlay).remove();
                    }
                    return;
                }
                $('.lm-modal-overlay').last().remove();
            });
    }
})();
