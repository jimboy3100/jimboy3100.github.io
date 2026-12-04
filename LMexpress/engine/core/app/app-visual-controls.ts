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
            /* Called on every connect: act only when the setting changed, or restore()
             * also removed fillText hooks installed later (Edit game names). */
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
        setBlockPopups() {
            if (this.protocolMode) {
                $('#block-warn').hide();
                return;
            }
            if (defaultmapsettings.blockPopups) {
                this.blockPopups();
            } else {
                this.unblockPopups();
            }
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
    window._lmCore_app_visual_controls = true;
})();
