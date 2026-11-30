/* The application area (engine/core/app, boot, loader, stats, rooms, ui, replay): window.application
 * as merged from its files, the cell objects of cell-model.js, and the page globals these files use
 * by their bare name (with the file that defines them). */

/* window._lmMergeDescriptors (engine/core/boot/lib-guard.js): copies the property descriptors of
 * source onto target (getters stay getters). The source's methods are typed by the target's type
 * (`this` is the target), so an object merged into window.application (cast to LmApplication) gets
 * the parameter types of LmApplication; an `any` target keeps the old untyped call. NoInfer: the
 * target alone decides T. Same form as render.d.ts's in u-jsd-render (its LmMergeSource does this
 * for DrawRender only): at the merge one generic declaration is enough. */
type LmAppMergeSource<T> = 0 extends (1 & T) ? any : Partial<T> & ThisType<T>;
interface Window {
    _lmMergeDescriptors<T>(target: T, source: NoInfer<LmAppMergeSource<T>>): T;
}

/* vendor jQuery: untyped library (compatibility boundary) */
declare var $: any;

/* window.LMEvents (lib-guard.js): what an event carries (frozen before the listeners get it; an
 * object gets .context) and a listener (_lmOrig: the listener a once() wrapper calls) */
type LmEventData = { [key: string]: unknown } | string | number | boolean | null | undefined;
type LmEventListener = ((data: LmEventData) => unknown) & { _lmOrig?: LmEventListener };

/* globals of other areas' files these files call by their bare name */
declare function lmMyPosition(): { x: number; y: number; mass: number } | null; /* engine/core/multibox/mb-camera-hud.js */
declare function _lmElTeamChat(client: unknown): boolean;                       /* engine/core/settings/theme-presets.js */
declare function lmObsResetAll(): void;                                         /* engine/core/multibox/mb-food-dedup.js */

/* app-helpers.js: skin layers, skin jobs, the WebGL text atlas */
/* the layers of the WebGL skin texture array: used[layer] = frame it was last drawn (-1: free),
 * owner[layer] = what uploaded it (the renderer's keys; null: nobody) */
interface LmSkinLayers { max: number; next: number; used: number[]; owner: unknown[] }
/* a skin job (cacheSkin canvases, GPU uploads): seen = Date.now() a draw last asked for it (0: never),
 * own: asked for by an own or multibox unit cell */
interface LmSkinJob { seen: number; own?: boolean }
/* the per-frame budget both skin queues share (lmSkinSlack) and a queue's lane (lmSkinJobsRun) */
interface LmSkinSlack { stamp: number | null; used: number }
interface LmSkinLane { starved?: boolean }
interface LmSkinSlackFn { (): LmSkinSlack; s?: LmSkinSlack }
interface LmTextShelf { y: number; h: number; used: number; free: number[] }
interface LmTextPage { top: number; shelves: LmTextShelf[] }
interface LmTextAtlas { w: number; h: number; maxPages: number; pages: LmTextPage[]; freed: number }
interface LmTextSlot { page: number; x: number; y: number; cw: number; h: number; shelf: LmTextShelf; freed?: boolean }

/* stats/history-badges.js */
/* lmHudBg: one box image being loaded (n: failed fetches so far, timer: the retry) */
interface LmHudBgState { url: string; css: string; n: number; timer: number; busy: boolean; failed: boolean }
/* an Expanding Land scheduled event (type 196, server JSON; start / end in server seconds) */
/* (server JSON: a missing start or end reads as 0 through +x || 0) */
interface LmElEvent { start: number | string; end: number | string; name?: string }
/* a match history record of this browser (localStorage lmMatchHistory) */
interface LmMatchRecord {
    t: number; mass: number; ms: number; server: string; mode: string;
    /* the multibox slot (older records have none: +undefined is NaN, no slot shown) */
    slot: number;
    killer: { nick: string; mass: number; virus: boolean } | null;
}
/* a game of the server match history (type 1081 reply, as _lmMatchHistoryServerReply keeps it) */
interface LmServerGame {
    time: number; aliveSecs: number; finalMass: number; highestMass: number; topPosition: number;
    playersEaten: number; virusesEaten: number; killerNick: string; killerMass: number;
    killerVirus: boolean; killerBot: boolean; killerKnown: boolean;
}
/* the Replays window's match history list (#lm-mh-view) */
interface LmMhView extends HTMLElement { _lmRepaint(): void; _lmServerRefresh(): void }
/* a badge (m: the metric it needs, n: how much) and the numbers they are checked against (null: unknown) */
interface LmBadgeDef { id: string; m: string; nameKey: string; name: string; reqKey: string; req: string; icon: string; n: number; tier: string; col: string }
type LmBadgeMetrics = Record<string, number | null>;
/* localStorage lmBadges per account: earned ids, metrics seen, last update */
interface LmBadgeRec { e: string[]; f: string[]; t?: number }
declare function _lmRoomButton(): void;                                         /* engine/core/rooms/private-rooms.js */

