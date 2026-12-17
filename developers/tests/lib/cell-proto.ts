/* The real Canvas2D cell painter of ogario/ogario.v4.js as page code, for the Chrome tests that draw
 * cells the way the game does (glbatch.js): Cell's prototype (draw with its labels,
 * skins and rings; older versions: draw alone) with the helpers it calls, and the gradient avatar of a
 * cell without a valid colour (runtime-globals.js: its cache, hash and painter, a page global as in
 * the game).
 *   proto: '(function (env) { ... return proto; })', called in the page with an env of window, LM,
 *          application, defaultSettings, defaultmapsettings, drawRender, ogario, ogarcopythelb and
 *          profiles (the renderer's own env plus drawRender: the cells' draw calls it);
 *   grad:  statements that declare _getFallbackGradient (and its cache) in the page. */
'use strict';

/* the block that starts at from (an index, or the first place of a string), comments and strings skipped */
function blockOf(src: string, from: number | string): string | null {
    const a = typeof from === 'number' ? from : src.indexOf(from);
    if (a < 0) return null;
    let i = src.indexOf('{', a), depth = 0;
    for (; i < src.length; i++) {
        const ch = src[i], nx = src[i + 1];
        if (ch === '/' && nx === '/') { i = src.indexOf('\n', i); continue; }
        if (ch === '/' && nx === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
        if (ch === '"' || ch === "'" || ch === '`') { for (i++; src[i] !== ch; i++) if (src[i] === '\\') i++; continue; }
        if (ch === '{') depth++;
        else if (ch === '}' && --depth === 0) return src.slice(a, i + 1);
    }
    return null;
}

/* a top-level function of the source by name ('' when the version has none) */
/* a top-level function up to its closing brace at the line start (blockOf reads no regular
 * expression literals: lmFontFamilyName's has quotes in it); '' when absent */
function topFnOf(src: string, name: string): string {
    const a = src.indexOf('\nfunction ' + name + '(');
    const b = a < 0 ? -1 : src.indexOf('\n}', a + 1);
    return b < 0 ? '' : src.slice(a + 1, b + 2) + '\n';
}
function fnOf(src: string, name: string): string {
    return src.includes('\nfunction ' + name + '(') ? (blockOf(src, '\nfunction ' + name + '(') || '').slice(1) + '\n' : '';
}

function sources(text: string): { proto: string; grad: string } {
    const src = text.replace(/\r\n/g, '\n');
    const cellStart = src.indexOf('function ogarbasicassembly(');
    const cellEnd = src.indexOf('}).call(ogarbasicassembly.prototype)');
    const cellMethod = (name: string): string => {
        /* (a JSDoc comment may sit between "=" and "function") */
        const re = new RegExp('\\n\\s*this\\.' + name + ' = (?:\\/\\*\\*[^]*?\\*\\/ )?function', 'g');
        re.lastIndex = cellStart;
        let m: RegExpExecArray | null = null;
        for (let x: RegExpExecArray | null; (x = re.exec(src)) && x.index < cellEnd;) m = x;
        const b = m ? blockOf(src, src.indexOf('function', m.index)) : null;
        if (!b) throw new Error('cell method ' + name + ' not found');
        return b;
    };
    const lmc = blockOf(src, '\nfunction lmColorInt(');
    const skins = blockOf(src, '\nfunction lmSkinsShown(');
    if (!lmc || !skins) throw new Error('lmColorInt / lmSkinsShown not found');
    const grad = ['\nvar _fallbackGradientCache', '\nvar _FALLBACK_GRADIENT_MAX', '\nvar _FALLBACK_GRADIENT_SIZE'].map((k) => {
        const a = src.indexOf(k);
        return a < 0 ? '' : src.slice(a + 1, src.indexOf('\n', a + 1));
    }).join('\n') + '\n' + fnOf(src, '_djb2Hash') + fnOf(src, '_getFallbackGradient');
    /* the whole cell prototype (draw with its labels, skins and rings) and the text canvases, when found;
     * the prototype block's head: its JSDoc (@this on the function, the doc of reset) may sit in it */
    const protoM = /\n    \((?:\/\*\*[^\n]*?\*\/ )?function \(\) \{\n(?: *\/\*\*[^]*?\*\/\n)? *this\.reset = function/.exec(src);
    const protoA = protoM ? protoM.index + 1 : -1, txtA = src.indexOf('    function irenderfromagario() {');
    const wholeProto = protoA > 0 && protoA < cellEnd && txtA > 0 && txtA < cellStart;
    const proto = '(function (env) {\n' +
        'var window = env.window, LM = env.LM, legendmod = env.LM, application = env.application, defaultSettings = env.defaultSettings,\n' +
        '  defaultmapsettings = env.defaultmapsettings, drawRender = env.drawRender, ogario = env.ogario, ogarcopythelb = env.ogarcopythelb,\n' +
        '  SpecialEffectPlayers = {}, profiles = env.profiles || [], dyinglight1load = "no", _EAT_PULSE_DURATION = 150, _EAT_PULSE_MAGNITUDE = 0.08;\n' +
        skins.slice(1) + '\n' + lmc.slice(1) + '\nvar _lmColorIntCache = new Map(), _lmColorCtx = null;\n' +
        /* the own colour and "Player 1 & 2" glow rules (absent in older versions) */
        ['lmOwnColorPlaying', 'lmOwnBodyColor', 'lmBodyColorOverride', 'lmCellSkinFades', 'lmCellBodyTint', 'lmColorRgba', 'lmMbShadowOn', 'lmMbShadowColor', '_lmMbOwnLive', 'lmMbUnitValid', 'lmLabelFamily'].map((n) => fnOf(src, n)).join('') +
        (src.includes('\nvar _lmColorRgbaCache') ? 'var _lmColorRgbaCache = new Map(), _lmCellTintCache = new Map(), _lmCellTintFor = { br: 0, sat: 0 };\n' : '') +
        /* the font revision's family helpers lmLabelFamily calls, with their Set (absent in older versions) */
        (src.includes('\nfunction lmFontFamiliesUse(') ? 'var _lmFontSeen;\n' + ['lmFontFamilyName', 'lmFontFamiliesUse', 'lmFontUse'].map((n) => topFnOf(src, n)).join('') : '') +
        /* the world skin key, Dying Light off: the cell's own key, no virus picture (absent in older versions) */
        (src.includes('\nfunction lmWorldSkinKey(') ? fnOf(src, 'lmWorldSkinKey') + 'var _lmDl = false, _lmDlVirus = null;\n' : '') +
        /* the multibox ring of the cell you control (unit 1 while multiboxPlayerEnabled is set) */
        'function checkVideos() { }\nfunction lmMultiboxControlledPlayer() { return window.multiboxPlayerEnabled ? 2 : 1; }\n' +
        ['LM_MB_RING_MIN_SCREEN_PX', 'LM_MB_RING_DEFAULT_COLORS', '_lmMbSlotCol', 'LM_MB_RING_SIZE', '_lmMbRingOut'].map((n) => {
            const m = new RegExp('\\nvar ' + n + ' = [^\\n]*').exec(src);
            return m ? m[0].slice(1) : '';
        }).join('\n') + '\n' +
        ['lmMultiboxRingPlayer', 'lmMbSlotColor', 'lmMultiboxRing'].map((n) => (blockOf(src, '\nfunction ' + n + '(') || '').slice(1)).join('\n') + '\n' +
        (wholeProto ? src.slice(txtA, cellStart) + '\nvar proto = {};\n' + src.slice(protoA, cellEnd) + '}).call(proto);\nreturn proto;\n})'
            : 'return { draw: ' + cellMethod('draw') + ' };\n})');
    return { proto, grad };
}

const api = { sources, blockOf };
export = api;
