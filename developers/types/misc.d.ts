/* Smaller files outside the core areas for the type check: the shop window (shop/shop.js), the
 * reCAPTCHA router (engine/captcha.js), the vendor jQuery plugin utils/foggy.js. The globals they
 * use by their bare name are declared here with the file that defines them. */

/* ---- shop/shop.js ---- */
/* ProLicenceUsersTable.ProLicenceUsers (utils/ProLicenceUsersTableJS.js; modules.d.ts declares the table):
 * that file always fills it (its first `ProLicenceUsersTable = {}` is replaced by the next statement),
 * so shop.js reads it once the table exists (typeof check) */
type LmProLicenceUsers = NonNullable<NonNullable<typeof ProLicenceUsersTable>['ProLicenceUsers']>;

/* ---- developers/tests/lib/bench-scene.js (the dense-world benchmark in the page) ---- */
/* window.LMBenchDense: the part developers/bench/pixi-mesh-page.js uses (BenchFullApi of bench-scene.ts
 * is the whole API): the running scene (on false and no name while none runs) and its pause */
interface LmBenchDenseApi {
    state(): { on: boolean; name?: string };
    pause(paused?: boolean): void;
}
interface Window {
    LMBenchDense?: LmBenchDenseApi;
}

/* ---- utils/foggy.js (the vendor jQuery plugin $.fn.foggy) ---- */
/* its settings (the defaults merged with the options) */
interface LmFoggySettings { opacity: number; blurRadius: number; quality: number; cssFilterSupport: boolean; }

/* ---- engine/captcha.js ---- */
/* requestCaptchaV3's callback: the reCAPTCHA v3 token */
type LmCaptchaCallback = (token: string) => void;
/* requestCaptchaV3's owner (spect.js and the main connection's opcode 87): alive() false once the socket
 * that asked is gone; quiet: a failure neither toasts nor reopens the menu; prio(): its class in the one
 * v3 queue, 0 the player you control, 1 another playing connection, 2 passive (#136 DEP-01) */
interface LmCaptchaOwner { alive(): boolean; quiet?: boolean; failed?(): void; prio?(): number; }
/* Google reCAPTCHA (www.google.com/recaptcha/api.js): v2/v3 global API (same surface as LmRecaptchaV3) */
declare var grecaptcha: LmRecaptchaV3;
/* window.grecaptchaV3: the reCAPTCHA v3 client (the page sets it): the calls requestCaptchaV3 makes */
interface LmRecaptchaV3 {
    render(container: string, params: Record<string, unknown>): number;
    reset(id?: number | null): void;
    execute(id: number | null | undefined, params: { action: string }): PromiseLike<string>;
}
/* window.myCaptcha: the reCAPTCHA v2 window (new Recaptcha(...) of engine/captcha.js) */
interface LmRecaptchaV2Ticket {
    gen: number;
    settled: boolean;
    alive?: (() => boolean) | undefined;
    onFail?: (() => void) | undefined;
    onToken?: ((token: string) => void) | undefined;
}
interface LmRecaptchaV2 {
    id: string; curtin: string; widget: number | null; ready: boolean; sessionExpired?: boolean;
    _lmV2Ticket?: LmRecaptchaV2Ticket | null;
    _renderedGen?: number;
    init(): void; show(): void; hide(): void; reset(): void; onRender(token: string, ticket?: LmRecaptchaV2Ticket | null): void;
    validateExpire(): void; onExpire(): void; render(): boolean;
}
/* window.agarCaptcha: what CaptchaRouter() of engine/captcha.js returns */
interface LmCaptchaRouter {
    load(): void;
    validateExpire(): void;
    /* onFail: called when v2 does not load (only a function is: master-client.js passes true); onToken: request-bound token delivery */
    requestCaptcha(onFail?: (() => void) | boolean, onToken?: (token: string) => void, alive?: () => boolean): boolean;
    /* _at: internal (its load wait and queue keep the time it was asked, for the role timing) */
    requestCaptchaV3(t: string, e: LmCaptchaCallback, _tries?: number, _retried?: boolean, owner?: LmCaptchaOwner, _at?: number): void;
    onloadCallback(): void;
    onloadCallbackV3(): void;
}
interface Window {
    /* engine/captcha.js: the captcha router, the v2 window, the v3 widget id (null: not rendered yet),
     * the bots' captcha delay in seconds (#captchaSpeed's value, 0 when empty) and their v2 token,
     * and the bots' token was sent */
    agarCaptcha: LmCaptchaRouter;
    myCaptcha: LmRecaptchaV2;
    recaptchaClientId: number | null;
    tempol: number;
    tempo2: string;
    sendTimeOutTokenBots: boolean;
    /* no writer in the program: the page's reCAPTCHA v3 client (engine/captcha.js waits for it) */
    grecaptchaV3?: LmRecaptchaV3;
}

