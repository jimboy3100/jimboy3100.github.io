// @ts-check
/* setting-writer.js — the one writer of a gameplay setting (centralized-state STATE-11): lmSettingSet and
 * the validated write every writer shares, lmSettingWrite (#232 ARCH-01);
 * and the session override layer (STATE-10): lmSettingsOverride, lmSettingsClearOverrides.
 * Loaded just after map-settings.js (defaultmapsettings, lmSettingValue are there by then); it runs
 * later only (a click, a hotkey, the load and import of settings), so application is there too. */
/* Set the gameplay setting key to value made to fit it (lmSettingValue): a value it refuses changes
 * nothing, returns false and is logged with why (who writes: a bug of that caller). save false: the caller saves later
 * or must not (the load, a rollback, a live preview, inside setSettings, which saves itself); else the
 * settings are saved now (application.saveSettings, which announces the change) and a refused or
 * failed save returns false (the value stays in effect for this session, as saveSettings keeps it). */
/** @template {LmSettingKey} K @param {K} key @param {unknown} value @param {string} why @param {boolean} [save] */
function lmSettingSet<K extends LmSettingKey>(key: K, value: unknown, why: string, save?: boolean): boolean {
    /* the load, a repair and a rollback are not the player's choice (no override records them) */
    var _sDiag = window.lmDiag && window.lmDiag.enabled && window.lmDiag.enabled() && typeof window.lmDiag.ep === 'function' ? window.lmDiag.ep() : 0;
    var w = lmSettingWrite(key, value, why === 'load' || why === 'repair' || why === 'revert' ? 'repair' : 'user', _sDiag || undefined);
    if (!w) { try { console.warn('[LM] setting ' + key + ': value refused (' + why + ')'); } catch (e) { } return false; }
    if (save === false) return true;
    var _swWin = window as unknown as { _lmActiveSettingEp?: number | undefined };
    var _prevEp = _swWin._lmActiveSettingEp;
    _swWin._lmActiveSettingEp = _sDiag;
    try { return window.application.saveSettings(defaultmapsettings, 'ogarioSettings') !== false; } catch (e) { return false; } finally { _swWin._lmActiveSettingEp = _prevEp; }
}
/* #232 ARCH-01: the one validated write of a gameplay setting, which every writer shares: lmSettingSet,
 * application.setSettings (the switches, sliders, lists and text boxes, presets and their Undo, the import,
 * profiles, scripts, the hotkey, gamepad and HUD toggles through _lmSetSoon, the settings history and the
 * sync pull), application.loadSettings, a slider fitted to its range, syncHotkeyOption and the Theme
 * Workshop's sound Keep. It maps the old keys and values (jellyPhisycs: the cell physics choice it gives,
 * lmCellPhysicsFromJelly, #126; massFormat 0 of older scripts: the 12.3k or exact it shows), fits the value
 * (lmSettingValue: a value that does not fit is refused and nothing changes), writes it with its copies
 * (the old Jelly switch, the copy on window.ogario) and does nothing else: no effect, no settingApplied,
 * no save and no settingsChange, so a silent write runs nothing expensive. Those stay with the callers:
 * setSettings runs a setting's effects and settingApplied once per call, application.saveSettings is the
 * one save and announcement (lmSettingsCommit: one settingsChange per changed key), a batch (a preset,
 * Undo, an import, the hotkey toggles) saves once at its end (_lmBatchSave, _lmSettingsSaveSoon).
 * mode (the session override layer below):
 *   'load'    a stored value read again (loadSettings, the sync pull): folded already (lmFoldLegacySettings),
 *             so no old key is mapped; a key an owner holds keeps its forced value unless the stored
 *             player's value changed (lmSettingsHeldKeep: then null, nothing written);
 *   'repair'  the owner fits or puts back a value (a slider onto its range, the profile count onto its
 *             list, a rollback, the old value before a hotkey applies the new one): not the player's choice;
 *   'user'    the player's choice (also a script's, a preset's, an import's, Undo's): under an override it
 *             is the player's value, also when it equals the forced one (lmSettingsHeldChoice).
 * The override itself is lmSettingsOverride (its owner forces a value, the player's stays under it).
 * Returns { key, value, previous, same } (key: the one written, cellPhysicsMode for jellyPhisycs) or null. */
