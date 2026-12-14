/* Monitor "Website" tab (#260): a simple acquisition dashboard for the owner. Who sends people (referring
 * sites by channel), how they find us (campaign links), where they arrive (landing pages), how long they stay
 * and how many go on to play. Two independent reads behind the monitor key (LMMonitorCommon gate):
 * - GET /history/website of the Monitor API: Cloudflare Web Analytics aggregates (server/lm-server/web-analytics.ts:
 *   it asks Cloudflare, caches 15 minutes and classifies the referring hosts);
 * - GET /wa/v1/admin/report of the opt-in intake (server/lm-server/web-events.ts): campaigns, visible time and
 *   first play of the visitors who allowed measurement.
 * Each has its own errors: a failure clears only its own panels (old values are never shown as new). This page
 * never calls Cloudflare, never polls, and shows only aggregates; the CSV holds the same aggregates. */
(function (): void {
    'use strict';
    const API = 'https://api.legendmod.ml';
    const C = LMMonitorCommon;
    type Channel = 'ai' | 'search' | 'social' | 'other' | 'direct' | 'internal';
    interface Source { host: string; channel: Channel; provider: string; visits: number; pageViews: number }
    interface Report {
        ok: boolean; configured: boolean; stale?: boolean; error?: string | null; message?: string;
        range: { name: string; from: string; to: string; days: number; timeZone: string };
        overview: { visits: number; internalVisits: number };
        channels: Record<Channel, number>;
        sources: Source[];
        pages: Array<{ host: string; path: string; visits: number; pageViews: number }>;
    }
    type Stages = { entry: number; ready: number; play: number; p5: number; p15: number };
    interface Campaign { code: string; label: string; registered: boolean; entries: number }
    interface Measured {
        ok: boolean; range: { from: string; to: string }; sessions: number;
        engagement: { sessions: number; visible: Array<{ seconds: number; sessions: number }> };
        funnel: { overall: Stages; byCampaign: Array<Stages & { key: string }> };
        campaigns: Campaign[];
        registry: Array<{ code: string; label: string; created: string }>; sources: string[]; mediums: string[];
    }
    /* the channels of "Who sends people", in this order; own pages are not a source */
    const CHANNELS: ReadonlyArray<Exclude<Channel, 'internal'>> = ['search', 'ai', 'social', 'other', 'direct'];
    const HOSTS_PER_CHANNEL = 10;
    const LANDING_ROWS = 10;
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
    function duration(seconds: number): string {
        if (seconds < 60) return Math.round(seconds) + ' s';
        const m = Math.floor(seconds / 60), s = Math.round(seconds - m * 60);
        return m + ' min' + (s ? ' ' + s + ' s' : '');
    }
    const span = (seconds: number): string => seconds >= 60 ? (seconds / 60) + ' min' : seconds + ' s';

    let report: Report | null = null;
    let measured: Measured | null = null;
    let generation = 0;
    let measuredGeneration = 0;
    let controller: AbortController | null = null;

    const day = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
    /* the period as UTC days (the same days Cloudflare's range names cover) */
    function period(): { name: string; from: string; to: string } {
        const name = field('lm-web-range').value, now = Date.now(), d = 86400000;
        const n = name === '90d' ? 90 : name === '30d' ? 30 : name === '7d' ? 7 : 1;
        return { name, from: day(now - (n - 1) * d), to: day(now) };
    }
    function status(text: string, warn: boolean): void {
        const s = el('lm-web-status');
        s.textContent = text;
        s.classList.toggle('lm-web-warn', warn);
    }
    let cfError = '', waError = '';
    function showErrors(): void { status([cfError, waError].filter(Boolean).join(' · '), !!(cfError || waError)); }
    function errorText(code: string): string {
        const known: Record<string, string> = {
            'not-configured': t('err.notConfigured', 'Cloudflare analytics is not configured on the server yet (read-only token missing). Nothing else is affected.'),
            'unauthorized': t('err.unauthorized', 'Cloudflare refused the read-only token.'),
            'rate-limited': t('err.rateLimited', 'Too many Cloudflare requests: try again in a few minutes.'),
            'timeout': t('err.timeout', 'Cloudflare did not answer in time.'),
            'unreachable': t('err.unreachable', 'Cloudflare could not be reached.'),
            'not-deployed': t('err.notDeployed', 'The Website analytics service is not available on the server.')
        };
        return known[code] || t('err.upstream', 'Cloudflare answered with an error.');
    }

    /* ---- the opt-in measurement: campaigns, time on site, first play ---- */
    function loadMeasured(): void {
        const mine = ++measuredGeneration;
        const r = period();
        const opts: LmMonitorRequestOptions = { timeoutMs: 15000 };
        gate.apiFetch(API + '/wa/v1/admin/report?from=' + encodeURIComponent(r.from) + '&to=' + encodeURIComponent(r.to), opts)
            .then((res) => res.status === 404 || res.status === 502 || res.status === 503 ? null : gate.readJson(res, opts))
            .then((raw) => {
                if (mine !== measuredGeneration) return;
                const data = raw as Measured | null;
                if (!data || data.ok !== true) { measuredFailed(); return; }
                measured = data;
                waError = '';
                renderMeasured();
                showErrors();
            }).catch((e: unknown) => {
                if (mine !== measuredGeneration || (e instanceof Error && e.message === 'unauthorized')) return;
                measuredFailed();
            });
    }
    function measuredFailed(): void {
        measured = null;
        clearMeasured();
        waError = t('wa.notDeployed', 'The opt-in measurement service is not available on the server.');
        showErrors();
    }
    /* time on site from the visible-time marks of the opted-in sessions: sessions between two marks form a bucket;
     * the median is the bucket that holds the middle session, the average an estimate from the bucket middles */
    function timeOnSite(m: Measured): { average: string; median: string } {
        const total = m.engagement.sessions;
        if (!(total > 0)) return { average: '—', median: '—' };
        const marks = m.engagement.visible.slice().sort((a, b) => a.seconds - b.seconds);
        const edges = [0].concat(marks.map((v) => v.seconds));
        const atLeast = [total];
        for (const v of marks) atLeast.push(Math.min(v.sessions, atLeast[atLeast.length - 1] ?? total));
        let sum = 0, seen = 0, median = '';
        for (let i = 0; i < edges.length; i++) {
            const lo = edges[i] ?? 0, hi = edges[i + 1];
            const n = (atLeast[i] ?? 0) - (atLeast[i + 1] ?? 0);
            sum += n * (hi === undefined ? lo : (lo + hi) / 2);
            seen += n;
            if (!median && seen * 2 >= total) median = hi === undefined ? '≥ ' + span(lo) : lo ? span(lo) + ' – ' + span(hi) : '< ' + span(hi);
        }
        return { average: '≈ ' + duration(sum / total), median: median || '—' };
    }
    function clearMeasured(): void {
        for (const id of ['lm-web-avg', 'lm-web-median', 'lm-web-played']) el(id).textContent = '—';
        el('lm-web-played-sub').textContent = '';
        el('lm-wa-campaigns').replaceChildren();
    }
    function renderMeasured(): void {
        const m = measured;
        if (!m) return;
        const time = timeOnSite(m);
        el('lm-web-avg').textContent = time.average;
        el('lm-web-median').textContent = time.median;
        el('lm-web-played').textContent = fmt(m.funnel.overall.play);
        el('lm-web-played-sub').textContent = t('playedOf', 'of {n} opted-in visits').replace('{n}', fmt(m.sessions));
        const play = new Map(m.funnel.byCampaign.map((c) => [c.key, c.play]));
        const camps = m.campaigns.filter((c) => c.code !== '(none)');
        el('lm-wa-campaigns').innerHTML = camps.length ? camps.map((c) => '<tr><td>' + C.escape(c.code) + (c.label ? ' <small>' + C.escape(c.label) + '</small>' : '') +
            '</td><td class="lm-web-num">' + fmt(c.entries) + '</td><td class="lm-web-num">' + fmt(play.get(c.code) || 0) + '</td><td>' +
            (c.registered ? '<button type="button" class="btn lm-web-small" data-wa-delete="' + C.escape(c.code) + '">' + C.escape(t('wa.remove', 'Remove')) + '</button>' : '') + '</td></tr>').join('')
            : emptyRow(t('wa.noCampaigns', 'No campaign codes registered or measured yet.'), 4);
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
            if (d.ok !== true) { status(t('wa.registryError', 'The code was not saved: {error}').replace('{error}', String(d.error || '?')), true); return; }
            loadMeasured();
        }).catch((e: unknown) => {
            if (!(e instanceof Error && e.message === 'unauthorized')) status(t('wa.notDeployed', 'The opt-in measurement service is not available on the server.'), true);
        });
    }

    /* ---- Cloudflare: visits, who sends people, landing pages ---- */
    function load(): void {
        if (!gate.isAuthorized()) return;
        const mine = ++generation;
        controller?.abort();
        controller = typeof AbortController === 'function' ? new AbortController() : null;
        cfError = waError = '';
        status(t('loading', 'Loading…'), false);
        loadMeasured();
        const opts: LmMonitorRequestOptions = { timeoutMs: 25000 };
        if (controller) opts.signal = controller.signal;
        gate.apiFetch(API + '/history/website?range=' + encodeURIComponent(period().name), opts).then((r) => {
            if (r.status === 404) return { ok: false, configured: true, error: 'not-deployed' } as unknown;
            return gate.readJson(r, opts);
        }).then((raw) => {
            if (mine !== generation) return;
            const data = raw as Report;
            if (!data || data.ok !== true) { reportFailed(String(((raw || {}) as { error?: string }).error || '')); return; }
            report = data;
            cfError = data.stale ? t('stale', 'STALE: the last good answer is shown') : '';
            render();
            showErrors();
        }).catch((e: unknown) => {
            if (mine !== generation || (e instanceof Error && (e.name === 'AbortError' || e.message === 'unauthorized'))) return;
            reportFailed(e instanceof Error && e.name === 'TimeoutError' ? 'timeout' : 'not-deployed');
        });
    }
    function reportFailed(code: string): void {
        report = null;
        clearReport();
        cfError = errorText(code);
        showErrors();
    }
    function clearReport(): void {
        el('lm-web-visits').textContent = '—';
        for (const id of ['lm-web-sources', 'lm-web-pages']) el(id).replaceChildren();
    }
    function clear(): void {
        ++generation;
        ++measuredGeneration;
        controller?.abort();
        report = null;
        measured = null;
        cfError = waError = '';
        clearReport();
        clearMeasured();
        status('', false);
    }
    function emptyRow(text: string, cols: number): string { return '<tr><td colspan="' + cols + '" class="lm-web-empty">' + C.escape(text) + '</td></tr>'; }
    /* the landing pages: Cloudflare's entries (visits) per path, both host names together */
    function landings(r: Report): Array<{ path: string; visits: number }> {
        const by = new Map<string, number>();
        for (const p of r.pages) by.set(p.path, (by.get(p.path) || 0) + p.visits);
        return Array.from(by, ([path, visits]) => ({ path, visits })).filter((p) => p.visits > 0)
            .sort((a, b) => b.visits - a.visits || a.path.localeCompare(b.path)).slice(0, LANDING_ROWS);
    }
    function render(): void {
        const r = report;
        if (!r) return;
        const none = t('noData', 'No data for this period.');
        el('lm-web-visits').textContent = fmt(r.overview.visits);
        const acquisition = CHANNELS.reduce((s, c) => s + (r.channels[c] || 0), 0);
        const rows: string[] = [];
        for (const c of CHANNELS) {
            const total = r.channels[c] || 0;
            if (!total) continue;
            rows.push('<tr class="lm-web-group"><th scope="rowgroup">' + C.escape(channelName(c)) + '</th><td class="lm-web-num">' + fmt(total) + '</td><td class="lm-web-num">' + share(total, acquisition) + '</td></tr>');
            const hosts = r.sources.filter((s) => s.channel === c && s.host).sort((a, b) => b.visits - a.visits).slice(0, HOSTS_PER_CHANNEL);
            for (const s of hosts) rows.push('<tr><td class="lm-web-host">' + C.escape(c === 'ai' && s.provider ? s.provider + ' · ' + s.host : s.host) + '</td><td class="lm-web-num">' + fmt(s.visits) +
                '</td><td class="lm-web-num">' + share(s.visits, acquisition) + '</td></tr>');
        }
        el('lm-web-sources').innerHTML = rows.length ? rows.join('') : emptyRow(none, 3);
        const pages = landings(r);
        el('lm-web-pages').innerHTML = pages.length ? pages.map((p) => '<tr><td>' + C.escape(p.path) + '</td><td class="lm-web-num">' + fmt(p.visits) + '</td></tr>').join('') : emptyRow(none, 2);
    }
    /* what the page shows, as long-format CSV (dataset, period, dimension, metric, value), spreadsheet-safe */
    function csv(): string {
        const rows: Array<Array<string | number | null>> = [['dataset', 'period_utc', 'dimension', 'metric', 'value']];
        const r = report, m = measured;
        if (r) {
            const at = r.range.from.slice(0, 10) + '/' + r.range.to.slice(0, 10);
            rows.push(['visits', at, '', 'visits', r.overview.visits]);
            for (const c of CHANNELS) {
                rows.push(['source_channel', at, c, 'visits', r.channels[c] || 0]);
                for (const s of r.sources) if (s.channel === c && s.host) rows.push(['source', at, c + ':' + s.host, 'visits', s.visits]);
            }
            for (const p of landings(r)) rows.push(['landing_page', at, p.path, 'visits', p.visits]);
        }
        if (m) {
            const at = m.range.from + '/' + m.range.to;
            rows.push(['opted_in', at, '', 'visits', m.sessions]);
            rows.push(['opted_in', at, '', 'started_playing', m.funnel.overall.play]);
            for (const v of m.engagement.visible) rows.push(['opted_in_time_on_site', at, 'at_least_' + v.seconds + 's', 'visits', v.sessions]);
            const play = new Map(m.funnel.byCampaign.map((c) => [c.key, c.play]));
            for (const c of m.campaigns) if (c.code !== '(none)') { rows.push(['campaign', at, c.code, 'visits', c.entries]); rows.push(['campaign', at, c.code, 'started_playing', play.get(c.code) || 0]); }
        }
        return rows.map((row) => row.map(C.csvCell).join(',')).join('\r\n') + '\r\n';
    }
    function exportCsv(): void {
        if (!report && !measured) return;
        /* named after the period of the data in it, not the select (a new period may still be loading) */
        const p = report ? { from: report.range.from.slice(0, 10), to: report.range.to.slice(0, 10) } : measured ? measured.range : period();
        const blob = new Blob(['﻿' + csv()], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'legendmod-website-' + p.from + '-' + p.to + '.csv';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    const gate = C.createGate({
        kind: 'history', validationUrl: API + '/history/stats', expectedUsername: 'Jan',
        onAuthorized: () => { load(); }, onUnauthorized: clear
    });
    gate.bind();
    el('lm-web-range').addEventListener('change', () => { load(); });
    el('lm-web-csv').addEventListener('click', exportCsv);
    for (const id of ['lm-wa-bcode', 'lm-wa-source', 'lm-wa-medium', 'lm-wa-landing', 'lm-wa-ref']) el(id).addEventListener('change', buildLink);
    el('lm-wa-copy').addEventListener('click', () => { const v = (field('lm-wa-link') as HTMLInputElement).value; if (v && navigator.clipboard) navigator.clipboard.writeText(v).catch(() => undefined); });
    el('lm-wa-add').addEventListener('click', () => { registry('/wa/v1/admin/campaigns', { code: field('lm-wa-code').value.trim().toLowerCase(), label: field('lm-wa-label').value.trim() }); });
    el('lm-wa-campaigns').addEventListener('click', (e) => {
        const b = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-wa-delete]') : null;
        const code = b ? b.dataset['waDelete'] || '' : '';
        if (code && window.confirm(t('wa.confirmRemove', 'Remove the code {code} from the registry? Its past counts stay; new visits with it count as (unregistered).').replace('{code}', code))) registry('/wa/v1/admin/campaigns/delete', { code });
    });
    if (window.LMi18n) LMi18n.onChange(() => { if (report) render(); if (measured) renderMeasured(); });
    if (gate.checkAuth()) load();
})();
