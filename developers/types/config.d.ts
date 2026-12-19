/* Settings and config area: engine/core/settings (map-settings.js, theme-presets.js, settings-theme.js),
 * engine/core/agar-config (config-economy.js, agar-identity.js, agar-auth.js) and engine/master
 * (master-config.js, master-client.js, master-oauth.js). The gameplay settings themselves are
 * settings.d.ts + settings.generated.d.ts. */

/* ---- jQuery 3.7.1 (vendor/jquery), the page's own copy: $ and jQuery ----
 * A reviewed structural declaration of what the checked files call (no @types/jquery here): the core
 * methods, the statics and the plugins the page loads (perfect-scrollbar, bootstrap-colorpicker,
 * rangeslider, bootstrap tooltip/popover/modal, magnific-popup, lazyload, jquery-ui draggable/resizable,
 * foggy.js, DisMojiPicker) and the ones utils/key-event.js adds ($.fn.replace,
 * getStyles, copyCSS). The getters return what they return for the elements the mod reads (html,
 * css, attr of an attribute its markup sets: a string); the setters take any value (jQuery converts
 * it to text), as the library does. */
/* text() is the elements' text (a string); [n] is an element of the collection (an HTMLElement: the
 * callers index collections of elements the page has, and one that reads more names its type).
 * The untyped rest (a compatibility boundary, any as before), until the callers below are changed:
 *   - val(): a string, but some callers use it as more than one: they compare val() with a
 *     number (runtime-globals.js #gamemode) or give its variable another value (master-client.js
 *     checkRegion: localStorage's string or null; app-party-state.js setParty: the split array, its
 *     variable typed string | string[]);
 *   - an element of a collection by get(n), get(), toArray(), $.find: the callers read the
 *     element they know it is without a narrowing (video.play() in skins.js, input.value in
 *     DiscordSIP.user.js, select.selectedIndex in runtime-globals.js; themeworkshop.js, modal-chrome.js,
 *     LanguagePackHandler.js and boot/event-bindings.js name the element type they read);
 *   - window.$ and window.jQuery (engine.d.ts): the scripts test them before use (typed, the test is
 *     an error: always true). The jq() helpers of plugins.js and themeworkshop.js type their result
 *     (LmJQueryStatic | null in plugins.js, whose callers test it; LmJQueryStatic in themeworkshop.js,
 *     whose callers run after ready() found it). */
type LmJqUntypedValue = any;
/* what $() takes: a selector or HTML text, an element, the window or the document, a list of
 * elements, a collection, or a function to run when the page is ready (it gets jQuery) */
type LmJqInput = string | EventTarget | ArrayLike<Node> | LmJQuery | ((jq: LmJQueryStatic) => void) | null | undefined;
/* what the insertion methods (append, after, html, ...) take */
type LmJqContent = string | number | Node | ArrayLike<Node> | LmJQuery | null | undefined;
/* where appendTo / insertAfter / ... put the elements (jQuery makes it a collection with $(): a
 * list of nodes may be another library's collection, as foggy.js's) */
type LmJqTarget = string | Node | LmJQuery | { readonly [index: number]: Node | undefined };
/* what is(), not(), filter(), has() test the elements against */
type LmJqTest = string | LmJqEach | EventTarget | ArrayLike<Node> | LmJQuery | null;
/* an event handler: this is the element, the arguments are the event and what trigger() passed. A
 * handler that reads more than LmJqEvent declares the event it reads (a native Event, KeyboardEvent,
 * a plugin's event such as the colorpicker's): jQuery's event carries the native fields and the
 * plugins add theirs, so E and the element T are the handler's own (inferred from its parameters) */
type LmJqHandler<E = LmJqEvent, T = HTMLElement> = { handler(this: T, event: E, ...extra: unknown[]): unknown }['handler'];
/* a callback of each(), filter(), map() and of the function forms of the setters (this: the element) */
type LmJqEach = { each(this: HTMLElement, index: number, element: HTMLElement): unknown }['each'];
/* an animation's duration ('fast', 'slow' or ms) and its easing name or the function run at its end */
type LmJqDuration = number | string;
type LmJqEasing = string | (() => void);
/* the options of a plugin: what the plugin reads (it calls the callbacks among them with the element as this) */
type LmJqPluginOptions = { [option: string]: unknown } & ThisType<HTMLElement>;
type LmJqPluginArg = string | boolean | LmJqPluginOptions;
/* a jQuery collection */
interface LmJQuery {
    readonly length: number;
    [index: number]: HTMLElement;
    jquery: string;
    /* traversal */
    find(selector: string | Node | LmJQuery): LmJQuery;
    closest(selector: string | Node | LmJQuery): LmJQuery;
    parent(selector?: string): LmJQuery;
    parents(selector?: string): LmJQuery;
    children(selector?: string): LmJQuery;
    siblings(selector?: string): LmJQuery;
    next(selector?: string): LmJQuery;
    prev(selector?: string): LmJQuery;
    first(): LmJQuery;
    last(): LmJQuery;
    eq(index: number): LmJQuery;
    filter(selector: LmJqTest): LmJQuery;
    not(selector: LmJqTest): LmJQuery;
    is(selector: LmJqTest): boolean;
    has(selector: LmJqTest): LmJQuery;
    slice(start: number, end?: number): LmJQuery;
    add(selector: LmJqInput): LmJQuery;
    index(selector?: string | Node | LmJQuery): number;
    get(): LmJqUntypedValue[];
    get(index: number): LmJqUntypedValue;
    toArray(): LmJqUntypedValue[];
    each(fn: LmJqEach): this;
    map(fn: LmJqEach): LmJQuery;
    /* content */
    val(): LmJqUntypedValue;
    val(value: unknown): this;
    text(): string;
    text(value: unknown): this;
    html(): string;
    html(value: unknown): this;
    /* T: the caller names the values its markup sets (a key of a settings object) */
    attr<T extends string = string>(name: string): T;
    attr(name: string, value: unknown): this;
    attr(values: { [name: string]: unknown }): this;
    removeAttr(name: string): this;
    prop(name: 'checked' | 'disabled' | 'selected' | 'readOnly' | 'multiple'): boolean;
    prop(name: 'selectedIndex' | 'scrollTop' | 'scrollHeight'): number;
    prop(name: string): unknown;
    prop(name: string, value: unknown): this;
    prop(values: { [name: string]: unknown }): this;
    removeProp(name: string): this;
    /* the element's data (data-* attributes, converted, and what data(key, value) stored): T, the
     * caller names the type it stored */
    data<T = unknown>(key: string): T;
    data(): { [key: string]: unknown };
    data(key: string, value: unknown): this;
    removeData(key?: string): this;
    /* style and size */
    css(name: string): string;
    css(name: string, value: unknown): this;
    css(values: { [name: string]: unknown }): this;
    addClass(name: string | LmJqEach): this;
    removeClass(name?: string | LmJqEach): this;
    toggleClass(name: string, on?: boolean): this;
    hasClass(name: string): boolean;
    width(): number;
    width(value: string | number): this;
    height(): number;
    height(value: string | number): this;
    innerWidth(): number;
    innerHeight(): number;
    outerWidth(includeMargin?: boolean): number;
    outerHeight(includeMargin?: boolean): number;
    /* (undefined for an empty collection: the callers read it of an element the page has) */
    offset(): { top: number; left: number };
    offset(value: { top: number; left: number }): this;
    position(): { top: number; left: number };
    scrollTop(): number;
    scrollTop(value: number): this;
    scrollLeft(): number;
    scrollLeft(value: number): this;
    /* insertion and removal */
    append(...content: (LmJqContent | LmJqContent[])[]): this;
    prepend(...content: (LmJqContent | LmJqContent[])[]): this;
    after(...content: (LmJqContent | LmJqContent[])[]): this;
    before(...content: (LmJqContent | LmJqContent[])[]): this;
    appendTo(target: LmJqTarget): this;
    prependTo(target: LmJqTarget): this;
    insertAfter(target: LmJqTarget): this;
    insertBefore(target: LmJqTarget): this;
    replaceWith(content: LmJqContent): this;
    wrap(content: LmJqContent): this;
    remove(selector?: string): this;
    detach(selector?: string): this;
    empty(): this;
    clone(withEvents?: boolean): LmJQuery;
    /* events */
    on<E = LmJqEvent, T = HTMLElement>(events: string, handler: LmJqHandler<E, T> | false): this;
    on<E = LmJqEvent, T = HTMLElement>(events: string, selector: string | null | undefined, handler: LmJqHandler<E, T> | false): this;
    on<E = LmJqEvent, T = HTMLElement>(events: string, selector: string | null | undefined, data: unknown, handler: LmJqHandler<E, T>): this;
    on(events: { [events: string]: LmJqHandler }, selector?: string): this;
    one<E = LmJqEvent, T = HTMLElement>(events: string, handler: LmJqHandler<E, T>): this;
    one<E = LmJqEvent, T = HTMLElement>(events: string, selector: string | null | undefined, handler: LmJqHandler<E, T>): this;
    off<E = LmJqEvent, T = HTMLElement>(events?: string, handler?: LmJqHandler<E, T>): this;
    off<E = LmJqEvent, T = HTMLElement>(events: string, selector: string | null | undefined, handler?: LmJqHandler<E, T>): this;
    bind<E = LmJqEvent, T = HTMLElement>(events: string, handler: LmJqHandler<E, T>): this;
    unbind<E = LmJqEvent, T = HTMLElement>(events?: string, handler?: LmJqHandler<E, T>): this;
    trigger(event: string | LmJqEvent, extra?: unknown): this;
    triggerHandler(event: string | LmJqEvent, extra?: unknown): unknown;
    ready(fn: (jq: LmJQueryStatic) => void): this;
    /* the shorthands: with a handler they bind it, without one they trigger the event */
    click<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    dblclick<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    change<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    blur<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    focus<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    focusin<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    focusout<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    keydown<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    keyup<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    keypress<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    mousedown<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    mouseup<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    mousemove<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    mouseenter<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    mouseleave<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    mouseover<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    mouseout<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    hover<E = LmJqEvent, T = HTMLElement>(over: LmJqHandler<E, T>, out?: LmJqHandler<E, T>): this;
    submit<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    select<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    resize<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    scroll<E = LmJqEvent, T = HTMLElement>(handler?: LmJqHandler<E, T>): this;
    /* effects: duration, then the easing or the function run at the end */
    show(duration?: LmJqDuration, easing?: LmJqEasing, complete?: () => void): this;
    hide(duration?: LmJqDuration, easing?: LmJqEasing, complete?: () => void): this;
    toggle(display?: boolean | LmJqDuration, easing?: LmJqEasing, complete?: () => void): this;
    fadeIn(duration?: LmJqDuration, easing?: LmJqEasing, complete?: () => void): this;
    fadeOut(duration?: LmJqDuration, easing?: LmJqEasing, complete?: () => void): this;
    fadeToggle(duration?: LmJqDuration, easing?: LmJqEasing, complete?: () => void): this;
    fadeTo(duration: LmJqDuration, opacity: number, easing?: LmJqEasing, complete?: () => void): this;
    slideUp(duration?: LmJqDuration, easing?: LmJqEasing, complete?: () => void): this;
    slideDown(duration?: LmJqDuration, easing?: LmJqEasing, complete?: () => void): this;
    slideToggle(duration?: LmJqDuration, easing?: LmJqEasing, complete?: () => void): this;
    animate(properties: { [name: string]: unknown }, duration?: LmJqDuration | LmJqPluginOptions, easing?: LmJqEasing, complete?: () => void): this;
    stop(clearQueue?: boolean, jumpToEnd?: boolean): this;
    delay(duration: number): this;
    /* plugins: perfect-scrollbar ('update', 'destroy' or the options), bootstrap-colorpicker (the
     * options, or a method name and its value), rangeslider.js, bootstrap 3 tooltip/popover/modal,
     * magnific-popup, lazyload, jquery-ui, DisMojiPicker, foggy.js (misc.d.ts) */
    perfectScrollbar(options?: LmJqPluginArg): this;
    colorpicker(options?: LmJqPluginArg, value?: unknown): this;
    rangeslider(options?: LmJqPluginArg, value?: unknown): this;
    tooltip(options?: LmJqPluginArg): this;
    popover(options?: LmJqPluginArg): this;
    modal(options?: LmJqPluginArg): this;
    magnificPopup(options?: LmJqPluginArg, index?: number): this;
    lazyload(options?: LmJqPluginOptions): this;
    draggable(options?: LmJqPluginArg): this;
    resizable(options?: LmJqPluginArg, value?: unknown): this;
    disMojiPicker(): this;
    foggy(options?: boolean | Partial<LmFoggySettings>): this;
    /* utils/key-event.js: replace the text of the elements (outside blackList), read or copy their computed style */
    replace(finder: string | RegExp, replacement: string, blackList?: string): this;
    getStyles(only?: string[], except?: string[]): { [name: string]: unknown };
    copyCSS(source: unknown, only?: string[], except?: string[]): this;
}
/* $.fn: the prototype of the collections, where the plugins are (one may be missing until its file
 * has loaded: lib-guard.js puts stand-ins in place; _lmStandIn marks them) */