function lmSettingWrite(key: string, value: unknown, mode: LmSettingWriteMode, diagEp?: number): LmSettingWriteResult | null {
    var live = defaultmapsettings as LmSettingsByName;
    var noteDecision = function (reason: string, k: string, extra?: { saved: boolean | string; effective: boolean | string; override: string }) {
        try {
            var d = window.lmDiag;
            if (d && d.enabled && d.enabled() && typeof d.decision === 'function') {
                var _wEp = diagEp !== undefined ? diagEp : (typeof d.ep === 'function' ? d.ep() : 0);
                d.decision('setting-writer', 'lmSettingWrite', 'blocked', reason, extra ? { settingKey: k, saved: extra.saved, effective: extra.effective, override: extra.override } : { settingKey: k }, undefined, _wEp || undefined);
            }
        } catch (eD) { }
    };
    if (mode !== 'load') {
        var c = lmSettingChoiceOf(key, value);
        if (!c) { noteDecision('invalid-legacy-choice', key); return null; }
        key = c[0];
        value = c[1];
    }
    var v = lmSettingValue(key, value);
    if (v === undefined || !Object.prototype.hasOwnProperty.call(live, key)) {
        noteDecision(Object.prototype.hasOwnProperty.call(live, key) ? 'invalid-value' : 'unknown-key', key);
        return null;
    }
    /* #270 SET-01: a locked hold (Replay Cinematic's privacy masks) stays in effect: the player's write (also a
     * load) is his value under it, given back when the owner ends; a repair is no choice and changes nothing */
    var lock = Object.prototype.hasOwnProperty.call(_lmSettingsHeld, key) ? _lmSettingsHeld[key] : undefined;
    if (lock && lock.lock && live[key] === lock.forced) {
        if (mode !== 'repair') lock.user = v;
        if (lock.user !== lock.forced) noteDecision('override-active', key, {
            saved: typeof lock.user === 'boolean' ? lock.user : String(lock.user).slice(0, 24),
            effective: typeof lock.forced === 'boolean' ? lock.forced : String(lock.forced).slice(0, 24),
            override: lock.owner
        });
        return mode === 'load' ? null : { key: key as LmSettingKey, value: live[key], previous: live[key], same: true };
    }
    if (mode === 'load' && lmSettingsHeldKeep(key, v)) {
        var heldKeep = Object.prototype.hasOwnProperty.call(_lmSettingsHeld, key) ? _lmSettingsHeld[key] : undefined;
        if (heldKeep) noteDecision('override-active', key, {
            saved: typeof heldKeep.user === 'boolean' ? heldKeep.user : String(heldKeep.user).slice(0, 24),
            effective: typeof heldKeep.forced === 'boolean' ? heldKeep.forced : String(heldKeep.forced).slice(0, 24),
            override: heldKeep.owner
        });
        return null;
    }
    var k = key as LmSettingKey, previous = live[key];
    live[key] = v;
    lmSettingMirror(k);
    lmSettingCopiesSync(defaultmapsettings, [k], true);
    if (mode === 'user') lmSettingsHeldChoice(k, v);
    var heldAfter = Object.prototype.hasOwnProperty.call(_lmSettingsHeld, k) ? _lmSettingsHeld[k] : undefined;
    if (heldAfter && live[k] === heldAfter.forced && heldAfter.user !== heldAfter.forced) {
        noteDecision('override-active', k, {
            saved: typeof heldAfter.user === 'boolean' ? heldAfter.user : String(heldAfter.user).slice(0, 24),
            effective: typeof heldAfter.forced === 'boolean' ? heldAfter.forced : String(heldAfter.forced).slice(0, 24),
            override: heldAfter.owner
        });
    }
    return { key: k, value: v, previous: previous, same: previous === v };
}
/* #266 FX-SET-02/03: the old keys that are copies of a choice (older scripts and versions read them, on
 * defaultmapsettings and on window.ogario). Their one writer is here: every write of the choice (lmSettingWrite,
 * the override layer and its end) writes its copies, and a write of a copy is the write of the choice it gives
 * (lmSettingChoiceOf), so no reader folds the live settings again. A stored or imported set gets its choice from
 * them once, at the storage and import boundary (lmFoldLegacySettings). */
