// @ts-check
/* quests.js: the active quests list and its repaint ticker (displayActiveQuests).
 * Moved unchanged from LMexpress/engine/core/world/economy-handlers.js (#80 A3).
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);

    window._lmMergeDescriptors(LM, {

        /* A quest's configured text: its 'Visual - Quests' row, the goal converted by its
         * serverConversionDivisor and the description with that goal (the generic text without a row).
         * Pure: displayActiveQuests and the multibox roster's per-unit quests (lmEconomySummary) use it. */
        lmQuestDescribe(type: string, goal: unknown): LmQuestDescription {
            var item = { goal: goal as number | string | undefined };
            /* a 'Visual - Quests' row (config-events.js; LmGcField on Window, config.d.ts) */
            var visual: LmAgarConfigRow | null =
                typeof window
                    .getAgarVisualQuest ===
                    'function'
                    ? window
                        .getAgarVisualQuest(
                            type
                        )
                    : null;


            /*
             * GameConfiguration owns conversion.
             */
            var divisor =
                visual
                    ? Number(
                        visual
                            .serverConversionDivisor
                    )
                    : 1;


            if (
                !Number.isFinite(
                    divisor
                ) ||
                divisor <= 0
            ) {
                divisor =
                    1;
            }


            var rawGoal =
                Number(
                    item.goal
                );


            if (
                !Number.isFinite(
                    rawGoal
                )
            ) {
                rawGoal =
                    0;
            }


            var displayGoal =
                rawGoal /
                divisor;


            /*
             * Keep valid fractional conversions while removing
             * floating-point garbage.
             */
            var nearestInteger =
                Math.round(
                    displayGoal
                );


            if (
                Math.abs(
                    displayGoal -
                    nearestInteger
                ) <
                0.000001
            ) {
                displayGoal =
                    nearestInteger;
            } else {
                displayGoal =
                    Math.round(
                        displayGoal *
                        100
                    ) /
                    100;
            }


            var description =
                '';


            /*
             * Prefer the exact configured user-facing description.
             */
            if (
                visual &&
                visual.description
            ) {
                description =
                    String(
                        visual.description
                    );


                if (
                    description.indexOf(
                        '{0}'
                    ) !== -1
                ) {
                    description =
                        description.replace(
                            /\{0\}/g,
                            String(
                                displayGoal
                            )
                        );
                } else {
                    description +=
                        ' ' +
                        displayGoal;
                }

            } else {
                /*
                 * Generic fallback only.
                 *
                 * Do not duplicate a second hardcoded quest catalogue.
                 */
                var readableType =
                    type
                        .replace(
                            /_/g,
                            ' '
                        )
                        .replace(
                            /\b\w/g,
                            function (
                                character
                            ) {
                                return character
                                    .toUpperCase();
                            }
                        );


                description =
                    readableType +
                    ': ' +
                    displayGoal;
            }
            return { visual: visual, divisor: divisor, rawGoal: rawGoal, displayGoal: displayGoal, description: description };
        },


        /*
         * ═══════════════════════════════════════════════════════════════
         * ACTIVE QUESTS
         * ═══════════════════════════════════════════════════════════════
         *
         * LIVE SERVER:
         *
         *      type
         *      goal
         *      expiresInSeconds
         *
         * GAMECONFIGURATION / Visual - Quests:
         *
         *      questType
         *      description
         *      serverConversionDivisor
         *
         * No manual /60 conversion.
         * No quest-specific numeric conversion in LM.
         */
        /** @param {Array<{ type?: string, goal?: number | string, progress?: number | string, expiresInSeconds?: number | string, _lmExpiresAt?: number | string } | null | undefined> | null | undefined} items */
        displayActiveQuests(items: Array<{ type?: string, goal?: number | string, progress?: number | string, expiresInSeconds?: number | string, _lmExpiresAt?: number | string } | null | undefined> | null | undefined) {
            var questContainer =
                $('#quest-active');


            questContainer
                .empty();


            if (
                !Array.isArray(
                    items
                )
            ) {
                items = [];
            }


            window._lmActiveQuests =
                [];


            /* Stop the previous repaint ticker before the empty-list return: once every
             * quest has run out it must not keep firing empty updates every 30 s. */
            if (window._lmQuestTicker) {
                clearInterval(window._lmQuestTicker);
                window._lmQuestTicker = null;
            }


            if (
                items.length ===
                0
            ) {
                try {
                    document.dispatchEvent(
                        new CustomEvent(
                            'lm-active-quests-updated',
                            {
                                detail:
                                    window
                                        ._lmActiveQuests
                            }
                        )
                    );
                } catch (
                    emptyQuestEventError
                ) {
                }


                return;
            }


            var receivedAt =
                Date.now();


            for (
                var i = 0;
                i < items.length;
                i++
            ) {
                var item =
                    items[i];


                if (
                    !item ||
                    !item.type
                ) {
                    continue;
                }


                var type =
                    String(
                        item.type
                    );


                /* the configured text and the converted goal (lmQuestDescribe) */
                var described = this.lmQuestDescribe(type, item.goal);
                var visual: LmAgarConfigRow | null = described.visual, divisor = described.divisor,
                    rawGoal = described.rawGoal, displayGoal = described.displayGoal;

                var secondsRemaining =
                    Math.max(
                        0,
                        Number(
                            item
                                .expiresInSeconds
                        ) ||
                        0
                    );


                /* The ticker below carries the exact expiry (_lmExpiresAt): rebuilding it from
                 * whole seconds lost up to 1 s on every 30 s repaint. */
                var expiresAt =
                    Number(item._lmExpiresAt) > 0
                        ? Number(item._lmExpiresAt)
                        : receivedAt +
                            secondsRemaining *
                            1000;


                var remainingText =
                    typeof window
                        .formatAgarDurationSeconds ===
                        'function'
                        ? window
                            .formatAgarDurationSeconds(
                                secondsRemaining,
                                true
                            )
                        : (
                            secondsRemaining +
                            's'
                        );


                var description = described.description;


                var fullText =
                    description +
                    ' \u2014 ' +
                    remainingText +
                    ' remaining';


                /*
                 * Use text(), not html(), because quest/config strings
                 * should never be interpreted as markup.
                 *
                 * A separate <div> also means multiple active quests do
                 * not overwrite each other.
                 */
                $('<div>')
                    .text(
                        fullText
                    )
                    .appendTo(
                        questContainer
                    );


                window
                    ._lmActiveQuests
                    .push({
                        type:
                            type,

                        rawGoal:
                            rawGoal,

                        displayGoal:
                            displayGoal,

                        serverConversionDivisor:
                            divisor,

                        expiresInSeconds:
                            secondsRemaining,

                        receivedAt:
                            receivedAt,

                        expiresAt:
                            expiresAt,

                        description:
                            description,

                        visual:
                            visual,

                        raw:
                            item
                    });
            }


            /* The "... remaining" text was built once and never counted down (boosts redraw every
             * 30 s). Redraw the quests the same way from expiresAt; expired ones drop out.
             * (The previous ticker was stopped at the top.) */
            if (window._lmActiveQuests.length) {
                var _lmQuestApp = this;
                /* Repaint by the first expiry when it is sooner than 30 s (as the boosts): a quest
                 * that ran out stayed listed for up to 30 s. Each repaint sets the next delay. */
                var questNextExpiry = Infinity;
                for (var nqi = 0; nqi < window._lmActiveQuests.length; nqi++) {
                    questNextExpiry = Math.min(questNextExpiry, Number(window._lmActiveQuests[nqi].expiresAt) || 0);
                }
                window._lmQuestTicker = setInterval(function () {
                    if (document.hidden) return;
                    var list = window._lmActiveQuests || [];
                    var now = Date.now(), raws = [];
                    for (var qi = 0; qi < list.length; qi++) {
                        var q = list[qi];
                        if (!q || !q.raw) continue;
                        var qExpiresAt = Number(q.expiresAt) || 0;
                        var left = Math.ceil((qExpiresAt - now) / 1000);
                        if (left <= 0) continue;
                        raws.push(Object.assign({}, q.raw, { expiresInSeconds: left, _lmExpiresAt: qExpiresAt }));
                    }
                    _lmQuestApp.displayActiveQuests(raws);
                }, Math.min(30000, Math.max(1000, questNextExpiry - Date.now() + 250)));
            }

            /* the in-game quest box follows the new list (it starts, repaints or stops) */
            try { this._lmQuestHudSync(); } catch (questHudError) { }

            try {
                document.dispatchEvent(
                    new CustomEvent(
                        'lm-active-quests-updated',
                        {
                            detail:
                                window
                                    ._lmActiveQuests
                        }
                    )
                );
            } catch (
                questEventError
            ) {
            }
        },


        /*
         * ═══════════════════════════════════════════════════════════════
         * QUEST PROGRESS IN THE HUD (#quest-hud)
         * ═══════════════════════════════════════════════════════════════
         *
         * While the main player of a logged-in agar.io account plays FFA, a HUD box lists each
         * running quest (window._lmActiveQuests) with its progress in this game and a tick once it
         * is reached. The server checks a quest with the numbers of one game (the Game Over
         * gameSessionStats: foodEaten, virusesEaten, normalCellsEaten, topPosition, highestMass,
         * timeTotal). Its quest message has no progress field (LmProtoUserQuest): a progress the
         * server sends is taken as the start value and this game's own counts are added to it.
         *
         * Counted on the main connection only (the quests are its account's): the eats of its own
         * cells (agar-world-updates.js _lmWuEatEvents), its best leaderboard place (leaderboard.js
         * handleLeaderboard), its best mass of this life (playerScore) and its time alive
         * (lmTimeAlive). Nothing waits on it: the counters are one flag check (_lmQuestHudOn,
         * true only while the box runs) and an addition; the box is repainted every 500 ms only
         * while it runs, its text only written when it changed. Setting: showQuestHud. The HUD
         * editor knows the box as "Daily quests" (hudeditor.js quests).
         */
        _lmQuestHudState(): LmQuestHud {
            var qh = window._lmQuestHud;
            if (!qh) qh = window._lmQuestHud = { life: 0, food: 0, virus: 0, cells: 0, top: 0, el: null, sig: '', timer: null };
            return qh;
        },
        /* the box runs: option on, the main player alive on an agar.io FFA server (no Practice,
         * no replay) and a quest still running (only a logged-in account has any) */
        _lmQuestHudWanted(): boolean {
            if (!defaultmapsettings.showQuestHud || this !== window.legendmod || !this.play) return false;
            if (this.serverType !== 'agario' || this.gameMode !== ':ffa') return false;
            if ((window.LMPractice && window.LMPractice.on) || window._lmEvReplayOn) return false;
            var list = window._lmActiveQuests || [], now = Date.now();
            for (var i = 0; i < list.length; i++) if (list[i] && list[i].expiresAt > now) return true;
            return false;
        },
        /* Starts, keeps or stops the box (a quest list, a spawn, the option, each repaint). A new
         * life (application._lmLifeStartAt) starts the counts from 0. */
        _lmQuestHudSync() {
            var qh = this._lmQuestHudState();
            if (!this._lmQuestHudWanted()) { this._lmQuestHudStop(); return; }
            var app = window.application, life = (app && app._lmLifeStartAt) || 0;
            if (qh.life !== life) { qh.life = life; qh.food = qh.virus = qh.cells = qh.top = 0; }
            window._lmQuestHudOn = true;
            if (!qh.timer) {
                var lm = this;
                qh.timer = window.setInterval(function () {
                    if (document.hidden) return;
                    try { lm._lmQuestHudSync(); lm._lmQuestHudPaint(); } catch (e) { lm._lmQuestHudStop(); }
                }, 500);
            }
        },
        _lmQuestHudStop() {
            var qh = this._lmQuestHudState();
            window._lmQuestHudOn = false;
            if (qh.timer) { clearInterval(qh.timer); qh.timer = null; }
            if (qh.el && qh.el.style.display !== 'none') qh.el.style.display = 'none';
        },
        /* an eat of the main player's own cell (agar-world-updates.js): f food, v virus, c another
         * player's cell (a multibox unit's too: the server counts it) */
        /** @param {'f' | 'v' | 'c'} kind */
        _lmQuestHudEat(kind: 'f' | 'v' | 'c') {
            var qh = window._lmQuestHud;
            if (!qh) return;
            if (kind === 'f') qh.food++;
            else if (kind === 'v') qh.virus++;
            else qh.cells++;
        },
        /* the main player's leaderboard place (0: not listed): the best one of this game */
        /** @param {number} position */
        _lmQuestHudLb(position: number) {
            var qh = window._lmQuestHud;
            if (qh && position > 0 && (!qh.top || position < qh.top)) qh.top = position;
        },
        /* the box (#quest-hud, in #overlays-hud with the HUD classes), made on first use */
        _lmQuestHudBox(): HTMLElement | null {
            var qh = this._lmQuestHudState();
            if (qh.el && qh.el.isConnected) return qh.el;
            var el = document.getElementById('quest-hud');
            if (!el) {
                var host = document.getElementById('overlays-hud') || document.body;
                if (!host) return null;
                el = document.createElement('div');
                el.id = 'quest-hud';
                el.className = 'hud stats-hud-color';
                el.style.cssText = 'display:none;left:10px;top:40%;transform:none;font-size:15px;line-height:1.35;text-align:left;max-width:45vw';
                host.appendChild(el);
            }
            qh.sig = '';
            return (qh.el = el);
        },
        _lmQuestHudPaint() {
            var qh = window._lmQuestHud;
            if (!qh || !window._lmQuestHudOn) return;
            var el = this._lmQuestHudBox();
            if (!el) return;
            var list = window._lmActiveQuests || [], now = Date.now(), rows: Array<{ text: string, done: boolean }> = [], sig = '';
            /* NaN: only read (no own-cell count given) */
            var aliveS = Math.floor(lmTimeAlive(this, NaN) / 1000);
            var mass = Math.round(+this.playerScore || 0);
            for (var i = 0; i < list.length; i++) {
                var q = list[i];
                if (!q || !(q.expiresAt > now)) continue;
                var type = String(q.type || ''), goal = Number(q.rawGoal) || 0, div = Number(q.serverConversionDivisor) || 1;
                var raw = /** @type {{ progress?: unknown } | null} */ ((q.raw) as { progress?: unknown } | null);
                var base = raw && Number(raw.progress) > 0 ? Number(raw.progress) : 0;
                var desc = String(q.description || type), p = -1;
                if (type === 'food_eaten') p = base + qh.food;
                else if (type === 'viruses_eaten') p = base + qh.virus;
                else if (type === 'normal_cells_eaten') p = base + qh.cells;
                else if (type === 'highest_mass') p = Math.max(base, mass);
                else if (type === 'time_total') p = base + aliveS;
                var text = desc, done = false;
                if (type === 'top_position') {
                    done = qh.top > 0 && goal > 0 && qh.top <= goal;
                    text += ': #' + (qh.top || '-');
                } else if (p >= 0) {
                    done = goal > 0 && p >= goal;
                    text += ': ' + (type === 'time_total' ? lmQuestHudClock(Math.min(p, goal || p)) + ' / ' + lmQuestHudClock(goal)
                        : lmQuestHudNum(Math.min(p, goal || p) / div) + ' / ' + lmQuestHudNum(goal / div));
                }
                /* other types (final_level, ...): only the goal, nothing to count in a game */
                rows.push({ text: text, done: done });
                sig += (done ? '1' : '0') + text + '\n';
            }
            if (!rows.length) { this._lmQuestHudStop(); return; }
            if (sig !== qh.sig) {
                qh.sig = sig;
                el.textContent = '';
                var head = document.createElement('div');
                head.className = 'hud-main-color';
                head.textContent = lmT('game1.hud.quests');
                el.appendChild(head);
                for (var r = 0; r < rows.length; r++) {
                    var line = document.createElement('div');
                    if (rows[r].done) {
                        var tick = document.createElement('span');
                        tick.textContent = '✔ ';
                        tick.style.color = '#5cdb5c';
                        line.appendChild(tick);
                    }
                    line.appendChild(document.createTextNode(rows[r].text));
                    el.appendChild(line);
                }
                /* a HUD layout that places the box keeps it on the screen when its size changed */
                var ed = window.LMHudEditor;
                if (ed && typeof ed.owns === 'function' && ed.owns('quests') && typeof ed.refresh === 'function') ed.refresh();
            }
            if (el.style.display !== 'block') el.style.display = 'block';
        }
    });
    /* a number of the quest box with the rounding of displayGoal (whole, else 2 decimals) */
    /** @param {number} v */
    function lmQuestHudNum(v: number) {
        var n = Math.round(v);
        return String(Math.abs(v - n) < 0.000001 ? n : Math.floor(v * 100) / 100);
    }
    /* seconds as m:ss */
    /** @param {number} s */
    function lmQuestHudClock(s: number) {
        s = Math.max(0, Math.floor(s));
        return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
    }
    /* the box follows the main player's lives: a spawn starts it, a death stops it */
    function lmQuestHudOnSpawn() { try { if (window.legendmod) window.legendmod._lmQuestHudSync(); } catch (e) { } }
    function lmQuestHudOnDeath() { try { if (window.legendmod) window.legendmod._lmQuestHudStop(); } catch (e) { } }
    if (window.LMEvents && typeof window.LMEvents.on === 'function') {
        window.LMEvents.on('spawn', lmQuestHudOnSpawn);
        window.LMEvents.on('death', lmQuestHudOnDeath);
    }
    window._lmCore_quests = true;
})();
