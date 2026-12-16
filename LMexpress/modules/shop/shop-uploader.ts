// @ts-check
/* shop-uploader.js — Custom skin image quantization, PNG8 Web Worker, and upload UI.
 *
 * Extracted from skinsAndDeals.js (`SpecialDeals` embedded custom skin uploader).
 *
 * Exposes on LM.shop:
 *   bindShopUploaderEvents()
 *   processSkinImageToModal(src)
 *   validateAgarPNG8(pngBytes)
 *   getOfficialAgarUPNG()
 *   ensureAgarUPNG()
 */
(function () {
    'use strict';
    if (window._lmShopUploaderLoaded) return;
    window._lmShopUploaderLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.shop present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { shop: window.LM.shop || {} });

    var LM_SKIN_MAX_PNG_BYTES = 31500;
    var LM_SKIN_ENCODE_STEPS = [
        [16, 1], [12, 1], [16, 0.75], [8, 1], [12, 0.75],
        [8, 0.75], [16, 0.5], [8, 0.5], [6, 0.5], [4, 0.5], [4, 0.375]
    ];

    /** @type {Worker | null} */
    var _lmPNG8Worker: Worker | null = null;
    /** @type {string} the worker's blob URL, made once: the worker restarts after 30 s idle */
    var _lmPNG8WorkerUrl: string = '';
    /** @type {number | null} */
    var _lmPNG8WorkerIdleTimer: number | null = null;
    var _lmPNG8Seq = 0;
    /** @type {Record<string, LmPng8Job>} encode job id -> its promise */
    var _lmPNG8Pending: Record<string, LmPng8Job> = {};
    var _lmPNG8WorkerBroken = false;
    // One source selection, scoped to the existing uploader job and canvas. Never reuse
    // a source after a newer file selection, Clear or a recreated dialog.
    var _skinImageSelection: {src: string; canvas: HTMLCanvasElement; job: number; border: string; pending: boolean} | null = null;
    /* the skin encoder libraries (main-thread fallback and PNG8 worker), pinned with their SRI: the sha384 of
     * the exact upstream file (developers/audit/vendor.json external records the upstream and how) */
    var LM_AGAR_PAKO = { url: 'https://cdn.jsdelivr.net/npm/pako@1.0.11/dist/pako.min.js',
        integrity: 'sha384-4NCF4sE5VX/W8Juvr+V9At6hCk146OuwgRSD6r857Tlar3RMK6IkyQ7W0xnNCZnG' };
    var LM_AGAR_UPNG = { url: 'https://cdn.jsdelivr.net/npm/upng-js@2.1.0/UPNG.js',
        integrity: 'sha384-5zRBkJ6IHy9ezWHX/cBuwC0SnrK23Cfx6G6kIjwR5no9khaSv2md2ZHMXphI3UCB' };

    /** @param {string} key @param {LmShopI18nVars} [vars] @returns {string} */
    function _t(key: string, vars?: LmShopI18nVars): string {
        return typeof window._lmsdT === 'function' ? window._lmsdT(key, vars) : String(key);
    }

    /** @param {string} tag @param {string} key @param {LmShopI18nVars} [vars] @param {boolean} [html] @returns {string} */
    function _msg(tag: string, key: string, vars?: LmShopI18nVars, html?: boolean): string {
        return typeof window.lmShopMsg === 'function' ? window.lmShopMsg(tag, key, vars, html) : _t(key, vars);
    }

    /** @returns {Partial<LmShopTheme>} */
    function _theme(): Partial<LmShopTheme> {
        return typeof window.getShopTheme === 'function'
            ? window.getShopTheme()
            : { mc: '#01d9cc', b2: '#00b9e8', b4: '#bf00aa', tc2: '#8096a7' };
    }

    /** @param {Uint8Array | null} buf */
    function _setProcessed(buf: Uint8Array | null) {
        if (typeof LM.shop.setProcessedSkinBuffer === 'function') {
            LM.shop.setProcessedSkinBuffer(buf);
        }
    }

    function _getProcessed() {
        return typeof LM.shop.getProcessedSkinBuffer === 'function'
            ? LM.shop.getProcessedSkinBuffer()
            : null;
    }

    function _syncState() {
        if (typeof window.updateShopLoginState === 'function') {
            window.updateShopLoginState();
        }
    }

    /** @returns {LmAgarPngEncoder | null} agar.io's UPNG encoder (vendor module), null: not found */
    function getOfficialAgarUPNG(): LmAgarPngEncoder | null {
        if (window._lmOfficialAgarUPNG && typeof window._lmOfficialAgarUPNG.encode === 'function') {
            return window._lmOfficialAgarUPNG;
        }
        if (window.UPNG && typeof window.UPNG.encode === 'function') {
            window._lmOfficialAgarUPNG = window.UPNG;
            return window._lmOfficialAgarUPNG;
        }

        /** @type {LmAgarWebpackRequire[]} agar.io's webpack require functions */
        var requireCandidates: LmAgarWebpackRequire[] = [];
        /** @param {unknown} webpackRequire */
        function rememberWebpackRequire(webpackRequire: unknown) {
            /* read as a require function only once the checks below passed */
            var candidate = webpackRequire as LmAgarWebpackRequire;
            if (!webpackRequire || typeof webpackRequire !== 'function' || !candidate.m) {
                return;
            }
            if (requireCandidates.indexOf(candidate) === -1) {
                requireCandidates.push(candidate);
            }
        }

        rememberWebpackRequire(window._lmAgarWebpackRequire);

        if (typeof window.webpackJsonp === 'function') {
            try {
                window._lmAgarWebpackBridgeCounter = (window._lmAgarWebpackBridgeCounter || 0) + 1;
                var bridgeId = 900000 + window._lmAgarWebpackBridgeCounter;
                /** @type {Record<number, (module: unknown, exports: unknown, require: unknown) => void>} */
                var bridgeModules: Record<number, (module: unknown, exports: unknown, require: unknown) => void> = {};
                bridgeModules[bridgeId] = /** @param {unknown} _module @param {unknown} _exports @param {unknown} __webpack_require__ */ function (_module: unknown, _exports: unknown, __webpack_require__: unknown) {
                    rememberWebpackRequire(__webpack_require__);
                };
                window.webpackJsonp([], bridgeModules, [bridgeId]);
            } catch (webpackCaptureError) {
                console.warn('[LM SKIN] Could not capture Agar.io webpack runtime:', webpackCaptureError);
            }
        }

        for (var requireIndex = 0; requireIndex < requireCandidates.length; requireIndex++) {
            var webpackRequire = requireCandidates[requireIndex];
            /** @type {Array<number | string>} module ids (Object.keys gives strings) */
            var possibleModuleIds: Array<number | string> = [647];

            try {
                var moduleMap = webpackRequire.m;
                var moduleIds = Object.keys(moduleMap);
                for (var sourceIndex = 0; sourceIndex < moduleIds.length; sourceIndex++) {
                    var moduleId = moduleIds[sourceIndex];
                    var moduleFactory = moduleMap[moduleId];
                    if (typeof moduleFactory !== 'function') continue;
                    var moduleSource = Function.prototype.toString.call(moduleFactory);
                    if (moduleSource.indexOf('UPNG.encode = function') !== -1 &&
                        moduleSource.indexOf('module.exports = UPNG') !== -1) {
                        possibleModuleIds.push(moduleId);
                    }
                }
            } catch (moduleScanError) {
                console.warn('[LM SKIN] Could not scan Agar.io webpack modules:', moduleScanError);
            }

            for (var moduleIndex = 0; moduleIndex < possibleModuleIds.length; moduleIndex++) {
                var possibleModuleId = possibleModuleIds[moduleIndex];
                try {
                    if (!webpackRequire.m[possibleModuleId]) continue;
                    var exportedModule = webpackRequire(possibleModuleId);
                    var upng = (exportedModule && (exportedModule as { default?: unknown }).default)
                        ? (exportedModule as { default?: unknown }).default
                        : exportedModule;
                    if (upng && typeof (upng as { encode?: unknown }).encode === 'function') {
                        window._lmAgarWebpackRequire = webpackRequire;
                        window._lmOfficialAgarUPNG = upng as LmAgarPngEncoder;
                        console.log('[LM SKIN] Official Agar.io UPNG loaded from webpack module:', possibleModuleId);
                        return window._lmOfficialAgarUPNG;
                    }
                } catch (moduleLoadError) {
                    console.warn('[LM SKIN] Could not load possible UPNG module ' + possibleModuleId + ':', moduleLoadError);
                }
            }
        }
        return null;
    }

    /** @param {string} id @param {string} src @param {string} integrity SRI of src @param {() => boolean} readyCheck @returns {Promise<void>} */
    function loadAgarEncoderScript(id: string, src: string, integrity: string, readyCheck: () => boolean): Promise<void> {
        return new Promise(function (resolve, reject) {
            if (readyCheck()) {
                resolve();
                return;
            }
            var existing = document.getElementById(id);
            if (existing && existing.parentNode) {
                existing.parentNode.removeChild(existing);
            }

            var script = document.createElement('script');
            script.id = id;
            script.src = src;
            script.async = true;
            script.integrity = integrity;
            script.crossOrigin = 'anonymous';

            var savedModule = window.module;
            var savedRequire = window.require;
            window.module = undefined;
            window.require = undefined;

            /* one end for the load, the error, the 15 s bound and an append that throws: the page's
             * module / require come back (unless something set them meanwhile), a failed script goes,
             * and the promise settles once. Without the bound a script that never loaded kept the
             * encoder (and every later image) waiting and the globals hidden; a throwing append left
             * them hidden for good (#146 LM-ENC-01) */
            var done = false, bound: ReturnType<typeof setTimeout> | null = null;
            function finish(err: Error | null) {
                if (done) return;
                done = true;
                if (bound !== null) clearTimeout(bound);
                script.onload = null;
                script.onerror = null;
                if (window.module === undefined) window.module = savedModule;
                if (window.require === undefined) window.require = savedRequire;
                if (!err && !readyCheck()) err = new Error(id + ' loaded without exposing its API');
                if (err) {
                    if (script.parentNode) script.parentNode.removeChild(script);
                    reject(err);
                } else resolve();
            }
            script.onload = function () { finish(null); };
            script.onerror = function () { finish(new Error('Could not load ' + src)); };
            bound = setTimeout(function () { finish(new Error('Timed out loading ' + src)); }, 15000);
            try {
                document.head.appendChild(script);
            } catch (e) {
                finish(e instanceof Error ? e : new Error('Could not load ' + src));
            }
        });
    }

    /** @returns {Promise<LmAgarPngEncoder>} agar.io's UPNG (vendor module) */
    function ensureAgarUPNG(): Promise<LmAgarPngEncoder> {
        var existingUPNG = getOfficialAgarUPNG();
        if (existingUPNG && typeof existingUPNG.encode === 'function') {
            return Promise.resolve(existingUPNG);
        }
        if (window._lmAgarUPNGLoadPromise) {
            return window._lmAgarUPNGLoadPromise;
        }
        window._lmAgarUPNGLoadPromise = loadAgarEncoderScript(
            'lm-agar-pako',
            LM_AGAR_PAKO.url,
            LM_AGAR_PAKO.integrity,
            function () { return !!window.pako; }
        ).then(function () {
            return loadAgarEncoderScript(
                'lm-agar-upng',
                LM_AGAR_UPNG.url,
                LM_AGAR_UPNG.integrity,
                function () { return !!(window.UPNG && typeof window.UPNG.encode === 'function'); }
            );
        }).then(function () {
            /* the script resolved only once window.UPNG.encode was there (its readyCheck) */
            window._lmOfficialAgarUPNG = window.UPNG as LmAgarPngEncoder;
            return window._lmOfficialAgarUPNG;
        }).catch(function (error) {
            window._lmAgarUPNGLoadPromise = null;
            throw error;
        });

        return window._lmAgarUPNGLoadPromise;
    }

    /** @param {Error} error */
    function rejectAllPNG8Pending(error: Error) {
        Object.keys(_lmPNG8Pending).forEach(function (id) {
            var job = _lmPNG8Pending[id];
            delete _lmPNG8Pending[id];
            clearTimeout(job.timeout);
            job.reject(error);
        });
    }

    function terminatePNG8Worker() {
        if (_lmPNG8Worker) {
            var worker = _lmPNG8Worker;
            _lmPNG8Worker = null;
            worker.onmessage = worker.onerror = worker.onmessageerror = null;
            try { worker.terminate(); } catch (e) {}
        }
        if (_lmPNG8WorkerIdleTimer) {
            clearTimeout(_lmPNG8WorkerIdleTimer);
            _lmPNG8WorkerIdleTimer = null;
        }
    }

    function getOrCreatePNG8Worker() {
        if (_lmPNG8Worker) return _lmPNG8Worker;

        /* importScripts takes no integrity: the worker fetches each library, checks its SHA-384 against the
         * pinned SRI with crypto.subtle and runs only the checked bytes, from a blob URL (pako first). A failed
         * fetch or check rejects every job with an "importScripts" error, which the page treats as fatal: it
         * then encodes on the main thread with the same SRI-checked <script> tags. */
        var workerSource = [
            'var LIBS = ' + JSON.stringify([LM_AGAR_PAKO, LM_AGAR_UPNG]) + ';',
            'var ready = null;',
            'function sri(digest) {',
            '  var b = new Uint8Array(digest), s = "";',
            '  for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);',
            '  return "sha384-" + btoa(s);',
            '}',
            'function fetchChecked(lib) {',
            '  return fetch(lib.url, { mode: "cors", credentials: "omit" }).then(function (r) {',
            '    if (!r.ok) throw new Error("NetworkError: " + lib.url + " answered " + r.status);',
            '    return r.arrayBuffer();',
            '  }).then(function (bytes) {',
            '    return crypto.subtle.digest("SHA-384", bytes).then(function (digest) {',
            '      if (sri(digest) !== lib.integrity) throw new Error("SecurityError: " + lib.url + " does not match its integrity");',
            '      return bytes;',
            '    });',
            '  });',
            '}',
            'function loadLibs() {',
            '  return Promise.all(LIBS.map(fetchChecked)).then(function (all) {',
            '    all.forEach(function (bytes) {',
            '      var url = URL.createObjectURL(new Blob([bytes], { type: "application/javascript" }));',
            '      try { importScripts(url); } finally { URL.revokeObjectURL(url); }',
            '    });',
            '  });',
            '}',
            'self.onmessage = function(e) {',
            '  var job = e.data;',
            '  (ready || (ready = loadLibs())).then(function () {',
            '    try {',
            '      var result = UPNG.encode([job.buffer], 512, 512, job.cnum || 16);',
            '      var bytes = new Uint8Array(result);',
            '      self.postMessage({ id: job.id, png: bytes }, [bytes.buffer]);',
            '    } catch (err) {',
            '      self.postMessage({ id: job.id, error: err.message || String(err) });',
            '    }',
            '  }, function (err) {',
            '    self.postMessage({ id: job.id, error: "importScripts failed: " + ((err && err.message) || String(err)) });',
            '  });',
            '};'
        ].join('\n');

        /* one blob URL for every restart (a new one per restart was never revoked) */
        if (!_lmPNG8WorkerUrl) _lmPNG8WorkerUrl = URL.createObjectURL(new Blob([workerSource], { type: 'application/javascript' }));
        var worker = _lmPNG8Worker = new Worker(_lmPNG8WorkerUrl);

        worker.onmessage = function (e: MessageEvent<LmPng8WorkerReply>) {
            if (_lmPNG8Worker !== worker) return;
            var job = _lmPNG8Pending[e.data && e.data.id];
            if (!job) return;
            delete _lmPNG8Pending[e.data.id];
            clearTimeout(job.timeout);

            if (_lmPNG8WorkerIdleTimer) clearTimeout(_lmPNG8WorkerIdleTimer);
            _lmPNG8WorkerIdleTimer = null;
            if (Object.keys(_lmPNG8Pending).length === 0) {
                var timer = setTimeout(function () {
                    if (_lmPNG8Worker !== worker || _lmPNG8WorkerIdleTimer !== timer) return;
                    _lmPNG8WorkerIdleTimer = null;
                    if (Object.keys(_lmPNG8Pending).length === 0) terminatePNG8Worker();
                }, 30000);
                _lmPNG8WorkerIdleTimer = timer;
            }

            if (e.data.error) {
                /** @type {LmPng8Error} */
                var jobErr: LmPng8Error = new Error(e.data.error);
                if (/importScripts|is not defined|NetworkError|SecurityError/i.test(String(e.data.error))) {
                    jobErr._lmPNG8Fatal = true;
                }
                job.reject(jobErr);
            } else {
                job.resolve(e.data.png as Uint8Array); /* a reply without error carries the bytes */
            }
        };

        worker.onerror = function (err) {
            if (_lmPNG8Worker !== worker) return;
            terminatePNG8Worker();
            /** @type {LmPng8Error} */
            var fatalErr: LmPng8Error = new Error((err && err.message) || 'PNG8 worker error');
            fatalErr._lmPNG8Fatal = true;
            rejectAllPNG8Pending(fatalErr);
        };

        worker.onmessageerror = function () {
            if (_lmPNG8Worker !== worker) return;
            terminatePNG8Worker();
            rejectAllPNG8Pending(new Error('PNG8 worker response could not be decoded'));
        };
        return worker;
    }

    /** @param {ArrayBuffer} rgbaBuffer 512x512 RGBA, transferred to the worker @param {number} [cnum] colours (16) @returns {Promise<Uint8Array>} */
    function encodePNG8InWorker(rgbaBuffer: ArrayBuffer, cnum?: number): Promise<Uint8Array> {
        return new Promise(function (resolve, reject) {
            var worker: Worker;
            try {
                worker = getOrCreatePNG8Worker();
            } catch (workerCreateErr) {
                /** @type {LmPng8Error} */
                var createErr: LmPng8Error = new Error(String((workerCreateErr && /** @type {Error} */ ((workerCreateErr) as Error).message) || workerCreateErr));
                createErr._lmPNG8Fatal = true;
                reject(createErr);
                return;
            }

            if (_lmPNG8WorkerIdleTimer) {
                clearTimeout(_lmPNG8WorkerIdleTimer);
                _lmPNG8WorkerIdleTimer = null;
            }
            var id = ++_lmPNG8Seq;
            var timeout = setTimeout(function () {
                if (_lmPNG8Worker !== worker || !_lmPNG8Pending[id] ||
                    _lmPNG8Pending[id].timeout !== timeout) return;
                delete _lmPNG8Pending[id];
                terminatePNG8Worker();
                rejectAllPNG8Pending(new Error('PNG8 worker restarted'));
                reject(new Error('PNG8 worker timed out'));
            }, 15000);

            _lmPNG8Pending[id] = {
                resolve: resolve,
                reject: reject,
                timeout: timeout
            };

            try {
                worker.postMessage({ id: id, buffer: rgbaBuffer, cnum: cnum || 16 }, [rgbaBuffer]);
            } catch (error) {
                delete _lmPNG8Pending[id];
                clearTimeout(timeout);
                terminatePNG8Worker();
                rejectAllPNG8Pending(new Error('PNG8 worker restarted'));
                reject(error);
            }
        });
    }

    function lmSkinMaxPngBytes() {
        return (window.legendmod && window.legendmod.isLegendWorld) ? 7500 : LM_SKIN_MAX_PNG_BYTES;
    }

    /** Optional artwork ring, deliberately independent of the native metadata border.
     * Its outer radius remains inside the normal circular skin crop. */
    function paintEmbeddedBorder(ctx: CanvasRenderingContext2D, hex: string): void {
        if (!hex) return;
        ctx.save();
        ctx.beginPath();
        ctx.arc(256, 256, 234, 0, Math.PI * 2);
        ctx.strokeStyle = hex;
        ctx.lineWidth = 28;
        ctx.stroke();
        ctx.restore();
    }

    /** Empty: ordinary upload; null: invalid requested artwork colour. */
    function skinImageBorderChoice(): string | null {
        var option = document.getElementById('legendSkinEmbedBorder') as HTMLInputElement | null;
        if (!option || !option.checked) return '';
        var hex = String($('#legendSkinColorModal').val() || '');
        var A = window.application;
        return /^#[0-9A-F]{6}$/.test(hex) && $('#legendSkinColorHex').attr('aria-invalid') !== 'true' &&
            (!A || typeof A.skinMetaColorHex !== 'function' || A.skinMetaColorHex(hex) === hex) ? hex : null;
    }

    /** @param {CanvasRenderingContext2D} ctx @param {HTMLImageElement} img @param {number} detailScale */
    function renderSkinToCanvas(ctx: CanvasRenderingContext2D, img: HTMLImageElement, detailScale: number, embeddedBorder = '') {
        ctx.clearRect(0, 0, 512, 512);
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, 512, 512);
        ctx.imageSmoothingEnabled = true;
        if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';

        var srcW = img.naturalWidth || img.width;
        var srcH = img.naturalHeight || img.height;
        var srcSize = Math.min(srcW, srcH);
        var srcX = Math.round((srcW - srcSize) / 2);
        var srcY = Math.round((srcH - srcSize) / 2);

        if (detailScale >= 1) {
            ctx.drawImage(img, srcX, srcY, srcSize, srcSize, 0, 0, 512, 512);
            paintEmbeddedBorder(ctx, embeddedBorder);
            return;
        }

        var size = Math.max(16, Math.round(512 * detailScale));
        var tmp = document.createElement('canvas');
        tmp.width = size;
        tmp.height = size;
        var tctx = /** @type {CanvasRenderingContext2D} */ ((tmp.getContext('2d')) as CanvasRenderingContext2D); /* a new canvas always has one */
        tctx.fillStyle = '#000000';
        tctx.fillRect(0, 0, size, size);
        tctx.imageSmoothingEnabled = true;
        if ('imageSmoothingQuality' in tctx) tctx.imageSmoothingQuality = 'high';
        tctx.drawImage(img, srcX, srcY, srcSize, srcSize, 0, 0, size, size);
        ctx.drawImage(tmp, 0, 0, 512, 512);
        paintEmbeddedBorder(ctx, embeddedBorder);
    }

    /** @param {CanvasRenderingContext2D} ctx @param {number} cnum @returns {Promise<Uint8Array>} */
    function encodeCanvasPNG8(ctx: CanvasRenderingContext2D, cnum: number): Promise<Uint8Array> {
        /** @type {Promise<Uint8Array>} */
        var workerPromise: Promise<Uint8Array>;
        if (_lmPNG8WorkerBroken) {
            workerPromise = Promise.reject(new Error('PNG8 worker unavailable'));
        } else {
            try {
                workerPromise = encodePNG8InWorker(ctx.getImageData(0, 0, 512, 512).data.buffer, cnum);
            } catch (workerInitErr) {
                workerPromise = Promise.reject(workerInitErr);
            }
        }

        return workerPromise.catch(function (workerErr: LmPng8Error | null | undefined) { /* the encoder's errors, or what getImageData threw */
            if (workerErr && workerErr._lmPNG8Fatal && !_lmPNG8WorkerBroken) {
                _lmPNG8WorkerBroken = true;
                console.warn('[LM SKIN] Worker encode failed, falling back to main thread:', workerErr);
            } else if (!_lmPNG8WorkerBroken) {
                console.warn('[LM SKIN] Worker encode failed once, main thread for this image:', workerErr);
            }
            return ensureAgarUPNG().then(function (upng) {
                var rgba2 = ctx.getImageData(0, 0, 512, 512);
                return new Uint8Array(upng.encode([rgba2.data.buffer], 512, 512, cnum));
            });
        });
    }

    /** @param {CanvasRenderingContext2D} ctx @param {HTMLImageElement} img @param {number} encodeJobId
     *  @returns {Promise<LmSkinEncodeResult | null>} null: a newer image replaced this one */
    function encodeSkinWithinLimit(ctx: CanvasRenderingContext2D, img: HTMLImageElement, encodeJobId: number, embeddedBorder = ''): Promise<LmSkinEncodeResult | null> {
        var stepIndex = 0;

        /** @returns {Promise<LmSkinEncodeResult | null>} */
        function attempt(): Promise<LmSkinEncodeResult | null> {
            if (encodeJobId !== window._lmSkinEncodeJobId) {
                return Promise.resolve(null);
            }
            var step = LM_SKIN_ENCODE_STEPS[stepIndex];
            renderSkinToCanvas(ctx, img, step[1], embeddedBorder);

            return encodeCanvasPNG8(ctx, step[0]).then(function (png) {
                if (encodeJobId !== window._lmSkinEncodeJobId) {
                    return null;
                }
                console.log(
                    '[LM SKIN] PNG8 attempt ' + (stepIndex + 1) +
                    ': colors=' + step[0] +
                    ' detail=' + step[1] +
                    ' size=' + (png.length / 1024).toFixed(1) + 'KB'
                );
                if (png.length <= lmSkinMaxPngBytes()) {
                    return {
                        png: png,
                        colors: step[0],
                        detail: step[1],
                        reduced: stepIndex > 0
                    };
                }
                stepIndex++;
                if (stepIndex >= LM_SKIN_ENCODE_STEPS.length) {
                    throw new Error(_t('lmx.sd.tooDetailed', [(png.length / 1024).toFixed(1)]));
                }
                $('#legendStatusModal')
                    .text(_t('lmx.sd.simplifying', [(png.length / 1024).toFixed(1), stepIndex + 1, LM_SKIN_ENCODE_STEPS.length]))
                    .css('color', _theme().mc);
                return attempt();
            });
        }

        return attempt();
    }

    /** @param {unknown} pngBytes @returns {LmPng8Check} */
    function validateAgarPNG8(pngBytes: unknown): LmPng8Check {
        if (!(pngBytes instanceof Uint8Array) || pngBytes.length < 33) {
            return { valid: false, error: _t('lmx.sd.pngEmpty') };
        }
        var signature = [137, 80, 78, 71, 13, 10, 26, 10];
        for (var i = 0; i < signature.length; i++) {
            if (pngBytes[i] !== signature[i]) {
                return { valid: false, error: _t('lmx.sd.pngNotPng') };
            }
        }

        var view = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
        /* #146 RA-17-04: dimensions are IHDR fields, not arbitrary bytes in the first chunk. */
        if (view.getUint32(8, false) !== 13 || String.fromCharCode(pngBytes[12], pngBytes[13], pngBytes[14], pngBytes[15]) !== 'IHDR') {
            return { valid: false, error: _t('lmx.sd.pngTruncated') };
        }
        var width = view.getUint32(16, false);
        var height = view.getUint32(20, false);
        var bitDepth = pngBytes[24];
        var colorType = pngBytes[25];
        var compressionMethod = pngBytes[26];
        var filterMethod = pngBytes[27];
        var interlaceMethod = pngBytes[28];
        if (compressionMethod !== 0 || filterMethod !== 0 || (interlaceMethod !== 0 && interlaceMethod !== 1)) {
            return { valid: false, error: _t('lmx.sd.pngNotPng') };
        }
        var paletteEntries = 0;
        var offset = 8;
        /* the image data (IDAT, after the palette) and the closing IEND with nothing after it are
         * required, and the palette is whole entries that the bit depth can index: a file without its
         * image, or a palette of 4 bytes or of 3 entries at depth 1, passed (#146 LM-ENC-02) */
        var plteBytes = -1, idat = false, idatState = 0, idatFirst = false, iend = false;
        var isAsciiLetter = function (b: number): boolean {
            return (b >= 65 && b <= 90) || (b >= 97 && b <= 122);
        };

        while (offset + 12 <= pngBytes.length) {
            var chunkLength = view.getUint32(offset, false);
            if (chunkLength > pngBytes.length - offset - 12) {
                return { valid: false, error: _t('lmx.sd.pngTruncated') };
            }
            var b0 = pngBytes[offset + 4], b1 = pngBytes[offset + 5], b2 = pngBytes[offset + 6], b3 = pngBytes[offset + 7];
            if (!isAsciiLetter(b0) || !isAsciiLetter(b1) || !isAsciiLetter(b2) || !isAsciiLetter(b3) || (b2 & 0x20) !== 0) {
                return { valid: false, error: _t('lmx.sd.pngNotPng') };
            }
            var chunkType = String.fromCharCode(b0, b1, b2, b3);
            var isCritical = (b0 & 0x20) === 0;
            if (isCritical && chunkType !== 'IHDR' && chunkType !== 'PLTE' && chunkType !== 'IDAT' && chunkType !== 'IEND') {
                return { valid: false, error: _t('lmx.sd.pngNotPng') };
            }
            if ((chunkType === 'IHDR' && offset !== 8) ||
                (chunkType === 'PLTE' && plteBytes !== -1) ||
                (chunkType === 'IEND' && chunkLength !== 0)) {
                return { valid: false, error: _t('lmx.sd.pngTruncated') };
            }
            if (chunkType === 'IDAT') {
                if (idatState === 2) {
                    return { valid: false, error: _t('lmx.sd.pngNotPng') };
                }
                idatState = 1;
                idat = true;
            } else if (idatState === 1) {
                idatState = 2;
            }
            if (chunkType === 'PLTE') {
                paletteEntries = chunkLength / 3;
                plteBytes = chunkLength;
                if (idat) idatFirst = true;
            }
            offset += 12 + chunkLength;
            if (chunkType === 'IEND') { iend = true; break; }
        }

        if (width !== 512 || height !== 512) {
            return { valid: false, error: _t('lmx.sd.pngSize', [width + 'x' + height]) };
        }
        if (!idat || !iend || offset !== pngBytes.length) {
            return { valid: false, error: _t('lmx.sd.pngTruncated') };
        }
        if (colorType !== 3 || plteBytes % 3 !== 0 || idatFirst || paletteEntries < 1 || paletteEntries > 16) {
            return { valid: false, error: _t('lmx.sd.pngNotIndexed') };
        }
        if (bitDepth !== 1 && bitDepth !== 2 && bitDepth !== 4 && bitDepth !== 8) {
            return { valid: false, error: _t('lmx.sd.pngBitDepth') };
        }
        if (paletteEntries > (1 << bitDepth)) {
            return { valid: false, error: _t('lmx.sd.pngNotIndexed') };
        }

        return { valid: true, paletteEntries: paletteEntries };
    }

    /** @param {Uint8Array} pngBytes @param {number} encodeJobId @param {LmSkinEncodeResult | null} [encodeInfo] */
    function handleEncodedPNG8(pngBytes: Uint8Array, encodeJobId: number, encodeInfo?: LmSkinEncodeResult | null) {
        if (encodeJobId !== window._lmSkinEncodeJobId) return;

        var validation = validateAgarPNG8(pngBytes);
        if (!validation.valid) {
            throw new Error(validation.error);
        }

        var kb = (pngBytes.length / 1024).toFixed(1);
        if (pngBytes.length > lmSkinMaxPngBytes()) {
            throw new Error(_t('lmx.sd.pngTooLarge', [kb]));
        }

        _setProcessed(pngBytes);

        console.log(
            '[LM SKIN] UPNG encode IHDR: bitDepth=' + pngBytes[24] +
            ' colorType=' + pngBytes[25] +
            ' paletteEntries=' + validation.paletteEntries +
            ' size=' + kb + 'KB'
        );

        $('#legendStatusModal')
            .text(
                _t('lmx.sd.pngReady', [kb, validation.paletteEntries]) +
                (encodeInfo && encodeInfo.reduced ? ' — ' + _t('lmx.sd.pngSimplified') : '') +
                (pngBytes[25] !== 3 ? ' ⚠ colorType=' + pngBytes[25] : '') // i18n-ok: debug PNG header field
            )
            .css('color', pngBytes[25] === 3 ? _theme().b2 : '#ff5252');

        _syncState();
    }

    /* a new selection (file, drop or URL) or Clear: its number is the current job from the moment of the
     * choice, so a read, decode, error or encode of an older choice changes nothing (#146 LM-MED-UPLOAD-INTENT) */
    function _newSkinJob(): number {
        var id = (window._lmSkinEncodeJobId || 0) + 1;
        window._lmSkinEncodeJobId = id;
        _skinImageSelection = null;
        return id;
    }

    /** @param {string} src an image URL or data URL @param {number} [jobId] the selection's job (_newSkinJob; none: a new one) */
    function processAndFormatModal(src: string, jobId?: number) {
        var encodeJobId = jobId || _newSkinJob();
        if (encodeJobId !== window._lmSkinEncodeJobId) return;
        var img = new Image();
        _setProcessed(null);
        const canvas = document.getElementById('legendCanvasModal') as HTMLCanvasElement | null;
        if (!canvas) return;
        const embeddedBorder = skinImageBorderChoice();
        var selection = {src: src, canvas: canvas, job: encodeJobId, border: embeddedBorder || '', pending: embeddedBorder !== null};
        _skinImageSelection = selection;
        if (embeddedBorder === null) {
            $('#legendStatusModal').text(_t('lmx.sd.hexInvalid')).css('color', _theme().b4);
            _syncState();
            return;
        }
        $('#legendCanvasModal').css('border-color', embeddedBorder ? '#000001' : String($('#legendSkinColorModal').val() || '#FFFF00'));

        $('#legendSaveBtnModal')
            .prop('disabled', true)
            .css({ opacity: 0.5, cursor: 'not-allowed' });

        if (typeof src === 'string' && (src.startsWith('http://') || src.startsWith('https://'))) {
            img.crossOrigin = 'Anonymous';
        }

        img.onload = function () {
            if (encodeJobId !== window._lmSkinEncodeJobId) return;
            if (document.getElementById('legendCanvasModal') !== canvas) return;
            canvas.width = 512;
            canvas.height = 512;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (!ctx) {
                selection.pending = false;
                $('#legendStatusModal').text(_t('lmx.sd.noCanvas')).css('color', _theme().b4);
                return;
            }

            $('#legendStatusModal').text(_t('lmx.sd.preparing')).css('color', _theme().mc);

            encodeSkinWithinLimit(ctx, img, encodeJobId, embeddedBorder)
                .then(/** @param {LmSkinEncodeResult | null} result */ async function (result: LmSkinEncodeResult | null) {
                    if (!result || encodeJobId !== window._lmSkinEncodeJobId) return;
                    // Show the actual palette-quantized artwork before a paid embedded-border upload.
                    if (embeddedBorder) {
                        var validation = validateAgarPNG8(result.png);
                        if (!validation.valid) throw new Error(validation.error);
                        var bitmap = await new Promise<HTMLImageElement>(function (resolve, reject) {
                            var preview = new Image();
                            var url = URL.createObjectURL(new Blob([new Uint8Array(result.png).buffer], {type: 'image/png'}));
                            var timer = window.setTimeout(function () { finish(false); }, 5000);
                            function finish(ok: boolean) {
                                window.clearTimeout(timer);
                                preview.onload = preview.onerror = null;
                                URL.revokeObjectURL(url);
                                if (ok) resolve(preview); else reject(new Error(_t('lmx.sd.imageError')));
                            }
                            preview.onload = function () { finish(true); };
                            preview.onerror = function () { finish(false); };
                            preview.src = url;
                        });
                        if (encodeJobId !== window._lmSkinEncodeJobId || document.getElementById('legendCanvasModal') !== canvas) return;
                        ctx.clearRect(0, 0, 512, 512);
                        ctx.drawImage(bitmap, 0, 0, 512, 512);
                    }
                    handleEncodedPNG8(result.png, encodeJobId, result);
                })
                .catch(function (error: Error | null | undefined) {
                    if (encodeJobId !== window._lmSkinEncodeJobId) return;
                    _setProcessed(null);
                    console.error('[LM SKIN] Agar.io PNG8 preparation failed:', error);
                    $('#legendStatusModal')
                        .text(_t('lmx.sd.encoderFailed', [error && error.message]))
                        .css('color', _theme().b4);
                    $('#legendSaveBtnModal')
                        .prop('disabled', true)
                        .css({ opacity: 0.5, cursor: 'not-allowed' });
                }).finally(function () { selection.pending = false; });
        };

        img.onerror = function () {
            selection.pending = false;
            if (encodeJobId !== window._lmSkinEncodeJobId) return;
            _setProcessed(null);
            $('#legendStatusModal').text(_t('lmx.sd.imageError')).css('color', _theme().b4);
        };

        img.src = src;
    }

    function bindShopUploaderEvents() {
        $('#legendChooseFileBtn').off('click').on('click', /** @param {Event} e @returns {false | void} false: stop the file dialog */ function (e: Event): false | void {
            if ((typeof window.checkUserLoggedIn === 'function' && !window.checkUserLoggedIn()) ||
                (typeof window.checkUserUID === 'function' && !window.checkUserUID())) {
                if (window.toastr) toastr.warning(_msg('upload', 'lmx.sd.needLoginUpload'));
                e.preventDefault();
                e.stopPropagation();
                return false;
            }
            if (typeof window.validateShopIntegrity === 'function' && !window.validateShopIntegrity('choose image file')) {
                e.preventDefault();
                e.stopPropagation();
                return false;
            }
        });

        $('#legendUploadInputModal').off('change').on('change', /** @this {HTMLInputElement} @param {{ target: HTMLInputElement }} e */ function (this: HTMLInputElement, e: { target: HTMLInputElement }) {
            if ((typeof window.checkUserLoggedIn === 'function' && !window.checkUserLoggedIn()) ||
                (typeof window.checkUserUID === 'function' && !window.checkUserUID())) {
                $(this).val('');
                if (window.toastr) toastr.warning(_msg('upload', 'lmx.sd.needLoginUpload'));
                return;
            }
            if (typeof window.validateShopIntegrity === 'function' && !window.validateShopIntegrity('choose image file')) {
                $(this).val('');
                return;
            }
            var file = e.target.files && e.target.files[0];
            if (file) {
                var job = _newSkinJob();
                _setProcessed(null);
                var reader = new FileReader();
                reader.onload = function (evt) {
                    if (job !== window._lmSkinEncodeJobId) return;
                    processAndFormatModal(/** @type {string} */ ((/** @type {FileReader} */ ((evt.target) as FileReader).result) as string), job); /* readAsDataURL: a string */
                    $('#legendClearBtn').show();
                };
                reader.readAsDataURL(file);
            }
        });

        var dropZone = document.getElementById('uploadDropZone');
        if (dropZone && !dropZone._lmUploadDropBound) {
            dropZone._lmUploadDropBound = true;
            dropZone.addEventListener('dragover', function (e) {
                e.preventDefault();
                e.stopPropagation();
                /** @type {HTMLElement} */ ((dropZone) as HTMLElement).classList.add('drag-over'); /* tested above; a var the listener does not see narrowed */
            });
            dropZone.addEventListener('dragleave', function (e) {
                e.preventDefault();
                e.stopPropagation();
                /** @type {HTMLElement} */ ((dropZone) as HTMLElement).classList.remove('drag-over');
            });
            dropZone.addEventListener('drop', function (e) {
                e.preventDefault();
                e.stopPropagation();
                /** @type {HTMLElement} */ ((dropZone) as HTMLElement).classList.remove('drag-over');
                if (typeof window.validateShopIntegrity === 'function' && !window.validateShopIntegrity('upload custom skin')) {
                    return;
                }
                var file = /** @type {DataTransfer} */ ((e.dataTransfer) as DataTransfer).files && /** @type {DataTransfer} */ ((e.dataTransfer) as DataTransfer).files[0]; /* a drop event has one */
                if (file && file.type.startsWith('image/')) {
                    var job = _newSkinJob();
                    _setProcessed(null);
                    var reader = new FileReader();
                    reader.onload = function (evt) {
                        if (job !== window._lmSkinEncodeJobId) return;
                        processAndFormatModal(/** @type {string} */ ((/** @type {FileReader} */ ((evt.target) as FileReader).result) as string), job); /* readAsDataURL: a string */
                        $('#legendClearBtn').show();
                    };
                    reader.readAsDataURL(file);
                } else if (window.toastr) {
                    toastr.warning(_msg('upload', 'lmx.sd.dropImage'));
                }
            });
        }

        $('#legendClearBtn').off('click').on('click', /** @this {HTMLElement} */ function (this: HTMLElement) {
            _newSkinJob();
            _setProcessed(null);
            var canvas = document.getElementById('legendCanvasModal');
            if (canvas) {
                /** @type {CanvasRenderingContext2D} */ ((/** @type {HTMLCanvasElement} */ ((canvas) as HTMLCanvasElement).getContext('2d')) as CanvasRenderingContext2D).clearRect(0, 0, 512, 512); /* the upload <canvas> */
            }
            $('#legendUploadInputModal').val('');
            $('#legendSaveBtnModal').prop('disabled', true).css({ opacity: 0.5, cursor: 'not-allowed' });
            $('#legendStatusModal').text(_t('lmx.sd.uploadHint')).css('color', _theme().tc2);
            $(this).hide();
        });

        $('#legendLoadUrlBtn').off('click').on('click', function () {
            if ((typeof window.checkUserLoggedIn === 'function' && !window.checkUserLoggedIn()) ||
                (typeof window.checkUserUID === 'function' && !window.checkUserUID())) {
                if (window.toastr) toastr.warning(_msg('upload', 'lmx.sd.needLoginLoad'));
                return;
            }
            if (typeof window.validateShopIntegrity === 'function' && !window.validateShopIntegrity('load custom skin URL')) {
                return;
            }
            var url = ($('#legendSkinUrlInput').val() as string).trim(); /* a text <input> */
            if (!url) {
                if (window.toastr) toastr.warning(_msg('upload', 'lmx.sd.pasteUrl'));
                return;
            }
            $('#legendStatusModal').text(_t('lmx.sd.loadingUrl')).css('color', _theme().mc);
            processAndFormatModal(url);
            $('#legendClearBtn').show();
        });

        $('#legendSkinUrlInput').off('keypress').on('keypress', /** @param {KeyboardEvent} e */ function (e: KeyboardEvent) {
            if (e.which === 13) {
                e.preventDefault();
                $('#legendLoadUrlBtn').trigger('click');
            }
        });

        // Reprepare only on explicit action; dragging the colour picker never queues encodes.
        $('#legendApplyImageBorder').off('click').on('click', function () {
            var selected = _skinImageSelection;
            if (!selected || selected.job !== window._lmSkinEncodeJobId ||
                selected.canvas !== document.getElementById('legendCanvasModal')) {
                if (window.toastr) toastr.warning(_msg('skin', 'lmx.sd.selectImage'));
                return;
            }
            if (selected.pending) return;
            processAndFormatModal(selected.src);
        });
        $('#legendSkinNameModal').off('input.skinNameRequired').on('input.skinNameRequired', function () {
            _syncState();
        });

        $('#legendSaveBtnModal').off('click').on('click', /** @this {HTMLButtonElement} */ function (this: HTMLButtonElement) {
            var btn = $(this);
            var name = $.trim($('#legendSkinNameModal').val() || '');
            var color = String($('#legendSkinColorModal').val() || '');
            /* #271: a paid upload takes only the colour the window shows: no upload while the HEX field holds a value that
             * is not valid (marked by shop-modal), or when the value uploaded is not one the metadata keeps as it is (no
             * other colour in its place) */
            var A = window.application, hexField = $('#legendSkinColorHex');
            if (hexField.attr('aria-invalid') === 'true' || (A && typeof A.skinMetaColorHex === 'function' && A.skinMetaColorHex(color) !== color)) {
                if (window.toastr) toastr.warning(_msg('skin', 'lmx.sd.hexInvalid'));
                hexField.trigger('focus');
                return;
            }

            var requestedBorder = skinImageBorderChoice();
            var preparedBorder = _skinImageSelection && _skinImageSelection.job === window._lmSkinEncodeJobId &&
                _skinImageSelection.canvas === document.getElementById('legendCanvasModal') ? _skinImageSelection.border : '';
            if (requestedBorder === null || requestedBorder !== preparedBorder) {
                if (window.toastr) toastr.warning(_msg('skin', 'lmx.sd.applyImageBorderFirst'));
                return;
            }
            // Only an explicitly prepared embedded ring uses a neutral native outline.
            if (preparedBorder) color = '#000001';

            if (!name) {
                if (window.toastr) toastr.warning(_msg('skin', 'lmx.sd.needNameUpload'));
                $('#legendSkinNameModal').focus().css('border-color', '#ff5252');
                _syncState();
                return;
            }
            $('#legendSkinNameModal').css('border-color', '');

            if (typeof window.validateShopIntegrity === 'function' && !window.validateShopIntegrity('upload and buy custom skin')) {
                return;
            }
            if (!(window.core && window.core.proxyMobileData)) {
                if (window.toastr) toastr.error(_msg('error', 'lmx.sd.noConnJoin'));
                return;
            }

            var buffer = _getProcessed();
            if (!buffer) {
                if (window.toastr) toastr.warning(_msg('server', 'lmx.sd.selectImage'));
                return;
            }

            if ((window._lmSkinUploadState && window._lmSkinUploadState.busy) || window._lmSkinCreatePending) {
                if (window.toastr) toastr.warning(_msg('skin', 'lmx.sd.uploadAlready'));
                return;
            }

            btn.prop('disabled', true).css({ opacity: 0.5, cursor: 'not-allowed' });

            var uploadStarted = false;
            if (window.application && typeof window.application.uploadCustomSkin === 'function') {
                uploadStarted = window.application.uploadCustomSkin(buffer, name, color) === true;
            } else if (window.toastr) {
                toastr.warning(_msg('server', 'lmx.sd.notConnectedPlay'));
            }

            if (!uploadStarted) {
                _syncState();
            }
        });
    }

    /* ---- Namespace exports ---- */
    LM.shop.getOfficialAgarUPNG     = getOfficialAgarUPNG;
    LM.shop.ensureAgarUPNG          = ensureAgarUPNG;
    LM.shop.validateAgarPNG8        = validateAgarPNG8;
    LM.shop.processSkinImageToModal = processAndFormatModal;
    LM.shop.bindShopUploaderEvents  = bindShopUploaderEvents;
})();
