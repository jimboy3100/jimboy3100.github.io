// ==UserScript==
// @name         Bleeding Script
// @namespace    Legend Script Easter Egg 1
// @version      1.1
// @description  Add some cancer to Agar and make your eyes bleed
// @author       Jimboy3100
// @license      PSL
// @match        https://agar.io/*
// @grant        none
// @run-at       document-start
// ==/UserScript==
(function () {
'use strict';

function inject(type: string, code: string | void): void {
   var el: HTMLScriptElement | HTMLStyleElement | undefined;
   switch(type) {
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

type CanvasMethodKey = 'fillText' | 'fill' | 'fillRect' | 'stroke' | 'strokeText' | 'strokeRect';
type CanvasProtoRecord = Record<CanvasMethodKey, (...args: unknown[]) => unknown>;

inject('javascript', (function init(_w: Window): void {
   var tcm = {
      prototypes: {
         canvas: CanvasRenderingContext2D.prototype as unknown as CanvasProtoRecord,
         old: {} as { canvas?: Partial<CanvasProtoRecord> }
      },
      f: {
         prototype_override: function(type: 'canvas', name: CanvasMethodKey, runat: 'before' | 'after', callback: (ctx: CanvasRenderingContext2D, args: Record<number, unknown>) => void): void {
            var oldGroup = tcm.prototypes.old[type] || (tcm.prototypes.old[type] = {});
            if (!(name in oldGroup)) oldGroup[name] = tcm.prototypes[type][name];
            tcm.prototypes[type][name] = function(this: CanvasRenderingContext2D): unknown {
               var args = arguments as unknown as Record<number, unknown>;
               if (runat == 'before') callback(this, args);
               var ret = oldGroup[name]!.apply(this, arguments as unknown as unknown[]);
               if (runat == 'after') callback(this, args);
               return ret;
            };
         },
         gradient: function(a: CanvasRenderingContext2D): CanvasGradient {
            var c = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff'];
            var g = a.createLinearGradient(0, 0, a.canvas.width, 0);
            g.addColorStop(0, c[Math.floor(Math.random() * c.length)]);
            g.addColorStop(1, c[Math.floor(Math.random() * c.length)]);
            return g;
         },
         override: function(): void {
            tcm.f.prototype_override('canvas', 'fillText',   'before', function(a, b) { a.fillStyle  = tcm.f.gradient(a); b[0] = (typeof b[0] === 'string' && b[0].toLowerCase() == 'leaderboard' ? 'CancerStorm' : b[0]); });
            tcm.f.prototype_override('canvas', 'fill',       'before', function(a) { a.fillStyle   = tcm.f.gradient(a); });
            tcm.f.prototype_override('canvas', 'fillRect',   'before', function(a) { a.fillStyle   = tcm.f.gradient(a); });
            tcm.f.prototype_override('canvas', 'stroke',     'before', function(a) { a.strokeStyle = tcm.f.gradient(a); });
            tcm.f.prototype_override('canvas', 'strokeText', 'before', function(a) { a.strokeStyle = tcm.f.gradient(a); });
            tcm.f.prototype_override('canvas', 'strokeRect', 'before', function(a) { a.strokeStyle = tcm.f.gradient(a); });
         }
      }
   };
   var s = new Audio('https://archive.org/download/cancerstorm_20160728/cancer.ogg');
   (s.volume = 1, s.currentTime = 0, s.loop = true, s.play());
   tcm.f.override();
})(window));

})();
