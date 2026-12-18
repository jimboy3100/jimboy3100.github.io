/* #260 Website & Acquisition Analytics, offline (mock Cloudflare GraphQL fixtures, no network, about a second):
 *  1. lib/lm-web-analytics.js: one Cloudflare beacon per eligible document; none on other hosts, the Monitor,
 *     with Global Privacy Control / Do Not Track or inside a same-origin frame whose parent has it;
 *  2. server/lm-server/web-analytics.js: the source classifier (AI providers, search, social, other, direct,
 *     own pages; host boundaries and aliases), the allowlisted parameters, the report built from a fixture,
 *     cache, coalescing, the upstream budget, stale-while-error, not configured, and no credential in any answer;
 *  3. server.ts serves /history/website only behind the monitor key check;
 *  4. the Monitor Website page: CSV cells are spreadsheet-safe (LMMonitorCommon.csvCell);
 *  5. Stage B in the browser (lib/lm-web-analytics.js, fake DOM, storage, timers and LMEvents): no popup notice shown,
 *     nothing sent or stored before opt-in via privacy.html, campaign capture, visible-time marks, sessions and the 30 minute
 *     boundary, the funnel from the authoritative lifecycle (live only, once per session), blocked requests;
 *  6. Stage B intake (server/lm-server/web-events.js): strict schema, registry, aggregates without identifiers,
 *     report denominators, rate limits, daily key bound, retention, admin key;
 *  7. the Monitor Website tab (lib/lm-monitor-website.js, fake DOM and API): visits, time on site (at least 20
 *     opted-in visits), who sends people by channel (no own pages), top landing pages, independent failures.
 * Run: node developers/tests/webanalytics.js */
'use strict';
import fs = require('fs');
import vm = require('vm');
import path = require('path');

const root = path.resolve(__dirname, '../..');
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');
let failed = 0, passed = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
    if (ok) { passed++; console.log('PASS ' + name); }
    else { failed++; console.log('FAIL ' + name + (detail === undefined ? '' : '\n     ' + JSON.stringify(detail).slice(0, 1500))); }
}

/* ---- 1. the beacon loader ---- */
interface FakeScript { tag: string; src: string; defer: boolean; attrs: Record<string, string>; setAttribute(n: string, v: string): void }
function beaconRun(opts: { host: string; path?: string; protocol?: string; gpc?: boolean; dnt?: string; parent?: 'none' | 'same-with' | 'same-without' | 'cross'; runs?: number }): FakeScript[] {
    const added: FakeScript[] = [];
    const doc = {
        head: { appendChild(s: FakeScript) { added.push(s); return s; } },
        documentElement: {},
        querySelector(sel: string) { return sel === 'script[data-cf-beacon]' && added.some((s) => 'data-cf-beacon' in s.attrs) ? added[0] : null; },
        createElement(tag: string): FakeScript {
            return { tag, src: '', defer: false, attrs: {}, setAttribute(n: string, v: string) { this.attrs[n] = v; } };
        }
    };
    const win: Record<string, unknown> = {
        location: { protocol: opts.protocol || 'https:', hostname: opts.host, pathname: opts.path || '/' },
        navigator: { globalPrivacyControl: !!opts.gpc, doNotTrack: opts.dnt || null }
    };
    const parent = opts.parent || 'none';
    if (parent === 'none') win['parent'] = win;
    else if (parent === 'cross') win['parent'] = { get document(): never { throw new Error('SecurityError'); } };
    else win['parent'] = { document: { querySelector: () => (parent === 'same-with' ? {} : null) } };
    const src = read('lib/lm-web-analytics.js');
    const ctx = vm.createContext({ window: win, document: doc, JSON });
    for (let i = 0; i < (opts.runs || 1); i++) vm.runInContext(src, ctx);
    return added;
}
{
    const tagOf = /var TOKEN = '([0-9a-f]{32})';/.exec(read('lib/lm-web-analytics.ts'));
    const token = tagOf ? tagOf[1] : '';
    const one = beaconRun({ host: 'www.legendmod.ml', path: '/play.html' });
    const s = one[0];
    check('beacon: www.legendmod.ml gets exactly one async Cloudflare beacon with the public site token',
        one.length === 1 && !!s && s.tag === 'script' && s.src === 'https://static.cloudflareinsights.com/beacon.min.js' && s.defer === true &&
        s.attrs['data-cf-beacon'] === JSON.stringify({ token }) && token === '52e08ca10e504c7ca230e8d22c6561f1', one);
    check('beacon: loading the loader twice still adds one beacon', beaconRun({ host: 'www.legendmod.ml', runs: 2 }).length === 1);
    check('beacon: the apex legendmod.ml counts too', beaconRun({ host: 'legendmod.ml' }).length === 1);
    for (const host of ['jimboy3100.github.io', 'agar.io', 'expanding.land', 'localhost', '127.0.0.1', 'legendmod.ml.evil.example', 'notlegendmod.ml.example'])
        check('beacon: none on ' + host, beaconRun({ host }).length === 0);
    check('beacon: none on file:', beaconRun({ host: 'www.legendmod.ml', protocol: 'file:' }).length === 0);
    check('beacon: none on the Monitor', beaconRun({ host: 'www.legendmod.ml', path: '/monitor/website.html' }).length === 0);
    check('beacon: none with Global Privacy Control', beaconRun({ host: 'www.legendmod.ml', gpc: true }).length === 0);
    check('beacon: none with Do Not Track', beaconRun({ host: 'www.legendmod.ml', dnt: '1' }).length === 0);
    check('beacon: none in a same-origin frame whose parent has it', beaconRun({ host: 'www.legendmod.ml', parent: 'same-with' }).length === 0);
    check('beacon: one in a same-origin frame whose parent has none', beaconRun({ host: 'www.legendmod.ml', parent: 'same-without' }).length === 1);
    check('beacon: one in a cross-origin frame (Expanding Land wraps play.html)', beaconRun({ host: 'www.legendmod.ml', parent: 'cross' }).length === 1);
    /* pages: each eligible page loads the loader once; Monitor, test and redirect pages do not */
    const pages = ['index.html', 'play.html', 'privacy.html', 'skins/index.html', 'nicks/index.html', 'changelog.html', 'LMmobile/index.html', 'tools/delta-legendmod-converter/index.html', 'releases/v3709.html'];
    const counts = pages.map((p) => (read(p).match(/lib\/lm-web-analytics\.js/g) || []).length);
    check('pages: each public entry page loads lib/lm-web-analytics.js once', counts.every((n) => n === 1), Object.fromEntries(pages.map((p, i) => [p, counts[i]])));
    const excluded = ['monitor/index.html', 'monitor/history.html', 'monitor/website.html', 'faq.html', 'Lc/auth/discord/relay.html', 'LMexpress/engine/captcha.html'];
    check('pages: Monitor, voice rooms, redirects, OAuth relay and captcha frames do not load it', excluded.every((p) => !/lm-web-analytics|cloudflareinsights/.test(read(p))));
    check('play.html: the loader is deferred and optional (the agar.io loaders never wait for it)',
        /<script src="https:\/\/www\.legendmod\.ml\/lib\/lm-web-analytics\.js" defer data-optional><\/script>/.test(read('play.html')));
    check('pages: no page carries a static Cloudflare beacon (one owner)', !/static\.cloudflareinsights\.com/.test(read('index.html') + read('play.html')));
}

/* ---- 2. the adapter ---- */
type QueryLike = { get(name: string): string | null };
interface Answer { status: number; body: Record<string, unknown> }
interface WebAnalyticsMod {
    classifySource(raw: unknown): { channel: string; provider: string; host: string };
    parseParams(q: QueryLike, now: number): { ok: boolean; error?: string; params?: Record<string, unknown> };
    parseEnvFile(text: string): Record<string, string>;
    pct(cur: number, prior: number | null): number | null;
    QUERY: string;
    QUERY_COMPARE: string;
    CACHE_TTL_MS: number;
    createWebAnalytics(opts: Record<string, unknown>): { handle(q: QueryLike): Promise<Answer>; _cacheSize(): number; _inflight(): number };
}
const wa = require(path.join(root, 'server/lm-server/web-analytics.js')) as WebAnalyticsMod;
const q = (o: Record<string, string>): QueryLike => ({ get: (n: string) => (Object.prototype.hasOwnProperty.call(o, n) ? o[n] ?? null : null) });
{
    const cases: Array<[string | null, string, string]> = [
        ['chatgpt.com', 'ai', 'ChatGPT'], ['www.chatgpt.com', 'ai', 'ChatGPT'], ['chat.openai.com', 'ai', 'ChatGPT'],
        ['gemini.google.com', 'ai', 'Gemini'], ['claude.ai', 'ai', 'Claude'], ['www.perplexity.ai', 'ai', 'Perplexity'],
        ['copilot.microsoft.com', 'ai', 'Copilot'], ['grok.com', 'ai', 'Grok'], ['chat.deepseek.com', 'ai', 'DeepSeek'],
        ['www.google.com', 'search', 'Google'], ['google.co.uk', 'search', 'Google'], ['www.google.gr', 'search', 'Google'],
        ['www.bing.com', 'search', 'Bing'], ['duckduckgo.com', 'search', 'DuckDuckGo'], ['search.brave.com', 'search', 'Brave Search'],
        ['yandex.ru', 'search', 'Yandex'], ['search.yahoo.com', 'search', 'Yahoo'],
        ['discord.com', 'social', 'Discord'], ['m.youtube.com', 'social', 'YouTube'], ['youtu.be', 'social', 'YouTube'],
        ['old.reddit.com', 'social', 'Reddit'], ['t.co', 'social', 'X/Twitter'], ['l.facebook.com', 'social', 'Facebook'],
        ['agar.io', 'other', 'agar.io'], ['github.com', 'other', 'github.com'], ['www.example.org', 'other', 'example.org'],
        ['notchatgpt.com', 'other', 'notchatgpt.com'], ['chatgpt.com.evil.example', 'other', 'chatgpt.com.evil.example'],
        ['mail.google.com', 'other', 'mail.google.com'], ['xclaude.ai', 'other', 'xclaude.ai'], ['bing.com.example', 'other', 'bing.com.example'],
        ['WWW.LegendMod.ML:443', 'internal', 'Legend Mod (own pages)'], ['legendmod.ml.', 'internal', 'Legend Mod (own pages)'],
        ['jimboy3100.github.io', 'internal', 'Legend Mod (own pages)'],
        ['', 'direct', 'Direct / unknown'], [null, 'direct', 'Direct / unknown'], ['bad host!', 'direct', 'Direct / unknown'], ['a..b', 'direct', 'Direct / unknown']
    ];
    const wrong = cases.map(([h, ch, pr]) => ({ h, want: ch + ' ' + pr, got: wa.classifySource(h) }))
        .filter((c) => c.got.channel + ' ' + c.got.provider !== c.want);
    check('classifier: AI providers, search, social, other, direct and own hosts with exact host boundaries (' + cases.length + ' cases)', wrong.length === 0, wrong);
    check('classifier: ordinary Google and Bing are search, never Gemini or Copilot',
        wa.classifySource('www.google.com').channel === 'search' && wa.classifySource('www.bing.com').provider === 'Bing');
}
{
    const now = Date.parse('2026-12-14T12:00:00Z');
    const ok = (o: Record<string, string>) => wa.parseParams(q(o), now);
    const seven = ok({});
    check('params: default 7 days UTC ending now, prior period of the same length',
        seven.ok && seven.params?.['from'] === '2026-12-08T00:00:00Z' && seven.params?.['to'] === '2026-12-14T12:00:00Z' &&
        seven.params?.['priorTo'] === '2026-12-08T00:00:00Z' && seven.params?.['days'] === 7, seven);
    const y = ok({ range: 'yesterday' });
    check('params: yesterday is one closed UTC day', y.ok && y.params?.['from'] === '2026-12-13T00:00:00Z' && y.params?.['to'] === '2026-12-14T00:00:00Z');
    const bad: Array<Record<string, string>> = [
        { range: 'all' }, { range: 'custom' }, { range: 'custom', from: '2026-12-10', to: '2026-12-01' },
        { range: 'custom', from: '2026-01-01', to: '2026-02-01' }, { range: 'custom', from: '2026-08-01', to: '2026-12-01' },
        { country: 'GRC' }, { device: 'fridge' }, { host: 'evil.example' }, { path: 'play.html' }, { path: '/a?b=1' }, { path: '/a"}' }
    ];
    const accepted = bad.filter((o) => ok(o).ok);
    check('params: unknown ranges, too old or too long ranges and bad filters are refused', accepted.length === 0, accepted);
    const f = ok({ range: 'custom', from: '2026-12-01', to: '2026-12-07', country: 'gr', device: 'Mobile', host: 'www.legendmod.ml', path: '/play.html', compare: '1' });
    check('params: a custom range with filters', f.ok && f.params?.['days'] === 7 && f.params?.['country'] === 'GR' && f.params?.['device'] === 'mobile' && f.params?.['compare'] === true, f);
    check('percent change: no division by zero', wa.pct(10, 0) === null && wa.pct(10, null) === null && wa.pct(15, 10) === 50 && wa.pct(5, 10) === -50);
    const env = wa.parseEnvFile('# comment\nexport CF_ANALYTICS_TOKEN="abc"\nCF_ACCOUNT_ID = \'def\'\nOTHER=1\n');
    check('env file: the two keys only, quotes and export removed', env['CF_ANALYTICS_TOKEN'] === 'abc' && env['CF_ACCOUNT_ID'] === 'def' && Object.keys(env).length === 2, env);
}

