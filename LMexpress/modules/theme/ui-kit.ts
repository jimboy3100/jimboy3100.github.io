// @ts-check
/* Legend Mod — UI Kit: shared window chrome styles (extracted from LMexpress.js L7984-8067).
 *
 * Injects the shared CSS custom properties and base styles for Legend Mod
 * dialogs, modals, and panels.  Uses LM.utils.luminance from css-color.js
 * instead of duplicating the luminance calculation.
 *
 * Exposes:
 *   LM.theme.uiKit()    — inject the stylesheet (idempotent)
 *   LM.theme.uiAccent() — recompute --lm-w-acc from current theme colours (and the opaque surface's
 *                         --lm-w-solid / -text / -text-dim / -icon / -hover: uiSolid)
 *
 * Depends on: LM namespace, LM.utils.luminance (css-color.js)
 */
(function () {
    'use strict';
    if (window._lmUiKitLoaded) return;
    window._lmUiKitLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM || (window.LM = {});
    LM.theme = LM.theme || {};
    LM.ui = LM.ui || {};

    /* ---- luminance helper ---------------------------------------------- */

    /**
     * Parse a hex or rgb() colour and return its relative luminance.
     * Uses LM.utils.luminance when available, otherwise inline fallback.
     * @param {string} c
     * @returns {number} 0..1, or -1 when it can't be parsed
     */
    function lum(c: string): number {
        /* LM.utils.luminance only parses hex (returns 0 for rgb()/rgba()), so use it for hex only. */
        if (LM.utils && typeof LM.utils.luminance === 'function' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c)) return LM.utils.luminance(c);
        /* inline parser: hex plus rgb()/rgba() */
        var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c), v;
        if (m) {
            var h = m[1].length === 3 ? m[1].replace(/(.)/g, '$1$1') : m[1];
            v = [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
        } else {
            m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(c);
            if (!m) return -1;
            v = [+m[1], +m[2], +m[3]];
        }
        return rgbLum(v);
    }

    /**
     * The relative luminance of [r, g, b] (0..255).
     * @param {number[]} c
     * @returns {number}
     */
    function rgbLum(c: number[]): number {
        var v = [c[0] || 0, c[1] || 0, c[2] || 0];
        if (LM.utils && typeof LM.utils.rgbLuminance === 'function') return LM.utils.rgbLuminance(v[0]!, v[1]!, v[2]!);
        v = v.map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); });
        return 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!;
    }

    /** @param {number} a @param {number} b */
    function ratio(a: number, b: number) { return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }

    /* ---- uiAccent ------------------------------------------------------ */

    var accSig = '';
    var accentObserver: MutationObserver | null = null;
    var accentRoot: HTMLElement | null = null;

    /**
     * Recompute --lm-w-acc: the accent colour for text on window panels.
     * Falls back to --lm-tc when the accent doesn't contrast enough.
     */
    function uiAccent() {
        var r = document.documentElement, cs = r && r.style;
        if (!cs || typeof cs.getPropertyValue !== 'function') return;
        var mc  = cs.getPropertyValue('--lm-mc').trim(),
            pc  = cs.getPropertyValue('--lm-pc').trim(),
            pc2 = cs.getPropertyValue('--lm-pc2').trim(),
            tc  = cs.getPropertyValue('--lm-tc').trim();
        var sig = mc + '|' + pc + '|' + pc2 + '|' + tc;
        if (sig === accSig && accentRoot === r && cs.getPropertyValue('--lm-w-acc').trim()) return;
        accSig = sig;

        var lm = lum(mc), lp = lum(pc), lp2 = lum(pc2), lt = lum(tc);
        var acc = 'var(--lm-mc, #01d9cc)';
        if (lm >= 0 && lt >= 0 && (lp >= 0 || lp2 >= 0)) {
            var worst  = Math.min(lp >= 0 ? ratio(lm, lp) : 99, lp2 >= 0 ? ratio(lm, lp2) : 99);
            var worstT = Math.min(lp >= 0 ? ratio(lt, lp) : 99, lp2 >= 0 ? ratio(lt, lp2) : 99);
            if (worst < 3 && worstT > worst) acc = 'var(--lm-tc, #ffffff)';
        }
        if (cs.getPropertyValue('--lm-w-acc').trim() !== acc) cs.setProperty('--lm-w-acc', acc);
        uiSolid(cs, pc, tc, mc);
    }

    /* ---- uiSolid ------------------------------------------------------- */

    /**
     * Parse #rgb, #rgba, #rrggbb, #rrggbbaa, rgb() or rgba() into [r, g, b, alpha 0..1], else null.
     * @param {string} c
     * @returns {number[] | null}
     */
    function rgbaOf(c: string): number[] | null {
        var m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(c);
        if (m) {
            var h = m[1] || '';
            if (h.length <= 4) h = h.replace(/(.)/g, '$1$1');
            return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16), h.length === 8 ? parseInt(h.substr(6, 2), 16) / 255 : 1];
        }
        m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/i.exec(c);
        if (!m) return null;
        var a = m[4] === undefined ? 1 : +m[4] / (m[5] ? 100 : 1);
        return [Math.min(255, +(m[1] || 0)), Math.min(255, +(m[2] || 0)), Math.min(255, +(m[3] || 0)), Math.max(0, Math.min(1, a))];
    }

    /** sRGB mix: w of a, the rest b. @param {number[]} a @param {number[]} b @param {number} w */
    function mixRgb(a: number[], b: number[], w: number): number[] {
        return [0, 1, 2].map(function (i) { return Math.round((a[i] || 0) * w + (b[i] || 0) * (1 - w)); });
    }

    /** @param {number[]} v */
    function rgbCss(v: number[]) { return 'rgb(' + v[0] + ', ' + v[1] + ', ' + v[2] + ')'; }

    /**
     * Owner 2026-12-14 (the Team Target actions read as grey text on a see-through panel with the menu's
     * tab icons behind it): the colours of an opaque menu surface from the theme. --lm-w-solid is the
     * panel colour at full opacity (a see-through one laid over black, or white when it is light, never the
     * menu picture); --lm-w-text the menu text colour when it reaches 4.5:1 on it, else white or black,
     * whichever reads better; --lm-w-text-dim that text dimmed (a disabled item): 4.5:1 when the text
     * has room for it, else 70% of the text's contrast, never under 3:1;
     * --lm-w-icon the accent when it reaches 3:1, else the text; --lm-w-hover a light tint of the text.
     * Removed when the panel colour cannot be read (the CSS falls back to the theme variables).
     * @param {CSSStyleDeclaration} cs @param {string} pc @param {string} tc @param {string} mc
     */
    function uiSolid(cs: CSSStyleDeclaration, pc: string, tc: string, mc: string) {
        var names = ['--lm-w-solid', '--lm-w-text', '--lm-w-text-dim', '--lm-w-icon', '--lm-w-hover'];
        var p = rgbaOf(pc);
        if (!p) {
            names.forEach(function (n) { if (cs.getPropertyValue(n)) cs.removeProperty(n); });
            return;
        }
        var pa = p[3] === undefined ? 1 : p[3];
        var bg = mixRgb(p, rgbLum(p) > 0.4 ? [255, 255, 255] : [0, 0, 0], pa), lb = rgbLum(bg);
        /** @param {string} c @returns {number[] | null} the colour laid over the panel */
        var on = function (c: string): number[] | null { var v = rgbaOf(c); return v ? mixRgb(v, bg, v[3] === undefined ? 1 : v[3]) : null; };
        var text = on(tc);
        if (!text || ratio(rgbLum(text), lb) < 4.5) text = ratio(1, lb) >= ratio(0, lb) ? [255, 255, 255] : [0, 0, 0];
        /* dimmed: 4.5:1 where the text has room for it (from 6.4:1), else 70% of the text's contrast, never under 3:1 */
        var lt = ratio(rgbLum(text), lb), want = Math.max(3, Math.min(4.5, lt * 0.7)), dim = text;
        for (var w = 0.3; w < 1; w += 0.02) {
            var d = mixRgb(text, bg, w);
            if (ratio(rgbLum(d), lb) >= want) { dim = d; break; }
        }
        var icon = on(mc);
        if (!icon || ratio(rgbLum(icon), lb) < 3) icon = text;
        var vals = [bg, text, dim, icon, mixRgb(text, bg, 0.14)].map(rgbCss);
        names.forEach(function (n, i) { var v = vals[i] || ''; if (cs.getPropertyValue(n).trim() !== v) cs.setProperty(n, v); });
    }

    /* ---- uiKit --------------------------------------------------------- */

    function uiKit() {
        if (document.getElementById('lm-ui-kit')) return;
        var mix = false;
        try { mix = !!(window.CSS && CSS.supports && CSS.supports('color', 'color-mix(in srgb, red 50%, transparent)')); } catch (e) { }
        var A = function (/** @type {string} */ c: string, /** @type {string} */ k: string) { return mix ? 'color-mix(in srgb, ' + c + ' ' + k + ', transparent)' : c; };
        var op = 'calc(max(var(--lm-op, 1), 0.82) * 100%)';
        var s1 = A('var(--lm-pc, #00243e)', op), s2 = A('var(--lm-pc2, #002f52)', op);
        var st = document.createElement('style');
        st.id = 'lm-ui-kit';
        st.textContent =
            ':root{--lm-w-fs:calc(12px * var(--lm-font-scale, 1));--lm-w-fs-s:calc(11px * var(--lm-font-scale, 1));--lm-w-title:calc(14px * var(--lm-font-scale, 1));--lm-w-gap:6px;--lm-w-pad:8px 12px;--lm-w-hpad:4px 6px 4px 12px;' +
            '--lm-w-ctl:28px;--lm-w-x:36px;' +
            '--lm-w-surface:' + s1 + ';' +
            /* #198: a window has the main menu panel's look: Themes' menu background picture over the
             * panel colour, laid out as on the menu panels (the screen's size, fixed: setMenuBg of
             * app-theme-apply.js), so a window shows the picture, colours and texture the player chose.
             * It was the panel colour over the picture (a plain box). No picture: the panel colour. */
            '--lm-w-bg:var(--lm-menu-bg, none) center/100vw 100vh no-repeat fixed,linear-gradient(' + s1 + ',' + s1 + ');' + /* i18n-ok: CSS */
            /* the title bar: panel colour 2 fading into the window (its picture shows through). #200 UI200-R02:
             * it stays panel colour 2 under the title text (to 70%) and fades only below it, so a title is never
             * drawn straight on a bright or busy picture; it faded from the top, which left the text half on the picture */
            '--lm-w-head:linear-gradient(180deg,' + s2 + ' 0%,' + s2 + ' 70%,transparent 100%);' + /* i18n-ok: CSS */
            '--lm-w-sep:' + (mix ? A('var(--lm-tc, #fff)', '10%') : 'rgba(255,255,255,.1)') + ';' +
            '--lm-w-btn:' + (mix ? A('var(--lm-tc, #fff)', '6%') : 'rgba(255,255,255,.06)') + ';' +
            '--lm-w-btn-h:' + (mix ? A('var(--lm-tc, #fff)', '14%') : 'rgba(255,255,255,.14)') + ';' +
            /* a text field's backing: panel colour 2, as the menu's own fields (app-theme-apply.js), at the
             * windows' surface opacity. #200 review UI200-R02: it was rgba(0,0,0,.22), so a field showed the
             * picture through it and its text could be lost on a bright or busy picture */
            '--lm-w-field:' + s2 + '}' +
            '#lm-notif-panel{--lm-w-fs:12px;--lm-w-fs-s:11px;--lm-w-title:14px}' +
            '@media (pointer:coarse){:root{--lm-w-ctl:36px;--lm-w-x:40px}}' +
            '.lm-modal-container{border-radius:var(--lm-radius,6px);box-shadow:0 8px 32px rgba(0,0,0,.5);' +
            'border:1px solid var(--lm-pc2,rgba(255,255,255,.12));border-top:3px solid var(--lm-mc,#01d9cc);box-sizing:border-box}' +
            '.lm-modal-overlay .lm-modal-container{font-family:var(--lm-hud-font,\'Ubuntu\',\'Inter\',sans-serif)}' +
            ':where(.lm-w) :focus-visible{outline:2px solid var(--lm-mc,#01d9cc);outline-offset:1px}' +
            ':where(.lm-w) ::-webkit-scrollbar{width:8px;height:8px}' +
            ':where(.lm-w) ::-webkit-scrollbar-thumb{background:' + (mix ? A('var(--lm-tc, #fff)', '22%') : 'rgba(255,255,255,.22)') + ';border-radius:var(--lm-radius-s,4px)}' +
            ':where(.lm-w) ::-webkit-scrollbar-track{background:transparent}';
        (document.head || document.documentElement).appendChild(st);
        uiAccent();
        var root = document.documentElement;
        if (accentObserver && accentRoot === root) return;
        if (accentObserver) accentObserver.disconnect();
        accentObserver = null;
        accentRoot = null;
        try {
            var observer = new MutationObserver(function () {
                if (accentObserver === observer) uiAccent();
            });
            observer.observe(root, { attributes: true, attributeFilter: ['style'] });
            accentObserver = observer;
            accentRoot = root;
        } catch (e) { }
    }

    /* ---- shared UI element, control, shield & toast helpers ----------- */

    /** Create an element with optional inline CSS, textContent, and attributes.
     * @template {keyof HTMLElementTagNameMap} K
     * @param {K} tag @param {string | null} [css] @param {string | null} [text] @param {Record<string, string>} [attrs]
     * @returns {HTMLElementTagNameMap[K]} */
    function createUiEl<K extends keyof HTMLElementTagNameMap>(tag: K, css?: string | null, text?: string | null, attrs?: Record<string, string>): HTMLElementTagNameMap[K] {
        var e = document.createElement(tag);
        if (css) e.style.cssText = css;
        if (text != null) e.textContent = text;
        if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
        return e;
    }

    /** Per-window / per-HUD localised label registry and button factory. */
    class LocalizedControls {
        declare buttonClass: string;
        declare labels: Array<() => void>;
        /** @param {string} buttonClass */
        constructor(buttonClass: string) {
            this.buttonClass = buttonClass;
            /** @type {Array<() => void>} */
            this.labels = [];
        }
        /** Register a label updater function and run it immediately. @param {() => void} fn */
        register(fn: () => void) {
            this.labels.push(fn);
            fn();
        }
        /** Re-run registered label updaters on language change, isolating single failures. */
        refresh() {
            for (var i = 0; i < this.labels.length; i++) {
                try { this.labels[i](); } catch (e) { }
            }
        }
        /** Build an isolated button with static or reactive label/title text.
         * @param {string | (() => string)} label @param {string | (() => string)} title @param {(e: MouseEvent) => void} onClick @param {string} [css]
         * @returns {HTMLButtonElement} */
        button(label: string | (() => string), title: string | (() => string), onClick: (e: MouseEvent) => void, css?: string): HTMLButtonElement {
            var b = createUiEl('button', css || '', null, { type: 'button', 'class': this.buttonClass });
            var setLabel = function () {
                var l = typeof label === 'function' ? label() : label;
                var t = typeof title === 'function' ? title() : title;
                b.textContent = l;
                b.setAttribute('title', t || l);
            };
            if (typeof label === 'function' || typeof title === 'function') this.register(setLabel);
            else setLabel();
            b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); onClick(e); });
            return b;
        }
    }

    /** Stop pointer/wheel events and editable-control key events from reaching the game canvas.
     * @param {HTMLElement} node */
    function shieldInput(node: HTMLElement) {
        ['mousedown', 'mouseup', 'pointerdown', 'touchstart', 'touchend', 'wheel', 'contextmenu', 'dblclick'].forEach(function (t) {
            node.addEventListener(t, function (e) { e.stopPropagation(); }, { passive: true });
        });
        ['keydown', 'keyup', 'keypress'].forEach(function (t) {
            node.addEventListener(t, function (e) {
                var target = /** @type {HTMLElement | null} */ ((e.target) as HTMLElement | null);
                if (target && /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) e.stopPropagation();
            });
        });
    }

    /** Show a plain-text toastr notification safely escaped for toastr's HTML sink.
     * Returns what toastr returns (its jQuery element, for toastr.clear), or undefined when nothing was shown
     * (no toastr, no escaper: fails closed, or toastr threw).
     * @param {'success' | 'info' | 'warning' | 'error'} kind @param {unknown} text @param {Record<string, unknown>} [opts] @returns {unknown} */
    function showPlainToast(kind: 'success' | 'info' | 'warning' | 'error', text: unknown, opts?: Record<string, unknown>): unknown {
        if (!window.toastr || typeof window.toastr[kind] !== 'function') return;
        var esc = LM.utils && typeof LM.utils.escapeBasic === 'function' ? LM.utils.escapeBasic : null;
        if (!esc) return;
        var msg = esc(String(text));
        try {
            return opts ? window.toastr[kind](msg, '', opts) : window.toastr[kind](msg);
        } catch (e) { return; }
    }

    /** Ensure a fixed Canvas2D overlay element exists right after the game canvas.
     * @param {HTMLElement} game @param {HTMLCanvasElement | null} ov @param {string} id @returns {HTMLCanvasElement} */
    function ensureOverlayCanvas(game: HTMLElement, ov: HTMLCanvasElement | null, id: string): HTMLCanvasElement {
        if (!ov) {
            ov = document.createElement('canvas');
            ov.id = id;
            ov.style.cssText = 'position:fixed;pointer-events:none;';
        }
        var z = getComputedStyle(game).zIndex;
        var targetZ = z && z !== 'auto' ? z : '1';
        var siblingOk = ('nextSibling' in game) ? game.nextSibling === ov : true;
        if (!ov.parentNode || ov.parentNode !== game.parentNode || !siblingOk) {
            /* new, off the page, beside a replaced canvas, or wrong same-parent order: put after
             * the game canvas (#146 LM-B84 / RA-19-04) */
            game.insertAdjacentElement('afterend', ov);
        }
        if (ov.style.zIndex !== targetZ) ov.style.zIndex = targetZ;
        return ov;
    }

    /** Size, position, and clear an overlay Canvas2D element for the current frame.
     * @param {HTMLCanvasElement} ov @param {DOMRect} rect @param {number} dpr @returns {CanvasRenderingContext2D} */
    function prepareOverlayCanvas(ov: HTMLCanvasElement, rect: DOMRect, dpr: number): CanvasRenderingContext2D {
        var w = Math.round(rect.width * dpr), h = Math.round(rect.height * dpr);
        /* only what differs is written: a backing size assignment resets the canvas, a CSS write may
         * relayout; the current values are compared, so an outside change is still corrected (#74 PX-BRIDGE-EXACT-WORK B) */
        if (ov.width !== w) ov.width = w;
        if (ov.height !== h) ov.height = h;
        var st = ov.style, l = rect.left + 'px', t = rect.top + 'px', cw = rect.width + 'px', ch = rect.height + 'px';
        if (st.left !== l) st.left = l;
        if (st.top !== t) st.top = t;
        if (st.width !== cw) st.width = cw;
        if (st.height !== ch) st.height = ch;
        var ctx = /** @type {CanvasRenderingContext2D} */ ((ov.getContext('2d')) as CanvasRenderingContext2D);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, w, h);
        return ctx;
    }

    /* ---- namespace registration ---------------------------------------- */

    LM.theme.uiKit    = uiKit;
    LM.theme.uiAccent = uiAccent;
    LM.ui.el = createUiEl;
    LM.ui.LocalizedControls = LocalizedControls;
    LM.ui.shield = shieldInput;
    LM.ui.toast = showPlainToast;
    LM.ui.ensureOverlayCanvas = ensureOverlayCanvas;
    LM.ui.prepareOverlayCanvas = prepareOverlayCanvas;

    /* ---- backward-compat window globals -------------------------------- */

    if (typeof window.lmUiKit    !== 'function') window.lmUiKit    = uiKit;
    if (typeof window.lmUiAccent !== 'function') window.lmUiAccent = uiAccent;
    window.lmUiKit = uiKit;
})();
