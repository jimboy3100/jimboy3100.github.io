/* Clan-style daily banner frame. Only the menu owner may open it. */
interface LmChallengeBannerHostV1 {
    readonly footer: HTMLElement;
    readonly theme: HTMLElement;
    readonly closeLabel: string;
    readonly signal: AbortSignal;
    /* Lease must reject live gameplay and suppress conflicting game input until release. */
    acquireMenuLease(): (() => void) | null;
}
const LMChallengeBannerOverlay = (function () {
    'use strict';
    let active = false;
    function open(day: LmChallengeDayV1, host: LmChallengeBannerHostV1): { close(): void } | null {
        if (active || host.signal.aborted || !host.footer.isConnected || !host.theme.isConnected || typeof HTMLDialogElement === 'undefined' || document.getElementById('lcHistoryBanner')) return null;
        const url = 'https://www.legendmod.ml/' + LMChallengeSDK.bannerPagePath(day.date, day.revision);
        active = true;
        let release: (() => void) | null = null;
        let panel: HTMLDialogElement | undefined;
        let closed = false;
        function close(): void {
            if (closed) return;
            closed = true;
            host.signal.removeEventListener('abort', close);
            try {
                if (panel) {
                    if (panel.open) panel.close();
                    panel.remove();
                }
            } finally {
                try { if (release) release(); }
                finally { active = false; }
            }
        }
        try {
            release = host.acquireMenuLease();
            if (!release || host.signal.aborted || !host.footer.isConnected) { close(); return null; }
            const theme = getComputedStyle(host.theme);
            panel = document.createElement('dialog');
            panel.id = 'lmDailyChallengeBanner';
            panel.setAttribute('aria-label', day.title);
            Object.assign(panel.style, {
                boxSizing: 'border-box', width: 'min(940px, calc(100vw - 24px))',
                height: 'min(560px, calc(100vh - 24px))', maxWidth: 'none', maxHeight: 'none',
                margin: 'auto', padding: '10px', border: '1px solid black', overflow: 'hidden',
                backgroundColor: theme.backgroundColor, backgroundImage: theme.backgroundImage,
                backgroundSize: theme.backgroundSize, backgroundPosition: theme.backgroundPosition
            });
            const layout = document.createElement('div');
            Object.assign(layout.style, { display: 'flex', flexDirection: 'column', gap: '8px', height: '100%', minHeight: '0' });
            const frame = document.createElement('iframe');
            frame.title = day.title;
            frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
            frame.referrerPolicy = 'no-referrer';
            Object.assign(frame.style, { display: 'block', width: '100%', height: '490px', minHeight: '0', flex: '1 1 490px', border: '0', backgroundColor: 'white' });
            const button = document.createElement('button');
            button.type = 'button'; button.className = 'btn btn-danger'; button.textContent = host.closeLabel;
            Object.assign(button.style, { alignSelf: 'flex-start', flexShrink: '0', cursor: 'pointer' });
            button.addEventListener('click', close);
            panel.addEventListener('cancel', event => { event.preventDefault(); close(); });
            panel.addEventListener('close', close);
            layout.append(frame, button);
            panel.append(layout);
            host.footer.after(panel);
            host.signal.addEventListener('abort', close, { once: true });
            panel.showModal();
            frame.src = url;
            button.focus();
            return Object.freeze({ close });
        } catch (error) { close(); throw error; }
    }
    return Object.freeze({ open });
})();
