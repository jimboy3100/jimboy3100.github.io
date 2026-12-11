// @ts-check
/* Copy Tools panel (#tcm / #Cutnames) and canvas text effects (tcm2).
 * Extracted from LMexpress.js (L330-365, L3214-3347).
 *
 * Depends on: utils/inject.js (inject), i18n/i18n-bridge.js (_lmxT, _lmxE)
 */
(function () {
    'use strict';
    if (window._lmCopyToolsLoaded) return;
    window._lmCopyToolsLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.ui = LM.ui || {};

    var xT = window._lmxT || String;
    var xE = window._lmxE || String;
    /* the patched prototype's methods by name (a monkey-patch of CanvasRenderingContext2D.prototype) */
    /** @typedef {Record<string, (this: CanvasRenderingContext2D, ...args: unknown[]) => unknown>} LmProtoMethods */
    /** @typedef {(ctx: CanvasRenderingContext2D, args: IArguments) => void} LmFillTextHook */

    /** @param {string} type @param {string} code */
    type LmProtoMethods = Record<string, (this: CanvasRenderingContext2D, ...args: unknown[]) => unknown>;
    type LmFillTextHook = (ctx: CanvasRenderingContext2D, args: IArguments) => void;
    function injectCode(type: string, code: string) {
        if (typeof window.inject === 'function') return window.inject(type, code);
        if (LM.utils && typeof LM.utils.inject === 'function') return LM.utils.inject(type, code);
    }

    /* Animated gradient canvas text override helper */
    var tcm2 = {
        prototypes: /** @type {{ canvas: LmProtoMethods, old: Record<string, LmProtoMethods> }} */ (({
            canvas: typeof CanvasRenderingContext2D !== 'undefined' ? CanvasRenderingContext2D.prototype : {},
            old: {}
        }) as { canvas: LmProtoMethods, old: Record<string, LmProtoMethods> }),
        f: {
            /** @param {'canvas'} type @param {string} name @param {string} runat @param {LmFillTextHook} callback */
            prototype_override: function (type: 'canvas', name: string, runat: string, callback: LmFillTextHook) {
                if (!(type in tcm2.prototypes.old)) tcm2.prototypes.old[type] = {};
                if (!(name in tcm2.prototypes.old[type])) tcm2.prototypes.old[type][name] = tcm2.prototypes[type][name];
                tcm2.prototypes[type][name] = /** @this {CanvasRenderingContext2D} */ function (this: CanvasRenderingContext2D) {
                    if (runat === 'before') callback(this, arguments);
                    tcm2.prototypes.old[type][name].apply(this, arguments as unknown as unknown[]);
                    if (runat === 'after') callback(this, arguments);
                };
            },
            /** @param {CanvasRenderingContext2D} a */
            gradient: function (a: CanvasRenderingContext2D) {
                var c = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff'];
                var g = a.createLinearGradient(0, 0, a.canvas.width, 0);
                g.addColorStop(0, c[Math.floor(Math.random() * c.length)]);
                g.addColorStop(1, c[Math.floor(Math.random() * c.length)]);
                return g;
            },
            /* The rainbow text: one fillText wrapper, installed once and switched by rainbowOn.
             * Turning it off once put the saved fillText back on the prototype, which also took off
             * every wrapper installed after it (the Copy Tools name collector: #146 LM-B76). The
             * gradient is the text's own: the fill style is put back after the text, it was left on
             * the context for the drawing after it (#146 LM-B78). */
            override: function () {
                tcm2.rainbowOn = true;
                if (tcm2.installed) return;
                tcm2.installed = true;
                var proto = tcm2.prototypes.canvas, prev = proto.fillText;
                proto.fillText = /** @this {CanvasRenderingContext2D} */ function (this: CanvasRenderingContext2D) {
                    var a = this;
                    if (!tcm2.rainbowOn || !a.canvas || a.canvas.id === 'minimap' || a.canvas.id === 'minimap-sectors') {
                        return prev.apply(a, arguments as unknown as unknown[]);
                    }
                    var style = a.fillStyle;
                    a.fillStyle = tcm2.f.gradient(a);
                    try { return prev.apply(a, arguments as unknown as unknown[]); }
                    finally { a.fillStyle = style; }
                };
            },
            restore: function () {
                tcm2.rainbowOn = false;
            }
        },
        rainbowOn: false,
        installed: false
    };

    var TCM_CSS =
        '#tcm,#tcm>#tcm-main>div>div{overflow-x:hidden;overflow-y:auto}#tcm>#tcm-header,#tcm>#tcm-main>div{text-align:center}' + // i18n-ok: CSS
        '@keyframes bounce-in{0%,100%,20%,40%,60%,80%{-webkit-transition-timing-function:cubic-bezier(.215,.61,.355,1);transition-timing-function:cubic-bezier(.215,.61,.355,1)}0%{opacity:0;-webkit-transform:scale3d(.3,.3,.3);transform:scale3d(.3,.3,.3)}20%{-webkit-transform:scale3d(1.1,1.1,1.1);transform:scale3d(1.1,1.1,1.1)}40%{-webkit-transform:scale3d(.9,.9,.9);transform:scale3d(.9,.9,.9)}60%{opacity:1;-webkit-transform:scale3d(1.03,1.03,1.03);transform:scale3d(1.03,1.03,1.03)}80%{-webkit-transform:scale3d(.97,.97,.97);transform:scale3d(.97,.97,.97)}100%{opacity:1;-webkit-transform:scale3d(1,1,1);transform:scale3d(1,1,1)}}' + // i18n-ok: CSS
        '@-webkit-keyframes bounce-in{0%,100%,20%,40%,60%,80%{-webkit-transition-timing-function:cubic-bezier(.215,.61,.355,1);transition-timing-function:cubic-bezier(.215,.61,.355,1)}0%{opacity:0;-webkit-transform:scale3d(.3,.3,.3);transform:scale3d(.3,.3,.3)}20%{-webkit-transform:scale3d(1.1,1.1,1.1);transform:scale3d(1.1,1.1,1.1)}40%{-webkit-transform:scale3d(.9,.9,.9);transform:scale3d(.9,.9,.9)}60%{opacity:1;-webkit-transform:scale3d(1.03,1.03,1.03);transform:scale3d(1.03,1.03,1.03)}80%{-webkit-transform:scale3d(.97,.97,.97);transform:scale3d(.97,.97,.97)}100%{opacity:1;-webkit-transform:scale3d(1,1,1);transform:scale3d(1,1,1)}}' + // i18n-ok: CSS
        '@-moz-keyframes bounce-in{0%,100%,20%,40%,60%,80%{-moz-transition-timing-function:cubic-bezier(.215,.61,.355,1);transition-timing-function:cubic-bezier(.215,.61,.355,1)}0%{opacity:0;-moz-transform:scale3d(.3,.3,.3);transform:scale3d(.3,.3,.3)}20%{-moz-transform:scale3d(1.1,1.1,1.1);transform:scale3d(1.1,1.1,1.1)}40%{-moz-transform:scale3d(.9,.9,.9);transform:scale3d(.9,.9,.9)}60%{opacity:1;-moz-transform:scale3d(1.03,1.03,1.03);transform:scale3d(1.03,1.03,1.03)}80%{-moz-transform:scale3d(.97,.97,.97);transform:scale3d(.97,.97,.97)}100%{opacity:1;-moz-transform:scale3d(1,1,1);transform:scale3d(1,1,1)}}' + // i18n-ok: CSS
        '#tcm{position:fixed;top:20%;left:1%;display:block;width:240px;max-height:96%;background:rgba(0,0,0,.8);border:1px solid #444;border-radius:4px;-webkit-border-radius:4px;-moz-border-radius:4px;z-index:999999999;animation:1s both bounce-in;-webkit-animation:1s both bounce-in;-moz-animation:1s both bounce-in}' + // i18n-ok: CSS
        '#tcm>#tcm-header,#tcm>#tcm-header>p,#tcm>#tcm-header>span{position:relative;display:block}#tcm :focus{outline:0}#tcm *{font-family:"Helvetica Neue",Helvetica,Arial,sans-serif}' + // i18n-ok: CSS
        '#tcm>#tcm-header{width:initial;background:rgba(255,255,255,.4);padding:8px}#tcm>#tcm-header>span{font-family:Pacifico,cursive;font-size:20px;color:#FFF;text-transform:capitalize;margin:0 0 8px}' + // i18n-ok: CSS
        '#tcm>#tcm-header>p{font-size:12px;color:#222;margin:0}#tcm>#tcm-main>div>div,#tcm>#tcm-main>div>span{margin:0 0 8px;position:relative;display:block}' + // i18n-ok: CSS
        '#tcm>#tcm-main,#tcm>#tcm-main>div{position:relative;display:block;width:initial}#tcm>#tcm-main{padding:8px}#tcm>#tcm-main>div>span{font-size:14px;color:#FFF;text-transform:capitalize}' + // i18n-ok: CSS
        '#tcm>#tcm-main>div>div{width:100%;max-height:160px;min-height:20px;background:#222;border:1px solid #444;border-radius:2px;-webkit-border-radius:2px;-moz-border-radius:2px}' + // i18n-ok: CSS
        '#tcm>#tcm-main>div>div>span{position:relative;display:block;width:100%;text-align:center;font-size:12px;color:#FFF;padding:4px 0;cursor:pointer}#tcm>#tcm-main>div>div>span:hover{background:rgba(0,0,0,.2)}'; // i18n-ok: CSS

    /* The panel and its name collector are made once: a second start (the public function called
     * again, or while the first waits for the page) added a second panel of the same id and a
     * second fillText wrapper (#146 LM-B77). 0 not started, 1 waiting for the page, 2 made. */
    var tcmState = 0;
    /** @type {(() => void) | null} */
    var tcmMount: (() => void) | null = null;

    /** Build and activate the #tcm floating Copy Tools panel without raw key listeners. */
    function StartEditGameNames() {
        if (tcmState === 1) return;
        if (tcmState === 2) { if (tcmMount) tcmMount(); return; }
        tcmState = 1;
        injectCode('stylesheet', TCM_CSS);
        (function bootTcm(o) {
            if (typeof document.getElementsByTagName('head')[0] !== 'undefined' &&
                typeof document.getElementsByTagName('body')[0] !== 'undefined') {
                var t = {
                    l: /** @type {{ score: number, names: string[], leaderboard: Record<string, string>, prototypes: { canvas: LmProtoMethods, old: Record<string, LmProtoMethods> }, panel?: HTMLElement | null }} */ (({
                        score: 0,
                        names: [],
                        leaderboard: {},
                        /* the prototype, used as its methods by name (via unknown: an interface has no index signature) */
                        prototypes: { canvas: /** @type {LmProtoMethods} */ ((/** @type {unknown} */ (((CanvasRenderingContext2D.prototype)) as unknown)) as LmProtoMethods), old: {} }
                    }) as { score: number, names: string[], leaderboard: Record<string, string>, prototypes: { canvas: LmProtoMethods, old: Record<string, LmProtoMethods> }, panel?: HTMLElement | null }),
                    f: {
                        /** @param {'canvas'} e @param {string} fn @param {string} s @param {LmFillTextHook} a */
                        prototype_override: function (e: 'canvas', fn: string, s: string, a: LmFillTextHook) {
                            if (!(e in t.l.prototypes.old)) t.l.prototypes.old[e] = {};
                            if (!(fn in t.l.prototypes.old[e])) t.l.prototypes.old[e][fn] = t.l.prototypes[e][fn];
                            t.l.prototypes[e][fn] = /** @this {CanvasRenderingContext2D} */ function (this: CanvasRenderingContext2D) {
                                /* a failing collector must never stop the text from being drawn */
                                if (s === 'before') { try { a(this, arguments); } catch (err) { } }
                                t.l.prototypes.old[e][fn].apply(this, arguments as unknown as unknown[]);
                                if (s === 'after') { try { a(this, arguments); } catch (err) { } }
                            };
                        },
                        filltext_override: function () {
                            t.f.prototype_override('canvas', 'fillText', 'before', function (_e, args) {
                                /* the panel is looked up once (fillText runs for every text of every frame) */
                                var tcmPanel = t.l.panel || (t.l.panel = document.getElementById('tcm'));
                                if (!tcmPanel || tcmPanel.style.display === 'none') return;
                                if (args[0] == null) return;
                                var s = String(args[0]);
                                if (s.match(/^(1|2|3|4|5|6|7|8|9|10)\.(.+?)$/)) {
                                    var a = '';
                                    var n = s.split(/\.(.+)?/);
                                    t.l.leaderboard[n[0]] = n[1];
                                    for (var k in t.l.leaderboard) a += t.u.span('leaderboard name #' + k, t.l.leaderboard[k]); // i18n-ok: legacy data attribute label
                                    /* the lists exist while the panel does; missing elements are skipped safely */
                                    var lbEl = document.getElementById('tcm-leaderboard');
                                    if (lbEl) lbEl.innerHTML = a;
                                } else if (s.match(/^score\:\s([0-9]+)$/i)) {
                                    t.l.score = parseInt(s.split(/score:\s([0-9]+)?/i)[1], 10);
                                    var scoreEl = document.getElementById('tcm-score');
                                    if (scoreEl) scoreEl.innerHTML = t.u.span('score', t.l.score); // i18n-ok: legacy data attribute label
                                } else if (s !== '' && s.length <= 15 && t.l.names.indexOf(s) === -1 &&
                                    !s.match(/(leaderboard|connect|loading|starting\smass|xp\sboost|open\sshop|([0-9]{2})m\s(([0-9]{2})h\s)?([0-9]{2})s)/i) &&
                                    !s.match(/^(free\scoins|\s?([0-9]+)\scoins|\s?with\soffers|collect\sin\:|hourly\scoins|come\sback\sin|to\searn\:|starter\spack|hourly\sbonus|level\s([0-9]+)|([0-9\.]+)|.([0-9\.]+)|([0-9\.]+)\%|mass\sboost|coins|skins|shop|banana|cookie|jupiter|birdie|mercury|apple|halo|neptune|black\shole|uranus|star\sball|target|galaxy|venus|breakfast|saturn|pluto|tiger|hot\sdog|heart|mouse|wolf|goldfish|piggie|blueberry|bomb|bowling|candy|frog|hamburger|nose|seal|panda|pizza|snowman|sun|baseball|basketball|bug|cloud|moo|tomato|mushroom|donuts|terrible|ghost|apple\sface|turtle|brofist|puppy|footprint|pineapple|zebra|toon|octopus|radar|eye|owl|virus|smile|army|cat|nuclear|toxic|dog|sad|facepalm|luchador|zombie|bite|crazy|hockey|brain|evil|pirate|evil\seye|halloween|monster|scarecrow|spy|fly|spider|wasp|lizard|bat|snake|fox|coyote|hunter|sumo|bear|cougar|panther|lion|crocodile|shark|mammoth|raptor|t-rex|kraken|gingerbread|santa|evil\self|cupcake|boy\skiss|girl\skiss|cupid|shuttle|astronaut|space\sdog|alien|meteor|ufo|rocket|boot|gold\spot|hat|horseshoe|lucky\sclover|leprechaun|rainbow|choco\segg|carrot|statue|rooster|rabbit|jester|earth\sday|chihuahua|cactus|sombrero|hot\spepper|chupacabra|taco|piAƒA£A‚A±ata|thirteen|black\scat|raven|mask|goblin|green\sman|slime\sface|blob|invader|space\shunter)$/i)) {
                                    t.f.add_name(s);
                                }
                            });
                        },
                        /** @param {string} s */
                        add_name: function (s: string) {
                            t.l.names.push(s);
                            if (t.l.names.length > 200) t.l.names.shift();
                            var list = document.getElementById('tcm-names');
                            if (!list) return;
                            list.insertAdjacentHTML('beforeend', t.u.span(xT('lmx.ex.cellName'), s));
                            while (list.children.length > 200) list.removeChild(/** @type {Element} */ ((list.firstElementChild) as Element)); /* over 200 children: it exists */
                        }
                    },
                    u: {
                        fonts: function () {
                            return '<link href="https://fonts.googleapis.com/css?family=Pacifico" rel="stylesheet" type="text/css" />'; // i18n-ok: external font link
                        },
                        html: function () {
                            return '<div id="tcm" style="display:block;"><div id="tcm-header"><span data-i18n="lmx.ex.copyTools">' + xE('lmx.ex.copyTools') + '</span><p data-i18n="lmx.ex.copyCellNamesHint">' + xE('lmx.ex.copyCellNamesHint') + '</p></div><div id="tcm-main"><div><span style="display: none;" data-i18n="lmx.ex.leaderboardNames">' + xE('lmx.ex.leaderboardNames') + '</span><div id="tcm-leaderboard" style="display: none;"></div></div><div><span data-i18n="lmx.ex.cellNames">' + xE('lmx.ex.cellNames') + '</span><div id="tcm-names"></div></div><div></div></div></div>';
                        },
                        /** @param {string} label @param {unknown} val */
                        span: function (label: string, val: unknown) {
                            /* the one escaper (utils/html-escape.js, loaded before this file): & < > in the text,
                             * also " ' ` in the attributes; no name without it */
                            var u = LM.utils, eh = u && u.escapeHtml, eb = u && u.escapeBasic;
                            if (!eh || !eb) return '';
                            return '<span class="tcm-copy-name" data-copy-label="' + eh(label) + '" data-copy-value="' + eh(val) + '">' + eb(val) + '</span>';
                        }
                    }
                };
                document.getElementsByTagName('head')[0].insertAdjacentHTML('beforeend', t.u.fonts());
                /* the panel: made again (with the names collected) only when it was taken off the page */
                tcmMount = function () {
                    if (document.getElementById('tcm')) return;
                    t.l.panel = null;
                    document.getElementsByTagName('body')[0].insertAdjacentHTML('beforeend', t.u.html());
                    var panel = document.getElementById('tcm');
                    var list = document.getElementById('tcm-names');
                    if (list) for (var i = 0; i < t.l.names.length; i++) list.insertAdjacentHTML('beforeend', t.u.span(xT('lmx.ex.cellName'), t.l.names[i]));
                    if (panel && typeof panel.addEventListener === 'function') {
                        panel.addEventListener('click', function (event) {
                            /* the target is an Element (the .closest check stays the runtime test) */
                            var target = event.target && /** @type {Element} */ ((event.target) as Element).closest ? /** @type {Element} */ ((event.target) as Element).closest('.tcm-copy-name') : null;
                            if (!target || !this.contains(target)) return;
                            prompt(target.getAttribute('data-copy-label') || xT('lmx.ex.cellName'), target.getAttribute('data-copy-value') || '');
                        });
                    }
                };
                tcmMount();
                tcmState = 2;
                t.f.filltext_override();
            } else {
                o.setTimeout(function () { bootTcm(o); }, 100);
            }
        })(window);
    }

    function StopEditGameNames() {
        $('#tcm').hide();
    }

    function ContinueEditGameNames() {
        $('#tcm').show();
    }

    LM.ui.tcm2                 = tcm2;
    LM.ui.StartEditGameNames   = StartEditGameNames;
    LM.ui.StopEditGameNames    = StopEditGameNames;
    LM.ui.ContinueEditGameNames = ContinueEditGameNames;

    if (typeof window.tcm2 === 'undefined')                  window.tcm2                 = tcm2;
    if (typeof window.StartEditGameNames !== 'function')     window.StartEditGameNames   = StartEditGameNames;
    if (typeof window.StopEditGameNames !== 'function')      window.StopEditGameNames    = StopEditGameNames;
    if (typeof window.ContinueEditGameNames !== 'function')  window.ContinueEditGameNames = ContinueEditGameNames;
})();