type LmJqPlugin = ((...args: never[]) => unknown) & { _lmStandIn?: boolean };
interface LmJQueryFn { [name: string]: LmJqPlugin | undefined; }
/* the jqXHR of $.ajax / $.get: a promise of the reply R (what the caller's success / done reads; its
 * responseJSON is read only through window.userData, LmUserDataXhr) */
type LmJqAjax<R = unknown> = {
    done(fn: (data: R, status: string, xhr: LmJqAjax<R>) => unknown): LmJqAjax<R>;
    fail(fn: (xhr: LmJqAjax<R>, status: string, error: string) => unknown): LmJqAjax<R>;
    always(fn: () => unknown): LmJqAjax<R>;
    then(done: (data: R) => unknown, fail?: (xhr: LmJqAjax<R>, status: string, error: string) => unknown): LmJqAjax<R>;
    abort(reason?: string): void;
    setRequestHeader(name: string, value: string | number): void;
    readonly readyState: number;
    readonly status: number;
    readonly statusText: string;
    readonly responseText?: string;
};
/* the $.ajax options the mod passes (success / error / beforeSend get the reply, the jqXHR) */
interface LmJqAjaxSettings<R = unknown> {
    url?: string;
    type?: string;
    method?: string;
    data?: unknown;
    dataType?: string;
    /* misspelt dataType in master-config.js (jQuery ignores it; the reply is parsed by its content type) */
    datatype?: string;
    contentType?: string | false;
    processData?: boolean;
    cache?: boolean;
    async?: boolean;
    timeout?: number;
    crossDomain?: boolean;
    headers?: { [name: string]: string };
    xhrFields?: { [name: string]: unknown };
    beforeSend?: (xhr: LmJqXhr) => unknown;
    success?: (data: R, status: string, xhr: LmJqAjax<R>) => unknown;
    error?: (xhr: LmJqAjax<R>, status: string, error: string) => unknown;
    complete?: (xhr: LmJqAjax<R>, status: string) => unknown;
}
/* $ / jQuery */
interface LmJQueryStatic {
    (selector?: LmJqInput, context?: Node | LmJQuery | string | { [attribute: string]: unknown }): LmJQuery;
    /* a list of values (foggy.js's offsets): each() gets them */
    <T>(list: T[]): { each(fn: (index: number, value: T) => unknown): unknown };
    /* any other object: jQuery wraps it (a plain object as an event target) */
    (object: unknown): LmJQuery;
    fn: LmJQueryFn;
    ajax<R = unknown>(url: string, settings?: LmJqAjaxSettings<R>): LmJqAjax<R>;
    ajax<R = unknown>(settings: LmJqAjaxSettings<R>): LmJqAjax<R>;
    get<R = unknown>(url: string, success: (data: R, status: string, xhr: LmJqAjax<R>) => unknown, dataType?: string): LmJqAjax<R>;
    get<R = unknown>(url: string, data?: unknown, success?: (data: R, status: string, xhr: LmJqAjax<R>) => unknown, dataType?: string): LmJqAjax<R>;
    trim(text: string | number | null | undefined): string;
    each<T>(list: ArrayLike<T>, fn: (index: number, value: T) => unknown): ArrayLike<T>;
    each<T>(object: { [key: string]: T }, fn: (key: string, value: T) => unknown): { [key: string]: T };
    extend<T extends object, U>(target: T, source: U): T & U;
    extend<T extends object>(target: T, ...sources: unknown[]): T;
    extend<T extends object>(deep: boolean, target: T, ...sources: unknown[]): T;
    grep<T>(list: ArrayLike<T>, test: (item: T, index: number) => boolean, invert?: boolean): T[];
    inArray<T>(value: T, list: ArrayLike<T>, fromIndex?: number): number;
    find(selector: string): LmJqUntypedValue[];
    contains(container: Node, contained: Node | null): boolean;
    Event(type: string, props?: { [name: string]: unknown }): LmJqEvent;
    /* jQuery's internal data of an element: under 'events' the bound handlers by event type */
    _data(element: Node | Window, key: 'events'): { [type: string]: { handler: LmJqHandler; namespace: string; selector?: string }[] } | undefined;
    /* magnific-popup's own API */
    magnificPopup: { open(options: LmJqPluginOptions, index?: number): void; close(): void; instance: unknown };
}
declare var $: LmJQueryStatic;

/* window.legendmod and window.application by their bare names (the page's globals) */
declare var legendmod: LmConnection;
declare var application: LmApplication;

/* LM_MB_MAX_PLAYERS, the most Multibox players with P1: engine/core/multibox/mb-players.js (checked) */

/* old IE / Edge: the language of the system (map-settings.js reads it after navigator.language) */
interface Navigator { userLanguage?: string; }
/* map-settings.js: an implicit global (no var), kept for scripts */
declare var userLanguage: string | undefined;

/* Untrusted stored/imported settings: keys and values are not yet schema-validated.
 * Preserve unknown legacy keys until the existing owning migration decides what to do. */
type LmStoredSettings = Record<string, unknown>;

/* Death recap (modules/deathrecap.ts): public surface and its existing developer hooks. */
/* nick: null when the recap knows no name (modules/deathrecap.ts killerNow); lmKillerShown reads String(r.nick || '') */
interface LmRecapKiller { exact: boolean; virus: boolean; nick: string | null; }
interface LmRecapRing {
    cap: number; len: number; head: number; t: Float64Array; m: Float64Array;
    c: Uint16Array; p: Int32Array; nn: Array<string | null>; nm: Float64Array;
}
interface LmRecapEventView {
    type: string; t: number; t2: number; a: number; peak: number;
    nick: string | null; near: string | null; v: boolean;
}
interface LmRecapEvent extends LmRecapEventView { low: number; }
interface LmRecapStep {
    kind: string; t: number; s?: number; m?: number; c?: number; a?: number;
    pct?: number; nick?: string | null; virus?: boolean; exact?: boolean;
    score?: number; pkt?: number;
}
interface LmRecapSummary {
    steps: LmRecapStep[]; spark: number[]; first: number; deathAt: number;
    slot: string | null; killer: LmRecapKiller | null; player: number;
}
interface LmRecapCardTheme {
    mc?: string; pc?: string; pc2?: string; tc?: string; tc2?: string;
}
interface LmDeathRecapApi {
    sync(): void;
    eat(eater: LmCell, victim: LmCell, eaterMine: boolean, victimMine: boolean | undefined, vSize: number): void;
    card(modal: HTMLElement | null | undefined, theme: LmRecapCardTheme | null | undefined): void;
    last(): LmRecapSummary | null;
    lastOf(slot: number): LmRecapSummary | null;
    killer(): LmRecapKiller | null;
    _pure: {
        fmtNum(n: unknown): string;
        makeRing(cap: number): LmRecapRing;
        ringPush(r: LmRecapRing, t: number, m: number, c: number, p: number, nick: string | null, nmass?: number): void;
        sampleAt(r: LmRecapRing, t: number): number;
        peakSince(r: LmRecapRing, since: number): number;
        lossCheck(peak: number, mass: number, pct: number, minAbs?: number): number;
        attribute(events: Array<LmRecapEventView | null | undefined>, t0: number, t1: number): { nick: string | null; virus: boolean; a: number } | null;
        summarise(r: LmRecapRing, events: Array<LmRecapEventView | null | undefined>, deathAt: number, killer: LmRecapKiller | null, opt?: { span?: number; maxMid?: number }): LmRecapStep[];
        stepText(st: LmRecapStep): string;
        stepLabel(st: LmRecapStep): string;
    };
    _test: {
        tick(): void;
        onSpawn(e?: LmEventMap['spawn']): void;
        onDeath(e?: LmEventMap['death']): void;
        onPlayerDied(e?: LmEventMap['playerDied']): void;
        build(): LmRecapSummary | null;
        sample(t: number, m: number, c: number, nick?: string | null): void;
        event(type: string, t: number, a?: number, nick?: string | null, peak?: number): LmRecapEvent;
        reset(): void;
    };
}
declare var LMDeathRecap: LmDeathRecapApi;
/* lmKillerShown: the killer shown by the Game Over card; mass null when not known */
interface LmKillerShown { nick: string; virus: boolean; mass: number | null; cellId?: number | undefined; }

/* a player profile (map-settings.js `profiles`, ogarioPlayerProfiles) */
interface LmPlayerProfile { nick: string; clanTag: string; skinURL: string; color: string; }
/* an entry of the old Skin collections (lmSkinCollections.items[link]): folder, tags, favourite */
interface LmOldSkinItem { f?: unknown; t?: unknown; s?: unknown; }

/* LM_EXPORT_KEYS: a stored key the settings export carries; type 'o' an object, 'a' an array,
 * 's' plain text of at most max characters (re: its form) */
interface LmExportKeyBase {
    key: string;
    /* the import removes it when the export has none */
    clear?: boolean;
    /* read from an older export, never written to a new one */
    importOnly?: boolean;
    /* only these fields are exported / imported (the device keeps the others) */
    only?: readonly string[];
    /* #212: the fields its owner needs ('o' an object, 'a' an array, a number: exactly that value);
     * an import without them is refused for this key (lmImportFits) */
    need?: Readonly<Record<string, 'o' | 'a' | number>>;
    /* #212: the owner's rule for the whole value (import: refused for this key; export: left out) */
    check?: (v: unknown) => boolean;
    /* #212: a stored value that does not fit is left out of the export instead of failing it */
    lax?: boolean;
    /* #212 review: the owner's rule for each entry of a collection, at the import only (refused for this key when an
     * entry is one its owner drops); the export is unchanged */
    entries?: (v: unknown) => boolean;
}
type LmExportKey = (LmExportKeyBase & { type: 'o' | 'a' }) | (LmExportKeyBase & { type: 's'; max: number; re?: RegExp });

/* #212 map-settings.js lmBagNote / lmBagText: a store written as one whole object, as this tab last read or wrote it */
interface LmBagSeen {
    raw: string | null; rows: Record<string, string>; kept: boolean; gone: Record<string, true> | null;
    /* #212 review: the stored keys this tab does not know (a newer version's), with their values, written back as they are */
    extra: Record<string, unknown> | null;
    /* #212 review: the stored keys this tab's load retired (a fold, LM_THEME_RETIRED): never written back */
    drop: Record<string, true> | null;
    /* #212 review: rows an explicit action (a reset, a preset, an import) wrote, this tab's at the next save even when
     * unchanged (lmBagTouch); true: every row */
    touch: Record<string, true> | true | null;
}
/* what a save writes: text null when there is nothing to write; kept / gone as LmBagSeen has them; extra: the unknown keys
 * it wrote back; base / obj (a merged write only): the stored object it was put over and the object written, for the
 * settings history (lmBagHistory) */
interface LmBagWrite { text: string | null; kept: boolean; gone: Record<string, true> | null; extra?: Record<string, unknown> | null; base?: Record<string, unknown>; obj?: Record<string, unknown>; }
/* an owner's own merge: stored, the store's object (null: gone; {}: damaged) */
type LmBagMerge = (stored: Record<string, unknown> | null, seen: LmBagSeen) => LmBagWrite;

/* the FB friends list (LM.fbOnline, opcode 5): server entries, any other field is the server's */
interface LmFbFriend { id: unknown; [key: string]: unknown; }

/* engine/core/ui/gui-context-chat.js: 12345 -> "12.3k" (a number up to 999 comes back as it is) */

