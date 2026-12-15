// @ts-check
/* app-skins.js — loadSkin, the skin asset loader. Its other owners load right after it (#80 E2):
 * app-skin-jobs, app-skin-lookup, app-minimap, app-cell-style, app-party-state, app-server-session.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);

    window._lmMergeDescriptors(application, {
        loadSkin(img, url, animated, isPriority) {
            var app = this;

            if (!url || typeof url !== 'string') {
                return;
            }

            url = url.trim();
            var origUrl = url;

            if (!url) {
                return;
            }

            /* found blank (transparent or black) before: not fetched again */
            if (window._lmBlankSkins[url]) return;
            // Validate basic URL structure (must contain a valid domain dot e.g. http(s)://domain.com/...)
            if (!/^https?:\/\/[^/]+\.[^/]+/i.test(url)) return;

            /* Video URLs (mp4/webm/ogv) cannot be loaded as Image elements.
             * They are handled by checkVideos() which creates a <video> element.
             * Attempting to load them here wastes bandwidth and creates a
             * fail→30s-cooldown→retry loop visible in the Network tab. */
            if (/\.(mp4|webm|ogv)(?:[?#]|$)/i.test(url)) return;

            // Auto-sanitize legacy typo domains and unescaped spaces in skin URLs
            if (url.includes('agario.miniclip.com') || url.includes('configs-web.agar.io.miniclip.com')) {
                url = url.replace(/(?:configs-web|configs)\.agar\.io\.miniclip\.com/g, 'configs-web.agario.miniclippt.com');
                url = url.replace(/(?:configs-web|configs)\.agario\.miniclip\.com/g, 'configs-web.agario.miniclippt.com');
            }
            if (url.includes('custom skins')) {
                url = url.replace(/custom skins/g, 'custom_skins');
            }
            if (url.includes('skin custom')) {
                url = url.replace(/skin custom/g, 'skin_custom');
            }
            /* One identity per resource (ogario/skinresolver.js): the spellings of our site and the
             * identical files under other names load once, under one key, which every cache below
             * uses. netCands are the genuinely different places to try, in order (at most 3). Spaces
             * are no longer turned into underscores: "8 ball.png" is a real file name. */
            var skinRes = _lmSkinRes().resolve(url);
            if (skinRes && skinRes.key) url = skinRes.key;
            var netCands = skinRes && skinRes.cands && skinRes.cands.length ? skinRes.cands : [url];
            if (window._lmBlankSkins[url]) return;
            /* The image is published under the resolved URL, but getCustomSkin looks up the
             * original one: remember original -> loaded key. */
            if (!app._skinUrlAlias) app._skinUrlAlias = {};
            if (url !== origUrl && app._skinUrlAlias[origUrl] !== url) {
                /* bounded like the other URL memos (one entry per spelling seen): started again
                 * at 2000; a spelling still drawn is recorded again by its next getCustomSkin */
                if (app._skinUrlAlias[origUrl] === undefined && (app._skinUrlAliasN = (app._skinUrlAliasN || 0) + 1) > 2000) {
                    app._skinUrlAlias = {};
                    app._skinUrlAliasN = 1;
                }
                app._skinUrlAlias[origUrl] = url;
            }

            if (!app._failedSkinURLs) app._failedSkinURLs = {};
            if (!app._pendingSkinLoads) app._pendingSkinLoads = new Set();

            if (app._pendingSkinLoads.has(url)) {
                /* loaded, waiting for its canvases (or still loading: its open request keeps the ask for 1 s): a draw asking for it makes it go first */
                if (isPriority) {
                    var waitJob = app._lmSkinJobMap ? app._lmSkinJobMap.get(url) : undefined, openReq = app._lmSkinRequests ? app._lmSkinRequests.get(url) : undefined;
                    if (waitJob) waitJob.seen = Date.now(); else if (openReq && openReq.state === 'open') openReq.prioritySeen = Date.now();
                }
                return;
            }

            var failTime = app._failedSkinURLs[url];
            /* A 403/404 does not heal in 30 s: double the cooldown on every
             * retry that fails again (30 s, 60 s, ... up to 10 min). */
            if (!app._failedSkinRetries) app._failedSkinRetries = {};
            var failRetries = app._failedSkinRetries[url] || 0;

            /* a failure before a wall clock set back (a negative time since it) is past its cooldown: it lasted the whole jump */
            var failAge = Date.now() - (failTime || 0);
            /* this request found a blank candidate (#214 MS-R04: a first blank rejects only that candidate) */
            var blankSeen = false;
            if (
                failTime && failAge >= 0 &&
                failAge < Math.min(30000 * Math.pow(2, failRetries), 600000)
            ) {
                return;
            }

            if (failTime) {
                delete app._failedSkinURLs[url];
                app._failedSkinRetries[url] = failRetries + 1;
            }

            /*
             * A failed Image object must not permanently occupy img[url].
             * Once the negative-cache cooldown expires, remove the failed
             * object and permit a clean retry.
             */
            if (img && img[url]) {
                if (img[url]._failed === true) {
                    delete img[url];
                } else {
                    /* the picture is loaded: the badge canvas it lacks is made from it, no download
                     * (#74 PX-SKIN-VARIANT-DEMAND B) */
                    if (animated === 'fbSkin' && img === app.customSkinsCache && !img[url + '_cached4'] && typeof app._lmSkinVariantAsk === 'function') app._lmSkinVariantAsk(url, 'badge');
                    return;
                }
            }

            /* [width, height] of a finished picture (complete where it has that flag, natural sizes,
             * 1..2048 px each way), else null: one test for a download (processOnLoad) and a memory-cache
             * hit (#74 PX-SKIN-MEMORY-BOUNDS). 2048 (was 2000): the common 2048 px uploads were rejected
             * and refetched forever; cacheSkin scales them down to 512 anyway */
            /** @param {LmSkinImage | null | undefined} o @returns {[number, number] | null} */
            var readySize = function (o: LmSkinImage | null | undefined): [number, number] | null {
                if (!o || (typeof o.complete === 'boolean' && o.complete !== true)) return null;
                var w = o.naturalWidth || o.videoWidth || o.width || 0;
                var h = o.naturalHeight || o.videoHeight || o.height || 0;
                return Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 && w <= 2048 && h <= 2048 ? [w, h] : null;
            };

            /** @param {LmSkinImage} picObj @param {boolean} prio */
            var submitSkinJob = function (picObj: LmSkinImage, prio: boolean): boolean {
                var pend = app._pendingSkinLoads = app._pendingSkinLoads || new Set();
                pend.add(url);
                try {
                    app._lmSkinJobAdd(img, url, picObj, animated, prio);
                    return true;
                } catch (jobError) {
                    var halfJob = app._lmSkinJobMap ? app._lmSkinJobMap.get(url) : undefined;
                    if (halfJob && halfJob.obj === picObj) {
                        try { app._lmSkinJobDropOne(halfJob); } catch (dropError) { app._lmSkinJobMap.delete(url); }
                    }
                    if (!(app._lmSkinJobMap && app._lmSkinJobMap.has(url))) pend.delete(url);
                    return false;
                }
            };

            /* 1. Zero-Latency LRU Memory Cache (Capped at 2,000 entries) */
            var memCache = window._skinMemoryCache = window._skinMemoryCache || new Map();
            if (memCache.has(url)) {
                var memImg = memCache.get(url);
                if (memImg && img && !img[url]) {
                    /* the same test as a download (#74 PX-SKIN-MEMORY-BOUNDS) */
                    var memSize = readySize(memImg);
                    if (memSize) {
                        /* a hit is a use: the most recent entry again (the 2000 cap drops the oldest) */
                        memCache.delete(url);
                        memCache.set(url, memImg);
                        if (memSize[0] >= memSize[1] * 1.5) animated = true;
                        /* published together with its canvases from the frame budget, as a
                         * finished download (_lmSkinJobAdd); pending until then */
                        if (submitSkinJob(memImg, !!isPriority)) return;
                        /* #214 MS-R06: a refused submission is not retried from this entry at every later ask:
                         * it is forgotten and the URL loads as usual now (a download that cannot be submitted
                         * either ends in the negative cache and its growing cooldown) */
                    }
                    /* not a finished picture (or not submitted): never published; this entry (not a newer one)
                     * is forgotten and the URL loads as usual, with no negative cache */
                    if (memCache.get(url) === memImg) memCache.delete(url);
                }
            }

            var isVideo = url.includes(".mp4") || url.includes(".webm") || url.includes(".ogv");

            /*
             * Validate and publish one candidate.
             *
             * A candidate failure is not necessarily a whole-request failure:
             * IndexedDB, fetch/Blob and Image-tag candidates may overlap.
             * Request-level pending and negative-cache state is therefore
             * finalized only on candidate success or terminal request failure.
             */
            /** @param {LmSkinImage} imageObj */
            var processOnLoad = function (imageObj: LmSkinImage) {
                var imageSize = readySize(imageObj);
                var validImage = !!imageSize;
                var imageWidth = imageSize ? imageSize[0] : 0;
                var imageHeight = imageSize ? imageSize[1] : 0;

                if (!validImage) {
                    /*
                     * Reject only this candidate. Another candidate for the
                     * same URL may still be decoding or downloading.
                     */
                    if (imageObj) {
                        imageObj._failed = true;
                    }

                    if (
                        img &&
                        img[url] === imageObj
                    ) {
                        delete img[url];
                    }

                    return false;
                }

                /* a fully transparent or solid black picture is no skin (official player drawings may
                 * legitimately be dark/sparse, so they only fail if completely transparent). One check may
                 * be a decode artefact (#214: mobile WebKit drew valid pictures empty), so a blank rejects
                 * this candidate only: the request goes on to its other places. Only a request whose places
                 * all failed after a blank, following a request that also ended that way, drops the URL for
                 * good (terminalFail, _failedSkinBlank). An ordinary failure (HTTP, network, CORS) is not
                 * a blank (#214 MS-R04) */
                var _srEmp = _lmSkinRes();
                var isOffCustomEmp = typeof _srEmp.isOfficialCustomUrl === 'function' && (_srEmp.isOfficialCustomUrl(url) || _srEmp.isOfficialCustomUrl(origUrl));
                if (_lmSkinLooksEmpty(imageObj, isOffCustomEmp)) {
                    imageObj._failed = true;
                    if (img && img[url] === imageObj) delete img[url];
                    blankSeen = true;
                    return false;
                }

                var memNow = window._skinMemoryCache || memCache; /* made or kept above; nothing removes it */
                if (memNow.has(url)) {
                    memNow.delete(url);
                }
                memNow.set(
                    url,
                    imageObj
                );

                if (
                    memNow.size >
                    2000
                ) {
                    var oldestKey =
                        memNow
                            .keys()
                            .next()
                            .value;

                    if (oldestKey) {
                        memNow.delete(
                            oldestKey
                        );
                    }
                }

                if (
                    imageWidth >=
                    imageHeight * 1.5
                ) {
                    animated = true;
                }

                /* #214 MS-R06: a candidate whose CPU job cannot be submitted is not accepted: no job would ever
                 * publish it, so it leaves the memory cache again (no later ask retries it from there), keeps the
                 * URL's failure history and fails as a candidate (the request's other places, then the negative
                 * cache with its growing cooldown) */
                if (!submitSkinJob(imageObj, isPriority || (req.prioritySeen !== undefined && Date.now() - req.prioritySeen <= 1000))) {
                    if (memNow.get(url) === imageObj) memNow.delete(url);
                    return false;
                }

                /*
                 * A submitted candidate completes the URL request: clear any stale failure
                 * timestamp. The image is published (img[url]) together with its canvases
                 * by _lmSkinJobRun, from the frame budget; the URL stays pending until then
                 * so draws keep treating it as loading (no half-made skin is drawn).
                 */
                if (
                    app._failedSkinURLs &&
                    app._failedSkinURLs[url]
                ) {
                    delete app._failedSkinURLs[
                        url
                    ];
                }
                if (app._failedSkinRetries) {
                    delete app._failedSkinRetries[url];
                }
                if (app._failedSkinCors) {
                    delete app._failedSkinCors[url];
                }
                if (app._failedSkinBlank) delete app._failedSkinBlank[url];

                return true;
            };

            /* 2. Global Adaptive Concurrency Queue (6–12 streams) */
            if (!window._skinLoadQueue) {
                window._skinLoadQueue = {
                    queue: [],
                    activeCount: 0,
                    maxConcurrent: Math.max(
                        6,
                        Math.min(
                            12,
                            Number(
                                window.navigator &&
                                window.navigator.hardwareConcurrency
                            ) || 8
                        )
                    ),
                    /* Waiting tasks beyond this are dropped (oldest first): a crowded server
                     * queued hundreds of downloads for cells long gone. */
                    maxQueued: 200,
                    /**
                     * @param {(done: () => void) => void} task
                     * @param {boolean | undefined} priority
                     * @param {() => void} cancel
                     */
                    push: function (task: (done: () => void) => void, priority: boolean | undefined, cancel: () => void) {
                        var entry = { run: task, prio: !!priority, cancel: cancel };
                        if (priority) {
                            this.queue.unshift(entry);
                        } else {
                            this.queue.push(entry);
                        }
                        if (this.queue.length > this.maxQueued) this.cancelAll(lmSkinQueueTrim(this.queue, this.maxQueued));
                        this.process();
                    },
                    /* server change: downloads that have not started belong to the old server's cells,
                     * the ones a draw asked for too (lmSkinQueueTrim keeps those: a draw asks with
                     * priority, so they stayed queued and were downloaded after the change, before
                     * the new server's skins asked for without it: cacheCustomSkin); a skin still
                     * drawn is asked for again by its next draw */
                    dropQueued: function () {
                        this.cancelAll(this.queue.splice(0, this.queue.length));
                    },
                    /** @param {LmSkinLoadTask[]} list */
                    cancelAll: function (list: LmSkinLoadTask[]) {
                        for (var i = 0; i < list.length; i++) {
                            try {
                                if (list[i].cancel) /** @type {() => void} */ ((list[i].cancel) as () => void)(); /* checked just before */
                            } catch (e) { }
                        }
                    },
                    /* true while process() drains: a task that ends at once returns to that loop (no recursion) */
                    processing: false,
                    /* #74 PX-SKIN-NETWORK-LIFETIME: each started task ends once (a second done does
                     * nothing) on the queue that started it; a task whose start throws is cancelled
                     * (best effort) and its slot freed, so the next one starts */
                    process: function () {
                        if (this.processing) return;
                        this.processing = true;
                        var owner = this;
                        /** @param {LmSkinLoadTask} entry */
                        var start = function (entry: LmSkinLoadTask) {
                            var ended = false;
                            var done = function () {
                                if (ended) return;
                                ended = true;
                                owner.activeCount--;
                                owner.process();
                            };
                            owner.activeCount++;
                            try {
                                entry.run(done);
                            } catch (e) {
                                if (!ended) {
                                    try { if (entry.cancel) entry.cancel(); } catch (cancelError) { } finally { done(); }
                                }
                            }
                        };
                        try {
                            while (this.activeCount < this.maxConcurrent && this.queue.length > 0) {
                                start(/** @type {LmSkinLoadTask} */ ((this.queue.shift()) as LmSkinLoadTask)); /* the queue is not empty (loop condition) */
                            }
                        } finally {
                            this.processing = false;
                        }
                    }
                };
            }

            /*
             * #74 PX-SKIN-REQUEST-OWNERSHIP: one request per canonical URL owns the network stage
             * (app._lmSkinRequests). Every callback (IndexedDB, fetch, Blob image, direct Image,
             * timers, queue) checks that its request is still the URL's open one before it touches
             * img[url], the memory cache, the blank memo, failure counters, pending, the CPU queue
             * or starts another place; an obsolete callback only frees its own local resources.
             * The request ends once: accepted (pending then belongs to the CPU job), failed (the
             * negative cache, written once, after every permitted source), blank, superseded or
             * cancelled (a dropped queue entry: no negative cache).
             */
            var requests = app._lmSkinRequests || (app._lmSkinRequests = new Map<string, LmSkinRequest>());
            var req: LmSkinRequest = { url: url, state: 'open', attempt: null, queued: null, idb: '', netDone: false };
            var owns = function () {
                return req.state === 'open' && requests.get(url) === req;
            };
            /** @param {string} state @param {boolean} clearPending */
            var invalidate = function (state: LmSkinRequest['state'], clearPending: boolean) {
                if (!owns()) return false;
                req.state = state;
                requests.delete(url);
                if (clearPending && app._pendingSkinLoads) app._pendingSkinLoads.delete(url);
                return true;
            };

            /* a different, decoded picture is already published for this URL (the IndexedDB and
             * network copies race): the later one is dropped */
            /** @param {unknown} self the candidate image */
            var otherPublished = function (self: unknown) {
                /* the URL's own key holds the image (its canvases are under url + '_cached...') */
                var p = img && img[url] ? /** @type {LmSkinImage} */ ((img[url]) as LmSkinImage) : null;
                return !!p && p !== self && p.complete === true && (p.naturalWidth || p.width || 0) > 0 && (p.naturalHeight || p.height || 0) > 0;
            };

            /* another path published the URL: this request ends without a negative entry; pending
             * stays with a CPU job that holds the URL, else it is released */
            var retire = function () {
                if (!owns()) return;
                var cpuOwns = !!(app._lmSkinJobMap && app._lmSkinJobMap.has(url));
                invalidate('superseded', !cpuOwns);
                /* a retry after the cooldown (failTime) took the URL's failure entry and counted one more
                 * retry: with the URL's picture held by another path, its history is cleared as a success
                 * clears it (left without a failure entry, the 500 bound never removed it and the next
                 * failure's cooldown doubled once more). Its blank mark too (#214 MS-R04): left without its failure
                 * entry, no bound forgot it and one later blank failure dropped the URL for good */
                if (failTime && !(app._failedSkinURLs && app._failedSkinURLs[url] !== undefined)) {
                    if (app._failedSkinRetries) delete app._failedSkinRetries[url];
                    if (app._failedSkinCors) delete app._failedSkinCors[url];
                    if (app._failedSkinBlank) delete app._failedSkinBlank[url];
                }
            };

            /* every permitted source failed: the negative cache (growing cooldown), written once */
            var terminalFail = function () {
                if (!owns()) return;
                var blankFails = app._failedSkinBlank || (app._failedSkinBlank = {});
                /* a blank on this request and on the one before it (each after all its places were tried):
                 * dropped for good, with no negative cache (#214 MS-R04) */
                if (blankSeen && blankFails[url]) {
                    delete blankFails[url];
                    window._lmBlankSkins[url] = 1;
                    if (origUrl && origUrl !== url) window._lmBlankSkins[origUrl] = 1;
                    /* never loaded again: its retry history has no failure entry left to bound it */
                    if (app._failedSkinURLs) delete app._failedSkinURLs[url];
                    if (app._failedSkinRetries) delete app._failedSkinRetries[url];
                    if (app._failedSkinCors) delete app._failedSkinCors[url];
                    console.warn('[LM] Blank skin ignored (transparent or black): ' + url);
                    terminalBlank();
                    return;
                }
                if (!invalidate('failed', true)) return;
                /* the mark lives with the failure entry (trimFailedSkinURLs forgets both) */
                if (blankSeen) blankFails[url] = 1;
                else delete blankFails[url];
                if (app._failedSkinURLs) {
                    var _lmFailNow = Date.now(), _lmFails = app._failedSkinURLs;
                    var _lmCorsFails = app._failedSkinCors || (app._failedSkinCors = {});
                    var _lmFirstFail = !(app._failedSkinRetries && app._failedSkinRetries[url]);
                    _lmFails[url] = _lmFailNow;
                    /* CORS only (an official custom skin served without Access-Control-Allow-Origin):
                     * remembered for the teamboard's plain <img>, and asked with CORS again only after
                     * the longest cooldown (10 min), not every 30 s (each ask logs the browser's CORS error) */
                    if (req.corsFailed) {
                        _lmCorsFails[url] = _lmFailNow;
                        if (app._failedSkinRetries) app._failedSkinRetries[url] = Math.max(app._failedSkinRetries[url] || 0, 5);
                    } else {
                        delete _lmCorsFails[url];
                    }
                    trimFailedSkinURLs(app, url, _lmFailNow);
                    if (_lmFirstFail) console.warn("[LM] Skin URL failed to load: " + url);
                }
            };

            /* a picture found blank is dropped for good (_lmBlankSkins): no negative cache, no next place */
            var terminalBlank = function () {
                invalidate('blank', true);
            };

            /* the last place failed: with an IndexedDB copy still being read or decoded, that copy
             * decides (bounded by its own deadlines); else the request fails now */
            var networkExhausted = function () {
                if (!owns()) return;
                req.netDone = true;
                if (req.idb === 'reading' || req.idb === 'decoding') return;
                terminalFail();
            };

            /*
             * The candidate of this request is validated and handed to the CPU queue in one
             * synchronous step (processOnLoad: memory cache, _lmSkinJobAdd); the URL stays pending,
             * now for its CPU job. False: not this request's any more, or not a valid picture.
             */
            /** @param {LmSkinImage} imageObj */
            var commit = function (imageObj: LmSkinImage) {
                if (!owns()) return false;
                if (!processOnLoad(imageObj)) return false;
                /* processOnLoad's blank check may have ended nothing: still this request's */
                invalidate('accepted', false);
                return true;
            };

            /* ends an attempt once: its local resources first, then its queue slot (the slot's
             * release may start another task at once) */
            /** @param {LmSkinAttempt} a */
            var finishAttempt = function (a: LmSkinAttempt) {
                if (a.ended) return false;
                a.ended = true;
                if (req.attempt === a) req.attempt = null;
                try {
                    var list = a.cleanup;
                    a.cleanup = [];
                    for (var i = 0; i < list.length; i++) {
                        try { list[i](); } catch (e) { }
                    }
                } finally {
                    var done = a.done;
                    a.done = null;
                    if (done) done();
                }
                return true;
            };
            /** @param {LmSkinAttempt} a */
            var live = function (a: LmSkinAttempt) {
                return owns() && req.attempt === a && !a.ended;
            };

            /*
             * This place failed for good (HTTP error, timeout, no picture): try the next different
             * place for the same resource, under the same key; only when none is left is the
             * resource marked failed (negative cache with growing cooldown). Equivalent URLs are
             * never asked twice in one load: the resolver lists each place once. A second call for
             * the same attempt does nothing.
             */
            /** @param {LmSkinAttempt} a */
            var mirrorFailed = function (a: LmSkinAttempt) {
                if (!live(a)) return;
                var next = a.index + 1;
                finishAttempt(a);
                /* the slot's release can start other tasks: still this request's? */
                if (!owns()) return;
                if (window._lmBlankSkins[url]) {
                    terminalBlank();
                    return;
                }
                if (next < netCands.length) queueMirror(next);
                else networkExhausted();
            };

            /* 4. Network Task: Single Fetch for Display & Storage */
            /** @param {LmSkinAttempt} a */
            var runAttempt = function (a: LmSkinAttempt) {
                var netIdx = a.index;
                /*
                 * Checked in a browser (2026-11): imgur and www.legendmod.ml send
                 * Access-Control-Allow-Origin: *, so they load with CORS (untainted, so the
                 * WebGL renderer can use them, and fetch can cache them). imgur also needs
                 * no Referer. jimboy3100.github.io answers with a 301 to www.legendmod.ml
                 * that has no CORS header, which made every CORS load of it fail: request the
                 * same file on www.legendmod.ml directly. The cache key and the mirror
                 * fallback still use the original url. The validated official custom_skins
                 * path (isOfficialCustomUrl) sends Access-Control-Allow-Origin too (#91 CV-05):
                 * it loads with a CORS fetch, and a warm HTTP cache entry stored by an older
                 * no-CORS load is recovered by one cache:'no-store' retry below. Other paths
                 * of agar.io's CDN stay no-CORS as before.
                 * In-memory skin state (customSkinsCache, the derived _cached/_cached2 canvases
                 * and a glSkinMap -1 marker of a tainted upload) lives for the page: a tainted
                 * official image left by an older version is replaced by a clean one on the
                 * next page load, not inside the running page (#91).
                 */
                /* this attempt's place (netCands[netIdx]); the cache key stays url */
                var netUrl = netCands[netIdx] || url;
                /* the CORS-only mark is the last place's (a later place's other failure clears it) */
                req.corsFailed = false;
                if (netUrl.indexOf('https://jimboy3100.github.io/') === 0) netUrl = 'https://www.legendmod.ml/' + netUrl.slice('https://jimboy3100.github.io/'.length);
                var _srNet = _lmSkinRes();
                var isOfficialCustom = typeof _srNet.isOfficialCustomUrl === 'function' && _srNet.isOfficialCustomUrl(netUrl);
                var _netHost = (netUrl.replace(/^[a-z]+:\/\/([^/:?#]+).*$/i, '$1') || '').toLowerCase();
                var isCorsBlocked = !isOfficialCustom && (_netHost === 'agario.miniclippt.com' || _netHost.endsWith('.agario.miniclippt.com'));
                var lmNoReferrer = netUrl.includes('imgur.com');

                /*
                 * The direct Image phase: one Image, its handlers and an 8 s watchdog set before
                 * src. The first of load, error and the watchdog ends it (a watchdog that finds the
                 * picture complete takes it as loaded: some browsers fire no event for a cached
                 * picture). The placeholder in img[url] is removed only while it is still this
                 * Image, never a winner.
                 */
                var fallbackToImageTag = function () {
                    /* an obsolete attempt still gives back its slot (once) */
                    if (!live(a)) {
                        finishAttempt(a);
                        return;
                    }
                    if (img && img[url]) {
                        /* published or being loaded by another path: this request ends there */
                        finishAttempt(a);
                        retire();
                        return;
                    }
                    if (window._lmBlankSkins[url]) { mirrorFailed(a); return; }
                    var /** @type {LmSkinImage} */ directImage: LmSkinImage;
                    try {
                        directImage = isVideo ? /** @type {LmSkinImage} */ ((new (Video as typeof Video & { new(): Video })()) as unknown as LmSkinImage) : new Image();
                    } catch (imageError) {
                        mirrorFailed(a);
                        return;
                    }
                    img[url] = directImage;
                    var directDone = false;
                    var /** @type {ReturnType<typeof setTimeout> | null} */ loadTimer: ReturnType<typeof setTimeout> | null = null;
                    /* ends the phase once: false when it had ended already */
                    var endDirect = function () {
                        if (directDone) return false;
                        directDone = true;
                        if (loadTimer !== null) clearTimeout(loadTimer);
                        directImage.onload = directImage.onerror = null;
                        return true;
                    };
                    /* the request ended without ending this attempt (another request took the URL):
                     * only this Image's placeholder leaves, and the slot is given back */
                    var directObsolete = function () {
                        if (img && img[url] === directImage && !owns()) {
                            delete img[url];
                            try { directImage.removeAttribute('src'); } catch (e) { }
                        }
                        finishAttempt(a);
                    };
                    /* the picture did not load: dropped (its placeholder only), next place */
                    var directFailed = function () {
                        if (!endDirect()) return;
                        if (!live(a)) { directObsolete(); return; }
                        directImage._failed = true;
                        if (img && img[url] === directImage) delete img[url];
                        mirrorFailed(a);
                    };
                    var directLoaded = function () {
                        if (!endDirect()) return;
                        if (!live(a)) { directObsolete(); return; }
                        var accepted = false;
                        try {
                            accepted = commit(directImage);
                        } catch (acceptError) {
                            accepted = false;
                        }
                        if (accepted) {
                            finishAttempt(a);
                            return;
                        }
                        /* processOnLoad found no valid picture (or it is no longer this request's) */
                        if (!live(a)) { directObsolete(); return; }
                        directImage._failed = true;
                        if (img && img[url] === directImage) delete img[url];
                        mirrorFailed(a);
                    };
                    /* an obsolete phase (an IndexedDB win, a cancel): its handlers and timer go,
                     * its own placeholder leaves img[url], its download is asked to stop */
                    a.cleanup.push(function () {
                        if (!endDirect()) return;
                        if (img && img[url] === directImage && !owns()) {
                            delete img[url];
                            try { directImage.removeAttribute('src'); } catch (e) { }
                        }
                    });

                    if (isCorsBlocked) {
                        directImage.referrerPolicy =
                            'no-referrer';
                    } else {
                        directImage.crossOrigin =
                            'anonymous';
                        if (lmNoReferrer || isOfficialCustom) directImage.referrerPolicy = 'no-referrer';
                    }

                    directImage.onload = directLoaded;
                    directImage.onerror = directFailed;
                    loadTimer = setTimeout(function () {
                        loadTimer = null;
                        /* complete with a size: loaded without an event; else failed */
                        if (directImage.complete === true && (directImage.naturalWidth || directImage.width || 0) > 0 && (directImage.naturalHeight || directImage.height || 0) > 0) directLoaded();
                        else directFailed();
                    }, 8000);
                    try {
                        directImage.src = netUrl;
                    } catch (srcError) {
                        directFailed();
                    }
                };

                /* Single Fetch Strategy for CORS-enabled assets */
                if (!isVideo && !isCorsBlocked && typeof fetch === 'function') {
                    /*
                     * The fetch phase (fetch and response.blob) has its own controller and an 8 s
                     * deadline, armed also without AbortController: at the deadline the phase
                     * ends (its controller asked to abort) and the direct Image path goes on in
                     * the same slot; a late answer of the fetch is ignored.
                     */
                    var fetchDone = false;
                    var controller: AbortController | null = null;
                    try {
                        controller = typeof AbortController === 'function' ? new AbortController() : null;
                    } catch (controllerError) {
                        controller = null;
                    }
                    var /** @type {ReturnType<typeof setTimeout> | null} */ fetchTimer: ReturnType<typeof setTimeout> | null = null;
                    var fetchLive = function () {
                        return !fetchDone && live(a);
                    };
                    var endFetch = function () {
                        if (fetchDone) return false;
                        fetchDone = true;
                        a.stop = null;
                        if (fetchTimer !== null) clearTimeout(fetchTimer);
                        fetchTimer = null;
                        return true;
                    };
                    var abortFetch = function () {
                        try { if (controller) controller.abort(); } catch (abortError) { }
                    };
                    /* the request ended while this fetch runs (an IndexedDB win): its slot is freed
                     * when the fetch settles, or at the deadline when the transport ignores abort */
                    var abandoned = function () {
                        if (!owns() && !a.ended && endFetch()) finishAttempt(a);
                    };
                    a.stop = abortFetch;
                    a.cleanup.push(function () {
                        if (endFetch()) abortFetch();
                    });
                    fetchTimer = setTimeout(function () {
                        fetchTimer = null;
                        if (!fetchLive()) {
                            abandoned();
                            return;
                        }
                        endFetch();
                        abortFetch();
                        fallbackToImageTag();
                    }, 8000);

                    var /** @type {RequestInit} */ lmFetchOpts: RequestInit = {};
                    if (controller) lmFetchOpts.signal = controller.signal;
                    if (isOfficialCustom) {
                        lmFetchOpts.mode = 'cors';
                        lmFetchOpts.credentials = 'omit';
                        lmFetchOpts.referrerPolicy = 'no-referrer';
                    } else if (lmNoReferrer) {
                        lmFetchOpts.referrerPolicy = 'no-referrer';
                    }
                    var fetching: Promise<Response>;
                    try {
                        fetching = fetch(netUrl, lmFetchOpts);
                    } catch (startError) {
                        fetching = Promise.reject(startError);
                    }
                    fetching.catch(function (error) {
                        /* CV-05: a warm pre-fix HTTP cache entry without ACAO fails CORS validation once;
                         * retry once with cache:'no-store' in the same queue slot and timeout budget. */
                        if (!isOfficialCustom || !fetchLive() || (lmFetchOpts.signal && lmFetchOpts.signal.aborted)) {
                            throw error;
                        }
                        return fetch(netUrl, Object.assign({}, lmFetchOpts, { cache: 'no-store' }));
                    }).then(function (res) {
                        /* an ended phase: the body is not read */
                        if (!fetchLive()) {
                            abandoned();
                            return null;
                        }
                        /*
                         * Keep the timeout active while the complete response
                         * body is consumed by res.blob(). Receiving headers is
                         * not completion of the skin request.
                         */
                        if (!res.ok) {
                            var /** @type {Error & { lmStatus?: number }} */ httpError: Error & { lmStatus?: number } = new Error(
                                "HTTP " + res.status
                            );
                            httpError.lmStatus = res.status;
                            throw httpError;
                        }

                        return res.blob();
                    }).then(function (blob) {
                        if (!fetchLive()) {
                            abandoned();
                            return;
                        }
                        endFetch();
                        if (img && img[url]) {
                            finishAttempt(a);
                            retire();
                            return;
                        }
                        if (!blob || blob.size < 100) {
                            fallbackToImageTag();
                            return;
                        }

                        /*
                         * Decoding must succeed before this request wins and
                         * before the Blob is persisted. This prevents corrupt
                         * HTTP responses from poisoning IndexedDB.
                         */
                        /*
                         * #74 PX-SKIN-NETWORK-LIFETIME: the Blob image phase ends once (load,
                         * error, an 8 s deadline, a src setter that throws or the end of its
                         * attempt): the object URL is revoked exactly once and the slot always
                         * reaches the end of the attempt or the direct Image fallback. The Image
                         * is made before the object URL, so a throw there leaves no URL behind.
                         * A load keeps the URL until its picture was checked (commit: the blank
                         * check draws it; #214: mobile WebKit may draw a picture whose object URL
                         * was revoked as empty), then revokes it.
                         */
                        var /** @type {LmSkinImage} */ loadedImg: LmSkinImage;
                        var blobUrl: string;
                        try {
                            loadedImg = new Image();
                            blobUrl = URL.createObjectURL(blob);
                        } catch (blobError) {
                            fallbackToImageTag();
                            return;
                        }
                        var blobDone = false, blobRevoked = false;
                        var /** @type {ReturnType<typeof setTimeout> | null} */ blobTimer: ReturnType<typeof setTimeout> | null = null;
                        var revokeBlob = function () {
                            if (blobRevoked) return;
                            blobRevoked = true;
                            try { URL.revokeObjectURL(blobUrl); } catch (e) { }
                        };
                        /** @param {boolean} [keepUrl] the caller revokes the URL itself, after its check */
                        var finishBlob = function (keepUrl?: boolean) {
                            if (blobDone) return false;
                            blobDone = true;
                            if (blobTimer !== null) clearTimeout(blobTimer);
                            loadedImg.onload = loadedImg.onerror = null;
                            if (!keepUrl) revokeBlob();
                            return true;
                        };
                        a.cleanup.push(function () { finishBlob(); });
                        /* the image did not load (error, deadline): the direct Image path */
                        var blobFailed = function () {
                            fallbackToImageTag();
                        };

                        loadedImg.onload = function () {
                            if (!finishBlob(true)) return;
                            if (!live(a)) {
                                revokeBlob();
                                finishAttempt(a);
                                return;
                            }
                            /* the image this onload is set on */
                            var self = /** @type {LmSkinImage} */ ((this) as LmSkinImage);
                            if (otherPublished(self)) {
                                revokeBlob();
                                finishAttempt(a);
                                retire();
                                return;
                            }

                            var accepted = false;
                            try {
                                accepted = commit(self);
                            } catch (acceptError) {
                                accepted = false;
                            }
                            /* checked: a refused picture's object URL goes now; an accepted one's lives
                             * as long as the picture (lmSkinBlobUrlKeep, #268 MS-NEW-01: its canvases
                             * are drawn later, and mobile WebKit draws a picture whose object URL was
                             * revoked as empty), released once */
                            if (accepted && lmSkinBlobUrlKeep(self, blobUrl)) blobRevoked = true;
                            else revokeBlob();
                            if (!accepted) {
                                /*
                                 * The HTTP request returned data, but the
                                 * decoded image failed validation. Continue
                                 * through the direct Image path rather than
                                 * terminating the whole URL request.
                                 */
                                blobFailed();
                                return;
                            }

                            /* optional persistence after validation: a throw of it cannot strand the
                             * accepted request (put returns nothing: agar-identity.js) */
                            try {
                                if (window.LMSkinStorage) {
                                    window.LMSkinStorage.put(
                                        url,
                                        blob
                                    );
                                }
                            } catch (storeError) { }

                            finishAttempt(a);
                        };

                        loadedImg.onerror = function () {
                            if (!finishBlob()) return;
                            blobFailed();
                        };

                        loadedImg._lmBlob = blob; /* lets the WebGL skin upload decode off the main thread */
                        blobTimer = setTimeout(function () {
                            if (!finishBlob()) return;
                            blobFailed();
                        }, 8000);
                        try {
                            loadedImg.src = blobUrl;
                        } catch (srcError) {
                            if (finishBlob()) blobFailed();
                        }
                    }).catch(function (fetchError: { lmStatus?: unknown } | null | undefined) {
                        /* an ended phase or attempt (a deadline, a cache win): ignored */
                        if (!fetchLive()) {
                            abandoned();
                            return;
                        }
                        endFetch();

                        /*
                         * The server answered that the file is not there: an Image
                         * tag would ask the same URL again for the same answer.
                         * Go to the next place instead.
                         */
                        if (fetchError && (fetchError.lmStatus === 404 || fetchError.lmStatus === 410 || (isOfficialCustom && fetchError.lmStatus === 403))) {
                            mirrorFailed(a);
                            return;
                        }

                        /*
                         * An official custom skin whose CORS fetch (and its cache:'no-store' retry) got
                         * no HTTP answer: the response came without Access-Control-Allow-Origin. Its
                         * S3 origin sends that header (and Vary: Origin) only to a request with an Origin,
                         * so a copy stored from a no-CORS load (agar.io's own page, a DOM <img>) in the
                         * browser or CDN cache has none. The anonymous direct Image reads that same
                         * response: it failed the same way and logged "Access to image ... blocked by
                         * CORS policy" each time. This place ends here (corsFailed: terminalFail
                         * remembers it for the teamboard's plain <img> and the longest cooldown);
                         * the renderer still never gets a tainted copy (#91 CV-05).
                         */
                        if (isOfficialCustom && !(fetchError && fetchError.lmStatus)) {
                            req.corsFailed = true;
                            mirrorFailed(a);
                            return;
                        }

                        /*
                         * A network timeout, other HTTP rejection, CORS failure or
                         * non-cache abort falls through to a single bounded direct Image attempt
                         * (anonymous CORS + no-referrer for official drawings, never tainted no-CORS).
                         */
                        fallbackToImageTag();
                    });
                } else {
                    fallbackToImageTag();
                }
            };

            /* queues the attempt of place index: one queue entry, which a later entry or request
             * cannot cancel, and which ends at once when it starts after its request ended */
            /** @param {number} index */
            var queueMirror = function (index: number) {
                if (!owns()) return;
                var q = { index: index };
                req.queued = q;
                window._skinLoadQueue.push(function (done: () => void) {
                    if (req.queued === q) req.queued = null;
                    if (!owns()) {
                        done();
                        return;
                    }
                    var a: LmSkinAttempt = { index: q.index, ended: false, done: done, cleanup: [] };
                    req.attempt = a;
                    if (img && img[url]) {
                        /* published or being loaded by another path */
                        finishAttempt(a);
                        retire();
                        return;
                    }
                    runAttempt(a);
                }, isPriority || (req.prioritySeen !== undefined && Date.now() - req.prioritySeen <= 1000),
                /* Dropped from the queue before it started (see _skinLoadQueue): the URL is no
                 * longer pending, so the next draw that needs it asks again (no negative cache) */
                function () {
                    if (req.queued !== q) return;
                    req.queued = null;
                    if (!invalidate('cancelled', true) || !failTime) return;
                    /* a retry after the cooldown (failTime) took the URL's failure entry and counted one more
                     * retry; dropped, it failed nothing: both are put back as they were (past the cooldown, so the
                     * next ask retries at once). The count stayed without its failure entry, so the 500 bound
                     * never removed it and the next failure's cooldown doubled once more */
                    if (!app._failedSkinURLs || app._failedSkinURLs[url] !== undefined) return;
                    app._failedSkinURLs[url] = failTime;
                    if (app._failedSkinRetries) {
                        if (failRetries) app._failedSkinRetries[url] = failRetries;
                        else delete app._failedSkinRetries[url];
                    }
                    /* another request may have filled the cache while this retry waited. An expired
                     * restored entry can be evicted by the same policy as any other old failure. */
                    trimFailedSkinURLs(app, url, Date.now());
                });
            };

            /* an IndexedDB copy gave nothing usable: with the network already exhausted, the request fails */
            var idbEnd = function () {
                if (req.idb === 'done') return;
                req.idb = 'done';
                if (owns() && req.netDone) terminalFail();
            };

            /* the IndexedDB winner: the network attempt of this request ends (its own placeholder
             * removed, its download asked to stop, its slot freed; a fetch frees it when it settles
             * or at its deadline); a queued one ends when it starts */
            var cacheWon = function () {
                var a = req.attempt;
                if (!a) return;
                if (a.stop) a.stop();
                else finishAttempt(a);
            };

            /*
             * IndexedDB and network race concurrently.
             *
             * Do not declare IndexedDB the winner until the cached image has
             * decoded and passed dimension validation. A corrupt cached Blob
             * must not cancel a valid network request. The read and the decode
             * have 8 s deadlines each; the callback counts once.
             */
            var startIdb = function () {
                req.idb = 'reading';
                var called = false;
                var /** @type {ReturnType<typeof setTimeout> | null} */ readTimer: ReturnType<typeof setTimeout> | null = setTimeout(function () {
                    readTimer = null;
                    if (called) return;
                    called = true;
                    idbEnd();
                }, 8000);
                /** @param {unknown} cachedData a Blob or a data URL (skin-storage.js) */
                var onData = function (cachedData: unknown) {
                    if (called) return;
                    called = true;
                    if (readTimer !== null) clearTimeout(readTimer);
                    readTimer = null;
                    if (!owns() || !cachedData || (!(cachedData instanceof Blob) && typeof cachedData !== 'string')) {
                        idbEnd();
                        return;
                    }
                    /*
                     * A network Image object may already exist in img[url]
                     * while still loading. It is not a completed winner.
                     * Only reject this cached candidate when a valid,
                     * decoded image is already published.
                     */
                    if (otherPublished(null)) {
                        idbEnd();
                        return;
                    }
                    req.idb = 'decoding';
                    var /** @type {LmSkinImage | null} */ cachedImg: LmSkinImage | null = null;
                    var /** @type {string | null} */ objUrl: string | null = null;
                    var decodeDone = false;
                    var /** @type {ReturnType<typeof setTimeout> | null} */ decodeTimer: ReturnType<typeof setTimeout> | null = null;
                    /* ends the decode once: handlers, deadline and the object URL of this phase */
                    var endDecode = function () {
                        if (decodeDone) return false;
                        decodeDone = true;
                        if (decodeTimer !== null) clearTimeout(decodeTimer);
                        if (cachedImg) cachedImg.onload = cachedImg.onerror = null;
                        if (objUrl) {
                            try { URL.revokeObjectURL(objUrl); } catch (e) { }
                        }
                        return true;
                    };
                    var decodeFailed = function () {
                        if (!endDecode()) return;
                        idbEnd();
                    };
                    try {
                        var /** @type {LmSkinImage} */ ci: LmSkinImage = new Image();
                        cachedImg = ci;
                        ci.onload = function () {
                            if (decodeDone) return;
                            /* the request ended or another picture is published: nothing more */
                            if (!owns() || otherPublished(ci)) {
                                decodeFailed();
                                return;
                            }
                            var accepted = false;
                            try {
                                accepted = commit(ci);
                            } catch (acceptError) {
                                accepted = false;
                            }
                            /* an accepted picture keeps its object URL as long as it lives (#268 MS-NEW-01, as the network copy) */
                            if (accepted && objUrl && lmSkinBlobUrlKeep(ci, objUrl)) objUrl = null;
                            endDecode();
                            if (accepted) {
                                req.idb = 'done';
                                cacheWon();
                            } else {
                                idbEnd();
                            }
                        };
                        /*
                         * Leave the request open. The concurrent network
                         * request remains responsible for resolving the
                         * skin when cached data cannot decode.
                         */
                        ci.onerror = decodeFailed;
                        decodeTimer = setTimeout(function () {
                            decodeTimer = null;
                            decodeFailed();
                        }, 8000);
                        if (cachedData instanceof Blob) {
                            objUrl = URL.createObjectURL(cachedData);
                            ci._lmBlob = cachedData; /* lets the WebGL skin upload decode off the main thread */
                            ci.src = objUrl;
                        } else {
                            ci.src = /** @type {string} */ ((cachedData) as string);
                        }
                    } catch (decodeError) {
                        decodeFailed();
                    }
                };
                try {
                    window.LMSkinStorage.get(url, onData);
                } catch (getError) {
                    if (!called) {
                        called = true;
                        if (readTimer !== null) clearTimeout(readTimer);
                        readTimer = null;
                        idbEnd();
                    }
                }
            };

            /* the request is registered and every helper above made before any async work: the
             * IndexedDB read may answer at once */
            requests.set(url, req);
            app._pendingSkinLoads.add(url);
            if (!isVideo && window.LMSkinStorage) startIdb();
            /* Push network task to the shared download queue (6-12 at once) */
            queueMirror(0);
        },
    });
    /* The failed-URL bound applies to every insertion, including a cancelled retry restoring its
     * old entry (#146 RA-12-03). Placed after _lmMergeDescriptors so readEngineCore finds it early. */
    function trimFailedSkinURLs(app: LmApplication, keep: string, now: number): void {
        var fails = app._failedSkinURLs;
        if (!fails || Object.keys(fails).length <= 500) return;
        function forget(key: string): void {
            delete fails![key];
            if (app._failedSkinRetries) delete app._failedSkinRetries[key];
            if (app._failedSkinCors) delete app._failedSkinCors[key];
            if (app._failedSkinBlank) delete app._failedSkinBlank[key];
        }
        for (var key in fails) {
            if (!(now - fails[key] >= 0 && now - fails[key] < 600000)) forget(key);
        }
        var left = Object.keys(fails), drop = left.length - 500;
        for (var i = 0; i < left.length && drop > 0; i++) {
            var old = left[i];
            if (old === undefined || old === keep) continue;
            forget(old);
            drop--;
        }
    }
    /*
     * #268 MS-NEW-01: the object URL of an accepted Blob picture (network or IndexedDB copy) lives as long as the
     * picture. Its canvases are drawn later (the CPU job queue, a thumbnail, the second frame of a sheet, another
     * graphics size, a memory cache hit), and mobile WebKit draws a picture whose object URL was revoked as empty:
     * every skin canvas was published blank. The URL is revoked once, when the picture is collected (no cache,
     * canvas variant or request holds it any more); the Blob is held by the picture anyway (_lmBlob), so this keeps
     * no more memory. Without FinalizationRegistry (false): the caller revokes the URL at once, as before.
     */
    function lmSkinBlobUrlKeep(pic: object, objectUrl: string): boolean {
        try {
            if (typeof FinalizationRegistry !== 'function') return false;
            /* one registry for the page (on window: the loader may be rebuilt from its source by the node tests) */
            var reg = window._lmSkinBlobUrls || (window._lmSkinBlobUrls = new FinalizationRegistry<string>(function (u: string) {
                try { URL.revokeObjectURL(u); } catch (e) { }
            }));
            reg.register(pic, objectUrl);
            return true;
        } catch (e) {
            return false;
        }
    }
    window._lmCore_app_skins = true;
})();
