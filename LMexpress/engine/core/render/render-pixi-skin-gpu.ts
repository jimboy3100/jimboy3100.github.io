// @ts-check
/* render-pixi-skin-gpu.js — the skin pipeline of the PixiJS scene: skin and video uploads into the
 * skin texture arrays (glSkinArray, glSkinArray2), their layers, banks and upload jobs (raw GL calls in
 * render-pixi-gl.js; the upload queue in render-pixi-skin-upload.js). */
(function () {
    /* drawRender is made by the render files before it (render-el-map.js) */
    var drawRender = window.drawRender;

    window._lmMergeDescriptors(drawRender, {
        /* own: asked for by the player's own (or a multibox unit's) cell, uploaded before other skins */
        /* (the context the skin texture arrays live in: _lmSkinGl, render-pixi-gl.js) */
        uploadSkinTexture(sourceNode, keyNode, own) {
            /* no skin array while no PixiJS draws (_lmGlSkinRelease) */
            if (!this._lmSkinGl(true) || !this.glSkinArray || !sourceNode) return -1;

            /* a string sourceNode: node becomes keyNode (the canvas) below, or it returns */
            var node = /** @type {LmSkinNode} */ ((keyNode || sourceNode) as LmSkinNode);

            if (typeof sourceNode === 'string') {
                var url = sourceNode;
                var canvas = keyNode;
                if (!canvas) return -1;
                if (this.glSkinMap && this.glSkinMap[url] !== undefined) return this.glSkinMap[url];
                node = canvas;
            }

            if (!this.glSkinNodeMap) {
                this.glSkinNodeMap = new WeakMap();
            }

            /* #146 RA-12-01: transfer a key away from a different picture before the resident-node
             * fast path or the pending-node lookup. The replacement can already own another key's
             * decode or layer. Leave the old job's other aliases, node identity and native reservation
             * alone; its eventual success or failure must no longer publish the transferred key. */
            var pend = this._lmSkinPend;
            var byKey = pend && typeof sourceNode === 'string' ? pend.keys[sourceNode] : null;
            if (byKey && byKey.gen !== this._lmGlGen) {
                this._lmUnlinkSkinJob(byKey);
                byKey = null;
            }
            if (pend && byKey && byKey.node !== node && typeof sourceNode === 'string') {
                delete pend.keys[sourceNode];
                var _ki = byKey.keys.indexOf(sourceNode);
                if (_ki >= 0) byKey.keys.splice(_ki, 1);
                byKey = null;
            }

            var existingLayer = this.glSkinNodeMap.get(node);
            if (typeof existingLayer === 'number') {
                if (typeof sourceNode === 'string' && this.glSkinMap) {
                    this.glSkinMap[sourceNode] = existingLayer;
                    this._lmSkinLayerKey(existingLayer, sourceNode);
                }
                return existingLayer;
            }

            /* already being decoded for the GPU (see _lmQueueSkinUpload): body only until then */
            if (pend) {
                /* a job of an earlier context loses only its pending identity; its decode keeps
                 * its bytes until it settles or the ready queue drops it (#74 PX-SKIN-PENDING-EPOCH) */
                var byNode = pend.nodes.get(node);
                if (byNode && byNode.gen !== this._lmGlGen) {
                    this._lmUnlinkSkinJob(byNode);
                    byNode = undefined;
                }
                var pendJob = byNode || byKey;
                /* a decode that has not settled in _lmSkinDecodeMs: its picture goes the main-thread way
                 * (_lmBmpFail) instead of waiting body-only for as long as it is drawn; the old decode keeps
                 * its reservation until it settles (and is dropped then) */
                if (pendJob && pendJob.decoding && Date.now() - (pendJob.at || 0) > this._lmSkinDecodeMs) {
                    (pendJob.node as LmSkinNode)._lmBmpFail = true;
                    this._lmUnlinkSkinJob(pendJob);
                    pendJob = null;
                }
                if (pendJob) {
                    /* still wanted: a draw asked for it in this frame (_lmSkinPurge) */
                    pendJob.seen = this._lmGlAge || 0;
                    if (own) pendJob.own = true;
                    if (typeof sourceNode === 'string' && !pend.keys[sourceNode]) {
                        pend.keys[sourceNode] = pendJob;
                        pendJob.keys.push(sourceNode);
                    }
                    return -1;
                }
            }

            /* every layer was drawn in this or the previous frame (over 256 skins on screen, or
             * over 128 without a second array, see _lmSkinLayerFree): this one stays body-only,
             * nothing is queued or decoded for it. Only asked here: a second array is made by the
             * upload that takes its layer, not for a skin that is not admitted (#74 PX-SKIN-BANK-RESIDENCY) */
            if (this._lmSkinLayerFree(true) < 0) return -1;

            var _fzSk = window.clientProfiler && window.clientProfiler.freeze, _fzSkTok = 0;
            try { if (_fzSk && (_fzSk.diagnosticOnly || _fzSk.on) && _fzSk.enterScope) _fzSkTok = _fzSk.enterScope(53, 0); } catch (eSc) { }
            try {
            /* Decoded skin images and canvases go the async way: a canvas as texSubImage3D source
             * is read back from the GPU synchronously (15-65 ms main-thread stall per new skin).
             * Only a node without a size stays here (_lmQueueSkinUpload). */
            if (this._lmQueueSkinUpload(node, typeof sourceNode === 'string' ? sourceNode : null, own)) {
                return -1;
            }

            var gl = /** @type {WebGL2RenderingContext} */ ((this._lmSkinGl()) as WebGL2RenderingContext);
            var size = this.glSkinTexSize || 512;
            var gen = this._lmGlGen || 0, base = this.glSkinArray;

            try {
                var srcCanvas = this._lmSkinSized(node, size);
                if (gen !== (this._lmGlGen || 0) || base !== this.glSkinArray) return -1;
                /* the destination once the source is ready (a second array may be made for it now);
                 * no layer or no array for it: nothing is reserved or written, the next draw asks again */
                var layer = this._lmSkinLayerFree();
                var dst = this._lmSkinArrayOf(layer);
                if (!dst) return -1;
                /* reserve before the first write (#74 PX-STATIC-SKIN-OWNERSHIP): the skin that had
                 * this layer loses its keys now, so a throw from here on leaves no old key pointing at
                 * pixels that may be overwritten (a failed source above keeps the old skin) */
                this._lmSkinLayerStore(layer, node, typeof sourceNode === 'string' ? [sourceNode] : []);

                this._lmRawGlLayerPut(gl, dst, layer % (this.glSkinMaxLayers || 128), size, srcCanvas);
                this._lmSkinMips(layer);
                /* #214: read back once per array (_lmSkinVerify); no pictures kept: the arrays go */
                if (!this._lmSkinVerify(gl, dst, layer, srcCanvas, false)) {
                    if (this._lmSkinPutSame(gl, gen, base, dst, layer)) this._lmGlSkinRelease();
                    return -1;
                }
                /* a context lost or a skin array replaced meanwhile: nothing is published */
                if (!this._lmSkinPutSame(gl, gen, base, dst, layer)) return -1;
                /* published only after the upload and the unbind */
                this.glSkinNodeMap.set(node, layer);
                if (typeof sourceNode === 'string' && this.glSkinMap) {
                    this.glSkinMap[sourceNode] = layer;
                }
                return layer;
            } catch (error) {
                /* Failure belongs to the allocation that attempted the upload, never its replacement. */
                if (gen !== (this._lmGlGen || 0) || base !== this.glSkinArray || this._lmRawGlLost(gl)) return -1;
                /* a tainted scratch canvas would fail every later upload: start a fresh one */
                this._lmSkinScratch = null;
                try {
                    this._lmRawGlArrayUnbind(gl);
                } catch (unbindError) { }
                if (typeof sourceNode === 'string' && this.glSkinMap) {
                    this.glSkinMap[sourceNode] = -1;
                }
                this.glSkinNodeMap.set(node, -1);

                return -1;
            }
            } finally { try { if (_fzSkTok && _fzSk && _fzSk.leaveScope) _fzSk.leaveScope(_fzSkTok); } catch (eScEnd) { } }
        },
        /* node at size x size: itself, or drawn scaled onto one reused scratch canvas instead of a
         * new canvas per skin (stutter when many skins load at once). Cleared first (transparent
         * skins); callers drop it on any failure: a canvas tainted by a non-CORS image stays tainted. */
        _lmSkinSized(node, size) {
            if (!node.width || !node.height || (node.width === size && node.height === size)) return node;
            var tmp = this._lmSkinScratch || (this._lmSkinScratch = document.createElement('canvas'));
            if (tmp.width !== size || tmp.height !== size) {
                tmp.width = size;
                tmp.height = size;
            }
            var tmpCtx = tmp.getContext('2d');
            /* no 2D context: both callers catch it as a failed upload (-1, fresh scratch next time) */
            if (!tmpCtx) throw new Error('skin scratch canvas: no 2D context');
            tmpCtx.clearRect(0, 0, size, size);
            tmpCtx.drawImage(node, 0, 0, size, size);
            return tmp;
        },

        /* the skin upload queue (_lmQueueSkinUpload, _lmDropSkinJob and the skins' pending jobs) is in
         * render-pixi-skin-upload.js; the frame job that empties it is here (_lmScheduleSkinUploads) */
        /* generation of gl, one up on every webglcontextlost and webglcontextrestored: a restored
         * context is the same object, so a skin job (LmSkinJob.gen) decoded or queued before a
         * loss is told from one of the current context by this number, not by gl */
        _lmGlGen: 0,
        /* no draw asked for this skin in the last 60 frames (off screen, a disconnect, dropped
         * from the skin cache): it would take a layer another skin may still need */
        _lmSkinStale(job) {
            return (this._lmGlAge || 0) - job.seen > 60;
        },
        /* stale queued skins: bitmap closed at once, no layer taken; a draw that asks for one
         * again queues it again */
        _lmSkinPurge(q, all?: boolean) {
            var k = 0;
            for (var i = 0; i < q.length; i++) {
                var job = q[i];
                if (!all && !this._lmSkinStale(job) && (job.video ? job.gen === this._lmGlGen && !!job.e && job.e.pending === job && this._lmVideoJobCurrent(job) :
                    this._lmStaticSkinJobCurrent(job))) {
                    q[k++] = job;
                    continue;
                }
                this._lmDropSkinJob(job);
                try { if (job.bmp) job.bmp.close(); } catch (e) { }
                job.bmp = null;
            }
            q.length = k;
        },
        /* A retired texture allocation owns no ready work. Native decodes cannot be cancelled;
         * remove their JS lookup identities now but preserve their actual reservations until settlement. */
        _lmSkinRetireJobs() {
            this._lmSkinQuietFree();
            this._lmSkinVerifyFree();
            if (this._lmSkinReady) this._lmSkinPurge(this._lmSkinReady, true);
            var pend = this._lmSkinPend;
            if (pend) {
                pend.keys = {};
                pend.nodes = new WeakMap();
            }
        },
        /* 4 ms per frame, shared with the skin canvases (lmSkinJobsRun, lmSkinSlack): the next
         * upload starts only when it is expected to fit (running average of the last ones);
         * skins drawn in this or the previous frame first */
        _lmScheduleSkinUploads() {
            if (this._lmSkinRaf) return;
            var self = this;
            /* the frame callback and the upload callback are made once: no new functions in
             * every frame while uploads wait */
            var run = this._lmSkinUpRun || (this._lmSkinUpRun = function (job) {
                if (job.video) {
                    self._lmUploadVideoJob(job);
                    return;
                }
                var bmp = job.bmp;
                job.bmp = null;
                self._lmUploadSkinJob(job, bmp);
            });
            var pick = this._lmSkinUpPick || (this._lmSkinUpPick = function (q, now, seenMs) {
                if (self._lmSkinPendVerify) return lmSkinJobPick(q, now, seenMs, videoOnly);
                var lane = self._lmSkinLane || (self._lmSkinLane = { starved: false, lastVideo: false });
                var hv = false;
                for (var hi = 0; hi < q.length; hi++) if (q[hi] && q[hi].video) { hv = true; break; }
                return lmSkinJobPick(q, now, seenMs, hv ? lane : undefined);
            });
            /* while the static uploads wait for a fence (_lmSkinQuietWait): the video jobs only */
            var videoOnly = this._lmSkinUpVideo || (this._lmSkinUpVideo = function (j) { return !!(j && j.video); });
            var pickVideo = this._lmSkinUpPickVideo || (this._lmSkinUpPickVideo = function (q, now, seenMs) {
                return lmSkinJobPick(q, now, seenMs, videoOnly);
            });
            var tick = this._lmSkinUpTick || (this._lmSkinUpTick = function (stamp) {
                self._lmSkinRaf = 0;
                var q = self._lmSkinReady || [];
                var _fzUpTk = window.clientProfiler && window.clientProfiler.freeze, _fzUpTkTok = 0;
                try { if (_fzUpTk && (_fzUpTk.diagnosticOnly || _fzUpTk.on) && _fzUpTk.enterScope) _fzUpTkTok = _fzUpTk.enterScope(55, 0); } catch (eSc) { }
                /* a throw of the purge or the run still asks for the next frame while jobs wait
                 * (#74 PX-SKIN-SCHEDULER); the error itself is not caught */
                try {
                    self._lmSkinPurge(q);
                    var lane = self._lmSkinLane || (self._lmSkinLane = { starved: false, lastVideo: false });
                    var hasVideo = false;
                    for (var qi = 0; qi < q.length; qi++) {
                        if (q[qi] && q[qi].video) { hasVideo = true; break; }
                    }
                    /* #214: an array not trusted yet makes the static uploads wait for the GPU to catch
                     * up (_lmSkinQuietWait); the video uploads of the queue go on meanwhile, in the
                     * same budget (they are never read back) */
                    var quiet = self._lmSkinQuietWait(q);
                    if (quiet && !hasVideo) return;
                    self._lmSkinJobMs = lmSkinJobsRun(q, 4, self._lmSkinJobMs || 0, lmClockMs, self._lmGlAge || 0, 2, run, lmSkinSlack(), stamp, lane, quiet ? pickVideo : pick);
                } finally {
                    try { if (_fzUpTkTok && _fzUpTk && _fzUpTk.leaveScope) _fzUpTk.leaveScope(_fzUpTkTok); } catch (eScEnd) { }
                    /* the queue read again: its owner may have replaced it, or a post-upload verify fence may be pending */
                    if ((self._lmSkinReady || []).length || self._lmSkinPendVerify) self._lmScheduleSkinUploads();
                }
            });
            this._lmSkinRaf = requestAnimationFrame(tick);
        },
        /*
         * #214: while a skin array is not trusted yet (_lmSkinVerify reads its first skins back), the
         * static skin uploads of a frame run only once a fence asked in an earlier frame is signalled.
         * The read-back and the put and mip checks before it wait for the GPU; asked at once, they
         * waited for every frame the GPU was still behind with as well (165-225 ms for the first skin
         * after a scene start on an Intel UHD), now only for about one frame. The skin appears that
         * much later instead. Each fence waits at most _lmSkinQuietMs, then the uploads run as
         * before. True: no upload in this frame. Video uploads, which are not read back, never wait;
         * a lost context or one without fences waits for nothing.
         */
        _lmSkinQuietMs: 1000,
        _lmSkinPublishJob(node, keys, layer) {
            if (!this.glSkinNodeMap) this.glSkinNodeMap = new WeakMap();
            this.glSkinNodeMap.set(node, layer);
            if (this.glSkinMap) {
                for (var i = 0; i < keys.length; i++) {
                    if (this.glSkinMap[keys[i]] === undefined || this.glSkinMap[keys[i]] === -1) {
                        this.glSkinMap[keys[i]] = layer;
                        this._lmSkinLayerKey(layer, keys[i]);
                    }
                }
            }
        },
        _lmSkinVerifyFree() {
            var pv = this._lmSkinPendVerify;
            this._lmSkinPendVerify = null;
            if (!pv) return;
            try { if (!this._lmRawGlLost(pv.gl)) this._lmRawGlSyncFree(pv.gl, pv.sync); } catch (e) { }
        },
        /* Complete a deferred post-upload skin verification once its GPU fence has signalled, avoiding a
         * synchronous readPixels drain in the same frame that compiled the shader or blit mips. */
        _lmSkinVerifyPoll() {
            var pv = this._lmSkinPendVerify;
            if (!pv) return false;
            var gl = this._lmSkinGl(true), gen = this._lmGlGen || 0;
            if (!gl || pv.gl !== gl || pv.gen !== gen || pv.base !== this.glSkinArray || this._lmRawGlLost(gl)) {
                this._lmSkinVerifyFree();
                return false;
            }
            var done = true;
            try { done = this._lmRawGlSyncDone(gl, pv.sync); } catch (e) { done = true; }
            if (!done && lmClockMs() - pv.at < this._lmSkinQuietMs) return true;
            this._lmSkinVerifyFree();
            var st = this._glSkinLayers, owner = st && st.owner[pv.layer];
            var cur = owner && owner.node ? (typeof WeakRef === 'function' && owner.node instanceof WeakRef ? owner.node.deref() : owner.node) : null;
            if (cur !== pv.node || !this._lmSkinPutSame(gl, pv.gen, pv.base, pv.dst, pv.layer)) return false;
            try {
                if (!this._lmSkinVerify(gl, pv.dst, pv.layer, pv.src, pv.viaPut)) {
                    if (this._lmSkinPutSame(gl, pv.gen, pv.base, pv.dst, pv.layer)) this._lmGlSkinRelease();
                    return false;
                }
            } catch (e) {
                if (this._lmSkinPutSame(gl, pv.gen, pv.base, pv.dst, pv.layer)) this._lmGlSkinRelease();
                return false;
            }
            if (this._lmSkinPutSame(gl, pv.gen, pv.base, pv.dst, pv.layer)) this._lmSkinPublishJob(pv.node, pv.keys, pv.layer);
            return false;
        },
        _lmSkinQuietWait(q) {
            if (this._lmSkinVerifyPoll()) return true;
            var a1 = this.glSkinArray, a2 = this.glSkinArray2, gl = this._lmSkinGl(true), gen = this._lmGlGen || 0;
            var need = !!gl && ((!!a1 && !a1._lmSeen) || (!!a2 && !a2._lmSeen)) && !this._lmRawGlLost(gl);
            if (need) {
                need = false;
                for (var i = 0; i < q.length; i++) {
                    if (q[i] && !q[i]!.video) { need = true; break; }
                }
            }
            var w = this._lmSkinQuiet;
            if (w && (!need || w.gl !== gl || w.gen !== gen)) {
                this._lmSkinQuietFree();
                w = null;
            }
            if (!need || !gl) return false;
            if (!w) {
                var sync: WebGLSync | null = null;
                try { sync = this._lmRawGlFence(gl); } catch (e) { sync = null; }
                if (!sync) return false;
                this._lmSkinQuiet = { gl: gl, gen: gen, sync: sync, at: lmClockMs() };
                return true;
            }
            var done = true;
            try { done = this._lmRawGlSyncDone(gl, w.sync); } catch (e) { done = true; }
            if (!done && lmClockMs() - w.at < this._lmSkinQuietMs) return true;
            /* used: the next frame that still finds an array not trusted asks a new fence */
            this._lmSkinQuietFree();
            return false;
        },
        /* the fence of _lmSkinQuietWait let go (not on a lost context: its objects are gone) */
        _lmSkinQuietFree() {
            var w = this._lmSkinQuiet;
            this._lmSkinQuiet = null;
            if (!w) return;
            try { if (!this._lmRawGlLost(w.gl)) this._lmRawGlSyncFree(w.gl, w.sync); } catch (e) { }
        },
        _lmUploadSkinJob(job, bmp) {
            /* from here on the finally closes the handed-over bitmap whatever throws */
            try {
                this._lmDropSkinJob(job);
                var gl = this._lmSkinGl();
                var node = /** @type {LmSkinNode} */ ((job.node) as LmSkinNode);
                var keys = job.keys;
                var i;
                /* a job queued before a context loss (or loss and restore): dropped, the next draw asks again */
                if (!gl || this._lmRawGlLost(gl) || !this.glSkinArray || job.gen !== this._lmGlGen) return;
                var gen = this._lmGlGen || 0, base = this.glSkinArray;
                if (!this.glSkinNodeMap) this.glSkinNodeMap = new WeakMap();
                var known = this.glSkinNodeMap.get(node);
                if (typeof known !== 'number') {
                    /* every layer was drawn in this or the previous frame: dropped, the next
                     * draw asks again (asked without making a second array: that is done below,
                     * once the source is ready) */
                    if (this._lmSkinLayerFree(true) < 0) return;
                    var size = this.glSkinTexSize || 512;
                    var cv;
                    if (bmp) {
                        /* cut on the CPU canvas as before: a GPU canvas draws the circle edge a little differently */
                        cv = this._lmSkinCpuScratch;
                        if (!cv) {
                            /* the scratch canvas keeps its 2D context on it */
                            cv = this._lmSkinCpuScratch = /** @type {LmSkinCanvas} */ ((document.createElement('canvas')) as LmSkinCanvas);
                            cv._lmCtx = cv.getContext('2d', { willReadFrequently: true });
                        }
                        if (cv.width !== size || cv.height !== size) {
                            cv.width = size;
                            cv.height = size;
                        }
                        var ctx = cv._lmCtx;
                        /* no 2D context: what the catch below did with the TypeError (fresh scratch next time; finally closes bmp) */
                        if (!ctx) {
                            this._lmSkinCpuScratch = null;
                            return;
                        }
                        ctx.save();
                        try {
                            ctx.clearRect(0, 0, size, size);
                            if (job.clip) {
                                ctx.beginPath();
                                ctx.arc(size / 2, size / 2, size / 2, 0, 2 * Math.PI, false);
                                ctx.clip();
                            }
                            ctx.drawImage(bmp, 0, 0, size, size);
                        } finally { ctx.restore(); }
                    }
                    try {
                        /* a canvas without an image: the canvas itself, at the layer size (as the synchronous upload) */
                        if (!bmp) cv = this._lmSkinSized(node, size);
                        if (gen !== (this._lmGlGen || 0) || base !== this.glSkinArray) return;
                        /* the source is ready: this admitted job takes its layer (a second array may
                         * be made for it now); none, or no array for it: dropped before any write */
                        var layer = this._lmSkinLayerFree();
                        var dst = this._lmSkinArrayOf(layer);
                        if (!dst) return;
                        /* reserve the layer before the GPU write (as the synchronous upload); the new
                         * skin's keys are published after it */
                        this._lmSkinLayerStore(layer, node, keys);
                        /* job.sync: any other picture, uploaded from itself exactly as the synchronous path did */
                        window.lmCounters && window.lmCounters.inc('textureUploads');
                        /* cv is set: the scratch above with bmp, _lmSkinSized without */
                        var viaPut = !job.sync && this._lmSkinGpuPut(/** @type {LmSkinNode} */ ((cv) as LmSkinNode), layer, !!bmp);
                        if (!viaPut) {
                            this._lmRawGlLayerPut(gl, dst, layer % (this.glSkinMaxLayers || 128), size, /** @type {LmSkinNode} */ ((cv) as LmSkinNode));
                            this._lmSkinMips(layer);
                        }
                        /* #214: the first skins of an array read back once, behind a post-upload fence when
                         * available so the cold GPU draw and mip blits never block the main thread */
                        if (!dst._lmSeen) {
                            var vsync: WebGLSync | null = null;
                            try { vsync = this._lmRawGlFence(gl); } catch (fe) { vsync = null; }
                            if (vsync) {
                                if (this._lmSkinPendVerify) this._lmSkinVerifyFree();
                                this._lmSkinPendVerify = {
                                    gl: gl, gen: gen, base: base, dst: dst, layer: layer,
                                    src: /** @type {LmSkinNode} */ ((cv) as LmSkinNode), viaPut: viaPut,
                                    node: node, keys: keys.slice(), sync: vsync, at: lmClockMs()
                                };
                                return;
                            }
                            if (!this._lmSkinVerify(gl, dst, layer, /** @type {LmSkinNode} */ ((cv) as LmSkinNode), viaPut)) {
                                if (this._lmSkinPutSame(gl, gen, base, dst, layer)) this._lmGlSkinRelease();
                                return;
                            }
                        }
                    } catch (upErr) {
                        if (gen !== (this._lmGlGen || 0) || base !== this.glSkinArray || this._lmRawGlLost(gl)) return;
                        /* as the synchronous path: a tainted canvas stays tainted, start a fresh one */
                        this._lmSkinCpuScratch = null;
                        this._lmSkinGpuScratch = null;
                        this._lmSkinScratch = null;
                        try { this._lmRawGlArrayUnbind(gl); } catch (unbindError) { }
                        if (this.glSkinMap) {
                            for (i = 0; i < keys.length; i++) this.glSkinMap[keys[i]] = -1;
                        }
                        if (!this.glSkinNodeMap) this.glSkinNodeMap = new WeakMap();
                        this.glSkinNodeMap.set(node, -1);
                        return;
                    }
                    /* a context lost or a skin array replaced meanwhile: nothing is published */
                    if (!this._lmSkinPutSame(gl, gen, base, dst, layer)) return;
                    known = layer;
                    this._lmSkinPublishJob(node, keys, known);
                    return;
                }
                if (this.glSkinMap) this._lmSkinPublishJob(node, keys, known);
            } catch (err) {
                this._lmSkinCpuScratch = null;
            } finally {
                try { if (bmp) bmp.close(); } catch (closeErr) { }
            }
        },
        /*
         * Skin pictures go into their layer on the GPU. texSubImage3D (or texImage2D) from a canvas
         * kept in CPU memory waits until the GPU has done every frame queued before it: 20-70 ms
         * per new skin with Expanding Land's bots (developers/tests/bench.js --preset bots). From a
         * GPU canvas into a 2D texture the browser copies on the GPU. So the picture is copied 1:1
         * onto a GPU canvas (the same premultiplied pixels), into a scratch texture as stored
         * (premultiplied), and one draw into the layer turns that into colours with the browser's
         * own CPU conversion (lmSkinUnpremulLut): the same texels as the upload from the canvas
         * (developers/tests/glbatch.js). Units 2 and 3 hold the scratch and the table; nothing else
         * uses them. Without this program the caller uploads from the canvas as before.
         */
        /* the Graphics quality's skin canvas size (512 / graphics, _lmSkinDepthNow: kept per
         * graphics value), 512 when it cannot be read */
        _lmSkinPlanDepth() {
            var d = 0;
            try {
                if (typeof application !== 'undefined' && application && typeof application._lmSkinDepthNow === 'function') d = application._lmSkinDepthNow();
            } catch (e) { d = 0; }
            return d > 0 ? d : 512;
        },
        /* a phone or tablet for the skin budget (#214): LMmobile's LM_IS_MOBILE, or the same
         * touch-only test made at boot (isMobile, runtime-globals.js). LMmobile.js loads after the
         * renderer may have made its arrays: with LM_IS_MOBILE alone a phone that does not tell its
         * memory got the desktop arrays (512 px x 128 layers, ~171 MB instead of ~85 MB) */
        _lmSkinPlanMobile() {
            return !!window.LM_IS_MOBILE || window.isMobile === true;
        },
        /* the size of the skin arrays on this device (lmSkinArrayBudget, app-helpers.js): the
         * device's memory, the Graphics quality and the GPU's limits of gl */
        _lmSkinArrayPlan(gl, depth) {
            var maxTex = 0, maxLayers = 0, nav = window.navigator;
            try {
                if (gl) {
                    maxTex = Number(this._lmRawGlMaxTex(gl)) || 0;
                    maxLayers = this._lmRawGlMaxLayers(gl);
                }
            } catch (e) { maxTex = maxLayers = 0; }
            return lmSkinArrayBudget(nav ? Number(nav.deviceMemory) : NaN, this._lmSkinPlanMobile(), depth, maxTex, maxLayers);
        },
        /* the Graphics quality or the device class (_lmSkinPlanMobile) changed since the arrays
         * were made and gives them another size: they are let go (_lmGlSkinRelease) and made again
         * at the next frame start, the skins uploaded again as after a context restore. One number
         * and one flag compared per frame otherwise. */
        _lmSkinPlanStale() {
            var gl = this._lmSkinGl(true);
            if (!this.glSkinArray || !gl) return false;
            var depth = this._lmSkinPlanDepth(), mobile = this._lmSkinPlanMobile();
            if (depth === this._lmSkinPlanAt && mobile === this._lmSkinPlanMob) return false;
            this._lmSkinPlanAt = depth;
            this._lmSkinPlanMob = mobile;
            var plan = this._lmSkinArrayPlan(gl, depth);
            /* #268: arrays with mip levels made before the page knew it is a phone are made again without them */
            return plan.size !== this.glSkinTexSize || plan.layers !== this.glSkinMaxLayers || (mobile && (this.glSkinMipLevels || 1) > 1);
        },
        /* the first skin texture array, sized for the device (_lmSkinArrayPlan: 512 x 512 x 128
         * layers on a desktop, with the mip levels of each layer down to 1 x 1: ~171 MB, 4/3 of the
         * base level's 128 MB, #141 item 5, at every Graphics quality; less on a device with less
         * memory, there also at a lower Graphics quality), and its empty layer bookkeeping: made for the PixiJS renderer
         * (_lmPixiSkinsMake), also after _lmGlSkinRelease and a context restore (the same size) */
        _lmGlSkinArrayMake(gl) {
            var depth = this._lmSkinPlanDepth(), plan = this._lmSkinArrayPlan(gl, depth), size = plan.size;
            /* size, size / 2, .., 1: a skin far smaller on screen than its layer is sampled from the
             * level of its size (trilinear), not from 4 of its texels (shimmer) */
            var mips = 1;
            /* #268: a phone or tablet (_lmSkinPlanMobile) makes none: on phones whose GPU leaves the blitted
             * levels empty, and the read-back of the first skins could not prove them, every skin drawn
             * small was sampled from an empty level (owner 2026-12-15: no skins with WebGL, all of them with
             * Canvas); its skins are sampled from the base level, as before mip levels (#141 item 5) */
            if (!this._lmSkinPlanMobile()) for (var s = size; s > 1; s >>= 1) mips++;
            /* a texture array source made by PixiJS (_lmPixiTexArray, render-pixi-text.js) */
            var px = this._lmPixiTexArray(size, size, plan.layers, mips);
            var tex = px.tex;
            try {
                if (!tex) throw new Error('skin texture allocation failed');
                this._lmRawGlArrayInit(gl, tex, false, mips > 1);
            } catch (e) {
                try { px.src.destroy(); } catch (cleanup) { }
                throw e;
            } finally { try { this._lmRawGlArrayUnbind(gl); } catch (cleanup) { } }
            this.glSkinArray = tex;
            this._lmSkinSrc = [px.src, null];
            this._lmSkinPlanAt = depth;
            this._lmSkinPlanMob = this._lmSkinPlanMobile();
            this.glSkinTexSize = size;
            this.glSkinMipLevels = mips;
            /* below 128 layers no second array is made (_lmSkinBankCan): the layers are reused
             * least recently drawn first, never one drawn in this or the previous frame */
            this.glSkinMaxLayers = plan.layers;
            this.glSkinMap = {};
            this.glSkinNodeMap = new WeakMap();
            /* which skin owns each layer and when it was last drawn (lmSkinLayerPick) */
            this._glSkinLayers = lmSkinLayersNew(this.glSkinMaxLayers);
        },
        /* both skin texture arrays freed (PixiJS let go, _lmPixiDrop): the skins are uploaded again
         * once a PixiJS GPU backend draws them (_lmPixiSkinsMake) */
        _lmGlSkinRelease() {
            /* This fence belongs to the released skin arrays, not a future upload RAF.
             * Free it even if no upload frame will run again (backend switch / hidden tab). */
            this._lmSkinRetireJobs();
            var ps = this._lmSkinSrc;
            this._lmSkinSrc = null;
            this.glSkinArray = null;
            this.glSkinArray2 = null;
            if (ps) {
                /* PixiJS owns their GL textures. Each source is released independently. */
                try { if (ps[1]) ps[1].destroy(); } catch (e) { }
                try { if (ps[0] && ps[0] !== ps[1]) ps[0].destroy(); } catch (e) { }
            }
            this.glSkinMap = {};
            this.glSkinNodeMap = new WeakMap();
            this._glSkinLayers = null;
        },
        /* this._frameHours, the local hour: a Date only when the next local hour starts (or the
         * clock went back), not one every frame */
        _lmFrameHours(now) {
            if (!(now < this._frameHoursNext && now >= this._frameHoursAt)) {
                var d = new Date(now);
                this._frameHours = d.getHours();
                this._frameHoursAt = now;
                this._frameHoursNext = now + 3600000 - (d.getMinutes() * 60000 + d.getSeconds() * 1000 + d.getMilliseconds());
            }
            return this._frameHours;
        },
        /* Start of every frame: PixiJS loaded, adopted, let go, or its layers start empty
         * (_lmPixiTick, render-pixi-init.js) */
        _lmGlFrameStart(now) {
            /* the frame age (#253 A4-R02): one per rendered frame, however often the scene gate is
             * asked in it (_glSkinFrame stays the attempt identity) */
            this._lmGlAge = (this._lmGlAge || 0) + 1;
            if (this._lmPixiTick) {
                var _fzTk = window.clientProfiler && window.clientProfiler.freeze, _fzTkTok = 0, _fzTkFail = false;
                try { if (_fzTk && (_fzTk.diagnosticOnly || _fzTk.on) && _fzTk.enterScope) _fzTkTok = _fzTk.enterScope(48, 0); } catch (eSc) { }
                try { this._lmPixiTick(now); }
                catch (eTk) { _fzTkFail = true; throw eTk; }
                finally { try { if (_fzTk && _fzTk.leaveScope) _fzTk.leaveScope(_fzTkTok, _fzTkFail); } catch (eScE) { } }
            }
        },
        /* src (size x size) into the layer; copy: src is a CPU canvas (copied onto a GPU canvas
         * first). False when the program is missing or the layer cannot be drawn into (then the
         * caller uploads from the canvas). Throws as texImage2D does (tainted canvas). */
        _lmSkinGpuPut(src, layer, copy) {
            var g = this._lmSkinPut, gl = this._lmSkinGl(), size = this.glSkinTexSize || 512, arr = this._lmSkinArrayOf(layer);
            if (!g || !gl || !arr || arr._lmPutOk === false) return false;
            if (copy) {
                var gc = this._lmSkinGpuScratch;
                if (!gc) {
                    gc = this._lmSkinGpuScratch = document.createElement('canvas');
                    gc._lmCtx = gc.getContext('2d');
                }
                if (gc.width !== size || gc.height !== size) {
                    gc.width = size;
                    gc.height = size;
                }
                /* no 2D context: the bail-out above (the caller uploads from the canvas); a fresh scratch next time */
                if (!gc._lmCtx) {
                    this._lmSkinGpuScratch = null;
                    return false;
                }
                gc._lmCtx.globalCompositeOperation = 'copy';
                gc._lmCtx.drawImage(src, 0, 0);
                src = gc;
            }
            /* the draw into the layer, the GL state put back (render-pixi-gl.js); checked at the top:
             * the layer has its array */
            if (!this._lmRawGlSkinDraw(gl, g, src, arr, layer % (this.glSkinMaxLayers || 128), size)) return false;
            this._lmSkinMips(layer);
            return true;
        },
        /* The mip levels of skin layer layer, made again after every write of its base level
         * (a static skin, each GIF frame's own layer, each video frame: _lmSkinGpuPut and the
         * uploads from the canvas), so no level shows an older picture (#141 item 5). On the GPU
         * from the base level (_lmRawGlLayerMips): nine blits of 256 x 256 down to 1 x 1 pixels,
         * no CPU copy. An array whose levels cannot be made is sampled from its base level from
         * then on, as before mip levels. */
        _lmSkinMips(layer) {
            var levels = this.glSkinMipLevels || 1, arr = this._lmSkinArrayOf(layer);
            if (levels < 2 || !arr || arr._lmMipOk === false) return;
            var gl = this._lmSkinGl();
            if (!gl) return;
            var ok = false;
            try {
                ok = this._lmRawGlLayerMips(gl, arr, layer % (this.glSkinMaxLayers || 128), this.glSkinTexSize || 512, levels);
            } catch (e) {
                ok = false;
            }
            /* a lost context says nothing about the array (a restored one makes new arrays) */
            if (ok || this._lmRawGlLost(gl)) return;
            arr._lmMipOk = false;
            try { this._lmRawGlArrayNoMips(gl, arr); } catch (e) { }
        },
        /*
         * #214: WebGL reports a failed draw, blit or upload by an error flag, not by throwing, so a
         * skin layer can be published as uploaded and still be empty (every cell drawn body-only
         * by PixiJS while Canvas2D frames show the skins). The first skins written into each skin
         * array are read back once (_lmRawGlLayerTexels: the 2 x 2 texels at the layer's centre,
         * and those of mip level 3 below an opaque 16 x 16 block) and compared with their canvas
         * src. A picture whose centre is not opaque, and a level that cannot be read back (an
         * incomplete read framebuffer), say nothing: no pass, the next skin is asked; at most 8
         * skins per array, then the array is trusted as before #214, marked not verified
         * (_lmSeenBy 'unread'). Mip levels that cannot be read back while the base level could are
         * not trusted: sampled from the base level. On a mismatch, each step falls back
         * on its own: the GPU skin put (viaPut) to the upload from the canvas (_lmPutOk false), the
         * mip levels to the base level (_lmRawGlArrayNoMips); a layer still empty after the upload
         * from its canvas means the array keeps no pictures: false, and the caller lets the arrays
         * go (_lmGlSkinRelease); they are not made again in this GPU context (_lmSkinGpuNo), and
         * Canvas2D draws the skinned cells as before the arrays exist. Never per frame.
         */
        _lmSkinVerify(gl, arr, layer, src, viaPut) {
            if (arr._lmSeen) return true;
            arr._lmSeenN = (arr._lmSeenN || 0) + 1;
            /* the 8th skin ends the check: a skin that says nothing then leaves it not verified */
            var cap = arr._lmSeenN >= 8;
            var size = this.glSkinTexSize || 512, z = layer % (this.glSkinMaxLayers || 128), h = (size >> 1) - 1;
            if (!arr._lmSeen0) {
                var want = this._lmSkinSrcTexels(src, h, 2);
                var got = want && this._lmSkinTexelsOpaque(want) ? this._lmRawGlLayerTexels(gl, arr, 0, z, h, h, 2) : null;
                /* nothing to compare (no opaque centre) or not readable: no pass, the next skin is asked */
                if (!want || !got) {
                    if (cap) {
                        arr._lmSeen = true;
                        arr._lmSeenBy = 'unread';
                        /* #268: a lost context says nothing about the array */
                        if (this._lmRawGlLost(gl)) return true;
                        /* #268: a phone whose skin layers could never be proven to keep a picture draws its
                         * skins with Canvas2D (owner 2026-12-15: with WebGL none showed, with Canvas all) */
                        if (this._lmSkinPlanMobile()) {
                            console.warn('[LegendMod WebGL] the skin texture array cannot be checked on this device; Canvas2D draws the skins');
                            this._lmSkinGpuNo = this._lmGlGen || 0;
                            return false;
                        }
                        /* mip levels never proven are not sampled (the base level only) */
                        this._lmSkinMipsOff(gl, arr);
                    }
                    return true;
                }
                if (!this._lmSkinTexelsSame(got, want)) {
                    if (viaPut) {
                        arr._lmPutOk = false;
                        console.warn('[LegendMod WebGL] skin layers drawn on the GPU stay empty; skins are uploaded from their canvas');
                        this._lmRawGlLayerPut(gl, arr, z, size, src);
                        this._lmSkinMips(layer);
                        got = this._lmRawGlLayerTexels(gl, arr, 0, z, h, h, 2);
                    }
                    if (!got || !this._lmSkinTexelsSame(got, want)) {
                        /* a lost context says nothing about the array (_lmSkinPutSame publishes nothing) */
                        if (this._lmRawGlLost(gl)) return true;
                        console.warn('[LegendMod WebGL] the skin texture array keeps no pictures on this device; Canvas2D draws the skins');
                        this._lmSkinGpuNo = this._lmGlGen || 0;
                        return false;
                    }
                }
                arr._lmSeen0 = true;
            }
            var levels = this.glSkinMipLevels || 1;
            if (levels < 2 || arr._lmMipOk === false) {
                arr._lmSeen = true;
                arr._lmSeenBy = 'read';
                return true;
            }
            /* level k's centre 2 x 2 texels are the average of the base level's centre block of 2^(k+1) */
            var k = Math.min(3, levels - 1), kh = ((size >> k) >> 1) - 1;
            var block = this._lmSkinSrcTexels(src, (size >> 1) - (1 << k), 2 << k);
            if (!block || !this._lmSkinTexelsOpaque(block)) {
                if (cap) {
                    arr._lmSeen = true;
                    arr._lmSeenBy = 'unread';
                    /* #268: mip levels never proven are not sampled (the base level only) */
                    if (!this._lmRawGlLost(gl)) this._lmSkinMipsOff(gl, arr);
                }
                return true;
            }
            var mip = this._lmRawGlLayerTexels(gl, arr, k, z, kh, kh, 2);
            arr._lmSeen = true;
            arr._lmSeenBy = 'read';
            /* a lost context says nothing about the array (a restored one makes new arrays) */
            if (this._lmRawGlLost(gl)) return true;
            /* empty, or not readable while the base level was: sampled from the base level (the look
             * of before mip levels), the skins themselves stay on the GPU */
            if (!mip || (mip[3]! + mip[7]! + mip[11]! + mip[15]!) < 4 * 128) {
                console.warn(mip ? '[LegendMod WebGL] skin mip levels stay empty; skins are sampled without them' : '[LegendMod WebGL] skin mip levels cannot be read back; skins are sampled without them');
                arr._lmMipOk = false;
                try { this._lmRawGlArrayNoMips(gl, arr); } catch (e) { }
            }
            return true;
        },
        /* #268: the array arr sampled from its base level from now on (its mip levels could not be proven) */
        _lmSkinMipsOff(gl, arr) {
            if ((this.glSkinMipLevels || 1) < 2 || arr._lmMipOk === false) return;
            arr._lmMipOk = false;
            try { this._lmRawGlArrayNoMips(gl, arr); } catch (e) { }
        },
        /* the n x n pixels at (at, at) of the canvas src (RGBA bytes, not premultiplied), null when
         * src is no canvas with a 2D context or cannot be read */
        _lmSkinSrcTexels(src, at, n) {
            try {
                var cv = src as unknown as { getContext?: (kind: '2d') => CanvasRenderingContext2D | null };
                var ctx = typeof cv.getContext === 'function' ? cv.getContext('2d') : null;
                return ctx ? ctx.getImageData(at, at, n, n).data : null;
            } catch (e) {
                return null;
            }
        },
        /* every pixel of px opaque (alpha 250 or more): premultiplied or not, its bytes are the same */
        _lmSkinTexelsOpaque(px) {
            for (var i = 3; i < px.length; i += 4) if (px[i]! < 250) return false;
            return true;
        },
        /* the texels got show the pixels want (as many): alpha 200 or more on average, and each
         * colour's mean within 24 of the picture's. Means of the centre block: the same whether the
         * rows were uploaded flipped or not */
        _lmSkinTexelsSame(got, want) {
            var n = got.length >> 2;
            if (!n || want.length !== got.length) return false;
            for (var c = 0; c < 4; c++) {
                var g = 0, w = 0;
                for (var i = c; i < got.length; i += 4) { g += got[i]!; w += want[i]!; }
                if (c === 3 ? g < 200 * n : Math.abs(g - w) > 24 * n) return false;
            }
            return true;
        },

        /* Skin layer bookkeeping around lmSkinLayersNew / lmSkinLayerPick / lmSkinLayerTake.
         * Created again with the texture array (_lmGlSkinArrayMake, also after a context restore). */
        _lmSkinLayers() {
            return this._glSkinLayers || (this._glSkinLayers = lmSkinLayersNew((this.glSkinMaxLayers || 128) * (this.glSkinArray2 ? 2 : 1)));
        },
        /* the layer the next upload may write, or -1. Every layer drawn in this or the previous
         * frame (more than 128 skins on screen): a second texture array instead of leaving the
         * rest body-only; layers 128-255 are in it. peek: only whether there is one, nothing grows
         * (>= 0 also when the second array could still be made: the upload that takes the layer
         * makes it, #74 PX-SKIN-BANK-RESIDENCY) */
        _lmSkinLayerFree(peek) {
            var st = this._lmSkinLayers(), frame = this._lmGlAge || 0, map = this.glSkinMap;
            /* every layer taken: the layers of the skins our players are assigned count as drawn
             * in this frame (application._lmActiveSkinKeys), so an off-screen unit keeps its skin */
            if (st.next >= st.max && map && typeof application !== 'undefined' && application && application._lmActiveSkinKeys) {
                var act = application._lmActiveSkinKeys();
                for (var i = 0; i < act.length; i++) {
                    lmSkinLayerTouch(st, map[act[i]], frame);
                    lmSkinLayerTouch(st, map[act[i] + '_cached3'], frame);
                }
            }
            var layer = lmSkinLayerPick(st, frame);
            if (layer < 0 && peek) return st.max === (this.glSkinMaxLayers || 128) && this._lmSkinBankCan() ? st.max : -1;
            if (layer < 0 && st.max === (this.glSkinMaxLayers || 128) && this._lmSkinBankAdd()) {
                lmSkinLayersGrow(st, this.glSkinMaxLayers || 128);
                layer = lmSkinLayerPick(st, this._lmGlAge || 0);
            }
            return layer;
        },
        /* the second skin texture array (the size of the first: 128 layers with their mip levels,
         * ~171 MB at 512 px), made the first time more than 128 skins are drawn in two frames;
         * until then nothing is held. Never after a first array of fewer layers (_lmSkinBankCan) */
        _lmSkinBankAdd() {
            var gl = this._lmSkinGl(), n = this.glSkinMaxLayers || 128, size = this.glSkinTexSize || 512, mips = this.glSkinMipLevels || 1;
            if (!gl || !this._lmSkinBankCan()) return false;
            var px: ReturnType<DrawRender['_lmPixiTexArray']> | null = null;
            try {
                /* a texture array source made by PixiJS, as the first one */
                px = this._lmPixiTexArray(size, size, n, mips);
                var tex = px.tex;
                if (!tex) throw new Error('second skin texture allocation failed');
                this._lmRawGlArrayInit(gl, tex, false, mips > 1);
                (this._lmSkinSrc as (LmPixiSource | null)[])[1] = px.src;
                this.glSkinArray2 = tex;
                return true;
            } catch (e) {
                try { if (px) px.src.destroy(); } catch (cleanup) { }
                /* a failure of a context lost meanwhile says nothing about memory: that generation
                 * ends, the restored one may try again (#74 PX-30); any other failure keeps it off */
                var lostNow = false;
                try { lostNow = this._lmRawGlLost(gl); } catch (lostError) { }
                if (!lostNow) this._lmSkinBankNo = true;
                return false;
            } finally { try { this._lmRawGlArrayUnbind(gl); } catch (cleanup) { } }
        },
        /* whether the second skin array can be made now (nothing is made here). The shaders take
         * layers from 128 on from it */
        _lmSkinBankCan() {
            var gl = this._lmSkinGl(true);
            return (this.glSkinMaxLayers || 128) === 128 && !!gl && !!this.glSkinArray && !this.glSkinArray2 && !this._lmSkinBankNo &&
                !this._lmRawGlLost(gl);
        },
        /* the texture array that holds skin layer l (layer l - 128 of the second one from 128 on);
         * null for anything but a whole layer of an array that exists (#74 PX-SKIN-BANK-RESIDENCY:
         * -1, 100000 or 128 without a second array are not written into the first one) */
        _lmSkinArrayOf(l) {
            var n = this.glSkinMaxLayers || 128;
            if (!Number.isInteger(l) || l < 0 || l >= 2 * n) return null;
            return (l < n ? this.glSkinArray : this.glSkinArray2) || null;
        },
        /* after a skin write: still the context generation, the first skin array and the layer's
         * array it began with, and the context not lost (#74 PX-STATIC-SKIN-OWNERSHIP D). Else the
         * maps describe other arrays now: the new keys are not published (and no newer ones dropped) */
        _lmSkinPutSame(gl, gen, base, dst, layer) {
            return gen === (this._lmGlGen || 0) && base === this.glSkinArray && dst === this._lmSkinArrayOf(layer) &&
                !this._lmRawGlLost(gl);
        },
        /* a layer is drawn in this frame: it is not reused before the frame after next */
        _lmSkinLayerUsed(layer) {
            lmSkinLayerTouch(this._glSkinLayers, layer, this._lmGlAge || 0);
        },
        /* The skin layer of the Dying Light virus picture (_lmDlVirus) for a virus of the cell
         * batch or the jelly batch, uploaded like a skin when it is not there yet, or -1 (not
         * loaded yet, or not uploadable: the virus is then drawn without it). The caller checks
         * glSkinArray afterwards, as after any skin upload. */
        _lmDlVirusLayer() {
            var key = _lmDlVirus, cache = application.customSkinsCache;
            if (!key || !cache) return -1;
            var layer = this.glSkinMap[key];
            if (layer === undefined) {
                var node = cache[key + '_cached'] || cache[key];
                if (node && !node._failed && (/** @type {number} */ ((node.naturalWidth) as number) > 0 || node.width > 0)) layer = this.uploadSkinTexture(key, node, false);
            }
            if (!(layer >= 0)) return -1;
            application._lmTouchSkin(key);
            this._lmSkinLayerUsed(layer);
            return layer;
        },
        /* reserve a layer for a new owner before writing into it: the layer now belongs to node
         * (looked up by keys); the skin that held it before loses only its own mappings (and is
         * uploaded again when next drawn). Callers publish the new URL / node mappings only after
         * the upload succeeded */
        _lmSkinLayerStore(layer, node, keys) {
            var owner = { node: typeof WeakRef === 'function' ? new WeakRef(node) : node, keys: keys.slice() };
            var old = lmSkinLayerTake(this._lmSkinLayers(), layer, owner, this._lmGlAge || 0);
            if (!old) return;
            var map = this.glSkinMap;
            if (map) {
                for (var i = 0; i < old.keys.length; i++) {
                    if (map[old.keys[i]] === layer) delete map[old.keys[i]];
                }
            }
            var oldNode = typeof WeakRef === 'function' && old.node instanceof WeakRef ? old.node.deref() : old.node;
            if (oldNode && this.glSkinNodeMap && this.glSkinNodeMap.get(oldNode) === layer) this.glSkinNodeMap.delete(oldNode);
        },
        /* another key (e.g. the same canvas under a second URL) now maps to layer */
        _lmSkinLayerKey(layer, key) {
            var st = this._glSkinLayers;
            var owner = st && layer >= 0 ? st.owner[layer] : null;
            if (owner && owner.keys.indexOf(key) < 0) owner.keys.push(key);
        },
        _lmSkinLayerOwned(layer, node, key) {
            var st = this._glSkinLayers;
            if (!st || !(layer >= 0) || layer >= st.max || layer !== Math.floor(layer)) return false;
            var owner = st.owner[layer];
            if (!owner || !owner.node) return false;
            var ref = owner.node;
            var current = typeof WeakRef === 'function' && ref instanceof WeakRef ? ref.deref() : ref;
            return current === node &&
                owner.keys.indexOf(key) >= 0 &&
                !!this.glSkinMap && this.glSkinMap[key] === layer &&
                !!this.glSkinNodeMap && this.glSkinNodeMap.get(node) === layer;
        },
        _lmPixiVideoCan() {
            var P = this._lmPixi;
            return !!(P && P['skins'] && !P.lost && this.glSkinArray &&
                this._lmSkinPut && defaultmapsettings.videoSkins && this._lmPixiActive());
        },
        _lmVideoCrop(w, h, cover, out) {
            if (!(w > 0 && h > 0 && Number.isFinite(w) && Number.isFinite(h))) return false;
            var sw = cover ? Math.min(w, h) : w, sh = cover ? Math.min(w, h) : h;
            out[0] = (w - sw) * 0.5;
            out[1] = (h - sh) * 0.5;
            out[2] = sw;
            out[3] = sh;
            return true;
        },
        /* The net playback count of a file-backed video (getVideoPlaybackQuality: totalVideoFrames
         * less droppedVideoFrames), a hint that its picture moved on while the decoded-frame serial
         * of its clock (_lmVideoSkins.frameClock) stayed the same; null for a stream (srcObject),
         * without the API, or for counters that are not whole numbers 0 <= dropped <= total. */
        _lmPixiVideoQuality(v: HTMLVideoElement): number | null {
            try {
                if (!v || v.srcObject || typeof v.getVideoPlaybackQuality !== 'function') return null;
                var q = v.getVideoPlaybackQuality();
                var t = q ? q.totalVideoFrames : NaN, d = q ? q.droppedVideoFrames : NaN;
                if (!Number.isSafeInteger(t) || !Number.isSafeInteger(d) || t < 0 || d < 0 || d > t) return null;
                return t - d;
            } catch (e) {
                return null;
            }
        },
        _lmPixiVideoSized(P, v, cover) {
            var sz = this.glSkinTexSize || 512;
            var crop = P.videoCrop || (P.videoCrop = new Float64Array(4));
            if (!this._lmVideoCrop(v.videoWidth, v.videoHeight, cover, crop)) return null;
            var cv = P.videoScratch;
            if (!cv) {
                /* a GPU canvas (no willReadFrequently: nothing reads its pixels back): the video
                 * frame stays on the GPU up to the layer upload (_lmSkinGpuPut); a CPU canvas made
                 * every frame a GPU -> CPU readback and an upload again */
                cv = P.videoScratch = document.createElement('canvas');
                cv._lmCtx = cv.getContext('2d');
            }
            if (!cv._lmCtx) {
                P.videoScratch = null;
                return null;
            }
            if (cv.width !== sz || cv.height !== sz) {
                cv.width = sz;
                cv.height = sz;
            }
            var c = cv._lmCtx;
            c.save();
            try {
                c.setTransform(1, 0, 0, 1, 0, 0);
                c.globalAlpha = 1;
                c.globalCompositeOperation = 'copy';
                c.drawImage(v, crop[0], crop[1], crop[2], crop[3], 0, 0, sz, sz);
            } catch (e) {
                P.videoScratch = null;
                return null;
            } finally {
                c.restore();
            }
            return cv;
        },
        _lmPixiVideoLayer(url, cell, forJelly) {
            if (!this._lmPixiVideoCan()) return -1;
            var P = this._lmPixi, lm = window.legendmod;
            if (!P || !lm || lm.gameMode === ':teams') return -1;
            if ((defaultmapsettings.jellyPhisycs || defaultmapsettings.cellPhysicsMode === 'liquid') && !forJelly) return -1;

            /* prepares the video only (#244): a layer asked for is no proof it is seen. A cell given a
             * layer (each return of one below goes through _lmVidShownMark) whose body is in the viewport
             * becomes a candidate; drawRender._lmVidShownFlush lets it be heard only if the batch kept it
             * with this layer (aborted, refused or not uploaded: nothing) */
            checkVideos(url, cell.targetNick, typeof lmMultiboxRingPlayer === 'function' ? lmMultiboxRingPlayer(cell) : undefined);
            var v = window.videoSkinPlayer && window.videoSkinPlayer[url];
            var cam = window.LmCameraSkins;
            if (cam && cam.isKey(url) && cam.element(url, true) !== v) return -1;
            if (!v || v.readyState < 2 || v.seeking || !(v.videoWidth > 0 && v.videoHeight > 0)) return -1;
            /* (#74 NV-V1 / #142) a layer holds the video at glSkinTexSize: only decline to the
             * ordered Canvas2D slot when BOTH screen size and the video's native resolution exceed
             * glSkinTexSize (otherwise the GPU layer already captures 100% of source pixels). */
            var texSz = this.glSkinTexSize || 512;
            var onScreen = 2 * (+cell.size) * (this.scale || 1) * (this.dpr || 1);
            var nativeW = defaultmapsettings.videoDestorted ? Math.max(v.videoWidth, v.videoHeight) : Math.min(v.videoWidth, v.videoHeight);
            if (Number.isFinite(onScreen) && onScreen > texSz && nativeW > texSz) return -1;

            var gen = this._lmGlGen || 0, arr = this.glSkinArray;
            var cover = !!defaultmapsettings.videoDestorted;
            var M = P.videoLayers || (P.videoLayers = new WeakMap());
            var e = M.get(v);
            if (!e || e.gen !== gen || e.arr !== arr || e.url !== url) {
                e = {
                    gen: gen, arr: arr, url: url, layer: -1,
                    valid: false, pending: null, retryAt: 0,
                    failSrc: '', failCover: false,
                    src: '', w: 0, h: 0, cover: false,
                    clock: null, clockEpoch: 0, frameKind: '', stamp: -1, uploadedAt: 0,
                    quality: null, qFrame: -1, qSeen: null
                };
                M.set(v, e);
            }
            var src = v.currentSrc || v.src || '', w = v.videoWidth, h = v.videoHeight;
            var owns = e.valid && this._lmSkinLayerOwned(e.layer, v, url);
            var compatible = owns && e.src === src && e.w === w && e.h === h && e.cover === cover;
            if (owns) this._lmSkinLayerUsed(e.layer);

            var clock = typeof _lmVideoSkins !== 'undefined' && _lmVideoSkins && typeof _lmVideoSkins.frameClock === 'function'
                ? _lmVideoSkins.frameClock(url, v) : null;
            var kind = clock && clock.presented ? 'decoded' : 'time';
            var stamp = clock && clock.presented ? clock.serial : v.currentTime;
            /* the clock's seek epoch (seeking / emptied raise it): a layer of an older epoch is not served */
            var epoch = clock ? clock.epoch || 0 : 0;
            if (compatible && e.clock === clock && e.clockEpoch === epoch && e.frameKind === kind && e.stamp === stamp) {
                /* (#74 freshness) the same serial, but the net playback count changed (or fell) since
                 * the upload: the picture moved on, refresh it. Read once per element and frame; an
                 * unknown count on either side keeps the layer */
                var f = this._lmGlAge || 0;
                if (e.qFrame !== f) {
                    e.qFrame = f;
                    e.qSeen = this._lmPixiVideoQuality(v);
                }
                if (e.qSeen == null || e.quality == null || e.qSeen === e.quality) return this._lmVidShownMark(cell, url, e.layer);
            }

            var at = lmClockMs();
            var usable = compatible && e.clock === clock && e.clockEpoch === epoch && at - e.uploadedAt <= 250;
            if (e.failSrc === src && e.failCover === cover && at < e.retryAt) return this._lmVidShownMark(cell, url, usable ? e.layer : -1);

            var j = e.pending;
            if (!j) {
                if (!this._lmSkinQueueRoom(!!(cell.isPlayerCell || cell.isPlayerCellMulti), true))
                    return this._lmVidShownMark(cell, url, usable ? e.layer : -1);
                j = e.pending = {
                    video: true, node: v, keys: [], gen: gen, arr: arr,
                    url: url, e: e, P: P, seen: 0, wall: 0,
                    bytes: 0, bmp: null, sync: false, clip: false,
                    own: false, src: '', w: 0, h: 0, cover: false
                };
                (this._lmSkinReady || (this._lmSkinReady = [])).push(j);
            }
            j.seen = this._lmGlAge || 0;
            j.wall = at;
            j.src = src; j.w = w; j.h = h; j.cover = cover;
            this._lmScheduleSkinUploads();
            return this._lmVidShownMark(cell, url, usable ? e.layer : -1);
        },
        _lmVideoJobCurrent(j) {
            var P = this._lmPixi, v = /** @type {HTMLVideoElement} */ ((j.node) as HTMLVideoElement);
            var cam = window.LmCameraSkins;
            if (j.url && cam && cam.isKey(j.url) && cam.element(j.url, true) !== v) return false;
            return !!(P && P === j.P && this._lmPixiVideoCan() &&
                j.gen === (this._lmGlGen || 0) && j.arr === this.glSkinArray &&
                P.videoLayers && P.videoLayers.get(v) === j.e &&
                window.videoSkinPlayer && j.url && window.videoSkinPlayer[j.url] === v &&
                lmClockMs() - (j.wall || 0) <= 500 &&
                v.readyState >= 2 && !v.seeking &&
                j.src === (v.currentSrc || v.src || '') &&
                j.w === v.videoWidth && j.h === v.videoHeight &&
                j.cover === !!defaultmapsettings.videoDestorted);
        },
        _lmUploadVideoJob(j) {
            var e = j.e, v = /** @type {HTMLVideoElement} */ ((j.node) as HTMLVideoElement), P = j.P, url = j.url;
            if (!e || !P || !url || e.pending !== j) return;
            this._lmDropSkinJob(j);
            if (!this._lmVideoJobCurrent(j)) return;
            var clock = typeof _lmVideoSkins !== 'undefined' && _lmVideoSkins && typeof _lmVideoSkins.frameClock === 'function'
                ? _lmVideoSkins.frameClock(url, v) : null;
            var kind = clock && clock.presented ? 'decoded' : 'time';
            var stamp = clock && clock.presented ? clock.serial : v.currentTime;
            var epoch = clock ? clock.epoch || 0 : 0;
            var owns = e.valid && this._lmSkinLayerOwned(e.layer, v, url);
            var compatible = owns && e.src === j.src && e.w === j.w && e.h === j.h && e.cover === j.cover;
            /* the net playback count right before the picture is taken (_lmPixiVideoSized draws the
             * frame that _lmSkinGpuPut uploads); kept only once the upload succeeded */
            var quality = this._lmPixiVideoQuality(v);
            if (compatible && e.clock === clock && e.clockEpoch === epoch && e.frameKind === kind && e.stamp === stamp &&
                (quality == null || e.quality == null || quality === e.quality)) return;
            var layer = owns ? e.layer : -1, writing = false;
            try {
                var cv = this._lmPixiVideoSized(P, v, !!j.cover);
                if (!cv) throw new Error('video raster unavailable');
                if (!this._lmVideoJobCurrent(j)) return;
                if (!owns) {
                    layer = this._lmSkinLayerFree();
                    if (!this._lmSkinArrayOf(layer)) return;
                    this._lmSkinLayerStore(layer, v, [url]);
                }
                if (!this._lmVideoJobCurrent(j)) return;
                writing = true;
                if (!this._lmSkinGpuPut(/** @type {LmSkinNode} */ ((/** @type {unknown} */ (((cv)) as unknown)) as LmSkinNode), layer, true)) {
                    throw new Error('video texture upload unavailable');
                }
                var gl = this._lmSkinGl(true);
                if (!gl || this._lmRawGlLost(gl) || !this._lmVideoJobCurrent(j)) {
                    throw new Error('video upload context changed');
                }
                if (!this.glSkinMap) this.glSkinMap = {};
                if (!this.glSkinNodeMap) this.glSkinNodeMap = new WeakMap();
                this.glSkinMap[url] = layer;
                this.glSkinNodeMap.set(v, layer);
                this._lmSkinLayerUsed(layer);
                e.layer = layer; e.valid = true;
                e.src = j.src || ''; e.w = j.w || 0; e.h = j.h || 0; e.cover = !!j.cover;
                e.clock = clock; e.clockEpoch = epoch; e.frameKind = kind; e.stamp = stamp;
                e.quality = quality;
                /* a count read earlier this frame is stale once this picture is taken */
                if (e.qFrame === (this._lmGlAge || 0) && e.qSeen !== quality) { e.qFrame = -1; e.qSeen = null; }
                e.uploadedAt = lmClockMs();
                e.retryAt = 0;
            } catch (err) {
                if (writing) {
                    e.valid = false;
                    e.layer = -1;
                    if (this._lmPixi === P && j.gen === (this._lmGlGen || 0) && j.arr === this.glSkinArray) {
                        var st = this._glSkinLayers;
                        var owner = st && layer >= 0 ? st.owner[layer] : null;
                        var node = owner && owner.node;
                        if (typeof WeakRef === 'function' && node instanceof WeakRef) node = node.deref() || null;
                        if (node === v && owner && owner.keys.indexOf(url) >= 0) {
                            if (this.glSkinMap && this.glSkinMap[url] === layer) delete this.glSkinMap[url];
                            if (this.glSkinNodeMap && this.glSkinNodeMap.get(v) === layer) this.glSkinNodeMap.delete(v);
                        }
                    }
                }
                e.failSrc = j.src || ''; e.failCover = !!j.cover;
                e.retryAt = lmClockMs() + 1000;
                P.videoScratch = null;
                this._lmSkinGpuScratch = null;
            }
        },
    });
    window._lmCore_render_pixi_skin_gpu = true;
})();