/* master-config.js: the agar.io master headers (window.LMagarioheaders), from EnvConfig or the shipped values */
interface LmAgarHeaders {
    fb_app_id: string | number;
    gplus_client_id: string;
    master_url: string;
    endpoint_version: string;
    proto_version: string;
    client_version: number;
    client_version_string: string;
    protocolVersion: number;
}
/* Raw GameConfiguration envelope (window.LMGameConfiguration, window.GameConfiguration). A truthy
 * gameConfig is the historical acceptance criterion, not proof of a section-map schema: every raw
 * section and metadata field stays unknown (config-index.js, config-economy.js check what they read). */
interface LmGameConfiguration {
    [key: string]: unknown;
    gameConfig?: unknown;
}
/* master-config.ts getInfo: the /info JSON response (regions and totals) */
interface LmMasterInfoRegion { numPlayers: number; numRealms: number; avgPlayersPerRealm: number; }
interface LmMasterInfo { regions: Record<string, LmMasterInfoRegion>; totals: { numPlayers: number }; }
/* master-config.js _lmRememberMonitorProfile: the logged-in social profile for the Player Monitor
 * (in memory only) */
interface LmMonitorProfile { provider: string; id: string; token?: string; first?: string; last?: string; }
/* window.master (master-client.ts): the agar.io master REST client. Required fields are initialized
 * by master-client.ts; optional fields are genuinely lazy or written by other owners (do not
 * initialize them just for the types). The disconnect context carries the socket identity only. */
interface LmMasterPendingConnection { ws: string; generation: number; }
interface LmMasterDisconnectContext {
    ws?: string | null;
    connectSeq?: number | null | undefined;
    socket?: unknown; /* identity comparison only */
    clientOutdated?: boolean;
}
/* master-client.ts setRegionCopies (STATE-8): the region copies it writes, and an object with a region
 * (application) */
type LmRegionCopy = 'launch' | 'app' | 'list' | 'master';
interface LmRegionHolder { region: string; }
/* window.region as its one writer (setRegionCopies, 'launch') sees it: on Window it is readonly */
interface LmRegionLaunch { region: string | null | undefined; }
/* #253 ROOT-A03-03: what master.onDisconnect (master-client.js) decided for the closed main connection,
 * read by ws-lifecycle.js onClose's _lmConnCloseEnd: 'reconnect' (a retry runs now or is scheduled: reconnect-wait while
 * still closing), 'gave-up' (it gave up in this call), 'ignored' (no reconnect: intended, reason 3/5/10,
 * client outdated, nothing to reconnect) */
type LmMasterRecovery = 'ignored' | 'reconnect' | 'gave-up';
interface LmMaster {
    ws: string | null;
    serverIP: string | null;
    endpoint: string | null;
    region: string;
    gameMode: string;
    partyToken: string;
    findingServer: number;
    curValidFindServer: number;
    backoffPeriod: number;
    intentionalDisconnect: boolean;
    connectionActive: boolean;
    pendingConnection: LmMasterPendingConnection | null;
    findServerTimer: number | null;
    connectionGeneration: number;
    authGeneration: number;
    _lmDirectGen: number | null;
    _lmDirectWs: string | null;
    _lmRealmTries: number;
    _lmRealmToasted: boolean;
    _lmRealmTimer: number | null;
    /** AUTH-REALM11 realm refusal of a login: 0 none, 1 token refreshed (one reconnect with it), 2 logged out (guest) */
    _lmRealmAuthStep: number;
    regionNames: Record<string, string>;
    context: string | null;
    accessToken: string | null;
    clientVersion: number;
    clientVersionString: string;
    xsupportprotoversion: string;
    protocolVersion: number;
    master_url_http: string;
    _lmFindGen?: number | null;
    _lmFindAttempts?: number;
    _lmFindGaveUp?: boolean;
    _lmVersionRefetched?: boolean;
    _lmPartyRejoinTries?: number;
    _lastConnectAt?: number;
    _unexpectedFails?: number;
    /* a reconnect or findServer failed while the device was offline (not counted), since the last
     * joined server or connection master did not start: 'online' reconnects (_lmNetworkBack) */
    _lmNetDown?: boolean;
    /* onDisconnect's pending delayed reconnect (doReconnect) */
    _lmDropTimer?: number | null;
    _reason3Retried?: boolean;
    _lwReconnectingTimer?: number | null;
    reconnectReason?: string;
    _tokenTime?: number;
    _tokenRefreshTimer?: number | null;
    /* the Facebook token's refresh 60 s before its expiry (_lmFbScheduleRefresh), its expiry (0: not
     * known) and whether the "log in again" toast of a failed refresh was shown (_lmFbRenewFailed) */
    _lmFbRefreshTimer?: number | null;
    _lmFbExpiresAt?: number;
    _lmFbRenewAsked?: boolean;
    /* that toast (logout takes it away) */
    _lmFbRenewToast?: object | null;
    /* the main Facebook account's user id (doLoginWithFB, refreshSocialToken): the saved multibox
     * accounts never give it to a unit (spect/mb-login.js) */
    _lmFbUserId?: string;
    /* the token a forced refresh (reason 11, 14, 15: refreshSocialToken's dropped) replaces while it
     * runs: accessToken is null meanwhile, the main player still plays with that account (spect/mb-login.js) */
    _lmTokenDropped?: string | null;
    _lmMonitorProfile?: LmMonitorProfile | null;
    accessTokenFB?: string | null;
    accessTokenGPlus?: string | null;
    accessTokenFBAt?: number;
    accessTokenGPlusAt?: number;
    fbUsers?: LmFbFriend[];
    /* #257 FB-R06: the authGeneration whose /me/friends answered (fbUsers is that login's list) */
    _lmFbFriendsGen?: number;
    token?: string | null;
    GameConfiguration?: LmGameConfiguration | null;
    getClientVersion(): void;
    setClientVersion(clientVersion: unknown, serverVersion: string): void;
    setxsupportprotoversion(serverVersion: string): void;
    setProtocolVersion(serverVersion: string): void;
    parseClientVersion(value: unknown): number | null;
    getRegionCode(): void;
    setRegionCode(segment: string): void;
    setRegion(region: string, reconnect?: boolean): void;
    setRegionCopies(region: string | null | undefined, to: LmRegionCopy[], app?: LmRegionHolder): void;
    setServerToken(token: string): void;
    checkRegion(): void;
    refreshRegionInfo(): void;
    /** the newest refreshRegionInfo request (an older reply is not shown) */
    _lmInfoSeq?: number;
    getRegionNames(): void;
    setGameMode(mode: string, reconnect?: boolean): void;
    applyGameMode(mode: string): void;
    handleChangeMode(): void;
    findServer(region?: string | null, mode?: string | null, generation?: number | null): void;
    _lmFindGiveUp(generation: unknown): boolean;
    setRequestMsg(region: unknown, mode: unknown, token?: unknown, friends?: unknown): Uint8Array;
    makeMasterRequest(path: string, data: unknown, callback: (reply: unknown) => void,
        onError?: (xhr: unknown, status: string, errorThrown: string) => void, type?: string | null): void;
    makeMasterSimpleRequest(key: string, dataType: string, success: (reply: unknown) => void, error?: () => void): void;
    createParty(): void;
    joinParty(token?: string | null, options?: LmPartyJoinOptions): boolean | void;
    _lmPartyJoinFailed(previousMode?: string): void;
    setPartyState(value: string): void;
    connect(endpoint: unknown, generation?: number | null): void;
    reconnect(sameServer?: boolean, reason?: string): boolean;
    /* the same-server reconnect of a version change; the multibox units reopen with the new handshake
     * (LM._lmMbHandshakeChanged, #137 gap 1) */
    _lmVersionReconnect(): boolean;
    _lmNextAuthGen(): number;
    _lmResetRealmRecovery(clearGiveUp?: boolean): void;
    _lmSupersede(url?: string): void;
    _lmShowRealmStopToast(hasAuth?: boolean): void;
    _lmRealmStop(): void;
    _lmRealmRecover(): void;
    _lmRealmRefresh(): void;
    _lmRealmGuest(): void;
    _lmRefusedLogout(reasonCode?: number): void;
    onConnect(): void;
    /* #253 ROOT-A03-03: its decision for the closed connection (ws-lifecycle.js onClose maps it to the state) */
    onDisconnect(info?: LmMasterDisconnectContext | null): LmMasterRecovery;
    recaptchaRequested(): void;
    sendRecaptchaResponse(token: string): void;
    notifyToken(token: string): void;
    _lmPlayReconnect(reason: string): void;
    _lmNetworkBack(): boolean;
    setNick(): boolean;
    spectate(): void;
    updatePartyToken(): void;
    checkHash(): void;
    checkPartyHash(): '' | boolean;
    replaceHistoryState(name: string): void;
    facebookLogin(forUnit?: "multibox"): void;
    doLoginWithFB(token: string, expiresIn?: number, userID?: string, deferLogin?: boolean): void;
    _lmFbScheduleRefresh(expiresIn?: number): void;
    _lmFbRenewFailed(): void;
    doLoginWithGPlus(token: string, deferLogin?: boolean): void;
    _lmBeginSocialLogin(context: string, token: string, deferLogin?: boolean): string | null;
    _lmFinishSocialLogin(prevContext: string | null, deferLogin?: boolean): void;
    _lmEndDiscordLogin(prevContext: string | null): string | null;
    _reloginOnProviderSwitch(prevContext: string | null): void;
    _startTokenRefresh(): void;
    refreshSocialToken(force?: boolean, onDone?: (ok: boolean) => void, dropped?: string | null): void;
    login(): void;
    logout(): void;
    setUI(): void;
    init(): void;
    findFacebookFriends(): void;
}
declare var master: LmMaster;

/* config-challenges.js evaluateAgarChallenges / getAgarChallengeMetric: what the game-over screen knows
 * besides the server's stats */
interface LmChallengeContext { gameEnded?: boolean; finalLevel?: unknown; [key: string]: unknown; }
/* agar-config/agar-actions.js (checked): a GameConfiguration section by name (server JSON) */
declare function getAgarConfigSection(name: string): unknown;
/* agar-actions.js defines it on window; called bare inside autoRandomPotionDigger (agar-actions.js) (`let` keeps window.* typed as before for other files) */
declare let openPotion: (slot: number | string, isUserAction?: boolean) => boolean | void;
interface LmAgarApp {
    storageInfo?: { userInfo?: { xpNeeded?: unknown } | null; context?: unknown } | null;
    API?: LmMiniclipApi | null;
    /* the app's event bus (agar-identity.js binds user_login on it) */
    core?: { bind?: (event: string, handler: (...args: never[]) => unknown) => unknown } | null;
}
interface LmPotionOpenEntry {
    slot: number;
    at: number;
    user: boolean;
    sock?: WebSocket | null;
    seq?: number;
    epoch?: number;
    ownerCurrent?: (() => boolean) | null;
}
interface LmGiftClaimMeta {
    from?: unknown;
    list?: unknown;
    items?: Array<LmUserGift | null>;
}
/* agarApp.API.getUserInfo() / MC.getUserInfo(): the signed-in user as agar.io's page reports it
 * (fields the code checks; userInfo: the profile it nests) */
interface LmAgarOfficialUser {
    id?: unknown; userId?: unknown; displayName?: unknown; name?: unknown;
    loggedIn?: boolean; isGuest?: boolean; hasVIPSubscription?: unknown;
    /* Core.user: the Xsolla token the official client encoded (shop-payment.js passes it on as it is) */
    xsollaToken?: string | null;
    userInfo?: { id?: unknown; userId?: unknown; displayName?: unknown; name?: unknown; [field: string]: unknown } | null;
    [field: string]: unknown;
}
declare let agarApp: LmAgarApp;

/* Observed MiniclipAPI capability surface; the official SDK is external, may
 * load late, and varies by version. Do not equate this with the Legend Mod master.
 * Returns remain unknown until their owning consumer interprets them. */
