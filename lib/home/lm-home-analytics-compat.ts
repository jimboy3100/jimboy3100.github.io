/* Native source of index.html inline region: analytics-compat. */
(function (): void {
    type LegacyAnalytics = (...args: unknown[]) => unknown;
    const runtime = window as Window & {ga?: LegacyAnalytics; gtag?: LegacyAnalytics};
    runtime.ga = runtime.ga || function (): void { };
    runtime.gtag = runtime.gtag || function (): void { };
})();
