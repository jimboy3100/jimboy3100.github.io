/* The shop area for the type check: LMexpress/modules/shop/* (loaded by skinsAndDeals.js, the
 * shop-loader.js entry by LMexpress.js), modules/economy/*, modules/leagues/*, modules/store/*
 * (lm_extended_ui.js). Each module fills its part of one namespace on window.LM; the shared helpers
 * have one owner each (developers/tests/helperowners.js): shop-i18n.js (translate / escape),
 * shop-theme.js (getShopTheme), deal-utils.js (escHtml); the other modules take them with one
 * line, `var _lmsdT = (LM.shop && LM.shop._lmsdT) || function ...`.
 *
 * The namespaces (LM.shop, economy, leagues, store, skins: LmModules) and their members are optional:
 * a module adds its own when it loads, so a module that calls another module's member checks it
 * first. The agar.io GameConfiguration and the shop's server replies are server JSON:
 * they are typed below only by the fields the code reads, the rest stays unknown / any (marked). */

/* lmT's vars (languages/lm-i18n.js): an array of positional values or an object of named ones,
 * passed on as they are */
type LmShopI18nVars = unknown;
/** The account, connection and config state a purchase confirmation was opened under (shop-config-validation.js). */
interface LmShopConfirmSnap { uid: string; encodedUid: string; authGen: number; connSeq: number; cfg: unknown; dest: string; ver: string }
type LmShopTranslate = (key: string, vars?: LmShopI18nVars) => string;

/* getShopTheme() (shop/shop-theme.js): the effective LM theme's 12 colour slots */
interface LmShopTheme {
    mc: string; pc: string; pc2: string; tc: string; tc2: string;
    b1: string; b1h: string; b2: string; b3: string; b4: string; b4h: string; btc: string;
}
/* getModalTheme() (theme/modal-chrome.js): the shop theme plus the storefront aliases */
interface LmModalTheme extends LmShopTheme {
    bg: string; panelBg: string; cardBg: string; tc1: string; border: string;
}

/* ---- the modal chrome the area calls (theme/modal-chrome.js, loaded first) ---- */
/* LM.theme: the theme modules' members (each optional: present once its owner has loaded) */
interface LmTheme {
    /* theme/modal-chrome.js */
    getModalTheme?: () => LmModalTheme;
    getWalletBalances?: () => { dna: number; coins: number; trophies: number };
    formatPrice?: (price: unknown, currency?: string, fallbackText?: string) => string;
    /* theme/theme-data.js: the menu theme a Legend page receives (lm= token, at most MAX chars) */
    ORIGINS?: string[];                                 /* the Legend origins that receive it */
    MAX?: number;
    utf8ToBase64?: (str: string) => string;
    themeColor?: (v: unknown, d: string) => string;     /* a safe CSS color, else d */
    themeSafeImage?: (v: unknown) => string;
    themeData?: () => Record<string, string>;
    themeToken?: () => string;
    themeQuery?: () => string;                          /* '?lm=<token>' or '' */
    themeHash?: () => string;                           /* '#lm=<token>' or '' */
    themeUrl?: (url: string) => string;
    /* theme/theme-sync.js: sends the theme to Legend frames */
    themeOrigins?: (url: string) => string[];
    themeSend?: (iframeEl: HTMLIFrameElement) => void;
    themeChanged?: () => void;
    themeSendToModalIframes?: (sel: string) => void;
    syncThemeVars?: () => void;
    /* theme/ui-kit.js */
    uiKit?: () => void;
    uiAccent?: () => void;
    /* theme/hud-bg.js */
    hudBgImage?: (sel: string, url: string) => void;
    hudBgSaved?: (key: string) => string;
    /* #212: a theme value put into its HUD field and shown, nothing stored (Settings.setHudPictures) */
    hudApply?: (key: string, val: string) => void;
}
interface LmShopStoreHeaderOptions {
    theme?: LmModalTheme; title?: string; onBack?: () => void; backTitle?: string; backColor?: string;
    showDna?: boolean; showCoins?: boolean; onClose?: () => void;
}
/* LM.ui: modal-chrome.js's members (the rest of LmUi: lm-globals.d.ts) */
interface LmUi {
    ensureModalCSS?: () => void;
    createModalOverlay?: (id: string, zIndex?: number | string | null) => HTMLDivElement;
    /* #232 ARCH-05: the one idempotent close / dispose route of a modal window (its _lmCloseCallback once, else removed;
     * dispose: off the page in any case); false when there was nothing to close */
    closeModalOverlay?: (el: (HTMLElement & { _lmCloseCallback?: (why: string) => void }) | null | undefined, why?: string, dispose?: boolean) => boolean;
    /* #232 ARCH-R01: every window of the id through that route (dispose), also one a retired window's close callback
     * opened again under the id; one window per id. Returns how many were taken off */
    disposeModalOverlays?: (id: string, why?: string) => number;
    /* #266 FX-UI-21: fn runs (once per batch of changes) when an .lm-modal-overlay leaves the page or its style,
     * class or hidden changes; returns the end of the watch */
    watchOverlays?: (fn: () => void) => () => void;
    createStoreHeader?: (opts: LmShopStoreHeaderOptions) => HTMLDivElement;
    /* restore() once the soft purchase is no longer pending (or after 30 s) */
    restoreWhenPurchaseSettled?: (purchaseId: unknown, restore: () => void) => void;
    /* modal-chrome.js: Tab / Shift+Tab kept inside a modal window while it is in front; returns the release */
    trapFocus?: (box: HTMLElement, win?: HTMLElement) => () => void;
    /* #253 RC-11 / #267: one window's close key, focus and Escape (modal-chrome.js LmWindowControl) */
    windowControl?: (o: LmWindowControlOptions) => LmWindowControlApi;
    /* #266 FX-INPUT-06: one press of the "Close window" command for a mouse or gamepad button (the close route);
     * true: a window took it */
    closePress?: () => boolean;
    /* the focus back to a window's opener when it closes, while the focus is still the window's and it is in front */
    focusBack?: (root: HTMLElement | null, back: HTMLElement | null) => void;
    /* a div control the keyboard reaches and presses (role, tabindex 0, Enter / Space click; modal-chrome.js) */
    pressable?: (b: HTMLElement, role?: string) => void;
}
interface LmWindowControlOptions {
    /* the window root the stack is asked about (LMWinStack.escFor); null: not built */
    root(): HTMLElement | null;
    /* the window's own close (e: the press, or the button press of the close route) */
    close(e?: KeyboardEvent): void;
    /* the window is shown (default: its root on the page and not display:none) */
    shown?(): boolean;
    /* the Escape default only without Ctrl, Alt or Meta (#233 DLM-R04) */
    plainEsc?: boolean;
    /* Escape in a text field is the field's: it closes nothing */
    fieldsKeepEsc?: boolean;
    /* #266 FX-UI-19: only a press inside the window (the focus in it) */
    inside?: boolean;
    /* false: the window stack is not asked (the window's own rule decides); asked after the windows the stack picks */
    stack?: boolean;
    /* the window's own extra test of the press */
    accept?(e: KeyboardEvent): boolean;
    /* the press goes on to the game's keys after the close (not stopped) */
    passOn?: boolean;
    /* a modal window: the focus goes into it on open, Tab stays inside, the focus comes back on close */
    modal?: boolean;
}
interface LmWindowControlApi {
    /* the press closes this window: the close key, shown and in front (the stack takes the press) */
    isCloseKey(e: KeyboardEvent): boolean;
    /* listens for the close key for the page's life (shown() decides) */
    listen(): void;
    /* the window opened: listens; a modal one takes the focus and keeps Tab inside */
    opened(): void;
    /* the window closed: stops listening, gives Tab and the focus back */
    closed(): void;
}

/* The area's modules make their own namespace at load and take it typed as present:
 * `var LM = Object.assign(window.LM || (window.LM = {}), { shop: window.LM.shop || {} })` (LmModules
 * with LM.shop required; developers/tests/loadorder.js reads the form). A member of another module, and
 * the theme / ui / auth / utils owners (modal-chrome.js, auth.js, html-escape.js, which every loader
 * list loads before these modules: lm_extended_ui.js, skinsAndDeals.js, LMexpress.js;
 * developers/tests/loadorder.js), is checked before it is called. */

