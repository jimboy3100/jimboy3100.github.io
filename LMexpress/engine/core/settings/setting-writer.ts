// @ts-check
/* setting-writer.js — the one writer of a gameplay setting (centralized-state STATE-11): lmSettingSet.
 * Loaded just after map-settings.js (defaultmapsettings, lmSettingValue are there by then); it runs
 * later only (a click, a hotkey, the load and import of settings), so application is there too. */
/* Set the gameplay setting key to value made to fit it (lmSettingValue): a value it refuses changes
 * nothing, returns false and is logged with why (who writes: a bug of that caller). save false: the caller saves later
 * or must not (the load, a rollback, a live preview, inside setSettings, which saves itself); else the
 * settings are saved now (application.saveSettings, which announces the change) and a refused or
 * failed save returns false (the value stays in effect for this session, as saveSettings keeps it). */
/** @template {LmSettingKey} K @param {K} key @param {unknown} value @param {string} why @param {boolean} [save] */
function lmSettingSet<K extends LmSettingKey>(key: K, value: unknown, why: string, save?: boolean): boolean {
    var v = lmSettingValue(key, value);
    if (v === undefined) { try { console.warn('[LM] setting ' + key + ': value refused (' + why + ')'); } catch (e) { } return false; }
    defaultmapsettings[key] = v;
    if (save === false) return true;
    try { return window.application.saveSettings(defaultmapsettings, 'ogarioSettings') !== false; } catch (e) { return false; }
}
window._lmCore_setting_writer = true;
