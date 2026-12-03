/* The Replays window frame (ogario/modules/replaystudio.js): no minimise button, and the window is
 * moved by its title bar (mouse or touch), kept on screen and opened again where it was left.
 * The real window is built in a vm with the small fake document (developers/tests/lib/fakedom.js).
 * node developers/tests/replaywindow.js [replaystudio.js] */
'use strict';
import sourcePaths = require('./lib/source-paths');
import i18n = require('./lib/i18n-env');
import fakedom = require('./lib/fakedom');
const { readSource: _lmReadSource, resolvePath: _lmResolvePath } = sourcePaths;
const { makeEnv } = fakedom;

const src = _lmReadSource(process.argv[2] || _lmResolvePath('ogario/modules/' + 'replaystudio.js'));

let fail = 0;
const check = (n: string, c: boolean): void => { console.log((c ? 'ok   ' : 'FAIL ') + n); if (!c) fail++; };

interface WinCtx {
    innerWidth: number;
    innerHeight: number;
    lmT(k: string): string;
    LMReplayStudio?: { run(cmd: string): void };
    localStorage: { getItem(k: string): string | null; setItem(k: string, v: string): void };
}
interface FakeWinNode {
    tagName: string;
    textContent: string;
    attrs: Record<string, string>;
    style: Record<string, string>;
    children?: FakeWinNode[];
    _ls: Record<string, Array<(ev: unknown) => void>>;
    contains(n: FakeWinNode): boolean;
    getBoundingClientRect(): { left: number; top: number; width: number; height: number; right: number; bottom: number };
}

const resize: Array<() => void> = [];
const env = () => {
    const e = makeEnv({}, { toastr: { info() { }, success() { }, warning() { }, error() { } }, navigator: {}, performance: { now: () => Date.now() },
        addEventListener(t: string, f: () => void) { if (t === 'resize') resize.push(f); } });
    i18n(e.ctx);
    for (const p of ['ogario/modules/utils/_namespace.js', 'ogario/modules/utils/html-escape.js', 'ogario/modules/theme/ui-kit.js']) e.run(_lmReadSource(_lmResolvePath(p)));
    return e;
};
const e = env();
e.run(src);
const ctx1 = e.ctx as unknown as WinCtx;
ctx1.LMReplayStudio!.run('open');
const W = e.doc.getElementById('lm-rs') as unknown as FakeWinNode;
/* a 600 x 300 window, bottom centre until it is moved (as the stylesheet places it) */
const SZ = { w: 600, h: 300 };
const rectIn = (ctx: { innerWidth: number; innerHeight: number }) => function (this: { style: { left?: string; top?: string } }) {
    const l = this.style.left ? parseFloat(this.style.left) : (ctx.innerWidth - SZ.w) / 2;
    const t = this.style.top ? parseFloat(this.style.top) : ctx.innerHeight - 30 - SZ.h;
    return { left: l, top: t, width: SZ.w, height: SZ.h, right: l + SZ.w, bottom: t + SZ.h };
};
W.getBoundingClientRect = rectIn(ctx1);
const all: FakeWinNode[] = [];
(function walk(n: FakeWinNode): void { (n.children || []).forEach(c => { all.push(c); walk(c); }); })(W);
const head = all.find(n => n.attrs && n.attrs.class === 'lm-rs-hd');
if (!head) throw new Error('Expected .lm-rs-hd');
const title = head.children![0];
const buttons = all.filter(n => head.contains(n) && n.tagName === 'BUTTON');
const T = (k: string): string => ctx1.lmT(k);
check('header: no minimise button, the close button stays', buttons.every(b => b.textContent !== '▁') && buttons.some(b => b.textContent === '✕'));
check('no minimise text left', T('modules.replaystudio.minimize') === 'modules.replaystudio.minimize');