/* ui/team-panels.js: teammates' skins by nick (lmTeamSkinMap; loose: nick without spaces and symbols) */
interface LmTeamSkins { exact: Map<string, string>; loose: Map<string, string> }
/* the browsers' prefixed fullscreen API (older Safari, Firefox, IE) */
interface Document {
    webkitFullscreenElement?: Element | null; mozFullScreenElement?: Element | null; msFullscreenElement?: Element | null;
    mozCancelFullScreen?(): void; webkitExitFullscreen?(): void;
}
interface LmFullscreenElement extends HTMLElement {
    mozRequestFullScreen?(): void; webkitRequestFullscreen?(): void; msRequestFullscreen?(): void;
}

/* Legacy page globals: assigned without a declaration (or only as window.X) by several old files,
 * or set by the language packs; strings / objects of no contract (the page's compatibility boundary) */
declare var temp: any;                    /* repeatSendingSpecialSkins, many old handlers */
declare var Socket3: any;                 /* engine/core/agar-config/agar-actions.js: the team relay socket */
declare var customLMID: number;           /* engine/core/agar-config/agar-actions.js */
declare var SpecialEffectPlayers: Record<string, string>; /* engine/core/agar-config/agar-actions.js: nick -> effect */
declare var clanpass: string | null;      /* modules/boot/boot-state.js (?pass=) */
declare var MSGCOMMANDS: string;          /* modules/boot/boot-state.js, modules/chat/chat-embeds.js */
declare var MSGCOMMANDS2: string;         /* modules/chat/chat-embeds.js */
declare var MSGNICK: string;              /* modules/chat/chat-embeds.js */
declare var Premadeletter0: string;       /* the language packs */
declare var consoleMsgLM: string;         /* engine/core/boot/runtime-globals.js */
/* defined by engine/core/settings/map-settings.js, which u-jsd-cfg checks (its types win there):
 * declared here only until that file is checked on this branch too; drop at merge */
declare var ogarcopythelb: any;

/* ui/gui-context-chat.js */
/* the constructor keeps one measuring context (minimapCell._measureCtx) */
interface LmMinimapCellCtor { _measureCtx?: CanvasRenderingContext2D }
/* an animated skin of modules/skins/animated-skins.js (nick -> skin; frames: imgur ids, delay in s) */
interface LmAnimatedSkin { id?: string; color: string; frames: { id: string; delay: number }[] }
interface LmAnimSkinJob { nick: string; skin: LmAnimatedSkin; at: number[]; shown: number }
interface LmAnimSkinsState { gen: number; timer: number | null; t0: number; period: number; jobs: LmAnimSkinJob[] }
/* animateCustomSkin keeps its by-id index on itself */
interface LmAnimateCustomSkinFn { _idx?: Record<string, LmAnimatedSkin>; _src?: Record<string, LmAnimatedSkin> }
/* Date.prototype.yyyymmdd, added by PreLcCelebration */
interface LmDateMmDd extends Date { yyyymmdd(): string }
declare var animatedskins: Record<string, LmAnimatedSkin>; /* modules/skins/animated-skins.js (window.animatedskins) */
declare var Premadeletter123: string;     /* the language packs */
/* vendor/context-menu.min.js */
declare class ContextMenu {
    constructor(opts: { theme: string; items: { icon: string; readonly name: string; action: () => void }[] });
    isOpen(): boolean;
    show(x: number, y: number): void;
    hide(): void;
}
/* the Bots panel (ui/gui-context-chat.js setGUIEvents): its HTML is built before setGUIEvents runs
 * and never removed, so these ids are always found */
type LmBotsPanelInputId = 'botsAmount' | 'botsNameLM';
type LmBotsPanelId = 'startBots' | 'stopBots' | 'aiTextBots' | 'brFillLobby' | 'brStopFill';
interface Document {
    getElementById(elementId: LmBotsPanelInputId): HTMLInputElement;
    getElementById(elementId: LmBotsPanelId): HTMLElement;
}
