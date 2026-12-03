// ==UserScript==
// @name         Agar Video Skin Script
// @namespace    Agar Video Skin Script
// @version      1.1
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
            muted: boolean;
            prototypes: {
                canvas: ProtoMethodMap;
                mc: ProtoMethodMap;
                old: { canvas?: Partial<ProtoMethodMap>; mc?: Partial<ProtoMethodMap> };
            };
        };
        f: {
            prototype_override: (
                e: 'canvas' | 'mc',
                t: string,
                n: 'before' | 'after',
                i: (self: unknown, args: Record<number, unknown>) => void
            ) => void;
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

    inject('javascript', !(function e(t: Window): void {
        var ads = document.getElementById("mainui-ads");
        var coreApi = (t as unknown as { core?: LmAddonCoreApi }).core;
        if ("undefined" != typeof t.MC && "undefined" != typeof coreApi && ads) {
            var nickEl = document.getElementById("nick") as HTMLInputElement;
            var a = nickEl.value;
            console.log("a=" + a);
            var o: VideoSkinState = {
                l: {
                    nickname: a,
                    placeholder: "https://i.imgur.com/rIko2gr.jpg",
                    color: "0xFFFFFF",
                    canvas: !1,
                    context: !1,
                    video: !1,
                    muted: !1,
                    prototypes: {
                        canvas: CanvasRenderingContext2D.prototype as unknown as ProtoMethodMap,
                        mc: Object.getPrototypeOf(t.MC) as ProtoMethodMap,
                        old: {}
                    }
                },
                f: {
                    prototype_override: function(typeKey, name, runat, callback) {
                        var oldGroup = o.l.prototypes.old[typeKey] || (o.l.prototypes.old[typeKey] = {});
                        if (!(name in oldGroup)) oldGroup[name] = o.l.prototypes[typeKey][name];
                        o.l.prototypes[typeKey][name] = function(this: unknown): unknown {
                            var args = arguments as unknown as Record<number, unknown>;
                            if ("before" == runat) callback(this, args);
                            var res = oldGroup[name]!.apply(this, arguments as unknown as unknown[]);
                            if ("after" == runat) callback(this, args);
                            return res;
                        };
                    },
                    load_video: function(this: HTMLInputElement, _e: Event): void {
                        var n = t.URL || t.webkitURL!,
                            i = this.files![0];
                        if (o.l.video) {
                            o.l.video.src = n.createObjectURL(i);
                        } else {
                            var cv = document.createElement("canvas");
                            cv.width = cv.height = 512;
                            o.l.canvas = cv;
                            o.l.context = cv.getContext("2d")!;
                            var vid = document.createElement("video");
                            vid.src = n.createObjectURL(i);
                            vid.muted = o.l.muted;
                            vid.loop = !0;
                            o.l.video = vid;
                            o.u.toggle_options(!0);
                            o.u.populate_nickname();
                            (t as unknown as { core: LmAddonCoreApi }).core.registerSkin(o.l.nickname, "%tcmvideo", o.l.placeholder, 3, o.l.color);
                            o.f.prototype_override("canvas", "drawImage", "before", function(_self, args) {
                                var first = args[0] as { src?: unknown } | null | undefined;
                                var curVid = o.l.video, curCv = o.l.canvas, curCtx = o.l.context;
                                if (first && typeof first === "object" && "src" in first && first.src == o.l.placeholder && curVid && curCv && curCtx) {
                                    curCtx.drawImage(curVid, 0, 0, curVid.videoWidth,
                                        curVid.videoHeight,
                                        -((curCv.width * (curVid.videoWidth / curVid.videoHeight) - curCv.width) / 2), 0,
                                        curCv.width * (curVid.videoWidth / curVid.videoHeight), curCv.height);
                                    args[0] = curCv;
                                }
                            });
                            o.f.prototype_override("mc", "onPlayerSpawn", "before", function() {
                                if (o.l.video) o.l.video.play();
                            });
                            o.f.prototype_override("mc", "onPlayerDeath", "before", function() {
                                if (o.l.video) o.l.video.pause();
                            });
                        }
                    },
                    unload_video: function(): void {
                        if (o.l.video) o.l.video.src = "";
                        o.l.video = !1;
                        o.u.toggle_options(!1);
                        o.u.unpopulate_nickname();
                        o.f.prototype_override("canvas", "drawImage", "before", function() {});
                        o.f.prototype_override("mc", "onPlayerSpawn", "before", function() {});
                        o.f.prototype_override("mc", "onPlayerDeath", "before", function() {});
                    }
                },
                u: {
                    populate_nickname: function(): void {
                        var el = document.getElementById("nick") as HTMLInputElement;
                        el.value = o.l.nickname;
                        el.disabled = !0;
                    },
                    unpopulate_nickname: function(): void {
                        var el = document.getElementById("nick") as HTMLInputElement;
                        el.value = "";
                        el.disabled = !1;
                    },
                    toggle_options: function(show): void {
                        document.getElementById("tcm-videoskin-options")!.style.display = show ? "block" : "none";
                        document.getElementById("tcm-videoskin-credits")!.style.display = show ? "none" : "block";
                    },
                    html: function(): string {
                        var s = '<div id="tcm-videoskin">';
                        s += '<button id="tcm-video-load">select video skin</button>';
                        s += '<input type="file" accept="video/*" id="tcm-video-input" />';
                        s += '<div id="tcm-videoskin-options">';
                        s += '<button id="tcm-video-unload">unselect video skin</button>';
                        s += '<button id="tcm-video-mute">mute audio</button>';
                        s += "</div>";
                        s += '<span id="tcm-videoskin-credits">Script made by <a href="https://www.legendmod.ml/" target="_blank">Jimboy3100</a>.</span>';
                        s += "</div>";
                        return s;
                    }
                }
            };
            ads.insertAdjacentHTML("beforebegin", o.u.html());
            document.getElementById("tcm-video-load")!.addEventListener("click", function() {
                (document.getElementById("tcm-video-input") as HTMLElement).click();
            }, !1);
            document.getElementById("tcm-video-input")!.addEventListener("change", o.f.load_video, !1);
            document.getElementById("tcm-video-unload")!.addEventListener("click", o.f.unload_video, !1);
            document.getElementById("tcm-video-mute")!.addEventListener("click", function(this: HTMLElement) {
                o.l.muted = o.l.muted ? !1 : !0;
                if (o.l.video) o.l.video.muted = o.l.muted;
                this.innerHTML = o.l.muted ? "unmute audio" : "mute audio";
            }, !1);
        } else {
            t.setTimeout(function() {
                e(t);
            }, 100);
        }
    }(window) as unknown as boolean));
}, 3600);
