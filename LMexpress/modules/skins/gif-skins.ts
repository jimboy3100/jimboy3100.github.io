// @ts-check
/* gif-skins.js — Animated skins: a GIF, animated WebP or APNG custom skin played frame by frame.
 *
 * Loaded on demand (drawRender._lmGifLoad) the first time a cell draws such a skin URL while the option
 * "Animated skins" (gifSkins) is on. The static skin pipeline still loads the picture as before (its first
 * frame is drawn until the animation is ready, and stays drawn when it cannot be animated).
 *
 * Decoding runs off the main thread: one Web Worker (made from a Blob, as the PNG8 uploader's) gets the
 * bytes loadSkin already downloaded (the picture's _lmBlob; no second download) or fetches the URL, and
 * decodes every frame with WebCodecs ImageDecoder (GIF, WebP, APNG; the browser composes the frames).
 * Without ImageDecoder a GIF is decoded by the small decoder below (LZW, disposal, interlace). Each kept
 * frame is cut to the skin circle at the skin's size and sent back as pixels; the main thread only puts
 * them into canvases (a few ms in total, spread over frames). Without a worker the same decode runs
 * on the main thread (ImageDecoder decodes asynchronously; the own decoder yields every few frames).
 *
 * Drawing (frame(), from drawRender._lmSkinFrame, the one frame lookup of the PixiJS packers and of
 * Canvas2D's getCachedSkin): every frame is one stable canvas with its own cache key, so the PixiJS skin
 * layers cache each frame once and a frame change only picks another layer (no upload per frame). A
 * frame whose layer is not up yet shows the last frame that is; the next frame is uploaded ahead. All
 * cells with the same URL play in step (one clock). A skin not drawn for 30 s is freed; past the byte
 * budget the least recently drawn animation is freed first; when all of them play, the new one stays static.
 */
