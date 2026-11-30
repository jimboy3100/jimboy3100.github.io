/* The page globals the modules in src/ read or write: the compatibility boundary between a typed
 * module and the classic scripts of the page. Declare here only what a migrated module uses, with
 * the file that owns it; everything else on window stays unknown to the strict check. */
import type { MergeCellData, MergeTimerApi, OwnCell } from '../engine/mergetimer/types';

/* window.LMEvents (engine/core/boot/lib-guard.js): on(name, fn) adds a listener. */
export interface LMEventsApi {
    on(name: string, fn: (data?: { key?: string } | null) => void): unknown;
}

declare global {
    interface Window {
        ExternalScripts?: boolean;                               /* set by every external script */
        legendmod?: {                                            /* LM (engine/core) */
            playerCells?: OwnCell[];
            indexedCells?: Record<string, OwnCell | undefined>;
        };
        legendmod5?: { mergeTimer?: boolean };                   /* defaultmapsettings (core/settings/map-settings.js) */
        playerCellsId?: Record<string, MergeCellData>;           /* own cells' merge state (engine/mergetimer.js) */
        LMEvents?: LMEventsApi;                                  /* engine/core/boot/lib-guard.js */
        MergeTimerController?: MergeTimerApi;                    /* engine/mergetimer.js */
    }
}
