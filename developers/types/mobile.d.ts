/* The phone controls (LMmobile/LMmobile.js, LMmobile/LMmobile-editor.js) and the old root files
 * LMexpress/i18n.js and LMexpress/proto.decoder.js: the page globals they use by their bare name,
 * with the file that defines them. */

/* LMexpress/vendor/protobuf.min.js (protobufjs): the part proto.decoder.js uses, and encode (the
 * client's own requests: window.mesega.encode({ contentType, uncompressedData }).finish()) */
interface LmProtobufReader {
    readonly buf: Uint8Array;
    pos: number;
    readonly len: number;
    uint32(): number;
    uint64(): number | LmProtoLong;
    skipType(wire: number): void;
}
interface LmProtobufType<T = LmProtoFields> {
    setup?(): void; // protobuf.js reflected type: generate its decode function
    /* a decoded message: the fields of the proto schema as the server sent them (packets.d.ts) */
    decode(data: Uint8Array | LmProtobufReader, length?: number): T;
    /* a message object of the schema (its plain fields); finish() gives its bytes */
    encode(message: object): { finish(): Uint8Array };
}
/* a message type of the parsed schema: Data is the envelope, uncompressedData the message under it */
interface LmProtobufRoot {
    lookupType(name: 'Data'): LmProtobufType<LmProtoEnvelope>;
    lookupType(name: 'uncompressedData'): LmProtobufType<LmProtoMessage>;
    lookupType(name: string): LmProtobufType;
}
declare var protobuf: {
    parse(source: string, options?: { keepCase?: boolean }): { root: LmProtobufRoot };
    Root: unknown; Type: unknown; Field: unknown;
    Reader?: { create(data: Uint8Array): LmProtobufReader };
};

/* LMmobile/LMmobile-editor.js: the control editor's shapes (the storage format is in the file's header comment) */

/* the two screen orientations, each with its own layout */
type LmMobileOrient = 'landscape' | 'portrait';

/* one entry of CONTROLS: id, the name's key in the language packs (lk) with its {0} (lv), the
 * handle's symbol, zone (the joystick zone, not a button), hide (the player may hide it), act (no
 * taps while the main menu is open once moved) */
interface LmMobileControlDef {
    id: string; lk: string; lv?: number[]; icon?: string; zone?: boolean; hide?: boolean; act?: boolean;
}

/* one control in a layout: centre (cx, cy) as a fraction of the screen; a button has its size
 * factor s, opacity o and hide; the joystick zone its size w / h as a fraction of the screen */
interface LmMobileControlPos {
    cx: number; cy: number; s?: number; o?: number; hide?: boolean; w?: number; h?: number;
}

/* the placed controls of one orientation, by control id */
interface LmMobileLayout { controls: { [id: string]: LmMobileControlPos } }

/* a layout per orientation (null: the controls stay in their usual places) */
interface LmMobileLayoutPair { landscape: LmMobileLayout | null; portrait: LmMobileLayout | null }

/* localStorage 'lm-mobile-layouts' once checked (cleanStore) */
interface LmMobileLayoutStore {
    v: number; current: LmMobileLayoutPair; named: { [name: string]: LmMobileLayoutPair };
    active: string | null; snap: boolean; barBottom: boolean;
}

/* the value ranges: [min, max] of the size factor, opacity, joystick zone width and height */
interface LmMobileLimits { s: number[]; o: number[]; zw: number[]; zh: number[] }

/* a size in px */
interface LmMobileSize { w: number; h: number }

/* a rectangle in px, x / y = left / top */
interface LmMobileRect { x: number; y: number; w: number; h: number }

/* a thing of the overlap check: a control's handle or a fixed part of the screen (fixed: the
 * editor does not move it; round: tested as a circle; lk / lv: its name, as in LmMobileControlDef) */
interface LmMobileOverlapItem extends LmMobileRect {
    id: string; lk?: string; lv?: number[] | undefined; round?: boolean; fixed?: boolean;
}

