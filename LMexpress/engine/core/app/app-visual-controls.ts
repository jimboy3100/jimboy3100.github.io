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

    /* The 3D HUD tilt (setTweenMaxEffect; below the merge call, which must open the file). The
     * mousemove listener is added once and throttled to one tween per animation frame; the canvas fills the window, so the window size is used instead of
     * reading the canvas size (a forced layout) on every mousemove. Web Animations API with the values
     * of the former TweenMax calls: perspective 500, origin "center center -400", 2 s Expo.easeOut
     * toward the mouse and 0.5 s back to flat (TweenLite's default ease, Power1.easeOut). The rotation
     * is added on top of the HUD's own transform (its hudScale scale); the origin is a second, replacing
     * animation, since added origins would sum. The stop tween cancels both at its end, so the HUD's own
     * transform and origin come back. Without element.animate there is no tilt and nothing throws. */
    var TILT_SEL = '#leaderboard-hud, #top5-hud, #minimap-hud, #time-hud, #stats-hud';
    var TILT_ORIGIN = '50% 50% -400px';
    var EXPO_OUT = 'cubic-bezier(0.19, 1, 0.22, 1)', QUAD_OUT = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)';
    var tiltState = new WeakMap<Element, { ry0: number; rx0: number; ry1: number; rx1: number; anim: Animation; origin: Animation }>();
    var tiltRaf = 0, tiltX = 0, tiltY = 0, tiltOn = false, tiltAt = 0, tiltLastRy = NaN, tiltLastRx = NaN;
    function tiltNow() {
        return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
    }
    function tiltTransform(ry: number, rx: number) {
        return 'perspective(500px) rotateY(' + ry + 'deg) rotateX(' + rx + 'deg)';
    }
    function tiltTo(ry: number, rx: number, ms: number, easing: string, clear: boolean) {
        var els = document.querySelectorAll<HTMLElement>(TILT_SEL);
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if (!el || typeof el.animate !== 'function') return;
            tiltOne(el, ry, rx, ms, easing, clear);
        }
    }
    function tiltOne(el: HTMLElement, ry: number, rx: number, ms: number, easing: string, clear: boolean) {
        var prev = tiltState.get(el), ry0 = 0, rx0 = 0;
        var origin = prev && !clear && prev.origin ? prev.origin : null;
        if (prev) {
            /* start where the running tween is now (its eased progress) */
            var p = prev.anim.effect ? prev.anim.effect.getComputedTiming().progress : null;
            if (p === null || p === undefined) p = 1;
            ry0 = prev.ry0 + (prev.ry1 - prev.ry0) * p;
            rx0 = prev.rx0 + (prev.rx1 - prev.rx0) * p;
            prev.anim.cancel();
            if (!origin && prev.origin) prev.origin.cancel();
        }
        var anim = el.animate([{ transform: tiltTransform(ry0, rx0) }, { transform: tiltTransform(ry, rx) }], { duration: ms, easing: easing, fill: 'forwards', composite: 'add' });
        if (!origin) origin = el.animate([{ transformOrigin: TILT_ORIGIN }, { transformOrigin: TILT_ORIGIN }], { duration: ms, fill: 'forwards' });
        tiltState.set(el, { ry0: ry0, rx0: rx0, ry1: ry, rx1: rx, anim: anim, origin: origin });
        if (clear) {
            anim.onfinish = function () {
                var cur = tiltState.get(el);
                if (!cur || cur.anim !== anim) return;
                anim.cancel();
                origin!.cancel();
                tiltState.delete(el);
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
        var w = window.innerWidth || 1, h = window.innerHeight || 1;
        var ry = 0.03 * (tiltX / w * 100 - 100);
        var rx = -0.03 * (tiltY / h * 100 - 100);
        if (tiltLastRy === tiltLastRy && Math.abs(ry - tiltLastRy) < 0.03 && Math.abs(rx - tiltLastRx) < 0.03) return;
        tiltAt = now;
        tiltLastRy = ry;
        tiltLastRx = rx;
        tiltTo(ry, rx, 2000, EXPO_OUT, false);
    }
    function onTiltMove(e: MouseEvent) {
        tiltX = e.pageX;
        tiltY = e.pageY;
        if (tiltRaf) return;
        tiltRaf = requestAnimationFrame(stepTilt);
    }
    function initTilt() {
        tiltOn = true;
        tiltAt = 0; tiltLastRy = NaN; tiltLastRx = NaN;
        document.body.removeEventListener('mousemove', onTiltMove);
        document.body.addEventListener('mousemove', onTiltMove, { passive: true });
    }
    function stopTilt() {
        if (!tiltOn) return; /* never touch the HUD transforms if tilt was not on */
        tiltOn = false;
        tiltAt = 0; tiltLastRy = NaN; tiltLastRx = NaN;
        document.body.removeEventListener('mousemove', onTiltMove);
        if (tiltRaf) { cancelAnimationFrame(tiltRaf); tiltRaf = 0; }
        try {
            tiltTo(0, 0, 500, QUAD_OUT, true);
        } catch (e) { }
    }
    window._lmCore_app_visual_controls = true;
})();