interface LmMiniclipLegacyLogin { access_token: string; expires_in: number; }
interface LmMiniclipApi {
    showNickDialog?: (duration: number) => unknown;
    openShop?: () => unknown;
    showFreeCoins?: () => unknown;
    showGifting?: () => unknown;
    showQuests?: () => unknown;
    setRegion?: (region: string) => unknown;
    setNick?: (nick: string) => unknown;
    reconnect?: () => unknown;
    setProfilePicture?: (url: string) => unknown;
    setSocialId?: (id: string) => unknown;
    doLoginWithGPlus?: (payload: LmMiniclipLegacyLogin) => unknown;
    getCachedDataLeague?: () => unknown;
    getLeaguesPrizes?: (league: string, total: number) => unknown;
    getUserInfo?: () => LmAgarOfficialUser | null | undefined;
    getPriceForPotionSkip?: (secs: number, productId: string, slot: number) => unknown;
    /* the agar.io app's API (window.agarApp.API) also has these: party codes (agar-config/config-party.js),
     * the official purchase (shop/shop-payment.js), sounds (store/daily-deals.js), the login kind (auth/auth.js) */
    showMobilePartyCodeDialog?: () => unknown;
    joinParty?: (token: string, onSuccess?: (...args: never[]) => unknown, onError?: (...args: never[]) => unknown) => unknown;
    setPartyToken?: (token: string) => unknown;
    makePurchase?: (purchaseId: string, a: boolean, b: boolean) => unknown;
    playSound?: (name: string) => unknown;
    isLoggedWithFacebook?: () => boolean;
    _server?: { status: string } | null;
    onConnect?: () => void;
    onConnect2?: () => void;
}
declare var MC: LmMiniclipApi | null | undefined;

/* window.Core: the agar.io page's game object (Haxe-built vendor code, untyped): only the members
 * Legend Mod reads, all optional; every reader checks them before use. Readers: agar-config/agar-identity.js
 * and config-evaluators.js (user), app/xp-panel.js (user, models.xpModel), app/app-menu-build.js
 * (ui.mainUI ads), modules/leagues/leagues-core.js (user), modules/shop/shop-payment.js (user, the pay
 * model's currency) and shop-promo.js, modules/store/promo-capture.js and daily-deals.js (the promotions) */
interface LmAgarCore {
    user?: LmAgarOfficialUser | null;
    ui?: { mainUI?: LmAgarMainUI | null } | null;
    models?: { xpModel?: { getMaxXpForLevel?: (level: number) => unknown } | null } | null;
    services?: {
        shop?: { _payModel?: { getCurrencyCode?: () => unknown } | null } | null;
        promo?: LmAgarPromoService | null;
    } | null;
    /* the native event bus (UserEvent::USER_LOGGED) */
    get_events?: () => { addEventListener?: (type: string, listener: () => void) => unknown } | null | undefined;
}
/* Core.ui.mainUI: the ad functions app-menu-build.js turns off, the promo badge promo-capture.js wraps
 * (_lmShowPromoBadgeHooked: wrapped once) and the badge daily-deals.js opens */
interface LmAgarMainUI {
    showAds?: () => void;
    showInterstitial?: () => void;
    showPromoBadge?: LmAgarShowPromoBadge;
    _lmShowPromoBadgeHooked?: boolean;
    _badgeButton?: LmAgarPromoBadge | null;
}
interface LmAgarShowPromoBadge {
    (this: unknown, badge?: LmAgarPromoBadge | null, ...args: unknown[]): unknown;
    apply(receiver: unknown, args: IArguments): unknown;
}
/* a promo badge (Core.ui.mainUI._badgeButton, showPromoBadge's argument); offer ids are opaque */
interface LmAgarPromoBadge {
    get_offerId?: () => unknown;
    getBadgeConfiguration?: () => { badgeConfiguration?: unknown } | null | undefined;
    executeCallback?: () => unknown;
    system?: LmAgarPromoSystem | null;
}
interface LmAgarPromoSystem {
    getActiveOffers?: () => ArrayLike<{ offerName?: unknown } | null | undefined> | null | undefined;
    isOfferActive?: (offerId: unknown) => unknown;
}
interface LmAgarPromoDelegate {
    canShowOfferBadge?: (offerId: unknown, system: LmAgarPromoSystem) => unknown;
    badgeButtonPressed?: (offerId: unknown, system: LmAgarPromoSystem) => unknown;
}
interface LmAgarPromoClient {
    get_gameDelegate?: () => LmAgarPromoDelegate | null | undefined;
    getNextShowableBadgeOfferId?: () => unknown;
}
/* Core.services.promo */
interface LmAgarPromoService {
    openOffer?: () => unknown;
    getActivePromotionSystem?: () => LmAgarPromoSystem | null | undefined;
    getActivePromotionClient?: () => LmAgarPromoClient | null | undefined;
}
/* the bare name: absent before agar.io's client loads (and on other pages) */
declare var Core: LmAgarCore | undefined;
/* agar-auth.js: a Discord login result (the Expanding Land callback relays it; acceptDiscordUser checks
 * id, token and the nonce before it is used) */
interface LmDiscordUser { id: string; token: string; username: string; globalName?: string | null; avatar?: string | null; nonce?: unknown; }
/* agar-auth.js: the message the Discord relay page (BroadcastChannel) or the callback popup (postMessage)
 * sends; type 'legendmod_discord_login' carries the user in data (acceptDiscordUser checks it) */
interface LmDiscordLoginMessage { type?: unknown; data?: LmDiscordUser | null; }
/* agar-identity.js: the detail of agar.io's update_user_info event (its account id and profile name) */
interface LmUpdateUserInfoDetail { id?: unknown; name?: unknown; }

/* engine/core/settings/theme-presets.js is checked: its API (displayText, _lmCssVal/Num/Url,
 * lmThemeEffective, _lmThemeOv, LM_THEME_DEFAULTS/SCHEMA, lmThemeValue, graphicMenus,
 * indicatorMenus, the Expanding Land teams board and chat helpers) is typed by its own JSDoc, as is
 * the death FX of engine/core/render/render-pixi-deathfx.js. The types it uses:
 * [min, max, step] (step 0: any value), { choices } or { color: true }; every kind can be asked for
 * choices and color (lmThemeValue: rule.choices, rule.color) */
type LmThemeRule =
    | (readonly [number, number, number] & { readonly choices?: undefined; readonly color?: undefined })
    | { readonly choices: readonly string[]; readonly color?: undefined }
    | { readonly color: true; readonly choices?: undefined };
/* one entry of LM_THEME_FONTS (theme-presets.js): the select value key, the stored CSS family, the select
 * label, whether a '-bold' (700) choice exists, and the Google Fonts css2 family query of a lazily loaded family */
interface LmThemeFont {
    readonly key: string;
    readonly family: string;
    readonly label: string;
    readonly bold: boolean;
    readonly css?: string;
}
/* a theme value's key, and defaultSettings read or written by a name the compiler does not know
 * (the Theme tab builders, the profile import): var ds: LmThemeByName = defaultSettings */
type LmThemeKey = keyof LmThemeValues;
type LmThemeByName = LmThemeValues & { [key: string]: unknown };
/* theme-presets.js implicit globals (assigned without var, kept for scripts): the commander
 * effect pictures cell-model.js draws */
declare var cimg2: HTMLImageElement, cimg5: HTMLImageElement, cimg6: HTMLImageElement;
/* The cell the Expanding Land death cinematic of render-pixi-deathfx.js reads: a narrow structural view of the
 * existing Cell model (engine/core/world/cell-model.js). No second cell implementation, no
 * catch-all index signature and no reconstruction of a pooled live cell. */
type LmElCell = Pick<LmCell,
    'id' | 'x' | 'y' | 'size' | 'color' | 'targetNick' | 'skin' |
    'removed' | 'isFood' | 'isEjected' | 'isVirus' | 'invisible' |
    'isPlayerCell' | 'isPlayerCellMulti' | 'spectator'>;
/* Only the writable visual timestamp is required from the indexed surviving eater. */
interface LmElPulseTarget { _eatPulseTime: number; }
/* The connection fields the Expanding Land death cinematic (render-pixi-deathfx.js) and the team
 * helpers of world/el-teams.js consume
 * (window.legendmod, LM, ogario or the world-update `this`). Optional fields model
 * bootstrap/teardown and the existing truthiness guards; the arrays may be sparse. Read-only
 * arrays are a consumer contract only: the world arrays themselves stay mutable. A narrow view:
 * it does not extend LmConnection. */
interface LmElClient {
    socket?: WebSocket | null | undefined;
    _lmElTeamsSocket?: WebSocket | null | undefined;
    serverType?: LmServerType | undefined;
    isLegendWorld?: boolean | undefined;
    gameMode?: string | null | undefined;
    play?: boolean | undefined;
    pieChart?: readonly number[] | null | undefined;
    playerCells?: ReadonlyArray<LmElCell | null | undefined> | null | undefined;
    cells?: ReadonlyArray<LmElCell | null | undefined> | null | undefined;
    indexedCells?: Record<number, LmElPulseTarget | null | undefined> | null | undefined;
    playerSize?: number | undefined;
    playerColor?: string | null | undefined;
    _elLastPlayerVisualSnapshot?: LmElVisualSnapshot | null | undefined;
}
/* one team of the Expanding Land Teams board (world/el-teams.js _lmElTeamsBoard, the elTeamsBoard
 * hook): the server team index (0 red, 1 green, 2 blue), its share 0..1, whether it is the player's */
interface LmElTeamsRow { readonly team: number; readonly share: number; readonly mine: boolean; }
/* the renderer fields the death cinematic reads (window.drawRender; Number() checks each) */
interface LmElRenderView { scale?: unknown; camX?: unknown; camY?: unknown; canvasWidth?: unknown; canvasHeight?: unknown; }
/* a skin picture (application.getCustomSkin: an image, a video skin or a canvas) */
type LmElSkinNode = HTMLImageElement | HTMLVideoElement | HTMLCanvasElement;
/* what _elCanDrawImageNode asks of one */
interface LmElImageNodeLike { readyState?: unknown; videoWidth?: unknown; naturalWidth?: unknown; width?: unknown; }
/* one cell of the death cinematic in screen pixels (world* only on a live snapshot) */
interface LmElDeathPiece {
    id: number;
    screenX: number; screenY: number; screenR: number;
    worldX?: number; worldY?: number; worldR?: number;
    color: string;
    skinNode: LmElSkinNode | null;
}
/* Captured while the live world still exists; retained across packet ordering. The pieces are
 * copied screen/world geometry; skinNode keeps its original reference. */
interface LmElVisualSnapshot {
    capturedAt: number;
    pieces: LmElDeathPiece[];
    eater: LmElDeathPiece | null;
}
/* a death particle: world units in _deathParticles (born set), screen pixels in the cinematic */
interface LmDeathParticle { x: number; y: number; vx: number; vy: number; r: number; color: string; duration: number; born?: number; ring?: number; drop?: number; dust?: number; }
/* _elDeathVisual: the Expanding Land death cinematic (render-frame-layers.js draws it) */
interface LmElDeathVisual {
    active: boolean;
    startTime: number;
    duration: number;
    pieces: LmElDeathPiece[];
    eater: LmElDeathPiece | null;
    targetX: number;
    targetY: number;
    particles: LmDeathParticle[];
    reason: string;
}

/* engine/core/input/input-handlers.js (window._lmHudScaleLimit ...): the HUD scale slider's top for
 * this screen, the HUD scale shown on it, a menu fit on the next frame */
declare function _lmHudScaleLimit(screenH?: number): number;
declare function _lmHudScaleNow(value?: unknown, screenH?: number): number;
/* #219 the interface scale: the shown HUD scale relative to the default's on this screen (1 at the default) */
declare function _lmUiScale(value?: unknown, screenH?: number): number;
declare function _lmMenuFitQueue(): void;
/* engine/core/stats/history-badges.js: ' data-i18n-<attr>="key" <attr>="text"' */

/* master-client.js globals by bare name */
/* window.LM (modules/utils/_namespace.js) */
declare var LM: LmModules;
/* engine/ogario.v4.master.regionobj.js: country code -> agar.io region */
declare var regionobj: Record<string, string>;
/* master-client.ts window.userData: the jqXHR of the /getCountry request or parsed localStorage userData */
interface LmUserDataXhr { responseJSON?: { country: string } | null; [key: string]: unknown; }
declare var userData: LmUserDataXhr | null | undefined;
/* Facebook SDK: the actual call forms in master-oauth.ts and master-client.ts.
 * These are consumer-side response views, not runtime validation of Graph data.
 * The SDK may be absent before loading; keep all existing runtime availability checks. */
