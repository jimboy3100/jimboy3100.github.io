/* Optional Sentry SDK initialization; must never block or throw during game startup. */
(function (): void {
    interface SentryRequest { url?: string }
    interface SentryEvent { request?: SentryRequest }
    interface SentryGlobal {
        getClient?: () => unknown;
        init?: (opts: Record<string, unknown>) => void;
        browserTracingIntegration?: () => unknown;
    }
    interface SentryWindow { Sentry?: SentryGlobal }
    const SENTRY_DSN = 'https://8a2fb93778b66f12e35d064e5037acc6@o4512622334509056.ingest.de.sentry.io/4512622351679568';
    function scrubSentryEvent(event: SentryEvent): SentryEvent {
        try {
            if (event && event.request && window.location) {
                const origin = window.location.origin && window.location.origin !== 'null' ? window.location.origin : '';
                event.request = { url: origin + (window.location.pathname || '') };
            }
        } catch { }
        return event;
    }
    function initSentry(): void {
        try {
            const sdk = (window as Window & SentryWindow).Sentry;
            if (!sdk || typeof sdk.init !== 'function') return;
            if (typeof sdk.getClient === 'function' && sdk.getClient()) return;
            const host = String((window.location && window.location.hostname) || '');
            const local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
            const integrations = typeof sdk.browserTracingIntegration === 'function'
                ? [sdk.browserTracingIntegration()] : [];
            sdk.init({
                dsn: SENTRY_DSN,
                environment: local ? 'development' : 'production',
                sendDefaultPii: false,
                integrations: integrations,
                tracePropagationTargets: [],
                tracesSampleRate: local ? 1 : 0.05,
                maxBreadcrumbs: 0,
                beforeSend: scrubSentryEvent
            });
        } catch { /* Optional monitoring must never disrupt game startup (LM-R01). */ }
    }
    try {
        const sdk = (window as Window & SentryWindow).Sentry;
        if (sdk && typeof sdk.init === 'function') {
            initSentry();
            return;
        }
        const el = document.getElementById('lm-sentry');
        if (el && typeof el.addEventListener === 'function') {
            el.addEventListener('load', initSentry, { once: true });
        }
    } catch { }
})();
