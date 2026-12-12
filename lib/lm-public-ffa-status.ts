/* Expanding Land public status badge. Polling, normalization and lifecycle remain in LMServerStatus. */
(function (): void {
    const site = window as Window & {
        LMServerStatus?: LmServerStatusApi;
        LMi18n?: LmI18nApi;
        lmT?: (key: string, vars?: Record<string, number | null>) => string;
    };
    const badge = document.getElementById('hs-status');
    const txt = document.getElementById('hs-text');
    const info = document.getElementById('hs-info');
    if (!badge || !txt || !info) return;
    const labels: Record<LmServerStatusKind, readonly [string, string]> = {
        checking: ['site.help.checking', 'Checking'],
        online: ['site.help.live', 'LIVE'],
        offline: ['site.help.offline', 'OFFLINE'],
        unavailable: ['site.help.unavailable', 'Status unavailable']
    };
    function t(key: string, fallback: string, vars?: Record<string, number | null>): string {
        const value = site.lmT?.(key, vars);
        return value && value !== key ? value : fallback.replace(/\{(\w+)\}/g, (_, k: string) => String(vars?.[k] ?? ''));
    }
    const render = (s: LmServerStatusState): void => {
        badge.dataset['state'] = s.state;
        const [key, fallback] = labels[s.state];
        const text = t(key, fallback);
        if (txt.textContent !== text) txt.textContent = text;
        const description = s.state === 'online'
            ? t('site.help.playersSpectators', '· {0} playing, {1} spectating', { 0: s.alive, 1: s.spectators }) : '';
        if (info.textContent !== description) info.textContent = description;
    };
    if (!site.LMServerStatus) {
        const unavailableState: LmServerStatusState = { state: 'unavailable', alive: null, connected: null, spectators: null, uptime: null, mapScale: null };
        const paintUnavailable = (): void => render(unavailableState);
        paintUnavailable();
        site.LMi18n?.ready(paintUnavailable);
        site.LMi18n?.onChange(paintUnavailable);
        return;
    }
    const poller = site.LMServerStatus.createPoller({ render });
    site.LMi18n?.ready(poller.repaint);
    site.LMi18n?.onChange(poller.repaint);
    poller.start();
})();
