// @ts-check
/* app-visual-controls.js — Visual setting actions and the popup blocker (multiboxFollowMouse ..
 * tempUnblockPopups).
 * Moved unchanged out of LMexpress/engine/core/app/app-core.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-multibox-roster.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);

    window._lmMergeDescriptors(application, {
        multiboxFollowMouse() {
            if (!window.multiboxFollowMouse) {
                window.multiboxFollowMouse = true
            } else {
                window.multiboxFollowMouse = null
            }
        },
        setCenteredLb() {
            if (defaultmapsettings.centeredLb) {
                $('#leaderboard-hud').addClass('hud-text-center');
            } else {
                $('#leaderboard-hud').removeClass('hud-text-center');
            }
        },
        setVanillaSkins() {
            /* cancels every pending frame of the animated skins (a new generation) */
            animateSkinsStop();

            if (defaultmapsettings.vanillaSkins) {
                animateSkincheck();
            } else {
                /* The skins map is kept: customSkinKey leaves out the agar.io skins while the
                 * option is off. Emptying it also dropped the own custom skin (until the next
                 * spawn) and the teammates' ones, and the agar.io skins came back with the next
                 * cell update. */
                window.preSetanimateSkincheck = 6000;
            }
        },
        setAnimatedRainbowColor() {
            /* Called on every connect: act only when the setting changed (tcm2 switches its one
             * fillText wrapper on and off; the Copy Tools collector after it stays, #146 LM-B76). */
            var want = !!defaultmapsettings.animatedRainbowColor;
            if (want === !!this._lmRainbowApplied) return;
            if (typeof tcm2 === 'undefined' || !tcm2 || !tcm2.f) return; /* retry on the next call */
            this._lmRainbowApplied = want;
            if (typeof tcm2 !== 'undefined' && defaultmapsettings.animatedRainbowColor && tcm2 && tcm2.f && typeof tcm2.f.override === 'function') {
                tcm2.f.override();
            } else if (typeof tcm2 !== 'undefined' && tcm2 && tcm2.f && typeof tcm2.f.restore === 'function') {
                tcm2.f.restore();
            }
        },
        //setNormalLb() {
        //defaultmapsettings.normalLb ? $('#leaderboard-hud h5').html(textLanguage.leaderboard) : $('#leaderboard-hud h5').html('legendmod');
        //},
        _lmHudWithoutTilt<T>(fn: () => T): T {
            return withoutTilt(fn);
        },
        setTweenMaxEffect() {
            if (defaultmapsettings.tweenMaxEffect) initTilt()
            else stopTilt();
            //defaultmapsettings.tweenMaxEffect ? initTilt() : console.log('\x1b[32m%s\x1b[34m%s\x1b[0m', consoleMsgLM, ' Restart needed...');
        },
        /* ─── §4.4 Display Methods ─── */
        /* On every server switch (LM.connect, right where integrity is set): the bots button (hidden,
           its panel closed and its flag saved off), the Battle Royale button and HUD (syncQuickPanels). */
        displayPartyBots() {
            this.syncQuickPanels();
        },
        /* protocol mode is always on (app-core.js): the popup blocker's warning stays hidden (#266 FX-UI-34: the branch
         * without protocol mode is gone; the blockPopups setting has no switch) */
        setBlockPopups() {
            $('#block-warn').hide();
        },
        blockPopups() {
            $('#openfl-content, #openfl-overlay').hide();
            $('#openfl-content, #openfl-overlay').addClass('block-popups');
            $('#freeCoins, #gifting, #openShopBtn, #dailyQuests').prop('disabled', true);
            $('#block-warn').show();
        },
        unblockPopups() {
            $('#openfl-overlay.disabler').click();
            $('#openfl-content, #openfl-overlay').hide();
            $('#openfl-content, #openfl-overlay').removeClass('block-popups');
            $('#freeCoins, #gifting, #openShopBtn, #dailyQuests').prop('disabled', false);
            $('#block-warn').hide();
        },
        tempUnblockPopups() {
            if (defaultmapsettings.blockPopups) {
                this.unblockPopups();
            }
        },
    });

    /* #302/#320: bounded per-panel perspective tilt, added to each panel's own transform. Every
     * panel keeps its own anchored transform-origin (a corner/edge at depth 0), so it never gains the
     * deep rotation point that grew panels over the clock. A 900 px perspective, up to 10 deg and a
     * 6% shrink at full tilt keep the near edge within about 3.5% magnification while the far edge visibly recedes (about 14% on a 300x200 panel); a 4 px parallax shift towards the pointer keeps small panels visibly alive.
     * No box reads in pointer handling. Keep the 50 ms throttle, the ease durations and the layout suspension. */
    var TILT_SEL = '#leaderboard-hud, #top5-hud, #minimap-hud, #time-hud, #stats-hud';
    var EXPO_OUT = 'cubic-bezier(0.19, 1, 0.22, 1)', QUAD_OUT = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)';
    type LmTiltEntry = { ry0: number; rx0: number; ry1: number; rx1: number; anim: Animation };
    var tiltState = new WeakMap<Element, LmTiltEntry>();
    var tiltActive: HTMLElement[] = [];
    var tiltRaf = 0, tiltX = 0, tiltY = 0, tiltHasPtr = false, tiltOn = false, tiltAt = 0, tiltLastRy = NaN, tiltLastRx = NaN, tiltDepth = 0;
    var TILT_PERSPECTIVE = 900, TILT_MAX_DEG = 10, TILT_PARALLAX_PX = 4, TILT_SHRINK = 0.06;
    function tiltNow() {
        return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
    }
    function clampTilt(v: number, lo: number, hi: number) {
        return v < lo ? lo : v > hi ? hi : v;
    }
    function tiltTransform(ry: number, rx: number) {
        var tx = ry / TILT_MAX_DEG * TILT_PARALLAX_PX || 0, ty = -rx / TILT_MAX_DEG * TILT_PARALLAX_PX || 0;
        /* the uniform shrink (about the anchored origin, 1 at zero tilt) offsets the near edge's perspective growth */
        var sc = Math.round((1 - TILT_SHRINK * Math.max(Math.abs(ry), Math.abs(rx)) / TILT_MAX_DEG) * 1e4) / 1e4 || 1;
        return 'translate(' + tx + 'px,' + ty + 'px) perspective(' + TILT_PERSPECTIVE + 'px) rotateY(' + ry + 'deg) rotateX(' + rx + 'deg) scale(' + sc + ')';
    }
    function untrackTilt(el: HTMLElement) {
        tiltState.delete(el);
        var idx = tiltActive.indexOf(el);
        if (idx >= 0) tiltActive.splice(idx, 1);
    }
    function trackTilt(el: HTMLElement, entry: LmTiltEntry) {
        tiltState.set(el, entry);
        if (tiltActive.indexOf(el) < 0) tiltActive.push(el);
    }
    function pruneDisconnectedTilt() {
        for (var i = tiltActive.length - 1; i >= 0; i--) {
            var el = tiltActive[i]!;
            if ('isConnected' in el && el.isConnected === false) {
                var cur = tiltState.get(el);
                if (cur) try { cur.anim.cancel(); } catch (e) { }
                tiltState.delete(el);
                tiltActive.splice(i, 1);
            }
        }
    }
    function withoutTilt<T>(fn: () => T): T {
        if (!tiltActive.length || tiltDepth > 0) return fn();
        tiltDepth++;
        var suspended: Array<{ el: HTMLElement; anim: Animation; eff: KeyframeEffect }> = [];
        for (var i = 0; i < tiltActive.length; i++) {
            var el = tiltActive[i]!;
            var cur = tiltState.get(el);
            if (!cur || !cur.anim) continue;
            var eff = cur.anim.effect as (KeyframeEffect | null);
            if (eff && 'target' in eff) {
                try {
                    eff.target = null;
                    suspended.push({ el: el, anim: cur.anim, eff: eff });
                } catch (e) { }
            }
        }
        try {
            return fn();
        } finally {
            for (var j = 0; j < suspended.length; j++) {
                var rec = suspended[j]!;
                var cur2 = tiltState.get(rec.el);
                if (cur2 && cur2.anim === rec.anim) {
                    try { rec.eff.target = rec.el; } catch (e) { }
                }
            }
            tiltDepth--;
        }
    }
    function tiltTo(ry: number, rx: number, ms: number, easing: string, clear: boolean) {
        pruneDisconnectedTilt();
        if (clear) {
            var active = tiltActive.slice();
            for (var ai = 0; ai < active.length; ai++) {
                var ael = active[ai]!;
                var acur = tiltState.get(ael);
                if (!acur) continue;
                if (typeof ael.animate !== 'function') {
                    try { acur.anim.cancel(); } catch (e) { }
                    untrackTilt(ael);
                    continue;
                }
                tiltOne(ael, 0, 0, ms, easing, true);
            }
            return;
        }
        var els = document.querySelectorAll<HTMLElement>(TILT_SEL);
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if (!el || typeof el.animate !== 'function') continue;
            tiltOne(el, ry, rx, ms, easing, false);
        }
    }
    function tiltOne(el: HTMLElement, ry: number, rx: number, ms: number, easing: string, clear: boolean) {
        var prev = tiltState.get(el), ry0 = 0, rx0 = 0;
        if (!prev && !ry && !rx) return;
        if (prev && !clear && !prev.anim.onfinish && prev.anim.playState !== 'idle' && prev.ry1 === ry && prev.rx1 === rx) return;
        if (prev) {
            /* start where the running tween is now (its eased progress) */
            var p = prev.anim.effect ? prev.anim.effect.getComputedTiming().progress : null;
            if (p === null || p === undefined || !isFinite(p)) p = 1;
            ry0 = prev.ry0 + (prev.ry1 - prev.ry0) * p;
            rx0 = prev.rx0 + (prev.rx1 - prev.rx0) * p;
            try { prev.anim.cancel(); } catch (e) { }
        }
        if (clear && ((Math.abs(ry0) < 1e-4 && Math.abs(rx0) < 1e-4) || (typeof el.getClientRects === 'function' && !el.getClientRects().length))) {
            untrackTilt(el);
            return;
        }
        var anim: Animation | null = null;
        try {
            anim = el.animate(
                [{ transform: tiltTransform(ry0, rx0) }, { transform: tiltTransform(ry, rx) }],
                { duration: ms, easing: easing, fill: 'forwards', composite: 'add' }
            );
        } catch (e) { anim = null; }
        if (!anim) {
            untrackTilt(el);
            return;
        }
        trackTilt(el, { ry0: ry0, rx0: rx0, ry1: ry, rx1: rx, anim: anim });
        if (clear) {
            anim.onfinish = function () {
                var cur = tiltState.get(el);
                if (!cur || cur.anim !== anim) return;
                try { anim!.cancel(); } catch (e) { }
                untrackTilt(el);
            };
        }
    }
    function stepTilt() {
        tiltRaf = 0;
        if (!tiltOn) return;
        var now = tiltNow();
        if (tiltAt && now - tiltAt < 50) {
            tiltRaf = requestAnimationFrame(stepTilt);
            return;
        }
        var w = window.innerWidth, h = window.innerHeight;
        var nx = w > 0 && isFinite(w) && tiltHasPtr ? clampTilt(tiltX / w, 0, 1) : 0.5;
        var ny = h > 0 && isFinite(h) && tiltHasPtr ? clampTilt(tiltY / h, 0, 1) : 0.5;
        var ry = clampTilt((nx * 2 - 1) * TILT_MAX_DEG, -TILT_MAX_DEG, TILT_MAX_DEG);
        var rx = clampTilt((1 - ny * 2) * TILT_MAX_DEG, -TILT_MAX_DEG, TILT_MAX_DEG);
        if (Math.abs(ry) < 1e-9) ry = 0;
        if (Math.abs(rx) < 1e-9) rx = 0;
        // Reconcile changed targets even when pointer coordinates have not changed.
        // Healthy animations with the same destination are reused by tiltOne.
        if (tiltLastRy === tiltLastRy && Math.abs(ry - tiltLastRy) < 0.03 && Math.abs(rx - tiltLastRx) < 0.03) {
            ry = tiltLastRy; rx = tiltLastRx;
        }
        tiltAt = now;
        tiltLastRy = ry;
        tiltLastRx = rx;
        tiltTo(ry, rx, 2000, EXPO_OUT, false);
    }
    function onTiltMove(e: MouseEvent) {
        if (!e) return;
        var x = Number.isFinite(e.clientX) ? e.clientX : e.pageX - (typeof window.scrollX === 'number' ? window.scrollX : 0);
        var y = Number.isFinite(e.clientY) ? e.clientY : e.pageY - (typeof window.scrollY === 'number' ? window.scrollY : 0);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        tiltX = x;
        tiltY = y;
        tiltHasPtr = true;
        if (tiltRaf) return;
        tiltRaf = requestAnimationFrame(stepTilt);
    }
    function initTilt() {
        tiltOn = true;
        tiltAt = 0; tiltLastRy = NaN; tiltLastRx = NaN; tiltHasPtr = false;
        document.body.removeEventListener('mousemove', onTiltMove);
        document.body.addEventListener('mousemove', onTiltMove, { passive: true });
    }
    function stopTilt() {
        if (!tiltOn && !tiltActive.length) return; /* never touch the HUD transforms if tilt was not on */
        tiltOn = false;
        tiltAt = 0; tiltLastRy = NaN; tiltLastRx = NaN; tiltHasPtr = false;
        document.body.removeEventListener('mousemove', onTiltMove);
        if (tiltRaf) { cancelAnimationFrame(tiltRaf); tiltRaf = 0; }
        try {
            tiltTo(0, 0, 500, QUAD_OUT, true);
        } catch (e) { }
    }
    window._lmCore_app_visual_controls = true;
})();
