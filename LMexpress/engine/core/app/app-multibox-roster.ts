// @ts-check
/* app-multibox-roster.js — The multibox roster: its HTML, taps, drag and lifecycle (_lmMbRosterHtml ..
 * _lmMbRosterFree).
 * Moved unchanged out of LMexpress/engine/core/app/app-core.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-multibox.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);

    window._lmMergeDescriptors(application, {
        /* The multibox roster (its own box under the stats HUD, _lmMbRosterBox), only while multibox is on: one chip per open player
         * in slot order (its colour, a dot for alive / dead / connecting / offline, its mass; the
         * player you control outlined), '+' (Add Player) until Settings "Maximum Multibox players" is reached
         * and 'x' on P3 on (Remove Player); P2 gets its 'x' once it is the only other player left,
         * and that one is multibox off (mbDisable: the other players close, Full Map stays, P1 is
         * controlled). A click (a tap on the phone) controls that player; nothing of it reaches the
         * game below. */
        _lmMbRosterHtml() {
            this._lmMbRosterBind();
            var units = lmMbUnits(_lmMbList), cur = window.multiboxPlayerEnabled ? lmMultiboxControlledPlayer() : 1, h = '<div class="lm-mb-roster">', i, p, slot, st, mass;
            /* the player chosen that waits to take the control (application._lmMbFocus): marked apart
             * from the one controlled */
            var pend = lmMbPendingUnit(), pendSlot = pend ? lmMbSlotOf(pend) : (typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbPlayers.p1Pending === 'function' && lmMbPlayers.p1Pending() ? 1 : 0);
            for (i = -1; i < units.length; i++) {
                p = i < 0 ? legendmod : units[i];
                slot = lmMbSlotOf(p);
                /* a unit's offline (grey dot) is its written lifecycle state, FAILED / REMOVED
                 * (lmMbPlayers.unitTo), no longer its flags (ingamespect.js 36 keeps both equal) */
                st = lmMbStatus(p, true);
                mass = st === 'alive' ? Math.round(+p.playerMass || 0) : 0;
                var col = lmMbSlotColor(slot) || '#fff', tip = 'P' + slot + ': ' + lmT(st === 'alive' ? 'game1.hud.mbAlive' : st === 'dead' ? 'game1.hud.mbDead' : st === 'connecting' ? 'game1.hud.mbConnecting' : 'game1.hud.mbOffline');
                /* #141 item 14: a logged-in unit's own coins, DNA, boosts and quests (read only, from its
                 * socket's answers: spect.js _lmEconomyFrom); none for a guest or before its login */
                var eco = i >= 0 ? units[i]!._lmEconomy : null, ecoHtml = '';
                if (eco && eco.gen === units[i]!.connectionGeneration && typeof legendmod.lmEconomySummary === 'function') {
                    var ecoLine = legendmod.lmEconomySummary(eco, Date.now());
                    if (ecoLine) tip += '\n' + ecoLine;
                    /* #236 item 2: this logged-in account's own boost, quest and potion actions (_lmMbEcoHtml) */
                    var ecoTip = lmT('game1.hud.mbEco', [slot]);
                    ecoHtml = '<span class="lm-mb-eco' + (this._lmMbEcoSlot === slot ? ' lm-mb-eco-on' : '') + '" data-lm-mb-eco="' + slot + '" role="button" title="' + _lmG1e(ecoTip) + '" aria-label="' + _lmG1e(ecoTip) + '">¤</span>';
                }
                var sigHtml = _lmMbSignalHtml(_lmMbSignalBars(p, st));
                h += '<span class="lm-mb-chip lm-mb-' + st + (slot === cur ? ' lm-mb-sel' : slot === pendSlot ? ' lm-mb-pend' : '') + '" data-lm-mb-slot="' + slot + '" role="button" title="' + _lmG1e(tip) + '" aria-label="' + _lmG1e(tip) +
                    '" style="border-color:' + col + '"><i class="lm-mb-dot"></i><b style="color:' + col + '">P' + slot + '</b>' + (mass ? ' ' + mass : '') + sigHtml + ecoHtml +
                    (p.slotId && p.slotId >= 3 ? '<span class="lm-mb-x" data-lm-mb-rm="' + slot + '" role="button" title="' + _lmG1e(lmT('game1.hud.mbRemove')) + '">×</span>' :
                        i >= 0 && units.length === 1 ? '<span class="lm-mb-x" data-lm-mb-off="1" role="button" title="' + _lmG1e(lmT('game1.hud.mbOff')) + '">×</span>' : '') + '</span>';
            }
            if (lmMbPlayers.count() < lmMbCapacity()) h += '<span class="lm-mb-chip lm-mb-add" data-lm-mb-add="1" role="button" title="' + _lmG1e(lmT('game1.hud.mbAdd')) + '">+</span>';
            return h + this._lmMbEcoHtml() + '</div>';
        },
        /** @param {Element | null} target @returns {{ kind: LmMbRosterKind, slot: number, node: Element } | null} */
        _lmMbRosterAction(target: Element | null): { kind: LmMbRosterKind, slot: number, node: Element } | null {
            var box = this._lmMbRosterEl;
            if (!box || !target || !target.closest || !box.contains(target)) return null;
            var chip = target.closest('.lm-mb-chip');
            if (!chip || !box.contains(chip)) return null;
            var off = target.closest('[data-lm-mb-off]');
            if (off && !box.contains(off)) off = null;
            var rm = target.closest('[data-lm-mb-rm]');
            if (rm && !box.contains(rm)) rm = null;
            /* #236: the account actions toggle of a logged-in account's chip */
            var ecoT = target.closest('[data-lm-mb-eco]');
            if (ecoT && !box.contains(ecoT)) ecoT = null;
            var kind: LmMbRosterKind = ecoT ? 'eco' : off ? 'off' : rm ? 'remove' : chip.hasAttribute('data-lm-mb-add') ? 'add' : 'select';
            var slot = kind === 'add' ? 0 : Number((ecoT || rm || chip).getAttribute(ecoT ? 'data-lm-mb-eco' : rm ? 'data-lm-mb-rm' : 'data-lm-mb-slot'));
            if (kind !== 'add' && (!Number.isInteger(slot) || slot < 1 || slot > LM_MB_MAX_PLAYERS)) return null;
            if ((kind === 'remove' && slot < 3) || (kind === 'eco' && slot < 2)) return null;
            if (kind === 'off' && (slot < 2 || lmMbUnits(_lmMbList).length !== 1)) return null;
            return { kind: kind, slot: slot, node: /** @type {Element} */ ((ecoT || off || rm || chip) as Element) };
        },
        /* #236 item 2: open or close one logged-in Multibox account's actions under the roster (one at a
         * time); a purchase waiting for its confirmation is cancelled by either */
        _lmMbEcoToggle(slot: number) {
            var u = typeof lmMbPlayers !== 'undefined' && lmMbPlayers ? lmMbPlayers.get(slot) as LmMbUnit | null : null;
            this._lmMbEcoConfirm = null;
            this._lmMbEcoBuy = false;
            this._lmMbEcoNote = null;
            if (this._lmMbEcoSlot === slot || !u || slot < 2) { this._lmMbEcoSlot = 0; return; }
            this._lmMbEcoSlot = slot;
            this._lmMbEcoEpoch = +u.slotEpoch || 0;
            /* #236 review ECO-R05: the panel belongs to the login it was opened on (that socket and its economy,
             * a new object at each login): a reconnect or a new login in the same slot closes it */
            this._lmMbEcoGen = u.connectionGeneration;
            this._lmMbEcoSnap = u._lmEconomy || null;
        },
        /* #236 review ECO-R05: the open panel's own login is still this unit's (same unit, connection and economy) */
        _lmMbEcoMine(u: LmMbUnit | null): boolean {
            return !!u && (+u.slotEpoch || 0) === (this._lmMbEcoEpoch || 0) && u.connectionGeneration === this._lmMbEcoGen &&
                !!u._lmEconomy && u._lmEconomy === this._lmMbEcoSnap;
        },
        /* #236 review ECO-R05: the account a paid confirmation names (the saved account this unit signed in with,
         * lmMbPaccName: its name, only the provider under Streamer Mode; never an e-mail or id); '' not known */
        _lmMbEcoAccOf(u: LmMbUnit): { id: string; label: string } {
            var list = typeof lmMbAccList === 'function' ? lmMbAccList() : [];
            for (var i = 0; i < list.length; i++) {
                var a = list[i]!;
                if ((a.unit as unknown) !== u) continue;
                var nm = typeof window.lmMbPaccName === 'function' ? (window.lmMbPaccName as (x: LmMbAccount | null, p: string) => string)(a, a.provider) : '';
                return { id: a.id, label: String(nm || '') };
            }
            return { id: '', label: '' };
        },
        /* #236 review 7707536142 ECO-R11: Streamer Mode changed (on or off; the streamerChange hook, synchronous
         * with the change): a purchase confirmation on screen names the account as the mode before showed it.
         * It is cancelled and its box on the screen is replaced now by a notice (no name, no Confirm button), not
         * at the next roster paint (every 250 ms, and put off while a chip tap is held); the next paint writes
         * the panel again. Nothing is bought; the purchase is asked again with the name the mode shows now. */
        _lmMbEcoPrivacy() {
            var el = this._lmMbRosterEl;
            var shown = el && typeof el.querySelectorAll === 'function' ? el.querySelectorAll('.lm-mb-eco-confirm') : null;
            if (!this._lmMbEcoConfirm && !(shown && shown.length)) return;
            var text = String(lmT('game1.hud.ecoPrivacyChanged'));
            this._lmMbEcoConfirm = null;
            this._lmMbEcoNote = { slot: this._lmMbEcoSlot || 0, text: text, at: Date.now() };
            if (shown) {
                for (var i = 0; i < shown.length; i++) {
                    var box = shown[i] as HTMLElement;
                    box.className = 'lm-mb-eco-note';
                    box.textContent = text;
                }
            }
            this._statsHUDLastHTML = this._lmMbRosterLast = null;
        },
        /* #236 item 2: the open account's panel (empty when none): its coins and DNA, its free coins,
         * potions and quest as its own socket's answers gave them (available / waiting / done / refused /
         * no answer / unknown), its owned boosts to use and its daily quest to start (free), and the boost
         * prices to buy, each only after a confirmation that names the account, the boost and the exact
         * price (_lmMbEcoAct). The account replaced, logged out or reconnected closes it and cancels a
         * confirmation; times in whole minutes, so it is written again at most once a minute. */
        _lmMbEcoHtml(): string {
            var slot = this._lmMbEcoSlot || 0;
            if (!slot) return '';
            var reg = typeof lmMbPlayers !== 'undefined' ? lmMbPlayers : null;
            var u = reg ? reg.get(slot) as LmMbUnit | null : null, eco = u ? u._lmEconomy : null;
            if (!u || (u as unknown) === legendmod || !eco || eco.gen !== u.connectionGeneration || !this._lmMbEcoMine(u)) {
                this._lmMbEcoSlot = 0;
                this._lmMbEcoConfirm = null;
                return '';
            }
            var now = Date.now(), lm = legendmod, unit = u, snap = eco;
            if (typeof lm.lmUnitEcoExpire === 'function') lm.lmUnitEcoExpire(snap, now);
            var ready = typeof unit._lmAccountReady === 'function' && unit._lmAccountReady();
            var L = function (k: string, a?: unknown[]): string { return _lmG1e(String(lmT(k, a))); };
            var money = function (n: number | null, cur: string): string {
                if (n === null) return L('game1.hud.ecoUnknown');
                return _lmG1e(typeof window.formatAgarCurrency === 'function' ? String(window.formatAgarCurrency(n, cur)) : String(n));
            };
            var product = function (pid: string): string { return _lmG1e(typeof window.formatAgarProduct === 'function' ? String(window.formatAgarProduct(pid, 1)) : pid); };
            var mins = function (until: number): string {
                var secs = Math.max(60, Math.ceil((until - now) / 60000) * 60);
                return _lmG1e(typeof window.formatAgarDurationSeconds === 'function' ? String(window.formatAgarDurationSeconds(secs, true)) : Math.round(secs / 60) + 'm');
            };
            /* the last result of a kind (within 10 min), never a success that was not confirmed: a request still
             * out without an answer, a timed event answered without a confirmed reward or not available yet,
             * and a late answer (it belongs to the request that timed out) say so */
            var last = function (op: LmUnitEcoOp): string {
                var r = snap.results[op];
                if (!r || now - r.at > 600000) return '';
                var timed = op === 'hourly' || op === 'dailyQuest' || op === 'skipEvent';
                return ' (' + L(r.ok ? 'game1.hud.ecoLastOk' : r.code === -1 ? (snap.unanswered[op] ? 'game1.hud.ecoLastUnanswered' : 'game1.hud.ecoLastTimeout') :
                    timed && r.code === 3 ? 'game1.hud.ecoLastNotYet' : timed && r.code === 0 ? 'game1.hud.ecoLastUnconfirmed' :
                    op === 'buy' && r.code === 2 ? 'game1.hud.ecoLastFunds' : 'game1.hud.ecoLastRefused') + (r.late ? ', ' + L('game1.hud.ecoLastLate') : '') + ')';
            };
            var btn = function (act: string, arg: string, label: string, on: boolean, title?: string): string {
                return '<button type="button" class="lm-mb-eco-btn" data-lm-mb-eco-act="' + act + '" data-lm-mb-eco-arg="' + _lmG1e(arg) + '"' +
                    (on ? '' : ' disabled') + (title ? ' title="' + _lmG1e(title) + '"' : '') + '>' + label + '</button>';
            };
            /* ECO-R03: a button of a kind is on only when the one rule (lmUnitEcoBlock) lets it send; its title says why not */
            var why = (op: LmUnitEcoOp): string => this._lmMbEcoWhy(snap, op, now);
            var opBtn = function (op: LmUnitEcoOp, act: string, arg: string, label: string, extraOk?: boolean, extraTitle?: string): string {
                var w = why(op);
                return btn(act, arg, label, ready && !w && extraOk !== false, w || extraTitle || '');
            };
            var outNow = function (op: LmUnitEcoOp): string {
                return snap.pending[op] ? L('game1.hud.ecoPending') : snap.unanswered[op] ? L('game1.hud.ecoUnanswered') : '';
            };
            var h = '<div class="lm-mb-eco-panel" data-lm-mb-eco-panel="' + slot + '"><div class="lm-mb-eco-head"><b>' + L('game1.hud.ecoTitle', [slot]) + '</b>' +
                btn('close', '', '×', true, String(lmT('game1.hud.ecoClose'))) + '</div>';
            if (!ready) h += '<div class="lm-mb-eco-note">' + L('game1.hud.ecoNotReady') + '</div>';
            h += '<div>' + L('game1.hud.ecoCoins', [money(snap.coins, 'coin')]) + ' · ' + L('game1.hud.ecoDna', [money(snap.dna, 'dna')]) + '</div>';
            /* free coins: claimed on their own when available (item 1). #236 review ECO-R09: "available" only when the
             * economy owner's one rule (lmUnitEcoBlock) lets this account ask now on a confirmed login; else what
             * holds it: waiting for its answer, no answer, another reward request out, held (an outcome not
             * confirmed or refused: until holdUntil), its next time, not known, or the login not confirmed */
            var hb = snap.events['hourlyBonus'];
            var hbBlk = typeof lm.lmUnitEcoBlock === 'function' ? lm.lmUnitEcoBlock(snap, 'hourly', now) : (snap.pending['hourly'] ? 'pending' : '');
            var hbHold = hbBlk === 'hold' ? snap.holdUntil['hourly'] || 0 : 0;
            var hbNow = hbBlk === 'pending' ? L('game1.hud.ecoPending') : hbBlk === 'unanswered' ? L('game1.hud.ecoUnanswered') :
                typeof hb !== 'number' ? L('game1.hud.ecoUnknown') : hb > now && hb >= hbHold ? L('game1.hud.ecoNextIn', [mins(hb)]) :
                hbBlk === 'busy' ? L('game1.hud.ecoFreeBusy') : hbHold ? L('game1.hud.ecoFreeHeld', [mins(hbHold)]) :
                !ready ? L('game1.hud.ecoFreeNotReady') : L('game1.hud.ecoAvailable');
            h += '<div>' + L('game1.hud.ecoFree', [hbNow]) + last('hourly') + '</div>';
            /* potions */
            var pots: string[] = [];
            if (snap.potions) {
                for (var ps = 1; ps <= 3; ps++) {
                    var pt = snap.potions[ps], at = pt ? Number(pt.readyAt) || 0 : 0;
                    pots.push(!pt || !(pt.status > 0) ? L('game1.hud.ecoPotEmpty', [ps]) : pt.status === 1 ? L('game1.hud.ecoPotNew', [ps]) :
                        pt.status === 2 && at > now ? L('game1.hud.ecoPotBrewing', [ps, mins(at)]) : L('game1.hud.ecoPotReady', [ps]));
                }
            }
            var potOut = outNow('brew') || outNow('open');
            h += '<div>' + L('game1.hud.ecoPotions', [snap.potions ? pots.join(', ') : L('game1.hud.ecoUnknown')]) + (potOut ? ' — ' + potOut : '') + last('brew') + last('open') + '</div>';
            if (snap.potionMissedAt && now - snap.potionMissedAt < 1800000) h += '<div class="lm-mb-eco-note">' + L('game1.hud.ecoPotMissed') + '</div>';
            /* quest (free actions only) */
            var qs = '', qi: number;
            for (qi = 0; qi < snap.quests.length; qi++) {
                var q = snap.quests[qi]!;
                if (q.until > now && typeof lm.lmQuestDescribe === 'function') qs += (qs ? ', ' : '') + _lmG1e(lm.lmQuestDescribe(q.type, q.goal).description) + ' — ' + mins(q.until);
            }
            h += '<div>' + L('game1.hud.ecoQuest', [qs || L('game1.hud.ecoNoQuest')]) + last('dailyQuest') + last('quest') + '</div>';
            if (!qs) {
                var dq = snap.events['dailyQuest'];
                if (!snap.newUser && (typeof dq !== 'number' || dq <= now)) h += opBtn('dailyQuest', 'dailyQuest', '', L('game1.hud.ecoStartQuest'));
                for (var qp in snap.questItems) {
                    if (Object.prototype.hasOwnProperty.call(snap.questItems, qp) && snap.questItems[qp]! > 0) { h += opBtn('quest', 'quest', qp, L('game1.hud.ecoActivateQuest')); break; }
                }
            }
            /* boosts: the owned ones are used for free; buying one costs coins or DNA */
            h += '<div class="lm-mb-eco-sub">' + L('game1.hud.ecoBoosts') + last('boost') + last('buy') + '</div>';
            var owned = 0;
            for (var bp in snap.boosts) {
                if (!Object.prototype.hasOwnProperty.call(snap.boosts, bp) || !(snap.boosts[bp]! > 0)) continue;
                owned++;
                h += opBtn('boost', 'boost', bp, L('game1.hud.ecoUseBoost', [product(bp), snap.boosts[bp]!]));
            }
            if (!owned) h += '<div class="lm-mb-eco-note">' + L('game1.hud.ecoNoBoosts') + '</div>';
            var c = this._lmMbEcoConfirm, accNow = c ? this._lmMbEcoAccOf(unit) : null;
            if (c && (c.slot !== slot || c.unit !== unit || c.eco !== snap || c.gen !== unit.connectionGeneration || c.epoch !== (+unit.slotEpoch || 0) || now - c.at > 60000 ||
                !accNow || !accNow.label || c.acc !== accNow.id)) c = this._lmMbEcoConfirm = null;
            /* #236 review ECO-R08: the account is named as lmMbPaccName names it now (Streamer Mode: the provider only),
             * at every render; the confirmation keeps the account's id, never its shown name */
            if (c && accNow) {
                h += '<div class="lm-mb-eco-confirm">' + L('game1.hud.ecoConfirmBuyAcc', [slot, product(c.offer.productId), money(c.offer.price, c.offer.currency), money(c.offer.balance, c.offer.currency), accNow.label]) + '<br>' +
                    opBtn('buy', 'confirm', c.offer.productId, L('game1.hud.ecoConfirm')) + btn('cancel', '', L('game1.hud.ecoCancel'), true) + '</div>';
            } else if (!this._lmMbEcoBuy) {
                h += btn('buyList', '', L('game1.hud.ecoBuyList'), true);
            } else {
                var cat = typeof window.getAgarBoostCatalog === 'function' ? window.getAgarBoostCatalog() : [], shown = 0;
                for (var ci = 0; ci < cat.length; ci++) {
                    var offer = cat[ci] && typeof lm.lmUnitEcoOffer === 'function' ? lm.lmUnitEcoOffer(unit, cat[ci]!.productId) : null;
                    if (!offer) continue;
                    shown++;
                    h += opBtn('buy', 'buy', offer.productId, product(offer.productId) + ' — ' + money(offer.price, offer.currency), offer.enough,
                        offer.enough ? '' : String(lmT('game1.hud.ecoNoFunds')));
                }
                if (!shown) h += '<div class="lm-mb-eco-note">' + L('game1.hud.ecoNoPrices') + '</div>';
            }
            var note = this._lmMbEcoNote;
            if (note && note.slot === slot && now - note.at < 8000) h += '<div class="lm-mb-eco-note">' + _lmG1e(note.text) + '</div>';
            return h + '</div>';
        },
        /* #236 item 2: an action of the open account's panel, for that account only (its own socket,
         * lmUnitEcoSend): the boost it owns, the daily quest and the quest item (free), a boost price to
         * confirm, its confirmation (sent only when the account, its login, the purchase id, the price
         * and currency are still the ones confirmed and its balance is enough; a changed price asks
         * again), cancel and close. Nothing is bought on its own; a second click while one is waiting
         * sends nothing. */
        _lmMbEcoAct(act: string, arg: string, slot: number) {
            var lm = legendmod, now = Date.now();
            var u = typeof lmMbPlayers !== 'undefined' && lmMbPlayers ? lmMbPlayers.get(slot) as LmMbUnit | null : null;
            var note = (key: string) => { this._lmMbEcoNote = { slot: slot, text: String(lmT(key)), at: now }; };
            this._statsHUDLastHTML = this._lmMbRosterLast = null;
            if (act === 'close') { this._lmMbEcoToggle(slot); this._lmMbEcoSlot = 0; return; }
            if (act === 'cancel') { this._lmMbEcoConfirm = null; return; }
            if (act === 'buyList') { this._lmMbEcoBuy = true; return; }
            if (slot !== this._lmMbEcoSlot || !u || !u._lmEconomy || !this._lmMbEcoMine(u) || typeof lm.lmUnitEcoSend !== 'function') {
                this._lmMbEcoConfirm = null;
                note('game1.hud.ecoStale');
                return;
            }
            var eco = u._lmEconomy;
            if (act === 'buy' || act === 'confirm') {
                var offer = typeof lm.lmUnitEcoOffer === 'function' ? lm.lmUnitEcoOffer(u, arg) : null;
                if (!offer) { this._lmMbEcoConfirm = null; note('game1.hud.ecoPriceUnknown'); return; }
                if (!offer.enough) { this._lmMbEcoConfirm = null; note('game1.hud.ecoNoFunds'); return; }
                /* ECO-R05: a paid confirmation names the account (a saved account of this device); one the device
                 * does not list is not offered a purchase */
                var who = this._lmMbEcoAccOf(u);
                if (!who.id || !who.label) { this._lmMbEcoConfirm = null; note('game1.hud.ecoAccUnknown'); return; }
                if (act === 'buy') {
                    this._lmMbEcoConfirm = { slot: slot, unit: u, epoch: +u.slotEpoch || 0, gen: u.connectionGeneration, eco: eco, offer: offer, at: now, acc: who.id };
                    return;
                }
                var c = this._lmMbEcoConfirm;
                this._lmMbEcoConfirm = null;
                if (!c || c.slot !== slot || c.unit !== u || c.eco !== eco || c.gen !== u.connectionGeneration || c.epoch !== (+u.slotEpoch || 0) || now - c.at > 60000 ||
                    c.offer.productId !== offer.productId || c.acc !== who.id) { note('game1.hud.ecoStale'); return; }
                if (c.offer.purchaseId !== offer.purchaseId || c.offer.price !== offer.price || c.offer.currency !== offer.currency) {
                    /* a changed price is confirmed again, never bought at the new one */
                    this._lmMbEcoConfirm = { slot: slot, unit: u, epoch: c.epoch, gen: c.gen, eco: eco, offer: offer, at: now, acc: who.id };
                    note('game1.hud.ecoPriceChanged');
                    return;
                }
                /* ECO-R03: a purchase still out (pending or unanswered) or refused a moment ago is not sent again */
                var buyWhy = this._lmMbEcoWhy(eco, 'buy', now);
                if (buyWhy) { this._lmMbEcoNote = { slot: slot, text: buyWhy, at: now }; return; }
                note(lm.lmUnitEcoSend(u, 'buy', { productId: offer.productId, purchaseId: offer.purchaseId, price: offer.price, currency: offer.currency }, now) ? 'game1.hud.ecoSent' : 'game1.hud.ecoNotSent');
                return;
            }
            var op: LmUnitEcoOp | null = act === 'boost' && arg && (eco.boosts[arg] || 0) > 0 ? 'boost' : act === 'dailyQuest' ? 'dailyQuest' :
                act === 'quest' && arg && (eco.questItems[arg] || 0) > 0 ? 'quest' : null;
            if (!op) return;
            var opWhy = this._lmMbEcoWhy(eco, op, now);
            if (opWhy) { this._lmMbEcoNote = { slot: slot, text: opWhy, at: now }; return; }
            note(lm.lmUnitEcoSend(u, op, op === 'dailyQuest' ? {} : { productId: arg }, now) ? 'game1.hud.ecoSent' : 'game1.hud.ecoNotSent');
        },
        /* #236 ECO-R03: why the roster cannot send a request of a kind for this account now ('' it can), in
         * words, from the one rule of the economy owner (lmUnitEcoBlock): the buttons and the actions read it */
        _lmMbEcoWhy(snap: LmUnitEconomy, op: LmUnitEcoOp, now: number): string {
            var lm = legendmod;
            var b = typeof lm.lmUnitEcoBlock === 'function' ? lm.lmUnitEcoBlock(snap, op, now) : (snap.pending[op] ? 'pending' : '');
            if (!b) return '';
            if (b === 'hold') {
                var secs = Math.max(60, Math.ceil(((snap.holdUntil[op] || 0) - now) / 60000) * 60);
                return String(lmT('game1.hud.ecoBlkHold', [typeof window.formatAgarDurationSeconds === 'function' ? String(window.formatAgarDurationSeconds(secs, true)) : Math.round(secs / 60) + 'm']));
            }
            return String(lmT(b === 'pending' ? 'game1.hud.ecoBlkPending' : b === 'unanswered' ? 'game1.hud.ecoBlkUnanswered' : 'game1.hud.ecoBlkBusy'));
        },
        /** @param {LmMbRosterTap | null | undefined} k @returns {boolean} */
        _lmMbRosterTapValid(k: LmMbRosterTap | null | undefined): boolean {
            if (!k || (typeof document !== 'undefined' && document.hidden) || !this._lmMbRosterEl ||
                this._lmMbRosterEl.style.display === 'none' ||
                (this._lmMbRosterEl.getClientRects && !this._lmMbRosterEl.getClientRects().length) ||
                !this._lmMbRosterEl.contains(k.node)) return false;
            var lm = /** @type {LmConnection | undefined} */ ((typeof legendmod !== 'undefined' ? legendmod : window.legendmod) as LmConnection | undefined);
            var reg = typeof lmMbPlayers !== 'undefined' ? lmMbPlayers : window.lmMbPlayers;
            if (!lm || !reg || lm !== k.main || +(lm._connectSeq || 0) !== k.session) return false;
            if (k.kind === 'add') return reg.revision === k.revision && reg.count() === k.count && reg.count() < lmMbCapacity();
            if (k.kind === 'off' && (reg.revision !== k.revision || reg.count() !== 2 || k.count !== 2 || k.slot < 2)) return false;
            var p = /** @type {LmConnection | LmMbUnit | null} */ ((k.slot ? reg.get(k.slot) : null) as LmConnection | LmMbUnit | null);
            if (!p || p !== k.p) return false;
            var epoch = k.slot === 1 ? 0 : (+/** @type {LmMbUnit} */ ((p) as LmMbUnit).slotEpoch || 0);
            var gen = k.slot === 1 ? +(lm._connectSeq || 0) : (+/** @type {LmMbUnit} */ ((p) as LmMbUnit).connectionGeneration || 0);
            if (epoch !== k.epoch || gen !== k.gen) return false;
            if (k.kind === 'select' && lmMbStatus(p, true) === 'offline') return false;
            return true;
        },
        _lmMbRosterTapCancel() {
            this._lmMbRosterTap = null;
            var off = /** @type {{ _lmMbRosterBlurOff?: (() => void) | null }} */ ((/** @type {unknown} */ (((this)) as unknown)) as { _lmMbRosterBlurOff?: (() => void) | null })._lmMbRosterBlurOff;
            if (typeof off === 'function') {
                /** @type {{ _lmMbRosterBlurOff?: (() => void) | null }} */ ((/** @type {unknown} */ (((this)) as unknown)) as { _lmMbRosterBlurOff?: (() => void) | null })._lmMbRosterBlurOff = null;
                off();
            }
        },
        /** @param {LmMbRosterTap} k @returns {boolean} */
        _lmMbRosterTapCommit(k: LmMbRosterTap): boolean {
            if (!this._lmMbRosterTapValid(k)) return false;
            if (k.kind === 'eco') this._lmMbEcoToggle(k.slot);
            else if (k.kind === 'off') this.mbDisable();
            else if (k.kind === 'remove') this.mbRemovePlayer(k.slot);
            else if (k.kind === 'add') this.mbAddPlayer();
            else this.mbSelectPlayer(k.slot);
            this._statsHUDLastHTML = this._lmMbRosterLast = null;
            return true;
        },
        /* once: the roster's style (the HUD's font and scale, the theme's text colour) and one
         * listener for every chip (the HUD is written again every 250 ms) */
        _lmMbRosterBind() {
            if (this._lmMbRosterOn || typeof document === 'undefined' || !document.addEventListener) return;
            this._lmMbRosterOn = true;
            var css = document.createElement('style');
            css.id = 'lm-mb-roster-css';
            css.textContent = '.lm-mb-roster{margin-top:2px;white-space:nowrap}' +
                '.lm-mb-chip{display:inline-block;white-space:nowrap;pointer-events:auto;cursor:pointer;border:1px solid;border-radius:8px;padding:0 6px;margin:0 4px 0 0;line-height:1.6;font-size:90%;touch-action:pan-y;user-select:none;max-height:max(120px,calc(100vh - 170px));overflow-y:auto;overscroll-behavior:contain}' +
                /* a phone: the panel scrolls above the bottom button row instead of under it */
                '@media (pointer:coarse){#lm-mb-roster .lm-mb-eco-panel{max-height:max(120px,calc(100vh - 240px))}}' +
                '.lm-mb-chip.lm-mb-sel{box-shadow:0 0 0 2px currentColor inset;font-weight:bold}' +
                '.lm-mb-chip.lm-mb-pend{outline:2px dashed;outline-offset:-2px}' +
                '.lm-mb-dot{display:inline-block;width:6px;height:6px;border-radius:50%;margin-right:4px;vertical-align:middle;background:#4f4}' +
                '.lm-mb-dead .lm-mb-dot{background:#f44}.lm-mb-connecting .lm-mb-dot{background:#ff0}.lm-mb-offline .lm-mb-dot{background:#888}' +
                '.lm-mb-dead,.lm-mb-offline{opacity:.6}.lm-mb-connecting{border-style:dashed}' +
                '.lm-mb-x{margin-left:6px;opacity:.8}.lm-mb-x:hover{opacity:1}.lm-mb-add{border-style:dashed;font-weight:bold}' +
                '.lm-mb-sig{display:inline-flex;align-items:flex-end;gap:1px;height:9px;margin-left:4px;vertical-align:baseline}' +
                '.lm-mb-sig i{display:block;width:2px;background:rgba(255,255,255,.22);border-radius:1px}' +
                '.lm-mb-sig .lm-sig-b1{height:3px}.lm-mb-sig .lm-sig-b2{height:5px}.lm-mb-sig .lm-sig-b3{height:7px}.lm-mb-sig .lm-sig-b4{height:9px}' +
                '.lm-mb-sig i.on{background:#4f4}.lm-mb-sig.lm-sig-warn i.on{background:#fc3}.lm-mb-sig.lm-sig-bad i.on{background:#f55}' +
                /* MB3: its own box (_lmMbRosterBox) with a handle to move it (_lmMbRosterDrag) */
                '#lm-mb-roster{white-space:nowrap}#lm-mb-roster .lm-mb-roster{margin-top:0}.lm-mb-chips{display:inline-block;vertical-align:middle}' +
                /* GP-13: as wide as its one row, at most the screen: six chips that do not fit wrap
                 * (chip by chip, the handle first) instead of reaching past the edge; the handle and the
                 * chips in one line of text, so a row is never broken early by where the box stands */
                '#lm-mb-roster{width:max-content;max-width:100vw;box-sizing:border-box}#lm-mb-roster .lm-mb-chips,#lm-mb-roster .lm-mb-roster{display:inline;white-space:normal}' +
                '.lm-mb-grip{display:inline-block;vertical-align:middle;pointer-events:auto;cursor:move;touch-action:none;user-select:none;padding:0 6px 0 0;line-height:1.6;opacity:.7}.lm-mb-grip:hover{opacity:1}' +
                /* #236 item 2: a logged-in account's actions toggle and its panel (one at a time), in the HUD's font */
                '.lm-mb-eco{margin-left:5px;padding:0 3px;border-radius:4px;opacity:.75;font-weight:bold}.lm-mb-eco:hover,.lm-mb-eco.lm-mb-eco-on{opacity:1;background:rgba(255,255,255,.18)}' +
                '#lm-mb-roster .lm-mb-eco-panel{display:block;white-space:normal;pointer-events:auto;margin-top:4px;padding:4px 6px;max-width:min(340px,94vw);border:1px solid rgba(255,255,255,.25);border-radius:8px;background:rgba(0,0,0,.55);line-height:1.5;font-size:90%;touch-action:pan-y;user-select:none;max-height:max(120px,calc(100vh - 170px));overflow-y:auto;overscroll-behavior:contain}' +
                /* a phone: the panel scrolls above the bottom button row instead of under it */
                '@media (pointer:coarse){#lm-mb-roster .lm-mb-eco-panel{max-height:max(120px,calc(100vh - 240px))}}' +
                '.lm-mb-eco-head{display:flex;justify-content:space-between;align-items:center}.lm-mb-eco-sub{margin-top:3px;font-weight:bold}.lm-mb-eco-note{opacity:.8;font-style:italic}' +
                '.lm-mb-eco-confirm{margin-top:3px;padding:3px;border:1px dashed currentColor;border-radius:6px}' +
                '.lm-mb-eco-btn{display:inline-block;margin:2px 4px 2px 0;padding:1px 7px;min-height:22px;border:1px solid rgba(255,255,255,.35);border-radius:6px;background:rgba(255,255,255,.1);color:inherit;font:inherit;cursor:pointer}' +
                '.lm-mb-eco-btn[disabled]{opacity:.45;cursor:not-allowed}.lm-mb-eco-btn:focus-visible{outline:2px solid currentColor}';
            (document.head || document.documentElement).appendChild(css);
            /* the target: an element, or the document / window (no closest) */
            var app = this, chip = /** @param {Event} e */ function (e: Event) { var t = /** @type {Element | null} */ ((e.target) as Element | null); return t && t.closest ? t.closest('.lm-mb-chip') : null; };
            var grip = /** @param {Event} e */ function (e: Event) { var t = /** @type {Element | null} */ ((e.target) as Element | null); return t && t.closest ? t.closest('.lm-mb-grip') : null; };
            /* #236: the open account's panel (_lmMbEcoHtml): its presses never reach the game; its buttons
             * act on click (a mouse, a key, or the click a tap makes) */
            var ecoPanel = /** @param {Event} e */ function (e: Event) { var t = /** @type {Element | null} */ ((e.target) as Element | null); return t && t.closest ? t.closest('.lm-mb-eco-panel') : null; };
            var rosterTouchMode = function () { return !!window.LM_IS_MOBILE && !!(typeof lmMbPlayers !== 'undefined' ? lmMbPlayers : window.lmMbPlayers); };
            /** @param {TouchList} list @param {number} id @returns {Touch | null} */
            var rosterFinger = function (list: TouchList, id: number): Touch | null {
                for (var fi = 0; fi < list.length; fi++) if (list[fi].identifier === id) return list[fi];
                return null;
            };
            /** @param {Event} e */
            var rosterConsume = function (e: Event) {
                if (e.cancelable) e.preventDefault();
                e.stopPropagation();
            };
            /** @param {TouchEvent} e */
            var rosterDown = function (e: TouchEvent) {
                if (!rosterTouchMode()) return;
                var a = app._lmMbRosterAction(/** @type {Element | null} */ ((e.target) as Element | null));
                if (!a) return;
                rosterConsume(e);
                if (app._lmMbRosterTap || e.changedTouches.length !== 1) return;
                var lm = /** @type {LmConnection | undefined} */ ((typeof legendmod !== 'undefined' ? legendmod : window.legendmod) as LmConnection | undefined);
                var reg = typeof lmMbPlayers !== 'undefined' ? lmMbPlayers : window.lmMbPlayers;
                if (!lm || !reg) return;
                var t = e.changedTouches[0];
                var p = /** @type {LmConnection | LmMbUnit | null} */ ((a.slot ? reg.get(a.slot) : null) as LmConnection | LmMbUnit | null);
                /** @type {LmMbRosterTap} */
                var k: LmMbRosterTap = {
                    id: t.identifier,
                    x: t.clientX,
                    y: t.clientY,
                    kind: a.kind,
                    slot: a.slot,
                    node: a.node,
                    main: lm,
                    session: +(lm._connectSeq || 0),
                    p: p,
                    epoch: p && a.slot > 1 ? (+/** @type {LmMbUnit} */ ((p) as LmMbUnit).slotEpoch || 0) : 0,
                    gen: a.slot === 1 ? +(lm._connectSeq || 0) : p ? (+/** @type {LmMbUnit} */ ((p) as LmMbUnit).connectionGeneration || 0) : 0,
                    revision: reg.revision,
                    count: reg.count()
                };
                if (app._lmMbRosterTapValid(k)) {
                    app._lmMbRosterTap = k;
                    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' &&
                        typeof window.removeEventListener === 'function') {
                        var onWinBlur = function () { if (typeof app._lmMbRosterTapCancel === 'function') app._lmMbRosterTapCancel(); };
                        window.addEventListener('blur', onWinBlur);
                        /** @type {{ _lmMbRosterBlurOff?: (() => void) | null }} */ ((/** @type {unknown} */ (((app)) as unknown)) as { _lmMbRosterBlurOff?: (() => void) | null })._lmMbRosterBlurOff = function () {
                            window.removeEventListener('blur', onWinBlur);
                        };
                    }
                }
            };
            /** @param {TouchEvent} e */
            var rosterMove = function (e: TouchEvent) {
                var k = app._lmMbRosterTap, t = k ? rosterFinger(e.changedTouches, k.id) : null;
                if (!k || !t) return;
                rosterConsume(e);
                var dx = t.clientX - k.x, dy = t.clientY - k.y;
                if (dx * dx + dy * dy > 100) app._lmMbRosterTapCancel();
            };
            /** @param {TouchEvent} e */
            var rosterUp = function (e: TouchEvent) {
                var k = app._lmMbRosterTap, t = k ? rosterFinger(e.changedTouches, k.id) : null;
                if (!k || !t) return;
                rosterConsume(e);
                app._lmMbRosterTapCancel();
                var dx = t.clientX - k.x, dy = t.clientY - k.y;
                if (dx * dx + dy * dy > 100 || !app._lmMbRosterTapValid(k)) return;
                var pt = typeof document.elementFromPoint === 'function' ? document.elementFromPoint(t.clientX, t.clientY) : /** @type {Element | null} */ ((e.target) as Element | null);
                var a = app._lmMbRosterAction(pt);
                if (!a || a.node !== k.node || a.kind !== k.kind || a.slot !== k.slot) return;
                app._lmMbRosterTapCommit(k);
            };
            /** @param {TouchEvent} e */
            var rosterCancel = function (e: TouchEvent) {
                var k = app._lmMbRosterTap;
                if (k && rosterFinger(e.changedTouches, k.id)) app._lmMbRosterTapCancel();
            };
            /* the game below never sees the press (no split, no feed, no aim); a press on the handle
             * starts moving the box */
            ['mousedown', 'pointerdown'].forEach(function (type) {
                document.addEventListener(type, function (e) {
                    if (chip(e) || ecoPanel(e)) e.stopPropagation();
                    else if (grip(e)) {
                        e.stopPropagation();
                        if (type === 'pointerdown') app._lmMbRosterDrag(/** @type {PointerEvent} */ ((e) as PointerEvent));
                    }
                }, { capture: true, passive: true });
            });
            document.addEventListener('touchstart', function (e) {
                if (chip(e)) {
                    if (rosterTouchMode()) rosterDown(/** @type {TouchEvent} */ ((e) as TouchEvent));
                    else e.stopPropagation();
                } else if (grip(e) || ecoPanel(e)) e.stopPropagation();
            }, { capture: true, passive: false });
            /* #236: the panel's moves and releases are not the game's either (no preventDefault: the tap's click acts) */
            ['touchmove', 'touchend'].forEach(function (type) {
                document.addEventListener(type, function (e) { if (ecoPanel(e)) e.stopPropagation(); }, { capture: true, passive: true });
            });
            document.addEventListener('touchmove', /** @type {EventListener} */ ((rosterMove) as EventListener), { capture: true, passive: false });
            document.addEventListener('touchend', /** @type {EventListener} */ ((rosterUp) as EventListener), { capture: true, passive: false });
            document.addEventListener('touchcancel', /** @type {EventListener} */ ((rosterCancel) as EventListener), { capture: true, passive: true });
            document.addEventListener('visibilitychange', function () {
                if (document.hidden && typeof app._lmMbRosterTapCancel === 'function') app._lmMbRosterTapCancel();
            }, true);
            document.addEventListener('click', function (e) {
                var pn = ecoPanel(e);
                if (pn) {
                    e.stopPropagation();
                    var eb = /** @type {Element} */ ((e.target) as Element).closest('[data-lm-mb-eco-act]') as HTMLButtonElement | null;
                    if (eb && pn.contains(eb) && !eb.disabled) app._lmMbEcoAct(eb.getAttribute('data-lm-mb-eco-act') || '', eb.getAttribute('data-lm-mb-eco-arg') || '', Number(pn.getAttribute('data-lm-mb-eco-panel')) || 0);
                    return;
                }
                var c = chip(e);
                if (!c) {
                    if (grip(e)) e.stopPropagation();
                    return;
                }
                e.stopPropagation();
                if (rosterTouchMode() && e.detail !== 0 && typeof window.lmIsEmulatedMouse === 'function' && window.lmIsEmulatedMouse(e)) {
                    if (e.cancelable) e.preventDefault();
                    return;
                }
                /* on a chip (c): an element */
                var rm = /** @type {Element} */ ((e.target) as Element).closest('[data-lm-mb-rm]');
                var ecoT = /** @type {Element} */ ((e.target) as Element).closest('[data-lm-mb-eco]');
                if (ecoT) app._lmMbEcoToggle(+/** @type {string} */ ((ecoT.getAttribute('data-lm-mb-eco')) as string));
                else if (/** @type {Element} */ ((e.target) as Element).closest('[data-lm-mb-off]')) app.mbDisable();
                /* the attributes the chips are made with (_lmMbRosterHtml) */
                else if (rm) app.mbRemovePlayer(+/** @type {string} */ ((rm.getAttribute('data-lm-mb-rm')) as string));
                else if (c.hasAttribute('data-lm-mb-add')) app.mbAddPlayer();
                else app.mbSelectPlayer(+/** @type {string} */ ((c.getAttribute('data-lm-mb-slot')) as string));
                app._statsHUDLastHTML = app._lmMbRosterLast = null;
            }, true);
        },
        /* MB3: the roster is a box of its own (#lm-mb-roster), no longer the end of the stats line,
         * so it can be moved (owner: "the thing showing multibox players should be draggable"): in
         * #overlays-hud with the stats line's classes (the HUD font and scale, the theme's colours),
         * a handle (_lmMbRosterDrag) and the chips. The HUD editor knows it as "Multibox players"
         * (hudeditor.js mbRoster). Made on first use; null without a page. */
        _lmMbRosterBox() {
            if (this._lmMbRosterEl) return this._lmMbRosterEl;
            if (typeof document === 'undefined' || !document.getElementById || !document.createElement) return null;
            var host = document.getElementById('overlays-hud') || document.body;
            if (!host) return null;
            var el = document.createElement('div');
            el.id = 'lm-mb-roster';
            el.className = 'hud stats-hud-color';
            el.innerHTML = '<span class="lm-mb-grip" role="button">⠿</span><div class="lm-mb-chips"></div>';
            host.appendChild(el);
            this._lmMbRosterEl = el;
            /* #266 FX-UI-07: a HUD layout that moves it measures it from now on */
            if (window.LMHudEditor) window.LMHudEditor.refresh();
            return el;
        },
        /* The roster box with displayStats (every 250 ms): h its chips (_lmMbRosterHtml), '' hides
         * it. Shown only while the stats line is (hidden on a phone until its stats are tapped, as
         * when it was part of the line); the chips are written only when they changed. It sits
         * under the stats line (above it when there is no room below), on the screen, unless a HUD
         * layout or its handle placed it. */
        _lmMbRosterPaint(h) {
            var el = h ? this._lmMbRosterBox() : this._lmMbRosterEl, st = this.statsHUD;
            var mobileOn = !!(this._lmMbMobileRoster && h);
            if (!el) return;
            if (!h || (!mobileOn && (!st || !st.getClientRects || !st.getClientRects().length))) {
                /* GP-13: a drag of the box ends with it (put back, nothing saved) */
                if (this._lmMbRosterHeld && this._lmMbRosterHeld.end) this._lmMbRosterHeld.end(false);
                if (typeof this._lmMbRosterTapCancel === 'function') this._lmMbRosterTapCancel();
                if (el.style.display !== 'none') el.style.display = 'none';
                this._lmMbTeamFit(null);
                return;
            }
            if (this._lmMbRosterTap) {
                if (typeof this._lmMbRosterTapValid === 'function' && this._lmMbRosterTapValid(this._lmMbRosterTap)) return;
                if (typeof this._lmMbRosterTapCancel === 'function') this._lmMbRosterTapCancel();
            }
            if (this._lmMbRosterLast !== h) {
                /* the box's handle and chips (_lmMbRosterBox) */
                /* #236: an account panel scrolled on a short screen keeps its place when it is written again */
                var ecoP = el.querySelector('.lm-mb-eco-panel'), ecoTop = ecoP ? ecoP.scrollTop : 0;
                /** @type {HTMLElement} */ ((el.lastChild) as HTMLElement).innerHTML = h;
                if (ecoTop) { ecoP = el.querySelector('.lm-mb-eco-panel'); if (ecoP) ecoP.scrollTop = ecoTop; }
                /** @type {HTMLElement} */ ((el.firstChild) as HTMLElement).title = lmT('game1.hud.mbMove');
                this._lmMbRosterLast = h;
            }
            if (el.style.display !== 'block') el.style.display = 'block';
            var ed = window.LMHudEditor;
            if (this._lmMbRosterHeld) return;
            var vw = window.innerWidth || 0, vh = window.innerHeight || 0, w = el.offsetWidth || 0, eh = el.offsetHeight || 0;
            /* GP-13 (MB-UI-02): a placed box stays on the screen when its size changes (a player added or
             * removed, more mass digits, the HUD scale) or the screen does (resize, rotation). A HUD
             * layout's place: the editor clamps it (on resize / rotation, and on a size change through its
             * ResizeObserver, #266 FX-UI-07; this painter told it each size change). The handle's own place
             * (_lmMbRosterAt, no layout took it): clamped here, the saved place kept for when there is room again */
            var app = this, rosterEl: HTMLElement = el;
            var placeRoster = function () {
                if (ed && typeof ed.owns === 'function' && ed.owns('mbRoster')) {
                    app._lmMbTeamFit(rosterEl);
                    return;
                }
                var at = app._lmMbRosterAt;
                if (at) {
                    var b = rosterEl.getBoundingClientRect();
                    var al = Math.round(Math.max(0, Math.min(at.left, vw - b.width))) + 'px', at2 = Math.round(Math.max(0, Math.min(at.top, vh - b.height))) + 'px';
                    if (rosterEl.style.getPropertyValue('left') !== al) rosterEl.style.setProperty('left', al, 'important');
                    if (rosterEl.style.getPropertyValue('top') !== at2) rosterEl.style.setProperty('top', at2, 'important');
                    app._lmMbTeamFit(rosterEl);
                    return;
                }
                var r = !mobileOn || (st && st.getClientRects && st.getClientRects().length) ? st.getBoundingClientRect() : null;
                /** @type {number | string} the px value, then its CSS text */
                var top: number | string = r ? r.bottom + 2 : 40;
                if (r && top + eh > vh && r.top - eh - 2 >= 0) top = r.top - eh - 2;
                var baseLeft = r ? r.left : 4;
                if (!r) {
                    var t5 = document.getElementById('top5-hud');
                    if (t5 && t5.getClientRects && t5.getClientRects().length) top = t5.getBoundingClientRect().bottom + 4;
                }
                var left = Math.round(Math.max(0, Math.min(baseLeft, vw - w))) + 'px';
                top = Math.round(Math.max(0, Math.min(top, vh - eh))) + 'px';
                if (rosterEl.style.left !== left) rosterEl.style.left = left;
                if (rosterEl.style.top !== top) rosterEl.style.top = top;
                app._lmMbTeamFit(rosterEl);
            };
            if (typeof this._lmHudWithoutTilt === 'function') this._lmHudWithoutTilt(placeRoster);
            else placeRoster();
        },
        /* The team board (#top5-hud) moves down below the roster box only while the roster shows and
         * covers it (owner 2026-12-11: the P1, P2, P3 chips sat on the Team board; with multibox off the
         * board is back where it was): a margin-top of the overlap plus 4 px, measured from the board's
         * place without that margin, so nothing is hidden and the board's own place is not changed.
         * el null (the roster hidden), the board hidden, placed by a HUD layout (LMHudEditor owns 'team')
         * or the HUD editor open: no margin. Called with each roster paint (every 250 ms). */
        _lmMbTeamFit(el: HTMLElement | null) {
            var self = this;
            var fitTeam = function () {
                var t5 = typeof document !== 'undefined' && document.getElementById ? document.getElementById('top5-hud') : null;
                if (!t5) return;
                var cur = self._lmMbTeamDy || 0, curX = self._lmMbTeamDx || 0, dy = 0, dx = 0, ed = window.LMHudEditor;
                var placed = !!(ed && ((typeof ed.owns === 'function' && ed.owns('team')) || (typeof ed.isEditing === 'function' && ed.isEditing())));
                if (el && !placed && t5.getClientRects && t5.getClientRects().length) {
                    var r = el.getBoundingClientRect(), b = t5.getBoundingClientRect(), top = b.top - cur, bottom = b.bottom - cur, left = b.left - curX, right = b.right - curX;
                    if (r.width > 0 && r.height > 0 && r.left < right && left < r.right && r.top < bottom && top < r.bottom + 4) {
                        dy = Math.ceil(r.bottom + 4 - top);
                        /* #276 A4-HUD-14: no room below a tall roster (a layout's, scaled up): beside it on its right, else as low
                         * as the screen lets the board stay on it (never pushed off the screen) */
                        var vw = window.innerWidth || 0, vh = window.innerHeight || 0;
                        if (vh > 0 && bottom + dy > vh) {
                            var bx = Math.ceil(r.right + 4 - left);
                            if (vw > 0 && right + bx <= vw) { dx = bx; dy = 0; }
                            else dy = Math.max(0, Math.floor(vh - bottom));
                        }
                    }
                }
                if (dy === cur && dx === curX) return;
                self._lmMbTeamDy = dy;
                self._lmMbTeamDx = dx;
                if (dy) t5.style.setProperty('margin-top', dy + 'px');
                else t5.style.removeProperty('margin-top');
                if (dx) t5.style.setProperty('margin-left', dx + 'px');
                else t5.style.removeProperty('margin-left');
            };
            if (typeof this._lmHudWithoutTilt === 'function') this._lmHudWithoutTilt(fitTeam);
            else fitTeam();
        },
        /* The handle moves the roster box: it follows the pointer, kept on the screen, and on release
         * its place goes into the active HUD layout (LMHudEditor.place: the editor's store and
         * stylesheet, a new layout "Custom" when none is active), so the HUD editor shows, moves and
         * resets it like the other boxes and it is there again on the next visit; without the HUD
         * editor it keeps the place for this visit. A box locked in the editor, or the editor open,
         * does not move. Two clicks or taps on the handle without a move (a double click) put it
         * back under the stats line (_lmMbRosterReset).
         * GP-13 (MB-UI-02): the drag is the gesture of the pointer that pressed the handle (its
         * pointerId, captured on the handle where the browser can): only that pointer's moves and
         * release move and end it and are kept from the game (no aim, split or feed); another finger
         * or pointer keeps all its events. Of the mouse / touch copies only that gesture's go to
         * nobody: a touch's are aimed at the handle (a touch keeps the element it started on), a
         * mouse's are the moves while it is held and the one mouseup right after its release (a
         * press ends that wait; before, every release for 400 ms). One end (end): a release saves
         * the place; a cancel, a lost capture, the window's blur, a hidden page or the box hidden
         * (_lmMbRosterPaint) put the box back where it was, save nothing and are no tap. */
        _lmMbRosterDrag(e) {
            var el = this._lmMbRosterEl, ed = window.LMHudEditor, app = this;
            if (!el || this._lmMbRosterHeld || e.button > 0 || typeof window.addEventListener !== 'function') return;
            var en = ed && typeof ed.entry === 'function' ? ed.entry('mbRoster') : null;
            if ((en && en.lock) || (ed && typeof ed.isEditing === 'function' && ed.isEditing())) return;
            if (typeof this._lmMbRosterTapCancel === 'function') this._lmMbRosterTapCancel();
            /* cap: the element pressed, when it can capture the pointer */
            var r = el.getBoundingClientRect(), grip = el.firstChild, cap = e.target && typeof /** @type {Element} */ ((e.target) as Element).setPointerCapture === 'function' ? /** @type {Element} */ ((e.target) as Element) : null;
            /** @type {LmMbRosterHeld} */
            var d: LmMbRosterHeld = this._lmMbRosterHeld = { id: e.pointerId, mouse: e.pointerType !== 'touch', x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, h: r.height,
                s: en && en.s !== undefined && en.s > 0 ? en.s : 1, left: r.left, top: r.top, moved: false, was: null, end: null };
            /* #276 A4-HUD-15: the box moves at the size it is drawn at (a layout's scale made smaller to fit this screen), the
             * size its w / h were measured at; the layout keeps its own scale (d.s) on release */
            var ow = el.offsetWidth, ds = ow > 0 && r.width > 0 ? Math.round(r.width / ow * 1000) / 1000 : d.s;
            /* el: checked above (the closures below do not keep that) */
            /** @param {string} k @param {string} v */
            var put = function (k: string, v: string) { /** @type {HTMLElement} */ ((el) as HTMLElement).style.setProperty(k, v, 'important'); };
            var PLACE = ['left', 'top', 'right', 'bottom', 'margin', 'transform', 'transform-origin'];
            var HOLD = ['pointermove', 'pointerup', 'pointercancel', 'lostpointercapture', 'mousemove', 'mouseup', 'touchmove', 'touchend', 'touchcancel', 'blur', 'visibilitychange'];
            var TAIL = ['pointerdown', 'mousedown', 'mouseup', 'touchend', 'touchcancel'];
            /** @param {string[]} list @param {EventListener} fn @param {boolean} on */
            var listen = function (list: string[], fn: EventListener, on: boolean) {
                for (var i = 0; i < list.length; i++) {
                    if (on) window.addEventListener(list[i], fn, true);
                    else window.removeEventListener(list[i], fn, true);
                }
            };
            /** @param {Event} ev */
            var onGrip = function (ev: Event) { var t = /** @type {Element | null} */ ((ev.target) as Element | null); return !!(grip && t && t.closest && t.closest('.lm-mb-grip') === grip); };
            /* the gesture's own mouse / touch copy (see above) */
            /** @param {Event} ev */
            var copy = function (ev: Event) { return onGrip(ev) || (d.mouse && (ev.type === 'mousemove' || ev.type === 'mouseup')); };
            var tail = 0;
            /** @param {Event} ev */
            var late = function (ev: Event) {
                if (ev.type === 'pointerdown' || ev.type === 'mousedown') {
                    if (d.mouse) quit();
                    return;
                }
                if (!copy(ev)) return;
                ev.stopPropagation();
                if (d.mouse && ev.type === 'mouseup') quit();
            };
            var quit = function () {
                if (!tail) return;
                clearTimeout(tail);
                tail = 0;
                listen(TAIL, late, false);
            };
            /** @param {Event} ev a pointer event once the other types returned */
            var hold = function (ev: Event) {
                var t = ev.type;
                /* the window's own blur (a field's blur reaches this capture listener too) */
                if (t === 'blur') { if (ev.target === window) end(false); return; }
                if (t === 'visibilitychange') { if (typeof document !== 'undefined' && document.hidden) end(false); return; }
                if (t.charAt(0) === 'm' || t.charAt(0) === 't') {
                    if (copy(ev)) ev.stopPropagation();
                    return;
                }
                if (/** @type {PointerEvent} */ ((ev) as PointerEvent).pointerId !== d.id) return;
                ev.stopPropagation();
                if (t === 'pointerup') return end(true);
                if (t !== 'pointermove') return end(false);
                if (!d.moved && Math.abs(/** @type {PointerEvent} */ ((ev) as PointerEvent).clientX - d.x) + Math.abs(/** @type {PointerEvent} */ ((ev) as PointerEvent).clientY - d.y) < 4) return;
                if (!d.moved) {
                    /* over the layout's !important place while it moves (the stylesheet takes over on
                     * release); the inline place before it comes back if the drag is cancelled */
                    d.moved = true;
                    d.was = PLACE.map(function (k) { return [/** @type {HTMLElement} */ ((el) as HTMLElement).style.getPropertyValue(k), /** @type {HTMLElement} */ ((el) as HTMLElement).style.getPropertyPriority(k)]; });
                    put('right', 'auto'); put('bottom', 'auto'); put('margin', '0');
                    put('transform-origin', 'left top'); put('transform', 'scale(' + ds + ')');
                }
                var vw = window.innerWidth || 0, vh = window.innerHeight || 0;
                d.left = Math.round(Math.max(0, Math.min(/** @type {PointerEvent} */ ((ev) as PointerEvent).clientX - d.dx, vw - d.w)));
                d.top = Math.round(Math.max(0, Math.min(/** @type {PointerEvent} */ ((ev) as PointerEvent).clientY - d.dy, vh - d.h)));
                put('left', d.left + 'px'); put('top', d.top + 'px');
            };
            var end = d.end = function (ok) {
                if (app._lmMbRosterHeld !== d) return;
                app._lmMbRosterHeld = null;
                listen(HOLD, hold, false);
                if (cap && typeof cap.releasePointerCapture === 'function') {
                    try { if (typeof cap.hasPointerCapture !== 'function' || cap.hasPointerCapture(d.id)) cap.releasePointerCapture(d.id); } catch (eR) { }
                }
                if (!ok) {
                    app._lmMbRosterTapAt = 0;
                    if (d.was) {
                        for (var i = 0; i < PLACE.length; i++) {
                            if (d.was[i][0]) /** @type {HTMLElement} */ ((el) as HTMLElement).style.setProperty(PLACE[i], d.was[i][0], d.was[i][1]);
                            else /** @type {HTMLElement} */ ((el) as HTMLElement).style.removeProperty(PLACE[i]);
                        }
                    }
                    return;
                }
                listen(TAIL, late, true);
                tail = setTimeout(quit, 400);
                if (!d.moved) {
                    var now = Date.now();
                    if (now - (app._lmMbRosterTapAt || 0) < 400) { app._lmMbRosterTapAt = 0; app._lmMbRosterReset(); }
                    else app._lmMbRosterTapAt = now;
                    return;
                }
                app._lmMbRosterTapAt = 0;
                var saved = false;
                if (ed && typeof ed.place === 'function' && ed.core && typeof ed.core.entryFromRect === 'function') {
                    try { saved = ed.place('mbRoster', ed.core.entryFromRect({ left: d.left, top: d.top, width: d.w, height: d.h }, { w: window.innerWidth || 0, h: window.innerHeight || 0 }, d.s)) === true; } catch (eP) { saved = false; }
                }
                if (saved) { app._lmMbRosterAt = null; app._lmMbRosterFree(); }
                else app._lmMbRosterAt = { left: d.left, top: d.top };
            };
            listen(HOLD, hold, true);
            if (cap) { try { cap.setPointerCapture(e.pointerId); } catch (eC) { cap = null; } }
        },
        /* the roster box back under the stats line: out of the HUD layout (a hidden flag stays) */
        _lmMbRosterReset() {
            var ed = window.LMHudEditor;
            if (ed && typeof ed.place === 'function') { try { ed.place('mbRoster', null); } catch (e) { } }
            this._lmMbRosterAt = null;
            this._lmMbRosterFree();
            if (legendmod.multiBoxPlayerExists) this._lmMbRosterPaint(this._lmMbRosterHtml());
        },
        /* the inline place the handle gave (the layout or the stats line places it again) */
        _lmMbRosterFree() {
            var el = this._lmMbRosterEl;
            if (el) ['left', 'top', 'right', 'bottom', 'margin', 'transform', 'transform-origin'].forEach(function (k) { /** @type {HTMLElement} */ ((el) as HTMLElement).style.removeProperty(k); });
        },
    });
    /* #233: a row's bars from its own connection only (P1 and every unit alike): the steadiness of its
     * world updates (legendmod._lmWuGapStats, proto-arena.js: the mean distance of its last 64 gaps from their
     * average, as a share of it, so a server's own update rate does not matter; one bar after a stall
     * of 2 s or 8 gaps), lowered by its own ping (P1: the main ping; a unit: its own, none on agar.io).
     * With neither measured yet: 4 alive, 3 otherwise, never another connection's numbers. The stall
     * counts from the first update on (DLM-R06); its 8-gap limit only once 8 gaps make the average
     * meaningful, 2 s before that. */
    function _lmMbSignalBars(p: LmConnection | LmMbUnit, st: string): number {
        if (st === 'connecting' || st === 'offline') return 0;
        var g = legendmod._lmWuGapStats ? legendmod._lmWuGapStats(p, performance.now()) : null, bars = 0;
        if (g && g.age > (g.n >= 8 ? Math.max(2000, 8 * g.avg) : 2000)) bars = 1;
        else if (g && g.n >= 8) {
            var cv = g.avg > 0 ? g.jitter / g.avg : 0;
            bars = cv < 0.35 ? 4 : cv < 0.6 ? 3 : cv < 1 ? 2 : 1;
            /* fewer than 5 updates a second */
            if (g.avg > 200 && bars > 2) bars = 2;
        }
        var ping = p === legendmod ? (typeof drawRender !== 'undefined' && drawRender && drawRender.ping != null ? +drawRender.ping : -1) :
            (p as LmMbUnit).ping != null ? +(p as LmMbUnit).ping! : -1;
        if (ping >= 0) {
            var pb = ping < 90 ? 4 : ping < 160 ? 3 : ping < 260 ? 2 : 1;
            bars = bars ? Math.min(bars, pb) : pb;
        }
        return bars || (st === 'alive' ? 4 : 3);
    }

    function _lmMbSignalHtml(bars: number): string {
        if (!bars) return '';
        var lv = bars <= 1 ? ' lm-sig-bad' : bars === 2 ? ' lm-sig-warn' : '';
        var out = '<span class="lm-mb-sig' + lv + '" aria-hidden="true">';
        for (var b = 1; b <= 4; b++) out += '<i class="lm-sig-b' + b + (b <= bars ? ' on' : '') + '"></i>';
        return out + '</span>';
    }
    /* #236 review ECO-R11: Streamer Mode's one hook (mini-scripts.js applyStreamer) */
    if (window._lmHooks && typeof window._lmHooks.on === 'function') window._lmHooks.on('streamerChange', function () { application._lmMbEcoPrivacy(); });
    window._lmCore_app_multibox_roster = true;
})();
