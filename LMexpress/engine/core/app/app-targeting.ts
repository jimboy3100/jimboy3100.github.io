// @ts-check
/* app-targeting.js — Targeting and the related spectator and minimap actions (setFBIDs .. updateTarget).
 * Moved unchanged out of LMexpress/engine/core/app/app-chat-upload.js (#80 E2: the application owners split at
 * their member boundaries); loaded right after app-audio.js, so the application object
 * keeps its member order.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        /* ─── §4.20 Targeting & Spectator ─── */
        setFBIDs() {
            this.FacebookIDs = defaultmapsettings.FacebookIDs;
            return this.FacebookIDs;
        },
        setDebug() {
            if (/** @type {LmDebugSettings} */ ((defaultmapsettings) as LmDebugSettings).debug) {
                /** @type {LmDebugSettings} */ ((defaultmapsettings) as LmDebugSettings).debug = false
            } else {
                /** @type {LmDebugSettings} */ ((defaultmapsettings) as LmDebugSettings).debug = true
            }
        },
        /* top bar buttons set-fullSpectator / set-ingameSpectator, as the hotkeys */
        setFullSpectator() {
            return this.setShowFullSpectator();
        },
        setIngameSpectator() {
            return this.setShowIngameSpectator();
        },
        /* #228 Team Target: four separate pieces of state, each with one writer here:
         *  - targetID: the selected teammate (0: none; an AgarTool teammate's id is its text key);
         *  - targetStatus: its availability (0 none, 1 alive with a valid position, 2 dead or unavailable);
         *  - targeting: the player's on/off choice. Selecting a teammate turns it on; only the player turns it
         *    off (setTargeting) and nothing a relay sends turns it on again;
         *  - privateMiniMap: "Show selected teammate only" on the minimap (app-minimap.js).
         * The relays (opcode 30 and PPv7 of the Delta and the Agile routes, AgarTool) hand the selected teammate's
         * entry to _lmTargetFeed, with targeting on or off (#228 TT-R06: a death or a stale position while off is
         * not carried into the next ON; off, the target point is never moved). A position counts only when it
         * was observed (minimapCell.positionInitialized: the constructor's 0,0 is a placeholder, a PPv7 death
         * clears it) and is a finite number (null, '', true: never 0); it and the mass expire by the time they
         * were observed (minimapCell setPosition's _lmPosAt, 3 s), which a record without a position does not
         * extend: this life's last valid one stays while fresh, else the teammate is unavailable (no distance,
         * no sector, no mass). What the HUD shows is decided in one place, _lmTargetHudSync.
         * Targeting moves nothing while you play: ws-aim-auth.js sends targetX/Y only while spectating (the camera
         * follows the teammate) or paused (the hold point, which a teammate update never moves: world-init.js).
         *
         * The HUD's writes: only a changed value touches the page (a position update comes once a second per
         * teammate). The value is kept on the node, so a rebuilt HUD is written again. what: 'shown', 'html',
         * 'class:<name>' or 'attr:<name>'. */
        _lmTgSet(sel, what, value) {
            var el = $(sel), node = el[0] as (HTMLElement & { _lmTg?: Record<string, string> }) | undefined;
            if (!node) return false;
            var memo = node._lmTg || (node._lmTg = {});
            if (memo[what] === value) return false;
            if (what === 'shown') { if (value === '1') el.show(); else el.hide(); }
            else if (what === 'html') el.html(value);
            else if (what.indexOf('class:') === 0) { if (value === '1') el.addClass(what.slice(6)); else el.removeClass(what.slice(6)); }
            else if (what.indexOf('attr:') === 0) el.attr(what.slice(5), value);
            else return false;
            /* #257 TT-R32 / #265 MED-TARGET-DOM-ACK-02: the memo only after the write went through (a write that throws is
             * tried again by the next sync, as the team list's _lmTop5Write) */
            memo[what] = value;
            return true;
        },
        /* a teammate the target can be: alive with an observed (positionInitialized; an adapter without the flag
         * counts by its coordinates), finite and, when its time is known (_lmPosAt), fresh position */
        _lmTargetable(tp) {
            return !!(tp && tp.alive && this._lmTargetMapMatches(tp) && this._lmTgSeen(tp) && Number.isFinite(tp.x) && Number.isFinite(tp.y) &&
                (typeof tp._lmPosAt !== 'number' || this._lmTgFresh(tp._lmPosAt)));
        },
        /* #257 TT-R09: the entry's coordinates are an observed position in our frame: set by an observation
         * (positionInitialized) and not one whose frame is unverified. AgarTool and Agarbot.ovh mark a place whose
         * frame team-frames.js has not verified (perhaps mirrored) with _lmNoDot, and the minimap draws no dot there;
         * Team Target uses no such place either (no arrow, distance, sector or follow point): the teammate stays
         * selected, alive without a position, until a verified place comes. */
        _lmTgSeen(tp) {
            return tp.positionInitialized !== false && !tp._lmNoDot;
        },
        /* Outside Party, a relay position from a different map orientation
         * must not become a Team Target. Legend World has authoritative
         * coordinates; external adapters already convert/verify their frame.
         * Use the same absolute transform as updatevnr, never raw q equality.
         * No orientation evidence in a non-mirrored/partial world is handled
         * by its existing position validation; an arena with orientation
         * state must prove the match (unknown quadrant is not a match). */
        _lmTargetMapMatches(tp) {
            var lm = window.legendmod;
            if (this.gameMode === ':party' || (lm && lm.isLegendWorld)) return true;
            if (!tp || !lm) return false;
            if (typeof tp._lmNoDot === 'boolean') return !tp._lmNoDot || typeof lm.bgpi !== 'number';
            if (typeof lm.bgpi !== 'number' && typeof lm.vnr !== 'number') return true;
            if (typeof tp.lbgpi !== 'number' || typeof lm.bgpi !== 'number' ||
                !Number.isInteger(lm.vnr) || lm.vnr < 0 || lm.vnr > 3) return false;
            return this._lmVnrFor(tp.lbgpi, lm.bgpi) === lm.vnr;
        },
        /* #257 TT-R12 (review 7720687838): the kept position is usable now: there is one, it is fresh (3 s) and the selected
         * teammate's entry (when the team list has him) still has a verified place (_lmTgSeen). The status line, the summary
         * and the tick check it again between feeds, as the arrow, distance and sector do (_lmTargetLocal) */
        _lmTgUsable() {
            if (!this._lmTargetPos || !this._lmTgFresh(this._lmTargetPosAt)) return false;
            var ti = this.targetID ? this.checkPlayerID(this.targetID) : null, tm = ti !== null ? (this.teamPlayers || [])[ti] : null;
            return !(tm && (!this._lmTgSeen(tm) || !this._lmTargetMapMatches(tm)));
        },
        /* a relay's coordinate or mass: only a finite number (all three relays read numbers; no null, '',
         * true or text ever becomes 0), else null */
        _lmTgNum(v) {
            return typeof v === 'number' && Number.isFinite(v) ? v : null;
        },
        /* a value kept from this life's last valid update is fresh for 3 s: the team list's own bound
         * (updateTeamPlayers: an alive teammate without an update for 3 s is gone) */
        _lmTgFresh(at) {
            var age = Date.now() - (at || 0);
            return !!at && age >= 0 && age < 3000;
        },
        /* owner 2026-12-14: the selected teammate's skin is the one the team list shows for it (_lmTeamboardSkinUrl,
         * app-hud.js, on a copy of the row updateTeamPlayers builds; the entry itself is not changed): its Legend Mod
         * skin, else its nick's, else the skin the game shows on its cells. An AgarTool or Agarbot.ovh player often
         * sends no skin URL (Agarbot.ovh never does): the HUD showed a plain disc while the team list had its skin */
        _lmTargetSkinUrl(tp) {
            if (!tp) return '';
            if (typeof this._lmTeamboardSkinUrl !== 'function') return tp.skinURL || '';
            return this._lmTeamboardSkinUrl({ nick: tp.nick || '', x: 0, y: 0, mass: 0, color: tp.color || '', skin: tp.skinURL || '', gameSkin: tp._lmGameSkin || '' });
        },
        /* the Team Target entry (#lm-target-btn): opens or closes its actions */
        toggleTargetMenu() {
            /* #257 TT-R23: closed by its opener as by every other close (closeTargetMenu gives the keys back to the game) */
            if (this._lmTargetMenuOpen) { this.closeTargetMenu(); return; }
            this._lmTargetMenuOpen = true;
            /* the panel takes the menu's theme (--lm-w-bg ...: theme/ui-kit.js), as the minimap's open row */
            if (this._lmTargetMenuOpen && typeof window.lmUiKit === 'function') window.lmUiKit();
            if (this._lmTargetMenuOpen && !this._lmTgResizeBound && typeof window.addEventListener === 'function') {
                /* one listener for the page's life; it measures only while the panel is open */
                this._lmTgResizeBound = true;
                var self = this;
                window.addEventListener('resize', function () { if (self._lmTargetMenuOpen) setTimeout(function () { self._lmTargetActionsPlace(); }, 120); });
            }
            this._lmTargetHudSync();
        },
        /* #257: the actions closed by an outside click or tap, Escape or a mode change (the minimap toolbar's one
         * dismissal, panel-toggles.js, which the HUD sync binds while they are open). Only the actions: the selected
         * teammate, targeting and the private minimap stay. A focused action or the entry gives the keys back to
         * the game (Space must not press it again instead of splitting), as a closed toolbar row does. */
        closeTargetMenu() {
            if (!this._lmTargetMenuOpen) return;
            this._lmTargetMenuOpen = false;
            this._lmTgBlur();
            this._lmTargetHudSync();
        },
        /* the keys back to the game: a focused action or the entry loses the focus (every close of the actions) */
        _lmTgBlur() {
            if (typeof document !== 'undefined' && document.activeElement && typeof document.getElementById === 'function') {
                var ae = document.activeElement as HTMLElement;
                var panel = document.getElementById('lm-target-actions'), btn = document.getElementById('lm-target-btn');
                if ((panel && panel.contains(ae)) || ae === btn) { try { ae.blur(); } catch (e) { } }
            }
        },
        /* #257: where the selected teammate's edge arrow points (modules/hudhelpers.js draws it on its edge canvas
         * each frame; nothing here allocates). Only with Show targeting, a selected teammate, targeting on and
         * available (status 1), its position still fresh (_lmTgFresh: the 3 s bound, checked each frame, so the
         * arrow goes the moment the position expires, not at the next team tick) and the player playing
         * (lmSessionType 'live': never spectating, the menu, Practice or a replay). out: the point in the drawn
         * world frame, as the teammate arrows place a teammate (less the map offset; none for Expanding Land's raw
         * coordinates). false: no arrow. */
        _lmTargetArrowPt(out) {
            if (!this.targetID || !this.targeting || this.targetStatus !== 1) return false;
            if (!this._lmTargetPos || !defaultmapsettings.showTargeting || !this._lmTgFresh(this._lmTargetPosAt)) return false;
            if (typeof lmSessionType !== 'function' || lmSessionType() !== 'live') return false;
            return this._lmTargetLocal(out);
        },
        /* #257 TT-R04: the selected teammate's kept position in the drawn world frame (LM.playerX/Y's: the cells, the
         * target point, lmPlayerPoint), the one conversion of the arrow, the distance, the sector and the target point:
         * less the map offset, except Expanding Land's raw coordinates (a negative one, or a teammate the minimap marked
         * _elRawCoords), the teammate arrows' and the minimap's rule. setTargetPosition took the offset off always, so
         * a raw teammate's follow point and distance were a whole offset away from his arrow. false: no position, or
         * (TT-R09) his entry's place is no longer a verified one. Nothing allocated. */
        _lmTargetLocal(out) {
            var pos = this._lmTargetPos, LM = window.legendmod;
            if (!pos || !LM) return false;
            var ti = this.targetID ? this.checkPlayerID(this.targetID) : null, tm = ti !== null ? (this.teamPlayers || [])[ti] : null;
            if (tm && (!this._lmTgSeen(tm) || !this._lmTargetMapMatches(tm))) return false;
            var raw = !!LM.isLegendWorld && (pos.x < 0 || pos.y < 0 || !!(tm && tm._elRawCoords));
            out.x = pos.x - (raw ? 0 : (+LM.mapOffsetX || 0));
            out.y = pos.y - (raw ? 0 : (+LM.mapOffsetY || 0));
            return Number.isFinite(out.x) && Number.isFinite(out.y);
        },
        /* the target point (the spectator camera's, aim while following) and the distance, from the kept position
         * converted once (_lmTargetLocal); no position: nothing is written */
        _lmTargetPoint() {
            var loc = this._lmTgLoc || (this._lmTgLoc = { x: 0, y: 0 });
            if (this._lmTargetLocal(loc) && typeof ogario._lmSetTargetLocal === 'function') ogario._lmSetTargetLocal(loc.x, loc.y);
        },
        /* #257 TT-R04: the distance shown by the box and the arrow: from the player you control now (lmPlayerPoint, not
         * the camera; NaN while none plays) to the same fresh position in the same frame. Measured again when the
         * position changed and else at most every 250 ms, so it follows your own movement and a Multibox switch
         * without a new teammate packet; only measured (ogario._lmTargetMeasure): the target point is not written. */
        _lmTargetDistNow() {
            var pos = this._lmTargetPos;
            if (!pos || !this._lmTgFresh(this._lmTargetPosAt)) return NaN;
            var now = Date.now(), at = this._lmTgDmAt || 0;
            if (pos !== this._lmTgDmPos || now - at >= 250 || now < at) {
                this._lmTgDmPos = pos; this._lmTgDmAt = now;
                var loc = this._lmTgLoc || (this._lmTgLoc = { x: 0, y: 0 });
                if (typeof ogario._lmTargetMeasure !== 'function' || !this._lmTargetLocal(loc)) { this._lmTgDmPos = null; return NaN; }
                ogario._lmTargetMeasure(loc.x, loc.y);
            }
            var d = Number(ogario.targetDistance);
            return Number.isFinite(d) ? d : NaN;
        },
        /* #228 follow-up: the open actions never share the minimap toolbar's band (its rows and the picture-in-picture
         * button, as panel-toggles.js placed them): when they would, they go below it, else above it, else below with a
         * scroll; past the team list too when there is room. Nothing is hidden. Runs on open, each sync while open (the team list's tick, once a second) and a
         * resize: a few measurements, never per frame. */
        _lmTargetActionsPlace() {
            var self = this;
            var run = function () {
                if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
                var el = document.getElementById('lm-target-actions');
                if (!el) return;
                el.style.marginTop = '';
                el.style.maxHeight = '';
                el.style.overflowY = '';
                if (!self._lmTargetMenuOpen || !el.getClientRects().length) return;
                var r = el.getBoundingClientRect();
                var top = Infinity, bottom = -Infinity;
                document.querySelectorAll('#minimap-hud > .lm-shortcut-row, #lm-pip-btn').forEach(function (b) {
                    if (!b.getClientRects().length) return;
                    var q = b.getBoundingClientRect();
                    if (q.height <= 0 || q.width <= 0) return;
                    /* #257 TT-R24: only a row beside which the panel stands (their widths meet) is in its way */
                    if (q.left >= r.right || q.right <= r.left) return;
                    top = Math.min(top, q.top);
                    bottom = Math.max(bottom, q.bottom);
                });
                var GAP = 10;
                var h = r.height;
                var vh = window.innerHeight || document.documentElement.clientHeight || 0;
                var hasBand = bottom > top;
                /** @param {number} y a top on the page */
                var clearsBand = function (y: number) { return !hasBand || y + h + GAP <= top || y >= bottom + GAP; };
                /** @param {number} y */
                var fits = function (y: number) { return y >= 4 && y + h <= vh - 4; };
                var to = r.top, scroll = false, room = 0;
                if (!clearsBand(to)) {
                    if (fits(bottom + GAP)) to = bottom + GAP;
                    else if (fits(top - GAP - h)) to = top - GAP - h;
                    else {
                        /* #257 TT-R24: no room for all of it on either side: the side with more room, scrolled there, always on
                         * the screen (before, below the band even when that was past the screen's bottom); with less than 40 px
                         * on both sides it stays where it is, over the band, cut to the screen */
                        var below = vh - 4 - (bottom + GAP), above = top - GAP - 4;
                        if (below >= above && below >= 40) { to = bottom + GAP; room = below; }
                        else if (above >= 40) { to = 4; room = above; }
                        else { to = Math.max(4, Math.min(r.top, vh - 44)); room = vh - 4 - to; }
                        scroll = true;
                    }
                }
                /* the team list (#top5-hud, a phone held upright puts it under the panel): below it, only where there is
                 * room for that and it keeps clear of the toolbar's band; else the open panel stays over it */
                var tl = scroll ? null : document.getElementById('top5-hud');
                if (tl && tl.getClientRects().length) {
                    var q = tl.getBoundingClientRect();
                    if (q.width > 0 && q.height > 0 && r.left < q.right && r.right > q.left && to < q.bottom && to + h > q.top &&
                        fits(q.bottom + GAP) && clearsBand(q.bottom + GAP)) to = q.bottom + GAP;
                }
                if (to === r.top && !scroll) return;
                /* the HUD may be drawn scaled (HUD scale, the HUD editor): page px back to the panel's own px */
                var s = el.offsetHeight > 0 ? h / el.offsetHeight : 1;
                if (!(s > 0)) s = 1;
                var base = parseFloat(getComputedStyle(el).marginTop) || 0;
                if (scroll) {
                    el.style.maxHeight = Math.max(40, room) / s + 'px';
                    el.style.overflowY = 'auto';
                }
                el.style.marginTop = (base + (to - r.top) / s) + 'px';
            };
            if (typeof this._lmHudWithoutTilt === 'function') this._lmHudWithoutTilt(run);
            else run();
        },
        /* The target box (the skin, nick, status and summary of #target-hud) clear of the team list and the
         * leaderboard at the top: a narrow screen (412 px held upright with the desktop HUD) put the skin over the
         * team list's header and the summary over its first row. Where the box meets one of them it goes below it
         * (each in turn), only when it then still ends on the screen; nothing is hidden and a wide screen, where they
         * do not meet, keeps its place. A box the HUD editor's layout moves stays where the layout puts it. Runs with
         * each sync (the team list's tick, once a second while a target is set or the actions are open): a few
         * measurements, never per frame. The margin is not scaled: the box's own transform moves with it. */
        _lmTargetBoxPlace() {
            var run = function () {
                if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
                var el = document.getElementById('target-hud');
                if (!el) return;
                var was = el.style.marginTop;
                /* hidden (jQuery's hide) with nothing to undo: no measurement */
                if (el.style.display === 'none' && !was) return;
                if (was) el.style.marginTop = '';
                var he = window.LMHudEditor;
                var placed = !!el.getClientRects().length && !(he && typeof he.owns === 'function' && he.owns('target'));
                var l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
                var parts = placed ? ['target-player', 'target-summary'] : [];
                for (var i = 0; i < parts.length; i++) {
                    var p = document.getElementById(parts[i]!);
                    if (!p || !p.getClientRects().length) continue;
                    var q = p.getBoundingClientRect();
                    if (!(q.width > 0 && q.height > 0)) continue;
                    l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom);
                }
                var to = t;
                if (b > t) {
                    var GAP = 6, h = b - t;
                    var vh = window.innerHeight || document.documentElement.clientHeight || 0;
                    /* each one's content (its box without the padding, as drawn: a box edge a few px into the target box's
                     * side is empty padding, at 740 x 360 too) and the bottom of its box */
                    var obs: { l: number; t: number; r: number; b: number; under: number }[] = [];
                    ['top5-hud', 'leaderboard-hud'].forEach(function (id) {
                        var o = document.getElementById(id);
                        if (!o || !o.getClientRects().length) return;
                        var oq = o.getBoundingClientRect();
                        if (!(oq.width > 0 && oq.height > 0)) return;
                        var cs = getComputedStyle(o), f = o.offsetWidth > 0 ? oq.width / o.offsetWidth : 1;
                        var pad = function (v: string) { var n = parseFloat(v); return n > 0 ? n * f : 0; };
                        obs.push({ l: oq.left + pad(cs.paddingLeft), t: oq.top + pad(cs.paddingTop), r: oq.right - pad(cs.paddingRight), b: oq.bottom - pad(cs.paddingBottom), under: oq.bottom });
                    });
                    /* below one may meet the other (a narrow screen: the leaderboard beside the team list) */
                    for (var pass = 0; pass <= obs.length; pass++) {
                        var moved = false;
                        for (var k = 0; k < obs.length; k++) {
                            var oc = obs[k]!;
                            if (l < oc.r && r > oc.l && to < oc.b && to + h > oc.t) { to = oc.under + GAP; moved = true; }
                        }
                        if (!moved) break;
                    }
                    if (to + h > vh - 4) to = t;
                }
                if (to !== t) el.style.marginTop = Math.round(to - t) + 'px';
                if (el.style.marginTop !== was) {
                    /* the minimap toolbar keeps off the target box (panel-toggles.js OBSTACLES) */
                    var ui = window.LM && window.LM.ui;
                    if (ui && typeof ui.fitToolbarSoon === 'function') ui.fitToolbarSoon();
                }
            };
            if (typeof this._lmHudWithoutTilt === 'function') this._lmHudWithoutTilt(run);
            else run();
        },
        /* #257 TT-R28: the phone's top centre column (LMmobile.js: the clock, this box, the Expanding Land event banner)
         * kept a fixed 72 px for the box, but the box with the teammate's summary line (and the open actions) is taller:
         * at 740 x 360 the banner lay over his distance line. The banner's top (--lm-ph-tgb) follows the box as drawn,
         * measured with the box's other placement (each sync: a selection, the team list's tick, the actions), never per
         * frame. With no box shown, without the phone layout (its --lm-ph-t0) or with a HUD layout placing the box, the
         * column's own values stay. #257 TT-R34: a box too tall for the banner below it (a short screen, the open actions
         * at a large HUD scale) has it above the box, in the clock's row (it ran off the screen's bottom); with no room
         * there either the column's own value. TT-R35: the value is kept as written only once the write went through. */
        _lmTargetBannerRoom() {
            var self = this;
            var run = function () {
                if (typeof document === 'undefined' || !document.body || typeof getComputedStyle !== 'function') return;
                var body = document.body, el = document.getElementById('target-hud'), top = '';
                if (el && el.getClientRects().length && getComputedStyle(body).getPropertyValue('--lm-ph-t0')) {
                    var he = window.LMHudEditor;
                    var r = el.getBoundingClientRect();
                    if (!(he && typeof he.owns === 'function' && he.owns('target')) && r.height > 0) {
                        /* the banner's height as drawn (its one 13 px line and padding before it first shows) */
                        var bn = document.getElementById('lm-event-banner'), bq = bn && bn.getClientRects().length ? bn.getBoundingClientRect() : null;
                        var bh = bq && bq.height > 0 ? bq.height : 21, vh = window.innerHeight || document.documentElement.clientHeight || 0;
                        var below = Math.ceil(r.bottom + 4), above = Math.floor(r.top - 2 - bh);
                        if (!vh || below + bh <= vh - 4) top = below + 'px';
                        else if (above >= 0) top = above + 'px';
                    }
                }
                if (top !== (self._lmTgBannerTop || '')) {
                    if (top) body.style.setProperty('--lm-ph-tgb', top); else body.style.removeProperty('--lm-ph-tgb');
                    self._lmTgBannerTop = top;
                }
            };
            if (typeof this._lmHudWithoutTilt === 'function') this._lmHudWithoutTilt(run);
            else run();
        },
        /* Targeting on / off for the selected teammate. Without one the actions open and say why. */
        setTargeting() {
            if (!this.targetID) {
                this._lmTargetMenuOpen = true;
                this._lmTargetHudSync();
                return;
            }
            this.targeting = !this.targeting;
            ogario.targeting = this.targeting;
            if (this.targeting) {
                /* on again: the teammate's state as the relays kept it while off (_lmTargetFeed runs then too), its
                 * position and mass with the time they were observed (not now); a dead teammate or one whose life
                 * has no observed position has none */
                var idx = this.checkPlayerID(this.targetID);
                var tp = idx !== null ? this.teamPlayers[idx] : null;
                if (!tp || !tp.alive || !this._lmTgSeen(tp)) {
                    this._lmTargetPos = null;
                    this._lmTargetMass = null;
                }
                this._lmTargetReapply();
                if (!this._lmTargetPos || this.targetStatus !== 1) {
                    /* unavailable: no stale point for the camera (a pause keeps its hold point) */
                    if (this.targetStatus !== 2) this.setTargetStatus(2);
                    else if (!ogario.pause) ogario.resetTargetPosition();
                }
            }
            this._lmTargetHudSync();
        },
        setTargetingInfo() {
            this._lmTargetHudSync();
        },
        cancelTargeting() {
            this.setTargetStatus(0);
        },
        /* #257 TT-R02: the selected teammate's minimap dot (drawn just before by its drawPosition, which moved lastX/Y)
         * gets a thin ring in the HUD colour, the colour of the Team Target arrow and the team list's mark: the selection
         * only, with targeting on or off, while Show targeting is on and his place is a verified one (TT-R09). The other
         * teammates, the Facebook friend's dot, our own players and "Show selected teammate only" are unchanged. */
        _lmTargetMiniRing(ctx, tm, margin, mult) {
            if (!defaultmapsettings.showTargeting || !tm || !tm.alive || !this._lmTgSeen(tm) || !this._lmTargetMapMatches(tm)) return;
            var x = (tm.lastX + margin) * mult, y = (tm.lastY + margin) * mult;
            if (!Number.isFinite(x) || !Number.isFinite(y)) return;
            var th = typeof lmThemeEffective === 'function' ? lmThemeEffective() : null, c: unknown = th ? th.hudMainColor : '';
            /* #257 TT-R16: the minimap's later layers keep their own line width and colour */
            var lw = ctx.lineWidth, ss = ctx.strokeStyle;
            ctx.beginPath();
            ctx.arc(x, y, (Number(defaultSettings.miniMapTeammatesSize) || 5) + 2.5, 0, Math.PI * 2);
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = typeof c === 'string' && LM_THEME_COLOR.test(c) ? c : '#ffffff';
            ctx.stroke();
            ctx.lineWidth = lw;
            ctx.strokeStyle = ss;
        },
        /* #257 TT-R07: the selected teammate left (the team list no longer has him, a leave 12, AgarTool or Agarbot.ovh
         * removed him): the selection clears as before (owner 2026-12-14), and the actions' status line says he left
         * until another selection or a cancel */
        _lmTargetLeft(id) {
            /* with an id, only that teammate leaving clears the selection */
            if (id !== undefined && (!this.targetID || String(id) !== String(this.targetID))) return false;
            this.setTargetStatus(0);
            this._lmTgLeft = true;
            this._lmTargetHudSync();
            return true;
        },
        /* Show selected teammate only (the minimap's other teammates hidden; its other layers stay) */
        setPrivateMiniMap() {
            if (!this.targetID) {
                this.privateMiniMap = false;
                this._lmTargetMenuOpen = true;
                this._lmTargetHudSync();
                return;
            }
            this.privateMiniMap = !this.privateMiniMap;
            this._lmTargetHudSync();
        },
        setTarget(id) {
            const userId = this.checkPlayerID(id);
            const teamPlayer = userId !== null ? this.teamPlayers[userId] : null;
            if (!teamPlayer) {
                this.setTargetStatus(0);
                return;
            }
            if (!this._lmTargetMapMatches(teamPlayer)) {
                if (teamPlayer.id === this.targetID) this._lmTargetHudSync();
                return;
            }
            this._lmTgLeft = false;
            if (teamPlayer.id !== this.targetID) {
                /* another teammate: nothing of the previous one stays */
                this.targetID = /** @type {number} */ ((teamPlayer.id) as number); /* the relay's teammate ids are numbers (app-ppv7.js), AgarTool's text */
                this.targetStatus = 0;
                this._targetRequestedSkin = '';
                this._lmTargetPos = null;
                this._lmTargetMass = null;
                this._lmTgHadPos = false;
                this._lmTgDeadSeen = false;
                /* #257 TT-R11: nor the previous teammate's unavailable timer */
                this._lmTargetDeadAt = 0;
                this._lmTargetDeadId = 0;
                this.targetLbgpi = (teamPlayer.lbgpi !== undefined && teamPlayer.lbgpi !== null) ? teamPlayer.lbgpi : undefined;
            }
            /* selecting a teammate is the choice to target it */
            this.targeting = true;
            ogario.targeting = true;
            this._lmTargetFeed(teamPlayer, true);
            this._lmTargetHudSync();
        },
        /* The selected teammate's entry after a relay changed it (and on a selection). A dead teammate, or one
         * without a valid position, is unavailable (2); alive with a valid position, available (1). With
         * targeting off the availability and this life's position and mass still follow (a death clears them),
         * but nothing turns targeting on and the target point is not moved (updateTarget, setTargetStatus). */
        _lmTargetFeed(tp, select) {
            if (!tp || !this.targetID || tp.id !== this.targetID) return;
            if (!this._lmTargetMapMatches(tp)) { this._lmTargetHudSync(); return; }
            /* #257 TT-R07: a relay reported this life's end (a confirmed death, [Dead]); the team tick's 3 s silence is not
             * one ([No position]). A new life starts without a position of its own ([Waiting for position]).
             * TT-R29: a selection is no report: an entry not alive when selected (never seen alive, silent, or dead before
             * this selection) is not called dead; the next report of his says it */
            if (!select) this._lmTgDeadSeen = !tp.alive;
            else if (tp.alive) this._lmTgDeadSeen = false;
            if (!tp.alive) this._lmTgHadPos = false;
            if (tp.alive) {
                /* a life with no observed position yet (a PPv7 alive-only record, before or after a death that
                 * left the old coordinates) has none: nothing of an earlier life is used */
                var seen = this._lmTgSeen(tp);
                /* #255: an Agarbot.ovh mass that is not believable (the team list's ?) is no mass: none is shown, not its 1 */
                var massKnown = seen && !tp._lmMassUnknown;
                if (!seen) this._lmTargetPos = null;
                if (!massKnown) this._lmTargetMass = null;
                this.updateTarget(tp.nick, this._lmTargetSkinUrl(tp), seen ? tp.x : null, seen ? tp.y : null, massKnown ? tp.mass : null, tp.color, tp.lbgpi,
                    typeof tp._lmPosAt === 'number' ? tp._lmPosAt : undefined);
                if (this._lmTargetPos) {
                    if (this.targetStatus !== 1) this.setTargetStatus(1);
                    return;
                }
            } else {
                this._lmTargetIdentity(tp.nick, this._lmTargetSkinUrl(tp), tp.color);
            }
            if (this.targetStatus !== 2) this.setTargetStatus(2);
            /* still unavailable, perhaps for another reason ([dead] or [no position]): the status line and whether the
             * skin shows (only while on the team list) again, each written only when it changed */
            else this._lmTargetHudSync();
        },
        /* #257 TT-R14: the selected teammate's nick, skin or colour changed by a record without his life or place (a PPv7
         * metadata record, the relay's 20): the box and the arrow's label follow at once; his position, mass, their
         * times, the status and targeting are not touched */
        _lmTargetMeta(tp) {
            if (!tp || !this.targetID || tp.id !== this.targetID) return;
            this._lmTargetIdentity(tp.nick, this._lmTargetSkinUrl(tp), tp.color);
        },
        setTargetStatus(type) {
            /* #257 TT-R11 (review 7720687838): the 60 s unavailable clear (updateTeamPlayers) times the selected teammate's
             * current unavailable spell only: it starts when he becomes unavailable and ends on a cancel, another
             * selection or his return (before, a later selection inherited a previous teammate's nearly spent timer) */
            if (type !== 2 || this.targetStatus !== 2) { this._lmTargetDeadAt = 0; this._lmTargetDeadId = 0; }
            if (type === 2 && !this._lmTargetDeadAt) { this._lmTargetDeadAt = Date.now(); this._lmTargetDeadId = this.targetID; }
            switch (type) {
                case 0:
                    /* #228 TT-R08: a cancelled target leaves no point for the camera (ws-aim-auth.js follows targetX/Y
                     * while spectating with targeting on); a pause keeps its hold point */
                    if ((this.targetID || this.targeting) && !ogario.pause) ogario.resetTargetPosition();
                    this.targetStatus = 0;
                    this.targetID = 0;
                    this.targetNick = '';
                    this.targetSkinURL = '';
                    this._targetRequestedSkin = '';
                    this.targetLbgpi = undefined;
                    this._lmTargetPos = null;
                    this._lmTargetMass = null;
                    this._lmTgHadPos = false;
                    this._lmTgDeadSeen = false;
                    this._lmTgLeft = false;
                    this.targeting = false;
                    ogario.targeting = false;
                    this.privateMiniMap = false;
                    ogario.targetDistance = 0;
                    window.targetDistance = 0;
                    /* Pause's hold point (ogario.targetX/Y) stays: a cancel or a server change does not end a pause */
                    break;
                case 1:
                    this.targetStatus = 1;
                    break;
                case 2:
                    this.targetStatus = 2;
                    /* nothing of a dead life is kept: after the respawn a valid position and mass are needed again */
                    this._lmTargetPos = null;
                    this._lmTargetMass = null;
                    /* the camera's point while spectating; a pause keeps its own hold point. With targeting off the
                     * point is not the target's (setTargeting resets it when turned on while unavailable) */
                    if (!ogario.pause && this.targeting) ogario.resetTargetPosition();
            }
            this._lmTargetHudSync();
        },
        /* the next living teammate after the selected one, in the team list's order, wrapping around, never the
         * selected one itself; none: nothing changes (an explicit OFF stays off: the disabled Next teammate is
         * inert however it is pressed, the mouse, a tap or the keyboard all arrive here) and the actions say so */
        changeTarget() {
            var list = this.teamPlayers || [];
            var cur = this.targetID ? this.checkPlayerID(this.targetID) : null;
            var n = list.length;
            for (var k = 1; k <= n; k++) {
                var tp = list[cur === null ? k - 1 : (cur + k) % n];
                if (tp && (!this.targetID || tp.id !== this.targetID) && this._lmTargetable(tp)) {
                    this.setTarget(/** @type {number} */ ((tp.id) as number));
                    return;
                }
            }
            this._lmTargetMenuOpen = true;
            this._lmTargetHudSync();
        },
        /* the mass of the player you control now (the active Multibox player, else P1), 0 while none plays */
        _lmTargetMyMass() {
            var n = window.multiboxPlayerEnabled || 0;
            var sp = n && typeof getActiveSpect === 'function' ? getActiveSpect(n) : null;
            var slotAlive = !!(sp && sp.player && sp.playerCellIDs && sp.playerCellIDs.length);
            var mainAlive = !!(ogario.play && ogario.playerCells && ogario.playerCells.length);
            if (!slotAlive && !mainAlive) return 0;
            if (typeof lmPlayerPoint !== 'function') return mainAlive ? Math.max(0, Number(ogario.playerMass) || 0) : 0;
            var me = lmPlayerPoint(false, false, this._lmTgMePt || (this._lmTgMePt = { x: 0, y: 0, mass: 0 }));
            /* #257 TT-R19: the player the distance is measured from (_lmTargetMeasure: a player of yours, slot > 0), never
             * the camera's fallback (slot 0, P1's last mass): no combined mass then */
            if (!me || !((me.slot || 0) > 0)) return 0;
            var m = Number(me.mass);
            return Number.isFinite(m) && m > 0 ? m : 0;
        },
        /* the HUD's status and summary lines: written only when their text changed */
        _lmTargetSummary() {
            var pos = this._lmTargetPos;
            var html = '';
            if (pos) {
                /* no Distance line without a distance or a sector (#257 TT-R04: none is made up) */
                var dv = this._lmTargetDistValue();
                if (dv) html = this.escapeHTML(textLanguage['targetDistance']) + ': <span class="hud-main-color">' + this.escapeHTML(dv) + '</span>';
                var mine = this._lmTargetMyMass(), theirs = this._lmTargetMass;
                /* the combined mass only with both known: none is made up from a missing mass */
                if (mine > 0 && typeof theirs === 'number') {
                    html += (html ? ' | ' : '') + this.escapeHTML(textLanguage['targetMass']) + ': <span class="hud-main-color">' +
                        this.escapeHTML(this.shortMassFormat(theirs + mine)) + '</span>';
                }
            }
            this._lmTgSet('#target-summary', 'html', html);
            var st = this._lmTargetStatusText();
            this._lmTgSet('#target-status', 'shown', st ? '1' : '0');
            if (st) this._lmTgSet('#target-status', 'html', st);
        },
        /* the target box's distance and sector ("4791 [B2]": _lmTargetDistNow and the position's sector; "[B2]" while
         * you have no player), '' without a fresh position: the one formatter of the box's Distance line and the Team
         * Target arrow's label (#257). The sector from the same converted point as the arrow (#257 TT-R04: the own
         * position's sector call, app-minimap.js, so Expanding Land's raw coordinates get their sector too). */
        _lmTargetDistValue() {
            var loc = this._lmTgLoc || (this._lmTgLoc = { x: 0, y: 0 });
            if (!this._lmTargetPos || !this._lmTgFresh(this._lmTargetPosAt) || !this._lmTargetLocal(loc)) return '';
            var sector = this.calculateMapSector(loc.x, loc.y, true);
            var dist = this._lmTargetDistNow(), ds = Number.isFinite(dist) ? String(dist) : '';
            return sector ? (ds ? ds + ' [' + sector + ']' : '[' + sector + ']') : ds;
        },
        /* #257 the arrow's distance line as the box shows it ("Distance: 4791 [B2]"), '' without one. Asked each frame by
         * modules/hudhelpers.js, it is formatted again only when the distance, the position or the word changed (the
         * distance is measured at most every 250 ms, _lmTargetDistNow): otherwise the same string comes back and nothing
         * is allocated. */
        _lmTargetDistLabel() {
            var pos = this._lmTargetPos, word = textLanguage['targetDistance'];
            if (!pos) return '';
            var d = this._lmTargetDistNow();
            if (!Number.isFinite(d)) d = -1; /* NaN never equals itself: it would format each frame */
            /* #257 TT-R17: the sector also follows the map (its offsets, size, sectors, the frame): formatted again at most
             * every 250 ms as well, the distance's own bound, so a map change with the same point and distance shows */
            var now = Date.now(), dlAt = this._lmTgDlAt || 0;
            if (pos.x !== this._lmTgDlX || pos.y !== this._lmTgDlY || d !== this._lmTgDlD || word !== this._lmTgDlWord || this._lmTgDl === undefined ||
                now - dlAt >= 250 || now < dlAt) {
                this._lmTgDlX = pos.x; this._lmTgDlY = pos.y; this._lmTgDlD = d; this._lmTgDlWord = word; this._lmTgDlAt = now;
                var v = this._lmTargetDistValue();
                this._lmTgDl = v ? (typeof word === 'string' ? word : '') + ': ' + v : '';
            }
            return this._lmTgDl || '';
        },
        /* a teamtarget.* text ('' while the pack does not have it) */
        _lmTgText(key, arg) {
            var t = typeof lmT === 'function' ? (arg === undefined ? lmT(key) : lmT(key, [arg])) : '';
            return typeof t === 'string' && t !== key ? t : '';
        },
        /* the status line: with no target, only that the selected one left (owner 2026-12-15: no line for no selection
         * or no living teammate), else the selected teammate's state
         * (#257 TT-R07, each its own words): [Dead] only when a relay reported the death; [Waiting for position] while
         * this life has had no fresh, verified position; [No position] when it had one and it expired, its frame is no
         * longer verified or the teammate went silent; available, the reported player's mass while fresh (#257 TT-R06:
         * the player he controls now) and, when the team list holds the total of all his players (#255, more than one),
         * that total apart; [Tracking off] after it while targeting is off */
        _lmTargetStatusText() {
            var list = this.teamPlayers || [];
            if (!this.targetID) return this._lmTgLeft ? this.escapeHTML(this._lmTgText('teamtarget.left')) : '';
            var st = '';
            if (this.targetStatus === 2) {
                var ti = this.checkPlayerID(this.targetID), tm = ti !== null ? list[ti] : null;
                if (tm && !tm.alive && this._lmTgDeadSeen) st = '[' + this.escapeHTML(typeof Languageletter369 === 'string' ? Languageletter369 : '') + ']';
                else st = '[' + this.escapeHTML(this._lmTgText(tm && tm.alive && !this._lmTgHadPos ? 'teamtarget.waiting' : 'teamtarget.noPosition')) + ']';
            } else if (this.targetStatus === 1 && !this._lmTgUsable()) {
                /* #257 TT-R12 (review 7720687838): his kept position is no longer usable (expired, or his entry's place no
                 * longer a verified one) before the next feed or team tick: no cached mass or total as if available */
                st = '[' + this.escapeHTML(this._lmTgText(this._lmTgHadPos ? 'teamtarget.noPosition' : 'teamtarget.waiting')) + ']';
            } else if (this.targeting && this.targetStatus === 1) {
                var m = this._lmTargetMass;
                if (typeof m === 'number' && this._lmTgFresh(this._lmTargetMassAt)) st = '[' + this.escapeHTML(this.shortMassFormat(m)) + ']';
                var all = this._lmTargetOwnerMass();
                if (all) st += (st ? ' ' : '') + '[' + this.escapeHTML(this._lmTgText('teamtarget.allPlayers', all)) + ']';
            }
            if (!this.targeting) st += (st ? ' ' : '') + '[' + this.escapeHTML(this._lmTgText('teamtarget.trackingOff')) + ']';
            return st;
        },
        /* #257 TT-R06: the total of all the selected teammate's players, as his team list row holds it (#255
         * _lmTeamUnitsTick: from his blocks of one send, by his relay id), only when that row counts more than one player;
         * else ''. Never a mass at his position: the position and the mass in [..] stay the reported player's. #257 TT-R10
         * (review 7720687838): formatted as the team list shows it (app-hud.js _lmTop5Mass), so a total that is not of one
         * proven send (#255 row._lmAggExact false: held, the newest block alone, an inferred pair, an open send) carries
         * the same leading ~ and is never shown as an exact one */
        _lmTargetOwnerMass() {
            var rows = this.top5 || [];
            for (var i = 0; i < rows.length; i++) {
                var row = rows[i];
                if (!row || row.id !== this.targetID) continue;
                var n = row._lmSlots ? row._lmSlots.length : 0, mass = Number(row.mass);
                if (!(n > 1 && Number.isFinite(mass) && mass > 0)) return '';
                return typeof this._lmTop5Mass === 'function' ? this._lmTop5Mass(row) : (row._lmAggExact === false ? '~' : '') + this.shortMassFormat(mass);
            }
            return '';
        },
        /* The one place that decides what the Team Target HUD shows (Show targeting, the selection, its
         * availability, targeting on/off, the open actions), after every change of them and a HUD rebuild. */
        _lmTargetHudSync() {
            if (this.targetID) {
                var idx = this.checkPlayerID(this.targetID), selected = idx !== null ? this.teamPlayers[idx] : null;
                if (selected && !this._lmTargetMapMatches(selected)) {
                    // Cancel through the owner: clear selection, reticle,
                    // follow point, mass/distance and private minimap together.
                    if (this._lmTargetMenuOpen) { this._lmTargetMenuOpen = false; this._lmTgBlur(); }
                    this.setTargetStatus(0);
                    return;
                }
            }
            var show = !!defaultmapsettings.showTargeting;
            /* #257 TT-R23: Show targeting off closes the actions as every close does (the keys back to the game) */
            if (!show && this._lmTargetMenuOpen) { this._lmTargetMenuOpen = false; this._lmTgBlur(); }
            var has = !!this.targetID;
            var open = !!this._lmTargetMenuOpen;
            var list = this.teamPlayers || [];
            var other = false;
            for (var i = 0; i < list.length && !other; i++) {
                var tp = list[i];
                if (tp && tp.id !== this.targetID && this._lmTargetable(tp)) other = true;
            }
            var live = has && this.targeting && this.targetStatus === 1 && this._lmTgUsable();
            if (this._lmTgSet('#target-hud', 'shown', show && (has || open) ? '1' : '0')) {
                /* the minimap toolbar keeps off the target box (panel-toggles.js OBSTACLES): placed again when it comes or goes */
                var ui = window.LM && window.LM.ui;
                if (ui && typeof ui.fitToolbarSoon === 'function') ui.fitToolbarSoon();
            }
            var ti = has ? this.checkPlayerID(this.targetID) : null, tm = ti !== null ? list[ti] : null;
            /* owner 2026-12-14: the skin shows only while the teammate is on the team list (a living entry: the list
             * shows no dead one); dead or no longer fresh, the nick and [Dead] / [No position] stay (the selection
             * lasts to the respawn, #228), gone from the list the whole selection clears (updateTeamPlayers and the
             * sources that remove an entry: readPlayerRemove, the relay flush, AgarTool and Agarbot.ovh) */
            this._lmTgSet('#target-skin', 'shown', has && !!(tm && tm.alive) ? '1' : '0');
            this._lmTgSet('#target-nick', 'shown', has ? '1' : '0');
            this._lmTgSet('#target-summary', 'shown', live ? '1' : '0');
            this._lmTgSet('#lm-target-actions', 'shown', open ? '1' : '0');
            if (has) {
                /* a rebuilt HUD (new nodes: no memo of the nick, the skin node left the page) gets the selected
                 * teammate's nick, skin and colour again, whether targeting is on, off or the teammate dead; the
                 * skin from the cache or the request already made (_lmTargetIdentity asks for none twice) */
                var nickNode = $('#target-nick')[0] as (HTMLElement & { _lmTg?: Record<string, string> }) | undefined;
                var skinNode: Node | undefined = this._lmTargetSkinEl ? this._lmTargetSkinEl[0] : undefined;
                if ((nickNode && !(nickNode._lmTg && typeof nickNode._lmTg['html'] === 'string')) || !skinNode || skinNode.isConnected === false) {
                    if (tm) this._lmTargetIdentity(tm.nick, this._lmTargetSkinUrl(tm), tm.color);
                    else this._lmTargetIdentity(this.targetNick, this.targetSkinURL, this._lmTargetBg);
                }
            }
            var status = this._lmTargetStatusText();
            this._lmTgSet('#target-status', 'shown', status ? '1' : '0');
            if (status) this._lmTgSet('#target-status', 'html', status);
            if (live) this._lmTargetSummary();
            var on = has && !!this.targeting;
            this._lmTgSet('#lm-target-btn', 'class:active', on ? '1' : '0');
            this._lmTgSet('#lm-target-btn', 'attr:aria-expanded', open ? 'true' : 'false');
            this._lmTgSet('#set-targeting', 'class:active', on ? '1' : '0');
            this._lmTgSet('#set-targeting', 'attr:aria-pressed', on ? 'true' : 'false');
            this._lmTgSet('#set-private-minimap', 'class:active', has && !!this.privateMiniMap ? '1' : '0');
            this._lmTgSet('#set-private-minimap', 'attr:aria-pressed', has && this.privateMiniMap ? 'true' : 'false');
            /* what cannot be done now is shown so (a press still says why: the status line above) */
            this._lmTgSet('#set-targeting', 'attr:aria-disabled', has ? 'false' : 'true');
            this._lmTgSet('#set-private-minimap', 'attr:aria-disabled', has ? 'false' : 'true');
            this._lmTgSet('#cancel-targeting', 'attr:aria-disabled', has ? 'false' : 'true');
            this._lmTgSet('#change-target', 'attr:aria-disabled', other ? 'false' : 'true');
            /* #257 TT-R02: the team list marks the selected teammate's row (app-hud.js displayTop5): written again at once
             * when the selection (or Show targeting) changed, not only at the next team tick */
            var rowKey = show && has ? String(this.targetID) : '';
            if (rowKey !== (this._lmTgRowKey || '')) {
                this._lmTgRowKey = rowKey;
                if (this.top5pos && typeof this.displayTop5 === 'function') this.displayTop5();
            }
            this._lmTargetBoxPlace();
            if (open) this._lmTargetActionsPlace();
            this._lmTargetBannerRoom();
            /* #257: the minimap toolbar's dismissal (panel-toggles.js) closes the open actions too: bound while they
             * are open (once: its listeners are added only when not bound), let go after they close */
            var dui = window.LM && window.LM.ui;
            if (dui && typeof dui.dismissSync === 'function') dui.dismissSync();
        },
        /* after a pause ends: the live teammate's last valid position is the camera's point again (a pause
         * kept its hold point while the updates came). The team list's tick (updateTeamPlayers, once a second)
         * runs it too: the distance and the combined mass follow the player you control (a Multibox switch, its
         * death, a slot removed) without waiting for the teammate's next update; a pause keeps its hold point.
         * Turning targeting on runs it as well. #228 TT-R08: the kept position and mass expire here by the time
         * they were observed (3 s), with targeting on or off: a teammate kept fresh by records without a
         * position (PPv7 nick, skin or quadrant) has no position after that. */
        _lmTargetReapply() {
            if (!this.targetID) return;
            var idx = this.checkPlayerID(this.targetID), selected = idx !== null ? this.teamPlayers[idx] : null;
            if (selected && !this._lmTargetMapMatches(selected)) { this._lmTargetHudSync(); return; }
            if (typeof this._lmTargetMass === 'number' && !this._lmTgFresh(this._lmTargetMassAt)) this._lmTargetMass = null;
            /* #257 TT-R12: also a position whose entry's place is no longer a verified one (TT-R09) is dropped here,
             * without waiting for his next feed */
            if (this._lmTargetPos && !this._lmTgUsable()) { this._lmTargetPos = null; this._lmTargetMass = null; }
            var pos = this._lmTargetPos;
            if (!pos) {
                if (this.targetStatus === 1) this.setTargetStatus(2);
                return;
            }
            if (!this.targeting || this.targetStatus !== 1) return;
            this._lmTargetPoint();
            this._lmTargetSummary();
        },
        /* the selected teammate's nick, skin and colour on the HUD */
        _lmTargetIdentity(nick, skinUrl, color) {
            var safeNick = nick == null ? '' : String(nick);
            this.targetNick = safeNick;
            /* the memo is the node's own: a rebuilt #target-nick is written again, an unchanged one not */
            this._lmTgSet('#target-nick', 'html', this.escapeHTML(safeNick));

            var safeColor = color || '#000000';

            /* #target-skin and its img are looked up once (again when the HUD was rebuilt: the node
             * left the page); the background is written only when the colour changed */
            var skinEl = this._lmTargetSkinEl, imgEl = this._lmTargetImgEl;
            var skinNode: Node | undefined = skinEl ? skinEl[0] : undefined;
            if (!skinEl || !imgEl || (skinNode && skinNode.isConnected === false)) {
                skinEl = this._lmTargetSkinEl = $('#target-skin'); imgEl = this._lmTargetImgEl = $('#target-skin img'); this._lmTargetBg = '';
            }
            if (this._lmTargetBg !== safeColor) { this._lmTargetBg = safeColor; skinEl.css('background-color', safeColor); }

            /*
             * Resolve whichever skin-cache representation is currently ready.
             */
            var cachedSkin = null;
            /* the key loadSkin keeps it under (ogario/skinresolver.js: another spelling or a
             * copy of the same file is cached under its canonical URL) */
            var skinKeyUrl = skinUrl && this._lmSkinCacheKey ? this._lmSkinCacheKey(skinUrl) : skinUrl;
            if (skinUrl && this.customSkinsCache && !this._lmSkinShown(/** @type {string} */ ((skinKeyUrl) as string))) {
                try {
                    var _resKey = window.LMSkinResolver && typeof window.LMSkinResolver.key === 'function' ? window.LMSkinResolver.key(skinUrl) : '';
                    if (_resKey) skinKeyUrl = _resKey;
                } catch (eR) { }
            }

            if (skinUrl) {
                /* a ready picture of it (no thumbnail is made for the panel: it shows the URL) */
                cachedSkin = this._lmSkinShown(/** @type {string} */ ((skinKeyUrl) as string));
            }
            var blankSkinUrl = 'https://www.legendmod.ml/LMexpress/assets/icons/static/img/blank.png';
            var reqKey = /** @type {string} */ ((skinKeyUrl || skinUrl || '') as string);
            /* the picture the team list shows (_lmTeamboardSkinSrc, app-hud.js: ready, or a skin that failed for CORS
             * only, which a plain <img> still shows); its download is loadSkin's, as below */
            var listSrc = skinUrl && typeof this._lmTeamboardSkinSrc === 'function' ? this._lmTeamboardSkinSrc(skinUrl) : '';

            if (listSrc) {
                if (imgEl.attr('src') !== listSrc) imgEl.attr('src', listSrc);
                if (typeof this._lmTouchSkin === 'function') this._lmTouchSkin(/** @type {string} */ ((skinKeyUrl || skinUrl) as string));
                this.targetSkinURL = /** @type {string} */ ((skinUrl) as string);
                this._targetRequestedSkin = '';
            } else if (skinUrl && cachedSkin && !cachedSkin._failed && cachedSkin.complete !== false &&
                (cachedSkin.naturalWidth || cachedSkin.width || 0) > 0) {
                /* #276 SKIN-R10: ready, as the team list asks (_lmTeamboardSkinSrc): a picture still loading is
                 * no source (the pending branch below waits for loadSkin) */
                var readySrc = /** @type {string} */ ((skinKeyUrl) as string);
                if (imgEl.attr('src') !== readySrc) {
                    imgEl.attr('src', readySrc);
                }
                if (typeof this._lmTouchSkin === 'function') this._lmTouchSkin(readySrc);
                this.targetSkinURL = skinUrl;
                this._targetRequestedSkin = '';
            } else if (skinUrl) {
                /* Track requested URL separately from targetSkinURL so position updates don't spam
                 * loadSkin or blank src mutations while loading/on cooldown; allow retry after backoff. */
                var pendingSet = this._pendingSkinLoads;
                var failedMap = this._failedSkinURLs;
                var isPending = !!(pendingSet && (pendingSet.has(reqKey) || pendingSet.has(skinUrl)));
                var failTime = failedMap ? (failedMap[reqKey] || failedMap[skinUrl]) : 0;
                var failRetries = (this._failedSkinRetries && (this._failedSkinRetries[reqKey] || this._failedSkinRetries[skinUrl])) || 0;
                /* a failure before a wall clock set back (a negative time since it) is ready too (as loadSkin) */
                var failAge = Date.now() - (failTime || 0);
                var retryReady = !!(failTime && !(failAge >= 0 && failAge < Math.min(30000 * Math.pow(2, failRetries), 600000)));
                if (!isPending && (this._targetRequestedSkin !== reqKey || retryReady) && (!failTime || retryReady)) {
                    this._targetRequestedSkin = reqKey;
                    if (typeof this.loadSkin === 'function') {
                        this.loadSkin(this.customSkinsCache, skinUrl);
                    }
                }
                if (imgEl.attr('src') !== blankSkinUrl) {
                    imgEl.attr('src', blankSkinUrl);
                }
                this.targetSkinURL = '';
            } else {
                if (imgEl.attr('src') !== blankSkinUrl) {
                    imgEl.attr('src', blankSkinUrl);
                }
                this.targetSkinURL = '';
                this._targetRequestedSkin = '';
            }
        },

        /*
         * The selected teammate's data on the HUD and its position as the target point. Changes no state of
         * the selection (_lmTargetFeed does): a position or mass that is not a finite number is not used (this
         * life's last valid one stays while fresh; else none: no distance, no sector, no mass are shown).
         * observedAt: when the relay observed x, y and mass (the teammate's _lmPosAt; the mass comes with the
         * position on every relay); none: now. A position observed over 3 s ago is not used. With targeting off
         * the target point is not moved.
         */
        updateTarget(
            nick,
            skinUrl,
            x,
            y,
            mass,
            color,
            lbgpi,
            observedAt
        ) {
            this._lmTargetIdentity(nick, skinUrl, color);
            var at = typeof observedAt === 'number' && observedAt > 0 ? observedAt : Date.now();
            var fresh = this._lmTgFresh(at);
            /* both coordinates finite numbers, or the position is not used (one alone is no position) */
            var px = this._lmTgNum(x), py = this._lmTgNum(y), m = this._lmTgNum(mass);
            if (px !== null && py !== null && fresh) {
                this._lmTargetPos = { x: px, y: py };
                this._lmTargetPosAt = at;
                this._lmTgHadPos = true;
                /* the targeting point (spectator camera) and the distance from the player you control */
                if (this.targeting && ogario) this._lmTargetPoint();
            } else if (this._lmTargetPos && !this._lmTgFresh(this._lmTargetPosAt)) {
                /* this life's last valid position, no longer fresh: unavailable (_lmTargetFeed), no distance */
                this._lmTargetPos = null;
            }
            if (m !== null && m >= 0 && fresh) {
                this._lmTargetMass = m;
                this._lmTargetMassAt = at;
            } else if (typeof this._lmTargetMass === 'number' && !this._lmTgFresh(this._lmTargetMassAt)) {
                this._lmTargetMass = null;
            }
            /*
             * Preserve the optional source/quadrant information for callers
             * that supply lbgpi, without making it required.
             */
            if (lbgpi !== undefined && lbgpi !== null) {
                this.targetLbgpi = lbgpi;
            }
            if (this.targetStatus === 1 && this.targeting) this._lmTargetSummary();
        },
    });
    window._lmCore_app_targeting = true;
})();
