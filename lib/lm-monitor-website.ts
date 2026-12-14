/* Monitor "Website" tab (#260 WA-02/WA-03): Cloudflare Web Analytics aggregates for the owner.
 * Reads only GET /history/website of the Monitor API (behind the monitor key, LMMonitorCommon gate); the
 * server's read-only adapter (server/lm-server/web-analytics.ts) asks Cloudflare, caches 15 minutes and
 * classifies the referring hosts. This page never calls Cloudflare, never polls, and shows only aggregates;
 * the CSV export holds the same aggregates. A failure here touches no other Monitor page. */
(function (): void {
    'use strict';
    const API = 'https://api.legendmod.ml';
    const C = LMMonitorCommon;
    type Channel = 'ai' | 'search' | 'social' | 'other' | 'direct' | 'internal';
    interface Source { host: string; channel: Channel; provider: string; visits: number; pageViews: number }
    interface Totals { visits: number; pageViews: number }
    interface Report {
        ok: boolean; configured: boolean; stale?: boolean; error?: string | null; message?: string; cachedAt?: string;
        range: { name: string; from: string; to: string; days: number; timeZone: string };
        sampling: { sampleInterval: number; sampled: boolean };
        overview: { visits: number; pageViews: number; aiVisits: number; externalVisits: number; directVisits: number;
            internalVisits: number; directShare: number | null; notInTopSources: number;
            prior: { visits: number; pageViews: number; aiVisits: number; externalVisits: number; directVisits: number } | null;
            change: { visits: number | null; pageViews: number | null; aiVisits: number | null; externalVisits: number | null } | null };
        channels: Record<Channel, number>;
        trend: Array<{ date: string } & Totals>;
        sources: Source[];
        ai: Array<{ provider: string; hosts: number } & Totals>;
        pages: Array<{ host: string; path: string } & Totals>;
        countries: Array<{ country: string } & Totals>;
        devices: Array<{ device: string } & Totals>;
        performance: { samples: number; pageLoadP50ms: number | null; pageLoadP75ms: number | null; firstContentfulPaintP75ms: number | null } | null;
        webVitals: { samples: number; lcpP75ms: number | null; inpP75ms: number | null; clsP75: number | null } | null;
        truncated: { sources: boolean; pages: boolean };
    }
    const CHANNELS: readonly Channel[] = ['ai', 'search', 'social', 'other', 'direct', 'internal'];
    const t = (key: string, english: string): string => C.translate('site.monitor.history.web.' + key, english);
    const channelName = (c: Channel): string => t('channel.' + c, ({ ai: 'AI assistants', search: 'Search', social: 'Social & community',
        other: 'Other sites', direct: 'Direct / unknown', internal: 'Own pages' } as Record<Channel, string>)[c]);
    function el(id: string): HTMLElement {
        const node = document.getElementById(id);
        if (!node) throw Error('Website: missing #' + id);
        return node;
    }
    function field(id: string): HTMLInputElement | HTMLSelectElement {
        const node = el(id);
        if (node instanceof HTMLInputElement || node instanceof HTMLSelectElement) return node;
        throw Error('Website: #' + id + ' is not a field');
    }
    const fmt = (n: number): string => Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '—';
    const share = (part: number, whole: number): string => whole > 0 ? (Math.round(1000 * part / whole) / 10) + '%' : '—';
    function change(v: number | null | undefined): string {
        if (v === null || v === undefined) return t('noComparison', 'no comparison');
        return (v > 0 ? '+' : '') + v + '% ' + t('vsPrior', 'vs prior period');
    }

    let report: Report | null = null;
    let generation = 0;
    let controller: AbortController | null = null;
    let sortKey: 'visits' | 'pageViews' | 'host' = 'visits';

    function query(refresh: boolean): string {
        const p = new URLSearchParams();
        const range = field('lm-web-range').value;
        p.set('range', range);
        if (range === 'custom') { p.set('from', field('lm-web-from').value); p.set('to', field('lm-web-to').value); }
        for (const [id, name] of [['lm-web-country', 'country'], ['lm-web-device', 'device'], ['lm-web-host', 'host'], ['lm-web-path', 'path']] as const) {
            const v = field(id).value.trim();
            if (v) p.set(name, v);
        }
        if ((field('lm-web-compare') as HTMLInputElement).checked) p.set('compare', '1');
        if (refresh) p.set('refresh', '1');
        return API + '/history/website?' + p.toString();
    }
    function status(text: string, warn: boolean): void {
        const s = el('lm-web-status');
        s.textContent = text;
        s.classList.toggle('lm-web-warn', warn);
    }
    function errorText(code: string, message: string): string {
        const known: Record<string, string> = {
            'not-configured': t('err.notConfigured', 'Cloudflare analytics is not configured on the server yet (read-only token missing). Nothing else is affected.'),
            'unauthorized': t('err.unauthorized', 'Cloudflare refused the read-only token.'),
            'rate-limited': t('err.rateLimited', 'Too many Cloudflare requests: try again in a few minutes.'),
            'timeout': t('err.timeout', 'Cloudflare did not answer in time.'),
            'unreachable': t('err.unreachable', 'Cloudflare could not be reached.'),
            'not-deployed': t('err.notDeployed', 'The Website analytics service is not available on the server.'),
            'bad-request': t('err.badRequest', 'These filters are not supported.')
        };
        return (known[code] || t('err.upstream', 'Cloudflare answered with an error.')) + (message ? ' (' + message + ')' : '');
    }
    function load(refresh = false): void {
        if (!gate.isAuthorized()) return;
        const mine = ++generation;
        controller?.abort();
        controller = typeof AbortController === 'function' ? new AbortController() : null;
        status(t('loading', 'Loading…'), false);
        const opts: LmMonitorRequestOptions = { timeoutMs: 25000 };
        if (controller) opts.signal = controller.signal;
        gate.apiFetch(query(refresh), opts).then((r) => {
            if (r.status === 404) return { ok: false, configured: true, error: 'not-deployed' } as unknown;
            return gate.readJson(r, opts);
        }).then((raw) => {
            if (mine !== generation) return;
            const data = raw as Report;
            if (!data || data.ok !== true) {
                const d = (raw || {}) as { error?: string; message?: string };
                status(errorText(String(d.error || ''), String(d.message || '')), true);
                return;
            }
            report = data;
            render();
        }).catch((e: unknown) => {
            if (mine !== generation || (e instanceof Error && (e.name === 'AbortError' || e.message === 'unauthorized'))) return;
            status(errorText(e instanceof Error && e.name === 'TimeoutError' ? 'timeout' : 'not-deployed', ''), true);
        });
    }
    function clear(): void {
        ++generation;
        controller?.abort();
        report = null;
        for (const id of ['lm-web-trend', 'lm-web-channels', 'lm-web-ai-table', 'lm-web-sources', 'lm-web-pages', 'lm-web-countries', 'lm-web-devices', 'lm-web-perf'])
            el(id).replaceChildren();
    }
    function rowsHtml(rows: Array<Array<string | number>>, empty: string, cols: number): string {
        if (!rows.length) return '<tr><td colspan="' + cols + '" class="lm-web-empty">' + C.escape(empty) + '</td></tr>';
        return rows.map((r) => '<tr>' + r.map((c, i) => '<td' + (i && typeof c === 'number' ? ' class="lm-web-num"' : '') + '>' +
            (typeof c === 'number' ? fmt(c) : C.escape(c)) + '</td>').join('') + '</tr>').join('');
    }
    function bar(part: number, whole: number): string {
        const w = whole > 0 ? Math.min(100, 100 * part / whole) : 0;
        return '<span class="lm-web-bar" aria-hidden="true"><span style="width:' + w.toFixed(1) + '%"></span></span>';
    }
    function render(): void {
        const r = report;
        if (!r) return;
        const o = r.overview;
        const none = t('noData', 'No data for this period.');
        el('lm-web-visits').textContent = fmt(o.visits);
        el('lm-web-pageviews').textContent = fmt(o.pageViews);
        el('lm-web-ai').textContent = fmt(o.aiVisits);
        el('lm-web-external').textContent = fmt(o.externalVisits);
        el('lm-web-direct').textContent = o.directShare === null ? '—' : o.directShare + '%';
        el('lm-web-visits-change').textContent = change(o.change?.visits);
        el('lm-web-pageviews-change').textContent = change(o.change?.pageViews);
        el('lm-web-ai-change').textContent = change(o.change?.aiVisits);
        el('lm-web-external-change').textContent = change(o.change?.externalVisits);
        el('lm-web-direct-change').textContent = fmt(o.directVisits) + ' ' + t('visitsWord', 'visits');
        const sampled = r.sampling.sampled ? t('sampled', 'sampled, about 1 in {n} page loads').replace('{n}', String(Math.round(r.sampling.sampleInterval * 10) / 10)) : t('unsampled', 'not sampled');
        const when = r.cachedAt ? C.formatTime(Date.parse(r.cachedAt) / 1000) : '—';
        status(t('updated', 'Cloudflare data of {when} (cached up to 15 minutes)').replace('{when}', when) + ' · ' +
            r.range.from.slice(0, 10) + ' – ' + r.range.to.slice(0, 16).replace('T', ' ') + ' UTC · ' + sampled +
            (r.stale ? ' · ' + t('stale', 'STALE: the last good answer is shown') + (r.error ? ' (' + r.error + ')' : '') : ''), !!r.stale);
        el('lm-web-coverage').textContent = o.notInTopSources > 0
            ? t('coverage', '{n} visits come from referring hosts outside the top list (long tail).').replace('{n}', fmt(o.notInTopSources)) : '';
        const maxDay = Math.max(1, ...r.trend.map((d) => d.visits));
        el('lm-web-trend').innerHTML = r.trend.length ? r.trend.map((d) => '<tr><td>' + C.escape(d.date) + '</td><td class="lm-web-num">' + fmt(d.visits) +
            '</td><td class="lm-web-num">' + fmt(d.pageViews) + '</td><td>' + bar(d.visits, maxDay) + '</td></tr>').join('') : rowsHtml([], none, 4);
        const acquisition = CHANNELS.filter((c) => c !== 'internal').reduce((s, c) => s + (r.channels[c] || 0), 0);
        el('lm-web-channels').innerHTML = CHANNELS.map((c) => '<tr><td>' + C.escape(channelName(c)) + '</td><td class="lm-web-num">' + fmt(r.channels[c] || 0) +
            '</td><td class="lm-web-num">' + (c === 'internal' ? '—' : share(r.channels[c] || 0, acquisition)) + '</td><td>' +
            (c === 'internal' ? '' : bar(r.channels[c] || 0, acquisition)) + '</td></tr>').join('');
        el('lm-web-ai-table').innerHTML = rowsHtml(r.ai.map((a) => [a.provider, a.visits, a.pageViews, share(a.visits, o.aiVisits)]),
            t('noAi', 'No AI assistant referrals observed. AI apps that hide the referrer count as direct / unknown.'), 4);
        renderSources();
        el('lm-web-pages').innerHTML = rowsHtml(r.pages.map((p) => [p.host + p.path, p.pageViews, p.visits]), none, 3);
        el('lm-web-countries').innerHTML = rowsHtml(r.countries.map((c) => [c.country, c.visits, c.pageViews]), none, 3);
        el('lm-web-devices').innerHTML = rowsHtml(r.devices.map((d) => [d.device, d.visits, d.pageViews]), none, 3);
        const p = r.performance, v = r.webVitals;
        const ms = (n: number | null): string => n === null ? '—' : fmt(n) + ' ms';
        const perf: Array<Array<string | number>> = [];
        if (p && p.samples > 0) perf.push([t('perf.load50', 'Page load, median'), ms(p.pageLoadP50ms)],
            [t('perf.load75', 'Page load, 75th percentile'), ms(p.pageLoadP75ms)], [t('perf.fcp75', 'First contentful paint, 75th percentile'), ms(p.firstContentfulPaintP75ms)],
            [t('perf.samples', 'Measured page loads'), p.samples]);
        if (v && v.samples > 0) perf.push([t('perf.lcp75', 'Largest contentful paint (LCP), 75th percentile'), ms(v.lcpP75ms)],
            [t('perf.inp75', 'Interaction to next paint (INP), 75th percentile'), ms(v.inpP75ms)],
            [t('perf.cls75', 'Cumulative layout shift (CLS), 75th percentile'), v.clsP75 === null ? '—' : String(v.clsP75)]);
        el('lm-web-perf').innerHTML = rowsHtml(perf, t('perf.none', 'Performance data is not available for this period.'), 2);
    }
    function renderSources(): void {
        const r = report;
        if (!r) return;
        const only = field('lm-web-channel').value;
        const list = r.sources.filter((s) => !only || s.channel === only).slice();
        list.sort((a, b) => sortKey === 'host' ? (a.host || '~').localeCompare(b.host || '~') : b[sortKey] - a[sortKey]);
        const acquisition = r.overview.visits - r.overview.internalVisits;
        el('lm-web-sources').innerHTML = rowsHtml(list.map((s) => [s.host || t('noReferrer', '(no referrer)'), channelName(s.channel), s.provider, s.visits, s.pageViews,
            s.channel === 'internal' ? '—' : share(s.visits, acquisition)]), t('noData', 'No data for this period.'), 6);
        el('lm-web-sources-note').textContent = r.truncated.sources ? t('truncated', 'Only the top 500 referring hosts are listed.') : '';
        document.querySelectorAll<HTMLButtonElement>('[data-web-sort]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset['webSort'] === sortKey)));
    }
    /* the aggregates as long-format CSV (dataset, period, dimension, metric, value, unit), spreadsheet-safe */
    function csv(r: Report): string {
        const period = r.range.from + '/' + r.range.to;
        const rows: Array<Array<string | number | null>> = [['dataset', 'period_utc', 'dimension', 'metric', 'value', 'unit']];
        const add = (dataset: string, dim: string, metric: string, value: number | null, unit: string, at = period): void => { rows.push([dataset, at, dim, metric, value, unit]); };
        add('metadata', '', 'sample_interval', r.sampling.sampleInterval, 'page_loads_per_sample');
        const o = r.overview;
        add('overview', '', 'visits', o.visits, 'visits');
        add('overview', '', 'page_views', o.pageViews, 'page_views');
        add('overview', '', 'ai_visits', o.aiVisits, 'visits');
        add('overview', '', 'external_visits', o.externalVisits, 'visits');
        add('overview', '', 'direct_visits', o.directVisits, 'visits');
        add('overview', '', 'not_in_top_sources', o.notInTopSources, 'visits');
        if (o.prior) { add('prior_period', '', 'visits', o.prior.visits, 'visits'); add('prior_period', '', 'page_views', o.prior.pageViews, 'page_views'); }
        for (const c of CHANNELS) add('channel', c, 'visits', r.channels[c] || 0, 'visits');
        for (const a of r.ai) { add('ai_provider', a.provider, 'visits', a.visits, 'visits'); add('ai_provider', a.provider, 'page_views', a.pageViews, 'page_views'); }
        for (const s of r.sources) { const d = s.channel + ':' + (s.host || '(none)'); add('source', d, 'visits', s.visits, 'visits'); add('source', d, 'page_views', s.pageViews, 'page_views'); }
        for (const p of r.pages) { add('page', p.host + p.path, 'page_views', p.pageViews, 'page_views'); add('page', p.host + p.path, 'visits', p.visits, 'visits'); }
        for (const c of r.countries) add('country', c.country, 'visits', c.visits, 'visits');
        for (const d of r.devices) add('device', d.device, 'visits', d.visits, 'visits');
        for (const d of r.trend) { add('day', '', 'visits', d.visits, 'visits', d.date); add('day', '', 'page_views', d.pageViews, 'page_views', d.date); }
        return rows.map((row) => row.map(C.csvCell).join(',')).join('\r\n') + '\r\n';
    }
    function exportCsv(): void {
        const r = report;
        if (!r) return;
        const blob = new Blob(['\uFEFF' + csv(r)], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'legendmod-website-' + r.range.from.slice(0, 10) + '-' + r.range.to.slice(0, 10) + '.csv';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    function customFields(): void {
        const custom = field('lm-web-range').value === 'custom';
        el('lm-web-custom').hidden = !custom;
    }

    const gate = C.createGate({
        kind: 'history', validationUrl: API + '/history/stats', expectedUsername: 'Jan',
        onAuthorized: () => { load(); }, onUnauthorized: clear
    });
    gate.bind();
    el('lm-web-range').addEventListener('change', customFields);
    el('lm-web-apply').addEventListener('click', () => { load(); });
    el('lm-web-refresh').addEventListener('click', () => { load(true); });
    el('lm-web-csv').addEventListener('click', exportCsv);
    el('lm-web-channel').addEventListener('change', renderSources);
    document.querySelectorAll<HTMLButtonElement>('[data-web-sort]').forEach((b) => b.addEventListener('click', () => {
        const k = b.dataset['webSort'];
        if (k === 'visits' || k === 'pageViews' || k === 'host') { sortKey = k; renderSources(); }
    }));
    if (window.LMi18n) LMi18n.onChange(() => { if (report) render(); });
    customFields();
    if (gate.checkAuth()) load();
})();
