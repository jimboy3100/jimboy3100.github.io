// @ts-check
/* app-skin-jobs.js — The skin jobs: queue, decode scheduling, the CPU skin canvases and cache, the
 * active-key protection (checkgraphics .. _lmActiveSkinKeys).
 * Moved unchanged out of LMexpress/engine/core/app/app-skins.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-skins.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    const lmFinishedGameSkinCanvases = new WeakSet<HTMLCanvasElement>();

    window._lmMergeDescriptors(application, {
        checkgraphics() {
            if (defaultSettings.graphics === "high") {
                application.graphics = 1
            } else if (defaultSettings.graphics === "medium") {
                application.graphics = 2
            } else if (defaultSettings.graphics === "low") {
                application.graphics = 4
            } else if (defaultSettings.graphics === "very_low") {
                application.graphics = 8
            }
        },
        /*
         * A skin image finished loading (or came from _skinMemoryCache): queue it for its
         * canvases (lmSkinJobPick / lmSkinJobsRun). image.decode() first decodes it off the
         * main thread where the browser can, so the drawImage calls in cacheSkin do not; at most
         * _lmSkinDecodeMax decodes run at once (on-screen skins start first). One job per URL;
         * the URL stays in _pendingSkinLoads until _lmSkinJobRun. Past _lmSkinJobMax waiting
         * jobs the least recently asked-for ones that are not on screen are dropped, past twice
         * that also on-screen ones not asked for in this frame (lmSkinJobDrop, on every new job
         * and every queue frame): their image stays in _skinMemoryCache, so asking again needs
         * no download.
         * A decode that has not settled after _lmSkinDecodeMs gives its slot back and its job goes to
         * the canvases (drawImage decodes it there); after that first miss no decode() is started
         * again in this session (#74 PX-SKIN-MEMORY-BOUNDS: a decode cannot be cancelled, so
         * stuck ones are not retried): waiting and new jobs go to the canvases.
         * _lmSkinDecodeLive counts the decode() calls that have not settled yet, also after their
         * deadline (at most _lmSkinDecodeMax).
         */
        _lmSkinJobMax: 96,
        _lmSkinDecodeMax: 6,
        _lmSkinDecodeMs: 8000,
        _lmSkinJobAdd(img, url, imageObj, animated, isPriority, want) {
            var map = this._lmSkinJobMap || (this._lmSkinJobMap = new Map());
            var had = map.get(url);
            if (had) {
                /* one job per URL: canvases asked for while it waits are made by it too (#74
                 * PX-SKIN-VARIANT-DEMAND: the demand is merged), and that ask makes it go first */
                if (want) {
                    had.want = (had.want || this._lmSkinWantOf(had.animated)) | want;
                    if (animated === true) had.animated = true;
                    if (isPriority) had.seen = Date.now();
                }
                return;
            }
            var job = { img: img, url: url, obj: imageObj, animated: animated, want: want || 0, seen: isPriority ? Date.now() : 0 };
            map.set(url, job);
            var wait = this._lmSkinDecodeWait || (this._lmSkinDecodeWait = []);
            var jobs = this._lmSkinJobs || (this._lmSkinJobs = []);
            if (imageObj && typeof imageObj.decode === 'function' && !this._lmSkinDecodeOff) wait.push(job);
            else jobs.push(job);
            this._lmSkinJobTrim();
            this._lmSkinDecodeNext();
            if (jobs.length) this._lmSkinJobsSchedule();
        },
        _lmSkinJobTrim() {
            var wait = this._lmSkinDecodeWait || [], jobs = this._lmSkinJobs || [];
            if (wait.length + jobs.length <= this._lmSkinJobMax) return;
            var drop = lmSkinJobDrop(wait.concat(jobs), Date.now(), 1000, this._lmSkinJobMax, this._lmSkinJobMax * 2, 50);
            for (var i = 0; i < drop.length; i++) this._lmSkinJobDropOne(drop[i]);
        },
        _lmSkinJobDropOne(job) {
            var k = this._lmSkinDecodeWait.indexOf(job);
            if (k >= 0) this._lmSkinDecodeWait.splice(k, 1);
            k = this._lmSkinJobs.indexOf(job);
            if (k >= 0) this._lmSkinJobs.splice(k, 1);
            if (this._lmSkinJobMap.get(job.url) === job) {
                this._lmSkinJobMap.delete(job.url);
                if (this._pendingSkinLoads) this._pendingSkinLoads.delete(job.url);
            }
        },
        _lmSkinDecodeNext() {
            var wait = this._lmSkinDecodeWait;
            var self = this;
            /* no more decodes in this session: the waiting jobs their URL still owns go to the canvases */
            if (this._lmSkinDecodeOff) {
                if (!wait || !wait.length) return;
                var moved = wait.splice(0, wait.length);
                for (var m = 0; m < moved.length; m++) {
                    if (this._lmSkinJobMap && this._lmSkinJobMap.get(moved[m].url) === moved[m]) this._lmSkinJobs.push(moved[m]);
                }
                if (this._lmSkinJobs.length) this._lmSkinJobsSchedule();
                return;
            }
            while (wait && wait.length && (this._lmSkinDecoding || 0) < this._lmSkinDecodeMax) {
                var job = wait.splice(lmSkinJobPick(wait, Date.now(), 1000), 1)[0];
                /* a waiting job its URL no longer owns (#74 PX-CPU-SKIN-IDENTITY): skipped, no decode slot */
                if (!this._lmSkinJobMap || this._lmSkinJobMap.get(job.url) !== job) continue;
                /* the slot is taken before decode() runs; a decode that throws or gives no promise
                 * gives it back at once */
                this._lmSkinDecoding = (this._lmSkinDecoding || 0) + 1;
                this._lmSkinDecodeLive = (this._lmSkinDecodeLive || 0) + 1;
                var p: unknown = null, then: unknown = null;
                try {
                    p = job.obj.decode();
                    then = p && (p as PromiseLike<void>).then;
                } catch (e) { then = null; }
                if (typeof then !== 'function') {
                    this._lmSkinDecoding--;
                    this._lmSkinDecodeLive = (this._lmSkinDecodeLive || 1) - 1;
                    this._lmSkinJobs.push(job);
                    this._lmSkinJobsSchedule();
                    continue;
                }
                (function (pr: PromiseLike<void>, then: PromiseLike<void>['then'], j: LmAppSkinJob) {
                    /* st.j is let go when the job ends: a decode that never settles keeps no job or image */
                    var st: { j: LmAppSkinJob | null; timer: ReturnType<typeof setTimeout> | null; settled: boolean } = { j: j, timer: null, settled: false };
                    /* the job's end, once: at its settling or at its deadline (late: the breaker) */
                    var end = function (late: boolean) {
                        var job = st.j;
                        if (!job) return;
                        st.j = null;
                        if (st.timer !== null) clearTimeout(st.timer);
                        st.timer = null;
                        self._lmSkinDecoding--;
                        if (late) self._lmSkinDecodeOff = true;
                        try {
                            /* still wanted (not dropped meanwhile) */
                            if (self._lmSkinJobMap && self._lmSkinJobMap.get(job.url) === job) {
                                self._lmSkinJobs.push(job);
                                self._lmSkinJobsSchedule();
                            }
                        } finally {
                            /* the next waiting decode starts (or, after a deadline, goes to the
                             * canvases) even when scheduling threw */
                            self._lmSkinDecodeNext();
                        }
                    };
                    /* the native decode settled (also after its deadline): counted once */
                    var settle = function () {
                        if (st.settled) return;
                        st.settled = true;
                        self._lmSkinDecodeLive = (self._lmSkinDecodeLive || 1) - 1;
                        end(false);
                    };
                    st.timer = setTimeout(function () { end(true); }, self._lmSkinDecodeMs);
                    try {
                        then.call(pr, settle, settle);
                    } catch (e) {
                        settle();
                    }
                })(p as PromiseLike<void>, then as PromiseLike<void>['then'], job);
            }
        },
        /* 4 ms of canvases per frame, shared with the GPU skin uploads (lmSkinSlack) */
        _lmSkinJobsSchedule() {
            if (this._lmSkinJobRaf) return;
            var self = this;
            /* made once (no new functions in every frame while canvases wait) */
            var run = this._lmSkinJobRunFn || (this._lmSkinJobRunFn = function (job) {
                self._lmSkinJobRun(job);
            });
            var tick = this._lmSkinJobTick || (this._lmSkinJobTick = function (stamp) {
                self._lmSkinJobRaf = 0;
                /* a throw of the trim or the run still asks for the next frame (or timer) while
                 * jobs wait (#74 PX-SKIN-SCHEDULER); the error itself is not caught */
                try {
                    /* jobs age while they wait: the cap is applied again here, not only on new jobs */
                    self._lmSkinJobTrim();
                    var jobs = self._lmSkinJobs || [];
                    var lane = self._lmSkinJobLane || (self._lmSkinJobLane = { starved: false });
                    self._lmSkinJobMs = lmSkinJobsRun(jobs, 4, self._lmSkinJobMs || 0, lmClockMs, Date.now(), 1000, run, lmSkinSlack(), stamp, lane);
                } finally {
                    if ((self._lmSkinJobs || []).length) self._lmSkinJobsSchedule();
                }
            });
            /* a hidden tab gets no animation frames: skins still finish there (timers). A frame
             * asked for just before the tab was hidden is swapped for a timer (visibilitychange). */
            var hidden = typeof document !== 'undefined' && document.hidden;
            if (!this._lmSkinVisHook && typeof document !== 'undefined' && document.addEventListener) {
                this._lmSkinVisHook = true;
                document.addEventListener('visibilitychange', function () {
                    if (document.hidden && self._lmSkinJobRaf && self._lmSkinJobRafKind === 'raf') {
                        if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(self._lmSkinJobRaf);
                        self._lmSkinJobRaf = 0;
                        self._lmSkinJobsSchedule();
                    }
                });
            }
            if (!hidden && typeof requestAnimationFrame === 'function') {
                this._lmSkinJobRafKind = 'raf';
                this._lmSkinJobRaf = requestAnimationFrame(tick);
            } else {
                this._lmSkinJobRafKind = 'timer';
                this._lmSkinJobRaf = setTimeout(tick, 16);
            }
        },
        /* what processOnLoad did right away before: publish the image, then its canvases */
        _lmSkinJobRun(job) {
            var url = job.url, img = job.img;
            if (this._lmSkinJobMap) {
                if (this._lmSkinJobMap.get(url) !== job) return;
                this._lmSkinJobMap.delete(url);
            }
            if (this._pendingSkinLoads) this._pendingSkinLoads.delete(url);
            var own = !!img && img === this.customSkinsCache;
            if (img) {
                img[url] = job.obj;
                if (own) this._lmTouchSkin(url);
            }
            /* the cache trim runs after the canvases exist, so it counts their bytes (#74
             * PX-SKIN-MEMORY-BOUNDS), also when making them threw */
            try {
                this._lmSkinCanvases(url, job.animated, job.want);
            } finally {
                if (own) this._lmTrimSkinCache();
            }
        },
        /* what a finished download of each kind makes (bits of lmSkinWant): the whole picture for
         * 'animatedSkins', the badge for 'fbSkin', else a cell's first frame. The 64 px thumbnail is
         * made only when asked for (_lmSkinThumb, #74 PX-SKIN-VARIANT-DEMAND 3), the second frame of
         * a 2-frame sheet only when a cell draws it (_lmSkinFrameNeed, 5). */
        _lmSkinWantOf(animated) {
            if (animated === "animatedSkins") return lmSkinWant['legacy-whole'];
            if (animated === "fbSkin") return lmSkinWant.badge;
            return lmSkinWant['cell-first'];
        },
        /* the canvases of url a job makes: want (bits of lmSkinWant), 0 what its kind makes (_lmSkinWantOf) */
        _lmSkinCanvases(url, animated, want) {
            var w = want || this._lmSkinWantOf(animated);
            if (w & lmSkinWant['legacy-whole']) {
                this.cacheQueueSkinAnimated.push(url);
                if (this.cacheQueueSkinAnimated.length === 1) this.cacheSkinAnimated(this.customSkinsCache, animated);
            }
            if (w & lmSkinWant['cell-first']) {
                this.cacheQueue.push(url);
                if (this.cacheQueue.length === 1) this.cacheSkin(this.customSkinsCache, animated);
            }
            if (w & lmSkinWant['cell-second']) {
                this.cacheQueue3.push(url);
                if (this.cacheQueue3.length === 1) this.cacheSkin3(this.customSkinsCache);
            }
            if (w & lmSkinWant.thumbnail) {
                this.cacheQueue2.push(url);
                if (this.cacheQueue2.length === 1) this.cacheSkin2(this.customSkinsCache);
            }
            if (w & lmSkinWant.badge) {
                this.cacheQueue4.push(url);
                if (this.cacheQueue4.length === 1) this.cacheSkin4(this.customSkinsCache);
            }
        },
        /* #80 I1-I3 + X2: shared circle-cropped game skin cache & optional GPU upload for cacheSkin / cacheSkin3 */
        _lmCacheGameSkin(queueKey, purpose, animated) {
            var queue;
            while ((queue = queueKey === 'cacheQueue3' ? this.cacheQueue3 : this.cacheQueue) && 0 !== queue.length) {
                var e = queue.shift();
                /* (a canvas made at another graphics size is made again: _lmBuildSkinRaster) */
                /* a 2-frame sheet is animated === true (loadSkin): a merged job of another kind
                 * ('fbSkin', 'animatedSkins') of a square picture makes its whole picture */
                if (e) this._lmBuildSkinRaster(e, purpose, animated === true, purpose === 'cell-second' ? e + lmSkinSuffix[purpose] : e);
            }
        },
        /*
         * The semantic variant of a skin canvas (#74 PX-SKIN-VARIANT-DEMAND 2): purpose, the picture,
         * the part of it drawn, the size and the quality revision, for the canvas (_lmBuildSkinRaster)
         * and for the GPU upload, which decodes that part of the picture itself. The parts: the first /
         * second half of a 2-frame sheet for a cell's first / second frame (the second is only made of
         * a sheet), the first half for the thumbnail of a picture >= 1.5 x as wide as high, else the
         * whole picture. rev: the graphics size it follows (a canvas made at another one is made
         * again); 0 for the fixed 64 px thumbnail.
         */
        _lmSkinVariantOf(src, purpose, depth, sheet) {
            var w = src.width || depth, h = src.height || depth;
            var crop: [number, number, number, number] | null = null;
            if (purpose === 'cell-second') crop = [w / 2, 0, w / 2, h];
            else if (purpose === 'cell-first' && sheet || purpose === 'thumbnail' && w >= 1.5 * h) crop = [0, 0, w / 2, h];
            /* u: the picture's address now (an image's; '' for a canvas or video): what the canvas is drawn from
             * (drawRender._lmMkClean asks that picture for the canvas while it keeps this address) */
            var u = typeof HTMLImageElement === 'function' && src instanceof HTMLImageElement ? src.currentSrc || src.src || '' : '';
            return { purpose: purpose, src: src, crop: crop, depth: depth, rev: purpose === 'thumbnail' ? 0 : depth, sheet: !!sheet, u: u };
        },
        /*
         * One skin canvas of customSkinsCache[e + its suffix] (#74 PX-SKIN-RASTER-PUBLICATION): made and
         * drawn inside one try, published only when the source picture exists, was drawn and is
         * still customSkinsCache[e] (a failed one stays absent: getCachedSkin falls back to the
         * source as for a canvas not made yet). The optional GPU upload (uploadKey) runs after it in
         * its own try: its failure keeps the drawn canvas. purpose and sheet (src is a 2-frame
         * sheet) give its variant (_lmSkinVariantOf, kept as cv._lmVariant); the cell frames are game
         * skins (_lmCircle, _lmDrawn); the GPU upload reads its picture and part from the variant.
         * Its size: the graphics size (_lmSkinDepth) or 64 for the thumbnail, read inside the try, so
         * a throw there or a size that is not a finite positive number publishes nothing and the
         * queue goes on (#74 PX-SKIN-RASTER-PUBLICATION). A canvas of another quality revision (made
         * at another graphics size) or of another picture is made again, and replaced only once the
         * new one is drawn (#74 PX-SKIN-VARIANT-DEMAND A); a fixed-size one (the thumbnail) is kept.
         */
        _lmBuildSkinRaster(e, purpose, sheet, uploadKey) {
            var cache = this.customSkinsCache, key = e + lmSkinSuffix[purpose];
            if (!e) return;
            var old = cache[key], ov = old ? old._lmVariant : undefined;
            if (old && (!ov || !ov.rev)) return;
            var src = cache[e];
            if (!src || src._failed) return;
            var cv;
            try {
                var depth = purpose === 'thumbnail' ? 64 : this._lmSkinDepth();
                if (!(typeof depth === 'number' && isFinite(depth) && depth > 0)) return;
                if (ov && ov.rev === depth && ov.src === src) return;
                cv = this._lmSkinCircle(depth);
                var ctx = cv.getContext("2d");
                if (!ctx) return;
                var v = this._lmSkinVariantOf(src, purpose, depth, sheet), r = v.crop;
                if (r) {
                    ctx.drawImage(src, r[0], r[1], r[2], r[3], 0, 0, depth, depth);
                } else {
                    ctx.drawImage(src, 0, 0, depth, depth);
                }
                /* replaced while it was drawn: not published under the new source */
                if (cache[e] !== src) return;
                cv._lmVariant = v;
                if (purpose === 'cell-first' || purpose === 'cell-second') {
                    cv._lmCircle = true; /* already cut to a circle: no clip needed when drawn */
                    cv._lmDrawn = (cv._lmDrawn || 0) + 1;
                    lmFinishedGameSkinCanvases.add(cv);
                }
                cache[key] = cv;
            } catch (error) {
                return;
            }
            /* Upload to the GPU skin array right away only while the WebGL cell scene is
             * in use (it uploads any missing skin itself on first draw). Otherwise every
             * loaded skin cost a 512 px resize + texture upload (50-60 ms long tasks). */
            if (uploadKey) {
                try {
                    var dr = window.drawRender;
                    if (dr && dr.uploadSkinTexture) {
                        var sceneDt = Date.now() - (dr._lmGlSceneAt || 0);
                        if (sceneDt >= 0 && sceneDt < 5000) dr.uploadSkinTexture(uploadKey, cv);
                    }
                } catch (upErr) { /* the CPU canvas stays */ }
            }
        },
        /* a finished game skin canvas made elsewhere (an animated skin's frame, modules/skins/gif-skins.js):
         * already cut to the circle, drawn once, as _lmBuildSkinRaster marks its cell canvases */
        _lmMarkGameSkin(cv: LmAppSkinCanvas): void {
            cv._lmCircle = true;
            cv._lmDrawn = (cv._lmDrawn || 0) + 1;
            lmFinishedGameSkinCanvases.add(cv);
        },
        _lmIsFinishedGameSkin(src) {
            return typeof HTMLCanvasElement === 'function' &&
                src instanceof HTMLCanvasElement &&
                lmFinishedGameSkinCanvases.has(src);
        },
        cacheSkin(_skinCache, animated) {
            this._lmCacheGameSkin('cacheQueue', 'cell-first', animated);
        },
        cacheSkin2(_skinCache) {
            while (0 !== this.cacheQueue2.length) {
                var e = this.cacheQueue2.shift();
                /* 2-frame sheets (width >= 1.5 x height, as in processOnLoad): first frame only */
                if (e) this._lmBuildSkinRaster(e, 'thumbnail', false, null);
            }
        },
        cacheSkin3(_skinCache) {
            this._lmCacheGameSkin('cacheQueue3', 'cell-second', true);
        },
        cacheSkin4(_skinCache) {
            /* fbSkin pictures are square (never 2-frame sheets): the whole image */
            this._lmCacheWholeSkin(this.cacheQueue4, 'badge');
        },
        cacheSkinAnimated(_skinCache, _animated) {
            this._lmCacheWholeSkin(this.cacheQueueSkinAnimated, 'legacy-whole');
        },
        /* the whole picture in a circle canvas, kept as url + the purpose's suffix (cacheSkin4, cacheSkinAnimated) */
        _lmCacheWholeSkin(queue, purpose) {
            while (0 !== queue.length) {
                var e = queue.shift();
                if (e) this._lmBuildSkinRaster(e, purpose, false, null);
            }
        },
        /* the skin canvas size now, kept per graphics value (one property read per skin lookup);
         * force: read again (changeGraphics). 0 when it cannot be read. */
        _lmSkinDepthNow(force) {
            var g = defaultSettings.graphics;
            if (force || this._lmSkinDepthV === undefined || this._lmSkinDepthG !== g) {
                var d = 0;
                try { d = this._lmSkinDepth(); } catch (e) { d = 0; }
                this._lmSkinDepthG = g;
                this._lmSkinDepthV = typeof d === 'number' && isFinite(d) && d > 0 ? d : 0;
            }
            return this._lmSkinDepthV;
        },
        /*
         * A skin canvas looked up for drawing (raster, a canvas of url) of another quality revision:
         * made at another graphics size (#74 PX-SKIN-VARIANT-DEMAND A); a canvas of the current size
         * or of a fixed one (the thumbnail) asks nothing. Its URL's canvases of its kind (its variant:
         * a cell's frames of a sheet or not, the badge, the whole picture) are made again through the
         * skin job queue (the frame budget, as a finished download; no download), once per canvas
         * and size. The old canvas is drawn until the new one is published. A job of the URL that
         * waits (it may make other canvases only, e.g. the badge) makes this one too (the demand is
         * merged), so a shared URL's game skin and badge are both made again. Asked once: while its
         * job waits, each look-up marks it asked for now (a draw's ask keeps a waiting job, which the
         * job cap drops past a second unasked); a job dropped or one that made nothing is asked
         * again after 30 s (it stayed at the old size for the session).
         */
        _lmSkinRedepth(url, raster) {
            var v = raster._lmVariant;
            if (!v || !v.rev) return;
            var d = this._lmSkinDepthNow();
            if (!d || v.rev === d) return;
            var now = Date.now();
            if (raster._lmDepthAsk === d) {
                var waiting = this._lmSkinJobMap ? this._lmSkinJobMap.get(url) : undefined;
                if (waiting) {
                    waiting.seen = now;
                    return;
                }
                var askAge = now - (raster._lmDepthAskAt || 0);
                if (askAge >= 0 && askAge < 30000) return;
            }
            var src = this.customSkinsCache[url];
            if (!src || src._failed) return;
            raster._lmDepthAsk = d;
            raster._lmDepthAskAt = now;
            var animated: LmSkinAnim = v.purpose === 'badge' ? 'fbSkin' : v.purpose === 'legacy-whole' ? 'animatedSkins' : v.sheet ? true : undefined;
            this._lmSkinJobAdd(this.customSkinsCache, url, /** @type {LmSkinImage} */ ((src) as LmSkinImage), animated, true, lmSkinWant[v.purpose]);
        },
        /*
         * What the frame of url a cell draws needs (#74 PX-SKIN-VARIANT-DEMAND 2; drawRender._lmSkinFrame,
         * the one frame lookup of Canvas2D and both PixiJS packers; node: its picture): a canvas of
         * another graphics size is made again (_lmSkinRedepth; the old one is drawn meanwhile).
         * second: the cell draws the second frame of the sheet now (or within 2 s), which is not made
         * yet; it is made then, from the first frame's picture (#74 PX-SKIN-VARIANT-DEMAND 5: a skin
         * that is not a sheet, or a sheet no cell shows in its second frame, never makes it).
         * node the loaded picture itself (no cell canvas of it, e.g. its job was dropped while an
         * Image placeholder kept it published): a sheet's cell canvases are asked for (a sheet's
         * whole picture is not drawn; any other picture is drawn as it is, as before).
         */
        _lmSkinFrameNeed(url, node, second) {
            var v = node ? node._lmVariant : undefined;
            if (!v) {
                if (node && node === this.customSkinsCache[url] && (node.naturalWidth || node.width || 0) >= 1.5 * (node.naturalHeight || node.height || 0)) this._lmSkinVariantAsk(url, 'cell-first');
                return;
            }
            this._lmSkinRedepth(url, /** @type {LmAppSkinCanvas} */ ((node) as LmAppSkinCanvas));
            if (second && v.sheet && v.purpose === 'cell-first') this._lmSkinVariantAsk(url, 'cell-second');
        },
        /*
         * A canvas of url is wanted (purpose: which) while its picture is loaded without it, e.g. a
         * Facebook badge (_cached4) of a picture loaded as a cell skin (#74 PX-SKIN-VARIANT-DEMAND B)
         * or the thumbnail asked for (3): made from that picture through the job queue, no download;
         * a job of the URL that waits makes it too (the demand is merged). Asked again at most every
         * 30 s per picture and purpose (a canvas that cannot be drawn is not tried in every frame); a
         * new picture of the URL is asked at once.
         */
        _lmSkinVariantAsk(url, purpose) {
            var cache = this.customSkinsCache, src = cache[url];
            if (!src || src._failed) return;
            /* its download is still running: asked again after it */
            if (this._pendingSkinLoads && this._pendingSkinLoads.has(url)) return;
            var asked = this._lmSkinVarAsked || (this._lmSkinVarAsked = new WeakMap<object, Record<string, number>>());
            var mark = asked.get(src), now = Date.now();
            var at = mark ? mark[purpose] : undefined;
            if (at !== undefined && now - at >= 0 && now - at < 30000) return;
            if (!mark) asked.set(src, mark = {});
            mark[purpose] = now;
            /* the cell frames are asked only of a 2-frame sheet (_lmSkinFrameNeed): animated true */
            this._lmSkinJobAdd(cache, url, /** @type {LmSkinImage} */ ((src) as LmSkinImage), purpose === 'badge' ? 'fbSkin' : purpose === 'cell-second' || purpose === 'cell-first' ? true : undefined, true, lmSkinWant[purpose]);
        },
        /* skin canvas size: 512 px divided by the graphics quality */
        _lmSkinDepth() {
            var depth = 512;
            this.checkgraphics();
            if (application.graphics) {
                depth = depth / application.graphics;
            }
            return depth;
        },
        /* a depth x depth canvas cut to a circle (every skin canvas) */
        _lmSkinCircle(depth) {
            var i = document.createElement("canvas");
            i.width = depth;
            i.height = depth;
            var sCtx = /** @type {CanvasRenderingContext2D} */ ((i.getContext("2d")) as CanvasRenderingContext2D); /* a new canvas */
            /* the picture is drawn into it scaled (a 1024 px picture into 128-512, every one into 64 for
             * cacheSkin2): the default 'low' is plain bilinear, jagged and grainy past 2x; 'high' as the
             * WebGL upload's createImageBitmap resize (resizeQuality 'high') */
            sCtx.imageSmoothingQuality = "high";
            sCtx.beginPath();
            sCtx.arc(depth / 2, depth / 2, depth / 2, 0, 2 * Math.PI, false);
            sCtx.clip();
            return i;
        },
        /*
         * customSkinsCache keeps the image plus up to four 512 px canvases per URL and
         * nothing removed them, so long sessions grew without bound (_skinMemoryCache's
         * 2000 cap freed nothing: the same objects stayed referenced here). Every use
         * (getCachedSkin, the WebGL skin paths, a finished load) stamps the URL. After each
         * load, past _lmSkinCacheMax URLs that hold an image or canvas, or past the decoded
         * byte budget (lmSkinByteBudget), the least recently used ones not drawn in the last
         * second are dropped with their canvases and reload on their next use (see
         * lmSkinCachePickEvict). Stamps of URLs that hold nothing (failed or not loaded yet)
         * are not counted and are forgotten after a minute. WebGL layers are managed
         * separately (lmSkinLayerPick): a dropped skin's layer is reused when needed.
         */
        _lmSkinCacheMax: 400,
        _lmTouchSkin(url) {
            if (!url) return;
            if (!this._lmSkinUse) this._lmSkinUse = new Map();
            /* frame start time while a frame is drawn (set/cleared around renderFrame):
             * one Date.now() per frame instead of one per skinned cell */
            this._lmSkinUse.set(url, this._lmTouchNow || Date.now());
        },
        /*
         * The cache keys of the skins our players are assigned: P1's profile skin and the
         * profile skin of every multibox unit (window.spects, player true; Full Map tiles show
         * other players' cells, which are kept by being drawn). An off-screen unit draws
         * nothing, so the touch stamps alone let its skin go: it came back in view skinless
         * until it was read and uploaded again. The cache trim (_lmTrimSkinCache), the GPU
         * layer reuse (drawRender._lmSkinLayerFree) and the video skins (lmVideoSkinRegistry)
         * keep these as in use. Same keys as customSkinKey (checkSkinURL, then the loadSkin
         * aliases). Built at most every 500 ms.
         */
        _lmActiveSkinKeys() {
            var now = Date.now();
            /* _lmActKeysAt is set together with _lmActKeys */
            var age = now - /** @type {number} */ ((this._lmActKeysAt) as number);
            if (this._lmActKeys && age >= 0 && age < 500) return this._lmActKeys;
            var /** @type {string[]} */ out: string[] = [], self = this;
            /** @param {string | null | undefined} u */
            var add = function (u: string | null | undefined) {
                if (!u || typeof u !== 'string') return;
                u = self.checkSkinURL ? self.checkSkinURL(u) : u.trim();
                if (!u) return;
                u = self._lmSkinCacheKey(u);
                if (out.indexOf(u) < 0) out.push(u);
            };
            try {
                var list = window.spects, idx = window.lmMbProfileIdx;
                /* P1: the skin of its current profile (lmMbProfileIdx, as for the units below), not
                 * ogarcopythelb.skinURL: that is its spawn skin until it dies, so a profile change in
                 * the middle of a life kept the old skin (and its video) from ever being released. The
                 * skin P1's cells draw is touched every frame anyway. No profiles yet: the spawn skin. */
                var p1 = typeof idx === 'function' && typeof profiles !== 'undefined' && profiles && window.legendmod ? profiles[idx(window.legendmod)] : null;
                if (p1) add(p1.skinURL);
                else if (typeof ogarcopythelb !== 'undefined' && ogarcopythelb) add(ogarcopythelb.skinURL);
                if (list && typeof idx === 'function' && typeof profiles !== 'undefined' && profiles) {
                    for (var i = 0; i < list.length; i++) {
                        var p = list[i] && list[i].player === true ? profiles[idx(list[i])] : null;
                        if (p) add(p.skinURL);
                    }
                }
            } catch (e) { }
            this._lmActKeys = out;
            this._lmActKeysAt = now;
            return out;
        },
    });
    /* per skin canvas purpose (#74 PX-SKIN-VARIANT-DEMAND): its customSkinsCache suffix (the keys every
     * reader, addon and the cache trim know) and its bit in what a skin job makes (LmAppSkinJob.want);
     * read by the methods above when they run (here: the merge call stays at the top of the file) */
    const lmSkinSuffix: Record<LmSkinPurpose, string> = {
        'cell-first': '_cached', 'cell-second': '_cached3', thumbnail: '_cached2', badge: '_cached4', 'legacy-whole': '_cached[object Object]'
    };
    const lmSkinWant: Record<LmSkinPurpose, number> = { 'cell-first': 1, 'cell-second': 2, thumbnail: 4, badge: 8, 'legacy-whole': 16 };
    window._lmCore_app_skin_jobs = true;
})();
