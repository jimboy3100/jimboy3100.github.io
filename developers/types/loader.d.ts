/* window._lmLoader (the "lm-loader bootstrap" block, identical in every public loader and in
 * engine/core/loader/feature-loaders.js; developers/tests/loader-contract.js keeps the copies equal).
 * load / isLoaded / retry are added once by feature-loaders.js (L.load: one load path per feature). */
type LmFeatureState = 'loading' | 'loaded' | 'failed' | 'timedout';
/* a declared member name of Window (its string and number index left out) */
type LmWindowKey = keyof { [K in keyof Window as string extends K ? never : number extends K ? never : K]: 0 };
/* a loaded flag: a declared boolean member of Window that a script sets once it ran (window._lmCore_*,
 * window._lm*Loaded, ...). The loader lists name them as [path, flag] or [flag, path] and read
 * window[flag], so a flag must be declared with the file that sets it. */
type LmLoadFlag = { [K in LmWindowKey]: Window[K] extends boolean | undefined ? K : never }[LmWindowKey];
interface LmLoader {
    /* folder and ?query of the running loader script (dflt: the URL when no script matches re) */
    self(re: RegExp, dflt: string): { dir: string; ver: string };
    /* one <script>; ordered ones (async false) run in the order they were added */
    script(src: string, ordered?: boolean, onload?: (() => void) | null, onerror?: (() => void) | null): HTMLScriptElement;
    /* ordered scripts base + path + ver; [path, flag] is skipped while window[flag] is set */
    add(base: string, list: (string | [string, LmLoadFlag?])[], ver: string): Record<string, HTMLScriptElement>;
    /* adds the script once; a second call while it loads, timed out, or after it loaded gets the same
     * promise (lmCounters duplicateLoadRequests); only a confirmed failure permits reinjection, and
     * a late load on a timed-out script transitions to loaded for future callers */
    load?(id: string, url?: string): Promise<void>;
    isLoaded?(id: string): boolean;
    /* loads a failed feature again; a timed-out feature returns its rejected promise without reinjection;
     * rejects for an id never loaded */
    retry?(id: string): Promise<void>;
    /* ordered compatibility core batch is still awaiting its script settlements */
    coreBatchPending?: boolean;
}
