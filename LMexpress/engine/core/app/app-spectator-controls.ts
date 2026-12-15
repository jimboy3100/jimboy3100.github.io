// @ts-check
/* app-spectator-controls.js — Leaderboard copy, spectator mode and pause (boardText, copyLb, changeSpectatorMode,
 * setPause: the one writer of application.pause / ogario.pause, which sends the pauseChange hook).
 * Moved unchanged out of LMexpress/engine/core/app/app-core.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-respawn.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        /* a board (leaderboard-positions, top5-pos) as text, one row per line: .text() ran the
         * rows together ("1. Alice2. Bob3. ..."). A row made only of other rows (the battle
         * royale lines) is split into them; line breaks inside a row become spaces. */
        boardText(id) {
            /** @type {string[]} */
            var rows: string[] = [];
            /** @param {Element} box */
            var add = function (box: Element) {
                for (var c = box.firstElementChild; c; c = c.nextElementSibling) {
                    var own = false;
                    for (var n = c.firstChild; n && !own; n = n.nextSibling) own = n.nodeType === 3 && /\S/.test(/** @type {string} */ ((n.nodeValue) as string)); /* a text node's value */
                    if (!own && c.tagName === 'SPAN' && c.firstElementChild && c.firstElementChild.tagName === 'SPAN') { add(c); continue; }
                    var s = String(c.textContent || '').replace(/\s*\n\s*/g, ' ').trim();
                    if (s) rows.push(s);
                }
            };
            var el = document.getElementById(id);
            if (el) add(el);
            return rows.join('\n');
        },
        copyLb() {
            /* the one clipboard write, LM.utils.copyText (modules/utils/clipboard.js, loaded before the
             * engine): the clipboard API, else a hidden textarea (it keeps the line breaks) */
            var copy = window.LM && window.LM.utils && window.LM.utils.copyText;
            if (typeof copy === 'function') copy(this.boardText('leaderboard-positions'));
        },
        changeSpectatorMode() {
            /* the in-game spectator when one is open (a multibox unit opened before it is spects[0]),
             * else the first connection as before */
            var list = typeof spects !== 'undefined' && spects ? spects : [];
            var sp0 = list[0];
            for (var _sm = 0; _sm < list.length; _sm++) {
                if (list[_sm] && !list[_sm].player && list[_sm].staticX == null) { sp0 = list[_sm]; break; }
            }
            /* nothing spectating (no spectator, a Full Map tile, a playing unit): change nothing; the
             * flag used to flip anyway and the next press, with a spectator open, did nothing */
            if (!sp0 || sp0.staticX != null || typeof sp0.sendFreeSpectate !== 'function' || (sp0.isSpectateEnabled !== true && sp0.isFreeSpectate !== true)) return;
            /* from the spectator's own mode (a spectator opened later starts following);
             * commit UI/follow flags only when the transport send succeeds. */
            if (sp0.sendFreeSpectate() === false) return;
            this.spectatorFollow = sp0.isFreeSpectate === true;
            ogario.spectatorFollow = this.spectatorFollow;
        },
        /* the one writer of application.pause / ogario.pause (event-driven EV-6). No argument toggles
         * (the R key, the phone's Pause button) and, as before, ends autoplay first; a boolean sets it
         * (a life end, autoplay turning on or off) and leaves autoplay alone. A set to the same value
         * does nothing; a change sends the pauseChange hook once. Returns whether the state changed. */
        setPause(on?: boolean) {
            if (on === undefined && window.autoPlay) {
                if (application) application.setAutoPlay()
            };
            var next = on === undefined ? !this.pause : !!on;
            if (next === !!this.pause && next === !!ogario.pause) return false;
            this.pause = next;
            ogario.pause = next;
            if (next) {
                ogario.resetTargetPosition();
            } else if (typeof this._lmTargetReapply === 'function') {
                /* #228: the live teammate target's point again (the pause held its own) */
                this._lmTargetReapply();
            }
            this._lmSyncPauseHud();
            var H = window._lmHooks;
            if (H && H.has('pauseChange')) H.emit('pauseChange', { on: next });
            return true;
        },
        /* #266 FX-INPUT-11: the one writer of #pause-hud. Notes from others come here (_lmPauseHudNote): Auto Play's
         * note (autoplay.js, 'AI' when it starts), the anti-beat note (anti.js, 3 s), the replay's hide (until the next
         * change). Shown: Auto Play's note while it plays (also over Pause), else "Pause" while paused, else "No focus"
         * while the window lost the focus during play (_lmWindowBlur, the blur and focus listeners below), else hidden.
         * The anti-beat note stands in for the text shown for its 3 s. */
        _lmPauseHudNote(kind, text) {
            var el = typeof $ === 'function' ? $('#pause-hud') : null;
            if (!el || !el.length) return;
            if (kind === 'hide') { el.hide(); return; }
            if (kind === 'auto') {
                /* the note's html (lmT's text, names escaped by autoplay.js) */
                this._lmPauseAuto = text || '';
                if (window.autoPlay && !this._lmPauseBeat) el.html(this._lmPauseAuto);
                return;
            }
            var app = this;
            this._lmPauseBeat = text || '';
            el.text(this._lmPauseBeat);
            if (this._lmPauseBeatT) clearTimeout(this._lmPauseBeatT);
            this._lmPauseBeatT = setTimeout(function () {
                app._lmPauseBeatT = null;
                app._lmPauseBeat = '';
                app._lmSyncPauseHud();
            }, 3000);
        },
        _lmSyncPauseHud() {
            var el = typeof $ === 'function' ? $('#pause-hud') : null;
            if (!el || !el.length) return;
            if (window.autoPlay) {
                if (!this._lmPauseBeat) el.html(this._lmPauseAuto || 'AI');
                el.show();
                return;
            }
            this._lmPauseAuto = '';
            if (this._lmPauseBeat) {
                /* the anti-beat note's 3 s: only whether it shows changes */
                var lm0 = window.legendmod;
                if (this.pause || (this._lmWindowBlur && lm0 && (lm0.play || lm0.multiBoxPlayerExists))) el.show(); else el.hide();
                return;
            }
            if (this.pause) {
                if (typeof lmT === 'function') el.text(lmT('settings.pause'));
                el.show();
                return;
            }
            var lm = window.legendmod;
            var playing = !!(lm && (lm.play || lm.multiBoxPlayerExists));
            if (this._lmWindowBlur && playing) {
                el.text(typeof lmT === 'function' ? lmT('settings.noFocus') : 'NO' + ' FOCUS');
                el.show();
            } else {
                if (typeof lmT === 'function') el.text(lmT('settings.pause'));
                el.hide();
            }
        },
    });
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('blur', function (e) {
            if (e && e.target && e.target !== window) return;
            application._lmWindowBlur = true;
            application._lmSyncPauseHud();
        });
        window.addEventListener('focus', function (e) {
            if (e && e.target && e.target !== window) return;
            application._lmWindowBlur = false;
            application._lmSyncPauseHud();
            if (window.legendmod && typeof window.legendmod.getCursorPosition === 'function') {
                window.legendmod.getCursorPosition();
            }
        });
    }
    window._lmCore_app_spectator_controls = true;
})();
