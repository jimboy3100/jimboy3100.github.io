/* Native source of the public skin checker inline region. Preserve existing behavior. */
(function () {
    'use strict';

    interface SkinState {
        x: number;
        y: number;
        zoom: number;
        rot: number;
        flipX?: boolean;
        flipY?: boolean;
        brightness?: number;
        contrast?: number;
        saturation?: number;
        background?: string;
        borderColor?: string;
        borderWidth?: number;
        overlayText?: string;
        overlayColor?: string;
        overlaySize?: number;
        overlayY?: number;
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
    interface SkinPinch { d: number; start: SkinState; anchor: SkinPoint; }
    type SkinSource = HTMLImageElement | HTMLVideoElement;
    type SkinMode = 'image' | 'video';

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
    var MAX_PIXELS = 24 * 1024 * 1024;
    var MAX_SIDE = 8192;
    var LOAD_TIMEOUT = 15000;
    var MAX_HISTORY = 30;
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
    function hexColor(value: unknown, fallback: string): string {
        return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
    }
    function cleanState(raw?: unknown): SkinState {
        var s = record(raw);
        return { x: clamp(s.x, -2, 2, 0), y: clamp(s.y, -2, 2, 0), zoom: clamp(s.zoom, ZOOM_MIN, ZOOM_MAX, 1), rot: normRot(s.rot || 0), flipX: s.flipX === true, flipY: s.flipY === true, brightness: clamp(s.brightness, 0, 200, 100), contrast: clamp(s.contrast, 0, 200, 100), saturation: clamp(s.saturation, 0, 200, 100), background: hexColor(s.background, ''), borderColor: hexColor(s.borderColor, '#ffffff'), borderWidth: clamp(s.borderWidth, 0, 12, 0), overlayText: cleanName(s.overlayText), overlayColor: hexColor(s.overlayColor, '#ffffff'), overlaySize: clamp(s.overlaySize, 5, 40, 16), overlayY: clamp(s.overlayY, -35, 35, 20) };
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
    function cleanName(n: unknown): string { return Array.from(String(n == null ? '' : n).replace(/[\u0000-\u001f\u007f<>]/g, '').trim()).slice(0, 40).join(''); }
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
        if (u.length > Math.ceil(MAX_FILE * 4 / 3) + 128) return '';
        if (/^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(u)) return u;
        if (u.length > 8192 || /\s/.test(u)) return '';
        try { var parsed = new URL(u); return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password && !!parsed.hostname ? parsed.href : ''; } catch (_) { return ''; }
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

    var img: SkinSource | null = null;
    var loading = false;
    var activeCleanup: (() => void) | null = null;
    var activeObjectUrl: string | null = null;
    var currentSource = '';
    var loadStarted = 0;
    var history: SkinState[] = [];
    var future: SkinState[] = [];
    var gestureStart: SkinState | null = null;
    var dirtyEditor = true;
    var motionFrame = 0;
    var webglResult = 'Not tested';
    var resolvedSource = '';
    var resolverKind = '';
    var loadDuration = 0;
    var dbReady: Promise<IDBDatabase | null> | null = null;
    var listGeneration = 0;
    var thumbnailUrls: string[] = [];
    var saving = false;
    var tainted = false, state = cleanState();
    var outCache: HTMLCanvasElement | null = null;
    var cropDirty = true;
    var lastMotionTime = -1;
    var drawQueued = false;
    var pointers: Record<string, SkinPoint | undefined> = {};
    var pinch: SkinPinch | null = null;
    var loadSeq = 0;
    var resolutionIn = requiredElement('export-size', HTMLSelectElement);
    var formatIn = requiredElement('export-format', HTMLSelectElement);
    var modeIn = requiredElement('source-mode', HTMLSelectElement);
    var diagnostics = requiredElement('skin-diagnostics', HTMLElement);
    var cancelBtn = requiredElement('cancel-load', HTMLButtonElement);
    var undoBtn = requiredElement('undo-btn', HTMLButtonElement);
    var redoBtn = requiredElement('redo-btn', HTMLButtonElement);
    var videoControls = requiredElement('video-controls', HTMLElement);
    var seekIn = requiredElement('video-seek', HTMLInputElement);
    var videoBtn = requiredElement('video-play', HTMLButtonElement);
    var nameToggle = requiredElement('preview-name', HTMLInputElement);
    var massToggle = requiredElement('preview-mass', HTMLInputElement);
    var lightToggle = requiredElement('preview-light', HTMLInputElement);
    var customMass = requiredElement('preview-custom-mass', HTMLInputElement);
    var brightnessIn = requiredElement('brightness-range', HTMLInputElement);
    var contrastIn = requiredElement('contrast-range', HTMLInputElement);
    var saturationIn = requiredElement('saturation-range', HTMLInputElement);
    var searchIn = requiredElement('saved-search', HTMLInputElement);
    var copyLinkBtn = requiredElement('copy-source-url', HTMLButtonElement);
    var transparencyToggle = requiredElement('editor-transparency', HTMLInputElement);
    var backgroundToggle = requiredElement('skin-background-enabled', HTMLInputElement);
    var backgroundIn = requiredElement('skin-background-color', HTMLInputElement);
    var borderIn = requiredElement('skin-border-width', HTMLInputElement);
    var borderColorIn = requiredElement('skin-border-color', HTMLInputElement);
    var overlayIn = requiredElement('skin-overlay-text', HTMLInputElement);
    var overlayColorIn = requiredElement('skin-overlay-color', HTMLInputElement);
    var overlaySizeIn = requiredElement('skin-overlay-size', HTMLInputElement);
    var overlayYIn = requiredElement('skin-overlay-y', HTMLInputElement);
    var previewSplit = requiredElement('preview-split', HTMLSelectElement);
    var previewGrid = requiredElement('preview-grid', HTMLInputElement);
    var previewFood = requiredElement('preview-food', HTMLInputElement);
    var previewRing = requiredElement('preview-ring', HTMLInputElement);
    var previewOpacity = requiredElement('preview-opacity', HTMLInputElement);
    var beforeToggle = requiredElement('editor-before', HTMLInputElement);
    var beforeState: SkinState | null = null;
    function dimensions(source: SkinSource): SkinPoint {
        return source instanceof HTMLVideoElement ? { x: source.videoWidth, y: source.videoHeight } : { x: source.naturalWidth, y: source.naturalHeight };
    }
    function sourceWithinBudget(source: SkinSource): boolean {
        var d = dimensions(source);
        return d.x > 0 && d.y > 0 && d.x <= MAX_SIDE && d.y <= MAX_SIDE && d.x * d.y <= MAX_PIXELS;
    }
    function note(message: string, warning = false): void { setStatus('', warning); statusEl.textContent = message; }
    function studioText(key: string): string { return lmT('site.skins.skinchecker.' + key); } /* i18n-ok: local keys defined in site-skins-skinchecker.json */
    function videoLabel(key: 'play' | 'pause'): void { videoBtn.setAttribute('data-i18n', 'site.skins.skinchecker.' + key); videoBtn.textContent = studioText(key); }
    function showDiagnostics(): void {
        if (!img) { var key = loading ? 'loading' : 'noSource'; diagnostics.setAttribute('data-i18n', 'site.skins.skinchecker.' + key); diagnostics.textContent = studioText(key); return; }
        diagnostics.removeAttribute('data-i18n');
        var d = dimensions(img);
        var mode = img instanceof HTMLVideoElement ? 'Video' : 'Image';
        diagnostics.textContent = [mode + ' · ' + d.x + ' × ' + d.y, /^(blob|data):/.test(currentSource) ? 'Local source' : 'Remote source', 'Resolver: ' + (resolverKind || 'direct') + (resolvedSource && resolvedSource !== currentSource ? ' (alternative candidate)' : ''), 'CORS / export: ' + (tainted ? 'blocked' : 'available'), 'WebGL texture: ' + webglResult, 'Load time: ' + loadDuration + ' ms', 'Live game: not verified'].join('\n');
    }
    function releaseSource(source: SkinSource | null): void {
        if (source instanceof HTMLVideoElement) { source.pause(); source.removeAttribute('src'); source.load(); }
    }
    function revoke(url: string | null): void { if (url) URL.revokeObjectURL(url); }
    function stopMotion(): void { if (motionFrame) cancelAnimationFrame(motionFrame); motionFrame = 0; lastMotionTime = -1; }
    function scheduleMotion(): void {
        if (motionFrame || document.hidden || !(img instanceof HTMLVideoElement) || img.paused) return;
        motionFrame = requestAnimationFrame(function () {
            motionFrame = 0;
            if (!(img instanceof HTMLVideoElement) || img.paused || document.hidden) return;
            if (img.currentTime !== lastMotionTime) { lastMotionTime = img.currentTime; seekIn.value = String(img.currentTime); redraw(true); }
            scheduleMotion();
        });
    }

    function edSize() {
        var w = edCv.parentElement?.clientWidth || window.innerWidth || 920;
        return Math.max(120, Math.min(540, w, (window.innerWidth || 920) - 32));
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

    function drawImageAt(ctx: CanvasRenderingContext2D, out: number, editState = state): void {
        var source = img;
        if (!source) return;
        var dim = dimensions(source);
        var tr = transform(editState, dim.x, dim.y, out);
        ctx.save();
        ctx.translate(tr.tx, tr.ty);
        ctx.rotate(tr.rad);
        ctx.scale(tr.scale * (editState.flipX ? -1 : 1), tr.scale * (editState.flipY ? -1 : 1));
        if ('filter' in ctx) ctx.filter = 'brightness(' + editState.brightness + '%) contrast(' + editState.contrast + '%) saturate(' + editState.saturation + '%)';
        ctx.imageSmoothingEnabled = true;
        if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
        var w = dim.x, h = dim.y;
        try { ctx.drawImage(source, -w / 2, -h / 2, w, h); } finally { ctx.restore(); }
    }
    // Artwork effects use normalized crop coordinates and are shared by editor, preview,
    // saved crops and export. The preview-only game decorations never enter this path.
    function drawArtwork(ctx: CanvasRenderingContext2D, out: number, editState = state): void {
        if (!img) return;
        ctx.save();
        try {
            ctx.beginPath(); ctx.arc(out / 2, out / 2, out / 2, 0, Math.PI * 2); ctx.clip();
            if (editState.background) { ctx.fillStyle = editState.background; ctx.fillRect(0, 0, out, out); }
            drawImageAt(ctx, out, editState);
            var border = clamp(editState.borderWidth, 0, 12, 0) * out / 100;
            if (border > 0) {
                ctx.beginPath(); ctx.arc(out / 2, out / 2, (out - border) / 2, 0, Math.PI * 2);
                ctx.lineWidth = border; ctx.strokeStyle = editState.borderColor || '#ffffff'; ctx.stroke();
            }
            if (editState.overlayText) {
                var fs = clamp(editState.overlaySize, 5, 40, 16) * out / 100;
                var baseline = out * (0.5 + clamp(editState.overlayY, -35, 35, 20) / 100);
                ctx.font = '700 ' + fs + 'px Segoe UI, Ubuntu, sans-serif';
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
                ctx.lineWidth = Math.max(1, fs * 0.12); ctx.strokeStyle = '#000000'; ctx.fillStyle = editState.overlayColor || '#ffffff';
                var half = out / 2, edge = Math.abs(baseline - half) + fs * 0.65;
                var width = Math.max(1, 2 * Math.sqrt(Math.max(0, half * half - edge * edge)) - border * 2 - fs * 0.15);
                ctx.strokeText(editState.overlayText, half, baseline, width);
                ctx.fillText(editState.overlayText, half, baseline, width);
            }
        } finally { ctx.restore(); }
    }
    function renderOut(size: number, reusable?: HTMLCanvasElement | null): HTMLCanvasElement {
        var c = reusable || document.createElement('canvas');
        if (c.width !== size || c.height !== size) c.width = c.height = size;
        var ctx = context2d(c);
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, size, size);
        if (!img) return c;
        drawArtwork(ctx, size);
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
        if (transparencyToggle.checked) {
            var step = 12;
            for (var y = 0; y < css; y += step) for (var x = 0; x < css; x += step) {
                ctx.fillStyle = (x / step + y / step) % 2 ? '#999' : '#ddd'; ctx.fillRect(x, y, step, step);
            }
        }
        var dia = css * 0.82, off = (css - dia) / 2;
        if (img) {
            ctx.save();
            ctx.translate(off, off);
            var shownState = beforeToggle.checked ? (beforeState || cleanState()) : state;
            ctx.globalAlpha = 0.35;
            drawImageAt(ctx, dia, shownState);
            ctx.globalAlpha = 1;
            drawArtwork(ctx, dia, shownState);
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
        var cellColor = colorSel.value;
        var chosen = clamp(customMass.value, 0, 100000, 0);
        var split = Number(previewSplit.value);
        if (split !== 2 && split !== 4 && split !== 8 && split !== 16) split = 1;
        var total = chosen > 0 ? chosen : 2500;
        var previews = split > 1 ? Array.from({ length: split }, function () { return { size: Math.sqrt(total * 100 / split), r: split >= 8 ? 25 : split === 4 ? 34 : 50 }; }) : chosen > 0 ? [{ size: Math.sqrt(chosen * 100), r: 68 }] : PREVIEW;
        var gap = 14, w = gap, h = 0;
        var columns = split > 1 ? Math.min(split, 4) : previews.length;
        var rowHeight = Math.max(...previews.map(function (p) { return p.r * 2; })) + gap;
        previews.slice(0, columns).forEach(function (p) { w += p.r * 2 + gap; });
        h = Math.ceil(previews.length / columns) * rowHeight + gap;
        var dpr = Math.min(3, window.devicePixelRatio || 1);
        if (pvCv.width !== Math.round(w * dpr) || pvCv.height !== Math.round(h * dpr)) { pvCv.width = Math.round(w * dpr); pvCv.height = Math.round(h * dpr); }
        pvCv.style.width = w + 'px'; pvCv.style.height = 'auto'; pvCv.style.aspectRatio = w + ' / ' + h;
        var ctx = context2d(pvCv);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = lightToggle.checked ? '#e5e7eb' : '#000a11';
        ctx.fillRect(0, 0, w, h);
        if (previewGrid.checked) {
            ctx.strokeStyle = lightToggle.checked ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.09)'; ctx.lineWidth = 1;
            ctx.beginPath();
            for (var gx = 0; gx < w; gx += 24) { ctx.moveTo(gx + 0.5, 0); ctx.lineTo(gx + 0.5, h); }
            for (var gy = 0; gy < h; gy += 24) { ctx.moveTo(0, gy + 0.5); ctx.lineTo(w, gy + 0.5); }
            ctx.stroke();
        }
        if (previewFood.checked) {
            var foodColors = ['#e87983', '#5bc0eb', '#75c979', '#e7c356'];
            for (var fi = 0; fi < 60; fi++) {
                ctx.beginPath(); ctx.arc((fi * 67 + 13) % w, (fi * 41 + 17) % h, 1.8, 0, Math.PI * 2);
                ctx.fillStyle = foodColors[fi % foodColors.length]; ctx.fill();
            }
        }
        if (img && (cropDirty || !outCache)) { outCache = renderOut(256, outCache); cropDirty = false; }
        if (!img) outCache = null;
        var x = gap;
        previews.forEach(function (p, index) {
            if (index % columns === 0) x = gap;
            var k = p.r / p.size, cx = x + p.r, cy = gap / 2 + rowHeight * (Math.floor(index / columns) + 0.5);
            ctx.save();
            ctx.translate(cx, cy);
            ctx.scale(k, k);
            ctx.beginPath();
            ctx.arc(0, 0, p.size, 0, Math.PI * 2);
            if (cellColor) { ctx.fillStyle = cellColor; ctx.fill(); }
            if (outCache) { ctx.save(); ctx.globalAlpha = clamp(previewOpacity.value, 0, 100, 100) / 100; ctx.drawImage(outCache, -p.size, -p.size, p.size * 2, p.size * 2); ctx.restore(); }
            if (previewRing.checked) { ctx.beginPath(); ctx.arc(0, 0, p.size + 3 / k, 0, Math.PI * 2); ctx.lineWidth = 1.5 / k; ctx.strokeStyle = '#ff6565'; ctx.stroke(); }
            var lay = textLayout(p.size, { showName: nameToggle.checked, showMass: massToggle.checked, shortMass: true, nick: nick });
            if (lay.name) drawText(ctx, nick, lay.name, '#ffffff', '#000000');
            if (lay.massT) drawText(ctx, lay.massTxt, lay.massT, '#ffffff', '#000000');
            ctx.restore();
            x += p.r * 2 + gap;
        });
    }
    function redraw(full: boolean, editor = full): void {
        if (full) cropDirty = true;
        dirtyEditor = dirtyEditor || editor;
        if (drawQueued) return;
        drawQueued = true;
        var go = function () { drawQueued = false; var ed = dirtyEditor; dirtyEditor = false; if (ed) drawEditor(); drawPreview(); };
        if (window.requestAnimationFrame) window.requestAnimationFrame(go); else setTimeout(go, 16);
    }
    function syncControls() {
        zoomIn.value = String(Math.round(state.zoom * 100));
        rotIn.value = String(Math.round(state.rot));
        requiredElement("lm-zoom-value", HTMLOutputElement).value = zoomIn.value + "%";
        requiredElement("lm-rotation-value", HTMLOutputElement).value = rotIn.value + "\u00b0";
        brightnessIn.value = String(state.brightness);
        contrastIn.value = String(state.contrast);
        saturationIn.value = String(state.saturation);
        backgroundToggle.checked = !!state.background;
        if (state.background) backgroundIn.value = state.background;
        borderIn.value = String(state.borderWidth);
        borderColorIn.value = state.borderColor || '#ffffff';
        overlayIn.value = state.overlayText || '';
        overlayColorIn.value = state.overlayColor || '#ffffff';
        overlaySizeIn.value = String(state.overlaySize);
        overlayYIn.value = String(state.overlayY);
        undoBtn.disabled = loading || !history.length;
        redoBtn.disabled = loading || !future.length;
        cancelBtn.disabled = !loading;
        var dis = !img || tainted || loading;
        dlBtn.disabled = dis;
        keepBtn.disabled = dis || saving;
        copyBtn.disabled = dis;
        copyLinkBtn.disabled = loading || !/^https:\/\//i.test(currentSource);
    }
    function remember(previous: SkinState): void {
        if (JSON.stringify(previous) === JSON.stringify(state)) return;
        history.push(previous); if (history.length > MAX_HISTORY) history.shift(); future = []; syncControls();
    }
    function setState(s: SkinState | null, track = true): void {
        if (loading || !img) return;
        var previous = state; state = cleanState(s);
        if (track) remember(previous);
        syncControls(); redraw(true);
    }
    function edit(patch: Partial<SkinState>, track = true): void { setState({ ...state, ...patch }, track); }
    function undo(): void { if (loading) return; var prior = history.pop(); if (!prior) return; future.push(state); setState(prior, false); }
    function redo(): void { if (loading) return; var next = future.pop(); if (!next) return; history.push(state); setState(next, false); }
    function finishGesture(): void { if (gestureStart) remember(gestureStart); gestureStart = null; }
    function normalizedPoint(x: number, y: number): SkinPoint {
        var r = edCv.getBoundingClientRect(); var dia = r.width * 0.82 || 1;
        return { x: (x - r.left - r.width / 2) / dia, y: (y - r.top - r.height / 2) / dia };
    }
    function anchoredZoom(start: SkinState, targetZoom: number, anchor: SkinPoint, next: SkinPoint): void {
        var zoom = clamp(targetZoom, ZOOM_MIN, ZOOM_MAX, 1), ratio = zoom / start.zoom;
        setState({ ...start, zoom, x: next.x - (anchor.x - start.x) * ratio, y: next.y - (anchor.y - start.y) * ratio }, false);
    }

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

    function checkTaint(im: SkinSource): boolean {
        try {
            var c = document.createElement('canvas'); c.width = c.height = 2;
            var ctx = context2d(c); ctx.drawImage(im, 0, 0, 2, 2); ctx.getImageData(0, 0, 1, 1);
            return false;
        } catch (_) { return true; }
    }
    function cancelLoad(show = true): void {
        ++loadSeq;
        if (activeCleanup) activeCleanup();
        activeCleanup = null; loading = false; syncControls(); showDiagnostics();
        if (show) setStatus('cancelled');
    }
    function useImage(im: SkinSource, src: string, ownedUrl: string | null, networkUrl: string, kind: string): void {
        var previous = img; img = null; stopMotion(); releaseSource(previous); revoke(activeObjectUrl);
        img = im; activeObjectUrl = ownedUrl; currentSource = src; resolvedSource = networkUrl; resolverKind = kind; loadDuration = Math.round(performance.now() - loadStarted);
        outCache = null; cropDirty = true;
        tainted = checkTaint(im); state = cleanState(); history = []; future = []; gestureStart = null; pointers = {}; pinch = null;
        loading = false; webglResult = 'Not tested';
        beforeState = cleanState(); beforeToggle.checked = false;
        var d = dimensions(im);
        videoControls.hidden = !(im instanceof HTMLVideoElement);
        if (im instanceof HTMLVideoElement) {
            seekIn.max = String(Number.isFinite(im.duration) ? im.duration : 0); seekIn.value = '0'; videoLabel('play');
            im.addEventListener('play', function () { if (img === im) { videoLabel('pause'); scheduleMotion(); } });
            im.addEventListener('pause', function () { if (img === im) { videoLabel('play'); stopMotion(); redraw(true); } });
            im.addEventListener('seeked', function () { if (img === im) redraw(true); });
        }
        syncControls();
        if (tainted) setStatus('tainted', true);
        else setStatus('loaded', false, [d.x + ' × ' + d.y]);
        showDiagnostics();
        redraw(true);
    }
    function loadSrc(src: string, mode: SkinMode = 'image', ownedUrl: string | null = null, onCommit?: () => void): void {
        cancelLoad(false);
        var seq = ++loadSeq;
        loading = true; loadStarted = performance.now(); syncControls(); setStatus('loading'); showDiagnostics();
        var local = /^(data|blob):/i.test(src);
        var entry = local ? null : window.LMSkinResolver?.resolve(src);
        var urls = entry?.cands?.filter(function (u) { return /^https?:\/\//i.test(u); }) || [];
        if (!urls.length) urls = [src];
        urls = Array.from(new Set(urls)).slice(0, 3);
        var index = 0;
        var candidate: SkinSource | null = null;
        var timer = window.setTimeout(function () { if (seq === loadSeq) { cancelLoad(false); note('Loading timed out. Try again or open a local file.', true); } }, LOAD_TIMEOUT);
        function detach(source: SkinSource | null): void {
            if (!source) return;
            source.onload = null; source.onerror = null;
            if (source instanceof HTMLVideoElement) source.onloadeddata = null;
        }
        activeCleanup = function () { clearTimeout(timer); detach(candidate); releaseSource(candidate); if (candidate instanceof HTMLImageElement) candidate.removeAttribute('src'); revoke(ownedUrl); };
        function attempt(cors: boolean): void {
            if (seq !== loadSeq) return;
            var networkUrl = urls[index];
            var im: SkinSource = mode === 'video' ? document.createElement('video') : new Image(); candidate = im;
            if (cors) im.crossOrigin = 'anonymous';
            if (im instanceof HTMLVideoElement) { im.muted = true; im.loop = true; im.playsInline = true; im.preload = 'auto'; }
            function ready(): void {
                if (seq !== loadSeq) return;
                if (!sourceWithinBudget(im)) { cancelLoad(false); note('Image/video dimensions exceed the editor safety limit (24 megapixels, 8192 px per side).', true); return; }
                clearTimeout(timer); detach(im); activeCleanup = null;
                if (onCommit) onCommit();
                useImage(im, src, ownedUrl, networkUrl, entry?.kind || 'direct');
            }
            if (im instanceof HTMLVideoElement) im.onloadeddata = ready; else im.onload = ready;
            im.onerror = function () {
                if (seq !== loadSeq) return;
                detach(im); releaseSource(im);
                if (index + 1 < urls.length) { index++; attempt(cors); }
                else if (cors) { index = 0; attempt(false); }
                else { cancelLoad(false); setStatus('loadFailed', true); }
            };
            im.src = networkUrl;
        }
        attempt(!local);
    }
    function loadUrl(): void {
        var u = validSrc(urlIn.value);
        if (!u) { cancelLoad(false); setStatus('needHttps', true); return; }
        var mode = modeIn.value === 'video' || window.LMSkinResolver?.classify(u) === 'video' ? 'video' : 'image';
        modeIn.value = mode; loadSrc(u, mode);
    }
    function loadFile(f: File | null | undefined): void {
        if (!f) return;
        var video = /^video\//.test(f.type || '') || /\.(mp4|webm|mov|ogv)$/i.test(f.name);
        var image = /^image\//.test(f.type || '') || /\.(png|jpe?g|gif|webp|avif|bmp|ico)$/i.test(f.name);
        if (!video && !image) { setStatus('notAnImage', true); return; }
        if (f.size > MAX_FILE) { setStatus('fileTooLarge', true); return; }
        try {
            var objectUrl = URL.createObjectURL(f); modeIn.value = video ? 'video' : 'image';
            loadSrc(objectUrl, video ? 'video' : 'image', objectUrl, function () { urlIn.value = ''; });
        } catch (_) { setStatus('loadFailed', true); }
    }
    function checkWebGL(): void {
        if (!img || loading) return;
        if (tainted) { webglResult = 'Blocked by CORS'; showDiagnostics(); return; }
        var c = document.createElement('canvas'); c.width = c.height = 2;
        var gl = c.getContext('webgl');
        if (!gl) { webglResult = 'Unavailable'; showDiagnostics(); return; }
        var texture = gl.createTexture();
        try {
            if (!texture) throw new Error('Texture allocation failed');
            var d = dimensions(img);
            if (Math.max(d.x, d.y) > Number(gl.getParameter(gl.MAX_TEXTURE_SIZE))) { webglResult = 'Source exceeds device texture limit'; return; }
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
            webglResult = gl.getError() === gl.NO_ERROR ? 'Passed on this device' : 'Upload failed';
        } catch (_) { webglResult = 'Upload failed'; }
        finally { if (texture) gl.deleteTexture(texture); gl.getExtension('WEBGL_lose_context')?.loseContext(); showDiagnostics(); }
    }

    /* ═══ Export ═══ */

    function download() {
        if (!img || tainted || loading) return;
        var size = [128, 256, 512, 1024].includes(Number(resolutionIn.value)) ? Number(resolutionIn.value) : EXPORT_SIZE;
        var mime = formatIn.value === 'webp' ? 'image/webp' : 'image/png';
        var c = renderOut(size), name = fileName(nameIn.value || 'Skinchecker'), seq = loadSeq;
        var save = function (href: string, revoke?: boolean, actualType = 'image/png'): void {
            var a = document.createElement('a');
            a.href = href; a.download = actualType === 'image/webp' ? name.replace(/\.png$/, '.webp') : name; a.rel = 'noopener';
            a.style.display = 'none';
            document.body.appendChild(a);
            a.click();
            setTimeout(function () { a.remove(); if (revoke) try { URL.revokeObjectURL(href); } catch (e) { } }, 1500);
        };
        try {
            if (c.toBlob) c.toBlob(function (b) { if (b) { save(URL.createObjectURL(b), true, b.type); if (seq === loadSeq) note('Exported ' + size + ' × ' + size + ' · ' + Math.round(b.size / 1024) + ' KiB · ' + b.type); } else setStatus('exportFailed', true); }, mime, 0.9);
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
    function keepLegacy() {
        if (!img || tainted || loading) return;
        var d = '';
        try { d = smallDataUrl(); } catch (e) { setStatus('exportFailedTainted', true); return; }
        if (!d) { setStatus('storageFull', true); return; }
        var old = loadList();
        if (old.length >= MAX_SAVED && !old.some(function (item) { return item.d === d; })) { note('Saved skins are full. Delete an existing skin first.', true); return; }
        var list = addToList(old, { n: nameIn.value || lmT('site.skins.skinchecker.defaultName'), d: d, t: Date.now() });
        if (storeList(list)) { setStatus('kept'); }
        else { setStatus('storageFull', true); }
        renderList();
    }
    function copyDataUrl() {
        if (!img || tainted || loading) return;
        var d = '';
        try { d = smallDataUrl(); } catch (e) { setStatus('exportFailed', true); return; }
        if (!d) { setStatus('exportFailed', true); return; }
        var ok = function () { setStatus('dataUrlCopied'); };
        var bad = function () { setStatus('copyBlocked', true); };
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(d).then(ok, bad);
            else bad();
        } catch (e) { bad(); }
    }

    /* ═══ Saved list ═══ */

    function renderLegacyList() {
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
        list.forEach(function (e) {
            var it = document.createElement('div');
            it.className = 'saved-item';
            var im = document.createElement('img');
            im.alt = e.n; im.setAttribute('data-i18n-title', 'site.skins.skinchecker.openInEditor'); im.title = lmT('site.skins.skinchecker.openInEditor'); im.src = e.d;
            var open = document.createElement('button'); open.type = 'button'; open.className = 'saved-open'; open.setAttribute('aria-label', e.n);
            open.addEventListener('click', function () { loadSrc(e.d, 'image', null, function () { nameIn.value = e.n; urlIn.value = ''; modeIn.value = 'image'; }); });
            open.appendChild(im); it.appendChild(open);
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
                var l = loadList().filter(function (item) { return item.d !== e.d; }); if (!storeList(l)) setStatus('storageFull', true); renderList();
            });
            it.appendChild(del);
            listEl.appendChild(it);
        });
    }

    /* IndexedDB is the preferred local collection; the legacy list is retained as a fallback. */
    interface StudioSkin {
        id: string;
        n: string;
        image: Blob;
        thumbnail: Blob;
        t: number;
        favorite: boolean;
    }
    var DB_COUNT = 50;
    var DB_BYTES = 50 * 1024 * 1024;
    function openCollection(): Promise<IDBDatabase | null> {
        if (dbReady) return dbReady;
        dbReady = new Promise(function (resolve) {
            var settled = false;
            var timer = window.setTimeout(function () { if (!settled) { settled = true; resolve(null); } }, 3000);
            function finish(db: IDBDatabase | null): void {
                if (settled) { if (db) db.close(); return; }
                settled = true; clearTimeout(timer); resolve(db);
            }
            try {
                var request = indexedDB.open('lmSkinStudio', 1);
                request.onupgradeneeded = function () {
                    var db = request.result;
                    if (!db.objectStoreNames.contains('skins')) db.createObjectStore('skins', { keyPath: 'id' });
                    if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
                };
                request.onerror = function () { finish(null); };
                request.onblocked = function () { finish(null); };
                request.onsuccess = function () {
                    var db = request.result;
                    db.onversionchange = function () { db.close(); dbReady = null; };
                    migrateLegacy(db).then(function () { finish(db); }, function () { db.close(); finish(null); });
                };
            } catch (_) { finish(null); }
        });
        return dbReady;
    }
    function dataBlob(value: string): Blob {
        var encoded = value.slice(value.indexOf(',') + 1);
        var bytes = atob(encoded), data = new Uint8Array(bytes.length);
        for (var i = 0; i < bytes.length; i++) data[i] = bytes.charCodeAt(i);
        return new Blob([data], { type: 'image/png' });
    }
    async function migrateLegacy(db: IDBDatabase): Promise<void> {
        var raw: string | null;
        try { raw = localStorage.getItem(KEY); } catch (_) { return; }
        if (!raw) return;
        var list = cleanList(raw);
        if (!list.length) return;
        var records = await Promise.all(list.map(async function (item) {
            var bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(item.d));
            var hash = Array.from(new Uint8Array(bytes)).map(function (v) { return v.toString(16).padStart(2, '0'); }).join('');
            var blob = dataBlob(item.d);
            return { id: 'legacy-' + hash, n: item.n, image: blob, thumbnail: blob, t: item.t, favorite: false } satisfies StudioSkin;
        }));
        await new Promise<void>(function (resolve, reject) {
            try {
                var tx = db.transaction('skins', 'readwrite'), store = tx.objectStore('skins');
                tx.oncomplete = function () { resolve(); };
                tx.onerror = tx.onabort = function () { reject(new Error('Skin collection migration failed')); };
                var request = store.getAll();
                request.onsuccess = function () {
                    var existing = request.result as StudioSkin[];
                    var ids = new Set(existing.map(function (item) { return item.id; }));
                    var fresh = records.filter(function (item) { return !ids.has(item.id); });
                    var bytes = existing.concat(fresh).reduce(function (n, item) { return n + item.image.size + item.thumbnail.size; }, 0);
                    if (existing.length + fresh.length > DB_COUNT || bytes > DB_BYTES) { tx.abort(); return; }
                    fresh.forEach(function (item) { store.put(item); });
                };
            } catch (e) { reject(e); }
        });
        // Do not discard the old list until the durable transaction completed, and
        // never remove a concurrent edit made by an older tab.
        try { if (localStorage.getItem(KEY) === raw) localStorage.removeItem(KEY); } catch (_) { }
    }
    function readCollection(db: IDBDatabase): Promise<StudioSkin[]> {
        return new Promise(function (resolve, reject) {
            try {
                var tx = db.transaction('skins', 'readonly'), req = tx.objectStore('skins').getAll();
                req.onsuccess = function () { resolve((req.result as StudioSkin[]).filter(function (r) { return typeof r.id === 'string' && typeof r.n === 'string' && r.image instanceof Blob && r.thumbnail instanceof Blob; })); };
                req.onerror = function () { reject(req.error); };
            } catch (e) { reject(e); }
        });
    }
    function putCollection(db: IDBDatabase, item: StudioSkin): Promise<void> {
        return new Promise(function (resolve, reject) {
            try {
                var tx = db.transaction('skins', 'readwrite'), store = tx.objectStore('skins');
                var reason = 'Skin collection write failed';
                tx.oncomplete = function () { resolve(); };
                tx.onerror = tx.onabort = function () { reject(new Error(reason)); };
                var request = store.getAll();
                request.onsuccess = function () {
                    var rest = (request.result as StudioSkin[]).filter(function (r) { return r.id !== item.id; });
                    var bytes = rest.reduce(function (n, r) { return n + r.image.size + r.thumbnail.size; }, item.image.size + item.thumbnail.size);
                    if (rest.length >= DB_COUNT || bytes > DB_BYTES) { reason = 'Skin collection is full. Delete a skin first.'; tx.abort(); return; }
                    store.put(item);
                };
            } catch (e) { reject(e); }
        });
    }
    function removeCollection(db: IDBDatabase, id: string): Promise<void> {
        return new Promise(function (resolve, reject) {
            try {
                var tx = db.transaction('skins', 'readwrite');
                tx.oncomplete = function () { resolve(); };
                tx.onerror = tx.onabort = function () { reject(tx.error); };
                tx.objectStore('skins').delete(id);
            } catch (e) { reject(e); }
        });
    }
    function encodePng(canvas: HTMLCanvasElement): Promise<Blob> {
        return new Promise(function (resolve, reject) {
            try { canvas.toBlob(function (blob) { if (blob) resolve(blob); else reject(new Error('Image encoding failed')); }, 'image/png'); }
            catch (e) { reject(e); }
        });
    }
    function newSkinId(): string {
        if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
        var bytes = crypto.getRandomValues(new Uint8Array(16));
        return Array.from(bytes).map(function (v) { return v.toString(16).padStart(2, '0'); }).join('');
    }
    async function keep(): Promise<void> {
        if (!img || tainted || loading || saving) return;
        saving = true; syncControls();
        try {
            var db = await openCollection();
            if (!db) { keepLegacy(); return; }
            if (!img || tainted || loading) return;
            var seq = loadSeq, nick = cleanName(nameIn.value) || lmT('site.skins.skinchecker.defaultName');
            var size = [128, 256, 512, 1024].includes(Number(resolutionIn.value)) ? Number(resolutionIn.value) : EXPORT_SIZE;
            var canvas = renderOut(size), thumb = document.createElement('canvas');
            thumb.width = thumb.height = 96; context2d(thumb).drawImage(canvas, 0, 0, 96, 96);
            var results = await Promise.all([encodePng(canvas), encodePng(thumb)]);
            await putCollection(db, { id: newSkinId(), n: nick, image: results[0], thumbnail: results[1], t: Date.now(), favorite: false });
            if (seq === loadSeq) setStatus('kept');
            renderList();
        } catch (_) { setStatus('storageFull', true); }
        finally { saving = false; syncControls(); }
    }
    function clearThumbnailUrls(): void {
        thumbnailUrls.forEach(function (url) { URL.revokeObjectURL(url); }); thumbnailUrls = [];
    }
    function itemAction(parent: HTMLElement, label: string, run: () => void): void {
        var button = document.createElement('button'); button.type = 'button'; button.className = 'btn studio-saved-action'; button.textContent = label;
        button.addEventListener('click', run); parent.appendChild(button);
    }
    function downloadSaved(item: StudioSkin): void {
        var url = URL.createObjectURL(item.image), link = document.createElement('a');
        link.href = url; link.download = fileName(item.n); link.style.display = 'none'; document.body.appendChild(link);
        link.click(); link.remove(); window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    }
    function renderList(): void {
        var gen = ++listGeneration;
        openCollection().then(async function (db) {
            if (gen !== listGeneration) return;
            if (!db) { clearThumbnailUrls(); renderLegacyList(); return; }
            var items: StudioSkin[];
            try { items = await readCollection(db); }
            catch (_) { if (gen === listGeneration) { clearThumbnailUrls(); renderLegacyList(); } return; }
            if (gen !== listGeneration) return;
            clearThumbnailUrls(); listEl.textContent = '';
            var query = searchIn.value.trim().toLocaleLowerCase();
            items = items.filter(function (r) { return !query || r.n.toLocaleLowerCase().includes(query); });
            items.sort(function (a, b) { return Number(b.favorite) - Number(a.favorite) || b.t - a.t; });
            if (!items.length) { listEl.textContent = query ? studioText('noMatches') : lmT('site.skins.skinchecker.nothingKeptYet'); return; }
            items.forEach(function (item) {
                var card = document.createElement('div'); card.className = 'studio-saved-card';
                var button = document.createElement('button'); button.type = 'button'; button.className = 'saved-open'; button.setAttribute('aria-label', item.n);
                var preview = document.createElement('img'); preview.alt = item.n; preview.width = preview.height = 56;
                var url = URL.createObjectURL(item.thumbnail); thumbnailUrls.push(url); preview.src = url;
                button.appendChild(preview); card.appendChild(button);
                button.addEventListener('click', function () {
                    var src = URL.createObjectURL(item.image);
                    loadSrc(src, 'image', src, function () { nameIn.value = item.n; urlIn.value = ''; modeIn.value = 'image'; });
                });
                var title = document.createElement('span'); title.textContent = item.n; card.appendChild(title);
                var actions = document.createElement('div'); actions.className = 'studio-saved-actions'; card.appendChild(actions);
                function reportFailure(): void { setStatus('storageFull', true); }
                itemAction(actions, studioText(item.favorite ? 'unfavorite' : 'favorite'), function () { putCollection(db, { ...item, favorite: !item.favorite }).then(renderList, reportFailure); });
                itemAction(actions, studioText('rename'), function () {
                    var result = window.prompt('Skin name', item.n); if (result === null) return;
                    var name = cleanName(result); if (name) putCollection(db, { ...item, n: name }).then(renderList, reportFailure);
                });
                itemAction(actions, studioText('duplicate'), function () { putCollection(db, { ...item, id: newSkinId(), t: Date.now() }).then(renderList, reportFailure); });
                itemAction(actions, studioText('downloadSkin'), function () { downloadSaved(item); });
                itemAction(actions, lmT('site.skins.skinchecker.delete'), function () {
                    if (window.confirm('Delete this saved skin?')) removeCollection(db, item.id).then(renderList, reportFailure);
                });
                listEl.appendChild(card);
            });
        }).catch(function () { if (gen === listGeneration) { clearThumbnailUrls(); renderLegacyList(); } });
    }

    /* ═══ Pointer: drag to move, wheel / pinch to zoom ═══ */

    function onDown(e: PointerEvent): void {
        if (!img || loading || (e.pointerType === 'mouse' && e.button !== 0) || Object.keys(pointers).length >= 2) return;
        if (!Object.keys(pointers).length) gestureStart = state;
        pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
        try { edCv.setPointerCapture(e.pointerId); } catch (er) { }
        var ids = Object.keys(pointers);
        if (ids.length === 2) {
            var a = pointers[ids[0]], b = pointers[ids[1]];
            if (!a || !b) return;
            pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, start: state, anchor: normalizedPoint((a.x + b.x) / 2, (a.y + b.y) / 2) };
        }
        e.preventDefault();
    }
    function onMove(e: PointerEvent): void {
        var p = pointers[e.pointerId];
        if (!p || !img || loading) return;
        var ids = Object.keys(pointers);
        if (ids.length >= 2 && pinch) {
            p.x = e.clientX; p.y = e.clientY;
            var a = pointers[ids[0]], b = pointers[ids[1]];
            if (!a || !b) return;
            var d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
            anchoredZoom(pinch.start, pinch.start.zoom * d / pinch.d, pinch.anchor, normalizedPoint((a.x + b.x) / 2, (a.y + b.y) / 2));
        } else {
            var dia = (edCv.getBoundingClientRect().width || edSize()) * 0.82;
            var nx = state.x + (e.clientX - p.x) / dia, ny = state.y + (e.clientY - p.y) / dia;
            p.x = e.clientX; p.y = e.clientY;
            edit({ x: nx, y: ny }, false);
        }
        e.preventDefault();
    }
    function onUp(e: PointerEvent): void {
        delete pointers[e.pointerId];
        if (Object.keys(pointers).length < 2) pinch = null;
        if (!Object.keys(pointers).length) finishGesture();
    }
    function onWheel(e: WheelEvent): void {
        if (!img || loading) return;
        e.preventDefault();
        var previous = state, point = normalizedPoint(e.clientX, e.clientY);
        var delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 200 : 1);
        anchoredZoom(state, state.zoom * Math.exp(-clamp(delta, -200, 200, 0) * 0.0015), point, point); remember(previous);
    }

    /* ═══ Events ═══ */

    edCv.addEventListener('pointerdown', onDown);
    edCv.addEventListener('pointermove', onMove);
    edCv.addEventListener('pointerup', onUp);
    edCv.addEventListener('pointercancel', onUp);
    edCv.addEventListener('lostpointercapture', onUp);
    edCv.addEventListener('wheel', onWheel, { passive: false });

    urlIn.addEventListener('keydown', function (e) { if (e.key === 'Enter') loadUrl(); });
    requiredElement('load-btn', HTMLButtonElement).addEventListener('click', loadUrl);
    requiredElement('file-btn', HTMLButtonElement).addEventListener('click', function () { fileIn.click(); });
    fileIn.addEventListener('change', function () { loadFile(fileIn.files && fileIn.files[0]); fileIn.value = ''; });

    zoomIn.addEventListener('input', function () { edit({ zoom: Number(zoomIn.value) / 100 }, false); });
    rotIn.addEventListener('input', function () { edit({ rot: Number(rotIn.value) }, false); });
    requiredElement('rot-left', HTMLButtonElement).addEventListener('click', function () { edit({ rot: state.rot - 90 }); });
    requiredElement('rot-right', HTMLButtonElement).addEventListener('click', function () { edit({ rot: state.rot + 90 }); });
    requiredElement('reset-btn', HTMLButtonElement).addEventListener('click', function () { setState(null); });

    nameIn.addEventListener('input', function () { redraw(false); });
    colorSel.addEventListener('change', function () { redraw(false); });

    dlBtn.addEventListener('click', download);
    keepBtn.addEventListener('click', keep);
    copyBtn.addEventListener('click', copyDataUrl);

    window.addEventListener('resize', function () { redraw(false, true); });
    /* the hint drawn on the empty editor follows the language */
    if (window.LMi18n) LMi18n.onChange(function () { redraw(false, true); showDiagnostics(); renderList(); });

    cancelBtn.addEventListener('click', function () { cancelLoad(); });
    undoBtn.addEventListener('click', undo); redoBtn.addEventListener('click', redo);
    requiredElement('flip-x', HTMLButtonElement).addEventListener('click', function () { edit({ flipX: !state.flipX }); });
    requiredElement('flip-y', HTMLButtonElement).addEventListener('click', function () { edit({ flipY: !state.flipY }); });
    requiredElement('centre-btn', HTMLButtonElement).addEventListener('click', function () { edit({ x: 0, y: 0 }); });
    requiredElement('fit-btn', HTMLButtonElement).addEventListener('click', function () { edit({ x: 0, y: 0, zoom: 1 }); });
    requiredElement('webgl-test', HTMLButtonElement).addEventListener('click', checkWebGL);
    videoBtn.addEventListener('click', function () { if (img instanceof HTMLVideoElement) { if (img.paused) img.play().catch(function () { note('Playback was blocked.', true); }); else img.pause(); } });
    seekIn.addEventListener('input', function () { if (img instanceof HTMLVideoElement && Number.isFinite(img.duration)) { img.currentTime = Number(seekIn.value); redraw(true); } });
    document.addEventListener('visibilitychange', function () { if (document.hidden && img instanceof HTMLVideoElement) img.pause(); else scheduleMotion(); });
    [nameToggle, massToggle, lightToggle, customMass, previewSplit, previewGrid, previewFood, previewRing, previewOpacity].forEach(function (control) { control.addEventListener('input', function () { redraw(false); }); });
    beforeToggle.addEventListener('change', function () { redraw(false, true); });
    backgroundToggle.addEventListener('change', function () { edit({ background: backgroundToggle.checked ? backgroundIn.value : '' }); });
    backgroundIn.addEventListener('change', function () { edit({ background: backgroundIn.value }); });
    borderIn.addEventListener('input', function () { edit({ borderWidth: Number(borderIn.value) }, false); });
    borderColorIn.addEventListener('change', function () { edit({ borderColor: borderColorIn.value }); });
    overlayIn.addEventListener('change', function () { edit({ overlayText: overlayIn.value }); });
    overlayColorIn.addEventListener('change', function () { edit({ overlayColor: overlayColorIn.value }); });
    overlaySizeIn.addEventListener('input', function () { edit({ overlaySize: Number(overlaySizeIn.value) }, false); });
    overlayYIn.addEventListener('input', function () { edit({ overlayY: Number(overlayYIn.value) }, false); });
    [brightnessIn, contrastIn, saturationIn].forEach(function (control) {
        control.addEventListener('input', function () { edit({ brightness: Number(brightnessIn.value), contrast: Number(contrastIn.value), saturation: Number(saturationIn.value) }, false); });
    });
    [zoomIn, rotIn, brightnessIn, contrastIn, saturationIn, borderIn, overlaySizeIn, overlayYIn].forEach(function (control) {
        var previous: SkinState | null = null;
        control.addEventListener('pointerdown', function () { previous = state; });
        control.addEventListener('keydown', function () { if (!previous) previous = state; });
        control.addEventListener('change', function () { if (previous) remember(previous); previous = null; });
        control.addEventListener('blur', function () { if (previous) remember(previous); previous = null; });
    });
    edCv.addEventListener('keydown', function (e) {
        if (!img || loading) return;
        var offsets: Record<string, SkinPoint> = { ArrowLeft: { x: -0.01, y: 0 }, ArrowRight: { x: 0.01, y: 0 }, ArrowUp: { x: 0, y: -0.01 }, ArrowDown: { x: 0, y: 0.01 } };
        var offset = offsets[e.key];
        if (offset) { e.preventDefault(); edit({ x: state.x + offset.x, y: state.y + offset.y }); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    });
    var dropZone = requiredElement('skin-drop-zone', HTMLElement);
    dropZone.addEventListener('dragover', function (e) { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    dropZone.addEventListener('drop', function (e) { if (e.dataTransfer?.files.length) { e.preventDefault(); loadFile(e.dataTransfer.files[0]); } });
    document.addEventListener('paste', function (e) {
        if (!e.clipboardData) return;
        var file = Array.from(e.clipboardData.files).find(function (f) { return /^image\//.test(f.type); });
        if (file) { e.preventDefault(); loadFile(file); }
    });
    searchIn.addEventListener('input', renderList);
    transparencyToggle.addEventListener('change', function () { redraw(false, true); });
    copyLinkBtn.addEventListener('click', function () {
        if (loading || !/^https:\/\//i.test(currentSource)) return;
        var url = currentSource;
        if (!navigator.clipboard?.writeText) { setStatus('copyBlocked', true); return; }
        navigator.clipboard.writeText(url).then(function () { note('Original source URL copied. Local edits are not included.'); }, function () { setStatus('copyBlocked', true); });
    });
    window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) renderList(); });
    window.addEventListener('pagehide', function (e) { if (!e.persisted) { cancelLoad(false); var previous = img; img = null; stopMotion(); releaseSource(previous); revoke(activeObjectUrl); clearThumbnailUrls(); } });

    /* ═══ URL param: ?skin=... preloads ═══ */
    try {
        var params = new URLSearchParams(window.location.search);
        var skinParam = params.get('skin') || params.get('url');
        if (skinParam && validSrc(skinParam)) {
            urlIn.value = skinParam;
            var mode: SkinMode = params.get('media') === 'video' || window.LMSkinResolver?.classify(skinParam) === 'video' ? 'video' : 'image'; modeIn.value = mode; loadSrc(skinParam, mode);
        }
    } catch (e) { }

    /* ═══ Init ═══ */
    renderList();
    syncControls();
    redraw(true);
})();
