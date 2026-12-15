// @ts-check
/* Shop Modal Factory — shared overlay/modal builder for skinsAndDeals.js.
 * Replaces 4 near-identical modal creation blocks with one parameterised
 * factory.  Each caller was copy-pasting: createElement → id → className →
 * cssText → innerHTML → appendChild → overlay-click-close → button handlers.
 *
 * Usage:
 *   var modal = LM.shop.createModal('my-modal-id', {
 *       theme:     getShopTheme(),
 *       width:     '380px',
 *       zIndex:    999990,
 *       headerHtml: '🛒 Confirm',
 *       bodyHtml:   '<p>Are you sure?</p>',
 *       footerButtons: [
 *           { id: 'cancel', label: 'Cancel', style: 'ghost',  action: 'close' },
 *           { id: 'buy',    label: 'Buy',    style: 'primary', action: fn }
 *       ],
 *       borderColor: null,     // override container border (e.g. '#ff5252')
 *       headerBg:    null,     // override header background
 *       aria:        true      // add role=dialog, aria-modal=true
 *   });
 *   // modal is already appended to document.body
 *   // calling modal.remove() cleans up
 *
 * Load order: after _namespace.js (needs window.LM); a modal needs LM.ui.createModalOverlay (theme/modal-chrome.js).
 */
