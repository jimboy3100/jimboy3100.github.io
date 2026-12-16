// @ts-check
/* app-helpers.js — Skin layer, text atlas, jelly index, and mass label budget helpers.
 * Extracted from LMexpress/engine/ogario.v4.js (L26106-L26533).
 */
    /*
     * The colour bytes the browser gives WebGL for a pixel of a canvas (stored premultiplied)
     * when it reads the canvas on the CPU: entry a * 256 + p is the colour of premultiplied
     * value p at alpha a. Chrome divides in 32-bit floats and rounds half to even (checked for
     * every value by developers/tests/glbatch.js). The skin upload on the GPU (_lmSkinGpuPut)
     * looks its colours up here, so a skin layer gets the same texels as the CPU upload it
     * replaces; the browser's own GPU conversion differs by 1 in about 1% of these values.
     */
    function lmSkinUnpremulLut() {
        var lut = new Uint8Array(65536), f = Math.fround, k = f(1 / 255);
        for (var a = 1; a < 256; a++) {
            var s = f(1 / f(a * k));
            for (var p = 0; p < 256; p++) {
                var v = f(Math.min(1, f(f(p * k) * s)) * 255), lo = Math.floor(v), d = v - lo;
                lut[a * 256 + p] = d > 0.5 || (d === 0.5 && (lo & 1)) ? lo + 1 : lo;
            }
        }
        return lut;
    }
    /*
     * Skin cache bookkeeping, kept as plain functions so developers/tests/skincache.js can
     * check them without a browser.
     *
     * GPU layers: the WebGL skin TEXTURE_2D_ARRAY has a fixed number of layers. They are
     * handed out in order (0, 1, 2 ...) as before. Once all are taken, the layer drawn least
     * recently is reused, but never one drawn in this or the previous frame (two frames, so
     * the two frames of an animated skin and skins drawn in every frame never push each other
     * out). Only that layer's own keys are forgotten: the skin keeps its canvas in
     * customSkinsCache and is uploaded again when it is next drawn. Before, the whole
     * 128 MB array was deleted and rebuilt (every skin uploaded again, the frame drawn by
     * Canvas2D during a 5 s cooldown), a repeating stall with more than 128 skins in a session.
     */
    /**
     * @param {number} max
     * @returns {LmSkinLayers}
     */
    function lmSkinLayersNew(max: number): LmSkinLayers {
        var /** @type {number[]} */ used: number[] = [], /** @type {(LmSkinLayerOwner | null)[]} */ owner: (LmSkinLayerOwner | null)[] = [];
        for (var i = 0; i < max; i++) {
            used.push(-1);
            owner.push(null);
        }
        return { max: max, next: 0, used: used, owner: owner };
    }
    /* the layer the next upload may write (nothing changes until lmSkinLayerTake), or -1 */
    /**
     * @param {LmSkinLayers} st
     * @param {number} frame
     */
    function lmSkinLayerPick(st: LmSkinLayers, frame: number) {
        if (st.next < st.max) return st.next;
        var best = -1, bestUse = frame - 1;
        for (var i = 0; i < st.max; i++) {
            if (st.used[i] < bestUse) {
                bestUse = st.used[i];
                best = i;
            }
        }
        return best;
    }
    /* after a successful upload: returns the previous owner, whose keys must be forgotten */
    /**
     * @param {LmSkinLayers} st
     * @param {number} layer
     * @param {LmSkinLayerOwner} owner
     * @param {number} frame
     */
    function lmSkinLayerTake(st: LmSkinLayers, layer: number, owner: LmSkinLayerOwner, frame: number) {
        var old = st.owner[layer];
        st.owner[layer] = owner;
        st.used[layer] = frame;
        if (layer >= st.next) st.next = layer + 1;
        return old;
    }
    /**
     * @param {LmSkinLayers | null | undefined} st
     * @param {number} layer
     * @param {number} frame
     */
    function lmSkinLayerTouch(st: LmSkinLayers | null | undefined, layer: number, frame: number) {
        if (st && layer >= 0 && layer < st.max && st.used[layer] < frame) st.used[layer] = frame;
    }
    /* the layers of a second texture array (_lmSkinBankAdd) after the first one's: free, handed
     * out in order */
    /**
     * @param {LmSkinLayers} st
     * @param {number} extra
     */
    function lmSkinLayersGrow(st: LmSkinLayers, extra: number) {
        for (var i = 0; i < extra; i++) {
            st.used.push(-1);
            st.owner.push(null);
        }
        st.max += extra;
        return st;
    }
    /*
     * The size of the skin texture arrays (_lmGlSkinArrayMake, render-pixi-skin-gpu.js): the layer
     * size in px and the layer count of the first array. The memory comes from the device, as the
     * label and decoded skin budgets do (navigator.deviceMemory in GB; a browser that does not tell
     * it: a desktop counts as 8, a phone as 4). Each class has a number of base-level texels: 512 x
     * 512 x 128 from 8 GB, x 64 from 4 GB, x 32 from 2 GB, x 16 below. The layer is the skin canvas
     * of the Graphics quality (depth, _lmSkinDepth: 512 / graphics; a larger layer only holds the
     * same pixels scaled up), at least 128 px, below 8 GB only (from 8 GB, and on a desktop that
     * does not tell, the layer stays 512 px at every quality, as before, so the desktop's skins and
     * video cells behave as before); a class that gives fewer than 64 layers at that size
     * takes half the size instead (more skins at once rather than sharper ones). A smaller layer
     * takes more layers for the same bytes, at most 128: the second array (_lmSkinBankAdd) exists
     * only after a first one of 128 layers, and the shaders take layer 128 on from it. The GPU's
     * limits (MAX_TEXTURE_SIZE, MAX_ARRAY_TEXTURE_LAYERS; 0: unknown) cap both. At Graphics high,
     * with the mip levels (4/3 of the base level) per array:
     *   8 GB and more, a desktop that does not tell   512 px x 128 layers  ~171 MB (as before)
     *   4 GB, a phone that does not tell              512 px x  64 layers   ~85 MB
     *   2 GB                                          256 px x 128 layers   ~43 MB
     *   below 2 GB                                    256 px x  64 layers   ~21 MB
     * Below 8 GB, Graphics medium: 256 px x 128 layers (below 2 GB x 64), low and very low: 128 px
     * x 128. From 8 GB: 512 px x 128 at every quality.
     */
    /**
     * @param {number} deviceMemory navigator.deviceMemory (NaN or undefined when the browser does not tell)
     * @param {boolean} mobile a phone or tablet (LM_IS_MOBILE)
     * @param {number} depth the skin canvas size of the Graphics quality (512 / graphics)
     * @param {number} maxTexture the GPU's MAX_TEXTURE_SIZE, 0 when unknown
     * @param {number} maxLayers the GPU's MAX_ARRAY_TEXTURE_LAYERS, 0 when unknown
     */
    function lmSkinArrayBudget(deviceMemory: number, mobile: boolean, depth: number, maxTexture: number, maxLayers: number): { size: number, layers: number } {
        var gb = deviceMemory > 0 && Number.isFinite(deviceMemory) ? deviceMemory : (mobile ? 4 : 8);
        var texels = 512 * 512 * (gb >= 8 ? 128 : gb >= 4 ? 64 : gb >= 2 ? 32 : 16);
        var size = 512;
        /* (a depth that cannot be read: 512, as the skin canvases). The 8 GB class keeps 512 px at
         * every Graphics quality: a smaller layer sends more video cells to the slower Canvas2D
         * video slot (_lmPixiVideoLayer) */
        while (gb < 8 && size > 128 && depth > 0 && size > depth) size >>= 1;
        while (maxTexture > 0 && size > maxTexture && size > 1) size >>= 1;
        var fit = function (s: number) { return Math.min(128, Math.floor(texels / (s * s))); };
        while (size > 128 && fit(size) < 64) size >>= 1;
        var layers = Math.max(1, fit(size));
        if (maxLayers > 0 && layers > maxLayers) layers = Math.max(1, Math.floor(maxLayers));
        return { size: size, layers: layers };
    }
    /*
     * CPU skin cache: which URLs to drop. entries = [url, lastUse, bytes] for the URLs that
     * hold an image or canvas. Least recently used first, never one used within minIdle ms
     * (on screen), until the count and the byte estimate are both under 90% of their limits
     * (so the next few loads do not trim again). Nothing is dropped while both limits hold.
     */
    /**
     * @param {[string, number, number][]} entries [url, lastUse, bytes]
     * @param {number} now
     * @param {number} maxCount
     * @param {number} maxBytes
     * @param {number} minIdle
     * @returns {string[]}
     */
    function lmSkinCachePickEvict(entries: [string, number, number][], now: number, maxCount: number, maxBytes: number, minIdle: number): string[] {
        var count = entries.length, bytes = 0, i;
        for (i = 0; i < count; i++) bytes += entries[i][2];
        if (count <= maxCount && bytes <= maxBytes) return [];
        var keepCount = Math.floor(maxCount * 0.9), keepBytes = maxBytes * 0.9;
        var order: [string, number, number][] = [], safe = Number.isFinite(now) && Number.isFinite(minIdle);
        // Only idle entries can be evicted; retain the legacy ordering for invalid timestamps.
        if (safe) {
            for (i = 0; i < count; i++) {
                if (!Number.isFinite(entries[i][1])) { safe = false; break; }
                if (!(now - entries[i][1] < minIdle)) order.push(entries[i]);
            }
        }
        if (!safe) order = entries.slice();
        order.sort(function (a, b) { return a[1] - b[1]; });
        /** @type {string[]} */
        var out: string[] = [];
        for (i = 0; i < order.length; i++) {
            if (count <= keepCount && bytes <= keepBytes) break;
            if (now - order[i][1] < minIdle) break;
            out.push(order[i][0]);
            count--;
            bytes -= order[i][2];
        }
        return out;
    }
    /* decoded size of the images/canvases of one URL (an object stored under two keys counts once) */
    /** @param {(HTMLImageElement | HTMLCanvasElement | HTMLVideoElement | ImageBitmap | null | undefined)[]} objs */
    function lmSkinBytes(objs: (HTMLImageElement | HTMLCanvasElement | HTMLVideoElement | ImageBitmap | null | undefined)[]) {
        var bytes = 0;
        for (var i = 0; i < objs.length; i++) {
            var o = objs[i];
            /* the first place of an object counts it; a later duplicate is skipped (no scratch array) */
            if (!o || objs.indexOf(o) !== i) continue;
            /* each kind has only some of these sizes: the missing ones are undefined, as the || chain expects */
            var w = /** @type {{ naturalWidth?: number }} */ ((o) as { naturalWidth?: number }).naturalWidth || /** @type {{ videoWidth?: number }} */ ((o) as { videoWidth?: number }).videoWidth || o.width || 0;
            var h = /** @type {{ naturalHeight?: number }} */ ((o) as { naturalHeight?: number }).naturalHeight || /** @type {{ videoHeight?: number }} */ ((o) as { videoHeight?: number }).videoHeight || o.height || 0;
            if (w > 0 && h > 0) bytes += w * h * 4;
        }
        return bytes;
    }
    /* byte budget for decoded skins: from navigator.deviceMemory (GB) when the browser tells
     * it, else 384 MB (iOS Safari caps all canvases together at about that) */
    /** @param {number} deviceMemory navigator.deviceMemory (undefined when the browser does not tell: undefined > 0 is false) */
    function lmSkinByteBudget(deviceMemory: number) {
        var mb = deviceMemory > 0 ? Math.max(256, Math.min(768, deviceMemory * 96)) : 384;
        return mb * 1048576;
    }
    /* skin download queue: tasks waiting to start beyond max are dropped, oldest normal ones
     * first (priority tasks are kept); returns the dropped tasks so they can be cancelled */
    /**
     * @template {{ prio?: unknown }} T
     * @param {T[]} queue
     * @param {number} max
     * @returns {T[]}
     */
    function lmSkinQueueTrim<T extends { prio?: unknown }>(queue: T[], max: number): T[] {
        /** @type {T[]} */
        var dropped: T[] = [];
        for (var i = 0; queue.length > max && i < queue.length;) {
            if (queue[i] && queue[i].prio) {
                i++;
                continue;
            }
            dropped.push(queue.splice(i, 1)[0]);
        }
        return dropped;
    }
    /*
     * Decoded skins waiting for their canvases (cacheSkin, cacheSkin2 ...). Each canvas used to be
     * made inside the image's load callback, so a burst of finished downloads made dozens of
     * 512 px canvases (with a synchronous image decode each) before the next frame. They are made
     * from requestAnimationFrame now, a few per frame. Next job: the oldest one a draw asked for
     * in the last seenMs (on screen), the player's own skins (job.own: asked for by an own or
     * multibox unit cell) before the others, else the oldest one; -1 when there is none.
     */
    /**
     * @template {LmSkinQueued} J
     * @param {J[]} jobs
     * @param {number} now
     * @param {number} seenMs
     * @param {((job: J) => boolean) | LmSkinLane} [accept]
     * @return {number}
     */
    function lmSkinJobPick<J extends LmSkinQueued>(jobs: J[], now: number, seenMs: number, accept?: ((job: J) => boolean) | LmSkinLane): number {
        if (accept && typeof accept === 'object') {
            var lane = accept;
            var wantVideo = !lane.lastVideo;
            var picked = lmSkinJobPick(jobs, now, seenMs, function (j) {
                return wantVideo ? !!(j && j.video) : !!(j && !j.video);
            });
            if (picked < 0) picked = lmSkinJobPick(jobs, now, seenMs);
            if (picked >= 0) lane.lastVideo = !!(jobs[picked] && jobs[picked].video);
            return picked;
        }
        var seen = -1, first = -1;
        for (var i = 0; i < jobs.length; i++) {
            var j = jobs[i];
            if (accept && !accept(j)) continue;
            if (first < 0) first = i;
            if (j && j.seen > 0 && now - j.seen < seenMs) {
                if (j.own) return i;
                if (seen < 0) seen = i;
            }
        }
        return seen >= 0 ? seen : first;
    }
    /* runs jobs until budgetMs of this frame is used: the first always runs, each next one only
     * when it is expected to fit (running average of the last ones, as _lmScheduleSkinUploads).
     * clock() gives ms. Returns the new average.
     * slack (lmSkinSlack): the skin canvases and the GPU skin uploads share one budget per frame
     * (stamp: the requestAnimationFrame time, the same for every callback of a frame; none from a
     * timer). Each used its own 4 ms before, and the first job of each always ran: two queues in
     * one frame added up. A queue that comes second in a frame starts only when its next job is
     * expected to fit into what is left, unless it ran nothing in its previous frame
     * (lane.starved): every queue still moves at least every other frame. */
    /**
     * @template {LmSkinQueued} J
     * @param {J[]} jobs
     * @param {number} budgetMs
     * @param {number} avg
     * @param {() => number} clock
     * @param {number} now
     * @param {number} seenMs
     * @param {(job: J) => void} run
     * @param {LmSkinSlack | null | undefined} slack
     * @param {number | null | undefined} stamp
     * @param {LmSkinLane | null | undefined} lane
     * @param {(jobs: J[], now: number, seenMs: number) => number} [pick]
     */
    function lmSkinJobsRun<J extends LmSkinQueued>(jobs: J[], budgetMs: number, avg: number, clock: () => number, now: number, seenMs: number, run: (job: J) => void, slack: LmSkinSlack | null | undefined, stamp: number | null | undefined, lane: LmSkinLane | null | undefined, pick?: (jobs: J[], now: number, seenMs: number) => number) {
        var t0 = clock(), n = 0, used = 0;
        if (slack) {
            if (stamp == null || slack.stamp !== stamp) {
                slack.stamp = stamp == null ? null : stamp;
                slack.used = 0;
            }
            used = slack.used;
        }
        var first = !used || !lane || lane.starved;
        while (jobs.length) {
            var ts = clock();
            if ((n || !first) && used + ts - t0 + avg > budgetMs) break;
            var index = pick ? pick(jobs, now, seenMs) : lmSkinJobPick(jobs, now, seenMs);
            if (index < 0 || index >= jobs.length) break;
            n++;
            var job = jobs.splice(index, 1)[0];
            try {
                run(job);
            } catch (e) { }
            var d = clock() - ts;
            avg = avg ? avg * 0.8 + d * 0.2 : d;
        }
        if (slack) slack.used = used + clock() - t0;
        if (lane) lane.starved = !n && jobs.length > 0;
        return avg;
    }
    /* a monotonic clock in ms (performance.now; Date.now without it): the skin queues' budget
     * (lmSkinJobsRun) and the text pass hold times */
    function lmClockMs() {
        return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
    }
    /* the skin work done so far in the current frame by both skin queues (lmSkinJobsRun) */
    /** @returns {LmSkinSlack} */
    function lmSkinSlack(): LmSkinSlack {
        /* the object is kept on the function itself (lmSkinSlack.s) */
        return /** @type {LmSkinSlackFn} */ ((lmSkinSlack) as LmSkinSlackFn).s || (/** @type {LmSkinSlackFn} */ ((lmSkinSlack) as LmSkinSlackFn).s = { stamp: null, used: 0 });
    }
    /*
     * WebGL jelly bodies are drawn as one indexed triangle list. Fan of one body: its centre vertex
     * followed by its n perimeter vertices; triangle i is (centre, point i, point i + 1), the last one
     * closing on point 0 - the same triangles, in the same order, as one TRIANGLE_FAN per body with
     * the first point repeated at the end. Writes 3n indices into out at at; returns the next at.
     */
    /**
     * @param {Uint16Array | Uint32Array | number[]} out
     * @param {number} at
     * @param {number} center
     * @param {number} n
     */
    function lmJellyFanIndices(out: Uint16Array | Uint32Array | number[], at: number, center: number, n: number) {
        for (var i = 0; i < n; i++) {
            out[at++] = center;
            out[at++] = center + 1 + i;
            out[at++] = center + (i + 1 === n ? 1 : i + 2);
        }
        return at;
    }
    /* Stroke band of one body: inner and outer vertex of point i at base + 2i and base + 2i + 1; per
     * edge i -> i + 1 the triangles (inner i, outer i, outer i+1) and (inner i, outer i+1, inner i+1),
     * as the six vertices per edge written before. Writes 6n indices; returns the next at. */
    /**
     * @param {Uint16Array | Uint32Array | number[]} out
     * @param {number} at
     * @param {number} base
     * @param {number} n
     */
    function lmJellyBandIndices(out: Uint16Array | Uint32Array | number[], at: number, base: number, n: number) {
        for (var i = 0; i < n; i++) {
            var i0 = base + 2 * i, i1 = base + (i + 1 === n ? 0 : 2 * i + 2);
            out[at++] = i0;
            out[at++] = i0 + 1;
            out[at++] = i1 + 1;
            out[at++] = i0;
            out[at++] = i1 + 1;
            out[at++] = i1;
        }
        return at;
    }
    /*
     * WebGL text atlas: nick and mass textures share pages (the layers of one TEXTURE_2D_ARRAY), so
     * all labels of a frame are drawn with one instanced draw instead of a texture bind and a draw
     * each. Shelf packing: a page is cut into shelves (rows), each as high as the first label put
     * on it; labels of about that height (up to 1/8 more) share it side by side. Widths are rounded
     * up to 8 texels, so a mass texture can usually be drawn again in its place when its digits
     * change. Pages are filled lowest first, so the last ones empty out and can be given back.
     */
    /**
     * @param {number} w
     * @param {number} h
     * @param {number} maxPages
     * @returns {LmAtlasAlloc}
     */
    function lmTextAtlasNew(w: number, h: number, maxPages: number): LmAtlasAlloc {
        /* freed: slots given back so far (a label left without a slot tries again after one) */
        return { w: w, h: h, maxPages: maxPages, pages: [], freed: 0 };
    }
    /* layers to allocate for n pages: powers of two up to 16, then steps of about a quarter, so a
     * big atlas is grown (and copied) only a few times and holds at most a quarter more than it uses */
    /**
     * @param {number} n
     * @param {number} max
     */
    function lmTextAtlasStep(n: number, max: number) {
        var l = 1;
        while (l < n && l < 16) l *= 2;
        while (l < n) l += Math.max(4, Math.pow(2, Math.floor(Math.log(l) / Math.LN2)) / 4);
        return Math.min(l, max);
    }
    /* pages that a given number of banks (texture arrays, one per sampler of the atlas program)
     * hold when the atlas grows by lmTextAtlasStep, one bank per step; at most max */
    /**
     * @param {number} max
     * @param {number} banks
     */
    function lmTextAtlasBankCap(max: number, banks: number) {
        var c = 0;
        for (var b = 0; b < banks && c < max; b++) c = lmTextAtlasStep(c + 1, max);
        return c;
    }
    /* texture unit of bank b: bank 0 on unit 1 (where the single texture array was), the others
     * on 4 and up (units 2 and 3 hold the skin arrays) */
    /** @param {number} b */
    function lmTextAtlasUnit(b: number) {
        return b ? 3 + b : 1;
    }
    /* pages the atlas may have: twice the text + mass byte budgets in w x h RGBA pages, within the
     * GPU's layer limit (it was also held to 16 pages: dense scenes filled them and every label
     * after that was drawn with its own texture and draw call) */
    /**
     * @param {number} budget
     * @param {number} w
     * @param {number} h
     * @param {number} [maxLayers]
     */
    function lmTextAtlasMaxPages(budget: number, w: number, h: number, maxLayers?: number) {
        return Math.max(2, Math.min(maxLayers || 256, Math.ceil(2 * (budget + budget / 2) / (w * h * 4))));
    }
    /* a slot { page, x, y, cw, h, shelf } for a w x h label, or null (too big, or all pages full);
     * may add a page (at.pages.length grows: the caller makes the texture array bigger) */
    /**
     * @param {LmAtlasAlloc} at
     * @param {number} w
     * @param {number} h
     * @returns {LmAtlasSlot | null}
     */
    function lmTextAtlasAlloc(at: LmAtlasAlloc, w: number, h: number): LmAtlasSlot | null {
        if (!(w > 0 && h > 0) || w > at.w || h > at.h) return null;
        var cw = Math.min(at.w, Math.ceil(w / 8) * 8);
        var maxH = h + (h >> 3) + 2;
        for (var p = 0; p <= at.pages.length; p++) {
            if (p === at.pages.length) {
                if (at.pages.length >= at.maxPages) return null;
                at.pages.push({ top: 0, shelves: [] });
            }
            var page = at.pages[p], /** @type {LmAtlasShelf | null} */ best: LmAtlasShelf | null = null, bestF = -1, s, f, sh;
            /* the lowest fitting shelf with room */
            for (s = 0; s < page.shelves.length; s++) {
                sh = page.shelves[s];
                if (sh.h < h || sh.h > (sh.used ? maxH : 2 * h) || (best && sh.h >= best.h)) continue;
                for (f = 0; f < sh.free.length; f += 2) {
                    if (sh.free[f + 1] >= cw) { best = sh; bestF = f; break; }
                }
            }
            if (!best && page.top + h <= at.h) {
                best = { y: page.top, h: h, used: 0, free: [0, at.w] };
                page.shelves.push(best);
                page.top += h;
                bestF = 0;
            }
            if (!best) continue;
            var x = best.free[bestF];
            best.free[bestF] += cw;
            best.free[bestF + 1] -= cw;
            if (!best.free[bestF + 1]) best.free.splice(bestF, 2);
            best.used++;
            return { page: p, x: x, y: best.y, cw: cw, h: best.h, shelf: best };
        }
        return null;
    }
    /* gives the slot's span back (merged with free neighbours); empty shelves at the top of their
     * page are removed, so the page's height can be used for any label again */
    /**
     * @param {LmAtlasAlloc} at
     * @param {LmAtlasSlot | null | undefined} slot (none, or one without a shelf: returns at once)
     */
    function lmTextAtlasFree(at: LmAtlasAlloc, slot: LmAtlasSlot | null | undefined) {
        var sh = slot && slot.shelf;
        /* slot is set from here on: sh is its shelf */
        if (!sh || /** @type {LmAtlasSlot} */ ((slot) as LmAtlasSlot).freed) return;
        /** @type {LmAtlasSlot} */ ((slot) as LmAtlasSlot).freed = true;
        var fr = sh.free, i = 0;
        while (i < fr.length && fr[i] < /** @type {LmAtlasSlot} */ ((slot) as LmAtlasSlot).x) i += 2;
        fr.splice(i, 0, /** @type {LmAtlasSlot} */ ((slot) as LmAtlasSlot).x, /** @type {LmAtlasSlot} */ ((slot) as LmAtlasSlot).cw);
        if (i + 2 < fr.length && fr[i] + fr[i + 1] === fr[i + 2]) { fr[i + 1] += fr[i + 3]; fr.splice(i + 2, 2); }
        if (i >= 2 && fr[i - 2] + fr[i - 1] === fr[i]) { fr[i - 1] += fr[i + 1]; fr.splice(i, 2); }
        sh.used--;
        at.freed = (at.freed || 0) + 1;
        var page = at.pages[/** @type {LmAtlasSlot} */ ((slot) as LmAtlasSlot).page];
        while (page && page.shelves.length && !page.shelves[page.shelves.length - 1].used) {
            page.top = /** @type {LmAtlasShelf} the loop checked shelves.length */ ((page.shelves.pop()) as LmAtlasShelf).y;
        }
    }
    /* pages up to the last one that holds a label */
    /** @param {LmAtlasAlloc} at */
    function lmTextAtlasLayers(at: LmAtlasAlloc) {
        for (var p = at.pages.length - 1; p >= 0; p--) if (at.pages[p].shelves.length) return p + 1;
        return 0;
    }
    /*
     * WebGL text textures (nick/mass quads). The cache was limited to 500 textures whatever their
     * size (up to 2048 x 512 RGBA = 4 MB each). Now also by bytes: from navigator.deviceMemory
     * (GB) when the browser tells it, else 32 MB.
     */
    /** @param {number} deviceMemory navigator.deviceMemory (undefined when the browser does not tell: undefined > 0 is false) */
    function lmTextTexBudget(deviceMemory: number) {
        var mb = deviceMemory > 0 ? Math.max(16, Math.min(64, deviceMemory * 8)) : 32;
        return mb * 1048576;
    }
    /* cache: Map key -> {bytes, frame}, first key = least recently used. The keys to delete
     * (oldest first) until count <= maxCount and bytes <= maxBytes; never one drawn in keepFrame
     * or later (the current and previous frame: deleting those would only make them again in the
     * next frame), and at most limit keys (default all). Does not change the map. */
    /**
     * @template K
     * @param {Map<K, { bytes?: number, frame: number }>} cache
     * @param {number} bytes
     * @param {number} maxCount
     * @param {number} maxBytes
     * @param {number} keepFrame
     * @param {number} [limit]
     * @returns {K[]}
     */
    function lmTextCacheEvict<K>(cache: Map<K, { bytes?: number, frame: number }>, bytes: number, maxCount: number, maxBytes: number, keepFrame: number, limit?: number): K[] {
        var /** @type {K[]} */ out: K[] = [], count = cache.size;
        if (count <= maxCount && bytes <= maxBytes) return out;
        /* undefined >= 0 is false: no limit */
        if (!(/** @type {number} */ ((limit) as number) >= 0)) limit = Infinity;
        var it = cache.entries();
        for (var r = it.next(); !r.done && out.length < /** @type {number} set just above */ ((limit) as number) && (count > maxCount || bytes > maxBytes); r = it.next()) {
            if (r.value[1].frame >= keepFrame) break;
            out.push(r.value[0]);
            count--;
            bytes -= r.value[1].bytes || 0;
        }
        return out;
    }
    /*
     * WebGL mass text: each cell keeps one texture that is redrawn when its mass changes, instead
     * of a new cached texture for every value (a growing cell made a new texture in nearly every
     * frame and pushed the nick textures out of the cache). Redraw now? 0 = no, 1 = yes (this
     * frame's redraw time spentMs is under budgetMs), 2 = yes over the budget, which counts
     * against maxForced per frame. Urgent: a new cell, a new font/colour, or a value past its
     * deadline entry.due (100-150 ms after its last redraw, spread so that cells throttled
     * together do not all fall due in the same frame). Over the budget only urgent ones may
     * redraw; while busy (the last frame had to defer some) the budget too goes to urgent ones
     * only, so the first cells in draw order cannot take it in every frame. The rest show their
     * previous value (a new cell: no mass) a frame or a few longer. Since #141 item 3 the mass
     * text is drawn from a glyph atlas (_lmMassGlyphDraw, always the current value); this budget
     * only serves the texts it does not draw (other characters, a stroked label under a text
     * alpha below 1).
     */
    /**
     * @param {{ txt?: string, style?: string, due: number } | null | undefined} entry
     * @param {string} text
     * @param {string} style
     * @param {number} now
     * @param {number} spentMs
     * @param {number} budgetMs
     * @param {number} forced
     * @param {number} maxForced
     * @param {unknown} busy
     * @returns {0 | 1 | 2}
     */
    function lmMassTexDue(entry: { txt?: string, style?: string, due: number } | null | undefined, text: string, style: string, now: number, spentMs: number, budgetMs: number, forced: number, maxForced: number, busy: unknown): 0 | 1 | 2 {
        if (entry && entry.txt === text && entry.style === style) return 0;
        var urgent = !entry || entry.style !== style || now >= entry.due;
        if (spentMs < budgetMs && (urgent || !busy)) return 1;
        return urgent && forced < maxForced ? 2 : 0;
    }
    /* next deadline of a mass texture redrawn at now: lagMs plus up to half of it (rnd 0..1) */
    /**
     * @param {number} now
     * @param {number} lagMs
     * @param {number} rnd
     */
    function lmMassDue(now: number, lagMs: number, rnd: number) {
        return now + lagMs * (1 + 0.5 * rnd);
    }
    /* Display only: the glyph atlas must not expose every interpolated mass. A zero
     * interval keeps the classic calm player-label cadence (150 ms); explicit
     * intervals remain selectable and virus counters retain their existing policy. */
    function lmMassDisplayInterval(configured: number, isVirus: boolean): number {
        return configured > 0 ? configured : isVirus ? 0 : 150;
    }
    /* lag for that deadline: minLagMs, or while redraws wait (deferred in the last frame, drawn
     * of them per frame) about one round through all waiting cells, so the cells first in draw
     * order do not fall due again before the others had their turn; at most 2 s */
    /**
     * @param {number} deferred
     * @param {number} drawn
     * @param {number} frameMs
     * @param {number} minLagMs
     */
    function lmMassLag(deferred: number, drawn: number, frameMs: number, minLagMs: number) {
        return Math.min(2000, Math.max(minLagMs, deferred / Math.max(1, drawn) * frameMs));
    }
    /*
     * Per-cell mass textures to delete: pool Map cell -> {bytes, frame}. First those not drawn for
     * more than staleFrames, then, while the pool is over maxBytes, the least recently drawn ones
     * not drawn in keepFrame or later; at most limit. Does not change the pool.
     */
    /**
     * @template K
     * @param {Map<K, { bytes?: number, frame: number }>} pool
     * @param {number} bytes
     * @param {number} maxBytes
     * @param {number} frame
     * @param {number} staleFrames
     * @param {number} keepFrame
     * @param {number} limit
     * @returns {K[]}
     */
    function lmMassPoolTrim<K>(pool: Map<K, { bytes?: number, frame: number }>, bytes: number, maxBytes: number, frame: number, staleFrames: number, keepFrame: number, limit: number): K[] {
        var /** @type {K[]} */ out: K[] = [], /** @type {[K, { bytes?: number, frame: number }][]} */ rest: [K, { bytes?: number, frame: number }][] = [];
        /* the scan stops at limit, and a candidate for the byte budget is kept only while the
         * pool is still over it: sizes are not negative, so bytes only go down in the scan and a
         * pool under the budget never needs one (#74 PX-77; same result) */
        for (var pair of pool) {
            if (out.length >= limit) break;
            var e = pair[1];
            if (frame - e.frame > staleFrames) {
                out.push(pair[0]);
                bytes -= e.bytes || 0;
            } else if (bytes > maxBytes && e.frame < keepFrame) {
                rest.push(pair);
            }
        }
        if (bytes > maxBytes && out.length < limit) {
            rest.sort(function (a, b) { return a[1].frame - b[1].frame; });
            for (var i = 0; i < rest.length && bytes > maxBytes && out.length < limit; i++) {
                out.push(rest[i][0]);
                bytes -= rest[i][1].bytes || 0;
            }
        }
        return out;
    }
    /*
     * Skin jobs over the cap (max): the ones to drop, least recently asked for first (seen;
     * equal: the oldest), not one a draw asked for in the last seenMs (on screen). Past hardMax
     * those go too, least recently asked for first, keeping only the ones asked for in the last
     * frameMs (drawn in this frame: draws ask again every frame while a skin is not ready). A
     * dropped skin keeps its image in _skinMemoryCache and is queued again, without a download,
     * when it is asked for again.
     */
    /**
     * @template {LmSkinQueued} J
     * @param {J[]} jobs
     * @param {number} now
     * @param {number} seenMs
     * @param {number} max
     * @param {number} hardMax
     * @param {number} frameMs
     * @returns {J[]}
     */
    function lmSkinJobDrop<J extends LmSkinQueued>(jobs: J[], now: number, seenMs: number, max: number, hardMax: number, frameMs: number): J[] {
        var n = jobs.length - max;
        if (n <= 0) return [];
        var hard = hardMax >= max ? jobs.length - hardMax : 0;
        var /** @type {[J, number][]} */ cand: [J, number][] = [], /** @type {[J, number][]} */ recent: [J, number][] = [];
        for (var i = 0; i < jobs.length; i++) {
            var j = jobs[i];
            var age = j.seen > 0 ? now - j.seen : Infinity;
            if (age >= seenMs) cand.push([j, i]);
            else if (hard > 0 && age >= frameMs) recent.push([j, i]);
        }
        /**
         * @param {[J, number]} a
         * @param {[J, number]} b
         */
        var bySeen = function (a: [J, number], b: [J, number]) { return (a[0].seen || 0) - (b[0].seen || 0) || a[1] - b[1]; };
        cand.sort(bySeen);
        /** @type {J[]} */
        var out: J[] = [];
        for (var k = 0; k < cand.length && out.length < n; k++) out.push(cand[k][0]);
        if (out.length < hard) {
            recent.sort(bySeen);
            for (k = 0; k < recent.length && out.length < hard; k++) out.push(recent[k][0]);
        }
        return out;
    }


    /* ═══════════════════════════════════════════════════════════════════════════
     * §4  APPLICATION OBJECT
     *     UI controller — menu, skins, chat, minimap, party, settings, social.
     * ═══════════════════════════════════════════════════════════════════════════ */
