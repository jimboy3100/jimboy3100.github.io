// @ts-check
/* core-init.js — window.core public API and thelegendmodproject() initialization pipeline.
 * Extracted from LMexpress/engine/ogario.v4.js (L90720-L90991).
 */
(function () {
    var LM = window.legendmod;
    var application = window.application;
    var Settings = window.Settings;
    var drawRender = window.drawRender;
    var hotkeysSetup = window.hotkeysSetup;
    /* window.core is untyped on Window (the userscripts and addons call it): its API is LmCore (app-core.d.ts) */
    var core = /** @type {LmCore} */ ((window.core) as LmCore);

    window._lmMergeDescriptors(core, {
        connect(url) {
            /* A connect master did not start (private server list, World Spectate,
             * captcha reconnect...) supersedes a findServer reply or backoff and a
             * delayed master auto-reconnect still pending; those moved the player
             * back to an agar.io arena. Master's own connects pass master.ws, and
             * LM's private-server auto-reconnect leaves master's pending work alone
             * (master._lmSupersede, which Practice's start uses too). */
            var _lmMaster = window.master;
            if (_lmMaster && typeof _lmMaster._lmSupersede === 'function' && url !== _lmMaster.ws && !LM._lmAutoReconnect) {
                _lmMaster._lmSupersede(url);
            }
            LM.connect(url);
            //LM.connect(url); //for multibox with new Protocol and Client
        },
        disconnect() {
            /* #266 FX-BOOT-02: its listeners first (boot/event-bindings.js: the address bar and the videos; it wrapped
             * this function before) */
            if (LM && window._lmHooks) window._lmHooks.emit('disconnectRequested', { conn: LM });
            if (
                LM &&
                typeof LM.closeConnection ===
                "function"
            ) {
                /* the main connection's one exit (ws-close.js _lmLeave, #253 A6-08): a new generation (an async
                 * connect still starting does not open after this disconnect), a replay join still pending
                 * cancelled before the socket goes (D-20), the socket and its timers closed */
                LM._lmLeave();
                if (typeof LM._lmConnTo === "function") LM._lmConnTo('idle', 'disconnect');
                return;
            }

            if (
                LM &&
                LM.socket
            ) {
                try {
                    LM.socket.close();
                } catch (error) {
                    console.warn(
                        "[LM] Failed to close socket:",
                        error
                    );
                }
            }
        },
        sendNick(nick) {
            return LM.sendNick(nick);
        },
        sendSpectate() {
            LM.sendSpectate();
        },
        /* The one way a manual action reaches a player: the player you control, looked up once
         * (lmActiveUnit), gets method m (its own protocol: LM.send* or the unit's send*). Refused
         * (false, nothing sent) when its socket is not open, when it is not alive (bot commands
         * excepted: the bots play without you) or, with bound (lmActiveUnit(true) taken when a held
         * or timed action started), when it is another player, socket, connection or life now:
         * a held feed or the rest of a split macro never goes to the player switched to. */
        act(m, bound) {
            /* #225 3C: with a role timing capture on, the outcome of each action (its input event, its reason when
             * refused, the time to its verified enqueue) goes to clientProfiler.net.act; off: this one check */
            var N = window.clientProfiler && window.clientProfiler.netOn ? window.clientProfiler.net : null;
            if (!N) return this._lmActRun(m, bound) <= 0;
            var a0 = performance.now(), r = this._lmActRun(m, bound);
            try { N.act(m, r, a0); } catch (eN) { }
            return r <= 0;
        },
        /* act's body: 0 queued on the player's socket, -1 applied by a Practice stand-in socket, else why it was
         * refused (1 no player or no such send, 2 another player, socket, connection, life or focus than the
         * one bound, 3 socket not open, 4 not alive, 5 place not verified, 6 the send refused it) */
        _lmActRun(m, bound) {
            var u = typeof lmActiveUnit === 'function' ? lmActiveUnit(true) : null, t = u && u.target;
            if (!t || typeof t[m] !== 'function') return 1;
            /* focus: a switch since the press ends it, also one away and back (lmMbPlayers.focusSeq) */
            /* u is not null below: t (u && u.target) was checked */
            /* (the comparison of the split macros too: lmActionPolicy.sameUnit, runtime-globals.js, #253 MB-A08) */
            if (bound && !lmActionPolicy.sameUnit(bound, /** @type {LmActiveUnitLite} */ ((u) as LmActiveUnitLite))) return 2;
            if (!t.socket || (typeof t.isSocketOpen === 'function' && !t.isSocketOpen())) return 3;
            if (!/** @type {LmActiveUnitLite} */ ((u) as LmActiveUnitLite).alive && m !== 'sendBotEject' && m !== 'sendBotSplit') return 4;
            /* a feed or split aims (the unit's send* sends its aim first): a unit whose orientation
             * is not verified holds on its own centre (_lmAimSend), so the action would go where
             * nobody aimed. Refused until its place is known; the bot commands do not aim. */
            if (/** @type {LmActiveUnitLite} */ ((u) as LmActiveUnitLite).transport === 'spect' && typeof t.transformReady === 'function' && !t.transformReady() && m !== 'sendBotEject' && m !== 'sendBotSplit') return 5;
            if ((t[m]() as unknown) === false) return 6;
            return t.socket && (t.socket as { _lmPractice?: boolean })._lmPractice === true ? -1 : 0;
        },
        Botseject(bound) {
            return this.act('sendBotEject', bound);
        },
        Botsplit(bound) {
            return this.act('sendBotSplit', bound);
        },
        eject(bound) {
            window.lastejected = true;
            return this.act('sendEject', bound);
        },
        split(bound) {
            return this.act('sendSplit', bound);
        },
        doubleSplit(bound) {
            return this.act('sendDoubleSplit', bound);
        },
        tripleSplit(bound) {
            return this.act('sendTripleSplit', bound);
        },
        quadSplit(bound) {
            return this.act('sendQuadSplit', bound);
        },
        specialOn() {
            LM.sendFreeSpectate();
        },
        specialOff() {
            LM.sendFreeSpectate();
        },
        sendFbToken(token) {
            LM.sendFbToken(token);
        },
        sendGplusToken(token) {
            LM.sendGplusToken(token);
        },
        recaptchaHandlerResponse(token) {
            if (window.botscaptcha === true) {
                setTimeout(function () {
                    core.recaptchaBotResponse(token);
                }, 100);
            } else {
                core.recaptchaResponse(token);
            }
        },
        recaptchaResponse(token) {
            window.lastRecaptchaResponseToken = token;
            LM.sendRecaptcha(token);
        },
        recaptchaBotResponse(token) {
            window.lastRecaptchaResponseToken = token;
            window.botscaptcha = false;
            //toastr.info('Captcha token sent to node.js', token)
            if (window.connectionBots && typeof window.connectionBots.send === 'function' && window.buffers && typeof window.buffers.captchatoken === 'function') {
                toastr.info('<b>[' + Premadeletter123 + ']:</b> ' + lmT('game2.botsCaptchaThanks'));
                window.connectionBots.send(window.buffers.captchatoken(token));
            }
        },
        setClientVersion(version, strVersion) {
            LM.setClientVersion(version, strVersion);
        },
        proxyMobileData(arr = []) {
            /*
             * Accepts a plain array or typed array holding either a protobuf
             * Envelope (first byte 8 = field 1) or an already prefixed opcode
             * 102 packet. The caller's array is never modified (it used to be
             * unshift()ed), and anything else is refused instead of being sent
             * without the 102 opcode.
             * Returns true when the message went out (LM.sendMessage: the socket
             * took it), false when it was refused or dropped (AP-03: ReqPing).
             */
            var src = Array.isArray(arr) ? arr : (arr && typeof arr.length === 'number' ? Array.prototype.slice.call(arr) : []);
            /** @type {Uint8Array} */
            var data: Uint8Array;
            if (src[0] === 8) {
                data = new Uint8Array(src.length + 1);
                data[0] = 102;
                data.set(src, 1);
            } else if (src[0] === 102 && src[1] === 8) {
                data = new Uint8Array(src);
            } else {
                console.warn("\x1b[32m%s\x1b[34m%s\x1b[0m", consoleMsgLM, " ProxyMobileData: not a protobuf envelope, not sent: ", arr);
                return false;
            }
            /*
             * Account messages (everything but ping type 30) are dropped on an
             * official connection until its login response arrived. Covers the
             * raw-byte senders (online status, skin equip, potion/quest fallbacks)
             * that bypass sendProto. Layout: [102][8,ct][18,len][8,type]...
             */
            if (typeof window.lmAccountReady === 'function' && !window.lmAccountReady()) {
                var _pmType = -1;
                try {
                    var _pp = 1;
                    var _rv = function () {
                        var v = 0, sh = 0, b;
                        do { b = data[_pp++]; v += (b & 127) * Math.pow(2, sh); sh += 7; } while (b & 128 && sh < 35);
                        return v;
                    };
                    if (data[_pp] === 8) { _pp++; _rv(); }
                    if (data[_pp] === 18) { _pp++; _rv(); if (data[_pp] === 8) { _pp++; _pmType = _rv(); } }
                } catch (e) { _pmType = -1; }
                if (_pmType !== 30) {
                    console.warn("[LM] Account message type " + _pmType + " not sent: login not confirmed on this connection yet.");
                    return false;
                }
            }
            return LM.sendMessage(new DataView(data.buffer)) === true;
        },
        registerSkin(a, b, c, d) {
            if (a) {
                window.customskinsname = a;
                /* only the last registration is read (the leaderboard handler takes customskinsarray[customskinsname]
                 * once): the list kept every nick ever registered for the page, also those of private-server boards
                 * (opcode 49 "{skin}nick" rows, any number of names, across server changes) */
                var reg: Record<string, LmRegisteredSkin> = Object.create(null);
                reg[a] = {
                    customskinsname: a,
                    customskinsurl: c,
                    customskinanimated: d
                };
                window.customskinsarray = reg;
                if (c) {
                    /* application may still be an empty object (app-skins.js not merged yet); the skin
                     * caches are the application's only (drawRender, once a fallback here, has none) */
                    var targetObj = (typeof application !== "undefined" && application && /** @type {Partial<LmApplication>} */ ((application) as Partial<LmApplication>).cacheCustomSkin) ? application : null;
                    if (targetObj) {
                        /* loaded with its animated flag before cacheCustomSkin, whose own load (no flag) then
                         * finds the URL pending: the other order dropped the flag */
                        if (targetObj.loadSkin && targetObj.customSkinsCache) {
                            /* d is the caller's own value (null, 3 ...): loadSkin compares it only with
                             * true, 'animatedSkins' and 'fbSkin', so any other is passed as false */
                            targetObj.loadSkin(targetObj.customSkinsCache, c, d === true || d === 'animatedSkins' || d === 'fbSkin' ? d : false);
                        }
                        targetObj.cacheCustomSkin(a, '#000000', c);
                    }
                }
            } else if (b && typeof b === 'string') {
                /* ID-only official/vanilla registration (e.g. registerSkin(null, id, url, flags, color)):
                 * store strictly under exact ID b using the shared resolver/ID registry; never pollute
                 * nickname maps, preserve static PNG (do not treat official flags=2 as animated=true),
                 * and never let an untrusted external URL gain official/vanilla status under synthetic b. */
                var sRes = typeof _lmSkinRes === 'function' ? _lmSkinRes() : null;
                var regUrl = '';
                if (sRes) {
                    var offUrl = typeof sRes.officialCustomUrl === 'function' ? sRes.officialCustomUrl(b) : '';
                    if (offUrl) regUrl = offUrl;
                    else if (typeof sRes.classify === 'function' && typeof sRes.idUrl === 'function') {
                        var kind = sRes.classify(b);
                        if (kind === 'premium' || kind === 'spine' || kind === 'level') regUrl = sRes.idUrl(b);
                    }
                    if (regUrl && c) {
                        var cKey = typeof sRes.key === 'function' ? sRes.key(c) : c;
                        var rKey = typeof sRes.key === 'function' ? sRes.key(regUrl) : regUrl;
                        if (cKey !== rKey) return;
                    }
                }
                if (!regUrl) return;
                var idTarget = (typeof application !== "undefined" && application && /** @type {Partial<LmApplication>} */ ((application) as Partial<LmApplication>).registerSkinId) ? application : null;
                if (idTarget && idTarget.registerSkinId) {
                    idTarget.registerSkinId(b, regUrl, true, false);
                } else if (typeof application !== "undefined" && application && application.customSkinsMap) {
                    if (typeof application._lmSkinSet === 'function') application._lmSkinSet(b, regUrl, true);
                    else application.customSkinsMap[b] = regUrl;
                    if (application.loadSkin && application.customSkinsCache && !application.customSkinsCache.hasOwnProperty(regUrl)) {
                        application.loadSkin(application.customSkinsCache, regUrl, false);
                    }
                }
            }
        },
        //lulko
        playerHasCells() {
            return LM.playerCells.length > 0
        },
        //lulko
        proxy(data) {
            if (!Array.isArray(data)) {
                console.log('Proxy ERROR: Array data required.');
                return;
            }
            /* Same path as proxyMobileData: encrypted with the rotating client key on
             * official servers and gated on the login (sendBuffer skipped both and
             * desynchronized the cipher stream). Other opcodes still go out, through
             * sendMessage so they are encrypted too. */
            if (data[0] === 8 || (data[0] === 102 && data[1] === 8)) {
                window.core.proxyMobileData(data);
                return;
            }
            LM.sendMessage(new DataView(new Uint8Array(data).buffer));
        }
    });

    window.thelegendmodproject = function thelegendmodproject() {
        if (window._lmEngineProjectStarted) return;
        function terminalFailure() {
            var boot = window.LM && window.LM.boot;
            if (boot && (boot.requiredFailed || boot.initState === 'failed')) return true;
            var bs = window._lmBootStatus;
            return !!(bs && (bs.stage === 'failed' || bs.stage === 'stalled' || (bs.failed || 0) > 0 || (bs.executionFailed || 0) > 0));
        }
        function settleRequest() {
            if (window._lmStaticInitPending) {
                window._lmStaticInitPending = false;
                document.dispatchEvent(new Event('lm-engine-startup-settled'));
            }
        }
        if (terminalFailure()) {
            /** @type {LmModules} */
            var boot0: LmModules = window.LM = window.LM || {};
            /** @type {LmBoot} */
            var b0: LmBoot = boot0.boot = boot0.boot || {};
            var bs0 = window._lmBootStatus;
            if (b0.initState !== 'failed') {
                b0.initState = 'failed';
                if (!b0.initError) b0.initError = 'Page boot failure: ' + ((bs0 && (bs0.reason || bs0.stage)) || 'failed');
            }
            settleRequest();
            return;
        }
        if (!window._lmEngineBootReady) return;
        /* A modular master has been requested; wait for its local registrations. Legacy
         * callers without modular master markers retain their previous behavior. */
        if ((typeof window._lmMasterBootReady !== 'undefined' || window._lmMaster_config || window._lmMaster_client || window._lmMaster_oauth) &&
            !(window._lmMasterBootReady && window._lmMaster_config === true && window._lmMaster_client === true && window._lmMaster_oauth === true)) return;
        window._lmEngineProjectStarted = true;
        /** @param {string} name */
        function recordFailure(name: string) {
            /** @type {LmModules} */
            var modules: LmModules = window.LM = window.LM || {};
            /** @type {LmBoot} */
            var boot: LmBoot = modules.boot = modules.boot || {};
            if (boot.initState !== 'failed') {
                boot.initState = 'failed';
                if (!boot.initError) boot.initError = 'Engine startup failed: ' + name;
            }
        }
        /* Optional steps log and continue; essential startup failures publish boot.initState='failed'
         * and short-circuit remaining steps before settling pending init requests. */
        /** @param {string} name @param {() => void} fn @param {boolean} [essential] */
        /* #121: each step's end is a user timing mark (lm:boot:<step>), so a boot trace or
         * performance.getEntriesByType('mark') shows what each step cost; the engine's start and end
         * are lm:engine-start and lm:engine-ready (once per page: _lmEngineProjectStarted) */
        var _lmBootStep = function (name: string, fn: () => void, essential?: boolean) {
            if (terminalFailure()) return false;
            try { fn(); } catch (e) {
                console.error('[Boot] ' + name + ' failed:', e);
                if (essential) recordFailure(name);
            }
            try { performance.mark('lm:boot:' + name); } catch (eMark) { }
            return !terminalFailure();
        };
        try { performance.mark('lm:engine-start'); } catch (eMark) { }
        try {
        /* #253 ROOT-A10-02: the engine startup pipeline, declared in this one place: each step's name, whether it
         * is required (a failure fails the boot: boot.initState 'failed', the boot screen offers the reload and no
         * later step runs) or optional (a failure is logged and the pipeline goes on), and what it does. The list
         * is the run order. Required: what the game cannot run without locally (input, the application's menu
         * build, #253 A3-06, the hotkeys, the cursor, the renderer). Optional: server and account work (client
         * version, connect, master), the theme (Settings.init keeps the defaults), statistics timers and the
         * presentation and compatibility steps after them. */
        var steps: Array<[string, 'required' | 'optional', () => void]> = [
            ['input handlers', 'required', function () {
                if (typeof window._lmInitInputHandlers !== 'function') throw new Error('Missing input initializer');
                window._lmInitInputHandlers();
                if (!window._lmInputHandlersBound) throw new Error('Input initialization incomplete');
            }],
            ['client version', 'optional', function () { if (window.master && window.master.getClientVersion) window.master.getClientVersion(); }],
            ['Settings.init', 'optional', function () { Settings.init(); }],
            /* #253 A3-06: its failure is final (_lmAppInitState 'failed': "reload required"): an engine-ready over a
             * half-built menu (Play, the servers, the profiles) is not reached */
            ['application.init', 'required', function () {
                application.init();
                if (application._lmAppInitState === 'failed') throw new Error('Application startup failed');
            }],
            ['application.getDefaultSettings', 'optional', function () { application.getDefaultSettings(); }],
            /* server work never blocks offline Practice */
            ['application.connect', 'optional', function () { application.connect(); }],
            ['hotkeysSetup.init', 'required', function () {
                try { hotkeysSetup.init(); }
                catch (e) {
                    if (hotkeysSetup._lmHotkeysInitState !== 'loaded') throw e;
                    console.error('[Boot] Hotkeys menu failed:', e);
                }
                if ('_lmHotkeysInitState' in hotkeysSetup && hotkeysSetup._lmHotkeysInitState !== 'loaded') throw new Error('Hotkey loading incomplete');
            }],
            ['LM.init', 'required', function () { LM.init(); if (LM._lmCursorInitState !== 'bound') throw new Error('Cursor initialization incomplete'); }],
            ['drawRender.init', 'required', function () { drawRender.init(); if (drawRender._lmRenderInitState !== 'scheduled') throw new Error('Renderer initialization incomplete'); }],
            /* the master's SDK and sign-in */
            ['master.init', 'optional', function () { if (window.master && window.master.init) window.master.init(); }],
            /* the 1 s statistics clock: P1's mass history (game-over graph) and the Full Map status line */
            ['stats timer', 'optional', function () {
                setInterval(function () {
                    /* #266 FX-BOOT-10: the life start is cleared by every end of P1's life (application._lmP1LifeTo,
                     * app-life-events.ts), no longer here whenever P1 did not play */
                    try {
                        if (window.legendmod5 && window.legendmod5.gameOverStats && window.application && window.legendmod && window.legendmod.play && window.legendmod.playerMass) {
                            var _lmH = window.application._lmMassHist || (window.application._lmMassHist = []);
                            var _lmApp = window.application, _lmStr = _lmApp._lmMassStride || 1;
                            _lmApp._lmMassAcc = Math.max(_lmApp._lmMassAcc || 0, window.legendmod.playerMass);
                            _lmApp._lmMassAccN = (_lmApp._lmMassAccN || 0) + 1;
                            if (_lmApp._lmMassAccN >= _lmStr) {
                                _lmH.push(_lmApp._lmMassAcc);
                                _lmApp._lmMassAcc = 0; _lmApp._lmMassAccN = 0;
                            }
                            if (_lmH.length > 600) {
                                /* halve and double the stride, so every point keeps covering the same time */
                                var _lmH2 = [];
                                for (var _lmHi = 0; _lmHi < _lmH.length; _lmHi += 2) _lmH2.push(Math.max(_lmH[_lmHi], _lmH[_lmHi + 1] || 0));
                                _lmApp._lmMassHist = _lmH2;
                                _lmApp._lmMassStride = _lmStr * 2;
                            }
                        }
                    } catch (e1) { }
                    try {
                        if (!document.hidden && window.lmSpecMode === 'full' && typeof lmWorldDom === 'function') {
                            lmWorldDom('specStatus');
                        }
                    } catch (e2) { }
                }, 1000);
            }],
            /* WASM acceleration (async, non-blocking) */
            ['WasmQuadTree.init', 'optional', function () { if (typeof WasmQuadTree !== 'undefined') WasmQuadTree.init().catch(function(e) { console.warn('[WASM] QuadTree init failed:', e); }); }],
            ['ogarhusettings', 'optional', function () { ogarhusettings(); }],
            ['ogarhusettingsImportExportMobile', 'optional', function () { ogarhusettingsImportExportMobile(); }],
            ['setGUIEvents', 'optional', function () { setGUIEvents(); }],
            /* #canvas, not the first <canvas>: the background layer (pointer-events:none) is inserted before it. */
            ['canvas context menu', 'optional', function () {
                window.canvasElem = document.getElementById("canvas") || document.querySelector("canvas");
                if (window.canvasElem) window.canvasElem.addEventListener('contextmenu', openContextMenu, false);
            }],
            /* a page without #skin throws here, and _lmBootStep logs it */
            ['skin context menu', 'optional', function () { /** @type {HTMLElement} */ ((document.getElementById("skin")) as HTMLElement).addEventListener('contextmenu', openContextMenu4, false); }],
            ['PreLcCelebration', 'optional', function () { PreLcCelebration(); }],
            ['consoleNotice', 'optional', function () { consoleNotice(); }],
            ['overlays z-index', 'optional', function () { $("#overlays").css("z-index", "100"); }]
        ];
        for (var si = 0; si < steps.length; si++) {
            var step = steps[si]!;
            if (!_lmBootStep(step[0], step[2], step[1] === 'required')) return;
        }
    try { performance.mark('lm:engine-ready'); } catch (eMark) { }
        } catch (e) {
            console.error('[Boot] Engine startup pipeline failed:', e);
            recordFailure('engine pipeline');
        } finally {
            settleRequest();
        }
    //    })(ogario);
    };

    window._lmCore_core_init = true;
})();
