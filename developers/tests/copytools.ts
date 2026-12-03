/* Copy tools panel (the scissors button #Cutnames, LMexpress StartEditGameNames): the real function
 * run in a fake page. It added a raw keydown listener on X that toggled the panel while typing in
 * chat or any text box and together with the X hotkey (Toggle death); the scissors button is the
 * one toggle. Checks: no key listener is added, X keydowns leave the panel as it is, the panel is
 * still built.
 * node developers/tests/copytools.js [LMexpress.js] */
'use strict';
import path = require('path');
import vm = require('vm');
import sourcePaths = require('./lib/source-paths');
const { readSource: _lmReadSource } = sourcePaths;

const root = path.join(__dirname, '..', '..');
const injectSrc = _lmReadSource(path.join(root, 'LMexpress', 'modules', 'utils', 'inject.js')).replace(/\r\n/g, '\n');
const copySrc = _lmReadSource(process.argv[2] || path.join(root, 'LMexpress', 'modules', 'ui', 'copy-tools.js')).replace(/\r\n/g, '\n');
const src = injectSrc + '\n' + copySrc;
let failed = 0;
const check = (name: string, ok: boolean, info?: string): void => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + info + ']')); if (!ok) failed++; };
if (!src.includes('function inject(type, code)') || !src.includes('function StartEditGameNames()')) { console.log('FAIL code not found'); process.exit(1); }

type KeyListener = (ev: { keyCode: number; target: { tagName: string; id: string } }) => void;
const listeners: Array<[string, KeyListener]> = [];
const panel = { style: { display: 'block' }, addEventListener() { } };
let built = false;
const el = () => ({ insertAdjacentHTML(_pos: string, html: string) { if (/id="tcm"/.test(html)) built = true; }, appendChild() { } });
const head = el(), body = el();
function FakeCanvasRenderingContext2D() { }
FakeCanvasRenderingContext2D.prototype = { fillText() { } };

const ctx: {
    console: Console;
    CanvasRenderingContext2D: typeof FakeCanvasRenderingContext2D;
    _lmxT(k: string): string;
    _lmxE(k: string): string;
    document: Record<string, unknown>;
    window?: unknown;
    addEventListener?: (type: string, fn: KeyListener) => void;
    setTimeout?: () => void;
} = {
    console, CanvasRenderingContext2D: FakeCanvasRenderingContext2D,
    _lmxT: (k) => k, _lmxE: (k) => k,
    document: {
        getElementsByTagName: (t: string) => [t === 'head' ? head : body], head, documentElement: head,
        getElementById: (id: string) => (id === 'tcm' ? panel : null),
        createElement: () => ({ appendChild() { } }), createTextNode: () => ({})
    }
};
ctx.window = ctx;
ctx.addEventListener = (type, fn) => listeners.push([type, fn]);
ctx.setTimeout = () => { };
vm.createContext(ctx);
vm.runInContext(src + '\nStartEditGameNames();', ctx);
check('the panel is built', built);
check('no keydown listener of its own', !listeners.some((l) => l[0] === 'keydown'), listeners.map((l) => l[0]).join());
for (const l of listeners) if (l[0] === 'keydown') ['B', 'O', 'X'].forEach((c) => l[1]({ keyCode: c.charCodeAt(0), target: { tagName: 'INPUT', id: 'message' } }));
check('typing "box" in the chat box leaves the panel shown', panel.style.display === 'block', panel.style.display);
check('fillText still collects names (its override is installed)', FakeCanvasRenderingContext2D.prototype.fillText.toString().indexOf('apply') >= 0);
console.log(failed ? failed + ' failed' : 'all copy tools checks passed');
process.exit(failed ? 1 : 0);