var LM_SETTING_COPIES: Readonly<Record<string, Readonly<Record<string, (choice: unknown) => boolean>>>> = {
    cellPhysicsMode: { jellyPhisycs: function (c) { return c === 'jelly'; } },
    massFormat: { shortMass: function (c) { return c === 2; } },
    virMassType: { virMassShots: function (c) { return c === 2; } },
    renderBackend: { pixiRenderer: function (c) { return c !== 'webgl'; }, webgl2Acceleration: function (c) { return c !== 'canvas'; } }
};
/* write the copies of each choice in keys (every choice when omitted) on s from its value; live (s is
 * defaultmapsettings): their copy on window.ogario too */
function lmSettingCopiesSync(s: LmSettingsValues, keys?: readonly string[], live?: boolean): void {
    var bag = s as LmSettingsByName;
    (keys || Object.keys(LM_SETTING_COPIES)).forEach(function (c) {
        var copies = Object.prototype.hasOwnProperty.call(LM_SETTING_COPIES, c) ? LM_SETTING_COPIES[c] : undefined;
        if (!copies || !Object.prototype.hasOwnProperty.call(bag, c)) return;
        var from = copies;
        Object.keys(from).forEach(function (k) {
            var of = from[k];
            if (!of) return;
            bag[k] = of(bag[c]);
            if (live) lmSettingMirror(k as LmSettingKey);
        });
    });
}
/* The key and value a write (not the load: a stored set is folded already) really writes: an old copy key
 * gives its choice. jellyPhisycs the cell physics it gives (lmCellPhysicsFromJelly, #126); shortMass 12.3k
 * or exact (Auto stays Auto: it never had an effect there); virMassShots the shots or the mass; pixiRenderer
 * and webgl2Acceleration are read-only copies of the renderer: the choice in effect, so their value comes back.
 * massFormat 0 of older scripts: the 12.3k or exact it shows. null: not a switch value (refused). */
function lmSettingChoiceOf(key: string, value: unknown): [string, unknown] | null {
    var s = defaultmapsettings;
    if (key === 'jellyPhisycs') {
        var m = lmCellPhysicsFromJelly(value, s.cellPhysicsMode);
        return m === undefined ? null : ['cellPhysicsMode', m];
    }
    if (key === 'shortMass' || key === 'virMassShots' || key === 'pixiRenderer' || key === 'webgl2Acceleration') {
        var b = lmSchemaBoolean(value);
        if (b === undefined) return null;
        if (key === 'shortMass') return ['massFormat', s.massFormat === 3 ? 3 : b ? 2 : 1];
        if (key === 'virMassShots') return ['virMassType', b ? 2 : 1];
        return ['renderBackend', s.renderBackend];
    }
    /* only the number 0 or the text "0": false, " " or [] are refused like any other wrong value */
    if (key === 'massFormat' && (value === 0 || (typeof value === 'string' && value.trim() !== '' && Number(value) === 0))) return [key, s.massFormat === 1 ? 1 : 2];
    return [key, value];
}
/* the copy of a setting on window.ogario (the connection object: older scripts read some settings there) */
function lmSettingMirror(k: LmSettingKey): void {
    var og = window.ogario as unknown as Record<string, unknown> | undefined;
    if (og && Object.prototype.hasOwnProperty.call(og, k)) og[k] = defaultmapsettings[k];
}
/* STATE-10: the session override layer. An owner forces some settings for a while (autoplay: the
 * ?autoplayplayer= launch settings, auto-join.js);
 * readers see the forced value, but lmSettingsUserView (map-settings.js: the save, the load commit and
 * the export) reports the player's value, so a save never stores a forced value and sends no
 * settingsChange for it. A held key the player (or a load, an import, lmSettingSet) changes during the
 * override is the player's choice: it is saved, and clearing keeps it. One holder per key: a later
 * owner takes it over and keeps the first player's value. A locked hold (lock: Replay Cinematic's privacy
 * masks, #270 SET-01) keeps its forced value in effect through such a change (lmSettingWrite).
 * #270 SET-04: no two owners hold the same key, so one holder per key is enough. Their keys (2026-12-15):
 * autoplay (auto-join.js: the launch display and skins list), replayCinematic (noNames, hideChat, fpsLimit),
 * themeworkshop (messageSound, commandSound, virusSoundurl) and dyinglight (audioPack): disjoint. A new
 * owner of a key another one holds needs an owner stack here first. */
