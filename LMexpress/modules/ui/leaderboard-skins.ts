// @ts-check
/* Leaderboard / Teamboard fake-skin report dispatchers.
 * Replaces 20 copy-pasted Leader11-20 & Teamer11-20 functions and the 20-line SkinBtnsPut()
 * from LMexpress.js (L1327-1546). Fixes the historical Leader10 typo for slot 10 -> Leader20.
 *
 * Depends on: _namespace.js
 */
(function () {
    'use strict';
    if (window._lmLeaderboardLoaded) return;
    window._lmLeaderboardLoaded = true;

    /** @type {LmModules} */
    var LM: LmModules = window.LM = window.LM || {};
    LM.ui = LM.ui || {};

    var SLOT_COUNT = 10;
    var FAKE_SKIN = 'https://www.legendmod.ml/LMexpress/assets/icons/iconfake1.png';

    /** The translated text of key (English when the language has none yet). @param {string} key @param {string[]} [args] */
    function text(key: string, args?: string[]): string {
        return typeof window.lmT === 'function' ? window.lmT(key, args) : key;
    }

    /** What a report did, shown to the clicker as a toast (success, or the reason it was not sent).
     * @param {LmFakeReportResult} result @param {string} nick @returns {LmFakeReportResult} */
    function tell(result: LmFakeReportResult, nick: string): LmFakeReportResult {
        var key = result === 'sent' ? 'lmx.ex.fakeReportSent' : result === 'empty' ? 'lmx.ex.fakeReportEmpty' :
            result === 'offline' ? 'lmx.ex.fakeReportOffline' : result === 'practice' ? 'lmx.ex.fakeReportPractice' : 'lmx.ex.fakeReportFailed';
        /* plain text: LM.ui.toast escapes it (the nick is a player's) */
        if (LM.ui && typeof LM.ui.toast === 'function') LM.ui.toast(result === 'sent' ? 'success' : 'warning', text(key, [nick]));
        return result;
    }

    /**
     * Report a player as a fake to the team: announces nick with the fake icon (iconfake1) as skin on the
     * team relay (opcode 20, the existing sendPlayerUpdate), then announces our own nick and skin again, so
     * teammates keep the fake icon on that nick but see us under our own name. Synchronous, no waiting.
     * Shows a toast: success, or why nothing was sent (empty nick, no team relay, practice arena).
     * @param {string} nick @returns {LmFakeReportResult}
     */
    function fakeSkinReport(nick: string): LmFakeReportResult {
        var name = typeof nick === 'string' ? nick : nick == null ? '' : String(nick);
        if (!name.trim()) return tell('empty', name);
        /* the profile object, with the *Before fields this function keeps on it (snez-relay reads skinURLBefore) */
        var oc = /** @type {LmProfileBefore} */ ((window.ogarcopythelb) as LmProfileBefore);
        var og = window.ogario;
        var app = window.application;
        if (!oc || !og || !app || typeof app.sendPlayerUpdate !== 'function') return tell('failed', name);
        /* sendPlayerUpdate's own gates, which returned without a word: the practice arena, no relay socket or no relay ID yet */
        if (window.LMPractice && window.LMPractice.on) return tell('practice', name);
        if (typeof app.isSocketOpen !== 'function' || !app.isSocketOpen() || !app.playerID) return tell('offline', name);

        oc.skinURLBefore     = oc.skinURL;
        oc.nickBefore        = oc.nick;
        oc.playerColorBefore = og.playerColor;
        oc.playBefore        = og.play;
        var ok = false;
        try {
            oc.nick        = name;
            oc.skinURL     = FAKE_SKIN;
            og.play        = true;
            /* a colour for the report (sendPlayerUpdate sends String(playerColor): 'true') */
            og.playerColor = 'true';

            app.sendServerJoin();
            /* the report itself goes to Delta's socket too, as on 2026-11-23; our own update after it to Agile only (#230) */
            app.sendPlayerUpdate(true);
            app.sendPlayerJoin();
            ok = true;
        } catch (e) {
            console.warn('[LM] fake report failed', e);
        } finally {
            oc.skinURL     = oc.skinURLBefore;
            oc.nick        = oc.nickBefore;
            /* our own identity again: the relay keeps the last opcode 20 of each player, and teammates showed us
             * under the reported nick with the fake icon until our next update (sent only when the relay asks) */
            og.playerColor = oc.playerColorBefore || 'true';
            try { app.sendPlayerUpdate(); } catch (e2) { console.warn('[LM] fake report: own update failed', e2); }
            og.playerColor = oc.playerColorBefore;
            og.play        = oc.playBefore;

            oc.skinURLBefore     = null;
            oc.nickBefore        = null;
            oc.playerColorBefore = null;
            oc.playBefore        = null;
        }
        return tell(ok ? 'sent' : 'failed', name);
    }

    /** @param {string} prefix @param {number} slot @returns {LmFakeReportResult} */
    function leaderSkinReport(prefix: string, slot: number): LmFakeReportResult {
        var val = $('#' + prefix + 'Input' + slot).val();
        return fakeSkinReport(val);
    }

    /** A report button for an input: a click listener (no inline onclick) that calls the public Leader/Teamer
     * global, so a script that replaced it still gets the click. @param {string} id @param {string} fnName
     * @param {string} prefix @param {number} slot */
    function reportButton(id: string, fnName: string, prefix: string, slot: number) {
        $('#' + id).remove();
        var btn = $('<button type="button" class="btn btn-info"><i class="fa fa-wpexplorer"></i></button>').attr('id', id);
        btn.on('click', function (e: { preventDefault(): void }) {
            e.preventDefault();
            var fn = window.lmWinGet(fnName);
            if (typeof fn === 'function') fn();
            else leaderSkinReport(prefix, slot);
        });
        return btn;
    }

    /** Inject skin-report explorer buttons next to LeaderboardInput1-10 and TeamboardInput1-10. */
    function SkinBtnsPut() {
        for (var i = 1; i <= SLOT_COUNT; i++) {
            var fnNum = i + 10; // 11..20 (slot 10 -> Leader20 / Teamer20)
            var lead = $('#LeaderboardInput' + i);
            if (lead.length) lead.after(reportButton('LeaderboardIconFake' + i, 'Leader' + fnNum, 'Leaderboard', i)); // i18n-ok: element id and global names
            var team = $('#TeamboardInput' + i);
            if (team.length) team.before(reportButton('TeamboardIconFake' + i, 'Teamer' + fnNum, 'Teamboard', i)); // i18n-ok: element id and global names
        }
    }

    for (var n = 1; n <= SLOT_COUNT; n++) {
        (function (slot) {
            var leaderName = 'Leader' + (slot + 10);
            var teamerName = 'Teamer' + (slot + 10);
            if (typeof window.lmWinGet(leaderName) !== 'function') {
                window.lmWinSet(leaderName, function () { leaderSkinReport('Leaderboard', slot); });
            }
            if (typeof window.lmWinGet(teamerName) !== 'function') {
                window.lmWinSet(teamerName, function () { leaderSkinReport('Teamboard', slot); });
            }
        })(n);
    }

    LM.ui.SLOT_COUNT       = SLOT_COUNT;
    LM.ui.fakeSkinReport   = fakeSkinReport;
    LM.ui.leaderSkinReport = leaderSkinReport;
    LM.ui.skinBtnsPut      = SkinBtnsPut;

    if (typeof window.fakeSkinReport !== 'function') window.fakeSkinReport = fakeSkinReport;
    if (typeof window.SkinBtnsPut !== 'function')    window.SkinBtnsPut    = SkinBtnsPut;
})();