/* ---- the window names the root LMexpress files, utils/, lib/ and languages/ write ---- */
/* window.KeyEvent (utils/key-event.js): the key event maker (new KeyEvent(data, type)); simulate fires
 * keydown, keypress and keyup (with the modifiers pressed before and lifted after) on element
 * (default document), repeat times */
interface LmKeyEventStatic {
    (data: LmKeyEventData, type?: string): void;
    simulate(charCode: number, keyCode: number, modifiers?: string[],
        element?: { dispatchEvent?(event: Event): boolean }, repeat?: number): void;
}
/* window.LMi18n as developers/i18n/runtime.ts makes it: code(x) the language code of a number or code
 * (null: none); setLang(numberOrCode, opts or callback, callback) switches, loading the file when
 * needed (false: not a language); apply(root) fills the data-i18n texts under root (their number);
 * chosen() the number the player chose (null: none kept) */
interface LmI18nSetLangOpts { save?: boolean; force?: boolean }
interface LmI18nWindowApi {
    _runtime: number;
    codes: string[];
    names: string[];
    t(key: string, vars?: unknown): string;
    lang(): string;
    num(): string;
    dir(code?: string): string;
    has(key: string, code?: string): boolean;
    code(x: unknown): string | null;
    add(code: unknown, dict: Record<string, string> | null | undefined, bundle?: string): void;
    table(map: Record<string, string[] | Record<string, string>>): void;
    alias(map: Record<string, string>): void;
    load(code?: unknown, cb?: () => void): void;
    loaded(code: string, bundle?: string): boolean;
    url(code?: string, bundle?: string): string;
    /* cb(code, ok): ok false when a file of code could not be loaded (its texts show in English) */
    setLang(x: unknown, opts?: LmI18nSetLangOpts | ((code: string, ok?: boolean) => void) | null, cb?: (code: string, ok?: boolean) => void): boolean;
    apply(root?: ParentNode | Element | Document | null): number;
    onChange(fn: (code: string, prev: string, from: string) => void): () => void;
    prefixed(prefix: string, code?: string): Record<string, string>;
    /* the distinct texts of a chat command key in all 16 languages, English first (absent in an older runtime) */
    variants?(key: string): string[];
    format(s: string, vars?: unknown): string;
    ready(fn: () => void): void;
    missing(): Record<string, number>;
    _drain(): void;
    renderPickers(root?: ParentNode | Element | null): void;
    chosen(): string | null;
}
interface Window {
    /* utils/key-event.js (modules/admin/admin.js presses Enter with it) */
    KeyEvent?: LmKeyEventStatic;
    /* LMexpress.js: its boot ran once / queued the module scripts; the init(modVersion, loaderName)
     * call made before modules/boot/init.js was there (init.js runs it, then sets it null) */
    _lmExpressBooting?: boolean;
    _lmBootLoaderQueued?: boolean;
    _lmPendingInitArgs?: [string, string | undefined] | null;
    /* skinsAndDeals.js: open the shop once its modules are loaded (shop/shop-modal.js clears it) */
    _lmShopAutoOpenOnLoad?: boolean;
    /* utils/DiscordSIP.user.js: its Discord buttons were set up once */
    discordsip?: boolean;
    /* utils/LanguagePackHandler.js: applies the legacy language pack texts (i18n/i18n-bridge.js runs it
     * after a language change; it takes no arguments; the browser probes call it too) */
    lmApplyLanguagePack?: (...args: unknown[]) => void;
    /* languages/lm-i18n.js and lib/lm-i18n.js (built from developers/i18n/runtime.ts): the
     * translations; every page loads it before its own scripts (input.d.ts declares the bare-name
     * const with the part hotkeys-setup.js calls) */
    LMi18n: LmI18nWindowApi;
    /* lib/lm-public-site.js: the shared light / dark preference of the public pages */
    LMPublicTheme?: LmPublicThemeApi;
}
