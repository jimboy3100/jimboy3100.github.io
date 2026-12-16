// @ts-check
/* render-pixi-skin-upload.js — the skin upload queue of the PixiJS skin layers: a skin asked for by a
 * draw is decoded off the main thread (createImageBitmap) or queued as it is, then put into its layer
 * by the frame job (_lmScheduleSkinUploads, _lmUploadSkinJob in render-pixi-skin-gpu.js). Taken out of
 * the skin pipeline unchanged. Loaded just after it; every method here runs at draw time. */
(function () {
    /* drawRender is made by the render files before it (render-pixi-skin-gpu.js and its siblings) */
    var drawRender = window.drawRender as DrawRender;

    window._lmMergeDescriptors(drawRender, {
        /* Off-main-thread skin upload: createImageBitmap decodes and resizes the source image
         * in the background (from the skin's Blob when loadSkin kept it: decoding from an
         * image element still costs ~4 ms on the main thread), then the bitmap is cut to the same circle as cacheSkin into a
         * CPU-backed canvas, and _lmSkinGpuPut puts that into the layer (about 1 ms instead of 20-70 ms).
         * A canvas with no decodable image behind it is put into its layer the same way, from
         * the same frame job. Uploads run from requestAnimationFrame with a small time budget per
         * frame. The cell is drawn body-only (as while its skin loads) until its layer is ready.
         * At most _lmSkinBmpMax decodes run at once and at most _lmSkinQueueBytesMax of decoded
         * bitmaps wait for their layer (before, every new skin on screen started its decode at
         * once: 200 skins held about 200 MB of bitmaps); past either a skin is not queued in this
         * frame and its next draw asks again. Any other picture (an image createImageBitmap cannot
         * decode, or no createImageBitmap) is uploaded as before, texSubImage3D from the picture,
         * but from the same frame job instead of inside the draw (it waits for the GPU: 15-65 ms,
         * once for every such skin of a frame before; measured again with skinqueue.js: 3-10 ms
         * each, the first one into a new skin array 70-330 ms). A picture whose width reads 0
         * but that has a natural size is uploaded the same way (it was uploaded inside the draw).
         * Returns false when the node has no size at all (the synchronous upload is used then). */
        _lmSkinBmpMax: 8,
        _lmSkinQueueBytesMax: 32 * 1048576,
        /* a decode not settled after this many ms is given up for its picture (uploadSkinTexture) */
        _lmSkinDecodeMs: 5000,
        /* Bound ready jobs and native reservations together. Keep 16 places for video and
         * another 16 for our players; a refused optional upload is asked for by a later draw. */
        _lmSkinQueueRoom(own, video) {
            return (this._lmSkinReady ? this._lmSkinReady.length : 0) + (this._lmSkinBmpN || 0) < (own ? 256 : video ? 240 : 224);
        },
        _lmQueueSkinUpload(node, key, own) {
            if (!node) return false;
            /* a cell frame decodes its own part of its picture, at its size, cut to its circle: all
             * from its variant (#74 PX-SKIN-VARIANT-DEMAND 4, _lmVariant); one decode per variant
             * (pend.nodes: one job per canvas, and a canvas is one variant) */
            var v = node._lmVariant;
            var cell = v && (v.purpose === 'cell-first' || v.purpose === 'cell-second') && v.src ? v : null;
            var src: LmSkinNode = cell ? cell.src : node;
            var bitmap = typeof createImageBitmap === 'function' && !node._lmBmpFail && typeof HTMLImageElement !== 'undefined' &&
                src instanceof HTMLImageElement && src.complete && src.naturalWidth > 0 && !src._failed;
            var canvas = !bitmap && typeof HTMLCanvasElement !== 'undefined' && node instanceof HTMLCanvasElement && node.width > 0 && node.height > 0;
            var sync = !bitmap && !canvas && (node.width > 0 && node.height > 0 || /* undefined on a canvas: > 0 is false then */ /** @type {number} */ ((node.naturalWidth) as number) > 0 && /** @type {number} */ ((node.naturalHeight) as number) > 0);
            if (!bitmap && !canvas && !sync) return false;
            if (!this._lmSkinQueueRoom(own, false)) return true;
            var size = this.glSkinTexSize || 512;
            /* same intermediate size as before: the cacheSkin canvas (512 / graphics) */
            var w = cell && cell.depth > 0 ? cell.depth : size;
            var h = w;
            var bytes = bitmap ? w * h * 4 : 0;
            var curGen = this._lmGlGen || 0;
            var genMap = this._lmSkinGenBmp;
            var genSlot = genMap ? genMap[curGen] : undefined;
            if (bitmap) {
                /* Per-generation queue limit prevents hung createImageBitmap jobs in an old context
                 * from starving new generations, while global hard caps keep native memory bounded.
                 * When native slots are exhausted, fall back to a bounded per-frame CPU upload (#146 B16). */
                var genFull = !!genSlot && (genSlot.n >= this._lmSkinBmpMax || (genSlot.bytes > 0 && genSlot.bytes + bytes > this._lmSkinQueueBytesMax));
                var globalFull = (this._lmSkinBmpN || 0) >= this._lmSkinBmpMax * 4 ||
                    ((this._lmSkinQBytes || 0) > 0 && this._lmSkinQBytes + bytes > this._lmSkinQueueBytesMax * 2);
                if (genFull || globalFull) {
                    /* only a stuck lane uses the main-thread path (each such upload decodes and uploads on the
                     * main thread, 3-10 ms): the global caps held by decodes of older contexts that never
                     * settled, or this context's own decodes, none settled or started for 2 s. A busy healthy
                     * context waits a frame or two for its next slot, as before. */
                    if (!globalFull && genSlot && Date.now() - (genSlot.at || 0) < 2000) return true;
                    var curFrame = this._lmGlAge || 0;
                    if (this._lmSkinCpuFbFrame !== curFrame) {
                        this._lmSkinCpuFbFrame = curFrame;
                        this._lmSkinCpuFbN = 0;
                    }
                    var canCpuFallback = (typeof HTMLCanvasElement !== 'undefined' && node instanceof HTMLCanvasElement && node.width > 0 && node.height > 0) ||
                        (node.width > 0 && node.height > 0) ||
                        (/** @type {number} */ ((node.naturalWidth) as number) > 0 && /** @type {number} */ ((node.naturalHeight) as number) > 0);
                    if (!canCpuFallback || (this._lmSkinCpuFbN || 0) >= 2) return true;
                    this._lmSkinCpuFbN = (this._lmSkinCpuFbN || 0) + 1;
                    bitmap = false;
                    canvas = typeof HTMLCanvasElement !== 'undefined' && node instanceof HTMLCanvasElement;
                    sync = !canvas;
                    bytes = 0;
                }
            }
            var pend = this._lmSkinPend || (this._lmSkinPend = { nodes: new WeakMap(), keys: {} });
            /* seen: the last frame a draw asked for it (_lmSkinStale); gen: the context it was asked in (_lmGlGen) */
            /** @type {LmSkinJob} */
            var job: LmSkinJob = { node: node, keys: key ? [key] : [], clip: !!cell && !!node._lmCircle, seen: this._lmGlAge || 0, bytes: bytes, sync: sync, bmp: null, own: !!own, gen: curGen };
            pend.nodes.set(node, job);
            if (key) pend.keys[key] = job;
            var self = this;
            if (!bitmap) {
                /* the canvas (or picture) itself is uploaded, as the synchronous upload used it */
                (this._lmSkinReady || (this._lmSkinReady = [])).push(job);
                this._lmScheduleSkinUploads();
                return true;
            }
            var opts = /** @type {ImageBitmapOptions} */ (({ resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }) as ImageBitmapOptions);
            var r = cell ? cell.crop : null;
            /** @param {ImageBitmapSource} from */
            var make = function (from: ImageBitmapSource) {
                try {
                    return r ? createImageBitmap(from, r[0], r[1], r[2], r[3], opts) : createImageBitmap(from, opts);
                } catch (e) {
                    return Promise.reject(e);
                }
            };
            if (!genMap) genMap = this._lmSkinGenBmp = {};
            if (!genSlot) genSlot = genMap[curGen] = { n: 0, bytes: 0, at: 0 };
            this._lmSkinBmpN = (this._lmSkinBmpN || 0) + 1;
            this._lmSkinQBytes = (this._lmSkinQBytes || 0) + bytes;
            genSlot.n++;
            genSlot.bytes += bytes;
            /* at: the last decode of this context started or settled (a full one is stuck 2 s after it) */
            genSlot.at = Date.now();
            job.decoding = true;
            /* when its decode started: uploadSkinTexture gives up on one past _lmSkinDecodeMs (#146 LM-COMBO-GPU-PENDING-REVISION) */
            job.at = genSlot.at;
            var releaseGenBmp = function () {
                var gEntry = self._lmSkinGenBmp && self._lmSkinGenBmp[job.gen];
                if (!gEntry) return;
                gEntry.at = Date.now();
                if (gEntry.n > 0) gEntry.n--;
                if (bytes && gEntry.bytes >= bytes) gEntry.bytes -= bytes;
                else gEntry.bytes = 0;
                if (gEntry.n <= 0 && gEntry.bytes <= 0 && self._lmSkinGenBmp) delete self._lmSkinGenBmp[job.gen];
            };
            function current() {
                return job.gen === self._lmGlGen && pend.nodes.get(node) === job &&
                    self._lmSkinPend === pend && !self._lmSkinStale(job) && !!self._lmSkinGl(true);
            }
            var p = src._lmBlob ? make(src._lmBlob).catch(function (error) {
                if (!current()) throw error;
                return make(src);
            }) : make(src);
            p.then(function (bmp) {
                self._lmSkinBmpN--;
                releaseGenBmp();
                job.decoding = false;
                /* no context, the context was lost (or lost and restored) while it decoded, or no
                 * draw asked for it lately: closed now, not kept in the queue (the next draw asks again) */
                if (!current()) {
                    self._lmDropSkinJob(job);
                    try { bmp.close(); } catch (e) { }
                    return;
                }
                job.bmp = bmp;
                (self._lmSkinReady || (self._lmSkinReady = [])).push(job);
                self._lmScheduleSkinUploads();
            }, function () {
                self._lmSkinBmpN--;
                releaseGenBmp();
                job.decoding = false;
                /* An obsolete failure must not disable bitmap decoding for
                 * a replacement job on the current context. */
                if (current()) node._lmBmpFail = true;
                self._lmDropSkinJob(job);
            });
            return true;
        },
        _lmDropSkinJob(job) {
            if (job.video) {
                if (job.e && job.e.pending === job) job.e.pending = null;
                return;
            }
            // Removing a pending-map entry cannot cancel createImageBitmap.
            // Keep its reservation until the underlying decode settles.
            if (job.bytes && !job.decoding) {
                this._lmSkinQBytes -= job.bytes;
                job.bytes = 0;
            }
            this._lmUnlinkSkinJob(job);
        },
        /* a static job's pending identity only (its node and keys, where they still name it): no
         * byte, decode count or bitmap change, those stay with its decode callback or the ready queue */
        _lmUnlinkSkinJob(job) {
            var pend = this._lmSkinPend;
            if (!pend) return;
            if (pend.nodes.get(job.node) === job) pend.nodes.delete(job.node);
            for (var i = 0; i < job.keys.length; i++) {
                if (pend.keys[job.keys[i]] === job) delete pend.keys[job.keys[i]];
            }
        },
        /* a static job of the current context that is still the pending job of its node */
        _lmStaticSkinJobCurrent(job) {
            var p = this._lmSkinPend;
            return job.gen === this._lmGlGen && !!p && p.nodes.get(job.node) === job;
        },
    });
    window._lmCore_render_pixi_skin_upload = true;
})();
