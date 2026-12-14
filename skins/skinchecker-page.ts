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
        hue?: number;
        grayscale?: number;
        sepia?: number;
        invert?: number;
        vignette?: number;
        background?: string;
        borderColor?: string;
        borderWidth?: number;
        overlayText?: string;
        overlayColor?: string;
        overlaySize?: number;
        overlayY?: number;
        keyEnabled?: boolean; keyColor?: string; keyTolerance?: number; keySoftness?: number; keyScope?: 'all' | 'edges';
        backgroundGradient?: boolean; backgroundSecond?: string; borderGradient?: boolean; borderSecond?: string; gradientAngle?: number;
        overlayFont?: 'sans' | 'serif' | 'mono'; overlayItalic?: boolean; overlayShadow?: boolean; overlayOutline?: number; overlayOutlineColor?: string;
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
    var MAX_COPY_CHARS = 8 * 1024 * 1024;
    var ZOOM_MIN = 0.02, ZOOM_MAX = 8;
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
    /* A HEX colour typed into a HEX colour field: #RGB or #RRGGBB, the # optional (a colour input has no
     * alpha); the lower-case #rrggbb, or '' when it is not one */
    function parseHexInput(raw: unknown): string {
        var s = typeof raw === 'string' ? raw.trim().replace(/^#/, '') : '';
        if (/^[0-9a-f]{3}$/i.test(s)) s = s.replace(/./g, function (c) { return c + c; });
        else if (!/^[0-9a-f]{6}$/i.test(s)) return '';
        return '#' + s.toLowerCase();
    }
    function cleanState(raw?: unknown): SkinState {
        var s = record(raw);
        return { x: clamp(s['x'], -2, 2, 0), y: clamp(s['y'], -2, 2, 0), zoom: clamp(s['zoom'], ZOOM_MIN, ZOOM_MAX, 1), rot: normRot(s['rot'] || 0), flipX: s['flipX'] === true, flipY: s['flipY'] === true, brightness: clamp(s['brightness'], 0, 200, 100), contrast: clamp(s['contrast'], 0, 200, 100), saturation: clamp(s['saturation'], 0, 200, 100), hue: clamp(s['hue'], -180, 180, 0), grayscale: clamp(s['grayscale'], 0, 100, 0), sepia: clamp(s['sepia'], 0, 100, 0), invert: clamp(s['invert'], 0, 100, 0), vignette: clamp(s['vignette'], 0, 100, 0), background: hexColor(s['background'], ''), borderColor: hexColor(s['borderColor'], '#ffffff'), borderWidth: clamp(s['borderWidth'], 0, 12, 0), overlayText: cleanName(s['overlayText']), overlayColor: hexColor(s['overlayColor'], '#ffffff'), overlaySize: clamp(s['overlaySize'], 5, 40, 16), overlayY: clamp(s['overlayY'], -35, 35, 20), keyEnabled: s['keyEnabled'] === true, keyColor: hexColor(s['keyColor'], '#ffffff'), keyTolerance: clamp(s['keyTolerance'], 0, 100, 12), keySoftness: clamp(s['keySoftness'], 0, 100, 8), keyScope: s['keyScope'] === 'edges' ? 'edges' : 'all', backgroundGradient: s['backgroundGradient'] === true, backgroundSecond: hexColor(s['backgroundSecond'], '#000000'), borderGradient: s['borderGradient'] === true, borderSecond: hexColor(s['borderSecond'], '#01d9cc'), gradientAngle: normRot(s['gradientAngle']), overlayFont: s['overlayFont'] === 'serif' || s['overlayFont'] === 'mono' ? s['overlayFont'] : 'sans', overlayItalic: s['overlayItalic'] === true, overlayShadow: s['overlayShadow'] === true, overlayOutline: clamp(s['overlayOutline'], 0, 25, 12), overlayOutlineColor: hexColor(s['overlayOutlineColor'], '#000000') };
    }
    function transform(state: SkinState, iw: number, ih: number, out: number) {
        var s = cleanState(state);
        var side = Math.max(1, Math.min(iw || 1, ih || 1));
        return { tx: out / 2 + s.x * out, ty: out / 2 + s.y * out, rad: s.rot * Math.PI / 180, scale: s.zoom * out / side };
    }
    function wholeImageZoom(iw: number, ih: number): number {
        return Math.min(iw, ih) / Math.max(1, Math.hypot(iw, ih));
    }
    function validResolution(raw: unknown): number { var n = Number(raw); return [128, 256, 512, 1024, 2048].includes(n) ? n : EXPORT_SIZE; }
    function previewCells(rawMass: unknown, rawSplit: unknown): { size: number; r: number }[] {
        var chosen = clamp(rawMass, 0, 100000, 0), split = Number(rawSplit);
        if (split !== 2 && split !== 4 && split !== 8 && split !== 16) split = 1;
        if (split === 1) return chosen > 0 ? [{ size: Math.sqrt(chosen * 100), r: 68 }] : PREVIEW;
        var total = chosen > 0 ? chosen : 2500;
        return Array.from({ length: split }, function () { return { size: Math.sqrt(total * 100 / split), r: split >= 8 ? 25 : split === 4 ? 34 : 50 }; });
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
            var data = e['d'];
            if (!isPngDataUrl(data) || seen.has(data)) continue;
            seen.add(data);
            var t = Number(e['t']);
            out.push({ n: cleanName(e['n']) || 'Skin', d: data, t: isFinite(t) && t > 0 ? Math.round(t) : 0 });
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
    var activeOriginal: Blob | null = null;
    var activeProjectKind: 'media' | 'snapshot' | null = null;
    var currentSource = '';
    var loadStarted = 0;
    var history: SkinState[] = [];
    var future: SkinState[] = [];
    var gestureStart: SkinState | null = null;
    var dirtyEditor = true;
    var motionFrame = 0;
    var webglResult = 'notTested';
    var resolvedSource = '';
    var resolverKind = '';
    var loadDuration = 0;
    var TAB_ID = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : ('tab-' + Math.random().toString(36).slice(2) + '-' + Date.now());
    function probeCanvas2D(canvas: HTMLCanvasElement): boolean {
        try { return !!canvas.getContext('2d'); } catch (_) { return false; }
    }
    var canvasAvailable = probeCanvas2D(edCv) && probeCanvas2D(pvCv);
    var dbInstance: IDBDatabase | null = null;
    var dbOpening: Promise<IDBDatabase | null> | null = null;
    var dbLastError = false;
    var lastKeyFailed = false;
    var listGeneration = 0;
    var thumbnailUrls: string[] = [];
    var saving = false;
    var tainted = false, state = cleanState();
    var outCache: HTMLCanvasElement | null = null;
    var editorEffects: HTMLCanvasElement | null = null;
    var cropDirty = true;
    var lastMotionTime = -1;
    var frameOwner: HTMLVideoElement | null = null;
    var frameCallbackId: number | null = null;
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
    var editableIn = requiredElement('save-editable', HTMLInputElement);
    var budgetEl = requiredElement('collection-budget', HTMLElement);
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
    var previewTexture = requiredElement('preview-texture', HTMLSelectElement), previewSmall = requiredElement('preview-small', HTMLInputElement), previewSmallHint = requiredElement('preview-small-hint', HTMLElement), autoToneBtn = requiredElement('auto-tone', HTMLButtonElement);
    var beforeToggle = requiredElement('editor-before', HTMLInputElement);
    var beforeState: SkinState | null = null;
    var hueIn = requiredElement('hue-range', HTMLInputElement), grayIn = requiredElement('gray-range', HTMLInputElement), sepiaIn = requiredElement('sepia-range', HTMLInputElement), invertIn = requiredElement('invert-range', HTMLInputElement), vignetteIn = requiredElement('vignette-range', HTMLInputElement);
    var presetIn = requiredElement('filter-preset', HTMLSelectElement), filterReset = requiredElement('filter-reset', HTMLButtonElement);
    var safeArea = requiredElement('editor-safe-area', HTMLInputElement), fitWhole = requiredElement('fit-whole', HTMLButtonElement);
    var qualityIn = requiredElement('webp-quality', HTMLInputElement), targetIn = requiredElement('webp-target', HTMLInputElement), webpOptions = requiredElement('webp-options', HTMLElement);
    var estimateBtn = requiredElement('estimate-btn', HTMLButtonElement), estimateOut = requiredElement('export-estimate', HTMLOutputElement), previewDownload = requiredElement('preview-download', HTMLButtonElement);
    var projectExport = requiredElement('project-export', HTMLButtonElement), projectImport = requiredElement('project-import', HTMLButtonElement), projectFile = requiredElement('project-file', HTMLInputElement);
    var videoTime = requiredElement('video-time', HTMLOutputElement), videoRate = requiredElement('video-rate', HTMLSelectElement);
    var filterSupported = canvasAvailable ? (function () { try { return 'filter' in context2d(edCv); } catch (_) { return false; } })() : false, encoding = false, portableBusy = false, editRevision = 0, persistedDraftFingerprint = '', draftSuspended = false, baseDraftRev: string | null = null, observedDraftRev = '', draftWriteSeq = 0, activeRestoreToken = 0, draftAutoEpoch = 0;
    var PROJECT_MAGIC = 'LMSKIN1\n', MAX_PROJECT_HEADER = 16384;
    var previewNameScale = requiredElement('preview-name-scale', HTMLInputElement), previewMassScale = requiredElement('preview-mass-scale', HTMLInputElement), previewShort = requiredElement('preview-short', HTMLInputElement), previewTextColor = requiredElement('preview-text-color', HTMLInputElement), previewOutlineColor = requiredElement('preview-outline-color', HTMLInputElement), previewRingColor = requiredElement('preview-ring-color', HTMLInputElement);
    var motionCard = requiredElement('motion-card', HTMLElement), motionStart = requiredElement('motion-start', HTMLInputElement), motionLength = requiredElement('motion-length', HTMLInputElement), motionSize = requiredElement('motion-size', HTMLSelectElement), motionFps = requiredElement('motion-fps', HTMLSelectElement), motionBitrate = requiredElement('motion-bitrate', HTMLSelectElement), motionSave = requiredElement('motion-save', HTMLButtonElement), motionCancel = requiredElement('motion-cancel', HTMLButtonElement), motionProgress = requiredElement('motion-progress', HTMLProgressElement), motionResult = requiredElement('motion-result', HTMLOutputElement);
    var motionJob: AbortController | null = null;
    var copyPngBtn = requiredElement('copy-png', HTMLButtonElement), shareBtn = requiredElement('share-design', HTMLButtonElement);
    var draftAuto = requiredElement('draft-auto', HTMLInputElement), draftSave = requiredElement('draft-save', HTMLButtonElement), draftRestore = requiredElement('draft-restore', HTMLButtonElement), draftClear = requiredElement('draft-clear', HTMLButtonElement), draftStatus = requiredElement('draft-status', HTMLOutputElement);
    var draftTimer = 0, draftBusy = false, draftExists = false, draftSerial = 0;
    var DRAFT_KEY = 'skin-studio-recovery-v1';
    var batchFiles = requiredElement('batch-files', HTMLInputElement), batchStyle = requiredElement('batch-style', HTMLInputElement), batchFit = requiredElement('batch-fit', HTMLInputElement), batchSize = requiredElement('batch-size', HTMLSelectElement), batchRun = requiredElement('batch-run', HTMLButtonElement), batchCancel = requiredElement('batch-cancel', HTMLButtonElement), batchProgress = requiredElement('batch-progress', HTMLProgressElement), batchStatus = requiredElement('batch-status', HTMLOutputElement);
    var batchJob: AbortController | null = null;
    var cachedExport: { key: string; blob: Blob } | null = null;
    var cropX = requiredElement('crop-x', HTMLInputElement), cropY = requiredElement('crop-y', HTMLInputElement), cropZoom = requiredElement('crop-zoom', HTMLInputElement), cropRotation = requiredElement('crop-rotation', HTMLInputElement);
    var styleName = requiredElement('style-name', HTMLInputElement), styleSelect = requiredElement('style-select', HTMLSelectElement), styleSave = requiredElement('style-save', HTMLButtonElement), styleApply = requiredElement('style-apply', HTMLButtonElement), styleDelete = requiredElement('style-delete', HTMLButtonElement), styleReset = requiredElement('style-reset', HTMLButtonElement);
    var STYLE_KEY = 'lmSkinStudioStylesV1', STYLE_LIMIT = 12;
    var keyScope = requiredElement('key-scope', HTMLSelectElement);
    var stylesExport = requiredElement('styles-export', HTMLButtonElement), stylesImport = requiredElement('styles-import', HTMLButtonElement), stylesFile = requiredElement('styles-file', HTMLInputElement), stylesBusy = false;
    interface ArtworkStyle { name: string; artwork: Partial<SkinState>; }
    var styles: ArtworkStyle[] = [];
    var gameSourceStatus = requiredElement('game-source-status', HTMLElement), gameSourceCopy = requiredElement('game-source-copy', HTMLButtonElement);
    var sheetFrames = [requiredElement('sheet-frame-a', HTMLCanvasElement), requiredElement('sheet-frame-b', HTMLCanvasElement)];
    var sheetCapture = [requiredElement('sheet-capture-a', HTMLButtonElement), requiredElement('sheet-capture-b', HTMLButtonElement)];
    var sheetDownload = requiredElement('sheet-download', HTMLButtonElement), sheetClear = requiredElement('sheet-clear', HTMLButtonElement), sheetStatus = requiredElement('sheet-status', HTMLOutputElement);
    var sheetCaptured = [false, false], sheetBusy = false;
    var fitSubjectBtn = requiredElement('fit-subject', HTMLButtonElement), sheetPlay = requiredElement('sheet-play', HTMLButtonElement), sheetSwap = requiredElement('sheet-swap', HTMLButtonElement), sheetMotion = requiredElement('sheet-motion', HTMLElement), sheetMotionCanvas = requiredElement('sheet-motion-canvas', HTMLCanvasElement);
    var sheetTimer = 0, sheetIndex = 0;
    var keyEnabled = requiredElement('key-enabled', HTMLInputElement), keyColor = requiredElement('key-color', HTMLInputElement), keyTolerance = requiredElement('key-tolerance', HTMLInputElement), keySoftness = requiredElement('key-softness', HTMLInputElement), keySample = requiredElement('key-sample', HTMLButtonElement);
    var bgGradient = requiredElement('background-gradient', HTMLInputElement), bgSecond = requiredElement('background-second', HTMLInputElement), borderGradient = requiredElement('border-gradient', HTMLInputElement), borderSecond = requiredElement('border-second', HTMLInputElement), gradientAngle = requiredElement('gradient-angle', HTMLInputElement);
    var textFont = requiredElement('text-font', HTMLSelectElement), textItalic = requiredElement('text-italic', HTMLInputElement), textShadow = requiredElement('text-shadow', HTMLInputElement), textOutline = requiredElement('text-outline', HTMLInputElement), textOutlineColor = requiredElement('text-outline-color', HTMLInputElement);
    var favoriteOnly = requiredElement('favorites-only', HTMLInputElement), collectionSort = requiredElement('collection-sort', HTMLSelectElement), backupBtn = requiredElement('collection-backup', HTMLButtonElement), restoreBtn = requiredElement('collection-restore', HTMLButtonElement), collectionFile = requiredElement('collection-file', HTMLInputElement);
    var keyCanvas: HTMLCanvasElement | null = null, keyBase: ImageData | null = null, keySignature = '', collectionBusy = false;
    var MAX_SNAPSHOT_SIDE = 2048;
    /* ═══ HEX colour fields (owner order 2026-12-14, off by default) ═══
     * A text field next to each border colour picker, for an exact colour. The switch is a preference of this
     * page (HEX_KEY); while it is off no field exists. Typing a valid HEX value sets the picker and runs its own
     * input / change handlers (the border colour edit, undo and draft as before); an invalid value is marked
     * invalid and not applied, the picker keeps its last valid colour. The picker writes back into its field. */
    var HEX_KEY = 'lmSkinStudioHexFields';
    var hexToggle = requiredElement('hex-fields', HTMLInputElement);
    var hexTargets = [borderColorIn, borderSecond];
    var hexByColor = new Map<HTMLInputElement, HTMLInputElement>();
    function markHex(field: HTMLInputElement, bad: boolean): void {
        if (bad) { field.setAttribute('aria-invalid', 'true'); field.title = studioText('hexInvalid'); }
        else { field.removeAttribute('aria-invalid'); field.title = ''; }
    }
    function showHex(color: HTMLInputElement): void {
        var field = hexByColor.get(color);
        if (field && document.activeElement !== field) { field.value = color.value; markHex(field, false); }
    }
    function syncHexFields(): void { hexByColor.forEach(function (_field, color) { showHex(color); }); }
    function makeHexField(color: HTMLInputElement): HTMLInputElement {
        var field = document.createElement('input');
        field.type = 'text'; field.className = 'studio-hex'; field.id = color.id + '-hex';
        field.setAttribute('maxlength', '9'); field.setAttribute('autocomplete', 'off'); field.setAttribute('spellcheck', 'false'); field.setAttribute('autocapitalize', 'off');
        field.setAttribute('placeholder', '#RRGGBB'); /* i18n-ok: the HEX format */
        field.setAttribute('aria-label', studioText('hexCode') + ': ' + (color.getAttribute('aria-label') || color.id));
        field.value = color.value;
        field.addEventListener('input', function () {
            var hex = parseHexInput(field.value);
            markHex(field, !hex);
            if (!hex || hex === color.value.toLowerCase()) return;
            color.value = hex;
            color.dispatchEvent(new Event('input', { bubbles: true }));
            color.dispatchEvent(new Event('change', { bubbles: true }));
        });
        /* Enter or leaving the field: a valid value is shown as the picker holds it */
        field.addEventListener('change', function () { if (parseHexInput(field.value)) { field.value = color.value; markHex(field, false); } });
        field.addEventListener('keydown', function (e) { if (e.key === 'Escape') { field.value = color.value; markHex(field, false); } });
        return field;
    }
    function setHexFields(on: boolean): void {
        hexToggle.checked = on;
        hexTargets.forEach(function (color) {
            var field = hexByColor.get(color);
            if (on && !field) { field = makeHexField(color); color.after(field); hexByColor.set(color, field); }
            else if (!on && field) { field.remove(); hexByColor.delete(color); }
        });
    }
    hexTargets.forEach(function (color) {
        color.addEventListener('input', function () { showHex(color); });
        color.addEventListener('change', function () { showHex(color); });
    });
    hexToggle.addEventListener('change', function () {
        try { if (hexToggle.checked) localStorage.setItem(HEX_KEY, '1'); else localStorage.removeItem(HEX_KEY); } catch (_) { }
        setHexFields(hexToggle.checked);
    });
    function dimensions(source: SkinSource): SkinPoint {
        return source instanceof HTMLVideoElement ? { x: source.videoWidth, y: source.videoHeight } : { x: source.naturalWidth, y: source.naturalHeight };
    }
    function sourceWithinBudget(source: SkinSource): boolean {
        var d = dimensions(source);
        return d.x > 0 && d.y > 0 && d.x <= MAX_SIDE && d.y <= MAX_SIDE && d.x * d.y <= MAX_PIXELS;
    }
    function note(message: string, warning = false): void { setStatus('', warning); statusEl.textContent = message; }
    function studioText(key: string, vars?: unknown): string {
        var fullKey = 'site.skins.skinchecker.' + key;
        var w = typeof window !== 'undefined' ? (window as Window & { lmT?: (k: string, v?: unknown) => string }) : null;
        if (w && typeof w.lmT === 'function') return w.lmT(fullKey, vars); /* i18n-ok: local keys defined in site-skins-skinchecker.json */
        return key;
    }
    function videoLabel(key: 'play' | 'pause'): void { videoBtn.setAttribute('data-i18n', 'site.skins.skinchecker.' + key); videoBtn.textContent = studioText(key); }
    function gameProfileUrl(raw: string): string {
        var url = validSrc(raw);
        if (!url.startsWith('https://') || url.length > 150) return '';
        // The game also rewrites bare Imgur page URLs into direct PNG URLs.
        var page = /^https:\/\/(?:www\.|m\.)?imgur\.com\/([a-zA-Z0-9]{5,8})\/?(?:[?#].*)?$/i.exec(url);
        return page ? 'https://i.imgur.com/' + page[1] + '.png' : url;
    }
    function showGameSource(): void {
        gameSourceStatus.removeAttribute('data-i18n');
        gameSourceCopy.disabled = loading || !img || !gameProfileUrl(currentSource) || !navigator.clipboard?.writeText;
        if (!img) { gameSourceStatus.textContent = studioText('gameSourceNone'); return; }
        var d = dimensions(img), items: string[] = [];
        if (img instanceof HTMLVideoElement) items.push(studioText('gameSourceVideo'));
        else {
            items.push(studioText(d.x > 2048 || d.y > 2048 ? 'gameSourceLarge' : 'gameSourceSize'));
            if (d.x >= 1.5 * d.y) items.push(studioText('gameSourceSheet'));
        }
        items.push(studioText(gameProfileUrl(currentSource) ? 'gameSourceUrl' : currentSource.startsWith('https://') ? 'gameSourceLong' : currentSource.startsWith('http://') ? 'gameSourceHttp' : 'gameSourceLocal'));
        gameSourceStatus.textContent = items.join('\n');
    }
    function showDiagnostics(): void {
        showGameSource();
        if (!img) { var key = loading ? 'loading' : 'noSource'; diagnostics.setAttribute('data-i18n', 'site.skins.skinchecker.' + key); diagnostics.textContent = studioText(key); return; }
        diagnostics.removeAttribute('data-i18n');
        var d = dimensions(img);
        var mode = studioText(img instanceof HTMLVideoElement ? 'video' : 'image');
        diagnostics.textContent = [mode + ' · ' + d.x + ' × ' + d.y,
            studioText(/^(blob|data):/.test(currentSource) ? 'localSource' : 'remoteSource'),
            studioText('resolver', [resolverKind || 'direct']) + (resolvedSource && resolvedSource !== currentSource ? ' · ' + studioText('alternative') : ''),
            studioText('cors', [studioText(tainted ? 'blocked' : 'available')]),
            studioText('webgl', [studioText(webglResult)]), studioText('loadTime', [loadDuration]), studioText('gameUnverified')].join('\n');
    }
    function releaseSource(source: SkinSource | null): void {
        if (source instanceof HTMLVideoElement) {
            source.setAttribute('data-lm-disposed', '1');
            source.pause(); source.removeAttribute('src'); source.load();
        }
    }
    function revoke(url: string | null): void { if (url) URL.revokeObjectURL(url); }
    function stopMotion(): void {
        if (motionFrame) cancelAnimationFrame(motionFrame);
        if (frameOwner && frameCallbackId !== null && typeof frameOwner.cancelVideoFrameCallback === 'function') frameOwner.cancelVideoFrameCallback(frameCallbackId);
        motionFrame = 0; frameOwner = null; frameCallbackId = null; lastMotionTime = -1;
    }
    function scheduleMotion(): void {
        if (motionFrame || frameCallbackId !== null || document.hidden || !(img instanceof HTMLVideoElement) || img.paused) return;
        var video = img;
        function tick(time: number): void {
            if (img !== video || video.paused || document.hidden) return;
            if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && time !== lastMotionTime) {
                lastMotionTime = time; seekIn.value = String(video.currentTime); redraw(true);
            }
            scheduleMotion();
        }
        if (typeof video.requestVideoFrameCallback === 'function') {
            frameOwner = video;
            frameCallbackId = video.requestVideoFrameCallback(function (_now, meta) {
                if (frameOwner !== video) return;
                frameOwner = null; frameCallbackId = null; tick(meta.mediaTime);
            });
        } else {
            motionFrame = requestAnimationFrame(function () { motionFrame = 0; tick(video.currentTime); });
        }
    }
    function frameAvailable(source: SkinSource | null): boolean {
        return !!source && (!(source instanceof HTMLVideoElement) || (!source.seeking && source.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA));
    }
    function canExport(): boolean { return canvasAvailable && !loading && !tainted && frameAvailable(img); }
    function exportSize(): number { return validResolution(resolutionIn.value); }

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
            statusEl.textContent = studioText(key, vars); /* i18n-ok: the keys are the setStatus calls below */
        } else {
            statusEl.removeAttribute('data-i18n');
            statusEl.removeAttribute('data-i18n-vars');
            statusEl.textContent = '';
        }
        statusEl.className = 'status' + (warn ? ' warn' : '');
    }

    /* ═══ Rendering ═══ */

    // Cache colour-key processing independently of crop and preview changes.
    // Four-neighbour flood fill. Transparent pixels can connect background regions.
    // Mark on enqueue, so each pixel enters the bounded queue at most once.
    function applyColourKey(data: Uint8ClampedArray, w: number, h: number, r: number, g: number, b: number, threshold: number, softness: number, edges: boolean): void {
        var count = w * h, limit = threshold + softness, limit2 = limit * limit;
        function distance2(p: number): number {
            var i = p * 4, dr = data[i] - r, dg = data[i + 1] - g, db = data[i + 2] - b;
            return dr * dr + dg * dg + db * db;
        }
        function remove(p: number): void {
            var i = p * 4;
            if (!data[i + 3]) return;
            var d2 = distance2(p);
            if (d2 > limit2) return;
            var alpha = softness > 0 ? Math.max(0, Math.min(1, (Math.sqrt(d2) - threshold) / softness)) : d2 <= limit2 ? 0 : 1;
            data[i + 3] = Math.round(data[i + 3] * alpha);
        }
        if (!edges) { for (var p = 0; p < count; p++) remove(p); return; }
        var seen = new Uint8Array(count), queue = new Uint32Array(count), head = 0, tail = 0;
        function enqueue(p: number): void {
            if (seen[p]) return;
            seen[p] = 1;
            if (data[p * 4 + 3] && distance2(p) > limit2) return;
            queue[tail++] = p;
        }
        for (var x = 0; x < w; x++) { enqueue(x); enqueue((h - 1) * w + x); }
        for (var y = 1; y < h - 1; y++) { enqueue(y * w); enqueue(y * w + w - 1); }
        while (head < tail) {
            var p = queue[head++], col = p % w;
            remove(p);
            if (col > 0) enqueue(p - 1);
            if (col + 1 < w) enqueue(p + 1);
            if (p >= w) enqueue(p - w);
            if (p + w < count) enqueue(p + w);
        }
    }
    function keyedSource(source: SkinSource, s: SkinState): { image: CanvasImageSource; ok: boolean } {
        if (!s.keyEnabled || tainted || source instanceof HTMLVideoElement) return { image: source, ok: true };
        var signature = [s.keyColor, s.keyTolerance, s.keySoftness, s.keyScope].join('|');
        if (keyCanvas && signature === keySignature) return { image: keyCanvas, ok: true };
        try {
            if (!keyCanvas || !keyBase) {
                var d = dimensions(source), scale = Math.min(1, 2048 / Math.max(d.x, d.y));
                keyCanvas = document.createElement('canvas'); keyCanvas.width = Math.max(1, Math.round(d.x * scale)); keyCanvas.height = Math.max(1, Math.round(d.y * scale));
                var ctx = context2d(keyCanvas); ctx.drawImage(source, 0, 0, keyCanvas.width, keyCanvas.height);
                keyBase = ctx.getImageData(0, 0, keyCanvas.width, keyCanvas.height);
            }
            var output = context2d(keyCanvas).createImageData(keyBase.width, keyBase.height);
            output.data.set(keyBase.data);
            var value = parseInt((s.keyColor || '#ffffff').slice(1), 16), r = value >> 16 & 255, g = value >> 8 & 255, b = value & 255;
            var threshold = clamp(s.keyTolerance, 0, 100, 12) * 441.67295593 / 100, softness = clamp(s.keySoftness, 0, 100, 8) * 441.67295593 / 100;
            applyColourKey(output.data, output.width, output.height, r, g, b, threshold, softness, s.keyScope === 'edges');
            context2d(keyCanvas).putImageData(output, 0, 0); keySignature = signature;
            return { image: keyCanvas, ok: true };
        } catch (_) { keyCanvas = null; keyBase = null; keySignature = ''; return { image: source, ok: false }; }
    }
    function artworkGradient(ctx: CanvasRenderingContext2D, out: number, first: string, second: string, angle: number): CanvasGradient {
        var rad = angle * Math.PI / 180, x = Math.cos(rad) * out / 2, y = Math.sin(rad) * out / 2;
        var g = ctx.createLinearGradient(out / 2 - x, out / 2 - y, out / 2 + x, out / 2 + y);
        g.addColorStop(0, first); g.addColorStop(1, second); return g;
    }
    // Bounded crop histogram; ignore transparent pixels and percentile outliers.
    function recommendTone(data: Uint8ClampedArray): { brightness: number; contrast: number } | null {
        var hist = new Uint32Array(256), count = 0;
        for (var i = 0; i + 3 < data.length; i += 4) {
            if (data[i + 3] < 128) continue;
            var lum = Math.round((54 * data[i] + 183 * data[i + 1] + 19 * data[i + 2]) / 256);
            hist[lum]++; count++;
        }
        if (count < 64) return null;
        function quantile(q: number): number {
            var target = Math.ceil(count * q), sum = 0;
            for (var x = 0; x < 256; x++) { sum += hist[x]; if (sum >= target) return x; }
            return 255;
        }
        var lo = quantile(0.1), hi = quantile(0.9), range = hi - lo;
        if (range < 16) return null;
        if (range >= 190) return { brightness: 100, contrast: 100 };
        var mid = (lo + hi) / 2;
        var brightness = Math.round(Math.max(80, Math.min(140, 12800 / Math.max(1, mid))));
        var contrast = Math.round(Math.max(100, Math.min(160, 18000 / (range * brightness / 100))));
        return { brightness: brightness, contrast: contrast };
    }
    function applyAutoTone(): void {
        if (!canExport() || !img || !filterSupported) { note(studioText('autoToneUnavailable'), true); return; }
        try {
            var sample = document.createElement('canvas'); sample.width = sample.height = 128;
            var ctx = context2d(sample); ctx.imageSmoothingQuality = 'high';
            ctx.beginPath(); ctx.arc(64, 64, 64, 0, Math.PI * 2); ctx.clip();
            // Measure source crop, independent of decorative overlays and existing filters.
            drawImageAt(ctx, 128, { ...state, brightness: 100, contrast: 100, saturation: 100, hue: 0, grayscale: 0, sepia: 0, invert: 0 });
            var suggestion = recommendTone(ctx.getImageData(0, 0, 128, 128).data);
            if (!suggestion) { note(studioText('autoToneFlat'), true); return; }
            edit(suggestion); note(studioText('autoToneDone'));
        } catch (_) { note(studioText('autoToneUnavailable'), true); }
    }
    interface AlphaBounds { left: number; top: number; right: number; bottom: number; }
    function visibleBounds(data: Uint8ClampedArray, w: number, h: number): AlphaBounds | null {
        var left = w, top = h, right = 0, bottom = 0;
        for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
            if (data[(y * w + x) * 4 + 3] < 16) continue;
            left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x + 1); bottom = Math.max(bottom, y + 1);
        }
        if (right <= left || bottom <= top || (left === 0 && top === 0 && right === w && bottom === h)) return null;
        return { left: left / w, top: top / h, right: right / w, bottom: bottom / h };
    }
    function subjectCrop(bounds: AlphaBounds, iw: number, ih: number, s: SkinState): Partial<SkinState> | null {
        var width = (bounds.right - bounds.left) * iw, height = (bounds.bottom - bounds.top) * ih;
        // The bounding-box diagonal is rotation invariant. Leave 10% circular padding.
        var side = Math.min(iw, ih), zoom = Math.min(ZOOM_MAX, 0.9 * side / Math.max(1, Math.hypot(width, height)));
        var cx = ((bounds.left + bounds.right) / 2 - 0.5) * iw * (s.flipX ? -1 : 1);
        var cy = ((bounds.top + bounds.bottom) / 2 - 0.5) * ih * (s.flipY ? -1 : 1);
        var rad = s.rot * Math.PI / 180, co = Math.cos(rad), si = Math.sin(rad);
        var x = -(cx * co - cy * si) * zoom / side, y = -(cx * si + cy * co) * zoom / side;
        if (zoom < ZOOM_MIN || Math.abs(x) > 2 || Math.abs(y) > 2) {
            // Reduce zoom to satisfy offset limits without moving the subject off-centre.
            var factor = Math.min(1, 2 / Math.max(Math.abs(x), Math.abs(y), 1e-12));
            zoom *= factor; x *= factor; y *= factor;
        }
        if (zoom < ZOOM_MIN || !Number.isFinite(zoom + x + y)) return null;
        return { x: x, y: y, zoom: zoom };
    }
    function fitVisibleSubject(): void {
        if (!canExport() || !img || img instanceof HTMLVideoElement) return;
        try {
            var d = dimensions(img), scale = Math.min(1, 512 / Math.max(d.x, d.y));
            var canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(d.x * scale)); canvas.height = Math.max(1, Math.round(d.y * scale));
            var ctx = context2d(canvas); var ks = keyedSource(img, state); if (!ks.ok) { note(studioText('cutoutUnavailable'), true); return; } ctx.drawImage(ks.image, 0, 0, canvas.width, canvas.height);
            var bounds = visibleBounds(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
            if (!bounds) { note(studioText('fitSubjectNone'), true); return; }
            var crop = subjectCrop(bounds, d.x, d.y, state);
            if (!crop) { note(studioText('fitSubjectLimit'), true); return; }
            edit(crop); note(studioText('fitSubjectDone'));
        } catch (_) { note(studioText('fitSubjectNone'), true); }
    }
    function drawImageAt(ctx: CanvasRenderingContext2D, out: number, editState = state, source: SkinSource | null = img, strictCutout = false): void {
        if (!source || (source instanceof HTMLVideoElement && source.readyState < HTMLMediaElement.HAVE_CURRENT_DATA)) return;
        var dim = dimensions(source);
        var tr = transform(editState, dim.x, dim.y, out);
        ctx.save();
        ctx.translate(tr.tx, tr.ty);
        ctx.rotate(tr.rad);
        ctx.scale(tr.scale * (editState.flipX ? -1 : 1), tr.scale * (editState.flipY ? -1 : 1));
        if ('filter' in ctx) ctx.filter = 'brightness(' + editState.brightness + '%) contrast(' + editState.contrast + '%) saturate(' + editState.saturation + '%) hue-rotate(' + editState.hue + 'deg) grayscale(' + editState.grayscale + '%) sepia(' + editState.sepia + '%) invert(' + editState.invert + '%)';
        ctx.imageSmoothingEnabled = true;
        if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
        var w = dim.x, h = dim.y;
        try {
            var ks = keyedSource(source, editState);
            if (!ks.ok) {
                lastKeyFailed = true;
                if (strictCutout) throw new Error('colour-key failed');
            } else {
                lastKeyFailed = false;
            }
            ctx.drawImage(ks.image, -w / 2, -h / 2, w, h);
        } finally { ctx.restore(); }
    }
    // Artwork effects use normalized crop coordinates and are shared by editor, preview,
    // saved crops and export. The preview-only game decorations never enter this path.
    function drawArtwork(ctx: CanvasRenderingContext2D, out: number, editState = state, source: SkinSource | null = img, strictCutout = false): void {
        if (!source) return;
        ctx.save();
        try {
            ctx.beginPath(); ctx.arc(out / 2, out / 2, out / 2, 0, Math.PI * 2); ctx.clip();
            if (editState.background) { ctx.fillStyle = editState.backgroundGradient ? artworkGradient(ctx, out, editState.background, editState.backgroundSecond || '#000000', editState.gradientAngle || 0) : editState.background; ctx.fillRect(0, 0, out, out); }
            drawImageAt(ctx, out, editState, source, strictCutout);
            var shade = clamp(editState.vignette, 0, 100, 0) / 100;
            if (shade > 0) {
                // Darken existing artwork without making transparent pixels opaque.
                ctx.save(); ctx.globalCompositeOperation = 'source-atop';
                var gradient = ctx.createRadialGradient(out / 2, out / 2, out * 0.18, out / 2, out / 2, out / 2);
                gradient.addColorStop(0, 'rgba(0,0,0,0)'); gradient.addColorStop(1, 'rgba(0,0,0,' + shade + ')');
                ctx.fillStyle = gradient; ctx.fillRect(0, 0, out, out); ctx.restore();
            }
            var border = clamp(editState.borderWidth, 0, 12, 0) * out / 100;
            if (border > 0) {
                ctx.beginPath(); ctx.arc(out / 2, out / 2, (out - border) / 2, 0, Math.PI * 2);
                ctx.lineWidth = border; ctx.strokeStyle = editState.borderGradient ? artworkGradient(ctx, out, editState.borderColor || '#ffffff', editState.borderSecond || '#01d9cc', editState.gradientAngle || 0) : editState.borderColor || '#ffffff'; ctx.stroke();
            }
            if (editState.overlayText) {
                var fs = clamp(editState.overlaySize, 5, 40, 16) * out / 100;
                var baseline = out * (0.5 + clamp(editState.overlayY, -35, 35, 20) / 100);
                var family = editState.overlayFont === 'serif' ? 'Georgia, serif' : editState.overlayFont === 'mono' ? 'monospace' : 'Segoe UI, Ubuntu, sans-serif';
                ctx.font = (editState.overlayItalic ? 'italic ' : '') + '700 ' + fs + 'px ' + family;
                ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
                var outline = fs * clamp(editState.overlayOutline, 0, 25, 12) / 100;
                ctx.lineWidth = Math.max(0.5, outline); ctx.strokeStyle = editState.overlayOutlineColor || '#000000'; ctx.fillStyle = editState.overlayColor || '#ffffff';
                if (editState.overlayShadow) { ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = fs * 0.15; ctx.shadowOffsetY = fs * 0.08; }
                var half = out / 2, edge = Math.abs(baseline - half) + fs * 0.65;
                var width = Math.max(1, 2 * Math.sqrt(Math.max(0, half * half - edge * edge)) - border * 2 - fs * 0.15);
                if (outline > 0) ctx.strokeText(editState.overlayText, half, baseline, width);
                ctx.fillText(editState.overlayText, half, baseline, width);
            }
        } finally { ctx.restore(); }
    }
    function renderOut(size: number, reusable?: HTMLCanvasElement | null, strictCutout = true): HTMLCanvasElement {
        var c = reusable || document.createElement('canvas');
        if (c.width !== size || c.height !== size) c.width = c.height = size;
        var ctx = context2d(c);
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingQuality = 'high'; ctx.clearRect(0, 0, size, size);
        if (!img) return c;
        drawArtwork(ctx, size, state, img, strictCutout);
        return c;
    }
    function drawEditor() {
        if (!canvasAvailable) return;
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
                ctx.fillStyle = (Math.floor(x / step) + Math.floor(y / step)) % 2 ? '#999' : '#ddd'; ctx.fillRect(x, y, step, step);
            }
        }
        var dia = css * 0.82, off = (css - dia) / 2;
        if (img) {
            ctx.save();
            ctx.translate(off, off);
            var shownState = beforeToggle.checked ? (beforeState || cleanState()) : state;
            ctx.save();
            ctx.beginPath(); ctx.rect(-off, -off, css, css); ctx.arc(dia / 2, dia / 2, dia / 2, 0, Math.PI * 2);
            ctx.clip('evenodd'); ctx.globalAlpha = 0.35; drawImageAt(ctx, dia, shownState); ctx.restore();
            if (clamp(shownState.vignette, 0, 100, 0) > 0) {
                var side = Math.max(1, Math.ceil(dia * dpr));
                if (!editorEffects) editorEffects = document.createElement('canvas');
                if (editorEffects.width !== side || editorEffects.height !== side) editorEffects.width = editorEffects.height = side;
                var fx = context2d(editorEffects); fx.setTransform(1, 0, 0, 1, 0, 0); fx.clearRect(0, 0, side, side); drawArtwork(fx, side, shownState);
                ctx.drawImage(editorEffects, 0, 0, dia, dia);
            } else drawArtwork(ctx, dia, shownState);
            ctx.restore();
        } else {
            ctx.fillStyle = 'rgba(255,255,255,.55)';
            ctx.font = '14px Segoe UI, Ubuntu, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(studioText('canvasHint'), css / 2, css / 2);
        }
        ctx.beginPath();
        ctx.arc(css / 2, css / 2, dia / 2, 0, Math.PI * 2);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#01d9cc';
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
        if (safeArea.checked) { ctx.beginPath(); ctx.arc(css / 2, css / 2, dia * 0.4, 0, Math.PI * 2); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.setLineDash([3, 5]); ctx.stroke(); ctx.setLineDash([]); }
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
        if (!canvasAvailable) return;
        var nick = nameIn.value.slice(0, 30) || 'Skinchecker';
        var cellColor = colorSel.value;
        var previews = previewSmall.checked ? [8, 16, 32, 64].map(function (r) { return { size: r, r: r }; }) : previewCells(customMass.value, previewSplit.value);
        var depth = Number(previewTexture.value); if (![64, 128, 256, 512].includes(depth)) depth = 256;
        var gap = 14, w = gap, h = 0;
        var columns = Math.min(previews.length, 4);
        var rowHeight = Math.max(...previews.map(function (p) { return p.r * 2; })) + gap;
        previews.slice(0, columns).forEach(function (p) { w += p.r * 2 + gap; });
        h = Math.ceil(previews.length / columns) * rowHeight + gap;
        var dpr = Math.min(3, window.devicePixelRatio || 1);
        if (pvCv.width !== Math.round(w * dpr) || pvCv.height !== Math.round(h * dpr)) { pvCv.width = Math.round(w * dpr); pvCv.height = Math.round(h * dpr); }
        pvCv.style.width = w + 'px'; pvCv.style.height = 'auto'; pvCv.style.aspectRatio = w + ' / ' + h;
        var ctx = context2d(pvCv);
        ctx.imageSmoothingQuality = 'high';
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
        if (frameAvailable(img) && (cropDirty || !outCache || outCache.width !== depth)) { outCache = renderOut(depth, outCache, false); cropDirty = false; if (lastKeyFailed) note(studioText('cutoutUnavailable'), true); }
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
            if (previewRing.checked) { ctx.beginPath(); ctx.arc(0, 0, p.size + 3 / k, 0, Math.PI * 2); ctx.lineWidth = 1.5 / k; ctx.strokeStyle = previewRingColor.value; ctx.stroke(); }
            var lay = textLayout(p.size, { showName: nameToggle.checked, showMass: massToggle.checked, shortMass: previewShort.checked, nick: nick });
            if (lay.name) { var ns = clamp(previewNameScale.value, 25, 200, 100) / 100; drawText(ctx, nick, { ...lay.name, size: lay.name.size * ns, stroke: lay.name.stroke * ns }, previewTextColor.value, previewOutlineColor.value); }
            if (lay.massT) { var ms = clamp(previewMassScale.value, 25, 200, 100) / 100; drawText(ctx, lay.massTxt, { ...lay.massT, size: lay.massT.size * ms, stroke: lay.massT.stroke * ms }, previewTextColor.value, previewOutlineColor.value); }
            ctx.restore();
            x += p.r * 2 + gap;
        });
    }
    function redraw(full: boolean, editor = full): void {
        if (!canvasAvailable) return;
        if (full) cropDirty = true;
        dirtyEditor = dirtyEditor || editor;
        if (drawQueued) return;
        drawQueued = true;
        var go = function () { drawQueued = false; var ed = dirtyEditor; dirtyEditor = false; if (ed) drawEditor(); drawPreview(); };
        if (window.requestAnimationFrame) window.requestAnimationFrame(go); else setTimeout(go, 16);
    }
    function syncControls() {
        var precise = [cropX, cropY, cropZoom, cropRotation], valuesExact = [state.x * 100, state.y * 100, state.zoom * 100, state.rot];
        precise.forEach(function (control, i) { if (document.activeElement !== control) control.value = String(Math.round(valuesExact[i] * 1000) / 1000); control.disabled = loading || !img; });
        styleSave.disabled = styleReset.disabled = loading || !img;
        styleApply.disabled = loading || !img || !styleSelect.value;
        styleDelete.disabled = !styleSelect.value;
        stylesExport.disabled = stylesBusy || !styles.length; stylesImport.disabled = stylesBusy; styleSave.disabled = styleSave.disabled || stylesBusy; styleDelete.disabled = styleDelete.disabled || stylesBusy;
        zoomIn.value = String(Math.round(state.zoom * 100));
        rotIn.value = String(Math.round(state.rot));
        requiredElement("lm-zoom-value", HTMLOutputElement).value = zoomIn.value + "%";
        requiredElement("lm-rotation-value", HTMLOutputElement).value = rotIn.value + "\u00b0";
        brightnessIn.value = String(state.brightness);
        contrastIn.value = String(state.contrast);
        saturationIn.value = String(state.saturation);
        var advanced = [hueIn, grayIn, sepiaIn, invertIn, vignetteIn];
        var values = [state.hue, state.grayscale, state.sepia, state.invert, state.vignette];
        advanced.forEach(function (control, i) { control.value = String(values[i]); requiredElement(control.id + '-value', HTMLOutputElement).value = control.value; control.disabled = loading || !img || (control !== vignetteIn && !filterSupported); });
        [brightnessIn, contrastIn, saturationIn, presetIn, filterReset].forEach(function (control) { control.disabled = loading || !img || !filterSupported; });
        requiredElement('filter-support', HTMLElement).hidden = filterSupported;
        fitWhole.disabled = loading || !img;
        fitSubjectBtn.disabled = !canExport() || img instanceof HTMLVideoElement;
        autoToneBtn.disabled = !canExport() || !filterSupported;
        backgroundToggle.checked = !!state.background;
        if (state.background) backgroundIn.value = state.background;
        borderIn.value = String(state.borderWidth);
        borderColorIn.value = state.borderColor || '#ffffff';
        overlayIn.value = state.overlayText || '';
        overlayColorIn.value = state.overlayColor || '#ffffff';
        overlaySizeIn.value = String(state.overlaySize);
        overlayYIn.value = String(state.overlayY);
        var keyDisabled = loading || !img || tainted || img instanceof HTMLVideoElement;
        keyEnabled.checked = !!state.keyEnabled; keyColor.value = state.keyColor || '#ffffff'; keyTolerance.value = String(state.keyTolerance); keySoftness.value = String(state.keySoftness);
        keyScope.value = state.keyScope || 'all';
        [keyEnabled, keyColor, keyTolerance, keySoftness, keySample, keyScope].forEach(function (control) { control.disabled = keyDisabled; });
        bgGradient.checked = !!state.backgroundGradient; bgSecond.value = state.backgroundSecond || '#000000'; borderGradient.checked = !!state.borderGradient; borderSecond.value = state.borderSecond || '#01d9cc'; gradientAngle.value = String(state.gradientAngle);
        textFont.value = state.overlayFont || 'sans'; textItalic.checked = !!state.overlayItalic; textShadow.checked = !!state.overlayShadow; textOutline.value = String(state.overlayOutline); textOutlineColor.value = state.overlayOutlineColor || '#000000';
        [keyTolerance, keySoftness, gradientAngle, textOutline].forEach(function (control) { requiredElement(control.id + '-value', HTMLOutputElement).value = control.value; });
        backupBtn.disabled = collectionBusy; restoreBtn.disabled = collectionBusy;
        motionCard.hidden = !(img instanceof HTMLVideoElement);
        motionSave.disabled = !!motionJob || !canExport() || !(img instanceof HTMLVideoElement) || !motionMime();
        motionCancel.disabled = !motionJob;
        [motionStart, motionLength, motionSize, motionFps, motionBitrate].forEach(function (control) { control.disabled = !!motionJob; });
        undoBtn.disabled = loading || !history.length;
        redoBtn.disabled = loading || !future.length;
        cancelBtn.disabled = !loading;
        var dis = !canExport();
        dlBtn.disabled = dis || encoding;
        estimateBtn.disabled = dis || encoding;
        previewDownload.disabled = dis;
        projectExport.disabled = dis || portableBusy;
        projectImport.disabled = portableBusy;
        keepBtn.disabled = dis || saving;
        copyBtn.disabled = dis;
        syncBatchControls();
        copyPngBtn.disabled = dis || typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write;
        shareBtn.disabled = loading || !img || !shareableSource(currentSource) || !navigator.clipboard?.writeText;
        sheetCapture.forEach(function (b) { b.disabled = dis || sheetBusy; });
        sheetDownload.disabled = sheetBusy || !sheetCaptured.every(Boolean);
        sheetClear.disabled = sheetBusy || !sheetCaptured.some(Boolean);
        sheetPlay.disabled = sheetBusy || !sheetCaptured.every(Boolean); sheetSwap.disabled = sheetBusy || !sheetCaptured.every(Boolean);
        gameSourceCopy.disabled = loading || !img || !gameProfileUrl(currentSource) || !navigator.clipboard?.writeText;
        draftSave.disabled = dis || draftBusy; draftRestore.disabled = loading || draftBusy || !draftExists; draftClear.disabled = draftBusy || !draftExists;
        copyLinkBtn.disabled = loading || !/^https:\/\//i.test(currentSource);
        syncHexFields();
    }
    function remember(previous: SkinState): void {
        if (JSON.stringify(previous) === JSON.stringify(state)) return;
        history.push(previous); if (history.length > MAX_HISTORY) history.shift(); future = []; syncControls();
    }
    function setState(s: SkinState | null, track = true): void {
        if (loading || !img) return;
        var previous = state, next = cleanState(s); if (JSON.stringify(previous) === JSON.stringify(next)) { syncControls(); return; } state = next; cachedExport = null; editRevision++; estimateOut.value = ''; presetIn.value = 'neutral';
        if (track) remember(previous);
        syncControls(); redraw(true); scheduleDraft();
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
    function classifyMediaUrl(url: string, requestedMode: string): SkinMode {
        return requestedMode === 'video' || (requestedMode === 'auto' && (window.LMSkinResolver?.classify(url) === 'video' || /\.(?:mp4|webm|ogv|mov)(?:[?#]|$)/i.test(url))) ? 'video' : 'image';
    }
    function useImage(im: SkinSource, src: string, ownedUrl: string | null, networkUrl: string, kind: string, original: Blob | null, project: SkinProject | null): void {
        var nextTainted = canvasAvailable ? checkTaint(im) : true;
        var d = dimensions(im);
        motionJob?.abort();
        var previous = img; img = null; stopMotion();
        if (previous && ownedUrl !== activeObjectUrl) revoke(activeObjectUrl);
        releaseSource(previous);
        img = im; activeObjectUrl = ownedUrl; currentSource = src; resolvedSource = networkUrl; resolverKind = kind; loadDuration = Math.round(performance.now() - loadStarted);
        activeOriginal = original; activeProjectKind = project?.kind || (original ? 'media' : null);
        cachedExport = null; outCache = null; editorEffects = null; keyCanvas = null; keyBase = null; keySignature = ''; cropDirty = true; lastKeyFailed = false; editRevision++; estimateOut.value = '';
        if (canvasAvailable) {
            // A tainted canvas remains tainted after clearRect. Reset backing stores on source replacement.
            edCv.width = edCv.width; pvCv.width = pvCv.width;
        }
        tainted = nextTainted; state = cleanState(project?.state);
        if (tainted || im instanceof HTMLVideoElement) state = cleanState({ ...state, keyEnabled: false }); history = []; future = []; gestureStart = null; pointers = {}; pinch = null;
        loading = false; webglResult = 'notTested';
        beforeState = cleanState(); beforeToggle.checked = false;
        if (project) { nameIn.value = project.nick; colorSel.value = project.color; resolutionIn.value = String(project.resolution); }
        videoControls.hidden = !(im instanceof HTMLVideoElement);
        motionStart.value = '0'; motionLength.value = String(im instanceof HTMLVideoElement && Number.isFinite(im.duration) ? Math.min(3, Math.max(0.5, im.duration)) : 3); motionResult.value = '';
        if (im instanceof HTMLVideoElement) {
            seekIn.value = '0'; videoLabel('play');
            im.removeAttribute('data-lm-disposed');
            if (project && Number.isFinite(im.duration)) { im.currentTime = clamp(project.time, 0, im.duration, 0); seekIn.value = String(im.currentTime); }
            im.addEventListener('play', function () { if (img === im) { videoLabel('pause'); scheduleMotion(); } });
            im.addEventListener('pause', function () { if (img === im) { videoLabel('play'); stopMotion(); redraw(true); scheduleDraft(); } });
            im.addEventListener('seeking', function () { if (img === im) syncControls(); });
            im.playbackRate = clamp(videoRate.value, 0.25, 2, 1);
            var video = im;
            function updateVideoTime(): void {
                if (img !== video) return;
                var finiteDur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
                seekIn.max = String(finiteDur);
                seekIn.disabled = finiteDur <= 0;
                var cur = Number.isFinite(video.currentTime) ? clamp(video.currentTime, 0, finiteDur || Math.max(0, video.currentTime), 0) : 0;
                seekIn.value = String(cur);
                videoTime.value = studioText('videoTime', [cur.toFixed(1), finiteDur > 0 ? finiteDur.toFixed(1) : '?']);
            }
            im.addEventListener('timeupdate', updateVideoTime);
            im.addEventListener('durationchange', function () {
                if (img !== video) return;
                updateVideoTime();
                if (!Number.isFinite(video.duration) || video.duration <= 0) note(studioText('videoSeekLive'), true);
            });
            updateVideoTime();
            im.addEventListener('seeked', function () { if (img === im) { updateVideoTime(); syncControls(); redraw(true); scheduleDraft(); } });
            im.addEventListener('loadeddata', function () { if (img === im) { updateVideoTime(); syncControls(); redraw(true); } });
            im.addEventListener('error', function () {
                if (img !== video || video.getAttribute('data-lm-disposed') === '1') return;
                motionJob?.abort();
                stopMotion();
                note(studioText('videoSourceFailed'), true);
                syncControls();
            });
            im.addEventListener('stalled', function () {
                if (img === video && video.getAttribute('data-lm-disposed') !== '1') note(studioText('loading'), true);
            });
            im.addEventListener('playing', function () {
                if (img === video && video.getAttribute('data-lm-disposed') !== '1') setStatus('loaded', false, [d.x + ' × ' + d.y]);
            });
        }
        syncControls();
        if (!canvasAvailable) setStatus('canvasUnavailable', true);
        else if (tainted) setStatus('tainted', true);
        else setStatus('loaded', false, [d.x + ' × ' + d.y]);
        showDiagnostics();
        redraw(true); scheduleDraft();
    }
    function draftFingerprint(): string {
        var vt = img instanceof HTMLVideoElement && Number.isFinite(img.currentTime) ? Math.round(img.currentTime * 10) : 0;
        return [loadSeq, editRevision, cleanName(nameIn.value), colorSel.value, exportSize(), vt].join('|');
    }
    function isDraftDirty(): boolean {
        return !!img && (!persistedDraftFingerprint || persistedDraftFingerprint !== draftFingerprint());
    }
    function loadSrc(src: string, mode: SkinMode = 'image', ownedUrl: string | null = null, onCommit?: () => void, original: Blob | null = null, project: SkinProject | null = null, design?: SharedDesign, onFailed?: () => void, onCancel?: () => void): void {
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
        var candidateCommitted = false;
        var settledLoad = false;
        function notifyFailed(cancelled: boolean): void {
            if (settledLoad) return;
            settledLoad = true;
            if (cancelled) { if (onCancel) onCancel(); else if (onFailed) onFailed(); }
            else if (onFailed) onFailed();
        }
        var timer = window.setTimeout(function () {
            if (seq === loadSeq && !candidateCommitted) {
                settledLoad = true;
                cancelLoad(false);
                note(studioText('timeout'), true);
                if (onFailed) onFailed();
            }
        }, LOAD_TIMEOUT);
        function detach(source: SkinSource | null): void {
            if (!source) return;
            source.onload = null; source.onerror = null;
            if (source instanceof HTMLVideoElement) source.onloadeddata = null;
        }
        activeCleanup = function () {
            clearTimeout(timer); detach(candidate);
            if (!candidateCommitted) {
                releaseSource(candidate);
                if (candidate instanceof HTMLImageElement) candidate.removeAttribute('src');
                revoke(ownedUrl);
                notifyFailed(true);
            }
        };
        function attempt(cors: boolean): void {
            if (seq !== loadSeq) return;
            var networkUrl = urls[index];
            var im: SkinSource = mode === 'video' ? document.createElement('video') : new Image(); candidate = im;
            if (cors) im.crossOrigin = 'anonymous';
            if (im instanceof HTMLVideoElement) { im.muted = true; im.loop = true; im.playsInline = true; im.preload = 'auto'; }
            function ready(): void {
                if (seq !== loadSeq || candidate !== im || candidateCommitted) return;
                clearTimeout(timer); detach(im);
                try {
                    if (!sourceWithinBudget(im)) {
                        candidateCommitted = false;
                        settledLoad = true;
                        cancelLoad(false);
                        note(studioText('dimensionLimit'), true);
                        if (onFailed) onFailed();
                        return;
                    }
                    useImage(im, src, ownedUrl, networkUrl, entry?.kind || 'direct', original, project);
                    candidateCommitted = true;
                    settledLoad = true;
                    activeCleanup = null;
                    if (onCommit) onCommit();
                    if (design) { state = cleanState(design.state); if (tainted || im instanceof HTMLVideoElement) state = cleanState({ ...state, keyEnabled: false }); nameIn.value = design.nick; colorSel.value = design.color; resolutionIn.value = String(design.resolution); if (im instanceof HTMLVideoElement && Number.isFinite(im.duration)) im.currentTime = clamp(design.time, 0, im.duration, 0); syncControls(); redraw(true); scheduleDraft(); }
                } catch (_) {
                    if (!candidateCommitted) {
                        releaseSource(im);
                        if (im instanceof HTMLImageElement) im.removeAttribute('src');
                        revoke(ownedUrl);
                    }
                    activeCleanup = null;
                    loading = false;
                    syncControls();
                    setStatus('loadFailed', true);
                    notifyFailed(false);
                }
            }
            if (im instanceof HTMLVideoElement) im.onloadeddata = ready; else im.onload = ready;
            im.onerror = function () {
                if (seq !== loadSeq || candidate !== im || candidateCommitted) return;
                detach(im); releaseSource(im);
                if (index + 1 < urls.length) { index++; attempt(cors); }
                else if (cors) { index = 0; attempt(false); }
                else { settledLoad = true; cancelLoad(false); setStatus('loadFailed', true); if (onFailed) onFailed(); }
            };
            im.src = networkUrl;
        }
        attempt(!local);
    }
    function loadUrl(): void {
        var u = validSrc(urlIn.value);
        if (!u) { cancelLoad(false); setStatus('needHttps', true); return; }
        loadSrc(u, classifyMediaUrl(u, modeIn.value));
    }
    function loadFile(f: File | null | undefined): void {
        if (!f) return;
        if (/\.lmskin$/i.test(f.name)) { void importPortable(f); return; }
        var video = /^video\//.test(f.type || '') || /\.(mp4|webm|mov|ogv)$/i.test(f.name);
        var image = /^image\//.test(f.type || '') || /\.(png|jpe?g|gif|webp|avif|bmp|ico)$/i.test(f.name);
        if (!video && !image) { setStatus('notAnImage', true); return; }
        if (f.size > MAX_FILE) { setStatus('fileTooLarge', true); return; }
        try {
            var objectUrl = URL.createObjectURL(f); modeIn.value = 'auto';
            loadSrc(objectUrl, video ? 'video' : 'image', objectUrl, function () { urlIn.value = ''; }, f);
        } catch (_) { setStatus('loadFailed', true); }
    }
    function checkWebGL(): void {
        if (!img || loading) return;
        if (tainted) { webglResult = 'corsBlocked'; showDiagnostics(); return; }
        var c = document.createElement('canvas'); c.width = c.height = 2;
        var gl = c.getContext('webgl');
        if (!gl) { webglResult = 'unavailable'; showDiagnostics(); return; }
        var texture = gl.createTexture();
        try {
            if (!texture) throw new Error('Texture allocation failed');
            var d = dimensions(img);
            if (Math.max(d.x, d.y) > Number(gl.getParameter(gl.MAX_TEXTURE_SIZE))) { webglResult = 'textureLimit'; return; }
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
            webglResult = gl.getError() === gl.NO_ERROR ? 'texturePassed' : 'textureFailed';
        } catch (_) { webglResult = 'textureFailed'; }
        finally { if (texture) gl.deleteTexture(texture); gl.getExtension('WEBGL_lose_context')?.loseContext(); showDiagnostics(); }
    }

    /* ═══ Export ═══ */

    // Record a separate muted decoder into a bounded canvas stream. The editor's source,
    // playback position, and undo history are never changed by recording.
    function motionMime(): string {
        if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') return '';
        return ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'].find(function (mime) { return MediaRecorder.isTypeSupported(mime); }) || '';
    }
    function runMediaStep(video: HTMLVideoElement, event: string, signal: AbortSignal, trigger?: () => void): Promise<void> {
        return new Promise(function (resolve, reject) {
            var settled = false;
            var timer = window.setTimeout(function () { finish(new Error('media timeout')); }, 10000);
            function finish(error?: Error): void {
                if (settled) return;
                settled = true;
                clearTimeout(timer); video.removeEventListener(event, ready); video.removeEventListener('error', failed); signal.removeEventListener('abort', aborted);
                if (error) reject(error); else resolve();
            }
            function ready(): void { finish(); }
            function failed(): void { finish(new Error('media error')); }
            function aborted(): void { finish(new Error('cancel')); }
            video.addEventListener(event, ready, { once: true }); video.addEventListener('error', failed, { once: true }); signal.addEventListener('abort', aborted, { once: true });
            if (signal.aborted) { aborted(); return; }
            if (trigger) {
                try { trigger(); }
                catch (err) { finish(err instanceof Error ? err : new Error(String(err))); }
            }
        });
    }
    function runPlayStep(video: HTMLVideoElement, signal: AbortSignal): Promise<void> {
        return new Promise(function (resolve, reject) {
            var settled = false;
            var timer = window.setTimeout(function () { finish(new Error('media timeout')); }, 10000);
            function finish(error?: Error): void {
                if (settled) return;
                settled = true;
                clearTimeout(timer); signal.removeEventListener('abort', aborted); video.removeEventListener('error', failed);
                if (error) reject(error); else resolve();
            }
            function failed(): void { finish(new Error('media error')); }
            function aborted(): void { finish(new Error('cancel')); }
            if (signal.aborted) { aborted(); return; }
            signal.addEventListener('abort', aborted, { once: true });
            video.addEventListener('error', failed, { once: true });
            try {
                Promise.resolve(video.play()).then(function () { finish(); }, function (err) { finish(err instanceof Error ? err : new Error(String(err))); });
            } catch (err) { finish(err instanceof Error ? err : new Error(String(err))); }
        });
    }
    async function recordMotion(): Promise<void> {
        if (motionJob || !canExport() || !(img instanceof HTMLVideoElement)) { note(studioText('motionInvalid'), true); return; }
        var mime = motionMime();
        if (!mime) { note(studioText('motionUnsupported'), true); return; }
        var source = img, seq = loadSeq, editState = cleanState(state);
        var start = Number(motionStart.value), length = Number(motionLength.value);
        if (!Number.isFinite(start) || start < 0 || start > 86400 || !Number.isFinite(length) || length < 0.5 || length > 10 || (Number.isFinite(source.duration) && start >= source.duration - 0.1)) { note(studioText('motionInvalid'), true); return; }
        if (Number.isFinite(source.duration)) length = Math.min(length, source.duration - start);
        var size = Number(motionSize.value); if (![256, 512, 1024].includes(size)) size = 512;
        var fps = Number(motionFps.value); if (![15, 24, 30].includes(fps)) fps = 24;
        var bitrate = Math.round(clamp(motionBitrate.value, 0.5, 3, 1.5) * 1000000);
        var name = fileName(nameIn.value || 'Skinchecker').replace(/\.png$/, '.webm');
        var controller = new AbortController(), signal = controller.signal;
        motionJob = controller; motionProgress.hidden = false; motionProgress.value = 0; motionResult.value = studioText('motionProgress', [0]); syncControls();
        var video = document.createElement('video'), stream: MediaStream | null = null, recorder: MediaRecorder | null = null, frame = 0, timer = 0;
        var chunks: Blob[] = [], total = 0, oversized = false;
        function stopForVisibility(): void { if (document.hidden) controller.abort(); }
        document.addEventListener('visibilitychange', stopForVisibility);
        try {
            if (document.hidden) throw new Error('hidden');
            video.muted = true; video.playsInline = true; video.preload = 'auto'; video.loop = false;
            if (source.crossOrigin !== null) video.crossOrigin = source.crossOrigin;
            await runMediaStep(video, 'loadeddata', signal, function () { video.src = source.currentSrc || source.src; });
            if (!sourceWithinBudget(video) || signal.aborted || seq !== loadSeq) throw new Error('source changed');
            if (start > 0) await runMediaStep(video, 'seeked', signal, function () { video.currentTime = start; });
            var canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
            var ctx = context2d(canvas);
            function paint(): void { ctx.clearRect(0, 0, size, size); drawArtwork(ctx, size, editState, video, true); ctx.save(); ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, size, size); ctx.restore(); }
            /* Arm playback confirmation under explicit abort + timeout watchdog (#132 WEB-R01 R04). */
            await runPlayStep(video, signal);
            if (signal.aborted || seq !== loadSeq || document.hidden) throw new Error('cancel');
            if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) await runMediaStep(video, 'canplay', signal);
            paint(); ctx.getImageData(0, 0, 1, 1);
            stream = canvas.captureStream(fps); recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate });
            var activeRecorder = recorder;
            var result = new Promise<Blob>(function (resolve, reject) {
                function stop(): void { if (activeRecorder.state !== 'inactive') activeRecorder.stop(); }
                function abort(): void { stop(); reject(new Error('cancel')); }
                signal.addEventListener('abort', abort, { once: true });
                activeRecorder.ondataavailable = function (e) { if (!e.data.size) return; total += e.data.size; if (total > MAX_FILE) { oversized = true; controller.abort(); return; } chunks.push(e.data); };
                activeRecorder.onerror = function () { reject(new Error('recorder')); };
                activeRecorder.onstop = function () { signal.removeEventListener('abort', abort); if (signal.aborted || !total) reject(new Error('cancel')); else resolve(new Blob(chunks, { type: activeRecorder.mimeType || mime })); };
                var started = performance.now(), previousFrame = -Infinity;
                function tick(now: number): void {
                    if (signal.aborted || seq !== loadSeq) { controller.abort(); return; }
                    var elapsed = Math.max(0, video.currentTime - start);
                    if (now - previousFrame >= 1000 / fps - 2 && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
                        try { paint(); } catch (_) { controller.abort(); return; }
                        previousFrame = now;
                        var percent = Math.min(100, Math.round(100 * elapsed / length)); motionProgress.value = percent; motionResult.value = studioText('motionProgress', [percent]);
                    }
                    if (elapsed >= length || video.ended) { stop(); return; }
                    if (now - started > (length + 8) * 1000) { controller.abort(); return; }
                    frame = requestAnimationFrame(tick);
                }
                timer = window.setTimeout(function () { controller.abort(); }, (length + 10) * 1000);
                activeRecorder.start(250);
                frame = requestAnimationFrame(tick);
            });
            var blob = await result;
            if (!signal.aborted && seq === loadSeq) { saveBlob(blob, name); motionProgress.value = 100; motionResult.value = studioText('motionComplete', [Math.ceil(blob.size / 1024)]); }
        } catch (_) { if (seq === loadSeq) motionResult.value = studioText(oversized ? 'motionLimit' : signal.aborted ? 'motionCancelled' : 'motionFailed'); }
        finally {
            cancelAnimationFrame(frame); clearTimeout(timer);
            if (recorder && recorder.state !== 'inactive') { try { recorder.stop(); } catch (_) {} }
            stream?.getTracks().forEach(function (track) { track.stop(); }); releaseSource(video);
            document.removeEventListener('visibilitychange', stopForVisibility);
            if (motionJob === controller) motionJob = null; motionProgress.hidden = true; syncControls();
        }
    }
    // Independent sequential batch processing. No active source, undo history,
    // draft, collection or shared colour-key cache is changed.
    var BATCH_INPUT_LIMIT = 40 * 1024 * 1024, BATCH_OUTPUT_LIMIT = 32 * 1024 * 1024;
    function selectedBatch(): File[] { return Array.from(batchFiles.files || []); }
    function validBatch(files: File[]): boolean {
        return files.length > 0 && files.length <= 12 && files.every(function (file) { return file.size > 0 && file.size <= MAX_FILE; }) && files.reduce(function (n, file) { return n + file.size; }, 0) <= BATCH_INPUT_LIMIT;
    }
    function syncBatchControls(): void {
        batchRun.disabled = !canvasAvailable || !!batchJob || !validBatch(selectedBatch());
        batchCancel.disabled = !batchJob;
        batchFiles.disabled = batchFit.disabled = batchSize.disabled = !canvasAvailable || !!batchJob;
        batchStyle.disabled = !canvasAvailable || !!batchJob || loading || !img;
    }
    // Standard ZIP32 stored entries (PNG is already compressed). ASCII names only,
    // CRC-32, bounded sizes and no dependency on a third-party archive library.
    var zipCrcTable: Uint32Array | null = null;
    function zipCrc32(bytes: Uint8Array): number {
        var table = zipCrcTable;
        if (!table) { table = new Uint32Array(256); for (var n = 0; n < 256; n++) { var v = n; for (var bit = 0; bit < 8; bit++) v = (v >>> 1) ^ ((v & 1) ? 0xedb88320 : 0); table[n] = v; } zipCrcTable = table; }
        var crc = 0xffffffff;
        for (var i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ table[(crc ^ bytes[i]) & 255];
        return (crc ^ 0xffffffff) >>> 0;
    }
    interface BatchEntry { name: string; bytes: Uint8Array; }
    function makeStoredZip(entries: BatchEntry[]): Blob {
        var parts: BlobPart[] = [], central: BlobPart[] = [], offset = 0, centralSize = 0;
        var encoder = new TextEncoder();
        for (var entry of entries) {
            var name = encoder.encode(entry.name), data = entry.bytes, crc = zipCrc32(data);
            var local = new Uint8Array(30 + name.length), l = new DataView(local.buffer);
            l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(12, 33, true);
            l.setUint32(14, crc, true); l.setUint32(18, data.length, true); l.setUint32(22, data.length, true); l.setUint16(26, name.length, true); local.set(name, 30);
            var recordHeader = new Uint8Array(46 + name.length), c = new DataView(recordHeader.buffer);
            c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(14, 33, true);
            c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, offset, true); recordHeader.set(name, 46);
            parts.push(local, data); central.push(recordHeader);
            offset += local.length + data.length; centralSize += recordHeader.length;
        }
        var end = new Uint8Array(22), e = new DataView(end.buffer);
        e.setUint32(0, 0x06054b50, true); e.setUint16(8, entries.length, true); e.setUint16(10, entries.length, true); e.setUint32(12, centralSize, true); e.setUint32(16, offset, true);
        return new Blob([...parts, ...central, end], { type: 'application/zip' });
    }
    function loadBatchImage(file: File, url: string, signal: AbortSignal): Promise<HTMLImageElement> {
        return new Promise(function (resolve, reject) {
            var im = new Image(), timer = window.setTimeout(function () { finish(false); }, 10000);
            function finish(ok: boolean): void {
                clearTimeout(timer); im.onload = im.onerror = null; signal.removeEventListener('abort', abort);
                if (ok && !signal.aborted) resolve(im); else { im.removeAttribute('src'); reject(new Error('decode ' + file.name)); }
            }
            function abort(): void { finish(false); }
            im.onload = function () { finish(true); }; im.onerror = function () { finish(false); };
            signal.addEventListener('abort', abort, { once: true });
            if (signal.aborted) abort(); else im.src = url;
        });
    }
    async function exportBatch(): Promise<void> {
        if (batchJob || !canvasAvailable) return;
        var files = selectedBatch();
        if (!validBatch(files)) { batchStatus.value = studioText('batchInvalid'); return; }
        var size = Number(batchSize.value); if (![128, 256, 512, 1024].includes(size)) size = 512;
        var style = batchStyle.checked && img && !loading ? artworkOnly(state) : {}, fit = batchFit.checked;
        var job = new AbortController(), signal = job.signal, entries: BatchEntry[] = [], skipped: string[] = [], total = 0;
        var canvas: HTMLCanvasElement | null = null;
        batchJob = job; syncBatchControls(); batchProgress.max = files.length; batchProgress.value = 0; batchProgress.hidden = false;
        try {
            canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
            var ctx = context2d(canvas); ctx.imageSmoothingQuality = 'high';
            for (var i = 0; i < files.length; i++) {
                if (signal.aborted) throw new Error('cancel');
                var file = files[i], url: string | null = null, image: HTMLImageElement | null = null;
                batchStatus.value = studioText('batchProgress', [i + 1, files.length]);
                try {
                    url = URL.createObjectURL(file);
                    image = await loadBatchImage(file, url, signal);
                    if (!sourceWithinBudget(image)) throw new Error('dimensions');
                    var d = dimensions(image), crop = cleanState({ ...style, zoom: fit ? wholeImageZoom(d.x, d.y) : 1, keyEnabled: false });
                    ctx.clearRect(0, 0, size, size); drawArtwork(ctx, size, crop, image, false);
                    var blob = await encodePng(canvas), bytes = new Uint8Array(await blob.arrayBuffer());
                    if (signal.aborted) throw new Error('cancel');
                    total += bytes.length;
                    if (total > BATCH_OUTPUT_LIMIT) throw new Error('budget');
                    var stem = file.name.replace(/\.[^.]*$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 50) || 'skin';
                    entries.push({ name: String(i + 1).padStart(2, '0') + '-' + stem + '.png', bytes: bytes });
                } catch (error) {
                    if (signal.aborted || (error instanceof Error && (error.message === 'budget' || /quota|memory/i.test(error.message)))) throw error;
                    skipped.push(file.name.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 180));
                    // Clear taint/backing store after an unreadable source.
                    canvas.width = size; ctx.imageSmoothingQuality = 'high';
                } finally { if (image) image.removeAttribute('src'); if (url) URL.revokeObjectURL(url); }
                batchProgress.value = i + 1;
                // Yield so progress and cancellation remain responsive.
                await new Promise<void>(function (resolve) { window.setTimeout(resolve, 0); });
            }
            if (signal.aborted) throw new Error('cancel');
            if (!entries.length) { batchStatus.value = studioText('batchNone'); return; }
            var count = entries.length;
            if (skipped.length) entries.push({ name: 'batch-report.txt', bytes: new TextEncoder().encode(studioText('batchReportHeader') + '\n' + skipped.join('\n') + '\n') });
            var zip = makeStoredZip(entries);
            if (zip.size > BATCH_OUTPUT_LIMIT) throw new Error('budget');
            saveBlob(zip, 'legend-skins-' + new Date().toISOString().slice(0, 10) + '.zip');
            batchStatus.value = studioText('batchDone', [count, skipped.length]);
        } catch (error) { batchStatus.value = studioText(signal.aborted ? 'batchCancelled' : error instanceof Error && error.message === 'budget' ? 'batchTooLarge' : 'batchFailed'); }
        finally {
            if (canvas) canvas.width = canvas.height = 1;
            if (batchJob === job) { batchJob = null; batchProgress.hidden = true; }
            syncBatchControls();
        }
    }
    function saveBlob(blob: Blob, name: string): void {
        var url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url; a.download = name; a.rel = 'noopener'; a.style.display = 'none';
        document.body.appendChild(a); a.click(); a.remove();
        window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
    }
    function encodeCanvas(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
        return new Promise(function (resolve, reject) {
            try { canvas.toBlob(function (blob) { if (blob) resolve(blob); else reject(new Error('encoding failed')); }, mime, quality); }
            catch (e) { reject(e); }
        });
    }
    async function encodeExport(canvas: HTMLCanvasElement, mime: string, quality: number, target: number): Promise<Blob> {
        var high = clamp(quality, 0.1, 1, 0.9);
        var best = await encodeCanvas(canvas, mime, high);
        if (!target || mime !== 'image/webp' || best.type !== mime || best.size <= target) return best;
        var low = 0.1, smallest = await encodeCanvas(canvas, mime, low), feasible: Blob | null = smallest.size <= target ? smallest : null;
        if (smallest.type !== mime) return smallest;
        if (smallest.size < best.size) best = smallest;
        for (var i = 0; i < 6; i++) {
            var mid = (low + high) / 2, blob = await encodeCanvas(canvas, mime, mid);
            if (blob.type !== mime) return blob;
            if (blob.size < best.size) best = blob;
            if (blob.size <= target) { feasible = blob; low = mid; } else high = mid;
        }
        return feasible || best;
    }
    async function exportImage(estimateOnly: boolean): Promise<void> {
        if (!canExport() || encoding) return;
        var seq = loadSeq, revision = editRevision, size = exportSize(), mime = formatIn.value === 'webp' ? 'image/webp' : 'image/png';
        var quality = clamp(qualityIn.value, 10, 100, 90) / 100, target = mime === 'image/webp' ? Math.round(clamp(targetIn.value, 0, 4096, 0)) * 1024 : 0;
        var name = fileName(nameIn.value || 'Skinchecker');
        encoding = true; syncControls(); estimateOut.value = studioText('exportWorking');
        try {
            var key = [seq, revision, size, mime, quality, target].join('|'), still = !(img instanceof HTMLVideoElement);
            var blob = still && cachedExport?.key === key ? cachedExport.blob : await encodeExport(renderOut(size), mime, quality, target);
            if (seq !== loadSeq || revision !== editRevision) return;
            if (still && blob.size <= 8 * 1024 * 1024) cachedExport = { key: key, blob: blob };
            var kb = Math.round(blob.size / 1024);
            estimateOut.value = studioText('exportEstimate', [size, kb, blob.type]);
            if (target && blob.size > target) note(studioText('targetMiss', [kb, target / 1024]), true);
            if (!estimateOnly) saveBlob(blob, blob.type === 'image/webp' ? name.replace(/\.png$/, '.webp') : name);
        } catch (_) { if (seq === loadSeq) setStatus('exportFailed', true); }
        finally { encoding = false; syncControls(); }
    }
    function download() { void exportImage(false); }
    async function downloadPreview(): Promise<void> {
        if (!canExport()) return;
        var seq = loadSeq, revision = editRevision;
        var outName = fileName(nameIn.value || 'Skinchecker').replace(/\.png$/, '-preview.png');
        var canvas = document.createElement('canvas'); canvas.width = pvCv.width; canvas.height = pvCv.height;
        try { drawPreview(); canvas.width = pvCv.width; canvas.height = pvCv.height; context2d(canvas).drawImage(pvCv, 0, 0); var blob = await encodePng(canvas); if (seq === loadSeq && revision === editRevision) { saveBlob(blob, outName); note(studioText('previewExported')); } }
        catch (_) { setStatus('exportFailed', true); }
    }
    function scaledLegacyDataUrl(sourceCanvas: HTMLCanvasElement): string {
        for (var i = 0; i < SAVE_SIZES.length; i++) {
            var s = SAVE_SIZES[i], c = document.createElement('canvas');
            c.width = c.height = s;
            context2d(c).drawImage(sourceCanvas, 0, 0, s, s);
            var d = c.toDataURL('image/png');
            if (isPngDataUrl(d)) return d;
        }
        return '';
    }
    function smallDataUrl() {
        for (var i = 0; i < SAVE_SIZES.length; i++) {
            var d = renderOut(SAVE_SIZES[i]).toDataURL('image/png');
            if (isPngDataUrl(d)) return d;
        }
        return '';
    }
    function keepLegacy(snapDataUrl?: string, snapNick?: string) {
        if (!snapDataUrl && (!img || tainted || loading)) return;
        var d = snapDataUrl || '';
        if (!d) { try { d = smallDataUrl(); } catch (e) { setStatus('exportFailedTainted', true); return; } }
        if (!d) { setStatus('storageFull', true); return; }
        var old = loadList();
        if (old.length >= MAX_SAVED && !old.some(function (item) { return item.d === d; })) { note(studioText('collectionFull'), true); return; }
        var list = addToList(old, { n: snapNick ?? (nameIn.value || studioText('defaultName')), d: d, t: Date.now() });
        if (storeList(list)) { setStatus('kept'); }
        else { setStatus('storageFull', true); }
        renderList();
    }
    interface SharedDesign {
        v: 1; url: string; mode: SkinMode; state: SkinState; nick: string; color: string; time: number; resolution: number;
    }
    function shareableSource(raw: unknown): string {
        if (typeof raw !== 'string' || raw.length > 1600) return '';
        var url = validSrc(raw);
        return /^https:\/\//i.test(url) ? url : '';
    }
    function parseDesign(hash: string): SharedDesign | null {
        if (!hash.startsWith('#design=') || hash.length > 10000) return null;
        try {
            var d = record(JSON.parse(decodeURIComponent(hash.slice(8)))), url = shareableSource(d['url']);
            if (d['v'] !== 1 || !url || (d['mode'] !== 'image' && d['mode'] !== 'video')) return null;
            return { v: 1, url: url, mode: d['mode'], state: cleanState(d['state']), nick: cleanName(d['nick']), color: hexColor(d['color'], ''), time: clamp(d['time'], 0, 86400, 0), resolution: validResolution(d['resolution']) };
        } catch (_) { return null; }
    }
    function copyDesign(): void {
        var url = shareableSource(currentSource), seq = loadSeq, sourceSnap = currentSource;
        if (!img || loading || !url || !navigator.clipboard?.writeText) { note(studioText('shareUnavailable'), true); return; }
        var design: SharedDesign = { v: 1, url: url, mode: img instanceof HTMLVideoElement ? 'video' : 'image', state: cleanState(state), nick: cleanName(nameIn.value), color: colorSel.value, time: img instanceof HTMLVideoElement ? img.currentTime : 0, resolution: exportSize() };
        var link = new URL(location.href); link.search = ''; link.hash = 'design=' + encodeURIComponent(JSON.stringify(design));
        navigator.clipboard.writeText(link.href).then(function () { if (seq === loadSeq && currentSource === sourceSnap) note(studioText('shareCopied')); }, function () { if (seq === loadSeq && currentSource === sourceSnap) setStatus('copyBlocked', true); });
    }
    function copyPng(): void {
        if (!canExport() || typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return;
        var seq = loadSeq, sourceSnap = currentSource;
        try {
            // Pass the encoder promise directly, retaining the user gesture on strict browsers.
            var blob = encodePng(renderOut(exportSize()));
            navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(function () {
                if (seq === loadSeq && currentSource === sourceSnap) note(studioText('pngCopied'));
            }, function () {
                if (seq === loadSeq && currentSource === sourceSnap) setStatus('copyBlocked', true);
            });
        } catch (_) { setStatus('copyBlocked', true); }
    }
    function paintSheetMotion(): void {
        var ctx = context2d(sheetMotionCanvas);
        ctx.clearRect(0, 0, 192, 192); ctx.drawImage(sheetFrames[sheetIndex], 0, 0, 192, 192);
    }
    function stopSheetMotion(): void {
        if (sheetTimer) clearInterval(sheetTimer);
        sheetTimer = 0; sheetMotion.hidden = true;
        sheetPlay.setAttribute('data-i18n', 'site.skins.skinchecker.sheetPlayback'); sheetPlay.textContent = studioText('sheetPlayback');
        context2d(sheetMotionCanvas).clearRect(0, 0, 192, 192);
    }
    function toggleSheetMotion(): void {
        if (sheetTimer) { stopSheetMotion(); return; }
        if (sheetBusy || !sheetCaptured.every(Boolean) || document.hidden) return;
        sheetIndex = 0; sheetMotion.hidden = false; paintSheetMotion();
        sheetPlay.setAttribute('data-i18n', 'site.skins.skinchecker.sheetStop'); sheetPlay.textContent = studioText('sheetStop');
        sheetTimer = window.setInterval(function () { if (document.hidden || !sheetMotion.closest('details')?.open) { stopSheetMotion(); return; } sheetIndex = 1 - sheetIndex; paintSheetMotion(); }, 500);
    }
    function swapSheetFrames(): void {
        if (sheetBusy || !sheetCaptured.every(Boolean)) return;
        var temp = document.createElement('canvas'); temp.width = temp.height = 512;
        context2d(temp).drawImage(sheetFrames[0], 0, 0);
        var a = context2d(sheetFrames[0]), b = context2d(sheetFrames[1]);
        a.clearRect(0, 0, 512, 512); a.drawImage(sheetFrames[1], 0, 0);
        b.clearRect(0, 0, 512, 512); b.drawImage(temp, 0, 0);
        if (sheetTimer) paintSheetMotion();
    }
    function syncSheet(): void {
        var key = sheetCaptured.every(Boolean) ? 'sheetReady' : sheetCaptured.some(Boolean) ? 'sheetOne' : 'sheetEmpty';
        sheetStatus.value = studioText(key); syncControls();
    }
    function captureSheetFrame(index: number): void {
        if (!canExport() || sheetBusy || (index !== 0 && index !== 1)) return;
        var canvas = sheetFrames[index], ctx = context2d(canvas);
        try {
            // Render into an independent canvas before replacing a previous capture.
            var crop = renderOut(512);
            context2d(crop).getImageData(0, 0, 1, 1);
            ctx.clearRect(0, 0, 512, 512); ctx.drawImage(crop, 0, 0);
            sheetCaptured[index] = true; if (sheetTimer) paintSheetMotion(); syncSheet();
        } catch (_) { setStatus('exportFailed', true); }
    }
    async function downloadSheet(): Promise<void> {
        if (sheetBusy || !canvasAvailable || !sheetCaptured.every(Boolean)) return;
        var outName = fileName(nameIn.value || 'Skinchecker').replace(/\.png$/, '-2frame.png');
        sheetBusy = true; syncControls();
        try {
            var canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 512;
            var ctx = context2d(canvas); ctx.drawImage(sheetFrames[0], 0, 0); ctx.drawImage(sheetFrames[1], 512, 0);
            var blob = await encodePng(canvas);
            saveBlob(blob, outName);
            note(studioText('sheetSaved'));
        } catch (_) { setStatus('exportFailed', true); }
        finally { sheetBusy = false; syncSheet(); }
    }
    function clearSheet(): void {
        if (sheetBusy) return;
        stopSheetMotion(); sheetFrames.forEach(function (canvas) { context2d(canvas).clearRect(0, 0, 512, 512); });
        sheetCaptured = [false, false]; syncSheet();
    }
    // Whitelist artwork only: no position, scale, rotation, media reference or
    // colour-key fields cross from one source to another.
    function artworkOnly(raw: unknown): Partial<SkinState> {
        var s = cleanState(raw);
        return { brightness: s.brightness!, contrast: s.contrast!, saturation: s.saturation!, hue: s.hue!, grayscale: s.grayscale!, sepia: s.sepia!, invert: s.invert!, vignette: s.vignette!, background: s.background!, backgroundGradient: s.backgroundGradient!, backgroundSecond: s.backgroundSecond!, borderColor: s.borderColor!, borderWidth: s.borderWidth!, borderGradient: s.borderGradient!, borderSecond: s.borderSecond!, gradientAngle: s.gradientAngle!, overlayText: s.overlayText!, overlayColor: s.overlayColor!, overlaySize: s.overlaySize!, overlayY: s.overlayY!, overlayFont: s.overlayFont!, overlayItalic: s.overlayItalic!, overlayShadow: s.overlayShadow!, overlayOutline: s.overlayOutline!, overlayOutlineColor: s.overlayOutlineColor! };
    }
    function exportStyleLibrary(): void {
        if (stylesBusy || !styles.length) return;
        try {
            saveBlob(new Blob([JSON.stringify({ version: 1, styles: styles }, null, 2)], { type: 'application/json' }), 'legend-artwork.lmstyles');
            note(studioText('stylesExported'));
        } catch (_) { note(studioText('styleStorage'), true); }
    }
    async function importStyleLibrary(file: File): Promise<void> {
        if (stylesBusy) return;
        stylesBusy = true; syncControls();
        try {
            if (!file.size || file.size > 65536) throw new Error('size');
            var data = record(JSON.parse(await file.text()));
            if (data['version'] !== 1 || !Array.isArray(data['styles']) || data['styles'].length > STYLE_LIMIT) throw new Error('schema');
            var incoming: ArtworkStyle[] = [], seen = new Set<string>();
            for (var raw of data['styles'] as unknown[]) {
                var item = record(raw);
                if (typeof item['name'] !== 'string' || typeof item['artwork'] !== 'object' || !item['artwork'] || Array.isArray(item['artwork'])) throw new Error('entry');
                var name = cleanName(item['name']);
                if (!name || seen.has(name)) throw new Error('name');
                seen.add(name); incoming.push({ name: name, artwork: artworkOnly(item['artwork']) });
            }
            // Read current storage only after asynchronous parsing, merge without overwriting.
            var next = readStyles(), names = new Set(next.map(function (item) { return item.name; }));
            var fresh = incoming.filter(function (item) { return !names.has(item.name); });
            if (next.length + fresh.length > STYLE_LIMIT) { note(studioText('styleFull'), true); return; }
            if (writeStyles(next.concat(fresh), styleSelect.value)) note(studioText('stylesImported', [fresh.length, incoming.length - fresh.length]));
        } catch (_) { note(studioText('stylesInvalid'), true); }
        finally { stylesBusy = false; syncControls(); }
    }
    function readStyles(): ArtworkStyle[] {
        try {
            var raw = localStorage.getItem(STYLE_KEY);
            if (!raw || raw.length > 65536) return [];
            var data: unknown = JSON.parse(raw);
            if (!Array.isArray(data)) return [];
            var result: ArtworkStyle[] = [], seen = new Set<string>();
            for (var entry of data.slice(0, STYLE_LIMIT)) {
                var item = record(entry), name = cleanName(item['name']);
                if (!name || seen.has(name)) continue;
                seen.add(name); result.push({ name: name, artwork: artworkOnly(item['artwork']) });
            }
            return result;
        } catch (_) { return []; }
    }
    function renderStyles(selected = styleSelect.value): void {
        styleSelect.replaceChildren();
        var empty = document.createElement('option'); empty.value = ''; empty.textContent = studioText('styleNone'); styleSelect.appendChild(empty);
        styles.forEach(function (item) { var option = document.createElement('option'); option.value = item.name; option.textContent = item.name; styleSelect.appendChild(option); });
        styleSelect.value = styles.some(function (item) { return item.name === selected; }) ? selected : '';
        syncControls();
    }
    function writeStyles(next: ArtworkStyle[], selected: string): boolean {
        try { localStorage.setItem(STYLE_KEY, JSON.stringify(next)); }
        catch (_) { note(studioText('styleStorage'), true); return false; }
        styles = next; renderStyles(selected); return true;
    }
    function saveArtworkStyle(): void {
        if (loading || !img) return;
        var name = cleanName(styleName.value);
        if (!name) { note(studioText('styleInvalid'), true); return; }
        var initial = readStyles(), idx = initial.findIndex(function (item) { return item.name === name; });
        var expectedArt = idx >= 0 ? JSON.stringify(initial[idx].artwork) : null;
        if (idx >= 0 && !window.confirm(studioText('styleReplace', [name]))) return;
        /* Re-read after confirmation to avoid clobbering concurrent cross-tab edits (WEB-100). */
        var next = readStyles(), latestIdx = next.findIndex(function (item) { return item.name === name; });
        var latestArt = latestIdx >= 0 ? JSON.stringify(next[latestIdx].artwork) : null;
        if ((idx >= 0 || latestIdx >= 0) && latestArt !== expectedArt) {
            styles = next; renderStyles(styleSelect.value);
            note(studioText('styleConflict'), true);
            return;
        }
        if (latestIdx < 0 && next.length >= STYLE_LIMIT) { note(studioText('styleFull'), true); return; }
        var item = { name: name, artwork: artworkOnly(state) };
        if (latestIdx >= 0) next[latestIdx] = item; else next.push(item);
        if (writeStyles(next, name)) note(studioText('styleSaved'));
    }
    function applyArtworkStyle(): void {
        if (loading || !img) return;
        var item = styles.find(function (s) { return s.name === styleSelect.value; });
        if (!item) return;
        edit(item.artwork); note(studioText('styleApplied'));
    }
    function deleteArtworkStyle(): void {
        var name = styleSelect.value;
        if (!name || !window.confirm(studioText('styleDeleteConfirm', [name]))) return;
        if (writeStyles(readStyles().filter(function (item) { return item.name !== name; }), '')) note(studioText('styleDeleted'));
    }
    function copyDataUrl() {
        if (!canExport()) return;
        var d = '';
        var size = exportSize();
        try { d = renderOut(size).toDataURL('image/png'); } catch (e) { setStatus('exportFailed', true); return; }
        if (d.length > MAX_COPY_CHARS || !d.startsWith('data:image/png;base64,')) { setStatus('exportFailed', true); return; }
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
            empty.textContent = studioText('nothingKeptYet');
            listEl.appendChild(empty);
            return;
        }
        list.forEach(function (e) {
            var it = document.createElement('div');
            it.className = 'saved-item';
            var im = document.createElement('img');
            im.alt = e.n; im.setAttribute('data-i18n-title', 'site.skins.skinchecker.openInEditor'); im.title = studioText('openInEditor'); im.src = e.d;
            var open = document.createElement('button'); open.type = 'button'; open.className = 'saved-open'; open.setAttribute('aria-label', e.n);
            open.addEventListener('click', function () { loadSrc(e.d, 'image', null, function () { nameIn.value = e.n; urlIn.value = ''; modeIn.value = 'auto'; }); });
            open.appendChild(im); it.appendChild(open);
            var sp = document.createElement('span');
            sp.textContent = e.n;
            it.appendChild(sp);
            var del = document.createElement('button');
            del.className = 'btn';
            del.setAttribute('data-i18n', 'site.skins.skinchecker.delete');
            del.textContent = studioText('delete');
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
    interface SkinProject {
        v: 1;
        source: Blob;
        kind: 'media' | 'snapshot';
        mode: SkinMode;
        state: SkinState;
        nick: string;
        color: string;
        time: number;
        resolution: number;
    }
    interface StudioSkin {
        id: string;
        n: string;
        image: Blob;
        thumbnail: Blob;
        t: number;
        favorite: boolean;
        project?: SkinProject;
    }
    function recordBytes(item: StudioSkin): number {
        return item.image.size + item.thumbnail.size + (item.project?.source instanceof Blob ? item.project.source.size : 0);
    }
    function validProject(item: StudioSkin): SkinProject | null { return normalizeProject(item.project); }
    function isValidProjectShape(kind: unknown, mode: unknown): boolean {
        return (kind === 'media' || kind === 'snapshot') && (mode === 'image' || mode === 'video') && (kind !== 'snapshot' || mode === 'image');
    }
    function normalizeProject(value: unknown): SkinProject | null {
        var p = record(value);
        if (!p || p['v'] !== 1 || !(p['source'] instanceof Blob) || p['source'].size <= 0 || p['source'].size > MAX_FILE || !isValidProjectShape(p['kind'], p['mode'])) return null;
        return { v: 1, source: p['source'], kind: p['kind'] as SkinProject['kind'], mode: p['mode'] as SkinMode, state: cleanState(p['state']), nick: cleanName(p['nick']), color: hexColor(p['color'], ''), time: clamp(p['time'], 0, 86400, 0), resolution: validResolution(p['resolution']) };
    }
    var DB_COUNT = 50;
    var DB_BYTES = 50 * 1024 * 1024;
    function openCollection(): Promise<IDBDatabase | null> {
        if (dbInstance) return Promise.resolve(dbInstance);
        if (dbOpening) return dbOpening;
        var settleDone = false;
        var opening: Promise<IDBDatabase | null> = new Promise(function (resolve) {
            var settled = false, expired = false;
            var clearSelf = function (): void { if (dbOpening === opening) dbOpening = null; };
            var timer = window.setTimeout(function () { if (!settled) { expired = true; settled = true; settleDone = true; dbLastError = true; clearSelf(); resolve(null); } }, 3000);
            function finish(db: IDBDatabase | null): void {
                if (settled) {
                    if (db && db !== dbInstance) { try { db.close(); } catch (_) {} }
                    return;
                }
                settled = true; settleDone = true; clearTimeout(timer);
                if (db) { dbInstance = db; dbLastError = false; } else { dbLastError = true; }
                clearSelf();
                resolve(db);
            }
            try {
                if (typeof indexedDB === 'undefined') { finish(null); return; }
                var request = indexedDB.open('lmSkinStudio', 1);
                request.onupgradeneeded = function () {
                    var db = request.result;
                    if (!db.objectStoreNames.contains('skins')) db.createObjectStore('skins', { keyPath: 'id' });
                    if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
                };
                request.onerror = function () { finish(null); };
                request.onblocked = function () { expired = true; finish(null); };
                request.onsuccess = function () {
                    var db = request.result;
                    /* Do NOT run legacy migration if this open attempt already timed out or blocked (WEB-041). */
                    if (expired || settled) { try { db.close(); } catch (_) {} return; }
                    db.onversionchange = function () { if (dbInstance === db) dbInstance = null; try { db.close(); } catch (_) {} };
                    db.onclose = function () { if (dbInstance === db) dbInstance = null; };
                    migrateLegacy(db, function () { return expired || settled; }).then(
                        function () { if (expired || settled) { try { db.close(); } catch (_) {} } else finish(db); },
                        function () { try { db.close(); } catch (_) {} finish(null); }
                    );
                };
            } catch (_) { finish(null); }
        });
        /* Only cache opening promise if still pending; synchronous failures must not latch null (WEB-040). */
        if (!settleDone) dbOpening = opening;
        return opening;
    }
    function dataBlob(value: string): Blob {
        var encoded = value.slice(value.indexOf(',') + 1);
        var bytes = atob(encoded), data = new Uint8Array(bytes.length);
        for (var i = 0; i < bytes.length; i++) data[i] = bytes.charCodeAt(i);
        return new Blob([data], { type: 'image/png' });
    }
    async function migrateLegacy(db: IDBDatabase, isExpired?: () => boolean): Promise<void> {
        if (isExpired && isExpired()) return;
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
        if (isExpired && isExpired()) return;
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
                    var bytes = existing.concat(fresh).reduce(function (n, item) { return n + recordBytes(item); }, 0);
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
                    var bytes = rest.reduce(function (n, r) { return n + recordBytes(r); }, recordBytes(item));
                    if (rest.length >= DB_COUNT || bytes > DB_BYTES) { reason = 'Skin collection is full. Delete a skin first.'; tx.abort(); return; }
                    store.put(item);
                };
            } catch (e) { reject(e); }
        });
    }
    function mutateCollection(db: IDBDatabase, id: string, change: (current: StudioSkin) => StudioSkin): Promise<void> {
        return new Promise(function (resolve, reject) {
            try {
                var tx = db.transaction('skins', 'readwrite'), store = tx.objectStore('skins');
                tx.oncomplete = function () { resolve(); };
                tx.onerror = tx.onabort = function () { reject(tx.error || new Error('Skin collection update failed')); };
                var request = store.get(id);
                request.onsuccess = function () {
                    var current = request.result as StudioSkin | undefined;
                    if (!current) { tx.abort(); return; }
                    // Metadata edits cannot change the image or the byte budget.
                    var next = change(current);
                    store.put({ ...current, n: cleanName(next.n), favorite: next.favorite === true });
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
    function makePortableBlob(blob: Blob, mode: SkinMode, fileNameHint?: string): Blob | null {
        if (portableMime(blob.type, mode)) return blob;
        if (mode === 'image' && fileNameHint) {
            var ext = fileNameHint.toLowerCase();
            var inferred = /\.png$/i.test(ext) ? 'image/png'
                : /\.jpe?g$/i.test(ext) ? 'image/jpeg'
                    : /\.gif$/i.test(ext) ? 'image/gif'
                        : /\.webp$/i.test(ext) ? 'image/webp'
                            : /\.avif$/i.test(ext) ? 'image/avif'
                                : /\.bmp$/i.test(ext) ? 'image/bmp'
                                    : /\.ico$/i.test(ext) ? 'image/x-icon' : '';
            if (inferred && portableMime(inferred, 'image')) return new Blob([blob], { type: inferred });
        }
        return null;
    }
    async function makeProject(source: SkinSource, editState: SkinState, nick: string, color: string, resolution: number, original: Blob | null, kindOverride?: SkinProject['kind'] | null, timeOverride?: number, preSnapshotCanvas?: HTMLCanvasElement | null): Promise<SkinProject> {
        var mode: SkinMode = source instanceof HTMLVideoElement ? 'video' : 'image';
        var rawTime = timeOverride !== undefined ? timeOverride : (source instanceof HTMLVideoElement ? source.currentTime : 0);
        var time = Number.isFinite(rawTime) && mode === 'video' ? rawTime : 0;
        var kind: SkinProject['kind'] = (kindOverride !== undefined ? kindOverride : activeProjectKind) || 'media';
        var blob: Blob | null = null;
        if (original) {
            var nameHint = original instanceof File ? original.name : undefined;
            blob = makePortableBlob(original, mode, nameHint);
        }
        if (!blob) {
            var snapCv = preSnapshotCanvas;
            if (!snapCv) {
                var d = dimensions(source);
                var ratio = Math.min(1, MAX_SNAPSHOT_SIDE / Math.max(d.x, d.y));
                snapCv = document.createElement('canvas'); snapCv.width = Math.max(1, Math.round(d.x * ratio)); snapCv.height = Math.max(1, Math.round(d.y * ratio));
                context2d(snapCv).drawImage(source, 0, 0, snapCv.width, snapCv.height);
            }
            blob = await encodePng(snapCv);
            kind = 'snapshot'; mode = 'image'; time = 0;
        }
        if (!blob.size || blob.size > MAX_FILE || !isValidProjectShape(kind, mode) || !portableMime(blob.type, mode)) throw new Error('editable source invalid');
        return { v: 1, source: blob, kind: kind, mode: mode, state: cleanState(editState), nick: nick, color: color, time: clamp(time, 0, 86400, 0), resolution: validResolution(resolution) };
    }
    // One opt-in recovery slot in the existing meta store. Collection records and quotas
    // are untouched. A failed transaction leaves the previous recovery draft intact.
    function draftMessage(key: string, args?: readonly string[]): void {
        draftStatus.setAttribute('data-i18n', 'site.skins.skinchecker.' + key);
        if (args) draftStatus.setAttribute('data-i18n-vars', JSON.stringify(args)); else draftStatus.removeAttribute('data-i18n-vars');
        draftStatus.value = studioText(key, args);
    }
    function draftRecordRev(rec: Record<string, unknown>): string {
        if (!rec['project']) return '';
        if (typeof rec['rev'] === 'string' && rec['rev']) return rec['rev'];
        return String(typeof rec['t'] === 'number' ? rec['t'] : 0) + ':' + String(typeof rec['tabId'] === 'string' ? rec['tabId'] : '');
    }
    async function readDraft(): Promise<{ project: SkinProject | null; updatedAt: number; tabId: string; rev: string }> {
        const db = await openCollection(); if (!db) throw new Error('draft storage');
        return new Promise(function (resolve, reject) {
            var request = db.transaction('meta', 'readonly').objectStore('meta').get(DRAFT_KEY);
            request.onsuccess = function () {
                var rec = record(request.result);
                var proj = normalizeProject(rec['project']);
                resolve({
                    project: proj,
                    updatedAt: typeof rec['t'] === 'number' && isFinite(rec['t']) ? rec['t'] : 0,
                    tabId: typeof rec['tabId'] === 'string' ? rec['tabId'] : '',
                    rev: proj ? draftRecordRev(rec) : ''
                });
            };
            request.onerror = function () { reject(request.error); };
        });
    }
    async function writeDraft(project: SkinProject | null, force = false): Promise<'ok' | 'conflict'> {
        const db = await openCollection(); if (!db) throw new Error('draft storage');
        var now = Date.now();
        var nextRev = project ? (++draftWriteSeq + '-' + now + '-' + TAB_ID) : '';
        return new Promise(function (resolve, reject) {
            var tx = db.transaction('meta', 'readwrite'), store = tx.objectStore('meta');
            var status: 'ok' | 'conflict' = 'ok';
            tx.oncomplete = function () {
                if (status === 'ok') { baseDraftRev = nextRev; observedDraftRev = nextRev; }
                resolve(status);
            };
            tx.onerror = tx.onabort = function () { reject(tx.error || new Error('draft transaction')); };
            var checkReq = store.get(DRAFT_KEY);
            checkReq.onsuccess = function () {
                var existing = record(checkReq.result);
                var existingProj = !!existing['project'];
                var existingRev = existingProj ? draftRecordRev(existing) : '';
                /* Compare local write baseline against storage (never passively bumped on focus):
                 * block overwriting pre-existing unseen drafts (baseDraftRev === null), foreign updates,
                 * or drafts deleted externally while edited here (R08). */
                if (!force && ((baseDraftRev === null && existingProj) || (baseDraftRev !== null && existingRev !== baseDraftRev))) {
                    status = 'conflict';
                    return;
                }
                if (project) store.put({ project: project, t: now, tabId: TAB_ID, rev: nextRev }, DRAFT_KEY);
                else store.delete(DRAFT_KEY);
            };
        });
    }
    async function refreshDraft(): Promise<void> {
        var serial = draftSerial;
        try {
            var res = await readDraft(); if (serial !== draftSerial || draftBusy) return;
            draftExists = !!res.project;
            observedDraftRev = res.project ? res.rev : '';
            void observedDraftRev;
            if (draftAuto.checked && isDraftDirty()) {
                draftMessage('draftUnsaved', [cleanName(nameIn.value) || 'Skin']);
            } else {
                draftMessage(res.project ? 'draftAvailable' : 'draftNone', res.project ? [res.project.nick || 'Skin'] : undefined);
            }
            syncControls();
        } catch (_) { if (serial === draftSerial && !draftBusy) { draftMessage('draftFailure'); syncControls(); } }
    }
    function scheduleDraft(): void {
        clearTimeout(draftTimer); draftTimer = 0;
        if (draftSuspended || !draftAuto.checked || !canExport()) return;
        if (isDraftDirty()) draftMessage('draftUnsaved', [cleanName(nameIn.value) || 'Skin']);
        draftTimer = window.setTimeout(function () { draftTimer = 0; if (draftBusy || draftSuspended) scheduleDraft(); else void saveDraft(false); }, 1200);
    }
    async function saveDraft(manual = true): Promise<void> {
        if (draftBusy || !img || !canExport()) return;
        clearTimeout(draftTimer); draftTimer = 0;
        var seq = loadSeq, fpSnap = draftFingerprint(), source = img, snapshot = cleanState(state), nick = cleanName(nameIn.value), color = colorSel.value, resolution = exportSize(), original = activeOriginal, frameTime = source instanceof HTMLVideoElement ? source.currentTime : 0, kindSnap = activeProjectKind;
        var wasRemoteVideo = source instanceof HTMLVideoElement && !original;
        draftBusy = true; ++draftSerial; syncControls(); draftMessage('draftWorking');
        try {
            var project = await makeProject(source, snapshot, nick, color, resolution, original, kindSnap, frameTime);
            if (seq !== loadSeq || img !== source || draftFingerprint() !== fpSnap) {
                if (draftAuto.checked) scheduleDraft();
                return;
            }
            var writeOutcome = await writeDraft(project, false);
            if (writeOutcome === 'conflict' && manual && window.confirm(studioText('draftConflict'))) {
                writeOutcome = await writeDraft(project, true);
            }
            if (writeOutcome === 'conflict') {
                draftExists = true;
                draftMessage('draftConflict');
                return;
            }
            var stillCurrent = seq === loadSeq && img === source && draftFingerprint() === fpSnap;
            draftExists = true;
            if (stillCurrent) {
                persistedDraftFingerprint = fpSnap;
                draftMessage(wasRemoteVideo && project.kind === 'snapshot' ? 'draftSnapshotSaved' : 'draftSaved', [nick || 'Skin']);
            } else {
                draftMessage('draftUnsaved', [cleanName(nameIn.value) || 'Skin']);
                if (draftAuto.checked) scheduleDraft();
            }
        } catch (_) { draftMessage('draftFailure'); }
        finally { draftBusy = false; syncControls(); }
    }
    async function restoreDraft(): Promise<void> {
        if (draftBusy || loading || !draftExists) return;
        if (img && !window.confirm(studioText('draftConfirm'))) return;
        var myTok = ++activeRestoreToken;
        var prevAuto = draftAuto.checked;
        var autoEpoch = draftAutoEpoch;
        var settledRestore = false, restoredRev = '';
        function settleRestore(outcome: 'commit' | 'fail' | 'cancel'): void {
            if (settledRestore || myTok !== activeRestoreToken) return;
            settledRestore = true;
            activeRestoreToken = 0;
            draftSuspended = false;
            if (outcome === 'commit') {
                baseDraftRev = restoredRev;
                urlIn.value = ''; modeIn.value = 'auto';
                if (draftAutoEpoch === autoEpoch) { draftAuto.checked = false; draftAutoEpoch++; }
                persistedDraftFingerprint = draftFingerprint();
                return;
            }
            if (draftAutoEpoch === autoEpoch) { draftAuto.checked = prevAuto; draftAutoEpoch++; }
            if (outcome === 'fail') draftMessage('draftFailure');
            else draftMessage(draftExists ? 'draftAvailable' : 'draftNone', p?.nick ? [p.nick] : undefined);
            if (draftAuto.checked && canExport()) scheduleDraft();
        }
        clearTimeout(draftTimer); draftTimer = 0; draftSuspended = true;
        var seq = loadSeq; draftBusy = true; ++draftSerial; syncControls();
        var p: SkinProject | null = null;
        try {
            var res = await readDraft();
            if (seq !== loadSeq || myTok !== activeRestoreToken) { settleRestore('cancel'); return; }
            p = res.project;
            /* the stored draft becomes the autosave baseline only when its restore commits: a cancelled or
             * failed restore leaves the image on screen, whose autosave must still see that draft as a conflict */
            restoredRev = p ? res.rev : '';
            if (!p) { baseDraftRev = ''; draftExists = false; settleRestore('cancel'); draftMessage('draftNone'); return; }
            var restoredNick = p.nick || 'Skin';
            var url = URL.createObjectURL(p.source);
            loadSrc(url, p.mode, url, function () {
                settleRestore('commit');
                draftMessage('draftAvailable', [restoredNick]);
            }, p.source, p, undefined, function () {
                settleRestore('fail');
            }, function () {
                settleRestore('cancel');
            });
        } catch (_) {
            settleRestore('fail');
        }
        finally { draftBusy = false; syncControls(); }
    }
    async function clearDraft(): Promise<void> {
        if (draftBusy || !draftExists || !window.confirm(studioText('draftDeleteConfirm'))) return;
        var prevAuto = draftAuto.checked;
        var deleteFailed = false;
        clearTimeout(draftTimer); draftTimer = 0; draftSuspended = true; draftBusy = true; ++draftSerial; syncControls();
        try {
            await writeDraft(null, true);
            draftExists = false;
            draftAuto.checked = false; draftAutoEpoch++;
            persistedDraftFingerprint = '';
            draftMessage('draftCleared');
        } catch (_) {
            deleteFailed = true;
            draftAuto.checked = prevAuto;
            draftMessage('draftFailure');
        }
        finally {
            draftSuspended = false; draftBusy = false; syncControls();
            if (deleteFailed && draftAuto.checked) scheduleDraft();
        }
    }
    // Portable format: 8-byte magic, little-endian uint32 JSON length, UTF-8 metadata, raw media.
    // No executable payloads, external URL references, or base64 expansion.
    function portableMime(mime: string, mode: SkinMode): string {
        var type = mime.toLowerCase().split(';')[0].trim();
        if (mode === 'image' && /^(image\/(png|jpeg|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon|heic|heif))$/.test(type)) return type;
        if (mode === 'video' && /^(video\/(mp4|webm|ogg|quicktime|x-m4v))$/.test(type)) return type;
        return '';
    }
    function packPortable(project: SkinProject): Blob {
        if (!isValidProjectShape(project.kind, project.mode)) throw new Error('invalid shape');
        var mime = portableMime(project.source.type, project.mode);
        if (!mime) throw new Error('unsupported mime');
        if (project.source.size <= 0 || project.source.size > MAX_FILE) throw new Error('source budget');
        var header = new TextEncoder().encode(JSON.stringify({ v: 1, mime: mime, size: project.source.size, mode: project.mode, kind: project.kind, state: cleanState(project.state), nick: cleanName(project.nick), color: hexColor(project.color, ''), time: project.time, resolution: validResolution(project.resolution) }));
        if (header.length > MAX_PROJECT_HEADER) throw new Error('header budget');
        var prefix = new Uint8Array(12); prefix.set(new TextEncoder().encode(PROJECT_MAGIC)); new DataView(prefix.buffer).setUint32(8, header.length, true);
        return new Blob([prefix, header, project.source], { type: 'application/octet-stream' });
    }
    async function unpackPortable(file: Blob): Promise<SkinProject> {
        if (file.size < 13 || file.size > MAX_FILE + MAX_PROJECT_HEADER + 12) throw new Error('project budget');
        var prefix = new Uint8Array(await file.slice(0, 12).arrayBuffer());
        if (new TextDecoder().decode(prefix.subarray(0, 8)) !== PROJECT_MAGIC) throw new Error('magic');
        var length = new DataView(prefix.buffer).getUint32(8, true);
        if (!length || length > MAX_PROJECT_HEADER || 12 + length >= file.size) throw new Error('header length');
        var data = record(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.slice(12, 12 + length).arrayBuffer())));
        if (data['v'] !== 1 || (data['mode'] !== 'image' && data['mode'] !== 'video') || (data['kind'] !== 'media' && data['kind'] !== 'snapshot')) throw new Error('schema');
        var mime = typeof data['mime'] === 'string' ? portableMime(data['mime'], data['mode']) : '';
        var size = file.size - 12 - length;
        if (!mime || data['size'] !== size || size > MAX_FILE || (data['kind'] === 'snapshot' && data['mode'] !== 'image')) throw new Error('payload');
        return { v: 1, source: file.slice(12 + length, file.size, mime), mode: data['mode'], kind: data['kind'], state: cleanState(data['state']), nick: cleanName(data['nick']), color: hexColor(data['color'], ''), time: clamp(data['time'], 0, 86400, 0), resolution: validResolution(data['resolution']) };
    }
    async function exportPortable(): Promise<void> {
        if (!img || !canExport() || portableBusy) return;
        var seq = loadSeq, revision = editRevision;
        portableBusy = true; syncControls();
        try {
            var p = await makeProject(img, state, cleanName(nameIn.value), colorSel.value, exportSize(), activeOriginal);
            if (seq !== loadSeq || revision !== editRevision) return;
            saveBlob(packPortable(p), fileName(p.nick || 'Skinchecker').replace(/\.png$/, '.lmskin'));
            note(studioText(p.kind === 'snapshot' ? 'projectSnapshot' : 'projectSaved'));
        } catch (_) { if (seq === loadSeq) note(studioText('projectUnsupported'), true); }
        finally { portableBusy = false; syncControls(); }
    }
    async function importPortable(file: File): Promise<void> {
        if (portableBusy) return;
        if (file.size > MAX_FILE + MAX_PROJECT_HEADER + 12) { note(studioText('projectTooLarge'), true); return; }
        cancelLoad(false); var seq = loadSeq;
        portableBusy = true; syncControls(); note(studioText('projectImporting'));
        try {
            var p = await unpackPortable(file);
            if (seq !== loadSeq) return;
            var url = URL.createObjectURL(p.source);
            loadSrc(url, p.mode, url, function () { urlIn.value = ''; modeIn.value = 'auto'; }, p.source, p);
        } catch (_) { if (seq === loadSeq) note(studioText('projectInvalid'), true); }
        finally { portableBusy = false; syncControls(); }
    }
    // A bounded binary collection archive. Restore commits all missing records together.
    var COLLECTION_MAGIC = 'LMCOLL1\n', MAX_COLLECTION_HEADER = 65536;
    function encodeCollection(items: StudioSkin[]): { blob: Blob; skippedProjects: number } {
        if (items.length > DB_COUNT || items.reduce(function (n, item) { return n + recordBytes(item); }, 0) > DB_BYTES) throw new Error('collection budget');
        var payload: Blob[] = [], skippedProjects = 0;
        var manifest = items.map(function (item) {
            var p = validProject(item), packed: Blob | null = null;
            if (p) {
                try { packed = packPortable(p); } catch (_) { skippedProjects++; packed = null; }
            } else if (item.project) {
                skippedProjects++;
            }
            payload.push(item.image, item.thumbnail); if (packed) payload.push(packed);
            return { id: item.id, n: cleanName(item.n), t: item.t, favorite: item.favorite === true, image: item.image.size, thumb: item.thumbnail.size, project: packed?.size || 0 };
        });
        var header = new TextEncoder().encode(JSON.stringify({ v: 1, items: manifest }));
        if (header.length > MAX_COLLECTION_HEADER) throw new Error('manifest budget');
        var prefix = new Uint8Array(12); prefix.set(new TextEncoder().encode(COLLECTION_MAGIC)); new DataView(prefix.buffer).setUint32(8, header.length, true);
        return { blob: new Blob([prefix, header, ...payload], { type: 'application/octet-stream' }), skippedProjects: skippedProjects };
    }
    async function decodePngBlob(blob: Blob, expectedWidth: number, expectedHeight: number): Promise<void> {
        if (typeof createImageBitmap === 'function') {
            var timedOut = false, timer = 0;
            var bmp: ImageBitmap | null = null;
            var decodePromise = createImageBitmap(blob).then(function (decoded) {
                if (timedOut) {
                    if (decoded && typeof decoded.close === 'function') { try { decoded.close(); } catch (_) { } }
                    return null;
                }
                return decoded;
            }, function (err) {
                if (timedOut) return null;
                throw err;
            });
            try {
                bmp = await Promise.race([
                    decodePromise,
                    new Promise<never>(function (_, reject) {
                        timer = window.setTimeout(function () { timedOut = true; reject(new Error('PNG timeout')); }, 5000);
                    })
                ]);
                if (!bmp || bmp.width !== expectedWidth || bmp.height !== expectedHeight) throw new Error('PNG decode mismatch');
            } finally {
                clearTimeout(timer);
                if (bmp && typeof bmp.close === 'function') { try { bmp.close(); } catch (_) { } }
            }
            return;
        }
        if (typeof Image !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
            var u = URL.createObjectURL(blob);
            try {
                await new Promise<void>(function (resolve, reject) {
                    var im = new Image(), done = false;
                    var t = window.setTimeout(function () { if (!done) { done = true; reject(new Error('PNG timeout')); } }, 5000);
                    im.onload = function () { if (done) return; done = true; clearTimeout(t); if (im.naturalWidth === expectedWidth && im.naturalHeight === expectedHeight) resolve(); else reject(new Error('PNG decode mismatch')); };
                    im.onerror = function () { if (!done) { done = true; clearTimeout(t); reject(new Error('PNG decode error')); } };
                    im.src = u;
                });
            } finally { URL.revokeObjectURL(u); }
            return;
        }
        throw new Error('PNG decoder unavailable');
    }
    async function validatePng(blob: Blob): Promise<void> {
        if (blob.size < 33 || blob.size > DB_BYTES) throw new Error('PNG size');
        var b = new Uint8Array(await blob.arrayBuffer()), v = new DataView(b.buffer);
        if (v.getUint32(0) !== 0x89504e47 || v.getUint32(4) !== 0x0d0a1a0a || v.getUint32(8) !== 13 || v.getUint32(12) !== 0x49484452) throw new Error('PNG header');
        var w = v.getUint32(16), h = v.getUint32(20);
        if (!w || !h || w > 2048 || h > 2048) throw new Error('PNG dimensions');
        /* Walk full PNG chunk chain verifying CRC-32, zlib IDAT envelope, and IEND at EOF (WEB-053). */
        var off = 8, seenIhdr = false, idatBytes = 0, zlibHead = [0, 0], zlibHeadLen = 0, seenIend = false;
        while (off + 12 <= b.length) {
            var chunkLen = v.getUint32(off);
            var chunkType = v.getUint32(off + 4);
            var dataStart = off + 8;
            var crcPos = dataStart + chunkLen;
            if (chunkLen > 0x7fffffff || crcPos + 4 > b.length) throw new Error('PNG truncated');
            var expectedCrc = zipCrc32(b.subarray(off + 4, crcPos));
            if (v.getUint32(crcPos) !== expectedCrc) throw new Error('PNG crc');
            if (!seenIhdr) {
                if (chunkType !== 0x49484452 || chunkLen !== 13) throw new Error('PNG IHDR');
                seenIhdr = true;
            } else if (seenIend) {
                throw new Error('PNG trailing');
            } else if (chunkType === 0x49444154) {
                if (chunkLen > 0) {
                    var take = Math.min(chunkLen, 2 - zlibHeadLen);
                    for (var zi = 0; zi < take; zi++) zlibHead[zlibHeadLen++] = b[dataStart + zi];
                    idatBytes += chunkLen;
                }
            } else if (chunkType === 0x49454e44) {
                if (chunkLen !== 0) throw new Error('PNG IEND');
                seenIend = true;
            }
            off = crcPos + 4;
        }
        if (!seenIhdr || idatBytes < 6 || !seenIend || off !== b.length) throw new Error('PNG structure');
        if (zlibHeadLen < 2 || (zlibHead[0] & 0x0f) !== 8 || (zlibHead[0] >> 4) > 7 || ((zlibHead[0] * 256 + zlibHead[1]) % 31) !== 0) throw new Error('PNG zlib');
        await decodePngBlob(blob, w, h);
    }
    async function decodeCollection(file: Blob): Promise<StudioSkin[]> {
        if (file.size < 13 || file.size > DB_BYTES + MAX_COLLECTION_HEADER + DB_COUNT * (MAX_PROJECT_HEADER + 12) + 12) throw new Error('collection budget');
        var prefix = new Uint8Array(await file.slice(0, 12).arrayBuffer());
        if (new TextDecoder().decode(prefix.subarray(0, 8)) !== COLLECTION_MAGIC) throw new Error('collection magic');
        var length = new DataView(prefix.buffer).getUint32(8, true);
        if (!length || length > MAX_COLLECTION_HEADER || 12 + length > file.size) throw new Error('manifest length');
        var manifest = record(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.slice(12, 12 + length).arrayBuffer())));
        if (manifest['v'] !== 1 || !Array.isArray(manifest['items']) || manifest['items'].length > DB_COUNT) throw new Error('manifest');
        var cursor = 12 + length, result: StudioSkin[] = [], ids = new Set<string>();
        function readPart(raw: unknown, type: string, max: number): Blob {
            if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < 0 || raw > max || cursor + raw > file.size) throw new Error('part length');
            var b = file.slice(cursor, cursor + raw, type); cursor += raw; return b;
        }
        for (var raw of manifest['items'] as unknown[]) {
            var m = record(raw);
            if (typeof m['id'] !== 'string' || !/^[a-zA-Z0-9-]{1,128}$/.test(m['id']) || ids.has(m['id'])) throw new Error('id');
            ids.add(m['id']);
            var image = readPart(m['image'], 'image/png', DB_BYTES), thumbnail = readPart(m['thumb'], 'image/png', DB_BYTES);
            await validatePng(image); await validatePng(thumbnail);
            var part = readPart(m['project'], 'application/octet-stream', MAX_FILE + MAX_PROJECT_HEADER + 12);
            var item: StudioSkin = { id: m['id'], n: cleanName(m['n']), t: clamp(m['t'], 0, 8640000000000000, 0), favorite: m['favorite'] === true, image: image, thumbnail: thumbnail };
            if (part.size) item.project = await unpackPortable(part);
            result.push(item);
        }
        if (cursor !== file.size || result.reduce(function (n, item) { return n + recordBytes(item); }, 0) > DB_BYTES) throw new Error('payload budget');
        return result;
    }
    function mergeCollection(db: IDBDatabase, items: StudioSkin[]): Promise<{ added: number; skipped: number }> {
        return new Promise(function (resolve, reject) {
            try {
                var tx = db.transaction('skins', 'readwrite'), store = tx.objectStore('skins'), result = { added: 0, skipped: 0 }, full = false;
                tx.oncomplete = function () { resolve(result); };
                tx.onerror = tx.onabort = function () { reject(new Error(full ? 'full' : 'write')); };
                var request = store.getAll();
                request.onsuccess = function () {
                    var existing = request.result as StudioSkin[], ids = new Set(existing.map(function (item) { return item.id; }));
                    var fresh = items.filter(function (item) { return !ids.has(item.id); });
                    var bytes = existing.concat(fresh).reduce(function (n, item) { return n + recordBytes(item); }, 0);
                    if (existing.length + fresh.length > DB_COUNT || bytes > DB_BYTES) { full = true; tx.abort(); return; }
                    fresh.forEach(function (item) { store.add(item); });
                    result = { added: fresh.length, skipped: items.length - fresh.length };
                };
            } catch (e) { reject(e); }
        });
    }
    async function backupCollection(): Promise<void> {
        if (collectionBusy) return;
        collectionBusy = true; syncControls(); note(studioText('collectionWorking'));
        try {
            var db = await openCollection(); if (!db) { note(studioText('backupUnavailable'), true); return; }
            var items = await readCollection(db);
            var packed = encodeCollection(items);
            saveBlob(packed.blob, 'legend-skins-' + new Date().toISOString().slice(0, 10) + '.lmcollection');
            if (packed.skippedProjects > 0) {
                note(studioText('backupPartialNonPortable', [items.length, packed.skippedProjects]), true);
            } else {
                note(studioText('backupSaved', [items.length]));
            }
        } catch (_) { note(studioText('backupInvalid'), true); }
        finally { collectionBusy = false; syncControls(); }
    }
    async function restoreCollection(file: File): Promise<void> {
        if (collectionBusy) return;
        collectionBusy = true; syncControls(); note(studioText('collectionWorking'));
        try {
            var db = await openCollection(); if (!db) { note(studioText('backupUnavailable'), true); return; }
            var items = await decodeCollection(file), result = await mergeCollection(db, items);
            note(studioText('restoreDone', [result.added, result.skipped])); renderList();
        } catch (e) { note(studioText(e instanceof Error && e.message === 'full' ? 'restoreFull' : 'backupInvalid'), true); }
        finally { collectionBusy = false; syncControls(); }
    }
    async function keep(): Promise<void> {
        if (!img || !canExport() || saving) return;
        /* Snapshot rendered canvas, metadata, and project inputs at click time BEFORE awaiting IDB (WEB-099). */
        var requestSeq = loadSeq;
        var sourceSnap = img;
        var nick = cleanName(nameIn.value) || studioText('defaultName');
        var color = colorSel.value;
        var size = exportSize();
        var wantEditable = editableIn.checked;
        var editSnap = cleanState(state);
        var origSnap = activeOriginal;
        var kindSnap = activeProjectKind;
        var timeSnap = sourceSnap instanceof HTMLVideoElement && Number.isFinite(sourceSnap.currentTime) ? sourceSnap.currentTime : 0;
        var canvas: HTMLCanvasElement;
        var thumb: HTMLCanvasElement;
        var legacySnap = '';
        var preSnapCanvas: HTMLCanvasElement | null = null;
        try {
            canvas = renderOut(size, null, true);
            thumb = document.createElement('canvas');
            thumb.width = thumb.height = 96; context2d(thumb).drawImage(canvas, 0, 0, 96, 96);
            if (!wantEditable) {
                legacySnap = scaledLegacyDataUrl(canvas);
            } else {
                var snapMode: SkinMode = sourceSnap instanceof HTMLVideoElement ? 'video' : 'image';
                var portableOrig = origSnap ? makePortableBlob(origSnap, snapMode, origSnap instanceof File ? origSnap.name : undefined) : null;
                if (!portableOrig) {
                    var sd = dimensions(sourceSnap);
                    var sRatio = Math.min(1, MAX_SNAPSHOT_SIDE / Math.max(sd.x, sd.y));
                    preSnapCanvas = document.createElement('canvas');
                    preSnapCanvas.width = Math.max(1, Math.round(sd.x * sRatio));
                    preSnapCanvas.height = Math.max(1, Math.round(sd.y * sRatio));
                    context2d(preSnapCanvas).drawImage(sourceSnap, 0, 0, preSnapCanvas.width, preSnapCanvas.height);
                }
            }
        } catch (_) { setStatus('exportFailed', true); return; }
        saving = true; syncControls();
        try {
            var db = await openCollection();
            if (requestSeq !== loadSeq) { note(studioText('sourceChanged'), true); return; }
            if (!db) { if (wantEditable) { note(studioText('originalUnavailable'), true); return; } keepLegacy(legacySnap, nick); return; }
            var project: SkinProject | null = null;
            if (wantEditable) {
                try { project = await makeProject(sourceSnap, editSnap, nick, color, size, origSnap, kindSnap, timeSnap, preSnapCanvas); }
                catch (_) { note(studioText('originalUnavailable'), true); return; }
            }
            if (requestSeq !== loadSeq) { note(studioText('sourceChanged'), true); return; }
            var results = await Promise.all([encodePng(canvas), encodePng(thumb)]);
            var item: StudioSkin = { id: newSkinId(), n: nick, image: results[0], thumbnail: results[1], t: Date.now(), favorite: false };
            if (project) item.project = project;
            if (requestSeq !== loadSeq) { note(studioText('sourceChanged'), true); return; }
            await putCollection(db, item);
            if (requestSeq === loadSeq) setStatus('kept');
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
    function renderUnavailableCollection(): void {
        clearThumbnailUrls();
        listEl.textContent = '';
        budgetEl.textContent = studioText('collectionUnavailable');
        var box = document.createElement('div');
        box.className = 'status warn';
        var msg = document.createElement('span');
        msg.textContent = studioText('collectionUnavailable');
        box.appendChild(msg);
        var retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'btn studio-collection-retry';
        retry.style.marginLeft = '8px';
        retry.textContent = studioText('retry');
        retry.addEventListener('click', function () { renderList(); });
        box.appendChild(retry);
        listEl.appendChild(box);
    }
    function renderList(): void {
        var gen = ++listGeneration;
        openCollection().then(async function (db) {
            if (gen !== listGeneration) return;
            if (!db) {
                var legacy = loadList();
                if (!legacy.length && dbLastError && typeof indexedDB !== 'undefined') {
                    renderUnavailableCollection();
                    return;
                }
                budgetEl.textContent = studioText('fallbackCollection'); clearThumbnailUrls(); renderLegacyList();
                return;
            }
            var items: StudioSkin[];
            try { items = await readCollection(db); }
            catch (_) {
                if (dbInstance === db) dbInstance = null;
                if (gen === listGeneration) renderUnavailableCollection();
                return;
            }
            if (gen !== listGeneration) return;
            clearThumbnailUrls(); listEl.textContent = '';
            budgetEl.textContent = studioText('budget', [items.length, DB_COUNT, (items.reduce(function (n, item) { return n + recordBytes(item); }, 0) / 1048576).toFixed(1), DB_BYTES / 1048576]);
            var query = searchIn.value.trim().toLocaleLowerCase();
            items = items.filter(function (r) { return (!favoriteOnly.checked || r.favorite) && (!query || r.n.toLocaleLowerCase().includes(query)); });
            items.sort(function (a, b) { var order = collectionSort.value; return order === 'name' ? a.n.localeCompare(b.n) : order === 'oldest' ? a.t - b.t : Number(b.favorite) - Number(a.favorite) || b.t - a.t; });
            if (!items.length) { listEl.textContent = query || favoriteOnly.checked ? studioText('noMatches') : studioText('nothingKeptYet'); return; }
            items.forEach(function (item) {
                var card = document.createElement('div'); card.className = 'studio-saved-card';
                var button = document.createElement('button'); button.type = 'button'; button.className = 'saved-open'; button.setAttribute('aria-label', item.n);
                var preview = document.createElement('img'); preview.alt = item.n; preview.width = preview.height = 56;
                var showPlaceholder = function (): void {
                    preview.remove();
                    if (!button.querySelector('.studio-thumb-broken')) {
                        var ph = document.createElement('span');
                        ph.className = 'studio-thumb-broken studio-hint';
                        ph.textContent = studioText('thumbBroken');
                        button.appendChild(ph);
                    }
                };
                try {
                    var url = URL.createObjectURL(item.thumbnail);
                    thumbnailUrls.push(url);
                    preview.addEventListener('error', showPlaceholder, { once: true });
                    preview.src = url;
                    button.appendChild(preview);
                } catch (_) {
                    showPlaceholder();
                }
                card.appendChild(button);
                button.addEventListener('click', function () {
                    var project = validProject(item);
                    if (project) project.nick = item.n;
                    var original = project?.source || item.image, mode = project?.mode || 'image';
                    try {
                        var src = URL.createObjectURL(original);
                        loadSrc(src, mode, src, function () { nameIn.value = item.n; urlIn.value = ''; modeIn.value = 'auto'; }, original, project);
                    } catch (_) {
                        note(studioText('loadFailed'), true);
                    }
                });
                var title = document.createElement('span'); title.textContent = item.n; card.appendChild(title);
                var savedProject = validProject(item);
                var badge = document.createElement('span'); badge.className = 'studio-hint'; badge.textContent = studioText(savedProject ? 'editable' : 'flat');
                if (savedProject) badge.title = studioText(savedProject.kind === 'media' ? 'sourceMedia' : 'sourceSnapshot'); card.appendChild(badge);
                var actions = document.createElement('div'); actions.className = 'studio-saved-actions'; card.appendChild(actions);
                function reportFailure(): void { setStatus('storageFull', true); }
                itemAction(actions, studioText(item.favorite ? 'unfavorite' : 'favorite'), function () { mutateCollection(db, item.id, function (current) { return { ...current, favorite: !current.favorite }; }).then(renderList, reportFailure); });
                itemAction(actions, studioText('rename'), function () {
                    var result = window.prompt(studioText('skinName'), item.n); if (result === null) return;
                    var name = cleanName(result); if (name) mutateCollection(db, item.id, function (current) { return { ...current, n: name }; }).then(renderList, reportFailure);
                });
                itemAction(actions, studioText('duplicate'), function () { putCollection(db, { ...item, id: newSkinId(), t: Date.now() }).then(renderList, reportFailure); });
                itemAction(actions, studioText('downloadSkin'), function () { downloadSaved(item); });
                if (savedProject) itemAction(actions, studioText('saveProject'), function () { if (!savedProject) return; try { saveBlob(packPortable({ ...savedProject, nick: item.n }), fileName(item.n).replace(/\.png$/, '.lmskin')); } catch (_) { note(studioText('projectUnsupported'), true); } });
                itemAction(actions, studioText('delete'), function () {
                    if (window.confirm(studioText('deleteConfirm'))) removeCollection(db, item.id).then(renderList, reportFailure);
                });
                listEl.appendChild(card);
            });
        }).catch(function () { if (gen === listGeneration) renderUnavailableCollection(); });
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

    nameIn.addEventListener('input', function () { editRevision++; redraw(false); scheduleDraft(); });
    colorSel.addEventListener('change', function () { editRevision++; redraw(false); scheduleDraft(); });

    dlBtn.addEventListener('click', download);
    estimateBtn.addEventListener('click', function () { void exportImage(true); });
    previewDownload.addEventListener('click', function () { void downloadPreview(); });
    projectExport.addEventListener('click', function () { void exportPortable(); });
    projectImport.addEventListener('click', function () { projectFile.click(); });
    projectFile.addEventListener('change', function () { var file = projectFile.files?.[0]; if (file) void importPortable(file); projectFile.value = ''; });
    function syncExportOptions(): void { cachedExport = null; webpOptions.hidden = formatIn.value !== 'webp'; requiredElement('webp-quality-value', HTMLOutputElement).value = qualityIn.value + '%'; estimateOut.value = ''; editRevision++; }
    [formatIn, resolutionIn, qualityIn, targetIn].forEach(function (control) { control.addEventListener('input', syncExportOptions); });
    syncExportOptions();
    keepBtn.addEventListener('click', keep);
    copyBtn.addEventListener('click', copyDataUrl);
    batchFiles.addEventListener('change', function () { var files = selectedBatch(); batchStatus.value = studioText(validBatch(files) ? 'batchSelected' : 'batchInvalid', [files.length]); syncBatchControls(); });
    batchRun.addEventListener('click', function () { void exportBatch(); }); batchCancel.addEventListener('click', function () { batchJob?.abort(); });
    [cropX, cropY, cropZoom, cropRotation].forEach(function (control, index) {
        function commit(): void {
            if (loading || !img) return;
            if (!control.value.trim() || !Number.isFinite(control.valueAsNumber)) { control.blur(); syncControls(); return; }
            var value = control.valueAsNumber;
            if (index === 0) edit({ x: value / 100 }); else if (index === 1) edit({ y: value / 100 }); else if (index === 2) edit({ zoom: value / 100 }); else edit({ rot: value });
            control.blur(); syncControls();
        }
        control.addEventListener('change', commit);
        control.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); control.blur(); } });
        control.addEventListener('blur', syncControls);
    });
    stylesExport.addEventListener('click', exportStyleLibrary);
    stylesImport.addEventListener('click', function () { stylesFile.click(); });
    stylesFile.addEventListener('change', function () { var file = stylesFile.files?.[0]; if (file) void importStyleLibrary(file); stylesFile.value = ''; });
    styleSave.addEventListener('click', saveArtworkStyle); styleApply.addEventListener('click', applyArtworkStyle); styleDelete.addEventListener('click', deleteArtworkStyle); styleSelect.addEventListener('change', syncControls);
    styleReset.addEventListener('click', function () { if (!img || loading) return; edit(artworkOnly(cleanState())); note(studioText('styleResetDone')); });
    sheetCapture.forEach(function (btn, index) { btn.addEventListener('click', function () { captureSheetFrame(index); }); });
    sheetDownload.addEventListener('click', function () { void downloadSheet(); }); sheetClear.addEventListener('click', clearSheet);
    sheetPlay.addEventListener('click', toggleSheetMotion); sheetSwap.addEventListener('click', swapSheetFrames);
    sheetMotion.closest('details')?.addEventListener('toggle', function () { if (!sheetMotion.closest('details')?.open) stopSheetMotion(); });
    gameSourceCopy.addEventListener('click', function () {
        var url = gameProfileUrl(currentSource), seq = loadSeq, srcSnap = currentSource;
        if (loading || !img || !url || !navigator.clipboard?.writeText) return;
        navigator.clipboard.writeText(url).then(function () { if (seq === loadSeq && currentSource === srcSnap) note(studioText('gameSourceCopied')); }, function () { if (seq === loadSeq && currentSource === srcSnap) setStatus('copyBlocked', true); });
    });
    requiredElement('game-ready-preset', HTMLButtonElement).addEventListener('click', function () { resolutionIn.value = '512'; formatIn.value = 'png'; syncExportOptions(); scheduleDraft(); });
    copyPngBtn.addEventListener('click', copyPng); shareBtn.addEventListener('click', copyDesign);
    draftAuto.addEventListener('change', function () { draftAutoEpoch++; scheduleDraft(); }); draftSave.addEventListener('click', function () { void saveDraft(); }); draftRestore.addEventListener('click', function () { void restoreDraft(); }); draftClear.addEventListener('click', function () { void clearDraft(); });
    resolutionIn.addEventListener('change', scheduleDraft);
    window.addEventListener('focus', function () { void refreshDraft(); });

    window.addEventListener('resize', function () { redraw(false, true); });
    /* the hint drawn on the empty editor follows the language */
    if (window.LMi18n) LMi18n.onChange(function () { redraw(false, true); showDiagnostics(); syncSheet(); renderStyles(); renderList(); });

    cancelBtn.addEventListener('click', function () { cancelLoad(); });
    undoBtn.addEventListener('click', undo); redoBtn.addEventListener('click', redo);
    requiredElement('flip-x', HTMLButtonElement).addEventListener('click', function () { edit({ flipX: !state.flipX }); });
    requiredElement('flip-y', HTMLButtonElement).addEventListener('click', function () { edit({ flipY: !state.flipY }); });
    requiredElement('centre-btn', HTMLButtonElement).addEventListener('click', function () { edit({ x: 0, y: 0 }); });
    requiredElement('fit-btn', HTMLButtonElement).addEventListener('click', function () { edit({ x: 0, y: 0, zoom: 1 }); });
    fitSubjectBtn.addEventListener('click', fitVisibleSubject);
    fitWhole.addEventListener('click', function () { if (!img || loading) return; var d = dimensions(img), zoom = wholeImageZoom(d.x, d.y); edit({ x: 0, y: 0, zoom: zoom }); if (zoom < ZOOM_MIN) note(studioText('fitLimit'), true); });
    safeArea.addEventListener('change', function () { redraw(false, true); });
    requiredElement('webgl-test', HTMLButtonElement).addEventListener('click', checkWebGL);
    videoBtn.addEventListener('click', function () { if (img instanceof HTMLVideoElement) { if (img.paused) img.play().catch(function () { note(studioText('playBlocked'), true); }); else img.pause(); } });
    function seekVideo(delta: number): void { if (img instanceof HTMLVideoElement && Number.isFinite(img.duration)) { img.pause(); img.currentTime = clamp(img.currentTime + delta, 0, img.duration, 0); syncControls(); } }
    requiredElement('video-back', HTMLButtonElement).addEventListener('click', function () { seekVideo(-0.1); });
    requiredElement('video-forward', HTMLButtonElement).addEventListener('click', function () { seekVideo(0.1); });
    videoRate.addEventListener('change', function () { if (img instanceof HTMLVideoElement) img.playbackRate = clamp(videoRate.value, 0.25, 2, 1); });
    seekIn.addEventListener('input', function () { if (img instanceof HTMLVideoElement && Number.isFinite(img.duration)) { img.currentTime = Number(seekIn.value); redraw(true); } });
    document.addEventListener('visibilitychange', function () {
        if (document.hidden) {
            stopSheetMotion();
            if (draftAuto.checked && canExport() && isDraftDirty() && !draftBusy && !draftSuspended) {
                void saveDraft(false);
            }
        }
        if (document.hidden && img instanceof HTMLVideoElement) img.pause();
        else scheduleMotion();
    });
    window.addEventListener('beforeunload', function (e) {
        if (draftAuto.checked && canExport() && isDraftDirty()) {
            e.preventDefault();
        }
    });
    motionSave.addEventListener('click', function () { void recordMotion(); });
    motionCancel.addEventListener('click', function () { motionJob?.abort(); });
    requiredElement('motion-current', HTMLButtonElement).addEventListener('click', function () { if (!motionJob && img instanceof HTMLVideoElement) motionStart.value = String(Math.floor(img.currentTime * 10) / 10); });
    requiredElement('preview-reset', HTMLButtonElement).addEventListener('click', function () { previewNameScale.value = previewMassScale.value = previewOpacity.value = '100'; previewShort.checked = nameToggle.checked = massToggle.checked = true; previewTextColor.value = '#ffffff'; previewOutlineColor.value = '#000000'; previewRingColor.value = '#ff6565'; previewGrid.checked = previewFood.checked = previewRing.checked = lightToggle.checked = false; previewSplit.value = '1'; customMass.value = '0'; previewTexture.value = '256'; previewSmall.checked = false; syncPreviewMode(); redraw(false); });
    function syncPreviewMode(): void { previewSmallHint.hidden = !previewSmall.checked; previewSplit.disabled = customMass.disabled = previewSmall.checked; redraw(false); }
    previewSmall.addEventListener('change', syncPreviewMode);
    previewTexture.addEventListener('change', function () { redraw(false); });
    [nameToggle, massToggle, lightToggle, customMass, previewSplit, previewGrid, previewFood, previewRing, previewOpacity, previewNameScale, previewMassScale, previewShort, previewTextColor, previewOutlineColor, previewRingColor].forEach(function (control) { control.addEventListener('input', function () { redraw(false); }); });
    beforeToggle.addEventListener('change', function () { redraw(false, true); });
    backgroundToggle.addEventListener('change', function () { edit({ background: backgroundToggle.checked ? backgroundIn.value : '' }); });
    backgroundIn.addEventListener('change', function () { edit({ background: backgroundIn.value }); });
    borderIn.addEventListener('input', function () { edit({ borderWidth: Number(borderIn.value) }, false); });
    borderColorIn.addEventListener('change', function () { edit({ borderColor: borderColorIn.value }); });
    overlayIn.addEventListener('change', function () { edit({ overlayText: overlayIn.value }); });
    overlayColorIn.addEventListener('change', function () { edit({ overlayColor: overlayColorIn.value }); });
    overlaySizeIn.addEventListener('input', function () { edit({ overlaySize: Number(overlaySizeIn.value) }, false); });
    overlayYIn.addEventListener('input', function () { edit({ overlayY: Number(overlayYIn.value) }, false); });
    var neutralFilters: Partial<SkinState> = { brightness: 100, contrast: 100, saturation: 100, hue: 0, grayscale: 0, sepia: 0, invert: 0, vignette: 0 };
    var filterPresets: Record<string, Partial<SkinState>> = { neutral: {}, vivid: { contrast: 115, saturation: 150 }, mono: { grayscale: 100, contrast: 110 }, warm: { sepia: 35, saturation: 115 }, cool: { hue: -18, saturation: 115 }, noir: { grayscale: 100, contrast: 155, brightness: 88, vignette: 65 } };
    presetIn.addEventListener('change', function () { var chosen = presetIn.value; edit({ ...neutralFilters, ...filterPresets[chosen] }); presetIn.value = chosen; });
    filterReset.addEventListener('click', function () { edit(neutralFilters); });
    autoToneBtn.addEventListener('click', applyAutoTone);
    [hueIn, grayIn, sepiaIn, invertIn, vignetteIn].forEach(function (control) { control.addEventListener('input', function () { edit({ hue: Number(hueIn.value), grayscale: Number(grayIn.value), sepia: Number(sepiaIn.value), invert: Number(invertIn.value), vignette: Number(vignetteIn.value) }, false); }); });
    [brightnessIn, contrastIn, saturationIn].forEach(function (control) {
        control.addEventListener('input', function () { edit({ brightness: Number(brightnessIn.value), contrast: Number(contrastIn.value), saturation: Number(saturationIn.value) }, false); });
    });
    [zoomIn, rotIn, brightnessIn, contrastIn, saturationIn, borderIn, overlaySizeIn, overlayYIn, hueIn, grayIn, sepiaIn, invertIn, vignetteIn, keyTolerance, keySoftness, gradientAngle, textOutline].forEach(function (control) {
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
    favoriteOnly.addEventListener('change', renderList); collectionSort.addEventListener('change', renderList);
    backupBtn.addEventListener('click', function () { void backupCollection(); });
    restoreBtn.addEventListener('click', function () { collectionFile.click(); });
    collectionFile.addEventListener('change', function () { var file = collectionFile.files?.[0]; if (file) void restoreCollection(file); collectionFile.value = ''; });
    keyEnabled.addEventListener('change', function () { edit({ keyEnabled: keyEnabled.checked }); });
    keyScope.addEventListener('change', function () { edit({ keyScope: keyScope.value === 'edges' ? 'edges' : 'all' }); });
    keyColor.addEventListener('change', function () { edit({ keyColor: keyColor.value }); });
    keySample.addEventListener('click', function () {
        if (!img || tainted || img instanceof HTMLVideoElement || loading) { note(studioText('cutoutUnavailable'), true); return; }
        try { var c = document.createElement('canvas'); c.width = c.height = 1; var ctx = context2d(c); ctx.drawImage(img, 0, 0, 1, 1, 0, 0, 1, 1); var pixel = ctx.getImageData(0, 0, 1, 1).data; var hex = '#' + Array.from(pixel.subarray(0, 3)).map(function (v) { return v.toString(16).padStart(2, '0'); }).join(''); edit({ keyColor: hex, keyEnabled: true }); } catch (_) { note(studioText('cutoutUnavailable'), true); }
    });
    keyTolerance.addEventListener('input', function () { edit({ keyTolerance: Number(keyTolerance.value) }, false); });
    keySoftness.addEventListener('input', function () { edit({ keySoftness: Number(keySoftness.value) }, false); });
    bgGradient.addEventListener('change', function () { edit({ backgroundGradient: bgGradient.checked, background: state.background || backgroundIn.value }); });
    bgSecond.addEventListener('change', function () { edit({ backgroundSecond: bgSecond.value }); });
    borderGradient.addEventListener('change', function () { edit({ borderGradient: borderGradient.checked }); });
    borderSecond.addEventListener('change', function () { edit({ borderSecond: borderSecond.value }); });
    gradientAngle.addEventListener('input', function () { edit({ gradientAngle: Number(gradientAngle.value) }, false); });
    textFont.addEventListener('change', function () { edit({ overlayFont: textFont.value === 'serif' || textFont.value === 'mono' ? textFont.value : 'sans' }); });
    textItalic.addEventListener('change', function () { edit({ overlayItalic: textItalic.checked }); });
    textShadow.addEventListener('change', function () { edit({ overlayShadow: textShadow.checked }); });
    textOutline.addEventListener('input', function () { edit({ overlayOutline: Number(textOutline.value) }, false); });
    textOutlineColor.addEventListener('change', function () { edit({ overlayOutlineColor: textOutlineColor.value }); });
    transparencyToggle.addEventListener('change', function () { redraw(false, true); });
    copyLinkBtn.addEventListener('click', function () {
        if (loading || !/^https:\/\//i.test(currentSource)) return;
        var url = currentSource, seq = loadSeq;
        if (!navigator.clipboard?.writeText) { setStatus('copyBlocked', true); return; }
        navigator.clipboard.writeText(url).then(function () { if (seq === loadSeq && currentSource === url) note(studioText('originalCopied')); }, function () { if (seq === loadSeq && currentSource === url) setStatus('copyBlocked', true); });
    });
    window.addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) renderList(); if (e.key === STYLE_KEY || e.key === null) { styles = readStyles(); renderStyles(); } if (e.key === HEX_KEY || e.key === null) setHexFields(e.newValue === '1'); });
    window.addEventListener('pagehide', function (e) { stopSheetMotion(); if (!e.persisted) { batchJob?.abort(); clearTimeout(draftTimer); motionJob?.abort(); cancelLoad(false); var previous = img; img = null; activeOriginal = null; stopMotion(); releaseSource(previous); revoke(activeObjectUrl); clearThumbnailUrls(); } });

    /* ═══ URL param: ?skin=... preloads ═══ */
    try {
        var params = new URLSearchParams(window.location.search);
        var skinParam = params.get('skin') || params.get('url');
        if (location.hash.startsWith('#design=')) {
            var design = parseDesign(location.hash);
            if (design) { urlIn.value = design.url; modeIn.value = 'auto'; loadSrc(design.url, design.mode, null, undefined, null, null, design); }
            else note(studioText('shareInvalid'), true);
        } else if (skinParam) {
            var safeParamUrl = validSrc(skinParam);
            if (safeParamUrl) {
                urlIn.value = safeParamUrl;
                modeIn.value = 'auto';
                loadSrc(safeParamUrl, classifyMediaUrl(safeParamUrl, params.get('media') || 'auto'));
            }
        }
    } catch (e) { }

    /* ═══ Init ═══ */
    document.querySelectorAll<HTMLAnchorElement>('.studio-jump a').forEach(function (link) { link.addEventListener('click', function () { var id = link.hash.slice(1), el = document.getElementById(id); var panel = el?.closest('details'); if (panel instanceof HTMLDetailsElement) panel.open = true; }); });
    styles = readStyles(); renderStyles();
    void refreshDraft();
    renderList();
    var hexSaved = false;
    try { hexSaved = localStorage.getItem(HEX_KEY) === '1'; } catch (_) { }
    setHexFields(hexSaved);
    syncControls();
    if (!canvasAvailable) setStatus('canvasUnavailable', true);
    else redraw(true);
})();
