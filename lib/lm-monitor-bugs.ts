/* Monitor "Bugs" view (#254 BGI-07): the opt-in Bug Intelligence incidents for the maintainers.
 * Reads and acts only through the diagnostics service's admin API (https://api.legendmod.ml/diag/v1/admin/,
 * server/lm-server/diagnostics.ts) with the Player Monitor's own key (LMMonitorCommon gate, x-monitor-key; the
 * service checks it against its hash). One row per incident, never per report; every value of a report is
 * untrusted and is shown as text only. A failure here touches no other Monitor page, and nothing polls.
 * Kept simple on purpose (owner order 2026-12-15): three counts, one list in plain words, and a click shows
 * five lines with three actions (Fixed, Ignore, Reopen). The other admin routes of the service stay, unused here. */
(function (): void {
    'use strict';
    const API = 'https://api.legendmod.ml';
    const ADMIN = API + '/diag/v1/admin';
    const C = LMMonitorCommon;
    interface Incident {
        id: string; kind: string; cls: string; src: string; fn: string; text: string;
        firstSeen: number; lastSeen: number; occurrences: number; reportingSessions24h: number; builds: Record<string, number>;
        status: string; component: string;
    }
    interface ListAnswer { incidents: Incident[] }
    const t = (key: string, english: string): string => C.translate('site.monitor.history.bugs.' + key, english);
    function el(id: string): HTMLElement {
        const node = document.getElementById(id);
        if (!node) throw Error('Bugs: missing #' + id);
        return node;
    }
    function button(id: string): HTMLButtonElement {
        const node = el(id);
        if (node instanceof HTMLButtonElement) return node;
        throw Error('Bugs: #' + id + ' is not a button');
    }
    /* an element with text only (report values are never parsed as HTML) */
    function make(tag: string, text?: string, cls?: string): HTMLElement {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (cls) node.className = cls;
        return node;
    }
    const fmt = (n: number): string => Number.isFinite(n) ? Math.round(n).toLocaleString() : '—';
    const when = (ms: number | null): string => ms ? new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '—';

    /* plain words: the status, the part of the game and what happened (the typed codes of DIAG_CODES) */
    const FIXED = 'resolved', IGNORED = 'ignored';
    const isOpen = (i: Incident): boolean => i.status !== FIXED && i.status !== IGNORED;
    function statusWord(s: string): string {
        if (s === FIXED) return t('state.fixed', 'Fixed');
        if (s === IGNORED) return t('state.ignored', 'Ignored');
        if (s === 'regression' || s === 'failed-fix') return t('state.back', 'Came back');
        return t('state.new', 'New');
    }
    function where(component: string): string {
        switch (component) {
            case 'render': return t('where.render', 'Drawing');
            case 'multibox': return t('where.multibox', 'Multibox');
            case 'world': return t('where.world', 'Connection');
            case 'settings': return t('where.settings', 'Settings');
            case 'app': return t('where.app', 'Skins and menus');
            case 'loader': return t('where.loader', 'Loading');
            case 'rooms': return t('where.rooms', 'Private rooms');
            case 'modules': return t('where.modules', 'Features');
            case 'challenges': return t('where.challenges', 'Challenges');
            case 'replay': return t('where.replay', 'Replays');
            case 'voice': return t('where.voice', 'Voice');
            case 'relay': return t('where.relay', 'Team chat');
            case 'perf': return t('where.perf', 'Speed');
            default: return t('where.other', 'Other');
        }
    }
    function codeText(code: string): string {
        switch (code) {
            case 'render.context-lost': return t('what.render.context-lost', 'The graphics card reset the drawing');
            case 'render.fallback': return t('what.render.fallback', 'The game switched to the backup renderer');
            case 'loader.feature-failed': return t('what.loader.feature-failed', 'A feature did not load');
            case 'settings.save-failed': return t('what.settings.save-failed', 'Settings could not be saved');
            case 'challenges.ledger-failed': return t('what.challenges.ledger-failed', 'Challenge progress could not be saved');
            case 'challenges.ledger-corrupt': return t('what.challenges.ledger-corrupt', 'Saved challenge progress was damaged');
            case 'replay.library-failed': return t('what.replay.library-failed', 'The replay library did not open');
            case 'replay.storage-full': return t('what.replay.storage-full', 'Replay storage is full');
            case 'voice.media-denied': return t('what.voice.media-denied', 'The microphone was not allowed');
            case 'voice.media-failed': return t('what.voice.media-failed', 'The microphone did not start');
            case 'world.reconnect-gave-up': return t('what.world.reconnect-gave-up', 'The game stopped reconnecting to the server');
            case 'multibox.reconnect-gave-up': return t('what.multibox.reconnect-gave-up', 'A multibox player stopped reconnecting');
            case 'fullmap.reconnect-gave-up': return t('what.fullmap.reconnect-gave-up', 'Full Map stopped reconnecting');
            case 'relay.primary-refused': return t('what.relay.primary-refused', 'The team server refused the connection');
            case 'relay.agile-unready': return t('what.relay.agile-unready', 'The team connection was not ready');
            case 'perf.long-task': return t('what.perf.long-task', 'The game froze for a moment');
            default: return code;
        }
    }
    function what(i: Incident): string {
        if (i.cls === 'code') return codeText(i.src);
        if (i.kind === 'resource') return t('what.resource', 'A file did not load') + ' (' + i.src + ')';
        if (i.cls === 'ext') return t('what.ext', 'Error from an extension or another site') + ': ' + (i.text || '—');
        return t('what.error', 'Error') + ': ' + (i.text || '—');
    }
    /* builds compare by their numbers (3.10 is newer than 3.9) */
    function newer(a: string, b: string): boolean {
        const x = a.split('.').map(Number), y = b.split('.').map(Number);
        for (let k = 0; k < Math.max(x.length, y.length); k++) {
            const d = (x[k] || 0) - (y[k] || 0);
            if (d) return d > 0;
        }
        return false;
    }
    /* "Fixed" means fixed in the current build: the newest build any report came from */
    function currentBuild(list: Incident[]): string {
        let best = '';
        for (const i of list) for (const b of Object.keys(i.builds || {})) if (/^\d{1,2}\.\d{1,4}(\.\d{1,4})?$/.test(b) && (!best || newer(b, best))) best = b;
        return best;
    }

    let list: Incident[] = [];
    let selected = '';
    let generation = 0;
    let controller: AbortController | null = null;

    function status(text: string, warn: boolean): void {
        const s = el('lm-bugs-status');
        s.textContent = text;
        s.classList.toggle('lm-web-warn', warn);
    }
    function failure(e: unknown): string {
        const m = e instanceof Error ? e.message : '';
        if (e instanceof Error && e.name === 'TimeoutError') return t('err.timeout', 'The diagnostics service did not answer in time.');
        if (/\(403\)/.test(m)) return t('err.key', 'The diagnostics service does not accept the monitor key (it is not configured with it).');
        if (/\(503\)/.test(m)) return t('err.notConfigured', 'The diagnostics service has no admin access configured.');
        return t('err.unavailable', 'The diagnostics service is not available. Nothing else is affected.');
    }
    function load(): void {
        if (!gate.isAuthorized()) return;
        const mine = ++generation;
        controller?.abort();
        controller = typeof AbortController === 'function' ? new AbortController() : null;
        status(t('loading', 'Loading…'), false);
        const opts: LmMonitorRequestOptions = { timeoutMs: 20000 };
        if (controller) opts.signal = controller.signal;
        gate.apiJson(ADMIN + '/incidents?limit=200', opts).then((raw) => {
            if (mine !== generation) return;
            const incidents = (raw as ListAnswer).incidents;
            /* open first, then the newest */
            list = (Array.isArray(incidents) ? incidents : []).slice().sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || b.lastSeen - a.lastSeen);
            status('', false);
            render();
        }).catch((e: unknown) => {
            if (mine !== generation || (e instanceof Error && (e.name === 'AbortError' || e.message === 'unauthorized'))) return;
            status(failure(e), true);
        });
    }
    function render(): void {
        el('lm-bugs-open').textContent = fmt(list.filter(isOpen).length);
        el('lm-bugs-fixed').textContent = fmt(list.filter((i) => i.status === FIXED).length);
        el('lm-bugs-ignored').textContent = fmt(list.filter((i) => i.status === IGNORED).length);
        const body = el('lm-bugs-rows');
        body.replaceChildren();
        if (!list.length) {
            const tr = make('tr');
            const td = make('td', t('empty', 'Nothing reported.'), 'lm-web-empty');
            td.setAttribute('colspan', '5');
            tr.appendChild(td);
            body.appendChild(tr);
        }
        for (const i of list) {
            const tr = make('tr');
            tr.tabIndex = 0;
            if (i.id === selected) tr.classList.add('lm-bugs-selected');
            const cells: Array<[string, string]> = [[statusWord(i.status), ''], [where(i.component), ''], [what(i), 'lm-bugs-text'],
                [fmt(i.occurrences), 'lm-web-num'], [when(i.lastSeen), '']];
            for (const [text, cls] of cells) tr.appendChild(make('td', text, cls));
            /* a click shows the details; a second click on the same row closes them */
            const pick = (): void => { selected = selected === i.id ? '' : i.id; render(); };
            tr.addEventListener('click', pick);
            tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(); });
            body.appendChild(tr);
        }
        showDetail();
    }
    function line(dl: HTMLElement, label: string, value: string): void {
        dl.appendChild(make('dt', label));
        dl.appendChild(make('dd', value));
    }
    function showDetail(): void {
        const i = list.find((x) => x.id === selected);
        const box = el('lm-bugs-detail');
        box.hidden = !i;
        if (!i) return;
        const dl = el('lm-bugs-detail-fields');
        dl.replaceChildren();
        line(dl, t('d.what', 'What happened'), what(i));
        line(dl, t('d.where', 'Where'), where(i.component) + (i.cls === 'first' ? ' (' + (i.src.split('/').pop() || i.src) + ')' : ''));
        line(dl, t('d.often', 'How often'), t('d.oftenValue', '{0} times, by {1} players in the last 24 h')
            .replace('{0}', fmt(i.occurrences)).replace('{1}', fmt(i.reportingSessions24h)));
        line(dl, t('d.seen', 'First / last seen'), when(i.firstSeen) + ' / ' + when(i.lastSeen));
        const builds = i.builds || {};
        line(dl, t('d.version', 'Game version'), Object.keys(builds).sort((a, b) => newer(a, b) ? -1 : newer(b, a) ? 1 : 0).slice(0, 5).join(', ') || '—');
        button('lm-bugs-fixed-btn').disabled = i.status === FIXED;
        button('lm-bugs-ignore').disabled = i.status === IGNORED;
        button('lm-bugs-reopen').disabled = isOpen(i);
    }
    /* BGI-R09: an action goes only to the incident whose details are shown, one of the list as last loaded (a row
     * that a reload removed, or a sign-out, leaves nothing to act on) */
    function act(body: Record<string, unknown>): void {
        if (!selected || !list.some((x) => x.id === selected)) return;
        status(t('saving', 'Saving…'), false);
        gate.apiFetch(ADMIN + '/incidents/' + selected, { timeoutMs: 20000, post: JSON.stringify(body) }).then(async (r) => {
            const answer = await gate.readJson(r).catch(() => ({})) as { error?: string };
            if (!r.ok) { status(t('refused', 'Refused: {0}').replace('{0}', String(answer.error || r.status)), true); return; }
            load();
        }).catch((e: unknown) => {
            if (e instanceof Error && e.message === 'unauthorized') return;
            status(failure(e), true);
        });
    }
    function bind(): void {
        el('lm-bugs-refresh').addEventListener('click', load);
        /* Fixed: resolved in the current build; a report of a newer build reopens it on the server (regression) */
        el('lm-bugs-fixed-btn').addEventListener('click', () => { act({ action: 'resolve', build: currentBuild(list) }); });
        /* Ignore: the service's default suppression time; its required reason is a fixed word */
        el('lm-bugs-ignore').addEventListener('click', () => { act({ action: 'ignore', reason: 'ignored in the Monitor' }); });
        el('lm-bugs-reopen').addEventListener('click', () => { act({ action: 'reopen' }); });
    }
    function clear(): void {
        ++generation;
        controller?.abort();
        list = [];
        selected = '';
        el('lm-bugs-rows').replaceChildren();
        el('lm-bugs-detail').hidden = true;
    }

    const gate = C.createGate({
        kind: 'history', validationUrl: API + '/history/stats', expectedUsername: 'Jan',
        onAuthorized: () => { load(); }, onUnauthorized: clear
    });
    gate.bind();
    bind();
    if (window.LMi18n) LMi18n.onChange(() => { if (list.length) render(); });
    if (gate.checkAuth()) load();
})();
