/* Legend Mod — canonical CSS colour helpers.
 *
 * The explicit-module pilot (#253 workstream G, developers/REPOSITORY.md "Explicit module sources"):
 * this source is a TypeScript module. Its helpers are named exports, so a typed consumer takes
 * their types with `import type` (developers/types/lm-globals.d.ts LmUtils does), never a copy.
 * build-typescript.js still emits a classic script at the same public URL: it drops the export
 * keywords and wraps the file in one strict function, so no helper becomes a global name; the
 * facade at the end keeps every public name below.
 *
 * Consolidates colour-related utilities scattered across the codebase:
 *   _lmCssColor(c)   (LMexpress.js L246) — sanitize a CSS colour string
 *   _lmxCssUrl(u)    (LMexpress.js L245) — sanitize a CSS url() value
 *   hex 0x→rgb       (skinsAndDeals.js, 3 locations) — integer to rgb()
 *   fainter(gc)      (LMmobile.js L307) — dim a #hex colour's alpha
 *   lum(hex)         (LMexpress.js L8042 inside lmUiAccent) — hex luminance
 *
 * Exposes:
 *   LM.utils.cssColor(c)       — sanitize for CSS color
 *   LM.utils.cssUrl(u)         — sanitize for CSS url()
 *   LM.utils.hexToRgb(hex)     — 0xRRGGBB integer → "rgb(r,g,b)"
 *   LM.utils.hexToRgba(hex, a) — same with alpha
 *   LM.utils.luminance(hex)    — relative luminance of a #hex string
 *   LM.utils.parseHex3or6(str) — expand #abc to #aabbcc, return [r,g,b]
 */

/** Sanitize a string for use as a CSS colour value.
 * @param {unknown} c
 * @returns {string} */
export function cssColor(c: unknown): string {
    return String(c == null ? '' : c).replace(/[^#a-zA-Z0-9(),.%\s-]/g, '');
}

/** Sanitize a string for use inside CSS url(...).
 * @param {unknown} u
 * @returns {string} */
export function cssUrl(u: unknown): string {
    return String(u == null ? '' : u).replace(/["'()<>\\\s`]/g, '');
}

/**
 * Convert a 0xRRGGBB integer to "rgb(r,g,b)".
 * Used by skin shop for cellColor display.
 * @param {number|string} hex — integer or hex string like "0xFF00AA"
 * @returns {string}
 */
export function hexToRgb(hex: number | string): string {
    var n = typeof hex === 'string' ? parseInt(hex, 16) : hex;
    if (!isFinite(n)) return 'rgb(0,0,0)';
    return 'rgb(' + ((n >> 16) & 0xFF) + ',' + ((n >> 8) & 0xFF) + ',' + (n & 0xFF) + ')';
}

/** Same as hexToRgb but with an alpha channel.
 * An omitted or non-finite alpha is 1; an explicit 0 stays transparent (#146 B66) and the
 * value is clamped to 0..1.
 * @param {number|string} hex
 * @param {number} [a]
 * @returns {string} */
export function hexToRgba(hex: number | string, a?: number): string {
    var n = typeof hex === 'string' ? parseInt(hex, 16) : hex;
    var alpha = typeof a === 'number' && isFinite(a) ? Math.max(0, Math.min(1, a)) : 1;
    if (!isFinite(n)) return 'rgba(0,0,0,' + alpha + ')';
    return 'rgba(' + ((n >> 16) & 0xFF) + ',' + ((n >> 8) & 0xFF) + ',' + (n & 0xFF) + ',' + alpha + ')';
}

/**
 * Parse a 3- or 6-digit hex string (#abc or #aabbcc) to [r, g, b].
 * Returns null if the string is not a valid hex colour.
 * @param {string} str
 * @returns {number[]|null}
 */
export function parseHex3or6(str: string): number[] | null {
    var m = String(str || '').match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!m) return null;
    var h = m[1] || '';
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    return [parseInt(h.substring(0, 2), 16), parseInt(h.substring(2, 4), 16), parseInt(h.substring(4, 6), 16)];
}

/**
 * Relative luminance of sRGB 0..255 channel values (for WCAG contrast).
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @returns {number} 0..1
 */
export function rgbLuminance(r: number, g: number, b: number): number {
    var vals = [r, g, b];
    for (var i = 0; i < 3; i++) {
        var c = vals[i]! / 255;
        vals[i] = c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }
    return 0.2126 * vals[0]! + 0.7152 * vals[1]! + 0.0722 * vals[2]!;
}

/**
 * Relative luminance of a hex colour string (for WCAG contrast).
 * @param {string} hex — "#RRGGBB" or "#RGB"
 * @returns {number} 0..1
 */
export function luminance(hex: string): number {
    var rgb = parseHex3or6(hex);
    return rgb ? rgbLuminance(rgb[0]!, rgb[1]!, rgb[2]!) : 0;
}

/* The classic facade (once per page): LM.utils and the old global names. */
if (!window._lmCssColorLoaded) {
    window._lmCssColorLoaded = true;

    var LM: LmModules = window.LM || (window.LM = {});
    LM.utils = LM.utils || {};

    LM.utils.cssColor     = cssColor;
    LM.utils.cssUrl       = cssUrl;
    LM.utils.hexToRgb     = hexToRgb;
    LM.utils.hexToRgba    = hexToRgba;
    LM.utils.parseHex3or6 = parseHex3or6;
    LM.utils.rgbLuminance = rgbLuminance;
    LM.utils.luminance    = luminance;

    /* Global aliases expected by theme/CSS builders (_lmxCssUrl: avoids overriding ogario's _lmCssUrl). */
    if (typeof window._lmxCssUrl !== 'function')  window._lmxCssUrl  = cssUrl;
    if (typeof window._lmCssColor !== 'function') window._lmCssColor = cssColor;
}
