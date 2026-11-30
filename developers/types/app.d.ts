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
