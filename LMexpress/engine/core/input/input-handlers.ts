// @ts-check
/* input-handlers.js — Menu fit, HUD responsive layout, keyboard/mouse input bindings, and Node reader.
 * Extracted from LMexpress/engine/ogario.v4.js (L90083-L90718).
 */
(function () {
    var LM = window.legendmod;
    var application = window.application;
    var drawRender = window.drawRender;
    /** @type {LmHotkeysSetup} */
    var hotkeysSetup: LmHotkeysSetup = window.hotkeysSetup;

    /* Legacy vanilla window handlers must not run a second action. Free Spectate now
     * belongs to hk-freeSpectate in the document hotkey dispatcher, like every other
     * action. Keep this public entry point and the vanilla handler suppression. */
    function spectateBlind() {
        window.onkeydown = function (_event) { };
        window.onkeyup = function (_event) { };
    }

    /* ═══════════════════════════════════════════════════════════════════════════
     * §10  SETTINGS UI
     *      Settings panel builders for desktop and mobile.
     * ═══════════════════════════════════════════════════════════════════════════ */
    /* Main menu layout (#helloContainer). This is the only code that sizes and places the menu
     * (LMmobile calls it too), unless the active HUD layout moves it (hudeditor.js 'mainMenu', desktop
     * only): the layout's !important rules then place and scale it, and this still sizes its scroll list. The scale is the player's hudScale, made smaller only when the
     * menu would not fit the window. The open tab's scroll list (.submenu-panel) gets the
     * height that is left after the real header, tab bar and footer, so the whole menu stays
     * inside the window and every setting is reached by scrolling. Before, the scale was
     * fitted to the unscaled menu and then multiplied by hudScale, and the top was a fixed
     * 250-520 px minus 30% of the height: tall menus (long translations, logged in, bigger
     * text) lost their top bar and footer. The fitted scale is never saved: hudScale keeps
     * the player's value. */
    /** @type {LmMenuFitState | null} */
    var _lmMenuFitState: LmMenuFitState | null = null;
    /** @param {LmMenuFitInput} o @returns {LmMenuFitPlan} */
    function _lmMenuFitPlan(o: LmMenuFitInput): LmMenuFitPlan {
        /* #219 phones: the menu is drawn at its size for the default interface scale (desired: the
         * default hudScale on this screen, fitted) times the player's interface scale (rel, _lmUiScale),
         * so a pinch or the slider changes it in the same proportion as the HUD and the windows. It
         * was min(hudScale, fit): on a short landscape screen the fit (about 0.5) was below every
         * hudScale, so the menu did not change at all until the pinch went below the fit, then only
         * the menu shrank. A larger scale still never goes past the fit (it is planned again). */
        if (o.rel !== undefined && isFinite(o.rel) && o.rel > 0 && o.rel !== 1) {
            var base = _lmMenuFitPlan(Object.assign({}, o, { rel: undefined }));
            return _lmMenuFitPlan(Object.assign({}, o, { desired: base.scale * o.rel, rel: undefined }));
        }
        var m = o.margin, aw = Math.max(1, o.vw - 2 * m), ah = Math.max(1, o.vh - 2 * m);
        var s = isFinite(o.desired) && o.desired > 0 ? o.desired : 1;
        /* the width always fits (no sideways overflow) */
        s = Math.min(s, aw / Math.max(1, o.menuW));
        var others = Math.max(0, o.othersH || 0), region = -1, h;
        if (o.hasRegion) {
            var content = Math.max(0, Math.min(o.regionContent, o.designMax));
            /* the list keeps a few rows; below that the menu is scaled down instead, to 0.2 at
             * least; in a window too small even for that the list gives up rows first, and only
             * then the scale goes lower, so the header, tab bar and footer always fit */
            var need = Math.min(content, o.minRegion);
            s = Math.min(s, Math.max(0.2, Math.min(ah / Math.max(1, o.fixedH + need), ah / Math.max(1, others))));
            s = Math.min(s, ah / Math.max(1, o.fixedH), ah / Math.max(1, others));
            region = Math.max(0, Math.min(o.designMax, Math.floor(ah / s - o.fixedH + 1e-6)));
            h = Math.max(o.fixedH + Math.min(content, region), others);
        } else {
            h = Math.max(o.fixedH, others);
            s = Math.min(s, ah / Math.max(1, h));
        }
        s = Math.floor(s * 10000) / 10000;
        /* centred, never above the top margin (the top bar stays visible) */
        var top = m + Math.max(0, (ah - s * h) / 2);
        return { scale: s, region: region, top: Math.round(top), height: h, left: Math.round(o.vw / 2) };
    }
    /* #233 DLM-R03 phones: on a short landscape screen (740x360) the touch controls (LMmobile's Split /
     * Feed column, the button row, the multibox button) were drawn over the menu's skins and World
     * Spectate; they take no taps there, but they covered them. The menu is fitted beside them instead:
     * planned again for a box cut at a control's edge (left, right or bottom), the plan with the largest
     * scale whose drawn box meets no control, placed as near the middle as that box allows. A HUD box
     * (soft: the Team list, the leaderboard, the minimap) is not covered more than before; a HUD box alone
     * never moves the menu. No change when no control lies on the menu, or when
     * the only way out would draw it below 3/4 of its fitted scale (the menu stays; the controls take no
     * taps over it). The controls never move or hide for the menu. Runs with the fit (a resize, a
     * rotation, a tab), never per frame: at most 33^3 small plans. */
    /** @param {LmMenuFitInput} o @param {LmMenuFitPlan} p the plan for the whole window @param {LmMenuFitRect[]} rects the controls' and HUD's drawn boxes @returns {LmMenuFitPlan | null} the plan (its left: the menu's new centre), null: keep p */
    function _lmMenuFitAvoid(o: LmMenuFitInput, p: LmMenuFitPlan, rects: LmMenuFitRect[]): LmMenuFitPlan | null {
        var G = 4, mid = o.vw / 2;
        var hit = function (q: LmMenuFitPlan, x: number, r: LmMenuFitRect) {
            var half = o.menuW * q.scale / 2;
            return r.left < x + half + G && r.right > x - half - G && r.top < q.top + q.scale * q.height + G && r.bottom > q.top - G;
        };
        /* the part of a HUD box the menu covers (screen px^2) */
        var area = function (q: LmMenuFitPlan, x: number, r: LmMenuFitRect) {
            var half = o.menuW * q.scale / 2;
            return Math.max(0, Math.min(r.right, x + half) - Math.max(r.left, x - half)) * Math.max(0, Math.min(r.bottom, q.top + q.scale * q.height) - Math.max(r.top, q.top));
        };
        var hard = rects.filter(function (r) { return !r.soft; }).slice(0, 24);
        if (!hard.some(function (r) { return hit(p, p.left, r); })) return null;
        var soft = rects.filter(function (r) { return !!r.soft; }).slice(0, 8);
        var was = soft.map(function (r) { return area(p, p.left, r); });
        var rs = hard.concat(soft);
        var xs0 = [0], xs1 = [o.vw], ys1 = [o.vh], min = 2 * o.margin + 40;
        /* one cut per distinct edge (a row's buttons share their top) */
        var add = function (list: number[], v: number) { v = Math.round(v); if (list.indexOf(v) < 0) list.push(v); };
        rs.forEach(function (r) { add(xs0, r.right + G); add(xs1, r.left - G); add(ys1, r.top - G); });
        var best: LmMenuFitPlan | null = null;
        for (var a = 0; a < xs0.length; a++) for (var c = 0; c < xs1.length; c++) {
            var x0 = Math.max(0, xs0[a]!), x1 = Math.min(o.vw, xs1[c]!);
            if (x1 - x0 < min) continue;
            for (var d = 0; d < ys1.length; d++) {
                var y1 = Math.min(o.vh, ys1[d]!);
                if (y1 < min) continue;
                var q = _lmMenuFitPlan(Object.assign({}, o, { vw: x1 - x0, vh: y1 }));
                if (best && q.scale < best.scale) continue;
                var half = o.menuW * q.scale / 2, lo = x0 + o.margin + half, hi = x1 - o.margin - half;
                if (lo > hi) continue;
                var x = Math.round(Math.min(hi, Math.max(lo, mid))), qx = q;
                if (hard.some(function (r) { return hit(qx, x, r); }) || soft.some(function (r, i) { return area(qx, x, r) > was[i]! + 1; })) continue;
                if (!best || q.scale > best.scale || Math.abs(x - mid) < Math.abs(best.left - mid)) best = { scale: q.scale, region: q.region, top: q.top, height: q.height, left: x };
            }
        }
        return best && best.scale >= 0.75 * p.scale ? best : null;
    }
    /* The HUD scale slider's top for this screen height: 0.9 up to 800 px, 1 up to 992, 1.1 up to
     * 1080, else 1.5 */
    /** @param {number} [screenH] @returns {number} */
    function _lmHudScaleLimit(screenH?: number): number {
        var h = screenH === undefined ? window.screen.height : screenH;
        return h <= 800 ? 0.9 : h <= 992 ? 1 : h <= 1080 ? 1.1 : 1.5;
    }
    /* The HUD scale shown on this screen: the player's hudScale, at most the screen's limit. Never
     * saved (like the fitted menu scale): a value chosen on a bigger screen stays for that screen. */
    /** @param {unknown} [value] a hudScale (number or stored text; undefined: the setting) @param {number} [screenH] @returns {number} */
    function _lmHudScaleNow(value?: unknown, screenH?: number): number {
        var v = parseFloat(String(value === undefined ? defaultSettings.hudScale : value));
        if (!isFinite(v) || v <= 0) v = 1;
        return Math.min(v, _lmHudScaleLimit(screenH));
    }
    window.lmHudScale = function () { return _lmHudScaleNow(); };
    /* #219 The interface scale: the HUD scale shown on this screen relative to the one the default
     * hudScale (LM_THEME_DEFAULTS) shows on it, so 1 at the default on every screen (a phone shows
     * the default 1.1 at its 0.9 slider top). One user-selected value (hudScale, the Theme slider
     * and the phone pinch) drives the menu, the HUD and, on phones, the HUD boxes the phone
     * stylesheet sizes and the windows (--lm-ui-scale / --lm-win-scale, setHudScale). Never saved,
     * as the shown scale. */
    /** @param {unknown} [value] a hudScale (undefined: the setting) @param {number} [screenH] @returns {number} */
    function _lmUiScale(value?: unknown, screenH?: number): number {
        var def = typeof LM_THEME_DEFAULTS !== 'undefined' ? LM_THEME_DEFAULTS.hudScale : 1.1;
        var r = _lmHudScaleNow(value, screenH) / _lmHudScaleNow(def, screenH);
        return isFinite(r) && r > 0 ? Math.round(r * 1000) / 1000 : 1;
    }
    window.lmUiScale = function () { return _lmUiScale(); };
    function _lmMenuFitQueue() {
        var st = _lmMenuFitState || (_lmMenuFitState = {});
        if (st.raf || typeof requestAnimationFrame !== 'function') return;
        st.raf = requestAnimationFrame(function () { st.raf = 0; ogarhusettings(); });
    }
    /** @param {Element | null} el @returns {boolean} */
    function _lmMenuFitVisible(el: Element | null): boolean { return !!(el && el.getClientRects().length); }
    /** @param {Element} el @returns {boolean} */
    function _lmMenuFitRail(el: Element): boolean { return /(^|\s)ps-scrollbar-/.test(String(el.className)); }
    /* The open list's rows. Late module rows, a language or text scale change or an opened
     * section change what a height-capped list holds, but not its height nor the menu's size,
     * so the menu's observer does not see them and the scrollbar kept its old thumb and range.
     * Its rows (not the scrollbar rails) are watched too, with the same refit in the next frame. */
    /** @param {LmMenuFitState} st @param {HTMLElement | null} region the open list (null: none) */
    function _lmMenuFitWatch(st: LmMenuFitState, region: HTMLElement | null) {
        if (st.watched === region || typeof ResizeObserver !== 'function') return;
        if (!st.rowRo) {
            st.rowRo = new ResizeObserver(_lmMenuFitQueue);
            /* casts: rowRo is made just above, before this observer; nodeType 1 is an Element */
            if (typeof MutationObserver === 'function') st.rowMo = new MutationObserver(function (recs) {
                for (var i = 0; i < recs.length; i++) {
                    var a = recs[i].addedNodes, r = recs[i].removedNodes, j;
                    for (j = 0; j < a.length; j++) if (a[j].nodeType === 1 && !_lmMenuFitRail(/** @type {Element} */ ((a[j]) as Element))) /** @type {ResizeObserver} */ ((st.rowRo) as ResizeObserver).observe(/** @type {Element} */ ((a[j]) as Element));
                    for (j = 0; j < r.length; j++) if (r[j].nodeType === 1) /** @type {ResizeObserver} */ ((st.rowRo) as ResizeObserver).unobserve(/** @type {Element} */ ((r[j]) as Element));
                }
                _lmMenuFitQueue();
            });
        }
        st.rowRo.disconnect();
        if (st.rowMo) st.rowMo.disconnect();
        st.watched = region;
        if (!region) return;
        for (var c = region.firstElementChild; c; c = c.nextElementSibling) if (!_lmMenuFitRail(c)) st.rowRo.observe(c);
        if (st.rowMo) st.rowMo.observe(region, { childList: true });
    }
    /* #320: the drawn box of the visible leaderboard (#leaderboard-hud and its name column #leaderboard-data), as one
     * rect the menu is fitted beside; a change of either's size refits (observed once, from the first fit). */
    /** @param {LmMenuFitState} st @returns {LmMenuFitRect | null} */
    function _lmMenuFitLeaderboard(st: LmMenuFitState): LmMenuFitRect | null {
        var hud = document.getElementById('leaderboard-hud'), data = document.getElementById('leaderboard-data');
        if (st.ro && hud && data && st.lb !== hud) {
            st.lb = hud;
            st.ro.observe(hud);
            st.ro.observe(data);
        }
        var box: LmMenuFitRect | null = null;
        [hud, data].forEach(function (el) {
            if (!el || !_lmMenuFitVisible(el)) return;
            var r = el.getBoundingClientRect();
            if (!(r.width >= 1 && r.height >= 1)) return;
            box = box ? { left: Math.min(box.left, r.left), top: Math.min(box.top, r.top), right: Math.max(box.right, r.right), bottom: Math.max(box.bottom, r.bottom) } :
                { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        });
        return box;
    }
    /** @param {HTMLElement} hc @returns {{ width: number, mid: number, hcW: number }} */
    function _lmMobileMenuBounds(hc: HTMLElement): { width: number, mid: number, hcW: number } {
        var hcW = hc.offsetWidth || 920;
        var hcRect = hc.getBoundingClientRect();
        var sc = hcRect.width > 1 ? hcRect.width / hcW : 1;
        var minX = Infinity, maxX = -Infinity;
        var addEl = /** @param {Element} el */ function (el: Element) {
            if (!_lmMenuFitVisible(el)) return;
            var r = el.getBoundingClientRect();
            if (!(r.width >= 1 && r.height >= 1)) return;
            var lx = (r.left - hcRect.left) / sc;
            var rx = (r.right - hcRect.left) / sc;
            if (!isFinite(lx) || !isFinite(rx) || rx <= lx) return;
            if (lx < minX) minX = lx;
            if (rx > maxX) maxX = rx;
        };
        for (var k = hc.firstElementChild; k; k = k.nextElementSibling) {
            if (!_lmMenuFitVisible(k)) continue;
            var pos = getComputedStyle(k).position;
            if (pos === 'absolute' || pos === 'fixed') continue;
            if (k.classList.contains('side-container')) {
                for (var ch = k.firstElementChild; ch; ch = ch.nextElementSibling) {
                    if (!_lmMenuFitVisible(ch)) continue;
                    var cpos = getComputedStyle(ch).position;
                    if (cpos === 'absolute' || cpos === 'fixed') continue;
                    addEl(ch);
                }
            } else {
                addEl(k);
                for (var cc = k.firstElementChild; cc; cc = cc.nextElementSibling) {
                    if (!_lmMenuFitVisible(cc)) continue;
                    var ccpos = getComputedStyle(cc).position;
                    if (ccpos === 'absolute' || ccpos === 'fixed') continue;
                    addEl(cc);
                }
            }
        }
        if (!isFinite(minX) || maxX <= minX) return { width: hcW, mid: hcW / 2, hcW: hcW };
        return { width: Math.max(350, Math.ceil(maxX - minX)), mid: (minX + maxX) / 2, hcW: hcW };
    }
    function ogarhusettings() {
        var st = _lmMenuFitState || (_lmMenuFitState = {});
        var hc = /** @type {LmStyleByName | null} */ ((document.getElementById('helloContainer')) as LmStyleByName | null);
        var vw = window.innerWidth, vh = window.innerHeight;
        ogario.innerW = vw;
        ogario.innerH = vh;
        if (!hc) return;
        if (!st.ro && typeof ResizeObserver === 'function') {
            /* a tab, translation, font, text scale or late module row that changes the menu size
             * refits it once in the next frame (only events, nothing per frame) */
            st.ro = new ResizeObserver(_lmMenuFitQueue);
            st.ro.observe(hc);
            if (window.visualViewport) window.visualViewport.addEventListener('resize', _lmMenuFitQueue);
            window.addEventListener('orientationchange', _lmMenuFitQueue);
        }
        if (!_lmMenuFitVisible(hc)) return;
        /* phone keyboard open for a field in the menu: the smaller window is not refitted */
        var ae = document.activeElement;
        if (ae && hc.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && vw === st.vw && vh < /** @type {number} */ ((st.vh) as number) /* set with vw */ &&
            window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return;
        st.vw = vw;
        st.vh = vh;
        /* the open tab's scroll list */
        /* the casts to HTMLElement below: elements of the page's HTML menu */
        /** @type {HTMLElement | null} */
        var region: HTMLElement | null = null, panels = hc.querySelectorAll('.menu-panel');
        for (var i = 0; i < panels.length && !region; i++) {
            if (!_lmMenuFitVisible(panels[i])) continue;
            for (var c = panels[i].firstElementChild; c; c = c.nextElementSibling) {
                if (c.classList.contains('submenu-panel') && _lmMenuFitVisible(c)) { region = /** @type {HTMLElement} */ ((c) as HTMLElement); break; }
            }
        }
        _lmMenuFitWatch(st, region);
        var col = region;
        while (col && col.parentNode !== hc) col = /** @type {HTMLElement | null} */ ((col.parentNode) as HTMLElement | null);
        var colB = 0, othersB = 0;
        for (var k = /** @type {HTMLElement | null} */ ((hc.firstElementChild) as HTMLElement | null); k; k = /** @type {HTMLElement | null} */ ((k.nextElementSibling) as HTMLElement | null)) {
            if (!_lmMenuFitVisible(k)) continue;
            var pos = getComputedStyle(k).position;
            if (pos === 'absolute' || pos === 'fixed') continue;
            var b = k.offsetTop + k.offsetHeight;
            if (k === col) colB = b; else othersB = Math.max(othersB, b);
        }
        var tail = Math.max(0, hc.offsetHeight - Math.max(colB, othersB));
        var mb = window.LM_IS_MOBILE ? _lmMobileMenuBounds(hc) : null;
        /* the scale shown on this screen (hudScale at most the screen's slider top, as the HUD) */
        /** @type {Partial<LmMenuFitInput>} filled in below */
        var o: Partial<LmMenuFitInput> = { vw: vw, vh: vh, margin: 8, minRegion: 160, menuW: mb ? mb.width : (hc.offsetWidth || 920),
            desired: _lmHudScaleNow(), hasRegion: !!(region && col), othersH: othersB ? othersB + tail : 0 };
        if (o.hasRegion) {
            /* the stylesheet height is the largest the list gets (the menu's usual look);
             * casts: hasRegion only with a region */
            var prev = /** @type {HTMLElement} */ ((region) as HTMLElement).style.maxHeight;
            /** @type {HTMLElement} */ ((region) as HTMLElement).style.maxHeight = '';
            var dm = parseFloat(getComputedStyle(/** @type {HTMLElement} */ ((region) as HTMLElement)).maxHeight);
            /** @type {HTMLElement} */ ((region) as HTMLElement).style.maxHeight = prev;
            o.designMax = isFinite(dm) && dm > 0 ? dm : /** @type {HTMLElement} */ ((region) as HTMLElement).scrollHeight;
            o.regionContent = /** @type {HTMLElement} */ ((region) as HTMLElement).scrollHeight;
            o.fixedH = colB + tail - /** @type {HTMLElement} */ ((region) as HTMLElement).offsetHeight;
        } else o.fixedH = Math.max(colB, othersB) + tail;
        /* #219 phones: the default's fitted size times the interface scale (_lmMenuFitPlan) */
        if (mb) { o.desired = _lmHudScaleNow(typeof LM_THEME_DEFAULTS !== 'undefined' ? LM_THEME_DEFAULTS.hudScale : 1.1); o.rel = _lmUiScale(); }
        var p = _lmMenuFitPlan(/** @type {LmMenuFitInput} */ ((o) as LmMenuFitInput)); /* cast: fixedH set on both branches, designMax / regionContent with hasRegion */
        /* #233 DLM-R03 phones: beside the touch controls (their drawn boxes, from LMmobile) when they lie on it */
        var host = mb ? window._lmMobileHost : undefined;
        var avoid: LmMenuFitRect[] = host && typeof host.menuAvoid === 'function' ? host.menuAvoid() : [];
        /* #320: on the desktop the menu is also fitted beside the leaderboard (its rows and its left name column), so a
         * window too narrow for both shows each whole; the plan stays when that would draw the menu below 3/4 of its scale */
        if (!mb) {
            var lbBox = _lmMenuFitLeaderboard(st);
            if (lbBox) avoid = avoid.concat(lbBox);
        }
        var pa = avoid.length ? _lmMenuFitAvoid(/** @type {LmMenuFitInput} */ ((o) as LmMenuFitInput), p, avoid) : null;
        if (pa) p = pa;
        st.input = o;
        if (region) {
            var mh = p.region + 'px', resized = region.style.maxHeight !== mh;
            if (resized) region.style.maxHeight = mh;
            /* the plugin's thumb and range follow the list's content too (a list that scrolls
             * natively while the plugin is missing needs nothing) */
            var psFn = typeof $ === 'function' && $.fn ? $.fn['perfectScrollbar'] : null, sh = region.scrollHeight;
            if (resized || (typeof psFn === 'function' && !psFn._lmStandIn && (region !== st.psRegion || sh !== st.psSH))) {
                try { $(region).perfectScrollbar('update'); } catch (e) { }
                st.psRegion = region;
                st.psSH = region.scrollHeight;
            }
        }
        var par = hc.offsetParent, pr = par && par !== document.body ? par.getBoundingClientRect() : { left: 0, top: 0 };
        var leftTarget = mb ? p.left - p.scale * (mb.mid - mb.hcW / 2) : p.left;
        /** @type {Record<string, string>} */
        var css: Record<string, string> = { top: (p.top - pr.top) + 'px', left: (Math.round(leftTarget) - pr.left) + 'px', transformOrigin: 'center top',
            transform: 'translate(-50%, 0) scale(' + p.scale + ')' };
        for (var n in css) if (hc.style[n] !== css[n]) hc.style[n] = css[n];
        st.plan = p;
    }
    /* for LMmobile and tests: fit now, or once in the next frame */
    window.lmMenuFit = function () { ogarhusettings(); return _lmMenuFitState && _lmMenuFitState.plan; };
    window.lmMenuFit.queue = _lmMenuFitQueue;
    window.lmMenuFit.plan = _lmMenuFitPlan;
    window.lmMenuFit.state = function () { return _lmMenuFitState; };

    function ogarhusettingsImportExportMobile() {
        if (!isMobile) return;
        var helloContainer = $("#exp-imp");
        if (!helloContainer.length) return;
        var innerW = Math.max(200, window.innerWidth || document.documentElement.clientWidth || 360);
        var targetW = Math.min(700, Math.max(200, innerW - 16));
        var transform = "translate(-50%, 0)";
        helloContainer.css({
            width: targetW + "px",
            top: "8px",
            bottom: "8px",
            left: "50%",
            right: "auto",
            transform: transform,
            "-ms-transform": transform,
            "-webkit-transform": transform
        });
    }

    /* window.resetonkeydown: a public name of OGARio's, where it removed agar.io's own key handler
     * (window.addKeyListeners, a no-op below). It does nothing (#266 FX-INPUT-07: protocol mode is
     * always on, its branch never ran); kept for scripts that call it. */
    function resetonkeydown() { }
    /* keyCode -> hotkey name resolved at keydown. The name is rebuilt from the
     * modifier state at each event, so keyup may produce a different name
     * (modifier released first); release what was really pressed. */
    /** @type {Record<number, string>} */
    var _lmHeldByCode: Record<number, string> = {};
    /* #266 FX-INPUT-01: one record per physical press of a key (by its hotkey name) or a mouse button, made when the
     * press is taken and taken out by the one release that ends it (keyup, mouseup, focus lost, Cmd let go): its release
     * runs once. cmd: the command its press ran ('' none); absent on a key: the key's binding at its release. focus /
     * epoch: the player you control and the feed life at the press. A deferred release (the capture listeners below)
     * releases only the record it saw: one released meanwhile is gone, a newer press is another record (#134 LM-B30).
     * keyBlind stays the public view of the held keys. */
    interface LmInputPress { cmd?: string; focus: number; epoch: number; mouseUp?: MouseEvent; keyUps?: Record<string, KeyboardEvent>; }
    var _lmKeyPress: Record<string, LmInputPress> = {};
    var _lmMousePress: Record<number, LmInputPress> = {};
    /* #272 HK-272-R01: the press of an add-on's button (the lm-command event below), by the command it runs */
    var _lmAddonPress: Record<string, LmInputPress> = {};
    function _lmPressNew(): LmInputPress { return { focus: _lmFocusNow(), epoch: window._lmFeedInputEpoch || 0 }; }
    /* The holds a change of the player you control ends (application._lmFocusInputEnd): a key, mouse or
     * pad button still down from before the change starts nothing on the player switched to, so it does
     * not keep such a hold on for it either (_lmInputHeld). Zoom and chat history are the view's, not a
     * player's: they stay held. */
    /** @type {Record<string, boolean>} */
    var _lmFocusHolds: Record<string, boolean> = { 'hk-macroFeed': true, 'hk-bots-macrofeed': true, 'hk-dance': true, 'hk-limitposition': true, 'hk-scanTrick': true };
    /** @returns {number} the change counter of the player you control (lmMbPlayers.focusSeq) */
    function _lmFocusNow(): number { var r = window.lmMbPlayers; return r ? +r.focusSeq || 0 : 0; }
    /* One focus policy for all physical inputs; -1 denotes a view-level hold. */
    function _lmInputHoldFocus(command: string): number {
        return Object.prototype.hasOwnProperty.call(_lmFocusHolds, command) ? _lmFocusNow() : -1;
    }
    window._lmInputHoldFocus = _lmInputHoldFocus;
    /* Ordinary feed alone is life-scoped: Dance and view commands keep their existing semantics. */
    function _lmFeedPressValid(command: string, epoch: number | undefined): boolean {
        return command !== 'hk-macroFeed' || (epoch || 0) === (window._lmFeedInputEpoch || 0);
    }
    /* the game takes the press of a key (keyCode -> name, the press record, keyBlind). cmd starts as '' (none):
     * #276 A6-IN-01 a key pressed unbound releases nothing when a command is bound to it while it is held */
    function _lmKeyTake(name: string, code: number, physical?: string): LmInputPress {
        var press = _lmPressNew();
        press.cmd = '';
        _lmPhysByCode[code] = {};
        if (physical) _lmPhysByCode[code]![physical] = ++_lmPhysSeq;
        _lmHeldByCode[code] = name;
        _lmKeyPress[name] = press;
        keyBlind[name] = true;
        return press;
    }
    /* #276 A6-IN-07: the physical keys (event.code: ControlLeft / ControlRight) down under one keyCode the game took.
     * Both Ctrl keys are keyCode 17 and the binding CTRL: the release of the second one ended the hold of the first
     * while it was still down. The hold ends at the keyup of the last of them. */
    var _lmPhysByCode: Record<number, Record<string, number>> = {};
    /* One token per physical press, including a re-press of the other modifier while the shared
     * logical hold stays alive. A delayed keyup owns the physical press it observed, not its name. */
    var _lmPhysSeq = 0;
    /* the keyup of such a key while another one stays down (its deferred replay below must not end the hold) */
    var _lmPartialUp: KeyboardEvent | null = null;
    /* #276 A6-IN-16: the keyCode of the bare Shift / Ctrl / Alt whose keyup binds it on a hotkey field */
    var _lmModPendingCode = 0;
    /* Ends the press of a key name and returns the command to release: the one its keydown ran, also when the key
     * was unbound or bound to another command while held (a hold such as Scan Trick or macro feed stayed on until
     * the window lost focus) */
    function _lmKeyRelease(name: string): string | undefined {
        var press = _lmKeyPress[name];
        delete _lmKeyPress[name];
        keyBlind[name] = false;
        return press && Object.prototype.hasOwnProperty.call(press, 'cmd') ? press.cmd : hotkeys[name];
    }
    /* #266 FX-INPUT-02: the one release of a hold command. Its keyUp runs on the last release: not while another key,
     * mouse button or pad button (pressed at the focus that counts for it, _lmInputHoldFocus) still holds it, so a
     * command no longer asks _lmHotkeyHeld itself (Dance, Scan Trick, Limit position, zoom, chat history, bots' feed
     * had a copy each; the radial menu had none). Keys, mouse buttons, the gamepad and the radial menu's tap release
     * through it; each input ends its own hold first. Returns whether the command has a keyUp. */
    function _lmCommandUp(command: string | undefined): boolean {
        var c = command ? hotkeysCommand[command] : undefined;
        if (!command || !c || typeof c.keyUp !== 'function') return false;
        if (!_lmInputHeld(command)) (c.keyUp as () => void)();
        return true;
    }
    window._lmCommandUp = _lmCommandUp;
    /* Releases the keys the game took (keyBlind): the keyUp of the command each one's keydown ran.
     * Used when focus is lost (_lmReleaseHeldInputs, every key) and when Cmd (Meta) is let go
     * (keep: the bare modifiers stay held). */
    /** @param {(name: string) => boolean} [keep] true: that key stays held */
    function _lmReleaseHeldKeys(keep?: (name: string) => boolean) {
        for (var heldKey in keyBlind) {
            if (!keyBlind[heldKey] || (keep && keep(heldKey))) continue;
            var heldCommand = _lmKeyRelease(heldKey);
            try { _lmCommandUp(heldCommand); } catch (e) { }
        }
        /* the keyUps already ran above: a later keyup of that key (e.g. typing in chat)
         * must not run them again */
        for (var code in _lmHeldByCode) {
            if (!keep || !keep(_lmHeldByCode[code])) { delete _lmHeldByCode[code]; delete _lmPhysByCode[code]; }
        }
    }
    /* Browser shortcuts that take the focus or the screen away from the game: a bare Alt (menu bar),
     * F1 help, F3 / Ctrl+F / Ctrl+G find bar, F6 / Ctrl+L address bar, F7 caret browsing, F10 menu,
     * Ctrl+Z/D/H/S/B/O/U/M/./slash (undo, bookmark, history, save, bookmarks bar, open, source...).
     * While playing (menu hidden, focus on no text field) the keydown handler cancels them, bound or not.
     * F5, F11, F12 stay the browser's; Ctrl+W/T/N cannot be cancelled; ESC keeps its own meaning. */
    /** @type {Record<string, boolean>} */
    var _lmBrowserKeys: Record<string, boolean> = {};
    ['ALT', 'F1', 'F3', 'F6', 'F7', 'F10'].concat('Z D F G H S B L . O U M /'.split(' ').map(function (k) { return 'CTRL+' + k; }))
        .forEach(function (k) { _lmBrowserKeys[k] = true; });
    /** A focused chat join link owns Tab/Enter/Space (#146 B15-R1). Only it: the HUD icons, top 5 and chat
     * menu links keep the focus after a click (none blurs it), so a wider test (any link, button or
     * tabindex) stopped split, chat and the Multibox switch until focus moved.
     * @param {EventTarget | null} el */
    function _isInteractiveUi(el: EventTarget | null): boolean {
        if (typeof window.lmChatJoinTarget === 'function' && window.lmChatJoinTarget(el)) return true;
        /* #197 review R06: a keyboard control of the menu while it is shown (#overlays: a button, a link, a
         * tabindex element such as the Hotkeys headings' help) owns Tab / Shift+Tab (the focus moves), Enter and
         * Space (it acts): they run no gameplay command there. The other keys stay hotkeys; with the menu hidden
         * (a control still focused after Play) every key plays. #197: "shown" is the menu's effective visibility
         * (app-menu-visibility.js, application._lmMenuVisibleNow: #overlays and the menu inside it), so a menu
         * MC's hideMenu hid inside a still laid out #overlays counts as hidden */
        var e = el as HTMLElement | null;
        if (!e || typeof e.matches !== 'function' || typeof e.closest !== 'function') return false;
        if (!e.matches('button, a[href], summary, [role="button"], [tabindex]:not([tabindex="-1"])')) return false;
        var ov = e.closest('#overlays') as HTMLElement | null;
        /* #218: Mod Info (#legendhelper, a modal over the page that stands in for the menu while it is open) owns
         * its controls' Tab / Enter / Space too: Tab moved no focus there and ran the multibox swap, which hid the menu */
        if (!ov) {
            var mi = e.closest('#legendhelper') as HTMLElement | null;
            if (mi) return mi.getClientRects().length > 0;
            /* A control of another shown window owns them too, as the menu's: a modal dialog (a Bootstrap .modal such as the
             * Daily Challenges window, which focuses its tab when it opens, or aria-modal) while it is shown, a window of the
             * menu's pages (.lm-modal-container, .lm-modal-overlay, Export / Import #exp-imp: Practice, the server browser...)
             * while the menu is shown. Tab there moved no focus and ran the multibox swap, which with no unit started one and
             * Play. With the menu hidden a window's control (still focused after a click) lets every key play, as a HUD icon does. */
            var win = e.closest('.modal, [aria-modal="true"], .lm-modal-container, .lm-modal-overlay, #exp-imp') as HTMLElement | null;
            if (!win || !e.getClientRects().length) return false;
            if (e.closest('.modal, [aria-modal="true"]')) return true;
            return _lmMenuShownNow(null);
        }
        return _lmMenuShownNow(ov);
    }
    /* the menu's effective visibility (app-menu-visibility.js), before the core is there #overlays laid out
     * (ov: #overlays when the caller has it) */
    function _lmMenuShownNow(ov: HTMLElement | null): boolean {
        if (application && typeof application._lmMenuVisibleNow === 'function') return application._lmMenuVisibleNow();
        var el = ov || document.getElementById('overlays');
        return !!el && el.style.display !== 'none' && el.getClientRects().length > 0;
    }
    /* #248 review HK248-R01: a category tab of the shown menu (a .submenu-tabs row with role tablist: Settings, Hotkeys)
     * owns the tablist keys as well: Left / Right / Home / End move between the categories (app-ui-bindings.js setUI),
     * Up / Down stay the browser's there. None of them runs a gameplay command from it (the arrows are team commands by
     * default). Unmodified keys only; the caller asks this only for a control of the shown menu (_isInteractiveUi). */
    function _lmTabNavKey(event: KeyboardEvent): boolean {
        var c = event.keyCode;
        if (c < 35 || c > 40 || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return false;
        var e = event.target as HTMLElement | null;
        return !!e && typeof e.matches === 'function' && e.matches('.submenu-tabs[role="tablist"] a[role="tab"]');
    }
    document.onkeydown = function (event) {
        /* An intercepted keyup already ended that physical press. Retire the captured releases
         * of this logical hold before accepting another non-repeat press, including a rebind.
         * The deferred callback must never release the replacement press. */
        if (!event.repeat) {
            var oldName = _lmHeldByCode[event.keyCode], oldPress = oldName ? _lmKeyPress[oldName] : undefined;
            var pendingUps = oldPress && oldPress.keyUps;
            if (pendingUps && typeof document.onkeyup === 'function') {
                for (var physical in pendingUps) {
                    if (_lmKeyPress[oldName] !== oldPress) break;
                    var pendingUp = pendingUps[physical];
                    if (pendingUp) document.onkeyup(pendingUp);
                }
            }
        }
        var pressedKey = hotkeysSetup.getPressedKey(event);
        /* Typing in any text field (input, textarea such as #import-settings, select, contenteditable) must not trigger hotkeys.
         * A focused <select> uses letters and arrows to pick options (UP/DOWN are command keys). */
        /* cast: the focused element, its input fields read (undefined on other elements, on the
         * document and on {}) */
        var _hkTarget = /** @type {HTMLInputElement} */ ((event.target || {}) as HTMLInputElement);
        var _isTypingTarget = _hkTarget.tagName === 'INPUT' || _hkTarget.tagName === 'TEXTAREA' || _hkTarget.tagName === 'SELECT' || _hkTarget.isContentEditable === true;
        var _isUiControl = !_isTypingTarget && _isInteractiveUi(event.target);
        var _isUiKey = _isUiControl && (event.keyCode === 9 || event.keyCode === 13 || event.keyCode === 32 ||
            pressedKey === 'TAB' || pressedKey === 'ENTER' || pressedKey === 'SPACE' || _lmTabNavKey(event));
        if (pressedKey === 'TAB' || event.keyCode === 9) {
            if (!_isTypingTarget && !_isUiControl) {
                event.preventDefault();
            }
        }
        /* cancelled on every keydown of the key (its auto-repeat too); the handler goes on, so a
         * bound key still runs its command. The menu check runs only for these keys: the menu's effective
         * visibility (#253 ROOT-A12-01, the one predicate _lmMenuShownNow; MC's hide of the menu inside a laid out
         * #overlays is hidden, the game plays and its browser keys are cancelled) */
        if (!_isTypingTarget && !_isUiKey && Object.prototype.hasOwnProperty.call(_lmBrowserKeys, pressedKey) && !_lmMenuShownNow(null)) event.preventDefault();
        /* Escape on "Close window" (its default) reaches the handler from a text area, a select or an editable element
         * too (opening the menu), as before; on another command it is a key like the others (owner 2026-12-15: no
         * reserved keys, every key runs only the command it is bound to in the Hotkeys window) */
        var _isEscOutsideInput = pressedKey === 'ESC' && hotkeys['ESC'] === 'hk-closeWindow' && _hkTarget.tagName !== 'INPUT';
        /* ESC in the chat input did nothing: cancel the message and close the box */
        if (pressedKey === 'ESC' && _hkTarget.id === 'message') {
            event.preventDefault();
            _hkTarget.value = '';
            _hkTarget.blur();
            $('#message-box').hide();
            return;
        }
        /* a hotkey field takes keys, never text: auto-repeat of a held key typed into it
         * ("E" became "Eeee") and the old key then stayed bound */
        if (_hkTarget.className === hotkeysSetup.inputClassName) event.preventDefault();
        /* #276 A6-IN-16: a bare modifier is bound when it is released alone: another key pressed meanwhile (Alt while
         * Ctrl is down, which reads CTRL too) ends the capture, its keyup binds nothing */
        if (hotkeysSetup._lmShiftPending && !event.repeat && event.keyCode !== _lmModPendingCode) hotkeysSetup._lmShiftPending = '';
        /* #276 A6-IN-07: the other physical key of a held name (right Ctrl while left Ctrl holds CTRL) joins its hold */
        if (!event.repeat && event.code && keyBlind[pressedKey] && _lmHeldByCode[event.keyCode] === pressedKey && _lmPhysByCode[event.keyCode]) _lmPhysByCode[event.keyCode]![event.code] = ++_lmPhysSeq;
        /* auto-repeat of a key the game took: the modifier let go first turns ALT+Q into Q, which
         * ran Q's command and replaced the held ALT+Q, so ALT+Q stayed held and its next press was
         * ignored. A repeat belongs to the press that started it, released at its keyup. */
        var _lmHeldName = event.repeat ? _lmHeldByCode[event.keyCode] : '';
        if (_lmHeldName) {
            if ((!_isTypingTarget && !_isUiKey && hotkeys[_lmHeldName]) || _hkTarget.className === hotkeysSetup.inputClassName) event.preventDefault();
            return;
        }
        /* #272: the auto-repeat of a press released early (the menu shown, a replay, a server change, _lmReleaseHeldInputs)
         * starts nothing: the key runs its command again only when pressed again */
        if (event.repeat && !_isTypingTarget && _hkTarget.className !== hotkeysSetup.inputClassName && '' !== pressedKey && hotkeys[pressedKey]) {
            if (!_isUiKey) event.preventDefault();
            return;
        }
        /* the chat input sends its message on Enter always (also with the chat key unbound, or
         * when the box was opened by clicking a nick), and on the chat key (spec-messageKey)
         * only when that key types no character: chat on T sent half a message on every "t"
         * and Enter did nothing. Both run the chat command, never what Enter is bound to. */
        var _lmChatSend = _hkTarget.tagName === 'INPUT' && _hkTarget.id === 'message' && !event.isComposing && (event.keyCode === 13 ||
            (pressedKey === hotkeys['spec-messageKey'] && !(event.key && event.key.length === 1 && !event.ctrlKey && !event.altKey)));
        if (((!_isTypingTarget && !_isUiKey) || _isEscOutsideInput || _hkTarget.className === hotkeysSetup.inputClassName || _lmChatSend) && '' !== pressedKey && !keyBlind[pressedKey]) {

            var press = _lmKeyTake(pressedKey, event.keyCode, event.code);
            /* casts: a key event of the page always has its target element */
            if (/** @type {HTMLElement} */ ((event.target) as HTMLElement).className === hotkeysSetup.inputClassName) {
                event.preventDefault();
                /* a key pressed on a hotkey field runs no command: its keyup released the command
                 * it was just bound to (binding C to Clear chat emptied the chat on release) */
                press.cmd = '';
                /* a bare Shift, Ctrl or Alt is bound when it is released alone: Shift + left click
                 * binds the left button, and the first half of Alt + J / Ctrl + U no longer takes
                 * ALT / CTRL from the command that has it */
                if (pressedKey === 'SHIFT' || pressedKey === 'CTRL' || pressedKey === 'ALT') { hotkeysSetup._lmShiftPending = /** @type {HTMLElement} */ ((event.target) as HTMLElement).id; hotkeysSetup._lmModPending = pressedKey; _lmModPendingCode = event.keyCode; return; }
                hotkeysSetup._lmShiftPending = '';
                hotkeysSetup.setHotkey(8 === event.keyCode ? 'DEL' : pressedKey, /** @type {HTMLElement} */ ((event.target) as HTMLElement).id); /* Backspace clears, like DEL */
                return;
            }
            if (_lmChatSend || hotkeys[pressedKey]) {
                event.preventDefault();
                var i = _lmChatSend ? 'hk-chatMessage' : hotkeys[pressedKey];
                press.cmd = i;
                /* a command's own key press (keyPress: Close window, the close route had it first) else its keyDown */
                var _lmCmdNow = '' !== i ? hotkeysCommand[i] : undefined;
                if (_lmCmdNow) (_lmCmdNow.keyPress || _lmCmdNow.keyDown).call(_lmCmdNow);
            }
        } else if (!_isTypingTarget && !_isUiKey && '' !== pressedKey && keyBlind[pressedKey] && hotkeys[pressedKey]) {
            /* auto-repeat of a held hotkey: the first keydown cancelled the browser
             * shortcut (CTRL+D bookmark, CTRL+L address bar, ...), the repeats did not */
            event.preventDefault();
        }
    }
    document.onkeyup = function (event) {
        if (event === _lmPartialUp) return;
        /* #276 A6-IN-07: one of two physical keys of a held name let go (right Ctrl, left Ctrl still down): the hold stays */
        var _lmPhys = event.code ? _lmPhysByCode[event.keyCode] : undefined;
        if (_lmPhys && !_lmPhys[event.code] && Object.keys(_lmPhys).length) return;
        /* Both ordinary delivery and deferred retirement consume the captured release. */
        var upName = _lmHeldByCode[event.keyCode], upPress = upName ? _lmKeyPress[upName] : undefined;
        if (upPress && upPress.keyUps) delete upPress.keyUps[event.code || ''];
        if (_lmPhys) {
            delete _lmPhys[event.code];
            if (Object.keys(_lmPhys).length) { _lmPartialUp = event; return; }
        }
        if ((event.keyCode === 16 || event.keyCode === 17 || event.keyCode === 18) && hotkeysSetup._lmShiftPending && event.keyCode === _lmModPendingCode) {
            var _lmShiftId = hotkeysSetup._lmShiftPending;
            hotkeysSetup._lmShiftPending = '';
            if (event.target && /** @type {HTMLElement} */ ((event.target) as HTMLElement).className === hotkeysSetup.inputClassName && /** @type {HTMLElement} */ ((event.target) as HTMLElement).id === _lmShiftId) hotkeysSetup.setHotkey(hotkeysSetup._lmModPending || 'SHIFT', _lmShiftId);
        }
        var pressedKey = hotkeysSetup.getPressedKey(event);
        var heldKey = _lmHeldByCode[event.keyCode];
        delete _lmHeldByCode[event.keyCode];
        delete _lmPhysByCode[event.keyCode];
        if (heldKey && heldKey !== pressedKey) {
            /* released before keyUp runs: keyUp may check which keys are still held */
            var heldCommand = _lmKeyRelease(heldKey);
            _lmCommandUp(heldCommand);
        }
        /* a key whose press was not taken under the name another key still holds (Alt let go while
         * Ctrl is down reads CTRL, the second '-' or '+' key reads the same name as the first) ends
         * nothing of that key: it ended Ctrl's hold (macro feed on Ctrl) while Ctrl was still down.
         * That key is released by its own keyup (or the focus loss). */
        var _lmNameHeldElsewhere = false;
        if (heldKey !== pressedKey) {
            for (var _lmOtherCode in _lmHeldByCode) {
                if (_lmHeldByCode[_lmOtherCode] === pressedKey) { _lmNameHeldElsewhere = true; break; }
            }
        }
        if ('' !== pressedKey && !_lmNameHeldElsewhere) {
            /* only keys whose keydown was taken (keyBlind set): typing in an input
             * must not run keyUp actions either */
            var key = keyBlind[pressedKey] ? _lmKeyRelease(pressedKey) : '';
            if (key) {
                _lmCommandUp(key);
            }
        }
        /* Cmd (Meta) let go: macOS sends no keyup for a key let go while Cmd was down, so a key
         * the game took before (macro feed on E) stayed held until pressed again. Release every
         * held key except the bare modifiers (getPressedKey takes no key while Cmd is down). */
        if (event.key === 'Meta' || event.keyCode === 91 || event.keyCode === 92 || event.keyCode === 224) {
            _lmReleaseHeldKeys(function (name) { return /^(SHIFT|CTRL|ALT|META|MENU)$/.test(name); });
        }
    }
    /* A window that keeps keyup events from reaching the document (dialogs with text boxes,
     * editor windows) left a key the game had taken held: Ctrl stayed
     * down for the hotkeys, and a hold command (macro feed) kept running until that key was
     * pressed and released again. Such a keyup is released here after the event is done (the browser gives a
     * listener no later point in the same dispatch): only the press it saw, when nothing released it meanwhile. */
    window.addEventListener('keyup', function (event) {
        var name = _lmHeldByCode[event.keyCode], press = name ? _lmKeyPress[name] : undefined;
        if (!name || !press) return;
        var physical = event.code, known = _lmPhysByCode[event.keyCode], physicalPress = physical ? known?.[physical] : undefined;
        /* An untracked physical key owns no release of a known press. Keep the legacy
         * keyCode fallback when the browser supplied no physical code. */
        if (physical && known && Object.keys(known).length && physicalPress === undefined) return;
        var pending = press.keyUps || (press.keyUps = Object.create(null) as Record<string, KeyboardEvent>);
        pending[physical || ''] = event;
        setTimeout(function () {
            if (_lmKeyPress[name] === press && pending[physical || ''] === event &&
                (!physical || _lmPhysByCode[event.keyCode]?.[physical] === physicalPress) &&
                typeof document.onkeyup === 'function') document.onkeyup(event);
        }, 0);
    }, true);
    /*
     * A key held while the window loses focus never gets its keyup, so its
     * keyUp action (e.g. stopping macro feed) never ran and keyBlind stayed set.
     * Hiding the tab (Ctrl+Tab, Alt+Tab, a phone app switch) releases them too.
     */
    function _lmReleaseHeldInputs() {
        /* the radial menu closes without running anything: released below, its key ran the
         * command pointed at as if the player had let go there */
        if (window.LMSmallTools && typeof window.LMSmallTools['radialClose'] === 'function') {
            try { window.LMSmallTools['radialClose'](); } catch (e) { }
        }
        _lmReleaseHeldKeys();
        /* a bare Shift / Ctrl / Alt pressed on a hotkey field is bound on its keyup: the keyup after Alt+Tab
         * back to the page bound ALT to the field the focus had left (#265 MED-HOTKEY-CAPTURE-LIFETIME) */
        hotkeysSetup._lmShiftPending = '';
        /* Mouse buttons held while focus leaves never get mouseup either: replay it. */
        Object.keys(_lmMousePress).forEach(function (which) {
            /* casts: _lmInitInputHandlers set onmouseup before it added this listener; the stand-in
             * event has only which (onmouseup checks preventDefault, its target reads undefined) */
            try { /** @type {(ev: MouseEvent) => void} */ ((window.onmouseup) as (ev: MouseEvent) => void)(/** @type {MouseEvent} */ (({ which: Number(which) }) as MouseEvent)); } catch (e) { }
        });
        _lmMousePress = {};
        /* an add-on button's hold ends with the keys and mouse buttons; its late up event releases nothing again */
        Object.keys(_lmAddonPress).forEach(function (cmd) { delete _lmAddonPress[cmd]; try { _lmCommandUp(cmd); } catch (e) { } });
    }
    window.spectateBlind = spectateBlind;
    window._lmMenuFitPlan = _lmMenuFitPlan;
    window._lmHudScaleLimit = _lmHudScaleLimit;
    window._lmHudScaleNow = _lmHudScaleNow;
    window._lmUiScale = _lmUiScale;
    window._lmMenuFitQueue = _lmMenuFitQueue;
    window.ogarhusettings = ogarhusettings;
    window.ogarhusettingsImportExportMobile = ogarhusettingsImportExportMobile;
    window.resetonkeydown = resetonkeydown;

    /* the command a held mouse button's mousedown runs (its press record, _lmMousePress, keeps it for the mouseup) */
    /** @param {number} which @param {string} command */
    function _lmMouseCmdDown(which: number, command: string) {
        if (!hotkeysCommand[command] || !hotkeysCommand[command].keyDown) return;
        (_lmMousePress[which] || (_lmMousePress[which] = _lmPressNew())).cmd = command;
        hotkeysCommand[command].keyDown();
    }
    /* true while a key, mouse button or gamepad button holds this hotkey command: the input
     * that pressed a hold command owns its release (radial menu presses check it) */
    /* Original press-time command identity for keyboard holds (#134 LM-B31), ignoring live rebinds/bind fields.
     * focus >= 0: only a key pressed at that focus (_lmFocusNow) */
    function _lmHeldKeyboardCommand(command: string, focus: number): boolean {
        for (var k in _lmKeyPress) {
            if (!keyBlind[k]) continue;
            var press = _lmKeyPress[k];
            var cmd = Object.prototype.hasOwnProperty.call(press, 'cmd') ? press.cmd : hotkeys[k];
            if (cmd === command && _lmFeedPressValid(command, press.epoch) && (focus < 0 || press.focus === focus)) return true;
        }
        return false;
    }
    /* A key, mouse button or pad button holds this command. One of _lmFocusHolds counts only when
     * pressed since the last change of the player you control: held from before the change (E kept
     * down across Tab), a release of the input pressed for the new player (the mouse button bound to
     * macro feed, a pad button) kept that player's feed or Dance going until the old key was let go. */
    /** @param {string} command @returns {boolean} */
    function _lmInputHeld(command: string): boolean {
        var f = _lmInputHoldFocus(command);
        if (_lmHeldKeyboardCommand(command, f)) return true;
        for (var w in _lmMousePress) {
            var mp = _lmMousePress[w];
            if (mp && mp.cmd === command && _lmFeedPressValid(command, mp.epoch) && (f < 0 || mp.focus === f)) return true;
        }
        var ap = Object.prototype.hasOwnProperty.call(_lmAddonPress, command) ? _lmAddonPress[command] : undefined;
        if (ap && _lmFeedPressValid(command, ap.epoch) && (f < 0 || ap.focus === f)) return true;
        try { if (window.LMGamepad && typeof window.LMGamepad.isHeld === 'function' && window.LMGamepad.isHeld(command, f)) return true; } catch (e) { }
        return false;
    }
    window._lmHotkeyHeld = /** @param {string} command @returns {boolean} */ function (command: string): boolean {
        if (!command) return false;
        return _lmInputHeld(command);
    };
    /* true while a key, mouse button, gamepad button or the phone Feed button bound to macro feed is
     * still held (the gamepad and the phone button clear their own hold before they release: letting
     * E go stopped a feed the pad or the Feed button held) */
    window._lmMacroFeedHeld = function () {
        if (_lmInputHeld('hk-macroFeed')) return true;
        try { if (typeof window._lmMobileFeedHeld === 'function' && window._lmMobileFeedHeld()) return true; } catch (e) { }
        return false;
    };
    /* the browser's emulated (compatibility) left button event after a tap, with the touch controls on: the one test
     * (LMmobile.js lmIsEmulatedMouse) */
    function _lmTouchCompatMouse(event: MouseEvent): boolean {
        return 1 === event.which && !!(window.LM_TOUCH_CONTROLS || window.LM_IS_MOBILE) && typeof window.lmIsEmulatedMouse === 'function' && window.lmIsEmulatedMouse(event);
    }
    /* the command a mouse button runs ('' when none): its key in the Hotkeys window */
    /** @param {number} which @returns {string} */
    function _lmMouseCmd(which: number): string {
        var k = hotkeysSetup.mouseKey(which), c = k && hotkeys[k];
        return c && hotkeysCommand[c] && typeof hotkeysCommand[c].keyDown === 'function' ? c : '';
    }
    /** @param {Partial<HTMLElement> | null | undefined} t an event target @returns {boolean} */
    function _lmIsHkField(t: Partial<HTMLElement> | null | undefined): boolean {
        return !!(t && t.className === hotkeysSetup.inputClassName && t.id);
    }
    /* The browser goes back / forward on the side buttons (button 3 and 4, which 4 and 5): the game
     * page never leaves by them, bound to a command or not (a slip of the thumb ended the game). A
     * text field keeps its default, except a hotkey field, which takes them as a binding. */
    /** @param {MouseEvent} event @returns {boolean} true: no navigation */
    function _lmNoNav(event: MouseEvent): boolean {
        if (event.button !== 3 && event.button !== 4) return false;
        var t = /** @type {Partial<HTMLElement> | null} */ ((event.target || null) as Partial<HTMLElement> | null);
        if (_lmIsHkField(t)) return true;
        return !(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable === true));
    }

    /* The click that brings the focus back to the game page (after Alt+Tab, the devtools, the address
     * bar, the expanding.land page around the iframe) is no command: it split or fed when its button
     * was bound. Only the first mousedown after the window got the focus back is checked, and it is
     * taken for that click only when
     *  - the window still has no focus at the mousedown (application._lmWindowBlur, app-spectator-
     *    controls.js: a click into the page from its parent page or from a frame focuses the window on
     *    that mousedown, so the focus event comes after it), or
     *  - the focus came at most LM_FOCUS_CLICK_MS before the mousedown, by the event's own time (an
     *    inactive browser window activated by the click: the OS gives the focus just before the click).
     * A window that had the focus all along never loses a click. Limitation: the browser does not tell
     * an activating click from a click made within LM_FOCUS_CLICK_MS of a keyboard focus return
     * (Alt+Tab back): such a click is taken for the focus click. */
    var LM_FOCUS_CLICK_MS = 100;
    /* performance.now() of the last focus return whose first mousedown has not come yet; -1: none */
    var _lmFocusBackAt = -1;
    /* the focus click was taken while the window had no focus: its focus event arms nothing */
    var _lmFocusClickTaken = false;
    /** @param {MouseEvent} event @returns {boolean} true: the focus click (no command) */
    function _lmFocusClick(event: MouseEvent): boolean {
        if (application && application._lmWindowBlur) {
            if (_lmFocusClickTaken) return false;
            _lmFocusClickTaken = true;
            return true;
        }
        if (_lmFocusBackAt < 0) return false;
        var at = _lmFocusBackAt;
        _lmFocusBackAt = -1;
        var ts = typeof event.timeStamp === 'number' && event.timeStamp > 0 ? event.timeStamp : performance.now();
        return ts - at <= LM_FOCUS_CLICK_MS;
    }

    /** @type {'idle' | 'starting' | 'failed'} */
    var inputInit: 'idle' | 'starting' | 'failed' = 'idle';
    window._lmInitInputHandlers = function () {
        if (window._lmInputHandlersBound || inputInit === 'starting') return;
        if (inputInit === 'failed') throw new Error('[LM INPUT] Startup already failed; reload required');
        inputInit = 'starting';
        try {
        window.addEventListener('blur', _lmReleaseHeldInputs);
        /* the focus click (_lmFocusClick): window focus only (a field's focus and blur do not bubble) */
        window.addEventListener('blur', function () { _lmFocusBackAt = -1; _lmFocusClickTaken = false; });
        window.addEventListener('focus', function () {
            if (_lmFocusClickTaken) { _lmFocusClickTaken = false; return; }
            _lmFocusBackAt = performance.now();
        });
        document.addEventListener('visibilitychange', function () { if (document.hidden) _lmReleaseHeldInputs(); });
        /* #272: the menu shown (Esc, a death, the gamepad's Start), a replay started or ended and a server change end
         * the held keys and buttons as a focus loss does: no macro feed or hold goes on into the menu, the replay or the
         * new server (a key still down then starts nothing until it is pressed again) */
        if (window._lmHooks && typeof window._lmHooks.on === 'function') window._lmHooks.on('menuVisibility', function (d) { if (d && d.visible) _lmReleaseHeldInputs(); });
        if (window.LMEvents && typeof window.LMEvents.on === 'function') {
            window.LMEvents.on('replayStart', _lmReleaseHeldInputs);
            window.LMEvents.on('replayStop', _lmReleaseHeldInputs);
            window.LMEvents.on('serverChange', _lmReleaseHeldInputs);
        }
        /* #272: an add-on's button (the neo gamepad's touch buttons, a sandboxed userscript) runs a Hotkeys command by
         * its id, not by a key: the document event lm-command, detail 'hk-split:down' / 'hk-split:up' (a string crosses
         * the userscript sandbox). A command this version does not have does nothing. Its press is recorded as a key's
         * (_lmAddonPress: _lmInputHeld counts it, _lmReleaseHeldInputs ends it with the keys on a focus loss, the menu,
         * a replay or a server change); its release is the one release of a hold (_lmCommandUp: a key or button still
         * holding it keeps it). A second down while held and an up with no press do nothing */
        /* #272 HK-272-R02: Replay Studio blocks gameplay commands equally for mouse buttons and lm-command add-on presses. */
        function _lmReplayBlocks(cmd: string): boolean {
            var rs = window.LMReplayStudio;
            return !!(cmd && rs && typeof rs.blocksCommand === 'function' && rs.blocksCommand(cmd));
        }
        document.addEventListener('lm-command', function (ev) {
            var d = (ev as CustomEvent).detail, m = typeof d === 'string' ? /^(hk-[A-Za-z0-9_-]{1,40}):(down|up)$/.exec(d) : null;
            var id = m ? m[1]! : '', c = id && Object.prototype.hasOwnProperty.call(hotkeysCommand, id) ? hotkeysCommand[id] : undefined;
            if (!m || !c) return;
            var held = Object.prototype.hasOwnProperty.call(_lmAddonPress, id);
            if (m[2] === 'down') {
                if (held || typeof c.keyDown !== 'function' || _lmReplayBlocks(id)) return;
                var press = _lmPressNew();
                press.cmd = id;
                _lmAddonPress[id] = press;
                c.keyDown();
            } else if (held) {
                delete _lmAddonPress[id];
                _lmCommandUp(id);
            }
        });
        window.addEventListener('auxclick', function (event) {
            if (_lmNoNav(event)) event.preventDefault();
        });
        document.addEventListener('contextmenu', function (event) {
            if (_lmIsHkField(event.target)) event.preventDefault();
        }, true);
    window.onmousedown = function (event) {
        if (event.preventDefault && _lmNoNav(event)) event.preventDefault();
        /* #276 A6-IN-12: the browser's emulated mousedown after a tap (touch controls on) is no mouse press: it replaced
         * the record of a real mouse button held meanwhile (its hold then never ended) and set the sticky-cell button */
        var _lmTouchCompat = _lmTouchCompatMouse(event);
        if (!_lmTouchCompat) {
            /* A genuine up may be intercepted and still awaiting deferred cleanup. Finish that
             * press before replacing its record, including when the button was rebound meanwhile. */
            var previous = _lmMousePress[event.which];
            if (previous && previous.mouseUp) _lmMouseRelease(previous.mouseUp);
            _lmMousePress[event.which] = _lmPressNew();
        }
        /* the click that brought the focus back runs no command (checked first: it is the first mousedown) */
        var _lmFocusTake = _lmFocusClick(event);
        /* clicking into the chat input or a HUD button/select must not split or feed */
        var _lmMT = /** @type {HTMLElement} */ ((event.target || {}) as HTMLElement); /* cast: an element's fields; undefined on {} (closest and focus are checked / caught) */
        /* a mouse button on a hotkey field binds it (no key event produces it): right button,
         * wheel, 4 and 5 as they are, the left button with Shift (a plain click focuses the field) */
        if (_lmIsHkField(_lmMT) && (event.which !== 1 || event.shiftKey)) {
            var _lmMk = hotkeysSetup.mouseKey(event.which);
            if (_lmMk) {
                event.preventDefault && event.preventDefault();
                hotkeysSetup._lmShiftPending = '';
                try { _lmMT.focus(); } catch (eF) { }
                hotkeysSetup.setHotkey(_lmMk, _lmMT.id);
                return;
            }
        }
        if (_lmMT.tagName === 'INPUT' || _lmMT.tagName === 'TEXTAREA' || _lmMT.tagName === 'SELECT' || _lmMT.tagName === 'BUTTON' || _lmMT.isContentEditable === true) return;
        /* HUD icons are <a> links (fullscreen, targeting, rotate...): with a mouse button bound,
         * clicking them also split or fed; so did the icon or text inside a button (the camera
         * row's Stop, #265 CRIT-INPUT-CONTROL-DESCENDANT) */
        if (_lmMT.closest && _lmMT.closest('a, label, button, .switchery')) return;
        /* the chat box (its text, nicks, scrollbar rail), the chat input box, chat popups, and the
         * right-click tactical context menu: clicking there must not trigger MOUSE LEFT hotkeys */
        if (_lmMT.closest && _lmMT.closest('#chat-box, #message-box, #toast-container > .toast, .context-menu-default, .context-menu-blue')) return;
        /* while spectating a left click on a player cell follows it (from the follow camera or World
         * Spectate it switches to free spectate first) and a click on empty space stops; nothing
         * happens while playing (a phone tap goes the same way, LMmobile) */
        if (1 === event.which && window.legendmod) LM._lmSpecClickAt(_lmMT);
        /* #253 ROOT-A12-01: the menu's effective visibility, as for the keys (_lmMenuShownNow) */
        if (!_lmMenuShownNow(null)) {
            /* a mouse button runs the command its key is bound to in the Hotkeys window, like a
             * key: keyDown now, keyUp on mouseup (held commands such as macro feed) */
            var _lmCmd = _lmFocusTake ? '' : _lmMouseCmd(event.which);
            if (_lmCmd && _lmReplayBlocks(_lmCmd)) _lmCmd = '';
            /* the preventDefault of a button that runs a command on the game kept the focus in a
             * text field (the chat input): Space / W then typed into it until Esc or Enter. The
             * field lets the focus go, as a plain click on the game does. */
            var _lmBlurField = function () {
                var _lmAE = /** @type {HTMLElement | null} */ ((window.document && window.document.activeElement) as HTMLElement | null);
                if (_lmAE && (_lmAE.tagName === 'INPUT' || _lmAE.tagName === 'TEXTAREA' || _lmAE.tagName === 'SELECT')) {
                    try { _lmAE.blur(); } catch (eB) { }
                }
            };
            if (2 === event.which) {
                event.preventDefault();
                if (application && _lmCmd) { _lmBlurField(); _lmMouseCmdDown(2, _lmCmd); }
                if (defaultmapsettings.stickyCell) {
                    LM.selected = null
                }
            }
            /* sticky cells use the left and right button themselves */
            else if (defaultmapsettings.stickyCell && !_lmFocusTake && !_lmTouchCompat && (1 === event.which || 3 === event.which)) {
                if (1 === event.which) {
                    drawRender.LMB = true
                }
                else {
                    drawRender.RMB = true
                }
            }
            else if (_lmCmd) {
                /* touch controls (LMmobile.js: phones, a touch laptop with them on): the browser's emulated mousedown after a tap
                 * ran the MOUSE LEFT hotkey (split, feed...) wherever the finger tapped */
                if (1 === event.which && (window.LM_TOUCH_CONTROLS || window.LM_IS_MOBILE) && (typeof window.lmIsEmulatedMouse === 'function' ? window.lmIsEmulatedMouse(event) : event.isTrusted)) return;
                event.preventDefault();
                if (application) { _lmBlurField(); _lmMouseCmdDown(event.which, _lmCmd); }
            }
        }
    }
    /* Release the physical press after its event source has been classified. Deferred release must
     * not classify the same event again using a newer pointer type or touch timestamp. */
    function _lmMouseRelease(event: MouseEvent) {
        var _lmMousePressWas = _lmMousePress[event.which];
        delete _lmMousePress[event.which];
        var _lmMouseCmdWas = _lmMousePressWas && _lmMousePressWas.cmd;
        /* Chromium navigates back/forward on the mouseup of the side buttons */
        if (event.preventDefault && _lmNoNav(event)) event.preventDefault();
        /* Always release the sticky-cell button flags */
        if (event.which === 1) {
            drawRender.LMB = false;
        } else if (event.which === 3) {
            drawRender.RMB = false;
        }
        /* the command this button started on mousedown (also when its binding changed meanwhile) */
        _lmCommandUp(_lmMouseCmdWas);
    }
    window.onmouseup = function (event) {
        /* #276 A6-IN-12: the emulated mouseup of a tap ends no real mouse button's hold (nor the sticky-cell button) */
        if (_lmTouchCompatMouse(event)) { if (event.preventDefault && _lmNoNav(event)) event.preventDefault(); return; }
        _lmMouseRelease(event);
    };
    /* A button pressed on the game and released over a layer that keeps mouseup from the window
     * (the radial menu its own press opened, editor windows) was never
     * released: the radial menu stayed open without running its command, macro feed kept going.
     * Like the keyup above, such a mouseup is released here after the event is done: only the press it saw. */
    window.addEventListener('mouseup', function (event) {
        var btnWhich = event.which, press = _lmMousePress[btnWhich];
        if (!press || _lmTouchCompatMouse(event)) return;
        press.mouseUp = event;
        setTimeout(function () {
            if (_lmMousePress[btnWhich] === press) _lmMouseRelease(event);
        }, 0);
    }, true);
    window.onbeforeunload = function (_event) {
        if (window._lmSettingsReload) return;
        /* any player of ours alive (P1 or a multibox unit: lmMbLiving, the one rule), not only P1 */
        if (ogario.play || (typeof lmMbLiving === 'function' && lmMbLiving() > 0)) {
            return textLanguage['exit'];
        } else {
            return;
        }
    };
        window.ogario = window.legendmod;
        if ('/legendmod' === window.location.pathname) {
            changeUrl();
        }
        var _lmResizeRaf = 0, _lmLastResizeKey = '';
        var _lmScheduleViewportResize = function () {
            if (_lmResizeRaf) return;
            _lmResizeRaf = requestAnimationFrame(function () {
                _lmResizeRaf = 0;
                var key = window.innerWidth + 'x' + window.innerHeight + '@' + (window.devicePixelRatio || 1);
                if (key === _lmLastResizeKey) return;
                _lmLastResizeKey = key;
                drawRender.resizeCanvas();
                /* #270 MM-06: the big minimap's cap follows the window */
                if (window.Settings && typeof window.Settings._lmMiniBigRefit === 'function') window.Settings._lmMiniBigRefit();
                ogarhusettings();
                ogarhusettingsImportExportMobile();
            });
        };
        window.onresize = _lmScheduleViewportResize;
        window.addEventListener('orientationchange', _lmScheduleViewportResize);
        if (window.visualViewport) window.visualViewport.addEventListener('resize', _lmScheduleViewportResize);
        spectateBlind();
        window._lmInputHandlersBound = true;
        /* #272: the page's keys are the Hotkeys window's: add-on userscripts (LM Tiny, the IO Toolkit, sandboxed
         * from window) see it on the page and bind no key of their own beside it */
        try { document.documentElement.setAttribute('data-lm-hotkeys', '1'); } catch (eAttr) { }
        inputInit = 'idle';
        } catch (e) {
            inputInit = 'failed';
            throw e;
        }
    };

    window.changeHistory = /** @param {string} value */ function (value: string) {
        if (window.history && window.history.replaceState) {
            window.history.replaceState({}, window.document.title, value);
        };
    }
    window.changeUrl = function () {
        if (window.location.pathname === `/legendmod`) {
            changeHistory(`/${window.location.hash}`);
        };
    }

    /* Compatibility hook: agar.io's own code calls window.addKeyListeners(); this no-op keeps its key handler out. */
    window.addKeyListeners = function () { };

    window._lmCore_input_handlers = true;
})();
