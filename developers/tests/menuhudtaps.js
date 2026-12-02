/* Phones, main menu open: the button rows above the minimap (the .hud children LMexpress.js puts
 * into #minimap-hud, with an inline pointer-events:auto) take no taps, as the minimap itself
 * (hudTaps), and take them again once the menu is closed; they stay shown. While playing, the top
 * centre column (target buttons and name, event banner, plain notices, Practice bar) has no overlaps,
 * a plain notice sits there and a chat popup stays bottom left, so the lower left (the joystick) is
 * the game's. The real stylesheet
 * of LMmobile/LMmobile.js in headless Chrome (--dump-dom, about 2 s; skipped without Chrome),
 * where elementFromPoint says what a tap would hit.
 * node developers/tests/menuhudtaps.js */
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const root = process.env.LM_ROOT || path.join(__dirname, '..', '..');
const mob = fs.readFileSync(path.join(root, 'LMmobile', 'LMmobile.js'), 'utf8').replace(/\r\n/g, '\n');
const { findChrome } = require('./glbatch.js');
let fail = 0;
const check = (n, c, info) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || info === undefined ? '' : '  [' + info + ']')); if (!c) fail++; };

/* the stylesheet text: the string expression after css.textContent = up to its closing ';' */
const a = mob.indexOf('css.textContent =') + 'css.textContent ='.length;
const b = mob.indexOf("';\n", a) + 1;
const cssText = new Function('return (' + mob.slice(a, b) + ')')();
check('LMmobile.js stylesheet read', typeof cssText === 'string' && cssText.length > 1000);

