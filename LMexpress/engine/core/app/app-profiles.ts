// @ts-check
/* app-profiles.js — Player profile switching, glow/badges & multibox slot profile allocation.
 * Extracted from LMexpress/engine/core/app/app-menu.js.
 */
(function () {
    var LM = /** @type {LmConnection} */ ((window.legendmod) as LmConnection);
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var Settings = window.Settings;
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        setProfile(allocated?: boolean) {
            var t = (profiles.length + this.selectedProfile - 1) % profiles.length,
                e = (this.selectedProfile + 1) % profiles.length;

            this.setSkinPreview(profiles[t].skinURL, 'prev-profile');
            if (profiles[this.selectedProfile]) {
                this.setSkinPreview(profiles[this.selectedProfile].skinURL, 'skin-preview');
            }
            this.setSkinPreview(profiles[e].skinURL, 'next-profile');

            if (profiles[this.selectedProfile]) {
                $('#nick').val(profiles[this.selectedProfile].nick);
                $('#clantag').val(profiles[this.selectedProfile].clanTag);
                $('#skin').val(profiles[this.selectedProfile].skinURL);
                $('#color').val(profiles[this.selectedProfile].color);
                $('.skin').colorpicker('setValue', profiles[this.selectedProfile].color);
            }

            $('#skins a').removeClass('selected');
            $('#skins a[data-profile=\'' + this.selectedProfile + '\']').addClass('selected');
            if (typeof window.lmSpecAccessRefresh === 'function') window.lmSpecAccessRefresh();
            /* the multibox slots follow the selected profiles, and are kept for the next load */
            if (allocated) this._lmPublishMbAllocation(this._lmMbWas || null);
            else this.ensureMbSlots();
        },
        /* the saved profiles of the Multibox players (lmMbSlotsRead) into mbSlots, after the saved
         * pair is read. P1 / P2 are the pair: a pair an older version changed since wins, and a
         * later player that had one of its profiles gets another one (ensureMbSlots). adopt (an
         * import that brought them): P1 / P2 of the import become the pair. Nothing saved yet: the
         * pair alone (an older version's save), P3 on get theirs from ensureMbSlots. Opens nothing. */
        _lmMbSlotsLoad(adopt, stored) {
            var n = Array.isArray(profiles) ? profiles.length : 0;
            if (stored === undefined) {
                try { stored = this._lmReadProfileValue('lmMbProfileSlots', null); }
                catch (e) { this._lmProfileStorageFailed(); return false; }
            }
            var st = lmMbSlotsRead(stored, n), i;
            if (!st) {
                this.mbSlots = [];
                return false;
            }
            if (adopt && st[0] != null) {
                this.selectedProfile = st[0];
                this.selectedOldProfile = st[1] != null ? st[1] : st[0];
            } else if (st[0] !== this.selectedProfile || (st[1] != null ? st[1] : st[0]) !== this.selectedOldProfile) {
                st[0] = this.selectedProfile;
                st[1] = this.selectedOldProfile !== this.selectedProfile ? this.selectedOldProfile : null;
                for (i = 2; i < st.length; i++) if (st[i] === st[0] || st[i] === st[1]) st[i] = null;
            }
            this.mbSlots = st;
            return true;
        },
        /* ─── mbSlots: player slot → profile index (index slot - 1: P1 0, P2 1 ... P6 5) ─── */
        ensureMbSlots(stageOnly?: boolean) {
            /* P1 and P2 are the two selected profiles (the saved pair); P3 on keep the profile they
             * were given (saved, lmMbProfileSlots, an explicit choice) while it still exists. Owner
             * (MB-UI): a fresh setup has P1 and P2 only; P3..P6 stay unassigned until the user gives
             * them one (the right-click menu, Add Player's choice: application._lmMbAsk) or a player
             * is opened in them. Settings "Maximum Multibox players" (lmMbCapacity) is a limit for
             * Add Player and gives no slot a profile: a higher one assigns nothing, a lower one takes
             * nothing away. P2 without a usable profile and a slot open now (its player plays, or
             * addBox holds it for one) without one get the first profile no slot has. Only a slot
             * without a profile changes: no other player's moves. No profile left: the slot stays
             * without one (lmMbProfileIdx -1, the default look), it never shares another slot's
             * (MB-R10). */
            var max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
            var n = typeof profiles !== 'undefined' && profiles ? profiles.length : 0;
            var prev = Array.isArray(this.mbSlots) ? this.mbSlots : [], /** @type {(number | null)[]} */ out: (number | null)[] = [this.selectedProfile], i, p, last;
            /** @param {unknown} k */
            var ok = function (k: unknown) { return typeof k === 'number' && k >= 0 && k < n && k === Math.floor(k); };
            var reg = typeof lmMbPlayers !== 'undefined' && lmMbPlayers ? lmMbPlayers : null;
            /* open: a unit in the slot, or one being made for it (addBox holds the slot first) */
            /** @param {number} sl */
            var open = function (sl: number) { return !!reg && !!((reg.get && reg.get(sl)) || (reg.reserved && reg.reserved[sl])); };
            /* MB-01: the profile each open unit plays before this allocation (its look follows a
             * change); setProfileCount's, taken before it emptied the cut slots (_lmMbWas) */
            var was = stageOnly ? null : this._lmMbWas || (reg && typeof lmMbProfilesNow === 'function' ? lmMbProfilesNow([]) : null);
            for (i = max; i > 2 && !open(i); i--);
            var top = i;
            // slot 0 has selectedProfile; a new P1: P2 is the second selected profile again
            var p2 = prev.length && prev[0] === this.selectedProfile && ok(prev[1]) ? prev[1] : this.selectedOldProfile;
            out.push(ok(p2) && p2 !== this.selectedProfile ? p2 : null);
            // P3 on: what they had (open or not), deduplicated against earlier slots
            var len = Math.min(max, Math.max(top, prev.length));
            for (i = 2; i < len; i++) out.push(ok(prev[i]) && out.indexOf(prev[i]) === -1 ? prev[i] : null);
            // P2, or a slot open now, without a profile: the first one no slot has
            for (i = 1; i < top; i++) {
                if (out[i] != null || (i >= 2 && !open(i + 1))) continue;
                for (p = 0; p < n && out.indexOf(p) !== -1; p++);
                if (p < n) out[i] = p;
            }
            for (last = out.length; last > 1 && out[last - 1] == null; last--);
            this.mbSlots = /** @type {(ProfileId | null)[]} profile indexes (ok(), p < n) */ ((out.slice(0, last)) as (ProfileId | null)[]);
            /* Keep selectedOldProfile aligned with mbSlots[1] when ensureMbSlots fills it
             * so reload (_lmMbSlotsLoad) and setProfileboxShadow never diverge on fresh state. */
            if (this.mbSlots.length > 1 && this.mbSlots[1] != null && this.mbSlots[1] !== this.selectedOldProfile) {
                this.selectedOldProfile = this.mbSlots[1];
            }
            if (stageOnly) return;
            this._lmCommitProfileSelection();
            this._lmPublishMbAllocation(was);
        },
        _lmPublishMbAllocation(was: LmMbProfilesWas | null) {
            /* MB-01: a unit in play given another profile here (a free one for a slot that lost its
             * own: a load, an import, the profile count) shows it now, through its own refresh
             * (Spect._lmRefreshProfileSkin, as assignMbSlot): it kept the old skin until it died */
            if (was && typeof lmMbProfileLooksAgain === 'function') lmMbProfileLooksAgain(was);
            if (typeof document !== 'undefined' && typeof this.updateProfileSlotTags === 'function') {
                this.updateProfileSlotTags();
            }
        },
        /* Persist the final allocation as one recoverable synchronous operation.
         * The legacy pair still wins on ordinary load; do not change its format. */
        _lmCommitProfileSelection() {
            if (this._lmProfileWriteBlocked || this._lmImportProfilesPending || this._lmImportSlotsPending) return false;
            var keys = ['ogarioSelectedProfile', 'ogarioSelectedOldProfile', 'lmMbProfileSlots'];
            var values = [JSON.stringify(this.selectedProfile), JSON.stringify(this.selectedOldProfile), JSON.stringify(lmMbSlotsPack(this.mbSlots))];
            var before: (string | null)[] = [], written: number[] = [];
            try {
                for (var i = 0; i < keys.length; i++) before.push(window.localStorage.getItem(keys[i]));
                for (var i = 0; i < keys.length; i++) {
                    if (before[i] === values[i]) continue;
                    window.localStorage.setItem(keys[i], values[i]);
                    written.push(i);
                }
                return true;
            } catch (e) {
                for (var j = written.length - 1; j >= 0; j--) {
                    var idx = written[j], raw = before[idx];
                    try {
                        if (raw === null) window.localStorage.removeItem(keys[idx]);
                        else window.localStorage.setItem(keys[idx], raw);
                    } catch (rollbackError) { console.error('[LM] Profile selection rollback failed; reload required.'); }
                }
                this._lmProfileStorageFailed();
                return false;
            }
        },
        syncFromMbSlots() {
            if (this.mbSlots && this.mbSlots.length > 0) {
                this.selectedProfile = /** @type {ProfileId} P1's slot always has a profile (ensureMbSlots) */ ((this.mbSlots[0]) as ProfileId);
                this.selectedOldProfile = (this.mbSlots.length > 1 && this.mbSlots[1] != null) ? this.mbSlots[1] : /** @type {ProfileId} */ ((this.mbSlots[0]) as ProfileId);
            }
        },
        eraseProfileboxShadow() {
            for (var i = 0; i < profiles.length; i++) {
                $("#profile-" + i).css('box-shadow', '');
            }
        },
        /* Owner (MB-UI): the state of player slot sl in the session now: 2 controlled
         * (lmMbPlayers.activeSlot; P1 when no unit has the focus), 1 plays, 0 does not. P1 always
         * plays; P2..P6 while a unit of ours holds the slot (lmMbPlayers.get, lmMbUnitValid): a
         * dead, respawning or reconnecting one still plays (its state is the roster's dot), a
         * removed one not. Settings "Maximum Multibox players" plays no part. The one test of the
         * profile badges, the glow and the right-click P1..P6 choices: it reads the registry and
         * keeps no list of its own. */
        _lmMbSlotState(sl) {
            var reg = typeof lmMbPlayers !== 'undefined' && lmMbPlayers ? lmMbPlayers : null;
            var u = sl !== 1 && reg ? reg.get(sl) : null;
            if (sl !== 1 && !(u && typeof lmMbUnitValid === 'function' && lmMbUnitValid(u))) return 0;
            return (reg ? +reg.activeSlot || 1 : 1) === sl ? 2 : 1;
        },
        /* "Players glow": the profile of each Multibox player that plays now (_lmMbSlotState) glows
         * in the profile list. P1 and P2 in their profile's colour, as always; P3 on in their slot's
         * colour, the one of their ring and roster chip (lmMbSlotColor). A slot that does
         * not play (not opened, removed) does not glow, whatever the maximum. A profile two players
         * have glows for the first of them. */
        setProfileboxShadow() {
            var i, slot, idx, /** @type {Record<number, boolean>} */ done: Record<number, boolean> = {}, col;
            for (i = 0; i < profiles.length; i++) {
                $("#profile-" + i).css('box-shadow', '');
            }
            var s = Array.isArray(this.mbSlots) ? this.mbSlots : [];
            for (slot = 1; slot <= Math.max(2, s.length); slot++) {
                idx = slot === 1 ? this.selectedProfile : slot === 2 ? this.selectedOldProfile : s[slot - 1];
                if (idx == null || done[idx] || !profiles[idx] || !this._lmMbSlotState(slot)) continue;
                done[idx] = true;
                col = slot <= 2 ? profiles[idx].color : (typeof lmMbSlotColor === 'function' && lmMbSlotColor(slot)) || profiles[idx].color;
                $("#profile-" + idx).css('box-shadow', slot <= 2 ? '0px 0px 20px' + col : '0px 0px 20px ' + col);
            }
        },
        /* The corner badges P1..P6 of the profile circles (#skins): one on the circle of each slot
         * that has a profile (lmMbProfileIdx, -1 none: an unassigned slot has no badge on any
         * circle), in its slot's colour (lmMbSlotColor, as the roster, the ring and the
         * minimap), in the slot's state (_lmMbSlotState): controlled lm-mb-slot-ctl (a stronger
         * outline), plays (as it is), does not play lm-mb-slot-off (dimmed, dashed). Owner (MB-UI):
         * the separate P1..P6 panel above the circles (GP-13) is gone; the circles and their
         * right-click P1..P6 menu are where a slot is given a profile. */
        updateProfileSlotTags() {
            if (typeof document === 'undefined' || typeof $ !== 'function' || typeof profiles === 'undefined' || !profiles) return;
            var list = $('#skins');
            if (!list || !list.length) return;
            if (!document.getElementById('lm-mb-slot-tag-css')) {
                var css = document.createElement('style');
                css.id = 'lm-mb-slot-tag-css';
                css.textContent = '.lm-mb-slot-tag{position:absolute;top:3px;right:3px;z-index:3;pointer-events:none;padding:1px 4px;border-radius:4px;background:rgba(12,16,24,.84);border:1px solid currentColor;font-family:Ubuntu,Arial,sans-serif;font-size:10px;font-weight:700;line-height:1.15;letter-spacing:.2px;user-select:none}' +
                    '.lm-mb-slot-menu{position:fixed;z-index:1200;display:flex;gap:4px;padding:4px 5px;border-radius:6px;background:rgba(16,20,28,.96);border:1px solid rgba(255,255,255,.18);box-shadow:0 4px 12px rgba(0,0,0,.45)}' +
                    '.lm-mb-slot-btn{appearance:none;background:transparent;border:1px solid rgba(255,255,255,.22);border-radius:4px;padding:2px 6px;font-family:Ubuntu,Arial,sans-serif;font-size:11px;font-weight:700;line-height:1.2;cursor:pointer}' +
                    '.lm-mb-slot-btn:hover,.lm-mb-slot-btn.active{background:rgba(255,255,255,.14);border-color:currentColor}' +
                    /* the three states of a slot (_lmMbSlotState), badges and menu buttons alike */
                    '.lm-mb-slot-off{opacity:.55;border-style:dashed}.lm-mb-slot-ctl{border:2px solid currentColor;box-shadow:0 0 5px currentColor}' +
                    '.lm-mb-slot-tag.lm-mb-slot-ctl{padding:0 3px}.lm-mb-slot-btn.lm-mb-slot-ctl{padding:1px 5px}';
                (document.head || document.documentElement).appendChild(css);
            }
            list.find('.lm-mb-slot-tag').remove();
            var max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
            var s = Array.isArray(this.mbSlots) ? this.mbSlots : [], app = this;
            var slotCol = typeof lmMbSlotColor === 'function' ? lmMbSlotColor : null;
            /** @type {Record<string, number[]>} */
            var byProf: Record<string, number[]> = {}, slot, idx;
            /* each slot's profile is the one its player plays (lmMbProfileIdx, -1 none): P2 without
             * a profile of its own is not tagged on P1's through the old selectedOldProfile */
            for (slot = 1; slot <= max; slot++) {
                idx = typeof lmMbProfileIdx === 'function' ? lmMbProfileIdx(slot === 1 ? null : /** @type {LmMbUnit} a stand-in: only its slotId is read (lmMbSlotOf) */ (({ slotId: slot }) as LmMbUnit)) :
                    slot === 1 ? this.selectedProfile : slot === 2 ? (s[1] != null ? s[1] : this.selectedOldProfile) : s[slot - 1];
                if (idx == null || idx < 0 || !profiles[idx]) continue;
                if (!byProf[idx]) byProf[idx] = [];
                byProf[idx].push(slot);
            }
            Object.keys(byProf).forEach(function (k) {
                var slots = byProf[k], primary = slots[0], st = 0, i;
                for (i = 0; i < slots.length; i++) st = Math.max(st, app._lmMbSlotState(slots[i]));
                var col = (slotCol && slotCol(primary)) || '#fff';
                var label = slots.map(function (n) { return 'P' + n; }).join('/');
                var $a = $('#profile-' + k);
                if (!$a.length) return;
                var $box = $a.closest('.skin-box');
                if (!$box.length) return;
                var $t = $('<span class="lm-mb-slot-tag"></span>').css('color', col).text(label);
                if (!st) $t.addClass('lm-mb-slot-off');
                else if (st === 2) $t.addClass('lm-mb-slot-ctl');
                $t.appendTo($box);
            });
        },
        /* Assigns a profile directly to Multibox slot (P1..P6) without cascading other slots;
         * swaps cleanly if another slot already holds that profile. */
        assignMbSlot(slot, value) {
            var idx = parseInt(/** @type {string} parseInt reads a number's text too */ ((value) as string), 10);
            var max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
            slot = parseInt(/** @type {string} parseInt reads a number's text too */ ((slot) as string), 10);
            if (!(slot >= 1 && slot <= max) || typeof profiles === 'undefined' || !profiles || !(idx >= 0 && idx < profiles.length)) return false;
            this.ensureMbSlots();
            /** @type {(number | null)[]} */
            var s: (number | null)[] = Array.isArray(this.mbSlots) ? this.mbSlots.slice() : [this.selectedProfile];
            while (s.length < slot) s.push(null);
            if (s[slot - 1] === idx) return true;
            var prev = s[slot - 1];
            var holder = s.indexOf(idx);
            /* GP-13: P1's profile given to a slot without one (the slot controls, the right-click
             * menu): P1 takes the first profile no slot has (ensureMbSlots' rule for a slot without
             * one) instead of none (selectedProfile null); no profile free: refused */
            if (holder === 0 && !(prev != null && prev >= 0 && prev < profiles.length)) {
                for (prev = 0; prev < profiles.length && s.indexOf(prev) !== -1; prev++);
                if (prev >= profiles.length) return false;
            }
            this._lmHiddenSel = null;
            if ((slot === 1 || holder === 0) && typeof this.setPlayerSettings === 'function') {
                this.setPlayerSettings();
            }
            if (holder !== -1 && holder !== slot - 1) {
                s[holder] = (prev != null && prev >= 0 && prev < profiles.length) ? prev : null;
            }
            s[slot - 1] = idx;
            this.mbSlots = /** @type {(ProfileId | null)[]} profile indexes (checked above) */ ((s) as (ProfileId | null)[]);
            this.syncFromMbSlots();
            this.setProfile();
            /* MB-R06: re-apply the profile skin to the unit's existing cells
             * so a mid-game profile change shows immediately. Refresh BOTH
             * the target slot and any swapped slot (the holder). */
            if (typeof lmMbPlayers !== 'undefined' && lmMbPlayers) {
                /** @param {number} sl */
                var _refreshSlot = function (sl: number) {
                    if (sl === 1) {
                        application._lmRefreshP1ProfileSkin();
                    } else {
                        var _unit = (sl >= 2 && lmMbPlayers.slots[sl]) || null;
                        if (_unit && typeof _unit._lmRefreshProfileSkin === 'function') {
                            _unit._lmRefreshProfileSkin();
                        }
                    }
                };
                _refreshSlot(slot);
                if (holder !== -1 && holder !== slot - 1) {
                    _refreshSlot(holder + 1);
                }
            }
            if (defaultmapsettings.multiBoxShadow) this.setProfileboxShadow();
            else this.eraseProfileboxShadow();
            return true;
        },
        /* P1's live cells take its slot profile's skin again (assignMbSlot, and lmMbProfileLooksAgain
         * after the allocator moved P1's profile). P1's cells live in LM.playerCells (window.legendmod
         * is not a Spect), so this mirrors Spect._lmRefreshProfileSkin. */
        _lmRefreshP1ProfileSkin() {
            var _lm = window.legendmod;
            var _p1cells = _lm && _lm.playerCells;
            if (!_p1cells || !_p1cells.length) return;
            var _prof = typeof profiles !== 'undefined' && profiles
                ? profiles[typeof lmMbProfileIdx === 'function' ? lmMbProfileIdx(_lm) : (application.selectedProfile || 0)]
                : null;
            var _url = _prof && _prof.skinURL ? _prof.skinURL : '';
            /* MB-R02: no skin now: the custom skin P1 spawned with goes from its nick, as onPlayerSpawn
             * does for a profile without one. It stayed there, and after a swap it is the skin of the
             * player that took P1's profile (often the same nick): P1's cells, which look their skin
             * up by nick, showed it until they died. The owned vanilla skin stays (clearOwnCustomSkin). */
            if (!_url && typeof ogarcopythelb !== 'undefined' && ogarcopythelb && ogarcopythelb.skinURL && typeof this.clearOwnCustomSkin === 'function') {
                this.clearOwnCustomSkin(ogarcopythelb.nick, typeof ogario !== 'undefined' && ogario ? ogario.playerColor : null);
            }
            for (var ci = 0; ci < _p1cells.length; ci++) {
                var _c = _p1cells[ci];
                if (!_c || _c.removed) continue;
                /* MB-R06: a profile without a skin keeps P1's normal skin lookup (account /
                 * nick skin): only an earlier profile skin set here is undone; skin ''
                 * under _lmProfileSkin hid every skin until the next death */
                if (!_url) {
                    if (_c._lmProfileSkin) { _c.skin = _c._lmSrvSkin !== undefined ? _c._lmSrvSkin : null; _c._lmProfileSkin = false; }
                    continue;
                }
                if (!_c._lmProfileSkin) _c._lmSrvSkin = _c.skin;
                _c.skin = _url;
                _c._lmProfileSkin = true;
                if (typeof lmPreloadUnitSkin === 'function') lmPreloadUnitSkin(_url);
            }
        },
        /* Ordinary selection in the Skin/Profile tab (click / prev / next): promote idx to P1 and
         * shift previously held profiles in most-recent-selection order up to LM_MB_MAX_PLAYERS,
         * compacting empty slots without disturbing explicit right-click or focus state. */
        _lmPromoteProfile(value) {
            var max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
            var idx = parseInt(/** @type {string} parseInt reads a number's text too */ ((value) as string), 10);
            if (typeof profiles === 'undefined' || !profiles || !(idx >= 0 && idx < profiles.length)) return false;
            var old = Array.isArray(this.mbSlots) && this.mbSlots.length ? this.mbSlots : [this.selectedProfile, this.selectedOldProfile];
            if (old[0] === idx) return true;
            /** @type {ProfileId[]} */
            var out: ProfileId[] = [/** @type {ProfileId} checked: 0 <= idx < profiles.length */ ((idx) as ProfileId)];
            for (var i = 0; i < old.length && out.length < max; i++) {
                var p = old[i];
                if (typeof p === 'number' && p % 1 === 0 && p >= 0 && p < profiles.length && out.indexOf(/** @type {ProfileId} */ ((p) as ProfileId)) === -1) {
                    out.push(/** @type {ProfileId} checked: integer in [0, profiles.length) */ ((p) as ProfileId));
                }
            }
            var was = typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbProfilesNow === 'function' ? lmMbProfilesNow([]) : null;
            /* save outgoing DOM edits (and flush any delayed colour-picker timer) while outgoing P1 still owns them */
            if (typeof this.saveProfileFields === 'function') this.saveProfileFields();
            this._lmHiddenSel = null;
            this.mbSlots = out;
            this.syncFromMbSlots();
            var prevWas = this._lmMbWas;
            this._lmMbWas = was;
            try { this.setProfile(); } finally { this._lmMbWas = prevWas !== undefined ? prevWas : null; }
            if (defaultmapsettings.multiBoxShadow) this.setProfileboxShadow();
            else this.eraseProfileboxShadow();
            return true;
        },
        prevProfile() {
            if (typeof profiles === 'undefined' || !profiles || !profiles.length) return;
            var n = profiles.length, cur = this.selectedProfile;
            this._lmPromoteProfile(cur != null && cur >= 0 && cur < n ? (n + cur - 1) % n : n - 1);
        },
        nextProfile() {
            if (typeof profiles === 'undefined' || !profiles || !profiles.length) return;
            var n = profiles.length, cur = this.selectedProfile;
            this._lmPromoteProfile(cur != null && cur >= 0 && cur < n ? (cur + 1) % n : 0);
        },
        /* Ordinary profile selection in the list: Add Player's pending picker (_lmMbAskPick) keeps
         * first claim while waiting for a new slot's profile; otherwise promote the profile to P1
         * and shift P2..P6 in most-recent-selection order regardless of active Multibox focus. */
        selectProfile(value) {
            var idx = parseInt(/** @type {string} parseInt reads a number's text too */ ((value) as string), 10);
            if (typeof profiles === 'undefined' || !profiles || !(idx >= 0 && idx < profiles.length)) return;
            /* Add Player waits for a slot's profile (_lmMbAsk): the click gives it this one */
            if (this._lmMbAskSlot && this._lmMbAskPick(idx)) return;
            this._lmPromoteProfile(idx);
        },
        /* Owner (MB-UI): Add Player (the roster's +: application.mbAddPlayer, _lmMbStart) for a slot
         * that has no profile of its own (application._lmMbAskFirst): the user chooses it first, in
         * the profile list. The menu opens on the profile circles with a notice naming the slot;
         * the next profile clicked there (selectProfile), or that slot chosen in a circle's
         * right-click P1..P6 menu, is given to it (_lmMbAskPick) and the player opens with it.
         * Nothing opens before. No profile free (every one has a slot): the notice offers a new
         * profile (the profile count one higher, setProfileCount) or the default look (opened
         * without a profile, lmMbProfileIdx -1). The wait ends with the notice (closed or timed
         * out) or once the slot is taken otherwise. slot: the lowest free slot (2..6). */
        _lmMbAsk(slot) {
            var app = this, s = Array.isArray(this.mbSlots) ? this.mbSlots : [], n = profiles.length, k, msg;
            for (k = 0; k < n && (s.indexOf(/** @type {ProfileId} */ ((k) as ProfileId)) !== -1 || k === this.selectedProfile); k++);
            const previous = this._lmMbAskToast;
            this._lmMbAskToast = null;
            if (typeof $ === 'function' && typeof document !== 'undefined') $(document).off('click.lmMbAsk');
            if (previous && typeof toastr !== 'undefined' && toastr && typeof toastr.clear === 'function') toastr.clear(previous);
            this._lmMbAskSlot = slot;
            this._lmMbAskMenu = !!(typeof ogario !== 'undefined' && ogario && ogario.play);
            if (typeof this.showMenu === 'function') this.showMenu();
            if (typeof toastr === 'undefined' || !toastr || typeof toastr.info !== 'function') return;
            msg = _lmG1tag('game2.tag.multibox', k < n ? 'game1.hud.mbAskPick' : 'game1.hud.mbAskNone', [slot]);
            if (k >= n) {
                msg += '<br>' + (n < 54 ? '<button type="button" class="btn btn-xs lm-mb-ask-new" style="margin:4px 4px 0 0;padding:0 6px;color:inherit;background:rgba(255,255,255,.2);border:1px solid rgba(255,255,255,.4);">' +
                    _lmTH('game1.hud.mbAskNew', 'New profile') + '</button>' : '') +
                    '<button type="button" class="btn btn-xs lm-mb-ask-plain" style="margin:4px 0 0;padding:0 6px;color:inherit;background:rgba(255,255,255,.2);border:1px solid rgba(255,255,255,.4);">' +
                    _lmTH('game1.hud.mbAskPlain', 'Default look') + '</button>';
                $(document).off('click.lmMbAsk').on('click.lmMbAsk', '.lm-mb-ask-new, .lm-mb-ask-plain', /** @this {HTMLElement} */ function (this: HTMLElement) {
                    var sl = app._lmMbAskSlot, m = profiles.length;
                    if (!sl) return;
                    if (!app._lmMbAskTargetCurrent(sl)) {
                        app._lmMbAskEnd(false);
                        return;
                    }
                    if (/lm-mb-ask-plain/.test(this.className)) {
                        /* the default look chosen for this slot: Add Player opens it without a profile */
                        app._lmMbPlain = sl;
                        app._lmMbAskEnd(true);
                        return;
                    }
                    if (m >= 54) return;
                    defaultmapsettings.profileNumber = m + 1;
                    app.saveSettings(defaultmapsettings, 'ogarioSettings');
                    $('#profileNumber-slider').val(m + 1);
                    $('#profileNumber-value').text(m + 1);
                    app._lmSliderKnob('profileNumber');
                    app.setProfileCount();
                    if (profiles.length > m) app._lmMbAskPick(m);
                });
            }
            /** @type {{ length: number } | null} */
            var note: { length: number } | null = null;
            /* the wait ends with its own notice (closed, timed out); a later question's stays */
            note = this._lmMbAskToast = toastr.info(msg, '', {
                timeOut: 30000, extendedTimeOut: 10000, closeButton: true, tapToDismiss: false,
                onHidden: function () {
                    if (app._lmMbAskToast !== note) return;
                    app._lmMbAskSlot = 0;
                    app._lmMbAskMenu = false;
                    app._lmMbAskToast = null;
                    if (typeof $ === 'function' && typeof document !== 'undefined') $(document).off('click.lmMbAsk');
                }
            });
        },
        _lmMbAskTargetCurrent(slot: number): boolean {
            if (!slot || typeof lmMbPlayers === 'undefined' || !lmMbPlayers ||
                lmMbPlayers.count() >= lmMbCapacity()) return false;
            for (let sl = 2; sl <= LM_MB_MAX_PLAYERS; sl++) {
                if (!lmMbPlayers.slots[sl] && !lmMbPlayers.reserved[sl])
                    return sl === slot;
            }
            return false;
        },
        /* the profile idx chosen for the slot Add Player waits for (_lmMbAsk): given to it
         * (assignMbSlot) and the player opened. Never another playing player's profile: refused
         * with a notice, the wait goes on. A profile kept for a slot that does not play moves (that
         * slot is unassigned then, the right-click menu's rule). false: nothing waits (the slot was
         * taken otherwise meanwhile), the click is an ordinary one. */
        _lmMbAskPick(idx) {
            var slot = this._lmMbAskSlot, s = Array.isArray(this.mbSlots) ? this.mbSlots : [], k;
            if (!slot || typeof lmMbPlayers === 'undefined' || !lmMbPlayers || lmMbPlayers.get(slot) || (lmMbPlayers.reserved && lmMbPlayers.reserved[slot])) {
                this._lmMbAskEnd(false);
                return false;
            }
            if (!this._lmMbAskTargetCurrent(slot)) {
                this._lmMbAskEnd(false);
                return true;
            }
            for (k = 1; k <= Math.max(1, s.length); k++) {
                if (k === slot || (k === 1 ? this.selectedProfile : s[k - 1]) !== idx || !this._lmMbSlotState(k)) continue;
                if (typeof toastr !== 'undefined' && toastr && typeof toastr.warning === 'function') {
                    toastr.warning(_lmG1tag('game2.tag.multibox', 'game1.hud.mbAskTaken', [k, slot]));
                }
                return true;
            }
            if (!this.assignMbSlot(slot, idx)) return true;
            this._lmMbAskEnd(true);
            return true;
        },
        /* the wait of _lmMbAsk ends; open: Add Player opens the slot now (its profile chosen) and the
         * menu that the question opened during play closes again */
        _lmMbAskEnd(open) {
            var menu = this._lmMbAskMenu;
            const note = this._lmMbAskToast;
            this._lmMbAskSlot = 0;
            this._lmMbAskMenu = false;
            this._lmMbAskToast = null;
            if (typeof $ === 'function' && typeof document !== 'undefined') $(document).off('click.lmMbAsk');
            if (note && typeof toastr !== 'undefined' && toastr && typeof toastr.clear === 'function') toastr.clear(note);
            if (!open) return;
            this.mbAddPlayer();
            if (menu && typeof this.hideMenu === 'function') this.hideMenu();
        }
    });
    window._lmCore_app_profiles = true;
})();