/* ---- the agar.io GameConfiguration (window.GameConfiguration, shop-config-loader.js) ----
 * Server JSON. A row field is the value itself or { _value: value } (the code reads
 * (f && f._value) || f), so a field the code reads that way is LmGcField: any, the server boundary.
 * Only the rows and fields the area reads are typed (the envelope and its sheets are unknown: LmGameConfiguration, config.d.ts). */
type LmGcField = any;
/* 'Wallet - In-App Purchases' */
interface LmGcIapRow {
    id?: LmGcField; bundleId?: LmGcField; productId?: LmGcField; price?: LmGcField; [field: string]: unknown;
}
/* 'Visual - Bundles' */
interface LmGcVisualBundleRow { bundleId?: LmGcField; description?: LmGcField; [field: string]: unknown; }
/* 'Wallet - Product Bundles' (older configs: 'Wallet - Bundle Products') */
interface LmGcBundleProductRow { id?: LmGcField; bundleId?: LmGcField; productId?: LmGcField; quantity?: LmGcField; [field: string]: unknown; }
/* 'Wallet - Offerable Bundles' */
interface LmGcOfferableBundleRow { bundleId?: LmGcField; availableFrom?: LmGcField; availableTo?: LmGcField; [field: string]: unknown; }
/* 'Shop - Skins' */
interface LmGcShopSkinRow {
    productId?: LmGcField; productIdToQuantify?: LmGcField; referenceValue?: LmGcField; skinType?: LmGcField; type?: LmGcField;
    [field: string]: unknown;
}
/* 'Wallet - Soft Purchases' (live rows: id / currencyProductId; older ones purchaseId / currencyType) */
interface LmGcSoftPurchaseRow {
    id?: LmGcField; purchaseId?: LmGcField; productId?: LmGcField; currencyAmount?: LmGcField;
    currencyProductId?: LmGcField; currencyType?: LmGcField; currency?: LmGcField; [field: string]: unknown;
}
/* the whole file: LmGameConfiguration (config.d.ts) */
/* the skin entries the shop lists and checks (gameplay / shop rows, getOwnedCustomSkinEntries) */
interface LmShopSkinEntry {
    productId?: string; image?: string; skinType?: string; gameplayId?: LmGcField; cellColor?: LmGcField;
    displayName?: LmGcField; [field: string]: unknown;
}
/* application.user.skins / legendmod.user.skins (server JSON): product id -> owned item */
interface LmOwnedSkinItem { amount?: number; productId?: string; [field: string]: unknown; }
/* window._lmOfficialPromotion: an agar.io promotion (store/promo-capture.js, the promo_badge_create
 * hook of agar-actions.js, shop-promo.js DOM scan, store/daily-deals.js); config: the offer's config
 * (agar.io JSON); source: the agar.io client daily-deals.js opened it through */
interface LmOfficialPromotion {
    offerId: unknown; config: unknown; delegate: unknown; system: unknown;
    callback: (() => void) | null; receivedAt: number; _domEl?: HTMLElement;
    source?: 'Core.ui.mainUI._badgeButton' | 'Core.services.promo';
}
/* agar.io's promo_badge_create event detail (agar-actions.js captures it into window._lmOfficialPromotion,
 * keeping callback only when it is a function) */
interface LmPromoBadgeDetail {
    offerId?: unknown; config?: unknown; delegate?: unknown; system?: unknown;
    callback?: (() => void) | null;
}
/* getDealSkinEntries (deal-skin-helpers.js): a skin of a bundle */
interface LmDealSkinEntry { productId: string; cleanProductId: string; name: string; imageUrl: string; }
/* getSkinDealPacks (skin-discovery.js): an IAP deal that holds a skin */
interface LmShopDealPack { id: LmGcField; bundleId: LmGcField; desc: string; tier: number; price: string; }
/* skin-config-resolver.js: a skin's soft purchase route */
interface LmSkinPurchaseIndex {
    shopEntriesBySkin: Record<string, LmGcShopSkinRow[]>;
    softPurchasesById: Record<string, LmGcSoftPurchaseRow>;
}
type LmSkinPurchaseType = 'UNAVAILABLE' | 'SOFT' | 'REWARD' | 'INAPP';
interface LmSkinPurchaseInfo {
    productId: string; purchasable: boolean; purchaseId: string | null; amount: number | null;
    currency: string; /* dna, coin or unknown */ type: LmSkinPurchaseType; reason: string;
    shopEntry: LmGcShopSkinRow | null; purchaseEntry: LmGcSoftPurchaseRow | null;
}
interface LmSkinPrice {
    amount: number | null; currency: string; /* dna, coin, unknown or free */ type: LmSkinPurchaseType;
    purchasable: boolean; purchaseId: string | null;
}
type LmOwnedSkinsMap = Record<string, LmOwnedSkinItem | null | undefined>;