/* the inline style properties apply() writes on a slot */
type LmMobileSlotStyle = 'display' | 'width' | 'height' | 'left' | 'top' | 'transform' | 'opacity';

/* the computed style lengths boxSize() reads */
type LmMobileBoxProp = 'width' | 'height' | 'paddingLeft' | 'paddingRight' | 'paddingTop' | 'paddingBottom'
    | 'borderLeftWidth' | 'borderRightWidth' | 'borderTopWidth' | 'borderBottomWidth';

/* a node met while looking for the handle under a finger (target()): elements have getAttribute */
type LmMobileHitNode = Node & { getAttribute?: (name: string) => string | null };

/* window._lmMobileHost, set by LMmobile.js: the part the editor uses */
interface LmMobileEditorHost {
    prefs: { btnOpacity: number };
    root: { drawer?: HTMLElement | null };
    /* the touch controls by id (null: not made in this mode) */
    controls(): { [id: string]: HTMLElement | null };
    /* puts a moved control back into its group */
    home(id: string, el: HTMLElement): void;
    /* the joystick's zone in px (null: the usual one) */
    setJoyZone(z: { l: number; t: number; r: number; b: number } | null): void;
    /* run on every button placement (null: none) */
    setHook(fn: (() => void) | null): void;
    reposition(): void;
    /* #219 the interface scale changed (setHudScale): the phone HUD fit and the controls once in the next frame */
    uiScaleChanged?: () => void;
    fitRect?: (r: LmMobileRect) => LmMobileRect;
    pauseInput(): void;
    syncMultibox?: () => void;
    openEditor?: () => void;
}

/* a handle of the editor; the joystick zone's also has its move tab (_tab) and resize corner (_h) */
interface LmMobileProxy extends HTMLDivElement { _tab?: HTMLDivElement; _h?: HTMLDivElement }

/* the bar's controls render() updates (filled by buildUI; _ids: the control ids the list shows) */
interface LmMobileEditorUi {
    snap: HTMLButtonElement; orient: HTMLSpanElement; sel: HTMLSelectElement & { _ids?: string | null };
    minus: HTMLButtonElement; plus: HTMLButtonElement; op: HTMLInputElement; hide: HTMLButtonElement;
    def: HTMLButtonElement; warn: HTMLSpanElement;
}

/* the second finger of a pinch: its touch id, the start distance, size factor (none for the
 * joystick zone) and rectangle */
interface LmMobilePinch { tid2: number; d0: number; s0: number | undefined; r0: LmMobileRect }

/* the drag in progress: the control, move or size (act), the touch, its start point and rectangle */
interface LmMobileDrag {
    id: string; act: string | null; tid: number; sx: number; sy: number; r0: LmMobileRect;
    pinch: LmMobilePinch | null; moved: boolean;
}

/* a built-in layout preset of the named layouts dialog */
interface LmMobilePreset { id: string; lk: string; landscape: LmMobileLayout; portrait: LmMobileLayout }

/* window.LMMobileEditor; open ... saveNamed only once a host is there (LMmobile.js loaded) */
interface LmMobileEditorApi {
    KEY: string;
    CONTROLS: LmMobileControlDef[];
    /* the pure functions and LIM, for developers/tests/mobileeditor.js */
    _pure: { [name: string]: unknown };
    ready: boolean;
    /* the overlapping pairs of the last render (control or fixed part ids) */
    _overlaps?: string[][];
    open?: () => void;
    close?: (keep?: boolean) => void;
    PRESETS?: LmMobilePreset[];
    openPreset?: (id: string) => void;
    isOpen?: () => boolean;
    reload?: () => LmMobileLayoutStore;
    store?: () => LmMobileLayoutStore | null;
    select?: (id: string | null) => void;
    saveNamed?: (name: string) => string | null;
}

