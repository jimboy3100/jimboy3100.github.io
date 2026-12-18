type LmProfileWrite = { key: string; raw: string | null; text: string };
type LmProfilePartitionStage = (next: LmPlayerProfile[], extra: LmPlayerProfile[], visibleRaw: string | null, extraRaw: string | null, extraChanged: boolean, hiddenFirst: boolean) => boolean;
/* engine/core/app/app-menu.js (checked): the menu, the settings switches and their import / export,
 * the player profiles and the Multibox players' profiles (mbSlots), the quick panels, the main
 * buttons, spawn and death: the members of its _lmMergeDescriptors block and the fields its methods
 * keep on `this` that app.d.ts, app-core.d.ts and multibox.d.ts do not declare already (interfaces
 * merge; a member is declared in one place only). */

/* the setters an import runs after a setting changed (_lmImportLive AFTER) and the setting a
 * preset button runs after its values (setMenu presets) */
type LmAppSetter = 'setStreamMode' | 'setHideSkinUrl' | 'setShowQuickMenu' | 'setShowQuickBots' | 'setShowSkinsPanel' | 'setHideChat';
/* the method a slider or a text box runs after its value changed (addSliderBox / addInputBox) */
type LmAppCallback = 'applyHudBlur' | 'setProfileCount' | 'setMessageSound' | 'setCommandSound' | 'setvirusSound' | 'setCustomBgSectorsSymbol';
/* a quick panel (#quick-menu, #quick-bots, #quick-br, #quick-delta); null: none */
type LmQuickPanel = 'menu' | 'bots' | 'br' | 'delta';
/* setProfileCount: the selection a lower profile count cut off (p / o) and the one it gave
 * instead (fp / fo), to select it again when the count comes back */
interface LmHiddenSelection { p: ProfileId; o: ProfileId; fp: number; fo: number }
/* the profiles the open units played before an allocation (lmMbProfilesNow, mb-players.js) */
type LmMbProfilesWas = (ProfileId | -1 | undefined)[] & { skinURLs?: (string | undefined)[] };
/* _lmPersonalBests (stats/history-badges.js): the records this life broke, stamped when shown */
interface LmNewBest { mass: boolean; time: boolean; best: { m: number; t: number; g: number }; at?: number }