type LmFbReply<T> = T | null | undefined;
interface LmFbSdk {
    init(options: { appId: string | number; cookie: boolean; xfbml: boolean; status: boolean; version: string }): void;
    /* force: master-client.ts refreshSocialToken passes true (a fresh status, not the cached one) */
    getLoginStatus(callback: (response: LmFbReply<LmFbLoginStatus & { authResponse?: { userID?: string } | null }>) => void, force?: boolean): void;
    login(callback: (response: LmFbReply<LmFbLoginStatus>) => void, options: { scope: string; auth_type?: string }): void;
    api(path: '/me/picture?width=180&height=180', callback: (response: LmFbReply<LmFbPicture>) => void): void;
    api(path: '/me', params: { fields: string }, callback: (response: LmFbReply<LmFbMe>) => void): void;
    /* spect/mb-login.js: the name of a saved multibox account, with that account's own token */
    api(path: '/me', params: { fields: 'name'; access_token: string }, callback: (response: LmFbReply<{ name?: string }>) => void): void;
    api(path: '/me/friends', callback: (response: LmFbReply<{ data?: LmFbFriend[] }>) => void, params: { scope: string }): void;
    api(path: 'me/friends', method: 'GET', params: { fields: string }, callback: (response: unknown) => void): void;
}
declare var FB: LmFbSdk;
/* the region names of the region list in the chosen language (languages/lm-i18n.js) */
declare var Premadeletter134: string, Premadeletter135: string, Premadeletter136: string, Premadeletter137: string,
    Premadeletter138: string, Premadeletter139: string, Premadeletter139a: string, Premadeletter140: string,
    Premadeletter140a: string;
/* the jqXHR jQuery passes to beforeSend (only the call the master files make) */
interface LmJqXhr { setRequestHeader(name: string, value: string | number): void; }
/* master-client.js joinParty options */
interface LmPartyJoinOptions { rejoin?: boolean; _lmRealmRecovery?: boolean; [key: string]: unknown; }

/* master-oauth.js: the profile globals. modules/boot/boot-state.js sets window.userfirstname,
 * userlastname, usergender and userid from localStorage at boot (null when not stored); doFB / doGl /
 * _lmApplyGoogleProfile assign them by bare name, without a declaration (window globals that other
 * scripts read). */
declare var userid: string | null;
declare var userfirstname: string | null;
declare var userlastname: string | null;
declare var usergender: string | null;
/* setLevelProgressBar: engine/core/app/xp-panel.js (checked) */
/* master-oauth.js `options`: the login kept in localStorage storeObjectInfo (a stored copy replaces
 * it as parsed: JSON boundary, only these fields are read) */
interface LmOAuthOptions {
    [key: string]: unknown;
    /* "facebook" / "google", null when logged out */
    context: string | null;
    /* "1": log in again at load */
    loginIntent: string;
    userInfo: { picture?: string; [key: string]: unknown };
}
/* the Facebook JS SDK answers master-oauth.js reads (FB.getLoginStatus / FB.login, /me, /me/picture) */
interface LmFbLoginStatus { status?: string; authResponse?: { accessToken?: string; expiresIn?: number; userID?: string } | null; }
interface LmFbMe { first_name?: string; last_name?: string; gender?: string; id?: string; }
interface LmFbPicture { data?: { url?: string } | null; }
/* a Google ID token's payload (sub: the Google user id) */
interface LmGoogleIdProfile { picture?: string; given_name?: string; name?: string; family_name?: string; sub?: string; email?: string; exp?: number; }
/* google.accounts.id: the credential callback's answer and a prompt notification */
interface LmGisCredential { credential?: string; }
interface LmGisPromptNote {
    isNotDisplayed?: () => boolean;
    isSkippedMoment?: () => boolean;
    isDismissedMoment?: () => boolean;
    getNotDisplayedReason?: () => string;
    getSkippedReason?: () => string;
    getDismissedReason?: () => string;
}
/* gapi.auth2: a sign-in error and the GoogleUser currentUser.listen passes (Google's library) */
interface LmGapiError { error?: string; }
interface LmGapiUser { getAuthResponse(): { id_token: string }; getBasicProfile(): { getImageUrl(): string }; }
/* gapi.auth2's GoogleUser as currentUser.get() gives it (doGl reads the profile, master-client.js
 * refreshSocialToken reloads the token when the library has reloadAuthResponse) */
interface LmGapiGoogleUser extends LmGapiUser {
    getBasicProfile(): { getImageUrl(): string; getGivenName(): string; getFamilyName(): string };
    getId(): string;
    reloadAuthResponse?: () => Promise<{ id_token?: string } | null | undefined>;
}
/* gapi.auth2.GoogleAuth (init / getAuthInstance) */
interface LmGapiAuth {
    attachClickHandler(el: HTMLElement, opts: object, ok: () => void, fail: (err: LmGapiError | null | undefined) => void): unknown;
    currentUser: { listen(fn: (user: LmGapiUser | null | undefined) => void): unknown; get(): LmGapiGoogleUser };
    isSignedIn: { get(): boolean };
    signIn(): unknown;
    signOut(): unknown;
}
/* window.gapi: Google's platform.js (apis.google.com, loaded by modules/boot/inline/google-sdk.js; no
 * writer in the program): what master-oauth.js, master-client.js and agar-auth.js call */
interface LmGapi {
    load(api: string, done: () => void): void;
    auth2: { init(params: Record<string, string>): LmGapiAuth; getAuthInstance(): LmGapiAuth };
}
/* window.google: Google Identity Services (accounts.google.com/gsi/client, loaded by master-oauth.js;
 * no writer in the program): the google.accounts.id calls master-oauth.js makes */
interface LmGisInitConfig {
    client_id: string;
    callback: (answer: LmGisCredential | null | undefined) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    itp_support?: boolean;
    /* the account a silent refresh asks for (a saved multibox account's or the main player's e-mail) */
    login_hint?: string;
}
interface LmGis {
    accounts: {
        id: {
            initialize(config: LmGisInitConfig): void;
            prompt(notify?: (n: LmGisPromptNote | null | undefined) => void): void;
            renderButton(parent: HTMLElement, options: Record<string, string>): void;
            disableAutoSelect(): void;
            /* closes a One Tap prompt left open (a saved multibox account's refresh without an answer) */
            cancel?(): void;
        };
    };
}
/* master-config.js window.EnvConfig: the agar.io client settings it copies from localStorage (null:
 * not stored). custom_skins_url / xsolla_endpoint are fields of agar.io's own EnvConfig, which
 * master-config.js replaces (world/proto-skins.js and shop/shop-payment.js check them) */
interface LmEnvConfig {
    fb_app_id?: string | null;
    google_client_id?: string | null;
    master_url?: string | null;
    configVersion?: string | null;
    custom_skins_url?: string;
    xsolla_endpoint?: unknown;
}


/* the window names engine/master/*.js write, under the file that writes them, and the Google
 * libraries they read */
interface Window {
    /* engine/master/master-config.js: the CDN of the configuration files and of the uploaded skins,
     * the version path kept in localStorage ('' when none), the version folder and its
     * GameConfiguration.json address */
    LM_CONFIG_CDN: string;
    LM_CUSTOM_SKINS_CDN: string;
    LM_STORED_AGARVERSION: () => string;
    LM_DEFAULT_AGARVERSION: string;
    LM_CDN_BASE: () => string;
    LM_CONFIG_URL: () => string;
    EnvConfig: LmEnvConfig;
    LMagarioheaders: LmAgarHeaders;
    /* the GameConfiguration: written as $.ajax parsed it (null: none came), read as the raw envelope */
    get LMGameConfiguration(): LmGameConfiguration | null;
    set LMGameConfiguration(v: {} | null);
    /* the GameConfiguration load: resolves with window.LMGameConfiguration */
    LMGameConfigurationReady: Promise<LmGameConfiguration | null>;
    _lmMaster_config?: boolean;
    /* engine/master/master-client.js: the social login box toggle, the Facebook friends and their ids */
    _lmMaster_client?: boolean;
    toggleSocialLogin: () => void;
    facebookFriends: LmFbFriend[];
    friends: unknown[];
    /* engine/master/master-oauth.js: the login generation without a master, the stored login
     * (storeObjectInfo), the SDK callbacks, the Google Identity Services reset and silent refresh, the
     * last 'Logged out!' toast, and the profile functions of the login */
    _lmMaster_oauth?: boolean;
    _lmAuthGen?: number;
    getStorage: () => void;
    updateStorage: () => void;
    /* the login popup (master-oauth.js clear) once the Facebook SDK is ready, else the "loading" / "blocked"
     * notice; facebookRelogin exists only once it is ready (spect.js checks that). forUnit "multibox": a
     * waiting multibox unit's own login, anything else is the main player's */
    facebookLogin: (forUnit?: unknown) => boolean | void;
    facebookRelogin: (forUnit?: unknown) => boolean;
    fbAsyncInit: () => void;
    gapiAsyncInit: () => void;
    _lmGisReset?: () => void;
    /* hint: the e-mail of the account to refresh (login_hint), '' none */
    /* forUnit: a saved multibox account's refresh (never replaces a waiting one; One Tap closed without an answer) */
    _lmGisRefresh?: (cb: (token: string | null, notAsked?: boolean) => void, hint?: string, forUnit?: boolean) => void;
    /* master-oauth.js: a Google button click starts a sign-in now (handler set up, library loaded, not blocked) */
    _lmGoogleLoginReady?: () => boolean;
    /* master-oauth.js: a JWT's payload (null when it cannot be read); spect/mb-login.js reads Google ID tokens with it */
    _lmDecodeJwtPayload?: (token: unknown) => unknown;
    _lmLogoutToastAt?: number;
    continuelogout: () => void;
    doFB: (expectedAuthGen?: number) => void;
    doGl: () => string | null;
    _lmApplyGoogleProfile: (p: LmGoogleIdProfile | null | undefined) => void;
    /* no writer in the program: Google's libraries (see LmGapi, LmGis; unset until they have loaded:
     * the readers check them) */
    gapi: LmGapi;
    google: LmGis;
}

/* engine/core/agar-config/agar-actions.ts contracts on window */
type LmDailyChallengeItem = { slot: number, type: string, goal: number, progress: number, lowerIsBetter: boolean, rewardCoins: number, rewardDna: number, completed: boolean, claimed: boolean };
type LmDailyChallengesState = { day: number, secondsLeft: number, receivedAt: number, resetAt: number, challenges: LmDailyChallengeItem[] };
/* onFailure: agar-actions.js calls it with (reason, entry), world/proto-skins.js with the server's result,
 * the purchase and the pending one; onSuccess: world/proto-skins.js calls it with the purchase reply and
 * the pending one (methods: each caller's own parameter types) */
type LmSoftPurchaseContext = { onTimeout?(entry: LmSoftPurchaseEntry): void, onFailure?(result: unknown, response?: unknown, pendingPurchase?: unknown): void, onSuccess?(response: unknown, pendingPurchase?: unknown): void, [key: string]: unknown };
type LmSoftPurchaseEntry = { purchaseId: string, context: LmSoftPurchaseContext | null, createdAt: number, timeoutId: number | null, tombstoneUntil?: number, ownerCurrent?: (() => boolean) | null };
interface Window {
    /* the agar.io master client (master-client.js; the bare global master) */
    master: LmMaster;
    /* the region of a launch link or a search (null or undefined: none); written by
     * master.setRegionCopies only (STATE-8), through LmRegionLaunch */
    readonly region: string | null | undefined;
    _lmVuePotionDetail: Record<string, { id?: string; name?: unknown; asset?: unknown; skipPrice?: unknown; [key: string]: unknown }>;
    _lmDailyChallenges: LmDailyChallengesState | null;
    _lmPendingSoftPurchases: Record<string, LmSoftPurchaseEntry | undefined>;
    _lmSkinUploadState: { busy: boolean; originalButtonText: string | null };
    _lmPendingLeagueRequests: Array<{ type: number; at: number; current: () => boolean }>;
    _lmCore_render_backend_pref?: boolean;        /* the loaded flag of engine/core/settings/render-backend-pref.js */
    _lmCore_setting_writer?: boolean;             /* the loaded flag of engine/core/settings/setting-writer.js */
    _lmCore_render_pixi_skin_upload?: boolean;    /* the loaded flag of engine/core/render/render-pixi-skin-upload.js */
    _lmCore_render_pixi_gl?: boolean;             /* the loaded flag of engine/core/render/render-pixi-gl.js */
    _lmCore_render_pixi_skin_gpu?: boolean;             /* the loaded flag of engine/core/render/render-pixi-skin-gpu.js */
    _lmCore_render_pixi_deathfx?: boolean;        /* the loaded flag of engine/core/render/render-pixi-deathfx.js */
    _lmCore_render_frame_layers?: boolean;        /* the loaded flag of engine/core/render/render-frame-layers.js */
    _lmCore_render_pixi_fx?: boolean;             /* the loaded flag of engine/core/render/render-pixi-fx.js */
}

