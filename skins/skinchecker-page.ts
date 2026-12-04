/* Native source of the public skin checker inline region. Preserve existing behavior. */
(function () {
    'use strict';

    interface SkinState {
        x: number;
        y: number;
        zoom: number;
        rot: number;
    }
    interface SkinTextOptions {
        showName?: boolean;
        showMass?: boolean;
        shortMass?: boolean;
        nick?: string;
    }
    interface SkinTextSpec {
        size: number;
        base: number;
        stroke: number;
    }
    interface SkinTextLayout {
        mass: number;
        massTxt: string;
        name: SkinTextSpec | null;
        massT: SkinTextSpec | null;
    }
    interface SavedSkin {
        n: string;
        d: string;
        t: number;
    }
    interface SkinPoint { x: number; y: number; }
    interface SkinPinch { d: number; zoom: number; }

    function record(value: unknown): Record<string, unknown> {
        return typeof value === 'object' && value !== null
            ? value as Record<string, unknown> : {};
    }

    /* ═══ Constants ═══ */
    var KEY = 'lmSkinCheckerSaved';
    var MAX_SAVED = 6;
    var MAX_ITEM = 420000;
    var SAVE_SIZES = [256, 192, 128];
    var EXPORT_SIZE = 512;
    var MAX_FILE = 20 * 1024 * 1024;
    var ZOOM_MIN = 0.2, ZOOM_MAX = 8;
    var PREVIEW = [{ size: 60, r: 24 }, { size: 160, r: 44 }, { size: 500, r: 68 }];

    /* ═══ Pure helpers ═══ */

    function clamp(raw: unknown, a: number, b: number, d?: number): number { var v = Number(raw); if (!isFinite(v)) v = d == null ? a : d; return v < a ? a : v > b ? b : v; }
    function normRot(raw: unknown): number {
        var r = Number(raw);
        if (!isFinite(r)) return 0;
        r = ((r + 180) % 360 + 360) % 360 - 180;
        return Math.round(r * 10) / 10;
    }
    function cleanState(raw?: unknown): SkinState {
        var s = record(raw);
        return { x: clamp(s.x, -2, 2, 0), y: clamp(s.y, -2, 2, 0), zoom: clamp(s.zoom, ZOOM_MIN, ZOOM_MAX, 1), rot: normRot(s.rot || 0) };
    }
    function transform(state: SkinState, iw: number, ih: number, out: number) {
        var s = cleanState(state);
        var side = Math.max(1, Math.min(iw || 1, ih || 1));
        return { tx: out / 2 + s.x * out, ty: out / 2 + s.y * out, rad: s.rot * Math.PI / 180, scale: s.zoom * out / side };
    }
    function massText(size: number, shortMass?: boolean): string {
        var m = ~~(size * size / 100);
        if (shortMass && m >= 1000) return (Math.round(m / 100) / 10) + 'k';
        return String(m);
    }
    function textLayout(size: number, o: SkinTextOptions = {}): SkinTextLayout {
        var ns = 1, ms = 3, ss = 1;
        var showName = o.showName !== false && !!o.nick;
        var showMass = o.showMass !== false && size > 40;
        var F = Math.max(size * 0.3, 26) * ns;
        var M = F * 0.85 * Math.max(0, ms) / 3;
        var res: SkinTextLayout = { mass: ~~(size * size / 100), massTxt: massText(size, o.shortMass), name: null, massT: null };
        if (showName) res.name = { size: F, base: 0.4 * F, stroke: 0.1 * F * ss };
        if (showMass && M > 0) {
            var base = showName ? 0.7 * F + 1.1 * M : 0.4 * M;
            res.massT = { size: M, base: base, stroke: 0.1 * M * ss };
        }
        return res;
    }
    var PNG_RE = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
    function isPngDataUrl(s: unknown): s is string { return typeof s === 'string' && s.length <= MAX_ITEM && PNG_RE.test(s); }
    function cleanName(n: unknown): string { return String(n == null ? '' : n).replace(/[\^@-\^_\u007f<>]/g, '').trim().slice(0, 40); }
    function cleanList(raw: unknown): SavedSkin[] {
        var arr: unknown = raw;
        if (typeof raw === 'string') {
            try { arr = JSON.parse(raw) as unknown; } catch (e) { return []; }
        }
        if (!Array.isArray(arr)) return [];
        var out: SavedSkin[] = [];
        var seen = new Set<string>();
        for (var i = 0; i < arr.length && out.length < MAX_SAVED; i++) {
            var e = record(arr[i]);
            var data = e.d;
            if (!isPngDataUrl(data) || seen.has(data)) continue;
            seen.add(data);
            var t = Number(e.t);
            out.push({ n: cleanName(e.n) || 'Skin', d: data, t: isFinite(t) && t > 0 ? Math.round(t) : 0 });
        }
        return out;
    }
    function addToList(list: readonly SavedSkin[], entry: SavedSkin): SavedSkin[] {
        var l = cleanList(list).filter(function (x) { return x.d !== entry.d; });
        l.unshift({ n: cleanName(entry.n) || 'Skin', d: entry.d, t: entry.t || Date.now() });
        return cleanList(l);
    }
    function validSrc(raw: unknown): string {
        var u = String(raw == null ? '' : raw).trim();
        if (/^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(u)) return u;
        if (u.length > 2048 || /\s/.test(u)) return '';
        return /^https?:\/\/[^/?#]+\.[^/?#]+/i.test(u) ? u : '';
    }
    function fileName(nick: unknown, now?: number): string {
        var n = cleanName(nick).replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24);
        var d = new Date(now || Date.now());
        var p = function (v: number): string { return (v < 10 ? '0' : '') + v; };
        return 'skin-' + (n || 'legendmod') + '-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + '.png';
    }

    /* ═══ DOM refs ═══ */

    // The pinned page contains every required control. Assert its actual class
    // at this boundary, rather than broadly casting unvalidated DOM values.
    function requiredElement<T extends HTMLElement>(id: string, ctor: {new(): T}): T {
        var node = document.getElementById(id);
        if (!(node instanceof ctor)) throw new Error('Skin checker: invalid element ' + id);
        return node;
    }
    function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
        var ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Skin checker: Canvas 2D context unavailable');
        return ctx;
    }

    var edCv = requiredElement('editor-canvas', HTMLCanvasElement);
    var pvCv = requiredElement('preview-canvas', HTMLCanvasElement);
    var statusEl = requiredElement('status', HTMLElement);
    var urlIn = requiredElement('url-input', HTMLInputElement);
    var nameIn = requiredElement('name-input', HTMLInputElement);
    var colorSel = requiredElement('color-select', HTMLSelectElement);
    var zoomIn = requiredElement('zoom-range', HTMLInputElement);
    var rotIn = requiredElement('rot-range', HTMLInputElement);
    var fileIn = requiredElement('file-input', HTMLInputElement);
    var listEl = requiredElement('saved-list', HTMLElement);
    var dlBtn = requiredElement('download-btn', HTMLButtonElement);
    var keepBtn = requiredElement('keep-btn', HTMLButtonElement);
    var copyBtn = requiredElement('copy-btn', HTMLButtonElement);

    /* ═══ State ═══ */

    var img: HTMLImageElement | null = null;
    var tainted = false, state = cleanState();
    var outCache: HTMLCanvasElement | null = null;
    var drawQueued = false;
    var pointers: Record<string, SkinPoint | undefined> = {};
    var pinch: SkinPinch | null = null;
    var loadSeq = 0;
    var objUrl: string | null = null;

    function edSize() {
        var h = window.innerHeight || 500, w = window.innerWidth || 920;
        return Math.max(180, Math.min(340, h - 160, w - 40));
    }
    /* key: a text of the language packs (site.skins.skinchecker.<key>); it stays on the element, so a
     * language switch (LMi18n.apply) shows the same message in the new language */
    function setStatus(key: string, warn?: boolean, vars?: readonly string[]): void {
        if (key) {
            statusEl.setAttribute('data-i18n', 'site.skins.skinchecker.' + key);
            if (vars) statusEl.setAttribute('data-i18n-vars', JSON.stringify(vars)); else statusEl.removeAttribute('data-i18n-vars');
            statusEl.textContent = lmT('site.skins.skinchecker.' + key, vars); /* i18n-ok: the keys are the setStatus calls below */
        } else {
            statusEl.removeAttribute('data-i18n');
            statusEl.removeAttribute('data-i18n-vars');
            statusEl.textContent = '';
        }
        statusEl.className = 'status' + (warn ? ' warn' : '');
    }

    /* ═══ Rendering ═══ */

    function drawImageAt(ctx: CanvasRenderingContext2D, out: number): void {
        var source = img;
        if (!source) return;
        var tr = transform(state, source.naturalWidth || source.width, source.naturalHeight || source.height, out);
        ctx.save();
        ctx.translate(tr.tx, tr.ty);
        ctx.rotate(tr.rad);
        ctx.scale(tr.scale, tr.scale);
        ctx.imageSmoothingEnabled = true;
        if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
        var w = source.naturalWidth || source.width, h = source.naturalHeight || source.height;
        ctx.drawImage(source, -w / 2, -h / 2, w, h);
        ctx.restore();
    }
    function renderOut(size: number): HTMLCanvasElement {
        var c = document.createElement('canvas');
        c.width = c.height = size;
        var ctx = context2d(c);
        if (!img) return c;
        ctx.save();
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
        ctx.clip();
        drawImageAt(ctx, size);
        ctx.restore();
        return c;
    }
    function drawEditor() {
        var css = edSize(), dpr = Math.min(3, window.devicePixelRatio || 1);
        if (edCv.width !== Math.round(css * dpr)) { edCv.width = edCv.height = Math.round(css * dpr); }
        edCv.style.width = edCv.style.height = css + 'px';
        var ctx = context2d(edCv);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, css, css);
        ctx.fillStyle = '#111b24';
        ctx.fillRect(0, 0, css, css);
        var dia = css * 0.82, off = (css - dia) / 2;
        if (img) {
            ctx.save();
            ctx.translate(off, off);
            ctx.globalAlpha = 0.35;
            drawImageAt(ctx, dia);
            ctx.globalAlpha = 1;
            ctx.beginPath();
            ctx.arc(dia / 2, dia / 2, dia / 2, 0, Math.PI * 2);
            ctx.clip();
            drawImageAt(ctx, dia);
            ctx.restore();
        } else {
            ctx.fillStyle = 'rgba(255,255,255,.55)';
            ctx.font = '14px Segoe UI, Ubuntu, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(lmT('site.skins.skinchecker.canvasHint'), css / 2, css / 2);
        }
        ctx.beginPath();
        ctx.arc(css / 2, css / 2, dia / 2, 0, Math.PI * 2);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#01d9cc';
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
    }
    function drawText(ctx: CanvasRenderingContext2D, txt: string, spec: SkinTextSpec, fill: string, stroke: string): void {
        ctx.font = '700 ' + spec.size + 'px Segoe UI, Ubuntu, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        if (spec.stroke > 0) {
            ctx.lineWidth = spec.stroke;
            ctx.strokeStyle = stroke;
            ctx.lineJoin = 'round';
            ctx.strokeText(txt, 0, spec.base);
        }
        ctx.fillStyle = fill;
        ctx.fillText(txt, 0, spec.base);
    }
    function drawPreview() {
        var nick = nameIn.value.slice(0, 30) || 'Skinchecker';
        var cellColor = colorSel.value || '#01d9cc';
        var gap = 14, w = gap, h = 0;
        PREVIEW.forEach(function (p) { w += p.r * 2 + gap; h = Math.max(h, p.r * 2); });
        h += 20;
        var dpr = Math.min(3, window.devicePixelRatio || 1);
        pvCv.width = Math.round(w * dpr); pvCv.height = Math.round(h * dpr);
        pvCv.style.width = w + 'px'; pvCv.style.height = h + 'px';
        var ctx = context2d(pvCv);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#000a11';
        ctx.fillRect(0, 0, w, h);
        if (img && !outCache) outCache = renderOut(256);
        var x = gap;
        PREVIEW.forEach(function (p) {
            var k = p.r / p.size, cx = x + p.r, cy = h / 2;
            ctx.save();
            ctx.translate(cx, cy);
            ctx.scale(k, k);
            ctx.beginPath();
            ctx.arc(0, 0, p.size, 0, Math.PI * 2);
            ctx.fillStyle = cellColor;
            ctx.fill();
            if (outCache) ctx.drawImage(outCache, -p.size, -p.size, p.size * 2, p.size * 2);
            var lay = textLayout(p.size, { showName: true, showMass: true, shortMass: true, nick: nick });
            if (lay.name) drawText(ctx, nick, lay.name, '#ffffff', '#000000');
            if (lay.massT) drawText(ctx, lay.massTxt, lay.massT, '#ffffff', '#000000');
            ctx.restore();
            x += p.r * 2 + gap;
        });
    }
    function redraw(full: boolean): void {
        if (full) outCache = null;
        if (drawQueued) return;
        drawQueued = true;
        var go = function () { drawQueued = false; drawEditor(); drawPreview(); };
        if (window.requestAnimationFrame) window.requestAnimationFrame(go); else setTimeout(go, 16);
    }
    function syncControls() {
        zoomIn.value = String(Math.round(state.zoom * 100));
        rotIn.value = String(Math.round(state.rot));
        requiredElement("lm-zoom-value", HTMLOutputElement).value = zoomIn.value + "%";
        requiredElement("lm-rotation-value", HTMLOutputElement).value = rotIn.value + "\u00b0";
        var dis = !img || tainted;
        dlBtn.disabled = dis;
        keepBtn.disabled = dis;
        copyBtn.disabled = dis;
    }
    function setState(s: SkinState | null): void { state = cleanState(s); syncControls(); redraw(true); }

    /* ═══ Storage ═══ */

    function loadList(): SavedSkin[] { try { return cleanList(localStorage.getItem(KEY)); } catch (e) { return []; } }
    function storeList(list: readonly SavedSkin[]): boolean {
        try {
            if (!list.length) localStorage.removeItem(KEY);
            else localStorage.setItem(KEY, JSON.stringify(list));
            return true;
        } catch (e) { return false; }
    }

    /* ═══ Loading ═══ */

    function checkTaint(im: HTMLImageElement): boolean {
        try {
            var c = document.createElement('canvas');
            c.width = c.height = 2;
            var ctx = context2d(c);
            ctx.drawImage(im, 0, 0, 2, 2);
            ctx.getImageData(0, 0, 1, 1);
            return false;
        } catch (e) { return true; }
    }
    function useImage(im: HTMLImageElement): void {
        img = im;
        tainted = checkTaint(im);
        state = cleanState();
        syncControls();
        if (tainted) setStatus('tainted', true);
        else setStatus('loaded', false, [(im.naturalWidth || im.width) + ' × ' + (im.naturalHeight || im.height)]);
        redraw(true);
    }
    function loadSrc(src: string): void {
        var seq = ++loadSeq;
        var local = /^(data|blob):/i.test(src);
        var tryLoad = function (cors: boolean): void {
            var im = new Image();
            if (cors) im.crossOrigin = 'anonymous';
            im.onload = function () { if (seq === loadSeq) useImage(im); };
            im.onerror = function () {
                if (seq !== loadSeq) return;
                if (cors) tryLoad(false);
                else { setStatus('loadFailed', true); }
            };
            im.src = src;
        };
        tryLoad(!local);
    }
    function loadUrl() {
        var u = validSrc(urlIn.value);
        if (!u) { setStatus('needHttps', true); return; }
        loadSrc(u);
    }
    function loadFile(f: File | null | undefined): void {
        if (!f) return;
        if (!/^image\//.test(f.type || '')) { setStatus('notAnImage', true); return; }
        if (f.size > MAX_FILE) { setStatus('fileTooLarge', true); return; }
        try { if (objUrl) URL.revokeObjectURL(objUrl); } catch (e) { }
        objUrl = URL.createObjectURL(f);
        loadSrc(objUrl);
    }

    /* ═══ Export ═══ */

    function download() {
        if (!img || tainted) return;
        var c = renderOut(EXPORT_SIZE), name = fileName(nameIn.value || 'Skinchecker');
        var save = function (href: string, revoke?: boolean): void {
            var a = document.createElement('a');
            a.href = href; a.download = name; a.rel = 'noopener';
            a.style.display = 'none';
            document.body.appendChild(a);
            a.click();
            setTimeout(function () { a.remove(); if (revoke) try { URL.revokeObjectURL(href); } catch (e) { } }, 1500);
        };
        try {
            if (c.toBlob) c.toBlob(function (b) { if (b) save(URL.createObjectURL(b), true); else save(c.toDataURL('image/png')); }, 'image/png');
            else save(c.toDataURL('image/png'));
        } catch (e) { setStatus('exportFailedTainted', true); }
    }
    function smallDataUrl() {
        for (var i = 0; i < SAVE_SIZES.length; i++) {
            var d = renderOut(SAVE_SIZES[i]).toDataURL('image/png');
            if (isPngDataUrl(d)) return d;
        }
        return '';
    }
    function keep() {
        if (!img || tainted) return;
        var d = '';
        try { d = smallDataUrl(); } catch (e) { setStatus('exportFailedTainted', true); return; }
        if (!d) { setStatus('storageFull', true); return; }
        var list = addToList(loadList(), { n: nameIn.value || lmT('site.skins.skinchecker.defaultName'), d: d, t: Date.now() });
        if (storeList(list)) { setStatus('kept'); }
        else { setStatus('storageFull', true); }
        renderList();
    }
    function copyDataUrl() {
        if (!img || tainted) return;
        var d = '';
        try { d = smallDataUrl(); } catch (e) { setStatus('exportFailed', true); return; }
        var ok = function () { setStatus('dataUrlCopied'); };
        var bad = function () { setStatus('copyBlocked', true); };
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(d).then(ok, bad);
            else bad();
        } catch (e) { bad(); }
    }

    /* ═══ Saved list ═══ */

    function renderList() {
        listEl.innerHTML = '';
        var list = loadList();
        if (!list.length) {
            var empty = document.createElement('div');
            empty.className = 'status';
            empty.setAttribute('data-i18n', 'site.skins.skinchecker.nothingKeptYet');
            empty.textContent = lmT('site.skins.skinchecker.nothingKeptYet');
            listEl.appendChild(empty);
            return;
        }
        list.forEach(function (e, i) {
            var it = document.createElement('div');
            it.className = 'saved-item';
            var im = document.createElement('img');
            im.alt = e.n; im.setAttribute('data-i18n-title', 'site.skins.skinchecker.openInEditor'); im.title = lmT('site.skins.skinchecker.openInEditor'); im.src = e.d;
            im.addEventListener('click', function () { nameIn.value = e.n; loadSrc(e.d); });
            it.appendChild(im);
            var sp = document.createElement('span');
            sp.textContent = e.n;
            it.appendChild(sp);
            var del = document.createElement('button');
            del.className = 'btn';
            del.setAttribute('data-i18n', 'site.skins.skinchecker.delete');
            del.textContent = lmT('site.skins.skinchecker.delete');
            del.style.fontSize = '11px';
            del.style.padding = '2px 6px';
            del.style.minHeight = '24px';
            del.addEventListener('click', function () {
                var l = loadList(); l.splice(i, 1); storeList(l); renderList();
            });
            it.appendChild(del);
            listEl.appendChild(it);
        });
    }

    /* ═══ Pointer: drag to move, wheel / pinch to zoom ═══ */

    function onDown(e: PointerEvent): void {
        if (!img) return;
        pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
        try { edCv.setPointerCapture(e.pointerId); } catch (er) { }
        var ids = Object.keys(pointers);
        if (ids.length === 2) {
            var a = pointers[ids[0]], b = pointers[ids[1]];
            if (!a || !b) return;
            pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom: state.zoom };
        }
        e.preventDefault();
    }
    function onMove(e: PointerEvent): void {
        var p = pointers[e.pointerId];
        if (!p || !img) return;
        var ids = Object.keys(pointers);
        if (ids.length >= 2 && pinch) {
            p.x = e.clientX; p.y = e.clientY;
            var a = pointers[ids[0]], b = pointers[ids[1]];
            if (!a || !b) return;
            var d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
            setState({ x: state.x, y: state.y, rot: state.rot, zoom: pinch.zoom * d / pinch.d });
        } else {
            var dia = edSize() * 0.82;
            var nx = state.x + (e.clientX - p.x) / dia, ny = state.y + (e.clientY - p.y) / dia;
            p.x = e.clientX; p.y = e.clientY;
            setState({ x: nx, y: ny, rot: state.rot, zoom: state.zoom });
        }
        e.preventDefault();
    }
    function onUp(e: PointerEvent): void {
        delete pointers[e.pointerId];
        if (Object.keys(pointers).length < 2) pinch = null;
    }
    function onWheel(e: WheelEvent): void {
        if (!img) return;
        e.preventDefault();
        setState({ x: state.x, y: state.y, rot: state.rot, zoom: state.zoom * Math.exp(-clamp(e.deltaY, -200, 200, 0) * 0.0015) });
    }

    /* ═══ Events ═══ */

    edCv.addEventListener('pointerdown', onDown);
    edCv.addEventListener('pointermove', onMove);
    edCv.addEventListener('pointerup', onUp);
    edCv.addEventListener('pointercancel', onUp);
    edCv.addEventListener('wheel', onWheel, { passive: false });

    urlIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') loadUrl(); });
    requiredElement('load-btn', HTMLButtonElement).addEventListener('click', loadUrl);
    requiredElement('file-btn', HTMLButtonElement).addEventListener('click', function () { fileIn.click(); });
    fileIn.addEventListener('change', function () { loadFile(fileIn.files && fileIn.files[0]); fileIn.value = ''; });

    zoomIn.addEventListener('input', function () { setState({ x: state.x, y: state.y, rot: state.rot, zoom: Number(zoomIn.value) / 100 }); });
    rotIn.addEventListener('input', function () { setState({ x: state.x, y: state.y, zoom: state.zoom, rot: Number(rotIn.value) }); });
    requiredElement('rot-left', HTMLButtonElement).addEventListener('click', function () { setState({ x: state.x, y: state.y, zoom: state.zoom, rot: state.rot - 90 }); });
    requiredElement('rot-right', HTMLButtonElement).addEventListener('click', function () { setState({ x: state.x, y: state.y, zoom: state.zoom, rot: state.rot + 90 }); });
    requiredElement('reset-btn', HTMLButtonElement).addEventListener('click', function () { setState(null); });

    nameIn.addEventListener('input', function () { redraw(false); });
    colorSel.addEventListener('change', function () { redraw(false); });

    dlBtn.addEventListener('click', download);
    keepBtn.addEventListener('click', keep);
    copyBtn.addEventListener('click', copyDataUrl);

    window.addEventListener('resize', function () { redraw(false); });
    /* the hint drawn on the empty editor follows the language */
    if (window.LMi18n) LMi18n.onChange(function () { redraw(false); });

    /* ═══ URL param: ?skin=... preloads ═══ */
    try {
        var params = new URLSearchParams(window.location.search);
        var skinParam = params.get('skin') || params.get('url');
        if (skinParam && validSrc(skinParam)) {
            urlIn.value = skinParam;
            loadSrc(skinParam);
        }
    } catch (e) { }

    /* ═══ Init ═══ */
    renderList();
    syncControls();
    redraw(true);
})();
