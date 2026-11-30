/* Gameplay settings (LMexpress/engine/core/settings/map-settings.js). LmSettingsValues is generated
 * (settings.generated.d.ts, node developers/tools/gen-settings-types.js); typecheck.js fails while it
 * is stale. A rule of LM_SETTINGS_SCHEMA as the comment above that object describes it. */
type LmSettingKey = keyof LmSettingsValues;
interface LmSettingRule {
    readonly owner: string;
    readonly consumers: readonly string[];
    /* [min, max, step]; step 0: any value in the range */
    readonly range?: readonly [number, number, number];
    readonly choices?: readonly (string | number)[];
    /* old keys folded into this one on load and import */
    readonly from?: readonly string[];
    /* a copy kept for scripts and older versions */
    readonly alias?: string;
}
/* the shipped defaults, frozen before anything loads a setting */
declare var LM_SETTINGS_DEFAULTS: Readonly<LmSettingsValues>;
declare var LM_SETTINGS_SCHEMA: Readonly<Record<LmSettingKey, LmSettingRule>>;
/* the live values (loadSettings / importSettings write only keys of LM_SETTINGS_DEFAULTS) */
declare var defaultmapsettings: LmSettingsValues;
/* a stored or imported value made to fit the setting, undefined when it cannot be used */
declare function lmSettingValue<K extends LmSettingKey>(key: K, value: unknown): LmSettingsValues[K] | undefined;
declare function lmSettingValue(key: string, value: unknown): boolean | number | string | undefined;
