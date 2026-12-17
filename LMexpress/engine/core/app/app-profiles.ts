// @ts-check
/* app-profiles.js — Player profiles: the list (load, count, hidden profiles, storage), switching,
 * glow/badges & multibox slot profile allocation.
 * Extracted from LMexpress/engine/core/app/app-menu.js.
 */
(function () {
    var application = /** @type {LmApplication} */ ((window.application) as LmApplication);
    var ogario = window.ogario;

    window._lmMergeDescriptors(application, {
        /* ─── §4.6 Profile Management ─── */
        /** @param {{adoptSlots: boolean}} [importMode] */
        loadProfiles(importMode?: { adoptSlots: boolean }) {
            var previousProfiles = profiles, previousSlots = this.mbSlots;
            /** @type {unknown} */
            var selectedValue: unknown = this.selectedProfile || 0;
            /** @type {unknown} */
            var oldSelectedValue: unknown = this.selectedOldProfile || 0;
            /** @type {unknown} */
            var slotsValue: unknown = null;
            if (importMode && this._lmProfileWriteBlocked) return false;
            // Acquire all reservations before any profile partition or selection save.
            try {
                selectedValue = this._lmReadProfileValue('ogarioSelectedProfile', selectedValue);
                oldSelectedValue = this._lmReadProfileValue('ogarioSelectedOldProfile', oldSelectedValue);
                slotsValue = this._lmReadProfileValue('lmMbProfileSlots', null);
            } catch (e) {
                this._lmProfileStorageFailed();
                if (importMode) return false;
            }
            /* an imported or damaged profile count (0, -1, "x") emptied the list and the
             * selected-profile maths (% 0) threw at every start: keep it in the slider range */
            var _lmPn = parseInt(/** @type {string} parseInt reads a number's text too */ ((/** @type {unknown} */ (((defaultmapsettings.profileNumber)) as unknown)) as string), 10);
            lmSettingSet('profileNumber', /** @type {number} */ ((lmSetting('profileNumber')!.orDefault(_lmPn)) as number), 'load', false);
            /** @type {{raw: string | null, list: LmPlayerProfile[]} | null} */
            var loaded: { raw: string | null, list: LmPlayerProfile[] } | null = null;
            try { loaded = this._lmReadProfileList('ogarioPlayerProfiles'); }
            catch (e) { this._lmProfileStorageFailed(); }
            /* #265 CRIT-PROFILE-PERSIST: the list as this tab read it, what its writes compare with (_lmProfilesStale) */
            if (loaded && typeof lmBagNote === 'function') lmBagNote('ogarioPlayerProfiles', loaded.raw, {});
            if (loaded) {
                profiles = loaded.list;
                for (var pi = 0; pi < profiles.length; pi++) profiles[pi] = this._lmProfileFix(profiles[pi], pi);
            }
            if (!loaded || this._lmFitProfiles(defaultmapsettings.profileNumber, loaded.raw) === false) {
                if (importMode) { profiles = previousProfiles; return false; }
                // Keep a playable session without persisting an incomplete partition.
                var count = this._lmProfileCountOk(profiles.length) ? profiles.length : defaultmapsettings.profileNumber;
                profiles = profiles.slice(0, count);
                while (profiles.length < count) profiles.push(this._lmProfileNew(profiles.length));
                /* with its copy in ogario (lmSettingWrite) */
                lmSettingSet('profileNumber', profiles.length, 'repair', false);
            } else {
                this._lmSkinCollectionsToProfiles();
            }
            setTimeout(function () {
                application.profiling();

            }, 200)
            this.selectedProfile = /** @type {ProfileId} a profile index, checked below */ ((parseInt(
                String(selectedValue),
                10
            )) as ProfileId);

            this.selectedOldProfile = /** @type {ProfileId} a profile index, checked below */ ((parseInt(
                String(oldSelectedValue),
                10
            )) as ProfileId);

            if (
                !isFinite(this.selectedProfile) ||
                this.selectedProfile < 0 ||
                this.selectedProfile >= profiles.length
            ) {
                this.selectedProfile = /** @type {ProfileId} the first profile */ ((0) as ProfileId);
            }

            if (
                !isFinite(this.selectedOldProfile) ||
                this.selectedOldProfile < 0 ||
                this.selectedOldProfile >= profiles.length
            ) {
                this.selectedOldProfile =
                    this.selectedProfile;
            }
            /* the profiles of P3 on as they were saved (setProfile gives the free slots one) */
            if (importMode) {
                if (!this._lmMbSlotsLoad(importMode.adoptSlots, slotsValue) && importMode.adoptSlots) this.mbSlots = Array.isArray(previousSlots) ? previousSlots : [];
            } else this._lmMbSlotsLoad(false, slotsValue);
            this._lmProfileIdentity();
            return true;
        },
        /* P1's identity (ogarcopythelb: nick, clan tag, skin, colour) is the selected profile's while P1 does
         * not play: at load, and at every choice of a profile (setProfile). It was taken from the profile
         * boxes only by Play, Spectate or Join (setPlayerSettings), so a profile picked in the menu became
         * P1's only then (owner report 2026-12-15). Nothing is sent, opened or spawned here. A living P1 keeps
         * the identity it spawned with, as setPlayerSettings does; with keepUnits so does a dead P1 while a
         * Multibox player of ours lives (its identity is the team relay's owner data, sendPlayerUpdate) until
         * the next Play. */
        /* #253 ROOT-A11-10: the one shape of a new profile (number i + 1) and of a stored entry made usable, for the
         * load, the count's fit and a restored hidden profile. An entry that is no object (null, "x": setMenu threw at
         * every load) becomes a new profile; a missing nick, tag or skin (setSkinPreview threw) gets its default; a
         * colour that is not one (_lmProfileColorOk: an imported file's colour went into the menu's HTML) the theme's
         * main colour; the field of the removed favourite stars goes with the next save. */
        /* a profile colour: '#rrggbb' (what the picker writes) or '' (the server's colour, #254 BGI-R27). The one rule of
         * the profile load, the profile save and Play (_lmProfileDraft): a value the load would replace was stored before
         * and became another colour at the next start. */
        _lmProfileColorOk(c: unknown): c is string {
            return typeof c === 'string' && /^(#[0-9a-fA-F]{6})?$/.test(c);
        },
        _lmProfileNew(i: number): LmPlayerProfile {
            return { 'nick': 'Profile #' + (i + 1), 'clanTag': '', 'skinURL': '', 'color': defaultSettings.mainColor };
        },
        _lmProfileFix(p: unknown, i: number): LmPlayerProfile {
            if (!p || typeof p !== 'object' || Array.isArray(p)) return this._lmProfileNew(i);
            var q = p as LmPlayerProfile;
            if (typeof q.nick !== 'string') q.nick = 'Profile #' + (i + 1);
            if (typeof q.clanTag !== 'string') q.clanTag = '';
            if (typeof q.skinURL !== 'string') q.skinURL = '';
            if (!this._lmProfileColorOk(q.color)) q.color = defaultSettings.mainColor;
            delete q.fav;
            return q;
        },
        _lmProfileIdentity(keepUnits?: boolean) {
            var p = profiles[this.selectedProfile];
            if (!p || ogario.play) return;
            if (keepUnits && typeof lmDeathScope === 'function' && lmDeathScope(0) === 'unit') return;
            ogarcopythelb.nick = p.nick;
            ogarcopythelb.clanTag = p.clanTag;
            ogarcopythelb.skinURL = p.skinURL;
            ogarcopythelb.color = p.color;
        },
        /** @param {string} key @param {unknown} fallback @returns {unknown} */
        _lmReadProfileValue(key: string, fallback: unknown): unknown {
            var text = (window.lmStore || window.localStorage).getItem(key);
            if (text === null) return fallback;
            try { var value = JSON.parse(text); return value == null ? fallback : value; }
            catch (e) { return fallback; }
        },
        /** @param {string} key */
        _lmReadProfileList(key: string) {
            var raw = (window.lmStore || window.localStorage).getItem(key);
            var list = null;
            if (raw !== null) { try { list = JSON.parse(raw); } catch (e) { } }
            /* #254 BGI-R22/R23 + #240 PACC-R21: a stored list that is no list (damaged JSON, another shape) reads as
             * empty and the next write would replace it: one raw copy first, '<key>.lmBroken' (lmUtil.lsKeepBroken, #212).
             * If storage refuses the backup or the damaged copy exceeds lsKeepBroken's cap (truncated), defer partition
             * overwrites for that key rather than silently destroying the only recoverable original. */
            if (raw !== null && !Array.isArray(list)) {
                var kept = false, complete = !raw;
                try { if (window.lmUtil && typeof window.lmUtil.lsKeepBroken === 'function') kept = !!window.lmUtil.lsKeepBroken(key, raw); } catch (eKeep) { }
                if (!complete && kept) {
                    try {
                        var bkText = window.localStorage.getItem(key + '.lmBroken');
                        var bk: unknown = bkText ? JSON.parse(bkText) : null;
                        complete = !!bk && typeof bk === 'object' &&
                            (bk as { n?: unknown }).n === raw.length &&
                            (bk as { raw?: unknown }).raw === raw;
                    } catch (eBk) { complete = false; }
                }
                if (!complete) {
                    if (!this._lmProfileDamaged) this._lmProfileDamaged = {};
                    this._lmProfileDamaged[key] = true;
                } else if (this._lmProfileDamaged) {
                    delete this._lmProfileDamaged[key];
                }
            } else if (this._lmProfileDamaged) {
                delete this._lmProfileDamaged[key];
            }
            return { raw: raw, list: Array.isArray(list) ? /** @type {LmPlayerProfile[]} */ ((list) as LmPlayerProfile[]) : [] };
        },
        _lmProfileStorageFailed() {
            if (this._lmProfileWriteBlocked) return;
            this._lmProfileWriteBlocked = true;
            console.warn('[LM] Profile persistence paused; reload to retry.');
            try { if (window.toastr) toastr.warning(lmT('game1.storage.profilesPaused')); } catch (e) { }
        },
        /* #265 CRIT-PROFILE-PERSIST: each tab wrote its whole list, so the tab that saved last put its older copy over
         * the profiles another tab had changed (and over the hidden ones of its profile count). A write compares the
         * store (raw) with the list as this tab last read or wrote it (lmBagText, the #212 baseline): changed since,
         * the write is refused, the player is told and the stored profiles are loaded here again, with their count
         * (a list is no flat record: no merge by place). One tab: the same bytes, the write goes on. */
        _lmProfilesStale(raw: string | null, list: LmPlayerProfile[]) {
            if (typeof lmBagText !== 'function') return false;
            var stale = false;
            lmBagText('ogarioPlayerProfiles', raw, list, {}, function () { stale = true; return { text: null, kept: false, gone: null }; });
            if (!stale) return false;
            if (this._lmProfilesReloadT) return true;
            try { if (window.toastr) toastr.warning(lmT('game1.storage.profilesConflict')); } catch (e) { }
            var app = this;
            this._lmProfilesReloadT = setTimeout(function () {
                app._lmProfilesReloadT = null;
                try {
                    var n = app._lmReadProfileList('ogarioPlayerProfiles').list.length;
                    if (app._lmProfileCountOk(n) && n !== defaultmapsettings.profileNumber) {
                        lmSettingSet('profileNumber', n, 'load', false);
                        app._lmSliderShow('profileNumber', n, true);
                    }
                    app._lmImportProfilesLive();
                } catch (e) { app._lmProfileStorageFailed(); }
            }, 0);
            return true;
        },
        /* Once, at the first load after the update: the skin links of the old Skin collections
         * window become player profiles (lmMergeSkinCollections; the selected profiles are not
         * used for them), then lmSkinCollections goes. An empty or broken value is just removed.
         * When the storage is full nothing is removed and the next load tries again (the links
         * already in a profile are not added twice).
         * #240 review 7707592464 PACC-R08 residual / PACC-R12: the Multibox account or Guest given to a
         * profile stays with that profile (spect/mb-login.js lmMbPaccLocalStep): a bound profile is not
         * used for a link (also with no or old slot assignments), new hidden profiles come after the
         * hidden ones, and the bindings' own change (a binding past the list, a record this tab detached
         * from) is written in the same transaction as the profile lists (rolled back with them). While
         * the bindings cannot be read (refused, a newer version, their owner not loaded with bindings
         * stored) nothing is rewritten and the next load tries again (_lmSkinColWait: an import says so). */
        _lmSkinCollectionsToProfiles() {
            this._lmSkinColWait = false;
            if (this._lmProfileWriteBlocked) return;
            var raw: string | null, col = null, visibleSnapshot: { raw: string | null, list: LmPlayerProfile[] }, extraSnapshot: { raw: string | null, list: LmPlayerProfile[] };
            /** @type {(number | null)[]} */
            var keep: (number | null)[];
            var pacc: LmMbPaccLocal | null = null, paccOwner = window.lmMbPaccLocalStep;
            try {
                raw = window.localStorage.getItem('lmSkinCollections');
                if (raw === null) return;
                visibleSnapshot = this._lmReadProfileList('ogarioPlayerProfiles');
                extraSnapshot = this._lmReadProfileList('ogarioPlayerProfilesExtra');
                keep = [this._lmReadProfileValue('ogarioSelectedProfile', 0), this._lmReadProfileValue('ogarioSelectedOldProfile', 0)].map(function (v) { return parseInt(String(v), 10); });
                keep = keep.concat(lmMbSlotsRead(this._lmReadProfileValue('lmMbProfileSlots', null), profiles.length) || []);
            } catch (e) { this._lmProfileStorageFailed(); return; }
            if (typeof paccOwner === 'function') pacc = paccOwner(profiles.length + extraSnapshot.list.length);
            else {
                /* the owner not loaded: only no stored bindings at all lets the rewrite go (its key, nothing parsed) */
                var paccNone = false;
                try { paccNone = window.localStorage.getItem('lmMbProfileAcc') === null; } catch (e) { paccNone = false; }
                if (paccNone) pacc = { bound: [], step: function () { return null; }, done: function () { } };
            }
            if (!pacc) { this._lmSkinColWait = true; return; }
            var bound = pacc.bound;
            keep = keep.concat(bound.filter(function (i) { return i < profiles.length; }));
            try { col = JSON.parse(raw); } catch (e) { col = null; }
            // The merge mutates profile records, so copy objects as well as the array.
            var next = profiles.map(function (p) { return Object.assign({}, p); });
            var extra = extraSnapshot.list;
            var res = lmMergeSkinCollections(col, next, extra, keep, defaultSettings.mainColor);
            if (res.added) {
                var paccWrite = pacc.step(res.hidden);
                if (!this._lmCommitProfilePartition(next, extra, visibleSnapshot.raw, extraSnapshot.raw, !!res.hidden, true, paccWrite ? [paccWrite] : undefined)) return;
                profiles.splice(0, profiles.length, ...next);
                if (paccWrite) pacc.done();
            }
            // The old collection stays authoritative until its destination writes succeed.
            // If cleanup fails, the existing URL-based migration is idempotent on reload.
            try { window.localStorage.removeItem('lmSkinCollections'); }
            catch (e) { this._lmProfileStorageFailed(); return; }
            if (!res.added) return;
            setTimeout(function () {
                try {
                    if (window.toastr) toastr.info(lmT(res.hidden ? 'pkg.skcol.movedHidden' : 'pkg.skcol.moved', [res.added, res.hidden]));
                } catch (e) { }
            }, 4000);
        },
        /* The player profile list made as long as the profile count n. Profiles a lower count
         * cuts off are kept in 'ogarioPlayerProfilesExtra' (the ones just cut off first) and come
         * back, in order and with their skins, when the count is raised again; only then are new
         * default profiles added. */
        /** @param {number} n @param {string | null} [visibleRaw] @param {LmProfilePartitionStage} [stage] */
        _lmFitProfiles(n: number, visibleRaw?: string | null, stage?: LmProfilePartitionStage) {
            if (this._lmProfileWriteBlocked) return false;
            var extraSnapshot: { raw: string | null, list: LmPlayerProfile[] };
            try {
                if (visibleRaw === undefined) visibleRaw = (window.lmStore || window.localStorage).getItem('ogarioPlayerProfiles');
                extraSnapshot = this._lmReadProfileList('ogarioPlayerProfilesExtra');
            } catch (e) { this._lmProfileStorageFailed(); return false; }
            var next = profiles.slice();
            var extra = extraSnapshot.list;
            var extraChanged = false;
            while (next.length < n && extra.length) {
                var restored = extra.shift();
                extraChanged = true;
                /* a kept entry without nick/skin threw in setSkinPreview, as in loadProfiles */
                next.push(this._lmProfileFix(restored, next.length));
            }
            while (next.length < n) next.push(this._lmProfileNew(next.length));
            if (next.length > n) {
                extra = next.splice(n).concat(extra);
                extraChanged = true;
            }
            var commit = stage || this._lmCommitProfilePartition.bind(this);
            if (!commit(next, extra, visibleRaw, extraSnapshot.raw, extraChanged, n < profiles.length)) return false;
            // Keep the existing array identity for live profile-count changes.
            profiles.splice(0, profiles.length, ...next);
            return true;
        },
        /** @param {LmPlayerProfile[]} next @param {LmPlayerProfile[]} extra
         * @param {string | null} visibleRaw @param {string | null} extraRaw
         * @param {boolean} extraChanged @param {boolean} hiddenFirst @param {LmProfileWrite[]} [tail] */
        _lmCommitProfilePartition(next: LmPlayerProfile[], extra: LmPlayerProfile[], visibleRaw: string | null, extraRaw: string | null, extraChanged: boolean, hiddenFirst: boolean, tail?: LmProfileWrite[]) {
            if (this._lmProfileWriteBlocked) return false;
            /* #265 CRIT-PROFILE-PERSIST: a list another tab stored after this tab read it is not written over */
            if (this._lmProfilesStale(visibleRaw, next)) return false;
            var visibleKey = 'ogarioPlayerProfiles', extraKey = 'ogarioPlayerProfilesExtra';
            /** @type {LmProfileWrite[]} */
            var plan: LmProfileWrite[] = [];
            /** @type {LmProfileWrite[]} */
            var written: LmProfileWrite[] = [];
            var firstKey = hiddenFirst && extraChanged ? extraKey : visibleKey;
            var secondKey = extraChanged ? (firstKey === extraKey ? visibleKey : extraKey) : null;
            try {
                var visibleText = JSON.stringify(next), extraText = JSON.stringify(extra);
                plan.push({ key: firstKey, raw: firstKey === extraKey ? extraRaw : visibleRaw, text: firstKey === extraKey ? extraText : visibleText });
                if (secondKey) plan.push({ key: secondKey, raw: secondKey === extraKey ? extraRaw : visibleRaw, text: secondKey === extraKey ? extraText : visibleText });
                if (tail) plan.push(...tail);
                if (this._lmProfileDamaged) {
                    for (var dIdx = 0; dIdx < plan.length; dIdx++) {
                        var dEntry = plan[dIdx]!;
                        if (this._lmProfileDamaged[dEntry.key] && dEntry.text !== dEntry.raw) {
                            this._lmProfileStorageFailed();
                            return false;
                        }
                    }
                }
                plan.forEach(function (entry) {
                    if (tail && entry.raw === entry.text) return;
                    (window.lmStore || window.localStorage).setItem(entry.key, entry.text);
                    written.push(entry);
                });
                /* #269: the profiles' conflict guard needs its write kept now (the store writes in batches) */
                if (written.length && window.lmStore && !window.lmStore.flush()) throw new Error('[LM] The profiles were not stored.');
            } catch (e) {
                var keepReceiver = false;
                written.reverse().forEach(function (entry) {
                    // If restoring the shortened source failed, keep the receiving copy.
                    if (keepReceiver && entry.key === firstKey) return;
                    try {
                        if (entry.raw === null) (window.lmStore || window.localStorage).removeItem(entry.key);
                        else (window.lmStore || window.localStorage).setItem(entry.key, entry.raw as string);
                    } catch (rollbackError) {
                        if (entry.key === secondKey) keepReceiver = true;
                        console.error('[LM] Profile partition rollback failed; reload required.');
                    }
                });
                this._lmProfileStorageFailed();
                return false;
            }
            if (typeof lmBagNote === 'function') lmBagNote(visibleKey, visibleText, {});
            return true;
        },
        /* One profile circle in #skins: the menu build, an import and the profile count each made their own copy */
        _lmProfileBoxHtml(i: number): string {
            var n = Number(i);
            return '<div class="skin-box"><a href="#profile-' + n + '" id="profile-' + n + '" data-profile="' + n + '"></a></div>';
        },
        /* The profile's tag and nick on its circle: the box's tooltip and the circle's accessible name. Up to 54
         * circles showed only their skins, so a profile was found by clicking through them. The circle's own
         * title stays setSkinPreview's "could not load" mark. Set as attributes (no markup); no i: every circle. */
        _lmProfileLabels(i?: number) {
            if (typeof profiles === 'undefined' || !profiles || typeof $ !== 'function') return;
            var from = typeof i === 'number' ? i : 0, to = typeof i === 'number' ? i + 1 : profiles.length;
            for (var k = from; k < to; k++) {
                var p = profiles[k], $a = $('#profile-' + k);
                if (!p || !$a.length || typeof $a.attr !== 'function') continue;
                var tag = typeof p.clanTag === 'string' ? p.clanTag.trim() : '', nick = typeof p.nick === 'string' ? p.nick.trim() : '';
                var name = (tag ? '[' + tag + '] ' : '') + nick;
                if (!name) name = '#' + (k + 1);
                $a.attr('aria-label', name);
                var $box = $a.closest('.skin-box');
                if ($box && typeof $box.attr === 'function') $box.attr('title', name);
            }
        },
        /* The profile count's range, the schema's (LM_SETTINGS_SCHEMA profileNumber through lmSetting, map-settings.js;
         * it was repeated here as 10 and 54, #253 ROOT-A11-07): whether n is a count the list may have, and the most */
        /** @param {number} n @returns {boolean} */
        _lmProfileCountOk(n: number): boolean {
            var r = lmSetting('profileNumber')!.range!;
            return n >= r[0] && n <= r[1];
        },
        /** @returns {number} */
        _lmProfileCountMax(): number {
            return lmSetting('profileNumber')!.range![1];
        },
        /* Profile count slider: the list changes at
         * once (it changed only on the next load). The typed nick/skin are kept first; a selected
         * profile that is cut off gives way to the first one, as at loading, and is selected again
         * when a higher count brings it back in the same session (30 -> 10 -> 30 while dragging);
         * the multibox slots follow. */
        setProfileCount() {
            if (this._lmImportProfilesPending) return;
            var n = defaultmapsettings.profileNumber;
            if (!Array.isArray(profiles) || !profiles.length || profiles.length === n) return;
            if (!this._lmProfileCountOk(n) || n !== Math.floor(n)) return;
            /* one transaction of the partition, the selection and the stored count, also for an
             * import or a batch of settings (a preset's Undo) (#80 BJ7.1): their stored count may
             * be the imported one already (an equal record is not written again), and the slots and
             * selected pair an import brings are its own (its adoption saves them), so they stay out */
            var slotsOwned = !!this._lmImportSlotsPending;
            if ($('#nick').length) this.saveProfileFields(true);
            /* MB-01: the profiles the open units play before the cut (the slots are emptied below,
             * before ensureMbSlots sees them): a unit whose profile changes shows the new one now */
            var mbWas = typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbProfilesNow === 'function' ? lmMbProfilesNow([]) : null;
            var old = profiles.length, oldProfiles = profiles.slice();
            var oldPair = [this.selectedProfile, this.selectedOldProfile], oldSlots = this.mbSlots;
            var oldHidden = this._lmHiddenSel ? Object.assign({}, this._lmHiddenSel) : this._lmHiddenSel;
            var app = this;
            var revertCount = function () {
                lmSettingSet('profileNumber', old, 'revert', false);
                app._lmSliderShow('profileNumber', old, true);
            };
            /** @type {LmProfileWrite[]} */ var tail: LmProfileWrite[] = [];
            /** @type {{partition: Parameters<LmProfilePartitionStage> | null}} */ var staged: { partition: Parameters<LmProfilePartitionStage> | null } = { partition: null };
            if (this._lmProfileWriteBlocked || this._lmSettingsReadBlocked) { revertCount(); return; }
            /** @type {LmProfileWrite | null} */ var settingsWrite: LmProfileWrite | null = null;
            try {
                (slotsOwned ? [] : ['ogarioSelectedProfile', 'ogarioSelectedOldProfile', 'lmMbProfileSlots']).forEach(function (key) {
                    tail.push({ key: key, raw: (window.lmStore || window.localStorage).getItem(key), text: '' });
                });
                /* set before the read: a refused read of the settings record (also when an import
                 * owns the slots, no other key read before it) latches like a damaged record */
                settingsWrite = { key: 'ogarioSettings', raw: null, text: '' };
                settingsWrite.raw = (window.lmStore || window.localStorage).getItem('ogarioSettings');
                // Keep unrelated persisted settings intact until their normal delayed save.
                var stored: { [key: string]: unknown } | null = settingsWrite.raw === null ? {} : JSON.parse(settingsWrite.raw);
                if (!stored || typeof stored !== 'object' || Array.isArray(stored)) throw new Error('Invalid settings record');
                stored['profileNumber'] = n;
                settingsWrite.text = JSON.stringify(stored);
                tail.push(settingsWrite);
            } catch (e) {
                // A subsequent slider save must not overwrite inaccessible settings.
                if (settingsWrite) this._lmSettingsReadBlocked = true;
                this._lmProfileStorageFailed(); revertCount(); return;
            }
            /** @type {LmProfilePartitionStage} */ var stage: LmProfilePartitionStage = function (next, extra, visibleRaw, extraRaw, extraChanged, hiddenFirst) {
                staged.partition = [next, extra, visibleRaw, extraRaw, extraChanged, hiddenFirst];
                return true;
            };
            if (this._lmFitProfiles(n, undefined, stage) === false) { revertCount(); return; }
            var hid = this._lmHiddenSel;
            if (hid && (this.selectedProfile !== hid.fp || this.selectedOldProfile !== hid.fo)) {
                this._lmHiddenSel = hid = null;
            }
            if (hid && hid.p < n) {
                this.selectedProfile = hid.p;
                if (hid.o < n) {
                    this.selectedOldProfile = hid.o;
                    this._lmHiddenSel = hid = null;
                } else if (!(this.selectedOldProfile >= 0 && this.selectedOldProfile < n && this.selectedOldProfile !== this.selectedProfile)) {
                    this.selectedOldProfile = hid.p;
                }
            }
            var sp = this.selectedProfile, so = this.selectedOldProfile;
            if (!(sp >= 0 && sp < n)) this.selectedProfile = /** @type {ProfileId} the first profile */ ((0) as ProfileId);
            if (!(so >= 0 && so < n)) this.selectedOldProfile = this.selectedProfile;
            if (this.selectedProfile !== sp || this.selectedOldProfile !== so) {
                /* the first cut keeps the selection to come back to */
                this._lmHiddenSel = hid || { p: sp, o: so, fp: 0, fo: 0 };
                this._lmHiddenSel.fp = this.selectedProfile;
                this._lmHiddenSel.fo = this.selectedOldProfile;
            }
            /* the multibox slots follow: P1 / P2 from the selection again (ensureMbSlots), P3 on
             * keep their profile while it is still in the list */
            this.mbSlots = (Array.isArray(this.mbSlots) ? this.mbSlots : []).map(function (v, i) { return i >= 2 && /** @type {number} null compares as 0: an empty slot stays empty */ ((v) as number) >= 0 && /** @type {number} */ ((v) as number) < n ? v : null; });
            var committed = false;
            try {
                this.ensureMbSlots(true);
                if (!slotsOwned) {
                    tail[0].text = JSON.stringify(this.selectedProfile);
                    tail[1].text = JSON.stringify(this.selectedOldProfile);
                    tail[2].text = JSON.stringify(lmMbSlotsPack(this.mbSlots));
                }
                if (staged.partition) committed = this._lmCommitProfilePartition(...staged.partition, tail);
            } finally {
                if (!committed) {
                    profiles.splice(0, profiles.length, ...oldProfiles);
                    this.selectedProfile = oldPair[0];
                    this.selectedOldProfile = oldPair[1];
                    this.mbSlots = oldSlots;
                    if (oldHidden === undefined) delete this._lmHiddenSel;
                    else this._lmHiddenSel = oldHidden;
                    revertCount();
                }
            }
            if (!committed) return;
            /* #254 BGI-R29 / #266 FX-SET-10: the count and the list were stored here, so the gameplay save after it found
             * no change: this transaction hands its stored record before and after to the history (one entry, the count
             * change; recordHistory tells the other sites), and the other sites are told once the whole change is stored
             * (syncPushNow waits 1.2 s and takes one push for a slider drag, also when only the list changed) */
            var lsSync = window.LM && window.LM.settings;
            if (lsSync && typeof lsSync.recordHistory === 'function' && settingsWrite) {
                try {
                    var before: unknown = settingsWrite.raw === null ? {} : JSON.parse(settingsWrite.raw), after: unknown = JSON.parse(settingsWrite.text);
                    if (before && typeof before === 'object' && after && typeof after === 'object') lsSync.recordHistory('ogarioSettings', after, true, before);
                } catch (eH) { }
            }
            if (lsSync && typeof lsSync.syncPushNow === 'function') lsSync.syncPushNow(false);
            var list = $('#skins');
            if (list.length) {
                for (var i = n; i < old; i++) $('#profile-' + i).closest('.skin-box').remove();
                for (var j = old; j < n; j++) {
                    list.append(this._lmProfileBoxHtml(j));
                    this.setSkinPreview(profiles[j].skinURL, 'profile-' + j);
                }
            }
            /* ensureMbSlots (setProfile) compares with these, not with the slots emptied above */
            var previousWas = this._lmMbWas;
            this._lmMbWas = mbWas;
            try { this.setProfile(true); } finally {
                if (previousWas === undefined) delete this._lmMbWas;
                else this._lmMbWas = previousWas;
            }
            /* setProfile -> ensureMbSlots may move selectedOldProfile away from a P1 collision
             * (e.g. 0 === 0 -> 1 or 2); keep the fallback pair aligned so expanding restores hid. */
            if (this._lmHiddenSel) {
                this._lmHiddenSel.fp = this.selectedProfile;
                this._lmHiddenSel.fo = this.selectedOldProfile;
            }
            if (defaultmapsettings.multiBoxShadow) this.setProfileboxShadow();
            this.profiling();
        },
        /* A profile choice (a selection, a slot assignment, an import, the count, the start): the profiles shown, the
         * selected one P1's identity while P1 does not play, then the one allocation of the Multibox slots (with
         * allocated: already made, only published). #253 ROOT-A11-11: showing the profile only reads; the colour
         * picker set here is not the player's pick, so its delayed save (app-ui-bindings.js, changeColor) does not run
         * for it (_lmProfColorQuiet) and showing a profile writes no stored list. */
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
                var quiet = this._lmProfColorQuiet;
                this._lmProfColorQuiet = true;
                try { $('.skin').colorpicker('setValue', profiles[this.selectedProfile].color); } finally { this._lmProfColorQuiet = quiet; }
            }
            /* the profile shown is P1's at once, not only after the next Spectate or Play */
            this._lmProfileIdentity(true);

            $('#skins a').removeClass('selected');
            $('#skins a[data-profile=\'' + this.selectedProfile + '\']').addClass('selected');
            if (typeof this._lmProfileLabels === 'function') this._lmProfileLabels();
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
            /* #240: as many slots as profiles (lmMbSlotCount); a player still playing in a slot above
             * them (the profile count lowered while it plays) keeps its slot and gets a profile as before */
            var hard = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
            var max = typeof lmMbSlotCount === 'function' ? lmMbSlotCount() : hard;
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
            for (i = hard; i > max && !open(i); i--);
            max = i > max ? i : max;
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
            // Profile allocation is already committed. Retire a camera whose
            // consent belonged to the old P1 owner; secondary changes do not
            // affect it. This optional module must not block profile work.
            var camera = window.LmCameraSkins;
            if (camera && typeof camera.ownerChanged === 'function') {
                try { camera.ownerChanged(); } catch (e) { console.warn('[LM] Camera owner:', e); }
            }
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
                for (var i = 0; i < keys.length; i++) before.push((window.lmStore || window.localStorage).getItem(keys[i]));
                for (var i = 0; i < keys.length; i++) {
                    if (before[i] === values[i]) continue;
                    (window.lmStore || window.localStorage).setItem(keys[i], values[i]);
                    written.push(i);
                }
                /* #269: the Multibox slots and the selected pair are kept now, as one step (the store writes in batches) */
                if (written.length && window.lmStore && !window.lmStore.flush()) throw new Error('[LM] The profile selection was not stored.');
                return true;
            } catch (e) {
                for (var j = written.length - 1; j >= 0; j--) {
                    var idx = written[j], raw = before[idx];
                    try {
                        if (raw === null) (window.lmStore || window.localStorage).removeItem(keys[idx]);
                        else (window.lmStore || window.localStorage).setItem(keys[idx], raw);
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
        /* The corner badges P1..Pn of the profile circles (#skins; #240: as many slots as profiles): one
         * on the circle of each slot that has a profile (lmMbProfileIdx, -1 none: an unassigned slot has
         * no badge on any circle), all in the theme's menu main colour (#240, owner 2026-12-14: one
         * colour, not one per slot; the roster, the ring and the minimap keep lmMbSlotColor), in the
         * slot's state (_lmMbSlotState): controlled lm-mb-slot-ctl (a stronger
         * outline), plays (as it is), does not play lm-mb-slot-off (full opacity, dashed). Owner (MB-UI):
         * the separate P1..P6 panel above the circles (GP-13) is gone; the circles and their
         * right-click P1..P6 menu are where a slot is given a profile. */
        updateProfileSlotTags() {
            if (typeof document === 'undefined' || typeof $ !== 'function' || typeof profiles === 'undefined' || !profiles) return;
            var list = $('#skins');
            if (!list || !list.length) return;
            if (!document.getElementById('lm-mb-slot-tag-css')) {
                var css = document.createElement('style');
                css.id = 'lm-mb-slot-tag-css';
                /* #200: the slot menu has the main menu panel's look (ui-kit.js --lm-w-bg) and the Rounded / Square
                 * HUD corners; the slot badges keep their dark backing (a coloured label over a skin picture) */
                if (typeof window.lmUiKit === 'function') window.lmUiKit();
                /* #240 (owner 2026-12-14): one colour for every P badge and slot button, the theme's menu main
                 * colour (Theme > Menu, menuMainColor: --lm-mc), instead of a colour per slot; compact for two
                 * digits (P10..P54), the menu's buttons wrap in rows. The rings, minimap, roster and cells keep
                 * their slot colours (lmMbSlotColor). */
                css.textContent = '.lm-mb-slot-tag{position:absolute;top:3px;right:3px;z-index:3;pointer-events:none;max-width:calc(100% - 6px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 3px;border-radius:var(--lm-radius-s,4px);background:#0c1018;color:var(--lm-mc,#01d9cc);border:1px solid currentColor;font-family:Ubuntu,Arial,sans-serif;font-size:11px;font-weight:700;line-height:1.15;letter-spacing:0;font-variant-numeric:tabular-nums;user-select:none}' +
                    '.lm-mb-slot-menu{position:fixed;z-index:1200;display:flex;flex-wrap:wrap;gap:4px;max-width:min(352px,calc(100vw - 12px));padding:4px 5px;border-radius:var(--lm-radius,6px);background:var(--lm-w-bg,rgba(16,20,28,.96));border:1px solid var(--lm-pc2,rgba(255,255,255,.18));box-shadow:0 4px 12px rgba(0,0,0,.45)}' +
                    '.lm-mb-slot-btn{appearance:none;background:transparent;color:var(--lm-mc,#01d9cc);border:1px solid rgba(255,255,255,.22);border-radius:var(--lm-radius-s,4px);min-width:32px;padding:2px 5px;font-family:Ubuntu,Arial,sans-serif;font-size:11px;font-weight:700;line-height:1.2;font-variant-numeric:tabular-nums;cursor:pointer}' +
                    '.lm-mb-slot-btn:hover,.lm-mb-slot-btn.active{background:rgba(255,255,255,.14);border-color:currentColor}' +
                    /* the three states of a slot (_lmMbSlotState), badges and menu buttons alike */
                    '.lm-mb-slot-off{opacity:1;border-style:dashed}.lm-mb-slot-ctl{border:2px solid currentColor;box-shadow:0 0 5px currentColor}' +
                    '.lm-mb-slot-tag.lm-mb-slot-ctl{padding:0 3px}.lm-mb-slot-btn.lm-mb-slot-ctl{padding:1px 5px}';
                (document.head || document.documentElement).appendChild(css);
            }
            list.find('.lm-mb-slot-tag').remove();
            /* every slot that may have a profile (#240: P1..P54; a slot without one is skipped below) */
            var max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
            var s = Array.isArray(this.mbSlots) ? this.mbSlots : [], app = this;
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
                var slots = byProf[k], st = 0, i;
                for (i = 0; i < slots.length; i++) st = Math.max(st, app._lmMbSlotState(slots[i]));
                var label = slots.map(function (n) { return 'P' + n; }).join('/');
                var $a = $('#profile-' + k);
                if (!$a.length) return;
                var $box = $a.closest('.skin-box');
                if (!$box.length) return;
                var $t = $('<span class="lm-mb-slot-tag"></span>').text(label);
                if (!st) $t.addClass('lm-mb-slot-off');
                else if (st === 2) $t.addClass('lm-mb-slot-ctl');
                $t.appendTo($box);
            });
            this._lmProfileAccBadges();
        },
        /* #240: the account badge, bottom left on every profile circle (the slot badge stays top right): how
         * the profile's Multibox player logs in (spect/mb-login.js lmMbPaccView): G Google, F Facebook, Auto,
         * Guest, and a mark of its state beside the colour (not the colour alone): a check signed in (only
         * when the game server confirmed the login on that player's socket), dots connecting, ! sign-in
         * needed or removed, an arrow a choice that waits for the next login. Its words in the tooltip and
         * the accessible name: the account's name (never the e-mail or an id; under Streamer Mode only the
         * provider) and the player that plays it. A button of its own: its click opens the profile's account
         * menu (app-ui-bindings.js), never a selection of the profile. Updated in place (the keyboard focus
         * stays); nothing when the bank's file is not loaded (LMexpress.html). */
        _lmProfileAccBadges() {
            if (typeof document === 'undefined' || typeof $ !== 'function' || typeof profiles === 'undefined' || !profiles) return;
            var view = typeof window.lmMbPaccView === 'function' ? window.lmMbPaccView as (i: number) => LmMbProfAccView : null;
            var list = $('#skins');
            if (!view || !list || !list.length) return;
            if (!document.getElementById('lm-pacc-css')) {
                var css = document.createElement('style');
                css.id = 'lm-pacc-css';
                css.textContent = '.lm-pacc{position:absolute;left:2px;bottom:2px;z-index:3;display:inline-flex;align-items:center;gap:2px;max-width:calc(100% - 4px);padding:1px 4px;border-radius:var(--lm-radius-s,4px);background:rgba(12,16,24,.84);border:1px solid rgba(255,255,255,.3);color:#e8edf3;font-family:Ubuntu,Arial,sans-serif;font-size:10px;font-weight:700;line-height:1.15;cursor:pointer;user-select:none;-webkit-tap-highlight-color:transparent}' +
                    '.lm-pacc:hover,.lm-pacc:focus-visible{border-color:currentColor;outline:none;box-shadow:0 0 0 2px rgba(255,255,255,.35)}' +
                    '.lm-pacc .fa{font-size:10px}.lm-pacc-dot{width:6px;height:6px;border-radius:50%;background:#7a828c;flex:0 0 auto}' +
                    '.lm-pacc-ok .lm-pacc-dot{background:#3ad16b}.lm-pacc-bad .lm-pacc-dot{background:#ef4b4b}' +
                    '.lm-pacc-off{opacity:.8}.lm-pacc-mark{font-size:9px}';
                (document.head || document.documentElement).appendChild(css);
            }
            var L = function (k: string, a?: unknown[]): string { return String(lmT(k, a)); };
            var isEmpty = function (prof: LmPlayerProfile | undefined): boolean {
                if (typeof lmProfileUnused === 'function') return lmProfileUnused(prof);
                return !!prof && typeof prof === 'object' && (!prof.skinURL || !String(prof.skinURL).trim()) &&
                    (!prof.clanTag || !String(prof.clanTag).trim()) && (!prof.nick || !String(prof.nick).trim() || /^Profile #\d+$/.test(String(prof.nick).trim()));
            };
            for (var i = 0; i < profiles.length; i++) {
                var $a = $('#profile-' + i), $box = $a.length ? $a.closest('.skin-box') : $a;
                if (!$box.length) continue;
                var v = view(i);
                var realm = typeof window.lmMbPaccRealm === 'function' ? window.lmMbPaccRealm() : 'none';
                if (realm === 'none' || (realm !== 'agario' && !v.slot)) {
                    var hiddenBadge = $box.find('.lm-pacc')[0] as HTMLElement | undefined;
                    if (hiddenBadge && hiddenBadge.parentNode) hiddenBadge.parentNode.removeChild(hiddenBadge);
                    continue;
                }
                var bound = typeof window.lmMbPaccGet === 'function' ? !!window.lmMbPaccGet(i) : (v.policy === 'acc' || !!v.wantId);
                // #290: only genuinely unassigned, unused profiles omit the login badge.
                if (!(v.slot >= 1) && !bound && isEmpty(profiles[i])) {
                    var staleBadge = $box.find('.lm-pacc')[0] as HTMLElement | undefined;
                    if (staleBadge && staleBadge.parentNode) staleBadge.parentNode.removeChild(staleBadge);
                    continue;
                }
                var nameOf = window.lmMbPaccName as (a: LmMbAccount | null, p: string) => string;
                var guestNow = (v.slot >= 1 && v.state === 'guest' && !v.acc) || (v.slot !== 1 && v.policy === 'guest');
                var prov = guestNow ? '' : realm !== 'agario' || v.slot === 1 ? v.provider : v.policy === 'acc' ? v.wantProvider : '';
                var letter = prov === 'discord' ? 'D' : (prov === 'google' || prov === 'facebook') ? '' : v.policy === 'guest' || v.slot !== 1 ? L('game2.pacc.guestShort') : L('game2.pacc.autoShort');
                var p1Other = v.slot === 1 && v.policy !== 'auto';
                var tone = v.state === 'held' || v.state === 'reauth' || v.state === 'missing' ? 'bad' : v.state === 'signedIn' && !p1Other && !v.pending && !v.anon ? 'ok' : 'off';
                var mark = tone === 'bad' ? '!' : v.pending ? '↻' : v.state === 'connecting' ? '…' : tone === 'ok' ? '✓' : '';
                var who = realm === 'deltio' && v.policy === 'auto' ? L('lmx.dh.title') : v.slot === 1 ? (v.policy === 'guest' ? L('game2.pacc.guest') : L('game2.pacc.auto'))
                    : v.policy === 'acc' ? nameOf(v.want, v.wantProvider || 'google') : L('game2.pacc.guest');
                var parts = [who];
                if (v.acc && (v.slot === 1 || v.pending)) parts.push(L('game2.pacc.nowAs', [nameOf(v.acc, v.provider || 'google')]));
                if (v.anon) parts.push(L('game2.pacc.st.anon'));
                parts.push((window.lmMbPaccStateText as (s: LmMbProfAccView['state']) => string)(v.state) + (v.slot ? ' (P' + v.slot + ')' : ''));
                if (v.pending) parts.push(L('game2.pacc.st.pending'));
                if (typeof lmMbPaccNeedsClick === 'function' && lmMbPaccNeedsClick(v)) parts.push(L('game2.pacc.reauthTip', [v.wantProvider === 'facebook' ? 'Facebook' : 'Google']));
                var label = L('game2.pacc.badge', [parts.join(' · ')]);
                var el = $box.find('.lm-pacc')[0] as HTMLElement | undefined;
                if (!el) {
                    el = document.createElement('button');
                    el.setAttribute('type', 'button');
                    el.setAttribute('aria-haspopup', 'menu');
                    $box[0].appendChild(el);
                }
                el.className = 'lm-pacc lm-pacc-' + tone;
                el.setAttribute('data-lm-pacc', String(i));
                el.setAttribute('aria-label', label);
                el.title = label;
                var html = (prov === 'google' || prov === 'facebook' ? '<i class="fa fa-' + prov + '" aria-hidden="true"></i>' : '<span>' + _lmG1e(letter) + '</span>') +
                    '<span class="lm-pacc-dot" aria-hidden="true"></span>' + (mark ? '<span class="lm-pacc-mark" aria-hidden="true">' + mark + '</span>' : '');
                if (el.innerHTML !== html) el.innerHTML = html;
            }
        },
        /* Assigns a profile directly to Multibox slot (P1..P6) without cascading other slots;
         * swaps cleanly if another slot already holds that profile. */
        assignMbSlot(slot, value) {
            var idx = parseInt(/** @type {string} parseInt reads a number's text too */ ((value) as string), 10);
            var max = typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6;
            slot = parseInt(/** @type {string} parseInt reads a number's text too */ ((slot) as string), 10);
            if (!(slot >= 1 && slot <= max) || typeof profiles === 'undefined' || !profiles || !(idx >= 0 && idx < profiles.length)) return false;
            /* #253 ROOT-A11-11: one allocation per operation. The slots are reconciled first only in memory (stageOnly),
             * with the looks the players have now (was); the assignment's setProfile commits and publishes once (the
             * players whose profile changed, the target and a swapped holder among them, take their look then: MB-R06).
             * Before, the reconcile also stored and published, and setProfile did both again. An assignment that ends
             * here (nothing to change, refused) commits and publishes the reconcile, as before. */
            var app = this;
            var was = this._lmMbWas || (typeof lmMbPlayers !== 'undefined' && lmMbPlayers && typeof lmMbProfilesNow === 'function' ? lmMbProfilesNow([]) : null);
            var settle = function () { app._lmCommitProfileSelection(); app._lmPublishMbAllocation(was); };
            this.ensureMbSlots(true);
            /** @type {(number | null)[]} */
            var s: (number | null)[] = Array.isArray(this.mbSlots) ? this.mbSlots.slice() : [this.selectedProfile];
            while (s.length < slot) s.push(null);
            if (s[slot - 1] === idx) { settle(); return true; }
            var prev = s[slot - 1];
            var holder = s.indexOf(idx);
            /* GP-13: P1's profile given to a slot without one (the slot controls, the right-click
             * menu): P1 takes the first profile no slot has (ensureMbSlots' rule for a slot without
             * one) instead of none (selectedProfile null); no profile free: refused */
            if (holder === 0 && !(prev != null && prev >= 0 && prev < profiles.length)) {
                for (prev = 0; prev < profiles.length && s.indexOf(prev) !== -1; prev++);
                if (prev >= profiles.length) { settle(); return false; }
            }
            this._lmHiddenSel = null;
            /* P1's profile changes: its edits (and a colour still waiting for its delayed save) go to
             * the outgoing profile first, as an ordinary selection does (_lmPromoteProfile).
             * setPlayerSettings returns while playing, and the delayed save then read the new
             * profile's fields (#146 LM-ORG-11) */
            if ((slot === 1 || holder === 0) && typeof this.saveProfileFields === 'function') this.saveProfileFields();
            if ((slot === 1 || holder === 0) && typeof this.setPlayerSettings === 'function') {
                this.setPlayerSettings();
            }
            if (holder !== -1 && holder !== slot - 1) {
                s[holder] = (prev != null && prev >= 0 && prev < profiles.length) ? prev : null;
            }
            s[slot - 1] = idx;
            this.mbSlots = /** @type {(ProfileId | null)[]} profile indexes (checked above) */ ((s) as (ProfileId | null)[]);
            this.syncFromMbSlots();
            /* MB-R06: a mid-game profile change shows at once: the publish of this one allocation re-applies the
             * profile skin to the existing cells of every player whose profile changed (lmMbProfileLooksAgain: the
             * target slot and a swapped holder) */
            var prevWas = this._lmMbWas;
            this._lmMbWas = was;
            try { this.setProfile(); } finally { this._lmMbWas = prevWas !== undefined ? prevWas : null; }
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
                /* #276 SKIN-R08: only the entries that still hold P1's skin (another player's skin under the name stays) */
                this.clearOwnCustomSkin(ogarcopythelb.nick, typeof ogario !== 'undefined' && ogario ? ogario.playerColor : null, ogarcopythelb.skinURL);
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
            /* #240 (owner, grid order): the most-recent shift covers P1..P6 as before #240; with more
             * profiles it ran over every slot (P1..P54), so clicking through the profiles scattered
             * P7..P15 over the grid (P1 P6 P7 / P13 P5 P8 ...). P7 on are not shifted: a slot that
             * plays keeps its profile, the others that had one get the free profiles in list order
             * (the grid's reading order); a slot without one stays without */
            var max = Math.min(typeof LM_MB_MAX_PLAYERS === 'number' ? LM_MB_MAX_PLAYERS : 6, 6);
            var idx = parseInt(/** @type {string} parseInt reads a number's text too */ ((value) as string), 10);
            if (typeof profiles === 'undefined' || !profiles || !(idx >= 0 && idx < profiles.length)) return false;
            var old = Array.isArray(this.mbSlots) && this.mbSlots.length ? this.mbSlots : [this.selectedProfile, this.selectedOldProfile];
            if (old[0] === idx) {
                return true;
            }
            var nProf = profiles.length;
            /** @param {unknown} p @returns {boolean} */
            var okP = function (p: unknown): p is ProfileId { return typeof p === 'number' && p % 1 === 0 && p >= 0 && p < nProf; };
            /** @type {(ProfileId | null)[]} */
            var out: (ProfileId | null)[] = [/** @type {ProfileId} checked: 0 <= idx < profiles.length */ ((idx) as ProfileId)];
            for (var i = 0; i < old.length && out.length < max; i++) {
                var p = old[i];
                if (okP(p) && out.indexOf(p) === -1) out.push(p);
            }
            if (old.length > max) {
                var reg = typeof lmMbPlayers !== 'undefined' && lmMbPlayers ? lmMbPlayers : null;
                /** @param {number} sl @returns {boolean} a unit plays slot sl or is being made for it */
                var playing = function (sl: number): boolean { return !!reg && !!((reg.get && reg.get(sl)) || (reg.reserved && reg.reserved[sl])); };
                while (out.length < max) out.push(null);
                /* first the playing slots keep theirs (not one P1..P6 now has), then the others are dealt */
                var deal: number[] = [];
                for (i = max; i < old.length; i++) {
                    var q = old[i];
                    out[i] = null;
                    if (playing(i + 1) && okP(q) && out.indexOf(q) === -1) out[i] = q;
                    else if (okP(q) || playing(i + 1)) deal.push(i);
                }
                var free = 0;
                for (var d = 0; d < deal.length; d++) {
                    while (free < nProf && out.indexOf(/** @type {ProfileId} */ ((free) as ProfileId)) !== -1) free++;
                    if (free >= nProf) break;
                    out[deal[d]!] = /** @type {ProfileId} checked: free < profiles.length */ ((free) as ProfileId);
                }
                for (var last = out.length; last > 1 && out[last - 1] == null; last--);
                out.length = last;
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
            var askSeq = this._lmMbAskSeq = (this._lmMbAskSeq || 0) + 1;
            var wasOpen = typeof this._lmMenuVisibleNow === 'function' ? this._lmMenuVisibleNow() : (typeof $ === 'function' && $('#overlays').is(':visible'));
            if (typeof this.showMenu === 'function') this.showMenu();
            var askLm = typeof legendmod !== 'undefined' ? legendmod : (typeof window !== 'undefined' ? window.legendmod : null);
            this._lmMbAskOwner = {
                seq: askSeq,
                wasOpen: !!wasOpen,
                menuRev: this._lmMenuRev || 0,
                connSeq: askLm ? (askLm._connectSeq || 0) : 0,
                life: askLm ? (askLm._lmLife || 0) : 0
            };
            if (typeof toastr === 'undefined' || !toastr || typeof toastr.info !== 'function') return;
            msg = _lmG1tag('game2.tag.multibox', k < n ? 'game1.hud.mbAskPick' : 'game1.hud.mbAskNone', [slot]);
            if (k >= n) {
                msg += '<br>' + (n < this._lmProfileCountMax() ? '<button type="button" class="btn btn-xs lm-mb-ask-new" style="margin:4px 4px 0 0;padding:0 6px;color:inherit;background:rgba(255,255,255,.2);border:1px solid rgba(255,255,255,.4);">' +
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
                    if (m >= app._lmProfileCountMax()) return;
                    lmSettingSet('profileNumber', m + 1, 'add player');
                    app._lmSliderShow('profileNumber', m + 1, true);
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
                    if (app._lmMbAskToast !== note || app._lmMbAskSeq !== askSeq) return;
                    app._lmMbAskSlot = 0;
                    app._lmMbAskMenu = false;
                    app._lmMbAskOwner = null;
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
            var owner = this._lmMbAskOwner;
            const note = this._lmMbAskToast;
            this._lmMbAskSlot = 0;
            this._lmMbAskMenu = false;
            this._lmMbAskOwner = null;
            this._lmMbAskToast = null;
            if (typeof $ === 'function' && typeof document !== 'undefined') $(document).off('click.lmMbAsk');
            if (note && typeof toastr !== 'undefined' && toastr && typeof toastr.clear === 'function') toastr.clear(note);
            if (!open) return;
            var unit = this.mbAddPlayer();
            /* only for a player that opened, while the main player still plays AND this request still owns
             * the menu (not previously open, manually reopened, or superseded across life/connection) (#146 LM-B45 / RA-03-02) */
            var curLm = typeof legendmod !== 'undefined' ? legendmod : (typeof window !== 'undefined' ? window.legendmod : null);
            var ownerOk = !owner || (!owner.wasOpen && (this._lmMenuRev || 0) === owner.menuRev &&
                (!curLm || ((curLm._connectSeq || 0) === owner.connSeq && (curLm._lmLife || 0) === owner.life)));
            if (menu && ownerOk && unit && typeof ogario !== 'undefined' && ogario && ogario.play && typeof this.hideMenu === 'function') this.hideMenu();
        }
    });
    window._lmCore_app_profiles = true;
})();