interface LmApplication {
    /* ---- the import and the reset of the settings ---- */
    importSettings(): void;
    /* v: the parsed import; sel(key): that part was chosen; backup / touched: the storage values
     * before the import and the keys it wrote; failed: filled with the settings that could not be
     * applied now. Returns the parts that take effect at the next load. */
    _lmImportLive(v: LmStoredSettings, sel: (key: string) => boolean, backup: Record<string, string | null>, touched: string[], failed?: string[]): string[];
    _lmImportCommandsLive(committed?: string): void;
    _lmImportProfilesLive(adoptSlots?: boolean, strict?: boolean, foreign?: boolean): boolean;
    _lmImportProfilesPending?: boolean | undefined;
    _lmImportSlotsPending?: boolean | undefined;
    _lmReadProfileValue(key: string, fallback: unknown): unknown;
    _lmImportDone(need: string[], failed: string[]): void;
    _lmResetStoredSettings(keys: string[], removedHook?: () => boolean | void): boolean;
    /* the one-time notice of the renderer fold (app-settings-storage.js; due: lmRenderBackendNote) */
    _lmRenderBackendNotice(due: boolean): void;
    restoreSettings(): void;
    _lmOptionUi(key: string): void;
    /* the Settings tab row of setting k (switch label, slider or text / choice box), null without one */
    _lmOptionRow(k: string): LmJq | null;
    /* the pending save of the settings (_lmSettingsSaveSoon: 400 ms after a slider or a toggle rests; null: none) */
    _lmSettingsSaveT?: number | null;
    /* the settings saved 400 ms after the last call (a save before then takes its place; pagehide writes it) */
    _lmSettingsSaveSoon(): void;
    /* the pending save now (none: nothing) */
    _lmSettingsSaveFlush(): void;
    /* the pagehide listener of _lmSettingsSaveSoon is added */
    _lmSettingsSaveHook?: boolean;
    /* a batch (preset, import) saves once at its end; an import names anti-aliasing itself */
    _lmBatchSave?: boolean | undefined;
    _lmSaveLocal?: { updates: Record<string, string | null>; expected?: Record<string, string | null | undefined> } | undefined;
    _lmImporting?: boolean;
    /* a slider (addSliderBox) is being dragged: setSettings does not save */
    _lmSliderInput?: boolean | undefined;
    /* the settings that have a slider, and the method each runs after a change (null: none) */
    _lmSliderCb?: Record<string, LmAppCallback | null>;
    /* moves a slider's knob to the value its hidden input holds (rangeslider.js 'update') */
    _lmSliderKnob(id: string): void;
    /* #253 ROOT-A11-05: a Settings slider and its value text show v (with knob: its rangeslider knob too) */
    _lmSliderShow(id: string, v: unknown, knob: boolean): void;
    /* _lmSliderKnob runs: the plugin's 'input' is not a drag */
    _lmKnobSync?: boolean | undefined;
    /* the Switchery switches, rangeslider sliders and Theme colour pickers of a settings sub-panel are made when it is
     * first shown (app-ui-bindings.js): kind names the maker, make makes one widget */
    _lmLazyWidgets(els: ArrayLike<Element>, kind: string, make: (el: Element) => void): void;
    /* makes the waiting widgets inside a shown panel (switchMenuTabs, the observer) */
    _lmPanelWidgets(root: Element | null | undefined): void;
    /* #253 UI5-04: each box's control (select, text, colour or range field) named by its box's title (aria-labelledby) */
    _lmLabelControls(root: ParentNode | null | undefined): void;
    /* the Switchery switch just made for box el: focusable, role switch, named by its label, aria-checked (app-ui-bindings.js) */
    _lmSwitchA11y(el: Element): void;
    /* #248 HK248-R02: a category tablist's selected tab (attr = value) marked, the row's one Tab stop, the tabs
     * controlling panel, the panel the tabpanel named by it (app-ui-bindings.js) */
    _lmTabsMark(nav: Element | null | undefined, attr: string, value: string, panel: HTMLElement | null): void;
    /* the number behind the label ids _lmSwitchA11y gave to labels of boxes without an id */
    _lmSwitchN?: number;
    /* the makers by kind, and the observer of the sub-panels that have waiting widgets */
    _lmWidgetMake?: Record<string, (el: Element) => void>;
    _lmPanelRO?: ResizeObserver | null;
    /* the pending run of _lmDepRefresh (the "Needs: ..." dimming of the Settings tab) */
    _lmDepT?: number | null;
    /* a change while the menu was hidden: _lmDepRefresh runs when it shows */
    _lmDepStale?: boolean;
    /* the presets' Undo button follows the stored snapshot (setMenu) */
    _lmPresetUndoSync?: () => void;
    /* the starter setups of the presets row (setMenu): id -> its text keys and the values it sets */
    lmPresets?: Record<string, LmPreset>;
    /* #226 the six categories of the Settings tab (setMenu): their sections by class; a section none names is in General */
    _lmSettingsCats?: LmSettingsCategory[];
    /* the category id of a section of #og-options ('general' for one no category names) */
    _lmSettingsCatOf?: (sec: Element | null) => string;
    /* a category tab: clears a typed search, shows the category at its top */
    _lmSettingsCategory?: (cat: string) => void;
    /* a jump to a setting: chooses its category (a search hiding its row is cleared); false when it is no Settings row */
    _lmSettingsReveal?: (id: string) => boolean;
    /* the one search of a menu list (Settings, Theme, Hotkeys): its box, match, debounce, hidden rows and no-match line */
    _lmListSearch(o: LmListSearchOpts): LmListSearch;

