// @ts-check
/* Legend Mod HUD editor (loaded by hudeditor.js the first time the editor opens).
 * A frame over every HUD box: drag to move, drag the corner (or the wheel, or - / + in the
 * list) to resize, lock, hide (only when chosen: a hidden box stays in the list to show it
 * again), reset one box or all. Boxes snap to the screen edges and centre, to the other boxes
 * and, when chosen, to a grid. Changes show live; Done saves them as the named layout, Cancel
 * (or Esc) puts back the layout that was active before.
 */
(function () {
    'use strict';
    function heUiNeed<T>(v: T | null | undefined): T { /* the checked non-null cast: a missing value throws, as the cast did */
        if (v == null) throw new TypeError('hudeditor-ui: a needed value is not set');
        return v;
    }
    /* the overlay (root, with winstack.js's Esc flag) and a drag of a box (startDrag) */
    /** @typedef {HTMLDivElement & { _lmEscTop?: boolean }} HeRoot */
    /** @typedef {{ comp: HeComp, mode: string, id: number, x0: number, y0: number, m: HeMeasure, s0: number, others: HeRect[], dir: number }} HeDrag */
    type HeRoot = HTMLDivElement & { _lmEscTop?: boolean };
    type HeDrag = { comp: HeComp, mode: string, id: number, x0: number, y0: number, m: HeMeasure, s0: number, others: HeRect[], dir: number };
    var W = window, D = document;
    /* hudeditor.js (window.LMHudEditor); absent: the next line returns */
    var HE0 = W.LMHudEditor;
    if (W.LMHudEditorUI || !HE0 || !HE0.core) return;
    /** @type {HeApi} */
    var HE: HeApi = HE0;
    var core = HE.core;

    /* texts: the shared language packs (developers/i18n/src); the box names and the words shared
     * with the Theme > HUD row come from hudeditor.js's keys */
    var P = 'modules.hudeditorui.';
    /** @param {string} k @param {unknown} [vars] */
    function t(k: string, vars?: unknown) { return typeof W.lmT === 'function' ? W.lmT(P + k, vars) : k; }
    /** @param {string} k */
    function heT(k: string) { return typeof W.lmT === 'function' ? W.lmT('modules.hudeditor.' + k) : k; }
    function dir() { return W.LMi18n && typeof W.LMi18n.dir === 'function' ? W.LMi18n.dir() : 'ltr'; }
    var HINT_OPTS = { timeOut: 0, extendedTimeOut: 0, tapToDismiss: false, closeButton: false };

    /** @template {keyof HTMLElementTagNameMap} K @param {K} tag @param {string | null} [cls] @param {string | null} [text] @returns {HTMLElementTagNameMap[K]} */
    function mk<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string | null, text?: string | null): HTMLElementTagNameMap[K] {
        var e = D.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }
    /** @param {string} text @param {string} title @param {(b: HTMLButtonElement) => void} fn @param {string} [cls] */
    function btn(text: string, title: string, fn: (b: HTMLButtonElement) => void, cls?: string) {
        var b = mk('button', 'lm-he-b' + (cls ? ' ' + cls : ''), text);
        b.type = 'button';
        if (title) { b.title = title; b.setAttribute('aria-label', title); }
        b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); fn(b); });
        return b;
    }
    /* plain text through the one owner, LM.ui.toast (theme/ui-kit.js): escaped for toastr's HTML, nothing
     * shown without toastr or its escaper (fails closed); toastr's element (the hint's, for toastr.clear) */
    /** @param {'success' | 'info' | 'warning' | 'error'} kind @param {unknown} text @param {Record<string, unknown>} [opts] @returns {unknown} */
    function toast(kind: 'success' | 'info' | 'warning' | 'error', text: unknown, opts?: Record<string, unknown>): unknown {
        var u = W.LM && W.LM.ui;
        return u && typeof u.toast === 'function' ? u.toast(kind, text, opts) : undefined;
    }
    function view() { return HE._internal.view(); }
    /* a deep copy of JSON data: hudeditor.js's own (this file runs only after it, see HE.core above) */
    var clone = core.clone;

    function injectStyle() {
        /* the shared window look (LMexpress.js) */
        if (typeof W.lmUiKit === 'function') W.lmUiKit();
        if (D.getElementById('lm-he-css')) return;
        var s = D.createElement('style');
        s.id = 'lm-he-css';
        s.textContent =
            '#lm-he{position:fixed;left:0;top:0;right:0;bottom:0;z-index:999993;touch-action:none;user-select:none;-webkit-user-select:none;background:rgba(0,0,0,.12);font-size:13px;line-height:1.35;font-family:inherit;color:var(--lm-tc,#eee)}' +
            '#lm-he.lm-he-grid{background-image:linear-gradient(rgba(255,255,255,.09) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.09) 1px,transparent 1px)}' +
            '.lm-he-f{position:absolute;box-sizing:border-box;border:2px solid var(--lm-mc,#01d9cc);background:rgba(1,217,204,.10);cursor:move;touch-action:none;min-width:16px;min-height:16px}' +
            '.lm-he-f.sel{border-color:#ffd200;background:rgba(255,210,0,.14)}' +
            '.lm-he-f.ghost{border-style:dashed}' +
            '.lm-he-f.locked{border-color:#999;cursor:not-allowed}' +
            '.lm-he-f.hid{border-color:#e0605c;background:rgba(224,96,92,.12)}' +
            '.lm-he-l{position:absolute;left:-2px;bottom:100%;font-weight:600;font-size:11px;line-height:1.4;font-family:inherit;color:#fff;background:rgba(0,0,0,.75);padding:0 5px;white-space:nowrap;pointer-events:none}' +
            '.lm-he-f.low .lm-he-l{bottom:auto;top:0}' +
            '.lm-he-rs{position:absolute;right:-9px;bottom:-9px;width:18px;height:18px;box-sizing:border-box;border:2px solid #000;background:var(--lm-mc,#01d9cc);border-radius:var(--lm-radius-s,3px);cursor:nwse-resize;touch-action:none}' +
            '.lm-he-f.rs-in .lm-he-rs{right:auto;bottom:auto;left:-2px;top:-2px}' +
            '.lm-he-f.sel .lm-he-rs{background:#ffd200}.lm-he-f.locked .lm-he-rs{display:none}' +
            '.lm-he-gd{position:absolute;background:#ffd200;pointer-events:none;display:none;z-index:90}' +
            '#lm-he-p{position:fixed;z-index:91;left:50%;top:8px;transform:translateX(-50%);width:390px;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);box-sizing:border-box;display:flex;flex-direction:column;font-size:var(--lm-w-fs,13px);background:var(--lm-w-bg,var(--lm-pc,#081018));border:1px solid var(--lm-pc2,#002f52);border-top:3px solid var(--lm-mc,#01d9cc);border-radius:var(--lm-radius,6px);box-shadow:0 8px 32px rgba(0,0,0,.5);color:var(--lm-tc,#eee);overflow:hidden;cursor:default;touch-action:auto}' +
            '#lm-he-p .lm-he-h{display:flex;align-items:center;gap:4px;padding:var(--lm-w-hpad,4px 6px);border-bottom:1px solid var(--lm-pc2,#002f52);background:var(--lm-w-head,linear-gradient(180deg,var(--lm-pc2,#002f52) 0%,var(--lm-pc,#081018) 100%));cursor:grab;touch-action:none}' +
            '#lm-he-p .lm-he-t{flex:1;font-size:var(--lm-w-title,13px);font-weight:700;color:var(--lm-mc,#01d9cc);text-transform:uppercase;letter-spacing:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
            '#lm-he-p .lm-he-body{overflow-y:auto;padding:var(--lm-w-pad,6px);-webkit-overflow-scrolling:touch;touch-action:pan-y}' +
            '#lm-he-p.min .lm-he-body{display:none}' +
            '#lm-he-p .lm-he-row{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:0 0 6px}' +
            '#lm-he-p select,#lm-he-p input[type=text]{background:var(--lm-w-field,rgba(0,0,0,.25));color:var(--lm-tc,#eee);border:1px solid var(--lm-pc2,rgba(255,255,255,.25));border-radius:var(--lm-radius-s,3px);height:var(--lm-w-ctl,30px);padding:0 6px;font:inherit;min-width:0}' +
            '#lm-he-p input[type=text]{flex:1;min-width:110px}' +
            '#lm-he-p .lm-he-b{background:var(--lm-w-btn,rgba(255,255,255,.05));color:var(--lm-tc,#eee);border:1px solid var(--lm-pc2,rgba(127,127,127,.45));border-radius:var(--lm-radius-s,3px);min-width:var(--lm-w-ctl,30px);min-height:var(--lm-w-ctl,30px);padding:0 7px;font:inherit;cursor:pointer;touch-action:manipulation}' +
            '#lm-he-p .lm-he-b:hover{background:var(--lm-w-btn-h,rgba(255,255,255,.12))}' +
            '#lm-he-p .lm-he-b.go{border-color:#3c9e5a;background:rgba(60,158,90,.35)}' +
            '#lm-he-p .lm-he-b.warn{border-color:#c0504d}' +
            '#lm-he-p .lm-he-b.on{border-color:var(--lm-mc,#ffd200);color:var(--lm-mc,#ffd200)}' +
            '#lm-he-p .lm-he-c{display:flex;align-items:center;gap:3px;padding:2px 3px;border-radius:var(--lm-radius-s,3px)}' +
            '#lm-he-p .lm-he-c.sel{background:rgba(255,210,0,.13)}' +
            '#lm-he-p .lm-he-c .lm-he-b,#lm-he-p .lm-he-c .lm-he-sp{width:var(--lm-w-ctl,30px);padding:0;flex:none}' +
            '#lm-he-p .lm-he-c .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;cursor:pointer}' +
            '#lm-he-p .lm-he-c .st{font-size:var(--lm-w-fs-s,11px);color:var(--lm-tc2,rgba(238,238,238,.7))}' +
            '#lm-he-p .lm-he-c.off .nm{opacity:.55}' +
            '#lm-he-p .lm-he-note{font-size:var(--lm-w-fs-s,11px);color:var(--lm-tc2,rgba(238,238,238,.65));margin:4px 0 0}' +
            '#lm-he-p label{display:inline-flex;align-items:center;gap:4px;margin:0;font-weight:400;cursor:pointer}' +
            '@media (pointer:coarse){.lm-he-rs{width:28px;height:28px;right:-14px;bottom:-14px}#lm-he-p .lm-he-b{min-width:36px;min-height:36px}#lm-he-p .lm-he-c .lm-he-b,#lm-he-p .lm-he-c .lm-he-sp{width:36px}}';
        (D.head || D.documentElement).appendChild(s);
    }

    /* ═══ State ═══ */

    /* the elements exist while the editor is open (root in the page); null when it is closed */
    var root: HeRoot | null = null, panel: HTMLDivElement | null = null, frames: Record<string, HTMLDivElement> = {}, guideX: HTMLDivElement | null = null, guideY: HTMLDivElement | null = null;
    /* the 400 ms timer of the open editor's first layout pass (open) */
    var hintT: ReturnType<typeof setTimeout> | 0 = 0;
    var draft: HeComps = {}, curName = '', baseSig = '', selected = '', drag: HeDrag | null = null, pdrag: { id: number, x0: number, y0: number, l: number, t: number } | null = null;
    /* hint: the toastr element of the hint (jQuery, untyped: only handed back to toastr.clear) */
    /* escAt/escSig: the time and the draft of the last unsaved-changes warning on Esc (a second
     * Esc within 3 s discards only that same draft) */
    var menuWasOpen = false, /** @type {unknown} */ hint: unknown = null, escAt = 0, escSig = '', delArm = 0, delFor = '', userMoved = false;
    var listEl: HTMLDivElement | null = null, layoutSel: HTMLSelectElement | null = null, nameIn: HTMLInputElement | null = null, snapCb: HTMLInputElement | null = null, gridSel: HTMLSelectElement | null = null, delBtn: HTMLButtonElement | null = null;

    function isOpen() { return !!(root && root.parentNode); }
    function sig() { return JSON.stringify(core.cleanComps(draft)); }
    function dirty() { return sig() !== baseSig; }
    function prefs() { return HE.prefs(); }
    function menuOpen() {
        var ov = D.getElementById('overlays');
        if (!ov || ov.style.display === 'none') return false;
        return ov.offsetParent !== null || ov.offsetHeight > 0;
    }

    /* unscaled border-box width with fractions (0 when it cannot be read) */
    /** @param {HTMLElement} el */
    function layoutWidth(el: HTMLElement) {
        var cs = W.getComputedStyle(el), w = parseFloat(cs.width);
        if (!(w > 0)) return 0;
        if (cs.boxSizing !== 'border-box') {
            /** @type {Array<'paddingLeft' | 'paddingRight' | 'borderLeftWidth' | 'borderRightWidth'>} */ ((['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth']) as Array<'paddingLeft' | 'paddingRight' | 'borderLeftWidth' | 'borderRightWidth'>).forEach(function (k) { w += parseFloat(cs[k]) || 0; });
        }
        return w;
    }
    /* Rect of a box and of the parts outside it. A box hidden by the game (option off, chat input
     * closed) is shown invisibly for the measurement, so it can still be placed; a box hidden by an
     * !important rule (phone stylesheet) stays hidden and is "not on screen now", unless the player
     * can show it with a tap (shownOnTap: the full stats line on a phone). */
    /* the clock's default place (below the leaderboard, above the minimap's rows) is written by its owner
     * (application._lmClockClear), which skips a hidden clock and one a layout places: run before measuring,
     * so a clock without a layout place is framed where the game draws it */
    function placeClock() {
        var app = W.application;
        if (app && typeof app._lmClockClear === 'function') { try { app._lmClockClear(); } catch (e) { } }
    }
    /** @param {HeComp} comp @returns {HeMeasure | null} */
    function measure(comp: HeComp): HeMeasure | null {
        var run = function (): HeMeasure | null {
            if (!usable(comp.id)) return null;
            var el: HTMLElement | null = D.querySelector(comp.sel);
            if (!el) return null;
            if (comp.id === 'time') placeClock();
            var r = el.getBoundingClientRect(), ghost = false, back: Array<() => void> = [];
            if (!(r.width >= 1 && r.height >= 1)) {
                /* the main menu: #overlays, hidden with it (the editor closes the menu), is shown invisibly too */
                var host: HTMLElement | null = comp.host ? D.querySelector(comp.host) : null;
                var hostOff = !!host && host !== el && W.getComputedStyle(host).display === 'none';
                if (W.getComputedStyle(el).display !== 'none' && !hostOff) return null;
                if (hostOff && host) back.push(unhide(host, false));
                if (W.getComputedStyle(el).display === 'none') back.push(unhide(el, !!comp.shownOnTap));
                if (comp.id === 'time') placeClock();
                r = el.getBoundingClientRect();
                ghost = true;
            }
            var out = null;
            if (r.width >= 1 && r.height >= 1) {
                var u = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
                if (comp.extra) {
                    var xs = D.querySelectorAll(comp.extra);
                    for (var i = 0; i < xs.length && i < 40; i++) {
                        var q = xs[i].getBoundingClientRect();
                        if (!(q.width >= 1 && q.height >= 1)) continue;
                        u.left = Math.min(u.left, q.left); u.top = Math.min(u.top, q.top);
                        u.right = Math.max(u.right, q.right); u.bottom = Math.max(u.bottom, q.bottom);
                    }
                }
                /* offsetWidth is rounded: the computed width keeps the scale of an unscaled box at 1 */
                var ow = layoutWidth(el) || el.offsetWidth || r.width;
                out = {
                    main: { left: r.left, top: r.top, width: r.width, height: r.height },
                    union: { left: u.left, top: u.top, width: u.right - u.left, height: u.bottom - u.top },
                    scale: Math.round(r.width / ow * 1000) / 1000 || 1,
                    ghost: ghost
                };
            }
            for (var b = back.length - 1; b >= 0; b--) back[b]();
            return out;
        };
        var app = W.application;
        if (app && typeof app._lmHudWithoutTilt === 'function') return app._lmHudWithoutTilt(run);
        return run();
    }
    /* el shown invisibly for a measurement; returns what puts its own display / visibility back */
    /** @param {HTMLElement} el @param {boolean} imp */
    function unhide(el: HTMLElement, imp: boolean) {
        var s = el.style, d = s.getPropertyValue('display'), dp = s.getPropertyPriority('display'), v = s.getPropertyValue('visibility'), vp = s.getPropertyPriority('visibility');
        s.setProperty('display', 'block', imp ? 'important' : '');
        s.setProperty('visibility', 'hidden', 'important');
        return function () {
            if (d) s.setProperty('display', d, dp); else s.removeProperty('display');
            if (v) s.setProperty('visibility', v, vp); else s.removeProperty('visibility');
        };
    }
    /* a box this device offers (hudeditor.js; the main menu is not offered on a phone) */
    /** @param {string} id */
    function usable(id: string) { return typeof HE.usable !== 'function' || HE.usable(id); }

    /* ═══ Draft ═══ */

    /** @param {string} id */
    function entry(id: string) { return draft[id] || null; }
    /** @param {string} id @param {HeEntry | null | undefined} e */
    function setEntry(id: string, e: HeEntry | null | undefined) {
        if (e && (e.h || e.lock || e.hide)) draft[id] = e; else delete draft[id];
    }
    function pushPreview() {
        HE.setPreview({ c: draft, editing: true });
        draft = core.cleanComps(draft);
    }
    function update() {
        pushPreview();
        placeFrames();
        renderList();
    }
    /* a moved box keeps its lock / hide flags */
    /** @param {string} id @param {HeRect} mainRect @param {number} s */
    function positioned(id: string, mainRect: HeRect, s: number) {
        var old = entry(id) || {}, e = core.entryFromRect(mainRect, view(), s);
        if (old.lock) e.lock = true;
        if (old.hide) e.hide = true;
        return e;
    }
    /* The size a resize starts from: the saved one, or the drawn one when the screen keeps the box smaller
     * (clampEntry: a layout made on a bigger screen). From the saved size a smaller step changed nothing
     * that was seen until it went below the drawn size, and the rect it computed was that much too big,
     * so the box jumped. A temporary boost (phone minimap tap) draws it bigger: the saved size then. A move
     * (startDrag, nudge) keeps the saved size: back on the bigger screen the box has it again. */
    /** @param {HeEntry | null} e @param {HeMeasure} m */
    function baseScale(e: HeEntry | null, m: HeMeasure) { return e && e.h ? Math.min(e.s || 1, m.scale) : m.scale; }
    /** @param {string} id @param {number} f */
    function scaleBy(id: string, f: number) {
        var comp = byId(id), m = comp && measure(comp);
        if (!m) return;
        var e = entry(id);
        if (e && e.lock) return;
        var s0 = baseScale(e, m);
        var s = Math.min(core.S_MAX, Math.max(core.S_MIN, Math.round(s0 * f * 100) / 100));
        var k = s / (m.scale || 1);
        /* keep the centre where it is */
        var cx = m.main.left + m.main.width / 2, cy = m.main.top + m.main.height / 2;
        var w = m.main.width * k, h = m.main.height * k;
        setEntry(id, positioned(id, { left: cx - w / 2, top: cy - h / 2, width: w, height: h }, s));
        update();
    }
    /** @param {string} id @param {number} dx @param {number} dy */
    function nudge(id: string, dx: number, dy: number) {
        var comp = byId(id), m = comp && measure(comp), e = entry(id);
        if (!m || (e && e.lock)) return;
        var v = view(), r = m.main;
        var left = Math.min(Math.max(r.left + dx, 0), Math.max(0, v.w - r.width));
        var top = Math.min(Math.max(r.top + dy, 0), Math.max(0, v.h - r.height));
        setEntry(id, positioned(id, { left: left, top: top, width: r.width, height: r.height }, e && e.h ? e.s : m.scale));
        update();
    }
    /** @param {string} id @param {'lock' | 'hide'} flag */
    function toggleFlag(id: string, flag: 'lock' | 'hide') {
        /* the main menu is never hidden (it has no eye) */
        var comp = byId(id);
        if (flag === 'hide' && comp && comp.noHide) return;
        var e: HeEntry = clone(entry(id) || {});
        if (e[flag]) delete e[flag]; else e[flag] = true;
        setEntry(id, e);
        update();
    }
    /** @param {string} id */
    function resetOne(id: string) { delete draft[id]; update(); }
    /** @param {string} id */
    function byId(id: string) {
        for (var i = 0; i < core.COMPONENTS.length; i++) if (core.COMPONENTS[i].id === id) return core.COMPONENTS[i];
        return null;
    }

    /* ═══ Frames ═══ */

    /** @param {HeComp} comp */
    function frameFor(comp: HeComp) {
        var f = frames[comp.id];
        if (f) return f;
        f = mk('div', 'lm-he-f');
        f.setAttribute('data-id', comp.id);
        f.appendChild(mk('span', 'lm-he-l', HE.compLabel(comp)));
        var rs = mk('div', 'lm-he-rs');
        rs.title = t('bigger') + ' / ' + t('smaller');
        f.appendChild(rs);
        f.addEventListener('pointerdown', function (ev) { startDrag(ev, comp, ev.target === rs ? 'size' : 'move'); });
        f.addEventListener('wheel', function (ev) {
            ev.preventDefault();
            select(comp.id);
            scaleBy(comp.id, ev.deltaY < 0 ? 1.05 : 1 / 1.05);
        }, { passive: false });
        heUiNeed(root).insertBefore(f, panel);
        frames[comp.id] = f;
        return f;
    }
    /** @param {HeComp} comp @param {HeMeasure | null} m */
    function placeFrame(comp: HeComp, m: HeMeasure | null) {
        var f = frameFor(comp), e = entry(comp.id) || {};
        if (!m) { f.style.display = 'none'; return; }
        var u = m.union, v = view();
        f.style.display = '';
        f.style.left = Math.round(u.left) + 'px';
        f.style.top = Math.round(u.top) + 'px';
        f.style.width = Math.max(16, Math.round(u.width)) + 'px';
        f.style.height = Math.max(16, Math.round(u.height)) + 'px';
        f.classList.toggle('ghost', !!m.ghost);
        f.classList.toggle('locked', !!e.lock);
        f.classList.toggle('hid', !!e.hide);
        f.classList.toggle('sel', selected === comp.id);
        f.classList.toggle('low', u.top < 16);
        f.classList.toggle('rs-in', u.left + u.width > v.w - 16 || u.top + u.height > v.h - 16);
    }
    function placeFrames() {
        var ms = core.COMPONENTS.map(function (c) { var m = measure(c); placeFrame(c, m); return m ? m.union : null; });
        var z = core.frameLayers(ms);
        core.COMPONENTS.forEach(function (c, i) { if (frames[c.id]) frames[c.id].style.zIndex = z[i] ? String(z[i]) : ''; });
        placeLabels();
        watchFrames();
    }
    /* #276 A4-HUD-04: a box whose size changes while the editor is open (leaderboard rows, a player added, a box made)
     * gets its frame drawn again, once in the next frame; observed only while the editor is open (close lets them go).
     * A box drag keeps its start: its end draws every frame (endDrag) */
    var fro: ResizeObserver | null = null, froEls: Element[] = [], froRaf = 0;
    function framesSoon() {
        if (froRaf || !isOpen()) return;
        froRaf = W.requestAnimationFrame(function () { froRaf = 0; if (isOpen() && !drag) { placeFrames(); dockPanel(); } });
    }
    function watchFrames() {
        if (!isOpen()) return;
        if (!fro) { if (typeof W.ResizeObserver !== 'function') return; fro = new W.ResizeObserver(framesSoon); }
        var els: Element[] = [];
        core.COMPONENTS.forEach(function (c) {
            if (!usable(c.id)) return;
            var el = D.querySelector(c.sel);
            if (el) els.push(el);
            if (c.extra) { var xs = D.querySelectorAll(c.extra); for (var i = 0; i < xs.length && i < 40; i++) els.push(xs[i]); }
        });
        for (var i = 0; i < froEls.length; i++) if (els.indexOf(froEls[i]) < 0) fro.unobserve(froEls[i]);
        for (var j = 0; j < els.length; j++) if (froEls.indexOf(els[j]) < 0) fro.observe(els[j]);
        froEls = els;
    }
    function unwatchFrames() {
        if (fro) fro.disconnect();
        fro = null; froEls = [];
        if (froRaf) { W.cancelAnimationFrame(froRaf); froRaf = 0; }
    }
    /* the frame names apart from each other and from the resize handles (core.labelSpots) */
    function placeLabels() {
        var items: Array<{ f: HeRect, w: number, h: number } | null> = [], hs: HeRect[] = [], els: Array<HTMLElement | null> = [];
        core.COMPONENTS.forEach(function (c) {
            var f = frames[c.id], l = f && /** @type {HTMLElement | null} */ ((f.querySelector('.lm-he-l')) as HTMLElement | null);
            if (!l || f.style.display === 'none') { items.push(null); els.push(null); return; }
            var rs = f.querySelector('.lm-he-rs'), r = rs && rs.getBoundingClientRect();
            if (r && r.width > 0) hs.push({ left: r.left, top: r.top, width: r.width, height: r.height });
            items.push({ f: { left: f.offsetLeft, top: f.offsetTop, width: f.offsetWidth, height: f.offsetHeight }, w: l.offsetWidth, h: l.offsetHeight });
            els.push(l);
        });
        var spots = core.labelSpots(items, hs, view());
        els.forEach(function (l, i) {
            if (!l || !spots[i]) return;
            /* the label is placed in its frame, inside the 2 px border */
            /* a label has an item, and its spot was checked above */
            l.style.left = Math.round(/** @type {{ left: number }} */ ((spots[i]) as { left: number }).left - /** @type {{ f: HeRect }} */ ((items[i]) as { f: HeRect }).f.left - 2) + 'px';
            l.style.top = Math.round(/** @type {{ top: number }} */ ((spots[i]) as { top: number }).top - /** @type {{ f: HeRect }} */ ((items[i]) as { f: HeRect }).f.top - 2) + 'px';
            l.style.bottom = 'auto';
        });
    }
    /** @param {string} id */
    function otherRects(id: string) {
        var out: HeRect[] = [];
        core.COMPONENTS.forEach(function (c) {
            if (c.id === id) return;
            var f = frames[c.id];
            if (!f || f.style.display === 'none') return;
            out.push({ left: f.offsetLeft, top: f.offsetTop, width: f.offsetWidth, height: f.offsetHeight });
        });
        return out;
    }
    /** @param {number | null} gx @param {number | null} gy */
    function guides(gx: number | null, gy: number | null) {
        heUiNeed(guideX).style.display = gx == null ? 'none' : '';
        heUiNeed(guideY).style.display = gy == null ? 'none' : '';
        if (gx != null) heUiNeed(guideX).style.left = Math.round(gx) + 'px';
        if (gy != null) heUiNeed(guideY).style.top = Math.round(gy) + 'px';
    }
    /** @param {PointerEvent} ev @param {HeComp} comp @param {string} mode */
    function startDrag(ev: PointerEvent, comp: HeComp, mode: string) {
        if (ev.button > 0) return;
        ev.preventDefault();
        ev.stopPropagation();
        /* #270 LAYOUT-05: one gesture at a time: a second finger (another pointer) leaves the box or panel drag that
         * holds the editor; the same pointer (a mouse whose release was lost) starts again */
        if ((drag && drag.id !== ev.pointerId) || (pdrag && pdrag.id !== ev.pointerId)) return;
        select(comp.id);
        var e = entry(comp.id);
        if (e && e.lock) return;
        var m = measure(comp);
        if (!m) return;
        /* currentTarget: the frame */
        try { /** @type {HTMLElement} */ ((ev.currentTarget) as HTMLElement).setPointerCapture(ev.pointerId); } catch (x) { }
        /* the corner handle inside the frame (box at the screen edge) grows towards the top left */
        var inside = /** @type {HTMLElement} */ ((ev.currentTarget) as HTMLElement).classList.contains('rs-in');
        drag = { comp: comp, mode: mode, id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, m: m, s0: mode === 'size' ? baseScale(e, m) : e && e.h ? e.s : m.scale, others: otherRects(comp.id), dir: inside ? -1 : 1 };
        heUiNeed(panel).style.opacity = '.55';
    }
    /** @param {PointerEvent} ev */
    function moveDrag(ev: PointerEvent) {
        if (!drag || ev.pointerId !== drag.id) return;
        ev.preventDefault();
        var dx = ev.clientX - drag.x0, dy = ev.clientY - drag.y0, v = view(), m = drag.m, p = prefs();
        var offL = m.main.left - m.union.left, offT = m.main.top - m.union.top;
        if (drag.mode === 'move') {
            var u = { left: m.union.left + dx, top: m.union.top + dy, width: m.union.width, height: m.union.height };
            var sn = core.snapRect(u, drag.others, v, { snap: p.snap, grid: p.grid, th: 8 });
            u.left = Math.min(Math.max(sn.left, 0), Math.max(0, v.w - u.width));
            u.top = Math.min(Math.max(sn.top, 0), Math.max(0, v.h - u.height));
            guides(sn.gx, sn.gy);
            setEntry(drag.comp.id, positioned(drag.comp.id, { left: u.left + offL, top: u.top + offT, width: m.main.width, height: m.main.height }, drag.s0));
        } else {
            var d = (dx + dy) * drag.dir;
            var k = Math.max(0.1, 1 + d / Math.max(20, m.union.width + m.union.height));
            var s = Math.min(core.S_MAX, Math.max(core.S_MIN, Math.round(drag.s0 * k * 100) / 100));
            var ratio = s / (m.scale || 1);
            var w = m.main.width * ratio, h = m.main.height * ratio;
            /* the opposite corner stays put */
            var left = drag.dir > 0 ? m.main.left : m.main.left + m.main.width - w;
            var top = drag.dir > 0 ? m.main.top : m.main.top + m.main.height - h;
            setEntry(drag.comp.id, positioned(drag.comp.id, { left: left, top: top, width: w, height: h }, s));
        }
        pushPreview();
        placeFrame(drag.comp, measure(drag.comp));
    }
    /** @param {PointerEvent} [ev] */
    function endDrag(ev?: PointerEvent) {
        if (!drag || (ev && ev.pointerId !== drag.id)) return;
        var f = frames[drag.comp.id];
        drag = null;
        guides(null, null);
        heUiNeed(panel).style.opacity = '';
        update();
        if (f) dockPanel(frameRect(f));
    }

    /* ═══ Panel ═══ */

    /** @param {string} id */
    function select(id: string) {
        selected = id;
        core.COMPONENTS.forEach(function (c) { var f = frames[c.id]; if (f) f.classList.toggle('sel', c.id === id); });
        if (listEl) {
            var rows = listEl.children;
            for (var i = 0; i < rows.length; i++) rows[i].classList.toggle('sel', rows[i].getAttribute('data-id') === id);
        }
        var f = id && frames[id];
        if (f && f.style.display !== 'none') dockPanel(frameRect(f));
    }
    /** @param {HTMLElement} f */
    function frameRect(f: HTMLElement) { return { left: f.offsetLeft, top: f.offsetTop, width: f.offsetWidth, height: f.offsetHeight }; }
    /** @param {HeRect} a @param {HeRect} b */
    function overlap(a: HeRect, b: HeRect) {
        var w = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
        var h = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
        return w > 0 && h > 0 ? w * h : 0;
    }
    /* The panel goes where it covers the fewest boxes (top centre, left or right), and away from
     * the box being edited; once the player moves it, it stays where they put it. */
    /** @param {HeRect} [avoid] */
    function dockPanel(avoid?: HeRect) {
        if (!panel || userMoved || drag) return;
        var v = view(), pw = panel.offsetWidth, ph = panel.offsetHeight;
        var curR = panel.getBoundingClientRect();
        if (avoid && !overlap({ left: Math.round(curR.left), top: Math.round(curR.top), width: pw, height: ph }, avoid)) return;
        var rects: HeRect[] = [];
        core.COMPONENTS.forEach(function (c) { var f = frames[c.id]; if (f && f.style.display !== 'none') rects.push(frameRect(f)); });
        var best: number | null = null, bestA = Infinity;
        [(v.w - pw) / 2, 8, v.w - pw - 8].forEach(function (x) {
            x = Math.max(0, Math.round(x));
            var pr = { left: x, top: 8, width: pw, height: ph }, a = 0;
            rects.forEach(function (r) { a += overlap(pr, r); });
            if (avoid) a += overlap(pr, avoid) * 10;
            if (a < bestA - 1) { bestA = a; best = x; }
        });
        if (best == null) return;
        panel.style.transform = 'none';
        panel.style.left = best + 'px';
        panel.style.top = '8px';
    }
    /* the editor is open: layoutSel and delBtn exist */
    function fillLayouts() {
        while (heUiNeed(layoutSel).firstChild) heUiNeed(layoutSel).removeChild(/** @type {ChildNode} */ ((heUiNeed(layoutSel).firstChild) as ChildNode));
        [''].concat(HE.list()).forEach(function (n) {
            var o = mk('option', null, n || heT('defaultHud'));
            o.value = n;
            heUiNeed(layoutSel).appendChild(o);
        });
        heUiNeed(layoutSel).value = curName && HE.get(curName) ? heUiNeed(HE.get(curName)).name : '';
        heUiNeed(delBtn).disabled = !heUiNeed(layoutSel).value;
        /* #276 A4-HUD-12: the list drawn again (a save, another layout, a language change) asks a new Delete confirmation:
         * a confirmation armed for one layout never deletes another, nor one behind a plain Delete label */
        delArm = 0; delFor = '';
        heUiNeed(delBtn).textContent = t('del');
    }
    function renderList() {
        if (!listEl) return;
        while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
        core.COMPONENTS.forEach(function (c) {
            if (!usable(c.id)) return;
            var e = entry(c.id) || {}, f = frames[c.id];
            var onScreen = !!(f && f.style.display !== 'none');
            var row = mk('div', 'lm-he-c' + (onScreen ? '' : ' off') + (selected === c.id ? ' sel' : ''));
            row.setAttribute('data-id', c.id);
            var nm = mk('span', 'nm', HE.compLabel(c));
            var st = [];
            if (e.h) st.push(t('moved'));
            if (e.hide) st.push(t('hidden'));
            if (e.lock) st.push(t('locked'));
            if (!onScreen) st.push(t('notShown'));
            if (st.length) { nm.appendChild(D.createTextNode(' ')); nm.appendChild(mk('span', 'st', '(' + st.join(', ') + ')')); }
            nm.addEventListener('click', function () { select(c.id); });
            row.appendChild(nm);
            row.appendChild(btn('\u2212', t('smaller'), function () { select(c.id); scaleBy(c.id, 1 / 1.1); }));
            row.appendChild(btn('+', t('bigger'), function () { select(c.id); scaleBy(c.id, 1.1); }));
            row.appendChild(btn(e.lock ? '\ud83d\udd12' : '\ud83d\udd13', e.lock ? t('unlock') : t('lock'), function () { select(c.id); toggleFlag(c.id, 'lock'); }, e.lock ? 'on' : ''));
            /* no eye for a box that is never hidden (the main menu): an empty place keeps the columns */
            if (c.noHide) row.appendChild(mk('span', 'lm-he-sp'));
            else row.appendChild(btn(e.hide ? '\ud83d\udeab' : '\ud83d\udc41', e.hide ? t('show') : t('hide'), function () { select(c.id); toggleFlag(c.id, 'hide'); }, e.hide ? 'on warn' : ''));
            var rb = btn('\u21ba', t('reset'), function () { select(c.id); resetOne(c.id); });
            rb.disabled = !draft[c.id];
            row.appendChild(rb);
            heUiNeed(listEl).appendChild(row);
        });
    }
    /* the editor is open: nameIn and delBtn exist */
    /** @param {string} name */
    function loadLayout(name: string) {
        var l = name ? HE.get(name) : null;
        draft = l ? clone(l.c) : {};
        curName = l ? l.name : '';
        heUiNeed(nameIn).value = curName;
        baseSig = sig();
        delArm = 0;
        heUiNeed(delBtn).textContent = t('del');
        update();
        fillLayouts();
    }
    /* #270 LAYOUT-03: an explicit Save or Done is kept only once the store wrote it (lmStore.flush, as the profiles
     * and Hotkeys Save do); a refused write stays staged (the store retries it) and the editor stays open */
    function stored(): boolean {
        try { var s = W.lmStore; return !s || s.flush() === true; } catch (e) { return false; }
    }
    function saveDraft() {
        var n = core.cleanName(heUiNeed(nameIn).value) || curName || t('custom');
        /* #270 LAYOUT-02: the layout and its choice in one write (activate), then drawn */
        var r = HE.saveLayout(n, draft, true);
        if (!r) { toast('warning', t('saveFail')); return false; }
        if (!HE.applyLayout(r, true)) { fillLayouts(); toast('warning', t('saveFail')); return false; }
        curName = r;
        heUiNeed(nameIn).value = r;
        baseSig = sig();
        fillLayouts();
        if (!stored()) { toast('warning', t('saveFail')); return false; }
        toast('success', t('saved', r));
        return true;
    }
    function done() {
        /* nothing changed: keep what was active, or the chosen saved layout. #270 LAYOUT-01: a choice that was not
         * kept leaves the editor open (Done again, or Cancel), as a refused Save does */
        if (!dirty() && (!core.cleanName(heUiNeed(nameIn).value) || core.cleanName(heUiNeed(nameIn).value) === curName)) {
            if (!HE.applyLayout(curName, true) || !stored()) { fillLayouts(); toast('warning', t('saveFail')); return; }
            close(true);
            return;
        }
        if (!Object.keys(core.cleanComps(draft)).length && !core.cleanName(heUiNeed(nameIn).value) && !curName) {
            if (!HE.applyLayout('', true) || !stored()) { fillLayouts(); toast('warning', t('saveFail')); return; }
            close(true);
            return;
        }
        if (saveDraft()) close(true);
    }

    function buildPanel() {
        panel = mk('div');
        panel.id = 'lm-he-p';
        panel.classList.add('lm-w');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', heT('edit'));
        panel.setAttribute('dir', dir());
        var head = mk('div', 'lm-he-h');
        head.appendChild(mk('span', 'lm-he-t', heT('edit')));
        var minB = btn('\u25be', t('collapse'), function () {
            var min = !heUiNeed(panel).classList.contains('min');
            heUiNeed(panel).classList.toggle('min', min);
            minB.textContent = min ? '\u25b8' : '\u25be';
            minB.title = min ? t('expand') : t('collapse');
            clampPanel();
        });
        head.appendChild(minB);
        head.appendChild(btn(t('done'), t('done'), done, 'go lm-he-done'));
        head.appendChild(btn('\u00d7', t('cancel'), function () { close(false); }, 'warn lm-he-x'));
        head.addEventListener('pointerdown', function (ev) {
            if (/** @type {Element} */ ((ev.target) as Element).closest && /** @type {Element} */ ((ev.target) as Element).closest('button')) return;
            /* #270 LAYOUT-05: not while a box drag or another pointer's panel drag holds the editor */
            if (drag || (pdrag && pdrag.id !== ev.pointerId)) return;
            pdrag = { id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, l: heUiNeed(panel).offsetLeft, t: heUiNeed(panel).offsetTop };
            userMoved = true;
            try { head.setPointerCapture(ev.pointerId); } catch (x) { }
        });
        head.addEventListener('pointermove', function (ev) {
            if (!pdrag || ev.pointerId !== pdrag.id) return;
            heUiNeed(panel).style.transform = 'none';
            heUiNeed(panel).style.left = (pdrag.l + ev.clientX - pdrag.x0) + 'px';
            heUiNeed(panel).style.top = (pdrag.t + ev.clientY - pdrag.y0) + 'px';
            clampPanel();
        });
        /* only the release of the pointer that drags the panel ends it (also a capture lost: #270 LAYOUT-05) */
        var endP = function (ev: PointerEvent) { if (pdrag && ev.pointerId === pdrag.id) pdrag = null; };
        head.addEventListener('pointerup', endP);
        head.addEventListener('pointercancel', endP);
        head.addEventListener('lostpointercapture', endP);
        panel.appendChild(head);

        var body = mk('div', 'lm-he-body');
        var r1 = mk('div', 'lm-he-row');
        r1.appendChild(mk('span', null, t('layout') + ':'));
        layoutSel = mk('select', 'lm-he-layout');
        layoutSel.addEventListener('change', function () { loadLayout(heUiNeed(layoutSel).value); });
        r1.appendChild(layoutSel);
        delBtn = btn(t('del'), t('del'), function () {
            if (!heUiNeed(layoutSel).value) return;
            if (Date.now() - delArm > 4000 || delFor !== heUiNeed(layoutSel).value) { delArm = Date.now(); delFor = heUiNeed(layoutSel).value; heUiNeed(delBtn).textContent = t('delSure'); return; }
            if (!HE.deleteLayout(heUiNeed(layoutSel).value)) { toast('warning', t('saveFail')); return; }
            loadLayout('');
        }, 'warn lm-he-del');
        r1.appendChild(delBtn);
        body.appendChild(r1);

        var r2 = mk('div', 'lm-he-row');
        nameIn = mk('input', 'lm-he-name');
        nameIn.type = 'text';
        nameIn.maxLength = core.NAME_MAX;
        nameIn.placeholder = t('namePh');
        r2.appendChild(nameIn);
        r2.appendChild(btn(t('save'), t('save'), saveDraft, 'go lm-he-save'));
        body.appendChild(r2);

        var r3 = mk('div', 'lm-he-row');
        var lab = mk('label');
        snapCb = mk('input');
        snapCb.type = 'checkbox';
        snapCb.checked = prefs().snap;
        /* a refused save is told, as the layout saves are (#264 DCE-11b: Snap and Grid were not stored, silently) */
        snapCb.addEventListener('change', function () {
            if (!HE.setPrefs({ snap: heUiNeed(snapCb).checked })) {
                heUiNeed(snapCb).checked = prefs().snap;
                toast('warning', t('saveFail'));
            }
        });
        lab.appendChild(snapCb);
        lab.appendChild(D.createTextNode(t('snap')));
        r3.appendChild(lab);
        r3.appendChild(mk('span', null, t('grid') + ':'));
        gridSel = mk('select', 'lm-he-gridsel');
        core.GRIDS.forEach(function (g) { var o = mk('option', null, g ? g + ' px' : t('off')); o.value = String(g); heUiNeed(gridSel).appendChild(o); });
        gridSel.value = String(prefs().grid);
        gridSel.addEventListener('change', function () {
            if (!HE.setPrefs({ grid: Number(heUiNeed(gridSel).value) })) {
                heUiNeed(gridSel).value = String(prefs().grid);
                toast('warning', t('saveFail'));
            }
            showGrid();
        });
        r3.appendChild(gridSel);
        body.appendChild(r3);

        listEl = mk('div', 'lm-he-list');
        body.appendChild(listEl);
        var r5 = mk('div', 'lm-he-row');
        r5.style.marginTop = '6px';
        r5.appendChild(btn(t('resetAll'), t('resetAll'), function () { draft = {}; update(); }, 'warn lm-he-resetall'));
        body.appendChild(r5);
        body.appendChild(mk('div', 'lm-he-note', t('note')));
        panel.appendChild(body);
        /* the panel takes its own clicks and scrolling (the overlay blocks the game) */
        panel.addEventListener('pointerdown', function (ev) { ev.stopPropagation(); });
        return panel;
    }
    function clampPanel() {
        if (!panel || panel.style.transform !== 'none') return;
        var v = view();
        var l = Math.min(Math.max(0, panel.offsetLeft), Math.max(0, v.w - panel.offsetWidth));
        var tp = Math.min(Math.max(0, panel.offsetTop), Math.max(0, v.h - panel.offsetHeight));
        panel.style.left = l + 'px';
        panel.style.top = tp + 'px';
    }
    function showGrid() {
        var g = prefs().grid;
        heUiNeed(root).classList.toggle('lm-he-grid', g > 0);
        heUiNeed(root).style.backgroundSize = g > 0 ? g + 'px ' + g + 'px' : '';
    }

    /* ═══ Open / close ═══ */

    /** @param {Event} e */
    function stopGame(e: Event) { e.stopPropagation(); }
    /* el is in a page layer drawn over the editor: a higher z-index, or the same one added later */
    /* the editor is open: root exists */
    /** @param {Element | null} el */
    function inFront(el: Element | null) {
        if (!el || el.nodeType !== 1 || heUiNeed(root).contains(el)) return false;
        var top = el;
        while (top.parentElement && top.parentElement !== D.body) top = top.parentElement;
        if (top.parentElement !== D.body) return false;
        var zt = parseInt(W.getComputedStyle(top).zIndex, 10) || 0, ze = parseInt(W.getComputedStyle(/** @type {HeRoot} */ ((root) as HeRoot)).zIndex, 10) || 0;
        return zt > ze || (zt === ze && !!(heUiNeed(root).compareDocumentPosition(top) & 4));
    }
    /* the Hotkeys window's "Close window" key (#233): the shared window controller on the close route while the
     * editor is open (LM.ui.windowControl, modal-chrome.js, #266 FX-UI-19); its own front rule (not a key typed in a
     * window over it). A held key (auto-repeat) is not a second press, and the warning confirms only the draft it
     * was shown for: an edit after it, or a reopened editor, warns again (#146 LM-MED-HUD-ESC) */
    var escCtl: LmWindowControlApi | null = null;
    function escKey(): LmWindowControlApi | null {
        var u = W.LM && W.LM.ui;
        if (!escCtl && u && typeof u.windowControl === 'function') escCtl = u.windowControl({
            root: function () { return root; },
            shown: isOpen,
            accept: function (e: KeyboardEvent) { return !inFront(/** @type {Element | null} */ ((e.target) as Element | null)); },
            stack: false,
            close: function () {
                if (dirty() && (Date.now() - escAt > 3000 || escSig !== sig())) { escAt = Date.now(); escSig = sig(); toast('info', t('unsaved')); return; }
                close(false);
            }
        });
        return escCtl;
    }
    /** @param {KeyboardEvent} e */
    function onKey(e: KeyboardEvent) {
        if (!isOpen()) return;
        var tag = e.target && /** @type {Element} */ ((e.target) as Element).tagName, typing = (tag === 'INPUT' && /** @type {HTMLInputElement} */ ((e.target) as HTMLInputElement).type === 'text') || tag === 'SELECT' || tag === 'TEXTAREA';
        /* key releases go through: a key held when the editor opened is released in the game too */
        if (e.type !== 'keydown') return;
        /* keys typed in another window over the editor (a dialog with a text box)
         * are that window's: Enter there closed the editor, Esc and the arrows never reached it.
         * Only a window in front of the editor: with the focus left on a page element under it (a
         * clicked minimap icon) the arrows did nothing and Esc opened the menu over the editor. */
        if (inFront(/** @type {Element | null} */ ((e.target) as Element | null))) return;
        e.stopPropagation();
        /* the close key is the close route's (escKey below) */
        if ((e as KeyboardEvent & { _lmEscTaken?: boolean })._lmEscTaken) return;
        var tgt = e.target as HTMLElement | null;
        if (typing || (tgt && tgt.isContentEditable === true)) return;
        /* #276 A6-IN-02: Enter on a focused control (Cancel, Reset, a checkbox, a link) is that control's: it saved the
         * layout and closed the editor instead */
        if (e.key === 'Enter' && tgt && root && root.contains(tgt) && typeof tgt.closest === 'function' && tgt.closest('button, a[href], input, select, summary, [role="button"]')) return;
        if (e.key === 'Enter') { e.preventDefault(); done(); return; }
        var step = e.shiftKey ? 10 : 1;
        var mv = ({ ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] })[e.key];
        if (mv && selected) { e.preventDefault(); nudge(selected, mv[0], mv[1]); return; }
        if ((e.key === '+' || e.key === '=' || e.key === '-') && selected) { e.preventDefault(); scaleBy(selected, e.key === '-' ? 1 / 1.05 : 1.05); }
    }
    /* a language change while the editor is open: the panel, the box names and the hint again
     * (the draft, the layout name being typed and the panel place stay) */
    function relabel() {
        if (!isOpen()) return;
        /* a panel drag ends with its head (the new head never gets its pointerup) */
        pdrag = null;
        /* open: the panel and its elements exist (buildPanel makes them again) */
        var old = /** @type {HTMLDivElement} */ ((panel) as HTMLDivElement), name = heUiNeed(nameIn).value, place = old.style.cssText, wasMin = old.classList.contains('min');
        heUiNeed(root).replaceChild(buildPanel(), old);
        heUiNeed(panel).style.cssText = place;
        if (wasMin) heUiNeed(panel).classList.add('min');
        heUiNeed(nameIn).value = name;
        core.COMPONENTS.forEach(function (c) {
            var f = frames[c.id];
            if (!f) return;
            var l = f.querySelector('.lm-he-l'), rs: HTMLElement | null = f.querySelector('.lm-he-rs');
            if (l) l.textContent = HE.compLabel(c);
            if (rs) rs.title = t('bigger') + ' / ' + t('smaller');
        });
        fillLayouts();
        renderList();
        try { if (hint && W.toastr) W.toastr.clear(hint); } catch (e) { }
        hint = toast('info', t('hint'), HINT_OPTS);
    }
    if (W.LMi18n && typeof W.LMi18n.onChange === 'function') W.LMi18n.onChange(relabel);
    /* a box drag ends here: its start (drag.m) was measured in the old viewport (the touch editor's #79) */
    /* #270 LAYOUT-05: the panel drag too (its start is in the old viewport) */
    function onResize() { if (isOpen()) { endDrag(); pdrag = null; HE.refreshNow(); placeFrames(); renderList(); clampPanel(); dockPanel(); } }

    function open() {
        if (isOpen()) return;
        injectStyle();
        menuWasOpen = menuOpen();
        if (menuWasOpen && W.application && typeof W.application.hideMenu === 'function') { try { W.application.hideMenu(); } catch (e) { } }
        root = mk('div');
        root.id = 'lm-he';
        /* the windows under the editor leave Esc to it (winstack.js escFor): a window opened before
         * it closed on that Esc, unseen under the editor, or both closed */
        root._lmEscTop = true;
        guideX = mk('div', 'lm-he-gd');
        guideX.style.cssText = 'top:0;bottom:0;width:1px;display:none';
        guideY = mk('div', 'lm-he-gd');
        guideY.style.cssText = 'left:0;right:0;height:1px;display:none';
        root.appendChild(guideX);
        root.appendChild(guideY);
        root.appendChild(buildPanel());
        frames = {};
        /* #276 A6-IN-08: the old wheel events too (mousewheel, Firefox's DOMMouseScroll): the game's zoom listens to them */
        ['mousedown', 'mouseup', 'mousemove', 'click', 'dblclick', 'contextmenu', 'wheel', 'mousewheel', 'DOMMouseScroll', 'pointerdown', 'pointerup', 'pointermove', 'touchstart', 'touchmove', 'touchend'].forEach(function (n) {
            /* n is a string (any event): pointermove / pointerup give pointer events */
            heUiNeed(root).addEventListener(n, n === 'pointermove' ? function (e) { moveDrag(/** @type {PointerEvent} */ ((e) as PointerEvent)); stopGame(e); } : n === 'pointerup' ? function (e) { endDrag(/** @type {PointerEvent} */ ((e) as PointerEvent)); stopGame(e); } : stopGame, n.indexOf('touch') === 0 || n === 'wheel' || n === 'mousewheel' || n === 'DOMMouseScroll' ? { passive: true } : false);
        });
        root.addEventListener('pointercancel', function (e) { endDrag(e); });
        /* #270 LAYOUT-05: a box whose frame lost the pointer's capture (the browser took it) ends its drag */
        root.addEventListener('lostpointercapture', function (e) { endDrag(e); });
        /* a tap on empty space deselects */
        root.addEventListener('pointerdown', function (e) { if (e.target === root) select(''); });
        D.body.appendChild(root);
        W.addEventListener('keydown', onKey, true);
        var ek = escKey();
        if (ek) ek.listen();
        W.addEventListener('resize', onResize);
        W.addEventListener('orientationchange', onResize);
        showGrid();
        /* a hint that stays until the editor closes; it also gives the popups box something to frame */
        hint = toast('info', t('hint'), HINT_OPTS);
        selected = '';
        userMoved = false;
        escAt = 0; escSig = '';
        loadLayout(HE.active());
        dockPanel();
        /* the popups box appears with the hint a moment later; #270 LAYOUT-04: this opening's timer only (close clears it,
         * so it never runs in an editor opened again within 400 ms) */
        if (hintT) clearTimeout(hintT);
        hintT = setTimeout(function () { hintT = 0; if (isOpen() && !drag) { placeFrames(); renderList(); dockPanel(); } }, 400);
    }
    /** @param {boolean} kept @returns {boolean | void} */
    function close(kept: boolean): boolean | void {
        if (!isOpen()) return;
        /* pdrag too: closed (Esc, Enter) mid-drag of the panel, it followed the mouse after reopening */
        drag = null; pdrag = null;
        if (hintT) { clearTimeout(hintT); hintT = 0; }
        W.removeEventListener('keydown', onKey, true);
        if (escCtl) escCtl.closed();
        W.removeEventListener('resize', onResize);
        W.removeEventListener('orientationchange', onResize);
        unwatchFrames();
        /* open: root is in the page */
        if (heUiNeed(root).parentNode) /** @type {Node} */ ((heUiNeed(root).parentNode) as Node).removeChild(/** @type {HeRoot} */ ((root) as HeRoot));
        root = null; panel = null; frames = {}; listEl = null;
        /* Cancel: the layout that was active stays (the draft is dropped) */
        HE.setPreview(null);
        try { if (hint && W.toastr) W.toastr.clear(hint); } catch (e) { }
        hint = null;
        if (menuWasOpen && W.application && typeof W.application.showMenu === 'function') { try { W.application.showMenu(); } catch (e) { } }
        menuWasOpen = false;
        return kept;
    }

    W.LMHudEditorUI = /** @type {HeUi} */ (({
        open: open,
        close: close,
        isOpen: isOpen,
        /* for the smoke probe */
        _draft: function () { return clone(draft); },
        _select: select,
        _measure: function (id) { var c = byId(id); return c ? measure(c) : null; }
    }) as HeUi);
})();