const chrome = findChrome();
if (!chrome) { console.log('skip: no Chrome'); process.exit(fail ? 1 : 0); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-menuhudtaps-'));
const page = path.join(dir, 'p.html');
/* the menu under the minimap; #minimap-hud with hudTaps' inline none while the menu is open, a
 * row 30 px above its top edge as LMexpress.js makes it, with a button */
/* the top centre column while playing (a phone at 800 x 400): the popups (#toast-container, bottom left
 * as toastr and legend.css put it), the target buttons and name, the event banner (its inline style
 * from history-badges.js), the Practice bar; the game canvas under all */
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
/* the real marker of the plain notices (LMmobile.js boot, phoneNotices); none in an older file */
const ni = mob.indexOf('        (function phoneNotices() {'), nj = mob.indexOf('\n        })();', ni);
const notesJs = ni >= 0 && nj >= 0 ? mob.slice(ni, nj + 14) : '';
/* a ResizeObserver stand-in (a --dump-dom page draws no frame after load, so a real one never
 * reports): the elements it watches, and its callback for the probe to call */
const roStub = 'window.ResizeObserver = function (cb) { this.els = []; this.cb = cb; window.__lmRo = this; };' +
    'ResizeObserver.prototype.observe = function (e) { if (this.els.indexOf(e) < 0) this.els.push(e); };' +
    'ResizeObserver.prototype.unobserve = function (e) { var i = this.els.indexOf(e); if (i >= 0) this.els.splice(i, 1); };' +
    'ResizeObserver.prototype.disconnect = function () { this.els = []; };';
function topProbe() {
    document.getElementById('menu').style.display = 'none';
    var R = function (id) { return document.getElementById(id).getBoundingClientRect(); };
    var hitId = function (x, y) { var e = document.elementFromPoint(x, y); return e ? e.id || (e.parentElement && e.parentElement.id) || e.tagName : '-'; };
    var snap = function (ids) {
        var o = [], b = ids.map(R);
        for (var i = 0; i < b.length; i++) for (var j = i + 1; j < b.length; j++) if (b[i].left < b[j].right && b[i].right > b[j].left && b[i].top < b[j].bottom && b[i].bottom > b[j].top) o.push(ids[i] + '~' + ids[j]);
        var t = R('t1'), l = [].map.call(document.querySelectorAll('#target-panel-hud a'), function (a) { var q = a.getBoundingClientRect(); return Math.min(q.width, q.height); });
        var n2 = R('t2'), ch = R('t3');
        return { overlaps: o, joy: hitId(150, innerHeight - 106), vh: innerHeight, toast: hitId(t.left + t.width / 2, t.top + t.height / 2), link: Math.min.apply(Math, l),
            note: [Math.round(t.left + t.width / 2 - innerWidth / 2), Math.round(t.top), Math.round(n2.top - t.bottom)], chat: [Math.round(ch.left), Math.round(innerHeight - ch.bottom)] };
    };
    var ids = ['target-panel-hud', 'target-player', 'lm-event-banner', 't1', 't2'], res = {};
    res.play = snap(ids);
    /* a notice that grows without a child change (a late image): the size observer on the marked
     * notices (the page's stand-in, its callback called as the browser would) moves the next one down */
    var ro = window.__lmRo, t1 = document.getElementById('t1'), gap = function () { return Math.round(R('t2').top - R('t1').bottom); };
    res.watched = ro ? ro.els.map(function (e) { return e.id; }).join() : '-';
    t1.style.height = '90px';
    res.grow = [gap()];
    if (ro) ro.cb([]);
    res.grow.push(gap());
    t1.style.height = '';
    if (ro) ro.cb([]);
    /* the Practice bar shown as practice.js shows it: with the body class the column keys on */
    document.getElementById('lm-pr-hud').style.display = 'flex';
    document.body.classList.add('lm-pr-on');
    res.practice = snap(ids.concat('lm-pr-hud'));
    /* a HUD layout that places the popups (its rule as hudeditor.js writes it): the notices stay in it */
    /* no resize after it: the notices follow the layout as it is added, changed and removed (a
     * microtask later, when the observers report; each step runs after the one before reported) */
    var placed = 'html body #toast-container{position:fixed!important;margin:0!important;left:300px!important;right:auto!important;top:20px!important;bottom:auto!important;transform:scale(1)!important}';
    var laid = function () { var lc = R('toast-container'), l1 = R('t1'); return [Math.round(lc.left), Math.round(lc.top), Math.round(l1.left), Math.round(l1.top)].join(); };
    var centred = function () { var q = R('t1'); return Math.abs(Math.round(q.left + q.width / 2 - innerWidth / 2)) <= 1 && Math.abs(Math.round(q.top) - res.practice.note[1]) <= 1; };
    var st = document.createElement('style');
    st.id = 'lm-hud-layout';
    st.textContent = placed;
    document.head.appendChild(st);
    Promise.resolve().then(function () {
        res.laid = laid();
        st.textContent = '#minimap-hud{opacity:1}';
    }).then(function () {
        res.free = centred();
        st.textContent = placed;
    }).then(function () {
        res.laid2 = laid();
        st.remove();
    }).then(function () {
        res.back = centred();
        document.body.classList.add('lm-menu');
        var c = R('toast-container');
        res.menu = [Math.round(c.left), Math.round(innerHeight - c.bottom)];
        var t2 = document.getElementById('t2');
        t2.parentNode.removeChild(t2);
    }).then(function () {
        res.watched2 = ro ? ro.els.map(function (e) { return e.id; }).join() : '-';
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
    '</script>' + topHtml + '<script>' + roStub + '</script><script>' + notesJs + '</script><script>(' + topProbe.toString() + ')();</script></body></html>');
let dom = '';
/* no internet host from the test page (lib/offline.js; LM_TEST_ONLINE=1: off) */
const guard = require('./lib/offline.js').guard('menuhudtaps');
try {
    dom = execFileSync(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--user-data-dir=' + path.join(dir, 'prof'), ...guard.args,
        '--window-size=800,400', '--dump-dom', require('url').pathToFileURL(page).href], { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'ignore'] });
} catch (e) { dom = String(e.stdout || ''); }
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
console.log(guard.summary());
const m = /data-r="([^"]*)"/.exec(dom);
const r = m ? m[1].split('|') : [];
check('menu open: a tap on a button row above the minimap reaches the menu, the row stays shown', r[0] === 'menu/menu/block', r[0]);
check('menu open: wide skins panel does not overflow #helloContainer and only gear keeps drawer taps', r[1] === 'true/none/auto', r[1]);
check('menu closed: the row\'s button takes the tap again, the minimap too', r[2] === 'row-btn/minimap-hud/block' && r[3] === 'auto/auto', r[2] + ' ' + r[3]);
const tm = /data-t="([^"]*)"/.exec(dom);
let t = null;
try { t = JSON.parse(decodeURIComponent(tm ? tm[1] : '')); } catch (e) { }
const T = JSON.stringify(t);
check('playing: a plain notice sits at the top centre, the next one below it', !!t && Math.abs(t.play.note[0]) <= 1 && t.play.note[1] < 140 && t.play.note[2] >= 0, T);
check('playing: a chat popup stays bottom left', !!t && t.play.chat[0] === 10 && t.play.chat[1] === 86 + 6, T);
check('playing, popups shown: a thumb in the lower left (the joystick) reaches the game, a notice keeps its own tap', !!t && t.play.joy === 'canvas' && t.play.toast === 't1', T);
check('top centre column: target buttons, target name, event banner, plain notices (and the Practice bar) do not overlap', !!t && !t.play.overlaps.length && !t.practice.overlaps.length, T);
check('playing: the plain notices (not the chat popup) are watched for size; one that grows moves the next one below it', !!t && t.watched === 't1,t2' && t.grow[0] < 0 && t.grow[1] === 6, T);
check('target buttons are at least 27 px on the screen', !!t && t.play.link >= 27, T);
check('a HUD layout that places the popups, added while notices are up (no resize), keeps them where it puts them', !!t && t.laid === '300,20,300,20', T);
check('that layout changed in place: the notices follow it (out of it: top centre, back into it: its place); removed: top centre again', !!t && t.free === true && t.laid2 === '300,20,300,20' && t.back === true, T);
check('a removed notice is no longer watched for size', !!t && t.watched2 === 't1', T);
check('menu open: all popups stay bottom left', !!t && t.menu[0] === 10 && t.menu[1] === 86, T);
console.log(fail ? fail + ' check(s) failed' : 'all menu HUD tap checks passed');
process.exit(fail ? 1 : 0);
