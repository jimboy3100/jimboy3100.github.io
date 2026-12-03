/* the language number (1..16): the one chosen in Legend Mod, else the browser's, else English */
function lmxExtLang(chosen: unknown): number {
    // Preserve native parseInt coercion for storage values, including null and numbers.
    var n = parseInt(chosen as string, 10);
    if (n >= 1 && n <= LMX_EXT_CODES.length) return n;
    var two = String((navigator && navigator.language) || '').slice(0, 2).toLowerCase();
    /* older Android WebViews report Indonesian with the old code "in" */
    var i = LMX_EXT_CODES.indexOf(two === 'in' ? 'id' : two);
    return i >= 0 ? i + 1 : 1;
}
/* the text of key in language n (1..16), English when that language has none */
function lmxExtText(key: string, n?: number): string {
    var row = LMX_EXT_TEXTS[key];
    if (!row) return key;
    return row[(n || 1) - 1] || row[0];
}
