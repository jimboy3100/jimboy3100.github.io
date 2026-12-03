/* Phones, main menu open: the button rows above the minimap (the .hud children LMexpress.js puts
 * into #minimap-hud, with an inline pointer-events:auto) take no taps, as the minimap itself
 * (hudTaps), and take them again once the menu is closed; they stay shown. While playing, the top
 * centre column (target buttons and name, event banner, Practice bar) has no overlaps; both plain
 * notices and chat popups stay in #toast-container at its normal bottom-left position (unless a custom
 * HUD layout moves it), while a chat body lets steering touches pass through to the canvas. The real stylesheet
 * of LMmobile/LMmobile.js in headless Chrome (--dump-dom, about 2 s; skipped without Chrome),
 * where elementFromPoint says what a tap would hit.
 * node developers/tests/menuhudtaps.js */
'use strict';
import cp = require('child_process');
import fs = require('fs');
import os = require('os');
import path = require('path');
import urlMod = require('url');
import offline = require('./lib/offline');
import glbatch = require('./glbatch');

interface TapRect {
    left: number;
    right: number;
    top: number;
    bottom: number;
    width: number;
    height: number;
}
interface TapEl {
    id: string;
    tagName: string;
    parentElement: TapEl | null;
    style: { display: string; height: string };
    classList: { add(c: string): void };
    textContent: string;
    getBoundingClientRect(): TapRect;
    remove(): void;
    setAttribute(k: string, v: string): void;
}
interface TapStyleEl {
    id: string;
    textContent: string;
    remove(): void;
}
interface TapSnap {
    overlaps: string[];
    toastOverlaps: string[];
    inContainer: boolean;
    container: number[];
    chatHit: string;
    freeCanvas: string;
    vh: number;
    toast: string;
    link: number;
    chat: number[];
}
interface TapProbeResult {
    play: TapSnap;
    hasPhNote: boolean;
    grow: [number, boolean, number];
    practice: TapSnap;
    laid: string;
    free: boolean;
    laid2: string;
    back: boolean;
    menu: number[];
}
interface TapDocument {
    head: { appendChild(el: TapStyleEl): void };
    body: { classList: { add(c: string): void }; setAttribute(k: string, v: string): void };
    getElementById(id: string): TapEl;
    querySelector(sel: string): TapEl | null;
    querySelectorAll(sel: string): ArrayLike<TapEl>;
    createElement(tag: string): TapStyleEl;
    elementFromPoint(x: number, y: number): TapEl | null;
}
declare const document: TapDocument;
declare const innerHeight: number;

const { execFileSync } = cp;
const root = process.env.LM_ROOT || path.join(__dirname, '..', '..');
const mob = fs.readFileSync(path.join(root, 'LMmobile', 'LMmobile.js'), 'utf8').replace(/\r\n/g, '\n');
const { findChrome } = glbatch;
let fail = 0;
const check = (n: string, c: boolean, info?: unknown): void => {
    console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : '  [' + String(info) + ']'));
    if (!c) fail++;
};

/* the stylesheet text: the string expression after css.textContent = up to its closing ';' */
const a = mob.indexOf('css.textContent =') + 'css.textContent ='.length;
const b = mob.indexOf("';\n", a) + 1;
const cssText = (new Function('return (' + mob.slice(a, b) + ')') as () => string)();
check('LMmobile.js stylesheet read', typeof cssText === 'string' && cssText.length > 1000);

