// @ts-check
/* Legend Mod — Challenges, Achievements & Expanding Land Daily Challenges Modal.
 *
 * Exposes on LM.economy + window.* globals:
 *   _lmChallengePresentation, _lmGetChallengePresentation,
 *   _lmFormatChallengeValue, _lmFormatChallengeGoal,
 *   _lmBuildDailyChallengesSection, showChallengesModal
 */
(function () {
    'use strict';
    if (window._lmChallengesLoaded) return;
    window._lmChallengesLoaded = true;

    /* window.LM, and this file's namespace made here (Object.assign: LmModules with LM.economy present); the
     * theme/ui/auth/utils owners load before this file in every loader list that has it, their members are checked */
    var LM = Object.assign(window.LM = window.LM || {}, { economy: window.LM.economy || {} });

    var _ur = window._lmUR || String;
    var _lmUE = window._lmUE || String;
    var _esc = function (s: unknown): string { var e = LM.utils && LM.utils.escapeHtml; return typeof e === "function" ? e(s) : String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;'); }; /* owner: utils/html-escape.js */

    window._lmChallengePresentation = {
        normal_cells_eaten: { icon: '\uD83D\uDFE2', title: 'cellsEaten',               subtitle: 'lmx.ui.chCellsEatenSub' },
        time_total:         { icon: '\u23F1\uFE0F', title: 'agario.page_survival_time', subtitle: 'lmx.ui.chSurvivalSub' },
        final_level:        { icon: '\u2B50',       title: 'lmx.ui.chFinalLevel',      subtitle: 'lmx.ui.chFinalLevelSub' },
        top_position:       { icon: '\uD83D\uDC51', title: 'lmx.ui.chBestPos',         subtitle: 'lmx.ui.chBestPosSub' },
        game_ended:         { icon: '\uD83C\uDFC1', title: 'lmx.ui.chFinishGame',      subtitle: 'lmx.ui.chFinishGameSub' },
        final_position:     { icon: '\uD83C\uDFC6', title: 'finalPosition',            subtitle: 'lmx.ui.chFinalPosSub' }
    };

    /** @param {string | null | undefined} type a challenge type @returns {{ icon: string, title: string, subtitle: string }} HTML texts */
    window._lmGetChallengePresentation = function (type: string | null | undefined): { icon: string, title: string, subtitle: string } {
        type = String(type || '').trim();
        var configured = window._lmChallengePresentation[type];
        if (configured) return { icon: configured.icon, title: _lmUE(configured.title), subtitle: _lmUE(configured.subtitle) };
        var readable = type.replace(/_/g, ' ').replace(/\b\w/g, /** @param {string} ch */ function (ch: string) { return ch.toUpperCase(); });
        return { icon: '\uD83C\uDFAF', title: readable ? _esc(readable) : _lmUE('lmx.ui.challenge'), subtitle: _lmUE('lmx.ui.chConfigured') };
    };

    /** @param {string} type @param {number | string | null | undefined} value @returns {string} */
    window._lmFormatChallengeValue = function (type: string, value: number | string | null | undefined): string {
        if (value === undefined || value === null || !Number.isFinite(Number(value))) return '\u2014';
        value = Number(value);
        switch (type) {
            case 'time_total':      return _ur('lmx.ui.valMinutes', [value.toLocaleString(undefined, { maximumFractionDigits: 2 })]);
            case 'final_level':     return _ur('lmx.ui.valLevel', [Math.floor(value)]);
            case 'top_position':
            case 'final_position':  return '#' + Math.floor(value);
            case 'game_ended':      return value >= 1 ? _ur('lmx.ui.finished') : _ur('lmx.ui.notFinished');
            default:                return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
        }
    };

    /** @param {string} type @param {unknown} goal @returns {string} */
    window._lmFormatChallengeGoal = function (type: string, goal: unknown): string {
        goal = Number(goal);
        if (!Number.isFinite(goal)) return '\u2014';
        switch (type) {
            case 'normal_cells_eaten': return _ur(goal === 1 ? 'lmx.ui.goalCell' : 'lmx.ui.goalCells', [goal]);
            case 'time_total':         return _ur(goal === 1 ? 'lmx.ui.goalMinute' : 'lmx.ui.goalMinutes', [goal]);
            case 'final_level':        return _ur('lmx.ui.goalLevel', [goal]);
            case 'top_position':
            case 'final_position':     return '#' + goal;
            case 'game_ended':         return _ur('lmx.ui.finishGame');
            default:                   return String(goal);
        }
    };

    /** @param {LmModalTheme} t @returns {HTMLDivElement | null} null: no Expanding Land daily challenges */
    window._lmBuildDailyChallengesSection = function (t: LmModalTheme): HTMLDivElement | null {
        var st = window._lmDailyChallenges;
        if (!st || !Array.isArray(st.challenges) || !st.challenges.length) return null;
        if (!(window.legendmod && window.legendmod.isLegendWorld)) return null;

        var section = document.createElement('div');
        section.id = 'lm-daily-challenges';
        section.style.cssText = 'margin-bottom:18px;border:1px solid rgba(255,215,0,.25);border-radius:var(--lm-radius,6px);overflow:hidden;';

        var head = document.createElement('div');
        head.style.cssText = 'display:flex;align-items:center;gap:10px;padding:10px 14px;background:rgba(255,215,0,.08);border-bottom:1px solid rgba(255,255,255,.06);';
        var leftSecs = Math.max(0, Math.floor(((Number(st.resetAt) || 0) - Date.now()) / 1000));
        var mins = Math.ceil(leftSecs / 60), h = Math.floor(mins / 60), m = mins % 60;
        var leftText = h ? _ur('lmx.ui.durHM', [h, m]) : _ur('lmx.ui.durM', [m]);
        var headIcon = document.createElement('span');
        headIcon.style.fontSize = '22px';
        headIcon.textContent = '\uD83D\uDCC5';
        var headInfo = document.createElement('div');
        headInfo.style.flex = '1';
        var headTitle = document.createElement('div');
        headTitle.style.cssText = 'font-weight:800;font-size:14px;color:' + t.tc + ';';
        headTitle.textContent = _ur('dailyChallenges');
        var headSub = document.createElement('div');
        headSub.style.cssText = 'font-size:11px;color:' + t.tc2 + ';margin-top:1px;';
        headSub.textContent = _ur('chNewIn').replace('{0}', leftText);
        headInfo.appendChild(headTitle);
        headInfo.appendChild(headSub);
        head.appendChild(headIcon);
        head.appendChild(headInfo);
        section.appendChild(head);

        st.challenges.forEach(/** @param {LmDailyChallenge} c */ function (c: LmDailyChallenge) {
            var pr = typeof window._lmDailyChallengeProgress === 'function' ? window._lmDailyChallengeProgress(c) : { ratio: 0, text: '' };
            var done = !!c.completed, claimed = !!c.claimed;
            var row = document.createElement('div');
            row.className = 'lm-daily-challenge';
            row.setAttribute('data-slot', String(c.slot));
            row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px 14px;border-bottom:1px solid rgba(255,255,255,.03);flex-wrap:wrap;' + (done ? 'background:rgba(76,175,80,.08);' : '');

            var icon = document.createElement('div');
            icon.style.cssText = 'width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13px;flex-shrink:0;';
            if (done) {
                icon.style.background = 'linear-gradient(135deg,#4caf50,#66bb6a)';
                icon.style.color = '#fff';
                icon.style.fontWeight = '900';
                icon.textContent = '\u2713';
            } else {
                icon.style.background = 'rgba(255,255,255,.08)';
                icon.style.border = '2px solid rgba(255,255,255,.15)';
            }

            var text = document.createElement('div');
            text.style.cssText = 'flex:1;min-width:140px;font-size:13px;color:' + (done ? '#4caf50' : t.tc) + ';font-weight:' + (done ? '700' : '500') + ';';
            text.textContent = typeof window._lmDailyChallengeText === 'function' ? window._lmDailyChallengeText(c) : String(c.type);
            var reward = document.createElement('div');
            reward.style.cssText = 'font-size:10px;font-weight:600;color:' + t.tc2 + ';margin-top:2px;';
            reward.textContent = typeof window._lmDailyChallengeRewardText === 'function' ? window._lmDailyChallengeRewardText(c) : '';
            text.appendChild(reward);

            var bar = document.createElement('div');
            bar.style.cssText = 'width:80px;height:6px;border-radius:var(--lm-radius-s,4px);background:rgba(255,255,255,.08);overflow:hidden;flex-shrink:0;';
            var fill = document.createElement('div');
            fill.style.cssText = 'height:100%;border-radius:var(--lm-radius-s,4px);width:' + Math.round(pr.ratio * 100) + '%;background:' +
                (done ? 'linear-gradient(90deg,#4caf50,#66bb6a)' : 'linear-gradient(90deg,' + t.b1 + ',' + t.b2 + ')') + ';';
            bar.appendChild(fill);

            var prog = document.createElement('div');
            prog.className = 'lm-daily-challenge-progress';
            prog.style.cssText = 'min-width:64px;text-align:right;font-size:11px;font-weight:700;color:' + (done ? '#4caf50' : t.tc2) + ';flex-shrink:0;';
            prog.textContent = pr.text;

            var action = document.createElement('div');
            action.style.cssText = 'min-width:74px;text-align:right;flex-shrink:0;';
            if (claimed) {
                var claimedSpan = document.createElement('span');
                claimedSpan.style.cssText = 'font-size:11px;font-weight:700;color:#4caf50;';
                claimedSpan.textContent = _ur('chClaimed');
                action.appendChild(claimedSpan);
            } else if (done) {
                var btn = document.createElement('button');
                btn.className = 'btn lm-daily-claim';
                btn.style.cssText = 'background:' + t.b1 + ';color:' + t.btc + ';font-weight:800;font-size:11px;padding:4px 12px;border-radius:var(--lm-radius,6px);border:none;cursor:pointer;';
                btn.textContent = _ur('chClaim');
                btn.onclick = function () {
                    if (window._lmRoomShopOff && window._lmRoomShopOff()) return; /* private room: no claims there */
                    btn.disabled = true;
                    btn.textContent = '\u23F3';
                    var sent = typeof window.claimDailyChallenge === 'function' && window.claimDailyChallenge(c.slot) !== false;
                    if (!sent) { btn.disabled = false; btn.textContent = _ur('chClaim'); }
                    else setTimeout(function () { if (btn.isConnected && btn.disabled) { btn.disabled = false; btn.textContent = _ur('chClaim'); } }, 8000);
                };
                action.appendChild(btn);
            }

            row.appendChild(icon);
            row.appendChild(text);
            row.appendChild(bar);
            row.appendChild(prog);
            row.appendChild(action);
            section.appendChild(row);
        });
        return section;
    };

    window.showChallengesModal = function () {
        if (!LM.theme || !LM.theme.getModalTheme || !LM.ui || !LM.ui.createModalOverlay) throw new Error('challenges.js: theme/modal-chrome.js loads first');
        var t = LM.theme.getModalTheme();
        var dailySection = window._lmBuildDailyChallengesSection(t);
        var modal = LM.ui.createModalOverlay('lm-challenges-modal', 1000000);

        var challengeTypes = typeof window.getAgarAchievementTypes === 'function'
            ? window.getAgarAchievementTypes() : [];

        var evaluation = typeof window.getAgarLastChallengeEvaluation === 'function'
            ? window.getAgarLastChallengeEvaluation() : null;

        if (!evaluation && typeof window.evaluateAgarChallenges === 'function') {
            try {
                var gof = (window.LM && window.LM.lastGameOver) || window._lmLastGameOverField || null;
                if (gof && gof.gameSessionStats) {
                    /** @type {{ gameEnded: boolean, finalLevel?: number }} */
                    var ctx: { gameEnded: boolean, finalLevel?: number } = { gameEnded: true };
                    if (gof.xpLevelUpdates && gof.xpLevelUpdates.length) {
                        for (var xli = 0; xli < gof.xpLevelUpdates.length; xli++) {
                            if (gof.xpLevelUpdates[xli] && gof.xpLevelUpdates[xli].finalLevel) {
                                ctx.finalLevel = Number(gof.xpLevelUpdates[xli].finalLevel);
                                break;
                            }
                        }
                    }
                    evaluation = window.evaluateAgarChallenges(gof.gameSessionStats, ctx);
                }
            } catch (evalErr) {
                console.warn('[LM Challenges] Lazy evaluation failed:', evalErr);
            }
        }

        var hasGameData = !!(evaluation && evaluation.knownThresholdCount > 0);

        var shell = document.createElement('div');
        shell.className = 'lm-modal-container';
        shell.style.cssText = 'background:' + t.pc + ';width:680px;max-width:94vw;';

        var header = document.createElement('div');
        header.className = 'lm-modal-header';
        header.style.cssText = 'background:' + t.pc2 + ';padding:14px 20px;border-bottom:1px solid rgba(255,255,255,.1);display:flex;align-items:center;justify-content:space-between;';

        var headerLeft = document.createElement('div');
        headerLeft.style.cssText = 'display:flex;align-items:center;gap:10px;font-size:18px;font-weight:900;color:' + t.tc + ';';
        headerLeft.textContent = '\uD83C\uDFC5 ' + _ur('lmx.ui.challenges');

        var closeBtn = document.createElement('button');
        closeBtn.className = 'btn';
        closeBtn.style.cssText = 'background:transparent;border:none;color:' + t.tc2 + ';font-size:22px;cursor:pointer;padding:0 4px;';
        closeBtn.innerHTML = '&times;';
        closeBtn.setAttribute('aria-label', _ur('close'));
        closeBtn.onclick = function () { modal.remove(); };

        header.appendChild(headerLeft);
        header.appendChild(closeBtn);
        shell.appendChild(header);

        if (evaluation) {
            var summaryBar = document.createElement('div');
            summaryBar.style.cssText = 'padding:10px 20px;background:rgba(255,215,0,.08);border-bottom:1px solid rgba(255,255,255,.06);display:flex;align-items:center;justify-content:space-between;font-size:12px;color:' + t.tc2 + ';';

            var summaryLeft = document.createElement('span');
            summaryLeft.innerHTML = _lmUE('lmx.ui.lastGameThresholds', [evaluation.metThresholdCount, evaluation.knownThresholdCount]).replace('&lt;b&gt;', '<b style="color:' + t.b2 + ';">').replace('&lt;/b&gt;', '</b>');

            var summaryRight = document.createElement('span');
            summaryRight.style.cssText = 'font-size:10px;opacity:.6;';
            summaryRight.textContent = new Date(evaluation.evaluatedAt).toLocaleTimeString();

            summaryBar.appendChild(summaryLeft);
            summaryBar.appendChild(summaryRight);
            shell.appendChild(summaryBar);
        }

        var body = document.createElement('div');
        body.style.cssText = 'padding:16px 20px;max-height:60vh;overflow-y:auto;';

        if (challengeTypes.length === 0) {
            if (!dailySection) {
                var emptyBox = document.createElement('div');
                emptyBox.style.cssText = 'text-align:center;padding:30px 0;color:' + t.tc2 + ';font-size:14px;';
                emptyBox.appendChild(document.createTextNode(_ur('lmx.ui.noChallenges')));
                emptyBox.appendChild(document.createElement('br'));
                var emptyWait = document.createElement('span');
                emptyWait.style.cssText = 'font-size:11px;opacity:.6;';
                emptyWait.textContent = _ur('lmx.ui.waitingConfig');
                emptyBox.appendChild(emptyWait);
                body.appendChild(emptyBox);
            }
        } else {
            if (!hasGameData) {
                var noDataBanner = document.createElement('div');
                noDataBanner.style.cssText = 'text-align:center;padding:14px 20px;margin-bottom:12px;border-radius:var(--lm-radius,6px);background:rgba(255,193,7,.1);border:1px solid rgba(255,193,7,.2);';
                var noDataTitle = document.createElement('div');
                noDataTitle.style.cssText = 'font-size:13px;font-weight:700;color:#ffd54f;';
                noDataTitle.textContent = '\uD83C\uDFAE ' + _ur('lmx.ui.playToSeeProgress');
                var noDataSub = document.createElement('div');
                noDataSub.style.cssText = 'font-size:10px;color:' + t.tc2 + ';margin-top:4px;';
                noDataSub.textContent = _ur('lmx.ui.challengesEvaluated');
                noDataBanner.appendChild(noDataTitle);
                noDataBanner.appendChild(noDataSub);
                body.appendChild(noDataBanner);
            }

    function _lmBuildChallengeSection(type: string, evaluation: LmAgarChallengeEvaluation | null | undefined, t: { pc: string, pc2: string, b1: string, b2: string, tc: string, tc2: string }): HTMLElement {
        var pres = window._lmGetChallengePresentation(type);
        /* a group of evaluation.byType (config-challenges.js evaluateAgarChallenges; byType is LmGcField in
         * config.d.ts) and an achievement row (getAgarAchievements: server JSON): the fields read here */
        interface LmChallengeThresholdView { goal: number; known: boolean; metThisGame: boolean; progressRatio: number; }
        interface LmChallengeGroupView { known: boolean; displayValue: number | null; thresholds: LmChallengeThresholdView[]; }
        var group = evaluation && evaluation.byType ? (evaluation.byType as Record<string, LmChallengeGroupView | undefined>)[type] : null;
        var definitions: LmAgarConfigRows = typeof window.getAgarAchievements === 'function' ? window.getAgarAchievements(type) : [];
        var section = document.createElement('div');
        section.style.cssText = 'margin-bottom:18px;border:1px solid rgba(255,255,255,.08);border-radius:var(--lm-radius,6px);overflow:hidden;';
        var typeHeader = document.createElement('div');
        typeHeader.style.cssText = 'display:flex;align-items:center;gap:10px;padding:10px 14px;background:rgba(255,255,255,.04);border-bottom:1px solid rgba(255,255,255,.06);';
        var typeIcon = document.createElement('span');
        typeIcon.style.fontSize = '22px'; typeIcon.textContent = pres.icon;
        var typeInfo = document.createElement('div'); typeInfo.style.flex = '1';
        var typeTitle = document.createElement('div'); typeTitle.style.cssText = 'font-weight:800;font-size:14px;color:' + t.tc + ';'; typeTitle.innerHTML = pres.title;
        var typeSub = document.createElement('div'); typeSub.style.cssText = 'font-size:11px;color:' + t.tc2 + ';margin-top:1px;'; typeSub.innerHTML = pres.subtitle;
        typeInfo.appendChild(typeTitle); typeInfo.appendChild(typeSub);
        var valueBadge = document.createElement('div'); valueBadge.style.cssText = 'text-align:right;font-size:12px;font-weight:700;color:' + t.b2 + ';';
        if (group && group.known) valueBadge.textContent = window._lmFormatChallengeValue(type, group.displayValue);
        else { var noDataSpan = document.createElement('span'); noDataSpan.style.opacity = '.4'; noDataSpan.textContent = _ur('lmx.ui.noData'); valueBadge.appendChild(noDataSpan); }
        typeHeader.appendChild(typeIcon); typeHeader.appendChild(typeInfo); typeHeader.appendChild(valueBadge);
        section.appendChild(typeHeader);
        for (var di = 0; di < definitions.length; di++) {
            var def = definitions[di], goal = Number(def['goal']), threshold: LmChallengeThresholdView | null = null;
            if (group && group.thresholds) {
                for (var si = 0; si < group.thresholds.length; si++) if (Number(group.thresholds[si].goal) === goal) { threshold = group.thresholds[si]; break; }
            }
            var met = threshold ? threshold.metThisGame : false, progress = threshold ? threshold.progressRatio : 0;
            var row = document.createElement('div');
            row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px 14px;border-bottom:1px solid rgba(255,255,255,.03);' + (met ? 'background:rgba(76,175,80,.08);' : '');
            var statusIcon = document.createElement('div');
            statusIcon.style.cssText = 'width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:13px;flex-shrink:0;';
            if (met) { statusIcon.style.background = 'linear-gradient(135deg,#4caf50,#66bb6a)'; statusIcon.textContent = '\u2713'; statusIcon.style.color = '#fff'; statusIcon.style.fontWeight = '900'; }
            else if (threshold && threshold.known) { statusIcon.style.background = 'rgba(255,255,255,.08)'; statusIcon.style.border = '2px solid rgba(255,255,255,.15)'; }
            else { statusIcon.style.background = 'rgba(255,255,255,.04)'; statusIcon.style.border = '2px dashed rgba(255,255,255,.1)'; }
            var goalLabel = document.createElement('div');
            goalLabel.style.cssText = 'flex:1;font-size:13px;color:' + (met ? '#4caf50' : t.tc) + ';font-weight:' + (met ? '700' : '500') + ';';
            goalLabel.textContent = window._lmFormatChallengeGoal(type, goal);
            var progressWrap = document.createElement('div');
            progressWrap.style.cssText = 'width:100px;height:6px;border-radius:var(--lm-radius-s,4px);background:rgba(255,255,255,.08);overflow:hidden;flex-shrink:0;';
            var progressFill = document.createElement('div'); var pct = Math.round(progress * 100);
            progressFill.style.cssText = 'height:100%;border-radius:var(--lm-radius-s,4px);transition:width .3s;width:' + pct + '%;background:' + (met ? 'linear-gradient(90deg,#4caf50,#66bb6a)' : 'linear-gradient(90deg,' + t.b1 + ',' + t.b2 + ')') + ';';
            progressWrap.appendChild(progressFill);
            var pctLabel = document.createElement('div');
            pctLabel.style.cssText = 'width:36px;text-align:right;font-size:11px;font-weight:700;color:' + (met ? '#4caf50' : t.tc2) + ';flex-shrink:0;';
            pctLabel.textContent = threshold && threshold.known ? pct + '%' : '\u2014';
            row.appendChild(statusIcon); row.appendChild(goalLabel); row.appendChild(progressWrap); row.appendChild(pctLabel);
            section.appendChild(row);
        }
        return section;
    }

            for (var ti = 0; ti < challengeTypes.length; ti++) body.appendChild(_lmBuildChallengeSection(challengeTypes[ti], evaluation, t));
        }

        if (dailySection) body.insertBefore(dailySection, body.firstChild);
        shell.appendChild(body);

        var footer = document.createElement('div');
        footer.style.cssText = 'padding:10px 20px;border-top:1px solid rgba(255,255,255,.08);text-align:center;';
        var footerSpan = document.createElement('span');
        footerSpan.style.cssText = 'font-size:10px;color:' + t.tc2 + ';opacity:.5;';
        footerSpan.textContent = _ur((dailySection && challengeTypes.length === 0) ? 'chFooter' : 'lmx.ui.progressFooter');
        footer.appendChild(footerSpan);
        shell.appendChild(footer);

        modal.appendChild(shell);
        document.body.appendChild(modal);
    };

    document.addEventListener('lm-daily-challenges-updated', function () {
        if (document.getElementById('lm-challenges-modal')) window.showChallengesModal();
        if (typeof window._lmUpdateClaimLabel === 'function') window._lmUpdateClaimLabel(false);
    });

    document.addEventListener('lm-challenges-evaluated', function (e) {
        var ev = e && /** @type {CustomEvent} */ ((e) as CustomEvent<LmAgarChallengeEvaluation | null>).detail; /* a CustomEvent: detail is the evaluation */
        if (!ev || ev.metThresholdCount <= 0 || !window._lmShowChallenges) return;
        if (window.toastr) {
            var msg = '<b>\uD83C\uDFC5 ' + _lmUE('lmx.ui.challenges') + ':</b> ' + _lmUE(ev.metThresholdCount > 1 ? 'lmx.ui.thresholdsMet' : 'lmx.ui.thresholdMet', [ev.metThresholdCount]); // i18n-ok: emoji icon and CSS; the texts come from the packs
            toastr.success(msg, '', { onclick: function () { window.showChallengesModal(); } });
        }
    });

    LM.economy.showChallengesModal = window.showChallengesModal;
})();