/* ---- LM.shop ---- */
/* shop-uploader.js: the PNG8 encoder (UPNG in a worker, else on the page) */
interface LmAgarPngEncoder {
    encode(buffers: ArrayBufferLike[], width: number, height: number, colors: number): ArrayBuffer;
}
interface LmAgarWebpackRequire {
    (id: number | string): unknown;
    m: Record<string, unknown>;
}
interface LmPng8Job { resolve: (png: Uint8Array) => void; reject: (error: Error) => void; timeout: number; }
/* what the encode worker posts back for job id: the PNG8 bytes, or the error text */
interface LmPng8WorkerReply { id: number; png?: Uint8Array; error?: string; }
/* _lmPNG8Fatal: the worker cannot work here (encode on the page from now on) */
type LmPng8Error = Error & { _lmPNG8Fatal?: boolean };
interface LmSkinEncodeResult { png: Uint8Array; colors: number; detail: number; reduced: boolean; }
interface LmPng8Check { valid: boolean; error?: string; paletteEntries?: number; }
/* openOfficialAgarIAP options (shop-payment.js); riskAccepted: the user accepted the BETA payment warning */
interface LmIapOptions { riskAccepted?: boolean; description?: string; [option: string]: unknown; }
/* getOfficialAgarPaymentService (shop-payment.js): agar.io's production payment endpoint */
interface LmAgarPaymentService {
    payment_endpoint: string;
    getCurrencyCode(): string;
    buyProduct(token: string | null | undefined, productId: string | null | undefined, currencyCode: string | null | undefined): boolean;
}
/* createModal / confirmModal options (shop-modal-factory.js); the ...Html fields are HTML already */
/* catalogue provenance & accepted-load ownership (shop-config-validation.js, shop-config-loader.js) */
interface LmConfigProvenance { url: string; verified: boolean; }
interface LmConfigLoadOwner { seq: number; url: string; }
interface LmShopModalButton {
    id?: string; label?: string; style?: string; css?: string;
    /* 'close' closes; a function runs after the modal is removed */
    action?: 'close' | (() => void);
}
interface LmShopModalOpts {
    theme?: Partial<LmShopTheme>; overlayBg?: string; backdropFilter?: string; zIndex?: number | undefined;
    aria?: boolean; ariaLabelledBy?: string; borderColor?: string | null | undefined; width?: string;
    headerBg?: string | null | undefined; headerColor?: string | undefined; headerHtml?: string; bodyPadding?: string; bodyHtml?: string;
    footerButtons?: LmShopModalButton[]; footerHtml?: string; rawInnerHtml?: string;
}
interface LmShopConfirmModalOpts {
    theme?: Partial<LmShopTheme>; escapeHtml?: (s: unknown) => string; i18n?: LmShopTranslate;
    title?: string; priceLabel?: string | undefined; subtitle?: string; width?: string; zIndex?: number; headerHtml?: string;
    borderColor?: string | null; headerBg?: string | null; headerColor?: string; onConfirm?: () => void;
}
/* dealCard / dealBuyButton options (shop-deal-card.js); the ...Html fields are HTML already */
interface LmShopDealCardOpts {
    theme?: Partial<LmShopTheme>; borderColor?: string | undefined; titleColor?: string | undefined; transition?: boolean;
    iconHtml?: string; titleHtml?: string; subtitleHtml?: string; extraHtml?: string;
    priceHtml?: string; buttonHtml?: string;
}
interface LmShopDealButtonOpts { label?: string; bg?: string | undefined; color?: string | undefined; classes?: string; attrs?: string; padding?: string; }
interface LmShopButtonOpts { onDone?: () => void; selector?: string; }
interface LmLibSkinRecord { productId: string; name: string; image: string; hay: string; }
interface LmLibDealRecord {
    kind: 'iap' | 'soft';
    id: string;
    bundleId?: string;
    priceTier?: unknown;
    cost?: number;
    curKind?: string;
    desc: string;
    summary: string;
    skins: { name: string; image: string }[];
    hay: string;
}
interface LmLibVersionSummary { ver: string; deals: LmLibDealRecord[]; skins: LmLibSkinRecord[]; }
interface LmLibSearchState {
    done: number;
    total: number;
    finished: boolean;
    deals: (LmLibDealRecord & { ver: string })[];
    skins: (LmLibSkinRecord & { ver: string })[];
}
interface LmLibSearchOpts {
    skipVer?: string;
    needDeals?: boolean;
    needSkins?: boolean;
    onUpdate: (state: LmLibSearchState) => void;
}
interface LmShop {
    /* shop-i18n.js: the translate / escape owners (t, te, esc are the short names) */
    _lmsdT?: LmShopTranslate;
    _lmsdE?: LmShopTranslate;
    _lmsdEsc?: (s: unknown) => string;
    t?: LmShopTranslate;
    te?: LmShopTranslate;
    esc?: (s: unknown) => string;
    shopT?: (name: string, vars?: LmShopI18nVars) => string;
    shopTH?: (name: string, vars?: LmShopI18nVars) => string;
    span?: (key: string, vars?: LmShopI18nVars) => string;
    attr?: (attr: string, key: string) => string;
    msg?: LmShopMsg;
    lmShopMsg?: LmShopMsg;
    /* shop-theme.js */
    getShopTheme?: () => LmShopTheme;
    /* deal-utils.js */
    escHtml?: (value: unknown) => string;
    letterCount?: (string: string, letter: string, caseSensitive?: boolean) => number;
    populateLibConfig?: () => void;
    searchLibraryVersions?: (query: string, opts: LmLibSearchOpts) => () => void;
    stopLibrarySearch?: () => void;
    switchLibraryVersion?: (ver: string) => void;
    /* shop-auth-state.js: login / UID / connection checks and the upload tab's PNG */
    initShopEnvironment?: () => void;
    getProcessedSkinBuffer?: () => Uint8Array | null;
    setProcessedSkinBuffer?: (buf?: Uint8Array | null) => void;
    checkUserLoggedIn?: () => boolean;
    checkUserUID?: () => boolean;
    validateShopIntegrity?: (actionName?: string) => boolean;
    updateShopLoginState?: () => void;
    startShopLoginSync?: () => void;
    /* shop-config-validation.js: purchases only for the verified live/matched config's IAP bundles */
    _lmShopShowsLiveConfig?: () => boolean;
    _lmShopLiveConfigOk?: () => boolean;
    _lmShopConfirmSnap?: () => LmShopConfirmSnap;
    _lmIAPBundleMap?: (config: LmGameConfiguration | null | undefined) => Record<string, string> | null;
    _lmRememberLiveIAPs?: (config: LmGameConfiguration | null | undefined) => void;
    _lmPurchaseAllowedForShownConfig?: (purchaseId: string) => boolean;
    _lmTagConfigProvenance?: (config: unknown, url: string, verified?: boolean) => void;
    _lmGetConfigProvenance?: (config: unknown) => LmConfigProvenance | null;
    _lmIsConfigVerifiedForUrl?: (config: unknown, targetUrl: string) => boolean;
    _lmSetConfigLoadState?: (status: 'idle' | 'loading' | 'loaded' | 'failed', url?: string) => void;
    _lmIsConfigLoadPendingOrFailed?: () => boolean;
    _lmCanAdoptExternalGameConfig?: (config: unknown) => boolean;
    /* shop-image-loader.js: lazy skin images (img[data-src]) */
    loadSkinShopImage?: (image: HTMLImageElement | null) => void;
    observeSkinShopImages?: (grid: HTMLElement | null) => void;
    resumeSkinGridImages?: () => void;
    stopSkinGridImages?: () => void;
    /* shop-button-helpers.js */
    getSkinCardByProductId?: (productId: unknown) => Element | null;
    getSkinBuyButton?: (productId: unknown) => HTMLButtonElement | null;
    setSkinBuyButtonPending?: (productId: unknown, pending: boolean) => void;
    setDealButtonsEnabled?: (enabled: boolean, selector?: string) => void;
    /* a method (bivariant opts): the function's JSDoc types opts without undefined, see there */
    withDisabledButtons?(purchaseFn: (reenable: () => void) => void, opts?: LmShopButtonOpts): void;
    integrityOk?: (actionName: string) => boolean;
    /* shop-balance.js */
    updateDealsBalance?: () => void;
    updateUploadBalance?: () => void;
    /* shop-deal-card.js: deal card HTML */
    dealCard?: (opts: LmShopDealCardOpts) => string;
    dealIconCircle?: (emoji: string, t: Partial<LmShopTheme>, borderColor?: string, bgColor?: string) => string;
    dealBuyButton?: (opts: LmShopDealButtonOpts) => string;
    /* shop-loader.js (loaded by LMexpress.js): the menu buttons' entry */
    beforeSpecialDeals?: (tab?: string) => false | void;
    beforeLegendmodShop?: () => void;
    _getEquippedSkinState?: () => { status: 'unknown' | 'none' | 'equipped'; id: string };
    /* shop-modal-factory.js */
    createModal?: (id: string, opts: LmShopModalOpts) => HTMLDivElement;
    confirmModal?: (id: string, opts: LmShopConfirmModalOpts) => HTMLDivElement;
    /* deal-skin-helpers.js: the skins of an IAP bundle */
    getDealSkinEntries?: (bundleId: string) => LmDealSkinEntry[];
    getDealSkinImages?: (bundleId: string) => string[];
    renderDealSkinMiniIcons?: (bundleId: string, maxIcons?: number) => string;
    getDealSkinImage?: (bundleId: string) => string | null;
    /* skin-discovery.js: newest skins, a skin's IAP packs */
    _getMaxGameplayId?: (skins: LmShopSkinEntry[] | null | undefined) => number;
    markSkinsAsSeen?: (skins: LmShopSkinEntry[] | null | undefined) => void;
    getNewestSkins?: (skins: LmShopSkinEntry[], limit?: number) => LmShopSkinEntry[];
    _sdDealPriceLabel?: (tier: unknown) => string;
    getSkinDealPacks?: (productId: string) => LmShopDealPack[];
    /* shop-promo.js: agar.io's own promotions (window._lmOfficialPromotion) */
    _promoConfigHasSkin?: (config: unknown, productId: string) => boolean;
    _lmScanDomForPromos?: () => boolean;
    _lmPromoHasSkin?: (promo: LmOfficialPromotion | null | undefined, productId: string) => boolean;
    _lmStartPromoRefresh?: () => void;
    _lmStopPromoRefresh?: () => void;
    _lmCheckForOffersManual?: () => void;
    /* shop-config-loader.js: loads window.GameConfiguration, then fills the open tab */
    _fetchConfigFallback?: (callback: (owner?: LmConfigLoadOwner) => void, owner?: LmConfigLoadOwner) => void;
    LoadGameConfiguration?: () => void;
    _lmIsConfigLoadOwner?: (owner: LmConfigLoadOwner | null | undefined) => boolean;
    _lmFailConfigLoad?: (owner: LmConfigLoadOwner | null | undefined) => boolean;
    _lmInvalidateConfigLoads?: (nextUrl?: string) => void;
    /* shop-config-loader.js: the one change of the Shop's config source (#266 FX-SHOP-11) */
    setConfigSource?: (url: string) => void;
    /* shop-deals-grid.js */
    populateDealsGrid?: () => void;
    refreshDealsTab?: () => void;
    /* the deals search (#dealsSearchBar) shows the cards whose text or skin names hold the query */
    filterDealsGrid?: () => void;
    /* skin-config-resolver.js: skin rows, purchase routes and asset URLs */
    findSkinInConfig?: (productId: unknown) => LmShopSkinEntry | null;
    normalizeSkinProductId?: (productId: unknown) => string;
    normalizePurchaseLookupId?: (purchaseId: unknown) => string;
    isInvalidConfiguredPurchaseId?: (purchaseId: unknown) => boolean;
    getSkinPurchaseIndex?: () => LmSkinPurchaseIndex | null;
    getSkinPurchaseInfo?: (productId: unknown, gameplaySkin?: LmShopSkinEntry | null) => LmSkinPurchaseInfo;
    getSkinPurchaseId?: (productId: unknown) => string | null;
    getSkinPrice?: (productId: unknown) => LmSkinPrice | null;
    resolveSkinAssetUrl?: (productId: unknown, imageName: unknown) => string;
    /* skin-equip.js */
    _sdActionLabel?: (action: string | undefined) => string;
    _sdAccountReadyFor?: (label: string) => boolean;
    equipSkin?: (productId: string, imageName?: string) => void;
    unequipSkin?: () => void;
    updateEquippedSkinUI?: () => void;
    syncEquippedSkinFromServer?: () => void;
    deleteCustomSkin?: (skinId: string) => void;
    openCustomSkinUploader?: () => void;
    refreshSkinGrid?: () => void;
    /* skin-shop-core.js: grid rendering, paging controls and compatibility state accessors */
    updatePaginationUI?: () => void;
    populateSkins?: () => void;
    /* the skins and deals searches' accent and case folding */
    foldSkinName?: (s: string | null | undefined) => string;
    /* appendNextPage: add the next page, else rebuild the grid (also window.renderSkinPage) */
    renderSkinPage?: (appendNextPage?: boolean) => void;
    _skinShopFiltered?: LmShopSkinEntry[];
    _skinShopLoadedPages?: number;
    _skinShopPerPage?: number;
    _skinShopPage?: number;
    /* skin-grid-helpers.js (loadSkinShopImage, observeSkinShopImages, populateLibConfig: as shop-image-loader.js / deal-utils.js) */
    _showSkinPacksModal?: (skinName: string, productId: string) => void;
    setNewSkinPackButton?: (button: HTMLButtonElement, productId: string, displayName: string, purchaseInfo: LmSkinPurchaseInfo) => void;
    populateSDlines?: (select: HTMLSelectElement, i: number) => void;
    populateSD?: () => void;
    findSDescription?: () => void;
    _lmsdLangChanged?: () => void;
    /* shop-buy-skin.js: the soft purchase of a skin card */
    buySkin?: (productId: string | null | undefined) => boolean;
    _executeSkinPurchase?: (productId: string, purchaseInfo: LmSkinPurchaseInfo | null | undefined) => boolean;
    /* shop-modal.js: the shop modal (window.SpecialDeals) */
    _modalReady?: boolean;
    /* skinsAndDeals.js: its batch of shop modules is still loading (#253 A3-03: a second run adds no second batch) */
    _lmBatchPending?: boolean;
    closeSpecialShopModal?: () => void;
    SpecialDeals?: (defaultTab?: string) => false | void;
    bootstrap?: () => void;
    /* shop-payment.js: real-money (Xsolla) and soft purchases */
    _getTrustedXsollaPaymentUrl?: (rawUrl: unknown) => string | null;
    _showIAPBetaRiskModal?: (title: string, purchaseId: string, onAgree: () => void) => void;
    getOfficialAgarPaymentService?: () => LmAgarPaymentService;
    openOfficialAgarIAP?: (purchaseId: string | null | undefined, options?: LmIapOptions) => boolean;
    buyDealIAP?: (dealId: string, dealDesc?: string) => boolean;
    buyDealSoft?: (purchaseId: string, cost: number, currencyType?: string) => void;
    buyDealBundle?: (bundleId: string, dealDesc?: string) => boolean | void;
    activateBoost?: (productId: string) => void;
    buydeals?: () => void;
    /* deal-utils.js (also window._showDealBuyConfirmationModal): the confirm modal before a soft deal
     * buy, a bundle, a boost activation (shop-payment.js) and a custom skin delete (skin-shop-core.js);
     * onConfirm runs only after Confirm */
    _showDealBuyConfirmationModal?: (title: string, priceLabel: string | null, onConfirm: () => void, headerText?: string) => void;
    /* shop-uploader.js: the upload tab (a 512x512 PNG8 for agar.io's custom skins) */
    getOfficialAgarUPNG?: () => LmAgarPngEncoder | null;
    ensureAgarUPNG?: () => Promise<LmAgarPngEncoder>;
    validateAgarPNG8?: (pngBytes: unknown) => LmPng8Check;
    processSkinImageToModal?: (src: string) => void;
    bindShopUploaderEvents?: () => void;
    /* skin-ownership.js */
    getOwnedSkinsMap?: () => LmOwnedSkinsMap;
    isSkinOwned?: (s: LmShopSkinEntry | null | undefined, ownedSkinsObj?: LmOwnedSkinsMap | null) => boolean;
    createOwnedSkinLookup?: (ownedSkinsObj?: LmOwnedSkinsMap | null) => (s: LmShopSkinEntry | null | undefined) => boolean;
    getOwnedCustomSkinEntries?: (ownedSkinsObj: LmOwnedSkinsMap | null | undefined) => LmShopSkinEntry[];
}
/* lmShopMsg(tag, key, vars, html): "<b>Tag:</b> text"; tag: shop, upload, skin, server or error (others: shop); html: the text is HTML already */
type LmShopMsg = (tag: string, key: string, vars?: LmShopI18nVars, html?: boolean) => string;

