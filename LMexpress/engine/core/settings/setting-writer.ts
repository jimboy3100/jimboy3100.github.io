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
    var w = lmSettingWrite(key, value, why === 'load' || why === 'repair' || why === 'revert' ? 'repair' : 'user');
    if (!w) { try { console.warn('[LM] setting ' + key + ': value refused (' + why + ')'); } catch (e) { } return false; }
    if (save === false) return true;
    try { return window.application.saveSettings(defaultmapsettings, 'ogarioSettings') !== false; } catch (e) { return false; }
}
/* #232 ARCH-01: the one validated write of a gameplay setting, which every writer shares: lmSettingSet,
 * application.setSettings (the switches, sliders, lists and text boxes, presets and their Undo, the import,
 * profiles, scripts, the hotkey, gamepad and HUD toggles through _lmSetSoon, the settings history and the
 * sync pull), application.loadSettings, a slider fitted to its range, syncHotkeyOption and the Theme
 * Workshop's sound preview. It maps the old keys and values (jellyPhisycs: the cell physics choice it gives,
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
 *   'preview' a value shown for a while (the Theme Workshop's sounds, kept out of saves by its
 *             cleanGameplayView): not the player's choice;
 *   'user'    the player's choice (also a script's, a preset's, an import's, Undo's): under an override it
 *             is the player's value, also when it equals the forced one (lmSettingsHeldChoice).
 * The override itself is lmSettingsOverride (its owner forces a value, the player's stays under it).
 * Returns { key, value, previous, same } (key: the one written, cellPhysicsMode for jellyPhisycs) or null. */
function lmSettingWrite(key: string, value: unknown, mode: LmSettingWriteMode): LmSettingWriteResult | null {
    var live = defaultmapsettings as LmSettingsByName;
    if (mode !== 'load') {
        if (key === 'jellyPhisycs') {
            var m = lmCellPhysicsFromJelly(value, defaultmapsettings.cellPhysicsMode);
            if (m === undefined) return null;
            key = 'cellPhysicsMode';
            value = m;
        } else if (key === 'massFormat' && (value === 0 || (typeof value === 'string' && value.trim() !== '' && Number(value) === 0))) {
            /* only the number 0 or the text "0": false, " " or [] are refused below like any other wrong value */
            value = defaultmapsettings.massFormat === 1 ? 1 : 2;
        }
    }
    var v = lmSettingValue(key, value);
    if (v === undefined || !Object.prototype.hasOwnProperty.call(live, key)) return null;
    if (mode === 'load' && lmSettingsHeldKeep(key, v)) return null;
    var k = key as LmSettingKey, previous = live[key];
    live[key] = v;
    lmSettingMirror(k);
    if (k === 'cellPhysicsMode') {
        /* the old switch is the copy of the choice */
        lmCellPhysicsSync(defaultmapsettings);
        lmSettingMirror('jellyPhisycs');
    }
    if (mode === 'user') lmSettingsHeldChoice(k, v);
    return { key: k, value: v, previous: previous, same: previous === v };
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
 * owner takes it over and keeps the first player's value. */
/* (#129 AP-07: autoplay no longer forces a display, LM_AUTOPLAY_DISPLAY: it decides on the server's
 * record of each cell, not on the drawn masses and names) */
/* the held keys: who holds each, the value it forced and the player's value under it */
var _lmSettingsHeld: Record<string, { owner: string; forced: unknown; user: unknown }> = Object.create(null) as Record<string, { owner: string; forced: unknown; user: unknown }>;
/* force the settings of map (keys of LM_SETTINGS_DEFAULTS; a value lmSettingValue refuses is left
 * out) for owner until lmSettingsClearOverrides(owner); the same map again changes nothing */
function lmSettingsOverride(owner: string, map: Readonly<Partial<LmSettingsValues>>): void {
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
        _lmSettingsHeld[k] = { owner: owner, forced: v, user: user };
        live[k] = v;
    });
    lmCellPhysicsSync(defaultmapsettings);
}
/* end owner's overrides: a key still at its forced value gets the player's value back, a key the
 * player changed meanwhile keeps it. No save: the stored copy holds the player's values already. */
function lmSettingsClearOverrides(owner: string): void {
    var live = defaultmapsettings as LmSettingsByName;
    Object.keys(_lmSettingsHeld).forEach(function (k) {
        var held = _lmSettingsHeld[k];
        if (!held || held.owner !== owner) return;
        if (live[k] === held.forced) live[k] = held.user;
        delete _lmSettingsHeld[k];
    });
    lmCellPhysicsSync(defaultmapsettings);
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
    /* the old switch is the copy of the player's choice */
    lmCellPhysicsSync(view as LmSettingsValues);
    return view;
}
function lmSettingsHeldSnapshot(): Record<string, { owner: string; forced: unknown; user: unknown }> {
    var out: Record<string, { owner: string; forced: unknown; user: unknown }> = Object.create(null) as Record<string, { owner: string; forced: unknown; user: unknown }>;
    Object.keys(_lmSettingsHeld).forEach(function (k) {
        var held = _lmSettingsHeld[k];
        if (held) out[k] = { owner: held.owner, forced: held.forced, user: held.user };
    });
    return out;
}
function lmSettingsHeldRestore(snap: Record<string, { owner: string; forced: unknown; user: unknown }>): void {
    Object.keys(_lmSettingsHeld).forEach(function (k) { delete _lmSettingsHeld[k]; });
    Object.keys(snap).forEach(function (k) {
        if (!Object.prototype.hasOwnProperty.call(snap, k)) return;
        var held = snap[k];
        if (held) _lmSettingsHeld[k] = { owner: held.owner, forced: held.forced, user: held.user };
    });
    lmCellPhysicsSync(defaultmapsettings);
}
window._lmCore_setting_writer = true;