/* the mock Cloudflare answer */
const TOKEN = 'TESTtoken_0123456789abcdefghijklmnop';
const ACCOUNT = '0123456789abcdef0123456789abcdef';
const g = (count: number, visits: number, dimensions?: Record<string, string>) => (dimensions ? { count, sum: { visits }, dimensions } : { count, sum: { visits } });
function fixture(withPrior: boolean): unknown {
    return { data: { viewer: { accounts: [{
        total: [{ count: 1000, sum: { visits: 400 }, avg: { sampleInterval: 2 } }],
        trend: [g(500, 200, { date: '2026-12-13' }), g(500, 200, { date: '2026-12-14' })],
        sources: [g(300, 150, { refererHost: '' }), g(200, 100, { refererHost: 'www.google.com' }), g(80, 60, { refererHost: 'chatgpt.com' }),
            g(20, 10, { refererHost: 'chat.openai.com' }), g(30, 20, { refererHost: 'claude.ai' }), g(40, 30, { refererHost: 'discord.com' }),
            g(10, 10, { refererHost: 'agar.io' }), g(300, 0, { refererHost: 'www.legendmod.ml' })],
        pages: [g(700, 300, { requestHost: 'www.legendmod.ml', requestPath: '/play.html' }), g(300, 100, { requestHost: 'www.legendmod.ml', requestPath: '/?ref=secret' }),
            g(5, 0, { requestHost: 'www.legendmod.ml', requestPath: 'javascript:alert(1)' })],
        countries: [g(600, 250, { countryName: 'GR' }), g(400, 150, { countryName: '<b>' })],
        devices: [g(800, 300, { deviceType: 'desktop' }), g(200, 100, { deviceType: 'mobile' })],
        priorTotal: withPrior ? [g(800, 0)] : undefined,
        priorSources: withPrior ? [g(100, 100, { refererHost: 'chatgpt.com' })] : undefined,
        performance: [{ count: 50, quantiles: { pageLoadTimeP50: 1200000, pageLoadTimeP75: 2500000, firstContentfulPaintP75: 900000 } }],
        vitals: [{ count: 40, quantiles: { largestContentfulPaintP75: 2100000, interactionToNextPaintP75: 180000, cumulativeLayoutShiftP75: 0.0512 } }]
    }] } } };
}
interface Report {
    ok: boolean;
    sampling: { sampled: boolean; sampleInterval: number };
    overview: { visits: number; pageViews: number; aiVisits: number; externalVisits: number; directVisits: number; directShare: number | null;
        internalVisits: number; notInTopSources: number; prior: { visits: number }; change: { visits: number | null; pageViews: number | null; aiVisits: number | null } };
    ai: unknown[];
    pages: Array<{ path: string }>;
    countries: Array<{ country: string }>;
    performance: { pageLoadP75ms: number | null; samples: number };
    webVitals: { lcpP75ms: number | null; inpP75ms: number | null; clsP75: number | null };
}
interface Clock { t: number }
function adapter(transport: (body: string, token: string) => Promise<{ status: number; json: unknown }>, clock: Clock, env?: Record<string, string>, file?: string) {
    return wa.createWebAnalytics({ transport, now: () => clock.t, env: env || { CF_ANALYTICS_TOKEN: TOKEN, CF_ACCOUNT_ID: ACCOUNT },
        readFile: () => { if (file === undefined) throw new Error('ENOENT'); return file; }, log: () => undefined });
}
async function adapterChecks(): Promise<void> {
    const clock: Clock = { t: Date.parse('2026-12-14T12:00:00Z') };
    const bodies: string[] = [];
    const answers: unknown[] = [];
    let calls = 0;
    const ok = (body: string, token: string) => {
        calls++; bodies.push(body);
        const vars = JSON.parse(body).variables as { prior?: unknown };
        return Promise.resolve({ status: token === TOKEN ? 200 : 401, json: fixture(vars.prior !== undefined) });
    };
    /* not configured */
    let none = 0;
    const off = adapter(() => { none++; return Promise.reject(new Error('x')); }, clock, {}, undefined);
    const offA = await off.handle(q({}));
    check('not configured: the tab says so and Cloudflare is not called', offA.body['configured'] === false && offA.body['ok'] === false && none === 0, offA);
    const fromFile = adapter(ok, clock, {}, 'CF_ANALYTICS_TOKEN=' + TOKEN + '\nCF_ACCOUNT_ID=' + ACCOUNT + '\n');
    const ff = await fromFile.handle(q({}));
    check('configured from the root-only env file', ff.body['ok'] === true, ff.body['error']);
    calls = 0; bodies.length = 0;

    const a = adapter(ok, clock);
    const r = await a.handle(q({ compare: '1' }));
    answers.push(r);
    const b = r.body as unknown as Report;
    const ov = b['overview'];
    check('report: visits and page views of the total, sampling shown', r.status === 200 && b['ok'] === true && ov.visits === 400 && ov.pageViews === 1000 && b['sampling'].sampled === true && b['sampling'].sampleInterval === 2, b);
    check('report: AI total = ChatGPT (both hosts) + Claude; external, direct share and own-page visits apart',
        ov.aiVisits === 90 && ov.externalVisits === 230 && ov.directVisits === 150 && ov.directShare === 37.5 && ov.internalVisits === 0, ov);
    check('report: AI providers grouped with their host count', JSON.stringify(b['ai']) === JSON.stringify([{ provider: 'ChatGPT', visits: 70, pageViews: 100, hosts: 2 }, { provider: 'Claude', visits: 20, pageViews: 30, hosts: 1 }]), b['ai']);
    check('report: period comparison with correct denominators (prior 0 visits: no percent)',
        ov.prior.visits === 0 && ov.change.visits === null && ov.change.pageViews === 25 && ov.change.aiVisits === -10, ov);
    check('report: visits outside the top sources stay visible', ov.notInTopSources === 20, ov.notInTopSources);
    check('report: pages without query strings, a non-path dropped', JSON.stringify(b['pages'].map((p) => p.path)) === JSON.stringify(['/play.html', '/']), b['pages']);
    check('report: a malformed country becomes XX', b['countries'][1]?.country === 'XX');
    check('report: performance percentiles in ms', b['performance'].pageLoadP75ms === 2500 && b['performance'].samples === 50, b['performance']);
    check('report: Core Web Vitals (LCP, INP in ms, CLS)', b['webVitals'].lcpP75ms === 2100 && b['webVitals'].inpP75ms === 180 && b['webVitals'].clsP75 === 0.051, b['webVitals']);
    const sent = JSON.parse(bodies[0] || '{}');
    check('query: the fixed query, filters as variables, the account as accountTag',
        sent.query === wa.QUERY_COMPARE && sent.variables.accountTag === ACCOUNT && sent.variables.filter.AND[0].datetime_geq === '2026-12-08T00:00:00Z' && sent.variables.prior.AND[0].datetime_lt === '2026-12-08T00:00:00Z' &&
        JSON.stringify(sent.variables.filter.AND[1]) === JSON.stringify({ requestHost_in: ['www.legendmod.ml', 'legendmod.ml'] }) && JSON.stringify(sent.variables.vitals) === JSON.stringify(sent.variables.filter), sent.variables);
    check('query: no GraphQL directive (Cloudflare answers "directives not supported"), no unused variable without a comparison',
        !/@\w/.test(wa.QUERY + wa.QUERY_COMPARE) && !/\$prior|priorTotal/.test(wa.QUERY) && /priorSources/.test(wa.QUERY_COMPARE));
    check('query: account-level datasets only, no siteTag, no referrer path', /rumPageloadEventsAdaptiveGroups/.test(wa.QUERY) && !/siteTag|refererPath|userAgent\b|clientIP/i.test(wa.QUERY_COMPARE));

    /* #260 WA-R15: incomplete upstream reports are not zero traffic. A genuine
     * empty result remains usable, and a malformed refresh retains a stale good answer. */
    const response = (account: Record<string, unknown>) => ({ status: 200, json: { data: { viewer: { accounts: [account] } } } });
    const goodEmpty = { total: [], sources: [], pages: [] };
    const incomplete = [
        { sources: [], pages: [] },
        { ...goodEmpty, sources: null },
        { total: [], sources: [] },
        { ...goodEmpty, total: [{ count: 5, sum: { visits: null } }] },
        { ...goodEmpty, pages: [{ count: -1, sum: { visits: 2 } }] }
    ];
    const badReports = await Promise.all(incomplete.map(account =>
        adapter(async () => response(account), clock).handle(q({}))));
    const emptyReport = await adapter(async () => response(goodEmpty), clock).handle(q({}));
    const missingPrior = await adapter(async () => response(goodEmpty), clock).handle(q({ compare: '1' }));
    let malformed = false;
    const recoveryClock: Clock = { t: clock.t };
    const recovery = adapter(async () => malformed ? response(incomplete[0]!) :
        { status: 200, json: fixture(false) }, recoveryClock);
    await recovery.handle(q({}));
    recoveryClock.t += wa.CACHE_TTL_MS + 1000;
    malformed = true;
    const preserved = await recovery.handle(q({}));
    check('adapter (#260 WA-R15): malformed totals, sources, pages or comparison data are unavailable, real empty lists are zero, and a bad refresh keeps the last good report stale',
        badReports.every(x => x.body['ok'] === false && x.body['error'] === 'upstream-error') &&
        emptyReport.body['ok'] === true && (emptyReport.body as unknown as Report).overview.visits === 0 &&
        missingPrior.body['ok'] === false && preserved.body['ok'] === true && preserved.body['stale'] === true &&
        (preserved.body as unknown as Report).overview.visits === 400,
        { badReports: badReports.map(x => x.body['ok']), emptyReport: emptyReport.body['ok'], missingPrior: missingPrior.body['ok'], stale: preserved.body['stale'] });

    /* cache and coalescing */
    calls = 0;
    await a.handle(q({ compare: '1' }));
    check('cache: the same filters within 15 minutes are not asked again', calls === 0);
    const c2 = adapter(ok, clock);
    const both = await Promise.all([c2.handle(q({ range: '30d' })), c2.handle(q({ range: '30d' })), c2.handle(q({ range: '30d' }))]);
    check('coalescing: concurrent requests for the same filters share one upstream call', calls === 1 && both.every((x) => x.body['ok'] === true) && c2._inflight() === 0, calls);
    clock.t += wa.CACHE_TTL_MS + 1000;
    await c2.handle(q({ range: '30d' }));
    check('cache: asked again after the TTL', calls === 2);

    /* stale while error, redaction */
    let mode: 'ok' | 'leak' | 'throttle' | 'timeout' = 'ok';
    const flaky = adapter((body, token) => {
        if (mode === 'ok') return ok(body, token);
        if (mode === 'leak') return Promise.resolve({ status: 200, json: { errors: [{ message: 'bad token ' + TOKEN + ' for account ' + ACCOUNT + '\nline' }] } });
        if (mode === 'throttle') return Promise.resolve({ status: 429, json: null });
        return Promise.reject(new Error('timeout'));
    }, clock);
    await flaky.handle(q({ range: '7d' }));
    clock.t += wa.CACHE_TTL_MS + 1000;
    mode = 'leak';
    const stale = await flaky.handle(q({ range: '7d' }));
    answers.push(stale);
    check('stale while error: the last answer, marked stale, with the error', stale.body['ok'] === true && stale.body['stale'] === true && /upstream-error/.test(String(stale.body['error'])), stale.body['error']);
    const leak = await flaky.handle(q({ range: '90d' }));
    answers.push(leak);
    check('errors: upstream text without the token or the account id, one line', leak.body['ok'] === false && /\[redacted\]/.test(String(leak.body['message'])) && !/\n/.test(String(leak.body['message'])), leak.body);
    mode = 'throttle';
    const t429 = await flaky.handle(q({ range: 'yesterday' }));
    check('errors: Cloudflare 429 is reported as rate-limited', t429.body['error'] === 'rate-limited', t429.body);
    mode = 'timeout';
    const tout = await flaky.handle(q({ range: 'today' }));
    check('errors: a timeout is reported, the promise settles', tout.body['error'] === 'timeout', tout.body);
    const badReq = await flaky.handle(q({ range: 'forever' }));
    check('errors: a bad request is a 400 and no upstream call', badReq.status === 400);

    /* the upstream budget */
    let budgetCalls = 0;
    const budget = adapter((body, token) => { budgetCalls++; return ok(body, token); }, clock);
    const day = (n: number) => '2026-12-' + String(n).padStart(2, '0');
    const results: Answer[] = [];
    for (let i = 1; i <= 31; i++) results.push(await budget.handle(q({ range: 'custom', from: day(1), to: day(Math.min(i, 14)), country: i > 14 ? 'G' + String.fromCharCode(64 + i - 14) : '' })));
    check('budget: at most 30 Cloudflare calls in 10 minutes', budgetCalls === 30 && results[30]?.body['error'] === 'rate-limited', { budgetCalls, last: results[30]?.body });
    check('cache: bounded to 32 filter sets', budget._cacheSize() <= 32);

    const all = JSON.stringify(answers);
    check('no credential in any answer', all.indexOf(TOKEN) < 0 && all.indexOf(ACCOUNT) < 0);
}

