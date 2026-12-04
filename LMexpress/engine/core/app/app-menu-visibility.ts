// @ts-check
/* app-menu-visibility.js — Menu visibility and the skin URL check (showMenu, hideMenu, escapeHTML, checkSkinURL).
 * Moved unchanged out of LMexpress/engine/core/app/app-core.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-chat-state.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        /* ─── §4.5 Menu & Settings ─── */
        showMenu(value) {
            /* not for a death Replay Studio handles again to rebuild (lmReplayChatCut) */
            if (window._lmReplayQuiet) return;
            /* auto-respawn just pressed Play: the death handlers' showMenu(300) faded the menu
            * back in over the respawn (for the whole captcha / round trip). Skip it; if the
            * respawn did not happen within 3 s, show the menu after all. */
            if (defaultmapsettings.autoResp && this._lmAutoRespAt && Date.now() - this._lmAutoRespAt < 1000 && !ogario.play) {
                var _lmApp = this;
                clearTimeout(/** @type {number | undefined} clearTimeout(null) does nothing */ ((this._lmAutoRespMenuT) as number | undefined));
                this._lmAutoRespMenuT = setTimeout(function () {
                    _lmApp._lmAutoRespAt = 0;
                    if (!ogario.play) _lmApp.showMenu(value);
                }, 3000);
                return;
            }
            /*
             * ============================================================
             * EXPANDING LAND CINEMATIC LOCK
             * ============================================================
             *
             * While a 600 ms death absorption, particle burst or screen
             * shake is playing, showMenu() MUST NOT interrupt the canvas by
             * prematurely fading in overlays or statistics.
             */
            if (
                typeof legendmod !==
                    'undefined' &&
                legendmod &&
                _isExpandingLandClient(
                    legendmod
                ) &&
                Number(
                    window
                        ._elDeathUiLockedUntil
                ) >
                    Date.now()
            ) {
                console.log(
                    '[EL DEATH] showMenu() ignored during cinematic window'
                );

                return;
            }

            if (window.MC && window.MC.showNickDialog) {
                $('.ogario-menu').show();

                if (!ogario.play && this.agarStatsAfterDeath()) {
                    $('#stats').show();
                }
                window.MC.showNickDialog(300);
                if ($('#oferwallContainer').is(':visible')) window.closeOfferwall();
                if ($('#videoContainer').is(':visible')) window.closeVideoContainer();
                return;
            }
            if (value) {
                $('#overlays').fadeIn(value);
            } else {
                $('#overlays').show();
            }
            $('#helloContainer').show();
        },
        hideMenu(value) {
            /* not for a spawn Replay Studio handles again to rebuild (lmReplayChatCut) */
            if (window._lmReplayQuiet) return;
            if (typeof this._lmCloseMbSlotMenu === 'function') this._lmCloseMbSlotMenu();
            if (window.MC && window.MC.showNickDialog) {
                $('.ogario-menu').hide();
                $('#helloContainer').hide();
                return;
            }
            if (value) {
                $('#overlays').fadeOut(value);
            } else {
                $('#overlays').hide();
            }
            $('#helloContainer').hide();
        },
        escapeHTML: function (string) {
            return String(string).replace(/[&<>"'\/]/g, function (event) {
                /* one of the characters the pattern matches */
                return escapeChar[/** @type {keyof typeof escapeChar} */ ((event) as keyof typeof escapeChar)];
            });
        },
        /* url: any value; its union type (unknown is none) lets url = url.trim() narrow to a string */
        /** @param {string | number | boolean | bigint | symbol | object | null | undefined} url */
        checkSkinURL: function (url: string | number | boolean | bigint | symbol | object | null | undefined) {
            if (!url || typeof url !== 'string') return '';
            url = url.trim();
            if (!url) return '';
            /* imgur page link (imgur.com/<id>) is an HTML page, not the image */
            var imgurPage = /^(?:https?:\/\/)?(?:www\.|m\.)?imgur\.com\/([a-zA-Z0-9]{5,8})\/?(?:[?#].*)?$/i.exec(url);
            if (imgurPage) return 'https://i.imgur.com/' + imgurPage[1] + '.png';
            if (url.startsWith('http://')) return url.replace('http://', 'https://');
            if (url.startsWith('https://') || url.startsWith('data:')) return url;
            if (url.startsWith('//')) return 'https:' + url;
            if (url.includes('imgur.com') || url.includes('hizliresim.com')) return 'https://' + url;
            if (/^[a-zA-Z0-9]{5,12}(\.(png|jpg|jpeg|gif))?$/i.test(url)) {
                var hash = url.split('.')[0];
                return 'https://i.imgur.com/' + hash + '.png';
            }
            return 'https://' + url;
        },
    });
    window._lmCore_app_menu_visibility = true;
})();