    /* ---- the player profiles ---- */
    profiling(): void;
    _lmSkinCollectionsToProfiles(): void;
    /* #240 review PACC-R08 / R12: the last load left the old skin collections for the next one (the profiles'
     * Multibox bindings could not be read) */
    _lmSkinColWait?: boolean;
    _lmReadProfileList(key: string): { raw: string | null; list: LmPlayerProfile[] };
    _lmProfileStorageFailed(): void;
    _lmProfileWriteBlocked?: boolean;
    /* #240 PACC-R21: partitions whose damaged stored list could not be backed up intact in <key>.lmBroken */
    _lmProfileDamaged?: Record<string, boolean>;
    /* #265 CRIT-PROFILE-PERSIST: the stored list changed since this tab read or wrote it (raw: the store now), so a
     * write of this tab's list is refused and the stored profiles are loaded again; the reload's timer */
    _lmProfilesStale(raw: string | null, list: LmPlayerProfile[]): boolean;
    _lmProfilesReloadT?: ReturnType<typeof setTimeout> | null;
    _lmFitProfiles(n: number, visibleRaw?: string | null, stage?: LmProfilePartitionStage): boolean;
    _lmCommitProfilePartition(next: LmPlayerProfile[], extra: LmPlayerProfile[], visibleRaw: string | null, extraRaw: string | null, extraChanged: boolean, hiddenFirst: boolean, tail?: LmProfileWrite[]): boolean;
    /* the profile count's schema range (#253 ROOT-A11-07): n is a count the list may have; the most */
    _lmProfileCountOk(n: number): boolean;
    _lmProfileCountMax(): number;
    setProfileCount(): void;
    /* the markup of profile circle i in #skins (setMenu, an import, the profile count) */
    _lmProfileBoxHtml(i: number): string;
    /* the profile's tag and nick on its circle (the box's tooltip, the circle's accessible name);
     * no i: every circle */
    _lmProfileLabels(i?: number): void;
    /* P1's identity (ogarcopythelb) from the selected profile while P1 does not play (loadProfiles,
     * setProfile); keepUnits: not while a Multibox player of ours lives */
    _lmProfileIdentity(keepUnits?: boolean): void;
    _lmHiddenSel?: LmHiddenSelection | null;
    /* t: the id of the element the marquee goes in */
    marqueeSkins(t: string): void;
    /* e: the loaded picture (a <video> for a video skin); t: the id of the preview it goes in */
    changeSkinPreview(e: LmSkinImage, t: string): void;
    /* #241 the enlarged video of the video skin popover (a: #skin-popover): bind false frees it and
     * removes its handlers, bind true then adds them (muted inline from inserted, play on shown, a
     * thumbnail started again while open paused, freed on hide) */
    _lmSkinPopoverMedia(a: LmJQuery, bind: boolean): void;
    /* #241 VP-R02: closes the open enlarged video skin preview (menu hidden, Home tab left) */
    _lmSkinPopoverClose(): void;
    /* the menuVisibility listener of _lmSkinPopoverMedia is added (once per page) */
    _lmSkinPvMenuHook?: boolean;
    /* t: the skin URL; e: the id of the preview element */
    setSkinPreview(t: string, e: string): void;
    /* the latest load of each preview (only it may show its picture) */
    _lmSkinPreviewReq?: Record<string, number>;
    _lmProfColorT?: number | null;
    /* #253 ROOT-A11-11: set while the profile tab shows a profile (its colour picker's change is not a pick) */
    _lmProfColorQuiet?: boolean | undefined;
    saveProfileFields(stageOnly?: boolean): void;
    /* #253 ROOT-A11-10: the profile fields of the menu read and normalised once (a field not there is left out) */
    _lmProfileDraft(): { nick?: string; clanTag?: string; skinURL?: string; color?: string };
    /* a profile colour: '#rrggbb' or '' (the server's colour) */
    _lmProfileColorOk(c: unknown): c is string;
    /* app-profiles.js: a new profile (number i + 1), and a stored entry made usable (a new one when it is no object) */
    _lmProfileNew(i: number): LmPlayerProfile;
    _lmProfileFix(p: unknown, i: number): LmPlayerProfile;
    findOwnedVanillaSkin(): void;
    setPlayerSettings(): void;
    /* Expanding Land: the clan tag to the server (onlyIfSet: not when it is empty) */
    sendElClanTag(onlyIfSet?: boolean): void;

