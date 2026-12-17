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
    /* the Settings dropdown (application.addChoiceBox): each offered value as text, in menu order -> the text
     * key of its name (the title is settings.<key>) */
    readonly menu?: Readonly<Record<string, string>>;
}
/* the shipped defaults, frozen before anything loads a setting */
declare var LM_SETTINGS_DEFAULTS: Readonly<LmSettingsValues>;
declare var LM_SETTINGS_SCHEMA: Readonly<Record<LmSettingKey, LmSettingRule>>;
/* the live values (loadSettings / importSettings write only keys of LM_SETTINGS_DEFAULTS) */
declare var defaultmapsettings: LmSettingsValues;
/* lmSettingValue (a stored or imported value made to fit the setting, undefined when it cannot be used)
 * is typed where it is defined (map-settings.js, JSDoc @overload): a declaration here and the checked
 * function there would be two definitions of one function. */
/* lmSettingWrite (setting-writer.js, #232 ARCH-01): what a write of a gameplay setting is. 'load': a stored
 * value read again; 'repair': the owner fits or puts back a value; 'user': the player's (a script's, a
 * preset's, an import's, Undo's) choice. A value shown for a while is an override (lmSettingsOverride) */
type LmSettingWriteMode = 'load' | 'repair' | 'user';
/* a write done: the key written (cellPhysicsMode for the old jellyPhisycs), the value, the one before, unchanged */
interface LmSettingWriteResult {
    readonly key: LmSettingKey;
    readonly value: unknown;
    readonly previous: unknown;
    readonly same: boolean;
}

/* window.Settings (alias of the bare global Settings, engine/core/boot/lib-guard.js): the theme
 * object. settings-theme.js merges these members into it (_lmMergeDescriptors) and sets the few
 * marked below at run time; nothing else adds to it. */
/* the <style> elements addCustomCSS makes on first use (one per theme CSS builder) */
type LmThemeCssName =
    | 'menuMainColorCSS' | 'menuPanelColorCSS' | 'menuTextlColorCSS' | 'menuTextColorCSS' | 'menuButtonsCSS'
    | 'menuBgCSS' | 'menuBgVarCSS' | 'menuBlurCSS' | 'hudCSS' | 'hudFontVarCSS' | 'hudScaleVarCSS' | 'hudTransparencyCSS' | 'chatCSS' | 'chatScaleCSS'
    | 'cursorCSS' | 'lmWinCSS';
/* the jQuery wrapper of one such <style> (the calls addCustomCSS makes) */
interface LmThemeStyle {
    text(): string;
    text(css: string): unknown;
}
/* the theme method a control calls after a change (the add*Box callback names): one taking no
 * argument, or for addPresetBox one taking the chosen preset */
type LmThemeSetter =
    | 'setBgColor' | 'setFoodColor' | 'setIndicatorColor' | 'setSectorsCount' | 'setGameFilter' | 'setMenuOpacity' | 'setMenuBlur'
    | 'setMenuMainColor' | 'setMenuButtons' | 'setMenuPanelColor' | 'setMenuTextColor' | 'setMenuBg' | 'setHudColors' | 'setHudTransparency'
    | 'setHudFont' | 'setHudScale' | 'setHudCorners' | 'setChatColors' | 'setChatScale' | 'setMiniMapSectorsColor'
    | 'setMiniMapFont' | 'setMiniMapWidth' | 'setMiniMapSectorsOpacity' | 'setCustomBackground' | 'setCustomCursor';
type LmThemeValueSetter = 'changeIndicators' | 'changeGraphics';
/* the vendor bootstrap-colorpicker 2.3.6: its colour and the instance kept as $(el).data('colorpicker') (the
 * parts the HEX colour fields use; a Theme box's stand-in before its picker is made has no picker) */
