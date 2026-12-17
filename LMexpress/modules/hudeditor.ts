// @ts-check
/* Legend Mod HUD layouts: moved, resized, locked or hidden HUD boxes, saved as named layouts
 * (localStorage lmHudLayouts, validated on read). This file is the small part that applies the
 * active layout; the editor itself (frames, snapping, the layouts panel) is in hudeditor-ui.js,
 * loaded the first time the editor opens (Theme > HUD > Edit HUD).
 *
 * With no active layout nothing is applied: no style element, no timer, every box where the game
 * puts it. A layout only lists the boxes the player changed; the others keep their normal place.
 * A box position is kept relative to its nearest screen edge (or the centre), so a layout made on
 * one screen still fits another, and it is clamped into the screen on load, resize and rotation
 * (the saved value is kept: back on the bigger screen the box goes back where it was).
 *
 * The positions are one stylesheet of !important rules: they win over the theme settings (HUD
 * scale, minimap size), the phone stylesheet and the
 * inline styles other code writes (the main menu's centring and fitted scale), and removing the stylesheet restores all of that unchanged.
 */
/* this: read only where there is no window (never: browsers and the tests' vm context have one) */
(/** @this {unknown} */ function (this: unknown) {
    'use strict';
    function heNeed<T>(v: T | null | undefined): T { /* the checked non-null cast: a missing value throws, as the cast did */
        if (v == null) throw new TypeError('hudeditor: a needed value is not set');
        return v;
    }
    var W = typeof window !== 'undefined' ? window : /** @type {Window & typeof globalThis} */ ((this) as Window & typeof globalThis);
    if (W._lmHudEditorLoaded) return;
    W._lmHudEditorLoaded = true;

    var KEY = 'lmHudLayouts';
    var MAX_LAYOUTS = 20;
    var NAME_MAX = 30;
    var S_MIN = 0.3, S_MAX = 3;
    var OFF_MAX = 10000;
    var GRIDS = [0, 8, 16, 32];
    var own = Object.prototype.hasOwnProperty;

    /* The HUD boxes the editor knows. sel: the element; extra: parts drawn outside its box that
     * must stay on screen too (the leaderboard mass column, the toolbars above the minimap). */
    /** @type {HeComp[]} */
    var COMPONENTS: HeComp[] = [
        { id: 'leaderboard', sel: '#leaderboard-hud', extra: '#leaderboard-hud > *' },
        { id: 'minimap', sel: '#minimap-hud', extra: '#minimap-hud > *' },
        /* phones hide the full stats line with an !important rule until the phone stats are tapped:
         * shownOnTap lets the editor still measure and place it there */
        { id: 'stats', sel: '#stats-hud', shownOnTap: true },
        { id: 'phoneStats', sel: '#lm-stats' },
        { id: 'team', sel: '#top5-hud' },
        { id: 'time', sel: '#time-hud' },
        { id: 'target', sel: '#target-hud' },
        { id: 'targetPanel', sel: '#target-panel-hud' },
        { id: 'chatBox', sel: '#chat-box' },
        { id: 'chatInput', sel: '#message-box' },
        { id: 'popups', sel: '#toast-container' },
        { id: 'bell', sel: '#lm-notif-bell' },
        /* the Multibox players roster (app-core.js _lmMbRosterBox): under the stats line unless a
         * layout or its own handle (api.place) puts it elsewhere */
        { id: 'mbRoster', sel: '#lm-mb-roster' },
        /* the main menu. The menu fit (input-handlers.js ogarhusettings) centres and scales it with inline
         * styles; a layout that moves it wins over those (its rules are !important) and the fit still sizes
         * the menu's scroll list. host: #overlays, hidden with the menu, is shown invisibly with it for the
         * editor's measurement. noHide: never hidden (a hide flag is dropped). desktop: phones place their
         * menu beside the touch controls (the fit's _lmMenuFitAvoid, LMmobile), so it is not offered there. */
        { id: 'mainMenu', sel: '#helloContainer', host: '#overlays', noHide: true, desktop: true }
    ];
    /** @type {Record<string, HeComp>} */
    var BY_ID: Record<string, HeComp> = {};
    COMPONENTS.forEach(function (c) { BY_ID[c.id] = c; });

    /* ═══ Pure parts (developers/tests/hudeditor.js) ═══ */

    /** @param {unknown} v untrusted (storage, scripts): a number or a number as text, else def @param {number} min @param {number} max @param {number} def @returns {number} */
    function num(v: unknown, min: number, max: number, def: number): number {
        var n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
        if (!isFinite(n)) return def;
        return Math.min(max, Math.max(min, n));
    }
    /** @param {unknown} s */
    function cleanName(s: unknown) {
        if (typeof s !== 'string') return '';
        return s.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
    }
    /* { h: 'l'|'r'|'c', x, v: 't'|'b'|'c', y, s, lock, hide }; without h/v the box keeps its normal
     * place (only locked / hidden). x, y: px from that edge, or of the box centre from the screen centre. */
    /** @param {unknown} e untrusted (storage, scripts): every field is checked below @returns {HeEntry | null} */
    function cleanEntry(e: unknown): HeEntry | null {
        if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
        /** @type {{ h?: HePlaced['h'], x?: number, v?: HePlaced['v'], y?: number, s?: number, lock?: boolean, hide?: boolean }} */
        var out: { h?: HePlaced['h'], x?: number, v?: HePlaced['v'], y?: number, s?: number, lock?: boolean, hide?: boolean } = {};
        /* a plain object: each field is read as unknown and checked */
        var f = e as Record<string, unknown>, h = f['h'], v = f['v'];
        if ((h === 'l' || h === 'r' || h === 'c') && (v === 't' || v === 'b' || v === 'c')) {
            var x = num(f['x'], -OFF_MAX, OFF_MAX, NaN), y = num(f['y'], -OFF_MAX, OFF_MAX, NaN);
            if (isFinite(x) && isFinite(y)) {
                out.h = h; out.x = Math.round(x);
                out.v = v; out.y = Math.round(y);
                out.s = Math.round(num(f['s'], S_MIN, S_MAX, 1) * 1000) / 1000;
            }
        }
        if (f['lock'] === true) out.lock = true;
        if (f['hide'] === true) out.hide = true;
        /* h, x, v, y and s are set together */
        return out.h || out.lock || out.hide ? out : null;
    }
    /** @param {unknown} c untrusted (storage, scripts): checked below @returns {HeComps} */
    function cleanComps(c: unknown): HeComps {
        /** @type {HeComps} */
        var out: HeComps = {};
        if (!c || typeof c !== 'object' || Array.isArray(c)) return out;
        for (var id in c) {
            if (!own.call(c, id) || !own.call(BY_ID, id)) continue;
            var e = cleanEntry((c as Record<string, unknown>)[id]);
            /* a box that is never hidden (the main menu) keeps no hide flag */
            if (e && e.hide && BY_ID[id].noHide) { delete e.hide; if (!e.h && !e.lock) e = null; }
            if (e) out[id] = e;
        }
        return out;
    }
    /** @param {ReadonlyArray<{ name: string }>} list @param {unknown} name */
    function findIndex(list: ReadonlyArray<{ name: string }>, name: unknown) {
        var n = cleanName(name).toLowerCase();
        if (!n) return -1;
        for (var i = 0; i < list.length; i++) if (list[i].name.toLowerCase() === n) return i;
        return -1;
    }
    /* The stored object, or a raw JSON string of it, to a valid store; anything broken is dropped. */
    /* broken (#212): told stored text that is not JSON, no object or without a layout list (it reads as empty) */
    /** @param {unknown} raw the stored object or its JSON text (untrusted, checked below) @returns {HeStore} */
    function cleanStore(raw: unknown, broken?: (text: string) => void): HeStore {
        var o = raw;
        if (typeof raw === 'string') { try { o = JSON.parse(raw); } catch (e) { o = null; } }
        /** @type {HeStore} */
        var st: HeStore = { v: 1, active: '', list: [], prefs: { snap: true, grid: 0 } };
        if (broken && typeof raw === 'string' && raw && !(o && typeof o === 'object' && Array.isArray((o as { list?: unknown }).list))) broken(raw);
        if (!o || typeof o !== 'object' || Array.isArray(o)) return st;
        /* a plain object: each field is read as unknown and checked */
        var f = o as Record<string, unknown>, prefs = f['prefs'];
        var list: unknown[] = Array.isArray(f['list']) ? f['list'] : [];
        for (var i = 0; i < list.length && st.list.length < MAX_LAYOUTS; i++) {
            var l = list[i];
            if (!l || typeof l !== 'object') continue;
            var name = cleanName('name' in l ? l.name : undefined);
            if (!name || findIndex(st.list, name) >= 0) continue;
            st.list.push({ name: name, c: cleanComps('c' in l ? l.c : undefined) });
        }
        var a = findIndex(st.list, f['active']);
        st.active = a >= 0 ? st.list[a].name : '';
        if (prefs && typeof prefs === 'object') {
            var grid = 'grid' in prefs ? prefs.grid : undefined;
            st.prefs.snap = !('snap' in prefs) || prefs.snap !== false;
            st.prefs.grid = typeof grid === 'number' && GRIDS.indexOf(grid) >= 0 ? grid : 0;
        }
        /* the links to settings profiles of older versions (removed) are dropped */
        return st;
    }

    /* visual left / top of a box of visual size w x h placed by an entry */
    /** @param {HePlaced} e @param {number} w @param {number} h @param {HeView} view */
    function visualPos(e: HePlaced, w: number, h: number, view: HeView) {
        var left = e.h === 'l' ? e.x : e.h === 'r' ? view.w - e.x - w : view.w / 2 + e.x - w / 2;
        var top = e.v === 't' ? e.y : e.v === 'b' ? view.h - e.y - h : view.h / 2 + e.y - h / 2;
        return { left: left, top: top };
    }
    /* A dropped box (visual rect) to an entry, anchored to the nearest edge: left / right third
     * of the screen to that edge, the middle third to the centre. */
    /** @param {HeRect} r @param {HeView} view @param {unknown} s @returns {HePlaced} */
    function entryFromRect(r: HeRect, view: HeView, s: unknown): HePlaced {
        /* every field is set below */
        var cx = r.left + r.width / 2, cy = r.top + r.height / 2, h: HePlaced['h'], x: number, v: HePlaced['v'], y: number;
        if (cx < view.w / 3) { h = 'l'; x = r.left; }
        else if (cx > view.w * 2 / 3) { h = 'r'; x = view.w - r.left - r.width; }
        else { h = 'c'; x = cx - view.w / 2; }
        if (cy < view.h / 3) { v = 't'; y = r.top; }
        else if (cy > view.h * 2 / 3) { v = 'b'; y = view.h - r.top - r.height; }
        else { v = 'c'; y = cy - view.h / 2; }
        return { h: h, x: Math.round(x), v: v, y: Math.round(y), s: Math.round(num(s, S_MIN, S_MAX, 1) * 1000) / 1000 };
    }
    /** @param {string} anchor @param {number} pos @param {number} size @param {number} full */
    function offsetFor(anchor: string, pos: number, size: number, full: number) {
        return anchor === 'l' || anchor === 't' ? pos : anchor === 'r' || anchor === 'b' ? full - pos - size : pos + size / 2 - full / 2;
    }
    /* Keeps a positioned entry on screen. box: unscaled size w x h of the element plus the parts
     * outside it (el, er, et, eb, unscaled px). Too big for the screen: scaled down to fit (never
     * below the minimum), then placed against the top / left edge. Returns a new entry. */
    /** @param {HeEntry | null | undefined} e @param {HeBox} box @param {HeView} view */
    function clampEntry(e: HeEntry | null | undefined, box: HeBox, view: HeView) {
        if (!e || !e.h) return e;
        var bl = box.el || 0, br = box.er || 0, bt = box.et || 0, bb = box.eb || 0;
        var s = e.s || 1;
        var fw = box.w + bl + br, fh = box.h + bt + bb;
        if (fw > 0 && fh > 0) s = Math.max(Math.min(s, S_MIN), Math.min(s, view.w / fw, view.h / fh));
        var w = box.w * s, h = box.h * s;
        var p = visualPos(e, w, h, view);
        var minL = bl * s, maxL = view.w - w - br * s, minT = bt * s, maxT = view.h - h - bb * s;
        var left = maxL < minL ? minL : Math.min(maxL, Math.max(minL, p.left));
        var top = maxT < minT ? minT : Math.min(maxT, Math.max(minT, p.top));
        /* a copy of e; s, x and y are set below */
        var out: HePlaced = Object.assign({}, e, {
            s: Math.round(s * 1000) / 1000,
            x: Math.round(offsetFor(e.h, left, w, view.w)),
            y: Math.round(offsetFor(e.v, top, h, view.h))
        });
        return out;
    }
    /** @param {HeRect} r @param {HeView} view @param {number} [tol] */
    function rectIn(r: HeRect, view: HeView, tol?: number) {
        tol = tol || 0;
        return r.left >= -tol && r.top >= -tol && r.left + r.width <= view.w + tol && r.top + r.height <= view.h + tol;
    }
    /* Snaps a moving visual rect {left, top, width, height}: its edges and centre to the screen
     * edges and centre and to the edges / centres of the other boxes (within th px), else to the
     * grid. Returns { left, top, gx, gy } (gx / gy: the line it snapped to, for a guide, or null). */
    /** @param {HeRect} r @param {HeRect[] | null | undefined} others @param {HeView} view @param {{ th?: number, grid?: number, snap?: boolean }} [opts] */
    function snapRect(r: HeRect, others: HeRect[] | null | undefined, view: HeView, opts?: { th?: number, grid?: number, snap?: boolean }) {
        opts = opts || {};
        var th = opts.th || 8, grid = opts.grid || 0;
        /** @param {number} pos @param {number} size @param {number} _full @param {number[]} lines */
        function axis(pos: number, size: number, _full: number, lines: number[]) {
            /** @type {{ d: number, line: number } | null} */
            var best: { d: number, line: number } | null = null;
            if (/** @type {{ snap?: boolean }} */ ((opts) as { snap?: boolean }).snap !== false) {
                var mine = [0, size / 2, size];
                for (var i = 0; i < lines.length; i++) {
                    for (var j = 0; j < 3; j++) {
                        var d = lines[i] - (pos + mine[j]);
                        if (Math.abs(d) <= th && (!best || Math.abs(d) < Math.abs(best.d))) best = { d: d, line: lines[i] };
                    }
                }
            }
            if (best) return { pos: pos + best.d, line: best.line };
            if (grid > 0) return { pos: Math.round(pos / grid) * grid, line: null };
            return { pos: pos, line: null };
        }
        var xs = [0, view.w / 2, view.w], ys = [0, view.h / 2, view.h];
        (others || []).forEach(function (o) {
            xs.push(o.left, o.left + o.width / 2, o.left + o.width);
            ys.push(o.top, o.top + o.height / 2, o.top + o.height);
        });
        var ax = axis(r.left, r.width, view.w, xs), ay = axis(r.top, r.height, view.h, ys);
        return { left: ax.pos, top: ay.pos, gx: ax.line, gy: ay.line };
    }
    /* Stacking of the editor frames: a smaller box above a bigger one, so a box drawn inside or
     * over another (the stats line under the chat box on a phone) can still be grabbed.
     * rects: [{ width, height }] or null (no frame); returns a z-index per rect (1 = bottom). */
    /** @param {Array<{ width: number, height: number } | null>} rects */
    function frameLayers(rects: Array<{ width: number, height: number } | null>) {
        var idx = [], out = [];
        for (var i = 0; i < rects.length; i++) {
            out.push(0);
            if (rects[i]) idx.push(i);
        }
        /** @param {{ width: number, height: number }} r */
        var area = function (r: { width: number, height: number }) { return Math.max(0, r.width) * Math.max(0, r.height); };
        /* biggest first; equal sizes keep the list order (the later one on top, as before) */
        /* idx: only the rects that are not null */
        idx.sort(function (a, b) { return area(/** @type {{ width: number, height: number }} */ ((rects[b]) as { width: number, height: number })) - area(/** @type {{ width: number, height: number }} */ ((rects[a]) as { width: number, height: number })) || a - b; });
        for (var j = 0; j < idx.length; j++) out[idx[j]] = j + 1;
        return out;
    }
    /* Where the name label of each frame goes. Boxes that share a corner (the stats line, phone
     * stats, team list and chat box at the top left) all drew their label at the same spot, and
     * a resize handle in a frame's top left corner covered the label there. A label keeps its
     * usual spot (above the frame at its left edge, inside the frame's top when there is no room
     * above) when that is free; otherwise it moves right along the frame's top, then one label
     * line lower, until it overlaps no other label and no handle.
     * items: [{ f: frame rect, w, h: label size }] or null; obstacles: rects (the handles).
     * Returns [{ left, top }] (screen px) or null per item. */
    /** @param {Array<{ f: HeRect, w: number, h: number } | null>} items @param {HeRect[] | null | undefined} obstacles @param {HeView} view */
    function labelSpots(items: Array<{ f: HeRect, w: number, h: number } | null>, obstacles: HeRect[] | null | undefined, view: HeView) {
        var placed: HeRect[] = [], out = [];
        /** @param {HeRect} a @param {HeRect} b */
        var hit = function (a: HeRect, b: HeRect) { return a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height; };
        /** @param {HeRect} r */
        var blocker = function (r: HeRect) {
            var all = placed.concat(obstacles || []);
            for (var i = 0; i < all.length; i++) if (hit(r, all[i])) return all[i];
            return null;
        };
        for (var i = 0; i < items.length; i++) {
            var it = items[i];
            if (!it || !it.f) { out.push(null); continue; }
            var f = it.f, w = it.w, h = it.h, ys = [];
            if (f.top + 2 - h >= 0) ys.push(f.top + 2 - h);
            for (var y = f.top + 2; y <= f.top + Math.max(2, f.height - h) && ys.length < 8; y += h) ys.push(y);
            ys.push(f.top + f.height);
            /* first over the frame's own width; a small frame: further right if needed */
            var maxXs = [Math.min(view.w - w, Math.max(f.left, f.left + f.width - w)), view.w - w], spot = null;
            for (var p = 0; p < 2 && !spot; p++) {
                for (var k = 0; k < ys.length && !spot; k++) {
                    var r = { left: Math.max(0, Math.min(f.left, view.w - w)), top: Math.max(0, Math.min(ys[k], view.h - h)), width: w, height: h };
                    for (var n = 0; n < 24; n++) {
                        var b = blocker(r);
                        if (!b) { spot = r; break; }
                        r = { left: b.left + b.width + 1, top: r.top, width: w, height: h };
                        if (r.left > maxXs[p]) break;
                    }
                }
            }
            /* nowhere free: the usual spot */
            if (!spot) spot = { left: Math.max(0, Math.min(f.left, view.w - w)), top: Math.max(0, Math.min(ys[0], view.h - h)), width: w, height: h };
            placed.push(spot);
            out.push({ left: spot.left, top: spot.top });
        }
        return out;
    }
    /* the stylesheet rule of one box */
    /** @param {string} sel @param {HeEntry | null | undefined} e @param {boolean} [editing] */
    function cssFor(sel: string, e: HeEntry | null | undefined, editing?: boolean) {
        if (!e) return '';
        var p = 'html body ' + sel + '{', imp = '!important;';
        if (e.hide) {
            if (!editing) return p + 'display:none' + imp + '}';
            p += 'opacity:.35' + imp;
        }
        if (e.h) {
            p += 'position:fixed' + imp + 'margin:0' + imp;
            p += e.h === 'l' ? 'left:' + e.x + 'px' + imp + 'right:auto' + imp
                : e.h === 'r' ? 'right:' + e.x + 'px' + imp + 'left:auto' + imp
                    : 'left:calc(50% + ' + e.x + 'px)' + imp + 'right:auto' + imp;
            p += e.v === 't' ? 'top:' + e.y + 'px' + imp + 'bottom:auto' + imp
                : e.v === 'b' ? 'bottom:' + e.y + 'px' + imp + 'top:auto' + imp
                    : 'top:calc(50% + ' + e.y + 'px)' + imp + 'bottom:auto' + imp;
            var tx = e.h === 'c' ? '-50%' : '0', ty = e.v === 'c' ? '-50%' : '0';
            p += 'transform:' + (tx !== '0' || ty !== '0' ? 'translate(' + tx + ',' + ty + ') ' : '') + 'scale(' + (e.s || 1) + ')' + imp;
            p += 'transform-origin:' + (e.h === 'l' ? 'left' : e.h === 'r' ? 'right' : 'center') + ' ' + (e.v === 't' ? 'top' : e.v === 'b' ? 'bottom' : 'center') + imp;
        }
        return p + '}';
    }

    /** @type {HeCore} */
    var core: HeCore = {
        COMPONENTS: COMPONENTS, KEY: KEY, MAX_LAYOUTS: MAX_LAYOUTS, NAME_MAX: NAME_MAX, S_MIN: S_MIN, S_MAX: S_MAX, GRIDS: GRIDS,
        cleanName: cleanName, cleanEntry: cleanEntry, cleanComps: cleanComps, cleanStore: cleanStore, findIndex: findIndex,
        visualPos: visualPos, entryFromRect: entryFromRect, clampEntry: clampEntry, rectIn: rectIn, snapRect: snapRect, cssFor: cssFor,
        frameLayers: frameLayers, labelSpots: labelSpots, clone: clone
    };
    /* the rest of the API is added below */
    var api = W.LMHudEditor = /** @type {HeApi} */ (({ core: core, components: COMPONENTS }) as HeApi);

    /* ═══ Text (the shared language packs: developers/i18n/src) ═══ */

    var P = 'modules.hudeditor.';
    /** @param {string} k @param {unknown} [vars] */
    function tx(k: string, vars?: unknown) { return typeof W.lmT === 'function' ? W.lmT(P + k, vars) : k; }
    /* a box name in the chosen language (the editor UI uses it too) */
    api.compLabel = function (c) { return tx('comp.' + c.id); };

    /* ═══ Storage ═══ */

    /** @type {HeStore | null} */
    var store: HeStore | null = null;
    var storeReadBlocked = false;
    /* #212 two tabs: the layouts this tab deleted this session (their row then; memory only, never stored) */
    var tomb: Record<string, string> = Object.create(null) as Record<string, string>;
    /* the store's rows for the two-tab merge (map-settings.js lmBagRows / lmBagMergeRows): each layout under 'L:'
     * and its name in lower case (names are told apart so, findIndex), the active name and the two editor prefs */
    /** @param {HeStore} st @returns {Record<string, unknown>} */
    function storeMap(st: HeStore): Record<string, unknown> {
        var m = Object.create(null) as Record<string, unknown>;
        m['active'] = st.active; m['snap'] = st.prefs.snap; m['grid'] = st.prefs.grid;
        for (var i = 0; i < st.list.length; i++) m['L:' + st.list[i].name.toLowerCase()] = st.list[i];
        return m;
    }
    /* #212: the stored layouts with the ones this tab changed, added or deleted since it last read or wrote the
     * store put over them (per layout; the active name and each pref by the same rule); an active name whose
     * layout is gone after that: none, as a read of the store has it. touch: the rows the save's explicit action
     * wrote (this tab's even when unchanged). A gone or damaged store: this tab's, as before. */
    /** @param {Record<string, unknown> | null} stored @param {LmBagSeen} seen @param {HeStore} st @param {Record<string, string>} rows @param {string[] | undefined} touch @returns {LmBagWrite} */
    function mergeStore(stored: Record<string, unknown> | null, seen: LmBagSeen, st: HeStore, rows: Record<string, string>, touch: string[] | undefined): LmBagWrite {
        var whole = JSON.stringify(st);
        if (!stored || !Array.isArray(stored['list'])) return { text: whole, kept: false, gone: null };
        var src = storeMap(cleanStore(stored));
        var m = lmBagMergeRows(src, lmBagRows(src), storeMap(st), rows, seen, tomb, touch);
        /** @type {HeStore} */
        var out: HeStore = { v: 1, active: '', list: [], prefs: { snap: m['snap'] !== false, grid: typeof m['grid'] === 'number' ? m['grid'] : 0 } };
        for (var k in m) {
            /* a cleaned layout of either side (storeMap of a cleanStore result) */
            if (k.slice(0, 2) === 'L:') out.list.push(m[k] as HeLayout);
        }
        var a = findIndex(out.list, m['active']);
        out.active = a >= 0 ? out.list[a].name : '';
        var text = JSON.stringify(out);
        return { text: text, kept: text !== whole, gone: null };
    }
    function load() {
        if (store) return store;
        var raw = null;
        try { raw = (W.lmStore || W.localStorage).getItem(KEY); } catch (e) { storeReadBlocked = true; }
        /* #212: a store that reads as empty is replaced by the next save: one bounded raw copy first */
        store = cleanStore(raw, function (text) { if (W.lmUtil && typeof W.lmUtil.lsKeepBroken === 'function') W.lmUtil.lsKeepBroken(KEY, text); });
        /* #212: the store and this tab's rows as read: what a save compares with (map-settings.js lmBagText) */
        if (!storeReadBlocked && typeof lmBagNote === 'function') lmBagNote(KEY, raw, lmBagRows(storeMap(store)));
        return store;
    }
    /** @param {string[]} [touch] the rows the caller's explicit action wrote (storeMap keys) */
    function save(touch?: string[]) {
        try {
            var current = load();
            if (storeReadBlocked) return false;
            /* #212: the layouts another tab changed, added or deleted stay (lmBagText, mergeStore); one tab writes
             * the same bytes as before; a refused read or write notes nothing */
            if (typeof lmBagText === 'function' && typeof lmBagMergeRows === 'function') {
                var ls = W.lmStore || W.localStorage, rows = lmBagRows(storeMap(current));
                var w = lmBagText(KEY, ls.getItem(KEY), current, rows, function (stored, seen) { return mergeStore(stored, seen, current, rows, touch); });
                if (w.text !== null) ls.setItem(KEY, w.text);
                lmBagNote(KEY, w.text, rows, w.kept, null);
                return true;
            }
            (W.lmStore || W.localStorage).setItem(KEY, JSON.stringify(current)); return true;
        } catch (e) { return false; }
    }
    /** @param {unknown} name */
    function layoutByName(name: unknown) {
        var st = load(), i = findIndex(st.list, name);
        return i >= 0 ? st.list[i] : null;
    }
    /** @template T @param {T} o @returns {T} */
    function clone<T>(o: T): T { return JSON.parse(JSON.stringify(o)); }

    /* ═══ Applying ═══ */

    var D = W.document;
    /** @type {{ c: HeComps, editing: boolean } | null} */
    var preview: { c: HeComps, editing: boolean } | null = null; /* the editor's draft { c, editing } while it is open */
    /* #211 TH-R05: a saved layout shown for a while without being chosen (the Theme Workshop's preview, showLayout):
     * drawn in place of the active one and never stored; the next applyLayout (a choice, or the Workshop's Keep) ends it */
    var shown = '';
    /** @type {Record<string, number>} */
    var boosts: Record<string, number> = {};    /* temporary size factors (phone minimap tap) */
    /** @type {Record<string, HeEntry | null | undefined>} */
    var eff: Record<string, HeEntry | null | undefined> = {};       /* the entries as drawn: clamped to the screen */
    var styleEl: HTMLElement | null = null, timer = 0, rafId = 0;

    function comps() {
        if (preview) return preview.c;
        var l = (shown ? layoutByName(shown) : null) || layoutByName(load().active);
        return l ? l.c : null;
    }
    /** @param {HeComps} c */
    function hasWork(c: HeComps) { for (var k in c) if (own.call(c, k)) return true; return false; }
    /* a desktop-only box (the main menu) is left to its own code on a phone: not drawn, not offered */
    function usable(comp: HeComp) { return !comp.desktop || !W.LM_IS_MOBILE; }
    function view() {
        var de = D.documentElement;
        return { w: W.innerWidth || (de && de.clientWidth) || 0, h: W.innerHeight || (de && de.clientHeight) || 0 };
    }
    /** @param {string} id @param {HeEntry | null | undefined} e */
    function withBoost(id: string, e: HeEntry | null | undefined) {
        if (!e || !e.h || !boosts[id]) return e;
        var o = clone(e);
        o.s = Math.min(S_MAX, (o.s || 1) * boosts[id]);
        return o;
    }
    /** @param {HeComps} c */
    function writeStyle(c: HeComps) {
        var css = '', editing = !!(preview && preview.editing);
        for (var i = 0; i < COMPONENTS.length; i++) {
            var id = COMPONENTS[i].id;
            if (!own.call(c, id) || !usable(COMPONENTS[i])) continue;
            css += cssFor(COMPONENTS[i].sel, eff[id] || withBoost(id, c[id]), editing);
        }
        if (!styleEl || !styleEl.parentNode) {
            styleEl = D.getElementById('lm-hud-layout');
            if (!styleEl) {
                styleEl = D.createElement('style');
                styleEl.id = 'lm-hud-layout';
                (D.head || D.documentElement).appendChild(styleEl);
            }
        }
        if (styleEl.textContent !== css) {
            styleEl.textContent = css;
            /* #266 FX-UI-08: the boxes were drawn elsewhere (a transform or a place, which no ResizeObserver
             * sees): the phone controls placed around them follow, once in the next frame */
            phoneRefitSoon();
        }
    }
    /* Phone code sets some transforms inline with !important (tablet scale, minimap tap), which
     * would beat the layout: moved boxes get theirs put aside, and back when the layout ends. */
    /** @param {HTMLElement | null} el @param {boolean} take @returns {boolean | void} true when a transform was put back */
    function stashInline(el: HTMLElement | null, take: boolean): boolean | void {
        if (!el || !el.style || !el.dataset) return;
        if (take) {
            if (el.style.getPropertyPriority('transform') === 'important') {
                el.dataset['lmHeT'] = el.style.getPropertyValue('transform');
                el.style.removeProperty('transform');
            }
        } else if (el.dataset['lmHeT'] != null) {
            el.style.setProperty('transform', el.dataset['lmHeT'], 'important');
            delete el.dataset['lmHeT'];
            return true;
        }
    }
    /* That transform was set aside when the box was taken: the phone leaderboard fit (rows that
     * came or went meanwhile) and the buttons around the minimap are redone at once, not on their
     * next 2.5 s round (a 20-row leaderboard came back at its old size over the buttons). */
    function phoneRefit() {
        var host = W._lmMobileHost;
        if (host && typeof host.reposition === 'function') { try { host.reposition(); } catch (e) { } }
    }
    var phoneRaf = 0;
    function phoneRefitSoon() {
        if (phoneRaf || !W._lmMobileHost) return;
        phoneRaf = nextFrame(function () { phoneRaf = 0; phoneRefit(); });
    }
    /** @param {() => void} f */
    function nextFrame(f: () => void): number {
        return W.requestAnimationFrame ? W.requestAnimationFrame(f) : setTimeout(f, 16);
    }
    /* unscaled size of a box and the parts drawn outside it */
    /** @param {HTMLElement} el @param {HeComp} c @returns {HeBox | null} */
    function measureBox(el: HTMLElement, c: HeComp): HeBox | null {
        var r = el.getBoundingClientRect();
        if (!(r.width >= 1 && r.height >= 1)) return null;
        var ow = el.offsetWidth || r.width, oh = el.offsetHeight || r.height;
        var k = r.width / ow || 1;
        var u = { l: r.left, t: r.top, r: r.right, b: r.bottom };
        if (c.extra) {
            var xs = D.querySelectorAll(c.extra);
            for (var i = 0; i < xs.length && i < 40; i++) {
                var q = xs[i].getBoundingClientRect();
                if (!(q.width >= 1 && q.height >= 1)) continue;
                if (q.left < u.l) u.l = q.left;
                if (q.top < u.t) u.t = q.top;
                if (q.right > u.r) u.r = q.right;
                if (q.bottom > u.b) u.b = q.bottom;
            }
        }
        return { w: ow, h: oh, el: (r.left - u.l) / k, er: (u.r - r.right) / k, et: (r.top - u.t) / k, eb: (u.b - r.bottom) / k };
    }
    /** @param {HeEntry | null | undefined} a @param {HeEntry | null | undefined} b */
    function same(a: HeEntry | null | undefined, b: HeEntry | null | undefined) { return !!a && !!b && a.x === b.x && a.y === b.y && a.s === b.s && a.h === b.h && a.v === b.v && a.hide === b.hide; }
    /* #266 FX-UI-07: a moved box is measured again when its size changes, not on a 1 s timer: one
     * ResizeObserver on the boxes the drawn layout moves and on their parts drawn outside them (it also
     * sees a box shown or hidden: a size from or to 0). A box made or made again later is told here by
     * its maker (LMHudEditor.refresh: the HUD and chat boxes, the popups' container, the Multibox players,
     * the phone stats line, the bell). Only a browser without a ResizeObserver keeps the 1 s look. */
    var ro: ResizeObserver | null = null, watched: Element[] = [], checkRaf = 0;
    function checkSoon() {
        if (checkRaf) return;
        checkRaf = nextFrame(function () { checkRaf = 0; try { check(); } catch (e) { } });
    }
    /* observe exactly these elements: a newly observed one reports its size once, so the set is changed
     * only where it differs (observing all of them again on every check would never settle) */
    /** @param {Element[]} els */
    function watch(els: Element[]) {
        if (!ro) return;
        for (var i = 0; i < watched.length; i++) if (els.indexOf(watched[i]) < 0) ro.unobserve(watched[i]);
        for (var j = 0; j < els.length; j++) if (watched.indexOf(els[j]) < 0) ro.observe(els[j]);
        watched = els;
    }
    /* measure the moved boxes and keep them on screen */
    function check() {
        var run = function () {
            var c = comps();
            if (!c || !hasWork(c)) return;
            var v = view(), changed = false;
            if (!(v.w > 0 && v.h > 0)) return;
            /** @type {Element[]} */
            var els: Element[] = [];
            for (var i = 0; i < COMPONENTS.length; i++) {
                var comp = COMPONENTS[i], e = c[comp.id];
                if (!usable(comp)) continue;
                var el: HTMLElement | null = D.querySelector(comp.sel);
                if (el && e && e.h) stashInline(el, true);
                if (!e || !e.h || !el) continue;
                els.push(el);
                if (ro && comp.extra) {
                    var xs = D.querySelectorAll(comp.extra);
                    for (var k = 0; k < xs.length && k < 40; k++) els.push(xs[k]);
                }
                var box = measureBox(el, comp);
                if (!box) continue;
                var ce = clampEntry(withBoost(comp.id, e), box, v);
                if (!same(ce, eff[comp.id])) { eff[comp.id] = ce; changed = true; }
            }
            watch(els);
            if (changed) writeStyle(c);
        };
        var app = W.application;
        if (app && typeof app._lmHudWithoutTilt === 'function') app._lmHudWithoutTilt(run);
        else run();
    }
    /* The long leaderboard fit (application._lmLbFit) leaves the leaderboard alone while a layout
     * moves it or the minimap: when that changes it fits again at once. It ran only when a size
     * changed, so a layout that moved the minimap away kept the leaderboard small. */
    var lbOwned = '';
    /** @param {HeComps | null} c */
    function lbRefit(c: HeComps | null) {
        var k = (c && c['leaderboard'] && c['leaderboard'].h ? 'l' : '') + (c && c['minimap'] && c['minimap'].h ? 'm' : '');
        if (k === lbOwned) return;
        lbOwned = k;
        var app = W.application;
        if (app && typeof app._lmLbFit === 'function') { try { app._lmLbFit(); } catch (e) { } }
    }
    function render() {
        if (!D || typeof D.createElement !== 'function') return;
        var c = comps();
        if (!c || !hasWork(c)) {
            /* #276 A4-HUD-07: a layout that drew boxes elsewhere ends: the phone controls placed around them follow
             * (a box placed by CSS alone has no transform to put back, and no ResizeObserver sees a place change) */
            var drew = !!(styleEl && styleEl.parentNode && styleEl.textContent);
            if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
            styleEl = null;
            if (timer) { clearInterval(timer); timer = 0; }
            watch([]);
            eff = {};
            if (restoreAll(null) || drew) phoneRefit();
            lbRefit(null);
            return;
        }
        var back = restoreAll(c);
        /* keep the clamped value only for unchanged entries (it is re-measured right after) */
        /** @type {typeof eff} */
        var next: typeof eff = {};
        for (var id in eff) if (own.call(eff, id) && c[id] && c[id].h) next[id] = eff[id];
        eff = next;
        writeStyle(c);
        if (!ro && typeof W.ResizeObserver === 'function') ro = new W.ResizeObserver(checkSoon);
        check();
        if (!ro && !timer) timer = setInterval(function () { try { if (!D.hidden) check(); } catch (e) { } }, 1000);
        if (back) phoneRefit();
        lbRefit(c);
    }
    /* true when a box got its own transform back */
    /** @param {HeComps | null} c */
    function restoreAll(c: HeComps | null) {
        var back = false;
        for (var i = 0; i < COMPONENTS.length; i++) {
            var id = COMPONENTS[i].id;
            if (c && c[id] && c[id].h && usable(COMPONENTS[i])) continue;
            var el: HTMLElement | null = D.querySelector(COMPONENTS[i].sel);
            if (el && stashInline(el, false)) back = true;
        }
        return back;
    }
    function refresh() {
        if (!comps() && !styleEl) return;
        eff = {};
        render();
    }
    /* the boxes or the screen changed (a box made, a resize, the menu shown): drawn and measured again in the next
     * frame. The clamped places are kept until measured (a full refresh drew the saved places first and the clamped
     * ones right after: two style changes each time, with a popup each) */
    function refreshSoon() {
        if ((!comps() && !styleEl) || rafId) return;
        rafId = nextFrame(function () { rafId = 0; try { render(); } catch (e) { } });
    }

    /* ═══ API ═══ */

    api.list = function () { return load().list.map(function (l) { return l.name; }); };
    api.active = function () { return load().active; };
    api.get = function (name) { var l = layoutByName(name); return l ? clone(l) : null; };
    api.prefs = function () { return clone(load().prefs); };
    api.setPrefs = function (p) {
        var st = load(), touch: string[] = [], prevSnap = st.prefs.snap, prevGrid = st.prefs.grid;
        if (p && (typeof p === 'object' || typeof p === 'function')) {
            var snap = 'snap' in p ? p.snap : undefined, grid = 'grid' in p ? p.grid : undefined;
            if (typeof snap === 'boolean') { st.prefs.snap = snap; touch.push('snap'); }
            if (typeof grid === 'number' && GRIDS.indexOf(grid) >= 0) { st.prefs.grid = grid; touch.push('grid'); }
        }
        if (save(touch)) return true;
        /* A rejected stage must not change the live drag/grid policy or leak into a later save. */
        st.prefs.snap = prevSnap; st.prefs.grid = prevGrid;
        return false;
    };
    /* Applies a saved layout by name; '' or null: the normal HUD. For scripts.
     * false (nothing changes) when there is no such layout or it cannot be saved. */
    api.applyLayout = function (name, quiet) {
        var st = load(), l = name ? layoutByName(name) : null;
        if (name && !l) return false;
        var prev = st.active, next = l ? l.name : '';
        st.active = next;
        if (prev !== next && !save(['active'])) { st.active = prev; return false; }
        shown = '';
        boosts = {};
        if (!preview) { eff = {}; render(); }
        syncSelect();
        /* plain text through the one owner, LM.ui.toast (theme/ui-kit.js): escaped for toastr's HTML, nothing
         * shown without toastr or its escaper (fails closed) */
        var u = W.LM && W.LM.ui;
        if (!quiet && u && typeof u.toast === 'function') u.toast('info', tx('applied', l ? l.name : tx('defaultHud')));
        return true;
    };
    /* #211 TH-R05: shows a saved layout by name without choosing it (nothing is stored; a reload shows the active
     * one); '' or null ends the showing. false when there is no such layout. For the Theme Workshop's preview.
     * #211 TH-R06: the active layout is already on screen, so showing it is the end of any showing (nothing else
     * changes); the temporary size factors (the phone minimap's enlargement, boost) are the player's and stay through
     * a showing and its end (only a layout chosen, applyLayout, ends them), never stored */
    api.showLayout = function (name) {
        var l = name ? layoutByName(name) : null;
        if (name && !l) return false;
        var next = l && l.name !== load().active ? l.name : '';
        if (next === shown) return true;
        shown = next;
        if (!preview) { eff = {}; render(); }
        return true;
    };
    /* the layout showLayout shows now ('' none) */
    api.shownLayout = function () { return shown; };
    /* Saves (or replaces) a layout; returns its stored name or '' (bad name, full list, storage full).
     * activate: it becomes the active layout in the same write (#270 LAYOUT-02: the editor's Save stores the
     * layout and its choice together, or neither); applyLayout then only draws it. */
    api.saveLayout = function (name, c, activate) {
        var st = load(), n = cleanName(name);
        if (!n) return '';
        var i = findIndex(st.list, n), cc = cleanComps(c);
        var old = i >= 0 ? st.list[i] : null, prevActive = st.active, touch = ['L:' + n.toLowerCase()];
        if (old) st.list[i] = { name: old.name, c: cc };
        else if (st.list.length >= MAX_LAYOUTS) return '';
        else st.list.push({ name: n, c: cc });
        if (activate) { st.active = old ? old.name : n; if (st.active !== prevActive) touch.push('active'); }
        if (!save(touch)) {
            if (old) st.list[i] = old; else st.list.pop();
            st.active = prevActive;
            return '';
        }
        syncSelect();
        return old ? old.name : n;
    };
    api.deleteLayout = function (name) {
        var st = load(), i = findIndex(st.list, name);
        if (i < 0) return false;
        var n = st.list[i].name, before = { list: st.list.slice(), active: st.active }, row = JSON.stringify(st.list[i]);
        st.list.splice(i, 1);
        if (st.active === n) st.active = '';
        if (!save()) { st.list = before.list; st.active = before.active; return false; }
        tomb['L:' + n.toLowerCase()] = row;
        /* #211 TH-R07: deleting the active layout is a newer choice (the normal HUD), and a deleted layout cannot be
         * shown: either ends a showing (a Theme Workshop Keep then keeps the deletion); an unrelated deletion leaves it */
        if (shown && (before.active === n || shown === n)) shown = '';
        if (!preview) refresh();
        syncSelect();
        return true;
    };
    /* true when the drawn layout moves this box (runtime code that places it itself then defers) */
    api.owns = function (id) { var c = comps(); return !!(c && c[id] && c[id].h && own.call(BY_ID, id) && usable(BY_ID[id])); };
    /* false for a box this device does not offer (the main menu on a phone): the editor leaves it out */
    api.usable = function (id) { return own.call(BY_ID, id) && usable(BY_ID[id]); };
    /* temporary size factor for a moved box (0 or 1: none), clamped to the screen like the rest */
    api.boost = function (id, f) {
        if (!own.call(BY_ID, id)) return;
        if (f && f !== 1 && isFinite(f) && f > 0) boosts[id] = f; else delete boosts[id];
        delete eff[id];
        render();
    };
    /* true while a temporary size factor is set for a box (the phone minimap tap asks whether it is enlarged) */
    api.boosted = function (id) { return own.call(boosts, id) && !!boosts[id]; };
    api.refresh = refreshSoon;
    api.refreshNow = refresh;
    /* the editor's live draft (hudeditor-ui.js); null ends the preview */
    api.setPreview = function (p) {
        preview = p && p.c ? { c: cleanComps(p.c), editing: !!p.editing } : null;
        eff = {};
        render();
    };
    api.isEditing = function () { return !!(W.LMHudEditorUI && W.LMHudEditorUI.isOpen && W.LMHudEditorUI.isOpen()); };

    /* the editor UI is its own file, loaded on first use by the one feature loader
     * (window._lmLoader.load, engine/core/loader/feature-loaders.js; a failed load is tried again
     * on the next open) */
    var uiLoading = false, uiQueue: Array<(ui: HeUi) => void> = [];
    /** @param {(ui: HeUi) => void} cb */
    function withUI(cb: (ui: HeUi) => void) {
        if (W.LMHudEditorUI) { cb(W.LMHudEditorUI); return; }
        uiQueue.push(cb);
        if (uiLoading) return;
        uiLoading = true;
        var L = W._lmLoader;
        (L && L.load ? L.load('hudEditorUI', 'https://www.legendmod.ml/LMexpress/modules/hudeditor-ui.js') : Promise.reject(new Error('[LM] no feature loader'))).then(function () {
            uiLoading = false;
            var q = uiQueue.splice(0);
            if (W.LMHudEditorUI) q.forEach(function (f) { try { f(W.LMHudEditorUI); } catch (e) { console.warn('[LM] HUD editor:', e); } });
        }, function () {
            uiLoading = false;
            uiQueue.length = 0;
            var u = W.LM && W.LM.ui;
            if (u && typeof u.toast === 'function') u.toast('warning', tx('loading'));
        });
    }
    api.open = function () { withUI(function (ui) { ui.open(); }); };
    /* #253 A6-03: a close while the UI still loads cancels the opens queued before it (the latest intent) */
    api.close = function () { if (W.LMHudEditorUI) W.LMHudEditorUI.close(false); else uiQueue.length = 0; };
    /* The editor is the one place for HUD positions: the removed position settings (Game stats
     * position, Chat Position) leave a saved place other than their default in lmHudAdopt
     * ({ box: entry }, ogario.v4.js lmHudAdoptOld). It goes once into the active layout (a box that
     * layout already moves keeps its place), or into a new one when none is active, so nothing
     * jumps. true when a layout was saved and drawn. */
    var ADOPT_KEY = 'lmHudAdopt';
    function adoptPending() {
        var raw = null;
        try { var adoptLs = W.lmStore || W.localStorage; raw = adoptLs ? adoptLs.getItem(ADOPT_KEY) : null; } catch (e) { return false; }
        if (raw === null) return false;
        var add = null;
        try { add = cleanComps(JSON.parse(raw)); } catch (e) {
            try { (W.lmStore || W.localStorage).removeItem(ADOPT_KEY); } catch (eR) { }
            return false;
        }
        var st = load();
        if (storeReadBlocked) return false;
        var cur = layoutByName(st.active), c: HeComps = cur ? clone(cur.c) : {}, n = 0;
        for (var id in add) {
            if (!own.call(add, id) || !add[id].h || (c[id] && c[id].h)) continue;
            if (c[id] && c[id].lock) add[id].lock = true;
            if (c[id] && c[id].hide) add[id].hide = true;
            c[id] = add[id];
            n++;
        }
        if (n && !saveInto(cur, c)) return false;
        // Remove the source only after the destination is committed or already contains it.
        try { if ((W.lmStore || W.localStorage).getItem(ADOPT_KEY) === raw) (W.lmStore || W.localStorage).removeItem(ADOPT_KEY); } catch (e) { }
        return !!n;
    }
    /* c as the active layout cur, or as a new active layout ("Custom", "Custom 2" ...) when none is
     * active; true when it was saved and drawn */
    /** @param {HeLayout | null} cur @param {HeComps} c */
    function saveInto(cur: HeLayout | null, c: HeComps) {
        var st = load(), name = cur ? cur.name : '';
        if (!name) {
            var base = typeof W.lmT === 'function' ? W.lmT('modules.hudeditorui.custom') : 'Custom';
            base = cleanName(base) || 'Custom';
            name = base;
            for (var k = 2; findIndex(st.list, name) >= 0 && k <= MAX_LAYOUTS + 1; k++) name = cleanName(base.slice(0, NAME_MAX - 4) + ' ' + k);
        }
        // A newly created active layout must be stored together with its active name.
        // saveLayout already rolls back its list mutation on failure.
        var previousActive = st.active;
        if (!cur) st.active = name;
        var saved = api.saveLayout(name, c);
        if (!saved) { st.active = previousActive; return false; }
        if (cur) { if (!preview) refresh(); return true; }
        return api.applyLayout(saved, true);
    }
    api.adoptPending = adoptPending;
    /* MB3: one box placed by its own handle, outside the editor (the Multibox players roster,
     * app-core.js _lmMbRosterDrop): its entry goes into the active layout, or into a new one when
     * none is active (as adoptPending), so the editor shows, moves and resets it like the others.
     * null: its normal place again (a hidden flag stays). A box locked in the editor, a bad entry or
     * an open editor change nothing (false). true when saved and drawn. */
    api.place = function (id, e) {
        if (!own.call(BY_ID, id) || preview) return false;
        var cur = layoutByName(load().active), c: HeComps = cur ? clone(cur.c) : {}, old = c[id];
        if (old && old.lock) return false;
        if (e) {
            var ne = cleanEntry(e);
            if (!ne || !ne.h) return false;
            if (old && old.hide) ne.hide = true;
            c[id] = ne;
        } else {
            if (!old || !old.h) return true;
            if (old.hide) c[id] = { hide: true }; else delete c[id];
        }
        return saveInto(cur, c);
    };
    /* the entry the drawn layout has for a box (a copy), or null */
    api.entry = function (id) { var c = comps(); return c && c[id] ? clone(c[id]) : null; };
    api._internal = { load: load, save: save, comps: comps, eff: function () { return eff; }, measureBox: measureBox, view: view, tx: tx, reset: function () { store = null; storeReadBlocked = false; tomb = Object.create(null) as Record<string, string>; } };

    /* ═══ Theme > HUD: layout picker + Edit HUD button ═══ */

    /** @type {HTMLSelectElement | null} */
    var selEl: HTMLSelectElement | null = null;
    function syncSelect() {
        if (!selEl) return;
        var st = load(), names = [''].concat(st.list.map(function (l) { return l.name; }));
        while (selEl.firstChild) selEl.removeChild(selEl.firstChild);
        names.forEach(function (n) {
            var o = D.createElement('option');
            o.value = n;
            o.textContent = n || tx('defaultHud');
            heNeed(selEl).appendChild(o);
        });
        selEl.value = st.active;
    }
    function addSettingsRow() {
        var host = D.getElementById('theme-hud');
        if (!host || D.getElementById('lm-he-settings')) return !!host;
        var row = D.createElement('div');
        row.id = 'lm-he-settings';
        row.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:6px 0 8px';
        var lab = D.createElement('span');
        lab.textContent = tx('layout') + ':';
        selEl = D.createElement('select');
        selEl.className = 'form-control';
        selEl.style.cssText = 'width:auto;min-width:120px;max-width:180px;display:inline-block;height:30px;padding:2px 6px';
        /* #276 A4-HUD-11: a choice that cannot be saved changes nothing: the picker shows the active layout again */
        selEl.addEventListener('change', function () {
            if (api.applyLayout(heNeed(selEl).value)) return;
            syncSelect();
            var u = W.LM && W.LM.ui;
            if (u && typeof u.toast === 'function') u.toast('warning', typeof W.lmT === 'function' ? W.lmT('modules.hudeditorui.saveFail') : 'saveFail');
        });
        var btn = D.createElement('button');
        btn.type = 'button';
        btn.id = 'lm-he-open';
        btn.className = 'btn btn-sm btn-primary';
        btn.style.cssText = 'min-height:30px';
        btn.textContent = tx('edit');
        btn.title = tx('editTip');
        btn.addEventListener('click', function (e) { e.preventDefault(); api.open(); });
        row.appendChild(lab); row.appendChild(selEl); row.appendChild(btn);
        host.insertBefore(row, host.firstChild);
        syncSelect();
        return true;
    }

    if (!D || typeof D.createElement !== 'function' || typeof D.addEventListener !== 'function') return;

    var tries = 0;
    (function boot() {
        if (addSettingsRow()) return;
        if (++tries < 240) setTimeout(boot, 500);
    })();
    /* a language change: the Theme > HUD row in the new language */
    if (W.LMi18n && typeof W.LMi18n.onChange === 'function') W.LMi18n.onChange(function () {
        var row = D.getElementById('lm-he-settings'), b = D.getElementById('lm-he-open');
        var lab = row && row.querySelector ? row.querySelector('span') : null;
        if (lab) lab.textContent = tx('layout') + ':';
        if (b) { b.textContent = tx('edit'); b.title = tx('editTip'); }
        syncSelect();
    });
    ['resize', 'orientationchange'].forEach(function (n) { W.addEventListener(n, refreshSoon); });
    D.addEventListener('fullscreenchange', refreshSoon);
    D.addEventListener('webkitfullscreenchange', refreshSoon);
    /* a moved main menu is measured (kept on screen) only while it is shown: when it opens, at once (one frame) */
    var hooks = W._lmHooks;
    if (hooks && typeof hooks.on === 'function') hooks.on('menuVisibility', function (d) { if (d && d.visible && api.owns('mainMenu')) refreshSoon(); });
    /* the saved layout, only when one is active (an old position setting first goes into it) */
    if (!adoptPending() && load().active) render();
})();