/* ---- LM.economy, LM.leagues, LM.store ---- */
/* a potion's timing as the page keeps it (server JSON + Date) */
interface LmPotionTiming { readyAt?: unknown; secondsRemaining?: unknown; expires?: { getTime?: () => number } | null; [field: string]: unknown; }
/* window._lmActiveQuests: the running quests (expiresAt: ms) */
interface LmActiveQuest { expiresAt: number; [field: string]: unknown; }
/* window._lmDailyChallenges (Expanding Land daily challenges, server JSON) */
interface LmDailyChallenge { slot?: unknown; type?: unknown; completed?: boolean; claimed?: boolean; [field: string]: unknown; }
/* window._lmUserGifts.claimable: a gift (server JSON) */
interface LmUserGift { facebookIdFrom?: unknown; [field: string]: unknown; }
/* the lm-potion-reward event's detail.rewards (proto-economy.js, opcode 125) */
interface LmPotionReward { productId: string; amount: number; [field: string]: unknown; }
interface LmEconomy {
    /* economy-helpers.js */
    getHourlyBonusTimeLeftString?: () => string;
    getLiveTimedEventSecondsRemaining?: (eventId: string) => number | null;
    getSkipBrewTokenForSlot?: (slot: unknown, tokens?: Record<string, number> | null) => string;
    getLivePotionSecondsRemaining?: (potion: LmPotionTiming | null | undefined) => number | null;
    formatSeconds?: (seconds: number | string | null | undefined) => string;
    escape?: (value: unknown) => string;
    getCurrencyBalance?: (currencyId: unknown) => number;
    isQuestRunning?: () => boolean;
    /* potions-help.js */
    showPotionsHelpModal?: (activeTabName?: string) => void;
    /* rewards.js (window.claimAllRewardsAndGifts, _lmUpdateClaimLabel, _lmGetRewardPresentation) */
    claimAllRewardsAndGifts?: () => void;
    updateClaimLabel?: (force: boolean) => void;
    getRewardPresentation?: (productId: string) => { icon: string; label: string; color: string };
    /* challenges.js */
    showChallengesModal?: () => void;
    /* economy-panel.js */
    renderAgarEconomyPanel?: (currentLevel?: unknown) => boolean | void;
}
/* a league response (window.currentLeaguesResponse; agar.io's leagues reply, server JSON): the rows
 * of each tab (my league, country, world, friends) */
