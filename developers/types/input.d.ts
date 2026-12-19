/* The input area: engine/core/input/hotkeys-setup.js (window.hotkeysSetup, the Hotkeys window) and
 * input-handlers.js (keyboard and mouse handlers, the main menu fit, the protobuf reader), both
 * checked, and the hotkey globals of engine/hotkeysCommand.js (unchecked) they use by their bare
 * name. changeUrl (input-handlers.js): app.d.ts. hotkeys, hotkeysCommand, keyBlind and LMi18n are
 * declared let / const (they are window properties at run time): a declared var also types
 * window.<name> (Window & typeof globalThis) for every checked file, which read them through window
 * with their own checks. */

/* engine/hotkeysCommand.js: one command of the Hotkeys window (hotkeysCommand['hk-feed'] ...).
 * label: a getter reading the language packs (type 'command': the quick chat text chatCommand[id
 * without 'hk-']); defaultKey: '' when the command has none; keyUp: null when the key only presses.
 * type 'command' rows show the chat text field (setHotkeysMenu). */
interface LmHotkeyCommand {
    readonly label: string;
    /* what the command does, the tooltip of its row in the Hotkeys window (a few commands) */
    readonly desc?: string;
    defaultKey: string;
    keyDown(): void;
    keyUp?: (() => void) | null;
    /* a keyboard press of it, run by the key handler instead of keyDown (hk-closeWindow: the close route had the
     * press first, on window; a press it let through opens the menu) */
    keyPress?: () => void;
    type: 'normal' | 'command' | 'special';
}
declare let hotkeysCommand: Record<string, LmHotkeyCommand>;
/* key name ('W', 'CTRL+E', 'MOUSE WHEEL', ...) -> command id ('hk-feed'). 'spec-messageKey': the key
 * of hk-chatMessage ('' when unbound), the one key that may run while typing in #message
 * (syncMessageKey). 'spec-freeSpectate' is an old-version read-only compatibility
 * mirror of the canonical hk-freeSpectate key, never an additional dispatched action.
 * Stored as ogarioHotkeys; window.hotkeys is the same object. */
declare let hotkeys: Record<string, string>;
/* key name -> the game took its keydown and its keyup has not come yet (input-handlers.js) */
declare let keyBlind: Record<string, boolean>;
/* window.changeHistory (input-handlers.js): history.replaceState to this URL */
declare function changeHistory(value: string): void;
/* window.resetonkeydown (input-handlers.js): a public no-op kept for scripts (#266 FX-INPUT-07) */
declare function resetonkeydown(): void;
/* window.LMi18n (languages/lm-i18n.js): only the call hotkeys-setup.js makes by the bare name (after
 * checking window.LMi18n); onChange returns the function that removes the listener (const: see above) */
declare const LMi18n: LmI18nApi;
/* lmMultiboxControlledPlayer: engine/core/multibox/mb-camera-hud.js (checked), typed by its JSDoc */

/* window.LMGamepad (engine/gamepad.js) as the Hotkeys window uses it (hotkeysSetup.pad()): the pad
 * buttons are key names 'PAD A' ...; bind / free change the map in memory, commit saves it (false:
 * the storage refused it), resetMap(true) the defaults in memory only */
