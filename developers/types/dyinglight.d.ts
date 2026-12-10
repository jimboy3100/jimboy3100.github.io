/* The Dying Light mode: LMexpress/utils/dyinglight.js (checked), window.LMDyingLight and its
 * director part. The renderers' view of window.LMDyingLight (LmDyingLightApi, LmDlBackground) is in
 * runtime-globals.d.ts; this is the whole object as that file makes it. */

/* the intensities (the setting dyingLightIntensity) and the switch's states */
type LmDlIntensity = LmSettingsValues['dyingLightIntensity'];
type LmDlState = 'off' | 'loading' | 'on' | 'disabling';
/* enable(opts) / own(opts): confirm asks the player first */
interface LmDlEnableOpts { confirm?: boolean }
/* one of the six zombie designs: its skin key (512 px) and the small one (256 px) */
interface LmDlVariant { readonly id: string; readonly key: string; readonly small: string }
/* a picture preload() waits for: _lmWait the one wait every enable shares, _lmEnd settles it,
 * _lmOk it loaded */
type LmDlAsset = HTMLImageElement & {
    _lmWait?: Promise<HTMLImageElement | null> | null;
    _lmEnd?: ((ok: boolean) => void) | null;
    _lmOk?: boolean;
};
/* replayLook(o): what Replay Studio gives (i: the intensity, cy: the Day and night setting, 0 or
 * false off, ck: the director's clock, ms); kept frozen as LmDlReplayLook */
interface LmDlReplayLookIn { i?: string | undefined; cy?: number | boolean | undefined; ck?: number | null | undefined }
interface LmDlReplayLook { readonly i: string; readonly cy: number; readonly ck: number | null }
/* a part (addPart): started with each activation (g: its generation), stopped by the turn-off.
 * fx / threat: it draws over the game / needs the threat level (a flag or asked each time);
 * background: its scene, asked every frame; essential: one that cannot start undoes the activation */
interface LmDlPart {
    name?: string;
    start?: (g: number, api: LmDyingLight) => void;
    stop?: () => void;
    changed?: () => void;
    replay?: () => void;
    background?: () => LmDlBackground | null;
    fx?: boolean | (() => boolean);
    threat?: boolean | (() => boolean);
    essential?: boolean;
}
/* window.LMDyingLight (state and generation are getters) */
interface LmDyingLight {
    readonly _lm: 1;
    readonly state: string;
    readonly generation: number;
    isEnabled(): boolean;
    /* true kept, 'flag' a turn-off kept in the old flag, false not kept, null before the first save */
    saved(): boolean | 'flag' | null;
    enable(opts?: LmDlEnableOpts | null): Promise<boolean>;
    disable(): Promise<boolean>;
    intensity(): string;
    setIntensity(name: string): boolean;
    getFallbackSkinKey(cell: LmCell | null | undefined): string | null;
    replayLook(o: LmDlReplayLookIn | null, off?: boolean): boolean;
    replay(): LmDlReplayLook | null;
    replayScoped(): boolean;
    getBackground(): LmDlBackground | null;
    readonly variants: ReadonlyArray<LmDlVariant>;
    virusTexture(): string | null;
    /* a frozen list */
    particlePalette(): readonly string[] | null;
    spawnStyle?(): { numRays?: number; glow?: boolean } | null;
    effect(name: string): boolean;
    setEffect(name: string, on: boolean): boolean;
    hasForegroundFx(): boolean;
    needsThreatData(): boolean;
    lite(): boolean;
    addPart(p: LmDlPart): boolean;
}

/* ---- the director ---- */
/* a phase of the 10 minute cycle: from `at` ms, its scenes (one per cycle in turn) */
interface LmDlPhase { id: string; at: number; scenes: string[] }
/* the intensities' profiles: rollMs / chance / gapMs (the rare events' roll) only with events */
interface LmDlProfileBase { cycle: boolean; toasts: boolean; threat: boolean; amb: boolean; hb: boolean; rich?: boolean }
interface LmDlCalmProfile extends LmDlProfileBase { events: false }
interface LmDlEventProfile extends LmDlProfileBase { events: true; rollMs: number; chance: number; gapMs: number }
type LmDlProfile = LmDlCalmProfile | LmDlEventProfile;
/* a rare event: its cooldown, its weight in each phase (nw: Nightmare's), visual a figure (sudden:
 * not with Reduced motion), made a synthesized sound (jolt: off with the Scares switch) */
