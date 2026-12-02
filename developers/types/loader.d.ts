/* window._lmLoader (the "lm-loader bootstrap" block, identical in every public loader and in
 * engine/core/loader/feature-loaders.js; developers/tests/loader-contract.js keeps the copies equal).
 * load / isLoaded / retry are added once by feature-loaders.js (L.load: one load path per feature). */
type LmFeatureState = 'loading' | 'loaded' | 'failed';
interface LmLoader {
    /* folder and ?query of the running loader script (dflt: the URL when no script matches re) */
    self(re: RegExp, dflt: string): { dir: string; ver: string };
    /* one <script>; ordered ones (async false) run in the order they were added */
    script(src: string, ordered?: boolean, onload?: (() => void) | null, onerror?: (() => void) | null): HTMLScriptElement;
    /* ordered scripts base + path + ver; [path, flag] is skipped while window[flag] is set */
    add(base: string, list: (string | [string, string?])[], ver: string): Record<string, HTMLScriptElement>;
    /* adds the script once; a second call while it loads or after it loaded gets the same promise
     * (lmCounters duplicateLoadRequests), a failed one loads again */
    load?(id: string, url?: string): Promise<void>;
    isLoaded?(id: string): boolean;
    /* loads a failed feature again; rejects for an id never loaded */
    retry?(id: string): Promise<void>;
    /* ordered compatibility core batch is still awaiting its script settlements */
    coreBatchPending?: boolean;
}
