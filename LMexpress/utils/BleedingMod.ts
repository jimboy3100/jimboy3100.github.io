// ==UserScript==
// @name         Bleeding Script
// @namespace    Legend Easter Egg 1
// @version      1.0
// @description  Add some cancer to Agar and make your eyes bleed
// @author       Jimboy3100
// @license      PSL
// @match        http://agar.io/*
// @grant        none
// @run-at       document-start
// ==/UserScript==
// @ts-check

/* inject(type, code), the page global this file always defined: LM.utils.inject (modules/utils/inject.js)
 * when Legend Mod has loaded it; alone, a one-line fallback ('javascript' a script, 'stylesheet' a style,
 * another type nothing) */
var inject: (type: string, code: string) => void = (window.LM && window.LM.utils && window.LM.utils.inject) ||
   function (type: string, code: string) { var el = type === 'javascript' ? document.createElement('script') : type === 'stylesheet' ? document.createElement('style') : null; if (el) { el.appendChild(document.createTextNode(code)); (document.head || document.documentElement).appendChild(el); } };

/* runs here, in the page (@grant none; Legend Mod loads it as a page script): it was passed to
 * inject(), which then added a script whose text was its result, "undefined" */
type LmBleedingName = "fillText" | "fill" | "fillRect" | "stroke" | "strokeText" | "strokeRect";
type LmBleedingMethod = { apply(ctx: CanvasRenderingContext2D, args: IArguments): unknown };
interface LmBleedingPrototypes { canvas: CanvasRenderingContext2D; old: Partial<Record<"canvas", Partial<Record<LmBleedingName, LmBleedingMethod>>>> }
(function init(_w: Window) {
   var tcm = {
      /* prototypes whose methods are replaced by name, and the old methods (the monkey-patching
       * boundary: any) */
      prototypes:  /** @type {LmBleedingPrototypes} */ (({
         canvas: (CanvasRenderingContext2D.prototype),
         old:    {}
      }) as LmBleedingPrototypes),
      f: {
         /**
          * @param {"canvas"} type
          * @param {LmBleedingName} name
          * @param {string} runat 'before' or 'after'
          * @param {(ctx: CanvasRenderingContext2D, args: IArguments) => void} callback
          */
         prototype_override: function(type: "canvas", name: LmBleedingName, runat: string, callback: (ctx: CanvasRenderingContext2D, args: IArguments) => void) {
            if ( !(type in tcm.prototypes.old) )       tcm.prototypes.old[type]       = {};
            if ( !(name in tcm.prototypes.old[type]!) ) tcm.prototypes.old[type]![name] = tcm.prototypes[type][name];
            tcm.prototypes[type][name] = function(this: CanvasRenderingContext2D) {
               (runat == 'before' && callback(this, arguments));
               tcm.prototypes.old[type]![name]!.apply(this, arguments);
               (runat == 'after'  && callback(this, arguments));
            };
         },
		   /** @param {CanvasRenderingContext2D} a */
		   gradient: function(a: CanvasRenderingContext2D) {
		      var c = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff'];
		      var g = a.createLinearGradient(0, 0, a.canvas.width, 0);
		      g.addColorStop(0, c[Math.floor(Math.random() * c.length)]);
		      g.addColorStop(1, c[Math.floor(Math.random() * c.length)]);
		      return g;
		   },
         override: function() {
		      tcm.f.prototype_override('canvas', 'fillText',   'before', function(a, b) {(a.fillStyle  = tcm.f.gradient(a), b['0'] = (String(b['0']).toLowerCase() == 'leaderboard' ? 'CancerStorm' : b['0']));});
		      tcm.f.prototype_override('canvas', 'fill',       'before', function(a, _b) {a.fillStyle   = tcm.f.gradient(a);});
		      tcm.f.prototype_override('canvas', 'fillRect',   'before', function(a, _b) {a.fillStyle   = tcm.f.gradient(a);});
		      tcm.f.prototype_override('canvas', 'stroke',     'before', function(a, _b) {a.strokeStyle = tcm.f.gradient(a);});
		      tcm.f.prototype_override('canvas', 'strokeText', 'before', function(a, _b) {a.strokeStyle = tcm.f.gradient(a);});
		      tcm.f.prototype_override('canvas', 'strokeRect', 'before', function(a, _b) {a.strokeStyle = tcm.f.gradient(a);});
         }
      }
   };
   var s = new Audio('https://archive.org/download/cancerstorm_20160728/cancer.ogg');
   (s.volume = 1, s.currentTime = 0, s.loop = true, s.play());
   tcm.f.override();
})(window);
