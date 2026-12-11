// ==UserScript==
// @name         Agar Video Skin Script
// @namespace    Agar Video Skin Script
// @version      1.2
// @description  Use your videos as your skin in agar.io, mod made by Jimboy3100
// @author       Jimboy3100
// @license      PSL
// @match        https://agar.io/*
// @grant        none
// @run-at       document-start
// ==/UserScript==
//Download a small video e.g http://techslides.com/demos/sample-videos/small.mp4
setTimeout(function() {
    function inject(type: string, code: string | boolean): void {
        var el: HTMLScriptElement | HTMLStyleElement | undefined;
        switch (type) {
            case 'javascript':
                el = document.createElement('script');
                el.type = 'text/javascript';
                el.appendChild(document.createTextNode(String(code)));
                break;
            case 'stylesheet':
                el = document.createElement('style');
                el.type = 'text/css';
                el.appendChild(document.createTextNode(String(code)));
                break;
        }
        if (el) (document.head || document.documentElement).appendChild(el);
    }
    inject('stylesheet', '@-webkit-keyframes bounce-in-left{60%,75%,90%,from,to{-webkit-animation-timing-function:cubic-bezier(.215,.61,.355,1);animation-timing-function:cubic-bezier(.215,.61,.355,1)}0%{opacity:0;-webkit-transform:translate3d(-3000px,0,0);transform:translate3d(-3000px,0,0)}60%{opacity:1;-webkit-transform:translate3d(25px,0,0);transform:translate3d(25px,0,0)}75%{-webkit-transform:translate3d(-10px,0,0);transform:translate3d(-10px,0,0)}90%{-webkit-transform:translate3d(5px,0,0);transform:translate3d(5px,0,0)}to{-webkit-transform:none;transform:none}}@-moz-keyframes bounce-in-left{60%,75%,90%,from,to{-moz-animation-timing-function:cubic-bezier(.215,.61,.355,1);animation-timing-function:cubic-bezier(.215,.61,.355,1)}0%{opacity:0;-moz-transform:translate3d(-3000px,0,0);transform:translate3d(-3000px,0,0)}60%{opacity:1;-moz-transform:translate3d(25px,0,0);transform:translate3d(25px,0,0)}75%{-moz-transform:translate3d(-10px,0,0);transform:translate3d(-10px,0,0)}90%{-moz-transform:translate3d(5px,0,0);transform:translate3d(5px,0,0)}to{-moz-transform:none;transform:none}}@keyframes bounce-in-left{60%,75%,90%,from,to{-moz-animation-timing-function:cubic-bezier(.215,.61,.355,1);animation-timing-function:cubic-bezier(.215,.61,.355,1)}0%{opacity:0;-moz-transform:translate3d(-3000px,0,0);transform:translate3d(-3000px,0,0)}60%{opacity:1;-moz-transform:translate3d(25px,0,0);transform:translate3d(25px,0,0)}75%{-moz-transform:translate3d(-10px,0,0);transform:translate3d(-10px,0,0)}90%{-moz-transform:translate3d(5px,0,0);transform:translate3d(5px,0,0)}to{-moz-transform:none;transform:none}}@-webkit-keyframes bounce-in-right{60%,75%,90%,from,to{-webkit-animation-timing-function:cubic-bezier(.215,.61,.355,1);animation-timing-function:cubic-bezier(.215,.61,.355,1)}from{opacity:0;-webkit-transform:translate3d(3000px,0,0);transform:translate3d(3000px,0,0)}60%{opacity:1;-webkit-transform:translate3d(-25px,0,0);transform:translate3d(-25px,0,0)}75%{-webkit-transform:translate3d(10px,0,0);transform:translate3d(10px,0,0)}90%{-webkit-transform:translate3d(-5px,0,0);transform:translate3d(-5px,0,0)}to{-webkit-transform:none;transform:none}}@-moz-keyframes bounce-in-right{60%,75%,90%,from,to{-moz-animation-timing-function:cubic-bezier(.215,.61,.355,1);animation-timing-function:cubic-bezier(.215,.61,.355,1)}from{opacity:0;-moz-transform:translate3d(3000px,0,0);transform:translate3d(3000px,0,0)}60%{opacity:1;-moz-transform:translate3d(-25px,0,0);transform:translate3d(-25px,0,0)}75%{-moz-transform:translate3d(10px,0,0);transform:translate3d(10px,0,0)}90%{-moz-transform:translate3d(-5px,0,0);transform:translate3d(-5px,0,0)}to{-moz-transform:none;transform:none}}@keyframes bounce-in-right{60%,75%,90%,from,to{-webkit-animation-timing-function:cubic-bezier(.215,.61,.355,1);animation-timing-function:cubic-bezier(.215,.61,.355,1)}from{opacity:0;-webkit-transform:translate3d(3000px,0,0);transform:translate3d(3000px,0,0)}60%{opacity:1;-webkit-transform:translate3d(-25px,0,0);transform:translate3d(-25px,0,0)}75%{-webkit-transform:translate3d(10px,0,0);transform:translate3d(10px,0,0)}90%{-webkit-transform:translate3d(-5px,0,0);transform:translate3d(-5px,0,0)}to{-webkit-transform:none;transform:none}}#tcm-videoskin :focus{outline:0}#tcm-videoskin{position:relative;display:block;width:100%;margin:0 0 15px;overflow:hidden;background:#EEE;border:1px solid #DDD;border-radius:4px;-webkit-border-radius:4px;-moz-border-radius:4px}#tcm-videoskin>#tcm-videoskin-options>button,#tcm-videoskin>button{position:relative;display:block;padding:8px;float:left;cursor:pointer;color:#FFF;font-size:13px;text-transform:capitalize;border:none;border-radius:2px;-webkit-border-radius:2px;-moz-border-radius:2px;transition:background .2s ease-in-out;-webkit-transition:background .2s ease-in-out;-moz-transition:background .2s ease-in-out}#tcm-videoskin>button#tcm-video-load{width:96%;margin:2%;background:#43A047;border-bottom:3px solid #388E3C}#tcm-videoskin>button#tcm-video-load:hover{background:#66BB6A}#tcm-videoskin>#tcm-video-input{display:none}#tcm-videoskin>#tcm-videoskin-options{position:relative;display:none;width:100%;overflow:hidden}#tcm-videoskin>#tcm-videoskin-options>button#tcm-video-unload{width:57%;margin:0 1% 2% 2%;background:#E53935;border-bottom:3px solid #D32F2F;animation:1s both bounce-in-left;-webkit-animation:1s both bounce-in-left;-moz-animation:1s both bounce-in-left}#tcm-videoskin>#tcm-videoskin-options>button#tcm-video-mute{width:37%;margin:0 2% 2% 1%;background:#E53935;border-bottom:3px solid #D32F2F;animation:1s both bounce-in-right;-webkit-animation:1s both bounce-in-right;-moz-animation:1s both bounce-in-right}#tcm-videoskin>#tcm-videoskin-options>button#tcm-video-mute:hover,#tcm-videoskin>#tcm-videoskin-options>button#tcm-video-unload:hover{background:#EF5350}#tcm-videoskin>#tcm-videoskin-credits{position:relative;display:block;width:100%;margin:0 0 2%;overflow:hidden;font-size:13px;color:#666;text-align:center;cursor:default}#tcm-videoskin>#tcm-videoskin-credits>a{color:#43A047;cursor:pointer;text-decoration:none}#tcm-videoskin>#tcm-videoskin-credits>a:hover{text-decoration:underline}');

    type ProtoMethodMap = Record<string, (...args: unknown[]) => unknown>;
    interface VideoSkinState {
        l: {
            nickname: string;
            placeholder: string;
            color: string;
            canvas: HTMLCanvasElement | false;
            context: CanvasRenderingContext2D | false;
            video: HTMLVideoElement | false;
            objectUrl: string;
            savedNick: string | null;
            savedDisabled: boolean | null;
            lastFrameTime: number;
            active: boolean;
            muted: boolean;
            prototypes: {
                canvas: ProtoMethodMap;
                mc: ProtoMethodMap;
                old: { canvas?: Partial<ProtoMethodMap>; mc?: Partial<ProtoMethodMap> };
                wrapped: { canvas?: Partial<ProtoMethodMap>; mc?: Partial<ProtoMethodMap> };
            };
        };
        f: {
            restore_overrides: () => void;
            load_video: (this: HTMLInputElement, e: Event) => void;
            unload_video: () => void;
        };
        u: {
            populate_nickname: () => void;
            unpopulate_nickname: () => void;
            toggle_options: (e: boolean) => void;
            html: () => string;
        };
    }

    inject('javascript', '(' + (function e(t: Window, attempt?: number): void {
        var ads = document.getElementById("mainui-ads");
        var coreApi = (t as unknown as { core?: LmAddonCoreApi }).core;
        if (document.getElementById("tcm-videoskin")) return;
        if (t.MC != null && (typeof t.MC === "object" || typeof t.MC === "function") && "undefined" != typeof coreApi && ads) {
            var loadGen = 0;
            var urlApi = t.URL || t.webkitURL!;
            var o: VideoSkinState = {
                l: {
                    nickname: "",
                    placeholder: "https://i.imgur.com/rIko2gr.jpg",
                    color: "0xFFFFFF",
                    canvas: false,
                    context: false,
                    video: false,
                    objectUrl: "",
                    savedNick: null,
                    savedDisabled: null,
                    lastFrameTime: -1,
                    active: false,
                    muted: false,
                    prototypes: {
                        canvas: CanvasRenderingContext2D.prototype as unknown as ProtoMethodMap,
                        mc: Object.getPrototypeOf(t.MC) as ProtoMethodMap,
                        old: {},
                        wrapped: {}
                    }
                },
                f: {
                    restore_overrides: function(): void {
                        var groups: Array<'canvas' | 'mc'> = ['canvas', 'mc'];
                        for (var gi = 0; gi < groups.length; gi++) {
                            var g = groups[gi];
                            var wMap = o.l.prototypes.wrapped[g];
                            var oMap = o.l.prototypes.old[g];
                            var pMap = o.l.prototypes[g];
                            if (wMap && oMap && pMap) {
                                var keys = Object.keys(wMap);
                                for (var ki = 0; ki < keys.length; ki++) {
                                    var k = keys[ki];
                                    if (pMap[k] === wMap[k] && oMap[k]) pMap[k] = oMap[k]!;
                                }
                            }
                        }
                        o.l.prototypes.wrapped = {};
                        o.l.prototypes.old = {};
                    },
                    load_video: function(this: HTMLInputElement, _e: Event): void {
                        var file = this.files && this.files[0];
                        if (!file) return;
                        if (file.type && !/^video\//i.test(file.type)) {
                            this.value = "";
                            return;
                        }
                        var gen = ++loadGen;
                        var candidateUrl = urlApi.createObjectURL(file);
                        var candidateVid = document.createElement("video");
                        candidateVid.muted = o.l.muted;
                        candidateVid.loop = true;
                        candidateVid.playsInline = true;
                        candidateVid.preload = "auto";

                        var inputEl = this;
                        function abortCandidate(): void {
                            candidateVid.onloadeddata = null;
                            candidateVid.onerror = null;
                            try { candidateVid.pause(); candidateVid.src = ""; } catch (_err) { }
                            try { urlApi.revokeObjectURL(candidateUrl); } catch (_err) { }
                        }

                        candidateVid.onerror = function(): void {
                            abortCandidate();
                            if (gen === loadGen) inputEl.value = "";
                        };
                        candidateVid.onloadeddata = function(): void {
                            candidateVid.onloadeddata = null;
                            candidateVid.onerror = null;
                            if (gen !== loadGen || !(candidateVid.videoWidth > 0 && candidateVid.videoHeight > 0)) {
                                abortCandidate();
                                return;
                            }
                            var stagingCv = o.l.canvas || document.createElement("canvas");
                            stagingCv.width = stagingCv.height = 512;
                            var stagingCtx = o.l.context || stagingCv.getContext("2d");
                            if (!stagingCtx) {
                                abortCandidate();
                                return;
                            }
                            if (!o.l.active) {
                                try {
                                    (t as unknown as { core: LmAddonCoreApi }).core.registerSkin(
                                        (document.getElementById("nick") as HTMLInputElement | null)?.value || "",
                                        "%tcmvideo",
                                        o.l.placeholder,
                                        3,
                                        o.l.color
                                    );
                                } catch (_regErr) {
                                    abortCandidate();
                                    return;
                                }
                                var installHook = function(typeKey: 'canvas' | 'mc', name: string, onBefore: (self: unknown, args: Record<number, unknown>) => void): void {
                                    var wMap = o.l.prototypes.wrapped[typeKey] || (o.l.prototypes.wrapped[typeKey] = {});
                                    var oMap = o.l.prototypes.old[typeKey] || (o.l.prototypes.old[typeKey] = {});
                                    var pMap = o.l.prototypes[typeKey];
                                    if (!pMap || typeof pMap[name] !== 'function') return;
                                    if (!wMap[name]) {
                                        oMap[name] = pMap[name];
                                        var origFn = oMap[name]!;
                                        var wrappedFn = function(this: unknown): unknown {
                                            onBefore(this, arguments as unknown as Record<number, unknown>);
                                            return origFn.apply(this, arguments as unknown as unknown[]);
                                        };
                                        wMap[name] = wrappedFn;
                                        pMap[name] = wrappedFn;
                                    }
                                };
                                /* only a draw on the game canvas (#canvas) gets the video: the same
                                 * placeholder drawn on another canvas of the page is left alone (#133 L8) */
                                var gameCanvas: HTMLElement | null = null;
                                var onGameCanvas = function(self: unknown): boolean {
                                    var c = self && (self as { canvas?: unknown }).canvas;
                                    if (!c) return false;
                                    if (!gameCanvas || !gameCanvas.isConnected) gameCanvas = document.getElementById("canvas");
                                    return !!gameCanvas && c === gameCanvas;
                                };
                                installHook("canvas", "drawImage", function(_self, args) {
                                    var first = args[0] as { src?: unknown } | null | undefined;
                                    var curVid = o.l.video, curCv = o.l.canvas, curCtx = o.l.context;
                                    if (first && typeof first === "object" && onGameCanvas(_self) && "src" in first && first.src == o.l.placeholder && curVid && curCv && curCtx && curVid.videoWidth > 0 && curVid.videoHeight > 0) {
                                        if (o.l.lastFrameTime !== curVid.currentTime) {
                                            o.l.lastFrameTime = curVid.currentTime;
                                            var vw = curVid.videoWidth, vh = curVid.videoHeight;
                                            var scale = Math.max(curCv.width / vw, curCv.height / vh);
                                            var dw = vw * scale, dh = vh * scale;
                                            var dx = (curCv.width - dw) / 2, dy = (curCv.height - dh) / 2;
                                            curCtx.clearRect(0, 0, curCv.width, curCv.height);
                                            curCtx.drawImage(curVid, 0, 0, vw, vh, dx, dy, dw, dh);
                                        }
                                        args[0] = curCv;
                                    }
                                });
                                installHook("mc", "onPlayerSpawn", function() {
                                    if (o.l.video) {
                                        var pr = o.l.video.play();
                                        if (pr && typeof pr.catch === "function") pr.catch(function() { });
                                    }
                                });
                                installHook("mc", "onPlayerDeath", function() {
                                    if (o.l.video) o.l.video.pause();
                                });
                            }
                            if (o.l.video && o.l.video !== candidateVid) {
                                try { o.l.video.pause(); o.l.video.src = ""; } catch (_err) { }
                            }
                            if (o.l.objectUrl && o.l.objectUrl !== candidateUrl) {
                                try { urlApi.revokeObjectURL(o.l.objectUrl); } catch (_err) { }
                            }
                            o.l.canvas = stagingCv;
                            o.l.context = stagingCtx;
                            o.l.video = candidateVid;
                            o.l.objectUrl = candidateUrl;
                            o.l.lastFrameTime = -1;
                            o.l.active = true;
                            o.u.populate_nickname();
                            o.u.toggle_options(true);
                            var p = candidateVid.play();
                            if (p && typeof p.catch === "function") p.catch(function() { });
                        };
                        candidateVid.src = candidateUrl;
                    },
                    unload_video: function(): void {
                        loadGen++;
                        if (o.l.video) {
                            try { o.l.video.pause(); o.l.video.src = ""; o.l.video.load(); } catch (_err) { }
                        }
                        if (o.l.objectUrl) {
                            try { urlApi.revokeObjectURL(o.l.objectUrl); } catch (_err) { }
                        }
                        o.l.video = false;
                        o.l.canvas = false;
                        o.l.context = false;
                        o.l.objectUrl = "";
                        o.l.lastFrameTime = -1;
                        o.l.active = false;
                        o.f.restore_overrides();
                        o.u.toggle_options(false);
                        o.u.unpopulate_nickname();
                        var fin = document.getElementById("tcm-video-input") as HTMLInputElement | null;
                        if (fin) fin.value = "";
                    }
                },
                u: {
                    populate_nickname: function(): void {
                        var el = document.getElementById("nick") as HTMLInputElement | null;
                        if (!el) return;
                        if (o.l.savedNick === null) {
                            o.l.savedNick = el.value;
                            o.l.savedDisabled = el.disabled;
                        }
                        o.l.nickname = el.value;
                        el.disabled = true;
                    },
                    unpopulate_nickname: function(): void {
                        var el = document.getElementById("nick") as HTMLInputElement | null;
                        if (!el) return;
                        if (o.l.savedNick !== null) {
                            el.value = o.l.savedNick;
                            el.disabled = Boolean(o.l.savedDisabled);
                            o.l.savedNick = null;
                            o.l.savedDisabled = null;
                        } else {
                            el.disabled = false;
                        }
                    },
                    toggle_options: function(show): void {
                        var opts = document.getElementById("tcm-videoskin-options");
                        var cred = document.getElementById("tcm-videoskin-credits");
                        if (opts) opts.style.display = show ? "block" : "none";
                        if (cred) cred.style.display = show ? "none" : "block";
                    },
                    html: function(): string {
                        var s = '<div id="tcm-videoskin">';
                        s += '<button id="tcm-video-load" type="button">select video skin</button>';
                        s += '<input type="file" accept="video/*" id="tcm-video-input" />';
                        s += '<div id="tcm-videoskin-options">';
                        s += '<button id="tcm-video-unload" type="button">unselect video skin</button>';
                        s += '<button id="tcm-video-mute" type="button">mute audio</button>';
                        s += "</div>";
                        s += '<span id="tcm-videoskin-credits">Script made by <a href="https://www.legendmod.ml/" target="_blank" rel="noopener noreferrer">Jimboy3100</a>.</span>';
                        s += "</div>";
                        return s;
                    }
                }
            };
            ads.insertAdjacentHTML("beforebegin", o.u.html());
            document.getElementById("tcm-video-load")!.addEventListener("click", function() {
                (document.getElementById("tcm-video-input") as HTMLElement).click();
            }, false);
            document.getElementById("tcm-video-input")!.addEventListener("change", o.f.load_video, false);
            document.getElementById("tcm-video-unload")!.addEventListener("click", o.f.unload_video, false);
            document.getElementById("tcm-video-mute")!.addEventListener("click", function(this: HTMLElement) {
                o.l.muted = !o.l.muted;
                if (o.l.video) o.l.video.muted = o.l.muted;
                this.textContent = o.l.muted ? "unmute audio" : "mute audio";
            }, false);
            t.addEventListener("pagehide", function(ev: PageTransitionEvent) {
                if (!ev.persisted && o.l.active) o.f.unload_video();
            });
        } else if ((attempt || 0) < 150) {
            t.setTimeout(function() {
                e(t, (attempt || 0) + 1);
            }, 100);
        }
    }).toString() + ')(window, 0);');
}, 3600);
