/* #260 Website & Acquisition Analytics, offline (mock Cloudflare GraphQL fixtures, no network, about a second):
 *  1. lib/lm-web-analytics.js: one Cloudflare beacon per eligible document; none on other hosts, the Monitor,
 *     with Global Privacy Control / Do Not Track or inside a same-origin frame whose parent has it;
 *  2. server/lm-server/web-analytics.js: the source classifier (AI providers, search, social, other, direct,
 *     own pages; host boundaries and aliases), the allowlisted parameters, the report built from a fixture,
 *     cache, coalescing, the upstream budget, stale-while-error, not configured, and no credential in any answer;
 *  3. server.ts serves /history/website only behind the monitor key check;
 *  4. the Monitor Website page: CSV cells are spreadsheet-safe (LMMonitorCommon.csvCell).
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
    const excluded = ['monitor/index.html', 'monitor/history.html', 'monitor/website.html', 'voice/index.html', 'faq.html', 'Lc/auth/discord/relay.html', 'LMexpress/engine/captcha.html'];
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
    check('website page: Monitor login, Live/History/Website navigation, CSV export, no beacon', /id="login-overlay"/.test(page) && /href="index.html"/.test(page) && /href="history.html"/.test(page) && /aria-current="page"[^>]*>Website|Website<\/a>/.test(page) && /id="lm-web-csv"/.test(page) && !/cloudflareinsights|lm-web-analytics/.test(page));
}

adapterChecks().then(() => {
    console.log('\n' + passed + ' passed, ' + failed + ' failed');
    process.exit(failed ? 1 : 0);
}, (e: unknown) => { console.log('FAIL adapter checks threw: ' + String(e instanceof Error ? e.stack : e)); process.exit(1); });
