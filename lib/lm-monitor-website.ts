/* Monitor "Website" tab (#260): a simple acquisition dashboard for the owner. Who sends people (referring
 * sites by channel), where they arrive (landing pages) and how long they stay. Two independent reads behind the
 * monitor key (LMMonitorCommon gate):
 * - GET /history/website of the Monitor API: Cloudflare Web Analytics aggregates (server/lm-server/web-analytics.ts:
 *   it asks Cloudflare, caches 15 minutes and classifies the referring hosts);
 * - GET /wa/v1/admin/report of the opt-in intake (server/lm-server/web-events.ts): the visible time of the visitors
 *   who allowed measurement.
 * Each has its own errors: a failure clears only its own panels (old values are never shown as new). This page
 * never calls Cloudflare, never polls, and shows only aggregates. */
(function (): void {
    'use strict';
    const API = 'https://api.legendmod.ml';
    const C = LMMonitorCommon;
    type Channel = 'ai' | 'search' | 'social' | 'other' | 'direct' | 'internal';
    interface Source { host: string; channel: Channel; provider: string; visits: number; pageViews: number }
    interface Report {
        ok: boolean; configured: boolean; stale?: boolean; error?: string | null; message?: string;
        range: { name: string; from: string; to: string; days: number; timeZone: string };
        overview: { visits: number; internalVisits: number; notInTopSources?: number };
        channels: Record<Channel, number>;
        sources: Source[];
        pages: Array<{ host: string; path: string; visits: number; pageViews: number }>;
        /* WA-R07: the coverage of the bounded Cloudflare lists (web-analytics.ts buildReport) */
        sampling?: { sampled?: boolean };
        truncated?: { sources?: boolean; pages?: boolean };
    }
    interface Measured {
        ok: boolean; range: { from: string; to: string }; sessions: number;
        dataSince?: string | null;
        /* the counters of the period the intake could not keep (its daily key cap, web-events.ts) */
        overflow?: number;
        engagement: { sessions: number; visible: Array<{ seconds: number; sessions: number }> };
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
    /* whole seconds first, then minutes (119.6 s is "2 min", not "1 min 60 s"); down: a lower bound is never rounded up */
    function duration(seconds: number): string {
        const whole = Math.round(seconds);
        if (whole < 60) return whole + ' s';
        const m = Math.floor(whole / 60), s = whole - m * 60;
        return m + ' min' + (s ? ' ' + s + ' s' : '');
    }
    const span = (seconds: number): string => seconds >= 60 ? (seconds / 60) + ' min' : seconds + ' s';

    let report: Report | null = null;
    let measured: Measured | null = null;
    let generation = 0;
    let measuredGeneration = 0;
    let controller: AbortController | null = null;
    let measuredController: AbortController | null = null;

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
    let cfError = '', waError = '', waNote = '';
    function showErrors(): void { status([cfError, waError, waNote].filter(Boolean).join(' · '), !!(cfError || waError)); }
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

    /* ---- the opt-in measurement: time on site ---- */
    /* below this many opted-in visits in the period the time cards show "—": a number from a handful of people misleads */
    const MIN_TIME_SAMPLE = 20;
    function loadMeasured(): void {
        const mine = ++measuredGeneration;
        measuredController?.abort();
        measuredController = typeof AbortController === 'function' ? new AbortController() : null;
        const r = period();
        const opts: LmMonitorRequestOptions = { timeoutMs: 15000 };
        if (measuredController) opts.signal = measuredController.signal;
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
                if (mine !== measuredGeneration || (e instanceof Error && (e.name === 'AbortError' || e.message === 'unauthorized'))) return;
                measuredFailed();
            });
    }
    function measuredFailed(): void {
        measured = null;
        waNote = '';
        clearMeasured();
        waError = t('wa.notDeployed', 'The opt-in measurement service is not available on the server.');
        showErrors();
    }
    /* time on site from the visible-time marks of the opted-in sessions: sessions between two marks form a bucket;
     * the median is the bucket that holds the middle session, the average an estimate from the bucket middles.
     * WA-R05: the entries and the marks are counted by the UTC day they arrive, apart, so they are one nested
     * population only when every mark counts at most the sessions before it: otherwise (a mark above the entries
     * or above an earlier mark), and when no mark was seen at all (unfinished or missing marks look like short
     * visits), the cards show "—" (never clamped into a plausible number). Even nested daily totals are not one matched
     * cohort, so both cards are an aggregate estimate ("≈", sessions past the last mark at its edge, "30 min+"), never
     * a bound, and the line under them says so (review 7748073096). WA-R13: a period with counters the intake could
     * not keep (overflow) may miss marks, so its time is not known either: "—" */
    function timeOnSite(m: Measured): { average: string; median: string } | null {
        const total = m.engagement.sessions;
        if (!(total >= MIN_TIME_SAMPLE) || (m.overflow || 0) > 0) return null;
        const marks = m.engagement.visible.slice().sort((a, b) => a.seconds - b.seconds);
        const atLeast = [total];
        for (const v of marks) {
            const before = atLeast[atLeast.length - 1] ?? total;
            if (!(v.sessions >= 0) || v.sessions > before) return null;
            atLeast.push(v.sessions);
        }
        if (!marks.length || !((atLeast[1] ?? 0) > 0)) return null;
        const edges = [0].concat(marks.map((v) => v.seconds));
        let sum = 0, seen = 0, median = '';
        for (let i = 0; i < edges.length; i++) {
            const lo = edges[i] ?? 0, hi = edges[i + 1];
            const n = (atLeast[i] ?? 0) - (atLeast[i + 1] ?? 0);
            sum += n * (hi === undefined ? lo : (lo + hi) / 2);
            seen += n;
            if (!median && seen * 2 >= total) median = hi === undefined ? span(lo) + '+' : lo ? span(lo) + ' – ' + span(hi) : '< ' + span(hi);
        }
        return { average: '≈ ' + duration(sum / total), median: median || '—' };
    }
    function clearMeasured(): void {
        for (const id of ['lm-web-avg', 'lm-web-median']) el(id).textContent = '—';
        for (const id of ['lm-web-avg-sub', 'lm-web-median-sub']) el(id).textContent = '';
    }
    function renderMeasured(): void {
        const m = measured;
        if (!m) return;
        const partial = typeof m.dataSince === 'string' && !!m.dataSince && m.dataSince > m.range.from;
        const noHistory = m.dataSince === null;
        /* WA-R14: dataSince is the earliest stored UTC day (not proof all later days are complete).
         * Qualify estimates and zero/empty states whenever the period extends earlier or no days are stored. */
        waNote = noHistory
            ? t('noRecordedHistory', 'No recorded opt-in history yet.')
            : partial
                ? t('historyFromStatus', 'Opt-in history recorded from {date}; earlier days have no stored record.').replace('{date}', String(m.dataSince))
                : '';
        const time = timeOnSite(m);
        if (!time) {
            clearMeasured();
            if (m.dataSince !== undefined) {
                let sub = '';
                if (noHistory) sub = t('noRecordedHistory', 'No recorded opt-in history yet.');
                else if (partial) {
                    if ((m.overflow || 0) > 0) sub = t('overflowPartial', 'unavailable (counter cap reached); recorded from {date}').replace('{date}', String(m.dataSince));
                    else if (m.engagement.sessions === 0) sub = t('zeroPartial', '0 opted-in entries; recorded from {date}').replace('{date}', String(m.dataSince));
                    else if (m.engagement.sessions < MIN_TIME_SAMPLE) sub = t('fewPartial', 'under 20 opted-in entries ({n}); recorded from {date}').replace('{n}', fmt(m.engagement.sessions)).replace('{date}', String(m.dataSince));
                    else sub = t('recordedFromShort', 'recorded from {date} (earliest stored day; earlier days unrecorded)').replace('{date}', String(m.dataSince));
                } else if (m.engagement.sessions === 0) {
                    sub = t('zeroVerified', '0 opted-in entries recorded in period');
                }
                if (sub) {
                    el('lm-web-avg-sub').textContent = sub;
                    el('lm-web-median-sub').textContent = sub;
                }
            }
            return;
        }
        const fromBase = t('fromVisitors', 'estimate from daily totals ({n} opted-in entries)').replace('{n}', fmt(m.engagement.sessions));
        const from = partial
            ? fromBase + ' · ' + t('recordedFromShort', 'recorded from {date} (earliest stored day; earlier days unrecorded)').replace('{date}', String(m.dataSince))
            : fromBase;
        el('lm-web-avg').textContent = time.average;
        el('lm-web-median').textContent = time.median;
        el('lm-web-avg-sub').textContent = from;
        el('lm-web-median-sub').textContent = from;
    }

    /* ---- Cloudflare: visits, who sends people, landing pages ---- */
    function load(): void {
        if (!gate.isAuthorized()) return;
        const mine = ++generation;
        controller?.abort();
        controller = typeof AbortController === 'function' ? new AbortController() : null;
        cfError = waError = waNote = '';
        /* WA-R06: the panels of the period shown before are emptied at once: until each answer arrives they show "—",
         * never another period's values under this one */
        report = null;
        measured = null;
        clearReport();
        clearMeasured();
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
        measuredController?.abort();
        controller = null;
        measuredController = null;
        report = null;
        measured = null;
        cfError = waError = waNote = '';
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
        /* WA-R07: a sampled answer is an estimate (≈); visits whose referring site is past the bounded top list are a
         * row of their own and count in the shares, so the listed channels never add up to 100% alone; a cut page
         * list says so in one line. WA-R08: the site and landing counts of a sampled answer carry the same ≈, the row past
         * the top list shows whenever it has visits (also with no listed channel), and a cut page list says so also when
         * no page row is left */
        const approx = r.sampling && r.sampling.sampled ? '≈ ' : '';
        el('lm-web-visits').textContent = approx + fmt(r.overview.visits);
        const unlisted = Math.max(0, Number(r.overview.notInTopSources) || 0);
        const acquisition = CHANNELS.reduce((s, c) => s + (r.channels[c] || 0), 0) + unlisted;
        const rows: string[] = [];
        for (const c of CHANNELS) {
            const total = r.channels[c] || 0;
            if (!total) continue;
            rows.push('<tr class="lm-web-group"><th scope="rowgroup">' + C.escape(channelName(c)) + '</th><td class="lm-web-num">' + approx + fmt(total) + '</td><td class="lm-web-num">' + share(total, acquisition) + '</td></tr>');
            const hosts = r.sources.filter((s) => s.channel === c && s.host).sort((a, b) => b.visits - a.visits).slice(0, HOSTS_PER_CHANNEL);
            /* the share only on the channel rows, so the column adds up to 100% once */
            for (const s of hosts) rows.push('<tr><td class="lm-web-host">' + C.escape(c === 'ai' && s.provider ? s.provider + ' · ' + s.host : s.host) + '</td><td class="lm-web-num">' + approx + fmt(s.visits) + '</td><td></td></tr>');
        }
        if (unlisted) rows.push('<tr class="lm-web-group"><th scope="rowgroup">' + C.escape(t('notListed', 'Not in the top list')) + '</th><td class="lm-web-num">' + approx + fmt(unlisted) + '</td><td class="lm-web-num">' + share(unlisted, acquisition) + '</td></tr>');
        el('lm-web-sources').innerHTML = rows.length ? rows.join('') : emptyRow(none, 3);
        const pages = landings(r);
        const partial = r.truncated && r.truncated.pages ? emptyRow(t('partialPages', 'Partial: only the most viewed pages were checked.'), 2) : '';
        el('lm-web-pages').innerHTML = (pages.length ? pages.map((p) => '<tr><td>' + C.escape(p.path) + '</td><td class="lm-web-num">' + approx + fmt(p.visits) + '</td></tr>').join('') : partial ? '' : emptyRow(none, 2)) + partial;
    }

    const gate = C.createGate({
        kind: 'history', validationUrl: API + '/history/stats', expectedUsername: 'Jan',
        onAuthorized: () => { load(); }, onUnauthorized: clear
    });
    gate.bind();
    el('lm-web-range').addEventListener('change', () => { load(); });
    if (window.LMi18n) LMi18n.onChange(() => { if (report) render(); if (measured) { renderMeasured(); showErrors(); } });
    if (gate.checkAuth()) load();
})();