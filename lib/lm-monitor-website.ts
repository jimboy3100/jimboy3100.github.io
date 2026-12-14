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

    /* ---- opt-in website measurement (#260 Stage B): GET /wa/v1/admin/report of the separate intake
     * (server/lm-server/web-events.ts); its own request, its own errors: a failure here leaves the Cloudflare panels */
    type Stages = { entry: number; ready: number; play: number; p5: number; p15: number };
    interface Campaign { code: string; label: string; registered: boolean; entries: number; landings: Array<{ landing: string; entries: number }> }
    interface Measured {
        ok: boolean; range: { from: string; to: string }; dataSince: string | null; sessions: number; overflow: number;
        engagement: { sessions: number; visible: Array<{ seconds: number; sessions: number }> };
        funnel: { overall: Stages; byCampaign: Array<Stages & { key: string; label?: string }>; byChannel: Array<Stages & { key: string }>; byLanding: Array<Stages & { key: string }> };
        campaigns: Campaign[]; sourceMedium: Array<{ source: string; medium: string; entries: number }>;
        registry: Array<{ code: string; label: string; created: string }>; sources: string[]; mediums: string[];
    }
    const STAGES: ReadonlyArray<keyof Stages> = ['entry', 'ready', 'play', 'p5', 'p15'];
    const stageName = (s: keyof Stages): string => t('stage.' + s, ({ entry: 'Entry (measured session)', ready: 'Game connection ready',
        play: 'First real play', p5: '5 minutes of real play', p15: '15 minutes of real play' } as Record<keyof Stages, string>)[s]);
    let measured: Measured | null = null;
    let measuredGeneration = 0;
    const day = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
    /* the Cloudflare period as UTC days for the measurement report */
    function measuredRange(): { from: string; to: string } {
        const range = field('lm-web-range').value, now = Date.now(), d = 86400000;
        if (range === 'custom') return { from: field('lm-web-from').value, to: field('lm-web-to').value };
        if (range === 'yesterday') return { from: day(now - d), to: day(now - d) };
        const span = range === '30d' ? 30 : range === '90d' ? 90 : range === '7d' ? 7 : 1;
        return { from: day(now - (span - 1) * d), to: day(now) };
    }
    function measuredStatus(text: string, warn: boolean): void {
        const s = el('lm-wa-status');
        s.textContent = text;
        s.classList.toggle('lm-web-warn', warn);
    }
    function loadMeasured(): void {
        if (!gate.isAuthorized()) return;
        const mine = ++measuredGeneration;
        const r = measuredRange();
        measuredStatus(t('loading', 'Loading…'), false);
        const opts: LmMonitorRequestOptions = { timeoutMs: 15000 };
        gate.apiFetch(API + '/wa/v1/admin/report?from=' + encodeURIComponent(r.from) + '&to=' + encodeURIComponent(r.to), opts)
            .then((res) => res.status === 404 || res.status === 502 || res.status === 503 ? null : gate.readJson(res, opts))
            .then((raw) => {
                if (mine !== measuredGeneration) return;
                const data = raw as Measured | null;
                if (!data || data.ok !== true) {
                    measuredStatus(data ? t('wa.error', 'The measurement service refused the request.') : t('wa.notDeployed', 'The opt-in measurement service is not available on the server.'), true);
                    return;
                }
                measured = data;
                renderMeasured();
            }).catch((e: unknown) => {
                if (mine !== measuredGeneration || (e instanceof Error && e.message === 'unauthorized')) return;
                measuredStatus(t('wa.notDeployed', 'The opt-in measurement service is not available on the server.'), true);
            });
    }
    function pctOf(part: number, whole: number): string { return whole > 0 ? share(Math.min(part, whole), whole) : '—'; }
    function renderMeasured(): void {
        const m = measured;
        if (!m) return;
        measuredStatus(t('wa.period', 'Opt-in measurement {from} – {to} (UTC days)').replace('{from}', m.range.from).replace('{to}', m.range.to), false);
        el('lm-wa-coverage').textContent = t('wa.coverage', 'Only tab sessions whose visitor allowed measurement are counted ({n} in this period; data since {since}). Visitors who declined, never answered, send Global Privacy Control or Do Not Track, or block the request are not measured. These are not Cloudflare visits: the two populations are shown apart and never divided.')
            .replace('{n}', fmt(m.sessions)).replace('{since}', m.dataSince || '—') + (m.overflow > 0 ? ' ' + t('wa.overflow', '{n} counts did not fit the daily limit.').replace('{n}', fmt(m.overflow)) : '');
        const play = new Map(m.funnel.byCampaign.map((c) => [c.key, c.play]));
        const camps = m.campaigns;
        el('lm-wa-campaigns').innerHTML = camps.length ? camps.map((c) => '<tr><td>' + C.escape(c.code) + '</td><td>' + C.escape(c.label) + '</td><td class="lm-web-num">' + fmt(c.entries) +
            '</td><td class="lm-web-num">' + fmt(play.get(c.code) || 0) + '</td><td>' + C.escape(c.landings.map((l) => l.landing + ' ' + fmt(l.entries)).join(', ')) + '</td><td>' +
            (c.registered ? '<button type="button" class="btn" data-wa-delete="' + C.escape(c.code) + '">' + C.escape(t('wa.remove', 'Remove')) + '</button>' : '') + '</td></tr>').join('')
            : rowsHtml([], t('wa.noCampaigns', 'No campaign codes registered or measured yet.'), 6);
        el('lm-wa-sm').innerHTML = rowsHtml(m.sourceMedium.map((s) => [s.source, s.medium, s.entries]), t('noData', 'No data for this period.'), 3);
        const total = m.engagement.sessions;
        el('lm-wa-engagement').innerHTML = m.engagement.visible.map((v) => '<tr><td>' + C.escape(v.seconds >= 60 ? (v.seconds / 60) + ' min' : v.seconds + ' s') + '</td><td class="lm-web-num">' + fmt(v.sessions) +
            '</td><td class="lm-web-num">' + pctOf(v.sessions, total) + '</td><td>' + bar(Math.min(v.sessions, total), total) + '</td></tr>').join('');
        const o = m.funnel.overall;
        el('lm-wa-funnel').innerHTML = STAGES.map((s) => '<tr><td>' + C.escape(stageName(s)) + '</td><td class="lm-web-num">' + fmt(o[s]) + '</td><td class="lm-web-num">' +
            (s === 'entry' ? '—' : pctOf(o[s], o.entry)) + '</td><td>' + bar(Math.min(o[s], o.entry), o.entry) + '</td></tr>').join('');
        renderFunnelBy();
        const codes = field('lm-wa-bcode') as HTMLSelectElement, keep = codes.value;
        codes.innerHTML = m.registry.map((c) => '<option value="' + C.escape(c.code) + '">' + C.escape(c.code + (c.label ? ' – ' + c.label : '')) + '</option>').join('');
        if (keep) codes.value = keep;
        for (const [id, list] of [['lm-wa-source', m.sources], ['lm-wa-medium', m.mediums]] as const) {
            const sel = field(id) as HTMLSelectElement, was = sel.value;
            sel.innerHTML = list.map((v) => '<option value="' + C.escape(v) + '">' + C.escape(v) + '</option>').join('');
            if (was) sel.value = was;
        }
        buildLink();
    }
    function renderFunnelBy(): void {
        const m = measured;
        if (!m) return;
        const by = field('lm-wa-by').value as 'byCampaign' | 'byChannel' | 'byLanding';
        const rows = m.funnel[by] || [];
        el('lm-wa-by-table').innerHTML = rows.length ? rows.map((r) => '<tr><td>' + C.escape(r.key) + '</td>' + STAGES.map((s) => '<td class="lm-web-num">' + fmt(r[s]) +
            (s === 'entry' ? '' : ' <small>(' + pctOf(r[s], r.entry) + ')</small>') + '</td>').join('') + '</tr>').join('') : rowsHtml([], t('noData', 'No data for this period.'), 6);
    }
    function buildLink(): void {
        const code = field('lm-wa-bcode').value;
        const out = field('lm-wa-link') as HTMLInputElement;
        if (!code) { out.value = ''; return; }
        const u = new URL(field('lm-wa-landing').value, 'https://www.legendmod.ml');
        if ((field('lm-wa-ref') as HTMLInputElement).checked) u.searchParams.set('ref', code);
        else { u.searchParams.set('utm_source', field('lm-wa-source').value); u.searchParams.set('utm_medium', field('lm-wa-medium').value); u.searchParams.set('utm_campaign', code); }
        out.value = u.toString();
    }
    function registry(path: string, body: Record<string, string>): void {
        const opts: LmMonitorRequestOptions = { timeoutMs: 15000, post: JSON.stringify(body) };
        gate.apiFetch(API + path, opts).then((res) => gate.readJson(res, opts)).then((raw) => {
            const d = (raw || {}) as { ok?: boolean; error?: string };
            if (d.ok !== true) { measuredStatus(t('wa.registryError', 'The code was not saved: {error}').replace('{error}', String(d.error || '?')), true); return; }
            loadMeasured();
        }).catch((e: unknown) => {
            if (!(e instanceof Error && e.message === 'unauthorized')) measuredStatus(t('wa.notDeployed', 'The opt-in measurement service is not available on the server.'), true);
        });
    }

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
        loadMeasured();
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
        measured = null;
        ++measuredGeneration;
        for (const id of ['lm-wa-campaigns', 'lm-wa-sm', 'lm-wa-engagement', 'lm-wa-funnel', 'lm-wa-by-table']) el(id).replaceChildren();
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
        /* the opt-in measurement: its own population (measured tab sessions), its own period of UTC days */
        const m = measured;
        if (m) {
            const mp = m.range.from + '/' + m.range.to;
            for (const s of STAGES) add('measured_funnel', '', s, m.funnel.overall[s], 'measured_sessions', mp);
            for (const v of m.engagement.visible) add('measured_visible', String(v.seconds) + 's', 'sessions_at_least', v.sessions, 'measured_sessions', mp);
            for (const by of ['byCampaign', 'byChannel', 'byLanding'] as const) for (const row of m.funnel[by]) for (const s of STAGES) add('measured_' + by, row.key, s, row[s], 'measured_sessions', mp);
            for (const c of m.campaigns) for (const l of c.landings) add('measured_campaign_landing', c.code + ':' + l.landing, 'entries', l.entries, 'measured_sessions', mp);
        }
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
    el('lm-wa-by').addEventListener('change', renderFunnelBy);
    for (const id of ['lm-wa-bcode', 'lm-wa-source', 'lm-wa-medium', 'lm-wa-landing', 'lm-wa-ref']) el(id).addEventListener('change', buildLink);
    el('lm-wa-copy').addEventListener('click', () => { const v = (field('lm-wa-link') as HTMLInputElement).value; if (v && navigator.clipboard) navigator.clipboard.writeText(v).catch(() => undefined); });
    el('lm-wa-add').addEventListener('click', () => { registry('/wa/v1/admin/campaigns', { code: field('lm-wa-code').value.trim().toLowerCase(), label: field('lm-wa-label').value.trim() }); });
    el('lm-wa-campaigns').addEventListener('click', (e) => {
        const b = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-wa-delete]') : null;
        const code = b ? b.dataset['waDelete'] || '' : '';
        if (code && window.confirm(t('wa.confirmRemove', 'Remove the code {code} from the registry? Its past counts stay; new visits with it count as (unregistered).').replace('{code}', code))) registry('/wa/v1/admin/campaigns/delete', { code });
    });
    document.querySelectorAll<HTMLButtonElement>('[data-web-sort]').forEach((b) => b.addEventListener('click', () => {
        const k = b.dataset['webSort'];
        if (k === 'visits' || k === 'pageViews' || k === 'host') { sortKey = k; renderSources(); }
    }));
    if (window.LMi18n) LMi18n.onChange(() => { if (report) render(); if (measured) renderMeasured(); });
    customFields();
    if (gate.checkAuth()) load();
})();