    /* ---- the Multibox players' profiles (mbSlots: slot - 1 -> profile) ---- */
    /* adopt: P1 / P2 of what was stored become the selected pair; false: nothing usable stored */
    _lmMbSlotsLoad(adopt?: boolean, stored?: unknown): boolean;
    _lmCommitProfileSelection(): boolean;
    syncFromMbSlots(): void;
    eraseProfileboxShadow(): void;
    updateProfileSlotTags(): void;
    /* #240: the account badge of each profile circle (spect/mb-login.js lmMbPaccView) */
    _lmProfileAccBadges(): void;
    /* a player slot (1..6) in the session now: 2 controlled, 1 plays, 0 does not */
    _lmMbSlotState(sl: number): 0 | 1 | 2;
    /* Add Player waits for the user to choose the profile of slot (2..6): the notice, the menu */
    _lmMbAsk(slot: number): void;
    /* the profile chosen for the waiting slot; false: nothing waits */
    _lmMbAskTargetCurrent(slot: number): boolean;
    _lmMbAskPick(idx: number): boolean;
    /* the wait ends; open: Add Player opens the slot now */
    _lmMbAskEnd(open: boolean): void;
    /* the slot Add Player waits for (0: none), whether the question opened the menu during play,
     * its notice (toastr's jQuery element) */
    _lmMbAskSlot?: number;
    _lmMbAskMenu?: boolean;
    _lmMbAskSeq?: number;
    _lmMbAskOwner?: { seq: number; wasOpen: boolean; menuRev: number; connSeq: number; life: number } | null;
    _lmMbAskToast?: { length: number } | null;
    /* slot: 1..6 (a number or its text); value: a profile index (a number or its text);
     * false: refused */
    assignMbSlot(slot: number | string, value: number | string): boolean;
    /* ordinary selection (click / prev / next): promotes value to P1 and shifts P2..P6 */
    _lmPromoteProfile(value: number | string): boolean;
    prevProfile(): void;
    nextProfile(): void;
    /* value: a profile index (data-profile text) */
    selectProfile(value: number | string): void;
    /* setProfileCount: the profiles the open units played before the count changed (null: none) */
    _lmMbWas?: LmMbProfilesWas | null;
    /* the P1..P6 right-click menu closes (setUI) */
    /* the slot tags follow the players (LMEvents listeners added once) */
    _lmMbSlotEv?: boolean;

    /* ---- the menu builder ---- */
    addOption(id: string, name: string, text: string, checked: boolean): void;
    /* a label key's text, in English when the language has none */
    _lmMenuText(key: string): string;
    /* options: setting keys; section: the box's class; head: the heading's text key */
    addOptions(options: string[], section: string, head?: string): void;
    addOptionTo(section: string, option: string): void;
    /* name: a text setting; holder: the placeholder's text key; callback: run after a change */
    addInputBox(id: string, name: LmSettingKey, holder: string, callback: LmAppCallback): void;
    /* the reset button of a text box: value is its default, eventName the box's event that applies it */
    _lmAddInputReset(input: HTMLElement | null, value: unknown, eventName: 'change' | 'input'): void;
    /* the dropdown of a setting with a menu in LM_SETTINGS_SCHEMA (its options and their text keys; title settings.<name>);
     * the older form of scripts passes the title key and [value, text key] pairs */
    addChoiceBox(id: string, name: LmSettingKey, oldLabel?: string, oldChoices?: [string | number, string][]): void;
    _lmChoiceSync(name: LmSettingKey): void;
    switchMenuTabs(t: LmJq, e: string): void;
    getQuality(value: string): void;
    setCanvasScale(e: number): void;
    /* #266 FX-UI-13: the scale chosen (Quality, scale_setting) and Power Saver's limit (LMmobile.js), applied as min */
    _lmScaleChoice?: number;
    _lmPowerCap?: number | null;
    _lmSetPowerCap(cap: number | null): void;

    /* ---- the quick panels ---- */
    _lmQuickIds: Record<string, string[]>;
    quickOpenPanel(): LmQuickPanel | null;
    applyQuickPanels(): void;
    setQuickPanel(which: LmQuickPanel | null): void;
    toggleQuickPanel(which: LmQuickPanel): void;
    setShowQuickBots(): void;
    /* the HUD open before Battle Royale ('none': none): no argument reads it (undefined: none kept),
     * null forgets it */
    _lmQuickBefore(value?: string | null): string | undefined | void;
    _lmQuickBotsButton: boolean;
    _lmQuickBotsShown(): boolean;
    _lmQuickSwitchBR(inBR: boolean): void;
    _lmQuickBR?: boolean;
    _lmQuickInBR?: boolean;
    /* the Delta HUD (#quick-delta) is open: not saved, closed when the main connection leaves delt.io */
    _lmQuickDelta?: boolean;
    /* the Delta HUD's contents from LM.delta (account, shop, buffs, items; part 'items': the items only); its
     * 1 s timer runs only while it is open and something counts down */
    renderDeltaHud(part?: 'items'): void;
    _lmSyncDeltaHud(available: boolean): void;
    _lmDeltaHudTimer?: number | null;
    /* LM.delta's 'account' and 'items' listeners are on (added once, at the first draw with LM.delta) */
    _lmDeltaHudSubs?: boolean;
    /* the last sign-in note ('' none) */
    _lmDeltaMsg?: string;
    /* the use result last toasted */
    _lmDeltaUseShown?: LmDeltaUse | null;
    _lmDeltaResult(r: LmDeltaResult): void;
    _lmDeltaUseNote(): void;
    /* this page wrote _lmQuickBefore (its value in memory, read before the stored one) */
    _lmQuickBeforeOwn?: boolean;
    _lmQuickBeforeVal?: string | undefined;