interface LmColorpickerColor { toRGB(): { r: number; g: number; b: number; a: number }; toHex(): string; }
interface LmColorpickerInst {
    picker?: ArrayLike<HTMLElement>;
    element?: ArrayLike<HTMLElement>;
    color?: LmColorpickerColor;
    setValue?(value: string): void;
    show?(): void;
    hide?(): void;
}
type LmThemeCssSlots ={ [K in LmThemeCssName]?: LmThemeStyle | null };
interface LmSettingsTheme extends LmThemeCssSlots {
    /* true until loadThemeSettings reads the stored theme (a save before it is refused) */
    _lmThemeLoadPending: boolean;
    /* the stored theme could not be read or migrated: persistence paused until reload or import */
    _lmThemeReadBlocked?: boolean;
    /* lmToggleBigMinimap (#253 ROOT-A11-03): the enlarged width (0: not big) and the chosen width it enlarged
     * (setMiniMap keeps the big minimap while the theme's width is still that one); defaultSettings keeps the chosen width */
    _lmMiniBigOrig?: number;
    _lmMiniBigW?: number;
    /* the effective minimap geometry (the big minimap or the chosen width): what draws, sizes and maps the minimap reads */
    lmMiniMapW(): number;
    lmMiniMapTop(): number;
    /* app-theme-apply.js: the minimap box (and its canvases before the first frame) at the effective geometry */
    _lmMiniMapFit(): void;
    /* set while the Theme workshop sets the controls (the tab's auto-save skips its input) */
    _lmThemeQuiet?: boolean | undefined;
    /* #266 FX-UI-40: the preview mode of the Theme workshop: asked by saveThemeSettings first, false: no save now */
    _lmThemeSaveGate?: (() => boolean) | null;
    /* app-theme-controls.js (#253 ROOT-A11-01 / -05): a theme value's controls shown from its live value, and the
     * one application of a set of theme values ('fit': through lmThemeWrite; 'as-is': already checked) */
    showThemeControl(k: string): void;
    lmThemeApply(values: Record<string, unknown>, how: 'fit' | 'as-is'): string[];
    /* setThemeMenu: drop (true: one was waiting) / run now / start the pending auto-save of the Theme tab */
    _lmThemeSaveCancel?: () => boolean;
    lmFlushThemeSave?: () => void;
    _lmThemeSaveSoon?: () => void;
    loadThemeSettings(): void;
    saveThemeSettings(): void;
    /* #212 settings-theme.js: the HUD pictures and titles in the theme and their own keys */
    _lmHudKept: Record<string, string> | null;
    _lmHudUnread: Record<string, boolean> | null;
    _lmHudShown: Record<string, string> | null;
    _lmHudFold(): boolean;
    /* #212 F05: writes the changed own keys before the theme write; throws (nothing of its own left) when one cannot be
     * written; returns the undo of what it wrote (a refused theme write) */
    _lmHudKeep(t: LmThemeByName, plan?: LmSyncHudPlan): () => void;
    _lmHudSet(key: string, val: string): boolean;
    setHudPictures(): void;
    lmToggleBigMinimap(): void;
    /* #270 MM-06: the big minimap fitted again to the window now (the viewport resize owner) */
    _lmMiniBigRefit(): void;
    restoreThemeSettings(): void;
    addCustomCSS(name: LmThemeCssName, css: string): void;
    addPresetBox(id: string, name: string, options: Record<string, { readonly name: string }>, value: string, callback: LmThemeValueSetter): void;
    _lmAddThemeColorBox(id: string, name: string, callback: LmThemeSetter | undefined, format: 'hex' | 'rgba'): void;
    addColorBox(id: string, name: string, callback?: LmThemeSetter): void;
    /* HEX colour fields (app-theme-controls.js, the setting hexColorFields): the field of every in-game colour picker */
    _lmHexParse(text: string, alpha: boolean): string | null;
    _lmHexOf(color: LmColorpickerColor, alpha: boolean): string;
    _lmHexFieldsOn(): boolean;
    _lmHexMark(field: HTMLInputElement, ok: boolean): void;
    _lmHexShow(field: HTMLInputElement, cp: LmColorpickerInst): void;
    _lmHexApply(field: HTMLInputElement, cp: LmColorpickerInst): boolean;
    _lmHexFieldAdd(cp: LmColorpickerInst, box: HTMLElement): HTMLInputElement;
    _lmHexFieldEvent(type: string, el: Element | null): void;
    _lmHexFieldsApply(): void;
    addRgbaColorBox(id: string, name: string, callback?: LmThemeSetter): void;
    addSliderBox(id: string, name: string, min: number, max: number, step: string | number, callback?: LmThemeSetter): void;
    addThemeCheckBox(id: string, name: string, callback?: LmThemeSetter): void;
    _lmThemeText(name: string): string;
    addInputBox(id: string, name: string, holder: string, callback: LmThemeSetter): void;
    addCursorBox(id: string, url: string): void;
    setFont(id: string, fontFamily: string): void;
    addFontBox(id: string, name: string, callback?: LmThemeSetter): void;
    setFontFamily(name: string): string;
    setFontWeight(name: string): number;
    /* the LM_THEME_FONTS entry of a font select value (Ubuntu for an unknown one); the lazily loaded fonts
     * (css query -> its stylesheet was added) and their loader; the font select preview (first use of a select) */
    _lmThemeFont(name: string): LmThemeFont;
    _lmFontCss?: Record<string, boolean>;
    _lmThemeFontLoad(font: LmThemeFont): void;
    _lmFontPreview?: boolean;
    _lmFontSelectPreview(): void;
    setThemeMenu(): void;
    setFonts(): void;
    setBgColor(): void;
    setFoodColor(): void;
    setIndicatorColor(): void;
    setCustomBackground(): void;
    setCustomCursor(): void;
    setMenu(): void;
    changeIndicators(value: string): void;
    changeGraphics(value: string): void;
    setMenuOpacity(): void;
    setMenuBlur(): void;
    setMenuMainColor(): void;
    /* #266 FX-SET-05: the one writer of the menu colour variables and the window accent */
    _lmMenuVars(): void;
    setMenuPanelColor(): void;
    setMenuTextColor(): void;
    setMenuButtons(): void;
    setMenuBg(): void;
    setHud(): void;
    setHudCorners(): void;
    setHudColors(): void;
    setHudTransparency(): void;
    setHudFont(): void;
    /* value (#266 FX-UI-14): a new hudScale from outside the Theme slider (the phone pinch): written, shown on the
     * slider and saved here */
    setHudScale(value?: number): void;
    setChat(): void;
    setChatColors(): void;
    setGameFilter(): void;
    setChatScale(): void;
    setMiniMap(): void;
    switchOnlineStatus(): void;
    setMiniMapFont(): void;
    setMiniMapWidth(): void;
    setMiniMapSectorsColor(): void;
    setSectorsCount(): void;
    setMiniMapSectorsOpacity(): void;
    setTheme(): void;
    init(): void;
}
interface Window {
    Settings: LmSettingsTheme;
}
