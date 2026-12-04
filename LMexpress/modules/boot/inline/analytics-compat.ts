/* Google Analytics (Universal Analytics) was removed: Google stopped recording UA data in 2023,
 * so it only sent requests. LMexpress.js still calls ga() from a link's onclick; keep a no-op.
 * Keep the existing no-op compatibility; never overwrite a truthy owner. */
(function (): void {
    type LegacyAnalytics = (...args: unknown[]) => unknown;
    const w = window as Window & { ga?: LegacyAnalytics };
    w.ga = w.ga || function (): void {};
})();
