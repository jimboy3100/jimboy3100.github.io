// @ts-check
/* app-audio.js — Sound loading, playback and channels (preloadChatSounds .. _lmSoundChannel).
 * Moved unchanged out of LMexpress/engine/core/app/app-chat-upload.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-chat-upload.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var _lmMenuAudioCtx: AudioContext | null = null;

    window._lmMergeDescriptors(application, {
        /* ─── §4.19 Sound System ─── */
        preloadChatSounds() {
            try { this.setMessageSound(); } catch (e) { console.warn('[LM AUDIO] Chat sound preparation failed:', e); }
            try { this.setCommandSound(); } catch (e) { console.warn('[LM AUDIO] Command sound preparation failed:', e); }
            try { this.setvirusSound(); } catch (e) { console.warn('[LM AUDIO] Virus sound preparation failed:', e); }
            try { this._lmLoadOptSounds(); } catch (e) { console.warn('[LM AUDIO] Optional sound preparation failed:', e); }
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
            this.messageSound = this.setSound(defaultmapsettings.messageSound);
        },
        setCommandSound() {
            this.commandSound = this.setSound(defaultmapsettings.commandSound);
        },
        setvirusSound() {
            this.virusSoundurl = this.setSound(defaultmapsettings.virusSoundurl);
        },
        setSound(audioUrl) {
            if (!audioUrl || typeof audioUrl !== 'string') {
                return null;
            }
            var audioObj = new Audio();
            audioObj.crossOrigin = 'anonymous';

            if (audioUrl.startsWith('data:') || audioUrl.startsWith('blob:')) {
                audioObj.src = audioUrl;
                return audioObj;
            }

            if (window.LMSkinStorage) {
                window.LMSkinStorage.getAudio(audioUrl, /** @param {string | null | undefined} cachedData the stored data: URL (none: not stored) */ function (cachedData: string | null | undefined) {
                    /* an error page cached by an earlier version (data:text/html) is not a sound */
                    if (cachedData && !/^data:text\//i.test(String(cachedData))) {
                        audioObj.src = cachedData;
                    } else {
                        try {
                            fetch(audioUrl)
                                .then(function (res) {
                                    /* 404/5xx pages (and every half-typed URL in the settings box)
                                     * must not be cached as the sound forever */
                                    if (!res.ok) throw new Error('HTTP ' + res.status);
                                    return res.blob();
                                })
                                .then(function (blob) {
                                    if (blob.type && /^text\//i.test(blob.type)) {
                                        audioObj.src = audioUrl;
                                        return;
                                    }
                                    var reader = new FileReader();
                                    reader.onloadend = function () {
                                        if (reader.result) {
                                            audioObj.src = /** @type {string} */ ((reader.result) as string); /* readAsDataURL: a data: URL */
                                            if (window.LMSkinStorage) {
                                                window.LMSkinStorage.putAudio(audioUrl, reader.result);
                                            }
                                        }
                                    };
                                    reader.readAsDataURL(blob);
                                })
                                .catch(function () {
                                    audioObj.src = audioUrl;
                                });
                        } catch (e) {
                            audioObj.src = audioUrl;
                        }
                    }
                });
            } else {
                audioObj.src = audioUrl;
            }
            return audioObj;
        },
        /*            playSound(audio) {
                        //audio && audio.play && (audio.pause(), audio.currentTime = 0, audio.play());
                        //audio && audio.play && audio.play!==null && (audio.pause(), audio.currentTime = 0, audio.play());
                        audio.pause();
                        audio.currentTime = 0;
                        var nopromise = {
                            catch: new Function()
                        };
                        (audio.play() || nopromise).catch(function() {});
                    },
        */
        playSound(audio) {
            /* none from the packets Replay Studio handles again to rebuild (see lmReplayChatCut) */
            if (audio && audio.play && !window._lmReplayQuiet) {
                audio.pause();
                audio.currentTime = 0;
                /* sound mixer (ogario/modules/notifications.js): channel x master volume, all 1 by
                 * default; a chat sound that plays may also lower the video skins (option audioDucking,
                 * off by default). Without the module: the channel's volume x master (lmSoundVolume). */
                var _lmMix = window.LMNotifications, _lmCh = this._lmSoundChannel(audio);
                try {
                    var _lmVol = _lmMix && _lmMix.soundVolume ? _lmMix.soundVolume(_lmCh) : lmSoundVolume(this._lmSoundVolKeys[_lmCh] || '');
                    if (audio.volume !== _lmVol) audio.volume = _lmVol;
                } catch (eVol) { }
                //audio.play();
                var nopromise = {
                    catch: new Function()
                };
                var _lmPr = audio.play();
                (_lmPr || nopromise).catch(function () { });
                /* ducking of the video skins: only once the sound really plays and can be heard */
                if (_lmMix && _lmMix.duckPlayback) {
                    try { _lmMix.duckPlayback(audio, _lmCh, _lmPr); } catch (eDk) { }
                }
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
        playMenuSound() {
            if (!defaultmapsettings.menuSounds || window._lmReplayQuiet || typeof window === 'undefined') return;
            var vol = typeof lmSoundVolume === 'function' ? lmSoundVolume('volNotifications') : 1;
            if (!(vol > 0)) return;
            var Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!Ctx) return;
            try {
                if (!_lmMenuAudioCtx) _lmMenuAudioCtx = new Ctx();
                var ctx = _lmMenuAudioCtx;
                if (ctx.state === 'suspended' && typeof ctx.resume === 'function') void ctx.resume();
                var now = ctx.currentTime, osc = ctx.createOscillator(), gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(640, now);
                osc.frequency.exponentialRampToValueAtTime(420, now + 0.025);
                gain.gain.setValueAtTime(Math.min(0.12, 0.05 * vol), now);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now);
                osc.stop(now + 0.032);
            } catch (e) { }
        },
        playVirusFeedSound() {
            if (!defaultmapsettings.virusFeedSound || window._lmReplayQuiet || typeof window === 'undefined') return;
            var vol = typeof lmSoundVolume === 'function' ? lmSoundVolume('volGameplay') : 1;
            if (!(vol > 0)) return;
            var Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!Ctx) return;
            try {
                if (!_lmMenuAudioCtx) _lmMenuAudioCtx = new Ctx();
                var ctx = _lmMenuAudioCtx;
                if (ctx.state === 'suspended' && typeof ctx.resume === 'function') void ctx.resume();
                var now = ctx.currentTime, osc = ctx.createOscillator(), gain = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(520, now);
                osc.frequency.exponentialRampToValueAtTime(860, now + 0.045);
                gain.gain.setValueAtTime(Math.min(0.18, 0.09 * vol), now);
                gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(now);
                osc.stop(now + 0.06);
            } catch (e) { }
        },
    });
    window._lmCore_app_audio = true;
})();