/* ---- 3. server.ts: behind the monitor key ---- */
{
    const s = read('server/lm-server/server.ts');
    const gate = s.indexOf("if (pathname === '/stats' || pathname.startsWith('/history')) {\n    let status = 0;");
    const route = s.indexOf("if (histPath === '/website' || histPath === '/website/')");
    const branch = s.indexOf("if (pathname.startsWith('/history')) {", gate + 10);
    check('server: /history/website is served inside the /history branch, after the x-monitor-key check', gate > 0 && branch > gate && route > branch, { gate, branch, route });
    check('server: no token or account literal in the sources', !/CF_ANALYTICS_TOKEN\s*=\s*['"][A-Za-z0-9]/.test(s + read('server/lm-server/web-analytics.ts')));
}

/* ---- 4. CSV cells ---- */
{
    const ctx: Record<string, unknown> = { document: { getElementById: () => null }, localStorage: null };
    ctx['window'] = ctx;
    vm.createContext(ctx);
    vm.runInContext(read('lib/lm-monitor-common.js'), ctx);
    const common = ctx['LMMonitorCommon'] as { csvCell(v: string | number | null): string };
    const cells = ['=HYPERLINK("x")', '+1', '-1', '@a', ' =1', 'plain "q"', 12, null].map((v) => common.csvCell(v));
    check('csv: formula-like cells are neutralised and quotes doubled',
        JSON.stringify(cells) === JSON.stringify(['"\'=HYPERLINK(""x"")"', '"\'+1"', '"\'-1"', '"\'@a"', '"\' =1"', '"plain ""q"""', '"12"', '']), cells);
    const page = read('monitor/website.html');
    check('website page: Monitor login, Live/History/Website navigation, no beacon', /id="login-overlay"/.test(page) && /href="index.html"/.test(page) && /href="history.html"/.test(page) && /aria-current="page"[^>]*>Website|Website<\/a>/.test(page) && !/cloudflareinsights|lm-web-analytics/.test(page));
}

/* ---- 5. Stage B in the browser: opt-in measurement (lib/lm-web-analytics.js) ---- */
interface FakeEl {
    id: string; tag: string; children: FakeEl[]; parentNode: FakeEl | null; style: { cssText: string }; attrs: Record<string, string>;
    textContent: string; href: string; type: string; hidden: boolean; listeners: Record<string, Array<() => void>>;
    setAttribute(n: string, v: string): void; getAttribute(n: string): string | null; appendChild(c: FakeEl): FakeEl;
    removeChild(c: FakeEl): FakeEl; addEventListener(n: string, fn: () => void): void; click(): void;
}
function fakeEl(tag: string, attrs: Record<string, string> = {}): FakeEl {
    const e: FakeEl = {
        id: '', tag, children: [], parentNode: null, style: { cssText: '' }, attrs: Object.assign({}, attrs), textContent: '', href: '', type: '', hidden: false, listeners: {},
        setAttribute(n, v) { this.attrs[n] = v; if (n === 'id') this.id = v; }, getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] ?? null : null; },
        appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
        removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; return c; },
        addEventListener(n, fn) { (this.listeners[n] = this.listeners[n] || []).push(fn); }, click() { (this.listeners['click'] || []).forEach((fn) => fn()); }
    };
    return e;
}
type FakeBus = Array<{ onmessage: ((e: { data: unknown }) => void) | null }>;
interface Sent { url: string; body: { v: number; d: Record<string, string>; e: string[] }; init: Record<string, unknown> }
interface MeasureEnv {
    run(): void; advance(ms: number): void; sent: Sent[]; local: Map<string, string>; sessionStore: Map<string, string>; doc: { visibilityState: string };
    notice(): FakeEl | null; emit(name: string, data: Record<string, unknown>): void; listeners(): number; pendingTimers(): number;
    fireDoc(name: string): void; fireWin(name: string, ev?: unknown): void; state: { playing: boolean; context: string }; clock: { t: number }; controls: FakeEl[];
    nav: { globalPrivacyControl: boolean; doNotTrack: string | null };
    /* the privacy page's state text shown: 'on', 'off', 'both' or 'none' */
    stateShown(): string;
}
function measureEnv(opts: { path?: string; search?: string; referrer?: string; gpc?: boolean; choice?: string; lmEvents?: boolean; controls?: boolean; fetchFails?: boolean;
    local?: Map<string, string>; sessionStore?: Map<string, string>; clock?: { t: number }; navigated?: string; bus?: FakeBus; localBlocked?: boolean }): MeasureEnv {
    const clock = opts.clock || { t: 1000000 };
    const timers: Array<{ id: number; at: number; fn: () => void }> = [];
    let nextId = 1;
    const sent: Sent[] = [];
    const local = opts.local || new Map<string, string>();
    if (opts.choice !== undefined) local.set('lm_wa_measure', opts.choice);
    const sessionStore = opts.sessionStore || new Map<string, string>();
    const docListeners: Record<string, Array<() => void>> = {}, winListeners: Record<string, Array<(e?: unknown) => void>> = {};
    const lm: Record<string, Array<(d: Record<string, unknown>) => void>> = {};
    const state = { playing: false, context: 'live' };
    const nav = { globalPrivacyControl: !!opts.gpc, doNotTrack: null as string | null };
    const body = fakeEl('body'), head = fakeEl('head');
    const controls = opts.controls ? [fakeEl('button', { 'data-lm-wa-choice': '1' }), fakeEl('button', { 'data-lm-wa-choice': '0' })] : [];
    const states = opts.controls ? [fakeEl('span', { 'data-lm-wa-state': 'off' }), fakeEl('span', { 'data-lm-wa-state': 'on' })] : [];
    const find = (root: FakeEl, id: string): FakeEl | null => { for (const c of root.children) { if (c.id === id) return c; const f = find(c, id); if (f) return f; } return null; };
    const doc = {
        visibilityState: 'visible', readyState: 'complete', referrer: opts.referrer || '', body, head, documentElement: head,
        createElement: (tag: string) => fakeEl(tag),
        getElementById: (id: string) => find(body, id),
        querySelector: (sel: string) => (sel === 'script[data-cf-beacon]' ? head.children.find((s) => 'data-cf-beacon' in s.attrs) || null : sel === '[data-lm-wa-choice]' ? controls[0] || null : null),
        querySelectorAll: (sel: string) => (sel === '[data-lm-wa-choice]' ? controls : sel === '[data-lm-wa-state]' ? states : []),
        addEventListener: (n: string, fn: () => void) => { (docListeners[n] = docListeners[n] || []).push(fn); }
    };
    const store = (m: Map<string, string>) => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); } });
    const win: Record<string, unknown> = {
        location: { protocol: 'https:', hostname: 'www.legendmod.ml', origin: 'https://www.legendmod.ml', pathname: opts.path || '/', search: opts.search || '', href: 'https://www.legendmod.ml' + (opts.path || '/') + (opts.search || '') },
        navigator: nav,
        localStorage: opts.localBlocked ? { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => undefined } : store(local), sessionStorage: store(sessionStore),
        performance: { now: () => clock.t, getEntriesByType: (type: string) => (type === 'navigation' && opts.navigated ? [{ name: opts.navigated }] : []) },
        fetch: (url: string, init: Record<string, unknown>) => {
            if (opts.fetchFails) return Promise.reject(new Error('blocked by the client'));
            sent.push({ url, body: JSON.parse(String(init['body'])), init });
            return Promise.resolve({ status: 204 });
        },
        addEventListener: (n: string, fn: (e?: unknown) => void) => { (winListeners[n] = winListeners[n] || []).push(fn); }
    };
    win['parent'] = win;
    if (opts.bus) { const bus = opts.bus; win['BroadcastChannel'] = class { onmessage: ((e: { data: unknown }) => void) | null = null; constructor() { bus.push(this); }
        postMessage(d: unknown) { for (const m of bus) if (m !== this && m.onmessage) m.onmessage({ data: JSON.parse(JSON.stringify(d)) }); } }; }
    if (opts.lmEvents) win['LMEvents'] = {
        on(n: string, fn: (d: Record<string, unknown>) => void) { (lm[n] = lm[n] || []).push(fn); return this; },
        api: { isPlaying: () => state.playing, getContext: () => state.context }
    };
    const ctx = vm.createContext({
        window: win, document: doc, JSON, URL, URLSearchParams, Math, String, Promise,
        Date: { now: () => clock.t + 1.7e12 },
        setTimeout: (fn: () => void, ms: number) => { const id = nextId++; timers.push({ id, at: clock.t + ms, fn }); return id; },
        clearTimeout: (id: number) => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); }
    });
    const src = read('lib/lm-web-analytics.js');
    return {
        run: () => { vm.runInContext(src, ctx); },
        advance(ms: number) {
            const end = clock.t + ms;
            for (;;) {
                timers.sort((a, b) => a.at - b.at);
                const next = timers[0];
                if (!next || next.at > end) break;
                timers.shift();
                clock.t = next.at;
                next.fn();
            }
            clock.t = end;
        },
        sent, local, sessionStore, doc, state, clock, controls, nav,
        notice: () => find(body, 'lm-wa-consent'),
        emit(name, data) { (lm[name] || []).forEach((fn) => fn(Object.assign({ context: state.context }, data))); },
        listeners: () => Object.keys(lm).length,
        pendingTimers: () => timers.length,
        fireDoc(name) { (docListeners[name] || []).forEach((fn) => fn()); },
        fireWin(name, ev) { (winListeners[name] || []).forEach((fn) => fn(ev)); },
        stateShown() { const on = states.filter((s) => !s.hidden).map((s) => s.attrs['data-lm-wa-state']); return on.length === 2 ? 'both' : on[0] || 'none'; }
    };
}
const events = (env: MeasureEnv): string[] => env.sent.flatMap((s) => s.body.e);
{
    /* no choice yet: no popup notice is shown, nothing sent, nothing stored in the session until opted in on privacy.html */
    const sharedInit = new Map<string, string>();
    const a = measureEnv({ path: '/', search: '?utm_source=discord&utm_medium=social&utm_campaign=discord-dec&ref=Jimboy&x=1', referrer: 'https://chatgpt.com/c/123?q=secret', local: sharedInit });
    a.run();
    a.advance(120000);
    check('consent: no popup notice is shown on public pages and nothing is sent or stored before opt-in',
        !a.notice() && a.sent.length === 0 && a.sessionStore.size === 0 && !a.local.has('lm_wa_measure'), { notice: a.notice(), sent: a.sent, session: [...a.sessionStore] });
    const privOpt = measureEnv({ path: '/privacy.html', controls: true, local: sharedInit, clock: a.clock });
    privOpt.run();
    privOpt.controls[0]?.click();
    a.fireWin('storage', { key: 'lm_wa_measure', newValue: '1' });
    check('consent: allowing measurement starts without any popup notice', a.local.get('lm_wa_measure') === '1' && !a.notice());
    a.advance(5000);
    const first = a.sent[0];
    check('campaign: captured on entry (ref and utm codes), only the referring host, no query or path of it',
        !!first && first.url === 'https://api.legendmod.ml/wa/v1/collect' && JSON.stringify(first.body.d) === JSON.stringify({ p: '/', rh: 'chatgpt.com', ref: 'Jimboy', us: 'discord', um: 'social', uc: 'discord-dec' }) &&
        JSON.stringify(first.body.e) === JSON.stringify(['entry']), first);
    check('send: no credentials, keepalive, a simple text request', !!first && first.init['credentials'] === 'omit' && first.init['keepalive'] === true && first.init['mode'] === 'no-cors');
    a.advance(60000);
    check('engagement: visible-time marks 10, 30 and 60 s once each', JSON.stringify(events(a)) === JSON.stringify(['entry', 'v10', 'v30', 'v60']), events(a));
    a.doc.visibilityState = 'hidden';
    a.fireDoc('visibilitychange');
    a.advance(600000);
    check('engagement: a hidden tab adds no time and keeps no timer', JSON.stringify(events(a)) === JSON.stringify(['entry', 'v10', 'v30', 'v60']) && a.pendingTimers() === 0, { e: events(a), timers: a.pendingTimers() });
    a.doc.visibilityState = 'visible';
    a.fireDoc('visibilitychange');
    a.advance(130000);
    check('engagement: counting resumes when visible again (3 min mark)', events(a).indexOf('v180') >= 0 && events(a).length === 5, events(a));
    /* a reload of the same tab within 30 minutes: the same session, no second entry */
    const b = measureEnv({ path: '/play.html', choice: '1', sessionStore: a.sessionStore, local: a.local, clock: a.clock });
    b.run();
    b.advance(5000);
    check('session: a reload in the same tab sends no second entry', events(b).indexOf('entry') < 0, events(b));
    const c = measureEnv({ path: '/play.html', choice: '1', sessionStore: a.sessionStore, local: a.local, clock: { t: a.clock.t + 31 * 60000 } });
    c.run();
    c.advance(5000);
    const early = measureEnv({ path: '/play', search: '?sip=ffa.legendmod.ml:8080&r=Private', choice: '1', navigated: 'https://www.legendmod.ml/play.html?utm_source=youtube&utm_medium=video&utm_campaign=yt-launch' });
    early.run();
    early.advance(5000);
    check('campaign: captured from the address the page was loaded with, before play.html rewrites it to /play?sip=',
        JSON.stringify(early.sent[0]?.body.d) === JSON.stringify({ p: '/play.html', rh: '', us: 'youtube', um: 'video', uc: 'yt-launch' }), early.sent[0]?.body.d);
    const stale = new Map<string, string>([['lm_wa_session', '{}']]);
    measureEnv({ path: '/', choice: '0', sessionStore: stale }).run();
    check('consent: without an allowed choice no session state is kept in the tab', stale.size === 0);
    check('session: after 30 minutes without activity a new session starts (entry again, no campaign carried)', events(c)[0] === 'entry' && c.sent[0]?.body.d['uc'] === undefined, c.sent[0]);
}
{
    const d = measureEnv({ path: '/privacy.html', controls: true });
    d.run();
    d.controls[1]?.click();
    d.advance(3600000);
    check('consent: Stop measurement keeps "0", no notice shown, nothing is ever sent', d.local.get('lm_wa_measure') === '0' && !d.notice() && d.sent.length === 0 && d.sessionStore.size === 0);
    const again = measureEnv({ path: '/', local: d.local });
    again.run();
    check('consent: a declined visitor is not asked again', !again.notice() && again.sent.length === 0);
    const gpc = measureEnv({ path: '/', gpc: true });
    gpc.run();
    gpc.advance(60000);
    check('consent: Global Privacy Control: no notice, no measurement', !gpc.notice() && gpc.sent.length === 0);
    const priv = measureEnv({ path: '/privacy.html', controls: true });
    priv.run();
    check('privacy page: no notice (the page has its own controls), state shows off', !priv.notice() && priv.sent.length === 0);
    priv.controls[0]?.click();
    priv.advance(5000);
    check('privacy page: Allow measurement starts it', priv.local.get('lm_wa_measure') === '1' && events(priv)[0] === 'entry');
    priv.controls[1]?.click();
    priv.advance(600000);
    check('privacy page: Stop measurement stops it and clears the session state', priv.local.get('lm_wa_measure') === '0' && priv.sessionStore.size === 0 && priv.pendingTimers() === 0 && events(priv).length === 1, events(priv));
}
{
    /* the funnel on play.html: authoritative LMEvents, live context only, once per session */
    const g = measureEnv({ path: '/play.html', choice: '1', lmEvents: true });
    g.run();
    g.emit('connectionReady', { session: 'menu' });
    g.emit('connectionReady', { session: 'menu' });
    g.state.context = 'practice';
    g.emit('playerSpawned', { role: 'main', living: 1 });
    g.advance(400000);
    check('funnel: game ready once; Practice is not a first play', events(g).filter((e) => e === 'ready').length === 1 && events(g).indexOf('play') < 0 && events(g).indexOf('p5') < 0, events(g));
    g.emit('playerDied', { scope: 'all', living: 0 });
    g.state.context = 'live';
    g.state.playing = true;
    g.emit('playerSpawned', { role: 'main', living: 1 });
    g.emit('playerSpawned', { role: 'unit', living: 2 });
    g.advance(299000);
    check('funnel: the first real play once (Multibox units do not add one), no 5 min mark before 5 minutes', events(g).filter((e) => e === 'play').length === 1 && events(g).indexOf('p5') < 0, events(g));
    g.advance(10000);
    check('funnel: 5 minutes of real play', events(g).indexOf('p5') >= 0);
    g.state.playing = false;
    g.emit('playerDied', { scope: 'all', living: 0 });
    g.advance(3600000);
    check('funnel: no play time while dead (no 15 min mark)', events(g).indexOf('p15') < 0, events(g));
    g.state.playing = true;
    g.emit('playerSpawned', { role: 'main', living: 1 });
    g.advance(580000);
    g.emit('replayStart', {});
    g.state.playing = false;
    g.advance(3600000);
    check('funnel: a replay stops the play time (5.15 + 9.67 min is not 15)', events(g).indexOf('p15') < 0, events(g));
    g.state.playing = true;
    g.emit('playerSpawned', { role: 'main', living: 1 });
    g.advance(20000);
    check('funnel: 15 minutes of real play over several lives', events(g).indexOf('p15') >= 0 && events(g).filter((e) => e === 'play').length === 1, events(g));
    check('timers: at most one timer each for visible time, play time and the flush (no per-frame work)', g.pendingTimers() <= 3, g.pendingTimers());
    const src = read('lib/lm-web-analytics.ts');
    check('source: no interval, animation frame, input or packet listener', !/setInterval|requestAnimationFrame|'(?:mousemove|keydown|pointermove|massUpdate|split)'/.test(src));
    /* analytics blocked: the requests fail, the game events go on */
    const blocked = measureEnv({ path: '/play.html', choice: '1', lmEvents: true, fetchFails: true });
    let threw = false;
    try {
        blocked.run();
        blocked.emit('connectionReady', {});
        blocked.state.playing = true;
        blocked.emit('playerSpawned', { role: 'main', living: 1 });
        blocked.advance(1000000);
        blocked.fireWin('pagehide');
    } catch (_) { threw = true; }
    check('blocked: a blocked or failing request throws nothing into the page or the game events, and is not retried', !threw && blocked.sent.length === 0 && blocked.pendingTimers() <= 2, { threw, timers: blocked.pendingTimers() });
    const notice = measureEnv({ path: '/play.html', lmEvents: true });
    notice.run();
    const shown = !!notice.notice();
    notice.emit('playerSpawned', { role: 'main', living: 1 });
    check('play.html: no notice is shown before or during gameplay, and nothing is sent without opt-in', !shown && !notice.notice() && notice.sent.length === 0 && !notice.local.has('lm_wa_measure'));
}
{
    /* WA-R01: a stop in another open tab of the same origin ends the collection here too */
    const shared = new Map<string, string>([['lm_wa_measure', '1']]);
    const a = measureEnv({ path: '/', local: shared });
    a.run();
    a.advance(5000);
    const b = measureEnv({ path: '/privacy.html', controls: true, local: shared, clock: a.clock });
    b.run();
    b.controls[1]?.click();
    a.fireWin('storage', { key: 'lm_wa_measure', newValue: '0' });
    a.advance(35000);
    check('consent (WA-R01): Stop measurement in another tab stops this one at once: no later mark, no session state, no timer',
        JSON.stringify(events(a)) === JSON.stringify(['entry']) && a.sessionStore.size === 0 && a.pendingTimers() === 0, { e: events(a), timers: a.pendingTimers() });
    shared.set('lm_wa_measure', '1');
    a.fireWin('storage', { key: 'lm_wa_measure', newValue: '1' });
    a.advance(5000);
    check('consent (WA-R01): allowed again in another tab: a new session starts here', events(a).filter((e) => e === 'entry').length === 2, events(a));
    /* no event at all (a frozen or BFCache document): the check before every mark and send stops it */
    const frozen = new Map<string, string>([['lm_wa_measure', '1']]);
    const f = measureEnv({ path: '/', local: frozen });
    f.run();
    f.advance(5000);
    frozen.set('lm_wa_measure', '0');
    f.advance(35000);
    f.fireWin('pageshow');
    f.advance(35000);
    check('consent (WA-R01): without any notification the next mark or resume sees the stop (fail closed)', JSON.stringify(events(f)) === JSON.stringify(['entry']) && f.pendingTimers() === 0 && f.sessionStore.size === 0, events(f));
    const q = new Map<string, string>([['lm_wa_measure', '1']]);
    const p = measureEnv({ path: '/', local: q });
    p.run();
    p.advance(1000);
    q.set('lm_wa_measure', '0');
    p.fireWin('storage', { key: 'lm_wa_measure', newValue: '0' });
    p.advance(10000);
    check('consent (WA-R01): a pending flush is dropped by the stop (nothing sent)', p.sent.length === 0 && p.pendingTimers() === 0);
    const g = measureEnv({ path: '/', choice: '1' });
    g.run();
    g.advance(5000);
    g.nav.globalPrivacyControl = true;
    g.advance(35000);
    check('consent (WA-R01): Global Privacy Control turned on later stops it', JSON.stringify(events(g)) === JSON.stringify(['entry']) && g.pendingTimers() === 0, events(g));
    /* storage blocked: the explicit choice travels over BroadcastChannel, and a stop is respected */
    const bus: FakeBus = [];
    const other = measureEnv({ path: '/', localBlocked: true, bus });
    other.run();
    const priv = measureEnv({ path: '/privacy.html', controls: true, localBlocked: true, bus, clock: other.clock });
    priv.run();
    priv.controls[0]?.click();
    other.advance(5000);
    const before = events(other).slice();
    priv.controls[1]?.click();
    other.advance(60000);
    check('consent (WA-R01): with storage blocked, allow and stop in one tab reach the other open tab (BroadcastChannel)',
        JSON.stringify(before) === JSON.stringify(['entry']) && JSON.stringify(events(other)) === JSON.stringify(['entry']) && other.pendingTimers() === 0, { before, after: events(other) });
}
{
    /* WA-R09 (review 7730825008): the privacy page shows the measurement in force, not only the stored choice */
    const blocked = measureEnv({ path: '/privacy.html', controls: true, localBlocked: true });
    blocked.run();
    blocked.controls[0]?.click();
    blocked.advance(5000);
    const blockedOn = blocked.stateShown();
    blocked.controls[1]?.click();
    const blockedOff = blocked.stateShown();
    /* a stored allow under Global Privacy Control: the page still binds its controls and says off; Allow sends nothing */
    const gpcPage = measureEnv({ path: '/privacy.html', controls: true, choice: '1', gpc: true });
    gpcPage.run();
    const gpcShown = gpcPage.stateShown();
    gpcPage.controls[0]?.click();
    gpcPage.advance(60000);
    const gpcAfter = gpcPage.stateShown(), gpcBound = (gpcPage.controls[0]?.listeners['click'] || []).length > 0;
    /* allowed, then Global Privacy Control turned on later: the next check stops it and the page says off */
    const later = measureEnv({ path: '/privacy.html', controls: true, choice: '1' });
    later.run();
    later.advance(5000);
    const laterOn = later.stateShown();
    later.nav.globalPrivacyControl = true;
    later.advance(35000);
    const laterOff = later.stateShown();
    check('privacy page (WA-R09): the state shown is the measurement in force: on after Allow with storage blocked, off after Stop; off with a stored allow under Global Privacy Control (controls bound, nothing sent); off once Global Privacy Control turned on later stopped it',
        blockedOn === 'on' && events(blocked)[0] === 'entry' && blockedOff === 'off' && gpcShown === 'off' && gpcBound && gpcAfter === 'off' && gpcPage.sent.length === 0 && !gpcPage.notice() &&
        laterOn === 'on' && laterOff === 'off' && JSON.stringify(events(later)) === JSON.stringify(['entry']),
        { blockedOn, blockedOff, gpcShown, gpcBound, gpcAfter, gpcSent: gpcPage.sent.length, laterOn, laterOff, later: events(later) });
}
{
    /* WA-R10 (review 7742527403): a page opened with a stored allow and an earlier tab session, but under Global Privacy
     * Control, retires that session; the next page without the signal starts a new one (its own entry), never the old one */
    const ss = new Map<string, string>(), shared10 = new Map<string, string>([['lm_wa_measure', '1']]);
    const first = measureEnv({ path: '/', local: shared10, sessionStore: ss });
    first.run();
    first.advance(5000);
    const kept = ss.size;
    const denied = measureEnv({ path: '/', local: shared10, sessionStore: ss, gpc: true, clock: first.clock });
    denied.run();
    denied.advance(1000);
    const retired = ss.size, deniedSent = denied.sent.length;
    const next = measureEnv({ path: '/', local: shared10, sessionStore: ss, clock: first.clock });
    next.run();
    next.advance(5000);
    check('consent (WA-R10): a stored allow under Global Privacy Control removes the tab session kept from before (nothing sent while denied); the next page without the signal starts a new session with its own entry',
        kept > 0 && retired === 0 && deniedSent === 0 && JSON.stringify(events(next)) === JSON.stringify(['entry']), { kept, retired, deniedSent, next: events(next) });
    /* WA-R11: readable storage: a late "stop" message after a newer stored allow changes nothing (the stored choice is read);
     * a stop that could not be stored (its message says so) still stops; a blocked storage keeps the message (WA-R01 above) */
    const bus11: FakeBus = [], sh = new Map<string, string>();
    const tab1 = measureEnv({ path: '/', local: sh, bus: bus11 });
    tab1.run();
    const page = measureEnv({ path: '/privacy.html', controls: true, local: sh, bus: bus11, clock: tab1.clock });
    page.run();
    page.controls[1]?.click();
    page.controls[0]?.click();
    tab1.advance(2000);
    bus11[0]?.onmessage?.({ data: { c: '0', s: true } });
    tab1.advance(15000);
    const lateOk = events(tab1).indexOf('v10') >= 0 && tab1.pendingTimers() > 0;
    bus11[0]?.onmessage?.({ data: { c: '0', s: false } });
    tab1.advance(60000);
    const unstoredStops = tab1.pendingTimers() === 0 && tab1.sessionStore.size === 0;
    check('consent (WA-R11): with readable storage a late stop message after a newer stored allow leaves the tab measuring (the stored choice wins); a stop whose write failed still stops it',
        lateOk && unstoredStops, { events: events(tab1), lateOk, unstoredStops });
}
{
    /* WA-R02: play time is foreground live play, resumed from the authoritative state */
    const h = measureEnv({ path: '/play.html', choice: '1', lmEvents: true });
    h.run();
    h.state.playing = true;
    h.emit('playerSpawned', { role: 'main', living: 1 });
    h.advance(5000);
    h.doc.visibilityState = 'hidden';
    h.fireDoc('visibilitychange');
    h.advance(310000);
    check('play (WA-R02): a hidden tab adds no play time and keeps no play timer', events(h).indexOf('p5') < 0 && h.pendingTimers() === 0, { e: events(h), timers: h.pendingTimers() });
    h.doc.visibilityState = 'visible';
    h.fireDoc('visibilitychange');
    h.advance(300000);
    check('play (WA-R02): visible again while still playing, play time resumes (5 + 295 s reach 5 minutes)', events(h).indexOf('p5') >= 0 && events(h).filter((e) => e === 'play').length === 1, events(h));
    const bf = measureEnv({ path: '/play.html', choice: '1', lmEvents: true });
    bf.run();
    bf.state.playing = true;
    bf.emit('playerSpawned', { role: 'main', living: 1 });
    bf.advance(100000);
    bf.fireWin('pagehide');
    bf.advance(10000);
    bf.fireWin('pageshow');
    bf.advance(205000);
    check('play (WA-R02): a page restored from the back/forward cache resumes play time from the live state', events(bf).indexOf('p5') >= 0 && events(bf).filter((e) => e === 'play').length === 1, events(bf));
    const dead = measureEnv({ path: '/play.html', choice: '1', lmEvents: true });
    dead.run();
    dead.state.playing = true;
    dead.emit('playerSpawned', { role: 'main', living: 1 });
    dead.advance(1000);
    dead.state.playing = false;
    dead.fireWin('pagehide');
    dead.fireWin('pageshow');
    dead.advance(400000);
    check('play (WA-R02): a restored page that no longer plays does not revive the play time', events(dead).indexOf('p5') < 0, events(dead));
    const inv = measureEnv({ path: '/play.html', choice: '1', lmEvents: true });
    inv.run();
    inv.state.playing = true;
    inv.emit('playerSpawned', { role: 'main', living: 1 });
    inv.advance(60000);
    inv.state.context = 'practice';
    inv.advance(400000);
    check('play (WA-R02): a context that became invalid without a notification claims no milestone and stops the timer', events(inv).indexOf('p5') < 0 && inv.pendingTimers() <= 1, { e: events(inv), timers: inv.pendingTimers() });
    /* a session rollover after a long hidden time: the old queue leaves with the old session's dimensions */
    const r = measureEnv({ path: '/play.html', search: '?utm_campaign=c1', choice: '1', lmEvents: true });
    r.run();
    r.advance(5000);
    r.doc.visibilityState = 'hidden';
    r.fireDoc('visibilitychange');
    r.emit('connectionReady', {});
    r.clock.t += 31 * 60000;
    r.doc.visibilityState = 'visible';
    r.fireDoc('visibilitychange');
    r.advance(5000);
    const readyBatch = r.sent.find((s) => s.body.e.indexOf('ready') >= 0);
    check('session (WA-R02): on a rollover the old queued marks are sent with the old session, not the new entry',
        !!readyBatch && readyBatch.body.d['uc'] === 'c1' && readyBatch.body.e.indexOf('entry') < 0 && events(r).filter((e) => e === 'entry').length === 2, r.sent.map((s) => s.body));
}