interface LmDlEvent {
    cooldownMs: number; w: Record<string, number>; nw?: Record<string, number>;
    visual?: boolean; sudden?: boolean; made?: boolean; jolt?: boolean;
}
/* the scene shown and the picture waited for */
interface LmDlScene { readonly url: string; readonly img: HTMLImageElement; readonly alpha: number }
interface LmDlPending { url: string; img: HTMLImageElement; ok: boolean; at: number }
/* the look handed to the renderer (an LmDlBackground with every field set) */
interface LmDlLook extends LmDlScene {
    readonly grade: string | null; readonly gradeA: number;
    readonly fog: HTMLCanvasElement | null; readonly fogA: number; readonly fogStill: boolean;
}
/* a figure's place: its side and top (null: the class's own) */
interface LmDlPlace { side: string; top: number | null }
/* a sound element: the file it holds and its level inside the Dying Light sound level */
type LmDlAudio = HTMLAudioElement & { _lmUrl?: string | null; _lmGain?: number | null };
/* an LMEvents subscription kept for the turn-off (the listener added under that name) */
type LmDlSub = [LmEventName, (data: LmEventMap[LmEventName]) => void];
/* what the life listeners read: playerDied / playerSpawned, or death / spawn of an older core */
type LmDlLifeEvent = LmEventBase & {
    readonly role?: 'main' | 'unit'; readonly living?: number; readonly active?: boolean; readonly scope?: string;
};
/* a phase's ambience: wind [band Hz, Q, level, gusts Hz], a low drone [Hz, level] or none, high air */
interface LmDlBedSpec { wind: number[]; drone: number[] | null; air: number }
/* a bed playing or fading (id / rich: the current one), or the event bus going (parts) */
interface LmDlBed {
    id?: string; rich?: boolean; g: GainNode; srcs: AudioScheduledSourceNode[]; parts?: AudioNode[]; end: number;
}
/* the event sounds' bus: out, [dry, wet, delay, feedback, lowpass], busy until end */
interface LmDlFxBus { out: GainNode; parts: AudioNode[]; end: number }
/* the heartbeat */
interface LmDlHeart { lvl: number; bpm: number; vol: number; next: number; offAt: number; beats: number; g: GainNode | null }
/* a made sound: plays from t, gives how long the bus stays busy (s) */
type LmDlSynth = (t: number, rich: boolean, len?: number) => number;
/* window.lmDlThreat() (compareCells): the threat level of a frame for the player you control */
interface LmDlThreatSnapshot { valid: boolean; t: number; unit: number; level: number }

/* ---- LM.dl: the Tools-tab switch (modules/dyinglight/dyinglight.js) ---- */
/* window.LMDyingLight as the switch uses it (the parts it calls of LmDyingLight) */
interface LmDlSwitchApi {
    _lm: 1; state: string; enable(o: { confirm: boolean }): Promise<boolean>; disable(): Promise<boolean>;
    replayScoped?: () => boolean; setIntensity(name: unknown): boolean;
}
/* the settings the switch's controls write (data-lm-dl-opt) */
type LmDlOptKey = 'dyingLightIntensity' | 'dyingLightVolume' | 'dyingLightCycle' | 'dyingLightScares';
interface LmDl {
    /* loads LMexpress/utils/dyinglight.js once (the feature loader) */
    loadScript?: () => Promise<LmDlSwitchApi>;
    /* keeps the setting dyingLight; false: not kept (settings being reloaded or not writable) */
    save?: (on: boolean) => boolean;
    /* startup: the saved setting turns it on (no confirmation) */
    open?: (startup?: boolean) => Promise<boolean>;
    stop?: () => Promise<boolean>;
    ownState?: (api: LmDlSwitchApi | undefined) => string;
    toggle?: () => Promise<boolean>;
    /* draws the banner (#LEGENDAds2) and, when on, its controls */
    banner?: () => void;
    /* the controls' HTML */
    opts?: () => string;
    /* a control changed: writes its setting; false: not one of OPT_KEYS or settings not writable */
    opt?: (el: HTMLInputElement) => boolean;
    startup?: () => void;
    OPT_KEYS?: LmDlOptKey[];
}

/* the page globals utils/dyinglight.js reads that no other area writes */
interface Window {
    /* old Safari's AudioContext (acMake falls back to it) */
    webkitAudioContext?: typeof AudioContext;
}