/* TYPE-W3: the window globals engine/core/agar-config reads or writes, under the file(s) that write
 * them (paths under LMexpress/; "no writer": a library or page sets it, the program only reads it) */
/* agar-config/config-index.js rebuildAgarConfigIndex (window.getAgarConfigIndex): the GameConfiguration
 * index; a row is the server's JSON as it came (LmGcField: that boundary, shop.d.ts). rows: an array;
 * byKey / groups / byAction / values: null-prototype maps (config-index.js INDEX_FIELDS, in its order) */
type LmAgarConfigRow = Record<string, LmGcField>;
/* config-values.js getAgarMinimapVisuals: a minimap colour setting as parseAgarRgbaColor read it (css:
 * null when the setting is missing or no colour; raw: the setting) */
interface LmAgarMinimapColor { valid: boolean; css: string | null; raw: unknown; }
/* a GameConfiguration setting's value (server JSON): the value itself, or an experiment descriptor
 * (its variants by name; LM reads the default: 'default', 'configDefault' or 'Control', and its name) */
interface LmAgarExperimentValue { default?: unknown; configDefault?: unknown; Control?: unknown; A?: unknown; name?: unknown; [field: string]: unknown; }
type LmAgarConfigValue = string | number | boolean | null | undefined | LmAgarExperimentValue;
type LmAgarConfigRows = LmAgarConfigRow[];
/* config-events.js getAgarLeagueTierFromLevel / getAgarLeagueTierFromName: one validated "Leagues - Tiers" row
 * (#227 L1-03: spread / topSize null when the row has no valid value) */
interface LmAgarLeagueTier {
    id: string; configName: string; name: string; levelFrom: number; levelTo: number;
    spread: number | null; topSize: number | null; raw: LmGcField;
}
type LmAgarConfigByKey = Record<string, LmAgarConfigRow>;
type LmAgarConfigGroups = Record<string, LmAgarConfigRow[]>;
interface LmAgarConfigIndex {
    softPurchaseById: LmAgarConfigByKey; bonusRewardById: LmAgarConfigByKey; bundleProductsById: LmAgarConfigGroups;
    walletProductById: LmAgarConfigByKey; visualProductById: LmAgarConfigByKey;
    shopSkinByProductId: LmAgarConfigByKey; gameplaySkinByProductId: LmAgarConfigByKey;
    shopSkinGroups: LmAgarConfigRows; shopSkinGroupsByGroupingId: LmAgarConfigGroups; shopSkinGroupsByEndpointProductId: LmAgarConfigGroups;
    skinTabs: LmAgarConfigRows; skinTabByDescription: LmAgarConfigByKey; skinTabAssociationsBySkinType: LmAgarConfigGroups;
    bundleConditionsByBundleId: LmAgarConfigGroups; customSkinSettingByKey: LmAgarConfigByKey;
    skinEditorColors: LmAgarConfigRows; skinEditorColorByPositionId: LmAgarConfigByKey;
    visualLeagueRows: LmAgarConfigRows; visualLeagueByName: LmAgarConfigByKey; visualMinimapSettingByKey: LmAgarConfigByKey;
    rewardPopupByKey: LmAgarConfigByKey;
    popupPriorityRows: LmAgarConfigRows; popupPriorityByCompositeKey: LmAgarConfigGroups;
    popupPrioritiesByPopupId: LmAgarConfigGroups; popupPrioritiesByStateId: LmAgarConfigGroups;
    helpSettingByKey: LmAgarConfigByKey;
    spineAnimationsByProductId: LmAgarConfigGroups; spineAnimationByProductAndAction: Record<string, LmAgarConfigByKey>;
    spineFileByProductId: Record<string, unknown>;
    gameplaySettingByKey: LmAgarConfigByKey; userSettingByKey: LmAgarConfigByKey; controlSettingByKey: LmAgarConfigByKey;
    cellColorRows: LmAgarConfigRows; battleRoyaleSettingByKey: LmAgarConfigByKey; leagueSettingByKey: LmAgarConfigByKey;
    commSettingByKey: LmAgarConfigByKey;
    freeSkinRows: LmAgarConfigRows; freeSkinById: LmAgarConfigByKey;
    mysterySkinTypeRows: LmAgarConfigRows; mysterySkinTypeByGroupingProductId: LmAgarConfigByKey; mysterySkinRowsByType: LmAgarConfigGroups;
    gameplayBoostByProductId: LmAgarConfigByKey; shopBoostByProductId: LmAgarConfigByKey; boostCategoryByShopId: LmAgarConfigGroups;
    rushGameplayByProductId: LmAgarConfigByKey; rushShopByProductId: LmAgarConfigByKey;
    potionTimerByProductId: LmAgarConfigByKey; potionPurchaseByKey: LmAgarConfigByKey; potionTypeByProductId: LmAgarConfigByKey;
    shopPotionByProductId: LmAgarConfigByKey; visualPotionHelpByProductId: LmAgarConfigByKey;
    timeVariablePriceByPurchaseId: LmAgarConfigByKey; timeVariablePriceByEventId: LmAgarConfigGroups;
    timedEventById: LmAgarConfigByKey; amountVariablePricesByRef: LmAgarConfigGroups;
    visualQuestByType: LmAgarConfigByKey;
    subscriptionByType: LmAgarConfigByKey; subscriptionRuleById: LmAgarConfigByKey;
    partySettingByKey: LmAgarConfigByKey;
    achievementsByType: LmAgarConfigGroups; battleRoyaleKillReasonsByReason: LmAgarConfigGroups;
    leagueTiers: LmAgarConfigRows;
    localizationOverrideByOrigin: Record<string, unknown>;
}
/* agar-config/config-challenges.js evaluateAgarChallenges (window._lmLastChallengeEvaluation): the
 * challenges of a game session; byType: per challenge type (rows from the configuration) */
interface LmAgarChallengeEvaluation {
    evaluatedAt: number; source: string; persistentUnlockKnown: boolean; gameSessionStats: unknown;
    context: { gameEnded: boolean; finalLevel: number | null };
    types: object[]; byType: LmGcField; metThresholds: object[]; knownThresholdCount: number; metThresholdCount: number;
}
/* agar-config/config-evaluators.js getAgarVipStatus (window._lmVipStatusCache): the VIP subscription */
interface LmAgarVipStatus { known: boolean; active: boolean; source: string; subscription: LmAgarConfigRow | null; raw: unknown; }
/* agar-actions.js window.userBots: the bot session (gui-context-chat.js starts it; world/map-bounds.js
 * fixes the map offset and scale the bot server's coordinates use) */
interface LmUserBots {
    startedBots: boolean; isAlive: boolean; mouseX: number; mouseY: number; offsetX: number; offsetY: number;
    scaleX: number; scaleY: number; macroFeedInterval: number | null;
    startSent?: boolean; stopSentAt?: number; spawned?: number; sessionAmount?: number;
    offsetFixed?: boolean; offsetSeq?: number;
}
/* agar-actions.js window.bots: the bots' settings (gui-context-chat.js fills nameLM and amount from
 * localStorage and the Bots tab; ai: the bots play by themselves, _lmBotsAiToggle) */
interface LmBotsSettings { nameLM: string; amount: number; ai: boolean; remoteIP: string; }
/* AUTH-REALM11: what a caller of window.logout asks for (master's logout after a realm refusal).
 * lmIntended: handled as the player's Logout button (_isUserManualLogout): not blocked by a reconnect or
 * an auto-login retry, not taken for an unexpected logout; lmQuiet: no "Logged out!" toast (the caller
 * shows its own). Any other argument (a click event) asks for neither. */
interface LmLogoutOptions { lmIntended?: boolean; lmQuiet?: boolean; lmRealmSwitch?: boolean; }
/* agar-auth.js window.logout: master-oauth.js's logout, which agar-auth.js wraps; the wrapper passes
 * its own arguments on (apply(this, arguments)) */
interface LmLogout {
    (options?: LmLogoutOptions): void;
    apply(receiver: unknown, args: IArguments): void;
}
/* agar-identity.js window.LMSkinStorage: the IndexedDB skin and audio cache (LegendModSkinCache;
 * records { data, timestamp }); get / getAudio called before the database opened wait in queue (at
 * most 8 s: an open that has not answered by then leaves the reads to the network, null).
 * The audio store holds the data: URLs app/app-audio.js reads its sounds into (FileReader
 * readAsDataURL); null: not stored */
type LmSkinStorageWait =
    | { type: 'skin'; url: string; cb: (data: unknown) => void }
    | { type: 'audio'; url: string; cb: (data: string | null) => void };
/* a record of LMSkinStorage's object stores as put / putAudio stored it (data: the skin, or the audio's
 * data: URL; timestamp: the last use, for the LRU eviction) */
interface LmSkinStorageRecord<T> { data?: T; timestamp?: number; }
interface LmSkinStorage {
    db: IDBDatabase | null; ready: boolean; queue: LmSkinStorageWait[];
    evictingSkins: boolean; evictingAudio: boolean;
    init(): void;
    _touch(storeName: string, url: string): void;
    evictIfNeeded(storeName: string, limit: number): void;
    _getFrom(kind: 'skin' | 'audio', url: string, cb: (data: any) => void): void;
    _putTo(storeName: string, url: string, data: unknown, limit: number, quotaLimit: number): void;
    get(url: string, cb: (data: unknown) => void): void;
    put(url: string, data: unknown): void;
    getAudio(url: string, cb: (data: string | null) => void): void;
    putAudio(url: string, data: string | ArrayBuffer): void;
    clear(cb?: (ok: boolean) => void): void;
    count(cb?: (n: { skins: number; audio: number }) => void): void;
}
/* agar-actions.js window.buffers: the bot server's messages (a method: ghostRef reads rawX / rawY,
 * which a ghost cell may lack) */
interface LmBotBuffers {
    startBots(url: string, protocolVersion: number, clientVersion: number, userStatus: string | number | boolean, botsName: string, botsAmount: number): ArrayBuffer;
    sendMode(nick: string): ArrayBuffer;
    captchatoken(x: string): ArrayBuffer;
    mousePosition(x: number, y: number): ArrayBuffer;
    ghostRef(cells: ReadonlyArray<{ rawX?: number; rawY?: number; mass: number }>, offsetX: number, offsetY: number, scaleX?: number, scaleY?: number): ArrayBuffer;
    captchabots(x: number): ArrayBuffer;
}
/* agar-auth.js window._lwAuth: the login attempt (attemptId: its number; state: idle | waiting_oauth |
 * processing_oauth | waiting_server | logged_in; tabId: the tab that started it; googleAttemptId /
 * discordAttemptId: the attempt a Google / Discord callback was armed for) */
interface LmLwAuth {
    attemptId: number; provider: string | null; state: string; startedAt: number; oauthHandled: boolean; done: boolean;
    tabId: string; googleAttemptId: number; discordAttemptId: number;
    failureProvider?: string;
}
/* config-products.js window.getAgarBoostInfo: one boost from its gameplay, shop and purchase rows
 * (productId: the id it was asked for; the rows: server JSON) */
type LmAgarBoostDetail = {
    productId: string | number; purchaseId: LmGcField; type: LmGcField; multiplier: number; durationMins: number;
    price: number | null; currency: LmGcField; bestDeal: boolean;
    categoryTitle: LmGcField; categoryDescription: LmGcField; categoryImage: LmGcField; categoryPosition: number | null;
    rawGameplay: LmAgarConfigRow; rawShop: LmAgarConfigRow; rawPurchase: LmAgarConfigRow | null; rawCategory: LmAgarConfigRow | null;
};
/* config-evaluators.js window.getAgarRushBoostInfo: one Rush boost from its gameplay, shop and purchase
 * rows (an LmRushBoostInfo of getAgarRushBoostCatalog) */
