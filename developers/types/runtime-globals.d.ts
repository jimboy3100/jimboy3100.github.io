/* engine/core/boot/runtime-globals.js (checked): the page helpers it defines at the top level (replay
 * recording budget, the token boxes, the Private server list, cell colours and skins of both renderers,
 * Dying Light, the fallback avatars, the skin resolver stand-in, Video) are typed by its own JSDoc;
 * the shapes they use are here. lmPhysicsRules (LmPhysicsRules), _lmDlVirus and LM_DL_VIRUS_A are
 * declared in render.d.ts, _RE_CLAN_TAG, consoleMsgLM and RecordedArenasSpecifications in app.d.ts. */

/* a recording in window.RecordedProtocol: its packets, the size cached on it (lmRecArrBytes), the
 * Replay Studio data (_lm) and the "being saved" flag; the rest is the array's (compatibility boundary
 * while the recording files are unchecked) */
interface LmRecording extends Array<ArrayBufferView | null | undefined> {
    _lmBytes?: number;
    _lmBytesN?: number;
    _lmSaving?: boolean;
    _lm?: any; /* the Replay Studio record (packet-dispatcher.js, unchecked; read by modules/replaystudio.js) */
}
/* Dying Light now (lmRecDlState): on 1, intensity, Day and night 1/0, the director's clock and ps 1
 * while it stands still */
interface LmRecDlState { on: number; i: string; cy: number; ck?: number; ps?: number; }
/* an entry of a recording's _lm.dl: ms since the recording started and the state (on 0: off only) */
interface LmRecDlEntry { t: number; on: number; i?: string; cy?: number; ck?: number; ps?: number; }

/* the server / party token boxes: typed since the last write (_lmTyped), the value written there
 * (_lmWrote) and the one kept while the player types (_lmHeld); _lmValWatch: its value setter
 * counts writes (_lmRecTokenOk) */
interface LmTokenBox extends HTMLInputElement {
    _lmTyped?: boolean;
    _lmWrote?: string;
    _lmHeld?: string | null;
    _lmValWatch?: boolean;
}
/* the value accessors of an input's prototype (Object.getOwnPropertyDescriptor(..., 'value')) */
interface LmValueAccessors { get(this: unknown): unknown; set(this: unknown, v: unknown): void; enumerable?: boolean; }

/* window.LMDyingLight while it is on (modules/dyinglight/dyinglight.js): the calls the world
 * renderers make, each checked with typeof before it is called */
interface LmDyingLightApi {
    isEnabled?: () => boolean;
    needsThreatData?: () => boolean;
    virusTexture?: () => string | null;
    getFallbackSkinKey?: (cell: LmCell) => string | null;
    getBackground?: () => LmDlBackground | null;
    particlePalette?: () => string[] | null;
}
/* its map background: url, or a picture it loaded itself, and its own alpha */
interface LmDlBackground {
    url?: string; img?: HTMLImageElement | null; alpha?: number;
    /* the day / night director's look only: the light of the hour (a colour at gradeA) and its moving
     * fog (a small texture at fogA; fogStill: not drifting) */
    grade?: string | null; gradeA?: number; fog?: HTMLCanvasElement | HTMLImageElement | null; fogA?: number; fogStill?: boolean;
}
/* a map background picture (render-2d-overlays.js drawCustomBackgrounds): _src its URL, _failed when
 * it did not load */
type LmBgPic = HTMLImageElement & { _src?: string; _failed?: boolean };

/* the skin resolver's stand-in until engine/skinresolver.js arrives (_lmSkinRes) */
interface LmSkinResolverStub extends LmSkinResolver {
    version: number;
    key(u: string): string;
    next(): string; vanilla(): string; level(): string; flag(): string; custom(): string; idUrl(): string;
    classify(): string;
}

/* new Video(src, append): the <video> the constructor returns, kept with the skin images and read
 * through the fields they share (app-skins.js loadSkin) */
interface Video extends LmSkinImage { }

/* multibox/mb-ghosts.js (not checked): a unit's cell is live and owned by a unit that still plays */
declare function _lmMbOwnLive(c: LmCell | null | undefined): boolean;
/* agar-config/agar-actions.js (not checked): drinks a random potion */
declare function autoRandomPotionDigger(): void;
/* multibox/mb-food-dedup.js (not checked): the motion-aware threat of lmDlThreatLevel (the trust of
 * the last call, the squared closest distance within a horizon, the trust of a cell's observed
 * speed and of each own piece's, slot i for own[i]) */
declare var _lmThrConf: number;
declare function lmClosestApproach(rx: number, ry: number, vx: number, vy: number, horizon: number): number;
declare function lmObsMotionConf(c: LmCell, now: number): number;
declare var lmThrOwnConf: (own: ArrayLike<LmCell | null | undefined>, now: number) => Float64Array;
