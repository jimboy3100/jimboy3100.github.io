/* The phone controls (LMmobile/LMmobile.js, LMmobile/LMmobile-editor.js) and the old root files
 * LMexpress/i18n.js and LMexpress/proto.decoder.js: the page globals they use by their bare name,
 * with the file that defines them. */

/* LMexpress/vendor/protobuf.min.js (protobufjs): the part proto.decoder.js uses, and encode (the
 * client's own requests: window.mesega.encode({ contentType, uncompressedData }).finish()) */
interface LmProtobufType<T = LmProtoFields> {
    /* a decoded message: the fields of the proto schema as the server sent them (packets.d.ts) */
    decode(data: Uint8Array): T;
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
    isOpen?: () => boolean;
    reload?: () => LmMobileLayoutStore;
    store?: () => LmMobileLayoutStore | null;
    select?: (id: string | null) => void;
    saveNamed?: (name: string) => string | null;
}

/* LMmobile/LMmobile.js: the touch controls */

/* the gear panel's settings (localStorage 'lm-mobile-prefs'); readPrefs copies the defaults key by
 * key, so a key read by name holds one of these kinds */
interface LmMobilePrefs {
    [key: string]: number | boolean | string;
    jsSensitivity: number; btnOpacity: number; btnScale: number; hudFade: number;
    targetMode: boolean; swipeSplit: boolean; muteVibration: boolean; tapHaptic: boolean; quickCmds: boolean;
    mbMode: string; stopOnRelease: boolean; pingBtn: boolean; fixedJoystick: boolean; lbCompact: boolean;
    /* 'linear' | 'ease' | 'aggressive' (readPrefs checks a stored one) */
    jsResponseCurve: string;
    zoomBtns: boolean; freeSpecBtn: boolean; jsSize: number; jsOpacity: number; respawnBtn: boolean;
}
/* a control group (the left row, the Split / Feed column, the 4x / 16x row): its opacity is set from
 * the number of the gear panel (the DOM turns it into text) */
type LmMobileGroup = Omit<HTMLDivElement, 'style'> & { style: Omit<CSSStyleDeclaration, 'opacity'> & { opacity: string | number } };
/* the joystick zone of the control editor, in px (setJoyZone) */
interface LmMobileJoyZone { l: number; t: number; r: number; b: number }
/* #leaderboard-hud with the compact leaderboard's state: 0 five rows, 1 ten, 2 all (set to 0 when
 * the leaderboard is found at start) */
interface LmMobileLeaderboard extends HTMLElement { _lmExpanded: number }

/* the window names LMmobile-editor.js and LMexpress/i18n.js write */
interface Window {
    /* LMmobile-editor.js: the control editor (LMmobile.js and app-menu.js read it) and its loaded flag */
    LMMobileEditor?: LmMobileEditorApi;
    _lmMobileEditorLoaded?: boolean;
    /* LMexpress/i18n.js: agar.io's page texts: the language they are in, the texts of each language
     * loaded (key -> text) and those of the current one */
    i18n_lang: string;
    i18n_dict: Record<string, Record<string, string>>;
    i18_list: Record<string, string>;
}
