/* Google Analytics (Universal Analytics) was removed: Google stopped recording UA data in 2023,
 * so it only sent requests. No first-party page or script calls ga() any more (#216 search); keep the
 * no-op for an old page, link or script that still might.
 * Keep the existing no-op compatibility; never overwrite a truthy owner. */
(function (): void {
    type LegacyAnalytics = (...args: unknown[]) => unknown;
    const w = window as Window & { ga?: LegacyAnalytics };
    w.ga = w.ga || function (): void {};
})();
