/* The public window API that addons, plugins, user scripts and the loaders call, as developers/LMEvents.md
 * and the loaders document it, where no other declaration types it: window.init (the loaders' start
 * call), window.LMPlugins (modules/plugins.js) and window.LMLab (modules/lab.js). LMEvents
 * (modules.d.ts), lmMbPlayers (multibox.d.ts), application (app.d.ts) and Settings (settings.d.ts)
 * have their own. The usage contract of all of them (each documented use compiles, each wrong one
 * gives its own diagnostic) is developers/tests/fixtures/public-api-usage.ts, compiled by
 * developers/tests/unsafetypes.js. */

/* window.init(modVersion, loaderName): modules/boot/init.js, and LMexpress.js's stand-in before it
 * (developers/loader/shared.js lmxAddInitCall calls it) */
interface LmInit {
    (modVersion: string, loaderName?: string): void;
    /* LMexpress.js's stand-in: it keeps the arguments until boot/init.js replaces it */
    _lmStub?: boolean;
    /* a required file of the stand-in failed: the loaders report the mod missing */
    _lmStubFailed?: boolean;
}

/* ---- LMPlugins (modules/plugins.js): a plugin's side and the User Scripts window ---- */
type LmPluginValue = boolean | number | string | undefined;
/* a setting the panel shows (plugins.js validateSchema keeps the valid ones, at most 20) */
interface LmPluginSetting {
    key: string;
    type?: 'text' | 'number' | 'checkbox';
    label?: string;
    default?: boolean | number | string;
    min?: number;
    max?: number;
    maxLength?: number;
}
/* LMPlugins.ready(options) */
interface LmPluginReadyOptions {
    settings?: LmPluginSetting[];
    /* after the player saved them */
    onSettingsChange?: (values: Record<string, LmPluginValue>) => void;
    /* the player turned it off / on again without a reload */
    onDisable?: () => void;
    onEnable?: () => void;
}
/* what ready() returns: the saved settings (the defaults outside a slot, id null then) */
interface LmPluginHandle {
    readonly id: string | null;
    get(key: string): LmPluginValue;
    values(): Record<string, LmPluginValue>;
}
/* LMPlugins.list(): one of the 5 slots */
interface LmPluginSlotInfo {
    slot: number;
    id: string;
    name: string;
    version: string;
    empty: boolean;
    enabled: boolean;
    status: string;
    registered: boolean;
    compatible: boolean;
}
interface LmPlugins {
    ready(options?: LmPluginReadyOptions): LmPluginHandle;
    /* the User Scripts window at a view (the list of slots without one) */
    open(view?: 'plugins' | 'editor' | 'experiments'): void;
    close(): void;
    isOpen(): boolean;
    list(): LmPluginSlotInfo[];
    /* a slot's "Runs at start" switch; skipConfirm: no question before it runs */
    setEnabled(slot: number, on: unknown, skipConfirm?: unknown): boolean;
    /* redraws the window (lab.js after an experiment was added or switched) */
    _refresh(): void;
    /* the address check userscripts.js shares */
    readonly _pure: { safeUrl(url: string | null | undefined): string };
}

/* ---- LMLab (modules/lab.js): the experiments shown in the User Scripts window ---- */
/* LMLab.register(experiment): id is a letter then letters, digits, _ . - (40 at most) */
interface LmLabExperiment {
    id: string;
    name: string;
    description?: string;
    onEnable?: () => void;
    onDisable?: () => void;
}
/* LMLab.list(): slot is the User Scripts slot of the plugin that registered it (0: none) */
interface LmLabItem {
    id: string;
    name: string;
    description: string;
    enabled: boolean;
    slot: number;
    builtIn: boolean;
}
interface LmLab {
    /* false: an invalid one, or the id is taken */
    register(experiment: LmLabExperiment): boolean;
    /* whether it is on now (false for an unknown id) */
    set(id: string, on: boolean): boolean;
    isEnabled(id: string): boolean;
    list(): LmLabItem[];
    /* every experiment off; skipConfirm: no question first. false when the player said no */
    reset(skipConfirm?: boolean): boolean;
    /* the User Scripts window at the experiments */
    open(): void;
    /* kept for scripts that called it: the switches are redrawn in the User Scripts window */
    _mount(): boolean;
    /* the pure helpers (developers/tests/plugins.js) */
    readonly _pure: object;
}

interface Window {
    /* set by LMexpress.js (its stand-in) or modules/boot/init.js; absent before either loads */
    init?: LmInit;
    /* modules/plugins.js and modules/lab.js, once loaded */
    LMPlugins?: LmPlugins;
    LMLab?: LmLab;
}
