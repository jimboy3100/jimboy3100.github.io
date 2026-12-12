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
                /* the death's menu, of this kind of session and connection: hideMenu (a spawn, Spectate,
                 * a Play, a replay or Practice started), a connection replacement, or living controlled
                 * multibox unit drops it (#146 LM-B49 / RA-02-06) */
                var _lmSess = typeof window.lmSessionType === 'function' ? window.lmSessionType() : '';
                var _lmAutoLm = typeof legendmod !== 'undefined' ? legendmod : (typeof window !== 'undefined' ? window.legendmod : null);
                var _lmAutoSeq = _lmAutoLm ? (_lmAutoLm._connectSeq || 0) : 0;
                var _lmAutoSock = _lmAutoLm ? (_lmAutoLm.socket || null) : null;
                clearTimeout(/** @type {number | undefined} clearTimeout(null) does nothing */ ((this._lmAutoRespMenuT) as number | undefined));
                this._lmAutoRespMenuT = setTimeout(function () {
                    _lmApp._lmAutoRespAt = 0;
                    _lmApp._lmAutoRespMenuT = null;
                    if ((typeof window.lmSessionType === 'function' ? window.lmSessionType() : '') !== _lmSess) return;
                    var curLm = typeof legendmod !== 'undefined' ? legendmod : (typeof window !== 'undefined' ? window.legendmod : null);
                    if (curLm && ((curLm._connectSeq || 0) !== _lmAutoSeq || (curLm.socket || null) !== _lmAutoSock)) return;
                    if (typeof window.lmMbSteersLiving === 'function' && window.lmMbSteersLiving()) return;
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

            this._lmMenuRev = (this._lmMenuRev || 0) + 1;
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
            if (window.LMGamepad && typeof window.LMGamepad.cancelHolds === 'function') window.LMGamepad.cancelHolds();
        },
        hideMenu(value) {
            this._lmMenuRev = (this._lmMenuRev || 0) + 1;
            /* not for a spawn Replay Studio handles again to rebuild (lmReplayChatCut) */
            if (window._lmReplayQuiet) return;
            /* a death's menu auto-respawn put off (showMenu above) is not shown over what hid the menu since */
            if (this._lmAutoRespMenuT != null) {
                clearTimeout(/** @type {number} */ ((this._lmAutoRespMenuT) as number));
                this._lmAutoRespMenuT = null;
            }
            if (typeof this._lmCloseMbSlotMenu === 'function') this._lmCloseMbSlotMenu();
            this._lmMenuRev = (this._lmMenuRev || 0) + 1;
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
        _lmMenuVisibleNow() {
            return menuShown();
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
            /* the result of each string, kept (it depends on the string only): customSkinKey asks
             * this for the own skin URL of every skinned cell in every frame (the PixiJS packers,
             * Cell.draw, the teamboard), which ran the trim, the imgur page test and the https
             * rewrite per cell per frame. Bounded as _lmUrlKeys: strings up to 2048 characters,
             * emptied at 2000. */
            var memo = application._lmSkinUrlMemo || (application._lmSkinUrlMemo = new Map<string, string>());
            var known = memo.get(url);
            if (known !== undefined) return known;
            var raw = url, out: string;
            url = url.trim();
            if (!url) out = '';
            else {
                /* imgur page link (imgur.com/<id>) is an HTML page, not the image */
                var imgurPage = /^(?:https?:\/\/)?(?:www\.|m\.)?imgur\.com\/([a-zA-Z0-9]{5,8})\/?(?:[?#].*)?$/i.exec(url);
                /* giphy page or embed link (giphy.com/gifs/<slug>-<id>, giphy.com/gifs/<id>, giphy.com/embed/<id>)
                 * is an HTML page too: its mp4 (a video skin, lighter than the gif). Direct media links
                 * (media.giphy.com, i.giphy.com) are files already and stay as they are. */
                var giphyPage = imgurPage ? null : /^(?:https?:\/\/)?(?:www\.)?giphy\.com\/(?:gifs\/(?:[\w-]*-)?|embed\/)([a-zA-Z0-9]{6,40})\/?(?:[?#].*)?$/i.exec(url);
                if (imgurPage) out = 'https://i.imgur.com/' + imgurPage[1] + '.png';
                else if (giphyPage) out = 'https://media.giphy.com/media/' + giphyPage[1] + '/giphy.mp4';
                /* the scheme is matched case-insensitively and written lower case: "Https://x" and
                 * "HTTP://x" are links already, not hosts to prefix with https:// */
                else if (/^https?:\/\//i.test(url)) out = 'https://' + url.replace(/^https?:\/\//i, '');
                else if (/^data:/i.test(url)) out = url;
                else if (url.startsWith('//')) out = 'https:' + url;
                else if (url.includes('imgur.com') || url.includes('hizliresim.com')) out = 'https://' + url;
                else if (/^[a-zA-Z0-9]{5,12}(\.(png|jpg|jpeg|gif))?$/i.test(url)) out = 'https://i.imgur.com/' + url.split('.')[0] + '.png';
                else out = 'https://' + url;
                /* an old Legend Mod address (moved or deleted file, settings/theme-presets.js lmAssetAddress) */
                if (typeof lmAssetAddress === 'function') out = lmAssetAddress(out);
            }
            if (raw.length <= 2048) {
                if (memo.size >= 2000) memo.clear();
                memo.set(raw, out);
            }
            return out;
        },
    });

    /* EVT-5: the one menu-visibility detector. showMenu / hideMenu above are not the only writers:
     * own-cell-lifecycle, modules/ui/menu and app-respawn show or hide #overlays with jQuery directly,
     * so a MutationObserver on #overlays and #helloContainer (style / class) checks the menu after
     * each change and sends the menuVisibility hook once per real change. Mutations that change
     * nothing visible (the opacity steps of a fade) send nothing. Listeners: LMmobile, profile-sync,
     * economy-panel, i18n-bridge, server-browser (LmHookMap). It also holds the screen wake lock
     * (keepAwake below). */
    var lastShown: boolean | null = null;
    /* the menu is up (its effective visibility): #overlays is there, not display:none, and laid out
     * (LMmobile isMenuVisible), and the menu inside it, #helloContainer, is shown too. #197: MC's hideMenu
     * above (and a direct $('#helloContainer').hide()) hides only the menu inside and leaves #overlays laid
     * out: judged by #overlays alone the menu stayed "shown", so no menuVisibility was sent (no Hotkeys
     * cleanup, no wake lock). Display is read first, so a fade's opacity steps cost no layout read while
     * it is hidden. Also read by input-handlers.js (menu keyboard controls) and gamepad.js (Start) through
     * application._lmMenuVisibleNow. */
    function menuShown() {
        var ov = document.getElementById('overlays');
        if (!ov || ov.style.display === 'none') return false;
        var hc = document.getElementById('helloContainer');
        if (hc && hc !== ov && hc.style.display === 'none') return false;
        return ov.offsetParent !== null || ov.offsetHeight > 0;
    }
    function checkMenu() {
        if (lastShown === null) return;
        var shown = menuShown();
        if (shown === lastShown) return;
        lastShown = shown;
        if (window._lmHooks) window._lmHooks.emit('menuVisibility', { visible: shown });
        keepAwake(!shown);
    }
    /* The screen wake lock, on every device (it was LMmobile's alone): while the menu is hidden (playing,
     * spectating, Full Map, multibox or a gamepad with the mouse at rest) the screen does not dim or sleep;
     * released when the menu shows. The browser drops it while the tab is hidden: asked again when the tab
     * comes back (below). A refused request (no API, an iframe without the screen-wake-lock permission, a
     * battery saver) changes nothing. window._lmWakeLock: the lock held now. */
    var wakeAsk = 0;
    /** @param {boolean} on */
    function keepAwake(on: boolean) {
        var cur = window._lmWakeLock;
        if (!on) {
            wakeAsk++;
            if (cur) {
                window._lmWakeLock = null;
                try { cur.release(); } catch (e) { }
            }
            return;
        }
        if (cur && !cur.released) return;
        var wl = typeof navigator !== 'undefined' ? navigator.wakeLock : undefined;
        if (!wl || typeof wl.request !== 'function' || document.visibilityState !== 'visible') return;
        var ask = ++wakeAsk;
        wl.request('screen').then(function (s) {
            /* the menu came back (or a newer request was made) before it was granted: not kept */
            if (ask !== wakeAsk || menuShown()) {
                try { s.release(); } catch (e) { }
                return;
            }
            window._lmWakeLock = s;
        }).catch(function () { });
    }
    function startMenuWatch() {
        if (typeof MutationObserver === 'undefined') return;
        var ov = document.getElementById('overlays');
        if (!ov) return;
        var obs = new MutationObserver(checkMenu);
        var opts = { attributes: true, attributeFilter: ['style', 'class'] };
        obs.observe(ov, opts);
        /* MC's showMenu / hideMenu change #helloContainer, not #overlays */
        var hc = document.getElementById('helloContainer');
        if (hc && hc !== ov) obs.observe(hc, opts);
        lastShown = menuShown();
        /* a game that starts without the menu (auto join) keeps the screen on too */
        if (lastShown === false) keepAwake(true);
    }
    if (document.getElementById('overlays')) startMenuWatch();
    else document.addEventListener('DOMContentLoaded', startMenuWatch, { once: true });
    /* a change no observed attribute shows (an ancestor or a class elsewhere) is seen when the tab
     * comes back at the latest */
    /* the browser dropped the wake lock while the tab was hidden: asked again when it is back in a game */
    function wakeOnReturn() {
        if (document.visibilityState === 'visible' && lastShown === false) keepAwake(true);
    }
    document.addEventListener('visibilitychange', checkMenu);
    document.addEventListener('visibilitychange', wakeOnReturn);
    window._lmCore_app_menu_visibility = true;
})();