const fire = (t: string, ev: Record<string, unknown>): void => (head._ls[t] || []).forEach(f => f(Object.assign({ pointerId: 1, button: 0, pointerType: 'mouse', preventDefault() { }, stopPropagation() { } }, ev)));
/* mouse drag on the title: the window follows the pointer */
fire('pointerdown', { target: title, clientX: 400, clientY: 400 });
fire('pointermove', { target: title, clientX: 300, clientY: 200 });
check('mouse drag by the title: moved by the pointer (left 240, top 190)', W.style.left === '240px' && W.style.top === '190px' && W.style.transform === 'none' && W.style.bottom === 'auto');
/* dragged past the edges: stays on screen */
fire('pointermove', { target: title, clientX: -500, clientY: 5000 });
check('dragged off screen: kept inside (left 0, top 420)', W.style.left === '0px' && W.style.top === '420px');
fire('pointerup', { target: title });
const saved = JSON.parse(ctx1.localStorage.getItem('lmReplayStudioPos') || 'null') as { x: number; y: number } | null;
check('place remembered on release', !!saved && saved.x === 0 && saved.y === 420);
fire('pointermove', { target: title, clientX: 300, clientY: 200 });
check('after release the window no longer follows', W.style.left === '0px');
/* buttons are not handles: the close button and the tabs click as before */
const closeB = buttons.find(b => b.textContent === '✕');
fire('pointerdown', { target: closeB, clientX: 10, clientY: 430 });
fire('pointermove', { target: closeB, clientX: 300, clientY: 100 });
fire('pointerup', { target: closeB });
check('pressing a header button does not move the window', W.style.left === '0px' && W.style.top === '420px');
/* touch on the tab strip scrolls it; touch on the title moves the window */
const tabs = head.children![1];
fire('pointerdown', { target: tabs, pointerType: 'touch', clientX: 200, clientY: 430 });
fire('pointermove', { target: tabs, pointerType: 'touch', clientX: 500, clientY: 100 });
check('touch on the tab strip: the window stays (the strip scrolls)', W.style.left === '0px' && W.style.top === '420px');
fire('pointerdown', { target: title, pointerType: 'touch', pointerId: 7, clientX: 20, clientY: 430 });
fire('pointermove', { target: title, pointerType: 'touch', pointerId: 7, clientX: 120, clientY: 130 });
fire('pointerup', { target: title, pointerId: 7 });
check('touch drag by the title moves it', W.style.left === '100px' && W.style.top === '120px');
/* the screen got smaller (phone turned): back on screen */
ctx1.innerWidth = 640; ctx1.innerHeight = 360;
resize.forEach(f => f());
check('smaller screen: the moved window is kept inside (left 40, top 60)', W.style.left === '40px' && W.style.top === '60px');

/* a new page: opened where it was left, kept on that screen */
resize.length = 0;
const e2 = env();
const ctx2 = e2.ctx as unknown as WinCtx;
ctx2.innerWidth = 1280; ctx2.innerHeight = 720;
ctx2.localStorage.setItem('lmReplayStudioPos', JSON.stringify({ x: 900, y: 50 }));
e2.run(src);
const origCreate = e2.doc.createElement;
e2.doc.createElement = function (this: unknown, t: string) {
    const n = origCreate.call(this, t);
    n.getBoundingClientRect = rectIn(ctx2);
    return n;
};
ctx2.LMReplayStudio!.run('open');
const W2 = e2.doc.getElementById('lm-rs');
check('next page: opened where it was left, inside the screen (left 680, top 50)', !!W2 && W2.style.left === '680px' && W2.style.top === '50px');
const e3 = env();
const ctx3 = e3.ctx as unknown as WinCtx;
ctx3.localStorage.setItem('lmReplayStudioPos', 'garbage');
e3.run(src);
ctx3.LMReplayStudio!.run('open');
const W3 = e3.doc.getElementById('lm-rs');
check('nothing or a broken saved place: bottom centre as before', !!W3 && !W3.style.top && !W3.style.left);

console.log(fail ? fail + ' FAILED' : 'all passed');
process.exit(fail ? 1 : 0);
