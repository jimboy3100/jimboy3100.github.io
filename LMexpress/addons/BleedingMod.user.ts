// ==UserScript==
// @name         Bleeding Script
// @namespace    Legend Script Easter Egg 1
// @version      1.2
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

/* Canvas prototype hooks restored on disable/unload */

inject('javascript', '(' + (function init(_w: Window): void {
   var CACHE_KEY = '__lmBleedingModState';
   var winAny = _w as unknown as Record<string, unknown>;
   var prevState = winAny[CACHE_KEY] as { disable?: () => void } | undefined;
   if (prevState && typeof prevState.disable === 'function') {
      prevState.disable();
      return;
   }
   var COLORS = ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff'];
   var cachedWidth = -1;
   var cachedGrad: CanvasGradient | null = null;
   var s: HTMLAudioElement | null = null;
   /* only the game's own canvas (#canvas) is drawn bleeding: other canvases of the page (menus,
    * other add-ons, skin previews) keep their drawing (#133 L9) */
   var gameCanvas: HTMLCanvasElement | null = null;
   var isGameCanvas = function(c: HTMLCanvasElement | OffscreenCanvas | null | undefined): boolean {
      if (!c) return false;
      if (!gameCanvas || !gameCanvas.isConnected) gameCanvas = document.getElementById('canvas') as HTMLCanvasElement | null;
      return !!gameCanvas && c === gameCanvas;
   };
   /* the music no longer starts by itself: only with localStorage lmBleedingModAudio = "1" (#133 L9) */
   var audioOptIn = false;
   try { audioOptIn = _w.localStorage.getItem('lmBleedingModAudio') === '1'; } catch (_e) { }
   var tcm = {
      active: false,
      audioEnabled: audioOptIn,
      prototypes: {
         canvas: CanvasRenderingContext2D.prototype as unknown as Record<string, (...args: unknown[]) => unknown>,
         old: {} as Record<string, ((...args: unknown[]) => unknown) | undefined>,
         wrapped: {} as Record<string, ((...args: unknown[]) => unknown) | undefined>
      },
      gradient: function(a: CanvasRenderingContext2D): CanvasGradient {
         var w = (a && a.canvas && Number.isFinite(a.canvas.width) && a.canvas.width > 0) ? a.canvas.width : 512;
         if (!cachedGrad || cachedWidth !== w) {
            var g = a.createLinearGradient(0, 0, w, 0);
            g.addColorStop(0, COLORS[Math.floor(Math.random() * COLORS.length)]);
            g.addColorStop(1, COLORS[Math.floor(Math.random() * COLORS.length)]);
            cachedWidth = w;
            cachedGrad = g;
         }
         return cachedGrad;
      },
      prototype_override: function(name: string, useStroke: boolean, transformArgs?: (args: Record<number, unknown>) => void): void {
         var proto = tcm.prototypes.canvas;
         var orig = proto[name];
         if (typeof orig !== 'function') return;
         tcm.prototypes.old[name] = orig;
         var wrapper = function(this: CanvasRenderingContext2D): unknown {
            if (!tcm.active || !isGameCanvas(this.canvas)) return orig.apply(this, arguments as unknown as unknown[]);
            var prevStyle = useStroke ? this.strokeStyle : this.fillStyle;
            var restored = false;
            try {
               var grad = tcm.gradient(this);
               if (useStroke) this.strokeStyle = grad;
               else this.fillStyle = grad;
               if (transformArgs) transformArgs(arguments as unknown as Record<number, unknown>);
               return orig.apply(this, arguments as unknown as unknown[]);
            } finally {
               try {
                  if (useStroke) this.strokeStyle = prevStyle;
                  else this.fillStyle = prevStyle;
                  restored = true;
               } catch (_e) { }
               if (!restored) { /* ignore context loss */ }
            }
         };
         tcm.prototypes.wrapped[name] = wrapper;
         proto[name] = wrapper;
      },
      enable: function(): void {
         if (tcm.active) return;
         tcm.active = true;
         cachedWidth = -1;
         cachedGrad = null;
         tcm.prototype_override('fillText', false, function(args) {
            if (typeof args[0] === 'string' && args[0].toLowerCase() === 'leaderboard') args[0] = 'CancerStorm';
         });
         tcm.prototype_override('fill', false);
         tcm.prototype_override('fillRect', false);
         tcm.prototype_override('stroke', true);
         tcm.prototype_override('strokeText', true);
         tcm.prototype_override('strokeRect', true);
         try {
            if (tcm.audioEnabled && typeof Audio === 'function') {
               s = new Audio('https://archive.org/download/cancerstorm_20160728/cancer.ogg');
               s.volume = 0.5;
               s.currentTime = 0;
               s.loop = true;
               var playRes = s.play();
               if (playRes && typeof playRes.catch === 'function') playRes.catch(function() { });
            }
         } catch (_e) { }
      },
      disable: function(): void {
         tcm.active = false;
         cachedGrad = null;
         cachedWidth = -1;
         var proto = tcm.prototypes.canvas;
         var keys = Object.keys(tcm.prototypes.wrapped);
         for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            if (proto[k] === tcm.prototypes.wrapped[k] && tcm.prototypes.old[k]) {
               proto[k] = tcm.prototypes.old[k]!;
            }
         }
         tcm.prototypes.wrapped = {};
         tcm.prototypes.old = {};
         if (s) {
            try { s.pause(); s.src = ''; } catch (_e) { }
            s = null;
         }
         try { delete winAny[CACHE_KEY]; } catch (_e) { winAny[CACHE_KEY] = undefined; }
      }
   };
   winAny[CACHE_KEY] = tcm;
   _w.addEventListener('pagehide', function(ev: PageTransitionEvent) {
      if (!ev.persisted) tcm.disable();
   });
   tcm.enable();
}).toString() + ')(window);');

})();
