/* Dying Light on phones (915 x 412 and 412 x 915): the real extras/dyinglight.js in headless Chrome,
 * offline (moved out of dyinglightdirector.js so the quick node tests stay quick; run it when the
 * Dying Light figures, threat look or turn-on question change on phones). Skipped without Chrome.
 * node developers/tests/dlphones.js */
'use strict';
import cp = require('child_process');
import fs = require('fs');
import os = require('os');
import path = require('path');
import urlMod = require('url');
import sourcePaths = require('./lib/source-paths');
import offline = require('./lib/offline');
import glbatch = require('./glbatch');

const { readSource: _lmReadSource } = sourcePaths;
const { execFileSync } = cp;

interface BrowserStyle {
    cssText: string;
    pointerEvents: string;
    opacity: string;
    zIndex: string;
    setProperty(name: string, val: string, priority?: string): void;
}
interface BrowserRect {
    left: number;
    right: number;
    top: number;
    bottom: number;
    width: number;
    height: number;
}
interface BrowserEl {
    id: string;
    className: string;
    tagName: string;
    classList: { contains(c: string): boolean };
    style: BrowserStyle;
    offsetLeft: number;
    offsetTop: number;
    offsetWidth: number;
    offsetHeight: number;
    parentNode: BrowserEl | null;
    previousSibling: BrowserEl | null;
    getBoundingClientRect(): BrowserRect;
    querySelectorAll(sel: string): ArrayLike<BrowserEl>;
    querySelector(sel: string): BrowserEl | null;
    contains(other: BrowserEl | null): boolean;
    click(): void;
    setAttribute(k: string, v: string): void;
}
interface FakeImage {
    naturalWidth?: number;
    onload?: (() => void) | null;
}
interface DlAskResult {
    in: boolean;
    hit: boolean;
}
interface DlFigResult {
    watcher: boolean;
    h: number;
    max: number;
    pe: string;
    hit: number;
    tap: string;
    under: string;
    after: boolean;
    z: string;
    grid: number;
    miss: string[];
}
interface DlThreatResult {
    pe: string;
    op: string;
    grid: number;
    taps: { miss: string[]; centre: string };
    bodyOnly: boolean;
}
interface DlPhoneProbeResult {
    size: string;
    errs: string[];
    ask: DlAskResult[];
    cancelled?: boolean;
    on?: boolean;
    figs: DlFigResult[];
    thr: DlThreatResult | null;
    plainGrid: number;
    base: string;
    other: number;
}
interface DlWindow {
    setTimeout: (fn: () => void, ms?: number) => number;
    clearTimeout: (id: number) => void;
    Image: new () => FakeImage;
    defaultmapsettings: Record<string, unknown>;
    application: { saveSettings(): void };
    legendmod: { play: boolean };
    drawRender: { backgroundCanvas: BrowserEl; startSpawnBurst(): void };
    LMDyingLight: { enable(opts: { confirm: boolean }): Promise<boolean> };
    lmDlThreat: () => { t: number; unit: number; level: number; valid: boolean };
    __start: () => void;
    __ask: () => void;
    __go: () => void;
}
interface DlDocument {
    body: BrowserEl & { insertBefore: (n: BrowserEl, ref: BrowserEl | null) => BrowserEl };
    documentElement: BrowserEl;
    getElementById(id: string): BrowserEl;
    elementFromPoint(x: number, y: number): BrowserEl | null;
    querySelector(sel: string): BrowserEl | null;
}

declare const window: DlWindow;
declare const document: DlDocument;
declare const parent: { document: { body: BrowserEl } };
declare const innerWidth: number;
declare const innerHeight: number;
declare const Node: { prototype: { insertBefore: (this: BrowserEl, n: BrowserEl, ref: BrowserEl | null) => BrowserEl } };
declare function getComputedStyle(el: BrowserEl): BrowserStyle;

