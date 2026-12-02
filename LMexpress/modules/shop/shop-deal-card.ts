// @ts-check
/* Shop Deal Card Builder — parameterised HTML builder for deal cards.
 * Replaces 4 near-identical deal card HTML blocks in populateDealsGrid()
 * (IAP, Soft Purchase, Owned Boost, Offerable Bundle) with one function.
 *
 * Usage:
 *   html += LM.shop.dealCard({
 *       theme:      getShopTheme(),
 *       iconHtml:   '<div>💎</div>',           // or skin preview HTML
 *       titleHtml:  _sdEscHtml(desc),
 *       subtitleHtml: contentText,
 *       titleColor: t.tc,                       // optional (defaults to t.tc)
 *       borderColor: t.pc2,                     // card border
 *       priceHtml:  '<div>$1.99</div>',         // optional right-side price
 *       buttonHtml: '<button>Buy</button>',     // right-side button
 *       extraHtml:  '',                          // optional warning/note below subtitle
 *   });
 *
 * Load order: after _namespace.js (needs window.LM).
 */
(function () {
    'use strict';
    if (window._lmShopDealCardLoaded) return;
    window._lmShopDealCardLoaded = true;

    /* window.LM as this area sees it (types/shop.d.ts LmShopModules): the namespace below is made here, the
     * theme/ui/auth/utils owners load before this file in every loader list that has it */
    var LM = /** @type {LmShopModules} */ ((window.LM = window.LM || {}) as LmShopModules);
    LM.shop = LM.shop || {};

    /**
     * Build a single deal card HTML string.
     *
     * @param {LmShopDealCardOpts} opts  Card options (see header)
     * @returns {string}     HTML string
     */
    function dealCard(opts: LmShopDealCardOpts): string {
        opts = opts || {};
        var t = opts.theme || {};
        var border = opts.borderColor || t.pc2 || 'rgba(255,255,255,0.1)';
        var titleColor = opts.titleColor || t.tc || '#fff';

        var html = '<div class="deal-card" style="' +
            'background:rgba(255,255,255,0.04);' +
            'border:1px solid ' + border + ';' +
            'border-radius:var(--lm-radius,6px);' +
            'padding:10px;margin-bottom:8px;' +
            'display:flex;align-items:center;gap:10px;' +
            (opts.transition !== false ? 'transition:border-color 0.2s;' : '') +
            '">';

        /* Icon area (left) */
        if (opts.iconHtml) {
            html += opts.iconHtml;
        }

        /* Content area (center, flex:1) */
        html += '<div style="flex:1;min-width:0;">';
        if (opts.titleHtml) {
            html += '<div style="font-weight:700;font-size:13px;color:' + titleColor +
                    ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' +
                    opts.titleHtml + '</div>';
        }
        if (opts.subtitleHtml) {
            html += '<div style="line-height:1.4;margin-top:2px;">' + opts.subtitleHtml + '</div>';
        }
        if (opts.extraHtml) {
            html += opts.extraHtml;
        }
        html += '</div>';

        /* Right area (price + button) */
        html += '<div style="text-align:right;min-width:70px;">';
        if (opts.priceHtml) {
            html += opts.priceHtml;
        }
        if (opts.buttonHtml) {
            html += opts.buttonHtml;
        }
        html += '</div>';

        html += '</div>';
        return html;
    }

    /**
     * Build an emoji/icon circle (used as the left icon in many deal cards).
     *
     * @param {string}  emoji       Emoji or text to show
     * @param {Partial<LmShopTheme>} t  Shop theme
     * @param {string=} borderColor Border color (defaults to t.mc)
     * @param {string=} bgColor     Background (defaults to t.pc2)
     * @returns {string}            HTML string
     */
    function dealIconCircle(emoji: string, t: Partial<LmShopTheme>, borderColor?: string, bgColor?: string): string {
        return '<div class="deal-icon" style="' +
            'min-width:50px;width:50px;height:50px;border-radius:50%;' +
            'background:' + (bgColor || t.pc2 || 'rgba(255,255,255,0.05)') + ';' +
            'display:flex;align-items:center;justify-content:center;font-size:24px;' +
            'border:2px solid ' + (borderColor || t.mc || '#ffd700') + ';">' +
            emoji + '</div>';
    }

    /**
     * Build a standard deal buy button.
     *
     * @param {LmShopDealButtonOpts} opts  { label, bg, color, classes, attrs }
     * @returns {string}      HTML string
     */
    function dealBuyButton(opts: LmShopDealButtonOpts): string {
        opts = opts || {};
        var classes = 'btn btn-xs' + (opts.classes ? ' ' + opts.classes : '');
        var attrs = opts.attrs || '';
        return '<button class="' + classes + '" ' + attrs +
            ' style="background:' + (opts.bg || '#4caf50') +
            ';color:' + (opts.color || '#fff') +
            ';font-weight:700;border:none;border-radius:var(--lm-radius,6px);' +
            'padding:' + (opts.padding || '3px 12px') +
            ';margin-top:3px;font-size:11px;cursor:pointer;">' +
            (opts.label || 'Buy') + '</button>';
    }

    /* ---- Public API ---- */
    LM.shop.dealCard       = dealCard;
    LM.shop.dealIconCircle = dealIconCircle;
    LM.shop.dealBuyButton  = dealBuyButton;
})();
