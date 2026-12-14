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
        showSessionStats(u: LmSessionStats | null | undefined) {
            /* no Game Over card for a death Replay Studio handles again to rebuild (lmReplayChatCut) */
            if (!u || window._lmReplayQuiet || (typeof window !== 'undefined' && window.legendmod && window.legendmod !== this)) return;
            function lmMakeGameOverCard(conn: LmConnection): LmGameOverCardControl {
                var seq = conn._connectSeq, sock = conn.socket, creationLife = conn._lmLife;
                var card: HTMLElement | null = null;
                var timer: number | null = null;
                var revision = 0;
                var phase: 'idle' | 'waiting' | 'fading' | 'retired' = 'idle';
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

                function invalidate() {
                    ++revision;
                    var old = timer;
                    timer = null;
                    if (old !== null && conn._lmGameOverCard === control &&
                        conn._gameOverDismissTimer === old) {
                        clearTimeout(old);
                        conn._gameOverDismissTimer = null;
                    }
                }
                function retire() {
                    invalidate();
                    phase = 'retired';
                    if (conn._lmGameOverCard === control) conn._lmGameOverCard = null;
                    var old = card;
                    card = null;
                    if (old && old.parentNode) old.parentNode.removeChild(old);
                }
                function attach(el: HTMLElement) {
                    if (!canBuild() || card) return false;
                    card = el;
                    return isCurrent();
                }
                function dismiss() {
                    var el = card;
                    if (!el || !isCurrent() || phase === 'fading') return;
                    invalidate();
                    phase = 'fading';
                    var token = revision, life = conn._lmLife;
                    el.style.animation = 'lmGoSlideOut 0.3s ease forwards';
                    setTimeout(function () {
                        if (!isCurrent() || revision !== token || phase !== 'fading' ||
                            conn._lmLife !== life) return;
                        retire();
                    }, 350);
                }
                function schedule(ms: number) {
                    var el = card;
                    if (!el || !isCurrent() || phase === 'fading' ||
                        (el.dataset && el.dataset['lmInteracted'] === '1')) return;
                    invalidate();
                    phase = 'waiting';
                    var token = revision, life = conn._lmLife;
                    var id = setTimeout(function () {
                        if (!isCurrent() || revision !== token || phase !== 'waiting' ||
                            conn._lmLife !== life || timer !== id ||
                            conn._gameOverDismissTimer !== id) return;
                        dismiss();
                    }, ms);
                    timer = id;
                    conn._gameOverDismissTimer = id;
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
                    var el = card;
                    if (!el || !isCurrent()) { retire(); return; }
                    if (phase === 'fading') { retire(); return; }
                    if (el.dataset && el.dataset['lmInteracted'] === '1') return;
                    el.style.pointerEvents = 'none';
                    var x = typeof el.querySelector === 'function' ? el.querySelector('#lm-go-close') as HTMLElement | null : document.getElementById('lm-go-close');
                    if (x) x.style.pointerEvents = 'auto';
                    schedule(3000);
                }
                var control: LmGameOverCardControl = {
                    canBuild: canBuild, attach: attach, isCurrent: isCurrent, schedule: schedule,
                    dismiss: dismiss, interact: interact, onSpawn: onSpawn, retire: retire
                };
                return control;
            }
            var goSelf = this;
            if (typeof goSelf._lmEmitGameStats === 'function') goSelf._lmEmitGameStats(u);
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

            /* who ate me, when known (lmKillerShown: the death recap's rule while it records eats) */
            var _lmK = this._lmKiller, _lmKS = lmKillerShown();
            if (_lmKS) {
                var _lmKName = _lmKS.virus ? _lmTH('game2.virus', '') : (_lmKS.nick ? application.escapeHTML(_lmKS.nick) : _lmTH('game2.unnamedCell', ''));
                stats.unshift({ icon: '\ud83d\udde1\ufe0f', k: 'eatenBy', label: _lmTH('eatenBy', ''), value: _lmKName + (_lmKS.virus || _lmKS.mass == null ? '' : ' (' + fmtMass(_lmKS.mass) + ')'), accent: true });
            }
            /* "Watch killer": only when the server sent the eating cell's id (lmKiller field 5) */
            var _lmKWatch = _lmK && Date.now() - _lmK.at < 15000 && _lmK.cellId && !_lmK.virus;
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
                /* #200: the copy, share and picture buttons are Font Awesome 4.7 icons (the bundled set), not emoji */
                '<button type="button" id="lm-go-copy" class="lm-go-btn" data-i18n-title="copyStats" title="' + _lmTH('copyStats', '') + '" data-i18n-aria-label="copyStats" aria-label="' + _lmTH('copyStats', '') + '" style="left:12px;"><i class="fa fa-clipboard" aria-hidden="true"></i></button>' +
                '<button type="button" id="lm-go-share" class="lm-go-btn" data-i18n-title="shareStats" title="' + _lmTH('shareStats', '') + '" data-i18n-aria-label="shareStats" aria-label="' + _lmTH('shareStats', '') + '" style="left:40px;"><i class="fa fa-link" aria-hidden="true"></i></button>' +
                '<button type="button" id="lm-go-dlcard" class="lm-go-btn" data-i18n-title="game2.downloadCard" title="' + _lmTH('game2.downloadCard', '') + '" data-i18n-aria-label="game2.downloadCard" aria-label="' + _lmTH('game2.downloadCard', '') + '" style="left:68px;"><i class="fa fa-camera" aria-hidden="true"></i></button>' +
                '<div class="lm-go-title" style="font-size:18px;font-weight:700;color:' + vmc + ';letter-spacing:1px;text-transform:uppercase;">' +
                '☠️ ' + '<span data-i18n="gameOver">' + _lmTH('gameOver', '') + '</span></div>' +
                '</div>' +

                /* Stats */
                '<div style="padding:8px 12px 12px;">' + rows + '</div>' +
                (_lmKWatch ? '<div style="padding:0 12px 10px;text-align:center;"><button id="lm-go-watch" type="button" style="background:' + vmc + ';color:var(--lm-btn-tc,#fff);border:0;border-radius:var(--lm-radius-s,4px);padding:5px 14px;font-size:12px;font-weight:700;cursor:pointer;">\ud83d\udc41\ufe0f <span data-i18n="watchKiller">' + _lmTH('watchKiller', '') + '</span></button></div>' : '') + // i18n-ok: an icon before the translated label
                (_lmGraph ? '<div style="padding:0 12px 12px;"><canvas id="lm-go-graph" width="276" height="60" style="width:276px;height:60px;display:block;max-width:100%;border-radius:var(--lm-radius-s,4px);background:rgba(0,0,0,0.2);"></canvas></div>' : '') +

                /* referral link (hidden on very small viewports to keep card compact); sharing the
                 * match card is the share icon in the header */
                '<div class="lm-go-extra">' +

                /* Referral / invite link */
                '<div style="padding:0 12px 10px;text-align:center;">' +
                '<div id="lm-go-reflink" style="' +
                'display:flex;align-items:center;gap:6px;background:rgba(0,0,0,0.2);' +
                'border-radius:var(--lm-radius-s,6px);padding:4px 8px;cursor:pointer;' +
                'transition:background 0.15s;" ' +
                'onmouseover="this.style.background=\'rgba(0,0,0,0.35)\'" ' +
                'onmouseout="this.style.background=\'rgba(0,0,0,0.2)\'">' +
                '<span style="font-size:11px;"><i class="fa fa-link" aria-hidden="true"></i></span>' +
                '<input id="lm-go-refurl" readonly style="' +
                'flex:1;background:transparent;border:0;color:' + vtc2 + ';' +
                'font-size:10px;font-family:monospace;cursor:pointer;outline:0;' +
                'overflow:hidden;text-overflow:ellipsis;" value="">' +
                '<span style="font-size:10px;color:' + vmc + ';font-weight:700;white-space:nowrap;" data-i18n="game2.copy">' + _lmTH('game2.copy', '') + '</span>' +
                '</div></div>' +
                '</div>' + /* close .lm-go-extra */

                '</div></div>';

            /* Dismiss helper */
            function dismissGameOver() {
                goControl.dismiss();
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
                    /* #200 review UI200-R06 follow-up: on a touch screen the header buttons have the shared control
                     * size (ui-kit.js --lm-w-ctl, 36px on coarse pointers) instead of 24px; at that size the three on
                     * the left would run into the title, so they sit in one row with the close button on the right
                     * and the title below it (the card scrolls when the screen is short) */
                    '@media (pointer:coarse){.lm-go-head{display:flex;flex-wrap:wrap;align-items:center;gap:4px}' +
                    '.lm-go-head .lm-go-btn{position:static;width:var(--lm-w-ctl,36px);height:var(--lm-w-ctl,36px);font-size:16px}' +
                    '.lm-go-head #lm-go-close{order:1;margin-left:auto}.lm-go-head .lm-go-title{order:2;flex:1 0 100%}}' +
                    '.lm-go-value{font-size:13px;font-weight:700;text-align:right;min-width:60px}' +
                    '@media(max-height:500px){.lm-go-extra{display:none}.lm-go-row{padding:2px 4px}}';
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
                    var gc = /** @type {HTMLCanvasElement | null} */ ((document.getElementById('lm-go-graph')) as HTMLCanvasElement | null);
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
            }
            this._lmRefreshBestRow = function () {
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
            /* Attach close button click */
            var closeBtn = document.getElementById('lm-go-close');
            if (closeBtn) closeBtn.addEventListener('click', function(e) { e.stopPropagation(); dismissGameOver(); });
            var watchBtn = document.getElementById('lm-go-watch'), _lmGoWatchSelf = this;
            if (watchBtn) watchBtn.addEventListener('click', function (e) { e.stopPropagation(); if (!goControl.isCurrent()) return; if (_lmGoWatchSelf._lmWatchKiller()) dismissGameOver(); });
            var copyBtn = document.getElementById('lm-go-copy');
            if (copyBtn) copyBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                if (!goControl.isCurrent()) return;
                var lines = [];
                var rowsEl = modal.querySelectorAll('.lm-go-row');
                for (var ri = 0; ri < rowsEl.length; ri++) {
                    var lb = rowsEl[ri].querySelector('.lm-go-label'), vl = rowsEl[ri].querySelector('.lm-go-value');
                    if (lb && vl) lines.push(lb.textContent + ': ' + vl.textContent);
                }
                var text = 'Legend Mod - ' + window.lmT('gameOver') + '\n' + lines.join('\n');
                /** @param {boolean} ok */
                var done = function (ok: boolean) {
                    if (!goControl.isCurrent()) return;
                    if (window.toastr) ok ? toastr.success(_lmTH('copyStats', '') + ' ✓') : toastr.warning(_lmTH('game2.copyFailed', ''));
                };
                /* the one clipboard write, LM.utils.copyText (modules/utils/clipboard.js: the clipboard
                 * API, else a hidden text box; loaded before the engine) */
                var copy = window.LM && window.LM.utils && window.LM.utils.copyText;
                if (typeof copy === 'function') copy(text, done);
                else done(false);
            });
            /* Share (the one share button; there was also a "Share match card" button): the match card
             * image with the text and your link through the phone/browser share sheet, the text and
             * link alone where files cannot be shared, else a tweet in a new tab. Cancelling the sheet
             * is no error. Saving the image is the camera icon. */
            /** @type {LmShareBtn | null} */
            var shareBtn: LmShareBtn | null = document.getElementById('lm-go-share');
            /* The share sheet needs the tap itself (a browser refuses it a moment later, Safari at
             * once), so the card is drawn before: while the Game Over card is shown, just after it
             * has appeared (a tap before that waits for it). One share at a time: the button waits
             * until the sheet is closed. When the sheet refuses (other than the player cancelling),
             * nothing else opens by itself (a second sheet or a tweet without a tap is blocked):
             * the next tap tries the text and the link, then a tweet. The card then stays until it
             * is closed (no auto-dismiss after a tap on Share). */
            var shareCard = /** @type {File | null} */ ((null) as File | null), shareStep = 0, cardState = 0, cardWait = /** @type {Array<() => void>} */ (([]) as Array<() => void>);
            var canShareFile = !!((/** @type {Partial<Navigator>} */ (((navigator)) as Partial<Navigator>)).share && (/** @type {Partial<Navigator>} */ (((navigator)) as Partial<Navigator>)).canShare && typeof File === 'function');
            /** @param {() => void} cb */
            var drawCard = function (cb: () => void) {
                if (cardState === 2) { cb(); return; }
                cardWait.push(cb);
                if (cardState === 1) return;
                cardState = 1;
                _lmRenderMatchCard(function (blob) {
                    try { shareCard = blob ? new File([blob], 'legend-mod-match.png', { type: 'image/png' }) : null; } catch (err) { shareCard = null; }
                    cardState = 2;
                    /* readable flag only (the tests wait for it instead of a fixed delay) */
                    if (shareBtn) shareBtn._lmCardReady = true;
                    var w = cardWait;
                    cardWait = [];
                    w.forEach(function (f) { f(); });
                });
            };
            /* not while multibox units still play (goUnits, set below before this runs: the card
             * closes after 3 s); a tap on Share then draws it first */
            if (shareBtn && canShareFile) setTimeout(function () { if (!goUnits && goControl.isCurrent() && (/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn)).isConnected) drawCard(function () { }); }, 300);
            if (shareBtn) shareBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                if ((/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn))._lmBusy) return;
                if (!goControl.interact()) return;
                var where = '';
                try { where = [$('#region').val() === 'Private' ? '' : $('#region option:selected').text(), $('#gamemode option:selected').text()].map(function (v) { return String(v || '').trim(); }).filter(Boolean).join(' '); } catch (err) { }
                var text = (where ? lmT('game2.shareTextOn', [fmtMass(u.highestMass || u.finalMass), fmtTime(u.timeTotal || u.longestTimeAlive || 0), where.slice(0, 60)]) : lmT('game2.shareText', [fmtMass(u.highestMass || u.finalMass), fmtTime(u.timeTotal || u.longestTimeAlive || 0)])) + ' - Legend Mod';
                var _sNick = '';
                try { _sNick = String($('#nick').val() || '').trim().replace(/[^A-Za-z0-9_\-]/g, '').slice(0, 30); } catch(e2) {}
                var url = 'https://www.legendmod.ml/' + (_sNick ? '?ref=' + _sNick : '');
                var tweet = function () { window.open('https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(url), '_blank', 'noopener'); };
                /* i18n-ok: Legend Mod is the name */ var data = { title: 'Legend Mod - ' + lmT('game2.matchCompleteTitle'), text: text, url: url };
                /* tapped before the card is ready: it is finished first (the browser still counts
                 * the tap for a moment; a refusal goes to the text and link on the next tap) */
                if (shareStep === 0 && canShareFile && cardState !== 2) {
                    (/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn))._lmBusy = true;
                    (/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn)).style.opacity = '0.5';
                    drawCard(function () { (/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn))._lmBusy = false; openSheet(); });
                    return;
                }
                openSheet();
                function openSheet() {
                var done = function () { (/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn))._lmBusy = false; (/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn)).style.opacity = ''; };
                if (!goControl.isCurrent()) { done(); return; }
                var withFile = /** @type {ShareData | null} */ ((null) as ShareData | null);
                if (shareStep === 0 && shareCard) {
                    try { if (navigator.canShare({ files: [shareCard] })) withFile = { title: data.title, text: data.text, url: data.url, files: [shareCard] }; } catch (err) { withFile = null; }
                }
                var sheet = withFile || (shareStep <= 1 && (/** @type {Partial<Navigator>} */ (((navigator)) as Partial<Navigator>)).share ? data : null);
                if (!sheet) { done(); tweet(); return; }
                /** @param {unknown} err */
                var refused = function (err: unknown) {
                    done();
                    /* i18n-ok: AbortError is an error name */ if (err && (/** @type {{ name?: unknown }} */ (((err)) as { name?: unknown })).name === 'AbortError') return;
                    shareStep = withFile ? 1 : 2;
                    if (window.toastr) toastr.info(lmT('pkg.hf.shareAgain'));
                };
                (/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn))._lmBusy = true;
                (/** @type {LmShareBtn} */ (((shareBtn)) as LmShareBtn)).style.opacity = '0.5';
                try {
                    var pr = navigator.share(sheet);
                    if (pr && typeof pr.then === 'function') pr.then(done, refused);
                    else done();
                } catch (err) { refused(err); }
                }
            });

            /* ═══ MATCH CARD RENDERER ═══ */
            /* Generates a branded 1200×630 canvas image with player stats. callback runs once, null when
             * there is no card: Share and the camera button wait busy for it, so a canvas the browser
             * refuses (getContext null once its canvas memory is used up, as on iOS) or a draw that
             * throws left both dead until the card was closed */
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

                /* "LEGEND MOD" header */
                ctx.fillStyle = mc;
                ctx.font = 'bold 18px "Segoe UI", Arial, sans-serif';
                ctx.textAlign = 'center';
                ctx.letterSpacing = '4px';
                ctx.fillText('☠ LEGEND MOD', W / 2, 50);

                /* "MATCH COMPLETE" title */
                ctx.fillStyle = '#ffffff';
                ctx.font = 'bold 42px "Segoe UI", Arial, sans-serif';
                ctx.letterSpacing = '2px';
                ctx.fillText(lmT('game2.matchComplete'), W / 2, 100);

                /* Divider line */
                var divGrad = ctx.createLinearGradient(200, 0, W - 200, 0);
                divGrad.addColorStop(0, 'rgba(1,217,204,0)');
                divGrad.addColorStop(0.5, mc);
                divGrad.addColorStop(1, 'rgba(1,217,204,0)');
                ctx.fillStyle = divGrad;
                ctx.fillRect(200, 118, W - 400, 2);

                /* Stat cards — 2×2 grid */
                var cardStats = [
                    { label: window.lmT('highestMass'), value: fmtMass((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).highestMass || (/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).finalMass), icon: '👑' },
                    { label: lmT('game2.bestRank'), value: (/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).topPosition ? '#' + (/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).topPosition : '—', icon: '🏆' },
                    { label: lmT('game2.survival'), value: fmtTime((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).timeTotal || (/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).longestTimeAlive || 0), icon: '⏱️' },
                    { label: lmT('game2.eliminations'), value: String((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).playersEaten || 0), icon: '⚔️' }
                ];

                var cardW = 240, cardH = 150, gapX = 40, gapY = 30;
                var startX = (W - (cardW * 2 + gapX)) / 2;
                var startY = 150;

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
                    { label: window.lmT('foodEaten'), value: String((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).foodEaten || 0) },
                    { label: window.lmT('massConsumed'), value: fmtMass((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).massConsumed || 0) },
                    { label: window.lmT('virusesEaten'), value: String((/** @type {LmSessionStats} */ (((u)) as LmSessionStats)).virusesEaten || 0) }
                ];
                var extraY = startY + 2 * (cardH + gapY) + 10;
                var extraW = (cardW * 2 + gapX) / 3 - 10;
                for (var ei = 0; ei < 3; ei++) {
                    var ex = startX + ei * (extraW + 15);
                    ctx.fillStyle = 'rgba(0,36,62,0.5)';
                    _lmRoundRect(ctx, ex, extraY, extraW, 50, 6);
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
                ctx.fillText(lmT('game2.beatMyScore'), W / 2, H - 70);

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

            /* Download card button (camera icon in header) */
            /** @type {LmShareBtn | null} */
            var dlCardBtn: LmShareBtn | null = document.getElementById('lm-go-dlcard');
            if (dlCardBtn) dlCardBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                /* one save at a time, as Share: a quick second tap while the image is encoded saved it twice */
                if ((/** @type {LmShareBtn} */ (((dlCardBtn)) as LmShareBtn))._lmBusy) return;
                if (!goControl.interact()) return;
                (/** @type {LmShareBtn} */ (((dlCardBtn)) as LmShareBtn))._lmBusy = true;
                (/** @type {LmShareBtn} */ (((dlCardBtn)) as LmShareBtn)).style.opacity = '0.5';
                _lmRenderMatchCard(function (blob) {
                    (/** @type {LmShareBtn} */ (((dlCardBtn)) as LmShareBtn))._lmBusy = false;
                    (/** @type {LmShareBtn} */ (((dlCardBtn)) as LmShareBtn)).style.opacity = '';
                    if (!blob) { if (window.toastr) toastr.warning(_lmTH('game2.cardFailed', '')); return; }
                    var url = URL.createObjectURL(blob);
                    var a = document.createElement('a');
                    try {
                        a.href = url;
                        a.download = 'legend-mod-match-' + Date.now() + '.png';
                        document.body.appendChild(a);
                        a.click();
                    } finally {
                        a.remove();
                        setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
                    }
                    if (window.toastr) toastr.success(_lmTH('game2.cardDownloaded', '') + ' 📸');
                });
            });

            /* Referral / invite link: populate and wire up */
            var refLinkEl = document.getElementById('lm-go-reflink');
            var refUrlEl = /** @type {HTMLInputElement | null} */ ((document.getElementById('lm-go-refurl')) as HTMLInputElement | null);
            if (refLinkEl && refUrlEl) {
                /* Build referral URL using player nick or a generated ID */
                var _refNick = '';
                try { _refNick = String($('#nick').val() || '').trim().replace(/[^A-Za-z0-9_\-]/g, '').slice(0, 30); } catch(e) {}
                if (!_refNick) _refNick = 'player' + Math.floor(Math.random() * 90000 + 10000);
                var _refUrl = 'https://www.legendmod.ml/?ref=' + _refNick;
                refUrlEl.value = _refUrl;
                /* #200 review UI200-R06 follow-up: the link box copies on a click and, from the keyboard, on Enter or
                 * Space in its (focusable, read-only) field */
                var copyRef = function () {
                    if (!goControl.isCurrent()) return;
                    /* LM.utils.copyText (modules/utils/clipboard.js: the clipboard API, else a hidden
                     * text box); where both fail the link stays selected in its box to copy by hand */
                    var done = function (ok: boolean) {
                        if (!goControl.isCurrent()) return;
                        if (ok) { if (window.toastr) toastr.success(_lmTH('game2.inviteCopiedShare', '')); return; }
                        (/** @type {HTMLInputElement} */ (((refUrlEl)) as HTMLInputElement)).select();
                        if (window.toastr) toastr.warning(_lmTH('game2.copyFailed', ''));
                    };
                    var copy = window.LM && window.LM.utils && window.LM.utils.copyText;
                    if (typeof copy === 'function') copy(_refUrl, done);
                    else done(false);
                };
                refLinkEl.addEventListener('click', function (e) { e.stopPropagation(); copyRef(); });
                refUrlEl.addEventListener('keydown', function (e) {
                    if (e.key !== 'Enter' && e.key !== ' ' && e.keyCode !== 13 && e.keyCode !== 32) return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (!e.repeat) copyRef();
                });
            }

            /* Auto-dismiss via single LmGameOverCardControl owner (#179 POST-03). */
            var goUnits = typeof lmMbLiving === 'function' && lmMbLiving() - (lmMbAlive(window.legendmod) ? 1 : 0) > 0;
            if (!goControl.canBuild()) {
                goControl.retire();
                return;
            }
            if (goUnits) {
                modal.style.pointerEvents = 'none';
                if (closeBtn) closeBtn.style.pointerEvents = 'auto';
            }
            goControl.schedule(goUnits ? 3000 : 12000);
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