const rd = (f: string): string => _lmReadSource(f).replace(/\r\n/g, '\n');
const dl = rd('extras/dyinglight.js');
let fail = 0;
const check = (n: string, c: boolean, why?: unknown): void => {
    console.log((c ? 'ok   ' : 'FAIL ') + n + (c || why === undefined ? '' : ' (' + String(why) + ')'));
    if (!c) fail++;
};

/* ═══ phones (915 x 412 and 412 x 915): the real extras/dyinglight.js and the phone controls'
 * stylesheet of LMmobile/LMmobile.js in headless Chrome (offline: every host unresolved, a fake
 * clock in the page; about 2 s each, skipped without Chrome). The figures, the threat look and the
 * light of the hour (drawn on the background canvas, no element) take no tap anywhere, stand under
 * the cells canvas and the HUD, and the figures keep clear of the HUD parts; the turn-on question
 * is the one thing that takes taps, its buttons on the screen and over the phone controls. ═══ */
function phones(): void {
    const { findChrome } = glbatch;
    const chrome = findChrome();
    if (!chrome) { console.log('skip phones: no Chrome'); return; }
    const mob = rd('LMmobile/LMmobile.js');
    const a = mob.indexOf('css.textContent =') + 'css.textContent ='.length, b = mob.indexOf("';\n", a) + 1;
    const mcss = (new Function('return (' + mob.slice(a, b) + ')') as () => string)();
    /* the page: the map canvases as the renderer stacks them (background 1, grid 2, cells 3), the
     * HUD in #overlays-hud (z-index 100), the phone controls; HUD places as on a phone */
    const probe = function (): void {
        var T = 0, Q = new Map<number, { fn: () => void; due: number }>(), seq = 0;
        var out: DlPhoneProbeResult = { size: '', errs: [], ask: [], figs: [], thr: null, plainGrid: 0, base: '', other: 0 };
        window.setTimeout = function (fn: () => void, ms?: number): number { var id = ++seq; Q.set(id, { fn: fn, due: T + (+(ms ?? 0) || 0) }); return id; };
        window.clearTimeout = function (id: number): void { Q.delete(id); };
        performance.now = function (): number { return T; };
        function advance(ms: number): void {
            var end = T + ms;
            for (;;) {
                var best = null as [number, { fn: () => void; due: number }] | null;
                Q.forEach(function (t, id) { if (t.due <= end && (!best || t.due < best[1].due)) best = [id, t]; });
                if (!best) break;
                Q.delete(best[0]); T = Math.max(T, best[1].due);
                try { best[1].fn(); } catch (e) { out.errs.push(String(e)); }
            }
            T = end;
        }
        var pics: FakeImage[] = [];
        window.Image = (function (this: FakeImage) { pics.push(this); }) as unknown as new () => FakeImage;
        function flush(): void { while (pics.length) { var im = pics.shift()!; im.naturalWidth = 64; if (im.onload) im.onload(); } }
        window.defaultmapsettings = { dyingLight: false, dyingLightIntensity: 'immersive', dyingLightVolume: 1, dyingLightCycle: true, dyingLightScares: true, reducedMotion: false };
        window.application = { saveSettings: function () { } };
        window.legendmod = { play: true };
        var vw = innerWidth, vh = innerHeight, land = vw > vh;
        function box(id: string, css: string): BrowserEl { var e = document.getElementById(id); e.style.cssText += ';position:fixed;' + css; return e; }
        box('leaderboard-hud', 'right:6px;top:6px;width:' + (land ? 170 : 150) + 'px;height:' + (land ? 190 : 170) + 'px');
        box('top5-hud', 'left:6px;top:6px;width:150px;height:110px');
        box('stats-hud', 'left:6px;top:120px;width:150px;height:22px');
        box('minimap-hud', 'right:6px;bottom:6px;width:' + (land ? 140 : 150) + 'px;height:' + (land ? 140 : 150) + 'px');
        box('chat-box', 'left:6px;bottom:70px;width:' + (land ? 260 : 230) + 'px;height:' + (land ? 110 : 160) + 'px');
        box('lm-mc-r', 'right:' + (land ? 160 : 20) + 'px;bottom:' + (land ? 30 : 170) + 'px');
        box('lm-mc-sm', 'right:' + (land ? 160 : 170) + 'px;bottom:' + (land ? 150 : 20) + 'px');
        var hudIds = ['leaderboard-hud', 'top5-hud', 'stats-hud', 'minimap-hud', 'chat-box', 'lm-mc-l', 'lm-mc-r', 'lm-mc-sm'];
        var taps = ['lb-row', 'mm-in', 'split', 'feed', 'x4', 'x16', 'menu-btn', 'chat-in'];
        var bg = document.getElementById('legendmod-render-background');
        window.drawRender = { backgroundCanvas: bg, startSpawnBurst: function () { } };
        /* an element of it (or inside one; not the page's own class for the Game Over card) */
        var dlEl = function (n: BrowserEl | null): boolean {
            for (; n && n !== document.body && n !== document.documentElement; n = n.parentNode) if (n.className && /(^|\s)lm-dl-(?!ask)/.test(String(n.className))) return true;
            return false;
        };
        /* every point of a 24 x 24 grid: never a Dying Light element */
        function grid(): number {
            var bad = 0;
            for (var i = 0; i < 24; i++) for (var j = 0; j < 24; j++) if (dlEl(document.elementFromPoint((i + 0.5) * vw / 24, (j + 0.5) * vh / 24))) bad++;
            return bad;
        }
        /* the HUD and the phone buttons: what a tap on each hits before the theme is on (the phone
         * stylesheet lets some HUD parts take none) is what it hits with it, also with the element
         * forced to take taps */
        function hitAt(id: string): string { var r = document.getElementById(id).getBoundingClientRect(), n = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return n ? n.id || n.className || n.tagName : '-'; }
        var base = taps.map(hitAt);
        function hudTaps(el: BrowserEl | null): { miss: string[]; centre: string } {
            var miss: string[] = [];
            var was = el ? el.style.pointerEvents : '';
            if (el) el.style.setProperty('pointer-events', 'auto', 'important');
            taps.forEach(function (id, k) { var h = hitAt(id); if (h !== base[k]) miss.push(id + ':' + h + '/' + base[k]); });
            var c = document.elementFromPoint(vw / 2, vh / 2);
            if (el) el.style.pointerEvents = was;
            return { miss: miss, centre: c ? c.id : '-' };
        }
        var rects = hudIds.map(function (id) { return document.getElementById(id).getBoundingClientRect(); });
        var ins = Node.prototype.insertBefore;
        document.body.insertBefore = function (this: BrowserEl, n: BrowserEl, ref: BrowserEl | null): BrowserEl {
            var r = ins.call(this, n, ref);
            if (n && n.classList && n.classList.contains('lm-dl-ghost')) {
                /* its own box (offset: without the moving transform) */
                var x0 = n.offsetLeft, y0 = n.offsetTop, w = n.offsetWidth, h = n.offsetHeight, cs = getComputedStyle(n);
                var hit = rects.filter(function (q) { return q.left < x0 + w && q.right > x0 && q.top < y0 + h && q.bottom > y0; }).length;
                var cx = Math.min(vw - 2, Math.max(2, x0 + w / 2)), cy = y0 + h / 2, tapped = document.elementFromPoint(cx, cy);
                var t = hudTaps(n);
                n.style.setProperty('pointer-events', 'auto', 'important');
                var above = document.elementFromPoint(cx, cy);
                n.style.pointerEvents = '';
                out.figs.push({ watcher: /lm-dl-watcher/.test(n.className), h: h, max: Math.min(0.34 * Math.min(vw, vh), 240) + 0.5, pe: cs.pointerEvents, hit: hit,
                    tap: tapped ? tapped.id : '-', under: above ? above.id : '-', after: n.previousSibling === bg, z: cs.zIndex, grid: grid(), miss: t.miss });
            }
            return r;
        };
        window.__start = function (): void {
            var L = window.LMDyingLight;
            /* the turn-on question on the phone: its buttons on the screen, above the phone controls */
            var q = L.enable({ confirm: true });
            /* the next script: the question is on the page */
            window.__ask = function (): void {
                var ov = document.querySelector('.lm-dl-ask'), btns: BrowserEl[] = ov ? [].slice.call(ov.querySelectorAll('button')) : [];
                out.ask = btns.map(function (bt) { var r = bt.getBoundingClientRect(), n = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { in: r.left >= 0 && r.top >= 0 && r.right <= vw && r.bottom <= vh, hit: n === bt || bt.contains(n) }; });
                /* No (the first button of its footer) */
                var no = ov && ov.querySelector('.lm-modal-footer button');
                if (no) no.click();
            };
            q.then(function (v) {
                out.cancelled = v === false && !document.querySelector('.lm-dl-ask');
                L.enable({ confirm: false }).then(function (v2) { out.on = v2; });
                flush();
            });
        };
        /* the last script, once on: the figures over an hour or more of the cycle, then the threat look */
        window.__go = function (): void {
            flush();
            /* the kind of each figure is random: go on (at most 16 figures, 3 h) until both kinds came */
            var both = function (): boolean { return out.figs.some(function (f) { return f.watcher; }) && out.figs.some(function (f) { return !f.watcher; }); };
            for (var i = 0; i < 10800 && out.figs.length < 16 && (out.figs.length < 6 || !both()); i++) { advance(1000); flush(); }
            window.lmDlThreat = function () { return { t: T, unit: 0, level: 2, valid: true }; };
            advance(1500);
            var v = document.querySelector('.lm-dl-threat');
            out.thr = v ? { pe: getComputedStyle(v).pointerEvents, op: getComputedStyle(v).opacity, grid: grid(), taps: hudTaps(v), bodyOnly: v.parentNode === document.body } : null;
            out.plainGrid = grid();
            out.base = base.join();
            out.size = vw + 'x' + vh;
            out.other = ([] as BrowserEl[]).slice.call(document.body.querySelectorAll('[class*="lm-dl-"]')).filter(function (n) { return !/lm-dl-(ghost|threat|ask)/.test(n.className) && getComputedStyle(n).pointerEvents !== 'none'; }).length;
            parent.document.body.setAttribute('data-r', encodeURIComponent(JSON.stringify(out)));
        };
    };
    const hud = '<div id="overlays-hud" style="position:fixed;left:0;top:0;right:0;bottom:0;z-index:100;pointer-events:none">' +
        '<div id="leaderboard-hud" class="hud" style="pointer-events:auto"><div id="lb-row" style="height:40px">1. player</div></div>' +
        '<div id="top5-hud" class="hud" style="pointer-events:auto"></div><div id="stats-hud" class="hud" style="pointer-events:auto"></div>' +
        '<div id="minimap-hud" class="hud" style="pointer-events:auto"><div id="mm-in" style="width:100%;height:100%"></div></div>' +
        '<div id="chat-box" style="pointer-events:auto"><input id="chat-in" style="width:90%"></div></div>' +
        '<div id="lm-mc-l"><div id="lm-drawer"><div id="menu-btn" class="lm-d">=</div></div></div>' +
        '<div id="lm-mc-r"><div id="split" class="lm-b" style="width:64px;height:64px">S</div><div id="feed" class="lm-b" style="width:56px;height:56px">W</div></div>' +
        '<div id="lm-mc-sm"><div id="x4" class="lm-b" style="width:44px;height:44px">4</div><div id="x16" class="lm-b" style="width:44px;height:44px">16</div></div>';
    const canv = (z: number): string => 'position:absolute;left:0;top:0;width:100vw;height:100vh;z-index:' + z;
    const html = '<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>' + mcss.replace(/<\/style/gi, '') + '</style></head>' +
        '<body style="margin:0;overflow:hidden;background:#000">' +
        '<canvas id="legendmod-render-background" style="' + canv(1) + ';pointer-events:none"></canvas><canvas id="grid" style="' + canv(2) + ';pointer-events:none"></canvas>' +
        '<canvas id="canvas" style="' + canv(3) + '"></canvas>' + hud +
        '<script>(' + probe.toString() + ')();</script><script>' + dl + '</script><script>window.__start();</script><script>window.__ask();</script><script>window.__go();</script>' +
        '</body></html>';
    for (const [w, h] of [[915, 412], [412, 915]] as const) {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-dlphone-'));
        const page = path.join(dir, 'p.html');
        /* the probe runs before dyinglight.js (its clock first), in a frame of the phone's size
         * (the headless window's page is smaller than the window) */
        fs.writeFileSync(page, '<!doctype html><html><body style="margin:0"><iframe width="' + w + '" height="' + h + '" style="border:0;display:block" srcdoc="' +
            html.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '"></iframe></body></html>');
        let dom = '';
        /* no internet host from the test page (lib/offline.js; LM_TEST_ONLINE=1: off) */
        const guard = offline.guard('dlphones ' + w + 'x' + h);
        try {
            dom = execFileSync(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', ...guard.args, '--user-data-dir=' + path.join(dir, 'prof'),
                '--window-size=1000,1200', '--dump-dom', urlMod.pathToFileURL(page).href], { encoding: 'utf8', timeout: 40000, stdio: ['ignore', 'pipe', 'ignore'] });
        } catch (e: unknown) { dom = String((e as { stdout?: unknown }).stdout || ''); }
        try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_e) { }
        console.log(guard.summary());
        const m = /data-r="([^"]*)"/.exec(dom);
        let r: DlPhoneProbeResult | null = null;
        try { r = m ? JSON.parse(decodeURIComponent(m[1])) as DlPhoneProbeResult : null; } catch (_e) { r = null; }
        const n = w + 'x' + h;
        check('phone ' + n + ': the probe ran at that size (no error in the page)', !!r && r.size === n && r.errs.length === 0, r ? r.size + ' ' + r.errs.join('; ') : 'no result');
        if (!r) continue;
        check('phone ' + n + ': the turn-on question: its buttons on the screen and above the phone controls; cancelled leaves nothing, then on',
            r.ask.length >= 2 && r.ask.every(x => x.in && x.hit) && r.cancelled === true && r.on === true, JSON.stringify(r.ask));
        check('phone ' + n + ': figures came, each its size (at most 34 % of the short side)', r.figs.length >= 2 && r.figs.some(f => f.watcher) && r.figs.some(f => !f.watcher) &&
            r.figs.every(f => f.h > 0 && f.h <= f.max), JSON.stringify(r.figs.map(f => f.h + '/' + f.max)));
        check('phone ' + n + ': a figure takes no tap anywhere, covers no HUD part, every HUD part and phone button hit as without it',
            r.figs.every(f => f.pe === 'none' && f.hit === 0 && f.grid === 0 && f.tap !== '' && !/lm-dl/.test(f.tap) && f.miss.length === 0), JSON.stringify(r.figs));
        check('phone ' + n + ': a figure stands right above the map background, under the cells canvas', r.figs.every(f => f.after && f.z === '1' && f.under === 'canvas'),
            JSON.stringify(r.figs.map(f => f.after + ' ' + f.z + ' ' + f.under)));
        check('phone ' + n + ': the threat look shown takes no tap anywhere; under the cells and the HUD even if it took taps',
            !!r.thr && r.thr.pe === 'none' && +r.thr.op > 0.5 && r.thr.grid === 0 && r.thr.taps.miss.length === 0 && r.thr.taps.centre === 'canvas', JSON.stringify(r.thr));
        check('phone ' + n + ': no other element of it takes taps (the light of the hour is on the background canvas)', r.other === 0 && r.plainGrid === 0);
    }
}

phones();
if (fail) { console.log(fail + ' failure(s)'); process.exit(1); }
console.log('all Dying Light phone checks passed');
