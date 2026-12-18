// @ts-check
/* hotkeys-setup.js — Hotkeys configuration, key capture UI, and persistence.
 * Extracted from LMexpress/engine/ogario.v4.js (L89408-L90081).
 */
(function () {
    var application = window.application;
    /** @type {LmHotkeysSetup} the members below and the fields input-handlers.js adds (input.d.ts) */
    var hotkeysSetup: LmHotkeysSetup = window.hotkeysSetup;
    window._lmMergeDescriptors(hotkeysSetup, {
        lastPressedKey: '',
        lastKeyId: '',
        _lmSaveT: null,
        _lmSaveFailed: false,
        _lmPadDirty: false,
        /* true until loadHotkeys reads the stored hotkeys and chat commands: a save before that wrote
         * the defaults over them, so it is refused (as when they could not be read) */
        _lmHotkeysLoadPending: true,
        defaultMessageKey: 'ENTER',
        /* F8 does not overlap Double Split (Q) or any other shipped default. */
        defaultFreeSpectateKey: 'F8',
        inputClassName: 'custom-key-in form-control input-sm',
        loadDefaultHotkeys() {
            hotkeys = {};
            for (const command in hotkeysCommand) {
                /* commands without a default key get none (the last of them was put on the key '') */
                if (hotkeysCommand.hasOwnProperty(command) && hotkeysCommand[command].defaultKey) {
                    hotkeys[hotkeysCommand[command].defaultKey] = command;
                }
            }
            hotkeys['spec-messageKey'] = this.defaultMessageKey;
            /* Compatibility only: the executing key is F8 -> hk-freeSpectate. */
            hotkeys['spec-freeSpectate'] = this.defaultFreeSpectateKey;
            /*for (var t in hotkeys = {}, hotkeysCommand) hotkeysCommand.hasOwnProperty(t) && (hotkeys[hotkeysCommand[t].defaultKey] = t);
            hotkeys['spec-messageKey'] = this.defaultMessageKey;*/
        },
        loadHotkeys() {
            this._lmHotkeysLoadPending = false;
            var storedHotkeys: Record<string, string> | null = null, known: unknown = null;
            /* #212 review: the texts this load reads, what a save compares with (no second read) */
            var hkRead: { raw: string | null } = { raw: null }, cmdRead: { raw: string | null } = { raw: null };
            try { storedHotkeys = readLocalStorageJSON('ogarioHotkeys', null, true, hkRead); }
            catch (e) { this._lmHotkeysReadBlocked = true; }
            try { known = readLocalStorageJSON('ogarioHotkeysKnown', null, true); }
            catch (e) { this._lmHotkeysReadBlocked = true; }

            if (
                storedHotkeys &&
                typeof storedHotkeys === 'object' &&
                !Array.isArray(storedHotkeys)
            ) {
                hotkeys = storedHotkeys;
                /* commands merged into others or removed: their keys go to the new command or are
                 * free again (lmRenameOldHotkeys) */
                lmRenameOldHotkeys(hotkeys);
                this.migrateBrowserSpecificHotkeys();
                if (!this._lmHotkeysReadBlocked) this.addMissingDefaultHotkeys(known);
                this.syncMessageKey();
            } else {
                /* #212: JSON that is no hotkey map (the defaults replace it at the next save): one raw copy first */
                if (storedHotkeys !== null) { try { window.lmUtil.lsKeepBroken('ogarioHotkeys', (window.lmStore || window.localStorage).getItem('ogarioHotkeys')); } catch (eKeep) { } }
                this.loadDefaultHotkeys();
            }
            /* the old mouse button settings (also those of an import) */
            this.migrateMouseControls();

            var storedCommands: Record<string, string> | null = null;
            try { storedCommands = readLocalStorageJSON('ogarioCommands', null, true, cmdRead); }
            catch (e) { this._lmCommandsReadBlocked = true; }

            /* #212: the stored hotkeys and this tab's map as read: what a save compares with (lmBagText) */
            if (!this._lmHotkeysReadBlocked && typeof lmBagNote === 'function') lmBagNote('ogarioHotkeys', hkRead.raw, this._lmHotkeyRows(hotkeys));
            if (
                storedCommands &&
                typeof storedCommands === 'object' &&
                !Array.isArray(storedCommands)
            ) {
                this._lmCommandsMerge(storedCommands);
            } else if (storedCommands !== null) {
                /* #212: JSON that is no command map (the defaults replace it at the next save): one raw copy first */
                try { window.lmUtil.lsKeepBroken('ogarioCommands', (window.lmStore || window.localStorage).getItem('ogarioCommands')); } catch (eKeep) { }
            }
            /* #212: the stored chat commands and this tab's as read: what saveCommands compares with (lmBagText); a
             * stored command this version does not know (a newer version's) is written back as it is */
            if (!this._lmCommandsReadBlocked && typeof lmBagLoad === 'function') {
                lmBagLoad('ogarioCommands', cmdRead.raw, lmBagRows(chatCommand), storedCommands && typeof storedCommands === 'object' && !Array.isArray(storedCommands) ? storedCommands : null);
            }
            /* A prior release allowed spec-freeSpectate to overlap Q/another action and
             * handled it at window.onkeydown. Convert that preference into one ordinary
             * command without stealing an existing gameplay key. A cleared old choice stays
             * cleared, while a conflict falls back to unused F8 (or remains unbound).
             * Save after the bag baseline so the merge recognizes the migrated row. */
            var legacy = !Array.isArray(known) || known.indexOf('hk-freeSpectate') === -1;
            if (this.normalizeFreeSpectate(legacy) && !this._lmHotkeysReadBlocked) this.queueSave();
        },
        /*
         * getPressedKey() used to store '-' and ';' as the raw
         * String.fromCharCode(keyCode), which differs per browser
         * ('\u00BD' / '\u00AD' for '-', '\u00BA' for ';'). Rename those keys.
         */
        /* The stored chat commands (the load above, an import: app-menu.js _lmImportCommandsLive) merged into the
         * defaults: commands added after the last save (comm31-comm50) were undefined, shown as "undefined" and
         * sendCommand threw on them. A command saved as the text "undefined" (old saves wrote a missing command so)
         * keeps its default: hud-fixes.js hid rows 15-30 of the Hotkeys window for it after the fact (#266 FX-UI-03). */
        _lmCommandsMerge(stored) {
            for (var commId in stored) {
                var v = stored[commId];
                if (Object.prototype.hasOwnProperty.call(stored, commId) && Object.prototype.hasOwnProperty.call(chatCommand, commId) && typeof v === 'string' && v !== 'undefined') {
                    chatCommand[commId] = v;
                }
            }
        },
        /* One physical key -> one command. The spec-freeSpectate field is a legacy
         * compatibility mirror, not a second dispatched hotkey. Old saved aliases have
         * priority only during upgrade/import, before hk-freeSpectate existed.
         * Do not take a key another command owns, even if an old alias asks for it. */
        normalizeFreeSpectate(legacy?: boolean): boolean {
            if (!hotkeys || typeof hotkeys !== 'object') return false;
            var before = JSON.stringify(hotkeys);
            var own = function (k: string) { return Object.prototype.hasOwnProperty.call(hotkeys, k); };
            var prior = own('spec-freeSpectate') && typeof hotkeys['spec-freeSpectate'] === 'string'
                ? hotkeys['spec-freeSpectate'] : null;
            var current = Object.keys(hotkeys).filter(function (k) { return k !== 'spec-freeSpectate' && hotkeys[k] === 'hk-freeSpectate'; });
            var wanted = legacy && prior !== null ? prior : (current[0] || '');
            if (legacy && prior === null && !current.length) wanted = this.defaultFreeSpectateKey;
            /* The former row accepted only unmodified keyboard keys. Preserve that
             * contract; a corrupt import must not reserve mouse or browser shortcuts. */
            if (wanted && (this.isMouseKey(wanted) || /^(CTRL|ALT|META)(\+|$)/.test(wanted))) wanted = '';
            if (wanted && own(wanted) && hotkeys[wanted] !== 'hk-freeSpectate') {
                wanted = !own(this.defaultFreeSpectateKey) ? this.defaultFreeSpectateKey : '';
            }
            /* A modern binding left alone must keep its original insertion order:
             * lmBagText fast-path compares JSON bytes to avoid needless writes. */
            if (!(current.length === 1 && current[0] === wanted)) {
                current.forEach(function (k) { delete hotkeys[k]; });
                if (wanted) hotkeys[wanted] = 'hk-freeSpectate';
            }
            hotkeys['spec-freeSpectate'] = wanted;
            return JSON.stringify(hotkeys) !== before;
        },
        migrateBrowserSpecificHotkeys() {
            /** @type {Record<string, string>} */
            var map: Record<string, string> = { '\u00BD': '-', '\u00AD': '-', '\u00BA': ';' };
            /* raw String.fromCharCode names of numpad, F keys and punctuation; renamed
             * only as a whole key name (optionally CTRL+/ALT+), letters are upper case */
            /** @type {Record<string, string>} */
            var named: Record<string, string> = {
                '`': 'NUM0', 'a': 'NUM1', 'b': 'NUM2', 'c': 'NUM3', 'd': 'NUM4', 'e': 'NUM5',
                'f': 'NUM6', 'g': 'NUM7', 'h': 'NUM8', 'i': 'NUM9', 'j': 'NUM*', 'n': 'NUM.', 'o': 'NUM/',
                'p': 'F1', 'q': 'F2', 'r': 'F3', 's': 'F4', 't': 'F5', 'u': 'F6', 'v': 'F7', 'w': 'F8',
                'x': 'F9', 'y': 'F10', 'z': 'F11', '{': 'F12',
                '\u00BC': ',', '\u00BE': '.', '\u00BF': '/', '\u00DB': '[', '\u00DC': '\\', '\u00DD': ']', '\u00DE': "'",
                '!': 'PGUP', '"': 'PGDN', '#': 'END', '$': 'HOME',
                '\u0013': 'PAUSE', '\u0014': 'CAPSLOCK', '\u0090': 'NUMLOCK', '\u0091': 'SCROLLLOCK',
                '|': 'F13', '}': 'F14', '~': 'F15', '\u007F': 'F16', '\u0080': 'F17', '\u0081': 'F18',
                '\u0082': 'F19', '\u0083': 'F20', '\u0084': 'F21', '\u0085': 'F22', '\u0086': 'F23', '\u0087': 'F24'
            };
            var rename = /** @param {string} name @returns {string | null} */ function (name: string): string | null {
                var last = name.charAt(name.length - 1);
                var prefix = name.slice(0, -1);
                if (map.hasOwnProperty(last)) return prefix + map[last];
                if (named.hasOwnProperty(last) && (prefix === '' || prefix === 'CTRL+' || prefix === 'ALT+')) return prefix + named[last];
                return null;
            };
            /* Numpad + and - were stored as 'k' and 'm' (real letters are upper case);
             * they are now '+' and '-'. The user's numpad binding wins over an untouched
             * default on '+' / '-' (no command has one now); otherwise the old binding
             * was dropped and the default ran instead of it. */
            /** @type {Record<string, string>} */
            var numpadOld: Record<string, string> = { 'k': '+', 'm': '-' };
            var keys = Object.keys(hotkeys);
            for (var i = 0; i < keys.length; i++) {
                var oldKey = keys[i];
                if (oldKey === 'spec-messageKey' || oldKey === 'spec-freeSpectate') continue;
                var npLast = oldKey.charAt(oldKey.length - 1);
                var npPrefix = oldKey.slice(0, -1);
                if (numpadOld.hasOwnProperty(npLast) && (npPrefix === '' || npPrefix === 'CTRL+' || npPrefix === 'ALT+')) {
                    var npTarget = npPrefix + numpadOld[npLast];
                    var npOccupant = hotkeys[npTarget];
                    var npOccupantIsDefault = !!(npOccupant && hotkeysCommand[npOccupant] &&
                        hotkeysCommand[npOccupant].defaultKey === npTarget);
                    if (!Object.prototype.hasOwnProperty.call(hotkeys, npTarget) || npOccupantIsDefault) {
                        hotkeys[npTarget] = hotkeys[oldKey];
                    }
                    delete hotkeys[oldKey];
                    continue;
                }
                var newKey = rename(oldKey);
                if (newKey === null) continue;
                if (!Object.prototype.hasOwnProperty.call(hotkeys, newKey)) hotkeys[newKey] = hotkeys[oldKey];
                delete hotkeys[oldKey];
            }
            var msgKey = hotkeys['spec-messageKey'];
            if (typeof msgKey === 'string' && msgKey && rename(msgKey) !== null) {
                hotkeys['spec-messageKey'] = /** @type {string} */ ((rename(msgKey)) as string); /* cast: not null, checked above */
            }
        },
        /*
         * Stored hotkeys replace the defaults wholesale, so commands added
         * after the user last saved had no key. Give such commands their
         * default key when that key is still free. Commands that existed at
         * the last save (ogarioHotkeysKnown) and have no key were unbound on
         * purpose and stay unbound. Without a known list (saved before it
         * existed) an unbound command cannot be told from a new one, so
         * record the current commands and bind nothing this time.
         */
        /** @param {unknown} [known] */
        addMissingDefaultHotkeys(known?: unknown) {
            if (this._lmHotkeysReadBlocked) return;
            if (known === undefined) {
                try { known = readLocalStorageJSON('ogarioHotkeysKnown', null, true); }
                catch (e) { this._lmHotkeysReadBlocked = true; return; }
            }
            /* #233: Esc closed the windows before "Close window" was a command: a map saved without it gets
             * Esc, also one older than the known list, and also when an old map has Esc on another command
             * (Esc always opened the menu, that command never ran on it) */
            var closeCmd = 'hk-closeWindow', closeBound = false;
            for (var ck in hotkeys) if (Object.prototype.hasOwnProperty.call(hotkeys, ck) && hotkeys[ck] === closeCmd) closeBound = true;
            var closeAdded = !!hotkeysCommand[closeCmd] && !closeBound && !(Array.isArray(known) && known.indexOf(closeCmd) !== -1);
            if (closeAdded) hotkeys['ESC'] = closeCmd;
            if (!Array.isArray(known)) {
                /* #301: the versioned owner saves both sections together after load. */
                if (window.lmStore && typeof window.lmStore.syncV2Snapshot === 'function' && window.lmStoreRules && window.lmStoreRules.syncV2 && window.LM && window.LM.settings && window.LM.settings.syncV2SaveBindings) { this.queueSave(); return; }
                try {
                    /* not the command given Esc only here (not saved yet): unbound in the next load's list, it would stay unbound */
                    (window.lmStore || window.localStorage).setItem('ogarioHotkeysKnown', JSON.stringify(Object.keys(hotkeysCommand).filter(function (c) { return !(closeAdded && c === closeCmd); })));
                } catch (eKnown) { }
                return;
            }
            /** @type {Record<string, boolean>} command id -> it has a key */
            var bound: Record<string, boolean> = Object.create(null);
            for (var key in hotkeys) {
                if (Object.prototype.hasOwnProperty.call(hotkeys, key) && key !== 'spec-messageKey' && key !== 'spec-freeSpectate') bound[hotkeys[key]] = true;
            }
            for (var command in hotkeysCommand) {
                if (!Object.prototype.hasOwnProperty.call(hotkeysCommand, command) || bound[command]) continue;
                if (known.indexOf(command) !== -1) continue;
                var defaultKey = hotkeysCommand[command] && hotkeysCommand[command].defaultKey;
                if (defaultKey && !Object.prototype.hasOwnProperty.call(hotkeys, defaultKey)) {
                    hotkeys[defaultKey] = command;
                }
            }
        },
        /*
         * The old "Mouse control" settings (a switch and a command list per button) are gone:
         * mouse buttons are keys of the Hotkeys window. Each switch that is on becomes its
         * button on its command's row, once: the switch is then turned off and saved, so this
         * runs again only when settings bring one back on (an older import or profile). A stored
         * command that no longer exists gets what the button then did (split for the left and
         * right button, multibox swap for the wheel). A button another command had (the wheel:
         * quick chat 10 by default) goes to the old setting, which is what it did while the
         * switch was on.
         * Returns how many buttons were bound.
         */
        migrateMouseControls() {
            /* the notes of moved buttons were for the removed conflict list */
            try { window.localStorage.removeItem('lmHkMouseMoved'); } catch (eN) { }
            /* cast: null only before the settings load, and the !s return below comes before the
             * callbacks that read s */
            var s = /** @type {LmSettingsValues} */ ((typeof defaultmapsettings === 'object' ? defaultmapsettings : null) as LmSettingsValues);
            if (!s || !hotkeys || typeof hotkeys !== 'object') return 0;
            /** @type {LmOldMouseControl[]} */
            var old: LmOldMouseControl[] = [['mouseSplit', 'leftClick', 1, 'hk-split'], ['mouseFeed', 'rightClick', 3, 'hk-split'], ['mouseWheelClick', 'middleClick', 2, 'hk-multiboxswap'], ['mouseCommand4', 'mouse4Click', 4, ''], ['mouseCommand5', 'mouse5Click', 5, '']];
            var on = old.filter(function (m) { return s[m[0]] === true; });
            if (!on.length) return 0;
            var setup = this, bound = 0;
            var exists = /** @param {unknown} c @returns {boolean} */ function (c: unknown): boolean { return typeof c === 'string' && hotkeysCommand.hasOwnProperty(c) && !!hotkeysCommand[c] && typeof hotkeysCommand[c].keyDown === 'function'; };
            on.forEach(function (m) {
                var cmd = exists(s[m[1]]) ? s[m[1]] : m[3];
                if (!exists(cmd)) return;
                var key = setup.mouseKey(m[2]);
                if (hotkeys[key] === cmd) return;
                hotkeys[key] = cmd;
                bound++;
            });
            this.syncMessageKey();
            if (this._lmHotkeysReadBlocked || (window.application && application._lmSettingsReadBlocked) || !this._lmCommitBindings()) return bound;
            /* a migration and its rollback: repairs of the one validated write (#232 ARCH-01) */
            var put = function (k: LmOldMouseControl[0], v: boolean) { if (typeof lmSettingWrite === 'function') lmSettingWrite(k, v, 'repair'); else s[k] = v; };
            on.forEach(function (m) { put(m[0], false); });
            try {
                if (window.application && typeof application.saveSettings === 'function' && application.saveSettings(s, 'ogarioSettings') === false) throw new Error('Settings persistence blocked');
            } catch (e) {
                on.forEach(function (m) { put(m[0], true); });
                /* the refused save had announced them off (settingsChange): announce them on again */
                try { lmSettingsCommit(lmSettingsUserView()); } catch (eC) { }
                return bound;
            }
            if (bound && window.toastr) {
                setTimeout(function () {
                    try { toastr.info(lmT('pkg.mb.migrated', [bound])); } catch (e) { }
                }, 4000);
            }
            return bound;
        },
        /* false when the storage is full or blocked: Save said nothing, threw and the keys were
         * lost on the next load; now it says so and the window stays open (the keys work until then) */
        /* The binding map and known-command inventory describe the same revision. */
        _lmCommitBindings() {
            if (this._lmHotkeysReadBlocked || this._lmHotkeysLoadPending) return false;
            var keys = ['ogarioHotkeys', 'ogarioHotkeysKnown'];
            var values = [JSON.stringify(hotkeys), JSON.stringify(Object.keys(hotkeysCommand))];
            /** @type {(string | null)[]} */ var before: (string | null)[] = [];
            /** @type {number[]} */ var written: number[] = [];
            /* #212: the rows (commands) another tab changed stay (map-settings.js lmBagText, _lmHotkeyMerge) */
            var setup = this, bag = typeof lmBagText === 'function', rows = bag ? this._lmHotkeyRows(hotkeys) : null, w: LmBagWrite | null = null;
            try {
                var v2 = window.lmStore && typeof window.lmStore.syncV2Snapshot === 'function' && window.lmStoreRules && window.lmStoreRules.syncV2 && window.LM && window.LM.settings && window.LM.settings.syncV2SaveBindings;
                if (v2 && rows) {
                    var result = v2(hotkeys, rows, Object.keys(hotkeysCommand), (stored, seen, knownRaw) => setup._lmHotkeyMerge(stored, seen, rows!, knownRaw));
                    if (!result) return false;
                    if (result.before[0] !== result.values[0] || result.before[1] !== result.values[1]) lmBagHistory('ogarioHotkeys', result.write, hotkeys);
                    lmBagNote('ogarioHotkeys', result.values[0], rows, result.write.kept, null);
                    return true;
                }
                keys.forEach(function (k) { before.push((window.lmStore || window.localStorage).getItem(k)); });
                if (bag && rows) {
                    var hkRows = rows;
                    w = lmBagText('ogarioHotkeys', before[0], hotkeys, hkRows, function (stored, seen) { return setup._lmHotkeyMerge(stored, seen, hkRows, before[1]); });
                    if (w.text !== null) values[0] = w.text;
                }
                for (var i = 0; i < keys.length; i++) {
                    if (before[i] === values[i]) continue;
                    (window.lmStore || window.localStorage).setItem(keys[i], values[i]);
                    written.push(i);
                }
                /* #269: Save says whether the keys were kept (the store writes in batches) */
                if (written.length && window.lmStore && !window.lmStore.flush()) throw new Error('[LM] The hotkeys were not stored.');
                if (written.length && window.LM && window.LM.settings && typeof window.LM.settings.recordHistory === 'function') {
                    /* #212 review: what was written (a merge: from the stored copy it went over) */
                    if (w && w.text !== null && written.indexOf(0) >= 0) lmBagHistory('ogarioHotkeys', w, hotkeys);
                    else window.LM.settings.recordHistory('ogarioHotkeys', hotkeys, true);
                }
                if (w && rows) lmBagNote('ogarioHotkeys', values[0], rows, w.kept, null);
                return true;
            } catch (e) {
                if (before.length !== keys.length) this._lmHotkeysReadBlocked = true;
                for (var j = written.length - 1; j >= 0; j--) {
                    var idx = written[j];
                    try {
                        /* #212 review: only this save's own text goes back (a key that holds anything else now is left) */
                        if ((window.lmStore || window.localStorage).getItem(keys[idx]) !== values[idx]) continue;
                        if (before[idx] === null) (window.lmStore || window.localStorage).removeItem(keys[idx]);
                        else (window.lmStore || window.localStorage).setItem(keys[idx], /** @type {string} */ ((before[idx]) as string));
                    } catch (eR) { this._lmHotkeysReadBlocked = true; console.error('[LM] Hotkey rollback incomplete.'); }
                }
                return false;
            }
        },
        /* #212: the hotkeys' rows: each command's keys (sorted) and the Free Spectate legacy mirror; the chat
         * key (spec-messageKey) follows hk-chatMessage (syncMessageKey), so it has none */
        _lmHotkeyRows(map) {
            var lists = Object.create(null) as Record<string, string[]>, rows = Object.create(null) as Record<string, string>;
            for (var k in map) {
                if (!Object.prototype.hasOwnProperty.call(map, k) || k === 'spec-messageKey') continue;
                if (k === 'spec-freeSpectate') { rows['=' + k] = JSON.stringify(map[k]); continue; }
                var c = 'c:' + map[k];
                (lists[c] || (lists[c] = [])).push(k);
            }
            for (var r in lists) rows[r] = JSON.stringify(lists[r].sort());
            return rows;
        },
        /* #212: the stored hotkeys with this tab's changed commands put over them: such a command
         * has this tab's keys only, and a key it took leaves the stored command that had it (the last
         * tab to bind a key wins it, as setHotkey moves it). A command the store's writer did not know
         * (an older version: not in its ogarioHotkeysKnown) keeps this tab's keys where they are free.
         * Gone or damaged: this tab's map, as before. */
        _lmHotkeyMerge(stored, seen, rows, knownRaw) {
            if (!stored || !Object.keys(stored).length) return { text: JSON.stringify(hotkeys), kept: false, gone: null };
            var own = function (o: object, k: string) { return Object.prototype.hasOwnProperty.call(o, k); };
            /* a row this tab changed, or every row after an explicit Reset (lmBagTouch) */
            var changed = function (r: string) { return lmBagMine(seen, rows, r); };
            var known: unknown = null;
            try { known = knownRaw === null ? null : JSON.parse(knownRaw); } catch (e) { known = null; }
            var out = Object.create(null) as Record<string, string>, taken = Object.create(null) as Record<string, true>, k: string, c: unknown;
            for (k in hotkeys) if (own(hotkeys, k) && k !== 'spec-messageKey' && k !== 'spec-freeSpectate' && changed('c:' + hotkeys[k])) taken[k] = true;
            for (k in stored) {
                if (!own(stored, k) || k === 'spec-messageKey') continue;
                c = stored[k];
                if (typeof c !== 'string') continue;
                if (k === 'spec-freeSpectate') { if (!changed('=' + k)) out[k] = c; continue; }
                if (!changed('c:' + c) && !taken[k]) out[k] = c;
            }
            for (k in hotkeys) {
                if (!own(hotkeys, k) || k === 'spec-messageKey') continue;
                c = hotkeys[k];
                if (k === 'spec-freeSpectate') { if (changed('=' + k) || !own(stored, k)) out[k] = hotkeys[k]; continue; }
                if (changed('c:' + c) || (Array.isArray(known) && known.indexOf(c) === -1 && !own(out, k))) out[k] = hotkeys[k];
            }
            var msgKey = '';
            for (k in out) {
                if (k !== 'spec-freeSpectate' && out[k] === 'hk-chatMessage' && !this.isMouseKey(k)) { msgKey = k; break; }
            }
            out['spec-messageKey'] = msgKey;
            var mine = this._lmHotkeyRows(out), kept = false, r: string;
            for (r in mine) if (mine[r] !== rows[r]) kept = true;
            for (r in rows) if (!own(mine, r)) kept = true;
            /* Other tabs can change command bindings while this tab changes another.
             * Keep the old-version mirror equal to the surviving canonical binding. */
            out['spec-freeSpectate'] = Object.keys(out).filter(function (k) { return k !== 'spec-freeSpectate' && out[k] === 'hk-freeSpectate'; })[0] || '';
            /* An unchanged map keeps its original serialized order. The merge's
             * command-row loop may append F8 after the compatibility fields,
             * despite identical bindings. Do not rewrite storage on every Save. */
            if (Object.keys(out).length === Object.keys(stored).length &&
                Object.keys(out).every(function (key) { return own(stored, key) && stored[key] === out[key]; })) {
                return { text: JSON.stringify(stored), kept: kept, gone: null };
            }
            return { text: JSON.stringify(out), kept: kept, gone: null };
        },
        saveHotkeys() {
            var saved = this._lmCommitBindings();
            try { this.saveCommands(); } catch (eCmd) { saved = false; }
            /* the gamepad buttons bound in this window (LMexpress/engine/gamepad.js keeps them), only after a
             * pad change here: every key change saves, and the map in memory went over the buttons
             * an import had just written (they take effect at the next load). Their own record
             * (lmGamepad): committed also when the keys or the chat commands were refused */
            var padSaved = true;
            var gp = this.pad();
            if (gp && this._lmPadDirty) {
                if (gp.commit() === false) padSaved = false;
                else this._lmPadDirty = false;
            }
            if (!saved) {
                var readBlocked = this._lmHotkeysReadBlocked || this._lmCommandsReadBlocked;
                if (window.toastr && (!this._lmSaveFailed || !readBlocked)) toastr.error(lmT(readBlocked ? 'game1.storage.hotkeysPaused' : 'modules.smalltools.storageFull'));
                return false;
            }
            if (!padSaved) {
                if (window.toastr) toastr.error(lmT('modules.smalltools.storageFull'));
                return false;
            }
            return true;
        },
        /* every change in the Hotkeys tab is saved shortly after it, like the Theme tab, so the
         * tab has no Save button; the keys work at once, leaving the tab or the page saves a
         * change still waiting (or one the full storage refused, which said so) */
        queueSave() {
            var setup = this;
            /* cast: clearTimeout(null) does nothing (the DOM types take undefined only) */
            clearTimeout(/** @type {number | undefined} */ ((this._lmSaveT) as number | undefined));
            this._lmSaveT = setTimeout(function () { setup._lmSaveT = null; setup._lmSaveFailed = !setup.saveHotkeys(); }, 600);
        },
        flushSave() {
            if (!this._lmSaveT && !this._lmSaveFailed) return;
            clearTimeout(/** @type {number | undefined} */ ((this._lmSaveT) as number | undefined)); /* null: nothing to clear */
            this._lmSaveT = null;
            this._lmSaveFailed = !this.saveHotkeys();
        },
        saveCommands() {
            /* #301: a refused read or failed import UI refresh must not
             * copy stale input boxes over the current live commands. */
            if (this._lmCommandsReadBlocked || this._lmHotkeysLoadPending) throw new Error('Chat command storage was not read');
            defineChatCommand();
            $('#hotkeys .command-in').each(/** @this {HTMLInputElement} */ function (this: HTMLInputElement) {
                var element = $(this);
                var id = element.attr('id');
                if (chatCommand.hasOwnProperty(id)) {
                    chatCommand[id] = element.val()
                }
            });
            var _prevCmds: string | null = null, _nextCmds: string | null;
            if (typeof lmBagText === 'function') {
                /* #212: the commands another tab changed stay (map-settings.js lmBagText); a refused read
                 * or write throws and notes nothing */
                var _cmdRows = lmBagRows(chatCommand), v2 = window.lmStore && typeof window.lmStore.syncV2Snapshot === 'function' && window.lmStoreRules && window.lmStoreRules.syncV2 && window.LM && window.LM.settings && window.LM.settings.syncV2SaveCommands;
                var _cmdW: LmBagWrite;
                if (v2) {
                    var result = v2(chatCommand, _cmdRows);
                    if (!result) throw new Error('[LM] Versioned command save refused.');
                    _prevCmds = result.before; _cmdW = result.write;
                } else {
                    _prevCmds = (window.lmStore || window.localStorage).getItem('ogarioCommands');
                    _cmdW = lmBagText('ogarioCommands', _prevCmds, chatCommand, _cmdRows);
                    if (_cmdW.text !== null) (window.lmStore || window.localStorage).setItem('ogarioCommands', _cmdW.text);
                }
                _nextCmds = _cmdW.text;
                lmBagNote('ogarioCommands', _nextCmds, _cmdRows, _cmdW.kept, _cmdW.gone, _cmdW.extra);
            } else {
                try { _prevCmds = (window.lmStore || window.localStorage).getItem('ogarioCommands'); } catch (eGet) { }
                _nextCmds = JSON.stringify(chatCommand);
                (window.lmStore || window.localStorage).setItem('ogarioCommands', _nextCmds);
            }
            if (_nextCmds !== null && _prevCmds !== _nextCmds &&window.LM && window.LM.settings && typeof window.LM.settings.syncPushNow === 'function') {
                window.LM.settings.syncPushNow(false);
            }
        },
        resetHotkeys() {
            this.loadDefaultHotkeys();
            /* #212 review: the Reset replaces every binding: the next save writes them all (a merge kept another tab's) */
            if (typeof lmBagTouch === 'function') lmBagTouch('ogarioHotkeys');
            var gp = this.pad();
            if (gp) { gp.resetMap(true); this._lmPadDirty = true; }
            this.lastPressedKey = '';
            this.lastKeyId = '';
            this.showAllKeys();
            this.queueSave();
            this.flushSave();
        },
        /* every key field shows its keys, mouse and gamepad buttons again (LMexpress/engine/gamepad.js calls
         * it when its buttons change from outside) */
        showAllKeys() {
            var setup = this;
            $('#hotkeys-cfg .custom-key-in').each(/** @this {HTMLInputElement} */ function (this: HTMLInputElement) { if (hotkeysCommand[this.id] || this.id === 'spec-freeSpectate') setup.showKeys(this.id); });
        },
        /* LMexpress/engine/gamepad.js, when it is loaded and has the Hotkeys window's binding functions */
        pad() {
            var g = window.LMGamepad;
            return g && typeof g.bind === 'function' && typeof g.keysOf === 'function' ? g : null;
        },
        /* #248: the Hotkeys tab in categories, as the Settings tab's six (app-menu-build.js CATS): a row of icon
         * tabs (.submenu-tabs, sent here by the one .submenu-tabs click handler of app-ui-bindings.js) over the one
         * list #hotkeys-cfg, whose rows each name their category (data-lm-hk-cat) by the command's id. A chat
         * command row is in Commands, the free spectate row in Multibox & Spectate, the gamepad block in Controls
         * & Tools; a command no list names is in Gameplay. The Keyboard heading (its help) shows in every
         * category. Navigation only: kept for this page, no binding, default, saved choice or command changes. */
        _lmHkCats: [
            { id: 'gameplay', key: 'settings.catGameplay', icon: 'ogicon-pacman', ids: ['hk-feed', 'hk-macroFeed', 'hk-macroFeedPerm', 'hk-split', 'hk-doubleSplit', 'hk-tripleSplit', 'hk-popSplit', 'hk-split16',
                'hk-crazyDoubleSplit', 'hk-lineSplit', 'hk-starburst', 'hk-pause', 'hk-dance', 'hk-scanTrick', 'hk-limitposition', 'hk-quickResp', 'hk-autoResp', 'hk-Autoplay'] },
            { id: 'multibox', key: 'pkg.hk.catMultibox', icon: 'ogicon-users', ids: ['hk-multiboxswap', 'hk-multiboxFollowMouse', 'hk-middleMultiView', 'hk-multiboxOff', 'hk-freeSpectate',
                'hk-specNextTop', 'hk-showSpectator', 'hk-ingameSpectatorMode', 'hk-GhostCellsInfo'] },
            { id: 'graphics', key: 'pkg.hk.catGraphics', icon: 'ogicon-display', ids: ['hk-toggleSkins', 'hk-showSkins', 'hk-toggleCells', 'hk-showFood', 'hk-showMass', 'hk-showNames', 'hk-showOppColors',
                'hk-hideBots', 'hk-showSplitRange', 'hk-showSplitInd', 'hk-showTeammatesInd', 'hk-showGrid', 'hk-showBgSectors', 'hk-customMapTexture', 'hk-toggleDeath', 'hk-toggleAutoZoom',
                'hk-resetZoom', 'hk-zoom1', 'hk-zoom2', 'hk-zoom3', 'hk-zoom4', 'hk-zoom5', 'hk-showMiniMap', 'hk-showMiniMapGuides', 'hk-showLb', 'hk-showTop5', 'hk-showTime', 'hk-showStats', 'hk-showHUD'] },
            { id: 'chat', key: 'pkg.hk.catChat', icon: 'ogicon-bubbles3', ids: ['hk-chatMessage', 'hk-clearChat', 'hk-hideChat', 'hk-voiceChat', 'hk-wave', 'hk-minimapDraw'] },
            { id: 'commands', key: 'pkg.hk.catCommands', icon: 'ogicon-menu', ids: [] },
            { id: 'bots', key: 'pkg.hk.catBots', icon: 'ogicon-trophy', ids: ['hk-bots-ai', 'hk-bots-feed', 'hk-bots-macrofeed', 'hk-bots-split', 'hk-doubleBotSplit', 'hk-tripleBotSplit', 'hk-popBotSplit', 'hk-splitBot16', 'hk-splitBot32'] },
            { id: 'tools', key: 'pkg.hk.catTools', icon: 'ogicon-cogs', ids: ['lm-hk-controls', 'hk-radialMenu', 'hk-radialEditor', 'hk-serverSearch', 'hk-copyLb', 'hk-closeWindow',
                'hk-cineAddKey', 'hk-cineNudgeBack', 'hk-cineNudgeFwd', 'hk-cineNudgeBackBig', 'hk-cineNudgeFwdBig', 'hk-cineDeleteKey', 'hk-cinePreview'] }
        ],
        /* the category shown (Gameplay when the page opens) */
        _lmHkCat: 'gameplay',
        _lmHkCatOf(id) {
            var c = hotkeysCommand[id];
            if (c && c.type === 'command') return 'commands';
            var cats = this._lmHkCats;
            for (var i = 0; i < cats.length; i++) if (cats[i]!.ids.indexOf(id) >= 0) return cats[i]!.id;
            return 'gameplay';
        },
        /* the rows of category c shown, the others' hidden (a class: the website boot's show() of every row
         * cannot bring one back), its tab marked */
        _lmHkShow(c) {
            this._lmHkCat = c;
            $('#hotkeys-cfg').children('[data-lm-hk-cat]').each(/** @this {HTMLElement} */ function (this: HTMLElement) { $(this).toggleClass('lm-hk-out', this.getAttribute('data-lm-hk-cat') !== c); });
            /* (HK248-R02: the one tablist marker, app-ui-bindings.js: the selected tab the row's Tab stop, the list its tabpanel) */
            if (application && typeof application._lmTabsMark === 'function') application._lmTabsMark($('#hotkeys > .lm-hk-cats')[0], 'data-lm-hk-cat', c, document.getElementById('hotkeys-cfg'));
        },
        /* a category tab: the list's capture ends as on leaving the tab (no key field keeps the focus in a row
         * now hidden, a waiting modifier is dropped, a waiting save written, a heading tip closed; the focus
         * stays on the tab link), then the category opens at its top */
        _lmHkCategory(c) {
            if (!this._lmHkCats.some(function (x) { return x.id === c; })) c = 'gameplay';
            this.leaveHotkeys('#hotkeys-cfg');
            /* a typed search is cleared (it showed every category) */
            if (this._lmHkSearch) this._lmHkSearch.reset();
            this._lmHkShow(c);
            var p = $('#hotkeys > .submenu-panel')[0];
            if (p) { p.scrollTop = 0; try { $(p).perfectScrollbar('update'); } catch (e) { } }
        },
        /* a jump to a row or control of the list (LMSmallTools.jump, the settings search): its category first.
         * false: not in the list. The Keyboard heading (#hotkeys-help) is in every category. */
        _lmHkReveal(id) {
            var el = document.getElementById(id), cfg = document.getElementById('hotkeys-cfg');
            if (!el || !cfg || !cfg.contains(el)) return false;
            var c = $(el).closest('#hotkeys-cfg > [data-lm-hk-cat]').attr('data-lm-hk-cat');
            if (c && c !== this._lmHkCat) this._lmHkCategory(c);
            /* a search that hides the row is cleared */
            else if (this._lmHkSearch && $(el).closest('.lm-ss-hide').length) this._lmHkSearch.reset();
            return true;
        },
        /* The Hotkeys tab (#197): #hotkeys is a native panel of the menu (app-menu-build.js setMenu), opened
         * and left through the shared switchMenuTabs path like Settings and Theme. The keys scroll in a
         * .submenu-panel as Settings does, Restore is a restore row as the Theme tab's. No window, title,
         * Close button or instruction footer: the instructions are the tooltips of the Keyboard heading
         * (#hotkeys-help, also the settings search's target for the mouse buttons) and the Gamepad heading. */
        setHotkeysMenu() {
            const setup = this;
            var panel = $('#hotkeys');
            /* once: a second call made no second list or listeners */
            if (!panel.length || document.getElementById('hotkeys-cfg')) return;
            panel.append('<div class=\"submenu-panel\"><div id=\"hotkeys-cfg\"></div></div><div class=\"restore-settings\"><a href=\"#\" id=\"reset-hotkeys\" data-i18n=\"pkg.hksave.restore\">' + _lmTH('pkg.hksave.restore', '') + '</a></div>');
            /* #248 HK248-R03: the Default column's cell of a factory key: the whole name, also its title, and
             * a compound key may break after each + (ogario.v3.css wraps a long name, BACKSPACE, inside the
             * column, never over Assigned; nothing of it is cut or hidden) */
            var defaultCell = function (key: string): string {
                var k = _lmG1e(String(key || ''));
                return '<div class=\"default-key\"' + (k ? ' title=\"' + k + '\"' : '') + '>' + k.replace(/\+/g, '+<wbr>') + '</div>';
            };
            for (var command in hotkeysCommand)
                if (hotkeysCommand.hasOwnProperty(command)) {
                    var currentCommand = hotkeysCommand[command],
                        text = '';
                    text = setup.keysText(command);
                    /* stored/imported key names go into a value attribute too (the one escaper, _lmG1e) */
                    text = _lmG1e(text);
                    /* #248: the row's category, by the command's id */
                    var rowOpen = '<div class=\"row\" data-lm-hk-cat=\"' + setup._lmHkCatOf(command) + '\">';
                    if ('command' === currentCommand.type) {
                        var replaceHk = command.replace('hk-', '');
                        /* chat command texts are user/imported text: escape them for the value attribute (a quote cut the text off) */
                        var commandText = _lmG1e(chatCommand[replaceHk]);
                        $('#hotkeys-cfg').append(rowOpen + '<div class=\"key-label\"><input id=\"' + replaceHk + '\" class=\"command-in form-control input-sm\" value=\"' + commandText + '\" maxlength=\"80\" /></div>' + defaultCell(currentCommand.defaultKey) + '<div class=\"custom-key\"><input id=\"' + command + '\" class=\"custom-key-in form-control input-sm\" placeholder=\" \" value=\"' + text + '\" /></div></div>');
                    } else $('#hotkeys-cfg').append(rowOpen + '<div class=\"key-label\"' + (currentCommand.desc ? ' title=\"' + _lmG1e(currentCommand.desc) + '\"' : '') + '>' + currentCommand.label + '</div>' + defaultCell(currentCommand.defaultKey) + '<div class=\"custom-key\"><input id=\"' + command + '\" class=\"custom-key-in form-control input-sm\" placeholder=\" \" value=\"' + text + '\" /></div></div>');
                    /* Free Spectate appears as the ordinary hk-freeSpectate command row.
                     * There is no independently assignable spec-freeSpectate control. */
                }
            /* the instructions that were the footer, as tooltips of the two headings (built just below) */
            var showHelp = function () {
                $('#hotkeys-cfg .lm-hk-head[data-lm-sec="lmHkKeyboard"]').attr({
                    id: 'hotkeys-help',
                    title: ['settings.hk-inst-assign', 'settings.hk-inst-delete', 'settings.hk-inst-keys', 'pkg.mb.hkInstMouse'].map(function (k) { return lmT(k); }).join('\n')
                });
                $('#hotkeys-cfg .lm-hk-head[data-lm-sec="lmHkGamepad"]').attr('title', lmT('pkg.rm3w.hkInstPad'));
                /* a title shows on a mouse hover only: the menu's bootstrap tooltip (as the tab icons) shows it on
                 * a hover, a tap, a click and the keyboard focus too (tabindex). Made once per heading.
                 * #197 review R07: a title set again (a language change) is not read by bootstrap (it keeps the
                 * first one, data-original-title): fixTitle takes the new one, and a tip open now shows it at once.
                 * #197 review R08: one state for every input (bootstrap's hover/focus/click flags kept a tip open
                 * on a second tap): a hover or the focus shows it, a tap, click, Enter or Space keeps it open
                 * (data-lm-pin) and the next one closes it; leaving it (mouse, focus) closes an unkept one, the
                 * focus leaving closes it always, as leaving the tab or the menu (leaveHotkeys) */
                $('#hotkeys-cfg .lm-hk-head[data-lm-sec]').each(/** @this {HTMLElement} */ function (this: HTMLElement) {
                    var el = this, h = $(el);
                    var open = function () { return !!el.getAttribute('aria-describedby'); };
                    if (el.getAttribute('tabindex') !== null) {
                        if (typeof h.tooltip === 'function') { h.tooltip('fixTitle'); if (open()) h.tooltip('show'); }
                        return;
                    }
                    h.attr('tabindex', '0');
                    if (typeof h.tooltip !== 'function') return;
                    h.tooltip({ trigger: 'manual', placement: 'bottom', container: 'body',
                        template: '<div class="tooltip lm-hk-tip" role="tooltip"><div class="tooltip-arrow"></div><div class="tooltip-inner"></div></div>' });
                    var close = function () { el.removeAttribute('data-lm-pin'); if (open()) h.tooltip('hide'); };
                    var toggle = function () {
                        if (el.getAttribute('data-lm-pin') === '1') { close(); return; }
                        el.setAttribute('data-lm-pin', '1');
                        if (!open()) h.tooltip('show');
                    };
                    h.on('mouseenter focus', function () { if (!open()) h.tooltip('show'); });
                    h.on('mouseleave', function () { if (el.getAttribute('data-lm-pin') !== '1' && document.activeElement !== el && open()) h.tooltip('hide'); });
                    h.on('blur', close);
                    h.on('click', /** @param {{ preventDefault(): void }} e */ function (e: { preventDefault(): void }) { e.preventDefault(); toggle(); });
                    h.on('keydown', /** @param {{ key: string, preventDefault(): void }} e */ function (e: { key: string, preventDefault(): void }) {
                        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
                    });
                });
            };
            /* the command names follow a language change too (their labels are getters reading the packs) */
            if (window.LMi18n && !setup._lmHkI18n) setup._lmHkI18n = LMi18n.onChange(function () {
                $('#hotkeys-cfg .custom-key-in').each(/** @this {HTMLInputElement} */ function (this: HTMLInputElement) {
                    var c = hotkeysCommand[this.id];
                    if (c && c.type !== 'command') $(this).closest('.row').find('.key-label').text(c.label).attr('title', c.desc || null);
                });
                showHelp();
            });
            /* a field with a key and mouse buttons may be wider than its text */
            $('#hotkeys-cfg .custom-key-in').each(/** @this {HTMLInputElement} */ function (this: HTMLInputElement) { if (this.id) setup.showKeys(this.id); });
            /* the gamepad, above the keys */
            if (application && typeof application.buildHotkeysControls === 'function') application.buildHotkeysControls();
            $('#lm-hk-controls').attr('data-lm-hk-cat', setup._lmHkCatOf('lm-hk-controls'));
            /* #248: the category tabs, as the Settings tab's (role tab, translated tooltip and name) */
            var nav = $('<ul class="submenu-tabs lm-hk-cats" role="tablist"></ul>');
            setup._lmHkCats.forEach(function (c) {
                var t = lmT(c.key);
                $('<li></li>').append($('<a href="#hotkeys-cfg" data-toggle="tab-tooltip" role="tab"></a>').addClass(c.icon)
                    .attr({ 'data-lm-hk-cat': c.id, title: t, 'aria-label': t, 'aria-selected': 'false', 'data-i18n-title': c.key, 'data-i18n-aria-label': c.key })).appendTo(nav);
            });
            panel.prepend(nav);
            /* the Hotkeys search (the shared list search, application._lmListSearch): a row matches by its command's
             * name, its default or its bound key (the fields' values); typing looks in every category, clearing it
             * (or a category tab) shows the chosen category again. quiet: no key field's handler sees its typing */
            if (application && typeof application._lmListSearch === 'function') {
                var hs = setup._lmHkSearch = application._lmListSearch({
                    id: 'lm-hk-search', emptyId: 'lm-hks-empty', placeholder: 'settings.searchHotkeys', abovePanel: true, quiet: true,
                    sections: function () { return $('#hotkeys-cfg').get(); },
                    items: function (sec) { return $(sec).children('[data-lm-hk-cat]').get(); },
                    text: function (row) {
                        return $(row).text() + ' ' + $(row).find('input').map(function (this: HTMLInputElement) { return this.value; }).get().join(' ');
                    },
                    before: function (q) {
                        if (q) $('#hotkeys-cfg').children('[data-lm-hk-cat]').removeClass('lm-hk-out');
                        else setup._lmHkShow(setup._lmHkCat);
                        return 0;
                    },
                    after: function () { try { $('#hotkeys > .submenu-panel').perfectScrollbar('update'); } catch (eP) { } }
                });
                nav.after(hs.box, hs.empty);
            }
            /* the menu's tab tips were made before this tab was built (app-ui-bindings.js setUI) */
            var navLinks = nav.find('a');
            if (typeof navLinks.tooltip === 'function') navLinks.tooltip({ trigger: 'hover' });
            setup._lmHkShow(setup._lmHkCat);
            showHelp();
            $(document).on('click', '#reset-hotkeys', /** @param {{ preventDefault(): void }} event a jQuery event */ function (event: { preventDefault(): void }) {
                event.preventDefault();
                /* it is saved at once, so ask first */
                if (!window.confirm(lmT('pkg.hksave.resetAsk'))) return;
                setup.resetHotkeys();
            }),
                /* a typed chat command text is saved like a key */
                $(document).on('input', '#hotkeys .command-in', function (this: HTMLInputElement) {
                    if (window.LM && window.LM.settings && window.LM.settings.syncV2SaveCommands && typeof lmBagTouch === 'function') lmBagTouch('ogarioCommands', [this.id]);
                    setup.queueSave();
                }),
                window.addEventListener('pagehide', function () { setup.flushSave(); }),
                /* switchMenuTabs (app-menu-panels.js), the one main tab transition, shows and hides the tab and sends
                 * menuTab (#253 ROOT-A12-05: a tab click was the only signal); this adds what the keys need then.
                 * Opening it: nothing (#266 FX-INPUT-07: resetonkeydown did nothing). Leaving it: leaveHotkeys below */
                window._lmHooks && window._lmHooks.on('menuTab', function (d) {
                    if (d.panel === '#hotkeys') return;
                    setup.leaveHotkeys();
                }),
                /* the menu hidden on any path (Play, Esc, the gamepad's Start, the phone's menu button,
                 * Multibox, spectate, a hotkey): the one menu-visibility detector of app-menu-visibility.js
                 * sends menuVisibility once per real change, so the tab is left as by a tab click */
                window._lmHooks && window._lmHooks.on('menuVisibility', function (d) { if (!d.visible) setup.leaveHotkeys(); }),
                $('#hotkeys .submenu-panel').perfectScrollbar({ 'suppressScrollX': true }),
                Settings && Settings.setMenuBg();
        },
        /* leaving the Hotkeys tab or the menu: no key field keeps the focus in the hidden panel (a key
         * pressed then would be bound, not played; a key pressed on a field holds no command, input-handlers.js),
         * a bare modifier waiting there is dropped, a change still waiting (or one the full storage refused)
         * is saved now, as Close did, and an open heading tip is closed (it is shown in body). Idempotent.
         * scope: where a focus is let go ('#hotkeys-cfg' for a category switch: the tab link keeps it) */
        leaveHotkeys(scope) {
            var focused = /** @type {HTMLElement | null} */ ((document.activeElement) as HTMLElement | null);
            if (focused && focused !== document.body && $(focused).closest(scope || '#hotkeys').length && typeof focused.blur === 'function') focused.blur();
            this._lmShiftPending = '';
            this.flushSave();
            var heads = $('#hotkeys-cfg .lm-hk-head[data-lm-sec]');
            if (heads.length) heads.removeAttr('data-lm-pin');
            if (heads.length && typeof heads.tooltip === 'function') heads.tooltip('hide');
        },
        getPressedKey(key) {
            /* Cmd (Meta) + a key is a shortcut of the browser or the system (Cmd+C copy, Cmd+1 the
             * first tab), never a hotkey: it cleared the chat, sent a team command..., and macOS
             * sends no keyup for a key let go while Cmd is down, so a hold (macro feed) stayed on.
             * The Meta keys themselves (91/92, 93 right Cmd, 224 Firefox) keep their names; the
             * Windows key is the same Meta key. */
            if (key.metaKey && key.keyCode !== 91 && key.keyCode !== 92 && key.keyCode !== 93 && key.keyCode !== 224) return '';
            /* an IME or Android soft keyboard key (keyCode 229, key 'Process', a composition) names no
             * key: String.fromCharCode(229) made it 'å', so a hotkey field bound 'å' and it ran that
             * key's command. A real 'å' key (Nordic layouts) has its own keyCode (221 ']'). */
            if (key.keyCode === 229 || key.key === 'Process' || key.isComposing) return '';
            var specialKey = '';
            var normalKey = '';
            if (key.ctrlKey || key.keyCode === 17) {
                /* Ctrl and Alt both held with another key is CTRL+ALT+X (it was read as CTRL+X; AltGr
                 * sends Ctrl+Alt on many layouts, so AltGr+X is CTRL+ALT+X too). The Ctrl and Alt keys
                 * themselves keep their names (CTRL while the other is held, as before): a bare
                 * modifier binding and the Hotkeys window's wait for the key after them are unchanged. */
                specialKey = key.altKey && key.keyCode !== 17 && key.keyCode !== 18 ? 'CTRL+ALT' : 'CTRL';
            } else if (key.altKey || key.keyCode === 18) {
                specialKey = 'ALT';
            }
            switch (key.keyCode) {
                //switch (key['ctrlKey'] || 17 == key.keyCode ? specialKey = 'CTRL' : (key.altKey || 18 == key.keyCode) && (specialKey = 'ALT'), key.keyCode) {
                /* came through String.fromCharCode as '\b': no command could have it (a key field
                 * clears on Backspace) */
                case 8:
                    normalKey = 'BACKSPACE';
                    break;
                case 9:
                    normalKey = 'TAB';
                    break;
                case 13:
                    normalKey = 'ENTER';
                    break;
                case 16:
                    normalKey = 'SHIFT';
                    break;
                case 17:
                case 18:
                    break;
                case 27:
                    normalKey = 'ESC';
                    break;
                case 32:
                    normalKey = 'SPACE';
                    break;
                case 37:
                    normalKey = 'LEFT';
                    break;
                case 38:
                    normalKey = 'UP';
                    break;
                case 39:
                    normalKey = 'RIGHT';
                    break;
                case 40:
                    normalKey = 'DOWN';
                    break;
                case 46:
                    normalKey = 'DEL';
                    break;
                case 33:
                    normalKey = 'PGUP';
                    break;
                case 34:
                    normalKey = 'PGDN';
                    break;
                case 35:
                    normalKey = 'END';
                    break;
                case 36:
                    normalKey = 'HOME';
                    break;
                case 45:
                    normalKey = 'INS';
                    break;
                case 91:
                case 92:
                    normalKey = 'META';
                    break;
                case 93:
                    normalKey = 'MENU';
                    break;
                /* these came through String.fromCharCode as invisible control characters: the
                 * field looked empty while the key was bound */
                case 19:
                    normalKey = 'PAUSE';
                    break;
                case 20:
                    normalKey = 'CAPSLOCK';
                    break;
                case 144:
                    normalKey = 'NUMLOCK';
                    break;
                case 145:
                    normalKey = 'SCROLLLOCK';
                    break;
                case 61:
                case 187:
                    /* Shift+= types '+' (US layout): name it '+', a key otherwise
                     * reachable only with numpad + */
                    normalKey = (key.shiftKey && key.key === '+') ? '+' : '=';
                    break;
                /* '-' and ';' have different keyCodes in Firefox and Chrome */
                case 173:
                case 189:
                    normalKey = '-';
                    break;
                case 59:
                case 186:
                    normalKey = ';';
                    break;
                case 192:
                    normalKey = 'TILDE';
                    break;
                /* Numpad + and - came through String.fromCharCode as 'k' and 'm' (firing the
                 * K / M hotkeys), so a key set on '+' could never be pressed. */
                case 107:
                    normalKey = '+';
                    break;
                case 109:
                    normalKey = '-';
                    break;
                /* Keys below came through String.fromCharCode(keyCode) with odd names
                 * (numpad 1 -> 'a', F1 -> 'p', ',' -> U+00BC); old names are renamed
                 * by migrateBrowserSpecificHotkeys. */
                case 106:
                    normalKey = 'NUM*';
                    break;
                case 110:
                    normalKey = 'NUM.';
                    break;
                case 111:
                    normalKey = 'NUM/';
                    break;
                case 188:
                    normalKey = ',';
                    break;
                case 190:
                    normalKey = '.';
                    break;
                case 191:
                    normalKey = '/';
                    break;
                case 219:
                    normalKey = '[';
                    break;
                case 220:
                    normalKey = '\\';
                    break;
                case 221:
                    normalKey = ']';
                    break;
                case 222:
                    normalKey = "'";
                    break;
                default:
                    if (key.keyCode >= 96 && key.keyCode <= 105) {
                        normalKey = 'NUM' + (key.keyCode - 96);
                    } else if (key.keyCode >= 112 && key.keyCode <= 135) {
                        /* F13-F24 (extra keys of gaming keyboards) were '|', '}', '~'... */
                        normalKey = 'F' + (key.keyCode - 111);
                    } else {
                        normalKey = String.fromCharCode(key.keyCode);
                    }
            }
            /* the physical key left of 1 (code Backquote) is TILDE, the default Quick Respawn key, on
             * every layout (its keyCode is 192 on US keyboards, 220, 191, 223 or 226 on others), unless
             * the name its keyCode gives is a key set on another action (or the chat / free spectate
             * row): that binding stays */
            if (key.code === 'Backquote' && normalKey !== 'TILDE') {
                var legacyKey = specialKey !== '' ? specialKey + (normalKey !== '' ? '+' + normalKey : '') : normalKey;
                var hk = typeof hotkeys !== 'undefined' && hotkeys ? hotkeys : null;
                var taken = !!legacyKey && !!hk && ((Object.prototype.hasOwnProperty.call(hk, legacyKey) && !!hk[legacyKey]) ||
                    hk['spec-messageKey'] === legacyKey || hk['spec-freeSpectate'] === legacyKey);
                if (!taken) normalKey = 'TILDE';
            }
            if (specialKey !== '') {
                if (normalKey !== '') {
                    return specialKey + '+' + normalKey;
                }
                return specialKey;
            }
            return normalKey;
            //return '' !== specialKey ? '' !== normalKey ? specialKey + '+' + normalKey : specialKey : normalKey;
        },
        /* Mouse buttons are key names too ('MOUSE WHEEL' was the only one): a field takes them
         * like keys (right button, wheel, 4 and 5 by pressing them on it, the left button with
         * Shift + left click, since a plain click focuses the field) and they run their command
         * through the same keyDown / keyUp as a key (window.onmousedown / onmouseup). */
        mouseKeys: { 1: 'MOUSE LEFT', 2: 'MOUSE WHEEL', 3: 'MOUSE RIGHT', 4: 'MOUSE 4', 5: 'MOUSE 5' }, // i18n-ok: key names, stored in the hotkey settings
        mouseKey(which) {
            return Object.prototype.hasOwnProperty.call(this.mouseKeys, which) ? this.mouseKeys[which] : '';
        },
        isMouseKey(key) {
            return /^MOUSE (LEFT|WHEEL|RIGHT|4|5)$/.test(key);
        },
        /* every key of a command: a row holds one key and the mouse buttons of its command (the
         * old mouse settings gave a command a key and a button), the key first */
        keysOf(id) {
            if (id === 'spec-freeSpectate') id = 'hk-freeSpectate'; /* legacy API only */
            var keys = /** @type {string[]} */ (([]) as string[]), mouse = /** @type {string[]} */ (([]) as string[]);
            for (var k in hotkeys) {
                /* '' is no key (older saves have it): a mouse button showed as " / MOUSE RIGHT" */
                if (Object.prototype.hasOwnProperty.call(hotkeys, k) && k && k !== 'spec-messageKey' && k !== 'spec-freeSpectate' && hotkeys[k] === id) (this.isMouseKey(k) ? mouse : keys).push(k);
            }
            return keys.concat(mouse);
        },
        /* the text of a command's field: its key, mouse buttons and gamepad buttons ('PAD A') */
        keysText(id) {
            var gp = this.pad(), pads = /** @type {string[]} */ (([]) as string[]);
            try { if (gp) pads = gp.keysOf(id); } catch (e) { }
            return this.keysOf(id).concat(pads).join(' / ');
        },
        showKeys(id) {
            var text = this.keysText(id);
            /* an attribute, not a class: the fields are found by their exact className */
            $('#' + id).val(text).attr('title', text).attr('data-lm-two', text.indexOf(' / ') >= 0 ? '1' : null);
        },
        setDefaultHotkey(id) {
            /** @type {string | false} */
            var key: string | false = false;
            if (hotkeysCommand[id] && hotkeysCommand[id].defaultKey && !Object.prototype.hasOwnProperty.call(hotkeys, hotkeysCommand[id].defaultKey)) {
                key = hotkeysCommand[id].defaultKey;
                hotkeys[key] = id;
            }
            return key;
        },
        setHotkey(key, id) {
            if (id && (this.lastPressedKey !== key || this.lastKeyId !== id)) {
                /* A key the browser keeps (Ctrl+W, Ctrl+T, Alt+F4...) would never reach the game: refuse it and keep
                 * the old binding. Keys the browser may still act on are allowed with a warning. Legend Mod keeps no
                 * key of its own (owner 2026-12-15): Esc is "Close window"'s default, and another command may take it
                 * as any key (it moves that command, as before). */
                if (key !== 'DEL') {
                    var _lmKc = null;
                    try { _lmKc = window.LMSmallTools && typeof window.LMSmallTools.keyCheck === 'function' ? window.LMSmallTools.keyCheck(key) : null; } catch (eKc) { }
                    if (!_lmKc && /^(CTRL\+W|CTRL\+T|CTRL\+N|CTRL\+TAB|ALT\+TAB|ALT\+F4)$/.test(key)) _lmKc = { level: 'block', what: lmT('game2.hkKeptByBrowser') };
                    if (_lmKc && _lmKc.level === 'block') {
                        this.showKeys(id);
                        if (window.toastr) toastr.warning(lmT('game2.hkBlocked', [_lmG1e(key), _lmG1e(_lmKc.what)]));
                        return;
                    }
                    if (_lmKc && _lmKc.level === 'warn' && window.toastr) toastr.warning(lmT('game2.hkBrowserWarn', [_lmG1e(key), _lmG1e(_lmKc.what)]));
                }
                if (id === 'spec-freeSpectate') { this.setFreeSpectateKey(key); return; }
                if (id === 'hk-freeSpectate' && key !== 'DEL' && (this.isMouseKey(key) || /^(CTRL|ALT|META)(\+|$)/.test(key))) {
                    this.showKeys(id);
                    if (window.toastr) toastr.warning(lmT('settings.hk-freeSpectateKeysOnly'));
                    return;
                }
                /* a gamepad button ('PAD A', pressed on the pad while the field has the focus):
                 * the button goes to this command, its other button is free (one per command,
                 * like the mouse buttons); the command that had the button loses it */
                var _lmGp = this.pad(), _lmPi = _lmGp ? _lmGp.padIndex(key) : -1;
                if (_lmPi >= 0) {
                    var _lmPadWas = /** @type {LmHotkeyPad} */ ((_lmGp) as LmHotkeyPad).bind(_lmPi, id); /* cast: _lmPi >= 0 only with a pad */
                    this._lmPadDirty = true;
                    this.showKeys(id);
                    this.lastPressedKey = key;
                    this.lastKeyId = id;
                    if (typeof _lmPadWas === 'string' && _lmPadWas !== id && hotkeysCommand[_lmPadWas]) {
                        this.showKeys(_lmPadWas);
                        if (window.toastr) {
                            var _lmPadLbl = _lmG1e(hotkeysCommand[_lmPadWas].label || _lmPadWas);
                            var _lmPadNow = this.keysText(_lmPadWas);
                            toastr.info(_lmPadNow ? lmT('game2.hkMoved', [_lmPadLbl, _lmG1e(_lmPadNow)]) : lmT('game2.hkUnbound', [_lmPadLbl]));
                        }
                    }
                    this.queueSave();
                    return;
                }
                if (key === 'DEL' && _lmGp) { _lmGp.free(id); this._lmPadDirty = true; }
                /* DEL clears the row; a key replaces the row's key and a mouse button its mouse
                 * buttons, so a command keeps a key and a button */
                var _lmMouseNew = this.isMouseKey(key), _lmOld = this.keysOf(id);
                for (var _lmOi = 0; _lmOi < _lmOld.length; _lmOi++) {
                    if (key === 'DEL' || this.isMouseKey(_lmOld[_lmOi]) === _lmMouseNew) delete hotkeys[_lmOld[_lmOi]];
                }
                this.showKeys(id);
                /* the field changed: pressing the previous key again must assign it */
                this.lastPressedKey = '';
                this.lastKeyId = '';
                if ('DEL' !== key) {
                    if (hotkeys[key] && hotkeys[key] !== id) {
                        var hotkey = hotkeys[key];
                        hotkeys[key] = id;
                        /* the default key only when the other command has none left */
                        if (!this.keysOf(hotkey).length) this.setDefaultHotkey(hotkey);
                        this.showKeys(hotkey);
                        /* the other command lost this key: say so (it used to happen silently).
                         * Labels can be player-typed command text: escape before toastr (HTML). */
                        if (window.toastr) {
                            var _lmHkLbl = _lmG1e((hotkeysCommand[hotkey] && hotkeysCommand[hotkey].label) || hotkey);
                            var _lmHkNow = this.keysText(hotkey);
                            toastr.info(_lmHkNow ? lmT('game2.hkMoved', [_lmHkLbl, _lmG1e(_lmHkNow)]) : lmT('game2.hkUnbound', [_lmHkLbl]));
                        }
                    }
                    hotkeys[key] = id;
                    this.showKeys(id);
                    this.lastPressedKey = key;
                    this.lastKeyId = id;
                    /* Sticky cells take the left and right button on the game (window.onmousedown):
                     * say so at once instead of the command silently never running */
                    if (defaultmapsettings.stickyCell && (key === this.mouseKey(1) || key === this.mouseKey(3)) && window.toastr) {
                        toastr.warning(lmT('pkg.hor0w.stickyMouse', [_lmG1e(key)]));
                    }
                }
                /* also when the chat key was taken by another command or deleted */
                this.syncMessageKey();
                this.normalizeFreeSpectate(false);
                this.queueSave();
            }
        },
        /* Legacy public helpers, backed by the one normal command binding. Older scripts
         * may still call these; they must never create a second active key. */
        freeSpectateKey() {
            return this.keysOf('hk-freeSpectate').filter(function (k) { return k.indexOf('MOUSE ') !== 0; })[0] || '';
        },
        setFreeSpectateKey(key) {
            this.setHotkey(key, 'hk-freeSpectate');
        },
        /*
         * spec-messageKey is the key that may run its command while typing in
         * #message (send the message). It followed hk-chatMessage only when that
         * field was set directly, so after the chat key went to another command
         * that key in #message ran the other command. Keep it equal to the key
         * of hk-chatMessage ('' when unbound). A mouse button on the chat row is
         * never it (no key event names it): bound before the key, it took the
         * place and Enter in #message sent nothing, also after a reload.
         */
        syncMessageKey() {
            var msgKey = '';
            for (var key in hotkeys) {
                if (Object.prototype.hasOwnProperty.call(hotkeys, key) && key !== 'spec-messageKey' && key !== 'spec-freeSpectate' && hotkeys[key] === 'hk-chatMessage' && !this.isMouseKey(key)) {
                    msgKey = key;
                    break;
                }
            }
            hotkeys['spec-messageKey'] = msgKey;
        },
        /* refill the dialog fields from hotkeys / chatCommand */
        refreshHotkeysMenu() {
            /* #276 A6-IN-15: the map was replaced (restore, import, profile): the last binding made before is no
             * repeat of the next one (binding G again after a restore that put the command on F2 did nothing) */
            this.lastPressedKey = '';
            this.lastKeyId = '';
            $('#hotkeys-cfg .custom-key-in').each(/** @this {HTMLInputElement} */ function (this: HTMLInputElement) {
                hotkeysSetup.showKeys(this.id);
            });
            $('#hotkeys-cfg .command-in').each(/** @this {HTMLInputElement} */ function (this: HTMLInputElement) {
                var id = this.id;
                if (Object.prototype.hasOwnProperty.call(chatCommand, id)) {
                    $(this).val(chatCommand[id] == null ? '' : String(chatCommand[id]));
                }
            });
        },
        init() {
            if (this._lmHotkeysInitState === 'starting' || this._lmHotkeysInitState === 'loaded') return;
            if (this._lmHotkeysInitState === 'failed') throw new Error('[LM HOTKEYS] Startup already failed; reload required');
            this._lmHotkeysInitState = 'starting';
            try { this.loadHotkeys(); }
            catch (e) { this._lmHotkeysInitState = 'failed'; throw e; }
            this._lmHotkeysInitState = 'loaded';
            this.setHotkeysMenu();
        }
    });
    window._lmCore_hotkeys_setup = true;
})();
