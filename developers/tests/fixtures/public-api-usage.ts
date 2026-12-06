/* The usage contract of the public window API (MI-12): every name and member of
 * developers/tests/fixtures/public-api.json (not its addonGlobals, which addons make for themselves)
 * used once the way its consumers use it: an addon, plugin or user script (developers/LMEvents.md), a
 * loader or the extension (window.init), the mobile app (LMmobile/LMmobile.ts), plus the documented
 * Settings.saveThemeSettings call of gamepad.user.js. Each use is written as a window.<name> chain,
 * so developers/tests/unsafetypes.js finds it.
 *
 * Page code kept as text, as the typed contracts of #114 AA in unsafetypes.ts: unsafetypes.js compiles
 * VALID_USES as one module with developers/types/lm-globals.d.ts alone (the options of
 * tsconfig.check.json) and fails on any diagnostic; it is never run. INVALID_USES are the wrong uses:
 * unsafetypes.js compiles each on its own line and each must give exactly its own diagnostic.
 * STILL_ANY lists the names whose uses still resolve to `any` (Window's index signature):
 * unsafetypes.js fails when another one does and prints the ones typed since (take them out then, and
 * add their wrong uses). */

/* the documented uses: one module of page code (no backtick or ${ in it) */
export const VALID_USES = String.raw`declare const cell: LmCell;
declare const unit: LmMbUnit;
declare const point: { x: number; y: number };

/* ---- window.init(modVersion, loaderName): the loaders' start call (developers/loader/shared.js) ---- */
if (typeof window.init === 'function') {
    window.init('3.7091', 'LMexpress.sniff');
    window.init('3.7091');
    if (window.init._lmStub) window.init._lmStubFailed = true;
}

/* ---- LMEvents (developers/LMEvents.md) ---- */
function onDeath(e: LmEventMap['death']): void {
    const mass: number = e.mass, alive: number = e.msAlive, live: boolean = e.context === 'live';
    void mass; void alive; void live;
}
window.LMEvents.on('death', onDeath).off('death', onDeath);
window.LMEvents.once('spawn', function (e) { const t: number = e.time; void t; });
const lmApi: LmEventsApi = window.LMEvents.api;
const myMass: number = window.LMEvents.api.getMass();
const myPos: { x: number; y: number } = window.LMEvents.api.getPosition();
const playing: boolean = window.LMEvents.api.isPlaying();
const eventContext: LmEventContext = window.LMEvents.api.getContext();
const serverType: string = window.LMEvents.api.getServerType();
const chatSent: boolean = window.LMEvents.api.sendChat('hello');
window.LMEvents.api.toast('You reached ' + myMass + ' mass');
void lmApi; void myPos; void playing; void eventContext; void serverType; void chatSent;

/* ---- lmMbPlayers: the slot registry, read only ---- */
const mainPlayer: LmConnection | LmMbUnit | null = window.lmMbPlayers.get(1);
const bySource: LmMbUnit | null = window.lmMbPlayers.getBySource(12);
const openPlayers: number = window.lmMbPlayers.count();
const openUnits: readonly LmMbUnit[] = window.lmMbPlayers.ordered;
const activeSlot: PlayerSlotId = window.lmMbPlayers.activeSlot;
const registryRevision: number = window.lmMbPlayers.revision;
void mainPlayer; void bySource; void openPlayers; void openUnits; void activeSlot; void registryRevision;

/* ---- application: the multibox calls of the keys and the roster ---- */
const firstUnit: LmMbUnit | null = window.application.mbEnable();
const closedUnits: number = window.application.mbDisable();
const addedUnit: LmMbUnit | null = window.application.mbAddPlayer();
const removed: boolean = window.application.mbRemovePlayer(2);
const selected: boolean = window.application.mbSelectPlayer(1);
const moved: boolean = window.application.mbSelectAdjacent(-1);
void firstUnit; void closedUnits; void addedUnit; void removed; void selected; void moved;

/* ---- LMPlugins.ready(options) at a plugin's top level, and the User Scripts window ---- */
if (window.LMPlugins) {
    const plugin: LmPluginHandle = window.LMPlugins.ready({
        settings: [
            { key: 'greeting', type: 'text', label: 'Greeting', default: 'hi' },
            { key: 'every', type: 'number', label: 'Every (s)', default: 5, min: 1, max: 60 },
            { key: 'loud', type: 'checkbox', label: 'Loud', default: false }
        ],
        onSettingsChange: function (values) { const g: LmPluginValue = values.greeting; void g; },
        onDisable: function () { window.LMEvents.off('death', onDeath); },
        onEnable: function () { window.LMEvents.on('death', onDeath); }
    });
    const pluginId: string | null = plugin.id, greeting: LmPluginValue = plugin.get('greeting');
    void pluginId; void greeting; void plugin.values();
}

/* ---- LMLab: experiments with a switch in the User Scripts window ---- */
if (window.LMLab) {
    const added: boolean = window.LMLab.register({
        id: 'myExperiment', name: 'My experiment', description: 'What it changes',
        onEnable: function () { }, onDisable: function () { }
    });
    const nowOn: boolean = window.LMLab.set('myExperiment', true);
    const isOn: boolean = window.LMLab.isEnabled('myExperiment');
    const experiments: LmLabItem[] = window.LMLab.list();
    const wasReset: boolean = window.LMLab.reset();
    window.LMLab.open();
    void added; void nowOn; void isOn; void experiments; void wasReset;
}

/* ---- Settings: gamepad.user.js saves the theme settings it changed ---- */
if (window.Settings && typeof window.Settings.saveThemeSettings === 'function') window.Settings.saveThemeSettings();

/* ---- Dying Light (developers/LMEvents.md "Dying Light") ---- */
void window.opendyinglight(true);
void window.stopdyinglight();
if (window.LMDyingLight) {
    const dlState: string = window.LMDyingLight.state, dlGeneration: number = window.LMDyingLight.generation;
    const dlOn: boolean = window.LMDyingLight.isEnabled();
    void window.LMDyingLight.enable({ confirm: true });
    void window.LMDyingLight.disable();
    const dlSaved: boolean | 'flag' | null = window.LMDyingLight.saved();
    const dlIntensity: string = window.LMDyingLight.intensity();
    window.LMDyingLight.setIntensity('nightmare');
    const dlThreat: boolean = window.LMDyingLight.effect('threat');
    window.LMDyingLight.setEffect('particles', false);
    const dlSkin: string | null = window.LMDyingLight.getFallbackSkinKey(cell);
    const dlVariants: ReadonlyArray<{ readonly id: string; readonly key: string; readonly small: string }> = window.LMDyingLight.variants;
    const dlBackground: { url: string; img: HTMLImageElement; alpha: number } | null = window.LMDyingLight.getBackground();
    const dlVirus: string | null = window.LMDyingLight.virusTexture();
    const dlPalette: readonly string[] | null = window.LMDyingLight.particlePalette();
    const dlFx: boolean = window.LMDyingLight.hasForegroundFx(), dlThreatData: boolean = window.LMDyingLight.needsThreatData();
    window.LMDyingLight.replayLook({ i: 'immersive', cy: 1, ck: 0 });
    const dlReplay: { readonly i: string; readonly cy: number; readonly ck: number | null } | null = window.LMDyingLight.replay();
    const dlScoped: boolean = window.LMDyingLight.replayScoped();
    window.LMDyingLight.addPart({ name: 'myPart', start: function (gen: number) { void gen; }, stop: function () { } });
    void dlState; void dlGeneration; void dlOn; void dlSaved; void dlIntensity; void dlThreat; void dlSkin; void dlVariants;
    void dlBackground; void dlVirus; void dlPalette; void dlFx; void dlThreatData; void dlReplay; void dlScoped;
}
const directorInfo: { clock: number; phase: string } = window.LMDyingLightDirector.info();
const dlSwitchFlag: string | null = window.dyinglight1load;
void directorInfo; void dlSwitchFlag;

/* ---- the multibox units: window.addBox (mbEnable / mbAddPlayer use it) and the mobile app's reads ---- */
const boxUnit: LmMbUnit | null = window.addBox();
const steering: number | null = window.multiboxPlayerEnabled;
const allUnits: LmMbUnit[] = window.spects;
const activeUnit: LmActiveUnit | null = window.lmActiveUnit();
const pendingUnit: LmMbUnit | null = window.lmMbPendingUnit();
const unitValid: boolean = window.lmMbUnitValid(unit);
const canSteer: boolean = window.lmMbCanSteer(unit);
const slotColor: string = window.lmMbSlotColor(2);
const unitStatus: string = window.lmMbStatus(unit, true);
const playerPoint: { x: number; y: number } | null = window.lmPlayerPoint(false, true, point);
void boxUnit; void steering; void allUnits; void activeUnit; void pendingUnit; void unitValid; void canSteer; void slotColor; void unitStatus; void playerPoint;

/* ---- the mobile app (LMmobile/LMmobile.ts) ---- */
const mainConnection: LmConnection = window.legendmod;
const practising: boolean = !!(window.LMPractice && window.LMPractice.on);
const isMobileApp: boolean = !!window.LM_IS_MOBILE;
const replayEvents: boolean = !!window._lmEvReplayOn;
const hudScaleMax: number = window._lmHudScaleLimit();
const hudScaleNow: number = typeof window.lmHudScale === 'function' ? window.lmHudScale() : 1;
const feedHeld: boolean = window._lmMobileFeedHeld();
window._lmMobileFeedStop();
if (window._lmMobileHost) void window._lmMobileHost.controls();
window._lmPhoneVis(true);
const replayPaused: boolean = !!window._lmReplayPaused;
if (window._lmWakeLock) void window._lmWakeLock.release();
window._lm_fitHC();
const autoPlaying: boolean = !!window.autoPlay;
/* the renderer's object: LMmobile.ts asks it for resizeCanvas() (no contract of its own yet, PUB-2) */
const renderer: unknown = window.drawRender;
const emulated: boolean = window.lmIsEmulatedMouse(new MouseEvent('mousedown'));
window.lmMenuFit();
window.lmReplaySeek(120);
window.lmReplayTogglePause();
const translated: string = window.lmT('pkg.agm.respawnOff', { n: 1 });
if (window.toastr) window.toastr.info('text');
void mainConnection; void practising; void isMobileApp; void replayEvents; void hudScaleMax; void hudScaleNow; void feedHeld;
void replayPaused; void autoPlaying; void renderer; void emulated; void translated;

/* ---- the loaders and the extension ---- */
const bootStage: string | undefined = window._lmBootStatus ? window._lmBootStatus.stage : undefined;
const launchState: LmBootInitState | undefined = window.LM && window.LM.boot ? window.LM.boot.initState : undefined;
const modVersion: number = window.OgVer;
const loaderApi: LmLoader = window._lmLoader;
const extendedUiDone: boolean = !!window._lmExtendedUiInitDone, launchParams: boolean = !!window._lmLaunchParamsLoaded;
const sniff2Done: boolean = !!window._lmLegendSniff2Loaded, staticInitPending: boolean = !!window._lmStaticInitPending;
if (typeof window.showstatsphp !== 'function' && typeof window.showstatsphp2 === 'function') window.showstatsphp = window.showstatsphp2;
const replayStartParam: string | null | undefined = window.replayStart;
void bootStage; void launchState; void modVersion; void loaderApi; void extendedUiDone; void launchParams; void sniff2Done;
void staticInitPending; void replayStartParam;

/* ---- addons and the examples ---- */
const pageSocket: typeof WebSocket = window.WebSocket;
const sendOriginal: (data: string | ArrayBufferLike | Blob | ArrayBufferView) => void = window.__WS_send;
const expressVersion: string = window.isLegendExpress();
const onPhone: boolean = !!window.isMobile;
const legendModPage: boolean = window.messageone == '0' || window.messageone == '1';
/* the old ogario state object (mapSize, mapOffset ... read by addons; no contract of its own yet, PUB-2) */
const ogarioState: unknown = window.ogario;
const gameSocket: WebSocket | undefined = window.ogarioWS;
void pageSocket; void sendOriginal; void expressVersion; void onPhone; void legendModPage; void ogarioState; void gameSocket;
`;