/* (#129 AP-07: autoplay no longer forces a display, LM_AUTOPLAY_DISPLAY: it decides on the server's
 * record of each cell, not on the drawn masses and names) */
/* the held keys: who holds each, the value it forced and the player's value under it */
var _lmSettingsHeld: Record<string, { owner: string; forced: unknown; user: unknown; lock?: boolean }> = Object.create(null) as Record<string, { owner: string; forced: unknown; user: unknown; lock?: boolean }>;
/* force the settings of map (keys of LM_SETTINGS_DEFAULTS; a value lmSettingValue refuses is left
 * out) for owner until lmSettingsClearOverrides(owner); the same map again changes nothing. lock: a
 * write of the player meanwhile does not end it (above) */
function lmSettingsOverride(owner: string, map: Readonly<Partial<LmSettingsValues>>, lock?: boolean): void {
    var live = defaultmapsettings as LmSettingsByName;
    Object.keys(map).forEach(function (k) {
        var raw = (map as Record<string, unknown>)[k];
        /* the old Jelly physics switch forces the cell physics choice (#126): off is Classic; held
         * only as cellPhysicsMode, whose copy follows below */
        if (k === 'jellyPhisycs') {
            if (Object.prototype.hasOwnProperty.call(map, 'cellPhysicsMode')) return;
            var j = lmSchemaBoolean(raw);
            if (j === undefined) return;
            k = 'cellPhysicsMode';
            raw = j ? 'jelly' : 'classic';
        }
        var v = lmSettingValue(k, raw);
        if (v === undefined) return;
        var held = _lmSettingsHeld[k];
        /* not held yet, or changed outside the layer since it was forced: that value is the player's */
        var user = !held || live[k] !== held.forced ? live[k] : held.user;
        _lmSettingsHeld[k] = lock ? { owner: owner, forced: v, user: user, lock: true } : { owner: owner, forced: v, user: user };
        live[k] = v;
        lmSettingMirror(k as LmSettingKey);
    });
    lmSettingCopiesSync(defaultmapsettings, undefined, true);
}
/* end owner's overrides (only of keys, when given: #270 SET-02, a mask no longer asked for): a key still
 * at its forced value gets the player's value back, a key the player changed meanwhile keeps it. No save:
 * the stored copy holds the player's values already. */