type LmAgarRushBoostDetail = {
    productId: string; addition: number; purchaseId: string; price: number | null; currency: string; family: string;
    position: string; visibility: string; rawGameplay: LmGcField; rawShop: LmGcField; rawPurchase: LmGcField;
};
interface Window {
    /* engine/core/agar-config/agar-actions.js */
    _lmApplyDailyChallenges(msg: unknown): void;
    _lmBotsAiShow: () => void;
    _lmBotsAiToggle: () => boolean;
    _lmBotsCannotFollow: () => void;
    _lmBotsClampAmount(n: number | string | null): number;
    _lmBotsForget: () => void;
    _lmBotsServerMax: number;
    _lmBotsStop: (serverChange?: boolean) => void;
    _lmBotsTryResume: () => boolean;
    _lmCancelSoftPurchase: (purchaseId: unknown, reason?: string) => LmSoftPurchaseEntry | null;
    _lmClearSkinCreatePending: () => Record<string, unknown> | null;
    _lmCore_agar_actions?: boolean;
    _lmDailyChallengeProgress(c: LmDailyChallenge | null | undefined): { ratio: number; text: string };
    _lmDailyChallengeRewardText(c: LmDailyChallenge | null | undefined): string;
    _lmDailyChallengeText(c: LmDailyChallenge | null | undefined): string;
    _lmFinishSkinUploadUi: (success?: boolean, message?: string) => void;
    _lmHasPendingSoftPurchase: (purchaseId: unknown) => boolean;
    _lmLiveSoftPurchaseEntry: (key: string) => LmSoftPurchaseEntry | null;
    _lmOfficialPromotionListenerInstalled?: boolean;
    _lmPotionDiggerRunning?: boolean;
    _lmRegisterSoftPurchase: (purchaseId: unknown, context?: LmSoftPurchaseContext | null) => boolean;
    _lmSetSkinUploadBusy: (message?: string) => void;
    _lmSyncOfficialPotionSlots: (userPotions: ArrayLike<{
        productId?: string;
        status?: string | number;
        secondsRemaining?: string | number;
        slot?: string | number;
    } | null | undefined> | null | undefined) => void;
    _lmTakeSoftPurchase: (purchaseId: unknown) => LmSoftPurchaseEntry | null;
    activateQuest: () => boolean | void;
    activateRewardLink: (token: string) => boolean | void;
    activateTimedEvent: (eventId: string) => boolean | void;
    activateUserRewards: (rewardIds?: unknown) => boolean | void;
    bots: LmBotsSettings;
    brewPotion: (slot: string | number) => boolean | void;
    buffers: LmBotBuffers;
    buyConfiguredBoost: (productId: string) => boolean;
    /** true: the equip request went out; false: refused (no connection or login), nothing pending */
    changeSkin: (productID: string | null | undefined) => boolean;
    claimDailyChallenge(slot: unknown): boolean;
    claimGifts: (giftIds: string[], meta?: LmGiftClaimMeta) => boolean | void;
    consumeGiftRequests: (ids: string[]) => boolean | void;
    gameBots: { url: string; protocolVersion: number; clientVersion: number; };
    getAgarXpEntry: (level: string | number) => LmAgarConfigRow | null;
    /* false only for a Shop catalog of another version or URL than the live one (#253 A1-01) */
    _lmIsLiveGameConfiguration?: (gc: unknown) => boolean;
    getLatestconfigVersion: string | null;
    getSkinUploadButtonLabel: () => string;
    inspectUserStats: (userId: string) => boolean | void;
    openPotion: (slot: string | number, isUserAction?: boolean) => boolean | void;
    openPotionForProduct: (productId: string) => boolean | void;
    questActivationReq: () => boolean | void;
    requestAdRewardToken: () => boolean | void;
    requestFriendListUpdate: () => boolean | void;
    requestGifts: (giftIds: string[]) => boolean | void;
    requestLeaguesInfo: (type?: number) => boolean | void;
    sendAbTestGroupsUpdate: (groups?: Record<string, unknown> | undefined) => boolean | void;
    sendActionCountersUpdate: (counters?: Record<string, unknown> | undefined) => boolean | void;
    sendAutomationUpdate: (eventFinished?: string) => boolean | void;
    sendFacebookInvite: (friendIds: string[]) => boolean | void;
    sendGifts: (giftIds: string[]) => boolean | void;
    softPurchase(purchaseId: string, context?: LmSoftPurchaseContext | null): boolean;
    updateLeaguesPass: (data?: Record<string, unknown> | undefined) => boolean | void;
    useConfiguredBoost: (productId: string, opts?: { unlisted?: boolean; failMsg?: string; } | undefined) => boolean;
    userBots: LmUserBots;
    /* engine/core/agar-config/agar-auth.js */
    _clearAccountDomainRuntime: (previousDomain?: unknown) => void;
    _discordLoginDone?: boolean;
    _isUserManualLogout?: boolean;
    _lmCore_agar_auth?: boolean;
    _lmDispatchingLogout?: boolean;
    _lmHasLoginSession: () => boolean;
    _lmLogoutBurstLogged?: boolean;
    _lmLogoutTimes?: number[];
    _lmQuietLogout?: boolean;
    /* agar-auth.js clears it, world/proto-account.js keeps the login's userGifts (rewards.js claims from it) */
    _lmUserGifts?: LmProtoFields | null;
    /* modules/economy/rewards.js: the sender of a gift claim sent and not answered yet (world/proto-economy.js
     * clears it on the answer, agar-auth.js on an account change) */
    _lmGiftClaimPending?: { from: unknown; at: number; list?: unknown; items?: Array<LmUserGift | null>; sock?: WebSocket | null; seq?: number; epoch?: number; ownerCurrent?: (() => boolean) | null } | null;
    _loginRetryCount: number;
    _lwArmLoginTimeout: (attemptId: number, ms?: number) => void;
    _lwAuth: LmLwAuth;
    _lwAuthRetrying?: boolean;
    _lwBeginLogin: (provider: string, relogin?: boolean) => number;
    _lwCancelAuthAsync: (keepRetryKeys?: string[]) => void;
    _lwDiscordBroadcastChannel: BroadcastChannel;
    _lwDiscordMessageListenerInstalled?: boolean;
    _lwFailAuthAttempt(attemptId: number | undefined, provider: string | null | undefined, message?: string): void;
    _lwIsCurrentAuthAttempt(attemptId: number | undefined, provider: string | null | undefined): boolean;
    _lwLoginRetryGeneration?: number;
    _lwResetAuthState: () => void;
    _lwShowLoginFailure: (devMsg?: unknown) => void;
    _lwTryConsume: (attemptId: number, provider: string) => boolean;
    _lw_applyDiscordLogin: (discordUser: LmDiscordUser | null | undefined) => void;
    _lw_loginNotifShown?: boolean;
    _lw_showLoginSuccess: (provider: string, displayName?: string) => void;
    agarioFriends: unknown[];
    expandingLand?: boolean;
    facebookUser?: unknown;
    fbLoggedIn?: boolean;
    gplusRelogin: (callback?: ((attempted: boolean) => void) | undefined) => boolean;
    legendmod_discordUser: LmDiscordUser | null;
    /* engine/master/master-oauth.js, wrapped by agar-auth.js */
    logout: LmLogout;
    /* engine/core/agar-config/agar-identity.js */
    LMSkinStorage: LmSkinStorage;
    _lmAgarAppUserLoginBound?: boolean;
    _lmCore_agar_identity?: boolean;
    _lmNativeUserLoggedBound?: boolean;
    _lmOfficialIdentityCaptureInstallerStarted?: boolean;
    _lmRefreshIdentityUI: () => void;
    /* engine/core/agar-config/config-catalog.js */
    _readAgarBalanceContainer(container: unknown, productId: string): LmGcField;
    _readAgarBalanceRecord(record: unknown, productId: string): number | null;
    evaluateAgarBundleConditions: (bundleId: unknown, balanceResolver: unknown) => {
        bundleId: string;
        hasConditions: boolean;
        known: boolean;
        eligible: boolean | null;
        conditions: {
            productId: string;
            requiredQuantity: number;
            balance: number | null;
            known: boolean;
            met: boolean | null;
            product: LmGcField;
            raw: LmGcField;
        }[];
    } | null;
    getAgarBundleConditions: (bundleId: unknown) => LmAgarConfigRows;
    getAgarLiveProductBalance: (productId: unknown) => unknown;
    getAgarProductCatalog: () => LmGcField[];
    getAgarProductInfo: (productId: unknown) => {
        productId: string;
        type: LmGcField;
        productFamily: LmGcField;
        localizedName: LmGcField;
        walletVisualKey: string;
        imageType: LmGcField;
        visualSource: LmGcField;
        visualUrl: LmGcField;
        rawWallet: LmGcField;
        rawVisual: LmGcField;
    } | null;
    getAgarVisualProductInfo: (productId: unknown) => LmAgarConfigRow | null;
    getAgarWalletProductInfo: (productId: unknown) => LmAgarConfigRow | null;
    /* engine/core/agar-config/config-challenges.js */
    _lmLastChallengeEvaluation: LmAgarChallengeEvaluation | null;
    _lmReadChallengeNumber: (object: unknown, fieldNames: string | string[], positiveOnly?: boolean) => { known: boolean; value: null; field: string; } | { known: boolean; value: number; field: string; };
    evaluateAgarChallenges: (gameSessionStats: unknown, context?: LmChallengeContext | null) => LmAgarChallengeEvaluation;
    getAgarAchievementTypes: () => string[];
    getAgarAchievements: (type: unknown) => LmAgarConfigRows;
    getAgarBRKillReasonMessages: (reason: unknown) => LmAgarConfigRows;
    getAgarBRKillReasonTypes: () => string[];
    getAgarChallengeDirection: (type: unknown) => "lower" | "higher";
    getAgarChallengeMetric: (type: string, gameSessionStats: unknown, context?: LmChallengeContext | null) => {
        type: string;
        known: boolean;
        rawValue: LmGcField;
        sourceField: LmGcField;
        direction: LmGcField;
    };
    getAgarLastChallengeEvaluation: () => LmAgarChallengeEvaluation | null;
    /* engine/core/agar-config/config-economy.js */
    /* the "Gameplay - Equippable Skins" section of the GameConfiguration (boot/runtime-globals.js builds
     * VanillaSkinUrlMap from it) */
    EquippableSkins?: unknown;
    FreeSkins: unknown;
    FreskinsMap: unknown[];
    LMAgarGameConfiguration?: LmGameConfiguration;
    LeaguesTiersConfig: unknown;
    MysterySkinTypesConfig: unknown;
    /* the 'Visual - Potion Help' rows (server JSON; null without a configuration) */
    PotionHelpConfig: LmAgarConfigRows | null;
    SpineSkinMap: Record<string, LmGcField>;
    WalletSoftPurchasesConfig: unknown;
    _lmCore_config_economy?: boolean;
    _lmGameConfigInitFailed?: LmGameConfiguration | null;
    _lmGameConfigInitSource: LmGameConfiguration | null;
    /* engine/core/agar-config/config-evaluators.js */
    _lmCore_config_evaluators?: boolean;
    _lmVipRuntimeListenersInstalled?: boolean;
    _lmVipStatusCache: LmAgarVipStatus | null;
    buyAgarRushBoost: (productId: unknown) => boolean;
    buyAgarSubscription: (type: unknown) => boolean;
    getAgarSubscription: (type: unknown) => LmAgarConfigRow | null;
    getAgarSubscriptionRule: (ruleId: unknown, type: unknown) => {
        ruleId: string;
        subscriptionType: string;
        value: LmGcField;
        configDefault: LmGcField;
        isExperiment: boolean;
        experimentName: string;
        rawValue: LmGcField;
        raw: LmGcField;
    } | null;
    getAgarRushBoostCatalog: () => LmRushBoostInfo[];
    getAgarRushBoostInfo: (productId: unknown) => LmAgarRushBoostDetail | null;
    getAgarSubscriptions: () => LmAgarConfigRows;
    getAgarVipInfo: (type: unknown) => {
        type: string;
        configured: boolean;
        purchaseId: string;
        customSkinPurchaseId: string;
        availability: { android: string; ios: string; };
        status: LmGcField;
        dailyEvent: LmGcField;
        weeklyEvent: LmGcField;
        rules: LmGcField;
        raw: LmGcField;
    };
    getAgarVipStatus: () => {
        known: boolean;
        active: boolean;
        source: string;
        /* getAgarSubscription('vip_weekly'): the 'Subscriptions' row */
        subscription: LmAgarConfigRow | null;
        raw: LmAgarOfficialUser | null;
    };
    refreshAgarVipStatus: (force: unknown) => LmAgarVipStatus;
    /* engine/core/agar-config/config-events.js */
    getAgarLeagueTierFromLevel: (level: unknown) => LmAgarLeagueTier | null;
    /* #227 L1-02: the tier row of a weekly league name (Fox, fox_league, Fox League); null for a scope or an unknown name */
    getAgarLeagueTierFromName: (leagueName: unknown) => LmAgarLeagueTier | null;
    getAgarTimedEventInfo(eventId: unknown, secondsRemaining?: unknown): {
        eventId: string | number;
        type: LmGcField;
        action: LmGcField;
        intervalMins: LmGcField;
        resetStrategy: LmGcField;
        bonusId: LmGcField;
        reward: LmGcField;
        purchaseId: LmGcField;
        basePrice: number | null;
        currentPrice: number | null;
        currency: LmGcField;
        priceDecreaseEveryMins: number;
        priceDecreaseAmount: number;
        raw: LmGcField;
        rawVariablePrice: LmGcField;
        rawPurchase: LmGcField;
    } | null;
    getAgarVisualQuest: (type: string) => LmAgarConfigRow | null;
    /* engine/core/agar-config/config-index.js */
    _agarConfigIndexSource: unknown;
    _lmCore_config_index?: boolean;
    getAgarConfigIndex: () => LmAgarConfigIndex | null;
    rebuildAgarConfigIndex: () => LmAgarConfigIndex | null;
    /* engine/core/agar-config/config-party.js */
    _lmLastPartyTokenMobile?: boolean;
    buildAgarPartyDirectUrl: (partyToken: unknown) => string;
    buildAgarPartyInviteUrl: (partyToken: unknown) => string;
    getAgarPartySetting: (key: string, fallbackValue: unknown) => unknown;
    getAgarPartySettings: () => Record<string, unknown>;
    joinAgarPartyToken: (partyToken: unknown, onSuccess?: ((token: string) => void) | undefined, onError?: ((reason: unknown) => void) | undefined) => boolean;
    normalizeAgarPartyToken: (partyToken: unknown) => string;
    /* engine/core/agar-config/config-products.js */
    buyAgarPremiumPotion: (productId: unknown) => boolean;
    formatAgarCurrency: (amount: unknown, currency: unknown) => string;
    formatAgarDurationSeconds: (seconds: unknown, compact: unknown) => string;
    formatAgarProduct: (productId: unknown, quantity: unknown) => string;
    formatAgarReward: (bonusId: unknown) => string;
    /* the getAgarBoostInfo entries that have a purchase, a currency and a price (shop.d.ts) */
    getAgarBoostCatalog: () => LmBoostInfo[];
    getAgarBoostCategories: (boostType: unknown) => LmAgarConfigRows;
    /* a method: its callers pass a configuration field or a caller's argument (unknown), it takes a
     * string or number id */
    getAgarBoostInfo(productId: unknown): LmAgarBoostDetail | null;
    getAgarBundleProducts: (bundleId: string | number) => LmAgarConfigRows;
    /* createUserSkinsPurchaseID (a string, or an experiment's string default) through the Amount
     * Variable Prices; null without a configuration or a value */
    getAgarCustomSkinPurchaseId: () => string | null;
    getAgarPotionInfo: (potionId: string | number, slot: unknown, secondsRemaining: unknown) => {
        potionId: string | number;
        slot: string;
        totalBrewSeconds: number;
        purchaseId: LmGcField;
        basePrice: number | null;
        currentPrice: number | null;
        currency: LmGcField;
        priceDecreaseEveryMins: number;
        priceDecreaseAmount: number;
        rawTimer: LmAgarConfigRow;
        rawSlotPurchase: LmAgarConfigRow | null;
        rawPurchase: LmAgarConfigRow | null;
        rawVariablePrice: LmAgarConfigRow | null;
    } | null;
    getAgarPremiumPotionCatalog: () => LmPremiumPotionInfo[];
    getAgarPremiumPotionInfo: (potionId: unknown) => LmPremiumPotionInfo | null;
    getAgarRewardInfo(bonusId: unknown): {
        bonusId: LmGcField;
        bundleId: LmGcField;
        productUpdateOrigin: LmGcField;
        products: LmGcField;
        raw: LmGcField;
    } | null;
    getAgarSoftPurchaseInfo: (purchaseId: string | number) => LmAgarConfigRow | null;
    normalizeAgarPotionSlot(slot: unknown): string;
    /* a purchase id (proto softPurchaseRequestField.purchaseId is a string): the matching rule's
     * purchaseId, else the reference itself */
    resolveAmountVariablePrice: (referencePurchaseId: string) => string;
    resolveLocalizationKey: (key: string) => unknown;
    /* engine/core/agar-config/config-values.js */
    canAgarConfigShootMass: (mass: unknown, mode: unknown) => boolean | null;
    canAgarConfigSplitMass: (mass: unknown, mode: unknown) => boolean | null;
    getAgarBattleRoyaleMinimapStyle: () => {
        dangerFillCss: LmGcField;
        dangerFillAlpha: number;
        dangerOutlineCss: LmGcField;
        safeOutlineCss: LmGcField;
        configured: boolean;
        rawDangerFill: LmGcField;
        rawDangerOutline: LmGcField;
        rawSafeOutline: LmGcField;
        rawMinimapVisuals: LmGcField;
    };
    getAgarGameplayCapabilities: (mode: unknown) => {
        mode: LmGcField;
        baseMass: number | null;
        minMassToShoot: number | null;
        minMassToSplit: number | null;
        maxPlayerCells: number | null;
        timeToSendDirection: number | null;
        angleToSendDirection: number | null;
        levelLock: number | null;
        respawnTimer: number | null;
        gameTimeMins: number | null;
        pressurePeriod: number | null;
        stressPeriod: number | null;
        timeBeforeStartSecs: number | null;
        zoomMultiplier: number | null;
        mysterySkinGlowInterval: number | null;
        mysterySkinEatInterval: number | null;
        mysterySkinAnimationFramesToSkip: number | null;
        spineTextureCacheCapacity: number | null;
    };
    getAgarGameplaySetting: (key: string, mode: string | undefined) => unknown;
    getAgarHelpSetting: (key: string, fallback: unknown) => unknown;
    getAgarMinimapSetting: (key: string, fallback: unknown) => unknown;
    getAgarMinimapVisuals: () => {
        minimapFillColor: LmAgarMinimapColor;
        minimapOutlineColor: LmAgarMinimapColor;
        dangerAreaFillColor: LmAgarMinimapColor;
        dangerAreaOutlineColor: LmAgarMinimapColor;
        safeAreaOutlineColor: LmAgarMinimapColor;
        playerDotColor: LmAgarMinimapColor;
        playerDotRadius: number;
    } | null;
    getAgarPopupPriority: (popupId: unknown, stateId: unknown) => LmAgarConfigRow | null;
    getAgarSpineAnimations: (productId: string) => LmAgarConfigRows | null;
    getAgarSpineFile: (productId: string) => unknown;
    getAgarUserSetting: (key: string, fallback: unknown) => unknown;
    getAgarVisualLeague: (leagueName: unknown) => {
        leagueName: LmGcField;
        localeTag: LmGcField;
        icon: LmGcField;
        isTiered: LmGcField;
        /* the parseAgarLeagueColor result of the row's outlineColor */
        outlineColor: ReturnType<Window['parseAgarLeagueColor']>;
        css: LmGcField;
        raw: LmGcField;
    } | null;
    getAgarVisualSourceValue: (visualProduct: { visualSource?: string | { source?: unknown; } | null; } | null | undefined) => string;
    isAgarUnavailableConfigValue: (value: unknown) => boolean;
    normalizeAgarGameplayConfigMode: (mode: unknown) => string;
    parseAgarConfigBoolean: (value: unknown, fallback: unknown) => unknown;
    parseAgarLeagueColor: (value: unknown) => {
        valid: boolean;
        raw: unknown;
        css: null;
        r: null;
        g: null;
        b: null;
        hex?: never;
    } | {
        valid: boolean;
        raw: unknown;
        hex: string;
        css: string;
        r: number;
        g: number;
        b: number;
    };
    parseAgarRgbaColor: (value: unknown) => {
        valid: boolean;
        raw: unknown;
        css: null;
        r?: never;
        g?: never;
        b?: never;
        a?: never;
        hex?: never;
    } | {
        valid: boolean;
        raw: unknown;
        r: number;
        g: number;
        b: number;
        a: number;
        hex: string;
        css: string;
    };
    /* engine/core/agar-config/agar-actions.js, engine/core/world/proto-economy.js */
    _lmBoostPending?: Record<string, number>;
    /* engine/core/agar-config/agar-actions.js, engine/master/master-config.js */
    getLatestID: string | null;
    /* engine/core/agar-config/agar-auth.js, engine/master/master-client.js */
    _lwReconnecting?: boolean;
    /* engine/core/agar-config/agar-identity.js, modules/shop/shop-auth-state.js */
    checkUserLoggedIn: () => boolean;
    checkUserUID: () => boolean;
    /* engine/core/agar-config/agar-actions.js, engine/core/agar-config/config-economy.js,
     * engine/core/agar-config/config-index.js */
    _agarConfigIndex: LmAgarConfigIndex | null;
    /* engine/core/agar-config/agar-auth.js, modules/shop/shop-loader.js, modules/shop/shop-modal.js */
    _pendingShopTab: string | null;
    /* engine/core/agar-config/agar-auth.js: account timers it clears (and sets to null) on logout with the
     * shop ones of shop.d.ts; nothing in this repository starts them any more */
    _leagueTimeout?: ReturnType<typeof setTimeout> | null;
    _leaguesTimeout?: ReturnType<typeof setTimeout> | null;
    _leagueRequestTimeout?: ReturnType<typeof setTimeout> | null;
    _friendTimeout?: ReturnType<typeof setTimeout> | null;
    _friendsTimeout?: ReturnType<typeof setTimeout> | null;
    _friendListTimeout?: ReturnType<typeof setTimeout> | null;
    _friendRequestTimeout?: ReturnType<typeof setTimeout> | null;
    _friendsFallbackTimeout?: ReturnType<typeof setTimeout> | null;
    /* engine/core/agar-config/agar-auth.js, modules/shop/shop-modal.js, modules/shop/shop-uploader.js */
    _lmSkinEncodeJobId?: number;
    /* engine/core/agar-config/agar-auth.js, engine/core/agar-config/config-economy.js,
     * engine/core/world/ws-client.js, modules/leagues/leagues-modal.js */
    currentLeaguesResponse: LmLeaguesInfoDetail | null;
    /* no writer in the program: agar.io's page (its Vue app; agar-config/*, auth/auth.js, leagues/*, store/*
     * read it) */
    agarApp?: LmAgarApp;
}

/* WF-2: the fixed names engine/core/agar-config, modules/shop, modules/store, modules/economy and
 * shop/ still reach through the any index of Window are the ones another area writes, declared with
 * that writer (WF-6): _leagueCurrentUserIdentity (modules/leagues), proLicenceUID (modules/boot),
 * agarversionDestinations (modules/server/agar-versions.js), mesega and decodeCompressedMobileData
 * (world/native-proto.js), legendmod1 (world/cell-model.js). The names these folders write are
 * declared with their writer (bots, logout, LMSkinStorage, _lmUserGifts above; _lmOfficialPromotion
 * and _lmOfficialAgarUPNG: shop.d.ts; _lmRewardPresentation: modules.d.ts). */
/* WF-3: the window names engine/core/{world,app,replay,ui,stats,account,rooms,render,spectator,multibox,
 * economy} read that engine/master and engine/core/agar-config write (EnvConfig, LMagarioheaders,
 * LM_CUSTOM_SKINS_CDN and EquippableSkins are declared above with their writers) */
interface Window {
    /* agar-config/agar-actions.js: the most bots Start may start */
    _lmBotsMax: number;
}
