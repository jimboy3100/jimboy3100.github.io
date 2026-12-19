// @ts-check
/* match-results.js: the Game Over session stats card, its share card and their timers (showSessionStats).
 * Moved unchanged from LMexpress/engine/core/world/economy-handlers.js (#80 A3).
 */
(function () {
    /** @typedef {HTMLElement & { _lmCardReady?: boolean, _lmBusy?: boolean }} LmShareBtn */
    /** @typedef {{ playersEaten?: number, topPosition?: number, finalPosition?: number, highestMass?: number, finalMass?: number, timeTotal?: number, longestTimeAlive?: number, timeInLeaderboard?: number, massConsumed?: number, foodEaten?: number, normalCellsEaten?: number, virusesEaten?: number }} LmSessionStats */
    type LmShareBtn = HTMLElement & { _lmCardReady?: boolean, _lmBusy?: boolean };

    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = window.application;

    window._lmMergeDescriptors(LM, {
        /** @param {LmSessionStats | null | undefined} u */
        _lmEmitGameStats(u: LmSessionStats | null | undefined): boolean {
            if (!u || window._lmReplayQuiet || (typeof window !== 'undefined' && window.legendmod && window.legendmod !== this)) return false;
            var _lmStSeq = +(this._connectSeq || 0) || 0, _lmStLife = +this._lmLife || 0;
            var _lmStSeen = this._lmGameStatsSeen && this._lmGameStatsSeen.seq === _lmStSeq && this._lmGameStatsSeen.life === _lmStLife;
            if (_lmStSeen) return false;
            this._lmGameStatsSeen = { seq: _lmStSeq, life: _lmStLife };
            /* #236 item 3: the finished game counts towards the running quests' estimates (Profiles tab; bounded,
             * its repaint runs after this packet) */
            if (typeof this.lmQuestObserveGame === 'function') { try { this.lmQuestObserveGame(u); } catch (eQuest) { } }
            if (typeof window !== 'undefined' && window.LMEvents && window.LMEvents._has('gameStats')) {
                window.LMEvents.emit('gameStats', {
                    time: Date.now(),
                    playersEaten: ~~/** @type {number} */ ((u.playersEaten) as number),
                    topPosition: ~~/** @type {number} */ ((u.topPosition) as number),
                    highestMass: ~~/** @type {number} */ ((u.highestMass) as number),
                    finalMass: ~~/** @type {number} */ ((u.finalMass) as number),
                    secondsAlive: ~~/** @type {number} */ ((u.timeTotal || u.longestTimeAlive) as number)
                });
            }
            return true;
        },
        /** @param {LmSessionStats | null | undefined} u */
        showSessionStats(u: LmSessionStats | null | undefined, brReason?: number, afterBrDelay?: boolean) {
            /* no Game Over card for a death Replay Studio handles again to rebuild (lmReplayChatCut) */
            if (!u || window._lmReplayQuiet || (typeof window !== 'undefined' && window.legendmod && window.legendmod !== this)) return;
            function lmMakeGameOverCard(conn: LmConnection): LmGameOverCardControl {
                var seq = conn._connectSeq, sock = conn.socket, creationLife = conn._lmLife;
                var card: HTMLElement | null = null;
                var revision = 0;
                var phase: 'idle' | 'fading' | 'retired' = 'idle';
                var sameSession = function () {
                    return phase !== 'retired' &&
                        conn._lmGameOverCard === control &&
                        (typeof window === 'undefined' || !window.legendmod || window.legendmod === conn) &&
                        conn._connectSeq === seq && conn.socket === sock;
                };
                var canBuild = function () {
                    var partial = conn._lmPartialDeathLife !== undefined && conn._lmPartialDeathLife === (+conn._lmLife || 0);
                    return sameSession() && conn._lmLife === creationLife && !partial &&
                        (typeof lmDeathScope !== 'function' || lmDeathScope(0) === 'all');
                };
                var isCurrent = function () {
                    return sameSession() && conn._lmLife === creationLife && !!card && !!card.parentNode &&
                        document.getElementById('lm-gameover-modal') === card;
                };

                function invalidate() { ++revision; }
                var retired: Array<() => void> = [];
                function retire(restoreMenu = false) {
                    var reopen = restoreMenu && isCurrent();
                    invalidate();
                    phase = 'retired';
                    if (conn._lmGameOverCard === control) conn._lmGameOverCard = null;
                    var old = card;
                    card = null;
                    if (old && old.parentNode) old.parentNode.removeChild(old);
                    var fns = retired;
                    retired = [];
                    for (var ri = 0; ri < fns.length; ri++) { try { fns[ri]!(); } catch (eR) { } }
                    var app = window.application;
                    if (app && typeof app._lmGameOverMenuRelease === 'function') app._lmGameOverMenuRelease(control, reopen);
                }
                /* #270 RESP-11: run with the card's retire (at once when it is retired already) */
                function onRetire(fn: () => void) {
                    if (phase === 'retired') { fn(); return; }
                    retired.push(fn);
                }
                function attach(el: HTMLElement) {
                    if (!canBuild() || card) return false;
                    card = el;
                    return isCurrent();
                }
                /* closes the card (its ✕, Watch killer, its timers). A card whose life, connection or socket is
                 * over (a respawn, a reconnect or a Quick Respawn while it was shown) goes at once: its ✕ did
                 * nothing and it stayed on the screen for good. A fade that started ends with the card gone,
                 * whatever came meanwhile (a life that changed kept the faded card over the page, taking taps). */
                function dismiss(restoreMenu = false) {
                    var el = card;
                    if (!el || phase === 'fading' || phase === 'retired') return;
                    if (!isCurrent()) { retire(); return; }
                    invalidate();
                    phase = 'fading';
                    var token = revision;
                    el.style.animation = 'lmGoSlideOut 0.3s ease forwards';
                    setTimeout(function () {
                        if (revision !== token || phase !== 'fading') return;
                        retire(restoreMenu);
                    }, 350);
                }
                function interact() {
                    var el = card;
                    if (!el || !isCurrent()) return false;
                    var wasFading = phase === 'fading';
                    invalidate();
                    phase = 'idle';
                    if (el.dataset) el.dataset['lmInteracted'] = '1';
                    if (wasFading) {
                        el.style.animation = 'none';
                        el.style.transition = '';
                        el.style.opacity = '1';
                    }
                    return true;
                }
                function onSpawn() {
                    // A new game retires the previous result immediately.
                    retire();
                }
                var control: LmGameOverCardControl = {
                    canBuild: canBuild, attach: attach, isCurrent: isCurrent,
                    dismiss: dismiss, interact: interact, onSpawn: onSpawn, retire: retire, onRetire: onRetire
                };
                return control;
            }
            var goSelf = this;
            if (!afterBrDelay && typeof goSelf._lmEmitGameStats === 'function') goSelf._lmEmitGameStats(u);
            /* no card for a death that respawns by itself (auto-respawn: app-respawn.ts _lmAutoRespawnDue) nor for the
             * life a Quick Respawn ends (_lmQuickReq): the player plays on (owner 2026-12-15); the gameStats event
             * above still goes out. #276 A4-HUD-08: a death whose auto-respawn found no Play to press (_lmAutoRespRefused)
             * respawns by hand: its card shows */
            var goApp = window.application;
            if (goApp && ((typeof goApp._lmAutoRespawnDue === 'function' && goApp._lmAutoRespawnDue() && !goApp._lmAutoRespRefused) || goApp._lmQuickReq)) return;
            /* #322: the official client shows the Battle Royale results card 3 s after the death, so the death view
             * comes first. The delayed build runs only when the same life, connection and socket are still current
             * (a respawn or leaving the game cancels it); a newer result replaces a pending one. */
            if (goSelf._lmBrCardTimer) { clearTimeout(goSelf._lmBrCardTimer); goSelf._lmBrCardTimer = undefined; }
            if (!afterBrDelay && goSelf.serverType === 'agario' && !goSelf.isLegendWorld && goSelf.gameMode === ':battleroyale') {
                var brSeq = goSelf._connectSeq, brSock = goSelf.socket, brLife = goSelf._lmLife;
                goSelf._lmBrCardTimer = setTimeout(function () {
                    goSelf._lmBrCardTimer = undefined;
                    if (goSelf._connectSeq !== brSeq || goSelf.socket !== brSock || goSelf._lmLife !== brLife ||
                        (typeof window !== 'undefined' && window.legendmod && window.legendmod !== goSelf)) return;
                    goSelf.showSessionStats(u, brReason, true);
                }, 3000);
                return;
            }
            var previous = goSelf._lmGameOverCard;
            if (previous && typeof previous.isCurrent === 'function' && previous.isCurrent()) {
                return;
            }
            if (previous) previous.retire();
            var goControl = lmMakeGameOverCard(goSelf);
            goSelf._lmGameOverCard = goControl;
            if (!goControl.canBuild()) {
                goControl.retire();
                return;
            }

            /* On Expanding Land, #main-panel must remain visible when showing game-over stats */
            if (
                typeof legendmod !== 'undefined' &&
                legendmod &&
                legendmod.serverType === 'expandingland'
            ) {
                $('#main-panel').stop(true, true).show();
            }

            /* Remove any previous modal */
            var old = document.getElementById('lm-gameover-modal');
            if (old) old.remove();

            /* Theme colors from user settings */
            /* the colours shown (a theme Dying Light shows for a while included) */
            var _ts = lmThemeEffective();
            var mc = _ts.menuMainColor || '#01d9cc';
            var pc = _ts.menuPanelColor || '#00243e';
            var pc2 = _ts.menuPanelColor2 || '#002f52';
            var tc = _ts.menuTextColor || '#ffffff';
            var tc2 = _ts.menuTextColor2 || '#8096a7';
            /* #200 review UI200-R01: the card's styles take the live theme variables (app-theme-apply.js sets them
             * from the same effective theme), so a theme switch while it is open recolours it as its background;
             * the values above stay for the canvas drawings (a canvas cannot read a CSS variable) */
            var V = function (n: string, v: string): string { return 'var(--lm-' + n + ',' + v + ')'; };
            var vmc = V('mc', mc), vpc = V('pc', pc), vpc2 = V('pc2', pc2), vtc = V('tc', tc), vtc2 = V('tc2', tc2);
            if (typeof window.lmUiKit === 'function') window.lmUiKit();

            /* Format time helper */
            /** @param {number | string | null | undefined} secs */
            function fmtTime(secs: number | string | null | undefined) {
                if (!secs && secs !== 0) return '—';
                var s = parseInt(/** @type {string} */ ((secs) as string), 10);
                if (s < 60) return s + 's';
                var m = Math.floor(s / 60);
                var r = s % 60;
                return m + 'm ' + r + 's';
            }

            /* Format mass helper */
            /** @param {number | string | LmProtoLong | null | undefined} m (a Long: parseInt reads its decimal text) */
            function fmtMass(m: number | string | LmProtoLong | null | undefined) {
                if (!m && m !== 0) return '0';
                m = parseInt(/** @type {string} */ ((m) as string), 10);
                /* Settings > Mass > Mass format Exact: the whole number on the card and its image too */
                if (defaultmapsettings.massFormat === 1) return m.toLocaleString();
                if (m >= 1000000) return (m / 1000000).toFixed(1) + 'M';
                if (m >= 10000) return (m / 1000).toFixed(1) + 'K';
                return m.toLocaleString();
            }

            /* Stat rows data */
            var stats = [
                { icon: '💀', k: 'finalMass', label: _lmTH('finalMass', ''),       value: fmtMass(u.finalMass),        accent: true },
                { icon: '👑', k: 'highestMass', label: _lmTH('highestMass', ''),     value: fmtMass(u.highestMass),       accent: true },
                { icon: '🏆', k: 'topPosition', label: _lmTH('topPosition', ''),     value: u.topPosition ? '#' + u.topPosition : '—' },
                { icon: '📍', k: 'finalPosition', label: _lmTH('finalPosition', ''),   value: u.finalPosition ? '#' + u.finalPosition : '—' },
                { icon: '⏱️', k: 'timeAlive', label: _lmTH('timeAlive', ''),       value: fmtTime(u.timeTotal || u.longestTimeAlive) },
                { icon: '📊', k: 'timeOnLb', label: _lmTH('timeOnLb', ''),       value: fmtTime(u.timeInLeaderboard) },
                { icon: '🍽️', k: 'massConsumed', label: _lmTH('massConsumed', ''),    value: fmtMass(u.massConsumed) },
                { icon: '🔵', k: 'foodEaten', label: _lmTH('foodEaten', ''),       value: (u.foodEaten || 0).toLocaleString() },
                { icon: '⚔️', k: 'playersEaten', label: _lmTH('playersEaten', ''),    value: (u.playersEaten || 0).toLocaleString() },
                { icon: '🟢', k: 'cellsEaten', label: _lmTH('cellsEaten', ''),      value: (u.normalCellsEaten || 0).toLocaleString() },
                { icon: '🦠', k: 'virusesEaten', label: _lmTH('virusesEaten', ''),    value: (u.virusesEaten || 0).toLocaleString() }
            ];

            /* #311: distinguish official Battle Royale results without inventing match standings.
             * The existing server-supplied final position is prominent; absent/invalid stays unknown. */
            var brResult = goSelf.serverType === 'agario' && !goSelf.isLegendWorld && goSelf.gameMode === ':battleroyale';
            if (brResult) {
                /* The official proto3 message exposes inherited zeroes for omitted uint32 fields.
                 * Only a field actually present in this finished game's message is a measurement. */
                function observed(key: keyof LmSessionStats): number | undefined {
                    var value = u && u[key];
                    return u && Object.prototype.hasOwnProperty.call(u, key) && typeof value === 'number' &&
                        Number.isInteger(value) && value >= 0 && value <= 0xffffffff ? value : undefined;
                }
                function shown(key: keyof LmSessionStats, format: (n: number) => string): string {
                    var value = observed(key);
                    return value === undefined ? '\u2014' : format(value);
                }
                function rank(n: number): string { return n > 0 ? '#' + n : '\u2014'; }
                var time = observed('timeTotal');
                if (time === undefined) time = observed('longestTimeAlive');
                stats[0]!.value = shown('finalMass', fmtMass);
                stats[1]!.value = shown('highestMass', fmtMass);
                stats[2]!.value = shown('topPosition', rank);
                stats[3]!.value = shown('finalPosition', rank);
                stats[4]!.value = time === undefined ? '\u2014' : fmtTime(time);
                stats[5]!.value = shown('timeInLeaderboard', fmtTime);
                stats[6]!.value = shown('massConsumed', fmtMass);
                for (var c = 7; c < stats.length; c++) {
                    var field = (['foodEaten', 'playersEaten', 'normalCellsEaten', 'virusesEaten'] as const)[c - 7]!;
                    stats[c]!.value = shown(field, function (n) { return n.toLocaleString(); });
                }
                var rankRow = stats.splice(3, 1)[0]!;
                rankRow.accent = true;
                stats.unshift(rankRow);
                /* Archived official web client agario/mc/agario.js: Game_over_reason_enum.
                 * These are match-ending reasons, not arena-event victim attribution. */
                var reasonKey = typeof brReason === 'number' && Number.isInteger(brReason) ?
                    (['', 'lmx.ui.brReasonInactive', 'lmx.ui.brReasonLeft', 'lmx.ui.brReasonEaten', 'lmx.ui.brReasonEnded',
                        'lmx.ui.brReasonServerOffline', 'lmx.ui.brReasonArenaOffline'][brReason]) : undefined;
                if (reasonKey) stats.splice(1, 0, { icon: '\u2139', k: 'lmx.ui.brReason', label: _lmTH('lmx.ui.brReason', ''), value: _lmTH(reasonKey, ''), accent: false });
            }
            /* #311: the PNG uses the same validated snapshot as the BR result rows. */
            function brShareValue(key: string): string {
                var stat = stats.find(function (row) { return row.k === key; });
                return stat ? stat.value : '\u2014';
            }
            /* #322: the standings of opcode 180 (battleRoyale.rank) inside this card. Results older than two
             * minutes belong to an earlier match and are not shown; the card refreshes when they arrive later. */
            function brEsc(t: unknown): string {
                return String(t == null ? '' : t).replace(/[&<>"']/g, function (ch) {
                    return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[ch]!;
                });
            }
            function brOwnPlace(): number {
                var br = goSelf.battleRoyale;
                var fresh = br && br.playerRank > 0 && Date.now() - (goSelf._lmBrRankAt || 0) < 120000;
                if (fresh) return br.playerRank;
                var fp = u && Object.prototype.hasOwnProperty.call(u, 'finalPosition') ? u.finalPosition : 0;
                return typeof fp === 'number' && Number.isInteger(fp) && fp > 0 ? fp : 0;
            }
            function brTitleKey(): string {
                return brResult ? (brOwnPlace() === 1 ? 'lmx.ui.brWon' : 'lmx.ui.brResult') : 'gameOver';
            }
            function brStandingsHtml(): string {
                if (!brResult) return '';
                var br = goSelf.battleRoyale, own = brOwnPlace();
                var list = br && Array.isArray(br.rank) && Date.now() - (goSelf._lmBrRankAt || 0) < 120000 ? br.rank.slice() : [];
                list = list.filter(function (r) { return r && r.place > 0; }).sort(function (a, b) { return a.place - b.place; });
                var out = '';
                if (own > 1) {
                    var win = list.find(function (r) { return r.place === 1; });
                    out += '<div style="text-align:center;font-weight:700;color:' + vmc + ';"><span data-i18n="lmx.ui.brPlaced">' + _lmTH('lmx.ui.brPlaced', '') + '</span> #' + own + '</div>';
                    if (win) out += '<div style="text-align:center;font-size:11px;color:' + vtc2 + ';"><span data-i18n="lmx.ui.brWinner">' + _lmTH('lmx.ui.brWinner', '') + '</span> ' + (brEsc(win.name) || _lmTH('game2.unnamedCell', '')) + '</div>';
                }
                if (list.length) {
                    /* official: the top rows only (4, or 3 when the own place is below second) */
                    var shownRows = list.slice(0, own > 2 ? 3 : 4), medals = ['\ud83e\udd47', '\ud83e\udd48', '\ud83e\udd49'];
                    out += '<div class="lm-go-br-list" style="margin-top:6px;">';
                    shownRows.forEach(function (r) {
                        var me = r.place === own;
                        out += '<div class="lm-go-row" style="' + (me ? 'background:rgba(255,255,255,0.1);font-weight:700;' : '') + '">' +
                            '<span class="lm-go-icon">' + (medals[r.place - 1] || '') + '</span>' +
                            '<span class="lm-go-label">' + r.place + '. ' + (brEsc(r.name) || _lmTH('game2.unnamedCell', '')) + '</span></div>';
                    });
                    out += '</div>';
                }
                var alive = goSelf.battleRoyale && goSelf.battleRoyale.players;
                if (alive > 0) out += '<div style="text-align:center;font-size:11px;color:' + vtc2 + ';margin-top:4px;"><span data-i18n="lmx.ui.brPlayersAlive">' + _lmTH('lmx.ui.brPlayersAlive', '') + '</span> ' + alive + '</div>';
                /* spectate only while a battle goes on and this card is not the winner's */
                if (alive > 1 && own !== 1 && typeof goSelf._lmSpecSetMode === 'function') {
                    out += '<div style="text-align:center;margin-top:6px;"><button id="lm-go-br-spec" type="button" class="btn btn-primary btn-sm" style="font-weight:700;">\ud83d\udc41\ufe0f <span data-i18n="agario.page_spectate">' + _lmTH('agario.page_spectate', '') + '</span></button></div>'; // i18n-ok: an icon before the translated label
                }
                return out;
            }
            var titleKey = brTitleKey();
            /* who ate me, only when confirmed by the death evidence */
            var _lmK = this._lmKiller, _lmKS = lmKillerShown();
            if (_lmKS) {
                var _lmKName = _lmKS.virus ? _lmTH('game2.virus', '') : (_lmKS.nick ? application.escapeHTML(_lmKS.nick) : _lmTH('game2.unnamedCell', ''));
                stats.unshift({ icon: '\ud83d\udde1\ufe0f', k: 'eatenBy', label: _lmTH('eatenBy', ''), value: _lmKName + (_lmKS.virus || _lmKS.mass == null ? '' : ' (' + fmtMass(_lmKS.mass) + ')'), accent: true });
            }
            /* Both protocols can provide the exact eating cell. The shared display
             * rule grants an id only for the actual final eat or a server report. */
            var _lmKWatch = _lmK && _lmKS && _lmK.cellId && _lmKS.cellId === _lmK.cellId &&
                _lmKS.nick === _lmK.nick && !_lmKS.virus && !_lmK.virus &&
                Date.now() >= _lmK.at && Date.now() - _lmK.at < 15000;
            /* the mass graph of the life that just ended, when it has enough points */
            var _lmGraph = window.application && application._lmMassHist && application._lmMassHist.length >= 3 ? application._lmMassHist.slice() : null;
            /* Build HTML */
            var rows = '';
            for (var i = 0; i < stats.length; i++) {
                var s = stats[i];
                var valColor = s.accent ? vmc : vtc;
                var delay = (i * 0.06).toFixed(2);
                rows += '<div class="lm-go-row" style="animation-delay:' + delay + 's">' +
                    '<span class="lm-go-icon">' + s.icon + '</span>' +
                    /* data-i18n: the card follows a language change while it is open */
                    '<span class="lm-go-label"' + (s.k ? ' data-i18n="' + s.k + '"' : '') + '>' + s.label + '</span>' +
                    '<span class="lm-go-value" style="color:' + valColor + '">' + s.value + '</span>' +
                    '</div>';
            }

            var html = '<div id="lm-gameover-modal" class="lm-modal-container" style="' +
                'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);' +
                'width:300px;max-width:calc(100vw - 16px);box-sizing:border-box;z-index:999990;pointer-events:auto;' +
                'animation:lmGoSlideIn 0.4s cubic-bezier(.22,1,.36,1) forwards;' +
                'opacity:0;font-family:inherit;">' +

                /* Card */
                '<div class="lm-go-card" style="' +
                /* #200: the main menu panel's look (ui-kit.js --lm-w-bg / --lm-w-head) */
                'background:var(--lm-w-bg,' + vpc + ');border:1px solid ' + vpc2 + ';' +
                'border-top:3px solid ' + vmc + ';border-radius:var(--lm-radius,6px);' +
                /* never taller than the screen (a 915x412 phone): the card scrolls instead */
                'box-shadow:0 8px 32px rgba(0,0,0,0.5);overflow-x:hidden;overflow-y:auto;max-height:calc(100vh - 8px);box-sizing:border-box;">' +

                /* Header with close button (.lm-go-head: its touch layout in the stylesheet below) */
                '<div class="lm-go-head" style="' +
                'padding:12px 16px 8px;text-align:center;position:relative;' +
                'border-bottom:1px solid ' + vpc2 + ';' +
                'background:var(--lm-w-head,linear-gradient(180deg,' + vpc2 + ' 0%,' + vpc + ' 100%));">' +
                /* #200 review UI200-R06: native buttons with an accessible name (keyboard: Tab, Enter, Space);
                 * the look and the hover are the .lm-go-btn rule below */
                '<button type="button" id="lm-go-close" class="lm-go-btn" data-i18n-title="core.close" title="' + _lmTH('core.close', '') + '" data-i18n-aria-label="core.close" aria-label="' + _lmTH('core.close', '') + '" style="right:12px;font-size:18px;">' +
                '<span aria-hidden="true">✕</span></button>' +
                /* One direct action for sharing or saving the match statistics. */
                '<button type="button" id="lm-go-share" class="lm-go-btn" data-i18n-title="shareStats" title="' + _lmTH('shareStats', '') + '" data-i18n-aria-label="shareStats" aria-label="' + _lmTH('shareStats', '') + '" style="left:12px;"><i class="fa fa-share-alt" aria-hidden="true"></i></button>' +
                '<div class="lm-go-title" style="font-size:18px;font-weight:700;color:' + vmc + ';letter-spacing:1px;text-transform:uppercase;">' +
                '☠️ ' + '<span id="lm-go-title-text" data-i18n="' + titleKey + '">' + _lmTH(titleKey, '') + '</span></div>' +
                '</div>' +

                /* Stats */
                '<div style="padding:8px 12px 12px;">' + rows + '</div>' +
                (goSelf === window.legendmod && goSelf._lmGoPotion ? '<div id="lm-go-potion" style="padding:0 12px 8px;text-align:center;font-size:11px;color:' + vtc2 + ';">\ud83e\uddea <span data-i18n="' + (goSelf._lmGoPotion === 'won' ? 'game2.newPotion' : 'lmx.ui.potionFull') + '">' + _lmTH(goSelf._lmGoPotion === 'won' ? 'game2.newPotion' : 'lmx.ui.potionFull', '') + '</span></div>' : '') +
                (brResult ? '<div id="lm-go-br" style="padding:0 12px 10px;">' + brStandingsHtml() + '</div>' : '') +
                (_lmKWatch ? '<div style="padding:0 12px 10px;text-align:center;"><button id="lm-go-watch" type="button" class="btn btn-primary btn-sm" style="font-weight:700;">\ud83d\udc41\ufe0f <span data-i18n="watchKiller">' + _lmTH('watchKiller', '') + '</span></button></div>' : '') + // i18n-ok: an icon before the translated label
                (_lmGraph ? '<div style="padding:0 12px 12px;"><canvas id="lm-go-graph" width="276" height="60" style="width:276px;height:60px;display:block;max-width:100%;border-radius:var(--lm-radius-s,4px);background:rgba(0,0,0,0.2);"></canvas></div>' : '') +

                '</div></div>';

            /* Dismiss helper */
            function dismissGameOver() {
                goControl.dismiss(true);
            }

            /* Inject keyframes if not yet */
            if (!document.getElementById('lm-go-keyframes')) {
                var style = document.createElement('style');
                style.id = 'lm-go-keyframes';
                style.textContent =
                    '@keyframes lmGoSlideIn{from{opacity:0;transform:translate(-50%,-50%) scale(0.92)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}' +
                    '@keyframes lmGoSlideOut{from{opacity:1;transform:translate(-50%,-50%) scale(1)}to{opacity:0;transform:translate(-50%,-50%) scale(0.92)}}' +
                    '@keyframes lmGoRowIn{from{opacity:0;transform:translateX(20px)}to{opacity:1;transform:translateX(0)}}' +
                    /* i18n-ok: CSS */ '.lm-go-row{display:flex;align-items:center;padding:4px 4px;border-radius:var(--lm-radius-s,4px);' +
                    'animation:lmGoRowIn 0.35s ease forwards;opacity:0;transition:background 0.15s}' +
                    '.lm-go-row:hover{background:rgba(255,255,255,0.05)}' +
                    '.lm-go-icon{font-size:14px;width:24px;text-align:center;flex-shrink:0}' +
                    /* i18n-ok: CSS */ '.lm-go-label{flex:1;font-size:11px;color:' + vtc2 + ';padding-left:6px}' +
                    /* i18n-ok: CSS */ '.lm-go-btn{position:absolute;top:8px;cursor:pointer;font-size:13px;font-family:inherit;color:' + vtc2 + ';line-height:1;' +
                    'width:24px;height:24px;margin:0;padding:0;border:0;display:flex;align-items:center;justify-content:center;' +
                    'border-radius:var(--lm-radius-s,4px);background:rgba(255,255,255,0.05);transition:color 0.15s}' +
                    '.lm-go-btn:hover,.lm-go-btn:focus-visible{color:' + vmc + ';background:rgba(255,255,255,0.1)}' +
                    /* The two header controls retain the shared touch size and the title has its own row. */
                    '@media (pointer:coarse){.lm-go-head{display:flex;flex-wrap:wrap;align-items:center;gap:4px}' +
                    '.lm-go-head .lm-go-btn{position:static;width:var(--lm-w-ctl,36px);height:var(--lm-w-ctl,36px);font-size:16px}' +
                    '.lm-go-head #lm-go-close{order:1;margin-left:auto}.lm-go-head .lm-go-title{order:2;flex:1 0 100%}}' +
                    '.lm-go-value{font-size:13px;font-weight:700;text-align:right;min-width:60px}' +
                    '@media(max-height:500px){.lm-go-row{padding:2px 4px}}';
                document.head.appendChild(style);
            }

            /* Inject into DOM */
            var container = document.createElement('div');
            container.innerHTML = html;
            var modal = /** @type {HTMLElement} */ ((container.firstChild) as HTMLElement);
            if (!goControl.canBuild()) {
                goControl.retire();
                return;
            }
            document.body.appendChild(modal);
            if (!goControl.attach(modal)) {
                if (modal.parentNode) modal.parentNode.removeChild(modal);
                goControl.retire();
                return;
            }
            if (goApp && typeof goApp._lmGameOverMenuHold === 'function') goApp._lmGameOverMenuHold(goControl);
            /* Death recap (LMexpress/modules/deathrecap.js): the last 20 s beside the card */
            try { if (window.LMDeathRecap) LMDeathRecap.card(modal, { mc: mc, pc: pc, pc2: pc2, tc: tc, tc2: tc2 }); } catch (e) { }
            if (!goControl.canBuild()) {
                goControl.retire();
                return;
            }

            /* #200 review 7657309104: the graph is drawn in the theme's colours of now (the live variables, the card's
             * values as fallback) and drawn again on a theme change while its card is open (themeChange, theme-sync.js:
             * once a change settles); one redraw is hooked at a time (the previous card's goes) and it unhooks itself
             * once its canvas left the page */
            var hooks = window._lmHooks, self = this;
            if (self._lmGoGraphRedraw && hooks) hooks.off('themeChange', self._lmGoGraphRedraw);
            self._lmGoGraphRedraw = null;
            if (_lmGraph) {
                var graph: number[] = _lmGraph;
                var drawGraph = function () {
                    /* this card's own canvas (not the page's by id: a newer card's) */
                    var gc = /** @type {HTMLCanvasElement | null} */ ((modal.querySelector('#lm-go-graph')) as HTMLCanvasElement | null);
                    if (!gc || !gc.isConnected) {
                        if (hooks) hooks.off('themeChange', drawGraph);
                        if (self._lmGoGraphRedraw === drawGraph) self._lmGoGraphRedraw = null;
                        return;
                    }
                    try {
                        var cs = getComputedStyle(document.documentElement);
                        var gmc = cs.getPropertyValue('--lm-mc').trim() || mc, gtc2 = cs.getPropertyValue('--lm-tc2').trim() || tc2;
                        var gx = /** @type {CanvasRenderingContext2D} */ ((gc.getContext('2d')) as CanvasRenderingContext2D);
                        var gw = gc.width, gh = gc.height, gmax = 1;
                        gx.clearRect(0, 0, gw, gh);
                        for (var gi = 0; gi < graph.length; gi++) if (graph[gi]! > gmax) gmax = graph[gi]!;
                        gx.beginPath();
                        for (gi = 0; gi < graph.length; gi++) {
                            var px = gi / (graph.length - 1) * (gw - 2) + 1, py = gh - 2 - graph[gi]! / gmax * (gh - 14);
                            if (gi) gx.lineTo(px, py); else gx.moveTo(px, py);
                        }
                        gx.strokeStyle = gmc; gx.lineWidth = 1.5; gx.stroke();
                        gx.lineTo(gw - 1, gh - 1); gx.lineTo(1, gh - 1); gx.closePath();
                        gx.globalAlpha = 0.18; gx.fillStyle = gmc; gx.fill(); gx.globalAlpha = 1;
                        gx.fillStyle = gtc2; gx.font = '10px sans-serif'; gx.textAlign = 'right';
                        gx.fillText(fmtMass(gmax), gw - 4, 10);
                    } catch (e) { }
                };
                drawGraph();
                if (hooks) { hooks.on('themeChange', drawGraph); self._lmGoGraphRedraw = drawGraph; }
                /* #270 RESP-11: the hook goes with the card (it waited for the next theme change or card) */
                goControl.onRetire(function () {
                    if (hooks) hooks.off('themeChange', drawGraph);
                    if (self._lmGoGraphRedraw === drawGraph) self._lmGoGraphRedraw = null;
                });
            }
            var bestRow = this._lmRefreshBestRow = function () {
                if (!goControl.isCurrent()) return;
                var card = modal.querySelector('.lm-go-card');
                if (!card) return;
                var nb = window.application && application._lmNewBest;
                var fresh = nb && Date.now() - (nb.at || 0) < 8000;
                var b = (fresh && (/** @type {LmNewBest} */ (((nb)) as LmNewBest)).best) || _lmPersonalBests().best;
                if (!b || !b.g) return;
                var row = document.getElementById('lm-go-best');
                if (!row) {
                    row = document.createElement('div');
                    row.id = 'lm-go-best';
                    row.style.cssText = 'padding:0 12px 10px;font-size:11px;text-align:center;white-space:pre-line;color:' + vtc2 + ';';
                    card.appendChild(row);
                }
                var rec = fresh && ((/** @type {LmNewBest} */ (((nb)) as LmNewBest)).mass || (/** @type {LmNewBest} */ (((nb)) as LmNewBest)).time);
                var sess = '';
                try { sess = _lmSessionStats(); } catch (eS) { sess = ''; }
                row.textContent = (rec ? '\ud83c\udfc5 ' + ((/** @type {LmNewBest} */ (((nb)) as LmNewBest)).mass && (/** @type {LmNewBest} */ (((nb)) as LmNewBest)).time ? lmT('game2.newBestBoth') : ((/** @type {LmNewBest} */ (((nb)) as LmNewBest)).mass ? lmT('game2.newBestMass') : lmT('game2.newBestTime'))) + ' \u00b7 ' : '') +
                    lmT('game2.allTime', [fmtMass(b.m), fmtTime(Math.round(b.t / 1000)), b.g]) +
                    /* the session line (owner 2026-12-11: here, no longer under the menu footer) */
                    (sess ? '\n' + sess : '');
                row.style.color = rec ? vmc : vtc2;
            };
            this._lmRefreshBestRow();
            goControl.onRetire(function () { if (self._lmRefreshBestRow === bestRow) self._lmRefreshBestRow = undefined; });
            /* Attach close button click */
            var closeBtn = document.getElementById('lm-go-close');
            if (closeBtn) closeBtn.addEventListener('click', function(e) { e.stopPropagation(); dismissGameOver(); });
            if (brResult) {
                var bindBrSpec = function () {
                    var specBtn = document.getElementById('lm-go-br-spec');
                    /* the existing in-game spectator (spect-controller.ts), never a second path */
                    if (specBtn) specBtn.addEventListener('click', function (e) {
                        e.stopPropagation();
                        if (!goControl.isCurrent()) return;
                        if (window.lmSpecMode !== 'ingame') goSelf._lmSpecSetMode('ingame');
                        goControl.dismiss();
                    });
                };
                bindBrSpec();
                var brRefresh = this._lmRefreshBrStandings = function () {
                    if (!goControl.isCurrent()) return;
                    var box = document.getElementById('lm-go-br'), tt = document.getElementById('lm-go-title-text');
                    if (box) { box.innerHTML = brStandingsHtml(); bindBrSpec(); }
                    if (tt) { var k = brTitleKey(); tt.setAttribute('data-i18n', k); tt.textContent = _lmTH(k, ''); }
                };
                goControl.onRetire(function () { if (self._lmRefreshBrStandings === brRefresh) self._lmRefreshBrStandings = undefined; });
            }
            var watchBtn = document.getElementById('lm-go-watch'), _lmGoWatchSelf = this;
            if (watchBtn) watchBtn.addEventListener('click', function (e) { e.stopPropagation(); if (!goControl.isCurrent() || _lmGoWatchSelf._lmKiller !== _lmK) return; if (_lmGoWatchSelf._lmWatchKiller()) goControl.dismiss(); });
            /* One action: share the image natively, or save it where file sharing is unavailable.
             * If the card cannot be rendered, copy the text instead. No extra menu or social-site popup. */
            var shareBtn: LmShareBtn | null = document.getElementById('lm-go-share');
            var shareBlob: Blob | null = null, cardState = 0, cardWait: Array<() => void> = [];
            var nativeFailed = false;
            var drawCard = function (cb: () => void) {
                if (cardState === 2) { cb(); return; }
                cardWait.push(cb);
                if (cardState === 1) return;
                cardState = 1;
                _lmRenderMatchCard(function (blob) {
                    shareBlob = blob;
                    cardState = 2;
                    if (shareBtn) shareBtn._lmCardReady = true;
                    var waiting = cardWait;
                    cardWait = [];
                    waiting.forEach(function (f) { f(); });
                });
            };
            /* Prepare the image before the click to retain the browser's transient user activation.
             * Do not do background work while another multibox player is alive. */
            if (shareBtn && typeof navigator.share === 'function') setTimeout(function () {
                if (!goUnits && goControl.isCurrent() && shareBtn && shareBtn.isConnected) drawCard(function () { });
            }, 300);
            if (shareBtn) shareBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                const btn = shareBtn;
                if (!btn || btn._lmBusy || !goControl.interact()) return;
                btn._lmBusy = true;
                btn.style.opacity = '0.5';
                var done = function () { btn._lmBusy = false; btn.style.opacity = ''; };
                var lines: string[] = [];
                var rowsEl = modal.querySelectorAll('.lm-go-row');
                for (var ri = 0; ri < rowsEl.length; ri++) {
                    var lb = rowsEl[ri].querySelector('.lm-go-label'), vl = rowsEl[ri].querySelector('.lm-go-value');
                    if (lb && vl) lines.push(lb.textContent + ': ' + vl.textContent);
                }
                /* i18n-ok: Legend Mod is the name */
                var title = 'Legend Mod - ' + lmT('game2.matchCompleteTitle');
                var text = title + '\n' + lines.join('\n');
                var url = 'https://www.legendmod.ml/';
                var copyStats = function () {
                    var copy = window.LM && window.LM.utils && window.LM.utils.copyText;
                    if (typeof copy !== 'function') { done(); if (window.toastr) toastr.warning(_lmTH('game2.copyFailed', '')); return; }
                    try {
                        copy(text + '\n' + url, function (ok: boolean) {
                            done();
                            if (goControl.isCurrent() && window.toastr) {
                                if (ok) toastr.success(_lmTH('copyStats', '') + ' ✓');
                                else toastr.warning(_lmTH('game2.copyFailed', ''));
                            }
                        });
                    } catch (err) { done(); if (window.toastr) toastr.warning(_lmTH('game2.copyFailed', '')); }
                };
                drawCard(function () {
                    if (!goControl.isCurrent()) { done(); return; }
                    var blob = shareBlob;
                    var sheet: ShareData | null = null;
                    if (!nativeFailed && typeof navigator.share === 'function') {
                        if (blob && typeof File === 'function' && typeof navigator.canShare === 'function') {
                            try {
                                var file = new File([blob], 'legend-mod-match.png', { type: 'image/png' });
                                if (navigator.canShare({ files: [file] })) sheet = { title: title, text: text, url: url, files: [file] };
                            } catch (err) { }
                        } else if (!blob) sheet = { title: title, text: text, url: url };
                        if (sheet) {
                            var refused = function (err: unknown) {
                                done();
                                if (!goControl.isCurrent()) return;
                                /* Cancelling is intentional: never save or copy after cancellation. */
                                if (err && (err as { name?: unknown }).name === 'AbortError') return;
                                nativeFailed = true;
                                if (window.toastr) toastr.info(lmT('pkg.hf.shareAgain'));
                            };
                            try { navigator.share(sheet).then(done, refused); } catch (err) { refused(err); }
                            return;
                        }
                    }
                    if (!blob) { copyStats(); return; }
                    var objectUrl: string | null = null, anchor: HTMLAnchorElement | null = null;
                    try {
                        objectUrl = URL.createObjectURL(blob);
                        anchor = document.createElement('a');
                        anchor.href = objectUrl;
                        anchor.download = 'legend-mod-match-' + Date.now() + '.png';
                        document.body.appendChild(anchor);
                        anchor.click();
                        if (window.toastr) toastr.success(_lmTH('game2.cardDownloaded', ''));
                    } catch (err) {
                        if (window.toastr) toastr.warning(_lmTH('game2.cardFailed', ''));
                    } finally {
                        if (anchor) anchor.remove();
                        if (objectUrl) { var savedUrl = objectUrl; setTimeout(function () { URL.revokeObjectURL(savedUrl); }, 5000); }
                        done();
                    }
                });
            });

            /* ═══ MATCH CARD RENDERER ═══ */
            /* Generates a branded 1200×630 canvas image with player stats. callback runs once, null when
             * there is no card: the Share button waits busy for it, so a canvas the browser
             * refuses (getContext null once its canvas memory is used up, as on iOS) or a draw that
             * throws must still settle the action */
            /** @param {(blob: Blob | null, canvas?: HTMLCanvasElement) => void} callback */
            function _lmRenderMatchCard(callback: (blob: Blob | null, canvas?: HTMLCanvasElement) => void) {
                var called = false;
                var once = function (blob: Blob | null, canvas?: HTMLCanvasElement) {
                    if (called) return;
                    called = true;
                    callback(blob, canvas);
                };
                try { _lmDrawMatchCard(once); } catch (err) {
                    console.warn('[LM] Match card not drawn:', err);
                    once(null);
                }
            }
            /** @param {(blob: Blob | null, canvas?: HTMLCanvasElement) => void} callback */
            function _lmDrawMatchCard(callback: (blob: Blob | null, canvas?: HTMLCanvasElement) => void) {
                var W = 1200, H = 630;
                var c = document.createElement('canvas');
                c.width = W; c.height = H;
                var ctx = /** @type {CanvasRenderingContext2D} */ ((c.getContext('2d')) as CanvasRenderingContext2D);

                /* Background gradient */
                var bg = ctx.createLinearGradient(0, 0, W, H);
                bg.addColorStop(0, '#0a1628');
                bg.addColorStop(0.5, '#0d2137');
                bg.addColorStop(1, '#0a1628');
                ctx.fillStyle = bg;
                ctx.fillRect(0, 0, W, H);

                /* Subtle grid pattern */
                ctx.strokeStyle = 'rgba(1,217,204,0.04)';
                ctx.lineWidth = 1;
                for (var gx = 0; gx < W; gx += 40) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
                for (var gy = 0; gy < H; gy += 40) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }

                /* Top accent bar */
                var accent = ctx.createLinearGradient(0, 0, W, 0);
                accent.addColorStop(0, mc);
                accent.addColorStop(1, '#7c3aed');
                ctx.fillStyle = accent;
                ctx.fillRect(0, 0, W, 5);

                /* "MATCH COMPLETE" title */
                ctx.fillStyle = '#ffffff';
                ctx.font = 'bold 42px "Segoe UI", Arial, sans-serif';
                ctx.textAlign = 'center';
                ctx.letterSpacing = '2px';
                ctx.fillText(lmT('game2.matchComplete'), W / 2, 66);

                /* Divider line */
                var divGrad = ctx.createLinearGradient(200, 0, W - 200, 0);
                divGrad.addColorStop(0, 'rgba(1,217,204,0)');
                divGrad.addColorStop(0.5, mc);
                divGrad.addColorStop(1, 'rgba(1,217,204,0)');
                ctx.fillStyle = divGrad;
                ctx.fillRect(200, 88, W - 400, 2);

                /* Stat cards — 2×2 grid */
                var cardStats = [
                    { label: window.lmT('highestMass'), value: brResult ? brShareValue('highestMass') : fmtMass((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).highestMass || (/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).finalMass), icon: '👑' },
                    { label: lmT('game2.bestRank'), value: brResult ? brShareValue('topPosition') : (/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).topPosition ? '#' + (/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).topPosition : '—', icon: '🏆' },
                    { label: lmT('game2.survival'), value: brResult ? brShareValue('timeAlive') : fmtTime((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).timeTotal || (/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).longestTimeAlive || 0), icon: '⏱️' },
                    { label: lmT('game2.eliminations'), value: brResult ? brShareValue('playersEaten') : String((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).playersEaten || 0), icon: '⚔️' }
                ];

                var cardW = 240, cardH = 150, gapX = 40, gapY = 26;
                var startX = (W - (cardW * 2 + gapX)) / 2;
                var startY = 116;

                for (var ci = 0; ci < 4; ci++) {
                    var col = ci % 2, row = Math.floor(ci / 2);
                    var cx = startX + col * (cardW + gapX);
                    var cy = startY + row * (cardH + gapY);

                    /* Card background */
                    ctx.fillStyle = 'rgba(0,36,62,0.7)';
                    _lmRoundRect(ctx, cx, cy, cardW, cardH, 10);
                    ctx.fill();

                    /* Card border */
                    ctx.strokeStyle = 'rgba(1,217,204,0.2)';
                    ctx.lineWidth = 1;
                    _lmRoundRect(ctx, cx, cy, cardW, cardH, 10);
                    ctx.stroke();

                    /* Icon */
                    ctx.font = '28px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
                    ctx.textAlign = 'center';
                    ctx.fillText(cardStats[ci].icon, cx + cardW / 2, cy + 40);

                    /* Value */
                    ctx.fillStyle = mc;
                    ctx.font = 'bold 36px "Segoe UI", Arial, sans-serif';
                    ctx.fillText(cardStats[ci].value, cx + cardW / 2, cy + 85);

                    /* Label */
                    ctx.fillStyle = '#8096a7';
                    ctx.font = '14px "Segoe UI", Arial, sans-serif';
                    ctx.fillText(cardStats[ci].label, cx + cardW / 2, cy + 115);
                }

                /* Additional stats row */
                var extraStats = [
                    { label: window.lmT('foodEaten'), value: brResult ? brShareValue('foodEaten') : String((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).foodEaten || 0) },
                    { label: window.lmT('massConsumed'), value: brResult ? brShareValue('massConsumed') : fmtMass((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).massConsumed || 0) },
                    { label: window.lmT('virusesEaten'), value: brResult ? brShareValue('virusesEaten') : String((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).virusesEaten || 0) }
                ];
                var extraY = startY + 2 * cardH + gapY + 20;
                var extraH = 50;
                var extraW = (cardW * 2 + gapX) / 3 - 10;
                for (var ei = 0; ei < 3; ei++) {
                    var ex = startX + ei * (extraW + 15);
                    ctx.fillStyle = 'rgba(0,36,62,0.5)';
                    _lmRoundRect(ctx, ex, extraY, extraW, extraH, 6);
                    ctx.fill();
                    ctx.fillStyle = '#8096a7';
                    ctx.font = '11px "Segoe UI", Arial, sans-serif';
                    ctx.textAlign = 'center';
                    ctx.fillText(extraStats[ei].label, ex + extraW / 2, extraY + 18);
                    ctx.fillStyle = '#ffffff';
                    ctx.font = 'bold 18px "Segoe UI", Arial, sans-serif';
                    ctx.fillText(extraStats[ei].value, ex + extraW / 2, extraY + 40);
                }

                /* "Can you beat my score?" */
                ctx.fillStyle = '#ffffff';
                ctx.font = 'italic 22px "Segoe UI", Arial, sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(lmT('game2.beatMyScore'), W / 2, extraY + extraH + 36, W - 80);

                /* Bottom bar with URL */
                ctx.fillStyle = 'rgba(0,0,0,0.3)';
                ctx.fillRect(0, H - 45, W, 45);
                var urlGrad = ctx.createLinearGradient(0, 0, W, 0);
                urlGrad.addColorStop(0, mc);
                urlGrad.addColorStop(1, '#7c3aed');
                ctx.fillStyle = urlGrad;
                ctx.fillRect(0, H - 45, W, 2);

                ctx.fillStyle = mc;
                ctx.font = 'bold 16px "Segoe UI", Arial, sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('www.legendmod.ml', W / 2, H - 16);

                /* Convert to blob and callback */
                try {
                    c.toBlob(function (blob) {
                        callback(blob, c);
                    }, 'image/png');
                } catch (err) {
                    callback(null, c);
                }
            }

            /* Rounded rect helper (no built-in roundRect in older Chrome) */
            /**
             * @param {CanvasRenderingContext2D} ctx
             * @param {number} x
             * @param {number} y
             * @param {number} w
             * @param {number} h
             * @param {number} r
             */
            function _lmRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
                ctx.beginPath();
                ctx.moveTo(x + r, y);
                ctx.lineTo(x + w - r, y);
                ctx.quadraticCurveTo(x + w, y, x + w, y + r);
                ctx.lineTo(x + w, y + h - r);
                ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
                ctx.lineTo(x + r, y + h);
                ctx.quadraticCurveTo(x, y + h, x, y + h - r);
                ctx.lineTo(x, y + r);
                ctx.quadraticCurveTo(x, y, x + r, y);
                ctx.closePath();
            }

            /* Keep the result until an explicit close or a new game. */
            var goUnits = typeof lmMbLiving === 'function' && lmMbLiving() - (lmMbAlive(window.legendmod) ? 1 : 0) > 0;
            if (!goControl.canBuild()) {
                goControl.retire();
                return;
            }
            if (goUnits) {
                modal.style.pointerEvents = 'none';
                if (closeBtn) closeBtn.style.pointerEvents = 'auto';
            }
        }
    });
    /* The page's side of the protobuf responses (event-driven EV-8, ARCH-A7): world/proto-*.js do not
     * touch the page, they announce it on _lmHooks (LmHookMap) and the page follows here, at once:
     * uiNotice shows a toast, uiDocEvent dispatches the DOM event its listeners have always taken,
     * accountChanged shows the login's agar.io UID in the profile tab. */
    var uiHooks = window._lmHooks;
    if (uiHooks) {
        uiHooks.on('uiNotice', function (n) {
            if (!window.toastr) return;
            /** @type {LmToastr} */
            var t: LmToastr = toastr;
            t[n.kind](n.message, n.title, n.options);
        });
        uiHooks.on('uiDocEvent', function _lmUiDocEventDispatch(e) {
            document.dispatchEvent(new CustomEvent(e.name, { detail: e.detail }));
        });
        uiHooks.on('accountChanged', function (a) {
            var uidInput = document.getElementById('UserProfileUUID1');
            if (uidInput && 'value' in uidInput) uidInput.value = a.uid;
        });
    }
    window._lmCore_match_results = true;
})();