window.lmSkinUnpremulLut = lmSkinUnpremulLut;
window.lmSkinLayersNew = lmSkinLayersNew;
window.lmSkinLayerPick = lmSkinLayerPick;
window.lmSkinLayerTake = lmSkinLayerTake;
window.lmSkinLayerTouch = lmSkinLayerTouch;
window.lmSkinLayersGrow = lmSkinLayersGrow;
window.lmSkinCachePickEvict = lmSkinCachePickEvict;
window.lmSkinBytes = lmSkinBytes;
window.lmSkinByteBudget = lmSkinByteBudget;
window.lmSkinQueueTrim = lmSkinQueueTrim;
window.lmSkinJobPick = lmSkinJobPick;
window.lmSkinJobsRun = lmSkinJobsRun;
window.lmClockMs = lmClockMs;
window.lmSkinSlack = lmSkinSlack;
window.lmJellyFanIndices = lmJellyFanIndices;
window.lmJellyBandIndices = lmJellyBandIndices;
window.lmTextAtlasNew = lmTextAtlasNew;
window.lmTextAtlasStep = lmTextAtlasStep;
window.lmTextAtlasBankCap = lmTextAtlasBankCap;
window.lmTextAtlasUnit = lmTextAtlasUnit;
window.lmTextAtlasMaxPages = lmTextAtlasMaxPages;
window.lmTextAtlasAlloc = lmTextAtlasAlloc;
window.lmTextAtlasFree = lmTextAtlasFree;
window.lmTextAtlasLayers = lmTextAtlasLayers;
window.lmTextTexBudget = lmTextTexBudget;
window.lmTextCacheEvict = lmTextCacheEvict;
window.lmMassTexDue = lmMassTexDue;
window.lmMassDue = lmMassDue;
window.lmMassLag = lmMassLag;
window.lmMassPoolTrim = lmMassPoolTrim;
window.lmSkinJobDrop = lmSkinJobDrop;
window._lmCore_app_helpers = true;