interface LmLeagueResponse {
    leagueRequestType?: unknown; league?: unknown; country?: unknown; world?: unknown; friends?: unknown;
    leagueName?: LmLeagueField; leagueEntries?: LmLeagueEntry[];
    userPosition?: unknown; userScore?: unknown; userWinnings?: unknown;
}
/* a field of a league row: server JSON the views check before they print or compare it (String() /
 * Number() at the print and compare sites) */
type LmLeagueField = unknown;
/* a row of a league table (server JSON) */
interface LmLeagueEntry {
    userId?: LmLeagueField; uid?: LmLeagueField; id?: LmLeagueField; displayName?: LmLeagueField; name?: LmLeagueField;
    level?: LmLeagueField; countryCode?: LmLeagueField; country?: LmLeagueField; avatarUrl?: LmLeagueField;
    icon?: LmLeagueField; avatar?: LmLeagueField; rank?: LmLeagueField; score?: LmLeagueField; trophies?: LmLeagueField;
    winnings?: LmLeagueField; leagueName?: LmLeagueField; isUser?: LmLeagueField; isCurrentUser?: LmLeagueField;
    [field: string]: unknown;
}
/* a prize of agar.io's getLeaguesPrizes (untyped game code) */
interface LmLeaguePrize {
    price?: LmLeagueField; currency?: LmLeagueField; place?: LmLeagueField; positionFrom?: LmLeagueField; positionTo?: LmLeagueField;
    [field: string]: unknown;
}
/* _resolveOfficialLeaguePrizeData (leagues-core.js); api / user: agar.io's API and getUserInfo() (untyped game code) */
interface LmLeaguePrizeData {
    ok: boolean; reason: string; api: LmMiniclipApi | null; user: LmAgarOfficialUser | null | undefined; userTier: string; league: string; total: number;
    /* #227 L5-05: total is the official client's 100 for an empty board, not a player count */
    totalIsEstimate: boolean;
    entries: LmLeagueEntry[]; prizes: LmLeaguePrize[]; error?: unknown;
}
/* #227 L5-02/03: a validated prize row (_normalizeLeaguePrizeSchedule): whole positive positions, a whole quantity, coin or dna */
type LmLeaguePrizeRow = { positionFrom: number; positionTo: number; price: number; currency: 'coin' | 'dna'; place: string };
interface LmLeaguePrizeSchedule { status: 'ok' | 'unavailable' | 'empty' | 'invalid' | 'unsupported'; rows: LmLeaguePrizeRow[]; }
/* #227 (Agent 4): a board row as _projectLeagueBoard reads it: the server's numbers or null (unknown), a
 * two-letter country or '', the player's own row (self) only by his account id and only once (conflict: the
 * same id came with other values) */
interface LmLeagueBoardRow {
    userId: string; name: string; rank: number | null; level: number | null; trophies: number | null;
    country: string; avatar: string; leagueName: string; self: boolean; conflict: boolean;
}
/* absent: no array; empty: []; invalid: rows that were none readable; selfIndex: -1 unless one own row;
 * partial (#227 R02): a row was skipped as unreadable or two rows of one id contradict each other */
interface LmLeagueBoard { state: 'absent' | 'empty' | 'rows' | 'invalid'; rows: LmLeagueBoardRow[]; selfIndex: number; partial: boolean; }
/* window._leagueCurrentUserIdentity (leagues-core.js _captureLeagueCurrentUserIdentity): the player's
 * own row of My League, resolved once; the row's fields as they come, the source of the match and
 * when it was taken (ms) */
interface LmLeagueIdentity {
    normalizedId: string; userId: LmLeagueField; displayName: LmLeagueField; level: LmLeagueField;
    countryCode: LmLeagueField; avatarUrl: LmLeagueField; leagueName: LmLeagueField;
    source: string; capturedAt: number;
    /* #227 L2-05: the account (_leagueAccountKey) it was taken for; another account's is dropped */
    accountKey: string;
}
interface LmLeagues {
    /* leagues-core.js; currentLeagueTab: the open tab as switchLeagueTab (leagues-modal.js) last set it
     * (also window.currentLeagueTab): 1 my league, 2 country, 3 world, 4 friends */
    currentLeagueTab?: number;
    getLeagueTierFromLevel?: (level: unknown) => unknown;
    getLeagueTierFromName?: (leagueName: unknown) => LmLeagueTierInfo | null;
    _escapeLeagueHtmlText?: (value: unknown) => string;
    _normalizeLeagueCountryCode?: (value: unknown) => string;
    _normalizeLeagueIdentityId?: (value: unknown) => string;
    _normalizeLeagueIdentityName?: (value: unknown) => string;
    _getLeagueEntryIdentityId?: (entry: LmLeagueEntry | null | undefined) => string;
    _getLeagueEntryIdentityName?: (entry: LmLeagueEntry | null | undefined) => string;
    _captureLeagueCurrentUserIdentity?: (data: LmLeagueResponse | null | undefined) => unknown;
    _isLeagueCurrentUser?: (entry: LmLeagueEntry | null | undefined, currentUserName: unknown, isOfficialEntry: unknown) => boolean;
    _normalizeLeagueAvatarUrl?: (value: unknown) => string;
    _resolveOfficialLeaguePrizeData?: (tabType: unknown, response: LmLeagueResponse | null | undefined) => LmLeaguePrizeData;
    _leagueAccountIds?: () => string[];
    _leagueAccountKey?: () => string;
    _currentLeagueIdentity?: () => LmLeagueIdentity | null;
    _projectLeagueBoard?: (rows: unknown) => LmLeagueBoard;
    _leagueRowsHtml?: (board: LmLeagueBoard) => string;
    _ensureLeagueCSS?: () => void;
    _normalizeLeaguePrizeSchedule?: (raw: unknown) => LmLeaguePrizeSchedule;
    _leaguePrizePodiumHtml?: (rows: LmLeaguePrizeRow[]) => string;
    _leagueCurrencyHtml?: (currency: string) => string;
    /* leagues-modal.js */
    renderLeaguesContent?: (tabType: number | undefined, data: LmLeagueResponse | null | undefined) => void;
    _hasRenderableCurrentLeagueRows?: (rows: ArrayLike<LmLeagueEntry | null> | null | undefined) => boolean;
    _hasUsableCurrentLeaguesCache?: () => boolean;
    _renderCurrentLeaguesRequestState?: (icon: string, message: string, withRetry?: boolean) => void;
    _leaguesNoDataMessage?: (message: string) => string;
    retryCurrentLeaguesRequest?: () => void;
    _lmSendLeaguesRequest?: (requestType: number, onSent?: (sent: boolean, sentAt: number) => void) => number;
    _hasUsableLastWeekCache?: () => boolean;
    closeLeaguesModal?: () => void;
    _openLeagueDialog?: (overlay: HTMLElement, onClose?: () => void) => (why?: string) => void;
    _startCurrentLeaguesRequest?: () => void;
    switchLeagueTab?: (tabType: unknown) => void;
    showLeaguesModal?: () => void;
    /* #259 the fifth tab (Legend, legend-legacy.js) */
    showLegendTab?: () => void;
    /* leagues-views.js */
    showMorePrizesModal?: (tabType?: unknown) => boolean;
    showLastWeekResultsModal?: (tabType?: unknown) => void;
    _renderLastWeekNoResults?: () => void;
    _renderLastWeekContent?: (data: LmLeagueResponse | null | undefined) => void;
    _renderLastWeekStatus?: (failKey?: string) => void;
    showLeaguesInfoModal?: () => void;
    _switchLeaguesInfoTab?: (tab: string) => void;
}
/* window.getAgarPremiumPotionInfo / getAgarPremiumPotionCatalog (engine/core/agar-config/config-economy.js) */
interface LmPremiumPotionInfo {
    productId: string; type: string; purchaseId: string; price: number | null; currency: string; family: string;
    orderInShop: number; visibility: string; coinText: string; skinPieces: number; minSpecialPieces: number;
    rawType: unknown; rawShop: unknown; rawPurchase: unknown; rawVisualHelp: unknown;
}
/* window.getAgarBoostCatalog (config-products.js): an XP / mass boost, a getAgarBoostInfo result (productId: its
 * 'Gameplay - Boosts' productId as a string); category*: the 'Shop - Boost Category' row (server JSON) */