/* the wrong uses: [source, the TS diagnostic code it must give]; each line is compiled on its own
 * line of one module, without the declarations above */
export const INVALID_USES: ReadonlyArray<readonly [string, number]> = [
    ["if (window.init) window.init(3.7091, 'LMexpress');", 2345],
    ['if (window.init) window.init();', 2554],
    ["if (window.init) window.init('3.7091', 'LMexpress', 1);", 2554],
    ["window.init('3.7091');", 2722],
    ['window.LMEvents.api.getMass(1);', 2554],
    ['{ const x: string = window.LMEvents.api.getPosition().x; }', 2322],
    ['window.LMEvents.api.isPlaying = 1;', 2322],
    ["{ const c: 'live' = window.LMEvents.api.getContext(); }", 2322],
    ['{ const t: number = window.LMEvents.api.getServerType(); }', 2322],
    ['window.LMEvents.api.sendChat(42);', 2345],
    ['window.LMEvents.api.toast();', 2554],
    ['window.LMEvents.api.nosuch();', 2339],
    ["window.LMEvents.on('nosuch', function () { });", 2345],
    ["window.LMEvents.on('death', function (e) { const s: string = e.mass; });", 2322],
    ["window.LMEvents.off('death');", 2554],
    ["window.LMEvents.once('spawn', 1);", 2345],
    ["window.lmMbPlayers.get('2');", 2345],
    ['window.lmMbPlayers.getBySource();', 2554],
    ['{ const n: string = window.lmMbPlayers.count(); }', 2322],
    ['window.lmMbPlayers.ordered = [];', 2540],
    ['window.lmMbPlayers.activeSlot = 2;', 2540],
    ["{ const r: string = window.lmMbPlayers.revision; }", 2322],
    ['window.application.mbEnable(2);', 2554],
    ['{ const n: boolean = window.application.mbDisable(); }', 2322],
    ['{ const n: number = window.application.mbAddPlayer(); }', 2322],
    ['window.application.mbRemovePlayer();', 2554],
    ['window.application.mbSelectPlayer(null);', 2345],
    ["window.application.mbSelectAdjacent('next');", 2345],
    ['if (window.LMPlugins) window.LMPlugins.ready(42);', 2559],
    ["if (window.LMPlugins) window.LMPlugins.ready({ settings: [{ key: 'x', type: 'range' }] });", 2322],
    ['if (window.LMPlugins) window.LMPlugins.ready({ onSettingsChange: 1 });', 2322],
    ['if (window.LMPlugins) { const id: string = window.LMPlugins.ready().id; }', 2322],
    ["if (window.LMPlugins) window.LMPlugins.open('catalogue');", 2345],
    ['if (window.LMPlugins) window.LMPlugins.install();', 2339],
    ["window.LMPlugins.ready({});", 18048],
    ["if (window.LMLab) window.LMLab.register({ id: 'x' });", 2345],
    ["if (window.LMLab) window.LMLab.register({ id: 'x', name: 'X', onEnable: true });", 2322],
    ["if (window.LMLab) window.LMLab.set('x');", 2554],
    ['if (window.LMLab) window.LMLab.isEnabled(1);', 2345],
    ["if (window.LMLab) window.LMLab.list('all');", 2554],
    ["if (window.LMLab) window.LMLab.reset('yes');", 2345],
    ['window.LMLab.open();', 18048],
    ['window.Settings.saveThemeSettings(true);', 2554],
    ['window.Settings.saveThemeSetting();', 2551]
];

