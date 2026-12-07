'use strict';
import fs = require('node:fs');
import path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..', '..');

const LEGACY_MAP: Record<string, string> = {
    'ogario/ogario.v4.js': 'LMexpress/engine/ogario.v4.js',
    'ogario/ogario.v4.master.js': 'LMexpress/engine/ogario.v4.master.js',
    'ogario/spect.js': 'LMexpress/engine/spect.js',
    'ogario/hotkeysCommand.js': 'LMexpress/engine/hotkeysCommand.js',
    'ogario/gamepad.js': 'LMexpress/engine/gamepad.js',
    'ogario/mergetimer.js': 'LMexpress/engine/mergetimer.js',
    'ogario/autoplay.js': 'LMexpress/engine/autoplay.js',
    'ogario/anti.js': 'LMexpress/engine/anti.js',
    'ogario/captcha.js': 'LMexpress/engine/captcha.js',
    'ogario/wasm_quadtree.js': 'LMexpress/engine/wasm_quadtree.js',
    'ogario/quadtree.js': 'LMexpress/engine/quadtree.js',
    'ogario/skinregistry.js': 'LMexpress/engine/skinregistry.js',
    'ogario/skinresolver.js': 'LMexpress/engine/skinresolver.js',
    'ogario/ogario.v4.static.js': 'LMexpress/engine/ogario.v4.static.js',
    'ogario/senpa_module.js': 'LMexpress/engine/senpa_module.js',
    'ogario/themes/catalogue.json': 'LMexpress/themes/catalogue.json',
    'extras/dyinglight.js': 'LMexpress/utils/dyinglight.js',
    'extras/buffer.js': 'LMexpress/utils/buffer.js',
    'extras/legendhelper.js': 'LMexpress/utils/legendhelper.js',
    'extras/BleedingMod.js': 'LMexpress/utils/BleedingMod.js',
    'extras/rotating500images.js': 'LMexpress/utils/rotating500images.js',
    'extras/jim.lm': 'developers/tests/fixtures/jim.lm',
    'agarscripts/DiscordSIP.user.js': 'LMexpress/utils/DiscordSIP.user.js',
    'css/legend.css': 'LMexpress/css/legend.css',
    'css/ogario.v3.css': 'LMexpress/css/ogario.v3.css',
    'languages/LanguagePackHandler.js': 'LMexpress/utils/LanguagePackHandler.js',
    'lib/protobuf.min.js': 'LMexpress/vendor/protobuf.min.js'
};

const OBJ_OPENS: Record<string, string> = {
    Settings: '    Settings = {',
    application: '    var application = window.application = {',
    LM: '    var LM = {',
    drawRender: '    window.drawRender = {',
    hotkeysSetup: '    var hotkeysSetup = {',
    core: '    window.core = {'
};

const OBJ_CLOSES: Record<string, string> = {
    Settings: '    };',
    application: '    };',
    LM: '    };\n    window.legendmod = LM;',
    drawRender: '    };',
    hotkeysSetup: '    };\n    window.legendmod2 = drawRender;\n    window.legendmod6 = hotkeysSetup;',
    core: '    };'
};