(function () {
    'use strict';
    if (window._lmGifSkinsLoaded) return;
    window._lmGifSkinsLoaded = true;

    /** @type {LmModules} */ var LM: LmModules = window.LM = window.LM || {};
    LM.skins = LM.skins || {};

    /* ---- the decoder (runs in the worker; its source is this function's text, so it uses nothing
     * from outside itself) ---- */

    /* WebCodecs ImageDecoder, which the DOM types of this TypeScript do not declare */
    type LmImageDecoderFrame = { image: VideoFrame };
    type LmImageDecoder = {
        tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null };
        completed: Promise<void>;
        decode(options: { frameIndex: number }): Promise<LmImageDecoderFrame>;
        close(): void;
    };
    type LmImageDecoderCtor = {
        new(init: { data: Uint8Array; type: string }): LmImageDecoder;
        isTypeSupported(type: string): Promise<boolean>;
    };

    /**
     * Decodes job's animation into at most job.frames frames of side x side pixels (side: the picture's
     * larger side, at least 64, at most job.max), each cut to the skin circle. ok false: why is 'static'
     * (one frame, or not an animated picture), 'unsupported', 'large' or the error.
     * @param {LmGifJob} job @returns {Promise<LmGifResult>}
     */
    async function lmGifDecode(job: LmGifJob): Promise<LmGifResult> {
        var MAX_SIDE = 2048, MAX_SOURCE_FRAMES = 2000, MAX_BYTES = 16 * 1048576, FETCH_MS = 20000;
        /** @param {string} why @returns {LmGifResult} */
        function fail(why: string): LmGifResult {
            return { ok: false, why: why, size: 0, frames: [], ms: [] };
        }
        /** @param {number} w @param {number} h @returns {number} */
        function side(w: number, h: number): number {
            return Math.max(1, Math.min(job.max, Math.max(64, Math.ceil(Math.max(w, h)))));
        }
        /* the picture's kind from its first bytes: '' for anything that is not an animation */
        /** @param {Uint8Array} b @returns {string} */
        function kind(b: Uint8Array): string {
            if (b.length > 13 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'image/gif';
            if (b.length > 16 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) {
                /* APNG: an acTL chunk before the first IDAT */
                for (var p = 8; p + 8 <= b.length;) {
                    var len = ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0;
                    var t = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
                    if (t === 'acTL') return 'image/png';
                    if (t === 'IDAT') return '';
                    p += 12 + len;
                }
                return '';
            }
            /* WebP: RIFF....WEBPVP8X with the animation flag */
            if (b.length > 30 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
                b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 &&
                b[12] === 0x56 && b[13] === 0x50 && b[14] === 0x38 && b[15] === 0x58 && (b[20] & 0x02) !== 0) return 'image/webp';
            return '';
        }
        /* source frames n kept as at most job.frames: every stride-th is drawn and shows for the
         * delays of the ones it stands for */
        /** @param {number} n @returns {number} */
        function strideOf(n: number): number {
            return Math.max(1, Math.ceil(n / Math.max(2, job.frames)));
        }

        /** @param {LmImageDecoderCtor} Dec @param {Uint8Array} b @param {string} type @returns {Promise<LmGifResult>} */
        async function viaDecoder(Dec: LmImageDecoderCtor, b: Uint8Array, type: string): Promise<LmGifResult> {
            var dec = new Dec({ data: b, type: type });
            try {
                await dec.tracks.ready;
                await dec.completed;
                var track = dec.tracks.selectedTrack;
                var n = Math.min(track ? track.frameCount : 0, MAX_SOURCE_FRAMES);
                if (!(n >= 2)) return fail('static');
                var stride = strideOf(n), out: LmGifResult = { ok: true, why: '', size: 0, frames: [], ms: [] };
                var cv: OffscreenCanvas | null = null, ctx: OffscreenCanvasRenderingContext2D | null = null, S = 0;
                for (var i = 0; i < n; i++) {
                    var vf = (await dec.decode({ frameIndex: i })).image;
                    try {
                        /* microseconds; a delay under 20 ms shows for 100 ms, as browsers play GIFs */
                        var d = vf.duration ? vf.duration / 1000 : 0;
                        if (!(d >= 20)) d = 100;
                        if (i % stride !== 0) {
                            out.ms[out.ms.length - 1] += d;
                            continue;
                        }
                        if (!cv || !ctx) {
                            var w = vf.displayWidth, h = vf.displayHeight;
                            if (!(w > 0 && h > 0 && w <= MAX_SIDE && h <= MAX_SIDE)) return fail('large');
                            S = side(w, h);
                            cv = new OffscreenCanvas(S, S);
                            ctx = cv.getContext('2d', { willReadFrequently: true });
                            if (!ctx) return fail('no 2d context');
                            out.size = S;
                        }
                        ctx.clearRect(0, 0, S, S);
                        ctx.save();
                        ctx.beginPath();
                        ctx.arc(S / 2, S / 2, S / 2, 0, 2 * Math.PI, false);
                        ctx.clip();
                        ctx.imageSmoothingQuality = 'high';
                        ctx.drawImage(vf, 0, 0, S, S);
                        ctx.restore();
                        out.frames.push(ctx.getImageData(0, 0, S, S).data.buffer as ArrayBuffer);
                        out.ms.push(d);
                    } finally {
                        vf.close();
                    }
                }
                return out.frames.length >= 2 ? out : fail('static');
            } finally {
                dec.close();
            }
        }

        /* the own GIF decoder: frames composed with their disposal, scaled to S x S (box filter on
         * premultiplied colour) and cut to the circle (1 px soft edge) */
        /** @param {Uint8Array} b @returns {Promise<LmGifResult>} */
        async function viaGif(b: Uint8Array): Promise<LmGifResult> {
            var len = b.length;
            /** @param {number} p @returns {number} */
            function u16(p: number): number { return p + 1 < len ? b[p] | (b[p + 1] << 8) : 0; }
            /* past the sub-blocks starting at p (sizes, then the terminator 0) */
            /** @param {number} p @returns {number} */
            function skipBlocks(p: number): number {
                while (p < len && b[p] !== 0) p += b[p] + 1;
                return p + 1;
            }
            var W = u16(6), H = u16(8);
            if (!(W > 0 && H > 0 && W <= MAX_SIDE && H <= MAX_SIDE)) return fail('large');
            var flags = b[10], gctLen = (flags & 0x80) ? 3 * (2 << (flags & 7)) : 0;
            var start = 13 + gctLen;
            /* count the images first (sampling needs the total) */
            var n = 0;
            for (var p = start; p < len;) {
                var c = b[p++];
                if (c === 0x21) { p = skipBlocks(p + 1); continue; }
                if (c !== 0x2C) break;
                var pk0 = b[p + 8];
                p += 9 + ((pk0 & 0x80) ? 3 * (2 << (pk0 & 7)) : 0) + 1;
                p = skipBlocks(p);
                n++;
            }
            n = Math.min(n, MAX_SOURCE_FRAMES);
            if (n < 2) return fail('static');
            /* on the main thread a big animation is not decoded (no worker: it would stall the game) */
            if (job.mainThread && W * H * n > 3e7) return fail('large');
            var stride = strideOf(n), S = side(W, H);
            var gct = gctLen ? b.subarray(13, 13 + gctLen) : null;
            var screen = new Uint8ClampedArray(W * H * 4);
            var saved: Uint8ClampedArray | null = null;
            var out: LmGifResult = { ok: true, why: '', size: S, frames: [], ms: [] };
            var delay = 0, disp = 0, trans = -1, img = 0;
            var prevDisp = 0, px0 = 0, py0 = 0, pw0 = 0, ph0 = 0;
            /* the LZW tables, reused for every frame */
            var prefix = new Int16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097);
            /** @param {number} minCode @param {Uint8Array} data @param {number} npix @returns {Uint8Array} */
            function lzw(minCode: number, data: Uint8Array, npix: number): Uint8Array {
                var outIdx = new Uint8Array(npix);
                if (minCode < 2 || minCode > 11) return outIdx;
                var clear = 1 << minCode, eoi = clear + 1, size = minCode + 1, mask = (1 << size) - 1, next = clear + 2;
                var old = -1, first = 0, bits = 0, datum = 0, op = 0, top = 0;
                for (var i = 0; i < clear; i++) { prefix[i] = -1; suffix[i] = i; }
                for (var q = 0; q < data.length && op < npix; q++) {
                    datum |= data[q] << bits;
                    bits += 8;
                    while (bits >= size && op < npix) {
                        var code = datum & mask;
                        datum >>= size;
                        bits -= size;
                        if (code === clear) { size = minCode + 1; mask = (1 << size) - 1; next = clear + 2; old = -1; continue; }
                        if (code === eoi) return outIdx;
                        if (old === -1) {
                            if (code >= clear) return outIdx;
                            outIdx[op++] = suffix[code];
                            old = code; first = code;
                            continue;
                        }
                        var inCode = code;
                        if (code > next) return outIdx;
                        if (code === next) { stack[top++] = first; code = old; }
                        while (code > eoi && top < 4096) { stack[top++] = suffix[code]; code = prefix[code]; }
                        first = suffix[code];
                        stack[top++] = first;
                        if (next < 4096) {
                            prefix[next] = old; suffix[next] = first; next++;
                            if ((next & mask) === 0 && next < 4096) { size++; mask = (1 << size) - 1; }
                        }
                        old = inCode;
                        while (top > 0 && op < npix) outIdx[op++] = stack[--top];
                        top = 0;
                    }
                }
                return outIdx;
            }
            /** @returns {ArrayBuffer} */
            function scaled(): ArrayBuffer {
                var o = new Uint8ClampedArray(S * S * 4), R = S / 2;
                for (var oy = 0; oy < S; oy++) {
                    var sy0 = Math.floor(oy * H / S), sy1 = Math.max(sy0 + 1, Math.floor((oy + 1) * H / S));
                    var dy = oy + 0.5 - R;
                    for (var ox = 0; ox < S; ox++) {
                        var dx = ox + 0.5 - R, edge = R - Math.sqrt(dx * dx + dy * dy) + 0.5;
                        if (edge <= 0) continue;
                        var sx0 = Math.floor(ox * W / S), sx1 = Math.max(sx0 + 1, Math.floor((ox + 1) * W / S));
                        var r = 0, g = 0, bl = 0, a = 0, cnt = 0;
                        for (var sy = sy0; sy < sy1 && sy < H; sy++) {
                            for (var sx = sx0, k = (sy * W + sx0) * 4; sx < sx1 && sx < W; sx++, k += 4) {
                                var al = screen[k + 3];
                                r += screen[k] * al; g += screen[k + 1] * al; bl += screen[k + 2] * al; a += al; cnt++;
                            }
                        }
                        if (!(a > 0 && cnt > 0)) continue;
                        var t = (oy * S + ox) * 4;
                        o[t] = r / a; o[t + 1] = g / a; o[t + 2] = bl / a;
                        o[t + 3] = (a / cnt) * (edge < 1 ? edge : 1);
                    }
                }
                return o.buffer as ArrayBuffer;
            }
            for (var pos = start; pos < len && img < n;) {
                var c2 = b[pos++];
                if (c2 === 0x3B) break;
                if (c2 === 0x21) {
                    var label = b[pos++];
                    if (label === 0xF9 && pos + 4 < len && b[pos] >= 4) {
                        var pk = b[pos + 1];
                        delay = u16(pos + 2) * 10;
                        trans = (pk & 1) ? b[pos + 4] : -1;
                        disp = (pk >> 2) & 7;
                    }
                    pos = skipBlocks(pos);
                    continue;
                }
                if (c2 !== 0x2C) break;
                var ix = u16(pos), iy = u16(pos + 2), iw = u16(pos + 4), ih = u16(pos + 6), pk2 = b[pos + 8];
                pos += 9;
                var table = gct;
                if (pk2 & 0x80) {
                    var lctLen = 3 * (2 << (pk2 & 7));
                    table = b.subarray(pos, pos + lctLen);
                    pos += lctLen;
                }
                var minCode = b[pos++];
                var total = 0;
                for (var q = pos; q < len && b[q] !== 0; q += b[q] + 1) total += b[q];
                var data = new Uint8Array(total), filled = 0;
                for (; pos < len && b[pos] !== 0; pos += b[pos] + 1) {
                    var part = b.subarray(pos + 1, Math.min(len, pos + 1 + b[pos]));
                    data.set(part, filled);
                    filled += part.length;
                }
                pos++;
                if (!(iw > 0 && ih > 0 && iw <= MAX_SIDE && ih <= MAX_SIDE)) break;
                /* the previous frame's disposal: 2 back to transparent, 3 back to before it */
                if (prevDisp === 2) {
                    var cx1 = Math.min(px0 + pw0, W);
                    for (var cy = py0; cy < py0 + ph0 && cy < H && px0 < cx1; cy++) screen.fill(0, (cy * W + px0) * 4, (cy * W + cx1) * 4);
                } else if (prevDisp === 3 && saved) {
                    screen.set(saved);
                }
                saved = disp === 3 ? screen.slice() : null;
                var idx = lzw(minCode, data, iw * ih);
                var interlaced = (pk2 & 0x40) !== 0;
                /* interlaced rows come in passes: every 8th from 0, every 8th from 4, every 4th from 2, every 2nd from 1 */
                var p1 = Math.ceil(ih / 8), p2 = p1 + Math.max(0, Math.ceil((ih - 4) / 8)), p3 = p2 + Math.max(0, Math.ceil((ih - 2) / 4));
                for (var y = 0; y < ih; y++) {
                    var row = !interlaced ? y : y < p1 ? y * 8 : y < p2 ? (y - p1) * 8 + 4 : y < p3 ? (y - p2) * 4 + 2 : (y - p3) * 2 + 1;
                    var ty = iy + row;
                    if (ty >= H) continue;
                    for (var x = 0; x < iw; x++) {
                        var ci = idx[y * iw + x];
                        if (ci === trans || !table || ci * 3 + 2 >= table.length) continue;
                        var tx = ix + x;
                        if (tx >= W) continue;
                        var to = (ty * W + tx) * 4;
                        screen[to] = table[ci * 3]; screen[to + 1] = table[ci * 3 + 1]; screen[to + 2] = table[ci * 3 + 2]; screen[to + 3] = 255;
                    }
                }
                var d2 = delay >= 20 ? delay : 100;
                if (img % stride === 0) {
                    out.frames.push(scaled());
                    out.ms.push(d2);
                } else {
                    out.ms[out.ms.length - 1] += d2;
                }
                prevDisp = disp; px0 = ix; py0 = iy; pw0 = iw; ph0 = ih;
                delay = 0; disp = 0; trans = -1;
                img++;
                if (job.mainThread && (img & 3) === 0) await new Promise(function (r) { setTimeout(r, 0); });
            }
            return out.frames.length >= 2 ? out : fail('static');
        }

        try {
            var buf: ArrayBuffer;
            if (job.blob) {
                buf = await job.blob.arrayBuffer();
            } else {
                /* a download that stalls (before or after its headers) ends at FETCH_MS as an error that may
                 * pass (tried again later): it held one of the MAX_JOBS decode slots for good, and two of them
                 * stopped every later animated skin of the session */
                const ctl = typeof AbortController === 'function' ? new AbortController() : null;
                const tm = ctl ? setTimeout(function () { ctl.abort(); }, FETCH_MS) : 0;
                try {
                    var res = await fetch(job.url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctl ? ctl.signal : null });
                    if (!res.ok) return fail('HTTP ' + res.status);
                    buf = await res.arrayBuffer();
                } catch (e) {
                    if (ctl && ctl.signal.aborted) return fail('error');
                    throw e;
                } finally {
                    if (tm) clearTimeout(tm);
                }
            }
            if (buf.byteLength > MAX_BYTES) return fail('large');
            var bytes = new Uint8Array(buf);
            var type = kind(bytes);
            if (!type) return fail('static');
            /* a compatibility boundary: ImageDecoder is not in the DOM types */
            var Dec = (globalThis as unknown as { ImageDecoder?: LmImageDecoderCtor }).ImageDecoder;
            if (typeof Dec === 'function' && typeof OffscreenCanvas === 'function') {
                var can = false;
                try { can = await Dec.isTypeSupported(type); } catch (e) { can = false; }
                if (can) {
                    try { return await viaDecoder(Dec, bytes, type); } catch (e) {
                        /* a GIF the browser could not decode: the own decoder may */
                        if (type !== 'image/gif') throw e;
                    }
                }
            }
            if (type === 'image/gif') return await viaGif(bytes);
            return fail('unsupported');
        } catch (e) {
            return fail(String(e && (e as Error).message || e));
        }
    }

    /* ---- the main thread side ---- */

    var MAX_FRAMES = 64, BYTE_BUDGET = 96 * 1048576, IDLE_FREE = 30000, RETRY_FAILED = 120000, SWEEP = 2000;
    var MAX_JOBS = 2, WORKER_IDLE = 30000, CONVERT_SLICE = 4, ON_SCREEN = 1000;
    /* JOB_MS: a decode (download included) that has not answered by then ends as an error tried again later
     * (#146 LM-ANIM-01); NEG_IDLE: a not animated or failed entry not drawn for that long is forgotten
     * (#146 LM-ANIM-04) */
    var JOB_MS = 60000, NEG_IDLE = 300000;
    /* state: 0 decoding, 1 ready, 2 not animated or failed (until retryAt) */
    /* #146 RA-12-02: an animation or negative entry belongs to a published source revision, not
     * only its URL. Weak identities do not pin the downloaded Blob or original picture after decode.
     * The same Blob behind another wrapper is still the same revision. */
    type LmGifCachedEntry = LmGifEntry & { sourceId: number };
    var entries = new Map<string, LmGifCachedEntry>();
    var sourceIds = new WeakMap<object, number>(), sourceSerial = 0;
    /** @type {LmGifEntry[]} */
    var queue: LmGifEntry[] = [];
    var running = 0, serial = 0, jobId = 0, bytesHeld = 0;
    /* the canvas bytes each conversion reserved before its first canvas (#253 RES-06): set in settle,
     * deleted exactly once when it is published, dropped or fails */
    var converting = new Map<LmGifEntry, number>();
    var sweepTimer: number | null = null, worker: Worker | null = null, workerUrl = '', workerBroken = false, workerIdleAt = 0;
    /** @type {Map<number, (r: LmGifResult) => void>} */
    var waiting = new Map<number, (r: LmGifResult) => void>();
    var stats = { started: 0, ready: 0, stat: 0, failed: 0, freed: 0, worker: 0, main: 0 };
    /** @type {LmGifPick} */
    var pick: LmGifPick = { key: '', node: null };

    /* the clock: lmClockMs (engine/core/app/app-helpers.js, the monotonic clock of the skin queues; the
     * renderer that loads this file runs on it) */
    /* #225: the time of a cell's frame lookup (frame): one clock read per rendered frame
     * (drawRender._jellyFrameId, counted at each renderFrame start), shared by every cell of it; a
     * lookup outside a frame (no drawRender) reads the clock. Every skinned cell asked the clock in
     * every frame: with Dying Light's .webp skins on 1000 cells, 234 ms of a 6 s profile */
    var clockF = -1, clockT = 0;
    /** @param {DrawRender | null} dr @returns {number} */
    function frameNow(dr: DrawRender | null): number {
        var f = dr ? dr._jellyFrameId : undefined;
        if (typeof f === 'number' && f > 0 && f === clockF) return clockT;
        clockT = lmClockMs();
        clockF = typeof f === 'number' && f > 0 ? f : -1;
        return clockT;
    }
    /* the skin canvas size of the cell frames (512 / graphics), as _lmSkinDepth */
    /** @returns {number} */
    function depth(): number {
        var app = window.application;
        try { return app && typeof app._lmSkinDepth === 'function' ? app._lmSkinDepth() : 512; } catch (e) { return 512; }
    }

    /** @returns {Worker | null} */
    function getWorker(): Worker | null {
        if (worker || workerBroken) return worker;
        try {
            if (!workerUrl) {
                var src = 'var lmGifDecode = ' + lmGifDecode.toString() + ';\n' +
                    'self.onmessage = function (e) {\n' +
                    '  var m = e.data;\n' +
                    '  lmGifDecode(m).then(function (r) {\n' +
                    '    self.postMessage({ id: m.id, r: r }, r.frames);\n' +
                    '  }, function (err) {\n' +
                    '    self.postMessage({ id: m.id, r: { ok: false, why: String(err), size: 0, frames: [], ms: [] } });\n' +
                    '  });\n' +
                    '};\n';
                workerUrl = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
            }
            var w = new Worker(workerUrl);
            w.onmessage = function (e: MessageEvent<{ id: number; r: LmGifResult }>) {
                var m = e.data, done = m ? waiting.get(m.id) : undefined;
                if (!done) return;
                waiting.delete(m.id);
                done(m.r);
            };
            w.onerror = function () {
                /* the worker cannot run here: its jobs and every later one decode on the main thread */
                workerBroken = true;
                try { w.terminate(); } catch (e) { }
                if (worker === w) worker = null;
                var left = Array.from(waiting.values());
                waiting.clear();
                for (var i = 0; i < left.length; i++) left[i]({ ok: false, why: 'worker', size: 0, frames: [], ms: [] });
            };
            worker = w;
        } catch (e) {
            workerBroken = true;
            worker = null;
        }
        return worker;
    }

    /** @param {LmGifEntry} e */
    function run(e: LmGifEntry) {
        running++;
        var job: LmGifJob = { id: ++jobId, url: e.url, blob: e.blob, max: e.depth, frames: MAX_FRAMES, mainThread: false };
        e.blob = null;
        /* #146 LM-ANIM-01: the job ends exactly once, by its answer or at JOB_MS; a decode that never answered
         * held its slot for good and two of them stopped every later animated skin. A late answer is
         * dropped. #146 LM-ANIM-03: the slot is held until the frames are canvases, so at most MAX_JOBS
         * decoded results wait for their conversion. */
        var over = false, sentTo: Worker | null = null;
        var deadline = setTimeout(function () {
            if (over) return;
            /* a worker that does not answer is replaced; its other jobs end as errors tried again later */
            if (sentTo && worker === sentTo) {
                var stuck = sentTo;
                worker = null;
                try { stuck.terminate(); } catch (err) { }
                waiting.delete(job.id);
                var left = Array.from(waiting.values());
                waiting.clear();
                for (var i = 0; i < left.length; i++) left[i]({ ok: false, why: 'error', size: 0, frames: [], ms: [] });
            }
            end({ ok: false, why: 'error', size: 0, frames: [], ms: [] });
        }, JOB_MS);
        /** @param {LmGifResult} r */
        var end = function (r: LmGifResult) {
            if (over) return;
            over = true;
            clearTimeout(deadline);
            waiting.delete(job.id);
            settle(e, r, function () {
                running--;
                pump();
            });
        };
        /** @param {LmGifResult} r */
        var finish = function (r: LmGifResult) {
            if (over) return;
            /* the worker failed to start: once more on the main thread */
            if (!r.ok && r.why === 'worker' && !job.mainThread) {
                job.mainThread = true;
                sentTo = null;
                stats.main++;
                lmGifDecode(job).then(finish, function () { finish({ ok: false, why: 'error', size: 0, frames: [], ms: [] }); });
                return;
            }
            end(r);
        };
        var w = getWorker();
        if (w) {
            stats.worker++;
            waiting.set(job.id, finish);
            try {
                w.postMessage(job);
                sentTo = w;
                return;
            } catch (err) {
                waiting.delete(job.id);
            }
        }
        job.mainThread = true;
        stats.main++;
        lmGifDecode(job).then(finish, function () { finish({ ok: false, why: 'error', size: 0, frames: [], ms: [] }); });
    }
    function pump() {
        while (running < MAX_JOBS && queue.length) {
            var e = queue.shift();
            if (e && entries.get(e.url) === e) run(e);
        }
    }

    /** @param {LmGifEntry} e @param {LmGifResult} r @param {() => void} done once, when the result is used or dropped */
    function settle(e: LmGifEntry, r: LmGifResult, done: () => void) {
        if (entries.get(e.url) !== e) { done(); return; }
        if (!r.ok || r.frames.length < 2 || !(r.size > 0)) {
            /* not animated, or not decodable (no CORS, an unsupported format): the static picture (until
             * not drawn for NEG_IDLE); a large one or an error that may pass is tried again later */
            e.state = 2;
            e.retryAt = r.why === 'large' || /^HTTP 5|^error$/.test(r.why) ? lmClockMs() + RETRY_FAILED : Infinity;
            if (r.why === 'static') stats.stat++; else stats.failed++;
            done();
            return;
        }
        /* #253 RES-06: the budget decides before the first canvas is made, as trim would after the
         * last one. A result trim would park stays the static picture now, with no canvas made; an
         * admitted one reserves its bytes until it is published or ends */
        var S = r.size, t = lmClockMs();
        if (!admits(e, S * S * 4 * r.frames.length, t)) { park(e, t); done(); return; }
        converting.set(e, S * S * 4 * r.frames.length);
        var finish = function () { converting.delete(e); done(); };
        /* the pixels go into canvases a few at a time (CONVERT_SLICE ms per slice) */
        var made: LmAppSkinCanvas[] = [], i = 0;
        function slice() {
            if (entries.get(e.url) !== e) { finish(); return; }
            var t0 = lmClockMs();
            try {
                while (i < r.frames.length && lmClockMs() - t0 < CONVERT_SLICE) {
                    var cv = /** @type {LmAppSkinCanvas} */ (document.createElement('canvas') as LmAppSkinCanvas);
                    cv.width = S;
                    cv.height = S;
                    /* a GPU canvas, as the cell canvases (_lmSkinCircle): the skin upload copies it into its
                     * layer on the GPU (a CPU canvas as source waits for the GPU, 20-70 ms per upload) */
                    var ctx = cv.getContext('2d');
                    if (!ctx) throw new Error('no 2d context');
                    ctx.putImageData(new ImageData(new Uint8ClampedArray(r.frames[i]), S, S), 0, 0);
                    var app = window.application;
                    if (app && typeof app._lmMarkGameSkin === 'function') app._lmMarkGameSkin(cv);
                    made.push(cv);
                    i++;
                }
            } catch (err) {
                e.state = 2;
                e.retryAt = lmClockMs() + RETRY_FAILED;
                stats.failed++;
                finish();
                return;
            }
            if (i < r.frames.length) {
                setTimeout(slice, 16);
                return;
            }
            converting.delete(e);
            var ends: number[] = [], sum = 0;
            for (var k = 0; k < r.ms.length; k++) {
                sum += r.ms[k] > 0 ? r.ms[k] : 100;
                ends.push(sum);
            }
            e.frames = made;
            e.ends = ends;
            e.dur = sum;
            e.keys = made.map(function (_c, k) { return e.url + '#gif' + e.serial + ':' + k; });
            e.bytes = S * S * 4 * made.length;
            e.state = 1;
            bytesHeld += e.bytes;
            stats.ready++;
            trim(e);
            done();
        }
        slice();
    }

    /** @param {LmGifEntry} e */
    function free(e: LmGifEntry) {
        if (entries.get(e.url) === e) entries.delete(e.url);
        if (e.state === 1) bytesHeld -= e.bytes;
        /* a queued one leaves the queue with its downloaded picture (#146 LM-ANIM-02): it waited there,
         * blob and all, until a decode slot came, which a stall never gave */
        if (e.state === 0) {
            var qi = queue.indexOf(e);
            if (qi >= 0) queue.splice(qi, 1);
        }
        e.blob = null;
        e.state = 2;
        e.frames = [];
        e.keys = [];
        stats.freed++;
    }
    /* past the byte budget: the least recently drawn animations go first (never keep). One drawn within
     * ON_SCREEN ms is playing: then keep waits as its static picture instead (parked, tried again after
     * RETRY_FAILED). Freeing a playing one made it decode again at its next draw, and that one then freed
     * this one: two big animations on the screen decoded each other out without end. */
    /** @param {LmGifEntry} keep */
    function trim(keep: LmGifEntry) {
        var t = lmClockMs();
        while (bytesHeld > BYTE_BUDGET) {
            var old: LmGifEntry | null = null;
            for (var e of entries.values()) {
                if (e !== keep && e.state === 1 && (!old || e.lastDraw < old.lastDraw)) old = e;
            }
            if (!old || t - old.lastDraw < ON_SCREEN) {
                if (keep.state === 1) park(keep, t);
                return;
            }
            free(old);
        }
    }
    /* keep stays its static picture (tried again after RETRY_FAILED): trim, and settle before any
     * canvas is made (#253 RES-06) */
    function park(keep: LmGifEntry, t: number) {
        if (keep.state === 1) bytesHeld -= keep.bytes;
        keep.state = 2;
        keep.frames = [];
        keep.keys = [];
        keep.retryAt = t + RETRY_FAILED;
        stats.freed++;
    }
    /* #253 RES-06: whether a result of bytes fits once trim has freed what it may: every other ready or
     * converting animation not drawn within ON_SCREEN ms (the ones trim frees, least recently drawn first,
     * stopping at the first one still playing). Converting ones count with their reserved bytes */
    function admits(e: LmGifEntry, bytes: number, t: number) {
        var need = bytesHeld + bytes, room = 0;
        converting.forEach(function (b, c) {
            if (c === e) return;
            need += b;
            if (t - c.lastDraw >= ON_SCREEN) room += b;
        });
        entries.forEach(function (o) {
            if (o !== e && o.state === 1 && t - o.lastDraw >= ON_SCREEN) room += o.bytes;
        });
        return need - room <= BYTE_BUDGET;
    }
    function sweep() {
        var t = lmClockMs(), d = depth();
        entries.forEach(function (e) {
            if (e.state === 2) {
                /* a not animated picture too, once not drawn for NEG_IDLE: one entry per picture ever drawn
                 * stayed for the page's life and kept this timer running (#146 LM-ANIM-04) */
                if (t >= e.retryAt || t - e.lastDraw > NEG_IDLE) entries.delete(e.url);
                return;
            }
            /* not drawn for a while, or made at another graphics size: made again when drawn */
            if (t - e.lastDraw > IDLE_FREE || (e.state === 1 && e.depth !== d)) free(e);
        });
        if (worker && running === 0 && waiting.size === 0) {
            if (!workerIdleAt) workerIdleAt = t;
            else if (t - workerIdleAt > WORKER_IDLE) {
                try { worker.terminate(); } catch (e) { }
                worker = null;
                workerIdleAt = 0;
            }
        } else {
            workerIdleAt = 0;
        }
        if (!entries.size && !worker && sweepTimer !== null) {
            clearInterval(sweepTimer);
            sweepTimer = null;
        }
    }

    /**
     * The frame of animated skin url a cell draws now: its cache / GPU key and canvas (one reused
     * object), or null while it is not ready (or cannot be animated): the caller then draws the static
     * picture. src: the loaded picture (customSkinsCache[url]); dr: drawRender, whose skin layers decide
     * which frame is up on the GPU.
     * @param {string} url @param {LmSkinPic | null | undefined} src @param {DrawRender | null} dr
     * @returns {LmGifPick | null}
     */
    function frame(url: string, src: LmSkinPic | null | undefined, dr: DrawRender | null): LmGifPick | null {
        var t = frameNow(dr);
        var e = entries.get(url), sourceId = 0;
        if (src && !src._failed) {
            var source = (src as LmSkinImage)._lmBlob || src;
            sourceId = sourceIds.get(source) || 0;
            if (!sourceId) {
                sourceId = ++sourceSerial;
                sourceIds.set(source, sourceId);
            }
            if (e && e.sourceId !== sourceId) {
                /* free removes a queued entry and its Blob; an active job retains its slot until
                 * settle observes the replaced entry. Ready frames and negative decisions are obsolete. */
                free(e);
                e = undefined;
            }
        }
        if (!e) {
            /* only once the static picture loaded: it passed loadSkin's checks (no blank, no failure) */
            if (!src || src._failed) return null;
            e = {
                url: url, serial: ++serial, sourceId: sourceId, state: 0, blob: (src as LmSkinImage)._lmBlob || null, depth: depth(),
                frames: [], keys: [], ends: [], dur: 0, bytes: 0, lastDraw: t, retryAt: 0,
                shown: -1, cur: 0, curFrom: 0, curTo: 0
            };
            entries.set(url, e);
            stats.started++;
            queue.push(e);
            pump();
            if (sweepTimer === null) sweepTimer = window.setInterval(sweep, SWEEP);
            return null;
        }
        e.lastDraw = t;
        if (e.state !== 1) return null;
        var n = e.frames.length, ends = e.ends, at = t % e.dur, k = e.cur;
        if (!(at >= e.curFrom && at < e.curTo)) {
            var lo = 0, hi = n - 1;
            while (lo < hi) {
                var mid = (lo + hi) >> 1;
                if (ends[mid] > at) hi = mid; else lo = mid + 1;
            }
            k = e.cur = lo;
            e.curFrom = lo ? ends[lo - 1] : 0;
            e.curTo = ends[lo];
        }
        var map = dr && dr.glSkinArray ? dr.glSkinMap : null;
        if (dr && map) {
            var key = e.keys[k], layer = map[key];
            if (layer === undefined) layer = dr._lmSkinLayerOf(key, e.frames[k], false);
            if (!(layer >= 0)) {
                /* -1 for good (cannot be uploaded): the static picture; still uploading: the last
                 * frame that is up, else the static picture */
                if (map[key] === -1) return null;
                if (e.shown >= 0 && e.shown < n && map[e.keys[e.shown]] >= 0) k = e.shown;
                else return null;
            }
            var nk = k + 1 < n ? k + 1 : 0;
            if (map[e.keys[nk]] === undefined) dr._lmSkinLayerOf(e.keys[nk], e.frames[nk], false);
        }
        e.shown = k;
        pick.key = e.keys[k];
        pick.node = e.frames[k];
        return pick;
    }

    var api: LmGifSkins = {
        frame: frame,
        /* for Copy debug info and tests: counts, animations held and their bytes */
        stats: function () {
            return { started: stats.started, ready: stats.ready, notAnimated: stats.stat, failed: stats.failed, freed: stats.freed,
                worker: stats.worker, mainThread: stats.main, held: entries.size, bytes: bytesHeld, queued: queue.length, running: running };
        },
        decode: lmGifDecode
    };
    LM.skins.gifSkins = api;
})();