function lmSettingsClearOverrides(owner: string, keys?: readonly string[]): void {
    var live = defaultmapsettings as LmSettingsByName;
    Object.keys(_lmSettingsHeld).forEach(function (k) {
        var held = _lmSettingsHeld[k];
        if (!held || held.owner !== owner || (keys && keys.indexOf(k) < 0)) return;
        if (live[k] === held.forced) live[k] = held.user;
        lmSettingMirror(k as LmSettingKey);
        delete _lmSettingsHeld[k];
    });
    lmSettingCopiesSync(defaultmapsettings, undefined, true);
}
/* A setting the player chose (setSettings) while an owner holds it: the player's value under the
 * override, also when it equals the forced one (live === forced cannot tell that choice apart).
 * Used for the cell physics (#126), whose dropdown shows the player's choice. */
function lmSettingsHeldChoice(key: string, value: unknown): void {
    var held = Object.prototype.hasOwnProperty.call(_lmSettingsHeld, key) ? _lmSettingsHeld[key] : undefined;
    if (held) held.user = value;
}
/* A stored value of the player (loadSettings: the sync pull; a settings history Restore) about to be
 * written over a key an owner holds at its forced value. true: leave the live value as it is: the
 * player's value under the override (no change by the player; written, it ended the override of every
 * held key, autoplay's Classic physics and skins off included), or the forced value itself, which is
 * the player's choice now (lmSettingsHeldChoice). false: write it (not held, already changed, or
 * another value: the player's choice). The old Jelly switch is the copy of the held cell physics
 * choice. */
function lmSettingsHeldKeep(key: string, value: unknown): boolean {
    var live = defaultmapsettings as LmSettingsByName;
    var k = key === 'jellyPhisycs' ? 'cellPhysicsMode' : key, held = Object.prototype.hasOwnProperty.call(_lmSettingsHeld, k) ? _lmSettingsHeld[k] : undefined;
    if (!held || live[k] !== held.forced) return false;
    if (k !== key) return value === (held.user === 'jelly');
    if (value === held.forced) held.user = value;
    return value === held.user;
}
/* the player's values (lmSettingsUserView): defaultmapsettings itself while nothing is held, else a
 * copy with the player's value for each key still at its forced value */
function lmSettingsOverrideView(): LmSettingsValues {
    var keys = Object.keys(_lmSettingsHeld);
    if (!keys.length) return defaultmapsettings;
    var live = defaultmapsettings as LmSettingsByName;
    var view = Object.assign({}, defaultmapsettings) as LmSettingsByName;
    keys.forEach(function (k) {
        var held = _lmSettingsHeld[k];
        if (held && live[k] === held.forced) view[k] = held.user;
    });
    /* the old copies follow the player's choices */
    lmSettingCopiesSync(view as LmSettingsValues);
    return view;
}
function lmSettingsHeldSnapshot(): Record<string, { owner: string; forced: unknown; user: unknown; lock?: boolean }> {
    var out: Record<string, { owner: string; forced: unknown; user: unknown; lock?: boolean }> = Object.create(null) as Record<string, { owner: string; forced: unknown; user: unknown; lock?: boolean }>;
    Object.keys(_lmSettingsHeld).forEach(function (k) {
        var held = _lmSettingsHeld[k];
        if (held) out[k] = Object.assign({}, held);
    });
    return out;
}
function lmSettingsHeldRestore(snap: Record<string, { owner: string; forced: unknown; user: unknown; lock?: boolean }>): void {
    Object.keys(_lmSettingsHeld).forEach(function (k) { delete _lmSettingsHeld[k]; });
    Object.keys(snap).forEach(function (k) {
        if (!Object.prototype.hasOwnProperty.call(snap, k)) return;
        var held = snap[k];
        if (held) _lmSettingsHeld[k] = Object.assign({}, held);
    });
    lmSettingCopiesSync(defaultmapsettings, undefined, true);
}
function lmSettingOverrideOwner(key: string): string | null {
    var held = Object.prototype.hasOwnProperty.call(_lmSettingsHeld, key) ? _lmSettingsHeld[key] : undefined;
    return held && (defaultmapsettings as LmSettingsByName)[key] === held.forced ? held.owner : null;
}
window._lmCore_setting_writer = true;