const chrome = findChrome();
if (!chrome) { console.log('skip: no Chrome'); process.exit(fail ? 1 : 0); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-menuhudtaps-'));
const page = path.join(dir, 'p.html');
/* the menu under the minimap; #minimap-hud with hudTaps' inline none while the menu is open, a
 * row 30 px above its top edge as LMexpress.js makes it, with a button */
/* the normal popup stack (#toast-container, bottom left as toastr and legend.css put it),
 * the target buttons and name, the event banner (its inline style from history-badges.js),
 * the Practice bar; the game canvas under all */
const topBase = '#toast-container{position:fixed;z-index:999999;pointer-events:none;width:280px}.toast-bottom-left{bottom:86px;left:10px}' +
    '#toast-container>div{pointer-events:auto;width:100%;height:40px;margin:0 0 6px;background:#333}' +
    '#target-hud{font-size:80%;padding-top:20px;padding-bottom:10px}#target-panel-hud{font-size:60%;display:block;pointer-events:auto}' +
    '#target-panel-hud a{padding:2px 5px}#target-skin img{width:24px;height:24px}';
const topHtml = '<canvas id="canvas" style="position:fixed;left:0;top:0;width:800px;height:400px"></canvas>' +
    '<div id="lm-pr-hud" style="position:fixed;top:4px;left:50%;transform:translateX(-50%);z-index:100003;height:37px;width:290px;pointer-events:none;display: none"></div>' +
    '<div id="target-hud" class="hud" style="display: block;"><div id="target-player"><span id="target-skin"><img alt=""></span><span id="target-nick">Nick</span></div></div>' +
    '<div id="target-panel-hud" class="hud" style="display: block;">' + '<a href="#">x</a>'.repeat(8) + '</div>' +
    '<div id="lm-event-banner" style="position:fixed;top:28px;left:50%;transform:translateX(-50%);z-index:150;pointer-events:none;padding:3px 12px;font:bold 13px Arial;white-space:nowrap">Double coins ends in 14:00</div>' +
    '<div id="toast-container" class="toast-bottom-left"><div class="toast" id="t1">notice</div>' +
    '<div class="toast" id="t3"><span class="message-nick">Nick: </span>hi</div><div class="toast" id="t2">notice 2</div></div>';
function topProbe(): void {
    document.getElementById('menu').style.display = 'none';
    var R = function (id: string): TapRect { return document.getElementById(id).getBoundingClientRect(); };
    var hitId = function (x: number, y: number): string { var e = document.elementFromPoint(x, y); return e ? e.id || (e.parentElement && e.parentElement.id) || e.tagName : '-'; };
    var hasOverlap = function (ids: string[]): string[] {
        var o: string[] = [], b = ids.map(R);
        for (var i = 0; i < b.length; i++) for (var j = i + 1; j < b.length; j++) if (b[i].left < b[j].right && b[i].right > b[j].left && b[i].top < b[j].bottom && b[i].bottom > b[j].top) o.push(ids[i] + '~' + ids[j]);
        return o;
    };
    var stackedInside = function (): { inContainer: boolean; overlaps: string[]; box: TapRect } {
        var box = R('toast-container');
        var inBox = ['t1', 't2', 't3'].every(function (id) {
            var q = R(id);
            return q.left >= box.left - 1 && q.right <= box.right + 1 &&
                q.top >= box.top - 1 && q.bottom <= box.bottom + 1;
        });
        return { inContainer: inBox, overlaps: hasOverlap(['t1', 't3', 't2']), box: box };
    };
    var snap = function (ids: string[]): TapSnap {
        var o = hasOverlap(ids), st = stackedInside(), box = st.box;
        var t = R('t1'), ch = R('t3'), l = [].map.call(document.querySelectorAll('#target-panel-hud a'), function (aEl: TapEl) { var q = aEl.getBoundingClientRect(); return Math.min(q.width, q.height); }) as number[];
        return { overlaps: o, toastOverlaps: st.overlaps, inContainer: st.inContainer,
            container: [Math.round(box.left), Math.round(innerHeight - box.bottom)],
            chatHit: hitId(ch.left + ch.width / 2, ch.top + ch.height / 2),
            freeCanvas: hitId(350, innerHeight - 106), vh: innerHeight,
            toast: hitId(t.left + t.width / 2, t.top + t.height / 2), link: Math.min.apply(Math, l),
            chat: [Math.round(ch.left), Math.round(innerHeight - ch.bottom)] };
    };
    var ids = ['target-panel-hud', 'target-player', 'lm-event-banner'], res: Partial<TapProbeResult> = {};
    res.play = snap(ids);
    res.hasPhNote = !!document.querySelector('.lm-ph-note');
    /* a notice that grows in place flows naturally inside #toast-container without overlapping siblings */
    var t1 = document.getElementById('t1'), gap = function (): number { return Math.round(R('t3').top - R('t1').bottom); };
    t1.style.height = '90px';
    var afterGrow = stackedInside();
    res.grow = [gap(), afterGrow.inContainer, afterGrow.overlaps.length];
    t1.style.height = '';
    /* the Practice bar shown as practice.js shows it: with the body class the column keys on */
    document.getElementById('lm-pr-hud').style.display = 'flex';
    document.body.classList.add('lm-pr-on');
    res.practice = snap(ids.concat('lm-pr-hud'));
    /* a HUD layout that places the popups (its rule as hudeditor.js writes it): the notices stay in it */
    var placed = 'html body #toast-container{position:fixed!important;margin:0!important;left:300px!important;right:auto!important;top:20px!important;bottom:auto!important;transform:scale(1)!important}';
    var laid = function (): string { var lc = R('toast-container'), l1 = R('t1'); return [Math.round(lc.left), Math.round(lc.top), Math.round(l1.left), Math.round(l1.top)].join(); };
    var normalPosition = function (): boolean {
        var c = R('toast-container'), aEl = R('t1');
        return Math.abs(c.left - 10) <= 1 &&
            Math.abs(innerHeight - c.bottom - 86) <= 1 &&
            Math.abs(aEl.left - c.left) <= 1;
    };
    var st = document.createElement('style');
    st.id = 'lm-hud-layout';
    st.textContent = placed;
    document.head.appendChild(st);
    Promise.resolve().then(function () {
        res.laid = laid();
        st.textContent = '#minimap-hud{opacity:1}';
    }).then(function () {
        res.free = normalPosition();
        st.textContent = placed;
    }).then(function () {
        res.laid2 = laid();
        st.remove();
    }).then(function () {
        res.back = normalPosition();
        document.body.classList.add('lm-menu');
        var c = R('toast-container');
        res.menu = [Math.round(c.left), Math.round(innerHeight - c.bottom)];
        document.body.setAttribute('data-t', encodeURIComponent(JSON.stringify(res)));
    });
}
fs.writeFileSync(page, '<!doctype html><html><head><style>' + topBase + '</style><style>' + cssText.replace(/<\/style/gi, '') + '</style></head>' +
    '<body class="lm-menu" style="margin:0">' +
    '<div id="menu" style="position:fixed;left:0;top:0;width:800px;height:400px;z-index:1"></div>' +
    '<div id="helloContainer" style="position:fixed;top:0;left:0;width:920px"><div class="left-container" style="display:inline-block;width:280px"></div><div class="center-container" style="display:inline-block;width:350px"></div><div class="right-container" style="display:inline-block;width:280px"><div id="skins-panel" style="display:block;width:460px;height:40px"></div></div></div>' +
    '<div id="lm-mc-l"><div id="lm-drawer"><div id="chat-d" class="lm-d lm-b">c</div><div id="gear-d" class="lm-d lm-b lm-keepmenu">g</div></div></div>' +
    '<div id="minimap-hud" style="position:fixed;right:10px;bottom:10px;width:150px;height:150px;z-index:2">' +
    '<div id="shortcuts-hud" class="hud" style="width: 70%; height: 30px; padding: 0px; pointer-events: auto; position: absolute; right: 0px; top: -30px; display: block;">' +
    '<button id="row-btn" style="width:100%;height:30px">x</button></div></div>' +
    '<script>' +
    'var mm = document.getElementById("minimap-hud"), hc = document.getElementById("helloContainer"), cd = document.getElementById("chat-d"), gd = document.getElementById("gear-d"), out = [];' +
    'function hit() { var r = document.getElementById("row-btn").getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);' +
    ' var m = mm.getBoundingClientRect(), f = document.elementFromPoint(m.left + 5, m.top + m.height / 2); return (e ? e.id : "-") + "/" + (f ? f.id : "-") + "/" + getComputedStyle(document.getElementById("shortcuts-hud")).display; }' +
    'mm.style.setProperty("pointer-events", "none", "important"); out.push(hit());' +
    'out.push((hc.scrollWidth === hc.clientWidth && hc.clientWidth >= 1090) + "/" + getComputedStyle(cd).pointerEvents + "/" + getComputedStyle(gd).pointerEvents);' +
    'document.body.classList.remove("lm-menu"); mm.style.setProperty("pointer-events", "auto", "important"); out.push(hit());' +
    'out.push(getComputedStyle(cd).pointerEvents + "/" + getComputedStyle(gd).pointerEvents);' +
    'document.body.setAttribute("data-r", out.join("|"));' +
    '</script>' + topHtml + '<script>(' + topProbe.toString() + ')();</script></body></html>');
let dom = '';
/* no internet host from the test page (lib/offline.js; LM_TEST_ONLINE=1: off) */
const guard = offline.guard('menuhudtaps');
try {
    dom = execFileSync(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--user-data-dir=' + path.join(dir, 'prof'), ...guard.args,
        '--window-size=800,400', '--dump-dom', urlMod.pathToFileURL(page).href], { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'ignore'] });
} catch (e: unknown) { dom = String((e as { stdout?: unknown }).stdout || ''); }
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_e) { }
console.log(guard.summary());
const m = /data-r="([^"]*)"/.exec(dom);
const r = m ? m[1].split('|') : [];
check('menu open: a tap on a button row above the minimap reaches the menu, the row stays shown', r[0] === 'menu/menu/block', r[0]);
check('menu open: wide skins panel does not overflow #helloContainer and only gear keeps drawer taps', r[1] === 'true/none/auto', r[1]);
check('menu closed: the row\'s button takes the tap again, the minimap too', r[2] === 'row-btn/minimap-hud/block' && r[3] === 'auto/auto', r[2] + ' ' + r[3]);
const tm = /data-t="([^"]*)"/.exec(dom);
let t: TapProbeResult | null = null;
try { t = JSON.parse(decodeURIComponent(tm ? tm[1] : '')) as TapProbeResult; } catch (_e) { }
const T = JSON.stringify(t);
check('playing: notices remain in normal toast container', !!t && t.play.inContainer && t.play.container[0] === 10 && t.play.container[1] === 86 && !t.hasPhNote, T);
check('playing: notice stack has no overlaps and chat stays bottom left', !!t && !t.play.toastOverlaps.length && t.play.chat[0] === 10 && t.play.chat[1] === 86 + 6 + 46, T);
check('plain notice retains its tap and open playfield canvas takes touch', !!t && t.play.toast === 't1' && t.play.freeCanvas === 'canvas', T);
check('chat body lets steering touch pass through', !!t && t.play.chatHit === 'canvas', T);
check('top centre column: target buttons, target name, event banner (and the Practice bar) do not overlap', !!t && !t.play.overlaps.length && !t.practice.overlaps.length, T);
check('playing: notice height growth flows naturally in container without sibling overlap', !!t && t.grow[0] === 6 && t.grow[1] === true && t.grow[2] === 0, T);
check('target buttons are at least 27 px on the screen', !!t && t.play.link >= 27, T);
check('a HUD layout that places the popups, added while notices are up, keeps them where it puts them', !!t && t.laid === '300,20,300,20', T);
check('that layout changed in place: the notices follow it (out of it: normal position, back into it: its place); removed: normal position again', !!t && t.free === true && t.laid2 === '300,20,300,20' && t.back === true, T);
check('menu open: all popups stay bottom left', !!t && t.menu[0] === 10 && t.menu[1] === 86, T);
console.log(fail ? fail + ' check(s) failed' : 'all menu HUD tap checks passed');
process.exit(fail ? 1 : 0);
