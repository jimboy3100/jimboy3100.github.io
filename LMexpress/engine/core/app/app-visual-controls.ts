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
        /* Layout readers need the base HUD rectangle, not its temporary visual tilt. */
        _lmHudBaseRect(el: Element): DOMRect {
            if (!tiltState.size) return el.getBoundingClientRect();
            var suspended: Array<{ effect: KeyframeEffect; target: Element }> = [];
            try {
                tiltState.forEach(function (state, target) {
                    var effect = state.anim.effect as KeyframeEffect | null;
                    if (effect && effect.target === target && (target === el || target.contains(el))) {
                        suspended.push({ effect: effect, target: target });
                        effect.target = null;
                    }
                });
                return el.getBoundingClientRect();
            } finally {
                for (var i = 0; i < suspended.length; i++) suspended[i].effect.target = suspended[i].target;
            }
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

    /* #302: keep the panel's own anchor and scale. The former negative Z origin with CSS
     * perspective magnified even a neutral HUD fivefold. An orthographic additive rotation
     * avoids vertical perspective expansion into the clock or minimap rows, preserves the
     * underlying 2D transform, and needs no origin animation or layout reads on mousemove.
     * Retarget at most every 50 ms; only this owner's animations are retired on replacement/off. */
    var TILT_SEL = '#leaderboard-hud, #top5-hud, #minimap-hud, #time-hud, #stats-hud';
    var EXPO_OUT = 'cubic-bezier(0.19, 1, 0.22, 1)', QUAD_OUT = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)';
    var tiltState = new Map<HTMLElement, { ry0: number; rx0: number; ry1: number; rx1: number; anim: Animation }>();
    var tiltRaf = 0, tiltX = 0, tiltY = 0, tiltOn = false, tiltAt = 0, tiltLastRy = NaN, tiltLastRx = NaN;
    function tiltNow() {
        return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
    }
    function tiltTransform(ry: number, rx: number) {
        return 'rotateY(' + ry + 'deg) rotateX(' + rx + 'deg)';
    }
    function tiltTo(ry: number, rx: number, ms: number, easing: string, clear: boolean) {
        tiltState.forEach(function (state, el) {
            if (!el.isConnected) { state.anim.cancel(); tiltState.delete(el); }
            else if (clear) {
                try { tiltOne(el, ry, rx, ms, easing, true); } catch (e) { state.anim.cancel(); tiltState.delete(el); }
            }
        });
        if (clear) return;
        var els = document.querySelectorAll<HTMLElement>(TILT_SEL);
        for (var i = 0; i < els.length; i++) {
            var el = els[i];
            if (!el || typeof el.animate !== 'function') continue;
            try { tiltOne(el, ry, rx, ms, easing, false); } catch (e) {
                var failed = tiltState.get(el);
                if (failed) { failed.anim.cancel(); tiltState.delete(el); }
            }
        }
    }
    function tiltOne(el: HTMLElement, ry: number, rx: number, ms: number, easing: string, clear: boolean) {
        var prev = tiltState.get(el), ry0 = 0, rx0 = 0;
        if (!prev && ry === 0 && rx === 0) return;
        if (prev && !clear && prev.ry1 === ry && prev.rx1 === rx && !prev.anim.onfinish) return;
        if (prev) {
            /* start where the running tween is now (its eased progress) */
            var p = prev.anim.effect ? prev.anim.effect.getComputedTiming().progress : null;
            if (p === null || p === undefined) p = 1;
            ry0 = prev.ry0 + (prev.ry1 - prev.ry0) * p;
            rx0 = prev.rx0 + (prev.rx1 - prev.rx0) * p;
            prev.anim.cancel();
        }
        var anim = el.animate([{ transform: tiltTransform(ry0, rx0) }, { transform: tiltTransform(ry, rx) }], { duration: ms, easing: easing, fill: 'forwards', composite: 'add' });
        tiltState.set(el, { ry0: ry0, rx0: rx0, ry1: ry, rx1: rx, anim: anim });
        if (clear) {
            anim.onfinish = function () {
                var cur = tiltState.get(el);
                if (!cur || cur.anim !== anim) return;
                anim.cancel();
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
        var ry = isFinite(tiltX) ? 3 * Math.max(-1, Math.min(1, 2 * tiltX / w - 1)) : 0;
        var rx = isFinite(tiltY) ? -3 * Math.max(-1, Math.min(1, 2 * tiltY / h - 1)) : 0;
        if (tiltLastRy === tiltLastRy && Math.abs(ry - tiltLastRy) < 0.03 && Math.abs(rx - tiltLastRx) < 0.03) {
            ry = tiltLastRy; rx = tiltLastRx;
        }
        tiltAt = now;
        tiltLastRy = ry;
        tiltLastRx = rx;
        tiltTo(ry, rx, 2000, EXPO_OUT, false);
    }
    function onTiltMove(e: MouseEvent) {
        tiltX = e.clientX;
        tiltY = e.clientY;
        if (tiltRaf) return;
        tiltRaf = requestAnimationFrame(stepTilt);
    }
    function initTilt() {
        if (tiltOn) return;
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