/* public-api.json names whose uses above still resolve to `any` through Window's index signature
 * (PUB-2 types them in developers/types/public-api.d.ts) */
export const STILL_ANY: readonly string[] = [
    'LMDyingLight', 'LMDyingLightDirector', 'LMPractice', 'LM_IS_MOBILE', 'OgVer', '__WS_send', '_lmBootStatus', '_lmEvReplayOn',
    '_lmExtendedUiInitDone', '_lmLaunchParamsLoaded', '_lmLegendSniff2Loaded', '_lmMobileFeedHeld', '_lmMobileFeedStop',
    '_lmMobileHost', '_lmPhoneVis', '_lmReplayPaused', '_lmStaticInitPending', '_lmWakeLock', '_lm_fitHC', 'addBox', 'drawRender',
    'dyinglight1load', 'isMobile', 'lmActiveUnit', 'lmHudScale', 'lmIsEmulatedMouse', 'lmMbCanSteer', 'lmMbPendingUnit',
    'lmMbSlotColor', 'lmMbStatus', 'lmMbUnitValid', 'lmMenuFit', 'lmPlayerPoint', 'lmReplaySeek', 'lmReplayTogglePause',
    'messageone', 'ogario', 'ogarioWS', 'opendyinglight', 'showstatsphp', 'showstatsphp2', 'stopdyinglight', 'toastr',
    /* the type is LmDyingLight (dyinglight.d.ts); window.LMDyingLight does not have it yet */
    'LMDyingLight.state', 'LMDyingLight.generation', 'LMDyingLight.isEnabled', 'LMDyingLight.enable', 'LMDyingLight.disable',
    'LMDyingLight.saved', 'LMDyingLight.intensity', 'LMDyingLight.setIntensity', 'LMDyingLight.effect', 'LMDyingLight.setEffect',
    'LMDyingLight.getFallbackSkinKey', 'LMDyingLight.variants', 'LMDyingLight.getBackground', 'LMDyingLight.virusTexture',
    'LMDyingLight.particlePalette', 'LMDyingLight.hasForegroundFx', 'LMDyingLight.needsThreatData', 'LMDyingLight.replayLook',
    'LMDyingLight.replay', 'LMDyingLight.replayScoped', 'LMDyingLight.addPart'
];