    /* ---- the main buttons, play, spawn and death ---- */
    unlockButtons(): void;
    play(): void;
    onPlay(): void;
    join(): void;
    onJoin(): void;
    create(): void;
    onCreate(): void;
    onPlayerSpawn(): void;
    /* late: Expanding Land's deferred death finalised after a respawn was acknowledged (no auto-respawn) */
    onPlayerDeath(late?: boolean): void;
    /* #253 ROOT-A02-10: P1's life state (app-life-events.ts): its one writer (true: a new life started its
     * clock), its reader, the end of a life left without a death, and the cell (or, without lmStateCell, the
     * plain state) it keeps */
    _lmP1LifeTo(next: LmP1LifeState, step: LmP1LifeStep): boolean;
    _lmP1Life(): LmP1LifeState;
    _lmP1LifeEnd(): void;
    _lmP1LifeCell?: LmStateCell<LmP1LifeState> | null;
    _lmP1LifeSt?: LmP1LifeState;
    /* lost: the life ended (not only the focus moved) */
    _lmLifeInputEnd(lost?: boolean): void;
    _lmCreateTimer?: number;
    _lmJoinToken?: number;
    _lmCancelPendingJoin?(): void;
    /* the join (death, then join state) the team relay gets at its open: the intent (_lmJoinToken),
     * the game connection (_connectSeq) and the server (application.ws) it was made for (#136 join timer) */
    _lmRelayJoin?: { token: number; seq: number; ws: string } | null;
    _lmRelayJoinReady?(): void;
    _lmCreateTries?: number;
    _lmSpawnTries?: number;
    _lmSpawnEntryOwner?: {
        conn: LmConnection;
        seq: LmConnection['_connectSeq'];
        sock: LmConnection['socket'];
        life: LmConnection['_lmLife'];
        deathGen: number;
    } | null;
    _lmColorWaitGen?: number;
    /* one more at each death: a spawn retry of an older life stops */
    _lmSpawnGen?: number;
    /* #232 ARCH-03: the main player's life whose death onPlayerDeath finalised (its connection and
     * _lmLife): a second report of that death is dropped; flushData (a life ended without a death) clears it */
    _lmDeathOf?: { conn: LmConnection | null; life: number } | null;
    /* the life (_lmLifeStartAt) whose spawn event / record was sent */
    _lmEvSpawnLife?: number;
    _lmRecSpawnLife?: number;
    _lmNewBest?: LmNewBest;

    /* ---- fields this file reads that no file of the repository writes on application ---- */
    /* the camera of an older core (scaled by setCanvasScale when it is a number) */
    viewX?: number;
    viewY?: number;
    /* nothing writes it on application (the connection's is legendmod.serverType): read by
     * setMainButtons, always undefined */
    serverType?: string;
}

/* a starter setup of the presets row (setMenu): its name and tip text keys, its English name, the
 * settings it sets and the text keys of those that have no menu label */
/* #226 a category of the Settings tab: id, the text key of its name, its icon class, the classes of its sections */
interface LmSettingsCategory { id: string; key: string; icon: string; groups: string[] }
/* application._lmListSearch: the box's input id, its no-match line's id, the placeholder's text key, an extra class
 * of the box; the list's sections, the rows of a section, a section's heading (a hit shows all its rows), a row's text
 * (default: its own text without dropdown choices); before: run first with the folded query, returns the hits listed
 * elsewhere (no no-match line beside them); after: run last; quiet: the box's input and change events stay in it */
interface LmListSearchOpts {
    id: string;
    emptyId: string;
    placeholder: string;
    wrapClass?: string;
    /* the box sits above its list's panel, not inside it: it adds the panel's own top space (12px), so every tab's
     * search has the same distance from its tab row */
    abovePanel?: boolean;
    quiet?: boolean;
    sections(): ArrayLike<HTMLElement>;
    items(sec: HTMLElement): ArrayLike<HTMLElement>;
    head?(sec: HTMLElement): string;
    text?(row: HTMLElement): string;
    before?(q: string): number;
    after?(q: string): void;
}
/* box: the search box (with input), empty: the no-match line, both for the caller to place; query: the folded typed
 * text; fold: the accent and case folding; apply: filter now; reset(keep): a pending filter dropped, the typed text
 * cleared (keep: it stays), filtered again */
