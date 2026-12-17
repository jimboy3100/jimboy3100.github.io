// @ts-check
/* app-audio.js — Sound loading, playback and channels (preloadChatSounds .. _lmSoundChannel).
 * Moved unchanged out of LMexpress/engine/core/app/app-chat-upload.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-chat-upload.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);

    window._lmMergeDescriptors(application, {
        /* ─── §4.19 Sound System ─── */
        preloadChatSounds() {
            try { this.setMessageSound(); } catch (e) { console.warn('[LM AUDIO] Chat sound preparation failed:', e); }
            try { this.setCommandSound(); } catch (e) { console.warn('[LM AUDIO] Command sound preparation failed:', e); }
            try { this.setvirusSound(); } catch (e) { console.warn('[LM AUDIO] Virus sound preparation failed:', e); }
            try { this._lmLoadOptSounds(); } catch (e) { console.warn('[LM AUDIO] Optional sound preparation failed:', e); }
            try { if (this._lmBindSwapAudio) this._lmBindSwapAudio(); } catch (e) { }
        },
        /* optional sounds (16 pieces, merge ready): loaded only when their option is on */
        _lmOptSoundUrls: {
            x16: 'https://www.legendmod.ml/LMexpress/assets/sounds/notification_02.mp3',
            non16: 'https://www.legendmod.ml/LMexpress/assets/sounds/notification-close.mp3',
            mergeReady: 'https://www.legendmod.ml/LMexpress/assets/sounds/notification_01.mp3'
        },
        _lmOptSound(k) {
            var c = this._lmOptSoundCache || (this._lmOptSoundCache = {});
            if (!c[k] && this._lmOptSoundUrls[k]) c[k] = this.setSound(this._lmOptSoundUrls[k]);
            return c[k] || null;
        },
        _lmLoadOptSounds() {
            if (defaultmapsettings.x16Sound) this._lmOptSound('x16');
            if (defaultmapsettings.non16Sound) this._lmOptSound('non16');
            if (defaultmapsettings.hudMergeSound) this._lmOptSound('mergeReady');
        },
        setChatSoundsBtn() {
            if (defaultmapsettings.chatSounds) {
                $('.chat-sound-notifications').removeClass('ogicon-volume-mute2').addClass('ogicon-volume-high');
            } else {
                $('.chat-sound-notifications').removeClass('ogicon-volume-high').addClass('ogicon-volume-mute2');
            }
        },
        setMessageSound() {
            var prev = this.messageSound;
            if (prev) (prev as HTMLAudioElement & { _lmStale?: boolean })._lmStale = true;
            this.messageSound = this.setSound(defaultmapsettings.messageSound);
        },
        setCommandSound() {
            var prev = this.commandSound;
            if (prev) (prev as HTMLAudioElement & { _lmStale?: boolean })._lmStale = true;
            this.commandSound = this.setSound(defaultmapsettings.commandSound);
        },
        setvirusSound() {
            var prev = this.virusSoundurl;
            if (prev) (prev as HTMLAudioElement & { _lmStale?: boolean })._lmStale = true;
            this.virusSoundurl = this.setSound(defaultmapsettings.virusSoundurl);
        },
        setSound(audioUrl) {
            if (!audioUrl || typeof audioUrl !== 'string') {
                return null;
            }
            var audioObj = new Audio() as HTMLAudioElement & { _lmStale?: boolean; _lmSrcTok?: number };
            if (!this._lmAudioSrcTokens && typeof WeakMap === 'function') this._lmAudioSrcTokens = new WeakMap();
            var tok = (audioObj._lmSrcTok = 1);
            if (this._lmAudioSrcTokens) this._lmAudioSrcTokens.set(audioObj, tok);
            var canCors = this._lmCanPanSrc ? this._lmCanPanSrc(audioUrl) : false;
            if (canCors) audioObj.crossOrigin = 'anonymous';
            var isLiveObj = function () {
                return !audioObj._lmStale && audioObj._lmSrcTok === tok;
            };

            if (audioUrl.startsWith('data:') || audioUrl.startsWith('blob:')) {
                audioObj.src = audioUrl;
                return audioObj;
            }

            if (window.LMSkinStorage) {
                window.LMSkinStorage.getAudio(audioUrl, /** @param {string | null | undefined} cachedData the stored data: URL (none: not stored) */ function (cachedData: string | null | undefined) {
                    if (!isLiveObj()) return;
                    /* an error page cached by an earlier version (data:text/html) is not a sound */
                    if (cachedData && !/^data:text\//i.test(String(cachedData))) {
                        audioObj.src = cachedData;
                    } else {
                        try {
                            /* within 8 s, its body too (runtime-globals.js): a download that stalled left the
                             * sound without a source for good; it now plays from its address (the catch) */
                            _lmFetchWithin(audioUrl, {}, function (res): Promise<Blob> {
                                    /* 404/5xx pages (and every half-typed URL in the settings box)
                                     * must not be cached as the sound forever */
                                    if (!res.ok) throw new Error('HTTP ' + res.status);
                                    return res.blob();
                                })
                                .then(function (blob) {
                                    if (!isLiveObj()) return;
                                    if (blob.type && /^text\//i.test(blob.type)) {
                                        if (!canCors) audioObj.removeAttribute('crossorigin');
                                        audioObj.src = audioUrl;
                                        return;
                                    }
                                    var reader = new FileReader();
                                    reader.onloadend = function () {
                                        if (!isLiveObj()) return;
                                        if (reader.result) {
                                            audioObj.src = /** @type {string} */ ((reader.result) as string); /* readAsDataURL: a data: URL */
                                            if (window.LMSkinStorage) {
                                                window.LMSkinStorage.putAudio(audioUrl, reader.result);
                                            }
                                        } else {
                                            /* a failed or aborted read (result null) plays from the address,
                                             * like a failed download, and caches nothing (#146 LM-MED-AUDIO-READ) */
                                            if (!canCors) audioObj.removeAttribute('crossorigin');
                                            audioObj.src = audioUrl;
                                        }
                                    };
                                    reader.readAsDataURL(blob);
                                })
                                .catch(function () {
                                    if (!isLiveObj()) return;
                                    if (!canCors) audioObj.removeAttribute('crossorigin');
                                    audioObj.src = audioUrl;
                                });
                        } catch (e) {
                            if (!isLiveObj()) return;
                            if (!canCors) audioObj.removeAttribute('crossorigin');
                            audioObj.src = audioUrl;
                        }
                    }
                });
            } else {
                audioObj.src = audioUrl;
            }
            return audioObj;
        },
        playSound(audio) {
            var worldX: number | undefined = arguments.length > 1 && typeof arguments[1] === 'number' ? arguments[1] : undefined;
            var arg2 = arguments.length > 2 ? arguments[2] : undefined;
            var arg3 = arguments.length > 3 ? arguments[3] : undefined;
            var opts: LmAudioPlayOpts | undefined = typeof arg2 === 'object' && arg2 !== null ? arg2 as LmAudioPlayOpts : (typeof arg3 === 'object' && arg3 !== null ? arg3 as LmAudioPlayOpts : undefined);
            var worldY: number | undefined = typeof arg2 === 'number' ? arg2 : (opts && typeof opts.worldY === 'number' ? opts.worldY : undefined);
            /* none from the packets Replay Studio handles again to rebuild (see lmReplayChatCut) */
            if (!audio || typeof audio.play !== 'function' || window._lmReplayQuiet) return;
            if (opts && this._lmIsStaleAudioEvent && this._lmIsStaleAudioEvent(opts)) return;
            var profile = this._lmAudioProfile ? this._lmAudioProfile() : 'classic';
            var pack = this._lmAudioPack ? this._lmAudioPack() : 'classic';
            var mono = this._lmAudioMono ? this._lmAudioMono() : false;
            var _lmMix = window.LMNotifications;
            var _lmCh: LmSoundChannel = (opts && opts.channel) || this._lmSoundChannel(audio);
            var _lmVol = 1;
            try {
                _lmVol = _lmMix && _lmMix.soundVolume ? _lmMix.soundVolume(_lmCh) : lmSoundVolume(this._lmSoundVolKeys[_lmCh] || '');
            } catch (eVol) { }
            if (typeof _lmVol === 'number' && !(_lmVol > 0)) return;
            if (typeof _lmVol !== 'number' || !isFinite(_lmVol)) _lmVol = 1;
            if (opts && opts.dedupKey && !opts.skipDedup && this._lmCheckCueDedup) {
                if (!this._lmCheckCueDedup(opts.dedupKey, typeof opts.cooldownMs === 'number' ? opts.cooldownMs : 180)) return;
            }
            /* Optional sound packs synthesize default built-in gameplay SFX while preserving user custom URLs. */
            if (pack !== 'classic' && this._lmPlayPackOverrideForElement) {
                var packOpts: LmAudioPlayOpts | undefined = opts && opts.dedupKey ? Object.assign({}, opts, { skipDedup: true }) : opts;
                if (this._lmPlayPackOverrideForElement(audio, worldX, worldY, packOpts)) return;
            }
            var teamAlert = !!(opts && opts.teamAlert && this._lmTeamAlertSpatial);
            var spatial = teamAlert && this._lmTeamAlertSpatial ? this._lmTeamAlertSpatial(worldX, worldY) : this._lmComputeSpatial ? this._lmComputeSpatial(worldX, worldY, profile) : { pan: this._lmComputeStereoPan ? this._lmComputeStereoPan(worldX) : 0, dx: 0, dy: 0, distGain: 1, positional: typeof worldX === 'number' && isFinite(worldX), refRange: 1200 };
            /* Legacy Classic: preserve exact pause/reset/play/volume/pan semantics while tracking for session reset. */
            if (profile === 'classic' && !mono && !(opts && opts.bypassClassicRestart)) {
                var cEl = audio as HTMLAudioElement & { _lmClassicDone?: (() => void) | null; _lmActivePlay?: { tok: number; cleanup: (s: boolean) => void } | null; _lmVolK?: number };
                /* #270 AUD-01: the element's volume is its channel's volume here (_lmAudioMixChanged) */
                cEl._lmVolK = 1;
                if (cEl._lmActivePlay) cEl._lmActivePlay.cleanup(false);
                if (cEl._lmClassicDone) cEl._lmClassicDone();
                var stC = this._lmAudioState ? this._lmAudioState() : null;
                audio.pause();
                audio.currentTime = 0;
                try {
                    if (audio.volume !== _lmVol) audio.volume = _lmVol;
                } catch (eVol2) { }
                var _lmPan = spatial.pan;
                /* a team alert keeps its small distance falloff (only while the element is routed through Web Audio) */
                if (this._lmApplyElementPan) this._lmApplyElementPan(audio, _lmPan, spatial.positional, teamAlert && spatial.positional ? spatial.distGain : 1, spatial);
                var cDoneCalled = false;
                /* an 'ended' still queued from the playback before this one (the element plays again) is not
                 * this playback's end (#265 MED-AUDIO-STALE-END) */
                var cEnded = function () { if (!audio.ended && !audio.paused) return; cDone(); };
                var cDone = function () {
                    if (cDoneCalled) return;
                    cDoneCalled = true;
                    if (cEl._lmClassicDone === cDone) cEl._lmClassicDone = null;
                    if (typeof cEl.removeEventListener === 'function') {
                        cEl.removeEventListener('ended', cEnded);
                        cEl.removeEventListener('error', cDone);
                    }
                    if (stC && stC.classicMedia) {
                        var idx = stC.classicMedia.indexOf(audio);
                        if (idx !== -1) stC.classicMedia.splice(idx, 1);
                    }
                };
                cEl._lmClassicDone = cDone;
                if (stC && stC.classicMedia && stC.classicMedia.indexOf(audio) === -1) stC.classicMedia.push(audio);
                if (typeof cEl.addEventListener === 'function') {
                    cEl.addEventListener('ended', cEnded);
                    cEl.addEventListener('error', cDone);
                }
                var nopromise = { catch: new Function() };
                var _lmPr: Promise<void> | undefined;
                try { _lmPr = audio.play(); } catch (e) {
                    cDone();
                    try { audio.pause(); } catch (ePause) { }
                    return;
                }
                (_lmPr || nopromise).catch(cDone);
                if (_lmMix && _lmMix.duckPlayback) {
                    try { _lmMix.duckPlayback(audio, _lmCh, _lmPr); } catch (eDk) { }
                }
                return;
            }
            type PlayEl = HTMLAudioElement & { _lmActivePlay?: { tok: number; cleanup: (s: boolean) => void } | null; _lmClassicDone?: (() => void) | null; _lmVolK?: number };
            var playEl = audio as PlayEl;
            var family = (opts && opts.family) || (_lmCh === 'gameplay' ? 'gameplay' : _lmCh);
            var prio = opts && typeof opts.priority === 'number' ? opts.priority : (_lmCh === 'chat' || _lmCh === 'commands' ? 70 : _lmCh === 'notifications' ? 60 : 80);
            var distGain = spatial.positional && !mono ? spatial.distGain : (spatial.positional && mono ? Math.min(1, 0.25 + 0.75 * spatial.distGain) : 1);
            if (_lmCh === 'gameplay' && distGain <= 0.005) return;
            /* Pooled playback for overlapping gameplay SFX in spatial/immersive modes without leaking Audio elements. */
            if (profile !== 'classic' && _lmCh === 'gameplay' && this._lmAcquirePooledAudio) {
                playEl = (this._lmAcquirePooledAudio(audio) || audio) as PlayEl;
            }
            /* Stop and detach any previous playback on this element BEFORE acquiring a voice slot so rejected acquisition never leaves old playback orphaned. */
            if (playEl._lmClassicDone) {
                try { playEl.pause(); playEl.currentTime = 0; } catch (eClStop) { }
                playEl._lmClassicDone();
            }
            if (playEl._lmActivePlay) playEl._lmActivePlay.cleanup(true);

            var st = this._lmAudioState();
            var myTok = ++st.nextPlayTok;
            var releaseVoice: (() => void) | null = null;
            var playVoiceId = 0;
            var trackedClassic = false;
            var doneFired = false;
            var onDone: (() => void) | null = null;
            /* as cEnded above: a queued 'ended' of an earlier playback of the element is not this one's (#265 MED-AUDIO-STALE-END) */
            var onEnded = function () { if (!playEl.ended && !playEl.paused) return; myCleanup(false); };
            var myCleanup = function (stopMedia: boolean) {
                if (doneFired) return;
                doneFired = true;
                if (playEl._lmActivePlay && playEl._lmActivePlay.tok === myTok) playEl._lmActivePlay = null;
                if (onDone && typeof playEl.removeEventListener === 'function') {
                    playEl.removeEventListener('ended', onEnded);
                    playEl.removeEventListener('error', onDone);
                }
                if (stopMedia) {
                    try { playEl.pause(); playEl.currentTime = 0; } catch (eS) { }
                }
                if (releaseVoice) {
                    var rv = releaseVoice;
                    releaseVoice = null;
                    rv();
                }
                if (trackedClassic && st.classicMedia) {
                    trackedClassic = false;
                    var cmIdx = st.classicMedia.indexOf(playEl);
                    if (cmIdx !== -1) st.classicMedia.splice(cmIdx, 1);
                }
            };
            onDone = function () { myCleanup(false); };

            if (profile !== 'classic' && this._lmVoiceAcquire) {
                var dur = isFinite(+playEl.duration) && +playEl.duration > 0 ? Math.min(15000, Math.ceil(+playEl.duration * 1000) + 120) : 10000;
                var acquired = this._lmVoiceAcquire(st, family, prio, dur, function () { myCleanup(true); }, function () {
                    return !playEl.paused && !playEl.ended;
                });
                if (!acquired) return;
                releaseVoice = acquired.release;
                playVoiceId = acquired.id;
            } else if (st.classicMedia) {
                if (st.classicMedia.indexOf(playEl) === -1) st.classicMedia.push(playEl);
                trackedClassic = true;
            }
            playEl._lmActivePlay = { tok: myTok, cleanup: myCleanup };
            try { playEl.pause(); playEl.currentTime = 0; } catch (eR) { }
            var ctx = this._lmEnsureAudioCtx ? this._lmEnsureAudioCtx(false) : null;
            var routeHandled = false;
            if (ctx && ctx.state === 'running' && this._lmCanPanElement && this._lmCanPanElement(playEl) && this._lmApplyElementPan) {
                this._lmApplyElementPan(playEl, spatial.pan, spatial.positional, distGain, spatial);
                var gEntry = this._lmAudioGraphMap ? this._lmAudioGraphMap.get(playEl) : null;
                routeHandled = !!(gEntry && gEntry.gain);
            }
            /* #270 AUD-01: the element's volume is its channel's volume times volK (its distance gain when no Web Audio route
             * holds it); a mixer change re-levels it by the same rule (the voice's relevel, or _lmAudioMixChanged's
             * classic list), so its pan and distance stay */
            var volK = routeHandled ? 1 : distGain;
            playEl._lmVolK = volK;
            try {
                var elVol = Math.max(0, Math.min(1, _lmVol * volK));
                if (playEl.volume !== elVol) playEl.volume = elVol;
            } catch (eVol3) { }
            if (releaseVoice) {
                for (var pv = st.voices.length - 1; pv >= 0; pv--) {
                    var pVoice = st.voices[pv];
                    if (pVoice && pVoice.id === playVoiceId) {
                        pVoice.ch = _lmCh;
                        pVoice.relevel = function (v: number) {
                            try { var nv = Math.max(0, Math.min(1, v * volK)); if (playEl.volume !== nv) playEl.volume = nv; } catch (eRl) { }
                        };
                        break;
                    }
                }
            }
            if (typeof playEl.addEventListener === 'function' && onDone) {
                playEl.addEventListener('ended', onEnded);
                playEl.addEventListener('error', onDone);
            }
            var nopromise2 = { catch: new Function() };
            var _lmPr2: Promise<void> | undefined;
            try { _lmPr2 = playEl.play(); } catch (e) {
                myCleanup(true);
                return;
            }
            (_lmPr2 || nopromise2).catch(function () { myCleanup(false); });
            if (_lmMix && _lmMix.duckPlayback) {
                try { _lmMix.duckPlayback(playEl, _lmCh, _lmPr2); } catch (eDk2) { }
            }
        },
        /* the volume setting of each mixer channel (Settings > Sounds) */
        _lmSoundVolKeys: { chat: 'volChat', commands: 'volCommands', gameplay: 'volGameplay', notifications: 'volNotifications' },
        /* mixer channel of one of the mod's sounds; any other sound (scripts) counts as a notification */
        _lmSoundChannel(audio) {
            if (audio === this.messageSound) return 'chat';
            if (audio === this.commandSound) return 'commands';
            if (audio === this.virusSoundurl) return 'gameplay';
            var c = this._lmOptSoundCache;
            if (c) for (var k in c) if (c.hasOwnProperty(k) && c[k] === audio) return 'gameplay';
            return 'notifications';
        },
        _lmAudioState() {
            var host = (typeof window !== 'undefined' ? window : this) as unknown as {
                _lmAudioRt?: LmAudioRtState;
            };
            if (!host._lmAudioRt) {
                host._lmAudioRt = {
                    ctx: null,
                    gestured: false,
                    gestureBound: false,
                    voices: [],
                    nextId: 1,
                    nextPlayTok: 1,
                    epoch: 1,
                    burstAt: 0,
                    burstCount: 0,
                    dropped: 0,
                    stolen: 0,
                    cueAt: Object.create(null) as Record<string, number>,
                    cueMap: typeof Map === 'function' ? new Map() : null,
                    cueOrder: [],
                    classicMedia: [],
                    unmanagedStops: [],
                    pools: typeof WeakMap === 'function' ? new WeakMap() : null,
                    hrtfWarned: false
                };
            }
            var st = host._lmAudioRt;
            if (!st.gestureBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
                st.gestureBound = true;
                var markGesture = function () {
                    st.gestured = true;
                    if (st.ctx && st.ctx.state === 'suspended' && typeof st.ctx.resume === 'function') {
                        try { var pr = st.ctx.resume(); if (pr && typeof pr.catch === 'function') pr.catch(function () { }); } catch (e) { }
                    }
                };
                try {
                    window.addEventListener('pointerdown', markGesture, { passive: true, capture: true });
                    window.addEventListener('keydown', markGesture, { passive: true, capture: true });
                    window.addEventListener('touchstart', markGesture, { passive: true, capture: true });
                } catch (e) { }
            }
            return st;
        },
        _lmAudioProfile() {
            var p = typeof defaultmapsettings !== 'undefined' && defaultmapsettings ? defaultmapsettings.audioProfile : undefined;
            return p === 'spatial' || p === 'immersive' ? p : 'classic';
        },
        _lmAudioPack() {
            var s = typeof defaultmapsettings !== 'undefined' && defaultmapsettings ? defaultmapsettings : null;
            var p = s ? s.audioPack : undefined;
            if (p === 'competitive' || p === 'minimal' || p === 'retro' || p === 'dyinglight') return p;
            /* Tie Dying Light theme to its synthesized audio pack when the user kept Classic default
             * and dyinglight.ts's override manager isn't present to manage explicit user overrides (#144). */
            if (s && s.dyingLight && typeof window !== 'undefined' && window._lmDl &&
                typeof window.LMDyingLightDirector === 'undefined' && (!p || p === 'classic')) {
                return 'dyinglight';
            }
            return 'classic';
        },
        _lmAudioListenerMode() {
            var l = typeof defaultmapsettings !== 'undefined' && defaultmapsettings ? defaultmapsettings.audioListener : undefined;
            return l === 'unit' ? 'unit' : 'camera';
        },
        _lmAudioMono() {
            return !!(typeof defaultmapsettings !== 'undefined' && defaultmapsettings && defaultmapsettings.audioMono);
        },
        _lmEnsureAudioCtx(allowCreate) {
            if (typeof window === 'undefined') return null;
            var Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!Ctx) return null;
            var st = this._lmAudioState();
            if (!st.ctx) {
                var nav = typeof navigator !== 'undefined' ? (navigator as unknown as { userActivation?: { hasBeenActive?: boolean; isActive?: boolean } }) : null;
                var active = st.gestured || allowCreate !== false || !!(nav && nav.userActivation && (nav.userActivation.hasBeenActive || nav.userActivation.isActive));
                if (!active) return null;
                try { st.ctx = new Ctx(); } catch (e) { return null; }
            }
            if (st.ctx && st.ctx.state === 'suspended' && typeof st.ctx.resume === 'function') {
                try {
                    var pr = st.ctx.resume();
                    if (pr && typeof pr.catch === 'function') pr.catch(function () { });
                } catch (e) { }
            }
            return st.ctx;
        },
        _lmGetAudioListener(profileOverride) {
            try {
                var profile = profileOverride || (this._lmAudioProfile ? this._lmAudioProfile() : 'classic');
                var mode = this._lmAudioListenerMode ? this._lmAudioListenerMode() : 'camera';
                var lg = typeof window !== 'undefined' ? window.legendmod : null;
                var dr = typeof window !== 'undefined' ? window.drawRender : null;
                if (profile !== 'classic' && mode === 'unit') {
                    var mb = typeof window !== 'undefined' ? Number(window.multiboxPlayerEnabled) | 0 : 0;
                    var spList = typeof window !== 'undefined' ? window.spects : null;
                    if (mb > 0 && spList && spList.length) {
                        for (var si = 0; si < spList.length; si++) {
                            var sp = spList[si];
                            if (sp && sp.number === mb && sp.player && sp.playerCellIDs && sp.playerCellIDs.length &&
                                typeof sp.playerX === 'number' && isFinite(sp.playerX) &&
                                typeof sp.playerY === 'number' && isFinite(sp.playerY)) {
                                return { x: sp.playerX, y: sp.playerY, mode: 'unit' as const };
                            }
                        }
                    }
                    if (!mb && lg && lg.play && lg.playerCells && lg.playerCells.length &&
                        typeof lg.viewXTrue === 'number' && isFinite(lg.viewXTrue) &&
                        typeof lg.viewYTrue === 'number' && isFinite(lg.viewYTrue)) {
                        return { x: lg.viewXTrue, y: lg.viewYTrue, mode: 'unit' as const };
                    }
                }
                var camX = dr && typeof dr.camX === 'number' && isFinite(dr.camX)
                    ? dr.camX
                    : (lg && typeof lg.viewX === 'number' && isFinite(lg.viewX)
                        ? lg.viewX
                        : (lg && typeof lg.playerX === 'number' && isFinite(lg.playerX) ? lg.playerX : NaN));
                var camY = dr && typeof dr.camY === 'number' && isFinite(dr.camY)
                    ? dr.camY
                    : (lg && typeof lg.viewY === 'number' && isFinite(lg.viewY)
                        ? lg.viewY
                        : (lg && typeof lg.playerY === 'number' && isFinite(lg.playerY) ? lg.playerY : NaN));
                if (isFinite(camX)) return { x: camX, y: isFinite(camY) ? camY : 0, mode: 'camera' as const };
            } catch (e) { }
            return { x: NaN, y: NaN, mode: 'none' as const };
        },
        _lmComputeSpatial(worldX, worldY, profileOverride) {
            var refRange = 1200;
            if (typeof worldX !== 'number' || !isFinite(worldX)) {
                return { pan: 0, dx: 0, dy: 0, distGain: 1, positional: false, refRange: refRange };
            }
            var profile = profileOverride || (this._lmAudioProfile ? this._lmAudioProfile() : 'classic');
            var mono = this._lmAudioMono ? this._lmAudioMono() : false;
            var listener = this._lmGetAudioListener ? this._lmGetAudioListener(profile) : { x: NaN, y: NaN, mode: 'none' as const };
            if (!isFinite(listener.x)) {
                return { pan: 0, dx: 0, dy: 0, distGain: 1, positional: false, refRange: refRange };
            }
            var dx = worldX - listener.x;
            var dy = typeof worldY === 'number' && isFinite(worldY) && isFinite(listener.y) ? worldY - listener.y : 0;
            if (profile === 'classic') {
                var halfW = this._lmViewHalfWidth ? this._lmViewHalfWidth() : 960;
                var classicPan = mono ? 0 : Math.max(-0.85, Math.min(0.85, dx / halfW));
                return { pan: isFinite(classicPan) ? classicPan : 0, dx: dx, dy: dy, distGain: 1, positional: true, refRange: refRange };
            }
            /* Zoom-independent spatial radius so zooming in/out keeps panning and distance balanced. */
            var panSpan = 1100;
            var pan = mono ? 0 : Math.max(-0.88, Math.min(0.88, dx / panSpan));
            var d = Math.hypot(dx, dy) / refRange;
            var distGain = d > 6 ? 0 : Math.max(0, Math.min(1, 1 / (1 + d * d)));
            return { pan: isFinite(pan) ? pan : 0, dx: dx, dy: dy, distGain: distGain, positional: true, refRange: refRange };
        },
        /* half the width of the shown world (world units): the classic pan's full-side distance */
        _lmViewHalfWidth() {
            var lg = typeof window !== 'undefined' ? window.legendmod : null;
            var dr = typeof window !== 'undefined' ? window.drawRender : null;
            var halfW = 0;
            /* the visible box, not the processing box calMinMax grows by the server views (#253 ROOT-A09-07) */
            if (lg && typeof lg.screenMaxX === 'number' && typeof lg.screenMinX === 'number') {
                halfW = (lg.screenMaxX - lg.screenMinX) * 0.5;
            }
            if (!(halfW > 0) && dr && dr.canvasWidth && dr.scale) {
                halfW = (dr.canvasWidth / dr.scale) * 0.5;
            }
            return halfW > 0 && isFinite(halfW) ? halfW : 960;
        },
        /* Directional team alerts (directionalTeamAlerts): the pan and loudness of a teammate's alert
         * (a team command, a tactical ping) from the player you control (lmMyPosition: the controlled
         * Multibox unit, else the main player, else the camera) towards the alert's point, both in the
         * drawn world frame: Rotate Map's flip is in that frame, so the sound comes from the side where
         * the point is drawn. Full side at half a screen, clamped to +-0.8 so neither ear goes silent
         * (a far or off-screen teammate gives the side cue); loudness falls off a little with distance,
         * never under 0.55. Every audio profile uses it (also Classic). The centre (not positional)
         * when the setting is off, in mono, or when either point is not known. No allocation besides
         * the returned record; called once per alert, never per frame. */
        _lmTeamAlertSpatial(worldX, worldY) {
            var refRange = 1200;
            var centre = { pan: 0, dx: 0, dy: 0, distGain: 1, positional: false, refRange: refRange };
            if (typeof defaultmapsettings === 'undefined' || !defaultmapsettings || !defaultmapsettings.directionalTeamAlerts) return centre;
            if (typeof worldX !== 'number' || !isFinite(worldX) || typeof worldY !== 'number' || !isFinite(worldY)) return centre;
            if (this._lmAudioMono && this._lmAudioMono()) return centre;
            var me = typeof window !== 'undefined' && typeof window.lmMyPosition === 'function' ? window.lmMyPosition() : null;
            var lx = me && typeof me.x === 'number' ? me.x : NaN, ly = me && typeof me.y === 'number' ? me.y : NaN;
            if (!isFinite(lx) || !isFinite(ly)) {
                var li = this._lmGetAudioListener ? this._lmGetAudioListener('classic') : null;
                lx = li ? li.x : NaN;
                ly = li ? li.y : NaN;
            }
            if (!isFinite(lx) || !isFinite(ly)) return centre;
            var dx = worldX - lx, dy = worldY - ly;
            var halfW = this._lmViewHalfWidth ? this._lmViewHalfWidth() : 960;
            var pan = Math.max(-0.8, Math.min(0.8, dx / halfW));
            var d = Math.sqrt(dx * dx + dy * dy) / halfW;
            var distGain = Math.max(0.55, Math.min(1, 1 / (1 + 0.08 * d * d)));
            return { pan: isFinite(pan) ? pan : 0, dx: dx, dy: dy, distGain: isFinite(distGain) ? distGain : 1, positional: true, refRange: refRange };
        },
        /* Where a teammate is, for its alert's direction: its relay position (application.teamPlayers,
         * alive) in the drawn world frame, as the teammate arrows place it (less the map offset, none for
         * Expanding Land's raw coordinates); null when that teammate is not known. */
        _lmTeammateAlertPos(playerId) {
            var list = this.teamPlayers;
            if (playerId == null || !list || !list.length) return null;
            for (var i = 0; i < list.length; i++) {
                var tm = list[i];
                if (!tm || tm.id != playerId || !tm.alive || !Number.isFinite(tm.x) || !Number.isFinite(tm.y)) continue;
                var lg = window.legendmod;
                var raw = !!(lg && lg.isLegendWorld && ((tm as { _elRawCoords?: boolean })._elRawCoords || tm.x < 0 || tm.y < 0));
                var offX = lg && !raw ? (+lg.mapOffsetX || 0) : 0;
                var offY = lg && !raw ? (+lg.mapOffsetY || 0) : 0;
                return { x: tm.x - offX, y: tm.y - offY };
            }
            return null;
        },
        _lmComputeStereoPan(worldX) {
            return this._lmComputeSpatial ? this._lmComputeSpatial(worldX).pan : 0;
        },
        _lmCanPanSrc(src: string) {
            try {
                if (!src) return false;
                if (src.startsWith('data:') || src.startsWith('blob:')) return true;
                if (typeof location !== 'undefined' && location.origin && src.startsWith(location.origin + '/')) return true;
                return src.startsWith('https://www.legendmod.ml/');
            } catch (e) {
                return false;
            }
        },
        _lmCanPanElement(audio) {
            return this._lmCanPanSrc ? this._lmCanPanSrc(audio.currentSrc || audio.src || '') : false;
        },
        /* Maps 2D world delta (dx: +right, dy: +down/+behind) to Web Audio listener coords (+X right, -Z forward, +Z behind). HRTF front/back clarity depends on hardware/headphone HRTF. */
        _lmApplyPannerCoords(panner, spatial) {
            var dx = spatial ? spatial.dx : 0;
            var dy = spatial ? spatial.dy : 0;
            var span = Math.max(450, spatial && spatial.refRange ? spatial.refRange : 1200);
            var nx = Math.max(-2, Math.min(2, dx / (span * 0.75)));
            var nz = Math.max(-2, Math.min(2, dy / (span * 0.75)));
            if (Math.abs(nx) < 0.02 && Math.abs(nz) < 0.02) nz = -0.05;
            var elev = 0;
            var ctx = this._lmAudioState().ctx;
            var now = ctx ? ctx.currentTime : 0;
            if (panner.positionX && typeof panner.positionX.setValueAtTime === 'function') {
                panner.positionX.setValueAtTime(nx, now);
                panner.positionY.setValueAtTime(elev, now);
                panner.positionZ.setValueAtTime(nz, now);
            } else if (typeof (panner as PannerNode & { setPosition?: (x: number, y: number, z: number) => void }).setPosition === 'function') {
                (panner as PannerNode & { setPosition: (x: number, y: number, z: number) => void }).setPosition(nx, elev, nz);
            }
        },
        /* The one MediaElementAudioSourceNode of a media element in the shared context (_lmEnsureAudioCtx,
         * never created here): made once and registered in _lmAudioGraphMap before any node is connected, so
         * a later failure never orphans it and createMediaElementSource is never called twice for one element
         * (the browser throws then). Its entry, or null without a usable context (none yet, closed). The pan
         * path (_lmApplyElementPan) and Music FX's radio (modules/musicfx.js, #243) take their source here. */
        _lmMediaSource(audio) {
            if (!this._lmAudioGraphMap && typeof WeakMap === 'function') this._lmAudioGraphMap = new WeakMap();
            if (!this._lmAudioGraphMap || !audio) return null;
            var known = this._lmAudioGraphMap.get(audio);
            if (known) return known;
            var ctx = this._lmEnsureAudioCtx ? this._lmEnsureAudioCtx(false) : null;
            if (!ctx || ctx.state === 'closed' || typeof ctx.createMediaElementSource !== 'function') return null;
            if (!audio.crossOrigin) audio.crossOrigin = 'anonymous';
            var srcNode = ctx.createMediaElementSource(audio);
            var made: LmAudioGraphEntry = { ctx: ctx, src: srcNode, gain: null, stereo: null, hrtf: null, mode: '' };
            this._lmAudioGraphMap.set(audio, made);
            return made;
        },
        _lmApplyElementPan(audio, pan, wantPan, distGain, spatial) {
            if (!this._lmAudioGraphMap && typeof WeakMap === 'function') this._lmAudioGraphMap = new WeakMap();
            if (!this._lmAudioGraphMap) return;
            var existing = this._lmAudioGraphMap.get(audio);
            try {
                var profile = this._lmAudioProfile ? this._lmAudioProfile() : 'classic';
                var mono = this._lmAudioMono ? this._lmAudioMono() : false;
                var ctx = this._lmEnsureAudioCtx ? this._lmEnsureAudioCtx(false) : null;
                if (!existing) {
                    if ((!wantPan && !mono && profile === 'classic') || !(this._lmCanPanElement && this._lmCanPanElement(audio))) return;
                    if (!ctx || ctx.state !== 'running') return;
                    existing = (this._lmMediaSource && this._lmMediaSource(audio)) || undefined;
                    if (!existing) return;
                }
                if (!ctx || ctx.state !== 'running') return;
                if (!existing.gain) {
                    var gainNode = ctx.createGain();
                    /* A20b: drop any prior direct-to-destination fallback connection before routing through gain. */
                    try { existing.src.disconnect(); } catch (eD0) { }
                    existing.src.connect(gainNode);
                    existing.gain = gainNode;
                    existing.mode = '';
                }
                var wantsHrtf = !mono && wantPan && profile === 'immersive';
                if (wantsHrtf && !existing.hrtf && typeof ctx.createPanner === 'function') {
                    try {
                        var hn = ctx.createPanner();
                        hn.panningModel = 'HRTF';
                        hn.distanceModel = 'inverse';
                        hn.refDistance = 1;
                        hn.rolloffFactor = 0;
                        existing.hrtf = hn;
                    } catch (eH) { existing.hrtf = null; }
                }
                var targetMode = mono ? 'mono' : (!wantPan ? 'bypass' : (wantsHrtf && existing.hrtf ? 'hrtf' : (typeof ctx.createStereoPanner === 'function' ? 'stereo' : 'bypass')));
                if (targetMode === 'stereo' && !existing.stereo && typeof ctx.createStereoPanner === 'function') {
                    try { existing.stereo = ctx.createStereoPanner(); } catch (eSp) { existing.stereo = null; targetMode = 'bypass'; }
                }
                if (existing.mode !== targetMode) {
                    try { existing.gain.disconnect(); } catch (eD1) { }
                    if (existing.stereo) try { existing.stereo.disconnect(); } catch (eD2) { }
                    if (existing.hrtf) try { existing.hrtf.disconnect(); } catch (eD3) { }
                    if (targetMode === 'mono') {
                        try {
                            existing.gain.channelCount = 1;
                            existing.gain.channelCountMode = 'explicit';
                        } catch (eCh1) { }
                        existing.gain.connect(existing.ctx.destination);
                    } else {
                        try { existing.gain.channelCountMode = 'max'; } catch (eCh2) { }
                        if (targetMode === 'hrtf' && existing.hrtf) {
                            existing.gain.connect(existing.hrtf);
                            existing.hrtf.connect(existing.ctx.destination);
                        } else if (targetMode === 'stereo' && existing.stereo) {
                            existing.gain.connect(existing.stereo);
                            existing.stereo.connect(existing.ctx.destination);
                        } else {
                            existing.gain.connect(existing.ctx.destination);
                        }
                    }
                    existing.mode = targetMode;
                }
                var g = typeof distGain === 'number' && isFinite(distGain) ? Math.max(0, Math.min(1, distGain)) : 1;
                existing.gain.gain.setValueAtTime(g, ctx.currentTime);
                if (targetMode === 'stereo' && existing.stereo) {
                    existing.stereo.pan.setValueAtTime(pan, ctx.currentTime);
                } else if (targetMode === 'hrtf' && existing.hrtf) {
                    this._lmApplyPannerCoords(existing.hrtf, spatial || { dx: pan * 960, dy: 0, refRange: 1200 });
                }
            } catch (e) {
                /* Recover partial graph to direct/bypass output so audio element is never stranded silent. */
                if (existing) {
                    if (existing.gain) {
                        try { existing.gain.disconnect(); } catch (eR1) { }
                        if (existing.stereo) try { existing.stereo.disconnect(); } catch (eR2) { }
                        if (existing.hrtf) try { existing.hrtf.disconnect(); } catch (eR3) { }
                        try {
                            existing.gain.connect(existing.ctx.destination);
                            existing.mode = 'bypass';
                        } catch (eR4) { existing.mode = ''; }
                    } else {
                        try {
                            existing.src.disconnect();
                        } catch (eR5) { }
                        try {
                            existing.src.connect(existing.ctx.destination);
                            existing.mode = 'direct';
                        } catch (eR6) { existing.mode = ''; }
                    }
                }
            }
        },
        _lmAcquirePooledAudio(baseAudio) {
            if (!baseAudio) return null;
            var src = baseAudio.currentSrc || baseAudio.src;
            if (!src || (!src.startsWith('data:') && !src.startsWith('blob:'))) return baseAudio;
            var st = this._lmAudioState();
            if (!st.pools) return baseAudio;
            var pool = st.pools.get(baseAudio);
            if (!pool) { pool = [baseAudio]; st.pools.set(baseAudio, pool); }
            for (var i = 0; i < pool.length; i++) {
                var item = pool[i];
                if (item.paused || item.ended) return item;
            }
            if (pool.length < 3 && typeof Audio === 'function') {
                var clone = new Audio() as HTMLAudioElement;
                if (baseAudio.crossOrigin) clone.crossOrigin = baseAudio.crossOrigin;
                clone.src = src;
                pool.push(clone);
                return clone;
            }
            var poolMeta = pool as HTMLAudioElement[] & { _lmNext?: number };
            var idx = (poolMeta._lmNext || 0) % pool.length;
            poolMeta._lmNext = idx + 1;
            return pool[idx];
        },
        _lmCheckCueDedup(key, cooldownMs) {
            if (!key || !(cooldownMs && cooldownMs > 0)) return true;
            var st = this._lmAudioState();
            var now = Date.now();
            var sKey = st.epoch + ':' + key;
            var map = st.cueMap || (st.cueMap = typeof Map === 'function' ? new Map() : null);
            if (map) {
                var prev = map.get(sKey);
                /* a clock set back (now before the last play) is no cooldown: it ended (#265 MED-AUDIO-CLOCK-03) */
                if (prev !== undefined && now >= prev.at && now - prev.at < prev.cd) return false;
                if (prev !== undefined) {
                    map.delete(sKey);
                    if (st.cueAt) delete st.cueAt[sKey];
                }
                var first = map.keys().next();
                while (!first.done) {
                    var fk = first.value;
                    var fv = map.get(fk);
                    var expired = !fv || now - fv.at > Math.max(5000, fv.cd);
                    if (!expired && map.size < 128) break;
                    map.delete(fk);
                    if (st.cueAt) delete st.cueAt[fk];
                    first = map.keys().next();
                }
                map.set(sKey, { at: now, cd: cooldownMs });
                if (st.cueAt) st.cueAt[sKey] = now;
                return true;
            }
            var prevObj = st.cueAt[sKey];
            if (prevObj !== undefined && now >= prevObj && now - prevObj < cooldownMs) return false;
            var order = st.cueOrder || (st.cueOrder = []);
            if (prevObj !== undefined) {
                var oldIdx = order.indexOf(sKey);
                if (oldIdx !== -1) order.splice(oldIdx, 1);
            }
            while (order.length > 0 && (order.length >= 128 || now - (st.cueAt[order[0]] || 0) > Math.max(5000, cooldownMs))) {
                var oldest = order.shift();
                if (oldest) delete st.cueAt[oldest];
            }
            order.push(sKey);
            st.cueAt[sKey] = now;
            return true;
        },
        _lmVoicePrune(st, now) {
            for (var i = st.voices.length - 1; i >= 0; i--) {
                var v = st.voices[i];
                if (now < v.endAt) continue;
                st.voices.splice(i, 1);
                try { v.stop(); } catch (eExp) { }
            }
        },
        _lmVoiceAcquire(st, family, priority, durationMs, stopFn, isAlive) {
            var now = Date.now();
            if (this._lmVoicePrune) this._lmVoicePrune(st, now);
            else {
                for (var i = st.voices.length - 1; i >= 0; i--) {
                    if (now >= st.voices[i].endAt) {
                        var exp = st.voices.splice(i, 1)[0];
                        try { exp.stop(); } catch (eExp) { }
                    }
                }
            }
            /* a clock set back starts a new burst (#265 MED-AUDIO-CLOCK-03) */
            if (now >= st.burstAt && now - st.burstAt <= 50) {
                st.burstCount++;
                if (st.burstCount > 5 && priority < 90) {
                    st.dropped++;
                    return null;
                }
            } else {
                st.burstAt = now;
                st.burstCount = 1;
            }
            var maxTotal = 8, maxFam = 3;
            var famList: { idx: number; v: typeof st.voices[number] }[] = [];
            for (var j = 0; j < st.voices.length; j++) {
                if (st.voices[j].family === family) famList.push({ idx: j, v: st.voices[j] });
            }
            if (famList.length >= maxFam || st.voices.length >= maxTotal) {
                var candidates = famList.length >= maxFam ? famList : st.voices.map(function (v, idx) { return { idx: idx, v: v }; });
                var victim = candidates[0];
                for (var c = 1; c < candidates.length; c++) {
                    if (candidates[c].v.prio < victim.v.prio || (candidates[c].v.prio === victim.v.prio && candidates[c].v.startedAt < victim.v.startedAt)) {
                        victim = candidates[c];
                    }
                }
                if (victim.v.prio > priority) {
                    st.dropped++;
                    return null;
                }
                st.voices.splice(victim.idx, 1);
                st.stolen++;
                try { victim.v.stop(); } catch (eStop) { }
            }
            var id = st.nextId++;
            var voice: LmAudioRtVoice = { id: id, family: family, prio: priority, startedAt: now, endAt: now + Math.max(40, durationMs), stop: stopFn };
            if (isAlive) voice.isAlive = isAlive;
            st.voices.push(voice);
            return {
                id: id,
                release: function () {
                    for (var k = st.voices.length - 1; k >= 0; k--) {
                        if (st.voices[k].id === id) { st.voices.splice(k, 1); break; }
                    }
                }
            };
        },
        _lmPackSpecs: {
            classic: {
                menu: { wave: 'sine', f0: 640, f1: 420, dur: 0.03, gain: 0.05 },
                virusFeed: { wave: 'triangle', f0: 520, f1: 860, dur: 0.055, gain: 0.09 },
                virusPop: { wave: 'sawtooth', f0: 210, f1: 75, dur: 0.14, gain: 0.11 },
                split: { wave: 'triangle', f0: 320, f1: 580, dur: 0.065, gain: 0.08 },
                merge: { wave: 'sine', f0: 360, f1: 540, dur: 0.09, gain: 0.08 },
                kill: { wave: 'triangle', f0: 440, f1: 880, dur: 0.12, gain: 0.1 },
                gameOver: { wave: 'triangle', f0: 330, f1: 165, dur: 0.22, gain: 0.09 },
                questComplete: { wave: 'sine', f0: 660, f1: 1046, dur: 0.23, gain: 0.085 },
                milestone: { wave: 'sine', f0: 523, f1: 784, dur: 0.18, gain: 0.1 },
                ping: { wave: 'sine', f0: 760, f1: 620, dur: 0.09, gain: 0.08 },
                x16: { wave: 'triangle', f0: 440, f1: 660, dur: 0.16, gain: 0.11 },
                non16: { wave: 'sine', f0: 560, f1: 370, dur: 0.12, gain: 0.09 },
                mergeReady: { wave: 'sine', f0: 587, f1: 880, dur: 0.15, gain: 0.1 },
                swap: { wave: 'sine', f0: 420, f1: 600, dur: 0.055, gain: 0.065 },
                test: { wave: 'triangle', f0: 440, f1: 660, dur: 0.14, gain: 0.11 }
            },
            competitive: {
                menu: { wave: 'sine', f0: 880, f1: 660, dur: 0.022, gain: 0.045 },
                virusFeed: { wave: 'sine', f0: 720, f1: 1080, dur: 0.036, gain: 0.075 },
                virusPop: { wave: 'triangle', f0: 320, f1: 140, dur: 0.07, gain: 0.09 },
                split: { wave: 'sine', f0: 480, f1: 760, dur: 0.04, gain: 0.07 },
                merge: { wave: 'sine', f0: 520, f1: 780, dur: 0.055, gain: 0.07 },
                kill: { wave: 'triangle', f0: 660, f1: 1120, dur: 0.075, gain: 0.09 },
                gameOver: { wave: 'sine', f0: 440, f1: 220, dur: 0.12, gain: 0.075 },
                questComplete: { wave: 'sine', f0: 880, f1: 1320, dur: 0.15, gain: 0.075 },
                milestone: { wave: 'sine', f0: 784, f1: 1175, dur: 0.11, gain: 0.085 },
                ping: { wave: 'sine', f0: 980, f1: 820, dur: 0.055, gain: 0.075 },
                x16: { wave: 'triangle', f0: 700, f1: 1050, dur: 0.1, gain: 0.095 },
                non16: { wave: 'sine', f0: 680, f1: 450, dur: 0.08, gain: 0.08 },
                mergeReady: { wave: 'sine', f0: 880, f1: 1320, dur: 0.09, gain: 0.09 },
                swap: { wave: 'sine', f0: 560, f1: 820, dur: 0.04, gain: 0.06 },
                test: { wave: 'triangle', f0: 660, f1: 990, dur: 0.09, gain: 0.09 }
            },
            minimal: {
                menu: { wave: 'sine', f0: 500, f1: 400, dur: 0.02, gain: 0.03 },
                virusFeed: { wave: 'sine', f0: 460, f1: 620, dur: 0.04, gain: 0.05 },
                virusPop: { wave: 'sine', f0: 260, f1: 150, dur: 0.08, gain: 0.06 },
                split: { wave: 'sine', f0: 340, f1: 460, dur: 0.045, gain: 0.05 },
                merge: { wave: 'sine', f0: 380, f1: 490, dur: 0.06, gain: 0.05 },
                kill: { wave: 'sine', f0: 520, f1: 740, dur: 0.09, gain: 0.06 },
                gameOver: { wave: 'sine', f0: 330, f1: 220, dur: 0.14, gain: 0.055 },
                questComplete: { wave: 'sine', f0: 587, f1: 784, dur: 0.18, gain: 0.05 },
                milestone: { wave: 'sine', f0: 440, f1: 660, dur: 0.14, gain: 0.06 },
                ping: { wave: 'sine', f0: 620, f1: 540, dur: 0.07, gain: 0.055 },
                x16: { wave: 'sine', f0: 480, f1: 680, dur: 0.12, gain: 0.065 },
                non16: { wave: 'sine', f0: 500, f1: 350, dur: 0.1, gain: 0.055 },
                mergeReady: { wave: 'sine', f0: 540, f1: 760, dur: 0.11, gain: 0.06 },
                swap: { wave: 'sine', f0: 400, f1: 520, dur: 0.045, gain: 0.045 },
                test: { wave: 'sine', f0: 440, f1: 587, dur: 0.11, gain: 0.065 }
            },
            retro: {
                menu: { wave: 'square', f0: 780, f1: 520, dur: 0.025, gain: 0.04 },
                virusFeed: { wave: 'square', f0: 440, f1: 880, dur: 0.05, gain: 0.06 },
                virusPop: { wave: 'sawtooth', f0: 340, f1: 95, dur: 0.12, gain: 0.07 },
                split: { wave: 'square', f0: 300, f1: 600, dur: 0.06, gain: 0.055 },
                merge: { wave: 'square', f0: 420, f1: 630, dur: 0.075, gain: 0.055 },
                kill: { wave: 'square', f0: 523, f1: 1046, dur: 0.11, gain: 0.07 },
                gameOver: { wave: 'square', f0: 392, f1: 196, dur: 0.18, gain: 0.05 },
                questComplete: { wave: 'square', f0: 659, f1: 1046, dur: 0.21, gain: 0.05 },
                milestone: { wave: 'square', f0: 440, f1: 880, dur: 0.16, gain: 0.07 },
                ping: { wave: 'square', f0: 880, f1: 660, dur: 0.08, gain: 0.06 },
                x16: { wave: 'square', f0: 587, f1: 880, dur: 0.14, gain: 0.07 },
                non16: { wave: 'square', f0: 587, f1: 330, dur: 0.11, gain: 0.065 },
                mergeReady: { wave: 'square', f0: 660, f1: 990, dur: 0.13, gain: 0.07 },
                swap: { wave: 'square', f0: 440, f1: 660, dur: 0.05, gain: 0.05 },
                test: { wave: 'square', f0: 523, f1: 784, dur: 0.13, gain: 0.07 }
            },
            dyinglight: {
                menu: { wave: 'triangle', f0: 320, f1: 210, dur: 0.04, gain: 0.05, filterHz: 900 },
                virusFeed: { wave: 'triangle', f0: 290, f1: 420, dur: 0.065, gain: 0.08, filterHz: 1100 },
                virusPop: { wave: 'sawtooth', f0: 145, f1: 52, dur: 0.18, gain: 0.11, filterHz: 650 },
                split: { wave: 'triangle', f0: 210, f1: 315, dur: 0.075, gain: 0.08, filterHz: 950 },
                merge: { wave: 'sine', f0: 220, f1: 293, dur: 0.11, gain: 0.08 },
                kill: { wave: 'sawtooth', f0: 246, f1: 369, dur: 0.14, gain: 0.09, filterHz: 1050 },
                gameOver: { wave: 'triangle', f0: 220, f1: 110, dur: 0.25, gain: 0.08, filterHz: 750 },
                questComplete: { wave: 'triangle', f0: 392, f1: 587, dur: 0.25, gain: 0.08, filterHz: 1200 },
                milestone: { wave: 'triangle', f0: 293, f1: 440, dur: 0.2, gain: 0.095, filterHz: 1200 },
                ping: { wave: 'triangle', f0: 523, f1: 392, dur: 0.1, gain: 0.08, filterHz: 1300 },
                x16: { wave: 'sawtooth', f0: 196, f1: 293, dur: 0.18, gain: 0.1, filterHz: 900 },
                non16: { wave: 'sine', f0: 330, f1: 220, dur: 0.14, gain: 0.085 },
                mergeReady: { wave: 'triangle', f0: 392, f1: 523, dur: 0.15, gain: 0.095, filterHz: 1200 },
                swap: { wave: 'triangle', f0: 260, f1: 360, dur: 0.06, gain: 0.07, filterHz: 1000 },
                test: { wave: 'triangle', f0: 261, f1: 392, dur: 0.16, gain: 0.1, filterHz: 1100 }
            }
        },
        _lmPlayPackOverrideForElement(audio, worldX, worldY, opts) {
            var pack = this._lmAudioPack ? this._lmAudioPack() : 'classic';
            if (pack === 'classic') return false;
            var cue = '';
            var defVirUrl = typeof LM_SETTINGS_DEFAULTS !== 'undefined' ? LM_SETTINGS_DEFAULTS.virusSoundurl : '';
            var curVirUrl = typeof defaultmapsettings !== 'undefined' ? defaultmapsettings.virusSoundurl : '';
            if (audio === this.virusSoundurl && (!defVirUrl || curVirUrl === defVirUrl)) {
                cue = 'virusPop';
            } else if (this._lmOptSoundCache) {
                if (audio === this._lmOptSoundCache['x16']) cue = 'x16';
                else if (audio === this._lmOptSoundCache['non16']) cue = 'non16';
                else if (audio === this._lmOptSoundCache['mergeReady']) cue = 'mergeReady';
            }
            if (!cue) return false;
            return this._lmPlayAudioCue ? this._lmPlayAudioCue(cue, worldX, worldY, opts) : false;
        },
        _lmIsStaleAudioEvent(opts) {
            if (!opts) return false;
            var st = this._lmAudioState ? this._lmAudioState() : null;
            if (typeof opts.epoch === 'number' && isFinite(opts.epoch) && st && opts.epoch !== st.epoch) return true;
            if (typeof opts.obsAt === 'number' && isFinite(opts.obsAt)) {
                var maxAge = typeof opts.maxAgeMs === 'number' && isFinite(opts.maxAgeMs) ? opts.maxAgeMs : 1500;
                if (maxAge >= 0 && Date.now() - opts.obsAt > maxAge) return true;
            }
            return false;
        },
        /* #311: once-per-life death owners call this only after committing the dead state.
         * Keep all-dead scope, the existing mixer and optional cue budget; never delay gameplay. */
        _lmPlayGameOverCue(unit: number): boolean {
            if (!defaultmapsettings.gameOverSound || window._lmReplayQuiet || window._lmEvReplayOn ||
                (window.LMPractice && window.LMPractice.on) || this._lmQuickReq) return false;
            var lm = window.legendmod;
            if (!lm || lm.serverType !== "agario" || lm.isLegendWorld ||
                typeof lmDeathScope !== "function" || lmDeathScope(unit) !== "all") return false;
            try {
                return !!this._lmPlayAudioCue && this._lmPlayAudioCue("gameOver", undefined, undefined, { channel: "gameplay", family: "gameOver", priority: 85 });
            } catch (e) { return false; }
        },
        /* #311: only the confirmed account-counter delta owner calls this optional cue. */
        _lmPlayQuestCompletionCue(conn: LmConnection): boolean {
            if (!defaultmapsettings.questCompletionSound || !window.loggedIn || window._lmReplayQuiet || window._lmEvReplayOn ||
                (window.LMPractice && window.LMPractice.on) || !conn || conn !== window.legendmod ||
                conn.serverType !== "agario" || conn.isLegendWorld) return false;
            try {
                return !!this._lmPlayAudioCue && this._lmPlayAudioCue("questComplete", undefined, undefined, { channel: "notifications", family: "questComplete", priority: 65 });
            } catch (e) { return false; }
        },
        _lmPlayAudioCue(cue, worldX, worldY, opts) {
            if (typeof window === 'undefined' || window._lmReplayQuiet) return false;
            if (opts && this._lmIsStaleAudioEvent && this._lmIsStaleAudioEvent(opts)) return false;
            var st = this._lmAudioState();
            var profile = this._lmAudioProfile ? this._lmAudioProfile() : 'classic';
            var pack = this._lmAudioPack ? this._lmAudioPack() : 'classic';
            var mono = this._lmAudioMono ? this._lmAudioMono() : false;
            var ch: LmSoundChannel = (opts && opts.channel) || (cue === 'menu' ? 'notifications' : cue === 'ping' ? 'commands' : 'gameplay');
            var _lmMix = window.LMNotifications;
            var vol = 1;
            try {
                vol = _lmMix && _lmMix.soundVolume ? _lmMix.soundVolume(ch) : (typeof lmSoundVolume === 'function' ? lmSoundVolume(this._lmSoundVolKeys[ch] || 'volGameplay') : 1);
            } catch (eV) { }
            if (!(vol > 0)) return false;
            var cd = opts && typeof opts.cooldownMs === 'number' ? opts.cooldownMs : 0;
            if (cd > 0 && !(opts && opts.skipDedup)) {
                var cdKey = (opts && opts.dedupKey) || cue;
                if (this._lmCheckCueDedup && !this._lmCheckCueDedup(cdKey, cd)) return false;
            }
            var spatial = opts && opts.teamAlert && this._lmTeamAlertSpatial ? this._lmTeamAlertSpatial(worldX, worldY)
                : this._lmComputeSpatial ? this._lmComputeSpatial(worldX, worldY, profile) : { pan: 0, dx: 0, dy: 0, distGain: 1, positional: false, refRange: 1200 };
            var distGain = spatial.positional ? (mono ? Math.min(1, 0.25 + 0.75 * spatial.distGain) : spatial.distGain) : 1;
            if (spatial.positional && distGain <= 0.005) return false;
            var ctx = this._lmEnsureAudioCtx ? this._lmEnsureAudioCtx(false) : null;
            if (!ctx || ctx.state !== 'running') return false;
            var packMap = this._lmPackSpecs[pack] || this._lmPackSpecs['classic'];
            var spec = packMap[cue] || this._lmPackSpecs['classic'][cue] || this._lmPackSpecs['classic']['test'];
            var fam = (opts && opts.family) || cue;
            var prio = opts && typeof opts.priority === 'number' ? opts.priority : (cue === 'x16' || cue === 'non16' || cue === 'mergeReady' ? 95 : cue === 'kill' || cue === 'virusPop' ? 80 : 50);
            var acq = (opts && opts.bypassScheduler) ? null : this._lmVoiceAcquire(st, fam, prio, Math.ceil(spec.dur * 1000) + 40, function () { });
            /* dropped by the voice limits (a burst, a full family): handled, not unavailable. true, so
             * playSound's pack override does not play the original sound instead, outside the limits
             * (#144 A12: suppressed is no fallback) */
            if (!(opts && opts.bypassScheduler) && !acq) return true;
            var rel = acq ? acq.release : null;
            var epochAt = st.epoch;
            /* #270 AUD-04: the nodes made so far, and the one cleanup that retires them: also when the graph fails
             * half built (before or after its start) */
            var osc: OscillatorNode | null = null;
            var gainNode: GainNode | null = null;
            var filter: BiquadFilterNode | null = null;
            var panner: StereoPannerNode | PannerNode | null = null;
            var cleaned = false;
            var stopHandle: LmAudioStopHandle | null = null;
            var cleanup = function () {
                if (cleaned) return;
                cleaned = true;
                if (rel) rel();
                if (stopHandle && st.unmanagedStops) {
                    var uIdx = st.unmanagedStops.indexOf(stopHandle);
                    if (uIdx !== -1) st.unmanagedStops.splice(uIdx, 1);
                }
                if (osc) try { osc.disconnect(); } catch (e1) { }
                if (filter) try { filter.disconnect(); } catch (e2) { }
                if (gainNode) try { gainNode.disconnect(); } catch (e3) { }
                if (panner) try { panner.disconnect(); } catch (e4) { }
            };
            try {
                var now = ctx.currentTime;
                osc = ctx.createOscillator();
                gainNode = ctx.createGain();
                osc.type = spec.wave as OscillatorType;
                osc.frequency.setValueAtTime(spec.f0, now);
                osc.frequency.exponentialRampToValueAtTime(Math.max(20, spec.f1), now + Math.max(0.015, spec.dur * 0.85));
                var amp = Math.min(0.24, spec.gain * vol * distGain * (opts && typeof opts.gain === 'number' ? opts.gain : 1));
                gainNode.gain.setValueAtTime(Math.max(0.0001, amp), now);
                gainNode.gain.exponentialRampToValueAtTime(0.0001, now + spec.dur);
                var tail: AudioNode = osc;
                if (spec.filterHz && typeof ctx.createBiquadFilter === 'function') {
                    filter = ctx.createBiquadFilter();
                    filter.type = 'lowpass';
                    filter.frequency.setValueAtTime(spec.filterHz, now);
                    tail.connect(filter);
                    tail = filter;
                }
                tail.connect(gainNode);
                if (!mono && spatial.positional && profile === 'immersive' && typeof ctx.createPanner === 'function') {
                    try {
                        var hrtf = ctx.createPanner();
                        hrtf.panningModel = 'HRTF';
                        hrtf.distanceModel = 'inverse';
                        hrtf.refDistance = 1;
                        hrtf.rolloffFactor = 0;
                        this._lmApplyPannerCoords(hrtf, spatial);
                        panner = hrtf;
                    } catch (eHp) { panner = null; }
                }
                if (!panner && !mono && spatial.positional && typeof ctx.createStereoPanner === 'function' && (profile !== 'classic' || Math.abs(spatial.pan) > 0.01)) {
                    var sp = ctx.createStereoPanner();
                    sp.pan.setValueAtTime(spatial.pan, now);
                    panner = sp;
                }
                if (panner) {
                    gainNode.connect(panner);
                    panner.connect(ctx.destination);
                } else {
                    if (mono) {
                        try { gainNode.channelCount = 1; gainNode.channelCountMode = 'explicit'; } catch (eMn) { }
                    }
                    gainNode.connect(ctx.destination);
                }
                var startedOsc = osc;
                var handle: LmAudioStopHandle = function () {
                    try { startedOsc.stop(); } catch (eS) { }
                    cleanup();
                };
                stopHandle = handle;
                /* #270 AUD-01: a mixer change while the cue sounds scales what is left of its envelope by the new volume
                 * (its pan, distance and gain stay) */
                var envGain = gainNode.gain, envBase = spec.gain * distGain * (opts && typeof opts.gain === 'number' ? opts.gain : 1), envEnd = now + spec.dur;
                var actx: AudioContext = ctx;
                var relevel = function (v: number) {
                    var t = actx.currentTime;
                    if (!(t < envEnd) || v === vol) return;
                    var was = Math.min(0.24, envBase * vol), to = Math.min(0.24, envBase * v);
                    vol = v;
                    if (!(was > 0)) return;
                    try {
                        var cur = envGain.value * (to / was);
                        envGain.cancelScheduledValues(t);
                        envGain.setValueAtTime(Math.max(0.0001, cur), t);
                        envGain.exponentialRampToValueAtTime(0.0001, envEnd);
                    } catch (eRl) { }
                };
                if (acq) {
                    for (var vi = 0; vi < st.voices.length; vi++) {
                        if (st.voices[vi].id === acq.id) {
                            st.voices[vi].stop = handle;
                            st.voices[vi].ch = ch;
                            st.voices[vi].relevel = relevel;
                            break;
                        }
                    }
                } else {
                    handle.ch = ch;
                    handle.relevel = relevel;
                    if (!st.unmanagedStops) st.unmanagedStops = [];
                    st.unmanagedStops.push(handle);
                }
                osc.onended = cleanup;
                osc.start(now);
                osc.stop(now + spec.dur + 0.005);
                if (epochAt !== st.epoch) cleanup();
                return true;
            } catch (e) {
                if (osc) { try { osc.onended = null; osc.stop(); } catch (eSt) { } }
                cleanup();
                return false;
            }
        },
        _lmBindSwapAudio() {
            var win = typeof window !== 'undefined' ? (window as unknown as { _lmSwapAudioBound?: boolean; LMEvents?: { on(ev: string, fn: (d: { unit?: number; previous?: number }) => void): void } }) : null;
            if (!win || win._lmSwapAudioBound || !win.LMEvents || typeof win.LMEvents.on !== 'function') return;
            win._lmSwapAudioBound = true;
            var self = this;
            /* #270 AUD-01: a mixer volume saved (Settings > Sounds, an import, a profile, a Restore) reaches the
             * sounds already playing (a slider is announced when it rests, as for Music FX and Dying Light) */
            var E = window.LMEvents;
            if (E && typeof E.on === 'function') E.on('settingsChange', function (d) {
                if (d && typeof d.key === 'string' && /^vol(Master|Chat|Commands|Gameplay|Notifications)$/.test(d.key) && self._lmAudioMixChanged) self._lmAudioMixChanged(d.key);
            });
            win.LMEvents.on('multiboxSwap', function (d) {
                if (!defaultmapsettings.playerSwapSound || window._lmReplayQuiet || !d || d.unit === d.previous) return;
                if (self._lmEnsureAudioCtx) self._lmEnsureAudioCtx(false);
                var pos = typeof window.lmMyPosition === 'function' ? window.lmMyPosition() : null;
                var wx = pos && isFinite(pos.x) ? pos.x : undefined;
                var wy = pos && isFinite(pos.y) ? pos.y : undefined;
                if (self._lmPlayAudioCue) void self._lmPlayAudioCue('swap', wx, wy, { channel: 'notifications', family: 'swap', priority: 60, cooldownMs: 120, dedupKey: 'swap' });
            });
        },
        /* #270 AUD-01: a mixer volume changed while sounds play. Every channel at 0 (Master 0): every ordinary
         * sound stops now, the session's one stop (synthesized cues, pooled and classic elements). Else each sound
         * playing (a classic element, a pooled or spatial element, a synthesized cue) takes its channel's new volume,
         * or stops when its channel is at 0; its pan, distance gain and own gain stay */
        _lmAudioMixChanged(_key) {
            var st = this._lmAudioState(), self = this, mix = window.LMNotifications;
            var volOf = function (ch: LmSoundChannel): number {
                var v = 1;
                try { v = mix && mix.soundVolume ? mix.soundVolume(ch) : lmSoundVolume(self._lmSoundVolKeys[ch] || ''); } catch (e) { }
                return typeof v === 'number' && isFinite(v) ? v : 1;
            };
            if (!(volOf('chat') > 0) && !(volOf('commands') > 0) && !(volOf('gameplay') > 0) && !(volOf('notifications') > 0)) {
                if (this._lmResetAudioSession) this._lmResetAudioSession();
                return;
            }
            var list = st.classicMedia;
            for (var i = list ? list.length - 1 : -1; i >= 0; i--) {
                var el = list[i] as HTMLAudioElement & { _lmClassicDone?: (() => void) | null; _lmActivePlay?: { tok: number; cleanup: (s: boolean) => void } | null; _lmVolK?: number };
                var v = volOf(this._lmSoundChannel(el));
                if (v > 0) {
                    var nv = Math.max(0, Math.min(1, v * (typeof el._lmVolK === 'number' ? el._lmVolK : 1)));
                    try { if (el.volume !== nv) el.volume = nv; } catch (eV) { }
                    continue;
                }
                try { el.pause(); } catch (eP) { }
                if (el._lmActivePlay) { try { el._lmActivePlay.cleanup(true); } catch (eA) { } }
                if (el._lmClassicDone) { try { el._lmClassicDone(); } catch (eD) { } }
            }
            /* the voices (pooled and spatial elements, synthesized cues) and the cues outside the voice limits: a channel
             * at 0 stops its sounds now; another volume re-levels them (relevel keeps their pan and distance) */
            for (var vi = st.voices.length - 1; vi >= 0; vi--) {
                var vo = st.voices[vi];
                if (!vo || !vo.ch) continue;
                var vv = volOf(vo.ch);
                if (vv > 0) { if (vo.relevel) { try { vo.relevel(vv); } catch (eRv) { } } continue; }
                st.voices.splice(vi, 1);
                try { vo.stop(); } catch (eSv) { }
            }
            var us = st.unmanagedStops;
            for (var ui = us ? us.length - 1 : -1; ui >= 0; ui--) {
                var h = us ? us[ui] : undefined;
                if (!h || !h.ch) continue;
                var hv = volOf(h.ch);
                if (hv > 0) { if (h.relevel) { try { h.relevel(hv); } catch (eRh) { } } continue; }
                try { h(); } catch (eSh) { }
            }
        },
        _lmResetAudioSession() {
            var st = this._lmAudioState();
            st.epoch++;
            for (var i = st.voices.length - 1; i >= 0; i--) {
                try { st.voices[i].stop(); } catch (e) { }
            }
            st.voices.length = 0;
            if (st.classicMedia) {
                for (var cm = st.classicMedia.length - 1; cm >= 0; cm--) {
                    var mel = st.classicMedia[cm] as HTMLAudioElement & { _lmClassicDone?: (() => void) | null; _lmActivePlay?: { tok: number; cleanup: (s: boolean) => void } | null };
                    if (mel._lmActivePlay) mel._lmActivePlay.cleanup(true);
                    try { mel.pause(); mel.currentTime = 0; } catch (eM) { }
                    if (mel._lmClassicDone) try { mel._lmClassicDone(); } catch (eD) { }
                }
                st.classicMedia.length = 0;
            }
            if (st.unmanagedStops) {
                for (var us = st.unmanagedStops.length - 1; us >= 0; us--) {
                    try { st.unmanagedStops[us](); } catch (eUs) { }
                }
                st.unmanagedStops.length = 0;
            }
            st.cueAt = Object.create(null) as Record<string, number>;
            if (st.cueMap) st.cueMap.clear();
            if (st.cueOrder) st.cueOrder.length = 0;
            st.burstAt = 0;
            st.burstCount = 0;
        },
        _lmAudioStats() {
            var st = this._lmAudioState();
            var now = Date.now();
            if (this._lmVoicePrune) this._lmVoicePrune(st, now);
            return {
                active: st.voices.length,
                epoch: st.epoch,
                maxVoices: 8,
                dropped: st.dropped,
                stolen: st.stolen,
                profile: this._lmAudioProfile ? this._lmAudioProfile() : 'classic',
                pack: this._lmAudioPack ? this._lmAudioPack() : 'classic',
                hrtf: !!(st.ctx && typeof st.ctx.createPanner === 'function')
            };
        },
        playMenuSound() {
            if (!defaultmapsettings.menuSounds || window._lmReplayQuiet || typeof window === 'undefined') return;
            if (this._lmEnsureAudioCtx) this._lmEnsureAudioCtx(true);
            var isLegacy = (this._lmAudioProfile ? this._lmAudioProfile() : 'classic') === 'classic' && (this._lmAudioPack ? this._lmAudioPack() : 'classic') === 'classic' && !(this._lmAudioMono && this._lmAudioMono());
            if (this._lmPlayAudioCue) void this._lmPlayAudioCue('menu', undefined, undefined, { channel: 'notifications', family: 'menu', priority: 20, bypassScheduler: isLegacy });
        },
        playVirusFeedSound(worldX) {
            if (!defaultmapsettings.virusFeedSound || window._lmReplayQuiet || typeof window === 'undefined') return;
            var worldY: number | undefined = arguments.length > 1 && typeof arguments[1] === 'number' ? arguments[1] : undefined;
            var cellIdArg: number | undefined = arguments.length > 2 && typeof arguments[2] === 'number' && isFinite(arguments[2]) ? arguments[2] : undefined;
            var prof = this._lmAudioProfile ? this._lmAudioProfile() : 'classic';
            var isLegacy = prof === 'classic' && (this._lmAudioPack ? this._lmAudioPack() : 'classic') === 'classic' && !(this._lmAudioMono && this._lmAudioMono());
            var vfExtra = arguments.length > 3 && typeof arguments[3] === 'object' && arguments[3] !== null ? (arguments[3] as LmAudioPlayOpts) : undefined;
            var vfOpts: LmAudioPlayOpts = { channel: 'gameplay', family: 'virusFeed', priority: 45, bypassScheduler: isLegacy };
            if (vfExtra) {
                if (typeof vfExtra.obsAt === 'number') vfOpts.obsAt = vfExtra.obsAt;
                if (typeof vfExtra.maxAgeMs === 'number') vfOpts.maxAgeMs = vfExtra.maxAgeMs;
                if (typeof vfExtra.epoch === 'number') vfOpts.epoch = vfExtra.epoch;
            }
            if (cellIdArg !== undefined) {
                var rawCid = typeof lmRawCellId === 'function' ? lmRawCellId(cellIdArg) : (cellIdArg % 4294967296);
                vfOpts.dedupKey = 'vfeed:id:' + rawCid;
                vfOpts.cooldownMs = 280;
            } else if (!isLegacy && typeof worldX === 'number' && isFinite(worldX)) {
                vfOpts.dedupKey = 'vfeed:' + Math.round(worldX / 120) + ',' + Math.round((typeof worldY === 'number' && isFinite(worldY) ? worldY : 0) / 120);
                vfOpts.cooldownMs = 280;
            }
            if (this._lmPlayAudioCue) void this._lmPlayAudioCue('virusFeed', worldX, worldY, vfOpts);
        },
    });
    window._lmCore_app_audio = true;
})();