/* LMmobile/LMmobile.js: the touch controls */

/* the phone settings of Settings > Mobile / Touch (localStorage 'lm-mobile-prefs'); readPrefs copies the defaults key by
 * key, so a key read by name holds one of these kinds */
interface LmDeviceState {
    platform: 'ios' | 'android' | string;
    lowPowerMode: boolean;
    thermalState: string;
    batteryPct: number;
    charging: boolean;
}
interface LmNativeBridge {
    platform: string;
    haptic(kind: string): void;
    getDeviceState(): LmDeviceState;
}
interface LmBatteryManager extends EventTarget {
    level: number;
    charging: boolean;
}
interface NavigatorWithBattery extends Navigator {
    getBattery?: () => Promise<LmBatteryManager>;
}
interface LmMobilePrefs {
    [key: string]: number | boolean | string;
    jsSensitivity: number; btnOpacity: number; btnScale: number; hudFade: number;
    targetMode: boolean; swipeSplit: boolean; muteVibration: boolean; tapHaptic: boolean; quickCmds: boolean;
    mbMode: string; mbSwipe: boolean; tacticalRadial: boolean; penAim: boolean; touchRipple: boolean; voiceTactical: boolean; stopOnRelease: boolean; pingBtn: boolean; fixedJoystick: boolean; lbCompact: boolean;
    /* 'linear' | 'ease' | 'aggressive' (readPrefs checks a stored one) */
    jsResponseCurve: string;
    zoomBtns: boolean; freeSpecBtn: boolean; jsSize: number; jsOpacity: number; respawnBtn: boolean;
    /* 'auto' | 'on' | 'off' */
    powerSaver: string;
}
/* a control group (the left row, the Split / Feed column, the 4x / 16x row): its opacity is set from
 * the number of Settings > Mobile / Touch (the DOM turns it into text) */
type LmMobileGroup = Omit<HTMLDivElement, 'style'> & { style: Omit<CSSStyleDeclaration, 'opacity'> & { opacity: string | number } };
/* the joystick zone of the control editor, in px (setJoyZone) */
interface LmMobileJoyZone { l: number; t: number; r: number; b: number }
/* #leaderboard-hud with the compact leaderboard's state: 0 five rows, 1 ten, 2 all (set to 0 when
 * the leaderboard is found at start) */
interface LmMobileLeaderboard extends HTMLElement { _lmExpanded: number }

/* the phone multibox (LMmobile.js and LMmobile-mb.js): the server session a gesture started in, a
 * slot's player as it was (epoch / generation), the hold-or-tap gesture on the Multibox button, a tap
 * on a chip of the direct selector, the steering input and the joystick aim it belongs to */
type LmMbSession = { main: LmConnection | undefined, gen: number };
type LmMbSlotSnap = { slot: number, p: LmConnection | LmMbUnit, epoch: number, gen: number };
type LmMbGesture = { id: number, x: number, y: number, token: number, session: LmMbSession, instant: boolean, expanded: boolean, cancelled: boolean, committed: boolean, started: number, eventAt: number, roster: LmMbSlotSnap[] | null, swipe?: boolean, swipeMoved?: boolean, focus?: number };
type LmMbChipTap = { id: number, x: number, y: number, session: LmMbSession };
type LmMbInputStamp = { session: LmMbSession, seq: number, slot: LmMbSlotSnap | null, life: number, joy: number, legacyUnit: number };
type LmMbAim = { id: number | null, target: boolean, x: number, y: number };
/* a screen rectangle the selector and the button keep away from (hard: never overlapped) */
type LmMbObstacle = { left: number; top: number; right: number; bottom: number; hard?: boolean };
type LmMbRect = { left: number; top: number; right: number; bottom: number };

/* LMmobile.js to LMmobile-mb.js: the phone script's slot model, viewport helpers and state, read
 * through functions (its vars change after the install) */