interface LmListSearch {
    box: HTMLElement;
    input: HTMLInputElement;
    empty: HTMLElement;
    query(): string;
    fold(s: unknown): string;
    apply(): void;
    reset(keep?: boolean): void;
}
interface LmPreset { key: string; en: string; tip?: string; set: Record<string, boolean | number | string>; lbl?: Record<string, string> }

/* defaultmapsettings read or written under a key the code has as a string (a key that is no
 * setting reads undefined) */
type LmSettingsByName = LmSettingsValues & { [key: string]: unknown };
/* the field of the removed favourite stars an older save may have (loadProfiles deletes it) */
interface LmPlayerProfile { fav?: unknown }

/* a jQuery collection: what $ returns (config.d.ts) */
type LmJq = LmJQuery;
/* a jQuery event object: the fields the handlers here read (target: the element the event is for) */
interface LmJqEvent {
    target: HTMLElement;
    type: string;
    key?: string;
    keyCode?: number;
    /* the modifiers of a key event (the category tabs' keys, app-ui-bindings.js) */
    ctrlKey?: boolean;
    altKey?: boolean;
    metaKey?: boolean;
    shiftKey?: boolean;
    clientX?: number;
    clientY?: number;
    preventDefault(): void;
    stopPropagation(): void;
    stopImmediatePropagation(): void;
}
/* an instance of the vendor rangeslider.js plugin (vendor/rangeslider.min.js): the members app-ui-bindings.ts
 * reads and patches on its prototype (the menu scale fix). DIMENSION / DIRECTION come from the plugin's
 * orientation table (horizontal: width / left, vertical: height / top); $range is its track (jQuery), read
 * here only as the first element */
interface LmRangeSlider {
    DIMENSION: 'width' | 'height';
    DIRECTION: 'left' | 'top';
    $range?: ArrayLike<LmRangeTrack>;
    _lmScaleFix?: boolean;
    getRelativePosition(...a: unknown[]): number;
    getPositionFromNode(n: HTMLElement | null, ...a: unknown[]): number;
}
/* the slider's track element as the scale fix reads it: offsetWidth / offsetHeight by the name built from
 * DIMENSION ('offset' + 'Width'), and its screen rect by side ('width', 'height', 'top', 'left') */
type LmRangeTrack = { getBoundingClientRect?: () => { [side: string]: number } } & { [offsetDim: string]: number };
/* application under a name the code has as a string (a setting switch's id) */
type LmAppByName = LmApplication & { [key: string]: unknown };

/* the HTML timers accept null (it converts to 0: no timer) */
declare function clearTimeout(id: number | null | undefined): void;
declare function clearInterval(id: number | null | undefined): void;

/* an expando setSkinPreview writes on its preview <img> / <video> (no browser reads it) */
interface Video { referrer?: string }

/* checkVideos3, pauseVideos: engine/core/app/video-skins.js; buyBoost, useBoost, LegendModSpawn: engine/core/agar-config/agar-actions.js (checked) */

/* ---- TYPE-W2: the window names engine/core/app/app-menu*.js and engine/core/settings read or write,
 * each with the file that writes it ---- */
interface Window {
    /* app/app-menu.js (modules/settings/settings-ui.js starts it): the settings an import changed that
     * need a reload (null: no import runs); a reload is on its way */
    _lmImportReload: string[] | null;
    _lmSettingsReload: boolean;
    /* agar.io's page (index.html): its offerwall and video windows (app-menu-visibility.js closes them
     * when they are open) */
    closeOfferwall: () => void;
    closeVideoContainer: () => void;
    /* settings/settings-theme.js: defaultmapsettings under its old name (the old readers index it by name) */
    get legendmod5(): LmSettingsByName;
    set legendmod5(v: LmSettingsValues);
    /* settings/theme-presets.js: the main player's cells by id (merge timer history; world/cell-labels.js
     * fills it, engine/mergetimer.js and anti.js read it), made as an empty array */
    get playerCellsId(): Record<string, LmMergeCellData>;
    set playerCellsId(v: Record<string, LmMergeCellData> | never[]);
    /* settings/theme-presets.js (LMexpress/shop/shop.js fills it): the animated skins' URLs */
    tempAnimatedCoolArray: string[];
}