/* ---- 6. Stage B intake: server/lm-server/web-events.js ---- */
interface WeResponse { status: number; body: Record<string, unknown> | null }
interface WebEventsMod {
    EVENTS: readonly string[]; MAX_CAMPAIGNS: number; MAX_KEYS_PER_DAY: number;
    parseBatch(body: string): { ok: boolean; error?: string };
    landingGroup(p: string): string;
    loadData(raw: unknown): { days: Record<string, Record<string, number>>; campaigns: unknown[] };
    createWebEvents(opts: Record<string, unknown>): {
        handle(req: Record<string, unknown>): WeResponse; expire(): number; snapshot(): { days: Record<string, Record<string, number>>; overflow: Record<string, number> }; isDirty(): boolean;
    };
}
const we = require(path.join(root, 'server/lm-server/web-events.js')) as WebEventsMod;
{
    const crypto = require('crypto') as typeof import('crypto');
    const KEY = 'monitor-test-key';
    const hash = crypto.createHash('sha256').update(KEY).digest('hex');
    const clock = { t: Date.parse('2026-12-14T12:00:00Z') };
    const svc = we.createWebEvents({ monitorKeySha256: hash, now: () => clock.t });
    const req = (method: string, p: string, body = '', headers: Record<string, string> = {}, ip = '203.0.113.7', query = '') =>
        svc.handle({ method, path: p, query: new URLSearchParams(query), headers, body, ip });
    const batch = (d: Record<string, string>, e: string[]) => JSON.stringify({ v: 1, d, e });
    const bad = [
        '', 'x', JSON.stringify({ v: 2, d: { p: '/' }, e: ['entry'] }), JSON.stringify({ v: 1, d: { p: '/' }, e: ['entry'], id: 'abc' }),
        batch({ p: '/', ip: '1.2.3.4' }, ['entry']), batch({ p: '/?a=1' }, ['entry']), batch({ p: 'play.html' }, ['entry']), batch({ p: '/' }, ['click']),
        batch({ p: '/' }, ['entry', 'entry']), batch({ p: '/' }, []), batch({ p: '/' }, we.EVENTS.concat(['entry']).slice(0, 13)), batch({ p: '/', uc: 'has space' }, ['entry']),
        batch({ p: '/', ua: 'Mozilla/5.0' }, ['entry']), JSON.stringify({ v: 1, d: { p: '/', ref: 5 }, e: ['entry'] }), batch({ p: '/' + 'a'.repeat(1100) }, ['entry'])
    ];
    const accepted = bad.filter((b) => we.parseBatch(b).ok);
    check('intake: a strict schema (unknown fields, events, duplicates, query strings, sizes refused)', accepted.length === 0, accepted);
    check('intake: landing groups', we.landingGroup('/') === 'home' && we.landingGroup('/play.html') === 'play' && we.landingGroup('/skins/index.html') === 'skins' &&
        we.landingGroup('/Lc/articles/x.html') === 'articles' && we.landingGroup('/weird') === 'other');
    /* the registry and the counts */
    check('admin: no key 401, a wrong key 403 (the Monitor is not signed out)', req('GET', '/wa/v1/admin/report').status === 401 && req('GET', '/wa/v1/admin/report', '', { 'x-monitor-key': 'nope' }, '198.51.100.1').status === 403);
    const auth = { 'x-monitor-key': KEY };
    check('registry: a valid code is registered, a bad or duplicate code refused',
        req('POST', '/wa/v1/admin/campaigns', JSON.stringify({ code: 'discord-dec', label: 'Discord <b>December</b>' }), auth).status === 200 &&
        req('POST', '/wa/v1/admin/campaigns', JSON.stringify({ code: 'Bad Code!' }), auth).status === 400 &&
        req('POST', '/wa/v1/admin/campaigns', JSON.stringify({ code: 'discord-dec' }), auth).status === 409);
    const sessionA = { p: '/', rh: 'chatgpt.com', us: 'discord', um: 'social', uc: 'Discord-Dec', ref: 'Jimboy' };
    const okA = req('POST', '/wa/v1/collect', batch(sessionA, ['entry', 'v10']));
    req('POST', '/wa/v1/collect', batch(sessionA, ['ready', 'play', 'p5']));
    req('POST', '/wa/v1/collect', batch({ p: '/play.html', rh: 'www.google.com', uc: 'someones-name' }, ['entry', 'ready']), {}, '203.0.113.8');
    req('POST', '/wa/v1/collect', batch({ p: '/play.html', rh: '', us: 'spam-source', um: 'zzz', uc: 'x1' }, ['entry']), {}, '203.0.113.9');
    check('intake: an accepted batch is 204 with no body', okA.status === 204 && okA.body === null);
    const stored = JSON.stringify(svc.snapshot());
    check('storage: no address, user agent, referring host, page path, unregistered code or ref name is stored',
        !/203\.0\.113|chatgpt\.com|google\.com|\/play\.html|someones-name|Jimboy|spam-source|Mozilla/.test(stored), stored.slice(0, 600));
    const rep = req('GET', '/wa/v1/admin/report', '', auth, '203.0.113.7', 'from=2026-12-14&to=2026-12-14');
    const r = (rep.body || {}) as { sessions: number; funnel: { overall: Record<string, number>; byCampaign: Array<Record<string, unknown>>; byChannel: Array<Record<string, unknown>> };
        engagement: { visible: Array<{ seconds: number; sessions: number }> }; campaigns: Array<{ code: string; label: string; entries: number; landings: Array<{ landing: string }> }>; sourceMedium: Array<Record<string, unknown>> };
    check('report: sessions = measured entries; the funnel stages over the same population',
        rep.status === 200 && r.sessions === 3 && JSON.stringify(r.funnel.overall) === JSON.stringify({ entry: 3, ready: 2, play: 1, p5: 1, p15: 0 }), r.funnel?.overall);
    const camp = r.funnel.byCampaign.find((c) => c['key'] === 'discord-dec');
    check('report: a registered code (any case) is counted under its name, others as (unregistered)',
        !!camp && camp['entry'] === 1 && camp['play'] === 1 && r.funnel.byCampaign.find((c) => c['key'] === '(unregistered)')?.['entry'] === 2, r.funnel.byCampaign);
    check('report: channels from the one source classifier (AI by provider)', r.funnel.byChannel.some((c) => c['key'] === 'ai:ChatGPT' && c['entry'] === 1) &&
        r.funnel.byChannel.some((c) => c['key'] === 'search' && c['entry'] === 1) && r.funnel.byChannel.some((c) => c['key'] === 'direct'), r.funnel.byChannel);
    check('report: engagement marks and campaign landing pages; source / medium from the fixed lists only',
        r.engagement.visible[0]?.sessions === 1 && r.campaigns[0]?.code === '(unregistered)' && r.campaigns.some((c) => c.code === 'discord-dec' && c.landings[0]?.landing === 'home' && c.label === 'Discord bDecember/b') &&
        JSON.stringify(r.sourceMedium.map((s) => s['source'] + '/' + s['medium']).sort()) === JSON.stringify(['discord/social', 'other/other']), { e: r.engagement, c: r.campaigns, sm: r.sourceMedium });
    check('report: a bad or longer than 12 month range is refused', req('GET', '/wa/v1/admin/report', '', auth, '1.1.1.1', 'from=2025-01-01&to=2026-12-14').status === 400 &&
        req('GET', '/wa/v1/admin/report', '', auth, '1.1.1.1', 'from=2026-12-14&to=2026-12-01').status === 400);
    /* WA-R12 (review 7751745947): impossible days and future-only ranges are refused; a valid range without data is not */
    const r12 = ['from=2026-02-31&to=2026-02-31', 'from=2026-13-40&to=2026-13-40', 'from=2026-12-01&to=2026-02-30', 'from=2027-01-01&to=2027-01-02', 'from=2024-02-29&to=2024-02-29', 'from=2026-12-01&to=2026-12-14']
        .map((q) => req('GET', '/wa/v1/admin/report', '', auth, '1.1.1.1', q).status);
    check('report (WA-R12): an impossible day or month and a future-only range answer 400; a leap day and a valid range without data 200',
        r12.join() === '400,400,400,400,200,200', r12);
    /* rate limits */
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) statuses.push(req('POST', '/wa/v1/collect', batch({ p: '/' }, ['v10']), {}, '192.0.2.50').status);
    check('rate limit: 60 batches per address in 10 minutes, then 429; another address goes on',
        statuses.slice(0, 60).every((s) => s === 204) && statuses[60] === 429 && req('POST', '/wa/v1/collect', batch({ p: '/' }, ['v10']), {}, '192.0.2.51').status === 204);
    const wrong: number[] = [];
    for (let i = 0; i < 21; i++) wrong.push(req('GET', '/wa/v1/admin/report', '', { 'x-monitor-key': 'bad' + i }, '192.0.2.99').status);
    check('rate limit: after 20 wrong keys from an address, 429', wrong[19] === 403 && wrong[20] === 429, wrong.slice(18));
    check('registry: removed codes count as (unregistered) again', req('POST', '/wa/v1/admin/campaigns/delete', JSON.stringify({ code: 'discord-dec' }), auth).status === 200 &&
        req('POST', '/wa/v1/admin/campaigns/delete', JSON.stringify({ code: 'discord-dec' }), auth).status === 404);
    /* bounds: the daily key limit, the registry size, retention */
    const full: Record<string, number> = {};
    for (let i = 0; i < we.MAX_KEYS_PER_DAY; i++) full['x|' + i] = 1;
    const capped = we.createWebEvents({ monitorKeySha256: hash, now: () => clock.t, data: { v: 1, days: { '2026-12-14': full, '2025-12-01': { 't|entry': 5 }, 'bad': { a: 1 } }, overflow: {}, campaigns: [] } });
    capped.handle({ method: 'POST', path: '/wa/v1/collect', query: new URLSearchParams(), headers: {}, body: batch({ p: '/' }, ['entry']), ip: '1.2.3.4' });
    check('bounds: at most ' + we.MAX_KEYS_PER_DAY + ' keys a day, the rest counted as overflow', Object.keys(capped.snapshot().days['2026-12-14'] || {}).length === we.MAX_KEYS_PER_DAY && (capped.snapshot().overflow['2026-12-14'] || 0) > 0);
    check('retention: daily aggregates older than 12 months are deleted, malformed days dropped on load', capped.expire() === 1 && !capped.snapshot().days['2025-12-01'] && !('bad' in capped.snapshot().days));
    const many = we.createWebEvents({ monitorKeySha256: hash, now: () => clock.t });
    let last = 0;
    for (let i = 0; i <= we.MAX_CAMPAIGNS; i++) last = many.handle({ method: 'POST', path: '/wa/v1/admin/campaigns', query: new URLSearchParams(), headers: auth, body: JSON.stringify({ code: 'c' + i }), ip: '1.2.3.5' }).status;
    check('bounds: at most ' + we.MAX_CAMPAIGNS + ' registered codes', last === 409);
    const off = we.createWebEvents({ now: () => clock.t });
    check('admin: without the monitor key hash the admin routes answer 503, the intake still works',
        off.handle({ method: 'GET', path: '/wa/v1/admin/report', query: new URLSearchParams(), headers: auth, body: '', ip: '1.1.1.1' }).status === 503 &&
        off.handle({ method: 'POST', path: '/wa/v1/collect', query: new URLSearchParams(), headers: {}, body: batch({ p: '/' }, ['entry']), ip: '1.1.1.1' }).status === 204);
    /* WA-R03: stages are totals by the UTC day they happen, not entry cohorts (the Monitor shows counts, no conversion rate) */
    const late = { t: Date.parse('2026-12-14T23:59:00Z') };
    const days = we.createWebEvents({ monitorKeySha256: hash, now: () => late.t });
    const dreq = (method: string, p: string, body = '', query = '') => days.handle({ method, path: p, query: new URLSearchParams(query), headers: auth, body, ip: '198.51.100.20' });
    dreq('POST', '/wa/v1/collect', batch({ p: '/', rh: '', uc: 'late-code' }, ['entry']));
    dreq('POST', '/wa/v1/admin/campaigns', JSON.stringify({ code: 'late-code' }));
    late.t = Date.parse('2026-12-15T00:01:00Z');
    dreq('POST', '/wa/v1/collect', batch({ p: '/', rh: '', uc: 'late-code' }, ['play']));
    dreq('POST', '/wa/v1/collect', batch({ p: '/', rh: '' }, ['play']));
    const d14 = (dreq('GET', '/wa/v1/admin/report', '', 'from=2026-12-14&to=2026-12-14').body || {}) as { funnel: { overall: Record<string, number>; byCampaign: Array<Record<string, unknown>> } };
    const d15 = (dreq('GET', '/wa/v1/admin/report', '', 'from=2026-12-15&to=2026-12-15').body || {}) as { funnel: { overall: Record<string, number>; byCampaign: Array<Record<string, unknown>> } };
    check('report (WA-R03): stage totals by UTC day of occurrence: an entry before midnight and its play after it, a play whose entry was lost, a code registered mid-session',
        d14.funnel.overall['entry'] === 1 && d14.funnel.overall['play'] === 0 && d14.funnel.byCampaign.some((c) => c['key'] === '(unregistered)' && c['entry'] === 1) &&
        d15.funnel.overall['entry'] === 0 && d15.funnel.overall['play'] === 2 && d15.funnel.byCampaign.some((c) => c['key'] === 'late-code' && c['play'] === 1 && c['entry'] === 0), { d14: d14.funnel, d15: d15.funnel });
    check('monitor (WA-R03): no conversion rate is computed from stage totals (no clamp, no share of entries)',
        !/pctOf|Math\.min\(part, whole\)|ofEntries/.test(read('lib/lm-monitor-website.ts')));
    const service = read('server/lm-server/web-events-service.ts');
    check('service: 127.0.0.1 only, measurements only from the site origins, bounded bodies, atomic saves',
        /server\.listen\(PORT, '127\.0\.0\.1'/.test(service) && /u\.pathname === '\/wa\/v1\/collect' && SITE_ORIGINS\.indexOf\(origin\) < 0/.test(service) && /renameSync/.test(service) && /readCappedBody\(req, limit/.test(service) && /size > limit/.test(read('server/lm-server/moderation.ts')));
    const privacy = read('privacy.html');
    check('privacy.html: the opt-in measurement section and its allow / stop controls', /id="website-measurement"/.test(privacy) && /data-lm-wa-choice="1"/.test(privacy) && /data-lm-wa-choice="0"/.test(privacy));
}

/* ---- 7. the Monitor Website tab (lib/lm-monitor-website.js, fake DOM and API): the acquisition dashboard ---- */
interface MonNode { id: string; textContent: string; innerHTML: string; value: string; checked: boolean; warn: boolean; listeners: Record<string, Array<(e?: unknown) => void>> }
async function monitorChecks(): Promise<void> {
    class FakeField { id = ''; textContent = ''; innerHTML = ''; value = ''; checked = false; warn = false; listeners: Record<string, Array<(e?: unknown) => void>> = {};
        classList = { toggle: (_c: string, on: boolean) => { this.warn = on; } };
        addEventListener(n: string, fn: (e?: unknown) => void) { (this.listeners[n] = this.listeners[n] || []).push(fn); }
        replaceChildren() { this.innerHTML = ''; this.textContent = ''; } }
    class HTMLInputElement extends FakeField {}
    class HTMLSelectElement extends FakeField {}
    const nodes = new Map<string, MonNode>();
    const node = (id: string): MonNode => {
        let n = nodes.get(id);
        if (!n) { n = id === 'lm-web-range' ? new HTMLSelectElement() : new FakeField(); n.id = id; nodes.set(id, n); }
        return n;
    };
    node('lm-web-range').value = '7d';
    type Answer = { status: number; json: unknown } | Error;
    const pending: Array<{ url: string; settle(a: Answer): void }> = [];
    const common = {
        translate: (_k: string, en: string) => en,
        escape: (v: unknown) => String(v).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'),
        createGate: () => ({
            bind() { /* nothing */ }, isAuthorized: () => true, checkAuth: () => true,
            apiFetch: (url: string) => new Promise((resolve, reject) => { pending.push({ url, settle: (a) => (a instanceof Error ? reject(a) : resolve(a)) }); }),
            readJson: (res: { json: unknown }) => Promise.resolve(res.json)
        })
    };
    const ctx = vm.createContext({
        LMMonitorCommon: common, HTMLInputElement, HTMLSelectElement, Promise, Map, Math, JSON, Number, String, Array, Object, Error, Date,
        document: { getElementById: (id: string) => node(id) }, window: {}, AbortController: undefined
    });
    vm.runInContext(read('lib/lm-monitor-website.js'), ctx);
    const flush = () => new Promise((r) => setTimeout(r, 0));
    const answer = async (part: string, a: Answer) => { const i = pending.findIndex((p) => p.url.indexOf(part) >= 0); const p = pending.splice(i, 1)[0]; p?.settle(a); await flush(); await flush(); };
    const cf = (visits: number) => ({ status: 200, json: {
        ok: true, configured: true, range: { name: '7d', from: '2026-12-08T00:00:00Z', to: '2026-12-14T23:59:59Z', days: 7, timeZone: 'UTC' },
        overview: { visits, internalVisits: 40 }, channels: { search: 50, ai: 5, social: 20, other: 15, direct: 30, internal: 40 },
        sources: [{ host: 'www.google.com', channel: 'search', provider: '', visits: 45, pageViews: 60 }, { host: 'www.bing.com', channel: 'search', provider: '', visits: 5, pageViews: 5 },
            { host: 'chatgpt.com', channel: 'ai', provider: 'ChatGPT', visits: 5, pageViews: 6 }, { host: 'discord.com', channel: 'social', provider: '', visits: 20, pageViews: 22 },
            { host: 'expanding.land', channel: 'other', provider: '', visits: 15, pageViews: 15 }, { host: '', channel: 'direct', provider: '', visits: 30, pageViews: 31 },
            { host: 'www.legendmod.ml', channel: 'internal', provider: '', visits: 40, pageViews: 90 }],
        pages: [{ host: 'www.legendmod.ml', path: '/', visits: 50, pageViews: 70 }, { host: 'legendmod.ml', path: '/', visits: 5, pageViews: 5 }].concat(
            Array.from({ length: 12 }, (_v, i) => ({ host: 'www.legendmod.ml', path: '/p' + i + '.html', visits: 20 - i, pageViews: 20 })))
    } });
    const wa = (n: number) => ({ status: 200, json: {
        ok: true, range: { from: '2026-12-08', to: '2026-12-14' }, sessions: n,
        engagement: { sessions: n, visible: [{ seconds: 10, sessions: 20 }, { seconds: 30, sessions: 15 }, { seconds: 60, sessions: 12 }, { seconds: 180, sessions: 5 }, { seconds: 600, sessions: 2 }, { seconds: 1800, sessions: 0 }] }
    } });
    check('monitor: one load asks Cloudflare for the chosen period only (no host, page, country, device or compare filter) and the opt-in report',
        pending.length === 2 && pending.some((p) => /\/history\/website\?range=7d$/.test(p.url)) && pending.some((p) => /\/wa\/v1\/admin\/report\?from=\d{4}-\d{2}-\d{2}&to=/.test(p.url)), pending.map((p) => p.url));
    await answer('/history/website', cf(160));
    await answer('/wa/v1/admin/report', wa(25));
    const src = node('lm-web-sources').innerHTML;
    const groups = Array.from(src.matchAll(/<tr class="lm-web-group"><th scope="rowgroup">([^<]+)<\/th>/g)).map((m) => m[1]);
    const shares = Array.from(src.matchAll(/(\d+(?:\.\d)?)%/g)).map((m) => Number(m[1]));
    check('monitor: who sends people: one table grouped Search, AI, Social, Other sites, Direct, with the top sites; no own pages',
        JSON.stringify(groups) === JSON.stringify(['Search', 'AI assistants', 'Social &#38; community', 'Other sites', 'Direct / unknown']) &&
        /www\.google\.com/.test(src) && /ChatGPT · chatgpt\.com/.test(src) && /expanding\.land/.test(src) && !/legendmod\.ml|Own pages/.test(src) && src.indexOf('www.google.com') < src.indexOf('www.bing.com'), { groups, src: src.slice(0, 300) });
    check('monitor: the share only on the channel rows (it adds up to 100% once); site rows show visits only',
        shares.length === 5 && Math.abs(shares.reduce((a, b) => a + b, 0) - 100) < 0.5 && /<td class="lm-web-host">www\.google\.com<\/td><td class="lm-web-num">45<\/td><td><\/td>/.test(src), shares);
    const pages = node('lm-web-pages').innerHTML;
    check('monitor: landing pages: the top 10, both host names together', (pages.match(/<tr>/g) || []).length === 10 && /<td>\/<\/td><td class="lm-web-num">55<\/td>/.test(pages), pages.slice(0, 200));
    check('monitor: cards: visits, average and median time on site with "from N visitors"',
        node('lm-web-visits').textContent === '160' && node('lm-web-avg').textContent === '≈ 3 min 7 s' && node('lm-web-median').textContent === '30 s – 1 min' &&
        node('lm-web-avg-sub').textContent === 'estimate from daily totals (25 opted-in entries)' && node('lm-web-median-sub').textContent === 'estimate from daily totals (25 opted-in entries)',
        { avg: node('lm-web-avg').textContent, median: node('lm-web-median').textContent, sub: node('lm-web-avg-sub').textContent });
    /* a failed new request clears only its own panels: old values are never shown as the new period's */
    node('lm-web-range').value = '30d';
    (node('lm-web-range').listeners['change'] || []).forEach((fn) => fn());
    await answer('/history/website', { status: 200, json: { ok: false, error: 'timeout' } });
    await answer('/wa/v1/admin/report', wa(19));
    check('monitor: a failed Cloudflare answer clears its panels and says so; the opt-in answer still loads',
        node('lm-web-visits').textContent === '—' && node('lm-web-sources').innerHTML === '' && node('lm-web-pages').innerHTML === '' && node('lm-web-status').warn, { status: node('lm-web-status').textContent });
    check('monitor: under 20 opted-in visits the time cards show "—" and no sample line',
        node('lm-web-avg').textContent === '—' && node('lm-web-median').textContent === '—' && node('lm-web-avg-sub').textContent === '');
    (node('lm-web-range').listeners['change'] || []).forEach((fn) => fn());
    await answer('/wa/v1/admin/report', wa(25));
    await answer('/history/website', cf(170));
    (node('lm-web-range').listeners['change'] || []).forEach((fn) => fn());
    await answer('/wa/v1/admin/report', new Error('offline'));
    await answer('/history/website', cf(180));
    check('monitor: a failed opt-in answer clears the time cards; Cloudflare still loads',
        node('lm-web-avg').textContent === '—' && node('lm-web-avg-sub').textContent === '' && node('lm-web-visits').textContent === '180' && node('lm-web-status').warn);
    /* WA-R06 (review 7720689390): a new period empties the panels at once; one answer fills only its own panels */
    const change = (): void => { (node('lm-web-range').listeners['change'] || []).forEach((fn) => fn()); };
    change();
    await answer('/wa/v1/admin/report', wa(25));
    await answer('/history/website', cf(190));
    const shownBefore = node('lm-web-visits').textContent === '190' && node('lm-web-avg').textContent !== '—';
    node('lm-web-range').value = '90d';
    change();
    const pendingBoth = node('lm-web-visits').textContent === '—' && node('lm-web-sources').innerHTML === '' && node('lm-web-pages').innerHTML === '' &&
        node('lm-web-avg').textContent === '—' && node('lm-web-median').textContent === '—' && node('lm-web-avg-sub').textContent === '';
    await answer('/history/website', cf(200));
    const oneSettled = node('lm-web-visits').textContent === '200' && node('lm-web-avg').textContent === '—';
    change();
    change();
    const rapid = node('lm-web-visits').textContent === '—' && pending.length === 5;
    while (pending.length) { const p = pending.shift(); p?.settle(p.url.indexOf('/history/') >= 0 ? cf(210) : wa(25)); await flush(); await flush(); }
    check('monitor (WA-R06): a new period shows "—" in every panel until its own answers arrive (never the old period\'s values), one settled answer fills only its panels, rapid changes keep only the newest answers',
        shownBefore && pendingBoth && oneSettled && rapid && node('lm-web-visits').textContent === '210', { shownBefore, pendingBoth, oneSettled, rapid, visits: node('lm-web-visits').textContent });
    /* WA-R05: entry and mark counts that are not one nested population, or no mark at all, show "—" (no clamp); otherwise
     * an aggregate estimate, never a cohort bound (review 7748073096) */
    const waRows = (n: number, counts: number[]) => ({ status: 200, json: { ok: true, range: { from: '2026-12-08', to: '2026-12-14' }, sessions: n,
        engagement: { sessions: n, visible: [10, 30, 60, 180, 600, 1800].map((seconds, i) => ({ seconds, sessions: counts[i] ?? 0 })) } } });
    const timeFor = async (n: number, counts: number[]): Promise<string> => {
        change();
        await answer('/history/website', cf(100));
        await answer('/wa/v1/admin/report', waRows(n, counts));
        return node('lm-web-avg').textContent + ' | ' + node('lm-web-median').textContent + ' | ' + node('lm-web-avg-sub').textContent;
    };
    const above = await timeFor(20, [40, 35, 30, 25, 22, 21]);
    const notNested = await timeFor(25, [5, 20, 18, 8, 2, 0]);
    const noMarks = await timeFor(20, [0, 0, 0, 0, 0, 0]);
    const allLong = await timeFor(20, [20, 20, 20, 20, 20, 20]);
    const coherent = await timeFor(25, [20, 15, 12, 5, 2, 0]);
    check('monitor (WA-R05, review 7748073096): time cards show "—" for marks above the entries, marks that are not nested or no mark at all; otherwise an aggregate estimate (≈, never a ≥ cohort bound) labelled as one',
        above === '— | — | ' && notNested === '— | — | ' && noMarks === '— | — | ' && allLong === '≈ 30 min | 30 min+ | estimate from daily totals (20 opted-in entries)' &&
        coherent === '≈ 3 min 7 s | 30 s – 1 min | estimate from daily totals (25 opted-in entries)', { above, notNested, noMarks, allLong, coherent });
    /* review 7742527403 (P3): the whole seconds first (an estimate of 119.75 s read "1 min 60 s"); a lower bound of 119.5 s
     * is floored ("≥ 1 min 59 s", never rounded up to 2 min) */
    const carry = await timeFor(20, [20, 18, 17, 1, 0, 0]);
    const floored = await timeFor(20, [13, 11, 10, 1, 1, 1]);
    check('monitor (#260 reviews 7742527403, 7748073096): durations carry seconds into minutes (119.75 s is "≈ 2 min", not "1 min 60 s"); sessions past the last mark are an estimate at its edge, never a ≥ bound',
        carry.indexOf('≈ 2 min |') === 0 && floored === '≈ 2 min 30 s | 30 s – 1 min | estimate from daily totals (20 opted-in entries)' && !/≥/.test(carry + floored), { carry, floored });
    /* WA-R13 (review 7753585453): the same nested counts with counters the intake could not keep (overflow 30) may miss
     * marks: "—", not an estimate; with overflow 0 the estimate as before; the Cloudflare panels are not touched */
    const timeOver = async (overflow: number): Promise<string> => {
        change();
        await answer('/history/website', cf(100));
        const rows = waRows(100, [80, 60, 50, 0, 0, 0]);
        (rows.json as Record<string, unknown>)['overflow'] = overflow;
        await answer('/wa/v1/admin/report', rows);
        return node('lm-web-avg').textContent + ' | ' + node('lm-web-median').textContent + ' | ' + node('lm-web-avg-sub').textContent + ' | ' + node('lm-web-visits').textContent;
    };
    const over0 = await timeOver(0), over30 = await timeOver(30);
    check('monitor (WA-R13, review 7753585453): a period whose intake overflowed (counters not kept) shows "—" for the time on site, not the estimate the same counts give without overflow; visits still load',
        over0 === '≈ 1 min 10 s | 30 s – 1 min | estimate from daily totals (100 opted-in entries) | 100' && over30 === '— | — |  | 100', { over0, over30 });
    /* WA-R07: a sampled answer is marked ≈, visits past the top source list are a row that counts in the shares, a cut page list says so */
    const cfPartial = cf(160) as { status: number; json: Record<string, unknown> };
    (cfPartial.json['overview'] as Record<string, unknown>)['notInTopSources'] = 20;
    cfPartial.json['sampling'] = { sampleInterval: 10, sampled: true };
    cfPartial.json['truncated'] = { sources: true, pages: true };
    change();
    await answer('/wa/v1/admin/report', wa(25));
    await answer('/history/website', cfPartial);
    const psrc = node('lm-web-sources').innerHTML, ppages = node('lm-web-pages').innerHTML;
    const pshares = Array.from(psrc.matchAll(/(\d+(?:\.\d)?)%/g)).map((m) => Number(m[1]));
    const pvisits = node('lm-web-visits').textContent;
    const fullCf = cf(160);
    change();
    await answer('/wa/v1/admin/report', wa(25));
    await answer('/history/website', fullCf);
    const plain = node('lm-web-visits').textContent === '160' && !/Not in the top list/.test(node('lm-web-sources').innerHTML) && !/Partial/.test(node('lm-web-pages').innerHTML);
    check('monitor (WA-R07): sampled counts are marked ≈; visits past the top source list are their own row and count in the shares (the listed channels no longer add up to 100% alone); a cut landing list says so in one line; a complete answer shows none of it',
        pvisits === '≈ 160' && plain && /Not in the top list<\/th><td class="lm-web-num">≈ 20<\/td><td class="lm-web-num">14\.3%/.test(psrc) &&
        pshares.length === 6 && Math.abs(pshares.reduce((a, b) => a + b, 0) - 100) < 0.5 && /≈ 50/.test(psrc) && /Partial: only the most viewed pages were checked\./.test(ppages), { pshares, psrc: psrc.slice(-260), ppages: ppages.slice(-160) });
    /* WA-R08 (review 7730825008): visits past the top list show with no listed channel; a cut page list says so with no
     * page row; sampled site and landing counts carry the ≈ of the channel totals */
    const cfEdge = cf(30) as { status: number; json: Record<string, unknown> };
    cfEdge.json['overview'] = { visits: 30, internalVisits: 10, notInTopSources: 20 };
    cfEdge.json['channels'] = { search: 0, ai: 0, social: 0, other: 0, direct: 0, internal: 10 };
    cfEdge.json['sources'] = [{ host: 'www.legendmod.ml', channel: 'internal', provider: '', visits: 10, pageViews: 12 }];
    cfEdge.json['pages'] = [{ host: 'www.legendmod.ml', path: '/', visits: 0, pageViews: 3 }];
    cfEdge.json['truncated'] = { sources: true, pages: true };
    change();
    await answer('/wa/v1/admin/report', wa(25));
    await answer('/history/website', cfEdge);
    const esrc = node('lm-web-sources').innerHTML, epages = node('lm-web-pages').innerHTML;
    const cfSampled = cf(160) as { status: number; json: Record<string, unknown> };
    cfSampled.json['sampling'] = { sampleInterval: 10, sampled: true };
    change();
    await answer('/wa/v1/admin/report', wa(25));
    await answer('/history/website', cfSampled);
    const ssrc = node('lm-web-sources').innerHTML, spages = node('lm-web-pages').innerHTML;
    check('monitor (WA-R08): visits past the top list show as their own row when no listed channel has visits; a cut page list with no page row still says it is partial; sampled site and landing counts are marked ≈ like the channel totals',
        /Not in the top list<\/th><td class="lm-web-num">20<\/td><td class="lm-web-num">100(?:\.0)?%/.test(esrc) && !/No data for this period/.test(esrc) &&
        /Partial: only the most viewed pages were checked\./.test(epages) &&
        /<td class="lm-web-host">www\.google\.com<\/td><td class="lm-web-num">≈ 45<\/td>/.test(ssrc) && /<td>\/<\/td><td class="lm-web-num">≈ 55<\/td>/.test(spages),
        { esrc: esrc.slice(0, 260), epages, ssrc: ssrc.slice(0, 300), spages: spages.slice(0, 120) });
    /* WA-R14: dataSince coverage qualification (90d extending before recorded history vs fully covered range, no history vs verified zero) */
    const waCov = (from: string, to: string, dataSince: string | null, n: number, counts: number[], overflow = 0) => ({
        status: 200,
        json: {
            ok: true, range: { from, to }, dataSince, sessions: n, overflow,
            engagement: { sessions: n, visible: [10, 30, 60, 180, 600, 1800].map((seconds, i) => ({ seconds, sessions: counts[i] ?? 0 })) }
        }
    });
    node('lm-web-range').value = '90d';
    change();
    await answer('/history/website', cf(120));
    await answer('/wa/v1/admin/report', waCov('2026-09-16', '2026-12-14', '2026-12-08', 25, [20, 15, 12, 5, 2, 0]));
    const r90PartialSub = node('lm-web-avg-sub').textContent;
    const r90PartialStatus = node('lm-web-status').textContent;
    const r90PartialWarn = node('lm-web-status').warn;
    change();
    await answer('/history/website', cf(120));
    await answer('/wa/v1/admin/report', waCov('2026-09-16', '2026-12-14', '2026-09-01', 25, [20, 15, 12, 5, 2, 0]));
    const r90FullSub = node('lm-web-avg-sub').textContent;
    const r90FullStatus = node('lm-web-status').textContent;
    change();
    await answer('/history/website', cf(120));
    await answer('/wa/v1/admin/report', waCov('2026-09-16', '2026-12-14', null, 0, [0, 0, 0, 0, 0, 0]));
    const noHistSub = node('lm-web-avg-sub').textContent;
    const noHistStatus = node('lm-web-status').textContent;
    change();
    await answer('/history/website', cf(120));
    await answer('/wa/v1/admin/report', waCov('2026-12-08', '2026-12-14', '2026-12-01', 0, [0, 0, 0, 0, 0, 0]));
    const zeroVerSub = node('lm-web-avg-sub').textContent;
    const zeroVerStatus = node('lm-web-status').textContent;
    change();
    await answer('/history/website', cf(120));
    await answer('/wa/v1/admin/report', waCov('2026-09-16', '2026-12-14', '2026-12-08', 25, [20, 15, 12, 5, 2, 0], 5));
    const overPartSub = node('lm-web-avg-sub').textContent;
    check('monitor (WA-R14): 90d range extending before dataSince qualifies estimate and status (non-warn) while fully covered range stays unqualified, and null dataSince is distinguished from verified zero',
        /estimate from daily totals \(25 opted-in entries\) · recorded from 2026-12-08/.test(r90PartialSub) &&
        /recorded from 2026-12-08/.test(r90PartialStatus) && !r90PartialWarn &&
        r90FullSub === 'estimate from daily totals (25 opted-in entries)' && r90FullStatus === '' &&
        /No recorded opt-in history yet/.test(noHistSub) && /No recorded opt-in history yet/.test(noHistStatus) &&
        /0 opted-in entries recorded in period/.test(zeroVerSub) && zeroVerStatus === '' &&
        /unavailable \(counter cap reached\); recorded from 2026-12-08/.test(overPartSub),
        { r90PartialSub, r90PartialStatus, r90PartialWarn, r90FullSub, r90FullStatus, noHistSub, zeroVerSub, overPartSub });
    const page = read('monitor/website.html');
    const body = page.slice(0, page.indexOf('<!-- lm-monitor-common:start -->'));
    check('monitor page: one period select, visits, time cards, who sends people and landing pages only',
        !/id="lm-web-(?:host|path|country|device|compare|apply|refresh|from|to|channel|csv|played)"|lm-wa-|lm-web-perf|lm-web-trend|lm-web-countries|Source: Cloudflare Web Analytics of|Web Vitals|Own pages|Started playing|How they find us|Data: Cloudflare/.test(body) &&
        /<option value="today"[\s\S]*<option value="7d"[\s\S]*<option value="30d"[\s\S]*<option value="90d"/.test(body));
}

adapterChecks().then(monitorChecks).then(() => {
    console.log('\n' + passed + ' passed, ' + failed + ' failed');
    process.exit(failed ? 1 : 0);
}, (e: unknown) => { console.log('FAIL adapter checks threw: ' + String(e instanceof Error ? e.stack : e)); process.exit(1); });
