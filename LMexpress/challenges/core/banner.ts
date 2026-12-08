/* Standalone daily banner: presentation metadata only, never gameplay scripts. */
(function () {
    'use strict';
    const root = document.getElementById('lm-challenge-banner');
    if (!root) return;
    function need(id: string): HTMLElement {
        const el = document.getElementById(id);
        if (!el) throw new Error('Missing banner element: ' + id);
        return el;
    }
    const status = need('lm-cb-status');
    const path = /^\/LMexpress\/challenges\/days\/(\d{2}-\d{2})\/r([1-9]\d{0,5})\/banner\/(?:index\.html)?$/.exec(location.pathname);
    if (!path) { status.textContent = 'This banner is not published.'; return; }
    const date = path[1], revision = Number(path[2]);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10000);
    const transport: LmChallengeTransportV1 = {
        async readJson(path, signal) {
            const response = await fetch('/' + path, { signal, credentials: 'omit', redirect: 'error', cache: 'no-cache' });
            if (!response.ok || !response.body) throw new Error('Banner metadata unavailable');
            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let size = 0, text = '';
            try {
                for (;;) {
                    const part = await reader.read();
                    if (part.done) break;
                    size += part.value.byteLength;
                    if (size > 65536) throw new Error('Banner metadata too large');
                    text += decoder.decode(part.value, { stream: true });
                }
                return JSON.parse(text + decoder.decode()) as unknown;
            } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
        },
        async loadScript() { throw new Error('Presentation cannot load expansion code'); }
    };
    void LMChallengeSDK.readDay(transport, date, controller.signal).then(day => {
        if (!day || day.revision !== revision || controller.signal.aborted) throw new Error('Banner revision unavailable');
        need('lm-cb-title').textContent = day.title;
        document.title = day.title + ' | Legend Mod Daily Challenges';
        need('lm-cb-date').textContent = new Intl.DateTimeFormat('en', { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date('2001-' + date + 'T00:00:00Z'));
        need('lm-cb-intro').textContent = day.introduction;
        const list = need('lm-cb-trials');
        for (const trial of day.trials) {
            const item = document.createElement('li');
            const title = document.createElement('h2'); title.textContent = trial.title;
            const instruction = document.createElement('p'); instruction.textContent = trial.instructions;
            const reward = document.createElement('p'); reward.className = 'lm-cb-reward'; reward.textContent = trial.trophies + (trial.trophies === 1 ? ' trophy' : ' trophies');
            item.append(title, instruction, reward); list.append(item);
        }
        const image = need('lm-cb-art');
        if (!(image instanceof HTMLImageElement)) throw new Error('Invalid artwork element');
        image.addEventListener('load', () => { image.hidden = false; }, { once: true });
        image.src = '/' + LMChallengeSDK.bannerPath(date, revision);
        status.hidden = true;
        need('lm-cb-content').hidden = false;
    }).catch(() => { status.textContent = 'This daily expansion is unavailable.'; }).finally(() => window.clearTimeout(timer));
})();