interface LmHotkeyPad {
    padIndex(key: string): number;
    keysOf(command: string): string[];
    /* what the button ran before (a command id), null for a bad index or command */
    bind(index: number, command: string): unknown;
    free(command: string): void;
    commit(): boolean;
    resetMap(temp?: boolean): void;
}
/* numeric and boolean tuning options for engine/gamepad.js and modules/gamepad-ui.js */
interface LmGamepadNumOpts {
    gamepadDeadzone: number;
    gamepadMoveRange: number;
    gamepadMoveCurve: number;
    gamepadZoomSens: number;
    gamepadTrigger: number;
}
interface LmGamepadBoolOpts {
    gamepadInvertX: boolean;
    gamepadInvertY: boolean;
    gamepadInvertZoom: boolean;
    gamepadVibrate: boolean;
}
type LmGamepadOpts = LmGamepadNumOpts & LmGamepadBoolOpts;
type LmGamepadOptsDef = {
    [K in keyof LmGamepadNumOpts]: [number, number, number];
} & {
    [K in keyof LmGamepadBoolOpts]: boolean;
};
/* older Firefox Gamepad haptic API (no longer in lib.dom.d.ts) */
interface Gamepad {
    readonly hapticActuators?: readonly { pulse(value: number, duration: number): Promise<boolean> }[];
}
/* the effects a pad's actuator plays (Gamepad Extensions; not yet in lib.dom.d.ts, absent in older browsers) */
interface GamepadHapticActuator {
    readonly effects?: readonly string[];
}
/* window.LMGamepad (engine/gamepad.js) */
interface LmGamepad extends LmHotkeyPad {
    readonly BUTTON_NAMES: string[];
    KEY_NAMES: string[];
    OPTS: LmGamepadOptsDef;
    defaultMap(): Record<number, string>;
    getMap(): Record<number, string>;
    setButton(i: number, action: string): boolean;
    getOpts(): LmGamepadOpts;
    setOpts(o: Partial<LmGamepadOpts>): void;
    resetOpts(): void;
    restore(snap: unknown): void;
    setSuspended(on: boolean): void;
    buttonDown(b: GamepadButton | null | undefined, i: number): boolean;
    /** focus >= 0: only a hold that started at that lmMbPlayers.focusSeq */
    isHeld(id: string, focus?: number): boolean;
    cancelHolds?: () => void;
    suggestDeadzone(drift: unknown): number;
    /** true when a rumble was started; settled(ok) follows once, ok only when the pad played it */
    testRumble(pad: Gamepad | null | undefined, settled?: (ok: boolean) => void): boolean;
    canVibrate(pad: Gamepad | null | undefined): boolean;
    pads(): Gamepad[];
    openWindow(): void;
    _cleanConfig(c: unknown): { v: number; map: Record<number, string> };
    _cleanOpt(k: string, v: unknown): number | boolean | undefined;
    _stickOffset(x: unknown, y: unknown, dz: number, curve: number, invX?: boolean, invY?: boolean): [number, number] | null;
    _buttonDown(b: GamepadButton | null | undefined, i: number, thr: number): boolean;
}
/* window.LMGamepadUI (modules/gamepad-ui.js) */
interface LmGamepadUI {
    open(): void;
    close(): void;
    isOpen(): boolean;
    show(name: 'tuning' | 'test'): void;
}
interface Window {
    LMGamepad?: LmGamepad;
    LMGamepadUI?: LmGamepadUI;
    /* engine/core/boot/lib-guard.js makes it (one object under both names); hotkeys-setup.js and
     * input-handlers.js fill it */
    hotkeysSetup: LmHotkeysSetup;
    legendmod6: LmHotkeysSetup;
}

/* #248: one category of the Hotkeys tab (hotkeys-setup.js _lmHkCats): its id, the pack key of its name, its
 * icon class and the command ids (including Free Spectate and the gamepad block) it holds */
interface LmHotkeyCategory {
    id: string;
    key: string;
    icon: string;
    ids: string[];
}
/* window.hotkeysSetup (alias window.legendmod6): the members hotkeys-setup.js merges into it and the
 * fields input-handlers.js adds */
