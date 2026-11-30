/* The application area (engine/core/app, boot, loader, stats, rooms, ui, replay): window.application
 * as merged from its files, the cell objects of cell-model.js, and the page globals these files use
 * by their bare name (with the file that defines them). */

/* window._lmMergeDescriptors (engine/core/boot/lib-guard.js): copies the property descriptors of
 * source onto target (getters stay getters). The source's methods are typed by the target's type
 * (`this` is the target), so an object merged into window.application gets the parameter types of
 * LmApplication. NoInfer: the target alone decides T. Other areas can add their own call signatures
 * to this interface (interfaces merge). */
interface LmMergeDescriptors {
    <T extends object>(target: T, source: NoInfer<Partial<T>> & ThisType<T>): T;
}
interface Window {
    _lmMergeDescriptors: LmMergeDescriptors;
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