interface LmBoostInfo {
    productId: string; purchaseId: string; type: string; multiplier: number; durationMins: number;
    price: number | null; currency: LmGcField; bestDeal: boolean;
    categoryTitle: LmGcField; categoryDescription: LmGcField; categoryImage: LmGcField; categoryPosition: number | null;
    [field: string]: unknown;
}
/* window.getAgarRushBoostCatalog (config-evaluators.js): a Rush boost */
interface LmRushBoostInfo {
    productId: string; purchaseId: string; price: number | null; currency: LmGcField;
    visibility?: LmGcField; addition?: LmGcField; position?: LmGcField; [field: string]: unknown;
}
/* shop-hub.js: a tile of the shop hub */
interface LmStoreCategory { id: string; name: string; gradient: string; icon: string; bgGraphic: string; action: () => void; }
interface LmStore {
    /* shop-hub.js */
    showShopModal?: () => false | void;
    onShopCategoryClick?: (catId: string) => void;
    openShop?: (cat: unknown) => false | void;
    /* potions-store.js */
    showPotionDetailModal?: (potionType: string) => boolean;
    showPremiumPotionsModal?: () => false | void;
    /* boost-store.js */
    getBoostInventory?: () => Record<string, unknown>;
    getBoostOwnedCount?: (productId: string) => number;
    getRushBoostOwnedCount?: (productId: string) => number;
    showConfiguredBoostModal?: (boostType: unknown) => boolean;
    showXPBoostModal?: () => boolean;
    showMassBoostModal?: () => boolean;
    showRushBoostModal?: () => boolean;
    refreshOpenBoostShop?: () => void;
    refreshOpenRushShop?: () => void;
    /* daily-deals.js: opens agar.io's own offer */
    openDailyDealsModal?: () => boolean;
    showDailyDealsCarouselModal?: () => boolean;
}

/* ---- LM.skins ---- */
interface LmSkins {
    /* skins/skin-utils.js: "skin_fire_dragon" -> "Fire Dragon" */
    formatName?: (productId: string) => string;
    /* skins/skin-utils.js: LM.shop.resolveSkinAssetUrl(skin.productId, skin.image); '' before the shop resolver loads */
    resolveSkinAssetUrl?: (skin: { productId: string, image?: string }) => string;
    /* skins/skin-utils.js: 0xRRGGBB or its hex string -> "rgb(r,g,b)"; '' for no value or an invalid one */
    parseCellColor?: (cellColor: number | string) => string;
    /* skins/animated-skins.js: the legacy animated skin table (also window.animatedskins) */
    animatedSkins?: Record<string, LmAnimatedSkin | null>;
    /* skins/gif-skins.js: animated skins (GIF, animated WebP, APNG) played frame by frame */
    gifSkins?: LmGifSkins;
}

/* skins/gif-skins.js: one decode (sent to its worker): the URL, the bytes loadSkin kept (null: fetched),
 * the largest frame side, the most frames kept, and whether it runs on the main thread */
interface LmGifJob { id: number; url: string; blob: Blob | null; max: number; frames: number; mainThread: boolean }
/* its result: the frames as side x side RGBA pixels cut to the skin circle, and how long each shows (ms);
 * ok false: why ('static', 'unsupported', 'large', 'HTTP n', 'worker' or the error) */
interface LmGifResult { ok: boolean; why: string; size: number; frames: ArrayBuffer[]; ms: number[] }
/* one animated skin URL: state 0 decoding, 1 ready, 2 not animated or failed (until retryAt); its frame
 * canvases and their cache / GPU keys, the end of each frame in its loop (ends, ms) and the loop (dur);
 * the frame being shown (cur, between curFrom and curTo in the loop) and the last one whose layer was up */
interface LmGifEntry {
    url: string; serial: number; state: 0 | 1 | 2; blob: Blob | null; depth: number;
    frames: LmAppSkinCanvas[]; keys: string[]; ends: number[]; dur: number; bytes: number;
    lastDraw: number; retryAt: number; shown: number; cur: number; curFrom: number; curTo: number;
}
/* the frame to draw now: its cache / GPU key and canvas */
interface LmGifPick { key: string; node: LmAppSkinCanvas | null }
interface LmGifSkins {
    frame(url: string, src: LmSkinPic | null | undefined, dr: DrawRender | null): LmGifPick | null;
    stats(): { started: number; ready: number; notAnimated: number; failed: number; freed: number;
        worker: number; mainThread: number; held: number; bytes: number; queued: number; running: number };
    decode(job: LmGifJob): Promise<LmGifResult>;
}

/* ---- page globals the area uses by bare name ---- */
/* jQuery: $ is declared in config.d.ts */
/* Core (agar.io's game object): LmAgarCore, config.d.ts */
/* i18n/i18n-bridge.js (window._lmxT): lmT for the LMexpress.js modules */
declare function _lmxT(key: string, vars?: LmShopI18nVars): string;
/* the owners' window globals (shop-i18n.js, shop-theme.js, deal-utils.js); the modules that use
 * the bare names test them with typeof first */
declare var _lmsdT: LmShopTranslate;
declare var _lmsdE: LmShopTranslate;
declare var getShopTheme: () => LmShopTheme;
declare var _sdEscHtml: (value: unknown) => string;

/* agar.io's Vue UI: the component of an element (vendor object): only the members the shop and store
 * modules read (shop-promo.js, store/daily-deals.js), each checked before it is used */
interface LmAgarVueVm {
    $children?: ArrayLike<LmAgarVueVm>;
    promoCallback?: (() => unknown) | null;
    onPromoClick?: () => unknown;
    promoId?: unknown;
    promoConfig?: unknown;
    promoDelegate?: unknown;
    promoSystem?: unknown;
}
interface Element {
    __vue__?: LmAgarVueVm;
}
/* expando properties the area sets on its own DOM elements */
interface HTMLElement {
    /* shop-modal-factory.js createModal: closes the modal */
    _lmClose?: (e?: Event) => void;
    /* shop-deals-grid.js: the delegated listeners are bound once */
    _lmDealBuyBound?: boolean; _lmDealPriceBound?: boolean; _lmOfferBundleBound?: boolean; _lmDealSearchBound?: boolean;
    /* shop-uploader.js: the drop zone listeners are bound once */
    _lmUploadDropBound?: boolean;
    /* skin-shop-core.js: the grid's scroll listener is bound once; a card image retried once */
    _lmMore?: boolean; _lmRetried?: boolean;
}
/* shop-config-loader.js (window.LoadGameConfiguration) */
declare function LoadGameConfiguration(): void;
/* window.GameConfiguration by its bare name: only skin-grid-helpers.js populateSD / populateSDlines /
 * findSDescription read it so, after the config loaded; the same type as the Window member (config.d.ts) */
declare var GameConfiguration: LmGameConfiguration | null | undefined;
/* a GameConfiguration's gameConfig (server JSON, unknown in the envelope) read through an Object() view:
 * a section name -> its rows; a missing section reads undefined (each reader keeps its own fallback).
 * Object() of an object is that object, so identity checks against gameConfig still hold */
