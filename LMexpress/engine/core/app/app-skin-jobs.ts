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
        _lmSkinJobAdd(img, url, imageObj, animated, isPriority) {
            var map = this._lmSkinJobMap || (this._lmSkinJobMap = new Map());
            if (map.has(url)) return;
            var job = { img: img, url: url, obj: imageObj, animated: animated, seen: isPriority ? Date.now() : 0 };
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
                this._lmSkinCanvases(url, job.animated);
            } finally {
                if (own) this._lmTrimSkinCache();
            }
        },
        _lmSkinCanvases(url, animated) {
            if (animated === "animatedSkins") {
                this.cacheQueueSkinAnimated.push(url);
                if (this.cacheQueueSkinAnimated.length === 1) this.cacheSkinAnimated(this.customSkinsCache, animated);
                this.cacheQueue2.push(url);
                if (this.cacheQueue2.length === 1) this.cacheSkin2(this.customSkinsCache);
            } else if (animated !== "fbSkin") {
                this.cacheQueue.push(url);
                if (this.cacheQueue.length === 1) this.cacheSkin(this.customSkinsCache, animated);
                this.cacheQueue2.push(url);
                if (this.cacheQueue2.length === 1) this.cacheSkin2(this.customSkinsCache);
                if (animated === true) this.cacheQueue3.push(url);
                if (this.cacheQueue3.length === 1) this.cacheSkin3(this.customSkinsCache);
            } else {
                this.cacheQueue4.push(url);
                if (this.cacheQueue4.length === 1) this.cacheSkin4(this.customSkinsCache);
            }
        },
        /* #80 I1-I3 + X2: shared circle-cropped game skin cache & optional GPU upload for cacheSkin / cacheSkin3 */
        _lmCacheGameSkin(queueKey, suffix, animated, second) {
            var queue;
            while ((queue = queueKey === 'cacheQueue3' ? this.cacheQueue3 : this.cacheQueue) && 0 !== queue.length) {
                var e = queue.shift();
                /* (a canvas made at another graphics size is made again: _lmBuildSkinRaster) */
                if (e) this._lmBuildSkinRaster(e, suffix, 0, second ? 2 : animated ? 1 : 0, second ? e + suffix : e);
            }
        },
        /*
         * One skin canvas of customSkinsCache[e + suffix] (#74 PX-SKIN-RASTER-PUBLICATION): made and
         * drawn inside one try, published only when the source picture exists, was drawn and is
         * still customSkinsCache[e] (a failed one stays absent: getCachedSkin falls back to the
         * source as for a canvas not made yet). The optional GPU upload (uploadKey) runs after it in
         * its own try: its failure keeps the drawn canvas. mode: 0 the whole picture, 1 / 2 the
         * first / second half of a 2-frame sheet (these three are game skins: _lmSrc, _lmCircle,
         * _lmDrawn; the halves also _lmSrcRect), 3 the minimap thumbnail (first half of a sheet that
         * is >= 1.5 x as wide as high), 4 the whole picture (cacheSkin4, cacheSkinAnimated).
         * depth: the canvas size; 0 is the graphics size (_lmSkinDepth), read inside the try, so a
         * throw there or a size that is not a finite positive number publishes nothing and the
         * queue goes on (#74 PX-SKIN-RASTER-PUBLICATION). A graphics-size canvas records its size
         * (_lmDepth): one made at another size is made again, and replaced only once the new one
         * is drawn (#74 PX-SKIN-VARIANT-DEMAND A); a fixed-size one (the thumbnail) is kept.
         */
        _lmBuildSkinRaster(e, suffix, depth, mode, uploadKey) {
            var cache = this.customSkinsCache, key = e + suffix;
            if (!e) return;
            var old = cache[key];
            if (old && (depth || old._lmDepth === undefined)) return;
            var src = cache[e];
            if (!src || src._failed) return;
            var cv;
            try {
                var sized = !depth;
                if (sized) depth = this._lmSkinDepth();
                if (!(typeof depth === 'number' && isFinite(depth) && depth > 0)) return;
                if (old && old._lmDepth === depth) return;
                cv = this._lmSkinCircle(depth);
                var ctx = cv.getContext("2d");
                if (!ctx) return;
                var w = src.width || depth, h = src.height || depth;
                var x = mode === 2 ? w / 2 : 0;
                if (mode === 1 || mode === 2 || mode === 3 && w >= 1.5 * h) {
                    ctx.drawImage(src, x, 0, w / 2, h, 0, 0, depth, depth);
                } else {
                    ctx.drawImage(src, 0, 0, depth, depth);
                }
                /* replaced while it was drawn: not published under the new source */
                if (cache[e] !== src) return;
                if (sized) cv._lmDepth = depth;
                if (mode <= 2) {
                    cv._lmSrc = src; /* source for the WebGL skin upload (uploadSkinTexture) */
                    if (mode) cv._lmSrcRect = [x, 0, w / 2, h];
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
        _lmIsFinishedGameSkin(src) {
            return typeof HTMLCanvasElement === 'function' &&
                src instanceof HTMLCanvasElement &&
                lmFinishedGameSkinCanvases.has(src);
        },
        cacheSkin(skinCache, animated) {
            this._lmCacheGameSkin('cacheQueue', "_cached", animated, false);
        },
        cacheSkin2(skinCache) {
            while (0 !== this.cacheQueue2.length) {
                var e = this.cacheQueue2.shift();
                /* 2-frame sheets (width >= 1.5 x height, as in processOnLoad): first frame only */
                if (e) this._lmBuildSkinRaster(e, "_cached2", 64, 3, null);
            }
        },
        cacheSkin3(skinCache) {
            this._lmCacheGameSkin('cacheQueue3', "_cached3", true, true);
        },
        cacheSkin4(skinCache) {
            /* fbSkin pictures are square (never 2-frame sheets): the whole image */
            this._lmCacheWholeSkin(this.cacheQueue4, "_cached4");
        },
        cacheSkinAnimated(skinCache, animated) {
            this._lmCacheWholeSkin(this.cacheQueueSkinAnimated, "_cached" + skinCache);
        },
        /* the whole picture in a circle canvas, kept as url + suffix (cacheSkin4, cacheSkinAnimated) */
        _lmCacheWholeSkin(queue, suffix) {
            while (0 !== queue.length) {
                var e = queue.shift();
                if (e) this._lmBuildSkinRaster(e, suffix, 0, 4, null);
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
         * A skin canvas looked up for drawing was made at another graphics size (#74
         * PX-SKIN-VARIANT-DEMAND A): its URL's canvases are made again through the skin job queue
         * (the frame budget, as a finished download; no download), once per canvas and size. The
         * old canvas is drawn until the new one is published. While a job of the URL waits (it may
         * make other canvases only, e.g. the badge), it is kept wanted and this canvas is asked for
         * after it, so a shared URL's game skin and badge are both made again.
         */
        _lmSkinRedepth(url, raster, animated) {
            var d = this._lmSkinDepthNow();
            if (!d) return;
            var job = this._lmSkinJobMap && this._lmSkinJobMap.get(url);
            if (job) {
                job.seen = Date.now();
                return;
            }
            if (raster._lmDepthAsk === d) return;
            raster._lmDepthAsk = d;
            var src = this.customSkinsCache[url];
            if (!src || src._failed) return;
            this._lmSkinJobAdd(this.customSkinsCache, url, /** @type {LmSkinImage} */ ((src) as LmSkinImage), animated, true);
        },
        /*
         * A canvas of url is wanted (animated: which, as for loadSkin) while its picture is loaded
         * without it, e.g. a Facebook badge (_cached4) of a picture loaded as a cell skin (#74
         * PX-SKIN-VARIANT-DEMAND B): made from that picture through the job queue, no download. Asked
         * again at most every 30 s per picture and kind (a canvas that cannot be drawn is not tried
         * in every frame); a new picture of the URL is asked at once.
         */
        _lmSkinVariantAsk(url, animated) {
            var cache = this.customSkinsCache, src = cache[url];
            if (!src || src._failed) return;
            /* its download or a job of the URL is still running: asked again after it */
            if (this._pendingSkinLoads && this._pendingSkinLoads.has(url)) return;
            if (this._lmSkinJobMap && this._lmSkinJobMap.has(url)) return;
            var asked = this._lmSkinVarAsked || (this._lmSkinVarAsked = new WeakMap<object, Record<string, number>>());
            var mark = asked.get(src), tag = String(animated), now = Date.now();
            var at = mark ? mark[tag] : undefined;
            if (at !== undefined && now - at >= 0 && now - at < 30000) return;
            if (!mark) asked.set(src, mark = {});
            mark[tag] = now;
            this._lmSkinJobAdd(cache, url, /** @type {LmSkinImage} */ ((src) as LmSkinImage), animated, true);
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
    window._lmCore_app_skin_jobs = true;
})();
