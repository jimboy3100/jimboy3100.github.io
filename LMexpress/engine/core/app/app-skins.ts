// @ts-check
/* app-skins.js — Skin asset loader/cache, minimap drawer, server tokens.
 * Extracted from LMexpress/engine/ogario.v4.js application (loadSkin..gameServerJoin).
 */
(function () {
    var LM = window.legendmod = window.legendmod || /** @type {LmConnection} */ (({}) as LmConnection);
    var application = /** @type {LmApplication} */ ((window.application = window.application || /** @type {LmApplication} */ (({}) as LmApplication)) as LmApplication);
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    var hotkeysSetup = window.hotkeysSetup;
    var core = window.core;
    var ogario = window.ogario;
    var replayJoinSeq = 0;
    /** @type {{ seq: number, token: string, acceptedGen: number | null } | null} */
    var _lmPendingReplay: { seq: number, token: string, acceptedGen: number | null } | null = null;
    const lmFinishedGameSkinCanvases = new WeakSet<HTMLCanvasElement>();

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
            var netIdx = 0;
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
                /* loaded, waiting for its canvases: a draw asking for it makes it go first */
                if (isPriority && app._lmSkinJobMap) {
                    var waitJob = app._lmSkinJobMap.get(url);
                    if (waitJob) waitJob.seen = Date.now();
                }
                return;
            }

            var failTime = app._failedSkinURLs[url];
            /* A 403/404 does not heal in 30 s: double the cooldown on every
             * retry that fails again (30 s, 60 s, ... up to 10 min). */
            if (!app._failedSkinRetries) app._failedSkinRetries = {};
            var failRetries = app._failedSkinRetries[url] || 0;

            if (
                failTime &&
                (Date.now() - failTime) < Math.min(30000 * Math.pow(2, failRetries), 600000)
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
                    return;
                }
            }

            /* 1. Zero-Latency LRU Memory Cache (Capped at 2,000 entries) */
            window._skinMemoryCache = window._skinMemoryCache || new Map();
            if (window._skinMemoryCache.has(url)) {
                var memImg = window._skinMemoryCache.get(url);
                if (memImg && img && !img[url]) {
                    if (memImg.complete && memImg.width > 0 && memImg.height > 0) {
                        if (memImg.width >= memImg.height * 1.5) animated = true;
                        /* published together with its canvases from the frame budget, as a
                         * finished download (_lmSkinJobAdd); pending until then */
                        app._pendingSkinLoads.add(url);
                        app._lmSkinJobAdd(img, url, memImg, animated, isPriority);
                        return;
                    }
                    img[url] = memImg;
                    if (img === app.customSkinsCache) {
                        app._lmTouchSkin(url);
                        app._lmTrimSkinCache();
                    }
                    if (app._pendingSkinLoads) app._pendingSkinLoads.delete(url);
                    return;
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
                var imageWidth = imageObj
                    ? (
                        imageObj.naturalWidth ||
                        imageObj.videoWidth ||
                        imageObj.width ||
                        0
                    )
                    : 0;

                var imageHeight = imageObj
                    ? (
                        imageObj.naturalHeight ||
                        imageObj.videoHeight ||
                        imageObj.height ||
                        0
                    )
                    : 0;

                var imageReady =
                    !!imageObj &&
                    (
                        typeof imageObj.complete !== 'boolean' ||
                        imageObj.complete === true
                    );

                var validImage =
                    imageReady &&
                    Number.isFinite(imageWidth) &&
                    Number.isFinite(imageHeight) &&
                    imageWidth > 0 &&
                    imageHeight > 0 &&
                    /* 2048 (was 2000): the common 2048 px uploads were rejected and refetched
                     * forever; cacheSkin scales them down to 512 anyway */
                    imageWidth <= 2048 &&
                    imageHeight <= 2048;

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

                /* a fully transparent or solid black picture is no skin: dropped for good (official player
                 * drawings may legitimately be dark/sparse, so they only fail if completely transparent) */
                var _srEmp = _lmSkinRes();
                var isOffCustomEmp = typeof _srEmp.isOfficialCustomUrl === 'function' && (_srEmp.isOfficialCustomUrl(url) || _srEmp.isOfficialCustomUrl(origUrl));
                if (_lmSkinLooksEmpty(imageObj, isOffCustomEmp)) {
                    imageObj._failed = true;
                    if (img && img[url] === imageObj) delete img[url];
                    window._lmBlankSkins[url] = 1;
                    if (origUrl && origUrl !== url) window._lmBlankSkins[origUrl] = 1;
                    console.warn('[LM] Blank skin ignored (transparent or black): ' + url);
                    return false;
                }

                /*
                 * A valid candidate completes the URL request: clear any stale failure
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

                if (window._skinMemoryCache.has(url)) {
                    window._skinMemoryCache.delete(url);
                }

                window._skinMemoryCache.set(
                    url,
                    imageObj
                );

                if (
                    window._skinMemoryCache.size >
                    2000
                ) {
                    var oldestKey =
                        window._skinMemoryCache
                            .keys()
                            .next()
                            .value;

                    if (oldestKey) {
                        window._skinMemoryCache.delete(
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

                try {
                    app._lmSkinJobAdd(img, url, imageObj, animated, isPriority);
                } catch (jobError) {
                    /* the CPU queue did not take it: no half-made job keeps the URL pending; the
                     * image stays in the memory cache, so the next draw asks again without a
                     * download (no negative cache for a valid picture) */
                    var halfJob = app._lmSkinJobMap ? app._lmSkinJobMap.get(url) : undefined;
                    if (halfJob && halfJob.obj === imageObj) {
                        try { app._lmSkinJobDropOne(halfJob); } catch (dropError) { app._lmSkinJobMap.delete(url); }
                    }
                    if (app._pendingSkinLoads && !(app._lmSkinJobMap && app._lmSkinJobMap.has(url))) app._pendingSkinLoads.delete(url);
                }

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
                    /* server change: downloads that have not started belong to the old server's cells */
                    dropQueued: function () {
                        this.cancelAll(lmSkinQueueTrim(this.queue, 0));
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
            };

            /* every permitted source failed: the negative cache (growing cooldown), written once */
            var terminalFail = function () {
                if (!invalidate('failed', true)) return;
                if (app._failedSkinURLs) {
                    var _lmFailNow = Date.now(), _lmFails = app._failedSkinURLs;
                    _lmFails[url] = _lmFailNow;
                    /* bounded: past 500 failed URLs, those whose longest cooldown (10 min) is over
                     * are forgotten with their retry count (asked again, they load as a new URL) */
                    if (Object.keys(_lmFails).length > 500) {
                        for (var _lmFk in _lmFails) {
                            if (_lmFailNow - _lmFails[_lmFk] >= 600000) {
                                delete _lmFails[_lmFk];
                                if (app._failedSkinRetries) delete app._failedSkinRetries[_lmFk];
                            }
                        }
                    }
                }
                if (!(app._failedSkinRetries && app._failedSkinRetries[url])) console.warn("[LM] Skin URL failed to load: " + url);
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
                        var blobDone = false;
                        var /** @type {ReturnType<typeof setTimeout> | null} */ blobTimer: ReturnType<typeof setTimeout> | null = null;
                        var finishBlob = function () {
                            if (blobDone) return false;
                            blobDone = true;
                            if (blobTimer !== null) clearTimeout(blobTimer);
                            loadedImg.onload = loadedImg.onerror = null;
                            try { URL.revokeObjectURL(blobUrl); } catch (e) { }
                            return true;
                        };
                        a.cleanup.push(finishBlob);
                        /* the image did not load (error, deadline): the direct Image path */
                        var blobFailed = function () {
                            fallbackToImageTag();
                        };

                        loadedImg.onload = function () {
                            if (!finishBlob()) return;
                            if (!live(a)) {
                                finishAttempt(a);
                                return;
                            }
                            /* the image this onload is set on */
                            var self = /** @type {LmSkinImage} */ ((this) as LmSkinImage);
                            if (otherPublished(self)) {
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

                            /* optional persistence after validation: a throw or a rejected promise
                             * of it cannot strand the accepted request */
                            try {
                                if (window.LMSkinStorage) {
                                    var stored = window.LMSkinStorage.put(
                                        url,
                                        blob
                                    );
                                    if (stored && typeof stored.then === 'function') stored.then(null, function () { });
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
                    }).catch(function (fetchError) {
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
                }, isPriority,
                /* Dropped from the queue before it started (see _skinLoadQueue): the URL is no
                 * longer pending, so the next draw that needs it asks again (no negative cache) */
                function () {
                    if (req.queued !== q) return;
                    req.queued = null;
                    invalidate('cancelled', true);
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
         */
        _lmSkinJobMax: 96,
        _lmSkinDecodeMax: 6,
        _lmSkinJobAdd(img, url, imageObj, animated, isPriority) {
            var map = this._lmSkinJobMap || (this._lmSkinJobMap = new Map());
            if (map.has(url)) return;
            var job = { img: img, url: url, obj: imageObj, animated: animated, seen: isPriority ? Date.now() : 0 };
            map.set(url, job);
            var wait = this._lmSkinDecodeWait || (this._lmSkinDecodeWait = []);
            var jobs = this._lmSkinJobs || (this._lmSkinJobs = []);
            if (imageObj && typeof imageObj.decode === 'function') wait.push(job);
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
            while (wait && wait.length && (this._lmSkinDecoding || 0) < this._lmSkinDecodeMax) {
                var job = wait.splice(lmSkinJobPick(wait, Date.now(), 1000), 1)[0];
                /* a waiting job its URL no longer owns (#74 PX-CPU-SKIN-IDENTITY): skipped, no decode slot */
                if (!this._lmSkinJobMap || this._lmSkinJobMap.get(job.url) !== job) continue;
                var p = null;
                try {
                    p = job.obj.decode();
                } catch (e) { p = null; }
                if (!p || typeof p.then !== 'function') {
                    this._lmSkinJobs.push(job);
                    this._lmSkinJobsSchedule();
                    continue;
                }
                this._lmSkinDecoding = (this._lmSkinDecoding || 0) + 1;
                (function (j) {
                    var done = function () {
                        self._lmSkinDecoding--;
                        try {
                            /* still wanted (not dropped meanwhile) */
                            if (self._lmSkinJobMap && self._lmSkinJobMap.get(j.url) === j) {
                                self._lmSkinJobs.push(j);
                                self._lmSkinJobsSchedule();
                            }
                        } finally {
                            /* the next waiting decode starts even when scheduling threw */
                            self._lmSkinDecodeNext();
                        }
                    };
                    p.then(done, done);
                })(job);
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
            if (img) {
                img[url] = job.obj;
                if (img === this.customSkinsCache) {
                    this._lmTouchSkin(url);
                    this._lmTrimSkinCache();
                }
            }
            this._lmSkinCanvases(url, job.animated);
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
                if (e && !this.customSkinsCache[e + suffix]) {
                    this._lmBuildSkinRaster(e, suffix, this._lmSkinDepth(), second ? 2 : animated ? 1 : 0, second ? e + suffix : e);
                }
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
         */
        _lmBuildSkinRaster(e, suffix, depth, mode, uploadKey) {
            var cache = this.customSkinsCache, key = e + suffix;
            if (!e || cache[key]) return;
            var src = cache[e];
            if (!src || src._failed) return;
            var cv;
            try {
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
                if (e && !this.customSkinsCache[e + suffix]) this._lmBuildSkinRaster(e, suffix, this._lmSkinDepth(), 4, null);
            }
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
        /*
         * Map key strings for a nick (clean nick, nick/clean nick + colour, + "#000000")
         * and for a skin URL ('_cached3', '_cached'), built once instead of for every
         * skinned cell in every frame. Only the strings are kept, never what they look
         * up, so newly cached or mapped skins show as before. Bounded: cleared at 2000.
         */
        _lmSkinKeys(nick, color, hexColor) {
            var m = this._lmSkinKeyMemo || (this._lmSkinKeyMemo = new Map());
            var e = m.get(nick);
            if (e === undefined) {
                if (m.size >= 2000) m.clear();
                _RE_CLAN_TAG.lastIndex = 0;
                var cn = nick.replace(_RE_CLAN_TAG, '').trim();
                e = { cn: cn, n0: nick + "#000000", c0: cn + "#000000", hx: null, nh: '', ch: '', col: null, nc: '' };
                m.set(nick, e);
            }
            if (e.hx !== hexColor) {
                e.hx = hexColor;
                e.nh = nick + hexColor;
                e.ch = e.cn + hexColor;
            }
            if (color && e.col !== color) {
                e.col = color;
                e.nc = nick + color;
            }
            return e;
        },
        _lmUrlKeys(url) {
            var m = this._lmUrlKeyMemo || (this._lmUrlKeyMemo = new Map());
            var e = m.get(url);
            if (e === undefined) {
                e = { c3: url + '_cached3', c: url + '_cached' };
                /* long data: URLs are not kept (their key copies would be large) */
                if (typeof url === 'string' && url.length <= 2048) {
                    if (m.size >= 2000) m.clear();
                    m.set(url, e);
                }
            }
            return e;
        },
        _lmTrimSkinCache() {
            var use = this._lmSkinUse;
            var cache = this.customSkinsCache;
            if (!use || !cache) return;
            var now = Date.now();
            /* one pass (a few hundred lookups) at most every second during a burst of loads,
             * at once when the URL count runs well past the limit */
            if (use.size <= this._lmSkinCacheMax + 50 && this._lmSkinTrimAt && now - this._lmSkinTrimAt < 1000) return;
            this._lmSkinTrimAt = now;
            /* the skins our players are assigned count as used now, drawn or not */
            var act = this._lmActiveSkinKeys();
            for (var a = 0; a < act.length; a++) {
                if (cache[act[a]]) use.set(act[a], now);
            }
            /* '_cached[object Object]': the key cacheSkinAnimated writes ('_cached' + the cache
             * object), counted and dropped with its URL (#74 PX-CPU-SKIN-IDENTITY) */
            var suffixes = ['', '_cached', '_cached2', '_cached3', '_cached4', '_cached[object Object]'];
            var /** @type {[string, number, number][]} */ held: [string, number, number][] = [];
            /* one scratch array for the whole scan, emptied for each URL and after it */
            var /** @type {LmSkinPic[]} */ objs: LmSkinPic[] = [];
            use.forEach(function (t, u) {
                objs.length = 0;
                for (var s = 0; s < suffixes.length; s++) {
                    var o = cache[u + suffixes[s]];
                    if (o) objs.push(o);
                }
                if (objs.length) held.push([u, t, lmSkinBytes(objs)]);
                else if (now - t > 60000) /** @type {Map<string, number>} */ ((use) as Map<string, number>).delete(u); /* checked at the top */
            });
            objs.length = 0;
            var budget = this._lmSkinBudget || (this._lmSkinBudget = lmSkinByteBudget(window.navigator && Number(window.navigator.deviceMemory)));
            var drop = lmSkinCachePickEvict(held, now, this._lmSkinCacheMax, budget, 1000);
            for (var i = 0; i < drop.length; i++) {
                var u = drop[i];
                use.delete(u);
                for (var s = 0; s < suffixes.length; s++) delete cache[u + suffixes[s]];
                if (window._skinMemoryCache) window._skinMemoryCache.delete(u);
            }
        },
        getCachedSkin(skinCache, skinMap) {
            if (!skinMap) return null;
            if (skinCache === this.customSkinsCache) this._lmTouchSkin(skinMap);
            var _uk = this._lmUrlKeys(skinMap);
            if (skinCache[_uk.c3]) {
                /* Use per-frame _skinHalf (set in renderFrame) instead of new Date() per cell */
                if (drawRender._skinHalf) {
                    if (_isValidSkin(skinCache[_uk.c3])) return skinCache[_uk.c3];
                } else {
                    if (_isValidSkin(skinCache[_uk.c])) return skinCache[_uk.c];
                }
            }
            if (_isValidSkin(skinCache[_uk.c])) return skinCache[_uk.c];
            if (_isValidSkin(skinCache[skinMap])) return skinCache[skinMap];
            return null;
        },
        /* cacheCustomSkin ignores an empty URL, so the own nick kept its previous custom
         * skin (and blocked the owned vanilla skin) after the skin field was cleared. */
        clearOwnCustomSkin(nick, color) {
            if (!nick) return;
            _RE_CLAN_TAG.lastIndex = 0;
            var cleanNick = nick.replace(_RE_CLAN_TAG, '').trim();
            var keys = [nick, nick + "#000000", cleanNick, cleanNick + "#000000"];
            if (color) keys.push(nick + color);
            for (var k = 0; k < keys.length; k++) {
                if (!keys[k]) continue;
                /* keep the owned vanilla/flag skin that setPlayerSettings mapped for the own nick */
                var mapped = String(this.customSkinsMap[keys[k]] || '');
                if (window.UserVanillaSkin && mapped && mapped.indexOf(window.UserVanillaSkin) === 0) continue;
                delete this.customSkinsMap[keys[k]];
            }
        },
        /* A teammate's skin from the team list (lmTeamSkinMap, rebuilt per leaderboard): exact
         * nick first in every renderer; loose (nick without symbols) only after the name map. */
        teamSkinUrl(nick, loose) {
            return lmTeamSkinFor(window._lmTeamSkins, nick, loose, this._lmLooseNickMemo || (this._lmLooseNickMemo = new Map()));
        },
        /* vanilla: an agar.io skin (vanillaskins: skin ids, flag and free name skins), which the
         * "Vanilla skins" option shows; else a custom one ("Custom skins"). */
        cacheCustomSkin(nick, color, skinUrl, vanilla) {
            if (!skinUrl) return;
            skinUrl = this.checkSkinURL(skinUrl);
            if (!skinUrl) return;
            _RE_CLAN_TAG.lastIndex = 0;
            var cleanNick = nick ? nick.replace(_RE_CLAN_TAG, '').trim() : '';
            const s = ':party' === this.gameMode ? nick + color : nick;
            if (s) this._lmSkinSet(s, skinUrl, vanilla);
            if (nick) {
                this._lmSkinSet(nick, skinUrl, vanilla);
                this._lmSkinSet(nick + "#000000", skinUrl, vanilla);
            }
            if (cleanNick && cleanNick !== nick) {
                this._lmSkinSet(cleanNick, skinUrl, vanilla);
                this._lmSkinSet(cleanNick + "#000000", skinUrl, vanilla);
            }
            if (nick && color) this._lmSkinSet(nick + color, skinUrl, vanilla);
            if (!this.customSkinsCache.hasOwnProperty(skinUrl)) {
                this.loadSkin(this.customSkinsCache, skinUrl);
            }
        },
        /* Store a skin strictly under its skin ID (no nickname/#000000 aliases) and load once if needed. */
        registerSkinId(skinId, skinUrl, vanilla, animated) {
            if (!skinId || !skinUrl) return;
            skinUrl = this.checkSkinURL(skinUrl);
            if (!skinUrl) return;
            this._lmSkinSet(skinId, skinUrl, vanilla);
            if (!this.customSkinsCache.hasOwnProperty(skinUrl)) {
                this.loadSkin(this.customSkinsCache, skinUrl, animated);
            }
        },
        /* A skin for a key of customSkinsMap, remembering whether it is an agar.io skin. A custom
         * skin stored later under the same key (teammate data) makes the entry custom again. */
        _lmSkinSet(key, url, vanilla) {
            this.customSkinsMap[key] = url;
            var vk = this.vanillaSkinKeys || (this.vanillaSkinKeys = Object.create(null));
            if (vanilla) vk[key] = url;
            else if (vk[key] !== undefined) delete vk[key];
        },
        /* the skin stored under key when its kind is shown (custom / vanilla), else null; an
         * entry another writer replaced with a different URL is custom */
        _lmSkinAt(key, custom, vanilla) {
            var u = this.customSkinsMap[key];
            if (!u) return null;
            var vk = this.vanillaSkinKeys;
            return ((vk && vk[key] === u) ? vanilla : custom) ? u : null;
        },
        checkSkinsMap(nick, color) {
            if (!nick) return false;
            /* Cache lowered color to avoid per-call string allocation */
            var hexColor;
            if (color && typeof color === 'string') {
                /* set together with _lastColor */
                if (color === this._lastColor) { hexColor = /** @type {string} */ ((this._lastColorLower) as string); }
                else { hexColor = this._lastColorLower = (this._lastColor = color).toLowerCase(); }
            } else { hexColor = '#000000'; }
            var _k = this._lmSkinKeys(nick, color, hexColor);
            var cleanNick = _k.cn;
            /* the map has no prototype (nick keys such as "constructor"), so no method of its own */
            var own = Object.prototype.hasOwnProperty, map = this.customSkinsMap;
            return !!(
                own.call(map, nick) ||
                own.call(map, _k.nh) ||
                own.call(map, _k.n0) ||
                (cleanNick && (
                    own.call(map, cleanNick) ||
                    own.call(map, _k.c0) ||
                    own.call(map, _k.ch)
                ))
            );
        },
        /*
         * Skin for a cell: its own skin URL (a multibox unit's profile skin, a private
         * server's URL), else a skin set for its name (Legend Mod players' custom
         * skins, flag/name skins), else its own agar.io skin id (vanillaskins caches
         * those by id). nameOnly: for places with only a name (ghost cells), also use
         * the last skin seen with that name.
         */
        getCustomSkin(nick, color, skinKey, nameOnly, own) {
            var key = this.customSkinKey(nick, color, skinKey, nameOnly, own);
            return key ? this.getCachedSkin(this.customSkinsCache, key) : null;
        },
        /* The customSkinsCache key of a cell's skin (its URL, or the address loadSkin really
         * fetched it from), starting the download when needed; null = no skin. Shared by
         * getCustomSkin (Canvas, teamboard) and the WebGL cell batch: the batch had its own
         * copy of the lookup that did not follow the loadSkin aliases (jimboy3100.github.io
         * asked on www.legendmod.ml, mirror fallbacks) nor a cell's own skin URL, so such skins
         * (often the ones teammates send over the chat socket) were drawn only in the frames
         * that fell back to Canvas, e.g. while two cells overlap. */
        customSkinKey(nick, color, skinKey, nameOnly, own) {
            /* A player without a name shows no skin at all (custom, vanilla or server skin). */
            if (!nick || !String(nick).trim()) return null;
            /* "Custom skins": Legend Mod skins (own, teammates', a skin URL sent with the cell).
             * "Vanilla skins": agar.io skins (skin ids, flag and free name skins). "Own vanilla
             * skin when no custom": own cells (own) keep their agar.io skin with Vanilla skins
             * off. Each option shows only its kind: before, every skin needed Custom skins on
             * and Vanilla skins changed nothing. */
            var ms = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings : null;
            var useC = !ms || !!ms.customSkins;
            var useV = !ms || !!(ms.vanillaSkins || (own && ms.ownVanillaSkin));
            if (!useC && !useV) return null;
            var isUrlKey = !!(skinKey && typeof skinKey === 'string' && (skinKey.startsWith('http://') || skinKey.startsWith('https://')));
            /* the cell's own URL wins, even while it loads (no flash of another skin) */
            var ownUrl = useC && isUrlKey ? this.checkSkinURL(skinKey) : '';
            /* Cache lowered color to avoid per-call string allocation */
            var hexColor;
            if (color && typeof color === 'string') {
                /* set together with _lastColor */
                if (color === this._lastColor) { hexColor = /** @type {string} */ ((this._lastColorLower) as string); }
                else { hexColor = this._lastColorLower = (this._lastColor = color).toLowerCase(); }
            } else { hexColor = '#000000'; }
            /* clean nick and nick/colour keys built once per nick (see _lmSkinKeys) */
            var _k = this._lmSkinKeys(nick, color, hexColor);
            var cleanNick = _k.cn;

            var vanillaLookup = (useV && skinKey && !isUrlKey && window.VanillaSkinUrlMap) ? (window.VanillaSkinUrlMap[skinKey] || window.VanillaSkinUrlMap['%' + skinKey] || window.VanillaSkinUrlMap[skinKey.toLowerCase()]) : null;
            var explicitKeyUrl = skinKey && !isUrlKey ? this._lmSkinAt(skinKey, useC, useV) : null;
            if (!explicitKeyUrl && !vanillaLookup && useV && skinKey && !isUrlKey) {
                var _srKey = _lmSkinRes();
                if (_srKey && typeof _srKey.officialCustomUrl === 'function') {
                    var _dynUrl = _srKey.officialCustomUrl(skinKey);
                    if (_dynUrl) {
                        var _dynChecked = this.checkSkinURL ? this.checkSkinURL(_dynUrl) : _dynUrl;
                        if (_dynChecked) {
                            if (typeof this._lmSkinSet === 'function') this._lmSkinSet(skinKey, _dynChecked, true);
                            else this.customSkinsMap[skinKey] = _dynChecked;
                            explicitKeyUrl = _dynChecked;
                        }
                    }
                }
            }
            var serverSkinUrl = explicitKeyUrl || vanillaLookup;

            /* Chat socket / own LM custom skins take priority over agar.io server skins, but
             * vanilla flag/free/name fallbacks never override an explicit server skin on this cell. */
            var allowNameVanilla = useV && !serverSkinUrl;
            /* Party: several players can share a nick, so the nick+colour entry comes first,
             * as in the WebGL renderer (the canvas renderer showed the last cached nick's skin
             * for both and could switch skin whenever a frame changed renderer). */
            var partyUrl = (nick && color && typeof LM !== 'undefined' && LM && LM.gameMode === ':party') ?
                (this._lmSkinAt(_k.nc, useC, allowNameVanilla) || this._lmSkinAt(_k.nh, useC, allowNameVanilla)) : null;
            var skinUrl = ownUrl || partyUrl || (useC ? this.teamSkinUrl(nick) : null) ||
                (nick ? (
                    this._lmSkinAt(nick, useC, allowNameVanilla) ||
                    this._lmSkinAt(_k.nh, useC, allowNameVanilla) ||
                    this._lmSkinAt(_k.n0, useC, allowNameVanilla) ||
                    (cleanNick ? (
                        this._lmSkinAt(cleanNick, useC, allowNameVanilla) ||
                        this._lmSkinAt(_k.c0, useC, allowNameVanilla) ||
                        this._lmSkinAt(_k.ch, useC, allowNameVanilla)
                    ) : null)
                ) : null) ||
                (useC ? this.teamSkinUrl(nick, true) : null) ||
                serverSkinUrl ||
                /* the last skin seen with the name (ghost cells): agar.io skins */
                (useV && nameOnly && this.nickSkinSeen ? (this.nickSkinSeen[nick] || this.nickSkinSeen[nick + hexColor]) : null);

            if (!skinUrl && useC && isUrlKey) {
                skinUrl = skinKey;
            }

            if (!skinUrl) return null;
            var skinKeyUrl = this._lmSkinCacheKey(skinUrl);
            if (!this.customSkinsCache.hasOwnProperty(skinKeyUrl)) {
                this.loadSkin(this.customSkinsCache, skinUrl, undefined, true);
                /* loadSkin records the spelling's alias (again, after the bounded alias map
                 * started over): an image already kept under the resolved key shows this frame */
                skinKeyUrl = this._lmSkinCacheKey(skinUrl);
            }
            return skinKeyUrl;
        },
        /* The key loadSkin keeps a skin URL's image under: it follows the original -> resolved
         * aliases loadSkin records (ogario/skinresolver.js identity, typo-domain fixes; bounded). */
        _lmSkinCacheKey(skinUrl) {
            var skinKeyUrl = skinUrl;
            if (this._skinUrlAlias) {
                for (var hop = 0; hop < 5 && !this.customSkinsCache.hasOwnProperty(skinKeyUrl) && this._skinUrlAlias[skinKeyUrl]; hop++) {
                    skinKeyUrl = this._skinUrlAlias[skinKeyUrl];
                }
            }
            return skinKeyUrl;
        },
        /* ─── §4.10 Minimap & HUD ─── */
        calculateMapSector(t, xgh2, closeExpr = false) {
            var mapFixed = (typeof ogario !== 'undefined' && ogario.mapOffsetFixed) || this.mapOffsetFixed || (typeof LM !== 'undefined' && LM.mapOffsetFixed) || (typeof LM !== 'undefined' && LM.isLegendWorld);
            var currentMapSize = (typeof LM !== 'undefined' && LM.mapSize) || this.mapSize || 14142;
            if (!mapFixed && !currentMapSize) {
                return "";
            }
            const _effOffset = (typeof LM !== 'undefined' && LM.isLegendWorld) ? 0 : ((typeof LM !== 'undefined' && LM.mapOffset) || this.mapOffset || 0);
            const mapOffsetXVal = this.mapOffsetX != null ? this.mapOffsetX : ((typeof LM !== 'undefined' && LM.mapOffsetX) || 0);
            const mapOffsetYVal = this.mapOffsetY != null ? this.mapOffsetY : ((typeof LM !== 'undefined' && LM.mapOffsetY) || 0);
            const GearType = closeExpr ? mapOffsetXVal + _effOffset : _effOffset;
            const closingExpr = closeExpr ? mapOffsetYVal + _effOffset : _effOffset;
            var sectorsY = (defaultSettings && defaultSettings.sectorsY) ? defaultSettings.sectorsY : 5;
            var sectorsX = (defaultSettings && defaultSettings.sectorsX) ? defaultSettings.sectorsX : 5;
            let n = Math.floor((xgh2 + closingExpr) / (currentMapSize / sectorsY));
            let r = Math.floor((t + GearType) / (currentMapSize / sectorsX));
            n = n < 0 ? 0 : n >= sectorsY ? sectorsY - 1 : n;
            r = r < 0 ? 0 : r >= sectorsX ? sectorsX - 1 : r;
            return String.fromCharCode(n + 65) + (r + 1);
        },
        shortMassFormat(value) {
            /* the team list, leaderboard mass, target and the other HUD mass texts follow Settings >
             * Mass > Mass format like the cells: Exact and Auto were shown as 12.3k there */
            var mf = defaultmapsettings.massFormat;
            if ((mf === 1 || mf === 3) && window.LMHudHelpers && LMHudHelpers.formatMass) return LMHudHelpers.formatMass(value, mf, false);
            return value < 1000 ? value : Math.round(value / 100) / 10 + 'k';
        },
        updateDeathLocations(t, e) {
            if (ogario.mapOffsetFixed) {
                this.deathLocations.push({
                    "x": t + (LM.isLegendWorld ? 0 : ogario.mapOffsetX),
                    "y": e + (LM.isLegendWorld ? 0 : ogario.mapOffsetY)
                });
                if (6 == this.deathLocations.length) {
                    this.deathLocations.shift();
                }
                this.lastDeath = this.deathLocations.length - 1;
            }
        },
        /* always on: in Expanding Land World Spectate a minimap click moves the camera there. The
         * minimap takes the mouse only while that applies; on phones the touch stylesheet owns its
         * pointer-events (tap to expand) and it is left alone. */
        _lmMmSpecPE() {
            var on = !!(LM && LM._isWorldSpectating && LM.isLegendWorld && !LM.play);
            if (!!this._lmMmSpecOn === on) return;
            var mm = document.getElementById('minimap-hud');
            if (!mm || mm.style.getPropertyPriority('pointer-events') === 'important') return;
            this._lmMmSpecOn = on;
            mm.style.pointerEvents = on ? 'auto' : '';
            mm.style.cursor = on ? 'crosshair' : '';
            if (!on) LM._lmMmHover = false;
            if (on && this._lmMmSpecEl !== mm) {
                this._lmMmSpecEl = mm;
                var app = this;
                mm.addEventListener('click', function (e) { app._lmMmSpecClick(e); });
                mm.addEventListener('mouseenter', function () { if (app._lmMmSpecOn) LM._lmMmHover = true; });
                mm.addEventListener('mouseleave', function () { LM._lmMmHover = false; });
            }
        },
        _lmMmSpecClick(e) {
            if (!this._lmMmSpecOn || !(LM._isWorldSpectating && LM.isLegendWorld && !LM.play)) return;
            if (!this.miniMap || !ogario.mapOffsetFixed || !(LM.mapSize > 0)) return;
            var rect = this.miniMap.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            /* inverse of drawMiniMap's projection: px = 9.5 + (x + r) * n, py = miniMapTop + 9.5 + (y + l) * n
             * (r/l = mapOffsetX/Y on Expanding Land) */
            var n = (defaultSettings.miniMapWidth - 18) / LM.mapSize;
            var px = (e.clientX - rect.left) * this.miniMap.width / rect.width;
            var py = (e.clientY - rect.top) * this.miniMap.height / rect.height;
            var wx = (px - 9.5) / n - ogario.mapOffsetX;
            var wy = (py - defaultSettings.miniMapTop - 9.5) / n - ogario.mapOffsetY;
            if (!Number.isFinite(wx) || !Number.isFinite(wy) || !Number.isFinite(LM.viewX) || !Number.isFinite(LM.viewY)) return;
            LM._worldSpecPanX = wx - LM.viewX;
            LM._worldSpecPanY = wy - LM.viewY;
            /* the same circular clamp as the World Spectate camera */
            var mnX = Number(LM.mapMinX), mxX = Number(LM.mapMaxX), mnY = Number(LM.mapMinY), mxY = Number(LM.mapMaxY);
            if (Number.isFinite(mnX) && Number.isFinite(mxX) && mxX > mnX && Number.isFinite(mnY) && Number.isFinite(mxY) && mxY > mnY) {
                var cx = (mnX + mxX) / 2, cy = (mnY + mxY) / 2, rad = Math.min(mxX - mnX, mxY - mnY) / 2;
                var dx = wx - cx, dy = wy - cy, dist = Math.sqrt(dx * dx + dy * dy);
                if (dist > rad && dist > 0) {
                    LM._worldSpecPanX = cx + dx * rad / dist - LM.viewX;
                    LM._worldSpecPanY = cy + dy * rad / dist - LM.viewY;
                }
            }
        },
        drawMiniMap() {
            this._lmMmSpecPE();
            /* Expanding Land: circular minimap clipping (reverts on server switch) */
            var _isCircle = !!(LM && LM.isLegendWorld);
            if (this._miniMapCircle !== _isCircle) {
                this._miniMapCircle = _isCircle;
                /* the circle as an important inline value: the HUD corners stylesheet (setHudCorners,
                 * always there since Rounded corners is a theme option) gives #minimap-hud its corners
                 * with !important, which made the circle square again */
                var _lmMmHud = document.getElementById('minimap-hud');
                if (_lmMmHud) {
                    _lmMmHud.style.setProperty('border-radius', _isCircle ? '50%' : '0', _isCircle ? 'important' : '');
                    /* the circle clips the two minimap canvases, not the box: the button rows above the
                     * minimap (shortcuts, images...) are its children placed above its top
                     * edge, and overflow:hidden on the box cut them all away. The sectors canvas sits
                     * 9 px in on each side, so its ellipse is 9 px wider than itself (the box's ellipse). */
                    _lmMmHud.style.overflow = 'visible';
                    var _lmMmC = document.getElementById('minimap'), _lmMmS = document.getElementById('minimap-sectors');
                    if (_lmMmC) _lmMmC.style.borderRadius = _isCircle ? '50%' : '';
                    if (_lmMmS) _lmMmS.style.clipPath = _isCircle ? 'ellipse(calc(50% + 9px) 50% at 50% 50%)' : '';
                }
            }
            if (ogario.mapOffsetFixed) {
                const t = defaultSettings.miniMapWidth;
                const e = defaultSettings.miniMapTop;
                const s = t + e;
                const o = t - 18;
                const a = e + 9.5;
                if (!this.miniMap) {
                    /* the HUD's minimap canvas (made at boot) and a 2d context of it */
                    this.miniMap = /** @type {HTMLCanvasElement} */ ((document.getElementById("minimap")) as HTMLCanvasElement);
                    this.miniMapCtx = /** @type {LmOgarioCtx} */ ((this.miniMap.getContext("2d")) as LmOgarioCtx);
                    this.miniMapCtx.ogarioCtx = true;
                    this.miniMap.width = t;
                    this.miniMap.height = s;
                } else if (this.miniMap.width !== t || this.miniMap.height !== s) {
                    /* Resize clears the canvas already; the sector canvas depends on both dimensions. */
                    if (this.miniMap.width !== t) this.miniMap.width = t;
                    if (this.miniMap.height !== s) this.miniMap.height = s;
                    this.resetMiniMapSectors();
                } else {
                    this.miniMapCtx.clearRect(0, 0, t, s);
                }
                //var n = o / ogario.mapSize;
                const n = (LM.mapSize > 0) ? (o / LM.mapSize) : 0;
                /*
                 * setMapOffset() already derives normal private-server
                 * translation from the actual border packet.
                 *
                 * Only Expanding Land omits LM.mapOffset. Never infer the
                 * coordinate system from the player’s current position,
                 * because that can change the minimap projection when the
                 * player crosses the map midpoint.
                 */
                const r =
                    ogario.mapOffsetX +
                    (
                        LM.isLegendWorld
                            ? 0
                            : LM.mapOffset
                    );
                const l =
                    ogario.mapOffsetY +
                    (
                        LM.isLegendWorld
                            ? 0
                            : LM.mapOffset
                    );
                this.drawSelectedCell(this.miniMapCtx);
                this.w = ogario.playerX;
                this.u = ogario.playerY;
                /* the sector (team chat %currentSector%, quadrant replies) is the player you control,
                 * not the camera: with "View on middle of the players" it is between the players */
                var _lmSecP = (typeof lmPlayerPoint === 'function' && lmPlayerPoint(false, false, this._lmSecPt || (this._lmSecPt = {}))) || { x: this.w, y: this.u };
                this.currentSector = this.calculateMapSector(_lmSecP.x, _lmSecP.y, true);
                this.miniMapCtx.font = defaultSettings.miniMapFontWeight + ' ' + (e - 6) + 'px ' + defaultSettings.miniMapFontFamily;
                this.miniMapCtx.fillStyle = defaultSettings.miniMapMyCellColor;
                this.miniMapCtx.globalAlpha = 1;
                this.miniMapCtx.fillStyle = defaultSettings.miniMapSectorColor;
                this.miniMapCtx.fillText(this.currentSector, defaultSettings.miniMapWidth - 32, e);
                if (!this.miniMapSectors) {
                    this.drawMiniMapSectors(defaultSettings.sectorsX, defaultSettings.sectorsY, o, s, a);
                }
                this.miniMapCtx.save();
                try {
                    this.miniMapCtx.translate(9.5, a);
                    if (":battleroyale" === this.gameMode && drawRender) {
                        drawRender.drawBattleAreaOnMinimap(this.miniMapCtx, o, o, n, r, l);
                    }
                    /* ── Expanding Land: Draw zone on minimap (all phases) ── */
                    if (LM.isLegendWorld && LM.mapEvent && LM.mapEvent.active && (LM.mapEvent.phase >= 1 && LM.mapEvent.phase <= 4)) {
                        var me = LM.mapEvent;
                        /* Circular zone: r = size / sqrt(pi) to match server equal-area */
                        var targetRadius = me.targetSize / Math.sqrt(Math.PI);
                        var tcx = Math.round(((me.centerX || 0) + r) * n);
                        var tcy = Math.round(((me.centerY || 0) + l) * n);
                        var tr = Math.round(targetRadius * n);
                        var mmCtx = this.miniMapCtx;
                        mmCtx.save();
                        if (me.phase === 1) {
                            mmCtx.strokeStyle = 'rgba(34, 170, 255, 0.6)';
                        } else if (me.phase === 2) {
                            mmCtx.strokeStyle = 'rgba(100, 255, 100, 0.6)';
                        } else {
                            mmCtx.strokeStyle = 'rgba(255, 50, 50, 0.8)';
                        }
                        mmCtx.lineWidth = 1;
                        mmCtx.beginPath();
                        mmCtx.arc(tcx, tcy, tr, 0, this.pi2, false);
                        mmCtx.stroke();
                        mmCtx.restore();
                    }
                    if (window.LM && window.LM.safeAreaRing && window.LM.safeAreaRing.radius > 0) {
                        var sr = window.LM.safeAreaRing;
                        var srx = Math.round((sr.x + r) * n);
                        var sry = Math.round((sr.y + l) * n);
                        var srr = Math.round(sr.radius * n);
                        this.miniMapCtx.save();
                        this.miniMapCtx.beginPath();
                        this.miniMapCtx.arc(srx, sry, srr, 0, this.pi2, false);
                        this.miniMapCtx.strokeStyle = '#ff2244';
                        this.miniMapCtx.lineWidth = 2;
                        this.miniMapCtx.fillStyle = 'rgba(255, 34, 68, 0.15)';
                        this.miniMapCtx.fill();
                        this.miniMapCtx.stroke();
                        this.miniMapCtx.restore();
                    }
                    /* the same list age as the game canvas: a list that stopped coming is not drawn
                     * here either (it was kept on the minimap for as long as the socket stayed open) */
                    if (defaultmapsettings.showMiniMapGhostCells && !lmGhostListExpired(ogario, Date.now())) {
                        var h = ogario.ghostCells;
                        this.miniMapCtx.beginPath();
                        var c = 0;
                        for (; c < h.length; c++) {
                            if (!h[c].inView) {
                                var u = ~~((h[c].x + r) * n);
                                var d = ~~((h[c].y + l) * n);
                                if (u >= 0 && u <= o && d >= 0 && d <= o) {
                                    this.miniMapCtx.moveTo(u, d);
                                    this.miniMapCtx.arc(u, d, ~~(h[c].size * n), 0, this.pi2, false);
                                }
                            }
                        }
                        this.miniMapCtx.fillStyle = defaultSettings.miniMapGhostCellsColor;
                        this.miniMapCtx.globalAlpha = defaultSettings.miniMapGhostCellsAlpha;
                        this.miniMapCtx.shadowColor = defaultSettings.miniMapGhostCellsColor;
                        this.miniMapCtx.shadowBlur = 10;
                        this.miniMapCtx.shadowOffsetX = 0;
                        this.miniMapCtx.shadowOffsetY = 0;
                        this.miniMapCtx.fill();
                        this.miniMapCtx.globalAlpha = 1;
                        this.miniMapCtx.shadowBlur = 0;
                    }
                    if (defaultmapsettings.showMiniMapGuides) {
                        u = Math.round((ogario.playerX + r) * n);
                        d = Math.round((ogario.playerY + l) * n);
                        this.miniMapCtx.lineWidth = 1;
                        this.miniMapCtx.strokeStyle = defaultSettings.miniMapGuidesColor;
                        this.miniMapCtx.beginPath();
                        this.miniMapCtx.moveTo(u, 0);
                        this.miniMapCtx.lineTo(u, o - 1);
                        this.miniMapCtx.moveTo(0, d);
                        this.miniMapCtx.lineTo(o - 1, d);
                        this.miniMapCtx.stroke();
                    }
                    if (defaultmapsettings.showExtraMiniMapGuides) {
                        u = Math.round((ogario.playerX + r) * n);
                        d = Math.round((ogario.playerY + l) * n);

                        //draw the yellow on minimap
                        this.miniMapCtx.beginPath();
                        this.miniMapCtx.lineWidth = 1;
                        this.miniMapCtx.strokeStyle = defaultSettings.miniMapSectorColor;
                        var mapRangeX = legendmod.mapMaxX - legendmod.mapMinX;
                        var mapRangeY = legendmod.mapMaxY - legendmod.mapMinY;
                        var miniax = (mapRangeX && legendmod.viewScale) ? legendmod.canvasWidth / mapRangeX / legendmod.viewScale : 0; //CORRECT — guarded
                        var miniay = (mapRangeY && legendmod.viewScale) ? legendmod.canvasHeight / mapRangeY / legendmod.viewScale : 0; //CORRECT — guarded
                        /* drawMiniMapSectors above found it (#minimap-sectors is in the HUD) */
                        var minidaxx = /** @type {HTMLCanvasElement} */ ((application.miniMapSectors) as HTMLCanvasElement).width * miniax;
                        var minidayy = /** @type {HTMLCanvasElement} */ ((application.miniMapSectors) as HTMLCanvasElement).width * miniay;

                        var fixminidaxx = u - (minidaxx / 2);
                        var fixminidayy = d - (minidayy / 2);

                        this.miniMapCtx.rect(fixminidaxx, fixminidayy, minidaxx, minidayy);
                        this.miniMapCtx.stroke();

                    }
                    //
                    if (LM.arrowFB && LM.arrowFB[0]) {
                        /* Per frame: a sticky flag hid the friend for the rest of the session
                         * once the nick had been in the teamboard. */
                        var fbIncluded = false;
                        if (application.top5) {
                            for (var temp = 0; temp < application.top5.length; temp++) {
                                if (application.top5[temp] && application.top5[temp].nick === LM.arrowFB[0].nick) {
                                    fbIncluded = true;
                                    break;
                                }
                            }
                        }
                        LM.arrowFB[0].isIncluded = fbIncluded;

                        /* AP-17: an arrow of an older connection (opcode 160 stores its _connectSeq) is not drawn */
                        if (LM.arrowFB[0].visible && LM.arrowFB[0].seq === (LM._connectSeq || 0) && !fbIncluded) { //Yahnych
                            /* opcode 160 already stores the position in the local (mirrored) frame,
                             * so draw it as is (translating again mirrored it back). */
                            var fbX = LM.arrowFB[0].x;
                            var fbY = LM.arrowFB[0].y;
                            this.miniMapCtx.save();
                            try {
                                this.miniMapCtx.beginPath();
                                this.miniMapCtx.arc((fbX + r) * n, (fbY + l) * n, defaultSettings.miniMapMyCellSize, 0, this.pi2, false);
                                this.miniMapCtx.closePath();
                                this.miniMapCtx.lineWidth = defaultSettings.miniMapMyCellStrokeSize;
                                this.miniMapCtx.strokeStyle = 'white';
                                this.miniMapCtx.stroke();
                                this.miniMapCtx.fillStyle = 'blue';
                                this.miniMapCtx.fill();
                                this.miniMapCtx.font = `${defaultSettings.miniMapNickFontWeight} ${defaultSettings.miniMapNickSize}px ${defaultSettings.miniMapNickFontFamily}`;
                                this.miniMapCtx.textAlign = 'center';
                                this.miniMapCtx.textBaseline = "bottom";
                                if (defaultSettings.miniMapNickStrokeSize > 0) {
                                    this.miniMapCtx.lineWidth = defaultSettings.miniMapNickStrokeSize;
                                    this.miniMapCtx.strokeStyle = defaultSettings.miniMapNickStrokeColor;
                                    this.miniMapCtx.strokeText('🔹' + LM.arrowFB[0].nick + '🔹', (fbX + r) * n, (fbY + l) * n - (defaultSettings.miniMapTeammatesSize * 2 + 2.5));
                                }
                                this.miniMapCtx.fillStyle = defaultSettings.miniMapNickColor;
                                this.miniMapCtx.fillText('🔹' + LM.arrowFB[0].nick + '🔹', (fbX + r) * n, (fbY + l) * n - (defaultSettings.miniMapTeammatesSize * 2 + 2.5));
                            } catch (eArrowFB) { } finally {
                                this.miniMapCtx.restore();
                            }
                        }
                    }
                    //				
                    /* optional own trail: a point every 500 ms, last 120 (~60 s); cleared when not
                     * playing, on a map size change and on a jump (respawn, multibox swap). While
                     * multibox units play it is P1's own path in P1's colour (the camera may be on a
                     * unit or between the players); each unit's own trail, in its slot colour, comes
                     * with its dot (lmMbMiniMapMarkers). One rule for all: lmMiniMapTrail */
                    if (defaultmapsettings.showMiniMapTrail) {
                        var _lmTr = this._lmTrail || (this._lmTrail = []);
                        var _lmTrX = ogario.playerX, _lmTrY = ogario.playerY, _lmTrMb = !!LM.multiBoxPlayerExists;
                        if (_lmTrMb && ogario.playerCells && ogario.playerCells.length && Number.isFinite(ogario.viewXTrue) && Number.isFinite(ogario.viewYTrue)) {
                            _lmTrX = ogario.viewXTrue;
                            _lmTrY = ogario.viewYTrue;
                        }
                        if (!ogario.play || this._lmTrailMap !== LM.mapSize) {
                            _lmTr.length = 0;
                            this._lmTrailMap = LM.mapSize;
                        } else {
                            var _lmTrNow = Date.now(), _lmTrTick = _lmTrNow - (this._lmTrailT || 0) >= LM_MINIMAP_TRAIL_MS;
                            if (_lmTrTick) this._lmTrailT = _lmTrNow;
                            lmMiniMapTrail(this.miniMapCtx, _lmTr, _lmTrX, _lmTrY, _lmTrTick, LM.mapSize, r, l, n,
                                _lmTrMb ? lmMbSlotColor(1) : defaultSettings.miniMapMyCellColor);
                        }
                    }
                    /* multibox: a dot for each of our players in its slot colour, with the setting each
                     * unit's trail too (lmMbMiniMapMarkers); else (or none placed) the own dot on the
                     * camera centre as before */
                    if (!lmMbMiniMapMarkers(this.miniMapCtx, r, l, n, defaultSettings, defaultmapsettings.showMiniMapTrail)) {
                        this.miniMapCtx.beginPath();
                        this.miniMapCtx.arc((ogario.playerX + r) * n, (ogario.playerY + l) * n,
                            defaultSettings.miniMapMyCellSize, 0, this.pi2, false);
                        this.miniMapCtx.closePath();
                        if (defaultSettings.miniMapMyCellStrokeSize > 0) {
                            this.miniMapCtx.lineWidth = defaultSettings.miniMapMyCellStrokeSize;
                            this.miniMapCtx.strokeStyle = defaultSettings.miniMapMyCellStrokeColor;
                            this.miniMapCtx.stroke();
                        }
                        this.miniMapCtx.fillStyle = defaultSettings.miniMapMyCellColor;
                        this.miniMapCtx.fill();
                    }
                    if (this.teamPlayers.length) {
                        c = 0;
                        /* Expanding Land: teammate positions (opcode 30 / PPv7) are getPlayerX(),
                         * which already adds ogario.mapOffsetX; adding it again drew them half a
                         * map to the bottom-right of where they are. */
                        for (; c < this.teamPlayers.length; c++) {
                            /* Expanding Land: Legend Mod teammates send getPlayerX() (playerX + mapOffsetX),
                             * which is already in the own dot's frame, so they need no margin (adding
                             * mapOffsetX again put them a whole half-map down-right). A teammate that ever
                             * reports a negative coordinate sends raw centred coordinates (another client):
                             * keep adding mapOffsetX for that one. Other servers unchanged. */
                            var _tmMargin = LM.mapOffset;
                            if (LM.isLegendWorld) {
                                var _tm = this.teamPlayers[c];
                                if (_tm.x < 0 || _tm.y < 0) _tm._elRawCoords = true;
                                _tmMargin = _tm._elRawCoords ? ogario.mapOffsetX : 0;
                            }
                            /* a null colour (none received yet) leaves fillStyle as it was */
                            this.teamPlayers[c].drawPosition(this.miniMapCtx, _tmMargin, n, this.privateMiniMap, this.targetID, /** @type {string} */ ((application.teamPlayers[c].color) as string));
                        }
                    }
                    if (LM._lmPings && LM._lmPings.length) this.drawLmPingsMiniMap(this.miniMapCtx, r, l, n);
                    if (this.deathLocations.length > 0) {
                        /* Expanding Land stores the raw position (updateDeathLocations): draw it
                         * with the own dot's offsets r/l, or it landed toward the top-left. */
                        var _effDeathOffX = (LM.isLegendWorld ? r : LM.mapOffset);
                        var _effDeathOffY = (LM.isLegendWorld ? l : LM.mapOffset);
                        u = Math.round((this.deathLocations[this.lastDeath].x + _effDeathOffX) * n);
                        d = Math.round((this.deathLocations[this.lastDeath].y + _effDeathOffY) * n);
                        var f = Math.max(defaultSettings.miniMapMyCellSize - 2, 4);
                        this.miniMapCtx.lineWidth = 1;
                        this.miniMapCtx.strokeStyle = this.deathLocations.length - 1 === this.lastDeath ? defaultSettings.miniMapDeathLocationColor : "#FFFFFF";
                        this.miniMapCtx.beginPath();
                        this.miniMapCtx.moveTo(u - f, d);
                        this.miniMapCtx.lineTo(u + f, d);
                        this.miniMapCtx.moveTo(u, d - f);
                        this.miniMapCtx.lineTo(u, d + f);
                        this.miniMapCtx.stroke();
                    }
                } catch (eMiniMap) {
                    console.error('[OGARIO MINIMAP DRAW EXCEPTION]', eMiniMap);
                } finally {
                    this.miniMapCtx.restore();
                }
            }
        },
        drawMiniMapSectors(x, y, size, height, scale) {
            this.miniMapSectors = /** @type {HTMLCanvasElement | null} */ ((document.getElementById('minimap-sectors')) as HTMLCanvasElement | null); /* the sectors canvas */
            if (!this.miniMapSectors) return;
            const ctx = /** @type {LmOgarioCtx} */ ((this.miniMapSectors.getContext('2d')) as LmOgarioCtx); /* a 2d canvas */
            ctx.ogarioCtx = true;
            this.miniMapSectors.width = size;
            this.miniMapSectors.height = height;
            ctx.fillStyle = '#FFFFFF';
            this.dTok(ctx, size - 1);
            drawRender.drawSectors(ctx, ogario.mapOffsetFixed, x, y, 0.5, scale, size - 0.5, height - 9.5, defaultSettings.miniMapSectorsColor, defaultSettings.miniMapSectorsColor, 1, false);
        },
        resetMiniMapSectors() {
            this.miniMapSectors = null;
        },
        drawSelectedCell(ctx) {
            if (ogario.play && ogario.playerSplitCells > 1 && (defaultmapsettings.splitRange || defaultmapsettings.oppColors || defaultmapsettings.oppRings || defaultmapsettings.showStatsSTE)) {
                ctx.fillStyle = '#FFFFFF';
                ctx.globalAlpha = this.selectBiggestCell ? 0.6 : 0.3;
                ctx.beginPath();
                ctx.arc(48, 15, 6, 0, this.pi2, false);
                ctx.closePath();
                ctx.fill();
                ctx.globalAlpha = this.selectBiggestCell ? 0.3 : 0.6;
                ctx.beginPath();
                ctx.arc(60, 15, 4, 0, this.pi2, false);
                ctx.closePath();
                ctx.fill();
            }
        },
        dTok(ctx, size) {
            ctx.font = defaultSettings.miniMapFontWeight + ' ' + (defaultSettings.miniMapTop - 6) + 'px ' + defaultSettings.miniMapFontFamily;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'top';
            //ctx.fillText(minimapText, size, 7);
        },
        /*            drawTeammatesInd(ctx, e, i, s) {
                        this.indicator && ctx.drawImage(this.indicator, e - 45, i - s - 90);
                    }, 
        drawCellInfo(ctx, e, s, o, a, n, r, l, h, c, u, d) {
            //if (!n && !h && (ctx.globalAlpha = i.globalAlpha, defaultmapsettings.teammatesInd && d && !l && a <= 200 && this.drawTeammatesInd(ctx, s, o, a), !defaultmapsettings.noNames || defaultmapsettings.showMass)) {
            if (!n && !h && (ctx.globalAlpha = ogario.globalAlpha, defaultmapsettings.teammatesInd && d && !l && a <= 200 && drawRender.drawTeammatesInd(ctx, s, o, a), !defaultmapsettings.noNames || defaultmapsettings.showMass)) {
                var f = false;
                if (l || r || !(f = this.setAutoHideCellInfo(a)) || !defaultmapsettings.autoHideNames || !defaultmapsettings.autoHideMass) {
                    var m = null;
                    if (!this.cells.hasOwnProperty(e)) return (m = new ogarbasicassembly(s, o, r, l, defaultmapsettings.shortMass, defaultmapsettings.virMassShots)).setMass(a), m.setNick(c), void(this.cells[e] = m);
                    (m = this.cells[e]).update(s, o, a, r, l, c),
                        m.setDrawing(defaultmapsettings.optimizedNames, defaultmapsettings.shortMass, defaultmapsettings.virMassShots, defaultmapsettings.namesStroke, defaultmapsettings.massStroke),
                        m.setDrawingScale(ogario.viewScale, defaultSettings.namesScale, defaultSettings.massScale, defaultSettings.virMassScale, defaultSettings.strokeScale),
                        ctx.globalAlpha = defaultSettings.textAlpha, defaultmapsettings.noNames || f && defaultmapsettings.autoHideNames || l && defaultmapsettings.hideMyName || d && defaultmapsettings.hideTeammatesNames || m.drawNick(ctx, defaultSettings.namesColor, defaultSettings.namesFontFamily, defaultSettings.namesFontWeight, defaultSettings.namesStrokeColor),
                        !defaultmapsettings.showMass || f && defaultmapsettings.autoHideMass || l && defaultmapsettings.hideMyMass || defaultmapsettings.hideEnemiesMass && !l && !r || m.drawMass(ctx, defaultSettings.massColor, defaultSettings.massFontFamily, defaultSettings.massFontWeight, defaultSettings.massStrokeColor) && (window.ExternalScripts && window.legendmod5.mergeTimer && m.drawMerge(ctx, defaultSettings.massColor, defaultSettings.massFontFamily, defaultSettings.massFontWeight, defaultSettings.massStrokeColor));
                }
            }
        },*/
        setVirusColor(size) {
            const floor = Math.floor(size * size / 100);
            if (floor > 183) {
                return '#C80000';
            }
            return defaultSettings.virusColor;
        },
        setVirusStrokeColor(size) {
            /* against the player you control: the selected unit while it has own cells (compareCells,
             * as its split ranges and stats), also with the main player dead; else the main player */
            const _lmVp = ogario._lmUnitPlaying && getActiveSpect(window.multiboxPlayerEnabled) || ogario;
            if ((ogario.play || _lmVp !== ogario) && _lmVp.playerMaxMass !== 0) {
                const floor = Math.floor(size * size / 100);
                const _lmVDiv = this.selectBiggestCell ? _lmVp.playerMaxMass : _lmVp.playerMinMass;
                if (!_lmVDiv) return defaultSettings.virusStrokeColor;
                const biggestCell = floor / _lmVDiv;
                if (biggestCell > 0.76) {
                    return '#FFDC00';
                }
                return '#C80000';
            }
            return defaultSettings.virusStrokeColor;
        },
        setAutoHideCellInfo(t) {
            return t <= 40 || ogario.viewScale < 0.5 && t < 550 && t < 25 / ogario.viewScale;
        },
        /* ─── §4.11 Party System ─── */
        setParty() {
            let value = $('#party-token').val();
            var gmVal = $('#gamemode').val();
            this.gameMode = ogario.gameMode = gmVal;
            if (_lmElTeamsActive(ogario)) this.gameMode = ogario.gameMode = ':teams';
            /* the Battle Royale button and HUD follow the mode */
            this.syncQuickPanels();
            if (this.gameMode !== ':party' || !value) {
                return;
            }
            let newValue = value;
            if (value.indexOf('#') !== -1) {
                value = value.split('#');
                newValue = value[1];
            }
            if (this.partyToken !== newValue) {
                this.partyToken = newValue;
                this.flushSkinsMap();
                this.flushChatData();
                this.cancelTargeting();
            }
        },
        createParty() {
            $('#create-party-btn').click();
        },
        joinParty() {
            const value = $('#party-token').val();
            if (!value) {
                return;
            }
            $('#pre-join-party-btn').click();
            $('.party-token').val(value);
            $('#join-party-btn').click();
        },
        leaveParty() {
            $('#party-token, .party-token').val('');
            $('#leave-party-btn').click();
        },
        closeParty() {
            $('#party-token, .party-token').val('');
            $('.party-icon-back').click();
        },
        /* keepSkins: a replay's world reset (lmReplayResetWorld) keeps the skins map: it holds the
         * recording's skins (Replay Studio applySkins) and is not the live recording's to save */
        /** @param {boolean} [keepSkins] */
        flushData(keepSkins?: boolean) {
            this.flushPartyData();
            if (!keepSkins) this.flushSkinsMap();
            this.flushChatData();
            this.cancelTargeting();
            ogario.play = false;
            ogario.playerColor = null;
        },
        /* Forget what was sent on the previous relay connection, so the next
         * sendPartyData() sends nick, tag, skin, colour and tokens again. */
        _lmResetSentPartyData() {
            this.lastSentNick = '';
            this.lastSentClanTag = null;
            this.lastSentSkinURL = '';
            this.lastSentCustomColor = '';
            this.lastSentPartyToken = '';
            this.lastSentServerToken = '';
        },
        flushPartyData() {
            this.teamPlayers = [];
            this.parties = [];
            this._lmResetSentPartyData();
        },
        flushCells() {
            this.cells = {};
        },
        /* Send opcode 206 to the Expanding Land server requesting a full view resync.
         * Called when the tab becomes visible after being backgrounded. The server
         * responds with ClearAll + fresh ADD packets for all visible cells. */
        sendResyncRequest() {
            if (!legendmod.isSocketOpen || !legendmod.isSocketOpen()) return;
            /* 206 exists only on Expanding Land; agar.io and the other servers never get it. */
            if (!_isExpandingLandClient(legendmod)) return;
            try {
                var view = legendmod.createView(1);
                view.setUint8(0, 206); /* 0xCE = resync request */
                legendmod.sendMessage(view);

            } catch (e) { /* ignore if socket not ready */ }
        },
        flushSkinsMap() {
            //
            //this.lastIP = localStorage.getItem("lastIP");
            //if (RecordedArenasSpecifications[this.lastIP]) window.RecordedArenasSpecifications[this.lastIP].push(this.customSkinsMap)
            //
            //if (window.temporaryRecordedProtocol2 && RecordedArenasSpecifications[window.temporaryRecordedProtocol2]) window.RecordedArenasSpecifications[window.temporaryRecordedProtocol2].push(JSON.stringify(this.customSkinsMap))
            if (window.temporaryRecordedProtocol && RecordedArenasSpecifications[window.temporaryRecordedProtocol]) window.RecordedArenasSpecifications[window.temporaryRecordedProtocol].push(JSON.stringify(this.customSkinsMap))
            this.customSkinsMap = Object.create(null);
            this.vanillaSkinKeys = Object.create(null);
            /* the last skin seen per name (vanillaskins) is this server's too: it grew by every name
             * of every server and gave name-only lookups (ghost cells) a skin from an earlier server */
            this.nickSkinSeen = Object.create(null);
            this._lmNickSkinSeenN = 0;
        },
        flushChatData() {
            this.chatUsers = {};
        },
        /* ─── §4.12 WebSocket Management ─── */
        getWS(ws) {
            if (ws) {
                this.ws = ws;
                var _wsHost = typeof _lmAddrParts === 'function'
                    ? _lmAddrParts(ws).host
                    : (/^[a-z]+:\/\/([^/:?#]+)/i.exec(String(ws)) || ['', ''])[1].toLowerCase();
                if (_wsHost === 'imsolo.pro.replay') {
                    var _curSeq = window.legendmod ? (window.legendmod._connectSeq || 0) : 0;
                    if (_lmPendingReplay && _lmPendingReplay.seq === replayJoinSeq && _lmPendingReplay.acceptedGen === null) {
                        _lmPendingReplay.acceptedGen = _curSeq;
                    } else if (_lmPendingReplay && _lmPendingReplay.acceptedGen !== _curSeq) {
                        replayJoinSeq++;
                        _lmPendingReplay = null;
                    }
                } else {
                    replayJoinSeq++;
                    _lmPendingReplay = null;
                    window.replayToken = null;
                }
                this.createServerToken();
                this.updateServerInfo();
                //if (-1 === this.ws.indexOf('agar.io')) {
                if (-1 === this.ws.indexOf('agario.miniclippt')) { //2024
                    // fix disconnect?
                    //this.closeConnection();
                }
            }
        },
        recreateWS(token) {
            var joinSeq = ++replayJoinSeq;
            _lmPendingReplay = null;
            window.replayToken = null;
            if (!token) return null;
            //const serverFormat30072024 = /web-arenas-live-v25-0-(.+)\.agario\.miniclippt\.com\/(\d+-\d+-\d+-\d+)/            // 30/8/2024 
            this.tokenNeedToBtoa = false
            var text = null;
            var isReplayReq = /^replay(?:\^|$)/i.test(token) ||
                (typeof _lmAddrParts === 'function'
                    ? _lmAddrParts(token).host === 'imsolo.pro.replay'
                    : /^(?:wss?:\/\/)?imsolo\.pro\.replay(?:[:/?#]|$)/i.test(token));
            if (isReplayReq) {
                $('#region').val("Private")
                master.setRegion("Private");
                deleteGamemode(true);
                text = "wss://imsolo.pro.replay:2000"
                //core.connect("wss://imsolo.pro.replay:2000")
                window.replayToken = token
                /** @type {string | undefined} */
                var specialReplay: string | undefined
                if (/^replay\^/i.test(token)) {
                    specialReplay = token.slice(token.indexOf('^') + 1)
                }
                var replayReq = { seq: joinSeq, token: token, acceptedGen: /** @type {number | null} */ ((null) as number | null) };
                _lmPendingReplay = replayReq;

                setTimeout(function () {
                    if (joinSeq !== replayJoinSeq) return;
                    /* the player joined a real server or disconnected within these 500 ms: keep its token, no playback */
                    var lm = window.legendmod;
                    var isReplayWs = !!(lm && lm.ws && (typeof _lmAddrParts === 'function'
                        ? _lmAddrParts(lm.ws).host === 'imsolo.pro.replay'
                        : /^(?:wss?:\/\/)?imsolo\.pro\.replay(?:[:/?#]|$)/i.test(String(lm.ws))));
                    var connLost = !!(lm && (lm._lmConnState === 'idle' || lm._lmConnState === 'closing'));
                    var genMismatch = !!(replayReq.acceptedGen !== null && lm && (lm._connectSeq || 0) !== replayReq.acceptedGen);
                    if (!isReplayWs || connLost || genMismatch) {
                        if (window.replayToken === token) window.replayToken = null;
                        if (_lmPendingReplay === replayReq) _lmPendingReplay = null;
                        return;
                    }
                    if (_lmPendingReplay === replayReq) _lmPendingReplay = null;
                    $('#server-token').val(token)
                    if (window.replayToken === token) window.replayToken = null
                    //console.log("replay")
                    /* undefined (a plain replay token) is handled by playReplayLM's own check (temp && ...) */
                    playReplayLM(/** @type {string} */ ((specialReplay) as string))

                }, 500);
                //return null
            }
            else {
                var decoded = decodeLiveAddress(token);
                this.tokenNeedToBtoa = decoded.needBtoa;
                return decoded.ws;
            }
            return text;
        },
        createServerToken() {
            this.tokenNeedToBtoa = false;
            var identity = deriveServerIdentity(this.ws, window._lmIsRoomUrl);
            this.tokenNeedToBtoa = identity.needBtoa;
            if ('serverIP' in identity) this.serverIP = /** @type {string} */ ((identity.serverIP) as string);
            if ('serverArena' in identity) this.serverArena = /** @type {string} */ ((identity.serverArena) as string);
            var text = identity.text;
            if (text) {
                if (this.serverToken !== text) {
                    this.serverToken = text;
                    /* death markers belong to the previous server (and its coordinate frame) */
                    this.deathLocations = []; this.lastDeath = -1;
                    /* skin downloads still waiting were for the previous server's players */
                    if (window._skinLoadQueue && window._skinLoadQueue.dropQueued) window._skinLoadQueue.dropQueued();
                    if (window.LMEvents._has('serverChange')) window.LMEvents.emit('serverChange', { host: _lmHostOnly(this.ws) });
                    this.flushData();
                    this.flushCells();
                }
                this.partyToken = '';
                const matchPartyId = this.ws.match(/party_id=([A-Z0-9]{6})/);
                if (matchPartyId) {
                    this.partyToken = matchPartyId[1];
                    changeUrl();
                }
            } else {
                this.serverToken = '';
                this.partyToken = '';
            }
        },
        updateServerInfo() {
            /* A box the player is typing in keeps the typing: a reconnect (or any other connect)
             * meanwhile wrote the current server there, and the rest of the typed address went
             * after it (wss://ffa.legendmod.ml:8080gendmod.ml/el-teams). */
            /* private room: the box shows the room without its spent single-use ticket (?t=), as the token */
            _lmSetTokenBox('#server-ws', window._lmIsRoomUrl && window._lmIsRoomUrl(this.ws) ? String(this.ws).split('?')[0] : this.ws);
            _lmSetTokenBox('#server-token', this.serverToken);
            _lmSetTokenBox('#party-token, .party-token', this.partyToken);
            /* Notify LMexpress callers that server-token is now populated */
            $(document).trigger('lm:serverTokenReady', [this.serverToken]);
        },
        gameServerConnect(ws) {
            if (!ws) {
                return;
            }
            /* a private room address (#server-connect): its ticket is single use, the room window
             * asks the broker for a new one (as gameServerJoin) */
            if (window._lmIsRoomUrl && window._lmIsRoomUrl(ws) && typeof window._lmRoomOpen === 'function') {
                var _lmRoomWs = /\/el-room\/([A-HJ-NP-Z2-9]{6})(?:[?&#]|$)/.exec(ws);
                window._lmRoomOpen('join', _lmRoomWs ? _lmRoomWs[1] : undefined);
                return;
            }
            if (ws.indexOf('ws://') !== 0 && ws.indexOf('wss://') !== 0) {
                if (ws === 'localhost') {
                    ws = 'ws://localhost:8080'; //localhost without port defaults to 8080
                } else if (ws.indexOf('localhost') === 0 || ws.indexOf('127.0.0.1') === 0) {
                    ws = 'ws://' + ws;
                } else {
                    ws = 'wss://' + ws;
                }
            }
            this.skipServerData = true
            /* the typed address is joined: the box shows this server's token again */
            _lmTokenBoxDone('#server-ws, #server-token');
            /* A server the user picked (token, ?sip= link, IP, quick respawn) wins over a
             * findServer / party getToken reply or delayed auto-reconnect still pending in
             * master: those would otherwise move the player to another arena. */
            var _lmMaster = window.master;
            if (_lmMaster && typeof _lmMaster.connectionGeneration === 'number') {
                _lmMaster.connectionGeneration++;
                _lmMaster.curValidFindServer++;
                clearTimeout(_lmMaster.findServerTimer);
                _lmMaster.findServerTimer = null;
            }
            window.core && window.core.connect && window.core.connect(ws);
        },
        gameServerReconnect() {

            /*if (window.MC && window.MC.reconnect) {
                window.MC.reconnect();
                return;
            }*/
            //if ()
            /* private room: the used ticket cannot reconnect, the room window asks for a new one */
            if (window._lmIsRoomUrl && window._lmIsRoomUrl(legendmod.ws) && typeof window._lmRoomOpen === 'function') {
                window._lmRoomOpen('rejoin');
                return;
            }
            if (!legendmod.integrity) {
                /* "Private room" (5003) has no server: hop past it */
                var _lmNextGm = $('#gamemode option:selected').next();
                if (_lmNextGm.is('option[value="5003"]')) _lmNextGm = _lmNextGm.next();
                if (_lmNextGm.length > 0) {
                    _lmNextGm.prop('selected', 'selected').change();
                } else {
                    $('#gamemode option:first').prop('selected', 'selected').change();
                }
                //$('#gamemode option[value=34]').prop('selected', 'selected').change();
            } else if (legendmod.integrity) {
                if (window.master && window.master.reconnect) window.master.reconnect();
            }
        },
        gameServerJoin(token) {
            /* a private room token: the room window asks the broker for a ticket */
            var _lmRoomTk = /\/el-room\/([A-HJ-NP-Z2-9]{6})(?:[?&#]|$)/.exec(String(token || ''));
            if (_lmRoomTk && typeof window._lmRoomOpen === 'function') { window._lmRoomOpen('join', _lmRoomTk[1]); return; }
            const ws = this.recreateWS(token);
            if (ws) {
                this.skipServerData = true;
                this.gameServerConnect(ws);
            }
        }
    });

    /* lm-server-codec:begin */
    /** Convert a non-replay server token without changing application or connection state.
     * @param {string} token @returns {{ ws: string | null, needBtoa: boolean }} */
    function decodeLiveAddress(token: string): { ws: string | null, needBtoa: boolean } {
        var text = null, needBtoa = false;
        if (/^[a-zA-Z0-9=+\/]{12,}$/.test(token)) {
            var atobToken = token;
            if (!text && atobToken.search(/agar\.io/) === -1) {
                text = 'wss://' + atobToken;
                return { ws: text, needBtoa: needBtoa };
            }
            if (/[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}:[0-9]{1,4}/.test(atobToken)) {
                text = 'wss://ip-' + atobToken.replace(/\./g, '-').replace(':', '.agar.io:');
            }
        }
        /* an arena token is base36 of the packed region + IP, at most 7 characters (below 36^7,
         * createServerToken pads it to 7): a longer bare name ('localhost') is a host below */
        else if (!text && /^[a-z0-9]{5,7}$/.test(token)) {
            const parts = fromLong(parseInt(token, 36));
            const server = parts.slice(1, 5).join('-');
            const region = awsRegions[parts[0]];
            text = `wss://web-arenas-live-v25-0.agario.miniclippt.com/${region}/${server}`; // 30/8/2024
        } else if (!token.includes("s://")) {
            needBtoa = true;
            if (token === 'localhost') {
                text = 'ws://localhost:8080'; //localhost without port defaults to 8080
            } else if (token.indexOf('localhost') === 0 || token.indexOf('127.0.0.1') === 0) {
                text = 'ws://' + token; //localhost with port or 127.0.0.1
            } else {
                text = 'wss://' + token; //private servers
            }
        } else {
            needBtoa = true;
            text = token; //private servers
        }
        return { ws: text, needBtoa: needBtoa };
    }

    /** Derive the existing token representation without flushing any world or replay state.
     * @param {string} ws @param {((url: string) => boolean) | undefined} isRoomUrl
     * @returns {{ text: string | null | undefined, needBtoa: boolean, serverIP?: string, serverArena?: string }} */
    function deriveServerIdentity(ws: string, isRoomUrl: ((url: string) => boolean) | undefined): { text: string | null | undefined, needBtoa: boolean, serverIP?: string, serverArena?: string } {
        /** @type {{ text: string | null | undefined, needBtoa: boolean, serverIP?: string, serverArena?: string }} */
        var result: { text: string | null | undefined, needBtoa: boolean, serverIP?: string, serverArena?: string } = { text: null, needBtoa: false };
        var matchOld = ws.match(/ip-\d+/);
        var matchNew = ws.match(/live-arena-([\w\d]+(\.tech)?)\.agar\.io/);
        var matchNew2 = ws.match(/livec-arena-([\w\d]+(\.tech)?)\.agar\.io\:[\w\d]+/); //original private servers
        var matchNew3 = ws.includes('agario.miniclippt.com'); //original agario servers 2024
        const serverFormat30072024 = ws.match(/web-arenas-live-v25-0\.agario\.miniclippt\.com\/(.+)\/(\d+-\d+-\d+-\d+)/); // 30/8/2024
        var text = null;
        if (matchOld) {
            matchOld = ws.replace('.agar.io', '').replace(/-/g, '.').match(/[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}:[0-9]{1,4}/);
            if (matchOld) {
                result.serverIP = matchOld[0];
                text = result.serverIP;
            }
        }
        if (ws.search(/wss?:\/\//) > -1 && ws.search(/agar\.io/) === -1 && ws.search(/agario/) === -1) {
            /* the search above found wss?:// */
            text = /** @type {RegExpMatchArray} */ ((ws.match(/wss?:\/\/(.+)/)) as RegExpMatchArray)[1];
            /* private room: the ticket (?t=) differs per player and join; the room is the same for all */
            if (isRoomUrl && isRoomUrl(ws)) text = text.split('?')[0];
            result.needBtoa = true;
            result.serverIP = text;
        }
        if (!text && serverFormat30072024) {
            const [, region, ip] = serverFormat30072024;
            const regionIndex = awsRegions.indexOf(region);
            if (regionIndex >= 0 && regionIndex <= ranges[0]) {
                const arr = [regionIndex].concat(ip.split('-').map((n) => parseInt(n, 10)));
                result.serverArena = toLong(arr).toString(36).padStart(7, '0');
            } else {
                /* The packed token has room for region indices 0-10 only: a later or
                 * unknown region decoded to another region/IP. Share the arena URL
                 * itself, which recreateWS (also in older versions) opens as is. */
                result.serverArena = 'wss://web-arenas-live-v25-0.agario.miniclippt.com/' + region + '/' + ip;
            }
            text = result.serverArena;
        }
        if (!text && matchNew3) {
            result.serverArena = ws.split('/')[3];
            text = result.serverArena;
        }
        if (!text && matchNew) {
            result.serverArena = matchNew[1];
            text = result.serverArena;
        }
        if (!text && matchNew2) {
            result.serverArena = matchNew2[0];
            text = result.serverArena;
        }
        result.text = text;
        return result;
    }
    /* lm-server-codec:end */

    window._lmCore_app_skins = true;
})();