type LmGcSections = { [section: string]: LmAgarConfigRows | undefined };
/* i18n/i18n-bridge.js (window._lmUR / _lmUE, the same functions as _lmxT / _lmxE): lmT, and lmT escaped for HTML */
declare function _lmUR(key: string, vars?: LmShopI18nVars): string;
declare function _lmUE(key: string, vars?: LmShopI18nVars): string;
/* the legacy texts of the language packs (languages/*: var Premadeletter...) the shop modal prints */
declare var Premadeletter24: string, Premadeletter25: string,
    Premadeletter92: string, Premadeletter93: string, Premadeletter114: string, Premadeletter116: string, Premadeletter117: string;

/* TYPE-W3: the window globals modules/shop, modules/store and shop/ read or write, under the file(s)
 * that write them (paths under LMexpress/; "no writer": a library or page sets it, the program only reads it) */
/* window.getAgarUnifiedSkinInfo: a skin's rows per configuration sheet and its resolved fields
 * (skin-config-resolver.js copies one) */
interface LmAgarUnifiedSkinInfo {
    gameplay?: Record<string, unknown> | null; free?: Record<string, unknown> | null;
    visual?: Record<string, unknown> | null; shop?: Record<string, unknown> | null;
    productId?: string; image?: string; cellColor?: unknown;
}
interface Window {
    /* modules/shop/deal-skin-helpers.js */
    _bundleSkinEntriesCache: Record<string, LmDealSkinEntry[]>;
    _bundleSkinEntriesCacheConfig?: unknown;
    _bundleSkinImagesCache: Record<string, string[]>;
    _lmDealSkinHelpersLoaded?: boolean;
    getDealSkinEntries: (bundleId: string) => LmDealSkinEntry[];
    getDealSkinImage: (bundleId: string) => string | null;
    getDealSkinImages: (bundleId: string) => string[];
    renderDealSkinMiniIcons: (bundleId: string, maxIcons?: number) => string;
    /* modules/shop/deal-utils.js */
    _lmDealUtilsLoaded?: boolean;
    letterCount: (string: string, letter: string, caseSensitive?: boolean) => number;
    /* modules/shop/shop-auth-state.js */
    MiniclipDestination?: string;
    _lmShopAuthStateLoaded?: boolean;
    startShopLoginSync: () => void;
    updateShopLoginState: () => void;
    validateShopIntegrity: (actionName?: string) => boolean;
    /* modules/shop/shop-balance.js */
    _lmShopBalanceLoaded?: boolean;
    updateDealsBalance: () => void;
    updateUploadBalance: () => void;
    /* modules/shop/shop-button-helpers.js */
    getSkinCardByProductId?: (productId: unknown) => Element | null;
    getSkinBuyButton?: (productId: unknown) => HTMLButtonElement | null;
    setSkinBuyButtonPending?: (productId: unknown, pending: boolean) => void;
    _lmSetDealBtns: (enabled: boolean, selector?: string) => void;
    _lmShopButtonHelpersLoaded?: boolean;
    /* modules/shop/shop-buy-skin.js */
    _executeSkinPurchase: (productId: string, purchaseInfo: LmSkinPurchaseInfo | null | undefined, confirmSnap?: {
        uid: string;
        encodedUid: string;
        authGen: number;
        connSeq: number;
        cfg: unknown;
        dest: string;
        ver: string;
    } | undefined) => boolean;
    _lmShopBuySkinLoaded?: boolean;
    buySkin: (productId: string | null | undefined) => boolean;
    /* modules/shop/shop-config-loader.js */
    _fetchConfigFallback: (callback: (owner?: LmConfigLoadOwner) => void, owner?: LmConfigLoadOwner) => void;
    _lmShopConfigLoaderLoaded?: boolean;
    /* modules/shop/shop-config-validation.js */
    _lmIAPBundleMap: (config: LmGameConfiguration | null | undefined) => Record<string, string> | null;
    _lmLiveIAPMap?: Record<string, string>;
    _lmPurchaseAllowedForShownConfig: (purchaseId: string) => boolean;
    _lmRememberLiveIAPs: (config: LmGameConfiguration | null | undefined) => void;
    _lmShopConfigValidationLoaded?: boolean;
    _lmShopShowsLiveConfig: () => boolean;
    /* modules/shop/shop-deal-card.js */
    _lmShopDealCardLoaded?: boolean;
    /* modules/shop/shop-deals-grid.js */
    _dealSoftTimeout?: ReturnType<typeof setTimeout> | null;
    _lmShopDealsGridLoaded?: boolean;
    _rewardLinkTimeout?: ReturnType<typeof setTimeout> | null;
    populateDealsGrid: () => void;
    refreshDealsTab: () => void;
    /* modules/shop/shop-i18n.js */
    _lmShopI18nLoaded?: boolean;
    /* modules/shop/shop-image-loader.js */
    _lmShopImageLoaderLoaded?: boolean;
    loadSkinShopImage: (image: HTMLImageElement | null) => void;
    observeSkinShopImages: (grid: HTMLElement | null) => void;
    resumeSkinGridImages: () => void;
    /* modules/shop/shop-loader.js */
    BeforeLegendmodShop: () => void;
    BeforeSpecialDeals: (tab?: string) => false | void;
    _lmShopLoaderLoaded?: boolean;
    _specialDealsScriptLoading?: boolean;
    /* modules/shop/shop-modal-factory.js */
    _lmShopConfirmModal: (id: string, opts: LmShopConfirmModalOpts) => HTMLDivElement;
    _lmShopCreateModal: (id: string, opts: LmShopModalOpts) => HTMLDivElement;
    _lmShopModalFactoryLoaded?: boolean;
    /* modules/shop/shop-modal.js */
    _lmShopConfigUrlChosen?: boolean;
    _lmShopModalLoaded?: boolean;
    _lmShopSubEsc?: boolean;
    /* modules/shop/shop-payment.js */
    _getTrustedXsollaPaymentUrl: (rawUrl: unknown) => string | null;
    _lmShopPaymentLoaded?: boolean;
    _showIAPBetaRiskModal: (title: string, purchaseId: string, onAgree: () => void) => void;
    activateBoost: (productId: string) => void;
    buyDealBundle: (bundleId: string, dealDesc?: string) => boolean | void;
    buyDealIAP: (dealId: string, dealDesc?: string) => boolean;
    buyDealSoft: (purchaseId: string, cost: number, currencyType?: string) => void;
    buydeals: () => void;
    getOfficialAgarPaymentService: () => LmAgarPaymentService;
    openOfficialAgarIAP: (purchaseId: string | null | undefined, options?: LmIapOptions) => boolean;
    /* modules/shop/shop-promo.js */
    _lmCheckForOffersManual: () => void;
    _lmPromoHasSkin: (promo: LmOfficialPromotion | null | undefined, productId: string) => boolean;
    _lmScanDomForPromos: () => boolean;
    _lmShopPromoLoaded?: boolean;
    _lmStartPromoRefresh: () => void;
    _lmStopPromoRefresh: () => void;
    _promoConfigHasSkin: (config: unknown, productId: string) => boolean;
    /* modules/shop/shop-theme.js */
    _lmShopThemeLoaded?: boolean;
    /* modules/shop/shop-uploader.js */
    _lmAgarUPNGLoadPromise: Promise<LmAgarPngEncoder> | null;
    _lmAgarWebpackBridgeCounter?: number;
    _lmAgarWebpackRequire: LmAgarWebpackRequire;
    /* agar.io's UPNG encoder once found (window.UPNG or its webpack module) */
    _lmOfficialAgarUPNG?: LmAgarPngEncoder | undefined;
    _lmShopUploaderLoaded?: boolean;
    require?: unknown;
    /* modules/shop/skin-config-resolver.js */
    getSkinPurchaseId: (productId: unknown) => string | null;
    _lmSkinConfigResolverLoaded?: boolean;
    _skinPurchaseIndex?: LmSkinPurchaseIndex;
    _skinPurchaseIndexConfiguration?: unknown;
    /* modules/shop/skin-discovery.js */
    _getMaxGameplayId: (skins: LmShopSkinEntry[] | null | undefined) => number;
    _lmSkinDiscoveryLoaded?: boolean;
    _sdDealPriceLabel: (tier: unknown) => string;
    _skinDealPacksCache: Record<string, LmGcIapRow[]>;
    _skinDealPacksCacheConfig?: unknown;
    _skinDealPacksVisual: Record<string, LmGcVisualBundleRow>;
    getNewestSkins: (skins: LmShopSkinEntry[], limit?: number) => LmShopSkinEntry[];
    getSkinDealPacks: (productId: string) => LmShopDealPack[];
    markSkinsAsSeen: (skins: LmShopSkinEntry[] | null | undefined) => void;
    /* modules/shop/skin-equip.js */
    _lmSkinEquipLoaded?: boolean;
    _sdAccountReadyFor: (label: string) => boolean;
    _sdActionLabel: (action: string | undefined) => string;
    deleteCustomSkin: (skinId: string) => void;
    equipSkin: (productId: string, imageName?: string) => void;
    openCustomSkinUploader: () => void;
    refreshSkinGrid: () => void;
    syncEquippedSkinFromServer: () => void;
    unequipSkin: () => void;
    updateEquippedSkinUI: () => void;
    /* modules/shop/skin-grid-helpers.js */
    _lmSkinGridHelpersLoaded?: boolean;
    _lmsdLangChanged: () => void;
    _lmsdLangHooked?: boolean;
    _showSkinPacksModal: (skinName: string, productId: string) => void;
    findSDescription: () => void;
    populateSD: () => void;
    populateSDlines: (select: HTMLSelectElement, i: number) => void;
    selectVariable: HTMLOptionsCollection;
    setNewSkinPackButton: (button: HTMLButtonElement, productId: string, displayName: string, purchaseInfo: LmSkinPurchaseInfo) => void;
    /* modules/shop/skin-ownership.js */
    _lmSkinOwnershipLoaded?: boolean;
    getOwnedCustomSkinEntries: (ownedSkinsObj: LmOwnedSkinsMap | null | undefined) => LmShopSkinEntry[];
    getOwnedSkinsMap: () => LmOwnedSkinsMap;
    isSkinOwned: (s: LmShopSkinEntry | null | undefined, ownedSkinsObj?: LmOwnedSkinsMap | null) => boolean;
    /* modules/shop/skin-shop-core.js */
    updatePaginationUI: () => void;
    _lmSkinMoreObs?: IntersectionObserver | null;
    _lmSkinMoreObsEl?: Element | null;
    _lmSkinShopCoreLoaded?: boolean;
    _lmsdFilterLabels: () => void;
    _skinPriceCache?: unknown;
    _skinShopNewMode?: boolean;
    _skinShopRefresh: () => void;
    populateSkins: () => void;
    renderSkinPage: (appendNextPage?: boolean) => void;
    /* modules/store/boost-store.js */
    _lmBoostStoreLoaded?: boolean;
    _lmGetBoostInventory: () => Record<string, unknown>;
    _lmGetBoostOwnedCount: (productId: string) => number;
    _lmGetRushBoostOwnedCount: (productId: string) => number;
    _lmRefreshOpenBoostShop: () => void;
    _lmRefreshOpenRushShop: () => void;
    showConfiguredBoostModal: (boostType: unknown) => boolean;
    showMassBoostModal: () => boolean;
    showRushBoostModal: () => boolean;
    showXPBoostModal: () => boolean;
    /* modules/store/daily-deals.js */
    _lmDailyDealOpening?: boolean;
    _lmDailyDealsLoaded?: boolean;
    openDailyDealsModal: () => boolean;
    showDailyDealsCarouselModal: () => boolean;
    /* modules/store/potions-store.js */
    _lmPotionsStoreLoaded?: boolean;
    showPotionDetailModal: (potionType: string) => boolean;
    showPremiumPotionsModal: () => false | void;
    /* modules/store/promo-capture.js */
    _lmPromoCaptureLoaded?: boolean;
    /* agar-config/agar-actions.js (the promo_badge_create capture), agar-config/agar-auth.js (cleared on an
     * account change), modules/shop/shop-promo.js, modules/store/daily-deals.js, modules/store/promo-capture.js:
     * agar.io's live promotion; undefined until the first of them runs, null: none */
    _lmOfficialPromotion?: LmOfficialPromotion | null;
    /* modules/store/shop-hub.js */
    _lmShopHubLoaded?: boolean;
    onShopCategoryClick: (catId: string) => void;
    openShop: (cat: unknown) => false | void;
    showShopModal: () => false | void;
    /* shop/shop.js */
    _lmShopOpenId?: number;
    freeSkinCelebrationDays: string;
    tempAnimatedCool: string;
    tempModeratorSkin: string;
    /* shop/shopscript.js: the window's set-up for one open (shop.js calls it once the script is
     * loaded; an older open is ignored) and its one close path */
    _lmShopInit?: (openId: number) => void;
    _lmShopClose?: () => void;
    /* modules/shop/shop-auth-state.js, modules/shop/shop-modal.js */
    _shopLoginCheckInterval?: ReturnType<typeof setInterval> | null;
    /* modules/shop/shop-deals-grid.js, modules/shop/shop-payment.js */
    _boostTimeout?: ReturnType<typeof setTimeout> | null;
    _dealBundleTimeout?: ReturnType<typeof setTimeout> | null;
    /* modules/shop/shop-i18n.js (its backward-compatible globals, by name) */
    lmShopAttr?: (attr: string, key: string) => string;
    lmShopMsg?: LmShopMsg;
    lmShopSpan?: (key: string, vars?: LmShopI18nVars) => string;
    /* modules/shop/shop-image-loader.js, modules/shop/shop-modal.js */
    _skinShopImageObserver?: IntersectionObserver | null;
    /* modules/shop/shop-modal.js, modules/shop/skin-shop-core.js */
    _skinSearchTimer?: ReturnType<typeof setTimeout> | null;
    /* modules/shop/shop-modal.js, skinsAndDeals.js */
    closeSpecialShopModal: () => void;
    /* modules/shop/skin-config-resolver.js (its backward-compatible globals, by name) */
    findSkinInConfig?: (productId: unknown) => LmShopSkinEntry | null;
    getSkinPurchaseInfo?: (productId: unknown, gameplaySkin?: LmShopSkinEntry | null) => LmSkinPurchaseInfo;
    resolveSkinAssetUrl?: (productId: unknown, imageName: unknown) => string;
    /* modules/shop/skin-equip.js (set), engine/core/world/proto-skins.js and agar-auth.js (cleared): the
     * recovery timer of each pending custom skin delete, by skin id (#146 LM-SHOP-OP-02) */
    _lmSkinDeleteTimers?: Record<string, ReturnType<typeof setTimeout>> | null;
    /* modules/shop/shop-auth-state.js, modules/shop/shop-config-loader.js, modules/shop/shop-modal.js */
    MiniclipConfigDestination?: string;
    /* modules/shop/shop-config-loader.js, modules/shop/shop-deals-grid.js, modules/shop/shop-modal.js */
    _dealsShopBuilt?: boolean;
    /* modules/shop/shop-config-loader.js, modules/shop/shop-modal.js */
    _isLoadingGameConfig?: boolean;
    /* modules/shop/shop-config-loader.js, modules/shop/shop-modal.js, modules/shop/skin-shop-core.js */
    _skinShopBuilt?: boolean;
    /* no writer in the program: agar.io's UPNG encoder script (shop-uploader.js loads and reads it) */
    UPNG?: LmAgarPngEncoder;
    /* no writer in the program: agar.io's webpack chunk loader (shop-uploader.js bridges through it) */
    webpackJsonp?: (chunkIds: unknown[], modules: Record<string, unknown>, entries: unknown[]) => unknown;
    /* no writer in the program: an optional central skin lookup (skin-config-resolver.js uses it when present) */
    getAgarUnifiedSkinInfo?: (productId: string) => LmAgarUnifiedSkinInfo | null;
    /* no writer in the program: the pako script agar.io's encoder needs (shop-uploader.js waits for it) */
    pako?: unknown;
}
