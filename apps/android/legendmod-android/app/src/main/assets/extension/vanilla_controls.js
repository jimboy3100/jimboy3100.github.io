(function () {
    'use strict';
    /* Lightweight touch controls ONLY for unmodified vanilla agar.io (/normal or extension off).
     * Whenever Legend Mod / LMmobile runs, this yields immediately to avoid any duplicate input. */
    if (window.__lmVanillaControlsInstalled || window.LM_IS_MOBILE || window.application || window.legendmod) return;
    if (location.hostname !== 'agar.io' && location.hostname !== 'www.agar.io') return;
    if (!(window.matchMedia && matchMedia('(pointer: coarse)').matches)) return;
    window.__lmVanillaControlsInstalled = true;

    function isGameActive() {
        if (window.LM_IS_MOBILE || window.application || window.legendmod) return false;
        var cv = document.getElementById('canvas') || document.querySelector('canvas');
        if (!cv || cv.width < 100 || cv.height < 100) return false;
        var blockSelectors = ['#overlays', '#mainui-app', '#mainui-play', '#mainui-modes', '.agario-panel', '#challenge-running', '#cf-please-wait', '#turnstile-wrapper'];
        for (var i = 0; i < blockSelectors.length; i++) {
            var el = document.querySelector(blockSelectors[i]);
            if (el) {
                var st = getComputedStyle(el);
                if (st.display !== 'none' && st.visibility !== 'hidden' && parseFloat(st.opacity || '1') > 0.05 && el.getBoundingClientRect().width > 80) {
                    return false;
                }
            }
        }
        return true;
    }

    function sendKey(type, key, code, keyCode) {
        try {
            var ev = new KeyboardEvent(type, {
                key: key, code: code, keyCode: keyCode, which: keyCode,
                bubbles: true, cancelable: true
            });
            window.dispatchEvent(ev);
        } catch (e) { }
    }

    function findCanvas() {
        return document.getElementById('canvas') || document.querySelector('canvas');
    }

    function dispatchMouse(x, y) {
        var cv = findCanvas();
        if (!cv) return;
        cv.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true, cancelable: true }));
    }

    var wrap = document.createElement('div');
    wrap.id = 'lm-vanilla-touch';
    wrap.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:99990;display:none;user-select:none;-webkit-user-select:none;';

    function mkBtn(label, cssText) {
        var b = document.createElement('div');
        b.textContent = label;
        b.style.cssText = 'position:fixed;pointer-events:auto;touch-action:none;display:flex;align-items:center;justify-content:center;' +
            'border-radius:50%;background:rgba(0,36,62,0.55);border:2px solid rgba(1,217,204,0.65);color:#fff;font:700 13px sans-serif;' + cssText;
        return b;
    }

    var bMenu = mkBtn('☰', 'left:14px;bottom:14px;width:46px;height:46px;font-size:18px;');
    var bSpec = mkBtn('👁', 'left:70px;bottom:14px;width:46px;height:46px;font-size:18px;');
    var bSplit = mkBtn('SPLIT', 'right:16px;bottom:104px;width:74px;height:74px;');
    var bFeed = mkBtn('FEED', 'right:16px;bottom:18px;width:74px;height:74px;');
    wrap.appendChild(bMenu);
    wrap.appendChild(bSpec);
    wrap.appendChild(bSplit);
    wrap.appendChild(bFeed);

    var jO = document.createElement('div');
    jO.style.cssText = 'position:fixed;width:110px;height:110px;border-radius:50%;border:2px solid rgba(1,217,204,0.4);background:rgba(0,36,62,0.2);display:none;transform:translate(-50%,-50%);pointer-events:none;';
    var jI = document.createElement('div');
    jI.style.cssText = 'position:fixed;width:44px;height:44px;border-radius:50%;background:rgba(1,217,204,0.45);display:none;transform:translate(-50%,-50%);pointer-events:none;';
    wrap.appendChild(jO);
    wrap.appendChild(jI);

    function mountUi() {
        if (!document.body) return;
        if (!document.getElementById('lm-vanilla-touch')) document.body.appendChild(wrap);
    }

    var feedHeld = false;
    var splitDownAt = 0;
    var joyId = null, ox = 0, oy = 0, pinchDist = 0;

    function releaseAll() {
        if (feedHeld) {
            feedHeld = false;
            sendKey('keyup', 'w', 'KeyW', 87);
        }
        joyId = null;
        pinchDist = 0;
        jO.style.display = 'none';
        jI.style.display = 'none';
    }
    window.__lmVanillaReleaseHeld = releaseAll;

    bMenu.addEventListener('touchstart', function (e) {
        e.preventDefault(); e.stopPropagation();
        sendKey('keydown', 'Escape', 'Escape', 27);
        sendKey('keyup', 'Escape', 'Escape', 27);
    }, { passive: false });

    bSpec.addEventListener('touchstart', function (e) {
        e.preventDefault(); e.stopPropagation();
        var btn = document.querySelector('.btn-spectate, #btn-spectate, button[data-itr*="spectate"]');
        if (btn && btn.offsetParent !== null) {
            btn.click();
        } else {
            sendKey('keydown', 'q', 'KeyQ', 81);
            sendKey('keyup', 'q', 'KeyQ', 81);
        }
    }, { passive: false });

    bSplit.addEventListener('touchstart', function (e) {
        e.preventDefault(); e.stopPropagation();
        var now = Date.now();
        if (now - splitDownAt < 50) return;
        splitDownAt = now;
        sendKey('keydown', ' ', 'Space', 32);
        sendKey('keyup', ' ', 'Space', 32);
    }, { passive: false });

    bFeed.addEventListener('touchstart', function (e) {
        e.preventDefault(); e.stopPropagation();
        if (!feedHeld) {
            feedHeld = true;
            sendKey('keydown', 'w', 'KeyW', 87);
        }
    }, { passive: false });
    bFeed.addEventListener('touchend', function (e) {
        if (e.targetTouches && e.targetTouches.length > 0) return;
        if (feedHeld) {
            feedHeld = false;
            sendKey('keyup', 'w', 'KeyW', 87);
        }
    }, { passive: true });
    bFeed.addEventListener('touchcancel', releaseAll, { passive: true });

    document.addEventListener('touchstart', function (e) {
        if (window.LM_IS_MOBILE || window.application || window.legendmod) { wrap.style.display = 'none'; releaseAll(); return; }
        if (!isGameActive()) return;
        var tgt = e.target;
        if (tgt && wrap.contains(tgt)) return;
        var cv = findCanvas();
        if (!cv || (tgt !== cv && !(tgt && tgt.tagName === 'CANVAS'))) return;
        if (e.touches.length === 2) {
            pinchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
            joyId = null;
            jO.style.display = 'none'; jI.style.display = 'none';
            return;
        }
        var t = e.changedTouches && e.changedTouches[0];
        if (!t || joyId !== null) return;
        joyId = t.identifier;
        ox = t.clientX; oy = t.clientY;
        jO.style.left = ox + 'px'; jO.style.top = oy + 'px'; jO.style.display = 'block';
        jI.style.left = ox + 'px'; jI.style.top = oy + 'px'; jI.style.display = 'block';
    }, { passive: true });

    document.addEventListener('touchmove', function (e) {
        if (window.LM_IS_MOBILE || window.application || window.legendmod) return;
        if (e.touches.length === 2 && pinchDist > 0) {
            var nd = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
            var delta = nd - pinchDist;
            if (Math.abs(delta) > 6) {
                var cv = findCanvas();
                if (cv) cv.dispatchEvent(new WheelEvent('wheel', { deltaY: -delta * 2, bubbles: true, cancelable: true }));
                pinchDist = nd;
            }
            return;
        }
        if (joyId === null) return;
        for (var i = 0; i < e.changedTouches.length; i++) {
            var t = e.changedTouches[i];
            if (t.identifier !== joyId) continue;
            var dx = t.clientX - ox, dy = t.clientY - oy;
            var d = Math.hypot(dx, dy);
            var r = Math.min(d, 50);
            var ang = Math.atan2(dy, dx);
            jI.style.left = (ox + Math.cos(ang) * r) + 'px';
            jI.style.top = (oy + Math.sin(ang) * r) + 'px';
            if (d > 8) {
                var cx = window.innerWidth / 2, cy = window.innerHeight / 2;
                dispatchMouse(cx + Math.cos(ang) * 260, cy + Math.sin(ang) * 260);
            }
            break;
        }
    }, { passive: true });

    document.addEventListener('touchend', function (e) {
        if (e.touches.length < 2) pinchDist = 0;
        if (joyId === null) return;
        for (var i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === joyId) {
                joyId = null;
                jO.style.display = 'none';
                jI.style.display = 'none';
                break;
            }
        }
    }, { passive: true });
    document.addEventListener('touchcancel', releaseAll, { passive: true });
    window.addEventListener('blur', releaseAll);
    window.addEventListener('pagehide', releaseAll);
    document.addEventListener('visibilitychange', function () { if (document.hidden) releaseAll(); });

    setInterval(function () {
        if (window.LM_IS_MOBILE || window.application || window.legendmod) {
            if (wrap.style.display !== 'none') wrap.style.display = 'none';
            releaseAll();
            return;
        }
        mountUi();
        var show = isGameActive();
        wrap.style.display = show ? 'block' : 'none';
        if (!show) releaseAll();
    }, 450);
})();