interface LmHotkeysSetup {
    /* the last key set on a field and that field (pressing it again on the same field does nothing) */
    lastPressedKey: string;
    lastKeyId: string;
    /* queueSave's timer (null: no save waiting); the last save failed (flushSave tries again) */
    _lmSaveT: ReturnType<typeof setTimeout> | null;
    _lmSaveFailed: boolean;
    _lmHotkeysReadBlocked?: boolean;
    _lmCommandsReadBlocked?: boolean;
    /* the stored hotkeys and chat commands not read yet (loadHotkeys): their saves are refused */
    _lmHotkeysLoadPending?: boolean;
    _lmCommitBindings(): boolean;
    /* the stored chat commands (load and import) into the running ones, over the defaults */
    _lmCommandsMerge(stored: Readonly<Record<string, unknown>>): void;
    /* #212: the hotkeys' rows (each command's keys) and the stored map with this tab's
     * changed rows put over it (map-settings.js lmBagText); knownRaw: the stored ogarioHotkeysKnown */
    _lmHotkeyRows(map: Readonly<Record<string, string>>): Record<string, string>;
    _lmHotkeyMerge(stored: Record<string, unknown> | null, seen: LmBagSeen, rows: Record<string, string>, knownRaw: string | null): LmBagWrite;
    /* a pad button changed in this window: saveHotkeys commits the pad map */
    _lmPadDirty: boolean;
    defaultMessageKey: string;
    /* unique keyboard default of hk-freeSpectate, independent of Double Split (Q) */
    defaultFreeSpectateKey: string;
    /* the exact className of the key fields (found by it, never by one class) */
    inputClassName: string;
    /* input-handlers.js: the field (its id) whose bare Shift / Ctrl / Alt is bound when released
     * alone, and which of them ('' / undefined: none waiting) */
    _lmShiftPending?: string;
    _lmModPending?: string;
    /* setHotkeysMenu's language listener (its remover) */
    _lmHkI18n?: () => void;
    /* hotkeys-setup.js init(): data-loading vs menu construction state (AM4) */
    _lmHotkeysInitState?: 'starting' | 'loaded' | 'failed';
    loadDefaultHotkeys(): void;
    loadHotkeys(): void;
    migrateBrowserSpecificHotkeys(): void;
    /* migrate the legacy alias without commandeering another action's key */
    normalizeFreeSpectate(legacy?: boolean): boolean;
    addMissingDefaultHotkeys(known?: unknown): void;
    /* returns how many mouse buttons were bound */
    migrateMouseControls(): number;
    /* false when the storage refused it (said so) */
    saveHotkeys(): boolean;
    queueSave(): void;
    flushSave(): void;
    /* leaving the Hotkeys tab or the menu: blur a key field, drop a waiting modifier, save now, close a heading tip
     * (scope: where a focus is let go, '#hotkeys' when left out) */
    leaveHotkeys(scope?: string): void;
    /* #248: the Hotkeys tab's categories (ids: the commands, rows and controls of each; a command no list names
     * is in gameplay, a chat command in commands), the one shown, a row's category, showing one, a category tab,
     * and a jump's reveal (false: not in the list) */
    _lmHkCats: LmHotkeyCategory[];
    _lmHkCat: string;
    /* the search box of the tab (application._lmListSearch; null before the tab is built) */
    _lmHkSearch?: LmListSearch | null;
    _lmHkCatOf(id: string): string;
    _lmHkShow(c: string): void;
    _lmHkCategory(c: string): void;
    _lmHkReveal(id: string): boolean;
    saveCommands(): void;
    resetHotkeys(): void;
    showAllKeys(): void;
    pad(): LmHotkeyPad | null;
    setHotkeysMenu(): void;
    /* the key name of a key event ('CTRL+E', 'NUM1', 'F13', '' for a bare modifier release and for any key but Meta with Cmd held ...) */
    getPressedKey(key: Pick<KeyboardEvent, 'keyCode' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey' | 'key'> & { code?: string; isComposing?: boolean }): string;
    /* mouse button (event.which 1-5) -> its key name */
    mouseKeys: Record<number, string>;
    mouseKey(which: number): string;
    isMouseKey(key: string): boolean;
    keysOf(id: string): string[];
    keysText(id: string): string;
    showKeys(id: string): void;
    /* the default key it bound, false when it is taken or there is none */
    setDefaultHotkey(id: string): string | false;
    setHotkey(key: string, id: string): void;
    /* the free spectate key ('' when its row is cleared) and setHotkey for its row (a keyboard key
     * without Ctrl / Alt / Cmd, or DEL) */
    freeSpectateKey(): string;
    setFreeSpectateKey(key: string): void;
    syncMessageKey(): void;
    refreshHotkeysMenu(): void;
    init(): void;
}

/* hotkeys-setup.js migrateMouseControls: one old "Mouse control" switch: [its switch, its command
 * setting, the mouse button (event.which), the command it ran when the setting names none] */
type LmOldMouseControl = [
    'mouseSplit' | 'mouseFeed' | 'mouseWheelClick' | 'mouseCommand4' | 'mouseCommand5',
    'leftClick' | 'rightClick' | 'middleClick' | 'mouse4Click' | 'mouse5Click',
    number,
    string
];

/* input-handlers.js: the main menu fit (window.lmMenuFit.plan / .state for LMmobile and tests).
 * LmMenuFitInput: the window (vw, vh), margin, the menu's width, the wanted scale (hudScale), the
 * height of everything but the open tab's scroll list (fixedH) and of the other columns (othersH);
 * designMax / regionContent (the list's stylesheet height and content) are read only when hasRegion. */
interface LmMenuFitInput {
    vw: number;
    vh: number;
    margin: number;
    minRegion: number;
    menuW: number;
    desired: number;
    hasRegion: boolean;
    othersH: number;
    fixedH: number;
    designMax: number;
    regionContent: number;
    /* #219 phones: the interface scale (_lmUiScale) applied to the plan for desired */
    rel?: number | undefined;
}
/* the fitted scale, the list's height (-1: no list), the menu's top / centre and height */
interface LmMenuFitPlan { scale: number; region: number; top: number; height: number; left: number; }
/* #233 DLM-R03: a phone touch control's drawn box (screen px) the menu is fitted beside (LMmobile menuAvoid);
 * soft: a HUD box, never covered more than the whole-window fit covers it, never a reason to move the menu */
interface LmMenuFitRect { left: number; top: number; right: number; bottom: number; soft?: boolean; }
/* what ogarhusettings keeps between fits: the observers, the pending frame, the last window size,
 * the watched list and the perfect-scrollbar state, the last input and plan */
interface LmMenuFitState {
    raf?: number;
    ro?: ResizeObserver;
    rowRo?: ResizeObserver;
    /* #320: the leaderboard element observed for the desktop fit */
    lb?: HTMLElement | null;
    rowMo?: MutationObserver;
    watched?: HTMLElement | null;
    vw?: number;
    vh?: number;
    input?: Partial<LmMenuFitInput>;
    plan?: LmMenuFitPlan;
    psRegion?: HTMLElement;
    psSH?: number;
}
/* an element whose inline style is written by property name (ogarhusettings) */
type LmStyleByName = HTMLElement & { style: CSSStyleDeclaration & Record<string, string> };

/* ---- TYPE-W2: the window names engine/core/input and engine/hotkeysCommand.js read or write ---- */
interface Window {
    /* engine/gamepad.js: the file has run (a second copy returns) */
    _lmGamepadLoaded?: boolean;
    /* engine/hotkeysCommand.js: the hotkey commands (the bare global hotkeysCommand, above), read
     * through window by engine/gamepad.js, engine/core/app/app-menu.js and modules/smalltools.js */
    hotkeysCommand: Record<string, LmHotkeyCommand>;
    /* app/app-menu.js (input-handlers.js, gui-context-chat.js read it): the hotkeys (see hotkeys above) */
    hotkeys: Record<string, string>;
    /* input-handlers.js: a hotkey command is held, the held feed macro, the input setup (and its done
     * flag), the main menu fit (window.LMMenuFit), the old key listener hook and the blind spectate */
    _lmHotkeyHeld: (command: string) => boolean;
    /* the release of a hold command: its keyUp on the last release (#266 FX-INPUT-02); false: no keyUp */
    _lmCommandUp?: (command: string) => boolean;
    _lmMacroFeedHeld: () => boolean;
    _lmInitInputHandlers: () => void;
    _lmInputHandlersBound: boolean;
    _lmMenuFitPlan: (o: LmMenuFitInput) => LmMenuFitPlan;
    addKeyListeners?: ((...args: unknown[]) => void) | undefined;   /* (the browser probes read it too) */
    spectateBlind: () => void;
}
