/* Monitor "Bugs" view (#254 BGI-07): the opt-in Bug Intelligence incidents for the maintainers.
 * Reads and acts only through the diagnostics service's admin API (https://api.legendmod.ml/diag/v1/admin/,
 * server/lm-server/diagnostics.ts) with the Player Monitor's own key (LMMonitorCommon gate, x-monitor-key; the
 * service checks it against its hash). One row per incident, never per report; every value of a report is
 * untrusted and is shown as text only. A failure here touches no other Monitor page, and nothing polls. */
(function (): void {
    'use strict';
    const API = 'https://api.legendmod.ml';
    const ADMIN = API + '/diag/v1/admin';
    const C = LMMonitorCommon;
    interface Incident {
        id: string; kind: string; cls: string; src: string; fn: string; text: string; at: string[]; sampleBuild: string; sourceMapping: string;
        normalization: number; firstSeen: number; lastSeen: number; occurrences: number; reports: number; ownOccurrences: number; ownReports: number;
        members: number; memberIds: string[]; reportingSessions24h: number; builds: Record<string, number>; environments: Record<string, number>;
        status: string; component: string; severity: string; privateReview: boolean; issue: number | null; fixedBuild: string; regressionBuild: string;
        suppressUntil: number | null; suppressReason: string; suppressBuild: string; mergedInto: string; candidate: boolean; reasons: string[]; publish: string;
    }
    interface Summary {
        events: number; batches: number; duplicateBatches: number; rejected: number; rateLimited: number; clientDropped: number; overflowIncidents: number;
        oldBuildAfterFix: number; fixedBuildAfterFix: number; incidents: number; published: number; suppressed: number; publisherPaused: boolean; mode: string;
        writesToday: number;
    }
    interface ListAnswer { summary: Summary; incidents: Incident[] }
    interface DetailAnswer { incident: Incident; audit: Array<{ at: number; action: string; detail: string }> }
    const t = (key: string, english: string): string => C.translate('site.monitor.history.bugs.' + key, english);
    function el(id: string): HTMLElement {
        const node = document.getElementById(id);
        if (!node) throw Error('Bugs: missing #' + id);
        return node;
    }
    function field(id: string): HTMLInputElement | HTMLSelectElement {
        const node = el(id);
        if (node instanceof HTMLInputElement || node instanceof HTMLSelectElement) return node;
        throw Error('Bugs: #' + id + ' is not a field');
    }
    /* an element with text only (report values are never parsed as HTML) */
    function make(tag: string, text?: string, cls?: string): HTMLElement {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (cls) node.className = cls;
        return node;
    }
    const fmt = (n: number): string => Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '—';
    const when = (ms: number | null): string => ms ? new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : '—';
    const top = (m: Record<string, number>, n: number): string => Object.keys(m).sort((a, b) => (m[b] || 0) - (m[a] || 0)).slice(0, n)
        .map((k) => k + ' (' + fmt(m[k] || 0) + ')').join(', ') || '—';

    let data: ListAnswer | null = null;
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
    function query(): string {
        const p = new URLSearchParams();
        for (const [id, name] of [['lm-bugs-status-filter', 'status'], ['lm-bugs-component', 'component'], ['lm-bugs-severity', 'severity'], ['lm-bugs-kind', 'kind'], ['lm-bugs-days', 'days']] as const) {
            const v = field(id).value;
            if (v) p.set(name, v);
        }
        p.set('limit', '200');
        return ADMIN + '/incidents?' + p.toString();
    }
    function load(): void {
        if (!gate.isAuthorized()) return;
        const mine = ++generation;
        controller?.abort();
        controller = typeof AbortController === 'function' ? new AbortController() : null;
        status(t('loading', 'Loading…'), false);
        const opts: LmMonitorRequestOptions = { timeoutMs: 20000 };
        if (controller) opts.signal = controller.signal;
        gate.apiJson(query(), opts).then((raw) => {
            if (mine !== generation) return;
            data = raw as ListAnswer;
            render();
            if (selected) detail(selected);
        }).catch((e: unknown) => {
            if (mine !== generation || (e instanceof Error && (e.name === 'AbortError' || e.message === 'unauthorized'))) return;
            status(failure(e), true);
        });
    }
    function renderSummary(s: Summary): void {
        const set = (id: string, v: string): void => { el(id).textContent = v; };
        set('lm-bugs-events', fmt(s.events));
        set('lm-bugs-incidents', fmt(s.incidents));
        set('lm-bugs-published', fmt(s.published));
        set('lm-bugs-suppressed', fmt(s.suppressed));
        set('lm-bugs-health', t('health', 'batches {0}, retried {1}, refused {2}, rate limited {3}, not grouped on clients {4}, over the store limit {5}; old clients after a fix {6}, fixed build after a fix {7}')
            .replace('{0}', fmt(s.batches)).replace('{1}', fmt(s.duplicateBatches)).replace('{2}', fmt(s.rejected)).replace('{3}', fmt(s.rateLimited))
            .replace('{4}', fmt(s.clientDropped)).replace('{5}', fmt(s.overflowIncidents)).replace('{6}', fmt(s.oldBuildAfterFix)).replace('{7}', fmt(s.fixedBuildAfterFix)));
        set('lm-bugs-mode', (s.mode === 'auto' ? t('modeAuto', 'automatic publishing') : t('modeReview', 'review mode: nothing is published without approval')) +
            ' · ' + t('writes', 'GitHub writes today: {0}').replace('{0}', fmt(s.writesToday)) +
            (s.publisherPaused ? ' · ' + t('paused', 'publisher paused') : ''));
        el('lm-bugs-pause').textContent = s.publisherPaused ? t('resume', 'Resume publisher') : t('pause', 'Pause publisher');
    }
    function render(): void {
        const d = data;
        if (!d) return;
        renderSummary(d.summary);
        const body = el('lm-bugs-rows');
        body.replaceChildren();
        if (!d.incidents.length) {
            const tr = make('tr');
            const td = make('td', t('none', 'No incidents for these filters.'), 'lm-web-empty');
            td.setAttribute('colspan', '9');
            tr.appendChild(td);
            body.appendChild(tr);
        }
        for (const i of d.incidents) {
            const tr = make('tr');
            tr.tabIndex = 0;
            tr.dataset['id'] = i.id;
            if (i.id === selected) tr.classList.add('lm-bugs-selected');
            const flag = i.status === 'regression' || i.status === 'failed-fix' ? ' ⚠' : i.candidate ? ' ★' : '';
            const cells: Array<[string, string]> = [
                [i.status + flag, ''], [i.component, ''], [i.kind === 'code' ? t('code', 'code') : i.kind, ''],
                [i.cls === 'code' ? i.src : i.src + (i.fn ? ' · ' + i.fn : ''), 'lm-bugs-src'], [i.text || '—', 'lm-bugs-text'],
                [fmt(i.reportingSessions24h), 'lm-web-num'], [fmt(i.occurrences), 'lm-web-num'], [when(i.lastSeen), ''],
                [i.issue ? '#' + i.issue : (i.candidate ? t('candidate', 'candidate') : (i.reasons[0] || '')), '']
            ];
            for (const [text, cls] of cells) tr.appendChild(make('td', text, cls));
            tr.addEventListener('click', () => { selected = i.id; render(); detail(i.id); });
            tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') { selected = i.id; render(); detail(i.id); } });
            body.appendChild(tr);
        }
        status(t('shown', '{0} incidents shown (one row per incident; sessions are random short-lived ids, not people).').replace('{0}', fmt(d.incidents.length)), false);
    }
    function detail(id: string): void {
        const mine = generation;
        gate.apiJson(ADMIN + '/incidents/' + id, { timeoutMs: 20000 }).then((raw) => {
            if (mine !== generation || selected !== id) return;
            showDetail(raw as DetailAnswer);
        }).catch((e: unknown) => {
            if (e instanceof Error && e.message === 'unauthorized') return;
            status(failure(e), true);
        });
    }
    function row(dl: HTMLElement, label: string, value: string): void {
        dl.appendChild(make('dt', label));
        dl.appendChild(make('dd', value));
    }
    function showDetail(d: DetailAnswer): void {
        const i = d.incident;
        const box = el('lm-bugs-detail');
        box.hidden = false;
        el('lm-bugs-detail-title').textContent = i.component + ' · ' + (i.cls === 'code' ? i.src : i.src + (i.fn ? ' (' + i.fn + ')' : ''));
        const dl = el('lm-bugs-detail-fields');
        dl.replaceChildren();
        row(dl, t('id', 'Incident'), i.id + (i.mergedInto ? ' → ' + i.mergedInto : '') + (i.members ? ' · ' + t('members', 'members: {0}').replace('{0}', i.memberIds.join(', ')) : ''));
        row(dl, t('statusCol', 'Status'), i.status + ' · ' + i.severity + (i.privateReview ? ' · ' + t('private', 'private review only') : '') + (i.publish ? ' · ' + t('publish', 'publishing: {0}').replace('{0}', i.publish) : ''));
        row(dl, t('message', 'Normalized message'), i.text || '—');
        row(dl, t('frames', 'First-party frames (build {0}, source mapping {1})').replace('{0}', i.sampleBuild || '—').replace('{1}', i.sourceMapping), i.at.join(' < ') || '—');
        row(dl, t('seen', 'First / last seen'), when(i.firstSeen) + ' / ' + when(i.lastSeen));
        row(dl, t('counts', 'Occurrences / reports / sessions in 24 h'), fmt(i.occurrences) + ' / ' + fmt(i.reports) + ' / ' + fmt(i.reportingSessions24h) +
            (i.members ? ' (' + t('own', 'own: {0} / {1}').replace('{0}', fmt(i.ownOccurrences)).replace('{1}', fmt(i.ownReports)) + ')' : ''));
        row(dl, t('builds', 'Builds'), top(i.builds, 10));
        row(dl, t('envs', 'Environments'), top(i.environments, 8));
        row(dl, t('fix', 'Fixed build / regression build'), (i.fixedBuild || '—') + ' / ' + (i.regressionBuild || '—'));
        row(dl, t('suppression', 'Suppression'), i.status === 'ignored' ? i.suppressReason + ' · ' + when(i.suppressUntil) + (i.suppressBuild ? ' · ≤ ' + i.suppressBuild : '') : '—');
        row(dl, t('issue', 'GitHub issue'), i.issue ? '#' + i.issue : '—');
        row(dl, t('why', 'Publishing'), i.candidate ? t('candidateWhy', 'candidate: every rule is met (approval still needed in review mode)') : i.reasons.join('; '));
        const audit = el('lm-bugs-audit');
        audit.replaceChildren();
        for (const a of d.audit) audit.appendChild(make('li', when(a.at) + ' · ' + a.action + (a.detail ? ' · ' + a.detail : '')));
        if (!d.audit.length) audit.appendChild(make('li', '—'));
    }
    function act(body: Record<string, unknown>): void {
        if (!selected) return;
        post(ADMIN + '/incidents/' + selected, body);
    }
    function post(url: string, body: Record<string, unknown>): void {
        status(t('saving', 'Saving…'), false);
        gate.apiFetch(url, { timeoutMs: 20000, post: JSON.stringify(body) }).then(async (r) => {
            const answer = await gate.readJson(r).catch(() => ({})) as { error?: string };
            if (!r.ok) { status(t('refused', 'Refused: {0}').replace('{0}', String(answer.error || r.status)), true); return; }
            load();
        }).catch((e: unknown) => {
            if (e instanceof Error && e.message === 'unauthorized') return;
            status(failure(e), true);
        });
    }
    const value = (id: string): string => field(id).value.trim();
    function bind(): void {
        for (const id of ['lm-bugs-status-filter', 'lm-bugs-component', 'lm-bugs-severity', 'lm-bugs-kind', 'lm-bugs-days']) el(id).addEventListener('change', load);
        el('lm-bugs-refresh').addEventListener('click', load);
        el('lm-bugs-pause').addEventListener('click', () => { post(ADMIN + '/publisher', { paused: !(data && data.summary.publisherPaused) }); });
        el('lm-bugs-close').addEventListener('click', () => { selected = ''; el('lm-bugs-detail').hidden = true; render(); });
        const simple: Array<[string, string]> = [['lm-bugs-approve', 'approve'], ['lm-bugs-unlink', 'unlink'], ['lm-bugs-unignore', 'unignore'], ['lm-bugs-reopen', 'reopen'], ['lm-bugs-unmerge', 'unmerge']];
        for (const [id, action] of simple) el(id).addEventListener('click', () => { act({ action }); });
        el('lm-bugs-link').addEventListener('click', () => { act({ action: 'link', issue: Number(value('lm-bugs-issue')) }); });
        el('lm-bugs-ignore').addEventListener('click', () => { act({ action: 'ignore', reason: value('lm-bugs-reason'), days: Number(value('lm-bugs-ignore-days')) || 30, build: value('lm-bugs-build') }); });
        el('lm-bugs-resolve').addEventListener('click', () => { act({ action: 'resolve', build: value('lm-bugs-build') }); });
        el('lm-bugs-merge').addEventListener('click', () => { act({ action: 'merge', into: value('lm-bugs-into') }); });
        el('lm-bugs-reclassify').addEventListener('click', () => {
            const b: Record<string, unknown> = { action: 'reclassify' };
            if (value('lm-bugs-set-component')) b['component'] = value('lm-bugs-set-component');
            if (value('lm-bugs-set-severity')) b['severity'] = value('lm-bugs-set-severity');
            act(b);
        });
        el('lm-bugs-forget').addEventListener('click', () => { post(ADMIN + '/forget', { session: value('lm-bugs-session') }); });
    }
    function clear(): void {
        ++generation;
        controller?.abort();
        data = null;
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
    if (window.LMi18n) LMi18n.onChange(() => { if (data) render(); });
    if (gate.checkAuth()) load();
})();
