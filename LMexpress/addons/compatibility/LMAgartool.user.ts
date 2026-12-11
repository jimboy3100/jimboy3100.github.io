// ==UserScript==
// @name         AgarTool⇒Legend Mod
// @name:ja      AgarTool⇒Legend Mod
// @name:en      AgarTool⇒Legend Mod
// @version      0.13
// @namespace    AgarTool⇒Legend Mod
// @description  Link Agar Tool to Legend Mod 
// @description:ja   Legend Mod 上から Agar Tool へ情報連携します
// @description:en   Link to Agar Tool on Legend Mod
// @author       tannichi & Jimboy3100
// @match        https://agar.io/*
// @downloadURL  https://jimboy3100.github.io/LMexpress/addons/compatibility/LMAgartool.user.js
// @updateURL    https://jimboy3100.github.io/LMexpress/addons/compatibility/LMAgartool.user.js
// @grant        none
// @run-at document-end
// @grant none
// ==/UserScript==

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
      if (document.getElementsByClassName('circle bordered skinWrapper').length > 0) {
          if (tamp) { clearInterval(tamp); tamp = null; }
          if (!document.getElementById('at2o-bridge-script')) {
              var script: HTMLScriptElement = document.createElement('script');
              script.id = 'at2o-bridge-script';
              script.src = 'https://jimboy3100.github.io/LMexpress/addons/compatibility/LMAgartool.js';
              (document.head || document.body).appendChild(script);
          }
      } else if (tampTries >= 300 && tamp) {
          clearInterval(tamp);
          tamp = null;
      }
  }, 100);
  window.addEventListener('pagehide', function(ev: PageTransitionEvent): void {
      if (!ev.persisted && tamp) { clearInterval(tamp); tamp = null; }
  });
})();