function parseBootModules(loaderPath: string, subDir: string): string[] {
    const src = fs.readFileSync(loaderPath, 'utf8');
    const mods: string[] = [];
    const joinSub = (rel: string): string => {
        const clean = rel.replace(/^\/+/, '');
        if (subDir && clean.startsWith(subDir + '/')) {
            return path.join(path.dirname(loaderPath), clean);
        }
        return path.join(path.dirname(loaderPath), subDir, clean);
    };
    for (const m of src.matchAll(/\[\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*\]/g)) {
        const a = m[1], b = m[2];
        const rel = a.endsWith('.js') ? a : b;
        if (rel.endsWith('.js')) mods.push(joinSub(rel));
    }
    if (!mods.length) {
        for (const m of src.matchAll(/['"]([a-zA-Z0-9_/-]+\.js)['"]/g)) {
            const p = joinSub(m[1]);
            if (fs.existsSync(p)) mods.push(p);
        }
    }
    return mods;
}

function endBeforeTrailingComments(s: string): number {
    let i = s.length;
    while (i > 0) {
        while (i > 0 && s.charCodeAt(i - 1) <= 32) i--;
        if (i >= 2 && s[i - 2] === '*' && s[i - 1] === '/') {
            const open = s.lastIndexOf('/*', i - 2);
            if (open >= 0) { i = open; continue; }
        }
        const nl = s.lastIndexOf('\n', i - 1);
        const line = s.slice(nl + 1, i);
        if (/^\s*\/\//.test(line)) { i = nl >= 0 ? nl : 0; continue; }
        break;
    }
    return i;
}

/* a marker of the rebuild that a file no longer has: stop (a passed-through file left the rebuilt
 * monolith invalid JavaScript, read by 100+ tests) */
function need(at: number, rel: string, what: string): number {
    if (at < 0) throw new Error('source-paths.js readEngineCore: ' + rel + ' no longer has ' + what + ' (update the rebuild for its new text)');
    return at;
}

/* ARCH-OVERLAYS-SPLIT: the Canvas2D painters and the stand-in 2D context of the PixiJS canvas backend
 * split out of render/render-2d-overlays.js, loaded in this order just before it (render-2d-overlays.js
 * last, with drawRender.render and init). readSource of render-2d-overlays.js puts their members back at
 * the head of its merge call, in load order, so a slicer finds the moved code where it was. (The engine
 * core rebuild joins them like every drawRender merge.) */
const RENDER_2D_FAMILY = ['render-2d-pixi-ctx', 'render-2d-pixi-draw', 'render-2d-pixi-path', 'render-2d-pixi-removed',
    'render-2d-guides', 'render-2d-map', 'render-2d-borders-food', 'render-2d-rings', 'render-2d-areas'];
const RENDER_2D_MERGE = 'window._lmMergeDescriptors(drawRender, {\n';
/* render-2d-overlays.js (its text given, \n line ends) with the members of the family files */
function joinRender2dFamily(root: string, owner: string): string {
    const dir = path.join(root, 'LMexpress', 'engine', 'core', 'render');
    /* a revision from before the split: render-2d-overlays.js holds them */
    if (RENDER_2D_FAMILY.every((name) => !fs.existsSync(path.join(dir, name + '.js')))) return owner;
    const members = RENDER_2D_FAMILY.map((name) => {
        const rel = 'render/' + name + '.js', txt = fs.readFileSync(path.join(dir, name + '.js'), 'utf8').replace(/\r\n/g, '\n');
        const from = need(txt.indexOf(RENDER_2D_MERGE), rel, 'its merge call') + RENDER_2D_MERGE.length;
        return txt.slice(from, need(txt.lastIndexOf('\n    });\n    window._lmCore_'), rel, 'the close of its merge call before its flag') + 1);
    });
    const at = need(owner.indexOf(RENDER_2D_MERGE), 'render/render-2d-overlays.js', 'its merge call') + RENDER_2D_MERGE.length;
    return owner.slice(0, at) + members.join('') + owner.slice(at);
}

/* #80 D2: the multibox reconciliation family split out of multibox/mb-food-dedup.js, loaded in this
 * order just before it (mb-food-dedup.js last, with its flag). The rebuild and readSource of
 * mb-food-dedup.js join their bodies back in that order, so a slicer finds the moved code where it was. */
const MB_FOOD_FAMILY = ['mb-feed-match', 'mb-looks', 'mb-twins', 'mb-observations', 'mb-motion-conf', 'mb-food-store', 'mb-food-frame'];
/* where a family file's code starts: after its header comment (the one after // @ts-check) */
function afterHeader(txt: string, rel: string): number {
    const at = need(txt.indexOf('// @ts-check\n'), rel, '// @ts-check');
    return need(txt.indexOf('*/\n', at), rel, 'its header comment') + 3;
}
/* mb-food-dedup.js (its text given, \n line ends) with the bodies of the family files before it */
function joinMbFoodFamily(root: string, owner: string): string {
    const dir = path.join(root, 'LMexpress', 'engine', 'core', 'multibox');
    /* a revision from before the split (glbatch --pixi's frozen reference): mb-food-dedup.js holds them */
    if (MB_FOOD_FAMILY.every((name) => !fs.existsSync(path.join(dir, name + '.js')))) return owner;
    let bodies = '';
    for (const name of MB_FOOD_FAMILY) {
        const rel = 'multibox/' + name + '.js';
        const txt = fs.readFileSync(path.join(dir, name + '.js'), 'utf8').replace(/\r\n/g, '\n');
        const flagAt = need(txt.lastIndexOf('\nwindow._lmCore_' + name.replace(/-/g, '_') + ' = true;'), rel, 'its window._lmCore_ flag');
        bodies += txt.slice(afterHeader(txt, rel), flagAt).replace(/\s+$/, '') + '\n';
    }
    const at = afterHeader(owner, 'multibox/mb-food-dedup.js');
    return owner.slice(0, at) + bodies + owner.slice(at);
}

/* #80 B2 / A7: the cell files split out of world/cell-model.js, loaded in this order just before it.
 * The rebuild and readSource of cell-model.js put each back where it was: irenderfromagario
 * (cell-labels.js), the indexed lists, the pool and the constructor before the window aliases, and
 * each file's prototype block, in load order, at the head of the one prototype block of cell-model.js
 * (the slicers cut quickSwapDelete .. }).call(ogarbasicassembly.prototype) and the like). */
const CELL_FAMILY = ['cell-index', 'cell-pool', 'cell-entity', 'cell-jelly', 'cell-motion', 'cell-labels'];
const CELL_PROTO_HEAD = /\n {4}\(\s*(?:\/\*\*[^\n]*?\*\/\s*)?function \(\) \{\n/;
const CELL_PROTO_END = '\n    }).call(ogarbasicassembly.prototype);';
/* cell-model.js (its text given, \n line ends) with the cell files put back */
function joinCellFamily(root: string, owner: string): string {
    const dir = path.join(root, 'LMexpress', 'engine', 'core', 'world');
    /* a revision from before the split (glbatch --pixi's frozen reference): cell-model.js holds them */
    if (CELL_FAMILY.every((name) => !fs.existsSync(path.join(dir, name + '.js')))) return owner;
    const tops: Record<string, string> = {};
    let protos = '';
    for (const name of CELL_FAMILY) {
        const rel = 'world/' + name + '.js';
        const txt = fs.readFileSync(path.join(dir, name + '.js'), 'utf8').replace(/\r\n/g, '\n');
        const flagAt = need(txt.lastIndexOf('\nwindow._lmCore_' + name.replace(/-/g, '_') + ' = true;'), rel, 'its window._lmCore_ flag');
        /* from the newline that ends its header: the prototype block's IIFE can be its first statement */
        const body = txt.slice(afterHeader(txt, rel) - 1, flagAt);
        const iifeAt = body.indexOf('\n(function () {\n');
        tops[name] = (iifeAt >= 0 ? body.slice(0, iifeAt) : body).replace(/^\n+/, '').replace(/\s+$/, '') + '\n';
        if (iifeAt < 0) continue;
        const iife = body.slice(iifeAt), m = CELL_PROTO_HEAD.exec(iife);
        if (!m) throw new Error('source-paths.js readEngineCore: ' + rel + ' no longer has its prototype block');
        const endAt = need(iife.indexOf(CELL_PROTO_END), rel, '}).call(ogarbasicassembly.prototype);');
        protos += iife.slice(m.index + m[0].length, endAt) + '\n';
    }
    const at = afterHeader(owner, 'world/cell-model.js');
    const txt = owner.slice(0, at) + tops['cell-labels'] + tops['cell-index'] + tops['cell-pool'] + tops['cell-entity'] + tops['cell-motion'] + owner.slice(at);
    const m = CELL_PROTO_HEAD.exec(txt);
    if (!m) throw new Error('source-paths.js readEngineCore: world/cell-model.js no longer has its prototype block');
    const headEnd = m.index + m[0].length;
    return txt.slice(0, headEnd) + protos + txt.slice(headEnd);
}

/* The rebuild below is read once per process and root (a test and the libraries it loads read
 * ogario.v4.js several times, ~0.2 s each) and built again when one of its files changed (size or
 * modification time), so a test that edits one still reads the new text. */
const coreCache = new Map<string, { stamp: string; text: string }>();
/** Reassemble all 47 modular core files into contiguous logical sections for test source-slicers. */
function readEngineCore(root: string = ROOT): string {
    let stamp: string | null = null;
    try {
        const loader = path.join(root, 'LMexpress', 'engine', 'ogario.v4.js');
        stamp = [loader].concat(parseBootModules(loader, 'core')).map((p) => { const s = fs.statSync(p); return p + ':' + s.size + ':' + s.mtimeMs; }).join('|');
    } catch (_e) { stamp = null; /* a missing file: the rebuild names it */ }
    const hit = coreCache.get(root);
    if (stamp !== null && hit && hit.stamp === stamp) return hit.text;
    const text = buildEngineCore(root);
    if (stamp !== null) coreCache.set(root, { stamp, text });
    return text;
}
function buildEngineCore(root: string): string {
    const loader = path.join(root, 'LMexpress', 'engine', 'ogario.v4.js');
    const paths = parseBootModules(loader, 'core');
    const parts: string[] = [];
    let openObj: string | null = null;

    const flushObj = (): void => {
        if (!openObj) return;
        parts.push(OBJ_CLOSES[openObj]);
        openObj = null;
    };

    for (let i = 0; i < paths.length; i++) {
        const rel = paths[i].replace(/\\/g, '/');
        let txt = fs.readFileSync(paths[i], 'utf8').replace(/\r\n/g, '\n');

        const mergeAt = txt.indexOf('window._lmMergeDescriptors(');
        /* the merge call opens the file (header comment, // @ts-check and the JSDoc casts of the head
         * vars take up to ~720 chars): it must start within the first 1000 chars */
        if (mergeAt >= 1000) throw new Error('source-paths.js readEngineCore: ' + rel + ' has its _lmMergeDescriptors call at char ' + mergeAt + ', not within the first 1000 (move it up or update the rebuild)');
        if (mergeAt >= 0) {
            const braceNl = need(txt.indexOf('{\n', mergeAt), rel, 'the { line of its merge call');
            const objMatch = /^window\._lmMergeDescriptors\(([A-Za-z0-9_$]+),\s*\{/.exec(txt.slice(mergeAt, braceNl + 2));
            if (!objMatch || !OBJ_OPENS[objMatch[1]]) throw new Error('source-paths.js readEngineCore: ' + rel + ': the merge head window._lmMergeDescriptors(<' + Object.keys(OBJ_OPENS).join('|') + '>, {\\n is not found');
            const obj = objMatch[1];
            let body = txt.slice(braceNl + 2);
            if (obj === 'core') {
                const closeM = /\n    \}\);\n+    window\.thelegendmodproject = function thelegendmodproject\(\) \{/.exec(body);
                const closeAt = need(closeM ? closeM.index : -1, rel, 'the close of core before window.thelegendmodproject');
                const objBody = body.slice(0, closeAt);
                let tail = body.slice(closeAt + '\n    });'.length);
                tail = tail.replace('window.thelegendmodproject = function thelegendmodproject() {', 'function thelegendmodproject() {');
                tail = tail.slice(0, need(tail.lastIndexOf('window._lmCore_'), rel, 'its window._lmCore_ flag')).replace(/\s+$/, '');
                flushObj();
                parts.push(OBJ_OPENS[obj] + '\n' + objBody + '\n' + OBJ_CLOSES[obj] + tail);
                continue;
            }
            const headTail = body.slice(0, need(body.lastIndexOf('window._lmCore_'), rel, 'its window._lmCore_ flag'));
            const defPropAt = headTail.indexOf('\n    });\n    Object.defineProperty(');
            const closeBrace = need(defPropAt >= 0 ? defPropAt : headTail.lastIndexOf('\n    });'), rel, 'the close of its merge call (\\n    });)');
            const between = headTail.slice(closeBrace + '\n    });'.length);
            let extraTail = '';
            if (obj === 'Settings') {
                const mL5 = between.match(/window\.legendmod5\s*=[^\n]*;/);
                if (mL5) extraTail = '\n    ' + mL5[0];
            } else if (defPropAt >= 0) {
                extraTail = between;
            } else if (between.indexOf('/* lm-server-codec:begin */') >= 0) {
                const codecA = between.indexOf('/* lm-server-codec:begin */'), codecB = between.indexOf('/* lm-server-codec:end */', codecA);
                if (codecB > codecA) extraTail = '\n' + between.slice(codecA, codecB + '/* lm-server-codec:end */'.length);
            }
            body = headTail.slice(0, closeBrace);
            if (openObj !== obj) {
                flushObj();
                openObj = obj;
                parts.push(OBJ_OPENS[obj] + '\n' + body);
            } else {
                const prev = parts[parts.length - 1];
                const idx = endBeforeTrailingComments(prev);
                const tailCh = idx > 0 ? prev[idx - 1] : '';
                if (tailCh !== ',' && tailCh !== '{') {
                    parts[parts.length - 1] = prev.slice(0, idx) + ',' + prev.slice(idx);
                }
                parts.push(body);
            }
            if (extraTail) {
                flushObj();
                parts.push(extraTail);
            }
            continue;
        }

        flushObj();
        if (MB_FOOD_FAMILY.some((name) => rel.endsWith('/multibox/' + name + '.js'))) {
            /* joined into mb-food-dedup.js, loaded after them */
            continue;
        } else if (rel.endsWith('/multibox/mb-food-dedup.js')) {
            txt = joinMbFoodFamily(root, txt);
        } else if (rel.endsWith('/boot/lib-guard.js')) {
            /* Keep window.ogario unbound inside the LMEvents slice so harness contexts can mock ogario separately before core-init/input-handlers aliases it. */
            const ogAliasAt = need(txt.indexOf('if (window.ogario && window.ogario !== legendmod)'), rel, 'the window.ogario alias');
            /* the typed declaration of TYPE-ENGINE-OBJ, or the older text of a reference version (glbatch --pixi) */
            const typedAt = txt.indexOf('var application, Settings, drawRender, hotkeysSetup, core;', ogAliasAt);
            const ogSetAt = need(typedAt >= 0 ? typedAt : txt.indexOf('var application = window.application =', ogAliasAt), rel, 'var application, Settings, drawRender, hotkeysSetup, core; (or var application = window.application =) after the window.ogario alias');
            txt = txt.slice(0, ogAliasAt) + txt.slice(ogSetAt);
        } else if (rel.endsWith('/world/profiler.js')) {
            const firstOnline = need(txt.indexOf('    /* Network back while'), rel, 'the "Network back while" block');
            txt = txt.slice(firstOnline);
            /* the IIFE's close before _lmG2Tag goes (the file scope of the monolith goes on); a JSDoc line may sit between */
            const g2Re = /\n\}\)\(\);\n((?:\/\*\*[^\n]*\*\/\n)?)function _lmG2Tag/;
            need(txt.search(g2Re), rel, '})(); before function _lmG2Tag (an optional JSDoc line between)');
            txt = txt.replace(g2Re, '\n$1function _lmG2Tag');
            const flagAt = need(txt.lastIndexOf('window._lmCore_profiler'), rel, 'its window._lmCore_profiler flag');
            txt = txt.slice(0, flagAt).replace(/\s+$/, '');
        } else if (CELL_FAMILY.some((name) => rel.endsWith('/world/' + name + '.js'))) {
            /* joined into cell-model.js, loaded after them */
            continue;
        } else if (rel.endsWith('/world/cell-model.js')) {
            txt = joinCellFamily(root, txt);
            txt = txt.replace(/\n    \(\s*\/\*\*[^\n]*?\*\/\s*function \(\) \{/g, '\n    (/** @this {LmCell} */ function () {');
            const expAt = need(txt.indexOf('window.irenderfromagario = irenderfromagario;'), rel, 'window.irenderfromagario = irenderfromagario;');
            /* the prototype block's head; its JSDoc (@this on the function, the doc of reset) may sit in it */
            const protoRe = /\n    \((?:\/\*\*[^\n]*?\*\/ )?function \(\) \{\n(?: *\/\*\*[^]*?\*\/\n)? *this\.reset =/g;
            protoRe.lastIndex = expAt;
            const protoM = protoRe.exec(txt);
            const protoAt = need(protoM ? protoM.index : -1, rel, 'the prototype block (function () { ... this.reset =) after the exports');
            let head = txt.slice(0, expAt).replace(/\s+$/, '');
            if (head.indexOf('\n    function quickSwapDelete(') < 0) {
                head = head.split('\n').map((l) => (l ? '    ' + l : l)).join('\n');
            }
            txt = head + '\n' + txt.slice(protoAt + 1);
            const endAt = need(txt.lastIndexOf('\n})();\nwindow._lmCore_cell_model'), rel, '})(); before its window._lmCore_cell_model flag');
            txt = txt.slice(0, endAt);
        } else if (rel.endsWith('/input/input-handlers.js')) {
            /* the head aliases go (the monolith has them): up to var core (older text) or to spectateBlind */
            const coreVarAt = txt.indexOf('    var core = window.core;\n');
            txt = coreVarAt >= 0 ? txt.slice(coreVarAt + '    var core = window.core;\n'.length)
                : txt.slice(need(txt.indexOf('    function spectateBlind() {\n'), rel, 'var core = window.core; or function spectateBlind() {'));
            const expStart = need(txt.indexOf('    window.spectateBlind = spectateBlind;\n'), rel, 'window.spectateBlind = spectateBlind;');
            const expEnd = need(txt.indexOf('    window.resetonkeydown = resetonkeydown;\n', expStart), rel, 'window.resetonkeydown = resetonkeydown; after window.spectateBlind');
            txt = txt.slice(0, expStart) + txt.slice(expEnd + '    window.resetonkeydown = resetonkeydown;\n'.length);
            const initBlockStart = need(txt.indexOf("    /** @type {'idle' | 'starting' | 'failed'} */\n    var inputInit = 'idle';\n"), rel, 'inputInit state before _lmInitInputHandlers');
            const mMouseDown = /\n *window\.onmousedown = function \(event\) \{/.exec(txt.slice(initBlockStart));
            const initBlockEnd = need(mMouseDown ? initBlockStart + mMouseDown.index : -1, rel, 'window.onmousedown = function (event) { after _lmInitInputHandlers');
            txt = txt.slice(0, initBlockStart) + txt.slice(initBlockEnd + 1);
            const mBound = /\n *window\._lmInputHandlersBound = true;\n/.exec(txt);
            const endFnStart = need(mBound ? mBound.index : -1, rel, 'the post-spectateBlind close of _lmInitInputHandlers');
            const mChg = /\n+ *window\.changeHistory\b/.exec(txt.slice(endFnStart));
            const endFnEnd = need(mChg ? endFnStart + mChg.index : -1, rel, 'window.changeHistory after _lmInitInputHandlers');
            txt = txt.slice(0, endFnStart) + txt.slice(endFnEnd);
            const flagAt = need(txt.lastIndexOf('\n    window._lmCore_input_handlers'), rel, 'its window._lmCore_input_handlers flag');
            txt = txt.slice(0, flagAt);
        }
        parts.push(txt);
    }
    flushObj();
    return parts.join('\n');
}

function readMasterBundle(root: string = ROOT): string {
    const loader = path.join(root, 'LMexpress', 'engine', 'ogario.v4.master.js');
    return parseBootModules(loader, 'master')
        .map((p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n'))
        .join('\n');
}

function readModulesBundle(root: string = ROOT): string {
    const lmDir = path.join(root, 'LMexpress');
    const seen = new Set<string>();
    const list: string[] = [];
    for (const ldr of ['LMexpress.js', 'lm_extended_ui.js', 'skinsAndDeals.js', 'LMexpress.sniff.js', 'LMexpress.sniff2.js', 'LMexpress.sniff3.js', 'legend.sniff2.js']) {
        const p = path.join(lmDir, ldr);
        if (!fs.existsSync(p)) continue;
        for (const m of parseBootModules(p, 'modules')) {
            if (!seen.has(m) && fs.existsSync(m)) { seen.add(m); list.push(m); }
        }
        list.push(p);
    }
    return list.map((p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')).join('\n');
}

/* The ordered MODULES list of the real loader LMexpress/LMexpress.js ('boot/premium.js', ...).
 * readSource('LMexpress/LMexpress.js') is the modules bundle (the modules first, their header
 * comments included), so an order check must use this list, not indexOf in that text. */
function readLoaderModules(root: string = ROOT): string[] {
    const src = fs.readFileSync(path.join(root, 'LMexpress', 'LMexpress.js'), 'utf8').replace(/\r\n/g, '\n');
    const a = src.indexOf('var MODULES = [');
    const b = a < 0 ? -1 : src.indexOf('];', a);
    return b < 0 ? [] : [...src.slice(a, b).matchAll(/'([^'\n]+\.js)'/g)].map((m) => m[1]);
}

/* For "no module has X" checks: the modules bundle plus every script under LMexpress/modules and every
 * script feature-loaders.js loads (L.load: smalltools.js, discovery.js, ...), which the bundle leaves out. */
function readEveryModule(root: string = ROOT): string {
    const files: string[] = [];
    const walk = (dir: string): void => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((x, y) => x.name.localeCompare(y.name))) {
            const p = path.join(dir, e.name);
            if (e.isDirectory()) walk(p);
            else if (e.name.endsWith('.js')) files.push(p);
        }
    };
    walk(path.join(root, 'LMexpress', 'modules'));
    const fl = path.join(root, 'LMexpress', 'engine', 'core', 'loader', 'feature-loaders.js');
    if (fs.existsSync(fl)) {
        for (const m of fs.readFileSync(fl, 'utf8').matchAll(/L\.load\(\s*'\w+'\s*,\s*'https:\/\/www\.legendmod\.ml\/([^'?]+\.js)/g)) {
            const p = path.join(root, m[1]);
            if (files.indexOf(p) === -1 && fs.existsSync(p)) files.push(p);
        }
    }
    return readModulesBundle(root) + '\n' + files.map((p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')).join('\n');
}

function resolvePath(relPath: string, root: string = ROOT): string {
    const raw = String(relPath);
    const rel = path.isAbsolute(raw) ? path.relative(root, raw) : raw;
    const norm = rel.replace(/\\/g, '/').replace(/^\//, '');
    if (LEGACY_MAP[norm]) {
        return path.join(root, LEGACY_MAP[norm]);
    }
    if (norm === 'ogario') return path.join(root, 'LMexpress', 'engine');
    if (norm === 'ogario/modules') return path.join(root, 'LMexpress', 'modules');
    if (norm.startsWith('ogario/modules/')) {
        return path.join(root, 'LMexpress', 'modules', norm.slice('ogario/modules/'.length));
    }
    if (norm === 'extras') return path.join(root, 'LMexpress', 'utils');
    if (norm.startsWith('extras/')) return path.join(root, 'LMexpress', 'utils', norm.slice('extras/'.length));
    if (norm === 'vanillaskins') return path.join(root, 'LMexpress', 'skins', 'vanilla');
    if (norm.startsWith('vanillaskins/')) {
        return path.join(root, 'LMexpress', 'skins', 'vanilla', norm.slice('vanillaskins/'.length));
    }
    if (norm === 'lowresskins') return path.join(root, 'LMexpress', 'skins', 'lowres');
    if (norm.startsWith('lowresskins/')) {
        return path.join(root, 'LMexpress', 'skins', 'lowres', norm.slice('lowresskins/'.length));
    }
    if (norm === 'banners/dyinglight') return path.join(root, 'LMexpress', 'assets', 'dyinglight');
    if (norm.startsWith('banners/dyinglight/')) {
        return path.join(root, 'LMexpress', 'assets', 'dyinglight', norm.slice('banners/dyinglight/'.length));
    }
    if (norm === 'banners') return path.join(root, 'LMexpress', 'assets', 'icons');
    if (norm.startsWith('banners/')) {
        return path.join(root, 'LMexpress', 'assets', 'icons', norm.slice('banners/'.length));
    }
    return path.join(root, norm);
}

/* The Spect source unit (#80): LMexpress/engine/spect.js with the classic scripts of
 * LMexpress/engine/spect/ that play.html loads right before it (its shared helpers, coordinate,
 * orientation, anchor and viewport plan helpers) and right after it (its login helpers, unit
 * factories and Full Map health), in their load order. readSource of spect.js is this unit, each
 * file once, so a test that slices or runs "spect.js" finds the moved helpers where the page runs
 * them. Not engine core modules: readEngineCore never holds them. */
function spectUnitFiles(root: string = ROOT): string[] {
    const html = fs.readFileSync(path.join(root, 'play.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    const srcs = [...html.matchAll(/<script\b[^>]*?\bsrc\s*=\s*(['"])(.*?)\1/gi)].map((m) => m[2].split(/[?#]/)[0]);
    const at = srcs.findIndex((s) => /\/LMexpress\/engine\/spect\.js$/.test(s));
    if (at < 0) throw new Error('source-paths.js spectUnitFiles: play.html no longer loads LMexpress/engine/spect.js');
    const helper = (s: string | undefined): boolean => !!s && /\/LMexpress\/engine\/spect\/[\w.-]+\.js$/.test(s);
    let a = at, b = at + 1;
    while (a > 0 && helper(srcs[a - 1])) a--;
    while (b < srcs.length && helper(srcs[b])) b++;
    return srcs.slice(a, b).map((s) => path.join(root, s.replace(/^(?:https?:)?\/\/[^/]+\//, '').replace(/^\//, '')));
}
function readSpectUnit(root: string = ROOT): string {
    return spectUnitFiles(root).map((p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n')).join('\n');
}

function readSource(target: string, root: string = ROOT): string {
    const str = String(target);
    const rel = path.isAbsolute(str) ? path.relative(root, str) : str;
    const norm = rel.replace(/\\/g, '/').replace(/^\//, '');
    if (norm === 'ogario/spect.js' || norm === 'LMexpress/engine/spect.js') return readSpectUnit(root);
    if (norm === 'ogario/ogario.v4.js' || norm === 'LMexpress/engine/ogario.v4.js') return readEngineCore(root);
    if (norm === 'ogario/ogario.v4.master.js' || norm === 'LMexpress/engine/ogario.v4.master.js') return readMasterBundle(root);
    if (norm === 'LMexpress/LMexpress.js' || norm === 'LMexpress/lm_extended_ui.js' || norm === 'LMexpress/skinsAndDeals.js') {
        return readModulesBundle(root);
    }
    const abs = resolvePath(norm, root);
    if (abs === path.resolve(root, 'LMexpress', 'engine', 'ogario.v4.js') || abs === path.resolve(root, 'ogario', 'ogario.v4.js')) {
        return readEngineCore(root);
    }
    if (abs === path.resolve(root, 'LMexpress', 'engine', 'ogario.v4.master.js') || abs === path.resolve(root, 'ogario', 'ogario.v4.master.js')) {
        return readMasterBundle(root);
    }
    if (abs === path.resolve(root, 'LMexpress', 'LMexpress.js')) {
        return readModulesBundle(root);
    }
    const text = fs.readFileSync(abs, 'utf8').replace(/\r\n/g, '\n');
    /* mb-food-dedup.js and cell-model.js with the files split out of them (#80 D2, B2, A7), as one text */
    if (abs === path.resolve(root, 'LMexpress', 'engine', 'core', 'multibox', 'mb-food-dedup.js')) return joinMbFoodFamily(root, text);
    if (abs === path.resolve(root, 'LMexpress', 'engine', 'core', 'world', 'cell-model.js')) return joinCellFamily(root, text);
    /* render-2d-overlays.js with the render-2d-*.js files split out of it (ARCH-OVERLAYS-SPLIT), as one text */
    if (abs === path.resolve(root, 'LMexpress', 'engine', 'core', 'render', 'render-2d-overlays.js')) return joinRender2dFamily(root, text);
    return text;
}

/* The protocol adapters of the main connection (#80 A6: engine/core/protocols/ registry.js and one file
 * per family, in boot order, with opcode-readers.js (ARCH-A13: the byte readers the packet dispatcher
 * calls); not world-reader.js): their classic scripts as they are, for a test that runs cut LM methods
 * in its own scope or context and gives them window.lmProtocolAdapters and lmOpcodeReaders there. */
function readProtocolAdapters(root: string = ROOT): string {
    const loader = path.join(root, 'LMexpress', 'engine', 'ogario.v4.js');
    return parseBootModules(loader, 'core')
        .filter((p) => /[\\/]protocols[\\/]/.test(p) && !/world-reader\.js$/.test(p))
        .map((p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n'))
        .join('\n');
}

/* opcode-readers.js (ARCH-A13): lmOpcodeReaders, the byte readers of the opcodes the main connection
 * (packet-dispatcher.js) and spect.js both decode, for a test that runs either of them in its own
 * context or scope without the engine core */
function readOpcodeReaders(root: string = ROOT): string {
    return fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'protocols', 'opcode-readers.js'), 'utf8').replace(/\r\n/g, '\n');
}

/* byte-reader.js (DEP-DECODE): window.LmByteReader, the packet reader decompressMessage returns and the
 * opcode 16 world updates wrap their bytes in, for a test that runs the parser in its own context */
function readByteReader(root: string = ROOT): string {
    return fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'byte-reader.js'), 'utf8').replace(/\r\n/g, '\n');
}

/* lmStateCell and lmStateTable of lib-guard.js (STATE-2: the shared transition body of the main
 * connection, a multibox unit and a spectator tile), lmSetFreeSpectate (event-driven EV-6: the one
 * writer of isFreeSpectate, called by ws-actions.js, ws-client.js, world-session.js,
 * app-play-controls.js and spect.js) and lmSetAutoPlay (EV-6: the one writer of window.autoPlay, called
 * by app-visibility.js and auto-join.js), for a test or bench that runs those files or their methods
 * without lib-guard.js: run it in its scope, where window is the one those files read. stateTableOf:
 * out of a text holding lib-guard.js (ogario.v4.js of any revision), '' when it has no lmStateTable
 * (a copy from before it, whose files do not call it); a copy from before lmSetFreeSpectate has none
 * (its files write the flag themselves) */
function stateTableOf(text: string): string {
    const src = text.replace(/\r\n/g, '\n');
    const a = src.indexOf('/* lmStateCell:'), b = a < 0 ? -1 : src.indexOf('\nvar legendmod = window.legendmod', a);
    if (a < 0 || b < 0 || src.indexOf('function lmStateTable(', a) < 0) return '';
    const part = src.slice(a, b);
    return part + '\nwindow.lmStateTable = lmStateTable;\n' +
        (part.indexOf('function lmSetFreeSpectate(') >= 0 ? 'window.lmSetFreeSpectate = lmSetFreeSpectate;\n' : '') +
        (part.indexOf('function lmSetAutoPlay(') >= 0 ? 'window.lmSetAutoPlay = lmSetAutoPlay;\n' : '') +
        mergeDescriptorsOf(src);
}
/* window._lmMergeDescriptors of lib-guard.js (the spect/unit-*.js files merge their members into
 * Spect.prototype with it, ARCH-A11), kept when the context already has one; '' for a text without it */
function mergeDescriptorsOf(src: string): string {
    const head = 'window._lmMergeDescriptors = function (target, source) {';
    const a = src.indexOf(head), b = a < 0 ? -1 : src.indexOf('\n};', a);
    if (a < 0 || b < 0) return '';
    return 'window._lmMergeDescriptors = window._lmMergeDescriptors || function (target, source) {' + src.slice(a + head.length, b) + '\n};\n';
}
function readStateTable(root: string = ROOT): string {
    const st = stateTableOf(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'boot', 'lib-guard.js'), 'utf8'));
    if (!st) throw new Error('lib-guard.js: lmStateTable not found');
    return st;
}
/* the same window._lmMergeDescriptors alone, for a harness that runs the Spect unit without the state table */
function readMergeDescriptors(root: string = ROOT): string {
    const md = mergeDescriptorsOf(fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'boot', 'lib-guard.js'), 'utf8').replace(/\r\n/g, '\n'));
    if (!md) throw new Error('lib-guard.js: window._lmMergeDescriptors not found');
    return md;
}
/* lmSetGameMode and lmSetLegendWorld of world-state.js (STATE-5 / STATE-7: the one writer of the game
 * mode and of isLegendWorld), for a test that runs a module or ws-lifecycle.js without the engine
 * core: run it in that scope, where window is the one those files read */
function readWorldSetters(root: string = ROOT): string {
    const src = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'world-state.js'), 'utf8').replace(/\r\n/g, '\n');
    const a = src.indexOf('/* lmSetGameMode:');
    if (a < 0 || src.indexOf('function lmSetLegendWorld(', a) < 0) throw new Error('world-state.js: lmSetGameMode / lmSetLegendWorld not found');
    return '\n' + src.slice(a) + '\nwindow.lmSetGameMode = lmSetGameMode;\nwindow.lmSetLegendWorld = lmSetLegendWorld;\n';
}
/* lmIdentitySet of agar-identity.js (STATE-9a: the one writer of the account identity, called by
 * agar-auth.js, proto-account.js, master-oauth.js and master-client.js), for a test that runs those
 * files without agar-identity.js: run it in that scope, where window is the one those files read.
 * Without lmStateCell there it writes the window names themselves, as the files did before */
function readIdentityOwner(root: string = ROOT): string {
    const src = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'agar-config', 'agar-identity.js'), 'utf8').replace(/\r\n/g, '\n');
    const a = src.indexOf('/* lmIdentitySet:'), b = src.indexOf('(function installOfficialAgarIdentityCapture', a);
    if (a < 0 || b < 0) throw new Error('agar-identity.js: lmIdentitySet not found');
    return '\n' + src.slice(a, b) + '\nwindow.lmIdentitySet = lmIdentitySet;\n';
}
/* lmSetRecLive of world/ws-replay.js and lmSetReplayPaused / lmSetReplayQuiet of replay/replay-runtime.js
 * (STATE-14: the one writers of the replay flags), for a test that runs ws-close.js, ws-replay.js,
 * practice.js or replaystudio.js without the engine core: run it in that scope */
function readReplaySetters(root: string = ROOT): string {
    const ws = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'world', 'ws-replay.js'), 'utf8').replace(/\r\n/g, '\n');
    const rt = fs.readFileSync(path.join(root, 'LMexpress', 'engine', 'core', 'replay', 'replay-runtime.js'), 'utf8').replace(/\r\n/g, '\n');
    const a = ws.indexOf('/* lmSetRecLive:'), b = rt.indexOf('/* lmSetReplayPaused / lmSetReplayQuiet:'), c = b < 0 ? -1 : rt.indexOf('window._lmEvReplay = _lmEvReplay;', b);
    if (a < 0 || c < 0) throw new Error('ws-replay.js / replay-runtime.js: lmSetRecLive / lmSetReplayPaused / lmSetReplayQuiet not found');
    return '\n' + ws.slice(a) + '\n' + rt.slice(b, c) + '\n';
}

/* PERF-09: lmNetTick (engine/spect/net-tick.js, the one 40 ms run of every connection's cursor and
 * Full Map tile tick) as one setInterval per entry of the scope it runs in (looked up at each call),
 * with its period and ranks: for a test that runs single Spect or LM methods (sendCursor,
 * startStaticPositionController, LM.init) in its own context and drives one connection's tick by
 * the function its setInterval stub got, as before the shared run. */
const NET_TICK_PER_ENTRY = 'var lmNetTick = { MS: 40, RANK_MAIN: 0, RANK_SPECT: 100, RANK_TILE: 200,\n' +
    ' add: function (fn, every) { return setInterval(fn, every); }, remove: function (id) { if (id) clearInterval(id); }, size: function () { return 0; } };\n';

/* #115 P11: the shared motion helpers of world/cell-motion.js (between its LM_MOTION_HELPERS markers)
 * from the source text given (the rebuilt ogario.v4.js or cell-motion.js itself), for a harness that runs
 * a parser, moveCell or lmMbHandoff without the whole cell family. '' for a source from before them
 * (glbatch --pixi's frozen reference); an error when the callers are there but the markers are not. */
function readCellMotionHelpers(source: string): string {
    const begin = '/* LM_MOTION_HELPERS_BEGIN */', end = '/* LM_MOTION_HELPERS_END */';
    const a = source.indexOf(begin), b = source.indexOf(end);
    if (a < 0 && b < 0) {
        if (source.includes('lmMotionRetargetAt(') || source.includes('lmMotionEvaluate(')) throw new Error('source-paths.js readCellMotionHelpers: motion callers present but the helper markers are missing');
        return '';
    }
    if (a < 0 || b < a) throw new Error('source-paths.js readCellMotionHelpers: incomplete cell-motion helper markers');
    return source.slice(a + begin.length, b);
}

const api = {
    ROOT,
    NET_TICK_PER_ENTRY,
    readEngineCore,
    readCellMotionHelpers,
    readProtocolAdapters,
    readOpcodeReaders,
    readByteReader,
    readStateTable,
    readMergeDescriptors,
    readWorldSetters,
    readIdentityOwner,
    readReplaySetters,
    stateTableOf,
    readMasterBundle,
    readModulesBundle,
    readLoaderModules,
    readEveryModule,
    spectUnitFiles,
    readSpectUnit,
    resolvePath,
    readSource,
    parseBootModules,
    RENDER_2D_FAMILY
};
export = api;