(function () {
    'use strict';
    if (window._lmShopModalFactoryLoaded) return;
    window._lmShopModalFactoryLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { shop: window.LM.shop || {} });

    /* ---- overlay CSS (shared by every modal) ---- */
    var OVERLAY_BASE =
        'position:fixed;inset:0;display:flex;align-items:center;' +
        'justify-content:center;pointer-events:auto;';

    var OVERLAY_DEFAULTS = {
        background: 'rgba(0,0,0,0.7)',
        backdropFilter: 'blur(4px)',
        animation: 'lm-fade-in 0.15s ease'
    };

    /* ---- button styles ---- */
    /** @param {Partial<LmShopTheme>} t @returns {string} */
    function ghostBtnCss(t: Partial<LmShopTheme>): string {
        return 'flex:1;padding:10px;border-radius:var(--lm-radius,6px);' +
            'font-weight:800;font-size:14px;cursor:pointer;' +
            'background:rgba(255,255,255,0.08);color:' + t.tc +
            ';border:1px solid rgba(255,255,255,0.15);';
    }

    /** @param {Partial<LmShopTheme>} t @returns {string} */
    function primaryBtnCss(t: Partial<LmShopTheme>): string {
        return 'flex:1;padding:10px;border-radius:var(--lm-radius,6px);' +
            'font-weight:900;font-size:14px;cursor:pointer;' +
            'background:' + t.b1 + ';color:' + t.btc + ';border:none;';
    }

    /**
     * Create and append a themed modal overlay.
     *
     * @param {string}  id       DOM id (old modal with same id is removed first)
     * @param {LmShopModalOpts}  opts     Configuration (see header comment)
     * @returns {HTMLDivElement}  The modal overlay element
     */
    function createModal(id: string, opts: LmShopModalOpts): HTMLDivElement {
        opts = opts || {};
        var t = opts.theme || (typeof getShopTheme === 'function' ? getShopTheme() : {});

        /* made by the windows' owner (modal-chrome.js createModalOverlay, #266 FX-UI-18): an open modal of this id
         * closes through the one close route first (the shop's other windows need it as well) */
        var ui = LM.ui;
        if (!ui || typeof ui.createModalOverlay !== 'function') throw new Error('shop-modal-factory.js: theme/modal-chrome.js loads first');
        var modal = ui.createModalOverlay(id);

        /* Overlay style */
        var bg = opts.overlayBg || OVERLAY_DEFAULTS.background;
        var blur = opts.backdropFilter || OVERLAY_DEFAULTS.backdropFilter;
        var zIdx = opts.zIndex || 999990;
        modal.style.cssText = OVERLAY_BASE +
            'z-index:' + zIdx + ';' +
            'background:' + bg + ';' +
            'backdrop-filter:' + blur + ';' +
            (OVERLAY_DEFAULTS.animation ? 'animation:' + OVERLAY_DEFAULTS.animation + ';' : '');

        /* ARIA */
        if (opts.aria !== false) {
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            if (opts.ariaLabelledBy) {
                modal.setAttribute('aria-labelledby', opts.ariaLabelledBy);
            }
        }

        /* Container style */
        var containerBorder = opts.borderColor
            ? '2px solid ' + opts.borderColor
            : '1px solid ' + (t.pc2 || 'rgba(255,255,255,0.1)');
        var containerWidth = opts.width || '380px';
        var containerBg = t.pc || '#1a1a2e';
        var containerCss =
            'background:' + containerBg + ';' +
            'border:' + containerBorder + ';' +
            'width:' + containerWidth + ';' +
            'max-width:calc(100vw - 32px);text-align:center;' +
            'border-radius:var(--lm-radius,6px);overflow:hidden;' +
            "box-shadow:0 10px 30px rgba(0,0,0,0.5);font-family:'Roboto Condensed',sans-serif;";

        /* Header */
        var headerBg = opts.headerBg || t.pc2 || 'rgba(255,255,255,0.05)';
        var headerColor = opts.headerColor || t.mc || '#fff';
        var headerHtml = opts.headerHtml || '';
        var header = headerHtml
            ? '<div style="background:' + headerBg + ';padding:14px 20px;font-size:16px;' +
              'font-weight:900;color:' + headerColor + ';text-transform:uppercase;' +
              'letter-spacing:0.5px;border-bottom:1px solid rgba(255,255,255,0.08);">' +
              headerHtml + '</div>'
            : '';

        /* Body */
        var bodyPad = opts.bodyPadding || '20px 24px';
        var body = opts.bodyHtml
            ? '<div style="padding:' + bodyPad + ';">' + opts.bodyHtml + '</div>'
            : '';

        /* Footer buttons */
        var footerHtml = '';
        var buttons = opts.footerButtons || [];
        if (buttons.length) {
            var btnHtmlParts = [];
            for (var i = 0; i < buttons.length; i++) {
                var btn = buttons[i];
                var css = btn.style === 'primary' ? primaryBtnCss(t) : ghostBtnCss(t);
                if (btn.css) css += btn.css;
                btnHtmlParts.push(
                    '<button id="' + (btn.id || '') + '" type="button" style="' + css + '">' +
                    (btn.label || '') + '</button>'
                );
            }
            footerHtml =
                '<div style="display:flex;gap:10px;padding:12px 20px;background:' +
                (t.pc2 || 'rgba(255,255,255,0.05)') +
                ';border-top:1px solid rgba(255,255,255,0.1);">' +
                btnHtmlParts.join('') + '</div>';
        }

        /* Raw footer HTML (for custom content) */
        if (opts.footerHtml) {
            footerHtml = opts.footerHtml;
        }

        modal.innerHTML =
            '<div class="lm-modal-container" style="' + containerCss + '">' +
            header + body + (opts.rawInnerHtml || '') + footerHtml +
            '</div>';

        document.body.appendChild(modal);

        /* ---- Event wiring ---- */
        /** @param {Event} [e] */
        var consumed = false;
        function closeModal(e?: Event) {
            if (e) { e.preventDefault(); e.stopPropagation(); }
            consumed = true;
            modal.remove();
        }
        function current() {
            return !consumed && modal.isConnected && document.getElementById(id) === modal;
        }

        /* Overlay click closes */
        modal.addEventListener('click', function (e) {
            if (e.target === modal) closeModal(e);
        });

        /* Wire button actions */
        for (var j = 0; j < buttons.length; j++) {
            (function (btn) {
                if (!btn.id) return;
                var el = Array.from(modal.querySelectorAll<HTMLButtonElement>('button[id]')).find(function (node) { return node.id === btn.id; });
                if (!el) return;

                /** @type {(e?: Event) => void} */
                var handler: (e?: Event) => void;
                if (btn.action === 'close') {
                    handler = closeModal;
                } else if (typeof btn.action === 'function') {
                    handler = function (e) {
                        if (e) { e.preventDefault(); e.stopPropagation(); }
                        if (!current()) return;
                        closeModal();
                        /** @type {() => void} */ ((btn.action) as () => void)(); /* a function: tested above */
                    };
                } else {
                    return;
                }

                el.addEventListener('click', handler);
                el.addEventListener('touchstart', handler, { passive: false });
            })(buttons[j]);
        }

        /* Expose close as a method */
        modal._lmClose = closeModal;

        return modal;
    }

    /**
     * Convenience: show a confirm/cancel modal.
     * Returns the modal element.
     * @param {string} id
     * @param {LmShopConfirmModalOpts} opts
     * @returns {HTMLDivElement}
     */
    function confirmModal(id: string, opts: LmShopConfirmModalOpts): HTMLDivElement {
        opts = opts || {};
        var t = opts.theme || (typeof getShopTheme === 'function' ? getShopTheme() : {});
        var escFn = opts.escapeHtml || (typeof _sdEscHtml === 'function' ? _sdEscHtml : function (s) { return String(s); });
        var i18nFn = opts.i18n || (typeof _lmsdE === 'function' ? _lmsdE : function (s) { return String(s); });

        var bodyHtml = '';
        if (opts.title) {
            bodyHtml += '<div style="font-size:15px;font-weight:800;color:' + (t.tc || '#fff') + ';margin-bottom:8px;">' + escFn(opts.title) + '</div>';
        }
        if (opts.priceLabel) {
            bodyHtml += '<div style="font-size:13px;font-weight:700;color:' + (t.mc || '#ffd700') + ';margin-bottom:14px;">' + i18nFn('lmx.sd.priceIs', [opts.priceLabel]) + '</div>';
        }
        if (opts.subtitle) {
            bodyHtml += '<div style="font-size:11px;color:' + (t.tc2 || '#aaa') + ';">' + opts.subtitle + '</div>';
        }

        return createModal(id, {
            theme: t,
            width: opts.width || '380px',
            zIndex: opts.zIndex,
            headerHtml: opts.headerHtml || ('🛒 ' + i18nFn('lmx.sd.purchaseConfirm')),
            bodyHtml: bodyHtml,
            borderColor: opts.borderColor,
            headerBg: opts.headerBg,
            headerColor: opts.headerColor,
            footerButtons: [
                { id: id + '-cancel', label: i18nFn('agario.page_menu_shop_cancel'), style: 'ghost', action: 'close' },
                { id: id + '-buy', label: i18nFn('lmx.sd.confirm'), style: 'primary', action: opts.onConfirm || function () {} }
            ]
        });
    }

    /* ---- Public API ---- */
    LM.shop.createModal  = createModal;
    LM.shop.confirmModal = confirmModal;

    /* Backward compat — overridable by skinsAndDeals.js */
    if (typeof window._lmShopCreateModal === 'undefined') {
        window._lmShopCreateModal = createModal;
    }
    if (typeof window._lmShopConfirmModal === 'undefined') {
        window._lmShopConfirmModal = confirmModal;
    }
})();
