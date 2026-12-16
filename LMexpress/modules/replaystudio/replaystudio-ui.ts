// @ts-check
/* Replay Studio window (ARCH-A19): the window of modules/replaystudio.js, its build, its tabs, the
 * recorded games' views, the paint of the player (timeline, transport, bookmarks) and the library
 * list. replaystudio.js keeps the recordings, the playback, the library store and the window state
 * (the shown recording, the tab, the selection) and publishes what the window uses as
 * LMReplayStudio.core; the feature loader (window.lmReplayStudio, loader/feature-loaders.js) loads
 * this file right after it, and it sets LMReplayStudio.ui, which the core calls. Without this file
 * the core plays and draws nothing. Running it again changes nothing. */
(function () {
    'use strict';
    var RS = window.LMReplayStudio, core = RS && RS.core;
    if (!RS || !core || RS.ui) return;
    /* the core's parts (C.REC, C.tab and C.selGen are read live, never copied) */
    var C: RsCore = core;
    var T = C.T, K = C.K, toast = C.toast, rsNeed = C.need, isNum = C.isNum, P = C.P, OPT = C.OPT, KIND = C.KIND, VIEWS = C.VIEWS,
        SPEEDS = C.SPEEDS, FX = C.FX, urlJob = C.urlJob, ui = C.ui, select = C.select, setTab = C.setTab, close = C.close, refreshRec = C.refreshRec,
        recKeys = C.recKeys, recArr = C.recArr, liveKey = C.liveKey, inReplay = C.inReplay,
        serverLabel = C.serverLabel, fmtTime = C.fmtTime, fmtMass = C.fmtMass, fmtBytes = C.fmtBytes, tAt = C.tAt, shownPos = C.shownPos,
        seekTo = C.seekTo, seekTime = C.seekTime, stepPacket = C.stepPacket, play = C.play, pause = C.pause, setSpeed = C.setSpeed,
        makeClip = C.makeClip, memoryFile = C.memoryFile, memoryFileCooperative = C.memoryFileCooperative, unpackPackets = C.unpackPackets, lmFileParts = C.lmFileParts, lmFilePartsCooperative = C.lmFilePartsCooperative, fileSpec = C.fileSpec, buildEntry = C.buildEntry, libPut = C.libPut,
        libList = C.libList, libGet = C.libGet, libDelete = C.libDelete, libUpdateMeta = C.libUpdateMeta, libError = C.libError, importError = C.importError,
        saveMemory = C.saveMemory, importFile = C.importFile,
        materialize = C.materialize, parseTags = C.parseTags, sortRecords = C.sortRecords, searchRecords = C.searchRecords,
        setProto = C.setProto, recProto = C.recProto, applyFx = C.applyFx, saveOpt = C.saveOpt, overlayClear = C.overlayClear,
        overlayOn = C.overlayOn, cancelPendingSelection = C.cancelPendingSelection, libId = C.libId, isSaving = C.isSaving,
        forgetLib = C.forgetLib, backToGame = C.backToGame, paintGames = C.paintGames, analyticsFailed = C.analyticsFailed,
        analyticsRetry = C.analyticsRetry;
    /* a text by its full key (the Match history, Dashboard and Heatmaps view names) */
    function TF(k: string): string { return typeof window.lmT === 'function' ? window.lmT(k) : k; }
    /* the live server's games are not recorded (Sigmally, Senpa: not in LM_REPLAY_PROTOCOLS, see
     * replayfunctions in ws-client.js) */
    function liveUnrecorded() {
        var l = window.legendmod || null;
        var list: readonly string[] | undefined = window.LM_REPLAY_PROTOCOLS;
        return !!(l && list && !inReplay() && typeof l.serverType === 'string' && list.indexOf(l.serverType) === -1);
    }
    /* Export: a recording in memory, a library entry or a clip as a .lm file.
     * Large recordings yield cooperatively between slices via lmFilePartsCooperative under one
     * request generation (exportGeneration) so repeated clicks, window close or leaving to a
     * live game supersede in-flight work cleanly (#136 J-09). */
    var exportGeneration = 0;
    function cancelExportJob() {
        exportGeneration++;
    }
    function shouldCoopExport(packets: readonly DataView[]): boolean {
        if (packets.length > 256) return true;
        var bytes = 0;
        for (var i = 0; i < packets.length; i++) {
            bytes += packets[i] ? packets[i].byteLength : 0;
            if (bytes > 262144) return true;
        }
        return false;
    }
    function download(parts: string[], name: string) {
        var blob = new Blob(parts, { type: 'text/plain' }), url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        /* P2 fix #85: strip existing .lm extension before adding one, preventing double .lm.lm */
        a.download = String(name || 'replay').replace(/[\\\/:*?"<>|]+/g, '_').replace(/\.lm$/i, '').slice(0, 100) + '.lm';
        a.href = url;
        a.style.display = 'none';
        try {
            document.body.appendChild(a);
            a.click();
        } finally {
            a.remove();
            // The browser may still be consuming the URL after click returns.
            setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
        }
    }
    function exportPartsFor(packets: DataView[], spec: unknown, side: RsStored | null | undefined, name: string, existingGen?: number) {
        var gen = existingGen !== undefined ? existingGen : ++exportGeneration;
        if (!shouldCoopExport(packets)) {
            if (gen === exportGeneration) download(lmFileParts(packets, spec, side), name);
            return;
        }
        var snapPackets = packets.slice();
        var frozenSpecJson = JSON.stringify(fileSpec(spec, side));
        lmFilePartsCooperative(snapPackets, frozenSpecJson, function () { return gen === exportGeneration; }).then(function (parts) {
            if (gen !== exportGeneration) return;
            download(parts, name);
        }, function (e) {
            if (e && (e as { lmStale?: unknown }).lmStale) return;
            if (gen === exportGeneration) importError(e);
        });
    }
    function exportMemory(key: string) {
        var arr = recArr(key);
        if (!arr) { if (typeof C.recGone === 'function') C.recGone(); return; }
        var name = String(key).replace(/\.lm$/i, '');
        var gen = ++exportGeneration;
        if (!shouldCoopExport(arr)) {
            var parts = memoryFile(key);
            if (parts && gen === exportGeneration) download(parts, name);
            return;
        }
        memoryFileCooperative(key, function () { return gen === exportGeneration; }).then(function (parts) {
            if (gen !== exportGeneration || !parts) return;
            download(parts, name);
        }, function (e) {
            if (e && (e as { lmStale?: unknown }).lmStale) return;
            if (gen === exportGeneration) importError(e);
        });
    }
    function exportLibrary(meta: RsRecord) {
        var gen = ++exportGeneration;
        libGet(meta.id).then(function (o) {
            if (gen !== exportGeneration) return;
            var packets = o.data && unpackPackets(o.data.buf, o.data.lens);
            if (!packets) { toast('error', T('badFile')); return; }
            /* packets came from o.data */
            exportPartsFor(packets, rsNeed(o.data).spec, rsNeed(o.data).side, meta.name, gen);
        }, function (e) {
            if (gen === exportGeneration) libError(e);
        });
    }
    /* W: set by build(); code that runs after it (and the window's handlers) reads it with rsNeed */
    var W: RsWin | null = null, uiTimer = 0, libCache: RsRecord[] = [], libState = 'idle';
    var smartRamp = false, rampSavedSpeed = 1;
    /** @type {{ rec: MediaRecorder, stream: MediaStream, timer: number, tickTimer: number, deadline: number, mime: string } | null} */
    var clipCap: { rec: MediaRecorder, stream: MediaStream, timer: number, tickTimer: number, deadline: number, mime: string } | null = null;
    var clipStopping: Array<{ rec: MediaRecorder, stream: MediaStream, timer: number }> = [];
    var HIGHLIGHT_KINDS: Record<string, boolean> = { kill: true, virus: true, split: true, top1: true };
    var CLIP_MAX_MS = 15000;
    var CLIP_STOP_MS = 5000;
    var CLIP_PENDING_MAX = 2;
    /** @param {RsMark[]} marks @param {number} curMs */
    function pickNextHighlight(marks: RsMark[], curMs: number): RsMark | null {
        if (!marks || !marks.length) return null;
        var hl = marks.filter(function (m) { return !!HIGHLIGHT_KINDS[m.k]; });
        var pool = hl.length ? hl : marks;
        for (var i = 0; i < pool.length; i++) {
            if (pool[i].t > curMs + 2200) return pool[i];
        }
        return pool[0];
    }
    /** @param {RsMark[]} marks @param {number} curMs @param {number} _baseSpeed */
    function computeSmartSpeed(marks: RsMark[], curMs: number, _baseSpeed: number): number {
        var fast = SPEEDS.indexOf(4) !== -1 ? 4 : SPEEDS[SPEEDS.length - 1];
        if (!marks || !marks.length) return fast;
        for (var i = 0; i < marks.length; i++) {
            var m = marks[i];
            if (!HIGHLIGHT_KINDS[m.k]) continue;
            if (curMs >= m.t - 2500 && curMs <= m.t + 3500) return 1;
        }
        return fast;
    }
    function pickVideoMime(): string {
        if (typeof MediaRecorder !== 'function') return '';
        var types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
        if (typeof MediaRecorder.isTypeSupported !== 'function') return 'video/webm';
        for (var i = 0; i < types.length; i++) {
            try { if (MediaRecorder.isTypeSupported(types[i])) return types[i]; } catch (e) { }
        }
        return '';
    }
    /* DCE-25-A6-01: each recorder owns its terminal event and deadline. A stopped
     * recorder may finish asynchronously while a newer recording is active. */
    function takeClipStop(rec: MediaRecorder): boolean {
        var i = clipStopping.findIndex(function (p) { return p.rec === rec; });
        if (i < 0) return false;
        var pending = clipStopping.splice(i, 1)[0]!;
        clearTimeout(pending.timer);
        return true;
    }
    function clearActiveClip(rec: MediaRecorder): boolean {
        var cap = clipCap;
        if (!cap || cap.rec !== rec) return false;
        clipCap = null;
        clearTimeout(cap.timer);
        clearInterval(cap.tickTimer);
        return true;
    }
    function disposeClipRecorder(rec: MediaRecorder, stream: MediaStream) {
        try { rec.ondataavailable = null; rec.onstop = null; rec.onerror = null; } catch (e) { }
        try { if (rec.state !== 'inactive') rec.stop(); } catch (e) { }
        stream.getTracks().forEach(function (tr) { try { tr.stop(); } catch (e) { } });
    }
    function failClip(why: 'stop' | 'stop-timeout' | 'recorder-error' | 'save', error?: unknown) {
        toast('warning', T('recFailed'));
        if (typeof window.lmDiagCode === 'function') {
            var clipEv: Record<string, string | number> = { stage: why === 'save' ? 'save' : 'stop', outcome: 'error', obj: 'clip' };
            if (error !== undefined && typeof window.lmDiag === 'object' && window.lmDiag) {
                if (typeof window.lmDiag.errName === 'function') clipEv['errName'] = window.lmDiag.errName(error);
                if (typeof window.lmDiag.errReason === 'function') {
                    var cr = window.lmDiag.errReason(error);
                    if (cr !== 'unknown') clipEv['errReason'] = cr;
                }
            }
            window.lmDiagCode('replay.clip-failed', why, undefined, clipEv, undefined, undefined, error === undefined ? undefined : { error: error });
        }
    }
    function stopVideoClip(discard?: boolean) {
        var cap = clipCap;
        if (cap) {
            clearActiveClip(cap.rec);
            if (discard) {
                disposeClipRecorder(cap.rec, cap.stream);
            } else {
                var rec = cap.rec, stream = cap.stream;
                /* Even an already inactive recorder can still have a queued stop event. */
                var pending = { rec: rec, stream: stream, timer: window.setTimeout(function () {
                    if (!takeClipStop(rec)) return;
                    disposeClipRecorder(rec, stream);
                    failClip('stop-timeout');
                }, CLIP_STOP_MS) };
                clipStopping.push(pending);
                try { if (rec.state !== 'inactive') rec.stop(); } catch (e) {
                    if (takeClipStop(rec)) {
                        disposeClipRecorder(rec, stream);
                        failClip('stop', e);
                    }
                }
            }
            if (W && W.recClipB) ui();
        }
        if (discard && clipStopping.length) {
            var stale = clipStopping.splice(0, clipStopping.length);
            for (var sj = 0; sj < stale.length; sj++) {
                clearTimeout(stale[sj]!.timer);
                disposeClipRecorder(stale[sj]!.rec, stale[sj]!.stream);
            }
        }
    }
    function presentedClipCanvas(): (HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }) | null {
        var c = document.getElementById('canvas'), dr = window.drawRender, px = dr && dr._lmPixi;
        var usable = function (cv: unknown): cv is HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream } {
            return cv instanceof HTMLCanvasElement && cv.isConnected &&
                cv.width > 0 && cv.height > 0 &&
                cv.style.display !== 'none' && cv.style.visibility !== 'hidden' &&
                cv.style.visibility !== 'collapse';
        };
        if (c && c.style.filter === 'opacity(0)')
            return px && px.state === 'ready' && !px.lost && usable(px.canvas) ? px.canvas : null;
        return usable(c) ? c : null;
    }
    function toggleVideoClip() {
        if (clipCap) { stopVideoClip(false); return; }
        /* Bound outstanding asynchronous saves, even if a browser never calls onstop. */
        if (clipStopping.length >= CLIP_PENDING_MAX) { toast('warning', T('recFailed')); return; }
        var rsP = typeof window !== 'undefined' ? window.LMReplayStudio : null;
        if (rsP && rsP.cine && rsP.cine.isBusy()) { toast('warning', T('recNoSup')); return; }
        var cv = presentedClipCanvas();
        if (!cv || typeof cv.captureStream !== 'function' || typeof MediaRecorder !== 'function') {
            toast('warning', T('recNoSup'));
            return;
        }
        var mime = pickVideoMime();
        if (!mime) { toast('warning', T('recNoSup')); return; }
        var stream: MediaStream;
        try { stream = cv.captureStream(30); } catch (e) { toast('warning', T('recNoSup')); return; }
        var rec: MediaRecorder;
        try { rec = new MediaRecorder(stream, { mimeType: mime }); } catch (e) {
            stream.getTracks().forEach(function (tr) { try { tr.stop(); } catch (er) { } });
            toast('warning', T('recNoSup'));
            return;
        }
        var chunks: BlobPart[] = [];
        rec.ondataavailable = function (ev) { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };
        /* the callbacks act on their own recorder only: a late event of a stopped clip leaves a newer
         * recording alone (#146 LM-MED-CLIP-OWNER) */
        var owns = function () { return !!clipCap && clipCap.rec === rec; };
        rec.onerror = function (ev) {
            var active = clearActiveClip(rec), pending = takeClipStop(rec);
            if (!active && !pending) return; /* already terminal or explicitly discarded */
            disposeClipRecorder(rec, stream);
            if (active && W && W.recClipB) ui();
            failClip('recorder-error', ev && (ev as Event & { error?: unknown }).error);
        };
        rec.onstop = function () {
            var active = clearActiveClip(rec), pending = takeClipStop(rec);
            if (!active && !pending) return;
            disposeClipRecorder(rec, stream);
            if (active && W && W.recClipB) ui();
            if (!chunks.length) {
                toast('warning', T('recEmpty'));
                if (typeof window.lmDiagCode === 'function') window.lmDiagCode('replay.clip-empty', 'no-data', undefined, { stage: 'stop', outcome: 'empty', obj: 'clip' });
                return;
            }
            var ext = mime.indexOf('mp4') !== -1 ? 'mp4' : 'webm';
            var url = '';
            try {
                url = URL.createObjectURL(new Blob(chunks, { type: mime }));
                var a = document.createElement('a');
                a.download = 'LegendMod-clip-' + Date.now() + '.' + ext; // i18n-ok: filename
                a.href = url;
                a.style.display = 'none';
                try { document.body.appendChild(a); a.click(); } finally { a.remove(); }
                toast('success', T('recSaved'));
            } catch (e) {
                failClip('save', e);
            } finally {
                if (url) setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
            }
        };
        clipCap = {
            rec: rec,
            stream: stream,
            mime: mime,
            deadline: Date.now() + CLIP_MAX_MS,
            timer: window.setTimeout(function () { if (owns()) stopVideoClip(false); }, CLIP_MAX_MS),
            tickTimer: window.setInterval(function () {
                if (!owns()) return;
                if (presentedClipCanvas() !== cv ||
                    stream.getTracks().some(function (tr) { return tr.readyState === 'ended'; })) {
                    stopVideoClip(false);
                    return;
                }
                if (W && W.recClipB) paint();
            }, 500)
        };
        try { rec.start(250); } catch (e) {
            clearActiveClip(rec);
            disposeClipRecorder(rec, stream);
            if (W && W.recClipB) ui();
            toast('warning', T('recNoSup'));
            return;
        }
        ui();
    }
    function jumpNextHighlight() {
        if (!C.REC || !C.REC.marks.length) return;
        var cur = tAt(shownPos());
        var m = pickNextHighlight(C.REC.marks, cur);
        if (m) seekTime(Math.max(0, m.t - 2000));
    }
    function toggleSmartRamp() {
        smartRamp = !smartRamp;
        if (smartRamp) {
            rampSavedSpeed = P.speed;
            tickSmartRamp();
        } else {
            rampBase();
        }
        ui();
    }
    /* #266 FX-OTHER-05: the player's own speed (rampSavedSpeed) comes back through these two only (the toggle, backwards
     * play, hiding the window, leaving the replay and another recording each copied it) */
    function rampBase() { if (P.speed !== rampSavedSpeed) setSpeed(rampSavedSpeed, true); }
    function rampOff() { if (!smartRamp) return; smartRamp = false; rampBase(); }
    function tickSmartRamp() {
        var rsP = typeof window !== 'undefined' ? window.LMReplayStudio : null;
        if (rsP && rsP.cine && rsP.cine.isBusy()) return;
        if (!smartRamp || !C.REC) return;
        var playing = P.playing || !!(P.ff && P.ff.resume);
        if (!playing) return;
        /* forwards only: backwards plays at the chosen speed, not the one of the last forward frame (#146 LM-DEEP-REPLAY-07) */
        if (P.dir <= 0) { rampBase(); return; }
        var cur = tAt(shownPos());
        var target = computeSmartSpeed(C.REC.marks, cur, rampSavedSpeed);
        if (P.speed !== target) setSpeed(target, true);
    }
    var delArm: { id: string, button: HTMLButtonElement, timer: number } | null = null;
    function clearDeleteArm() {
        var arm = delArm;
        delArm = null;
        if (!arm) return;
        clearTimeout(arm.timer);
        arm.button.textContent = '\u2716';
    }
    /** @template {keyof HTMLElementTagNameMap} K @param {K} tag @param {string} [css] @param {string | null} [text] @param {Record<string, string>} [attrs] @returns {HTMLElementTagNameMap[K]} */
    var el = function <K extends keyof HTMLElementTagNameMap>(tag: K, css?: string, text?: string | null, attrs?: Record<string, string>): HTMLElementTagNameMap[K] {
        return rsNeed(rsNeed(window.LM && window.LM.ui).el)(tag, css, text, attrs);
    };
    /** @param {string | (() => string)} label @param {string | (() => string)} title @param {(e: MouseEvent) => void} fn @param {string} [css] */
    function btn(label: string | (() => string), title: string | (() => string), fn: (e: MouseEvent) => void, css?: string) {
        if (!ctl) ctl = new /** @type {NonNullable<LmUi['LocalizedControls']>} */ ((rsNeed(window.LM && window.LM.ui).LocalizedControls) as NonNullable<LmUi['LocalizedControls']>)('lm-rs-b');
        return ctl.button(label, title, fn, css);
    }
    /** @type {LmUiLocalizedControls | null} */
    var ctl: LmUiLocalizedControls | null = null;
    /* register a label updater for window elements built once, run again on language change */
    /** @param {() => void} fn */
    function L(fn: () => void) {
        if (!ctl) ctl = new /** @type {NonNullable<LmUi['LocalizedControls']>} */ ((rsNeed(window.LM && window.LM.ui).LocalizedControls) as NonNullable<LmUi['LocalizedControls']>)('lm-rs-b');
        ctl.register(fn);
    }
    /* the theme as shown (an expansion's colours while it is on), not only the saved one */
    function accent() { return ((typeof window.lmThemeEffective === 'function' && window.lmThemeEffective()) || window.defaultSettings || {}).menuMainColor || '#01d9cc'; }
    /* window chrome follows the menu theme live (CSS variables set by the theme); canvas keeps accent() */
    function cssMc() { return 'var(--lm-mc,' + accent() + ')'; }
    /* The window is moved by its title bar (mouse or touch), like the other Legend
     * windows: kept on screen, the place remembered. Buttons in the bar are not handles, and on a
     * phone the tab strip scrolls sideways instead of moving the window. */
    var POS_KEY = 'lmReplayStudioPos';
    /** @param {number} x @param {number} y @param {number} w @param {number} h @param {number} vw @param {number} vh */
    function clampPos(x: number, y: number, w: number, h: number, vw: number, vh: number) {
        return { x: Math.round(Math.min(Math.max(0, x), Math.max(0, vw - w))), y: Math.round(Math.min(Math.max(0, y), Math.max(0, vh - h))) };
    }
    /** @param {number} x @param {number} y */
    function placeAt(x: number, y: number) {
        var r = rsNeed(W).getBoundingClientRect();
        var p = clampPos(x, y, r.width, r.height, window.innerWidth, window.innerHeight);
        rsNeed(W).style.left = p.x + 'px'; rsNeed(W).style.top = p.y + 'px';
        rsNeed(W).style.bottom = 'auto'; rsNeed(W).style.transform = 'none';
        return p;
    }
    /* a moved window that grew (another tab) or a smaller screen (phone turned): back on screen */
    function keepOnScreen() {
        if (W && W.style.top && W.style.display !== 'none') { var r = W.getBoundingClientRect(); placeAt(r.left, r.top); }
    }
    function savedPos() {
        var p = window.lmUtil.lsGetJson(POS_KEY) as { x?: unknown, y?: unknown } | null;
        if (p && isNum(p.x) && isNum(p.y)) return p as { x: number, y: number };
        return null;
    }
    /** @param {HTMLElement} handle @param {HTMLElement} tabs */
    function dragBy(handle: HTMLElement, tabs: HTMLElement) {
        handle.style.cursor = 'move';
        handle.style.touchAction = 'none';
        /** @type {{ id: number, dx: number, dy: number, was: string[] } | null} was: the window's place before it (inline left, top, bottom, transform) */
        var drag: { id: number, dx: number, dy: number, was: string[] } | null = null;
        /* UI219-R04: a second pointer anywhere (the second finger of a pinch, which LMmobile.js turns into the
         * interface scale) ends the title drag: the capture is released, the window goes back where it was and
         * nothing is saved; the pinch is the gesture. A secondary pointer never starts a drag. */
        var cancel = function () {
            if (!drag) return;
            var d = drag, st = rsNeed(W).style;
            drag = null;
            try { handle.releasePointerCapture(d.id); } catch (er) { }
            st.left = d.was[0]; st.top = d.was[1]; st.bottom = d.was[2]; st.transform = d.was[3];
        };
        document.addEventListener('pointerdown', function (e) { if (drag && e.pointerId !== drag.id) cancel(); }, true);
        /** @param {unknown} t an event target, then its parents (DOM nodes) */
        var onControl = function (t: unknown) {
            for (; t && t !== handle; t = (t as { parentNode?: unknown }).parentNode) if (/^(BUTTON|SELECT|INPUT|A)$/.test((t as { tagName: string }).tagName)) return true;
            return false;
        };
        handle.addEventListener('pointerdown', function (e) {
            if ((e.button !== undefined && e.button > 0) || e.isPrimary === false || onControl(e.target)) return;
            if (e.pointerType === 'touch' && tabs.contains(/** @type {Node | null} */ ((e.target) as Node | null))) return;
            var r = rsNeed(W).getBoundingClientRect(), st = rsNeed(W).style;
            drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, was: [st.left, st.top, st.bottom, st.transform] };
            try { handle.setPointerCapture(e.pointerId); } catch (er) { }
            e.preventDefault();
        });
        handle.addEventListener('pointermove', function (e) {
            if (!drag || e.pointerId !== drag.id) return;
            placeAt(e.clientX - drag.dx, e.clientY - drag.dy);
            e.preventDefault();
        });
        /** @param {PointerEvent} e */
        var end = function (e: PointerEvent) {
            if (!drag || e.pointerId !== drag.id) return;
            drag = null;
            try { handle.releasePointerCapture(e.pointerId); } catch (er) { }
            var r = rsNeed(W).getBoundingClientRect();
            try { (window.lmStore || window.localStorage).setItem(POS_KEY, JSON.stringify({ x: Math.round(r.left), y: Math.round(r.top) })); } catch (er) { }
        };
        handle.addEventListener('pointerup', end);
        handle.addEventListener('pointercancel', end);
        window.addEventListener('resize', keepOnScreen);
        if (typeof ResizeObserver === 'function') new ResizeObserver(keepOnScreen).observe(/** @type {RsWin} */ ((W) as RsWin));
    }
    function build() {
        if (W) return W;
        /* the shared window look (LMexpress.js) */
        if (typeof window.lmUiKit === 'function') window.lmUiKit();
        /* above the phone controls (LMmobile z-index 100000-100004) so its buttons take the taps */
        var st = el('style');
        st.textContent =
            '#lm-rs{position:fixed;left:50%;transform:translateX(-50%);bottom:30px;width:min(760px,calc(100vw - 12px));max-height:calc(100vh - 40px);' + // i18n-ok: CSS
            'z-index:100005;display:flex;flex-direction:column;background:var(--lm-w-bg,var(--lm-pc,rgba(14,17,23,.95)));color:var(--lm-tc,#e8e8e8);font-size:var(--lm-w-fs,12px);line-height:1.3;font-family:inherit;overflow:hidden;' +
            'border:1px solid var(--lm-pc2,rgba(255,255,255,.15));border-top:3px solid ' + cssMc() + ';border-radius:var(--lm-radius,6px);box-shadow:0 8px 32px rgba(0,0,0,.5);touch-action:manipulation;user-select:none;-webkit-user-select:none;}' + // i18n-ok: CSS
            '#lm-rs *{box-sizing:border-box;}' +
            '#lm-rs .lm-rs-hd{border-bottom:1px solid var(--lm-pc2,rgba(255,255,255,.15));background:var(--lm-w-head,linear-gradient(180deg,var(--lm-pc2,transparent) 0%,var(--lm-pc,transparent) 100%));}' +
            '#lm-rs .lm-rs-hd>b{font-size:var(--lm-w-title,12px);}' +
            '#lm-rs .lm-rs-b{min-height:var(--lm-w-ctl,30px);min-width:var(--lm-w-ctl,30px);padding:2px 8px;margin:0 3px 0 0;border:1px solid var(--lm-pc2,rgba(255,255,255,.18));border-radius:var(--lm-radius-s,5px);background:var(--lm-w-btn,rgba(255,255,255,.05));color:var(--lm-tc,#eee);font:inherit;cursor:pointer;white-space:nowrap;flex:0 0 auto;}' +
            '#lm-rs .lm-rs-b:hover{background:var(--lm-w-btn-h,rgba(255,255,255,.16));}' +
            '#lm-rs .lm-rs-b.on{border-color:' + cssMc() + ';color:' + cssMc() + ';}' + // i18n-ok: CSS
            '#lm-rs .lm-rs-b:disabled{opacity:.4;cursor:default;}' +
            '#lm-rs .lm-rs-row{display:flex;align-items:center;padding:3px 8px;gap:2px;}' +
            '#lm-rs .lm-rs-scroll{overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;scrollbar-width:thin;}' +
            '#lm-rs select,#lm-rs input[type=text],#lm-rs input[type=search]{min-height:var(--lm-w-ctl,30px);background:var(--lm-w-field,var(--lm-pc2,#1d222b));color:var(--lm-tc,#eee);border:1px solid var(--lm-pc2,rgba(255,255,255,.2));border-radius:var(--lm-radius-s,5px);font:inherit;padding:2px 6px;}' +
            '#lm-rs label{display:inline-flex;align-items:center;gap:3px;margin-right:8px;white-space:nowrap;cursor:pointer;}' +
            '#lm-rs .lm-rs-track{position:relative;height:26px;margin:2px 8px;background:rgba(255,255,255,.08);border-radius:var(--lm-radius-s,5px);cursor:pointer;touch-action:none;}' +
            '#lm-rs .lm-rs-fill{position:absolute;left:0;top:0;bottom:0;background:rgba(255,255,255,.12);border-radius:5px 0 0 5px;pointer-events:none;}' +
            '#lm-rs .lm-rs-io{position:absolute;top:0;bottom:0;background:rgba(255,215,0,.16);border-left:2px solid #ffd700;border-right:2px solid #ffd700;pointer-events:none;}' +
            '#lm-rs .lm-rs-head{position:absolute;top:-2px;bottom:-2px;width:2px;margin-left:-1px;background:#fff;pointer-events:none;}' +
            '#lm-rs .lm-rs-mk{position:absolute;top:0;bottom:0;width:14px;margin-left:-7px;display:flex;align-items:center;justify-content:center;font-size:10px;cursor:pointer;}' +
            '#lm-rs .lm-rs-mk i{display:block;width:4px;height:16px;border-radius:2px;pointer-events:none;}' +
            '#lm-rs .lm-rs-chip{display:inline-flex;align-items:center;gap:4px;min-height:26px;padding:1px 8px;margin-right:4px;border-radius:13px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);cursor:pointer;white-space:nowrap;flex:0 0 auto;}' +
            '#lm-rs .lm-rs-item{padding:5px 8px;border-top:1px solid var(--lm-pc2,rgba(255,255,255,.08));}' +
            '#lm-rs .lm-rs-tag{display:inline-block;padding:0 6px;margin:0 3px 0 0;border-radius:8px;background:var(--lm-w-btn-h,rgba(255,255,255,.1));font-size:var(--lm-w-fs-s,11px);}' +
            '#lm-rs .lm-rs-dim{opacity:.7;}' +
            '@media (max-height:460px){#lm-rs{bottom:4px;max-height:calc(100vh - 8px);font-size:11px;}#lm-rs .lm-rs-b{min-height:28px;}}';
        document.head.appendChild(st);
        /* the window: its parts are added to it below (RsWin) */
        W = /** @type {RsWin} */ ((el('div', '', null, { id: 'lm-rs', role: 'dialog' })) as RsWin);
        W.classList.add('lm-modal-container', 'lm-w');
        L(function () { rsNeed(W).setAttribute('aria-label', T('title')); rsNeed(W).dir = window.LMi18n.dir(); });
        /* clicks, wheel and typing inside fields on the window stay out of game input */
        rsNeed(rsNeed(window.LM && window.LM.ui).shield)(W);
        /* header */
        /* header, timeline and transport stay left-to-right in Arabic too (close button on the right) */
        var head = el('div', 'display:flex;align-items:center;padding:var(--lm-w-hpad,4px 4px 4px 10px);gap:4px;', null, { 'class': 'lm-rs-hd', dir: 'ltr' });
        var hb = el('b', 'margin-right:6px;color:' + cssMc() + ';white-space:nowrap;text-transform:uppercase;letter-spacing:1px;');
        L(function () { hb.textContent = T('title'); });
        head.appendChild(hb);
        /* Player, Library and the recorded games' views; they scroll sideways on a narrow screen */
        var tabs = el('div', 'display:flex;flex:1 1 auto;min-width:0;', null, { 'class': 'lm-rs-scroll' });
        W.tabP = btn(K('player'), '', function () { setTab('player'); });
        W.tabL = btn(K('library'), '', function () { setTab('library'); });
        W.tabCin = btn(K('cineTab'), '', function () { setTab('cine'); });
        W.tabG = btn(function () { return TF('matchHistory'); }, '', function () { setTab('games'); });
        W.tabD = btn(function () { return TF('modules.analytics.tabDash'); }, '', function () { setTab('dash'); });
        W.tabH = btn(function () { return TF('modules.analytics.tabHeat'); }, '', function () { setTab('heat'); });
        W.tabC = btn(function () { return TF('modules.analytics.tabCoach'); }, '', function () { setTab('coach'); });
        W.tabO = btn(function () { return TF('modules.analytics.tabGoals'); }, '', function () { setTab('goals'); });
        W.tabCin.id = 'lm-rs-tab-cine'; W.tabG.id = 'lm-rs-tab-games'; W.tabD.id = 'lm-rs-tab-dash'; W.tabH.id = 'lm-rs-tab-heat'; W.tabC.id = 'lm-rs-tab-coach'; W.tabO.id = 'lm-rs-tab-goals';
        [W.tabP, W.tabL, W.tabCin, W.tabG, W.tabD, W.tabH, W.tabC, W.tabO].forEach(function (b) { tabs.appendChild(b); });
        head.appendChild(tabs);
        head.appendChild(btn('\u2715', K('close'), close, 'min-width:38px;font-size:15px;color:var(--lm-tc2,#eee);'));
        W.appendChild(head);
        dragBy(head, tabs);
        /* player */
        var pv = W.pv = el('div', 'display:flex;flex-direction:column;min-height:0;');
        var r1 = el('div', '', null, { 'class': 'lm-rs-row' });
        W.sel = el('select', 'max-width:46%;flex:0 1 auto;');
        W.sel.addEventListener('change', function () { select(rsNeed(W).sel.value); });
        r1.appendChild(W.sel);
        W.info = el('span', 'flex:1 1 auto;margin-left:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', '', { 'class': 'lm-rs-dim' });
        r1.appendChild(W.info);
        pv.appendChild(r1);
        /* #229 R3: a replay holds the main connection only (the Multibox units and Full Map tiles have sockets of their own) */
        var onlyMain = el('div', 'margin:0 0 2px;font-size:11px;', T('onlyMain'), { 'class': 'lm-rs-dim' });
        L(function () { onlyMain.textContent = T('onlyMain'); });
        pv.appendChild(onlyMain);
        /* timeline */
        var tr = W.track = el('div', '', null, { 'class': 'lm-rs-track', dir: 'ltr' });
        W.io = el('div', 'display:none;', null, { 'class': 'lm-rs-io' });
        W.fill = el('div', '', null, { 'class': 'lm-rs-fill' });
        W.marks = el('div', 'position:absolute;inset:0;');
        W.headEl = el('div', '', null, { 'class': 'lm-rs-head' });
        tr.appendChild(W.fill); tr.appendChild(W.io); tr.appendChild(W.marks); tr.appendChild(W.headEl);
        var dragging = false, dragMs: number | null = null;
        /** @param {PointerEvent} e */
        var frac = function (e: PointerEvent) { var r = tr.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))); };
        tr.addEventListener('pointerdown', function (e) {
            if (!C.REC || /** @type {HTMLElement} */ ((e.target) as HTMLElement).classList.contains('lm-rs-mk')) return;
            dragging = true; dragMs = frac(e) * C.REC.endT;
            try { tr.setPointerCapture(e.pointerId); } catch (x) { }
            ui();
        });
        tr.addEventListener('pointermove', function (e) { if (dragging && C.REC) { dragMs = frac(e) * C.REC.endT; rsNeed(W).headEl.style.left = (frac(e) * 100) + '%'; rsNeed(W).time.textContent = fmtTime(dragMs) + ' / ' + fmtTime(C.REC.endT); } });
        var endDrag = function () { if (!dragging) return; dragging = false; if (C.REC && dragMs != null) seekTime(dragMs); dragMs = null; };
        tr.addEventListener('pointerup', endDrag);
        tr.addEventListener('pointercancel', function () { dragging = false; dragMs = null; ui(); });
        W.isDragging = function () { return dragging; };
        pv.appendChild(tr);
        /* controls */
        var r2 = el('div', '', null, { 'class': 'lm-rs-row lm-rs-scroll', dir: 'ltr' });
        W.time = el('span', 'min-width:84px;margin-right:4px;font-variant-numeric:tabular-nums;white-space:nowrap;');
        r2.appendChild(W.time);
        r2.appendChild(btn('\u23ee', K('toStart'), function () { seekTo(C.REC ? C.REC.side.start || 0 : 0); }));
        r2.appendChild(btn('-5', K('back5'), function () { seekTime(tAt(shownPos()) - 5000); }));
        r2.appendChild(btn('\u25c0|', K('stepB'), function () { stepPacket(-1); }));
        /* backwards at the chosen speed (the old replay window's negative delay) */
        W.revB = btn('\u25c0', K('playRev'), function () { if ((P.playing || (P.ff && P.ff.resume)) && P.dir < 0) pause(); else play(-1); }, 'min-width:42px;');
        r2.appendChild(W.revB);
        W.playB = btn('\u25b6', K('play'), function () { if ((P.playing || (P.ff && P.ff.resume)) && P.dir > 0) pause(); else play(1); }, 'min-width:42px;');
        r2.appendChild(W.playB);
        r2.appendChild(btn('|\u25b6', K('stepF'), function () { stepPacket(1); }));
        r2.appendChild(btn('+5', K('fwd5'), function () { seekTime(tAt(shownPos()) + 5000); }));
        W.nextHlB = btn('\u23ed \u2605', K('nextHl'), jumpNextHighlight);
        r2.appendChild(W.nextHlB);
        W.spd = el('select', 'margin-right:3px;');
        L(function () { rsNeed(W).spd.title = T('speed'); });
        SPEEDS.forEach(function (v) { var o = el('option', '', v + 'x'); o.value = String(v); rsNeed(W).spd.appendChild(o); });
        W.spd.addEventListener('change', function () {
            if (smartRamp) smartRamp = false;
            setSpeed(+rsNeed(W).spd.value);
            ui();
        });
        r2.appendChild(W.spd);
        W.rampB = btn('\u26a1', K('smartRamp'), toggleSmartRamp);
        r2.appendChild(W.rampB);
        r2.appendChild(btn(function () { return '[ ' + T('inPt'); }, K('inTitle'), function () { P.inMs = tAt(P.pos); if (P.outMs != null && P.outMs <= P.inMs) P.outMs = null; ui(); }));
        r2.appendChild(btn(function () { return T('outPt') + ' ]'; }, K('outTitle'), function () { P.outMs = tAt(P.pos); if (P.inMs != null && P.inMs >= P.outMs) P.inMs = null; ui(); }));
        r2.appendChild(btn('\u2715[]', '', function () { P.inMs = P.outMs = null; ui(); }));
        r2.appendChild(btn(K('clipX'), '', function () { var c = makeClip(); if (c) exportPartsFor(c.packets, c.spec, c.side, c.name); }));
        W.recClipB = btn('\ud83c\udfac', K('recClip'), toggleVideoClip);
        r2.appendChild(W.recClipB);
        r2.appendChild(btn(K('clipL'), '', function () {
            var c = makeClip();
            if (!c) return;
            var entry;
            try { entry = buildEntry({ packets: c.packets, spec: c.spec, side: c.side, key: rsNeed(C.REC).key, name: c.name, tags: ['clip'], clip: true }); } catch (e) { C.importError(e); return; }
            libPut(entry.meta, entry.data).then(function (m) { toast('success', T('saved') + ': ' + m.name); refreshLibrary(); }, libError);
        }));
        W.saveB = btn(K('save'), '', function () { if (C.REC) saveMemory(C.REC.key); });
        r2.appendChild(W.saveB);
        r2.appendChild(btn(K('export'), '', function () { if (C.REC) exportMemory(C.REC.key); }));
        /* leave the replay: end the session (skins back), then join the previous server */
        W.backB = btn(K('backGame'), '', backToGame);
        r2.appendChild(W.backB);
        pv.appendChild(r2);
        /* overlay toggles + bookmark chips */
        var r3 = el('div', '', null, { 'class': 'lm-rs-row lm-rs-scroll' });
        /** @param {'cur' | 'spl' | 'compact'} key @param {string} label @param {string} [title] */
        var chk = function (key: 'cur' | 'spl' | 'compact', label: string, title?: string) {
            var lb = el('label'), c = el('input', '', null, { type: 'checkbox' }), tn = document.createTextNode('');
            c.checked = !!OPT[key];
            c.addEventListener('change', function () { OPT[key] = c.checked; saveOpt(); if (key !== 'compact') { overlayClear(); overlayOn(); } });
            lb.appendChild(c); lb.appendChild(tn);
            L(function () { tn.nodeValue = T(label); lb.title = T(title || label); });
            return lb;
        };
        r3.appendChild(chk('cur', 'cursor'));
        r3.appendChild(chk('spl', 'splits'));
        r3.appendChild(chk('compact', 'compact', 'compactT'));
        /* colour filter of the replay's cells */
        W.fx = el('select', 'margin-right:6px;');
        [['', 'fxNone'], ['grey', 'fxGrey'], ['sepia', 'fxSepia'], ['hue', 'fxHue']].forEach(function (f) {
            var o = el('option'); o.value = f[0]; rsNeed(W).fx.appendChild(o);
            L(function () { o.textContent = T(f[1]); });
        });
        L(function () { rsNeed(W).fx.title = T('fx'); rsNeed(W).fx.setAttribute('aria-label', T('fx')); });
        W.fx.value = OPT.fx;
        W.fx.addEventListener('change', function () { OPT.fx = FX.indexOf(rsNeed(W).fx.value) !== -1 ? rsNeed(W).fx.value : ''; saveOpt(); applyFx(); });
        r3.appendChild(W.fx);
        /* the server the replay was recorded on (see protoUi) */
        W.proto = el('select', 'margin-right:6px;max-width:150px;');
        W.proto.addEventListener('change', function () { setProto(rsNeed(W).proto.value); });
        r3.appendChild(W.proto);
        W.chips = el('div', 'display:flex;flex:1 1 auto;');
        r3.appendChild(W.chips);
        pv.appendChild(r3);
        W.appendChild(pv);
        /* library */
        var lv = W.lv = el('div', 'display:none;flex-direction:column;min-height:0;flex:1 1 auto;');
        var cv = W.cv = el('div', 'display:none;flex-direction:column;min-height:0;flex:1 1 auto;overflow:auto;-webkit-overflow-scrolling:touch;padding:4px 8px 8px;');
        cv.id = 'lm-rs-cine';
        var l1 = el('div', '', null, { 'class': 'lm-rs-row' });
        W.q = el('input', 'flex:1 1 auto;min-width:60px;', null, { type: 'search' });
        L(function () { rsNeed(W).q.setAttribute('placeholder', T('search')); });
        W.q.addEventListener('input', drawLibrary);
        l1.appendChild(W.q);
        W.sort = el('select', 'margin:0 3px;');
        [['new', 'sortNew'], ['old', 'sortOld'], ['name', 'sortName'], ['duration', 'sortDur'], ['mass', 'sortMass'], ['size', 'sortSize']].forEach(function (s) {
            var o = el('option'); o.value = s[0]; rsNeed(W).sort.appendChild(o);
            L(function () { o.textContent = T(s[1]); });
        });
        W.sort.value = OPT.sort;
        W.sort.addEventListener('change', function () { OPT.sort = rsNeed(W).sort.value; saveOpt(); drawLibrary(); });
        l1.appendChild(W.sort);
        var file = el('input', 'display:none;', null, { type: 'file', accept: '.lm,text/plain' });
        file.addEventListener('change', function () { importFile(file.files && file.files[0]); file.value = ''; });
        l1.appendChild(file);
        l1.appendChild(btn(K('import'), '', function () { file.click(); }));
        lv.appendChild(l1);
        W.mem = el('div', 'padding:0 8px 4px;');
        lv.appendChild(W.mem);
        W.list = el('div', 'overflow-y:auto;-webkit-overflow-scrolling:touch;flex:1 1 auto;min-height:60px;max-height:calc(100vh - 190px);');
        lv.appendChild(W.list);
        W.usage = el('div', 'padding:3px 8px 5px;', '', { 'class': 'lm-rs-dim' });
        lv.appendChild(W.usage);
        W.appendChild(lv);
        W.appendChild(cv);
        /* the recorded games: Match history, Dashboard, Heatmaps (see drawView) */
        W.av = el('div', 'display:none;min-height:0;flex:1 1 auto;overflow:auto;-webkit-overflow-scrolling:touch;padding:4px 8px 8px;');
        W.av.id = 'lm-rs-games';
        W.appendChild(W.av);
        document.body.appendChild(W);
        return W;
    }
    /** @param {string} t the tab the core set @param {string} was the one before */
    function showTab(t: string, was: string) {
        if (was === 'library' && t !== was) {
            libraryGeneration++;
            clearDeleteArm();
        }
        var rsH = window.LMReplayStudio;
        if (was === 'cine' && t !== was && rsH && rsH.cine && rsH.cine.onHide) rsH.cine.onHide();
        if (VIEWS[was] && t !== was) deactivateView();
        if (!W) return;
        W.pv.style.display = t === 'player' ? 'flex' : 'none';
        W.lv.style.display = t === 'library' ? 'flex' : 'none';
        if (W.cv) W.cv.style.display = t === 'cine' ? 'flex' : 'none';
        W.av.style.display = VIEWS[t] ? 'block' : 'none';
        W.tabP.classList.toggle('on', t === 'player');
        W.tabL.classList.toggle('on', t === 'library');
        if (W.tabCin) W.tabCin.classList.toggle('on', t === 'cine');
        W.tabG.classList.toggle('on', t === 'games');
        W.tabD.classList.toggle('on', t === 'dash');
        W.tabH.classList.toggle('on', t === 'heat');
        W.tabC.classList.toggle('on', t === 'coach');
        W.tabO.classList.toggle('on', t === 'goals');
        if (t === 'library') refreshLibrary();
        if (t === 'cine' && W.cv) {
            var rsC = window.LMReplayStudio;
            if (rsC && rsC.cine) rsC.cine.mount(W.cv);
            else if (!cineLoading) {
                cineLoading = true;
                W.cv.textContent = TF('mhLoading');
                var Ldr = window._lmLoader;
                var url = 'https://www.legendmod.ml/LMexpress/modules/replaystudio/replaystudio-cine.js';
                (Ldr && Ldr.load ? Ldr.load('replayStudioCine', url) : Promise.reject(new Error('no loader'))).then(function () {
                    cineLoading = false;
                    var rsAfter = window.LMReplayStudio;
                    if (W && W.cv && C.tab === 'cine' && rsAfter && rsAfter.cine) rsAfter.cine.mount(W.cv);
                }, function () {
                    cineLoading = false;
                    if (W && W.cv) W.cv.textContent = TF('pkg.rpm.loadFailed');
                });
            }
        }
        /* a view chosen again starts fresh (the Coach at the newest game) */
        if (VIEWS[t]) drawView(true);
    }
    var cineLoading = false;
    /* the shown games view: the match history list (each life: mass, time alive, killer, server,
     * mode) or the Dashboard / Heatmaps made from the same games. The stats file loads with the
     * game; while it is not there yet the view says so, asks for it again after a failed download
     * and draws itself once it is there. */
    /** @param {boolean} [fresh] */
    var viewTimer = 0, viewGeneration = 0;
    function deactivateView() {
        viewGeneration++;
        if (viewTimer) clearTimeout(viewTimer);
        viewTimer = 0;
        if (W) W.av._lmAnView = null;
    }
    function drawView(fresh?: boolean) {
        if (!W || !isShown() || !VIEWS[C.tab]) return;
        var host = W.av;
        deactivateView();
        var generation = viewGeneration;
        while (host.firstChild) host.removeChild(host.firstChild);
        if (C.tab === 'games') { paintGames(host); return; }
        var A = window.LMAnalytics;
        if (A && typeof A.paint === 'function') { A.paint(host, C.tab, fresh === true); return; }
        /* stats without paint are the file from before the merge (it had a window of its own): this
         * file loads on first open, so a page loaded before an update can run the new window with the
         * old stats file. Waiting would end in "could not be loaded"; a page reload brings the current one */
        if (A) { host.appendChild(el('div', 'padding:16px;text-align:center;', TF('pkg.rptab.stale'), { 'class': 'lm-rs-dim' })); return; }
        analyticsRetry();
        var msg = el('div', 'padding:16px;text-align:center;', TF('mhLoading'), { 'class': 'lm-rs-dim' });
        host.appendChild(msg);
        var start = Date.now();
        (function wait() {
            if (generation !== viewGeneration || !isShown() || C.tab === 'games' || !VIEWS[C.tab]) return;
            viewTimer = 0;
            if (window.LMAnalytics) { drawView(fresh); return; }
            if (analyticsFailed() || Date.now() - start > 15000) { msg.textContent = TF('pkg.rpm.loadFailed'); return; }
            viewTimer = setTimeout(wait, 500);
        })();
    }
    /* the core's open(): show the window (made the first time), then, once the core chose the
     * recording and the tab, place it and start the repaint */
    function show() {
        build();
        rsNeed(W).style.display = 'flex';
    }
    function place() {
        /* where it was moved to last time (first opening of the page), else bottom centre */
        var sp = !rsNeed(W).style.top && savedPos();
        if (sp) placeAt(sp.x, sp.y); else keepOnScreen();
        if (!uiTimer) uiTimer = setInterval(ui, 250);
    }
    /* the core's close(): its pending library work is dropped with the window */
    function hide() {
        var rsHi = typeof window !== 'undefined' ? window.LMReplayStudio : null;
        if (rsHi && rsHi.cine && rsHi.cine.onHide) rsHi.cine.onHide();
        deactivateView();
        libraryGeneration++;
        clearDeleteArm();
        if (typeof cancelExportJob === 'function') cancelExportJob();
        if (typeof stopVideoClip === 'function') stopVideoClip(true);
        rampOff();
        if (W) W.style.display = 'none';
        if (uiTimer) { clearInterval(uiTimer); uiTimer = 0; }
    }
    function onDispose(reason: string) {
        rampOff();
        if (reason === 'left') {
            if (typeof cancelExportJob === 'function') cancelExportJob();
            stopVideoClip(true);
        }
    }
    function isShown() { return !!(W && W.style.display !== 'none'); }
    /* another recording shown: its bookmarks are drawn again */
    function marksReset() {
        rampOff();
        if (W) W.marksSig = '';
    }
    /** @param {RsMark} m */
    function markLabel(m: RsMark) {
        var l = T(m.k);
        if (m.k === 'kill') l += (m.n > 1 ? ' \u00d7' + m.n : '') + ' +' + fmtMass(m.v);
        else if (m.k === 'virus' && m.n > 1) l += ' \u00d7' + m.n;
        else if (m.k === 'split') l += ' \u00d7' + m.n;
        else if (m.k === 'death') l += ' (' + fmtMass(m.v) + ')';
        else if (m.k === 'loss') l += ' -' + fmtMass(m.v);
        else if (m.k === 'gain') l += ' +' + fmtMass(m.v);
        return l;
    }
    /* The server a recording comes from decides how its packets are read (the core's setProto) */
    /** @type {Record<string, string>} */
    var PROTO_NAMES: Record<string, string> = { agario: 'Agar.io', expandingland: 'Expanding Land', imsolo: 'Imsolo', agar2: 'Agar2', garix: 'Garix', sigmally: 'Sigmally', senpa: 'Senpa', deltio: 'Delt.io', raga: 'Raga.pw' };
    /** @param {string} p */
    function protoName(p: string) { return p === 'private' ? T('protoPriv') : PROTO_NAMES[p] || p; }
    function protoUi() {
        if (!W || !W.proto) return;
        var list = window.LM_REPLAY_PROTOCOLS || [];
        var guess = C.REC && typeof window.lmReplayGuessType === 'function' ? window.lmReplayGuessType(C.REC.key) : '';
        W.proto.style.display = C.REC && list.length ? '' : 'none';
        if (!C.REC) return;
        var first = T('protoGuess', [protoName(guess)]), sig = C.REC.key + '|' + first + '|' + T('proto');
        if (W.protoSig !== sig) {
            W.protoSig = sig;
            while (W.proto.firstChild) W.proto.removeChild(W.proto.firstChild);
            var o = el('option', '', first);
            o.value = '';
            W.proto.appendChild(o);
            list.forEach(/** @param {string} k */ function (k: string) { var x = el('option', '', protoName(k)); x.value = k; rsNeed(W).proto.appendChild(x); });
            W.proto.title = T('proto');
            W.proto.setAttribute('aria-label', T('proto'));
        }
        var p = recProto(C.REC);
        if (W.proto.value !== p) W.proto.value = p;
    }
    /* The window's own bottom (not moved by hand) while the replay bar shows: above the bar as it is
     * drawn and its count above it (#146 LM-C14: the inline bottom of the bar, 14px, was read, but
     * the phone's stylesheet draws it at 64px and 26px high, so the window covered the whole seek
     * bar). '' (the stylesheet's place) without a bar, or for a window too tall to go above it. */
    function barClearBottom() {
        var lb = document.getElementById('lm-replay-bar');
        if (!W || !lb || lb.style.display === 'none') return '';
        var q = lb.getBoundingClientRect(), top = q.top;
        if (!(q.width >= 1 && q.height >= 1)) return '';
        var tx = lb.lastChild;
        if (tx instanceof Element) { var t = tx.getBoundingClientRect(); if (t.height >= 1 && t.top < top) top = t.top; }
        var off = Math.max(0, Math.round(innerHeight - top + 4));
        return W.offsetHeight < innerHeight - off ? off + 'px' : '';
    }
    /* the window's part of the core's ui(), after its state checks */
    function paint() {
        if (!W || W.style.display === 'none') return;
        var rsP = typeof window !== 'undefined' ? window.LMReplayStudio : null;
        if (C.tab === 'cine' && rsP && rsP.cine) rsP.cine.paint();
        /* recordings list */
        var keys = recKeys(), sig = keys.join('\n') + '|' + liveKey();
        if (W.selSig !== sig) {
            W.selSig = sig;
            while (W.sel.firstChild) W.sel.removeChild(W.sel.firstChild);
            keys.forEach(function (k) {
                var /** @type {RsSpec} */ sp: RsSpec = (window.RecordedArenasSpecifications || {})[k] || [], d0 = Number(sp[0]) > 0 ? new Date(Number(sp[0])) : null;
                var hm = d0 ? d0.getHours() + ':' + (d0.getMinutes() < 10 ? '0' : '') + d0.getMinutes() + ' ' : '';
                var o = el('option', '', hm + serverLabel(k) + (k === liveKey() ? ' \u25cf' : ''));
                o.value = k;
                rsNeed(W).sel.appendChild(o);
            });
        }
        if (C.REC) W.sel.value = C.REC.key;
        /* a window moved by hand keeps its place (placeAt: its top, bottom auto); writing the bottom
         * too stretched it between the two */
        if (!W.style.top) W.style.bottom = barClearBottom();
        W.rampB.classList.toggle('on', smartRamp);
        if (clipCap) {
            var secLeft = Math.max(0, Math.ceil((clipCap.deadline - Date.now()) / 1000));
            W.recClipB.textContent = '\u23fa ' + secLeft + 's'; // i18n-ok: recording timer badge
            W.recClipB.title = T('recStop');
            W.recClipB.classList.add('on');
        } else {
            W.recClipB.textContent = '\ud83c\udfac';
            W.recClipB.title = T('recClip');
            W.recClipB.classList.remove('on');
        }
        if (!C.REC) {
            W.info.textContent = T(liveUnrecorded() ? 'notRecorded' : 'noRecYet');
            W.time.textContent = '';
            W.marks.textContent = '';
            W.chips.textContent = '';
            W.fill.style.width = '0';
            W.headEl.style.left = '0';
            W.playB.disabled = true;
            W.revB.disabled = true;
            W.nextHlB.disabled = true;
            W.backB.style.display = inReplay() ? '' : 'none';
            protoUi();
            return;
        }
        refreshRec();
        tickSmartRamp();
        W.playB.disabled = false;
        W.revB.disabled = false;
        W.nextHlB.disabled = !C.REC.marks.length;
        var spec = C.REC.spec, d = Number(spec[0]) > 0 ? new Date(Number(spec[0])) : null;
        if (d && isNaN(d.getTime())) d = null;
        /* game info of the recording: region and mode as the old replay window showed them, then the nick */
        /** @param {unknown} v */
        var si = function (v: unknown) { return typeof v === 'string' && v ? ' \u00b7 ' + v.slice(0, 40) : ''; };
        W.info.textContent = (d ? d.toLocaleString() + ' \u00b7 ' : '') + serverLabel(C.REC.key) + si(spec[2]) + si(spec[1]) + si(spec[3]) +
            ' \u00b7 ' + T('packets', [C.REC.n]) + (C.REC.side.est ? ' \u00b7 ' + T('est') : '') + (C.REC.key === liveKey() ? ' \u00b7 ' + T('live') : C.REC.key === C.stoppedKey() ? ' \u00b7 ' + T('recStopped') : '') +
            (libId(C.REC.arr) ? ' \u00b7 ' + T('saved') : '');
        var total = Math.max(1, C.REC.endT);
        /* a step of playing backwards shows where it goes, not the rebuild running up to it */
        var revJob = P.ff && P.ff.rev, cur = tAt(revJob ? rsNeed(P.ff).target : P.pos);
        if (!(W.isDragging && W.isDragging())) {
            W.headEl.style.left = Math.min(100, cur / total * 100) + '%';
            W.time.textContent = (P.ff && !revJob ? T('seeking') + ' ' + Math.round((P.pos - P.ff.from) / Math.max(1, P.ff.target - P.ff.from) * 100) + '%' : fmtTime(cur) + ' / ' + fmtTime(C.REC.endT));
        }
        W.fill.style.width = Math.min(100, cur / total * 100) + '%';
        if (P.inMs != null || P.outMs != null) {
            var a = P.inMs != null ? P.inMs : 0, b = P.outMs != null ? P.outMs : C.REC.endT;
            W.io.style.display = '';
            W.io.style.left = (a / total * 100) + '%';
            W.io.style.width = Math.max(0, (b - a) / total * 100) + '%';
        } else W.io.style.display = 'none';
        var playing = P.playing || !!(P.ff && P.ff.resume), fwd = playing && P.dir > 0, rev = playing && P.dir < 0;
        W.playB.textContent = fwd ? '\u275a\u275a' : '\u25b6';
        W.playB.title = fwd ? T('pause') : T('play');
        W.revB.textContent = rev ? '\u275a\u275a' : '\u25c0';
        W.revB.title = rev ? T('pause') : T('playRev');
        W.revB.classList.toggle('on', rev);
        if (W.fx.value !== OPT.fx) W.fx.value = OPT.fx;
        protoUi();
        if (String(P.speed) !== W.spd.value) W.spd.value = String(P.speed);
        W.backB.style.display = inReplay() ? '' : 'none';
        /* P2 fix #90: also disable save when the recording has no _lmLib yet but
         * a save is already in progress (prevents duplicate saves from rapid clicks) */
        W.saveB.disabled = !!libId(C.REC.arr) || isSaving(C.REC.arr);
        /* markers (rebuilt only when they change) */
        var msig = C.REC.key + ':' + C.REC.marks.length + ':' + Math.round(total / 1000);
        if (W.marksSig !== msig) {
            W.marksSig = msig;
            W.marks.textContent = '';
            W.chips.textContent = '';
            C.REC.marks.forEach(function (m) {
                var k = KIND[m.k] || KIND['kill'], label = markLabel(m) + ' ' + fmtTime(m.t);
                /** @param {Event} e */
                var jump = function (e: Event) { e.preventDefault(); e.stopPropagation(); seekTime(Math.max(0, m.t - 2000)); };
                var mk = el('div', 'left:' + (m.t / total * 100) + '%;', null, { 'class': 'lm-rs-mk', title: label });
                var bar = el('i', 'background:' + k.c + ';');
                mk.appendChild(bar);
                mk.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
                mk.addEventListener('click', jump);
                rsNeed(W).marks.appendChild(mk);
                var chip = el('span', '', null, { 'class': 'lm-rs-chip', title: label });
                chip.appendChild(el('b', 'color:' + k.c + ';', k.s));
                chip.appendChild(document.createTextNode(markLabel(m) + ' \u00b7 ' + fmtTime(m.t)));
                chip.addEventListener('click', jump);
                rsNeed(W).chips.appendChild(chip);
            });
        }
    }

    /* library list */
    var libraryGeneration = 0;
    function refreshLibrary() {
        if (!W || !isShown() || C.tab !== 'library') return;
        var owner = W, generation = ++libraryGeneration;
        function current() {
            return W === owner && generation === libraryGeneration && isShown() && C.tab === 'library';
        }
        libState = 'loading';
        drawLibrary();
        libList().then(function (list) {
            if (!current()) return;
            libCache = list; libState = 'ok'; drawLibrary();
        }, function (e) {
            if (!current()) return;
            libState = 'error'; drawLibrary();
            /* DCE-25-A6-11: the existing library failure owner also handles
             * a failed initial list. Superseded/closed views stay silent. */
            libError(e);
        });
        if (navigator.storage && navigator.storage.estimate) {
            navigator.storage.estimate().then(function (q) {
                if (current() && q && q.quota) owner.usage.textContent = T('storage') + ': ' + fmtBytes(q.usage || 0) + ' / ' + fmtBytes(q.quota);
            }, function () { });
        }
    }
    function drawLibrary() {
        if (!W || !isShown() || C.tab !== 'library') return;
        clearDeleteArm();
        /* recordings in memory that are not saved yet */
        W.mem.textContent = '';
        /* recKeys() gives only keys that have a recording */
        var unsaved = recKeys().filter(function (k) { return !libId(recArr(k)); });
        if (unsaved.length) {
            W.mem.appendChild(el('div', 'margin:2px 0;', T('inMem'), { 'class': 'lm-rs-dim' }));
            var row = el('div', 'display:flex;', null, { 'class': 'lm-rs-scroll' });
            unsaved.forEach(function (k) {
                row.appendChild(btn('\u2b07 ' + serverLabel(k) + (k === liveKey() ? ' \u25cf' : ''), T('save'), function () { saveMemory(k); }));
            });
            W.mem.appendChild(row);
        }
        W.list.textContent = '';
        if (libState === 'error') { W.list.appendChild(el('div', 'padding:10px 8px;', T('noLib'))); return; }
        var list = sortRecords(searchRecords(libCache, W.q.value), W.sort.value);
        if (!list.length) { W.list.appendChild(el('div', 'padding:10px 8px;', libState === 'loading' ? '\u2026' : T('empty'), { 'class': 'lm-rs-dim' })); return; }
        list.forEach(function (m) { rsNeed(W).list.appendChild(libItem(m)); });
    }
    /** @param {RsRecord} m */
    function libItem(m: RsRecord) {
        var it = el('div', '', null, { 'class': 'lm-rs-item' });
        var top = el('div', 'display:flex;align-items:center;gap:4px;');
        var name = el('b', 'flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', m.name);
        top.appendChild(name);
        top.appendChild(btn('\u25b6', T('play'), function () {
            cancelPendingSelection();
            urlJob.cancel();
            var generation = C.selGen;
            function current() { return generation === C.selGen && isShown() && C.tab === 'library'; }
            libGet(m.id).then(function (o) {
                if (!current()) return;
                if (!o.meta || !o.data) { toast('error', T('badFile')); return; }
                var key = materialize(o.meta, o.data);
                if (!key) return;
                select(key);
                setTab('player');
                play(1);
            }, function (e) { if (current()) libError(e); });
        }));
        top.appendChild(btn('\u270e', T('rename'), function () { editField(it, m, 'name'); }));
        top.appendChild(btn('#', T('tags'), function () { editField(it, m, 'tags'); }));
        top.appendChild(btn('\u2b07', T('export'), function () { exportLibrary(m); }));
        var del = btn('\u2716', T('del'), function () {
            if (!delArm || delArm.id !== m.id || delArm.button !== del) {
                clearDeleteArm();
                del.textContent = T('delSure');
                var arm = { id: m.id, button: del, timer: 0 };
                delArm = arm;
                arm.timer = setTimeout(function () { if (delArm === arm) clearDeleteArm(); }, 3000);
                return;
            }
            clearDeleteArm();
            libDelete(m.id).then(function () {
                forgetLib(m.id);
                refreshLibrary();
            }, libError);
        });
        top.appendChild(del);
        it.appendChild(top);
        var sub = el('div', 'margin-top:2px;', null, { 'class': 'lm-rs-dim' });
        m.tags.forEach(function (t) { sub.appendChild(el('span', '', '#' + t, { 'class': 'lm-rs-tag' })); });
        sub.appendChild(document.createTextNode(new Date(m.date).toLocaleString() + ' \u00b7 ' + m.server + (m.nick ? ' \u00b7 ' + m.nick : '') + ' \u00b7 ' + fmtTime(m.duration) +
            (m.est ? '~' : '') + (m.peakMass ? ' \u00b7 ' + T('peak') + ' ' + fmtMass(m.peakMass) : '') + ' \u00b7 ' + fmtBytes(m.bytes) + (m.marks ? ' \u00b7 ' + m.marks + ' \u2691' : '')));
        it.appendChild(sub);
        return it;
    }
    /** @param {HTMLElement} it @param {RsRecord} m @param {string} field */
    function editField(it: HTMLElement, m: RsRecord, field: string) {
        /* one editor per item: a second Rename / Tags press added another row, and their saves undid each other */
        var prev = it.querySelector('.lm-rs-edit');
        if (prev) prev.remove();
        var box = el('div', 'display:flex;gap:4px;margin-top:4px;', null, { 'class': 'lm-rs-edit' });
        var inp = el('input', 'flex:1 1 auto;min-width:40px;', null, { type: 'text', maxlength: field === 'name' ? '80' : '260' });
        inp.value = field === 'name' ? m.name : m.tags.join(', ');
        var saving = false;
        /** @param {boolean} saveIt */
        var done = function (saveIt: boolean) {
            if (saving) return;
            if (!saveIt) { box.remove(); return; }
            /** @type {RsRecord} */
            var c: RsRecord = JSON.parse(JSON.stringify(m));
            if (field === 'name') c.name = inp.value; else c.tags = parseTags(inp.value);
            /* the editor stays, with what was typed, until the save is done (#264 DCE-09e: a failed save
             * lost it): closed once saved, kept with the error when the save failed */
            saving = true;
            /* only the edited field of the stored entry (#146 LM-PERSIST-04) */
            libUpdateMeta(c, [field]).then(function () {
                saving = false;
                box.remove();
                /* on the shown record too, once saved (a failed save kept the unsaved value on
                 * the row): an edit opened before the list is drawn again starts from it */
                if (field === 'name') m.name = c.name; else m.tags = c.tags;
                refreshLibrary();
            }, function (err) {
                saving = false;
                libError(err);
            });
        };
        inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') done(true); else if (e.key === 'Escape') done(false); });
        inp.addEventListener('keyup', function (e) { e.stopPropagation(); });
        box.appendChild(inp);
        box.appendChild(btn('\u2713', '', function () { done(true); }));
        box.appendChild(btn('\u2715', '', function () { done(false); }));
        it.appendChild(box);
        inp.focus();
    }

    /* a language change: the fixed labels, then everything ui() and the library draw */
    if (window.LMi18n && window.LMi18n.onChange) window.LMi18n.onChange(function () {
        if (!W) return;
        if (ctl) ctl.refresh();
        W.marksSig = '';
        if (isShown()) { ui(); if (C.tab === 'library') refreshLibrary(); else if (VIEWS[C.tab]) drawView(); }
    });

    /* keepOnScreen: LMmobile.js after a phone interface scale change (#219 UI219-R02): the scale changes the
     * drawn size only, which neither the resize listener nor the ResizeObserver sees */
    RS.ui = { show: show, place: place, hide: hide, isOpen: isShown, paint: paint, setTab: showTab, refreshLibrary: refreshLibrary, marksReset: marksReset, onDispose: onDispose, keepOnScreen: keepOnScreen };
    RS.isRecorderBusy = function () { return !!clipCap; };
})();
