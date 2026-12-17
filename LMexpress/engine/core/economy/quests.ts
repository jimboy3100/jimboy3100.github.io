// @ts-check
/* quests.js: the active quests list and its repaint ticker (displayActiveQuests).
 * Moved unchanged from LMexpress/engine/core/world/economy-handlers.js (#80 A3).
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);

    window._lmMergeDescriptors(LM, {

        /* #236 item 3: the quest kinds the end-of-game stats measure (gameSessionStats, one per life): the field and
         * whether a lower value is better (a leaderboard position); null for any other kind (no estimate: unknown) */
        _lmQuestKind(type: string): { field: keyof LmSessionStats; lower: boolean } | null {
            switch (type) {
                case 'food_eaten': return { field: 'foodEaten', lower: false };
                case 'viruses_eaten': return { field: 'virusesEaten', lower: false };
                case 'normal_cells_eaten': return { field: 'normalCellsEaten', lower: false };
                case 'highest_mass': return { field: 'highestMass', lower: false };
                case 'time_total': return { field: 'timeTotal', lower: false };
                case 'top_position': return { field: 'topPosition', lower: true };
                default: return null;
            }
        },
        /* a value as the goal is shown (lmQuestDescribe): divided by the quest's divisor, whole or 2 decimals */
        _lmQuestShown(raw: number, divisor: number): number {
            var v = raw / (divisor > 0 ? divisor : 1), r = Math.round(v);
            return Math.abs(v - r) < 0.000001 ? r : Math.round(v * 100) / 100;
        },

        /* #236 item 3: live quest progress, shown in the Profiles tab only (#quest-active, under each quest's text
         * and time left; no in-game box, HUD, minimap, stats line, leaderboard or overlay). The server sends no
         * quest progress (userActiveQuests and userQuest carry type, goal and expiry only), so a kind the
         * end-of-game stats measure (_lmQuestKind) gets an estimate: the best value of one finished
         * game (the server's gameSessionStats, once per life: _lmEmitGameStats) since this tab saw the quest, for
         * the account that played it; any other kind shows no progress line. An estimate never completes a quest or claims a
         * reward: only the server's quest list and its rewards do.
         * One estimate per quest instance of one account (agarioUID, type, goal, productId, expiry within 90 s): a
         * quest list without it (replaced, expired, completed), another account or no account drops it; a reconnect
         * or login that lists the same quest again keeps it. fresh: a list from the server (not a repaint): it notes
         * that the server still lists a quest whose estimate reached the goal. */
        _lmQuestAccount(): string {
            return window.loggedIn && typeof window.agarioUID === 'string' ? window.agarioUID : '';
        },
        /* #236 review: the quest's game mode (userQuest gameType). Its values are not published and a finished
         * game's mode cannot be matched to them, so a quest bound to a mode (non-zero) gets no estimate and no
         * progress line; 0 (the protocol default, none sent) counts every mode */
        _lmQuestModeBound(q: LmActiveQuest | null | undefined): boolean {
            var raw = q ? q['raw'] as { gameType?: unknown } | undefined : undefined;
            return !!raw && Number(raw.gameType) > 0;
        },
        _lmQuestEstimateSync(list: LmActiveQuest[], fresh: boolean) {
            var acc = this._lmQuestAccount(), old = this._lmQuestEst || [], next: LmQuestEstimate[] = [], now = Date.now();
            for (var i = 0; acc && i < list.length; i++) {
                var q = list[i], type = String(q['type'] || '');
                if (!this._lmQuestKind(type) || this._lmQuestModeBound(q)) continue;
                var goal = Number(q['rawGoal']) || 0, pid = String((q['raw'] && (q['raw'] as { productId?: unknown }).productId) || '');
                var m: LmQuestEstimate | null = null;
                /* the same instance: same account, kind, goal, product and expiry (within 90 s); an instance that
                 * already ran out is never matched, so a replacement with the same kind, goal and product listed at
                 * its end starts again from nothing */
                for (var j = 0; j < old.length && !m; j++) {
                    var e = old[j];
                    if (e && e.account === acc && e.type === type && e.goal === goal && e.productId === pid && e.expiresAt > now &&
                        Math.abs(e.expiresAt - q.expiresAt) < 90000 && next.indexOf(e) < 0) m = e;
                }
                if (!m) m = { account: acc, type: type, goal: goal, productId: pid, expiresAt: q.expiresAt, best: null, games: 0, reachedAt: 0, listedAfterReach: false };
                m.expiresAt = q.expiresAt;
                if (fresh && m.reachedAt) m.listedAfterReach = true;
                next.push(m);
                q['estimate'] = m;
            }
            this._lmQuestEst = next;
        },
        /* a finished game of the main connection's player (_lmEmitGameStats: once per life, no replay, the main
         * connection only; multibox units and other servers have no account quests here). Returns the quests counted;
         * the Profiles list is repainted after the packet (a timeout, nothing waits for it). */
        lmQuestObserveGame(u: LmSessionStats | null | undefined): number {
            if (!u || this.serverType !== 'agario' || this.isLegendWorld) return 0;
            var acc = this._lmQuestAccount(), list = this._lmQuestEst || [], now = Date.now(), n = 0;
            if (!acc) return 0;
            /* #236 review: only a life that started and ended with this account on this connection (its spawn
             * recorded the account: _lmQuestLifeNote); an account changed or logged in during the life counts it
             * for nobody */
            var lr = this._lmQuestLife;
            if (!lr || lr.seq !== (+(this._connectSeq || 0) || 0) || lr.life !== (+this._lmLife || 0) || lr.acc !== acc ||
                lr.epoch !== (+(this._lmAccountResponseEpoch || 0) || 0)) return 0;
            /* #236 review ECO-R06: only a quest instance already listed when this life spawned counts the whole
             * game; one activated or replaced during the life (a new estimate) waits for the next life */
            var atSpawn = lr.est || [];
            for (var i = 0; i < list.length; i++) {
                var e = list[i], k = e ? this._lmQuestKind(e.type) : null;
                if (!e || !k || e.account !== acc || e.expiresAt <= now || atSpawn.indexOf(e) < 0) continue;
                /* Unknown fields must not turn into measured zeroes via Number(null/blank/false). */
                /* An absent proto3 uint32 reads as an inherited 0, not an observed statistic. */
                if (!Object.prototype.hasOwnProperty.call(u, k.field)) continue;
                var raw: unknown = u[k.field];
                if (typeof raw !== "number" && (typeof raw !== "string" || !raw.trim())) continue;
                var v = Number(raw);
                if (!Number.isFinite(v) || v < 0) continue;
                e.games++;
                n++;
                /* a position of 0: not on the leaderboard in that game */
                if (k.lower ? v > 0 && (e.best === null || v < e.best) : e.best === null || v > e.best) e.best = v;
                if (!e.reachedAt && e.best !== null && e.goal > 0 && (k.lower ? e.best <= e.goal : e.best >= e.goal)) e.reachedAt = now;
            }
            if (n) {
                var self = this;
                setTimeout(function () { try { self._lmQuestRepaint(); } catch (e) { } }, 0);
            }
            return n;
        },
        /* #236 review: the main player's spawn (hook spawnAcked, below): the connection, life and account (and its
         * reset epoch) this life is played with, for lmQuestObserveGame */
        _lmQuestLifeNote() {
            this._lmQuestLife = { seq: +(this._connectSeq || 0) || 0, life: +this._lmLife || 0, acc: this._lmQuestAccount(), epoch: +(this._lmAccountResponseEpoch || 0) || 0,
                est: (this._lmQuestEst || []).slice() };
        },
        /* the quest list again from the running quests (their exact expiry): the ticker and a counted game */
        _lmQuestRepaint() {
            var list = window._lmActiveQuests || [];
            var now = Date.now(), raws = [];
            for (var qi = 0; qi < list.length; qi++) {
                var q = list[qi];
                if (!q || !q['raw']) continue;
                var qExpiresAt = Number(q.expiresAt) || 0;
                var left = Math.ceil((qExpiresAt - now) / 1000);
                if (left <= 0) continue;
                raws.push(Object.assign({}, q['raw'], { expiresInSeconds: left, _lmExpiresAt: qExpiresAt }));
            }
            this.displayActiveQuests(raws);
        },
        /* the progress line under a quest (Profiles tab): an estimate with its bar; null (no line) while the
         * progress is not known: a kind the stats do not measure, a mode-bound quest (no estimate) or no game counted
         * yet (owner order 2026-12-15) */
        _lmQuestProgressNode(type: string, est: LmQuestEstimate | null, divisor: number, displayGoal: number): LmJQuery | null {
            var kind = this._lmQuestKind(type);
            if (!kind || !est || est.best === null) return null;
            var box = $('<div class="lm-quest-progress">').css({ fontSize: '11px', opacity: 0.85, margin: '1px 0 4px' });
            box.attr('title', lmT('game2.questEstNote'));
            var shown = this._lmQuestShown(est.best, divisor);
            box.append($('<div>').text(lmT(kind.lower ? 'game2.questEstTop' : 'game2.questEstBest', [shown, displayGoal, est.games])));
            if (!kind.lower) {
                var pct = est.goal > 0 ? Math.max(0, Math.min(100, est.best / est.goal * 100)) : 0;
                $('<div>').css({ height: '4px', background: 'rgba(255,255,255,0.15)', borderRadius: '2px', overflow: 'hidden', margin: '2px 0' })
                    .append($('<div>').css({ height: '100%', width: pct.toFixed(1) + '%', background: 'currentColor' })).appendTo(box);
            }
            if (est.reachedAt && !est.listedAfterReach) box.append($('<div>').text(lmT('game2.questEstReached')));
            return box;
        },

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
                        visual['serverConversionDivisor']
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
                visual['description']
            ) {
                description =
                    String(
                        visual['description']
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
                /* #236: no quest runs: no estimate is kept */
                this._lmQuestEstimateSync([], true);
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
            /* #236: each quest's text row, its progress line goes under it once the estimates are matched */
            var questRows: LmJQuery[] = [];
            /* a list from the server, not a repaint of the running quests (which carries _lmExpiresAt) */
            var questFresh = items.every(function (it) { return !it || !(Number(it._lmExpiresAt) > 0); });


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
                questRows.push($('<div>')
                    .text(
                        fullText
                    )
                    .appendTo(
                        questContainer
                    ));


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

            /* #236: each quest's estimate under its text, in the Profiles tab only (nothing while unknown) */
            this._lmQuestEstimateSync(window._lmActiveQuests, questFresh);
            for (var qr = 0; qr < questRows.length; qr++) {
                var aq = window._lmActiveQuests[qr];
                if (!aq) continue;
                var progress = this._lmQuestProgressNode(String(aq['type'] || ''), (aq['estimate'] as LmQuestEstimate | undefined) || null,
                    Number(aq['serverConversionDivisor']) || 1, Number(aq['displayGoal']) || 0);
                if (progress) questRows[qr].after(progress);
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
                    _lmQuestApp._lmQuestRepaint();
                }, Math.min(30000, Math.max(1000, questNextExpiry - Date.now() + 250)));
            }

            /* the in-game quest box was removed; menu quests still dispatch lm-active-quests-updated */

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
        }
    });

    /* #236 review: each spawn of the main player notes the account its life is played with (_lmQuestLifeNote);
     * four assignments, nothing else on the spawn path */
    if (window._lmHooks && typeof window._lmHooks.on === 'function') {
        window._lmHooks.on('spawnAcked', function (d) {
            var c = d ? d.conn : null;
            if (c && c === window.legendmod && typeof c._lmQuestLifeNote === 'function') c._lmQuestLifeNote();
        });
    }

    window._lmCore_quests = true;
})();
