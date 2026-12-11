// ==UserScript==
// @name         Legend Mod⇒AgarTool
// @name:ja      Legend Mod⇒AgarTool
// @name:en      Legend Mod⇒AgarTool
// @version      1.2
// @namespace    Legend Mod⇒AgarTool
// @description  Link Legend Mod to Agar tool
// @description:ja   Legend Mod 上から Agar Tool へ情報連携します
// @description:en   Link to Legend Mod on Agar Tool
// @author       tannichi & Jimboy3100
// @match        https://agar.io/*
// @downloadURL  https://jimboy3100.github.io/LMexpress/addons/compatibility/LMtoAgartool.user.js
// @updateURL    https://jimboy3100.github.io/LMexpress/addons/compatibility/LMtoAgartool.user.js
// @grant        none
// @run-at document-end
// ==/UserScript==

//This  Script is the opposite of the script AgarTool⇒Legend Mod.
//It is already installed on LM Main version.
//It can be installed for LM Express, Kitty mod, Ogario v3&v4,
//so people can communicate with Agar Tool mod users.

//v0.12

/*MIT License
Copyright (c) [The Legend Mod]
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:
The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

(function (): void {
  'use strict';
  var tampTries: number = 0;
  var tamp: ReturnType<typeof setInterval> | null = setInterval(function(): void {
      tampTries++;
      if (document.body) {
          if (tamp) { clearInterval(tamp); tamp = null; }
          if (!document.getElementById('lm2at-bridge-script')) {
              var script: HTMLScriptElement = document.createElement('script');
              script.id = 'lm2at-bridge-script';
              script.src = 'https://jimboy3100.github.io/LMexpress/addons/compatibility/LMtoAgartool.js';
              (document.head || document.body).appendChild(script);
          }
      } else if (tampTries >= 120 && tamp) {
          clearInterval(tamp);
          tamp = null;
      }
  }, 250);
  window.addEventListener('pagehide', function(ev: PageTransitionEvent): void {
      if (!ev.persisted && tamp) { clearInterval(tamp); tamp = null; }
  });
})();