interface LmMobileMbHost {
    prefs(): LmMobilePrefs;
    T(key: string, vars?: unknown): string;
    mk<K extends keyof HTMLElementTagNameMap>(tag: K): HTMLElementTagNameMap[K];
    /* the phone script's checked DOM cast (mmAsType) */
    asType<T>(node: unknown, type: (abstract new (...args: never[]) => T) | undefined): T | null;
    tById(list: TouchList, id: number | null): Touch | null;
    registry(): LmMbPlayers | null;
    playerNo(): number;
    player(slot: number): LmConnection | LmMbUnit | null;
    session(): LmMbSession;
    sameSession(k: LmMbSession | null): boolean;
    snapshot(slot: number): LmMbSlotSnap | null;
    snapshotValid(k: LmMbSlotSnap | null | undefined): boolean;
    editorOpen(): boolean;
    visibleRect(el: HTMLElement | null): DOMRect | null;
    viewport(anchor?: { x: number; y: number }): LmMbRect;
    /* the utility drawer (null without one) and adding a control to it */
    drawer(): HTMLElement | null;
    drawerInsert(el: Node): void;
    layoutRefresh(): void;
    /* a touch on a drawer control: the left row at full opacity, its fade timer stopped */
    holdLeftRow(): void;
    menuVisible(): boolean;
    chatOn(): boolean;
    replayBarShown(): boolean;
    /* Split, Feed, 4x and 16x */
    hardControls(): (HTMLElement | null)[];
    /* the joystick zone of the editor, the knob's travel and the centre of a held joystick */
    joy(): { zone: LmMobileJoyZone | null; r: number; held: { x: number; y: number } | null };
    /* a multibox swap: no flick split pending, no delayed stop, the held aim on the new player */
    swapReset(): void;
    stopPending(): boolean;
    stopClear(): void;
    clearAim(): void;
}
/* LMmobile-mb.js to LMmobile.js (LMmobile.js keeps a stand-in that does nothing until it is installed) */
interface LmMobileMbApi {
    build(): void;
    sync(): void;
    resync(layout: boolean): void;
    syncManage(): void;
    place(): void;
    cancel(): void;
    /* the selector open or a gesture on the button */
    busy(): boolean;
    button(): HTMLButtonElement | null;
    _test?: { [name: string]: unknown };
}

/* the window names LMmobile-editor.js, LMmobile-mb.js and LMexpress/i18n.js write */
interface Window {
    /* LMmobile-mb.js: the multibox switcher, installed by LMmobile.js */
    LMMobileMb?: { install(host: LmMobileMbHost): LmMobileMbApi };
    /* LMmobile-editor.js: the control editor (LMmobile.js and app-menu.js read it) and its loaded flag */
    LMMobileEditor?: LmMobileEditorApi;
    _lmMobileEditorLoaded?: boolean;
    /* LMexpress/i18n.js: agar.io's page texts: the language they are in, the texts of each language
     * loaded (key -> text) and those of the current one */
    i18n_lang: string;
    i18n_dict: Record<string, Record<string, string>>;
    i18_list: Record<string, string>;
    /* LMexpress/proto.decoder.js: the one parse of the protobuf schema (undefined without protobuf.min.js;
     * native-proto.js takes mesega and the compressed message type from it) and the envelope decoder
     * (proto-account.js, spect.js) */
    _lmProtoRoot: LmProtobufRoot | undefined;
    decodeMobileData: (data: Uint8Array) => LmProtoEnvelope;
    /* Native iOS WKWebView / Android WebView haptic + power telemetry bridge */
    lmxNative?: LmNativeBridge;
    /* Installed only by touch-only browser controls. */
    _lmMobileBrowserFeedback?: (kind: 'virus' | 'kill' | 'tactical', type?: number) => void;
    __lmxDeviceState?: LmDeviceState;
    __lmxOnDeviceState?: (state: LmDeviceState) => void;
}
