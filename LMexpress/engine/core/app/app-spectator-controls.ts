// @ts-check
/* app-spectator-controls.js — Leaderboard copy, spectator mode and pause (boardText, copyLb, changeSpectatorMode,
 * setPause).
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
            /* a textarea keeps the line breaks (an input drops them) */
            var input = $('<textarea style="position:fixed;left:-9999px;top:0;">');
            $('body').append(input);
            input.val(this.boardText('leaderboard-positions')).select();
            try {
                document.execCommand('copy');
            } catch (ogarcopierlbcather) { }
            input.remove();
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
             * turning it off must leave free spectate too (the unit kept following the cursor) */
            this.spectatorFollow = sp0.isFreeSpectate !== true;
            ogario.spectatorFollow = this.spectatorFollow;
            sp0.sendFreeSpectate();
        },
        setPause() {
            if (window.autoPlay) {
                if (application) application.setAutoPlay()
            };
            this.pause = !this.pause;
            ogario.pause = this.pause;
            if (this.pause) {
                ogario.resetTargetPosition();
                $('#pause-hud').show();
            } else {
                $('#pause-hud').hide();
            }
        },
    });
    window._lmCore_app_spectator_controls = true;
})();
