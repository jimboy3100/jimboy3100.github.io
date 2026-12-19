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
        /* mode 'death': the Expanding Land death screen: the menu on its main panel (and agar.io's stats when
         * agarStatsAfterDeath), without MC's nick dialog, which hides and shows the panels and the stats on its own
         * (#266 FX-WORLD-25) */
        /* mode 'user' (#270 RESP-08): the player asked for the menu (Escape, the gamepad's Start, the phone's menu
         * button, LM.ui.showMenu): shown at once. Neither auto-respawn's put-off nor the death lock holds it, so a
         * spawn or a living unit cannot drop it with the automatic death menu. */
        showMenu(value, mode?: 'death' | 'death-normal' | 'user') {
            /* not for a death Replay Studio handles again to rebuild (lmReplayChatCut) */
            if (window._lmReplayQuiet) return;
            var _lmApp = this;
            var byUser = mode === 'user';
            /* auto-respawn just pressed Play (_lmMenuAwaitRespawn): the death handlers' showMenu(300) faded the
             * menu back in over the respawn (for the whole captcha / round trip). Put off; if the respawn did
             * not happen within 3 s, the menu is shown after all. */
            if (!byUser && defaultmapsettings.autoResp && this._lmAutoRespAt && Date.now() - this._lmAutoRespAt < 1000 && !ogario.play) {
                pending.defer(3000, function () { _lmApp.showMenu(value, mode); });
                return;
            }
            /* EXPANDING LAND CINEMATIC LOCK: while a 600 ms death absorption, particle burst or screen shake
             * plays, the menu does not fade in over the canvas. The show waits for the lock's end (it was
             * dropped, and its callers set their own timers to ask again). */
            var lm = lmNow();
            var lockLeft = !byUser && lm && _isExpandingLandClient(lm) ? (Number(window._elDeathUiLockedUntil) || 0) - Date.now() : 0;
            if (lockLeft > 0) {
                pending.defer(lockLeft + 10, function () { _lmApp.showMenu(value, mode); });
                return;
            }

            // Only a death-owned menu may be held by the result card.
            var dying = mode === 'death' || mode === 'death-normal';
            if (dying && (ogario.play || (typeof lmMbLiving === 'function' && lmMbLiving()) ||
                (typeof window.lmMbSteersLiving === 'function' && window.lmMbSteersLiving()))) {
                deathMenu = null;
                pending.cancel();
                return;
            }
            if (dying && lm) {
                if (!deathMenuCurrent(deathMenu)) {
                    deathMenu = { conn: lm, seq: lm._connectSeq || 0, socket: lm.socket, life: +lm._lmLife || 0,
                        session: sessionNow(), rev: this._lmMenuRev || 0, value: value, mode: mode as 'death' | 'death-normal',
                        waited: false, card: null };
                }
                deathMenu.value = value;
                deathMenu.mode = mode as 'death' | 'death-normal';
                if (lm._lmGameOverCard && lm._lmGameOverCard.isCurrent() && this._lmGameOverMenuHold(lm._lmGameOverCard)) return;
                // Stats and the last-cell removal can arrive in either order.
                // A missing result packet must never strand the player.
                if (!deathMenu.waited && (defaultmapsettings.gameOverStats || window._forceGameOverStats)) {
                    deathMenu.waited = true;
                    pending.defer(500, function () { _lmApp.showMenu(value, mode); });
                    return;
                }
            } else deathMenu = null;
            this._lmMenuRev = (this._lmMenuRev || 0) + 1;
            if (deathMenu) deathMenu.rev = this._lmMenuRev;
            if (byUser) pending.cancel();
            if (mode === 'death') {
                $('#overlays').stop(true, true).show();
                $('#helloContainer').stop(true, true).show();
                $('.ogario-menu').show();
                $('.menu-panel').hide();
                $('#main-panel').stop(true, true).show();
                if (this.agarStatsAfterDeath()) $('#stats').stop(true, true).show();
                if (window.LMGamepad && typeof window.LMGamepad.cancelHolds === 'function') window.LMGamepad.cancelHolds();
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
            if (window.LMGamepad && typeof window.LMGamepad.cancelHolds === 'function') window.LMGamepad.cancelHolds();
        },
        hideMenu(value) {
            this._lmMenuRev = (this._lmMenuRev || 0) + 1;
            /* not for a spawn Replay Studio handles again to rebuild (lmReplayChatCut) */
            if (window._lmReplayQuiet) return;
            /* a show put off (showMenu above) is not made over what hid the menu since */
            pending.cancel();
            deathMenu = null;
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
        /* drops a show put off (showMenu above) without hiding the menu: a session flushed */
        _lmMenuCancelPending() {
            pending.cancel();
            deathMenu = null;
        },
        _lmGameOverMenuPending(): boolean { return deathMenuCurrent(deathMenu) && !!deathMenu.card; },
        _lmGameOverMenuHold(card: LmGameOverCardControl): boolean {
            if (!deathMenuCurrent(deathMenu) || deathMenu.conn._lmGameOverCard !== card || !card.isCurrent()) return false;
            pending.cancel();
            deathMenu.card = card;
            deathMenu.waited = true;
            $('#helloContainer').stop(true, true).hide();
            $('#overlays').stop(true, true).hide();
            return true;
        },
        _lmGameOverMenuRelease(card: LmGameOverCardControl, reopen: boolean): void {
            if (!deathMenu || deathMenu.card !== card) return;
            var req = deathMenu;
            deathMenu = null;
            if (!reopen || !deathMenuCurrent(req) || window._lmReplayQuiet || this._lmQuickReq) return;
            req.card = null;
            deathMenu = req;
            this.showMenu(req.value, req.mode);
        },
        /* auto-respawn pressed Play for a death (autoResp): the death handlers' showMenu right after it waits for
         * the respawn (showMenu above); hide: the menu goes now (not for a background respawn beside multibox units) */
        _lmMenuAwaitRespawn(hide: boolean) {
            this._lmAutoRespAt = Date.now();
            deathMenu = null;
            pending.cancel();
            if (hide) $('#overlays').stop().hide();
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
                /* a link over 2048 characters is no skin address (a hostile player's oversized URL would be
                 * kept in the maps, the caches and the failure memos, and requested); data: pictures are the own skin's */
                if (out.length > 2048 && !/^data:/i.test(out)) out = '';
            }
            if (raw.length <= 2048) {
                if (memo.size >= 2000) memo.clear();
                memo.set(raw, out);
            }
            return out;
        },
    });

    function lmNow(): LmConnection | null {
        return typeof legendmod !== 'undefined' ? legendmod : (typeof window !== 'undefined' ? window.legendmod : null);
    }
    function sessionNow(): string {
        return typeof window.lmSessionType === 'function' ? window.lmSessionType() : '';
    }
    /* #266 FX-UI-01 / FX-UI-02: the one put-off show of the menu, owned here: the death menu auto-respawn put off
     * (a showMenu within 1 s of autoResp, shown 3 s later if the player is still dead) and a show asked during the
     * Expanding Land death UI lock (shown when the lock ends). It belongs to the session and the connection it was
     * asked in: a session of another kind, a replaced connection or a living controlled multibox unit drops it
     * (#146 LM-B49 / RA-02-06), a player alive again too; so do any hideMenu (a spawn, Spectate, a Play, a replay
     * or Practice started), a newer put-off show and application._lmMenuCancelPending(). */
    /* #270 RESP-08: also the life it was asked in (a life that started and ended meanwhile on the same connection) and
     * the menu's revision (application._lmMenuRev: any showMenu / hideMenu made since decided the menu already) */
    class LmMenuPending {
        private timer: ReturnType<typeof setTimeout> | null = null;
        defer(ms: number, show: () => void): void {
            this.cancel();
            var self = this, sess = sessionNow(), lm = lmNow();
            var seq = lm ? (lm._connectSeq || 0) : 0, sock = lm ? (lm.socket || null) : null;
            var life = lm ? (+lm._lmLife || 0) : 0, rev = application._lmMenuRev || 0;
            this.timer = setTimeout(function () {
                self.timer = null;
                if (sessionNow() !== sess || (application._lmMenuRev || 0) !== rev) return;
                var cur = lmNow();
                if (cur && ((cur._connectSeq || 0) !== seq || (cur.socket || null) !== sock || (+cur._lmLife || 0) !== life)) return;
                if (typeof window.lmMbSteersLiving === 'function' && window.lmMbSteersLiving()) return;
                if (!ogario.play) show();
            }, ms);
        }
        cancel(): void {
            if (this.timer == null) return;
            clearTimeout(this.timer);
            this.timer = null;
        }
    }
    var pending = new LmMenuPending();
    type LmDeathMenuRequest = { conn: LmConnection; seq: number; socket: LmConnection['socket']; life: number;
        session: string; rev: number; value: number | undefined; mode: 'death' | 'death-normal';
        waited: boolean; card: LmGameOverCardControl | null };
    var deathMenu: LmDeathMenuRequest | null = null;
    function deathMenuCurrent(req: LmDeathMenuRequest | null): req is LmDeathMenuRequest {
        return !!req && req.conn === lmNow() && req.seq === (req.conn._connectSeq || 0) &&
            req.socket === req.conn.socket && req.life === (+req.conn._lmLife || 0) &&
            req.session === sessionNow() && req.rev === (application._lmMenuRev || 0) && !ogario.play &&
            !(typeof window.lmMbSteersLiving === 'function' && window.lmMbSteersLiving()) &&
            (typeof lmMbLiving !== 'function' || !lmMbLiving());
    }

    /* EVT-5: the one menu-visibility detector. Legend Mod shows and hides the menu through showMenu / hideMenu
     * above (#266 FX-UI-01: modules/ui/menu, auto-respawn and the death screens too), but writers outside it
     * remain: agar.io's own menu code (MC), the page's userscripts and the fades' last step (jQuery sets
     * display:none at the end of fadeOut), so a MutationObserver on #overlays and #helloContainer (style / class) checks the menu after
     * each change and sends the menuVisibility hook once per real change. Mutations that change
     * nothing visible (the opacity steps of a fade) send nothing. Listeners: LMmobile, profile-sync,
     * economy-panel, i18n-bridge, server-browser (LmHookMap). It also holds the screen wake lock
     * (keepAwake below). */
    var lastShown: boolean | null = null;
    /* #253 A6-06: the one 5 s clock of the menu's views (the profile tab sync, the economy countdown; each had its
     * own interval, started and stopped by its own menuVisibility listener, and the profile read the economy's
     * interval id to know the economy redraws itself). One interval while the menu is shown (or not known yet)
     * and a view is subscribed; a view's throw does not stop the others. A view checks its own guards (a hidden
     * tab, the menu) in its tick, as before. window.lmMenuClock */
    class LmMenuClock implements LmMenuClockApi {
        private readonly subs: Record<string, () => void> = {};
        private names: string[] = [];
        private timer: ReturnType<typeof setInterval> | 0 = 0;
        every(name: string, tick: () => void): void {
            if (this.names.indexOf(name) < 0) this.names.push(name);
            this.subs[name] = tick;
            this.sync();
        }
        has(name: string): boolean { return this.names.indexOf(name) >= 0; }
        running(): boolean { return !!this.timer; }
        /* checkMenu below: the menu was shown or hidden */
        sync(): void {
            var want = lastShown !== false && this.names.length > 0;
            if (want && !this.timer) {
                var self = this;
                this.timer = setInterval(function () { self.tick(); }, 5000);
            } else if (!want && this.timer) {
                clearInterval(this.timer);
                this.timer = 0;
            }
        }
        private tick(): void {
            var names = this.names.slice();
            for (var i = 0; i < names.length; i++) {
                var f = this.subs[names[i]!];
                if (f) { try { f(); } catch (e) { } }
            }
        }
    }
    var menuClock = window.lmMenuClock = window.lmMenuClock || new LmMenuClock();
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
        menuClock.sync();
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
        menuClock.sync();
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
