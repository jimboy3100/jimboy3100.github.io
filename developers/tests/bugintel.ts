/* #254 Bug Intelligence offline fixtures: client error groups and the VPS diagnostics store (synthetic data only)
 *  1. the client: the error groups of rooms/private-rooms.js (normalized signature, bounded map, origin
 *     classes, no private value in a group, Copy debug info lists them);
 *  2. the VPS: server/lm-server/diagnostics.js on an in-memory SQLite with a fake GitHub (no network).
 * Run: node developers/tests/bugintel.js (about a second) */
'use strict';
import fs = require('fs');
import vm = require('vm');
import path = require('path');
import sourceAst = require('./lib/source-ast');

const root = path.resolve(__dirname, '../..');
let failed = 0, passed = 0;
function check(name: string, ok: boolean, detail?: unknown): void {
    if (ok) { passed++; console.log('PASS ' + name); }
    else { failed++; console.log('FAIL ' + name + (detail === undefined ? '' : '\n     ' + JSON.stringify(detail).slice(0, 1500))); }
}
const J = (v: unknown): string => JSON.stringify(v);

/* 1. client error groups */
interface Group { key: string; kind: string; cls: string; src: string; text: string; at: string[]; build: string; first: number; last: number; n: number }
interface Groups { byKey: Record<string, Group>; list: Group[]; dropped: number }
interface WireIncident { kind: string; cls: string; src: string; why?: string; text?: string; at?: string[]; n: number }
/* the client side, kept for the wire contract checks of part 2 (#254 BGI-R06) */
const client: {
    note: (kind: string, msg: unknown, file: unknown, line: unknown, stack: unknown, tag?: string) => Group | null;
    reset: () => void; normalize: (s: string) => string; wire: () => WireIncident[] | undefined; version: () => unknown
} = { note: () => null, reset: () => undefined, normalize: (s) => s, wire: () => undefined, version: () => undefined };
{
    const pr = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/rooms/private-rooms.js'), 'utf8'), 'private-rooms.js');
    const ctx: Record<string, unknown> = {
        Math, Number, String, JSON, Object, Date, navigator: { userAgent: 'TestAgent/1.0' },
        location: { host: 'www.legendmod.ml', hostname: 'www.legendmod.ml' }, OgVer: '3.999', LMVersion: '2.0',
        innerWidth: 800, innerHeight: 600, devicePixelRatio: 1, document: { querySelector: () => null },
        legendmod: { serverType: 'private' }, _lmRecentErrors: [] as string[],
        _lmErrorGroups: { byKey: {}, list: [], dropped: 0 }
    };
    ctx['window'] = ctx;
    vm.createContext(ctx);
    vm.runInContext(['LM_ERROR_GROUPS_MAX', 'LM_FIRST_PARTY_HOSTS', 'lmNormalizeErrorText', 'LM_DIAG_MAX_FRAMES', 'LM_DIAG_ERR_TYPES', 'LM_SAFE_ERROR_PATTERNS', 'lmSafeErrorText', 'lmErrorSource', 'lmParseStackMeta', 'lmErrorFrames', 'lmErrorClass', 'lmErrorCauses',
        '_lmDiagNextEp', '_lmDiagOps', '/_lmDiagOpsByOp', '/_lmDiagOpMeta', '/_lmDiagLastDecision', '/_lmDiagDecisionsByOp', '/_lmDiagDecisionMeta',
        'LM_DIAG_CAUSAL_TTL_MS', 'lmDiagBeginEp', 'LM_DIAG_DECISION_AGE_BUCKETS', 'LM_DIAG_OP_OWNERS', 'LM_DIAG_OP_STAGES', 'LM_DIAG_OP_OUTCOMES', 'LM_DIAG_DECISION_OWNERS', 'LM_DIAG_DECISION_GATES', 'LM_DIAG_DECISION_RESULTS', 'LM_DIAG_DECISION_REASONS', 'LM_DIAG_DECISION_OVERRIDES', 'LM_DIAG_DECISION_ENUM_VALS',
        'LM_DIAG_OP_RE', 'lmDiagOpKeyOf', 'lmDiagOp', 'LM_DIAG_SAFE_SETTING_KEYS', 'LM_DIAG_DECISION_OWNER_GATES', 'LM_DIAG_OP_OWNER_STAGES', 'LM_DIAG_SETTING_ALLOWED', 'lmDiagDecision', 'lmDiagCaptureCoherent', 'lmDiagClearCausalBuffers', 'lmDiagBucketCount', 'lmDiagBucketMs', 'lmDiagStateDto',
        'lmDiagHealthySnap', 'lmDiagBuildString', 'lmErrorCausesMeta', 'lmDiagCallerKeyFrames',
        'lmNoteErrorGroup', 'lmDebugReport', 'lmDebugReportMinimal'].map((s) => pr.symbol(s)).join('\n'), ctx);
    /* the store's room keeper (#264 DCE-01) and evidence schemas (#264 DCE-13/14); absent in older sources */
    for (const s of ['LM_ERROR_SAMPLES_MAX', 'LM_DIAG_EV_COUNT', 'LM_DIAG_EV_SECONDS', 'LM_DIAG_EV_MS', 'LM_DIAG_EV_CLOSE', 'LM_DIAG_EV_SERVER', 'LM_DIAG_EV_NET', 'LM_DIAG_EV_VIS', 'LM_DIAG_EV_REN', 'LM_DIAG_EV_ROLE', 'LM_DIAG_EV_GAMEMODE', 'LM_DIAG_EV_HOSTCLASS', 'LM_DIAG_EV_ERRNAME', 'LM_DIAG_EV_ERRREASON', 'LM_DIAG_EV_PROVIDER', 'LM_DIAG_EV_ASSETCLASS', 'LM_DIAG_EV_FAILKIND', 'LM_DIAG_EV_SLOWPHASE', 'LM_DIAG_EV_ENDPOINT', 'LM_DIAG_EV_FEATURE', 'LM_DIAG_RECONNECT_EVIDENCE', 'LM_DIAG_WORLD_EVIDENCE', 'LM_DIAG_RELAY_EVIDENCE', 'LM_DIAG_LOADER_EVIDENCE', 'LM_DIAG_RENDER_EVIDENCE', 'LM_DIAG_PERF_EVIDENCE', 'LM_DIAG_PACKET_EVIDENCE', 'LM_DIAG_OP_EVIDENCE', 'LM_DIAG_EVIDENCE', 'LM_DIAG_EVIDENCE_SHAPE', 'lmDiagEvidence', 'lmErrorCausesMeta', 'lmDiagCallerKeyFrames', 'lmErrorShape', 'lmErrorGroupSample', 'lmErrorGroupSettled', 'lmErrorGroupRank', 'lmErrorGroupAdd', 'LM_RESOURCE_CATEGORIES', 'lmResourceCategory', 'LM_DIAG_WHY', 'LM_DIAG_CTX_VALUE', 'LM_DIAG_CTX', 'lmDiagRole', 'lmDiagCtx', 'LM_DIAG_RESOURCE_ASSETS', 'lmDiagResourceAsset', 'lmDiagResourceStage', 'lmDiagErrName', 'lmDiagErrReason', 'lmDiagHostClass', 'lmDiagServerFamily', 'lmDiagGameMode', 'lmDiagBootHost']) { try { vm.runInContext(pr.symbol(s), ctx); } catch (e) { /* older source */ } }
    /* the memo of the last error (#254 BGI-R06); absent in older sources */
    try { vm.runInContext(pr.symbol('lmErrorGroupMemo'), ctx); } catch (e) { /* older source */ }
    const note = (kind: string, msg: unknown, file: unknown, line: unknown, stack: unknown, tag = ''): Group | null =>
        (vm.runInContext('lmNoteErrorGroup', ctx) as (...a: unknown[]) => Group | null)(kind, msg, file, line, stack, tag, 1000);
    const groups = (): Groups => ctx['_lmErrorGroups'] as Groups;
    const reset = (): void => { ctx['_lmErrorGroups'] = { byKey: {}, list: [], dropped: 0 }; };

    const lmFile = 'https://www.legendmod.ml/LMexpress/engine/core/render/render-frame.js?v=3999';
    const stack = (line: number): string => "TypeError: Cannot read properties of undefined (reading 'mass')\n" +
        '    at drawCells (' + lmFile + ':' + line + ':17)\n    at Object.frame (' + lmFile + ':' + (line + 40) + ':5)\n' +
        '    at https://agar.io/agario.core.js:1:2';
    for (let i = 0; i < 10000; i++) note('error', "Cannot read properties of undefined (reading 'mass')", lmFile, 120 + (i % 3), stack(120 + (i % 3)));
    const g = groups();
    const first = g.list[0];
    check('BGI-08 a repeated identical error (10,000 times, line numbers of other builds) is one group with an exact count',
        g.list.length === 1 && !!first && first.n === 10000 && first.cls === 'first' && first.src === 'LMexpress/engine/core/render/render-frame.js' &&
        first.text === 'Cannot read properties of undefined (reading `mass`)' && first.at[0] === 'LMexpress/engine/core/render/render-frame.js:120:17 drawCells' &&
        first.at.length === 2 && first.build === '3.999', J(g.list));

    note('error', "Cannot read properties of undefined (reading 'skin')", lmFile, 120, stack(120).replace("'mass'", "'skin'"));
    note('error', "Cannot read properties of undefined (reading 'mass')", lmFile, 900, stack(900).replace('drawCells', 'drawFood'));
    note('rejection', "Cannot read properties of undefined (reading 'mass')", '', 0, stack(120));
    check('BGI-05 different faults stay apart: another property, another function, a rejection',
        groups().list.length === 4, J(groups().list.map((x) => x.key)));

    reset();
    const secret = ['SyntheticNick42', 'ROOMSECRET9', 'tok_SYNTH_abcdefghijklmnopqrstuvwxyz', 'synthetic.person@example.invalid', '203.0.113.77'];
    note('error', 'Unknown skin "SyntheticNick42" at wss://example.invalid/ROOMSECRET9?token=tok_SYNTH_abcdefghijklmnopqrstuvwxyz', lmFile, 5, '');
    note('error', "join failed 'SyntheticNick42' synthetic.person@example.invalid from 203.0.113.77 tok_SYNTH_abcdefghijklmnopqrstuvwxyz", lmFile, 6, '');
    note('rejection', '"SyntheticNick42"', '', 0, '');
    const all = J(groups().list);
    check('BGI-04 no private value in a group: addresses, quoted values, mails, numbers and long ids are taken out',
        secret.every((s) => all.indexOf(s) < 0) && J(groups().list.map((x) => x.text)) === J(['Unknown skin ? at <url>', 'join failed ? <email> from # #', '?']), all);

    reset();
    note('error', 'Script error.', '', 0, '');
    note('error', 'boom', 'chrome-extension://abcdef/content.js', 3, '');
    note('error', 'boom', 'https://cdn.example.invalid/lib.js', 3, '');
    note('error', 'boom', 'https://agar.io/agario.core.js', 3, '');
    note('resource', '', '', 0, '', 'IMG');
    note('resource', '', '', 0, '', 'SCRIPT');
    note('error', 'boom', 'https://jimboy3100.github.io/LMexpress/a.js?x=1', 3, '');
    const cls = groups().list.map((x) => x.cls + ':' + x.src);
    check('BGI-02 origin classes: cross-origin, extension and other origins are external, failed resources their own class (tag only, no address), first-party hosts first',
        J(cls) === J(['ext:cross-origin', 'ext:extension', 'ext:other-origin', 'resource:img', 'resource:script', 'first:LMexpress/a.js']) &&
        groups().list.length === 6, J(cls));

    reset();
    for (let i = 0; i < 60; i++) note('error', 'fault kind ' + String.fromCharCode(65 + (i % 26)) + String.fromCharCode(65 + Math.floor(i / 26)), lmFile, 1, '');
    for (let i = 0; i < 5; i++) note('error', 'fault kind AA', lmFile, 1, '');
    check('BGI-03 at most 50 groups; the other errors only counted, a known group still counts',
        groups().list.length === 50 && groups().dropped === 10 && (groups().list[0] || { n: 0 }).n === 6, J([groups().list.length, groups().dropped]));

    const minimal = String(vm.runInContext('lmDebugReportMinimal()', ctx));
    ctx['LMSmallTools'] = { redactReport: (t: string) => t };
    const full = String(vm.runInContext('lmDebugReport()', ctx));
    check('Copy debug info: the full report lists the groups (most frequent first), the fixed-field report counts them only',
        /Error groups: 50, occurrences 55, not grouped 10/.test(minimal) && /Error groups \(50, 10 more errors not grouped\):\n {2}6x first error LMexpress\/engine\/core\/render\/render-frame\.js: fault kind AA/.test(full),
        [minimal, full.slice(0, 600)]);

    /* the wire contract owners (absent before #254 BGI-R06: the checks of part 2 then fail) */
    for (const s of ['LM_ERROR_NORMALIZATION_VERSION', 'LM_ERROR_WIRE_PATH', 'lmErrorWirePath', 'lmErrorWireOf', 'lmErrorWireIncidents']) {
        try { vm.runInContext(pr.symbol(s), ctx); } catch (e) { /* missing: reported by the checks that use it */ }
    }
    client.note = note;
    client.reset = reset;
    client.normalize = (s) => String((vm.runInContext('lmNormalizeErrorText', ctx) as (m: unknown) => string)(s));
    client.wire = () => (typeof ctx['lmErrorWireIncidents'] === 'function' ? (ctx['lmErrorWireIncidents'] as () => WireIncident[])() : undefined);
    client.version = () => ctx['LM_ERROR_NORMALIZATION_VERSION'];

    /* bounded work in an error burst: a 1 MB message and a 100 KB stack, 10,000 times */
    reset();
    const huge = 'x'.repeat(1 << 20), hugeStack = ('    at f (' + lmFile + ':1:1)\n').repeat(2000);
    const t0 = Date.now();
    for (let i = 0; i < 10000; i++) note('error', huge, lmFile, 1, hugeStack);
    const burstMs = Date.now() - t0;
    console.log('     (10,000 errors with a 1 MB message and a 100 KB stack grouped in ' + burstMs + ' ms)');
    check('BGI-R06 an error burst costs bounded work: 10,000 huge errors are one group, grouped in under 1 s',
        groups().list.length === 1 && (groups().list[0] || { n: 0 }).n === 10000 && burstMs < 1000, [groups().list.length, burstMs]);
}

/* 2. the VPS intake and incident store (server/lm-server/diagnostics.js) on an in-memory SQLite with a fake
 * GitHub (no network): schema, privacy, dedupe, thresholds, publisher idempotency and budgets, regression,
 * suppression, merge, admin auth, retention */
interface DiagView {
    id: string; kind: string; cls: string; src: string; text: string; at: string[]; occurrences: number; reports: number;
    reportingSessions24h: number; builds: Record<string, number>; status: string; privateReview: boolean; issue: number | null;
    candidate: boolean; reasons: string[]; regressionBuild: string; mergedInto: string; ownOccurrences: number; ownReports: number;
    members: number; publish: string; sampleBuild: string
}
interface DiagAnswer { status: number; body: Record<string, unknown> }
interface DiagStore {
    handle(r: { method: string; path: string; query: URLSearchParams; headers: Record<string, string>; body: string; ip: string }): DiagAnswer;
    handleAsync(r: { method: string; path: string; query: URLSearchParams; headers: Record<string, string>; body: string; ip: string }, g: FakeGithub | null): Promise<DiagAnswer>;
    handleHealthSummary(method: string, path: string, query: URLSearchParams): DiagAnswer;
    view(id: string): DiagView | null;
    summary(): Record<string, unknown>;
    publish(g: FakeGithub): Promise<{ created: number; linked: number; skipped: string[] }>;
    updateSummaries(g: FakeGithub): Promise<number>;
    expire(): { batches: number; sessions: number; incidents: number };
}
interface DiagModule {
    createDiagnostics(db: unknown, o: { adminKey: string; monitorKeySha256?: string; now?: () => number; threshold?: { sessions24h?: number; newIssuesPerDay?: number }; autoPublish?: boolean; batchRowsMax?: number; maxIncidents?: number }): DiagStore;
    DIAG_CODES?: Record<string, { component: string; category: string }>;
    RESOURCE_CATEGORIES?: readonly string[];
    RESOURCE_ASSETS?: Readonly<Record<string, string>>;
    OPTIONAL_RESOURCE_ASSETS?: readonly string[];
    RECOVERABLE_RESOURCE_ASSETS?: readonly string[];
    incidentId(i: { kind: string; cls: string; src: string; fn: string; text: string }): string;
    validateBatch(body: string): unknown;
    tsMapOf(tsMapsText: string | null | undefined, jsPath: string, line: number, col: number): string;
    normalizeText(s: string): string;
    actionableLead(src: string, evidenceState: string, samples: Array<{ ev: Record<string, string | number | string[]>; n: number; build: string; first: number; last: number }>,
        stackSample?: { kind: string; exceptionFrames?: string[] } | null,
        freezeSummary?: { stallMs: number; measuredMs: number; unattributedMs: number; confidence: string; contributors: Record<string, number>; topScopes?: Array<{ stage: string; stageId: number; role: string; inclusiveMs: number; exclusiveMs: number; overlapMs: number }>; loafScripts?: Array<{ src: string; hostClass: string; fn?: string; invokerType: string; invoker?: string; ms: number; styleMs?: number }> } | null):
        { status: string; finding: string; next: string };
    addEvidence(json: string | undefined, ev: Record<string, string | number | string[]>, build: string, n: number, t: number, ctx?: string, revision?: string): string;
    mapBundleFrame(mapText: string | null | undefined, file: string, line: number, col: number): { path: string; line: number; column: number } | null;
    NORMALIZATION_VERSION: number;
}
interface FakeGithub {
    issues: Array<{ number: number; title: string; body: string; labels: readonly string[] }>;
    comments: Array<{ issue: number; marker: string; body: string }>;
    loseNextAnswer: boolean;
    hideFinds: number;
    onFind: (() => void) | null;
    onCreate: (() => void) | null;
    findIssueByMarker(marker: string): Promise<{ number: number; state: string } | null>;
    createIssue(title: string, body: string, labels: readonly string[]): Promise<{ number: number }>;
    upsertComment(issue: number, marker: string, body: string): Promise<void>;
}
function fakeGithub(): FakeGithub {
    const g: FakeGithub = {
        issues: [], comments: [], loseNextAnswer: false, hideFinds: 0, onFind: null, onCreate: null,
        async findIssueByMarker(marker) {
            await Promise.resolve();
            if (g.onFind) g.onFind();
            if (g.hideFinds > 0) { g.hideFinds--; return null; }          /* delayed search visibility */
            const i = g.issues.find((x) => x.body.indexOf('<!-- ' + marker + ' -->') === 0);
            return i ? { number: i.number, state: 'open' } : null;
        },
        async createIssue(title, body, labels) {
            await Promise.resolve();
            if (g.onCreate) g.onCreate();
            const n = 1000 + g.issues.length;
            g.issues.push({ number: n, title, body, labels });
            if (g.loseNextAnswer) { g.loseNextAnswer = false; throw new Error('socket hang up after the create'); }
            return { number: n };
        },
        async upsertComment(issue, marker, body) {
            const c = g.comments.find((x) => x.issue === issue && x.marker === marker);
            if (c) c.body = body; else g.comments.push({ issue, marker, body });
        }
    };
    return g;
}
async function serverChecks(): Promise<void> {
    process.removeAllListeners('warning');      /* node:sqlite says it is experimental on every load */
    // require() is untyped (any) at this boundary: both modules are cast to the shapes used here at once.
    const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
    const mod = require(path.join(root, 'server', 'lm-server', 'diagnostics.js')) as DiagModule;
    let clock = Date.UTC(2026, 11, 14, 12);
    const db = new DatabaseSync(':memory:');
    let store = mod.createDiagnostics(db, { adminKey: 'right-key', now: () => clock });
    let seq = 0;
    const env = { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' };
    const fault = { kind: 'error', cls: 'first', src: 'LMexpress/engine/core/render/render-frame.js', text: 'Cannot read properties of undefined (reading `mass`)', at: ['LMexpress/engine/core/render/render-frame.js:120 drawCells'], n: 1 };
    const batch = (incidents: unknown[], o: Record<string, unknown> = {}): Record<string, unknown> =>
        ({ v: 1, batchId: 'b' + String(++seq).padStart(15, '0'), session: 'session000001', build: '3.500', env, incidents, ...o });
    const post = (b: unknown, ip = '203.0.113.' + (seq % 250)): DiagAnswer =>
        store.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: typeof b === 'string' ? b : JSON.stringify(b), ip });
    const admin = (method: string, route: string, body: unknown = null, key = 'right-key'): DiagAnswer => {
        const u = new URL(route, 'http://x');
        return store.handle({ method, path: u.pathname, query: u.searchParams, headers: key ? { 'x-lm-diag-admin': key } : {}, body: body === null ? '' : JSON.stringify(body), ip: '198.51.100.9' });
    };
    const idOf = (f: { kind: string; cls: string; src: string; text: string; at: string[] }): string =>
        mod.incidentId({ kind: f.kind, cls: f.cls, src: f.src, fn: (f.at[0] || '').split(' ')[1] || '', text: f.text });
    const faultId = idOf(fault);

    /* schema */
    const bad = [
        post(batch([fault], { extra: 1 })), post(batch([{ ...fault, url: 'https://x.invalid' }])), post(batch([{ ...fault, src: 'https://cdn.example.invalid/x.js' }])),
        post(batch([{ ...fault, at: ['https://www.legendmod.ml/x.js:1'] }])), post(batch([fault], { build: 'latest' })), post(batch([fault], { env: { ...env, gpu: 'RTX' } })),
        post(batch([{ ...fault, n: 0 }])), post(batch([{ ...fault, kind: 'console' }])), post(batch([], {})), post('{"v":1,'),
        post(batch([{ ...fault, text: 'x'.repeat(161) }])), post(batch(Array.from({ length: 51 }, () => fault))),
        post(batch([fault], { session: 'SyntheticNick42' })), post(batch([{ ...fault, kind: 'resource' }])),
        post(JSON.stringify(batch([fault])) + ' '.repeat(17000))
    ].map((a) => a.status);
    check('BGI-04 strict schema: unknown fields, other-origin sources or frames, bad build, extra env (GPU), bad counts, unknown kinds, empty, malformed, long text, >50 incidents, a nick as session, mixed kind/class, >16 KiB: all 400, nothing stored',
        bad.every((s) => s === 400) && (store.summary()['incidents'] as number) === 0 && (store.summary()['rejected'] as number) === bad.length, bad);

    /* 10,000 identical errors: one incident, exact counts, a retried batch adds nothing, order does not matter */
    const big = batch([{ ...fault, n: 10000 }]);
    const a1 = post(big), a2 = post(big);
    post(batch([{ ...fault, at: ['LMexpress/engine/core/render/render-frame.js:977 drawCells'], n: 5 }], { build: '3.501' }));
    const v1 = store.view(faultId);
    check('BGI-08 10,000 identical errors are one incident; the retried batch id counts once; another build\'s line numbers are the same incident',
        a1.status === 202 && a2.status === 202 && a2.body['duplicate'] === true && !!v1 && v1.occurrences === 10005 && v1.reports === 2 &&
        J(v1.builds) === J({ '3.500': 10000, '3.501': 5 }) && (store.summary()['incidents'] as number) === 1 && (store.summary()['duplicateBatches'] as number) === 1, v1);

    /* privacy: the server normalizes again and keeps no text of other origins */
    const sens = { ...fault, src: 'LMexpress/modules/smalltools.js', text: "join 'SyntheticNick42' wss://example.invalid/ROOM?token=tok_SYNTH_abcdefghijklmnopqrstuvwxyz 203.0.113.77 @owner", at: [] };
    const ext = { kind: 'error', cls: 'ext', src: 'extension', text: 'SyntheticNick42 secret page text', n: 3 };
    post(batch([sens, ext], { session: 'session000002' }), '203.0.113.77');
    const dump = J(db.prepare('SELECT * FROM diag_incidents').all()) + J(db.prepare('SELECT * FROM diag_sessions').all()) + J(db.prepare('SELECT * FROM diag_audit').all());
    const extView = store.view(idOf({ ...ext, text: '', at: [] }));
    check('BGI-04 server-side privacy: no nick, address, token, IP or mention is stored; an extension error keeps its count but no text',
        ['SyntheticNick42', 'tok_SYNTH', '203.0.113', '@owner', 'example.invalid'].every((s) => dump.indexOf(s) < 0) && !!extView && extView.text === '' && extView.occurrences === 3, dump.slice(0, 900));

    /* thresholds: 4 reporting sessions are not enough, 5 are; external, resource and private incidents never are */
    for (let i = 3; i <= 5; i++) post(batch([fault], { session: 'session00000' + i }));
    const four = store.view(faultId);
    post(batch([fault], { session: 'session000006' }));
    const five = store.view(faultId);
    const priv = { ...fault, src: 'LMexpress/modules/fblogin.js', text: 'token refresh failed', at: [] };
    for (let i = 10; i < 20; i++) post(batch([priv, ext, { kind: 'resource', cls: 'resource', src: 'img', n: 4 }], { session: 'session0000' + i }));
    const pv = store.view(idOf(priv)), xv = store.view(idOf({ ...ext, text: '', at: [] }));
    check('BGI-06 deterministic thresholds: 4 sessions in 24 h is not a candidate (reason shown), 5 is; extension and private incidents are never candidates',
        !!four && !four.candidate && four.reasons.some((r) => /4 of 5 reporting sessions/.test(r)) && !!five && five.candidate &&
        !!pv && !pv.candidate && pv.privateReview && !!xv && !xv.candidate && xv.reportingSessions24h >= 5, [four, five, pv && pv.reasons, xv && xv.reasons]);

    /* admin auth */
    const auth = [admin('GET', '/diag/v1/admin/incidents', null, '').status, admin('GET', '/diag/v1/admin/incidents', null, 'wrong').status, admin('GET', '/diag/v1/admin/incidents').status];
    const listed = admin('GET', '/diag/v1/admin/incidents').body;
    const firstRow = (listed['incidents'] as DiagView[])[0];
    check('BGI-07 admin API: no key 401, a wrong key 403, the right key lists one row per incident with candidates first',
        J(auth) === J([401, 403, 200]) && !!firstRow && firstRow.id === faultId && (listed['incidents'] as DiagView[]).length === 5, [auth, listed['summary']]);

    /* publisher: review mode publishes nothing unapproved; private review cannot be approved; a lost answer never makes a second issue */
    const gh = fakeGithub();
    const none = await store.publish(gh);
    const privApprove = admin('POST', '/diag/v1/admin/incidents/' + idOf(priv), { action: 'approve' }).status;
    admin('POST', '/diag/v1/admin/incidents/' + faultId, { action: 'approve' });
    gh.loseNextAnswer = true;
    const lost = await store.publish(gh);
    store = mod.createDiagnostics(db, { adminKey: 'right-key', now: () => clock });          /* a restart */
    const [again, parallel] = await Promise.all([store.publish(gh), store.publish(gh)]);
    const issue = gh.issues[0];
    check('BGI-06 publisher: nothing without approval, private review refused (409), a create whose answer was lost is found by its marker after a restart, parallel runs make no second issue',
        none.created === 0 && gh.issues.length === 1 && privApprove === 409 && lost.created === 0 && lost.skipped.some((s) => /uncertain/.test(s)) &&
        again.linked === 1 && parallel.skipped.indexOf('running') >= 0 && !!issue && (store.view(faultId) || { issue: 0 }).issue === issue.number &&
        J(issue.labels) === J(['auto-reported', 'component:render', 'severity:normal']), [none, lost, again, parallel, gh.issues.length]);
    check('BGI-06 issue text from the trusted template: marker first, untrusted text only in a code block, no mention, no HTML',
        !!issue && /^\[auto\] render: error in LMexpress\/engine\/core\/render\/render-frame\.js \(drawCells\)$/.test(issue.title) &&
        issue.body.indexOf('<!-- lm-bugintel:' + faultId + ' -->') === 0 && !/@\w/.test(issue.body) && !/<script/i.test(issue.body) &&
        /```\nCannot read properties of undefined \(reading 'mass'\)/.test(issue.body), issue && issue.body);
    check('BGI-R04 the issue evidence: acceptance by a targeted reproduction or regression test, no new reports only an observation (never "no longer appears"), the build of the first sample named, source mapping not available without the release commit, counts are opt-in reports and not affected players',
        !!issue && /targeted reproduction or regression test/.test(issue.body) && /only an observation/.test(issue.body) && !/no longer appears/.test(issue.body) &&
        /\| Build of the first sample \| 3\.500 \|/.test(issue.body) && /\| Source mapping \| not available \(the release commit was not resolved/.test(issue.body) && /not a count of affected players/.test(issue.body) &&
        /Cause and reproduction: .*no reproduction was run\./i.test(issue.body) && /not proof of an upstream cause/.test(issue.body), issue && issue.body);

    /* budget and pause */
    const many: string[] = [];
    for (let i = 0; i < 12; i++) {
        const f = { ...fault, src: 'LMexpress/engine/core/world/w' + i + '.js', at: [] };
        post(batch([f], { session: 'sessionbud' + String(i).padStart(3, '0') }));
        many.push(idOf(f));
        admin('POST', '/diag/v1/admin/incidents/' + idOf(f), { action: 'approve' });
    }
    admin('POST', '/diag/v1/admin/publisher', { paused: true });
    const paused = await store.publish(gh);
    admin('POST', '/diag/v1/admin/publisher', { paused: false });
    const budget = await store.publish(gh);
    check('BGI-06 a paused publisher does nothing; at most 10 new issues a day (the found one counted), the rest waits',
        paused.created === 0 && paused.skipped[0] === 'paused' && budget.created === 9 && budget.skipped.filter((s) => /daily budget/.test(s)).length === 3 && gh.issues.length === 10,
        [paused, budget, gh.issues.length]);

    /* regression: old clients do not count, a newer build after the fix does; one summary comment, at most daily */
    admin('POST', '/diag/v1/admin/incidents/' + faultId, { action: 'resolve', build: '3.600' });
    post(batch([fault], { build: '3.550', session: 'sessionold01' }));
    const old = store.view(faultId);
    post(batch([fault], { build: '3.601', session: 'sessionnew01' }));
    const reg = store.view(faultId);
    const s1 = await store.updateSummaries(gh);
    const s2 = await store.updateSummaries(gh);
    check('BGI-05 regression: a report of an older build after the fix changes nothing, a newer build flags a regression for review; one bot comment, no second update the same day; the issue body is untouched',
        !!old && old.status === 'resolved' && !!reg && reg.status === 'regression' && reg.regressionBuild === '3.601' && s1 >= 1 && s2 === 0 &&
        gh.comments.filter((c) => c.issue === (issue ? issue.number : 0)).length === 1 && /Possible regression/.test((gh.comments.find((c) => c.issue === (issue ? issue.number : 0)) || { body: '' }).body) &&
        !!issue && gh.issues[0] === issue && issue.body.indexOf('<!-- lm-bugintel:') === 0, [old && old.status, reg && reg.status, s1, s2]);

    /* suppression with expiry and build scope, merge */
    const other = { ...fault, src: 'LMexpress/engine/core/settings/settings-io.js', at: [] };
    post(batch([other], { session: 'sessionsup01' }));
    const noReason = admin('POST', '/diag/v1/admin/incidents/' + idOf(other), { action: 'ignore', days: 1 }).status;
    admin('POST', '/diag/v1/admin/incidents/' + idOf(other), { action: 'ignore', days: 1, build: '3.500', reason: 'known benign' });
    post(batch([other], { session: 'sessionsup02' }));
    const still = store.view(idOf(other));
    post(batch([other], { session: 'sessionsup03', build: '3.502' }));
    const lifted = store.view(idOf(other));
    const third = { ...fault, src: 'LMexpress/engine/core/app/app-skins.js', at: [] };
    post(batch([third], { session: 'sessionmrg01' }));
    admin('POST', '/diag/v1/admin/incidents/' + idOf(third), { action: 'merge', into: idOf(other) });
    post(batch([{ ...third, n: 7 }], { session: 'sessionmrg02' }));
    const audit = admin('GET', '/diag/v1/admin/incidents/' + idOf(other)).body['audit'] as Array<{ action: string }>;
    /* #254 BGI-R03: every report counts on its own signature; the canonical shows the family (3 own + 1 + 7 of the member) */
    check('BGI-05 suppression needs a reason and is lifted by a newer build; a merged incident\'s reports (before and after the merge) count in the target\'s family total, its own evidence stays its own; every action is audited',
        noReason === 400 && !!still && still.status === 'ignored' && !!lifted && lifted.status === 'triage' &&
        (store.view(idOf(other)) || { occurrences: 0 }).occurrences === 11 && (store.view(idOf(other)) || { ownOccurrences: 0 }).ownOccurrences === 3 &&
        (store.view(idOf(third)) || { occurrences: 0 }).occurrences === 8 &&
        J(audit.map((x) => x.action)) === J(['suppression-lifted', 'ignore']), [still && still.status, lifted && lifted.status, store.view(idOf(other)), audit]);

    /* retention */
    clock += 91 * 24 * 3600 * 1000;
    const ex = store.expire();
    check('BGI-04 retention: after 90 days the unlinked incidents, batch ids and sessions expire; an incident linked to an issue keeps its mapping',
        ex.batches > 0 && ex.sessions > 0 && ex.incidents > 0 && !!store.view(faultId) && store.view(idOf(other)) === null, ex);

    // Warm intake should reuse fixed statements and preserve exact counts.
    try {
        const sqlDb = new DatabaseSync(':memory:');
        let prepares = 0;
        const sqlStore = mod.createDiagnostics({ exec: (q: string) => sqlDb.exec(q), prepare: (q: string) => { prepares++; return sqlDb.prepare(q); } }, { adminKey: 'key', now: () => clock });
        const send = (i: number) => sqlStore.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: '203.0.113.1', body: JSON.stringify({ v: 1, batchId: 'sql' + String(i).padStart(13, '0'), session: 'session000001', build: '3.500', env, incidents: Array.from({length:20}, () => ({ ...fault, n: 3 })) }) });
        const warm = send(0);
        const initial = prepares;
        const results = [1,2,3,4,5].map(send);
        const duplicate = send(5);
        const extraPrepares = prepares - initial;
        const view = sqlStore.view(faultId);
        check('diagnostics load: prepared intake reuse, exact event totals and duplicate batch safety', warm.status===202 && results.every(r=>r.status===202) && duplicate.body['duplicate']===true && extraPrepares===0 && view?.occurrences===360 && view.reports===6 && sqlStore.summary()['events']===360, { extraPrepares, view });
        sqlDb.close();
    } catch (e) { check('diagnostics load: prepared intake reuse', false, String(e)); }

    await reviewChecks(mod, DatabaseSync, idOf);
    await senderChecks(mod, DatabaseSync);
}

/* #254 stage 2 (2026-12-14): the sender (the setting errorReports, on by default), the typed codes and the Monitor's access, on fake timers, a fake
 * fetch and an in-memory store (no network) */
interface SenderCtx {
    clock: number; fetches: Array<{ url: string; body: string; resolve: (status: number, response?: Record<string, unknown>) => void; aborted: boolean }>;
    advance(ms: number, stopAtFetch?: boolean): void; run(code: string): unknown; storage: Record<string, string>
}
function senderContext(): SenderCtx {
    const pr = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/rooms/private-rooms.js'), 'utf8'), 'private-rooms.js');
    const timers: Array<{ id: number; at: number; fn: () => void }> = [];
    let tid = 0;
    const storage: Record<string, string> = {};
    const s: SenderCtx = {
        clock: Date.UTC(2026, 11, 14, 12), fetches: [], storage,
        advance(ms: number, stopAtFetch = false): void {
            const before = s.fetches.length;
            const end = s.clock + ms;
            for (; ;) {
                timers.sort((a, b) => a.at - b.at);
                const t = timers[0];
                if (!t || t.at > end) break;
                timers.shift();
                s.clock = Math.max(s.clock, t.at);
                t.fn();
                if (stopAtFetch && s.fetches.length > before) return;
            }
            s.clock = end;
        },
        run: (code: string): unknown => vm.runInContext(code, ctx)
    };
    const ctx: Record<string, unknown> = {
        Math, Number, String, JSON, Object, Array, Uint8Array, Promise, Error, Date: { now: () => s.clock },
        navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 SyntheticNick42', onLine: true },
        location: { host: 'www.legendmod.ml', hostname: 'www.legendmod.ml' }, OgVer: '3.999',
        localStorage: { getItem: (k: string) => (k in storage ? storage[k] : null), setItem: (k: string, v: string) => { storage[k] = String(v); }, removeItem: (k: string) => { delete storage[k]; } },
        setTimeout: (fn: () => void, ms: number) => { timers.push({ id: ++tid, at: s.clock + Math.max(0, ms || 0), fn }); return tid; },
        clearTimeout: (id: number) => { const i = timers.findIndex((t) => t.id === id); if (i >= 0) timers.splice(i, 1); },
        AbortController: class { signal = { aborted: false }; abort(): void { this.signal.aborted = true; } },
        fetch: (url: string, init: { body: string; signal?: { aborted: boolean } }) => new Promise((resolve, reject) => {
            const f = { url, body: init.body, aborted: false, resolve: (status: number, response?: Record<string, unknown>) => { if (init.signal && init.signal.aborted) reject(new Error('aborted')); else resolve({ status, json: () => Promise.resolve(response || {}) }); } };
            s.fetches.push(f);
            Object.defineProperty(f, 'aborted', { get: () => !!(init.signal && init.signal.aborted) });
        }),
        _lmErrorGroups: { byKey: {}, list: [], dropped: 0 }
    };
    ctx['window'] = ctx;
    vm.createContext(ctx);
    const names = ['LM_ERROR_GROUPS_MAX', 'LM_FIRST_PARTY_HOSTS', 'LM_DIAG_V1_RECONNECT_KEYS', 'lmNormalizeErrorText', 'LM_DIAG_MAX_FRAMES', 'LM_DIAG_ERR_TYPES', 'LM_SAFE_ERROR_PATTERNS', 'lmSafeErrorText', 'lmErrorSource', 'lmParseStackMeta', 'lmErrorFrames', 'lmErrorClass', 'lmErrorCauses', 'lmErrorGroupMemo', 'LM_ERROR_SAMPLES_MAX', 'LM_DIAG_EV_COUNT', 'LM_DIAG_EV_SECONDS', 'LM_DIAG_EV_MS', 'LM_DIAG_EV_CLOSE', 'LM_DIAG_EV_SERVER', 'LM_DIAG_EV_NET', 'LM_DIAG_EV_VIS', 'LM_DIAG_EV_REN', 'LM_DIAG_EV_ROLE', 'LM_DIAG_EV_GAMEMODE', 'LM_DIAG_EV_HOSTCLASS', 'LM_DIAG_EV_ERRNAME', 'LM_DIAG_EV_ERRREASON', 'LM_DIAG_EV_PROVIDER', 'LM_DIAG_EV_ASSETCLASS', 'LM_DIAG_EV_FAILKIND', 'LM_DIAG_EV_SLOWPHASE', 'LM_DIAG_EV_ENDPOINT', 'LM_DIAG_EV_FEATURE', 'LM_DIAG_RECONNECT_EVIDENCE', 'LM_DIAG_WORLD_EVIDENCE', 'LM_DIAG_RELAY_EVIDENCE', 'LM_DIAG_LOADER_EVIDENCE', 'LM_DIAG_RENDER_EVIDENCE', 'LM_DIAG_PERF_EVIDENCE', 'LM_DIAG_PACKET_EVIDENCE', 'LM_DIAG_OP_EVIDENCE', 'LM_DIAG_EVIDENCE', 'LM_DIAG_EVIDENCE_SHAPE', 'lmDiagEvidence', 'lmErrorCausesMeta', 'lmDiagCallerKeyFrames', 'lmErrorShape', 'lmErrorGroupSample',
        '_lmDiagNextEp', '_lmDiagOps', '/_lmDiagOpsByOp', '/_lmDiagOpMeta', '/_lmDiagLastDecision', '/_lmDiagDecisionsByOp', '/_lmDiagDecisionMeta',
        'LM_DIAG_CAUSAL_TTL_MS', 'lmDiagBeginEp', 'LM_DIAG_DECISION_AGE_BUCKETS', 'LM_DIAG_OP_OWNERS', 'LM_DIAG_OP_STAGES', 'LM_DIAG_OP_OUTCOMES', 'LM_DIAG_DECISION_OWNERS', 'LM_DIAG_DECISION_GATES', 'LM_DIAG_DECISION_RESULTS', 'LM_DIAG_DECISION_REASONS', 'LM_DIAG_DECISION_OVERRIDES', 'LM_DIAG_DECISION_ENUM_VALS',
        'LM_DIAG_OP_RE', 'lmDiagOpKeyOf', 'lmDiagOp', 'LM_DIAG_SAFE_SETTING_KEYS', 'LM_DIAG_DECISION_OWNER_GATES', 'LM_DIAG_OP_OWNER_STAGES', 'LM_DIAG_SETTING_ALLOWED', 'lmDiagDecision', 'lmDiagCaptureCoherent', 'lmDiagClearCausalBuffers', 'lmDiagBucketCount', 'lmDiagBucketMs', 'lmDiagStateDto',
        'lmDiagHealthySnap',
        'lmErrorGroupSettled', 'lmNoteErrorGroup', 'lmErrorGroupRank', 'lmErrorGroupAdd', 'LM_RESOURCE_CATEGORIES', 'lmResourceCategory', 'LM_DIAG_WHY', 'LM_DIAG_CTX_VALUE', 'LM_DIAG_CTX', 'lmDiagRole', 'lmDiagCtx', 'LM_DIAG_RESOURCE_ASSETS', 'lmDiagResourceAsset', 'lmDiagResourceStage',
        'LM_ERROR_WIRE_PATH', 'lmErrorWirePath', 'lmErrorWireOf', 'LM_DIAG_CODES', 'LM_DIAG_CAPTURE_STRIP', 'lmDiagCaptureCodeCallSite', 'lmDiagAsyncOrigin', 'lmDiagCaptureStackSample', 'lmDiagCodeNeedsStack', 'lmDiagCode', 'LM_DIAG_ENDPOINT', 'LM_DIAG_CONFIG_ENDPOINT', 'LM_DIAG_CONSENT_KEY', 'LM_DIAG_INTERVAL_MS',
        'LM_DIAG_SOON_MS', 'LM_DIAG_MAX_BYTES', 'LM_DIAG_RETRIES', 'LM_DIAG_TIMEOUT_MS', 'lmDiagState', '/_lmDiagCfgCache', '/_lmDiagSentConfigs', 'lmDiagRandom', 'lmDiagSettingOn', 'lmDiagRenderer', 'lmDiagEnv',
        'lmDiagCategory', 'lmDiagErrName', 'lmDiagErrReason', 'lmDiagHostClass', 'lmDiagServerFamily', 'lmDiagGameMode', 'lmDiagBoot', 'lmDiagBootFile', 'lmDiagBootHost', 'lmDiagBootNote', 'lmDiagSafeSettingVal', 'lmDiagConfigDigest', 'lmDiagParseJson', 'lmDiagStoreGet', 'lmDiagSafeThemeVal', 'lmBuildDiagnosticConfiguration', 'lmDiagSettingsSnapshot', 'lmDiagBuildString', 'lmDiagBuild', 'lmDiagSettle', 'lmDiagSchedule', 'lmDiagSoon', 'lmDiagFlush', 'lmDiagShortBurst', '/lmPendingLoafTargets', 'lmDiagPatchPendingLoaf', 'LM_DIAG_STALL_REPEAT', 'LM_DIAG_HEALTH_MS', 'lmDiagHealth', 'lmDiagHealthTick', 'lmDiagHealthReset', 'lmDiagHealthDelta', 'lmDiagRoutineCountOnly', 'lmDiagMeasuredTask', 'lmDiagPerfSnap', 'lmDiagLongTasks', 'lmDiagSetEnabled', 'lmDiagStop', '/lmDiagSwitchIntent', 'lmDiagOwnSwitch', 'lmDiagSetting', 'lmDiagOtherTab', 'lmDebugReport', 'lmDebugReportMinimal'];
    const src: string[] = [];
    for (const n of names) { try { src.push(pr.symbol(n)); } catch (e) { /* missing before stage 2: the checks that use it fail */ } }
    vm.runInContext(src.join('\n'), ctx);
    return s;
}
async function senderChecks(mod: DiagModule, DatabaseSync: typeof import('node:sqlite').DatabaseSync): Promise<void> {
    const tick = (): Promise<void> => new Promise((r) => setImmediate(r));
    const lmF = 'https://www.legendmod.ml/LMexpress/engine/core/render/render-frame.js?v=3999';
    const stackOf = (fn: string): string => 'TypeError: x\n    at ' + fn + ' (' + lmF + ':10:3)';
    let s: SenderCtx;
    try { s = senderContext(); s.run('lmDiagSetEnabled'); } catch (e) {
        check('stage 2: the sender exists (lmDiagSetEnabled, lmDiagFlush, lmDiagCode in private-rooms.js)', false, String(e));
        return;
    }
    const note = (msg: string, fn = 'drawCells'): unknown => s.run('lmNoteErrorGroup("error", ' + JSON.stringify(msg) + ', ' + JSON.stringify(lmF) + ', 10, ' + JSON.stringify(stackOf(fn)) + ', "", Date.now())');

    /* the sender is off until the settings start it: no request, no timer */
    for (let i = 0; i < 100; i++) note('off fault');
    s.run('lmDiagCode("render.context-lost")');
    s.advance(10 * 60000);
    const mapSettings = fs.readFileSync(path.join(root, 'LMexpress/engine/core/settings/map-settings.ts'), 'utf8');
    const menuBuild = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-menu-build.ts'), 'utf8');
    const repo = ['LMexpress', 'developers/types', 'lib'].map((d) => path.join(root, d));
    const mentions: string[] = [];
    const walk = (d: string): void => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
            const p = path.join(d, e.name);
            if (e.isDirectory()) { if (!/bundle|vendor|node_modules/.test(e.name)) walk(p); }
            else if (/\.ts$/.test(e.name) && fs.readFileSync(p, 'utf8').indexOf('lmDiagConsent') >= 0) mentions.push(path.relative(root, p).replace(/\\/g, '/'));
        }
    };
    repo.forEach(walk);
    check('BGI-03 one setting (owner 2026-12-15): errorReports is on by default and is a switch of the Configuration tab that starts the sender with its loaded value; before that, errors and codes are only counted (no request in 10 minutes); the old consent key is named only by the sender, which removes it',
        s.fetches.length === 0 && /\n\s*errorReports: true,/.test(mapSettings) && /addOptionTo\("\.profiles", "errorReports"\)/.test(menuBuild) &&
        /lmDiag\.setEnabled\(defaultmapsettings\.errorReports !== false\)/.test(menuBuild) && menuBuild.indexOf('lm-diag-box') < 0 &&
        J(mentions) === J(['LMexpress/engine/core/rooms/private-rooms.ts']), [s.fetches.length, mentions]);

    /* on: only what happens from now on, one batch a minute, deltas, no user agent */
    s.run('lmDiagSetEnabled(true)');
    const session = String(s.run('lmDiagState.session'));
    for (let i = 0; i < 10000; i++) note('Cannot read properties of undefined (reading \'mass\')');
    s.run('lmDiagCode("render.context-lost"); lmDiagCode("world.reconnect-gave-up"); lmDiagCode("not.a-code")');
    s.advance(4999);
    const before5s = s.fetches.length;
    s.advance(1);
    const first = s.fetches[0];
    const b1 = first ? JSON.parse(first.body) as { batchId: string; session: string; build: string; env: Record<string, string>; incidents: WireIncident[] } : null;
    check('BGI-03 after switching on a new first-party error asks for a batch in 5 s: one request, the 10,000 errors as one incident with their count, the earlier errors not sent, connection failures included, an unknown code ignored, no user agent or nick',
        before5s === 0 && s.fetches.length === 1 && !!b1 && b1.incidents.length === 3 && (b1.incidents[0] || { n: 0 }).n === 10000 &&
        /* #264 DCE-02: with the context of the first occurrence (fixed words) */
        J(b1.incidents[1]) === J({ kind: 'code', cls: 'code', src: 'render.context-lost', n: 1, ctx: 'mode=none,state=offline,vis=visible,role=main' }) &&
        J(b1.incidents[2]) === J({ kind: 'code', cls: 'code', src: 'world.reconnect-gave-up', n: 1, ctx: 'mode=none,state=offline,vis=visible,role=main' }) && /^[a-z0-9]{24}$/.test(b1.batchId) && b1.session === session &&
        /^[a-z0-9]{16}$/.test(session) && J(b1.env) === J({ browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'other' }) &&
        !!first && first.url === 'https://api.legendmod.ml/diag/v1/report' && first.body.indexOf('SyntheticNick42') < 0 && first.body.indexOf('Mozilla') < 0 && first.body.length <= 16000,
        [before5s, s.fetches.length, b1]);
    if (first) first.resolve(202);
    await tick();
    for (let i = 0; i < 5; i++) note('Cannot read properties of undefined (reading \'mass\')');
    note('another fault', 'drawFood');
    s.advance(30000);
    const within = s.fetches.length;
    s.advance(40000);
    const second = s.fetches[1];
    const b2 = second ? JSON.parse(second.body) as { incidents: WireIncident[] } : null;
    if (second) second.resolve(202);
    await tick();
    s.advance(5 * 60000);
    check('BGI-03 one batch a minute (a new error does not send sooner), the next batch holds only the counts added since (5 and 1), an empty minute sends nothing',
        within === 1 && s.fetches.length === 2 && !!b2 && J(b2.incidents.map((x) => x.n)) === J([5, 1]), [within, s.fetches.length, b2]);

    try {
        const c = senderContext();
        const body = (): { incidents: WireIncident[]; health?: Record<string, number> } => JSON.parse(c.fetches[c.fetches.length - 1]!.body);
        const n = (why: string): number => body().incidents.filter(x => x.src === 'perf.long-task' && x.why === why).reduce((a, x) => a + x.n, 0);
        c.run('lmDiagSetEnabled(true); lmDiagCode("perf.long-task","over-500ms")');
        c.advance(60000, true);
        const first = c.fetches.length === 1 && n('over-500ms') === 1 && !body().health;
        c.fetches[0]?.resolve(202); await tick();
        /* #323 routine freezes are counts of the health field, never incidents; a batch of them alone waits 5 minutes */
        c.run('for(var k=0;k<100;k++) lmDiagRoutineCountOnly("over-100ms"); for(var k=0;k<20;k++) lmDiagRoutineCountOnly("repeated-50ms"); for(var k=0;k<5;k++) lmDiagRoutineCountOnly("over-250ms");');
        const noGroups = c.run('!_lmErrorGroups.byKey["code|code|perf.long-task|over-100ms"]') === true;
        c.advance(299999);
        const quiet = c.fetches.length === 1;
        c.advance(30001, true);
        const h = c.fetches.length === 2 ? body().health : undefined;
        const grouped = c.fetches.length === 2 && body().incidents.length === 0 && !!h && h['f100'] === 100 && h['f50'] === 20 && h['f250'] === 5;
        c.fetches[1]?.resolve(202); await tick();
        c.advance(10 * 60000, true);
        const settled = c.fetches.length === 2;
        c.run('lmDiagRoutineCountOnly("over-100ms"); lmDiagCode("world.reconnect-gave-up")');
        c.advance(60000, true);
        const urgent = c.fetches.length === 3 && body().incidents.some(x => x.src === 'world.reconnect-gave-up') && body().health?.['f100'] === 1;
        c.fetches[2]?.resolve(202); await tick();
        c.run('lmDiagCode("perf.long-task","over-1s")');
        c.advance(60000, true);
        const severe = c.fetches.length === 4 && n('over-1s') === 1 && !body().health;
        check('diagnostics load: routine freezes become health counts (5 minute batch, piggyback, settled once), freezes of 500 ms and more stay incidents',
            first && noGroups && quiet && grouped && settled && urgent && severe, { first, noGroups, quiet, grouped, settled, urgent, severe });
    } catch (e) { check('diagnostics load', false, String(e)); }

    try {
        const c = senderContext();
        c.run('PerformanceObserver = function(cb){this.cb=cb;}; PerformanceObserver.supportedEntryTypes=["longtask"]; PerformanceObserver.prototype.observe=function(){_poCb=this.cb;}; PerformanceObserver.prototype.disconnect=function(){}; document={visibilityState:"visible"}; var scans=0; lmDiagMeasuredTask=function(){scans++; return undefined;}; lmDiagSetEnabled(true);');
        c.run('_poCb({getEntries:function(){return Array.from({length:160},function(_,i){return {duration:150,startTime:1000+i*200};});}}); _poCb({getEntries:function(){return Array.from({length:6},function(_,i){return {duration:600,startTime:40000+i*700};});}});');
        const counts = c.run('JSON.parse(JSON.stringify({scans:scans, routine:!!_lmErrorGroups.byKey["code|code|perf.long-task|over-100ms"], f100:lmDiagHealth.f100, severe:_lmErrorGroups.byKey["code|code|perf.long-task|over-500ms"].n}))') as { scans: number; routine: boolean; f100: number; severe: number };
        const wire = JSON.parse(c.run('lmDiagBuild().body') as string) as { incidents: Array<WireIncident & { why?: string }>; health?: Record<string, number> };
        check('diagnostics load: routine freezes cost no profiler scan or group, exact counts go in health, severe scans unchanged',
            counts.scans === 6 && !counts.routine && counts.f100 === 160 && counts.severe === 6 && wire.health?.['f100'] === 160 && wire.incidents.every(x => x.why === 'over-500ms'), { counts, wire: wire.health });
    } catch (e) { check('diagnostics load: routine freeze counting', false, String(e)); }

    try {
        const c = senderContext();
        c.run('lmDiagSetEnabled(true);');
        const routine = c.run('var r=[]; for(var i=0;i<9;i++) r.push(lmDiagRoutineCountOnly(i%2?"idle":"playing","world.stall")); r.push(lmDiagRoutineCountOnly("major-playing","world.stall")); r.push(lmDiagRoutineCountOnly("playing","world.stall")); r.join()') as string;
        const health = c.run('JSON.stringify({p:lmDiagHealth.stPlaying,i:lmDiagHealth.stIdle})') as string;
        /* the 10th ordinary stall of a session is the one incident; the major stall never counts as routine */
        check('diagnostics load: ordinary world stalls are health counts, the 10th of a session is reported as an incident, major stalls exempt',
            routine === 'true,true,true,true,true,true,true,true,true,false,false' && health === '{"p":5,"i":4}', { routine, health });
    } catch (e) { check('diagnostics load: world-stall counting', false, String(e)); }

    try {
        const c = senderContext();
        c.run('lmDiagSetEnabled(true); lmDiagHealth.visAt = 0; lmDiagHealth.visMs = 1500; lmDiagHealth.f50 = 1;');
        const first = c.run('var d = lmDiagHealthDelta(); lmDiagHealth.sent = d.snap; lmDiagHealth.visMs += 600; var d2 = lmDiagHealthDelta(); JSON.stringify({a:d.wire.visSec, b:d2.wire.visSec})') as string;
        /* a delivered batch settles only the whole seconds it carried: the sub-second remainder is never lost (1.5 s, then 2.1 s in all = 1 + 1) */
        check('diagnostics health: the visible time sent never drops the sub-second remainder', first === '{"a":1,"b":1}', { first });
    } catch (e) { check('diagnostics health: visible time remainder', false, String(e)); }

    /* retries: the same batch id, at most 3 retries with backoff, then dropped and never sent again; the server counts each batch once */
    const db = new DatabaseSync(':memory:');
    const store = mod.createDiagnostics(db, { adminKey: 'k', now: () => s.clock });
    const intake = (body: string): number => store.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body, ip: '203.0.113.5' }).status;
    for (let i = 0; i < 7; i++) note("Cannot read properties of undefined (reading 'retry')", 'drawRetry');
    s.advance(60000, true);
    const tries: string[] = [];
    const handled = new Set<unknown>();
    for (let k = 0; k < 8; k++) {
        const f = s.fetches[s.fetches.length - 1];
        if (f && !handled.has(f)) { handled.add(f); tries.push(f.body); intake(f.body); f.resolve(503); }
        await tick();
        s.advance(70000, true);
    }
    const ids = tries.map((b) => (JSON.parse(b) as { batchId: string }).batchId);
    const retriedId = mod.incidentId({ kind: 'error', cls: 'first', src: 'LMexpress/engine/core/render/render-frame.js', fn: 'drawRetry', text: 'Cannot read properties of undefined (reading `retry`)' });
    const rv = store.view(retriedId);
    const st = JSON.parse(String(s.run('JSON.stringify(lmDiagState.stats)'))) as Record<string, number>;
    check('BGI-03 a failing batch is sent again with the same batch id at most 3 times (4 requests), then dropped and counted; the server, which got every copy, counts it once (7, not 28)',
        tries.length === 4 && new Set(ids).size === 1 && !!rv && rv.occurrences === 7 && st['lost'] === 1 && st['retried'] === 3 &&
        s.run('lmDiagState.pending') === null, [tries.length, ids, rv && rv.occurrences, st]);

    /* opt-out while a request is in flight: it is aborted, nothing pending stays, nothing is sent later */
    note('pending fault', 'drawPending');
    s.advance(120000);
    const inflight = s.fetches[s.fetches.length - 1];
    const nBefore = s.fetches.length;
    s.run('lmDiagSetEnabled(false)');
    const aborted = !!inflight && inflight.aborted;
    if (inflight) inflight.resolve(202);
    await tick();
    for (let i = 0; i < 50; i++) note('after opt-out', 'drawAfter');
    s.advance(10 * 60000);
    /* the setting turned off without the switch (an import, a profile): the next send stops instead */
    s.run('lmDiagSetEnabled(true); defaultmapsettings = { errorReports: false }');
    const nOff = s.fetches.length;
    for (let i = 0; i < 5; i++) note('setting off', 'drawOff');
    s.advance(10 * 60000);
    const offByImport = s.fetches.length === nOff && s.run('lmDiagState.on') === false;
    s.run('defaultmapsettings = undefined');
    check('BGI-03 switching off aborts the request in flight, clears the timer and the pending batch; nothing is sent afterwards; a setting turned off by an import stops the sender before any request',
        aborted && s.fetches.length === nBefore && s.run('lmDiagState.pending') === null && s.run('lmDiagState.timer') === null &&
        s.run('lmDiagState.session') === '' && offByImport, [aborted, s.fetches.length, nBefore, offByImport]);

    /* BGI-R08 (review 7715949903): another tab of the site that saves the switch off stops the reports in this page at
     * once (its request in flight aborted, nothing sent later); a switch-on saved elsewhere starts nothing here. (BGI-R07,
     * a partial withdrawal, has no ground any more: one switch, no categories.) */
    try {
        const o = senderContext();
        o.run('lmDiagSetEnabled(true)');
        o.run('lmNoteErrorGroup("error", "tab fault", ' + JSON.stringify(lmF) + ', 10, ' + JSON.stringify(stackOf('drawTab')) + ', "", Date.now())');
        o.advance(5000);
        const ft = o.fetches[0], n0 = o.fetches.length;
        o.run('lmDiagOtherTab({ key: "ogarioSettings", newValue: JSON.stringify({ errorReports: true, showMass: true }) })');
        const stillOn = o.run('lmDiagState.on');
        o.run('lmDiagOtherTab({ key: "ogarioSettings", newValue: JSON.stringify({ errorReports: false }) })');
        const off = { aborted: !!ft && ft.aborted, on: o.run('lmDiagState.on') };
        o.run('lmDiagOtherTab({ key: "ogarioSettings", newValue: JSON.stringify({ errorReports: true }) })');
        o.run('lmNoteErrorGroup("error", "tab fault 2", ' + JSON.stringify(lmF) + ', 10, ' + JSON.stringify(stackOf('drawTab')) + ', "", Date.now())');
        o.advance(5 * 60000);
        check('BGI-R08 another tab\'s saved switch-off stops this page at once (request aborted, nothing sent later); a save with the switch on or one from another tab that switches it on starts nothing here',
            n0 === 1 && stillOn === true && off.aborted && off.on === false && o.run('lmDiagState.on') === false && o.fetches.length === n0, [n0, stillOn, off, o.fetches.length]);
    } catch (e) {
        check('BGI-R08 another tab\'s switch-off', false, String(e));
    }
    /* #254 BGI-CLOSE-02 (review 7742443221): since #269 the other tab's save arrives through the one stored document: the
     * real lmStore (modules/utils/_namespace.js) turns that tab's storage event into the ogarioSettings section's text,
     * which private-rooms.js hands to lmDiagOtherTab (its lmStore.on registration): the reports in this page stop */
    try {
        const mem = new Map<string, string>();
        const ls = { getItem: (k: string) => mem.has(k) ? mem.get(k) as string : null, setItem: (k: string, v: string) => { mem.set(k, String(v)); }, removeItem: (k: string) => { mem.delete(k); },
            key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size; } };
        const storageFns: Array<(e: object) => void> = [];
        const sctx: Record<string, unknown> = { localStorage: ls, sessionStorage: ls, document: { addEventListener() { return undefined; }, visibilityState: 'visible' }, setTimeout, clearTimeout,
            addEventListener: (n: string, f: (e: object) => void) => { if (n === 'storage') storageFns.push(f); } };
        sctx['window'] = sctx;
        vm.createContext(sctx);
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/utils/_namespace.js'), 'utf8'), sctx, { filename: '_namespace.js' });
        const store = sctx['lmStore'] as { on(k: string, f: (t: string | null) => void): void; getItem(k: string): string | null };
        const o = senderContext();
        o.run('lmDiagSetEnabled(true)');
        store.on('ogarioSettings', (t) => { o.run('lmDiagOtherTab({ key: "ogarioSettings", newValue: ' + JSON.stringify(t) + ' })'); });
        store.getItem('ogarioSettings');
        const doc = { ogarioSettings: { errorReports: false, showMass: true } };
        storageFns.forEach((f) => f({ key: 'lmStore', newValue: JSON.stringify(doc), storageArea: ls }));
        const prSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/rooms/private-rooms.js'), 'utf8');
        check('#254 BGI-CLOSE-02 another tab\'s switch-off through the real lmStore document (#269): its storage event gives the settings section to the lmStore.on listener private-rooms.js registers, and this page\'s reports stop',
            storageFns.length === 1 && o.run('lmDiagState.on') === false && /window\.lmStore\.on\('ogarioSettings', function \(text\) \{ lmDiagOtherTab\(\{ key: 'ogarioSettings', newValue: text \}\); \}\)/.test(prSrc),
            JSON.stringify({ handlers: storageFns.length, on: o.run('lmDiagState.on') }));
    } catch (e) {
        check('#254 BGI-CLOSE-02 lmStore path', false, String(e));
    }

    /* #264 DCE-01: the 50-group store never starves. 50 groups delivered, then a new code: it gets a group and is sent
     * (before, a delivered group was never retired: the store stayed full and every later fault was only counted).
     * While a batch is in flight its groups stay (a newcomer then is counted in `dropped`, and that count is sent);
     * a failed batch keeps them for its retry; a retired fault that comes back is a new group with its own count;
     * a first-party fault takes the place of an unsent other-origin group (whose count goes to `dropped`), an
     * other-origin newcomer does not; across 300 signatures the store stays at 50 */
    try {
        const d = senderContext();
        const tag = (i: number): string => String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26) % 26) + String.fromCharCode(97 + Math.floor(i / 676) % 26);
        const noteD = (msg: string, file = lmF): unknown => d.run('lmNoteErrorGroup("error", ' + JSON.stringify(msg) + ', ' + JSON.stringify(file) + ', 10, "", "", Date.now())');
        const list = (): number => Number(d.run('_lmErrorGroups.list.length'));
        const has = (key: string): boolean => d.run('!!_lmErrorGroups.byKey[' + JSON.stringify(key) + ']') === true;
        const last = (): { incidents: WireIncident[]; dropped: number } => JSON.parse((d.fetches[d.fetches.length - 1] || { body: '{"incidents":[],"dropped":0}' }).body) as { incidents: WireIncident[]; dropped: number };
        d.run('lmDiagSetEnabled(true)');
        for (let i = 0; i < 50; i++) noteD("Cannot read properties of undefined (reading '" + tag(i) + "')");
        d.advance(60000, true);
        const f1 = d.fetches[d.fetches.length - 1];
        const sent1 = last().incidents.length;
        d.run('lmDiagCode("render.fallback")');
        const inFlight = { list: list(), dropped: Number(d.run('_lmErrorGroups.dropped')), kept: !has('code|code|render.fallback') };
        f1?.resolve(503);
        await tick();
        d.run('lmDiagCode("render.fallback")');
        const retryKept = !has('code|code|render.fallback');
        d.advance(70000, true);
        const f2 = d.fetches[d.fetches.length - 1];
        const retrySame = f2 !== f1 && !!f2 && last().incidents.length === 50;
        f2?.resolve(202);
        await tick();
        d.run('lmDiagCode("render.context-lost")');
        const afterAck = { listed: has('code|code|render.context-lost'), list: list() };
        d.advance(60000, true);
        const b3 = last();
        const late = b3.incidents.find((x) => x.src === 'render.context-lost');
        d.fetches[d.fetches.length - 1]?.resolve(202);
        await tick();
        noteD("Cannot read properties of undefined (reading '" + tag(0) + "')");
        noteD("Cannot read properties of undefined (reading '" + tag(0) + "')");
        d.advance(60000, true);
        const back = last().incidents.find((x) => x.text === 'Cannot read properties of undefined (reading `' + tag(0) + '`)');
        d.fetches[d.fetches.length - 1]?.resolve(202);
        await tick();
        let maxList = 0;
        for (let k = 0; k < 6; k++) {
            for (let i = 0; i < 50; i++) noteD("Cannot set properties of undefined (setting '" + tag(100 + k * 50 + i) + "')");
            maxList = Math.max(maxList, list());
            d.advance(60000, true);
            d.fetches[d.fetches.length - 1]?.resolve(202);
            await tick();
        }
        const p = senderContext();
        for (let i = 0; i < 50; i++) p.run('lmNoteErrorGroup("error", "boom ' + tag(i) + '", "chrome-extension://abc/x.js", 1, "", "", Date.now())');
        p.run('lmNoteErrorGroup("error", "late first party", ' + JSON.stringify(lmF) + ', 10, "", "", Date.now())');
        p.run('lmNoteErrorGroup("error", "another extension", "chrome-extension://abc/y.js", 1, "", "", Date.now())');
        const prio = { list: Number(p.run('_lmErrorGroups.list.length')), dropped: Number(p.run('_lmErrorGroups.dropped')),
            first: p.run('_lmErrorGroups.list.some(function (g) { return g.cls === "first"; })') === true };
        check('#264 DCE-01 the 50-group store never starves: after 50 delivered groups a new code gets a group and is sent; groups of a batch in flight or waiting for its retry stay (a newcomer is counted in dropped, which is sent); a retired fault that comes back counts anew; a first-party fault replaces an unsent other-origin group (its count to dropped), an other-origin newcomer does not; 300 signatures keep the store at 50',
            sent1 === 50 && inFlight.list === 50 && inFlight.dropped === 1 && inFlight.kept && retryKept && retrySame &&
            afterAck.listed && afterAck.list === 50 && !!late && late.n === 1 && b3.dropped >= 2 && !!back && back.n === 2 &&
            maxList === 50 && prio.list === 50 && prio.first && prio.dropped === 2,
            JSON.stringify({ sent1, inFlight, retryKept, retrySame, afterAck, late, dropped3: b3.dropped, back, maxList, prio }));
    } catch (e) {
        check('#264 DCE-01 the 50-group store never starves', false, String(e));
    }

    /* #264 DCE-R01 (review 7730842692): groups dropped while all 50 kept ones are in flight, with no later fault: once
     * the batch is settled the dropped count goes alone (no incident), the server takes it once, and then nothing more
     * is sent; a batch with neither incidents nor a dropped count is still refused. Before: the count stayed unsent */
    try {
        const d = senderContext();
        const tag = (i: number): string => String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26) % 26);
        d.run('lmDiagSetEnabled(true)');
        for (let i = 0; i < 50; i++) d.run('lmNoteErrorGroup("error", ' + JSON.stringify('held fault ' + tag(i)) + ', ' + JSON.stringify(lmF) + ', 10, "", "", Date.now())');
        /* the batch of the 50 goes 5 s after the first first-party fault; it is answered before its 15 s timeout */
        d.advance(5000);
        const f1 = d.fetches[d.fetches.length - 1];
        d.run('lmDiagCode("render.context-lost"); lmDiagCode("render.fallback")');
        const droppedNow = Number(d.run('_lmErrorGroups.dropped'));
        f1?.resolve(202);
        await tick();
        for (let k = 0; k < 70 && d.fetches[d.fetches.length - 1] === f1; k++) d.advance(1000);
        const f2 = d.fetches[d.fetches.length - 1];
        const b2 = f2 && f2 !== f1 ? JSON.parse(f2.body) as { incidents: WireIncident[]; dropped: number } : null;
        const dstore = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => d.clock });
        const post = (body: string): number => dstore.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body, ip: '203.0.113.7' }).status;
        const accepted = f2 ? post(f2.body) : 0;
        f2?.resolve(202);
        await tick();
        const n2 = d.fetches.length;
        d.advance(5 * 60000);
        const env = { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' };
        const nothing = mod.validateBatch(JSON.stringify({ v: 1, batchId: 'nothingnothing0001', session: 'sessionnothing01', build: '3.999', env, incidents: [], dropped: 0 }));
        check('#264 DCE-R01 a dropped count with no later fault is sent alone once its batch is settled (no incident, accepted by the server), then nothing more; nothing at all is still refused',
            droppedNow === 2 && !!b2 && b2.incidents.length === 0 && b2.dropped === 2 && accepted === 202 && d.fetches.length === n2 && nothing === 'incidents',
            JSON.stringify({ droppedNow, b2, accepted, after: d.fetches.length - n2, nothing }));
    } catch (e) {
        check('#264 DCE-R01 dropped-only batch', false, String(e));
    }

    /* #264 DCE-R02 (review 7730842692): two caller chains of one fault (same message and top frame, another second
     * frame) through the real collector, the wire and the intake: one group with the exact count, each chain sent with
     * its own occurrences, the server keeps the second as a variant; the same chain at another line is no new one; a
     * later occurrence of the second chain after the ACK goes with its own frames. Before: the second chain was lost */
    try {
        const c = senderContext();
        c.run('lmDiagSetEnabled(true)');
        const aFile = 'https://www.legendmod.ml/LMexpress/a.js';
        const chain = (second: string): unknown => c.run('lmNoteErrorGroup("error", "Cannot read properties of undefined (reading \'boom\')", ' + JSON.stringify(aFile) + ', 10, ' +
            JSON.stringify('Error: boom\n    at drawCells (' + aFile + ':10:5)\n    at ' + second) + ', "", Date.now())');
        chain('frame (https://www.legendmod.ml/LMexpress/b.js:20:1)');
        chain('tick (https://www.legendmod.ml/LMexpress/c.js:5:1)');
        chain('tick (https://www.legendmod.ml/LMexpress/c.js:6:2)');
        c.advance(5000);
        const f = c.fetches[c.fetches.length - 1];
        const b = f ? JSON.parse(f.body) as { incidents: WireIncident[] } : { incidents: [] };
        const vs = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => c.clock });
        const post = (body: string): number => vs.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body, ip: '203.0.113.8' }).status;
        const st1 = f ? post(f.body) : 0;
        f?.resolve(202);
        await tick();
        chain('tick (https://www.legendmod.ml/LMexpress/c.js:7:3)');
        c.advance(60000);
        const f2 = c.fetches[c.fetches.length - 1];
        const b2 = f2 && f2 !== f ? JSON.parse(f2.body) as { incidents: WireIncident[] } : { incidents: [] };
        const st2 = f2 && f2 !== f ? post(f2.body) : 0;
        const id = mod.incidentId({ kind: 'error', cls: 'first', src: 'LMexpress/a.js', fn: 'drawCells', text: 'Cannot read properties of undefined (reading `boom`)' });
        const v = vs.view(id) as (DiagView & { variants?: Array<{ at: string[] }> }) | null;
        const wire = b.incidents.map((x) => (x.at || []).join(' > ') + ' n' + x.n);
        /* #254 BGI-R31 (review 7742443221): the first batch's two chains are one report (not two); the second batch adds
         * one; the same batch again changes nothing; one reporting session */
        const repost = f ? post(f.body) : 0;
        const vAgain = vs.view(id) as DiagView | null;
        check('#254 BGI-R31 one batch with two caller chains of one fault counts one report (occurrences 3, reports 1, the environment once), the next batch one more (occurrences 4, reports 2), the same batch id again nothing; one reporting session',
            !!v && v.reports === 2 && v.ownReports === 2 && v.reportingSessions24h === 1 && J(Object.values((v as DiagView & { environments: Record<string, number> }).environments)) === J([2]) &&
            repost === 202 && !!vAgain && vAgain.reports === 2 && vAgain.occurrences === 4,
            JSON.stringify({ reports: v && v.reports, own: v && v.ownReports, sessions: v && v.reportingSessions24h, envs: v && (v as DiagView & { environments?: unknown }).environments, repost, again: vAgain && vAgain.reports }));
        check('#264 DCE-R02 a fault\'s two caller chains go through the real collector and wire each with its own count (2 + 1 = 3), the server keeps the other chain as a variant, the same chain at other lines is no new one, a later occurrence after the ACK keeps its chain',
            st1 === 202 && st2 === 202 && J(wire) === J(['LMexpress/a.js:10:5 drawCells > LMexpress/b.js:20:1 frame n1', 'LMexpress/a.js:10:5 drawCells > LMexpress/c.js:6:2 tick n2']) &&
            b2.incidents.length === 1 && J((b2.incidents[0] || { at: [] }).at) === J(['LMexpress/a.js:10:5 drawCells', 'LMexpress/c.js:7:3 tick']) && (b2.incidents[0] || { n: 0 }).n === 1 &&
            !!v && v.occurrences === 4 && (v.variants || []).length === 1 && J(((v.variants || [])[0] || { at: [] }).at) === J(['LMexpress/a.js:10:5 drawCells', 'LMexpress/c.js:6:2 tick']),
            JSON.stringify({ st1, st2, wire, b2: b2.incidents, occ: v && v.occurrences, variants: v && v.variants }));
    } catch (e) {
        check('#264 DCE-R02 caller chains end to end', false, String(e));
    }

    /* #254 BGI-R32 (review 7742443221): a fault seen while reporting was off, then the same fault (the same caller chain at
     * other lines) after switching on: its one batch entry carries the frames and context of the occurrence after the
     * switch, never the earlier ones; again after off and on (another line); a code's evidence likewise; no earlier count */
    try {
        const c = senderContext();
        const aFile = 'https://www.legendmod.ml/LMexpress/a.js';
        const fault = (line: number, second: string): unknown => c.run('lmNoteErrorGroup("error", "boom", ' + JSON.stringify(aFile) + ', ' + line + ', ' +
            JSON.stringify('Error: boom\n    at drawCells (' + aFile + ':' + line + ':5)\n    at ' + second) + ', "", Date.now())');
        const ev = (o: string): unknown => c.run('lmDiagCode("fullmap.reconnect-gave-up", "", undefined, { obj: ' + JSON.stringify(o) + ' })');
        fault(10, 'frame (https://www.legendmod.ml/LMexpress/b.js:20:1)');
        fault(10, 'tick (https://www.legendmod.ml/LMexpress/c.js:5:1)');
        ev('tile');
        c.run('lmDiagSetEnabled(true)');
        fault(30, 'frame (https://www.legendmod.ml/LMexpress/b.js:25:1)');
        c.advance(60000);
        const f1 = c.fetches[c.fetches.length - 1];
        const b1 = f1 ? JSON.parse(f1.body) as { incidents: WireIncident[] } : { incidents: [] };
        f1?.resolve(202);
        await tick();
        c.run('lmDiagSetEnabled(false)');
        c.run('lmDiagSetEnabled(true)');
        fault(40, 'frame (https://www.legendmod.ml/LMexpress/b.js:26:1)');
        c.advance(60000);
        const f2 = c.fetches[c.fetches.length - 1];
        const b2 = f2 && f2 !== f1 ? JSON.parse(f2.body) as { incidents: WireIncident[] } : { incidents: [] };
        const one = (b: { incidents: WireIncident[] }): string => J(b.incidents.map((x) => ({ at: x.at || [], n: x.n })));
        check('#254 BGI-R32 the first occurrence after switching on of the same caller chain carries its own frames (lines 30 and 25), not the ones seen while off (lines 10 and 20), and counts 1; after off and on again the next one carries line 40; nothing of before is sent',
            one(b1) === J([{ at: ['LMexpress/a.js:30:5 drawCells', 'LMexpress/b.js:25:1 frame'], n: 1 }]) && one(b2) === J([{ at: ['LMexpress/a.js:40:5 drawCells', 'LMexpress/b.js:26:1 frame'], n: 1 }]),
            JSON.stringify({ b1: b1.incidents, b2: b2.incidents }));
        /* the code's evidence seen while off ('tile') is not sent with a later episode that has none */
        c.run('lmDiagSetEnabled(false)');
        ev('tile');
        c.run('lmDiagSetEnabled(true)');
        c.run('lmDiagCode("fullmap.reconnect-gave-up")');
        c.advance(60000);
        const f3 = c.fetches[c.fetches.length - 1];
        const b3 = f3 && f3 !== f2 ? JSON.parse(f3.body) as { incidents: Array<WireIncident & { ev?: Record<string, unknown> }> } : { incidents: [] };
        check('#254 BGI-R32 a code\'s evidence seen while off is not sent with the first episode after switching on (it has none): one entry, no evidence, count 1',
            J(b3.incidents.map((x) => ({ ev: x.ev, n: x.n }))) === J([{ n: 1 }]), JSON.stringify(b3.incidents));
    } catch (e) {
        check('#254 BGI-R32 fresh evidence after the switch', false, String(e));
    }

    /* #264 DCE-13 (owner escalation 7731245713): a Full Map reconnect give-up's evidence travels end to end: the
     * collector keeps each distinct episode with its own count (fields outside the code's schema are never sent), the
     * wire carries it, the intake checks it field by field against the registered schema, the server keeps the
     * samples, and the incident view, the Monitor detail and the GitHub body show the same evidence with the
     * registered code site; reports without evidence (older builds) are counted as such. The client's schema equals
     * the server's. Before: a bare code, "not available" everywhere */
    try {
        const e = senderContext();
        e.run('lmDiagSetEnabled(true)');
        const evA = { obj: 'tile', close: 'abnormal', clean: 'no', phase: 'never-opened', tries: 9, max: 8, nRefused: 0, nNoOpen: 9, nOpen: 0, nWorld: 0, episodeS: 120, net: 'online', vis: 'visible', next: 'slow-retry', main: 'ok', tiles: 15, tilesOpen: 14 };
        const evB = { obj: 'tile', close: 'normal', clean: 'yes', phase: 'world', tries: 9, max: 8, nRefused: 0, nNoOpen: 3, nOpen: 0, nWorld: 6, worldAgeS: 40, episodeS: 120, net: 'online', vis: 'visible', next: 'slow-retry', main: 'ok', tiles: 15, tilesOpen: 14 };
        const code = (ev: unknown): unknown => e.run('lmDiagCode("fullmap.reconnect-gave-up", undefined, undefined, ' + JSON.stringify(ev) + ')');
        code(evA); code(evA); code(evB);
        code({ obj: 'tile', bogus: 'x', close: 'wss://secret.example/room?t=1', tries: 1e9 });
        e.advance(60000);
        const f = e.fetches[e.fetches.length - 1];
        const b = f ? JSON.parse(f.body) as { incidents: Array<WireIncident & { ev?: Record<string, unknown> }> } : { incidents: [] };
        const sent = b.incidents.filter((x) => x.src === 'fullmap.reconnect-gave-up').map((x) => x.n + ':' + J(x.ev || null));
        const es = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => e.clock });
        const post = (body: string): number => es.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body, ip: '203.0.113.6' }).status;
        const st = f ? post(f.body) : 0;
        const env = { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' };
        const batch = (incidents: unknown[], id: string): string => JSON.stringify({ v: 1, batchId: id, session: 'sessionevidence1', build: '3.7093', env, incidents });
        const legacy = post(batch([{ kind: 'code', cls: 'code', src: 'fullmap.reconnect-gave-up', n: 2 }], 'legacybatch000001'));
        const refused = [
            mod.validateBatch(batch([{ kind: 'code', cls: 'code', src: 'fullmap.reconnect-gave-up', ev: { obj: 'tile', extra: 1 }, n: 1 }], 'refusedbatch00001')),
            mod.validateBatch(batch([{ kind: 'code', cls: 'code', src: 'fullmap.reconnect-gave-up', ev: { close: 'teapot' }, n: 1 }], 'refusedbatch00002')),
            mod.validateBatch(batch([{ kind: 'code', cls: 'code', src: 'fullmap.reconnect-gave-up', ev: { tries: 1000 }, n: 1 }], 'refusedbatch00003')),
            mod.validateBatch(batch([{ kind: 'code', cls: 'code', src: 'render.fallback', ev: { obj: 'tile' }, n: 1 }], 'refusedbatch00004')),
            mod.validateBatch(batch([{ kind: 'error', cls: 'first', src: 'LMexpress/a.js', text: 'x', ev: { obj: 'tile' }, n: 1 }], 'refusedbatch00005'))];
        const id = mod.incidentId({ kind: 'code', cls: 'code', src: 'fullmap.reconnect-gave-up', fn: '', text: '' });
        const v = es.view(id) as (DiagView & { producer?: string; evidenceState?: string; evidenceMissing?: number; evidence?: Array<{ ev: Record<string, unknown>; n: number }> }) | null;
        const gh = fakeGithub();
        await es.handleAsync({ method: 'POST', path: '/diag/v1/admin/incidents/' + id + '/issue', query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, gh);
        const body = (gh.issues[0] || { body: '' }).body;
        const monitor = fs.readFileSync(path.join(root, 'lib/lm-monitor-bugs.ts'), 'utf8');
        const serverSchema = (mod as unknown as { EVIDENCE?: Record<string, Record<string, unknown>> }).EVIDENCE || {};
        const norm = (sc: Record<string, Record<string, unknown>>): string => J(Object.keys(sc).sort().map((k) => [k, Object.keys(sc[k] || {}).map((f) => {
            const r = (sc[k] || {})[f] as unknown;
            if (Array.isArray(r) && typeof r[0] === 'number') return [f, { min: r[0], max: r[1] }];
            return [f, r];
        })]));
        const clientSchema = JSON.parse(String(e.run('JSON.stringify(typeof LM_DIAG_EVIDENCE === "undefined" ? {} : LM_DIAG_EVIDENCE)'))) as Record<string, Record<string, unknown>>;
        const serverProducers = (mod as unknown as { PRODUCERS?: Record<string, string> }).PRODUCERS || {};
        const allProducersSet = Object.keys(mod.DIAG_CODES || {}).every((k) => !!(serverProducers[k] && serverProducers[k].trim()));
        check('#264 DCE-13 a Full Map reconnect give-up\'s evidence goes end to end: each distinct episode with its own count (2 + 1 + 1), nothing outside the schema sent, checked field by field at the intake, kept per episode, shown with the registered code site in the view, the Monitor detail and the GitHub body; reports without evidence counted as partial; one schema & producer registry for every code',
            J(sent) === J(['2:' + J(evA), '1:' + J(evB), '1:' + J({ obj: 'tile' })]) && st === 202 && legacy === 202 && refused.every((r) => r === 'ev') &&
            !!v && v.occurrences === 6 && v.evidenceState === 'partial' && v.evidenceMissing === 2 && J((v.evidence || []).map((s) => s.n)) === J([2, 1, 1]) &&
            /unit-socket\.ts Spect#onclose/.test(v.producer || '') &&
            body.indexOf('### Evidence of the failure (per distinct episode)') >= 0 && body.indexOf('2x, build 3.999') >= 0 &&
            body.indexOf('close=abnormal, clean=no, phase=never-opened, tries=9, max=8') >= 0 && body.indexOf('worldAgeS=40 s') >= 0 && body.indexOf('Producer (registered code site, not a stack) | LMexpress/engine/spect/unit-socket.ts') >= 0 &&
            body.indexOf('abnormal (clean: no) / 9 of 8 / slow-retry') >= 0 && body.indexOf('secret.example') < 0 &&
            /t\('d\.evidence'/.test(monitor) && /i\.producer/.test(monitor) && Object.keys(serverSchema).length === Object.keys(mod.DIAG_CODES || {}).length && norm(clientSchema) === norm(serverSchema) && allProducersSet,
            JSON.stringify({ flags: [/unit-socket\.ts Spect#onclose/.test(v && v.producer || ''), body.indexOf('### Evidence of the failure (per distinct episode)'), body.indexOf('2x, build 3.999'), body.indexOf('close=abnormal, clean=no, phase=never-opened, tries=9, max=8'), body.indexOf('worldAgeS=40 s'), body.indexOf('Producer (registered code site, not a stack) | LMexpress/engine/spect/unit-socket.ts'), body.indexOf('abnormal (clean: no) / 9 of 8 / slow-retry'), /t\('d\.evidence'/.test(monitor), /i\.producer/.test(monitor), Object.keys(serverSchema).length, Object.keys(mod.DIAG_CODES || {}).length, norm(clientSchema) === norm(serverSchema), allProducersSet], evidence: body.slice(body.indexOf('### Where'), body.indexOf('### Builds')), sent, st, legacy, refused }));
    } catch (err) {
        check('#264 DCE-13 Full Map reconnect evidence end to end', false, String(err));
    }

    /* codes: one list on both sides, offline-aware, accepted by the server, never a candidate */
    const clientCodes = JSON.parse(String(s.run('JSON.stringify(LM_DIAG_CODES)'))) as Record<string, string>;
    const serverCodes = mod.DIAG_CODES || {};
    const same = Object.keys(clientCodes).length === Object.keys(serverCodes).length &&
        Object.keys(serverCodes).every((k) => clientCodes[k] === (serverCodes[k] || { category: '' }).category);
    s.run('lmDiagSetEnabled(true)');
    (s.run('navigator') as { onLine: boolean }).onLine = false;
    s.run('lmDiagCode("world.reconnect-gave-up"); lmDiagCode("loader.feature-failed")');
    (s.run('navigator') as { onLine: boolean }).onLine = true;
    s.run('lmDiagCode("world.reconnect-gave-up"); lmDiagCode("render.fallback")');
    s.advance(60000);
    const cb = s.fetches[s.fetches.length - 1];
    const cBody = cb && cb.body.indexOf('reconnect') >= 0 ? cb.body : '';
    const accepted = cBody ? intake(cBody) : 0;
    const codeId = mod.incidentId({ kind: 'code', cls: 'code', src: 'world.reconnect-gave-up', fn: '', text: '' });
    const cv = store.view(codeId) as (DiagView & { component?: string }) | null;
    const badCodes = [
        { kind: 'code', cls: 'code', src: 'render.unknown', n: 1 }, { kind: 'code', cls: 'code', src: 'render.fallback', text: 'SyntheticNick42', n: 1 },
        { kind: 'code', cls: 'first', src: 'LMexpress/a.js', n: 1 }, { kind: 'error', cls: 'code', src: 'render.fallback', n: 1 },
        { kind: 'code', cls: 'code', src: 'render.fallback', at: ['LMexpress/a.js:1'], n: 1 }
    ].map((inc) => intake(JSON.stringify({ v: 1, batchId: 'c' + String(Math.random()).slice(2, 20).padEnd(18, '0'), session: 'sessioncodes1', build: '3.999', env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, incidents: [inc] })));
    check('BGI-02 typed codes: one list and category per code on client and server; a connection or download code is not counted offline; the server accepts a code batch from the client (component from its own map, dashboard only, never a candidate) and refuses an unknown code, a code with text or a frame, and a mixed kind/class',
        same && Object.keys(clientCodes).length >= 12 && accepted === 202 && !!cv && cv.occurrences === 1 && cv.component === 'world' && !cv.candidate &&
        cv.reasons.some((r) => /typed diagnostic code \(connection\)/.test(r)) && cBody.indexOf('loader.feature-failed') < 0 && badCodes.every((c) => c === 400),
        [same, Object.keys(clientCodes).length, accepted, cv, badCodes, cBody.slice(0, 300)]);

    /* #264 DCE-02/03: a code's reason and a resource's kind are fixed words, part of the incident's identity, checked on
     * both sides; the address of a failed file never leaves; every new code is called at its owner */
    try {
        const e = senderContext();
        e.run('lmDiagSetEnabled(true)');
        e.run('lmNoteErrorGroup("resource", "", "https://www.legendmod.ml/LMexpress/skins/SyntheticNick42.png?token=tok_SYNTH", 0, "", "IMG", Date.now())');
        e.run('lmNoteErrorGroup("resource", "", "https://cdn.example.invalid/ROOMSECRET9.png", 0, "", "IMG", Date.now())');
        e.run('lmNoteErrorGroup("resource", "", "https://www.legendmod.ml/LMexpress/fonts/x.woff2", 0, "", "LINK", Date.now())');
        e.run('lmDiagCode("world.closed-abnormal", "dropped"); lmDiagCode("world.closed-abnormal", "dropped"); lmDiagCode("world.closed-abnormal", "timeout"); lmDiagCode("world.refused", "Bad Why!")');
        e.advance(60000);
        const eb = e.fetches[e.fetches.length - 1];
        const body = eb ? eb.body : '';
        const inc = body ? (JSON.parse(body) as { incidents: Array<WireIncident & { why?: string }> }).incidents : [];
        const got = inc.map((x) => x.src + ':' + (x.why || '') + ':' + x.n).sort();
        const res2 = body ? intake(body) : 0;
        const dropped = mod.incidentId({ kind: 'code', cls: 'code', src: 'world.closed-abnormal', fn: 'dropped', text: '' });
        const dv = store.view(dropped) as (DiagView & { fn?: string }) | null;
        const sameRes = J([...(mod.RESOURCE_CATEGORIES || [])]) === J(JSON.parse(String(e.run('JSON.stringify(LM_RESOURCE_CATEGORIES)'))));
        const bad = [
            { kind: 'error', cls: 'first', src: 'LMexpress/a.js', text: 'x', why: 'dropped', n: 1 },
            { kind: 'resource', cls: 'resource', src: 'img', why: 'not-a-kind', n: 1 },
            { kind: 'code', cls: 'code', src: 'world.refused', why: 'Has Space', n: 1 },
            { kind: 'code', cls: 'code', src: 'world.refused', why: 'https://x.invalid/a', n: 1 }
        ].map((b) => intake(JSON.stringify({ v: 1, batchId: 'w' + String(Math.random()).slice(2, 20).padEnd(18, '0'), session: 'sessionwhy0001', build: '3.999', env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, incidents: [b] })));
        const owners: Record<string, string> = {
            'world.refused': 'LMexpress/engine/core/world/ws-lifecycle.ts', 'world.closed-abnormal': 'LMexpress/engine/core/world/ws-lifecycle.ts',
            'world.packet-rejected': 'LMexpress/engine/core/world/ws-packet-guard.ts', 'world.stall': 'LMexpress/engine/core/render/render-2d-overlays.ts',
            'deltio.refused': 'LMexpress/engine/core/protocols/deltio.ts', 'deltio.captcha': 'LMexpress/engine/core/protocols/deltio.ts',
            'login.failed': 'LMexpress/engine/master/master-oauth.ts', 'shop.purchase-failed': 'LMexpress/engine/core/world/proto-skins.ts',
            'caught.render': 'LMexpress/engine/core/render/render-2d-overlays.ts', 'caught.connect': 'LMexpress/engine/core/world/ws-client.ts',
            'caught.settings': 'LMexpress/engine/core/app/app-settings-storage.ts',
            'storage.flush-failed': 'LMexpress/modules/utils/_namespace.ts', 'storage.merge-conflict': 'LMexpress/modules/utils/_namespace.ts',
            'replay.clip-empty': 'LMexpress/modules/replaystudio/replaystudio-ui.ts', 'replay.clip-failed': 'LMexpress/modules/replaystudio/replaystudio-ui.ts'
        };
        const missing = Object.keys(owners).filter((c) => !new RegExp('lmDiagCode\\([\'"]' + c.replace(/\./g, '\\.') + '[\'"]').test(fs.readFileSync(path.join(root, owners[c] || ''), 'utf8')));
        const named = fs.readFileSync(path.join(root, 'lib/lm-monitor-bugs.ts'), 'utf8');
        const unnamed = Object.keys(mod.DIAG_CODES || {}).filter((c) => named.indexOf("case '" + c + "'") < 0);
        check('#264 DCE-02/03 a code\'s reason and a resource\'s kind are fixed words (an invalid reason is dropped), separate incidents on the server, one kind list on both sides; no address of a failed file is sent; reasons on other classes, unknown kinds and free text are refused; every new code is called at its owner and named on the Bugs page',
            res2 === 202 && J(got) === J(['img:external:1', 'img:skin:1', 'link:font:1', 'world.closed-abnormal:dropped:2', 'world.closed-abnormal:timeout:1', 'world.refused::1']) &&
            !!dv && dv.occurrences === 2 && dv.fn === 'dropped' && body.indexOf('SyntheticNick42') < 0 && body.indexOf('ROOMSECRET9') < 0 && body.indexOf('tok_SYNTH') < 0 &&
            sameRes && bad.every((c) => c === 400) && missing.length === 0 && unnamed.length === 0,
            JSON.stringify({ res2, got, dv: dv && [dv.occurrences, dv.fn], sameRes, bad, missing, unnamed }));
    } catch (err) {
        check('#264 DCE-02/03 reasons, resource kinds and the new codes', false, String(err));
    }

    /* #278: fixed resource identity survives existing schema, private/unknown paths do not; policy & offline/v3 render checks. */
    try {
        const c = senderContext();
        c.run('lmDiagSetEnabled(true);');
        const base = 'https://www.legendmod.ml/LMexpress/modules/ui/';
        for (const file of [base + 'menu.js?secret=private', base + 'effects.js', base + 'effects.js', base + 'private-player.js', 'https://external.invalid/menu.js']) {
            c.run('lmNoteErrorGroup("resource","",' + JSON.stringify(file) + ',0,"","LINK",Date.now(),"preload-online")');
        }
        /* offline vs online distinction for same registered asset keeps distinct local groups */
        c.run('lmNoteErrorGroup("resource","", ' + JSON.stringify(base + 'menu.js') + ',0,"","LINK",Date.now(),"preload-offline")');
        c.run('lmNoteErrorGroup("resource","", "https://www.legendmod.ml/LMexpress/engine/bundle/core-02.js",0,"","SCRIPT",Date.now(),"script-online")');
        c.run('lmNoteErrorGroup("resource","", "https://www.legendmod.ml/LMexpress/vendor/toastr.min.js",0,"","SCRIPT",Date.now(),"script-online")');
        const wire = JSON.parse((c.run('lmDiagBuild()') as {body:string}).body) as {incidents: Array<Record<string,unknown>>};
        const registry = JSON.parse(String(c.run('JSON.stringify(LM_DIAG_RESOURCE_ASSETS)'))) as Record<string,string>;
        const srv = mod.createDiagnostics(new DatabaseSync(':memory:'), {adminKey:'k',now:()=>c.clock});
        const post = (v:number, batchId:string, incidents:unknown[]):number => srv.handle({method:'POST',path:'/diag/v1/report',query:new URLSearchParams(),headers:{},ip:'resource-test-' + batchId,body:JSON.stringify({v,batchId,session:'sessionasset001',build:'3.710',env:{browser:'firefox',os:'linux',device:'desktop',renderer:'webgl2'},incidents})}).status;
        const clean = wire.incidents.map(x=>({kind:x['kind'],cls:x['cls'],src:x['src'],why:x['why'],ctx:x['ctx'],n:x['n']}));
        const ok = [1,2,3].every(v=>post(v,'resourcebatch000'+v,clean)===202);
        const id = (fn:string)=>mod.incidentId({kind:'resource',cls:'resource',src:'link',fn,text:''});
        const idScript = (fn:string)=>mod.incidentId({kind:'resource',cls:'resource',src:'script',fn,text:''});
        const view = srv.view(id('script:asset-menu')) as DiagView & {resourceAsset?:string;resourcePolicy?:string;resourceStage?:string;resourceStages?:string[];quality?:Record<string,string>;lead?:{finding:string}};
        const viewEffects = srv.view(id('script:asset-effects')) as DiagView & {resourcePolicy?:string;occurrences:number};
        const viewCore2 = srv.view(idScript('script:asset-core-02')) as DiagView & {resourcePolicy?:string};
        const viewToastr = srv.view(idScript('library:asset-toastr-min')) as DiagView & {resourcePolicy?:string};
        /* Offline sample on dedicated store preserves preload-offline note in view lead & issue body */
        const srvOff = mod.createDiagnostics(new DatabaseSync(':memory:'), {adminKey:'k',now:()=>c.clock});
        const offInc = wire.incidents.find((x)=>String(x['ctx']||'').includes('stage=preload-offline'));
        const offOk = !!offInc && srvOff.handle({method:'POST',path:'/diag/v1/report',query:new URLSearchParams(),headers:{},ip:'resource-offline',body:JSON.stringify({v:3,batchId:'resoffline000001',session:'sessionoffline1',build:'3.710',env:{browser:'firefox',os:'linux',device:'desktop',renderer:'webgl2'},incidents:[{kind:offInc['kind'],cls:offInc['cls'],src:offInc['src'],why:offInc['why'],ctx:offInc['ctx'],n:offInc['n']}]})}).status===202;
        const viewOff = srvOff.view(id('script:asset-menu')) as DiagView & {resourceStage?:string;lead?:{finding:string}};
        const ghOff = fakeGithub();
        await srvOff.handleAsync({method:'POST',path:'/diag/v1/admin/incidents/'+id('script:asset-menu')+'/issue',query:new URLSearchParams(),headers:{'x-lm-diag-admin':'k'},body:'',ip:'admin'},ghOff);
        /* A later offline sample must not fill a missing first-sample stage. */
        const missingStageInc = {kind:'resource',cls:'resource',src:'link',why:'script',ctx:'by=asset-menu',n:1};
        const noStageStore = mod.createDiagnostics(new DatabaseSync(':memory:'), {adminKey:'k',now:()=>c.clock});
        const noStagePost = (b:string,inc:unknown) => noStageStore.handle({method:'POST',path:'/diag/v1/report',query:new URLSearchParams(),headers:{},ip:'resource-stage-test',body:JSON.stringify({v:3,batchId:b,session:'sessionstage001',build:'3.710',env:{browser:'firefox',os:'linux',device:'desktop',renderer:'webgl2'},incidents:[inc]})}).status;
        const missingOk = noStagePost('resstagefirst001',missingStageInc)===202 && noStagePost('resstagelater001',{...missingStageInc,ctx:'by=asset-menu,stage=preload-offline'})===202;
        const noStage = noStageStore.view(id('script:asset-menu')) as typeof view;
        check('#278 mixed stages and missing first-sample provenance remain distinct without changing incident IDs', missingOk && !!noStage && noStage.resourceStage==='' && J(noStage.resourceStages)===J(['preload-offline']) && /another retained context/.test(noStage.lead?.finding||'') && J(view.resourceStages)===J(['preload-offline','preload-online']) && view.resourceStage==='preload-online' && /Multiple loader\/network contexts/.test(view.lead?.finding||''));
        const bad = post(3,'resourcebatchbad1',[{kind:'resource',cls:'resource',src:'link',why:'script',ctx:'by=asset-private-player,stage=preload-offline',n:1}]);
        const manifest = JSON.parse(fs.readFileSync(path.join(root,'LMexpress/engine/bundle/revision.json'),'utf8')) as {bundles:string[]};
        const page = fs.readFileSync(path.join(root,'play.html'),'utf8');
        const preloads = Array.from(page.matchAll(/<link rel="preload" as="script" href="https:\/\/www\.legendmod\.ml\/([^"]+)">/g)).map(m=>m[1]);
        const staticScripts = Array.from(page.matchAll(/<script\b[^>]*\bsrc="https:\/\/www\.legendmod\.ml\/([^"?#]+)"/g)).map(m=>m[1]);
        const polFnM = /function lmScriptPolicy[\s\S]*?return 'required';\s*\}/.exec(page);
        const lmScriptPolicy = polFnM ? (vm.runInNewContext('(' + polFnM[0] + ')') as (h: string, p: string) => string) : null;
        const dataOptSet = new Set(Array.from(page.matchAll(/<script\b([^>]*)>/g)).map(x=>x[1]||'').filter(a=>/data-optional/.test(a)).map(a=>/src="https:\/\/(?:www\.)?legendmod\.ml\/([^"?#]+)"/.exec(a)?.[1]||'').filter(Boolean));
        const expOpt: string[] = [], expRec: string[] = [];
        for (const [aid, rel] of Object.entries(mod.RESOURCE_ASSETS || {})) {
            const p = dataOptSet.has(rel) ? 'optional' : (lmScriptPolicy ? lmScriptPolicy('www.legendmod.ml', '/' + rel) : 'required');
            if (p === 'optional') expOpt.push(aid);
            else if (p === 'recoverable') expRec.push(aid);
        }
        /* Monitor DOM render: v3 missing state vs v3 resource vs v1 historical report */
        const mEl = (): Record<string, unknown> => {
            const listeners: Record<string, Array<(e?: unknown) => void>> = {};
            const o: Record<string, unknown> = {
                textContent: '', hidden: false, disabled: false, className: '', tabIndex: 0, attrs: {} as Record<string, string>, children: [] as unknown[],
                listeners,
                classList: { add: () => undefined, toggle: () => undefined },
                appendChild(ch: unknown) { (this['children'] as unknown[]).push(ch); return ch; },
                replaceChildren(...items: unknown[]) {
                    const arr = this['children'] as unknown[];
                    arr.length = 0;
                    for (const it of items) arr.push(it);
                },
                setAttribute(k: string, v: string) { (this['attrs'] as Record<string, string>)[k] = v; },
                getAttribute(k: string) { return (this['attrs'] as Record<string, string>)[k] || ''; },
                addEventListener(n: string, f: (e?: unknown) => void) { (listeners[n] = listeners[n] || []).push(f); },
                click() { for (const f of listeners['click'] || []) f({ target: this }); },
                focus() { }, contains() { return false; }, closest() { return this; }
            };
            return o;
        };
        const txtOf = (node: Record<string, unknown>): string => String(node['textContent'] || '') + ((node['children'] as Record<string, unknown>[]) || []).map(txtOf).join(' | ');
        const mStore: Record<string, Record<string, unknown>> = {};
        let rGate: { onAuthorized(): void } | null = null;
        const rPend: Array<(v: unknown) => void> = [];
        const rCtx: Record<string, unknown> = {
            document: { activeElement: null, getElementById: (eid: string) => mStore[eid] || (mStore[eid] = mEl()), createElement: () => mEl() },
            URLSearchParams, Number, Math, Object, Date, String, JSON, Promise, Error, Array,
            LMMonitorCommon: { translate: (_k: string, en: string) => en, createGate: (g: { onAuthorized(): void }) => { rGate = g; return { bind: () => undefined, isAuthorized: () => true, checkAuth: () => false, apiJson: () => new Promise((res) => { rPend.push(res); }), apiFetch: () => new Promise(() => undefined), readJson: () => Promise.resolve({}) }; } },
            HTMLInputElement: Object, HTMLSelectElement: Object, HTMLButtonElement: Object, confirm: () => false
        };
        rCtx['window'] = rCtx;
        vm.createContext(rCtx);
        vm.runInContext(fs.readFileSync(path.join(root, 'lib/lm-monitor-bugs.js'), 'utf8'), rCtx);
        rGate!.onAuthorized();
        const rTick = (): Promise<void> => new Promise((r) => setImmediate(r));
        const rIncidents = [
            { id: 'v3-res', kind: 'resource', cls: 'resource', src: 'link', fn: 'script:asset-effects', text: 'failed to load', firstSeen: 1, lastSeen: 2, occurrences: 1, reportingSessions24h: 1, builds: { '3.710': 1 }, status: 'new', component: 'ui', issue: null, reportSchema: 3, serverSchemaVersion: 3, resourceAsset: 'LMexpress/modules/ui/effects.js', resourcePolicy: 'optional', resourceStage: 'preload-offline', sampleContext: 'stage=preload-offline', resourceStages: ['preload-offline', 'preload-online'] },
            { id: 'v3-miss', kind: 'error', cls: 'first', src: 'LMexpress/a.js', fn: 'f', text: 'Cannot read properties of null', firstSeen: 1, lastSeen: 2, occurrences: 1, reportingSessions24h: 1, builds: { '3.710': 1 }, status: 'new', component: 'render', issue: null, reportSchema: 3, serverSchemaVersion: 3 },
            { id: 'v1-old', kind: 'error', cls: 'first', src: 'LMexpress/b.js', fn: 'g', text: 'Cannot read properties of null', firstSeen: 1, lastSeen: 2, occurrences: 1, reportingSessions24h: 1, builds: { '3.500': 1 }, status: 'new', component: 'render', issue: null, reportSchema: 1, serverSchemaVersion: 3 }
        ];
        rPend[rPend.length - 1]!({
            incidents: rIncidents,
            summary: { incidents: 3, linked: 0, schemaVersion: 3, minSchemaVersion: 1, diagnosticsRevision: 'dce-25-a7' }
        });
        for (let k = 0; k < 5; k++) await rTick();
        const clickRow = async (incId: string): Promise<string> => {
            const rows = mStore['lm-bugs-rows']!['children'] as Array<Record<string, unknown>>;
            const tr = rows.find((r) => (r['getAttribute'] as (k: string) => string)('data-id') === incId)!;
            const before = rPend.length;
            (tr['click'] as () => void)();
            const inc = rIncidents.find((x) => x.id === incId)!;
            if (rPend.length > before) rPend[rPend.length - 1]!({ incident: inc, schemaVersion: 3, minSchemaVersion: 1, diagnosticsRevision: 'dce-25-a7' });
            for (let k = 0; k < 5; k++) await rTick();
            return txtOf(mStore['lm-bugs-detail-fields']!);
        };
        const domRes = await clickRow('v3-res');
        const dossierRes = JSON.parse(String(mStore['lm-bugs-json']!['textContent'] || '{}')) as { resource?: { asset?: string; policy?: string; stage?: string } };
        const domV3Miss = await clickRow('v3-miss');
        const domV1Old = await clickRow('v1-old');
        const effectsWire = wire.incidents.find((x)=>String(x['ctx']||'').includes('by=asset-effects'));
        check('#278 registered resource identity, policy (required/optional/recoverable), offline/online, legacy wire, v3 missing-state render & manifest parity',
            ok && bad===202 && clean.length===7 && !!effectsWire && effectsWire['n']===2 &&
            !!view && view.resourceAsset==='LMexpress/modules/ui/menu.js' && view.resourcePolicy==='required' &&
            view.resourceStage==='preload-online' && view.quality?.['sourceMap']==='not-applicable' &&
            viewEffects?.occurrences===6 && viewEffects?.resourcePolicy==='optional' &&
            viewCore2?.resourcePolicy==='optional' && viewToastr?.resourcePolicy==='recoverable' &&
            offOk && viewOff?.resourceStage==='preload-offline' && /navigator\.onLine was false/.test(viewOff?.lead?.finding||'') &&
            (ghOff.issues[0]?.body||'').includes('LMexpress/modules/ui/menu.js (required)') &&
            (ghOff.issues[0]?.body||'').includes('Resource load error events carry no HTTP status code') &&
            !srv.view(id('script:asset-private-player')) &&
            J(registry)===J(mod.RESOURCE_ASSETS) && J(Object.values(registry).sort())===J(Array.from(new Set([...preloads,...staticScripts,...manifest.bundles])).sort()) &&
            J([...(mod.OPTIONAL_RESOURCE_ASSETS||[])].sort())===J(expOpt.sort()) &&
            J([...(mod.RECOVERABLE_RESOURCE_ASSETS||[])].sort())===J(expRec.sort()) &&
            domRes.includes('LMexpress/modules/ui/effects.js (optional)') && domRes.includes('preload-offline') && domRes.includes('not applicable to resource errors') && domRes.includes('no HTTP status code') &&
            dossierRes.resource?.policy==='optional' && domRes.includes('Observed resource stages') && domRes.includes('preload-online') && domRes.includes('Current registry; verify policy at the reported release.') &&
            domV3Miss.includes('not included in this sample') && domV3Miss.includes('no blocking decision captured') && !domV3Miss.includes('historical v1 report') &&
            domV1Old.includes('historical v1 report') &&
            !J(wire).includes('secret=') && !J(wire).includes('private-player') && !J(wire).includes('external.invalid'),
            J({wireLen:clean.length,effectsN:effectsWire?.['n'],view,viewEffects:viewEffects?.resourcePolicy,viewCore2:viewCore2?.resourcePolicy,viewToastr:viewToastr?.resourcePolicy,offOk,viewOff:viewOff?.lead,dossierRes,ok,bad}));
    } catch (err) { check('#278 registered resource identity',false,String(err)); }

    /* #278 early-startup resource capture: pre-private-rooms failures are buffered by boot-screen and drained into Bug Intelligence. */
    try {
        const docListeners: Record<string, Array<(ev: unknown) => void>> = {};
        let bootOnline = false;
        const navEarly = { get language() { return 'en-US'; }, get onLine() { return bootOnline; } };
        const makeRow = () => ({ dataset: { state: '' }, style: {} as Record<string, string>, textContent: '', title: '' });
        const bootEl = {
            id: 'lm-boot', innerHTML: '', dir: '',
            style: { setProperty() { } } as Record<string, unknown>,
            parentNode: { removeChild() { } }, contains: () => false,
            querySelector: () => makeRow()
        };
        const earlyCtx: Record<string, unknown> = {
            URL, Math, JSON, String, Number, Array, Object, Date,
            navigator: navEarly,
            location: { href: 'https://www.legendmod.ml/play.html' },
            localStorage: { getItem: () => null, setItem() { } },
            sessionStorage: { setItem() { }, removeItem() { } },
            performance: { now: () => 0 },
            setInterval: () => 1, clearInterval() { }, setTimeout: () => 1, clearTimeout() { },
            addEventListener() { }, removeEventListener() { },
            document: {
                scripts: [],
                documentElement: { appendChild() { } },
                createElement: () => bootEl,
                getElementById: () => null,
                addEventListener(t: string, fn: (ev: unknown) => void) { (docListeners[t] = docListeners[t] || []).push(fn); },
                removeEventListener(t: string, fn: (ev: unknown) => void) { if (docListeners[t]) docListeners[t] = docListeners[t].filter((f) => f !== fn); }
            }
        };
        earlyCtx['window'] = earlyCtx;
        vm.createContext(earlyCtx);
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/boot/inline/boot-loading-text.js'), 'utf8'), earlyCtx);
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/modules/boot/inline/boot-screen.js'), 'utf8'), earlyCtx);
        const fireErr = (ev: unknown) => { (docListeners['error'] || []).slice().forEach((fn) => fn(ev)); };
        /* Offline preload & script failures before private-rooms loads, then online stylesheet failure. */
        fireErr({ type: 'error', target: { tagName: 'LINK', rel: 'preload', href: 'https://www.legendmod.ml/LMexpress/modules/ui/menu.js' } });
        fireErr({ type: 'error', target: { tagName: 'SCRIPT', src: 'https://www.legendmod.ml/LMexpress/engine/bundle/core-01.js' } });
        bootOnline = true;
        fireErr({ type: 'error', target: { tagName: 'LINK', rel: 'stylesheet', href: 'https://www.legendmod.ml/LMexpress/assets/css/theme.css' } });
        /* Bounded early queue: >64 pre-init events stay capped at 64. */
        for (let bi = 0; bi < 70; bi++) fireErr({ type: 'error', target: { tagName: 'IMG', src: 'https://www.legendmod.ml/LMexpress/skins/b' + bi + '.png' } });
        const bufferedCount = Array.isArray(earlyCtx['_lmEarlyResources']) ? (earlyCtx['_lmEarlyResources'] as unknown[]).length : -1;
        /* Simulate private-rooms init registering listener + draining buffered early resources. */
        const dc = senderContext();
        dc.run('lmDiagSetEnabled(true); window._lmRecentErrors = [];');
        dc.run(['LM_FIRST_PARTY_HOSTS', 'lmResourceCategory', 'lmDiagHostClass', 'lmDiagResourceAsset', 'lmDiagResourceStage', 'lmKeepRecentError', 'lmRecordResourceError', 'lmDrainEarlyResources']
            .map((s) => sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/rooms/private-rooms.js'), 'utf8'), 'private-rooms.js').symbol(s)).join('\n'));
        dc.run('window._lmEarlyResources = ' + JSON.stringify(earlyCtx['_lmEarlyResources'] || []) + '; lmDrainEarlyResources(); window._lmErrorListenerReady = true;');
        /* Post-ready error fires on earlyCtx listener: listener removes itself and appends nothing further. */
        earlyCtx['_lmErrorListenerReady'] = true;
        const earlyBeforePost = docListeners['error'] ? docListeners['error']!.length : 0;
        fireErr({ type: 'error', target: { tagName: 'IMG', src: 'https://www.legendmod.ml/LMexpress/skins/after.png' } });
        const earlyAfterPost = docListeners['error'] ? docListeners['error']!.length : 0;
        const wireEarly = JSON.parse((dc.run('lmDiagBuild()') as { body: string }).body) as { incidents: Array<{ kind?: string; src?: string; ctx?: string; why?: string }> };
        const earlyMenu = wireEarly.incidents.find((x) => x.kind === 'resource' && String(x.ctx || '').includes('by=asset-menu'));
        const earlyCore1 = wireEarly.incidents.find((x) => x.kind === 'resource' && String(x.ctx || '').includes('by=asset-core-01'));
        const earlyStyle = wireEarly.incidents.find((x) => x.kind === 'resource' && x.src === 'link' && x.why === 'style');
        const recentLen = Number(dc.run('window._lmRecentErrors.length'));
        check('#278 early-startup resource errors before private-rooms loads are captured with network state, drained cleanly, bounded at 64, and stop after ready',
            bufferedCount === 64 && !!earlyMenu && String(earlyMenu.ctx || '').includes('stage=preload-offline') &&
            !!earlyCore1 && String(earlyCore1.ctx || '').includes('stage=script-offline') &&
            !!earlyStyle && String(earlyStyle.ctx || '').includes('stage=stylesheet-online') &&
            recentLen === 30 && earlyAfterPost === earlyBeforePost - 1 &&
            !wireEarly.incidents.some((x) => x.kind === 'error' && x.src === 'after'),
            JSON.stringify({ bufferedCount, earlyMenu, earlyCore1, earlyStyle, recentLen, earlyBeforePost, earlyAfterPost }));
    } catch (err) { check('#278 early-startup resource capture', false, String(err)); }

    /* #264 DCE-02/04 (owner 2026-12-15: "the file, the method and everything needed for truly fixing it"): the context of
     * the first occurrence (mode, state, visibility, a failed file's producer, a relay's attempt and next step), the
     * column, up to 5 frames; strict on the server; and the GitHub body carries all of it with links pinned to the
     * release commit, the expectation of each code, and "not available" for what is missing */
    try {
        const ctxOk = String(s.run('lmDiagCtx({ by: "skin-preview", "try": "5", next: "agile-failover", stage: "bad value!" })'));
        const prod = String(s.run('lmDiagResourceAsset("https://www.legendmod.ml/LMexpress/modules/ui/menu.js?ignored=private")'));
        const ps = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => s.clock });
        const env0 = { browser: 'firefox', os: 'linux', device: 'desktop', renderer: 'webgpu' };
        const batchOf = (incs: unknown[]): string => JSON.stringify({ v: 1, batchId: 'x' + String(Math.random()).slice(2, 20).padEnd(18, '0'), session: 'sessionctx0001', build: '3.7093', env: env0, incidents: incs });
        const frames = ['LMexpress/engine/core/render/render-frame.js:120:17 drawCells', 'LMexpress/engine/core/render/render-frame.js:160:5 Object.frame',
            'LMexpress/a.js:1:1 b', 'LMexpress/a.js:2:2 c', 'LMexpress/a.js:3:3 d'];
        const okBatch = ps.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'p1', body: batchOf([
            { kind: 'error', cls: 'first', src: 'LMexpress/engine/core/render/render-frame.js', text: 'Cannot read properties of undefined (reading `boom`)', at: frames, ctx: 'mode=agario,state=playing,vis=visible', n: 2 },
            { kind: 'resource', cls: 'resource', src: 'img', why: 'skin', ctx: 'mode=agario,state=menu,vis=visible,by=lm-skin-grid', n: 1 },
            { kind: 'code', cls: 'code', src: 'relay.primary-refused', why: 'code-1006', ctx: 'mode=agario,state=menu,vis=visible,try=5,next=agile-failover', n: 1 }]) }).status;
        const badCtx = ['nick=SyntheticNick42', 'mode=agario,by=has space', 'mode=https://x.invalid', 'mode=' + 'a'.repeat(60)].map((c) =>
            ps.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'p2', body: batchOf([{ kind: 'code', cls: 'code', src: 'render.fallback', ctx: c, n: 1 }]) }).status);
        const elevenFrames = ps.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'p3', body: batchOf([{ kind: 'error', cls: 'first', src: 'LMexpress/a.js', text: 'Cannot read properties of null', at: frames.concat(['LMexpress/a.js:4:4 e', 'LMexpress/a.js:5:5 f', 'LMexpress/a.js:6:6 g', 'LMexpress/a.js:7:7 h', 'LMexpress/a.js:8:8 i', 'LMexpress/a.js:9:9 j']), n: 1 }]) }).status;
        const firstId = mod.incidentId({ kind: 'error', cls: 'first', src: 'LMexpress/engine/core/render/render-frame.js', fn: 'drawCells', text: 'Cannot read properties of undefined (reading `boom`)' });
        const fv = ps.view(firstId) as (DiagView & { sampleContext?: string; contexts?: Record<string, number> }) | null;
        const gh = Object.assign(fakeGithub(), { findVersionCommit: async (b: string): Promise<string | null> => b === '3.7093' ? 'a'.repeat(40) : null });
        const make = async (id: string): Promise<string> => {
            await ps.handleAsync({ method: 'POST', path: '/diag/v1/admin/incidents/' + id + '/issue', query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, gh);
            return (gh.issues[gh.issues.length - 1] || { body: '' }).body;
        };
        const fb = await make(firstId);
        const rb = await make(mod.incidentId({ kind: 'resource', cls: 'resource', src: 'img', fn: 'skin', text: '' }));
        const cb = await make(mod.incidentId({ kind: 'code', cls: 'code', src: 'relay.primary-refused', fn: 'code-1006', text: '' }));
        const pinned = 'https://github.com/jimboy3100/jimboy3100.github.io/blob/' + 'a'.repeat(40) + '/LMexpress/engine/core/render/render-frame.js#L120';
        check('#264 DCE-02/04 evidence: the context of the first occurrence (a bad value left out), a failed file\'s producer, the column and 5 frames are kept; the server refuses an unknown context key, free text, an address, a long value and a sixth frame; the GitHub body pins the file and frames to the release commit, gives line and column, the context, the producer, the relay attempt and next step and the expectation of each code, and says not available for what is missing',
            ctxOk === 'mode=none,state=offline,vis=visible,role=main,by=skin-preview,try=5,next=agile-failover' && prod === 'asset-menu' && okBatch === 202 &&
            J(badCtx) === J([400, 400, 400, 400]) && elevenFrames === 400 && !!fv && fv.at.length === 5 && fv.sampleContext === 'mode=agario,state=playing,vis=visible' &&
            !!fv.contexts && fv.contexts['mode=agario,state=playing,vis=visible'] === 1 &&
            fb.indexOf('| Source link pinned to the release | ' + pinned + ' |') >= 0 && /\| Line \| 120 \|/.test(fb) && /\| Column \| 17 \|/.test(fb) &&
            /\| Game mode \/ state \/ tab visibility \(first sample\) \| agario \/ playing \/ visible \|/.test(fb) && fb.indexOf('- ' + pinned) >= 0 &&
            /\| Role in control \(first sample[^|]*\| not available \|/.test(fb) &&/\| Expected vs observed \| not available \(an uncaught error/.test(fb) &&
            /\| File kind \/ element \/ requested by \(nearest element id\) \| skin \/ img \/ not available \|/.test(rb) &&
            /\| Close code or category \/ attempt \/ next step \| code-1006 \/ 5 \/ agile-failover \|/.test(cb) && /\| Expected vs observed \| expected: the primary team relay becomes ready; observed:.*close 1006 is an abnormal closure/.test(cb) &&
            [fb, rb, cb].every((b) => b.indexOf('SyntheticNick42') < 0 && !/https?:\/\/(?!github\.com\/jimboy3100)/.test(b)),
            JSON.stringify({ ctxOk, prod, okBatch, badCtx, elevenFrames, fv: fv && [fv.at.length, fv.sampleContext, fv.contexts], fb: fb.slice(0, 2500) }));
    } catch (err) {
        check('#264 DCE-02/04 evidence', false, String(err));
    }

    /* #264 DCE-02 (follow-up): the role in control from its owners (window.multiboxPlayerEnabled, the main connection's
     * isSpectateEnabled, window.lmSpecMode), six words only on the server, shown in the issue and the Monitor */
    try {
        const r = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => s.clock });
        const roleOf = (setup: string): string => String(s.run('(function(){' + setup + '; var c = lmDiagCtx(); window.multiboxPlayerEnabled = null; window.lmSpecMode = "off"; window.legendmod = undefined; return c; })()'));
        const roles = [roleOf(''), roleOf('window.multiboxPlayerEnabled = 3'), roleOf('window.legendmod = { serverType: "agario", play: false, isSpectateEnabled: true }'),
            roleOf('window.legendmod = { serverType: "agario", play: true, isSpectateEnabled: true }; window.lmSpecMode = "full"'), roleOf('window.multiboxPlayerEnabled = 2; window.lmSpecMode = "full"')]
            .map((c) => (/(?:^|,)role=([^,]*)/.exec(c) || ['', ''])[1]);
        const post = (ctx: string): number => r.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'role', body: JSON.stringify({ v: 1, batchId: 'r' + String(Math.random()).slice(2, 20).padEnd(18, '0'), session: 'sessionrole001', build: '3.7093', env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, incidents: [{ kind: 'code', cls: 'code', src: 'render.fallback', why: 'webgl-init', ctx, n: 1 }] }) }).status;
        const st = [post('mode=agario,state=playing,vis=visible,role=unit-fullmap'), post('mode=agario,role=SyntheticNick42'), post('mode=agario,role=main,role=unit')];
        const gh = fakeGithub();
        await r.handleAsync({ method: 'POST', path: '/diag/v1/admin/incidents/' + mod.incidentId({ kind: 'code', cls: 'code', src: 'render.fallback', fn: 'webgl-init', text: '' }) + '/issue', query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, gh);
        const body = (gh.issues[0] || { body: '' }).body;
        const monitor = fs.readFileSync(path.join(root, 'lib/lm-monitor-bugs.ts'), 'utf8');
        check('#264 DCE-02 role: the role in control at the first occurrence comes from its owners (main, a multibox unit, the main connection spectating, -fullmap while Full Map is on); the server accepts the six words only; the issue body and the Monitor show it',
            J(roles) === J(['main', 'unit', 'spectator', 'main-fullmap', 'unit-fullmap']) && J(st) === J([202, 400, 202]) &&
            /\| Role in control \(first sample[^|]*\| unit-fullmap \|/.test(body) && body.indexOf('Close code or category') < 0 && /if \(ctx\['role'\]\) line\(dl, t\('d\.role'/.test(monitor),
            JSON.stringify({ roles, st, body: body.slice(0, 1500) }));
    } catch (err) {
        check('#264 DCE-02 role', false, String(err));
    }

    /* #264 DCE-02 (follow-up): source mapping against the release's own artifacts only. A frame of a core bundle file
     * (LMexpress/engine/bundle/core-NN.js) is mapped with that bundle's committed source map at the release commit to
     * its module, line and column; the module's .ts file comes from developers/typescript.sources.json of that commit;
     * a TypeScript line is never invented (the classic build emits no TypeScript map). The fake GitHub serves this
     * checkout's files for the "release" commit only. */
    try {
        const bdir = path.join(root, 'LMexpress/engine/bundle');
        const bundles = fs.readdirSync(bdir).filter((f) => /^core-\d{2}\.js$/.test(f));
        /* the real maps: every sampled function declaration of every bundle file maps to the same text in its module */
        let okMaps = 0, badMaps = 0;
        const mapF = (mod as unknown as { mapBundleFrame?: (t: string, f: string, l: number, c: number) => { path: string; line: number; column: number } | null }).mapBundleFrame;
        let probe: { file: string; line: number; column: number; module: string; mline: number } | null = null;
        for (const f of bundles) {
            const lines = fs.readFileSync(path.join(bdir, f), 'utf8').split('\n'), mapText = fs.readFileSync(path.join(bdir, f + '.map'), 'utf8');
            for (let l = 2; l < lines.length; l += 53) {
                const re = /function ([A-Za-z_$][\w$]*)\(/g;
                let m: RegExpExecArray | null;
                while ((m = re.exec(lines[l] || ''))) {
                    const hit = typeof mapF === 'function' ? mapF(mapText, 'LMexpress/engine/bundle/' + f, l + 1, m.index + 1) : null;
                    const text = hit ? (fs.readFileSync(path.join(root, hit.path), 'utf8').split('\n')[hit.line - 1] || '') : '';
                    if (hit && text.substr(hit.column - 1).replace(/^\(?\s*(\/\*.*?\*\/)?\s*/, '').startsWith(m[0])) okMaps++; else badMaps++;
                }
            }
            const at = lines.findIndex((x) => x.indexOf('function lmDiagCode(') >= 0);
            if (at >= 0) {
                const mline = fs.readFileSync(path.join(root, 'LMexpress/engine/core/rooms/private-rooms.js'), 'utf8').split('\n').findIndex((x) => x.indexOf('function lmDiagCode(') === 0) + 1;
                probe = { file: 'LMexpress/engine/bundle/' + f, line: at + 1, column: (lines[at] || '').indexOf('function lmDiagCode(') + 1, module: 'LMexpress/engine/core/rooms/private-rooms.js', mline };
            }
        }
        const wrongFile = typeof mapF === 'function' && bundles.length > 1 ? mapF(fs.readFileSync(path.join(bdir, bundles[0] + '.map'), 'utf8'), 'LMexpress/engine/bundle/' + bundles[1], 3, 1) : 'none';
        const pin = 'b'.repeat(40);
        const mk = (findSha: string | null, withRead: boolean): FakeGithub => Object.assign(fakeGithub(), {
            findVersionCommit: async (): Promise<string | null> => findSha,
            ...(withRead ? { readFileAt: async (sha: string, p: string): Promise<string | null> => sha === pin && /^[A-Za-z0-9._/-]+$/.test(p) && fs.existsSync(path.join(root, p)) ? fs.readFileSync(path.join(root, p), 'utf8') : null } : {})
        });
        const bodyFor = async (frames: string[], gh: FakeGithub): Promise<string> => {
            const ms = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => s.clock });
            ms.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'map', body: JSON.stringify({ v: 1, batchId: 'm' + String(Math.random()).slice(2, 20).padEnd(18, '0'), session: 'sessionmap0001', build: '3.7093', env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, incidents: [{ kind: 'error', cls: 'first', src: (frames[0] || '').split(':')[0], text: 'Cannot read properties of undefined (reading `map`)', at: frames, n: 1 }] }) });
            await ms.handleAsync({ method: 'POST', path: '/diag/v1/admin/incidents/' + mod.incidentId({ kind: 'error', cls: 'first', src: (frames[0] || '').split(':')[0] || '', fn: 'lmDiagCode', text: 'Cannot read properties of undefined (reading `map`)' }) + '/issue', query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, gh);
            return (gh.issues[0] || { body: '' }).body;
        };
        const p = probe || { file: '', line: 0, column: 0, module: '', mline: 0 };
        const mapped = await bodyFor([p.file + ':' + p.line + ':' + p.column + ' lmDiagCode'], mk(pin, true));
        const noColumn = await bodyFor([p.file + ':' + p.line + ' lmDiagCode'], mk(pin, true));
        const noRelease = await bodyFor([p.file + ':' + p.line + ':' + p.column + ' lmDiagCode'], mk(null, true));
        const moduleLink = 'https://github.com/jimboy3100/jimboy3100.github.io/blob/' + pin + '/' + p.module + '#L' + p.mline;
        const tsLink = 'https://github.com/jimboy3100/jimboy3100.github.io/blob/' + pin + '/LMexpress/engine/core/rooms/private-rooms.ts';
        check('#264 DCE-02 source mapping: a core bundle frame maps with that bundle\'s own map of the release commit to its module file, line and column (every sampled function of every bundle maps to its own text), the module\'s .ts file and exact line:column from TS source maps of that commit; a map of another file, a frame without column or an unresolved release maps nothing',
            !!probe && p.mline > 0 && okMaps >= 20 && badMaps === 0 && wrongFile === null &&
            mapped.indexOf('-> module ' + moduleLink) >= 0 && mapped.indexOf('-> TypeScript ' + tsLink + '#L') >= 0 &&
            /\| Source mapping \| verified: the frames of core bundle files are mapped/.test(mapped) && mapped.indexOf('| Module file:line:column (built .js) | ' + p.module + ':' + p.mline + ':') >= 0 &&
            /\| TypeScript source \| LMexpress\/engine\/core\/rooms\/private-rooms\.ts:\d+:\d+ \(https:\/\/github\.com\/jimboy3100\/jimboy3100\.github\.io\/blob\/b{40}\/LMexpress\/engine\/core\/rooms\/private-rooms\.ts#L\d+\) \|/.test(mapped) &&
            /\| Source mapping \| not available \(the bundle's source map/.test(noColumn) && noColumn.indexOf('-> module not available') >= 0 &&
            /\| Source mapping \| not available \(the release commit was not resolved/.test(noRelease) && noRelease.indexOf('-> module') < 0,
            JSON.stringify({ probe, okMaps, badMaps, wrongFile, mapped: mapped.slice(0, 3000), noColumn: noColumn.slice(0, 600), noRelease: noRelease.slice(0, 600) }));
    } catch (err) {
        check('#264 DCE-02 source mapping', false, String(err));
    }

    /* #264 DCE-03 (follow-up): the start of the page from the boot screen's record (window._lmBootStatus), read by the
     * sender once a page and only while the reports are on; a feature download that failed or timed out (L.load); a
     * state step a table forbids (lmStateTable, the one transition writer of the connection, units and tiles) */
    try {
        const bootRun = async (status: Record<string, unknown> | null, post = false): Promise<{ incs: Array<WireIncident & { why?: string; ctx?: string }>; before: number; second: number; code: number }> => {
            const b = senderContext();
            const base = { parsed: true, required: 10, loaded: 10, failed: 0, executionFailed: 0, pending: 0, queued: 0, optionalFailed: 0, failures: [], executionFailures: [], waiting: [], optionalFailures: [], recovered: 0, recoveries: [], elapsedMs: 2000, initState: 'ready', menuPresent: true, reason: '' };
            if (status) b.run('window._lmBootStatus = ' + JSON.stringify(Object.assign(base, status)));
            b.advance(120000);
            const before = b.fetches.length;
            b.run('lmDiagSetEnabled(true); lmDiagCode("render.fallback", "webgl-init")');
            b.advance(60000);
            const f = b.fetches[b.fetches.length - 1];
            if (f) f.resolve(202);
            await tick();
            const incs = f ? (JSON.parse(f.body) as { incidents: Array<WireIncident & { why?: string; ctx?: string }> }).incidents : [];
            b.run('lmDiagCode("render.fallback", "webgl-init")');
            b.advance(61000);
            const g = b.fetches[b.fetches.length - 1];
            const second = g && g !== f ? (JSON.parse(g.body) as { incidents: WireIncident[] }).incidents.filter((x) => /^loader\.boot/.test(x.src)).length : -1;
            return { incs, before, second, code: f && post ? intake(f.body) : 0 };
        };
        const boot = (x: { incs: Array<WireIncident & { why?: string; ctx?: string }> }): string => x.incs.filter((i) => /^loader\.boot/.test(i.src)).map((i) => i.src + ':' + (i.why || '') + ':' + (i.ctx || '').replace(/^mode=[^,]*,state=[^,]*,vis=[^,]*,role=[^,]*,?/, '')).join(' ');
        const stalled = await bootRun({ stage: 'stalled', reason: 'required-resources-pending', pending: 1, waiting: ['www.legendmod.ml/LMexpress/engine/bundle/core-03.js'], elapsedMs: 31000, initState: 'idle' }, true);
        const failedExt = await bootRun({ stage: 'failed', reason: 'required-resource-failed', failed: 1, failures: ['cdn.example.invalid'], elapsedMs: 4000 });
        const optional = await bootRun({ stage: 'ready', optionalFailed: 1, optionalFailures: ['www.legendmod.ml/LMexpress/engine/bundle/core-02.js'], elapsedMs: 3000 }, true);
        const fallback = await bootRun({ stage: 'ready', recovered: 1, recoveries: [{ path: 'www.legendmod.ml/LMexpress/vendor/toastr.min.js', originalFailure: 'error' }], elapsedMs: 12000 });
        const slow = await bootRun({ stage: 'ready', elapsedMs: 65000 });
        const fine = await bootRun({ stage: 'ready', elapsedMs: 2500 });
        const loading = await bootRun({ stage: 'loading' });
        /* the feature loader's own API (as loader-contract.js runs it), with a spy for the codes */
        const codes: string[] = [];
        const timers: Array<() => void> = [];
        const scripts: Array<{ onload: (() => void) | null; onerror: (() => void) | null }> = [];
        const win: Record<string, unknown> = { Promise, Error, Object,
            setTimeout: (fn: () => void) => { timers.push(fn); return timers.length; }, clearTimeout: () => undefined,
            lmDiagCode: (c: string, w?: string, e?: Record<string, string>) => { codes.push(c + ':' + (w || '') + ':' + J(e || {})); },
            _lmLoader: { script: (_src: string, _o: boolean, onload: () => void, onerror: () => void) => { const sEl = { onload, onerror }; scripts.push(sEl); return sEl; } } };
        win['window'] = win;
        const api = /\n {4}if \(!L\.load\)[\s\S]*?\n {4,8}\}\)\(\);\n/.exec(fs.readFileSync(path.join(root, 'LMexpress/engine/core/loader/feature-loaders.js'), 'utf8'));
        vm.runInNewContext('var L = window._lmLoader;' + (api ? api[0] : ''), win);
        const L = win['_lmLoader'] as { load(id: string, url?: string): Promise<void> };
        L.load('extendedUi', 'a.js').catch(() => undefined); (scripts[0] && scripts[0].onerror || (() => undefined))();
        L.load('hudHelpers', 'b.js').catch(() => undefined); (timers[timers.length - 1] || (() => undefined))();
        L.load('gamepad', 'c.js').catch(() => undefined); (scripts[2] && scripts[2].onload || (() => undefined))();
        /* the one transition writer: an illegal step of each domain, a legal step */
        const lg = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/boot/lib-guard.js'), 'utf8'), 'lib-guard.js');
        const steps: string[] = [];
        const gw: Record<string, unknown> = { Object, String, console: { warn: () => undefined }, lmCounters: { inc: () => undefined },
            lmDiagCode: (c: string, w?: string, e?: Record<string, string>) => { steps.push(c + ':' + (w || '') + ':' + J(e || {})); } };
        gw['window'] = gw;
        vm.runInNewContext(lg.symbol('lmStateTable'), gw);
        const names = ['NONE', 'CONNECTING', 'HANDSHAKE', 'LOGIN_WAIT', 'LOBBY', 'SPAWN_REQUESTED', 'ALIVE'];
        const mkTable = (counter: string, pair: (o: unknown, f: unknown, n: unknown, w: string) => string): { to(o: { s: unknown }, n: unknown, w: string): boolean } =>
            (gw['lmStateTable'] as (n: string, t: unknown[], o: unknown) => { to(o: { s: unknown }, n: unknown, w: string): boolean })('t', [[4, 'own cell', 5]], {
                counter, get: (o: { s: unknown }) => o.s, set: (o: { s: unknown }, v: unknown) => { o.s = v; }, pair, warn: () => '' });
        const unitT = mkTable('mbIllegalUnitStep', (_o, f, n, w) => names[f as number] + ' > ' + names[n as number] + ' (' + w + ')');
        const connT = mkTable('illegalConnTransitions', (_o, f, n) => String(f) + ' > ' + String(n));
        const tileT = mkTable('illegalTileSteps', (_o, f, n, w) => String(f) + ' > ' + String(n) + ' (' + w + ')');
        const legal = unitT.to({ s: 4 }, 5, 'own cell');
        const refused = unitT.to({ s: 4 }, 6, 'own cell');
        connT.to({ s: 'connecting' }, 'live', 'Socket Open');
        tileT.to({ s: 'live' }, 'connecting', 'view');
        const bootOptEv = optional.incs.find((x) => x.src === 'loader.boot-degraded' && x.why === 'optional-failed') as { ev?: { req?: string; fail?: number } } | undefined;
        check('#264 DCE-03 startup and invariants: the boot screen\'s record gives loader.boot-failed (stalled, failed; its reason, the first first-party file or "external", a time bucket) or loader.boot-degraded (an optional file, a fallback, a slow start), once a page and only while the reports are on (a boot still loading, or a normal one, adds nothing); the server accepts it; L.load counts a failed and a timed-out feature download by its id (a loaded one nothing); lmStateTable counts an illegal step of the connection, a unit and a tile with its word and from-to-next (a legal step nothing)',
            boot(stalled) === 'loader.boot-failed:stalled:stage=required-resources-pending,by=asset-core-03,took=over-30s' && stalled.before === 0 && stalled.second === 0 && stalled.code === 202 &&
            boot(failedExt) === 'loader.boot-failed:failed:stage=required-resource-failed,by=external,took=under-10s' &&
            boot(optional) === 'loader.boot-degraded:optional-failed:by=asset-core-02,took=under-10s' && !!bootOptEv && !!bootOptEv.ev && bootOptEv.ev.req === 'optional' && bootOptEv.ev.fail === 1 &&
            boot(fallback) === 'loader.boot-degraded:fallback:by=asset-toastr-min,took=over-10s' &&
            boot(slow) === 'loader.boot-degraded:slow:took=over-60s' && boot(fine) === '' && boot(loading) === '' && optional.code === 202 &&
            J(codes) === J(['loader.feature-failed:download:{"by":"extendedUi"}', 'loader.feature-failed:timeout:{"by":"hudHelpers"}']) &&
            legal === true && refused === false && J(steps) === J(['multibox.illegal-step:own-cell:{"stage":"LOBBY-to-ALIVE"}', 'world.illegal-step:socket-open:{"stage":"connecting-to-live"}', 'fullmap.illegal-step:view:{"stage":"live-to-connecting"}']),
            JSON.stringify({ stalled: [boot(stalled), stalled.before, stalled.second, stalled.code], failedExt: boot(failedExt), optional: boot(optional), fallback: boot(fallback), slow: boot(slow), fine: boot(fine), loading: boot(loading), codes, legal, refused, steps }));
    } catch (err) {
        check('#264 DCE-03 startup and invariants', false, String(err));
    }

    /* #264 DCE-02: representative variants: other caller chains of the same fault, at most 3; the same chain at other
     * lines (another build) is not one; shown in the issue body and the Monitor */
    try {
        const vs = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => s.clock });
        const send = (at: string[], build: string): number => vs.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'var', body: JSON.stringify({ v: 1, batchId: 'v' + String(Math.random()).slice(2, 20).padEnd(18, '0'), session: 'sessionvar0001', build, env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, incidents: [{ kind: 'error', cls: 'first', src: 'LMexpress/a.js', text: 'Cannot read properties of undefined (reading `boom`)', at, ctx: 'mode=agario,state=playing,vis=visible,role=main', n: 1 }] }) }).status;
        const top = 'LMexpress/a.js:10:5 drawCells';
        const st = [send([top, 'LMexpress/b.js:20:1 frame'], '3.7093'), send([top, 'LMexpress/b.js:21:9 frame'], '3.7094'), send([top, 'LMexpress/c.js:5:1 tick'], '3.7094'),
            send([top, 'LMexpress/d.js:1:1 boot'], '3.7094'), send([top], '3.7094'), send([top, 'LMexpress/e.js:1:1 late'], '3.7095'), send([top, 'LMexpress/c.js:6:2 tick'], '3.7095')];
        const id = mod.incidentId({ kind: 'error', cls: 'first', src: 'LMexpress/a.js', fn: 'drawCells', text: 'Cannot read properties of undefined (reading `boom`)' });
        const vv = vs.view(id) as (DiagView & { variants?: Array<{ at: string[]; build: string; ctx: string }> }) | null;
        const gh = fakeGithub();
        await vs.handleAsync({ method: 'POST', path: '/diag/v1/admin/incidents/' + id + '/issue', query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, gh);
        const body = (gh.issues[0] || { body: '' }).body;
        const monitor = fs.readFileSync(path.join(root, 'lib/lm-monitor-bugs.ts'), 'utf8');
        check('#264 DCE-02 variants: other caller chains of a first-party fault are kept (at most 3, with the build and context that brought each); the same chain at other lines is not a new one; one incident; the issue body and the Monitor list them',
            st.every((x) => x === 202) && !!vv && vv.occurrences === 7 && J((vv.variants || []).map((x) => x.at.join(' > ') + ' @' + x.build)) ===
            J(['LMexpress/a.js:10:5 drawCells > LMexpress/c.js:5:1 tick @3.7094', 'LMexpress/a.js:10:5 drawCells > LMexpress/d.js:1:1 boot @3.7094', 'LMexpress/a.js:10:5 drawCells @3.7094']) &&
            body.indexOf('Other caller chains seen (3 of at most 3;') >= 0 && body.indexOf('# build 3.7094, mode=agario,state=playing,vis=visible,role=main') >= 0 &&
            /t\('d\.variants'/.test(monitor),
            JSON.stringify({ st, variants: vv && vv.variants, body: body.slice(-900) }));
    } catch (err) {
        check('#264 DCE-02 variants', false, String(err));
    }

    /* #264 DCE-05/06: no recursive diagnostics: a failed, refused or throwing send adds no error group and no code */
    try {
        const nr = senderContext();
        nr.run('lmDiagSetEnabled(true); lmDiagCode("render.fallback", "webgl-init")');
        nr.advance(60000);
        const before = Number(nr.run('_lmErrorGroups.list.length'));
        const f1 = nr.fetches[nr.fetches.length - 1];
        if (f1) f1.resolve(500);
        await tick();
        nr.advance(30000);
        const f2 = nr.fetches[nr.fetches.length - 1];
        if (f2) f2.resolve(400);
        await tick();
        nr.run('fetch = function () { throw new Error("blocked by the browser"); }; lmDiagCode("render.fallback", "webgl-init")');
        nr.advance(61000);
        const after = Number(nr.run('_lmErrorGroups.list.length')), dropped = Number(nr.run('_lmErrorGroups.dropped'));
        check('#264 DCE-05/06 no recursive diagnostics: a send answered 500 (retried), refused 400 or throwing adds no error group, code or dropped count of its own',
            before === 1 && after === 1 && dropped === 0 && !!f1 && !!f2 && f1 !== f2, JSON.stringify({ before, after, dropped, fetches: nr.fetches.length }));
    } catch (err) {
        check('#264 DCE-05/06 no recursive diagnostics', false, String(err));
    }

    /* the Monitor's Bugs view signs in with the monitor key (its hash only); a wrong key never signs the Monitor out */
    const crypto = require('crypto') as typeof import('crypto');
    const mon = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: '', monitorKeySha256: crypto.createHash('sha256').update('monitor-key-x').digest('hex'), now: () => s.clock });
    const get = (h: Record<string, string>): number => mon.handle({ method: 'GET', path: '/diag/v1/admin/incidents', query: new URLSearchParams('days=7&severity=normal&kind=code'), headers: h, body: '', ip: '198.51.100.20' }).status;
    const monAuth = [get({}), get({ 'x-monitor-key': 'wrong' }), get({ 'x-monitor-key': 'monitor-key-x' }), get({ 'x-lm-diag-admin': 'monitor-key-x' })];
    const none = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: '' }).handle({ method: 'GET', path: '/diag/v1/admin/incidents', query: new URLSearchParams(), headers: { 'x-monitor-key': 'monitor-key-x' }, body: '', ip: 'x' }).status;
    intake(JSON.stringify({ v: 1, batchId: 'forgetbatch0000001', session: 'sessionforget1', build: '3.999', env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, incidents: [{ kind: 'code', cls: 'code', src: 'render.fallback', n: 1 }] }));
    const forget = store.handle({ method: 'POST', path: '/diag/v1/admin/forget', query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: JSON.stringify({ session: 'sessionforget1' }), ip: 'a' });
    const left = Number((db.prepare("SELECT COUNT(*) AS n FROM diag_sessions WHERE session = 'sessionforget1'").get() as { n: number }).n);
    check('BGI-07 the Monitor key (x-monitor-key, checked against its SHA-256 only) opens the admin API: none 401, a wrong one 403 (the Monitor is not signed out), the right one 200, not as the service key; unconfigured 503; a deletion request removes a reporting session',
        J(monAuth) === J([401, 403, 200, 403]) && none === 503 && forget.status === 200 && left === 0 && (forget.body['removed'] as number) >= 1, [monAuth, none, forget, left]);

    /* the Monitor's Bugs page: its own page and controller, reached from every Monitor page, text only, one fixed API */
    const read = (p: string): string => { try { return fs.readFileSync(path.join(root, p), 'utf8'); } catch (e) { return ''; } };
    const ctl = read('lib/lm-monitor-bugs.ts'), page = read('monitor/bugs.html'), common = read('lib/lm-monitor-common.ts');
    /* the string literals that hold an address (the comments may name the API too) */
    const urls = (ctl.match(/['"`]https?:\/\/[^'"`\s]*['"`]/g) || []).map((u) => u.slice(1, -1));
    const linked = ['monitor/index.html', 'monitor/history.html', 'monitor/website.html'].filter((p) => read(p).indexOf('href="bugs.html"') >= 0);
    check('BGI-07 the Bugs view: monitor/bugs.html carries the shared gate and its own controller, every Monitor page links it, report values are set as text (no innerHTML), the only service address is api.legendmod.ml (and a linked issue is a plain link to the one fixed repository), admin actions POST through the shared gate (x-monitor-key)',
        page.indexOf('<!-- lm-monitor-common:start -->') >= 0 && page.indexOf('GENERATED by developers/tools/build-typescript.js from lib/lm-monitor-bugs.ts') >= 0 &&
        linked.length === 3 && !!ctl && !/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(ctl) &&
        J(urls.slice().sort()) === J(['https://api.legendmod.ml', 'https://github.com/jimboy3100/jimboy3100.github.io/']) &&
        /post: JSON\.stringify/.test(ctl) && /init\.method='POST'/.test(common), [linked, urls, page.length]);
    /* owner orders 2026-12-15 (#254 comment 7720896022 and the lone "1" button): a simple page. Three cards, one list
     * and the details with only two actions, Create GitHub issue (the service's publisher) and Delete; no Refresh box,
     * no Fixed / Ignore / Reopen, no form field, filter, merge or publishing switch; no control shows a bare number */
    /* the distinct actions (Delete and Delete selected both send delete) */
    const actions = Array.from(new Set((ctl.match(/action: '([a-z-]+)'/g) || []).map((a) => a.slice(9, -1)))).sort();
    const body = page.split('<!-- lm-monitor-common:start -->')[0] || '';
    const buttonIds = (body.split('id="login-overlay"')[0] || '').match(/<button type="button" class="btn[^"]*" id="lm-bugs-[a-z-]+"/g) || [];
    const en = ((): Record<string, { en: string }> => { try { return JSON.parse(read('developers/i18n/src/site-monitor-history.json')) as Record<string, { en: string }>; } catch (e) { return {}; } })();
    const bareNumbers = Object.keys(en).filter((k) => /^\s*\d+\s*$/.test(String((en[k] || { en: '' }).en)));
    const labels = (body.match(/<button[^>]*>([^<]*)</g) || []).map((b) => b.replace(/^.*>/, '').replace(/<$/, '').trim());
    check('Bugs page is simple: three cards, the list and the details with only Create GitHub issue and Delete (the controller sends only delete and the issue route); no Refresh box, no Fixed / Ignore / Reopen; no button or English text is a bare number',
        J(actions) === J(['delete']) && /'\/issue'/.test(ctl) && (body.match(/class="stat-card"/g) || []).length === 3 &&
        J(buttonIds.map((b) => (/id="([a-z-]+)"/.exec(b) || ['', ''])[1])) === J(['lm-bugs-create', 'lm-bugs-delete']) &&
        !/lm-bugs-(refresh|fixed|ignore|reopen)/.test(body + ctl) && !/action: '(resolve|ignore|reopen)'/.test(ctl) &&
        /* BGI-07 (#254 comment 7746152846): the one form field is the header's select-all checkbox */
        J((body.split('id="login-overlay"')[0] || '').match(/<(input|select|textarea)\b[^>]*>/g) || []) === J(['<input type="checkbox" id="lm-bugs-all" aria-label="Select all loaded incidents" data-i18n-aria-label="site.monitor.history.bugs.checkAll">']) &&!/approve|unlink|reclassify|unmerge|\/forget|\/publisher/.test(ctl) &&
        !/lm-bugs-(forget|approve|merge|pause|audit)/.test(body) && bareNumbers.length === 0 && labels.every((l) => !/^\d+$/.test(l)),
        [actions, buttonIds, bareNumbers, labels]);

    /* BGI-R09 (review 7715949903) and the two actions (#254 comment 7720896022), on the simple Bugs page: an action goes
     * only to the incident whose details are shown while it is in the list as last loaded, one at a time (a double click
     * sends one request); Delete asks first (cancel sends nothing); a refusal is shown in plain words and nothing is
     * reloaded; the list and the counts are loaded again only after a confirmed answer; an answer after a sign-out
     * changes nothing. The generated controller runs on an inert DOM and a fake gate: no network, no admin action */
    try {
        class FakeEl {
            id = ''; textContent = ''; hidden = false; disabled = false; value = ''; className = ''; tabIndex = 0; dataset: Record<string, string> = {};
            checked = false; indeterminate = false; type = ''; stopped = 0;
            children: FakeEl[] = []; listeners: Record<string, Array<(e: { key: string; stopPropagation(): void }) => void>> = {}; warn = false;
            classList = { add: (): void => undefined, toggle: (_c: string, on?: boolean): void => { this.warn = !!on; } };
            appendChild(c: FakeEl): FakeEl { this.children.push(c); return c; }
            replaceChildren(): void { this.children.length = 0; }
            setAttribute(): void { /* inert */ }
            addEventListener(n: string, f: (e: { key: string; stopPropagation(): void }) => void): void { (this.listeners[n] = this.listeners[n] || []).push(f); }
            fire(n: string, key: string): void { (this.listeners[n] || []).forEach((f) => f({ key, stopPropagation: (): void => { this.stopped++; } })); }
            click(): void { this.fire('click', ''); }
        }
        const els: Record<string, FakeEl> = {};
        const byId = (id: string): FakeEl => els[id] || (els[id] = Object.assign(new FakeEl(), { id }));
        byId('lm-bugs-detail').hidden = true;
        const pend: Array<{ url: string; res: (v: unknown) => void; rej: (e: unknown) => void }> = [];
        const posts: Array<{ url: string; body: string; res: (v: unknown) => void; rej: (e: unknown) => void }> = [];
        let gateCfg: { onAuthorized(): void; onUnauthorized(): void } | null = null;
        let confirmAnswer = true, confirms = 0, confirmText = '';
        const gateObj = {
            bind: (): void => undefined, isAuthorized: (): boolean => true, checkAuth: (): boolean => false,
            apiJson: (url: string): Promise<unknown> => new Promise((res, rej) => { pend.push({ url, res, rej }); }),
            apiFetch: (url: string, o: { post?: string }): Promise<unknown> => new Promise((res, rej) => { posts.push({ url, body: String(o.post), res, rej }); }),
            readJson: (r: { json: unknown }): Promise<unknown> => Promise.resolve(r.json)
        };
        const mctx: Record<string, unknown> = {
            document: { getElementById: byId, createElement: (): FakeEl => new FakeEl() }, URLSearchParams, Number, Math, Object, Date, String, JSON, Promise, Error, Array,
            LMMonitorCommon: { translate: (_k: string, en: string): string => en, createGate: (c: { onAuthorized(): void; onUnauthorized(): void }) => { gateCfg = c; return gateObj; } },
            HTMLInputElement: FakeEl, HTMLSelectElement: FakeEl, HTMLButtonElement: FakeEl,
            confirm: (m: string): boolean => { confirms++; confirmText = m; return confirmAnswer; }
        };
        mctx['window'] = mctx;
        vm.createContext(mctx);
        vm.runInContext(fs.readFileSync(path.join(root, 'lib/lm-monitor-bugs.js'), 'utf8'), mctx);
        const flush = async (): Promise<void> => { for (let i = 0; i < 5; i++) await tick(); };
        const inc = (id: string, lastSeen: number, issue: number | null = null): Record<string, unknown> => ({ id, kind: 'error', cls: 'first', src: 'LMexpress/x.js', fn: 'f', text: 'fault ' + id, at: [],
            firstSeen: 1, lastSeen, occurrences: 1, reportingSessions24h: 1, builds: { '3.999': 1 }, status: 'new', component: 'render', issue, publish: issue ? 'done' : '' });
        const g = gateCfg as { onAuthorized(): void; onUnauthorized(): void } | null;
        if (!g) throw new Error('no gate');
        const click = (id: string): number => { const n = posts.length; byId(id).click(); return posts.length - n; };
        const answer = async (ok: boolean, status: number, json: unknown): Promise<void> => { posts[posts.length - 1]!.res({ ok, status, json }); await flush(); };
        const rows = (): FakeEl[] => byId('lm-bugs-rows').children;
        const act = (): { text: string; warn: boolean } => ({ text: byId('lm-bugs-act-status').textContent, warn: byId('lm-bugs-act-status').warn });
        g.onAuthorized();
        pend[pend.length - 1]!.res({ incidents: [inc('bbbb', 9, 5), inc('aaaa', 3)] });
        await flush();
        const counts = ['lm-bugs-total', 'lm-bugs-noissue', 'lm-bugs-issue'].map((id) => byId(id).textContent);
        const before = { hidden: byId('lm-bugs-detail').hidden, posts: click('lm-bugs-create') + click('lm-bugs-delete') };
        rows()[0]!.click();                                     /* without an issue first: aaaa */
        const twice = click('lm-bugs-create') + click('lm-bugs-create');
        const firstPost = posts[posts.length - 1] || { url: '', body: '' };
        const busyDisabled = byId('lm-bugs-create').disabled && byId('lm-bugs-delete').disabled;
        const loadsBefore = pend.length;
        await answer(false, 503, { error: 'GitHub publishing is not configured on the server', code: 'no-github' });
        const refused = { ...act(), reloads: pend.length - loadsBefore, enabled: !byId('lm-bugs-create').disabled };
        click('lm-bugs-create');
        await answer(true, 200, { issue: 1234, created: true });
        const created = { ...act(), reloads: pend.length - loadsBefore };
        pend[pend.length - 1]!.res({ incidents: [inc('bbbb', 9, 5), inc('aaaa', 3, 1234)] });
        await flush();
        const linkedDisabled = byId('lm-bugs-create').disabled;
        confirmAnswer = false;
        const cancelled = click('lm-bugs-delete');
        confirmAnswer = true;
        const del = click('lm-bugs-delete');
        const delPost = posts[posts.length - 1] || { url: '', body: '' };
        const loadsDel = pend.length;
        await answer(true, 200, { deleted: 'aaaa' });
        const delReload = pend.length - loadsDel;
        pend[pend.length - 1]!.res({ incidents: [inc('bbbb', 9, 5)] });
        await flush();
        const afterDel = { hidden: byId('lm-bugs-detail').hidden, list: byId('lm-bugs-status').textContent, rows: rows().length };
        rows()[0]!.click();
        click('lm-bugs-delete');
        const loadsOut = pend.length;
        g.onUnauthorized();
        await answer(true, 200, { deleted: 'bbbb' });
        const signedOut = { hidden: byId('lm-bugs-detail').hidden, reloads: pend.length - loadsOut, posts: click('lm-bugs-delete'), text: act().text };
        /* owner 2026-12-15: every listed incident can be created except one that truly cannot (private, merged): its button is off */
        g.onAuthorized();
        pend[pend.length - 1]!.res({ incidents: [Object.assign(inc('pppp', 5), { privateReview: true }), Object.assign(inc('cccc', 4), { kind: 'code', cls: 'code', src: 'render.fallback', fn: 'webgl2-failed' })] });
        await flush();
        rows()[0]!.click();
        const privOff = byId('lm-bugs-create').disabled;
        rows()[1]!.click();
        const codeOn = !byId('lm-bugs-create').disabled;
        /* #264 DCE-04: the details carry the evidence and say not available for the rest */
        const dd = byId('lm-bugs-detail-fields').children.map((c) => c.textContent).join('|');
        const evid = /Reason or stage\|webgl2-failed/.test(dd) && !dd.includes('Role (main player, multibox unit, Full Map)') && /First-party stack\|not available/.test(dd);
        check('Bugs page actions: counts are incidents / without an issue / with an issue; nothing is sent before a row is chosen; a double click on Create GitHub issue sends one request to that incident\'s issue route (both buttons off meanwhile); a refusal shows in plain words with no reload; a created issue shows its number and reloads; a linked incident cannot be created again; Delete asks first (cancel sends nothing), sends delete, reloads and closes the details; an answer after a sign-out changes nothing',
            J(counts) === J(['2', '1', '1']) && before.hidden && before.posts === 0 && twice === 1 && /\/incidents\/aaaa\/issue$/.test(firstPost.url) && busyDisabled &&
            refused.reloads === 0 && refused.warn && /not set up on the server/.test(refused.text) && refused.enabled &&
            created.reloads === 1 && /#1234 created/.test(created.text) && !created.warn && linkedDisabled &&
            cancelled === 0 && confirms === 3 && del === 1 && /\/incidents\/aaaa$/.test(delPost.url) && J(JSON.parse(delPost.body)) === J({ action: 'delete' }) &&
            delReload === 1 && afterDel.hidden && afterDel.list === 'Deleted.' && afterDel.rows === 1 &&
            signedOut.hidden && signedOut.reloads === 0 && signedOut.posts === 0 && signedOut.text === '' && privOff && codeOn && evid,
            JSON.stringify({ counts, before, twice, firstPost: firstPost.url, busyDisabled, refused, created, linkedDisabled, cancelled, confirms, del, delPost: delPost.body, delReload, afterDel, signedOut, privOff, codeOn, evid }));

        /* BGI-07 checkboxes (#254 comment 7746152846): a checkbox per row and one for all loaded rows; checked ids are
         * apart from the open details; Delete becomes Delete selected (N) with one exact-count confirmation, one request
         * at a time through the per-incident delete, one final reload and truthful counts; failures stay checked; a
         * sign-out stops the rest and clears the checks; Create stays one incident; no other button */
        g.onUnauthorized();
        g.onAuthorized();
        /* a capped list: 4 of 10 loaded (select-all covers the loaded rows only); d3 has GitHub issue 77 */
        pend[pend.length - 1]!.res({ incidents: [inc('d1', 9), inc('d2', 8), inc('d3', 7, 77), inc('d4', 6)], summary: { incidents: 10, linked: 1 } });
        await flush();
        const rowOf = (id: string): FakeEl => rows().find((tr) => tr.children.some((c) => c.textContent === 'Error: fault ' + id))!;
        const boxOf = (id: string): FakeEl => rowOf(id).children[0]!.children[0]!;
        /* the browser flips a checkbox, then its click runs */
        const toggle = (b: FakeEl): void => { b.checked = !b.checked; b.click(); };
        const allBox = byId('lm-bugs-all'), countLine = (): string => byId('lm-bugs-checked').textContent, delLabel = (): string => byId('lm-bugs-delete').textContent;
        const fields = (): number => byId('lm-bugs-detail-fields').children.length;
        const order = rows().map((tr) => tr.children[3]!.textContent).join(',');
        toggle(boxOf('d1'));
        const one = { stopped: boxOf('d1').stopped, line: countLine(), mixed: allBox.indeterminate && !allBox.checked, label: delLabel(), panel: !byId('lm-bugs-detail').hidden,
            fields: fields(), createOff: byId('lm-bugs-create').disabled };
        boxOf('d2').fire('keydown', ' ');
        boxOf('d2').fire('keydown', 'Enter');
        const keys = { stopped: boxOf('d2').stopped, fields: fields() };
        rowOf('d2').fire('keydown', 'Enter');
        const rowKey = fields() > 0;
        rowOf('d2').click();                                    /* closes them again */
        toggle(allBox);
        const allOn = { line: countLine(), on: allBox.checked && !allBox.indeterminate, label: delLabel() };
        toggle(boxOf('d2'));
        const uncheckOne = { mixed: allBox.indeterminate, label: delLabel() };
        toggle(allBox);                                         /* some checked: all of them */
        toggle(allBox);                                         /* all checked: none */
        const none = { line: countLine(), off: !allBox.checked && !allBox.indeterminate, label: delLabel(), panel: byId('lm-bugs-detail').hidden };
        toggle(boxOf('d1')); toggle(boxOf('d3')); toggle(boxOf('d4'));
        const postsBefore = posts.length;
        confirmAnswer = false;
        const cancel = click('lm-bugs-delete');
        const cancelText = confirmText;
        confirmAnswer = true;
        /* the details of an unchecked row are open: Delete still takes the checked ones; Create takes the open one */
        rowOf('d2').click();
        const createUrl = click('lm-bugs-create') ? posts[posts.length - 1]!.url : '';
        await answer(false, 503, { error: 'GitHub publishing is not configured on the server', code: 'no-github' });
        const loads0 = pend.length, confirms0 = confirms;
        const bulk = click('lm-bugs-delete') + click('lm-bugs-delete'), asked = confirms - confirms0;
        const during = { boxOff: boxOf('d2').disabled && allBox.disabled, buttonsOff: byId('lm-bugs-delete').disabled && byId('lm-bugs-create').disabled, act: act().text };
        await answer(true, 200, { deleted: 'd1' });
        await answer(false, 404, { error: 'not found' });
        await answer(false, 409, { error: 'pending', code: 'pending' });
        const bulkPosts = posts.slice(postsBefore + 1).map((p) => p.url.replace(/^.*\/incidents\//, '') + ' ' + p.body);
        const reloads = pend.length - loads0;
        const duringReload = {
            gone: !rows().some((tr) => tr.children[3]!.textContent === 'Error: fault d1') && !rows().some((tr) => tr.children[3]!.textContent === 'Error: fault d4'),
            locked: boxOf('d2').disabled && boxOf('d3').disabled && allBox.disabled && byId('lm-bugs-delete').disabled && byId('lm-bugs-create').disabled,
            extraDeleteBlocked: click('lm-bugs-delete') === 0
        };
        /* the reload: d1 and d4 gone, d3 still there (its delete was refused), d5 new */
        pend[pend.length - 1]!.res({ incidents: [inc('d2', 8), inc('d3', 7, 77), inc('d5', 10)], summary: { incidents: 9, linked: 1 } });
        await flush();
        const after = { line: byId('lm-bugs-status').textContent, kept: boxOf('d3').checked, fresh: !boxOf('d5').checked && !boxOf('d2').checked, count: countLine(), label: delLabel(),
            linkedShown: rows().some((tr) => tr.children[1]!.textContent === '#77') };
        /* a sign-out in the middle stops the rest, sends nothing more, reloads nothing and clears the checks */
        toggle(boxOf('d2'));
        const p0 = posts.length, l0 = pend.length;
        click('lm-bugs-delete');
        g.onUnauthorized();
        posts[posts.length - 1]!.rej(new Error('unauthorized'));
        await flush();
        const authLoss = { posts: posts.length - p0, reloads: pend.length - l0, line: countLine(), all: allBox.checked || allBox.indeterminate };
        check('BGI-07 checkboxes: a row checkbox and Space never open the details, the header is checked / some / none over the loaded rows only (4 of 10), Delete selected (N) asks once with the exact count (cancel sends nothing), deletes exactly the checked ids one request at a time with the details of another row open, then reloads once and says deleted / already gone / not deleted; the refused one stays checked, new and unchecked rows stay unchecked, the linked issue is untouched; Create stays one incident; a sign-out stops the rest and clears the checks',
            order === 'Error: fault d1,Error: fault d2,Error: fault d4,Error: fault d3' &&
            one.stopped === 1 && one.line === '1 of 4 loaded incidents checked.' && one.mixed && one.label === 'Delete selected (1)' && one.panel && one.fields === 0 && one.createOff &&
            keys.stopped === 2 && keys.fields === 0 && rowKey &&
            allOn.line === '4 of 4 loaded incidents checked.' && allOn.on && allOn.label === 'Delete selected (4)' && uncheckOne.mixed && uncheckOne.label === 'Delete selected (3)' &&
            none.line === '' && none.off && none.label === 'Delete' && none.panel &&
            cancel === 0 && /^Delete 3 incidents from the Monitor\?/.test(cancelText) && /\/incidents\/d2\/issue$/.test(createUrl) &&
            bulk === 1 && asked === 1 && during.boxOff && during.buttonsOff && during.act === 'Deleting 1 of 3…' &&
            duringReload.gone && duringReload.locked && duringReload.extraDeleteBlocked &&
            J(bulkPosts) === J(['d1 {"action":"delete"}', 'd4 {"action":"delete"}', 'd3 {"action":"delete"}']) && reloads === 1 &&
            after.line === 'Deleted 1, already gone 1, not deleted 1.' && after.kept && after.fresh && after.count === '1 of 3 loaded incidents checked.' && after.label === 'Delete selected (1)' && after.linkedShown &&
            authLoss.posts === 1 && authLoss.reloads === 0 && authLoss.line === '' && !authLoss.all,
            JSON.stringify({ order, one, keys, rowKey, allOn, uncheckOne, none, cancel, cancelText, createUrl, bulk, asked, during, duringReload, bulkPosts, reloads, after, authLoss }));

        /* BGI-R33 / BGI-R34 / BGI-R35: immediate removal of confirmed deletes, controls stay locked until refresh completes,
         * timeout stops cleanly as unconfirmed (distinct from not deleted), and failed refresh leaves updated totals & error notice */
        g.onUnauthorized();
        g.onAuthorized();
        pend[pend.length - 1]!.res({ incidents: [inc('r1', 9), inc('r2', 8, 55), inc('r3', 7)], summary: { incidents: 5, linked: 1 } });
        await flush();
        toggle(allBox);
        const rPosts0 = posts.length, rLoads0 = pend.length;
        click('lm-bugs-delete');
        await answer(true, 200, { deleted: 'r1' });
        const afterR1 = {
            r1Gone: !rows().some((tr) => tr.children[3]!.textContent === 'Error: fault r1'),
            totalNow: byId('lm-bugs-total').textContent,
            boxesLocked: boxOf('r2').disabled && boxOf('r3').disabled && allBox.disabled && byId('lm-bugs-delete').disabled
        };
        const toErr = Object.assign(new Error('timeout'), { name: 'TimeoutError' });
        posts[posts.length - 1]!.rej(toErr);
        await flush();
        const rDuringLoad = {
            postsSent: posts.length - rPosts0,
            reloads: pend.length - rLoads0,
            r2StillLocked: boxOf('r2').disabled && boxOf('r3').disabled && allBox.disabled && byId('lm-bugs-delete').disabled,
            noToggleDuringReload: (() => { toggle(allBox); return byId('lm-bugs-delete').disabled && boxOf('r2').checked && boxOf('r3').checked; })()
        };
        pend[pend.length - 1]!.rej(new Error('HTTP 500'));
        await flush();
        const rFailedLoad = {
            rows: rows().length,
            r1StillGone: !rows().some((tr) => tr.children[3]!.textContent === 'Error: fault r1'),
            counts: ['lm-bugs-total', 'lm-bugs-noissue', 'lm-bugs-issue'].map((id) => byId(id).textContent),
            unlocked: !boxOf('r2').disabled && !boxOf('r3').disabled && !allBox.disabled && !byId('lm-bugs-delete').disabled,
            keptChecked: boxOf('r2').checked && boxOf('r3').checked,
            warn: byId('lm-bugs-status').warn,
            msg: byId('lm-bugs-status').textContent
        };
        check('#254 BGI-R33 / BGI-R34 / BGI-R35: confirmed delete leaves list immediately, controls remain disabled through reload, timeout reports unconfirmed distinctly from not deleted, and failed refresh keeps removed rows gone with updated counts and unlocked controls',
            afterR1.r1Gone && afterR1.totalNow === '4' && afterR1.boxesLocked &&
            rDuringLoad.postsSent === 2 && rDuringLoad.reloads === 1 && rDuringLoad.r2StillLocked && rDuringLoad.noToggleDuringReload &&
            rFailedLoad.rows === 2 && rFailedLoad.r1StillGone && J(rFailedLoad.counts) === J(['4', '3', '1']) &&
            rFailedLoad.unlocked && rFailedLoad.keptChecked && rFailedLoad.warn &&
            rFailedLoad.msg.indexOf('Deleted 1, already gone 0, unconfirmed (no response) 1, not deleted 1.') >= 0 &&
            rFailedLoad.msg.indexOf('List could not be refreshed') >= 0,
            JSON.stringify({ afterR1, rDuringLoad, rFailedLoad }));

        /* BGI-R36: delayed bulk and single deletion responses from a signed-out session cannot alter a newly signed-in session */
        g.onUnauthorized();
        g.onAuthorized();
        pend[pend.length - 1]!.res({ incidents: [inc('s1', 9), inc('s2', 8)], summary: { incidents: 2, linked: 0 } });
        await flush();
        toggle(boxOf('s1'));
        click('lm-bugs-delete');
        const oldBulkPost = posts[posts.length - 1]!;
        g.onUnauthorized();
        g.onAuthorized();
        pend[pend.length - 1]!.res({ incidents: [inc('s1', 9), inc('s2', 8)], summary: { incidents: 2, linked: 0 } });
        await flush();
        rowOf('s1').click();
        const loadsBeforeStaleBulk = pend.length;
        oldBulkPost.res({ ok: true, status: 200, json: { deleted: 's1' } });
        await flush();
        const afterStaleBulk = {
            rows: rows().length,
            s1Present: rows().some((tr) => tr.children[3]!.textContent === 'Error: fault s1'),
            total: byId('lm-bugs-total').textContent,
            detailOpen: !byId('lm-bugs-detail').hidden && byId('lm-bugs-detail-fields').children.some((c) => /fault s1/.test(c.textContent)),
            reloads: pend.length - loadsBeforeStaleBulk
        };
        /* Same race on single-incident Delete */
        rowOf('s2').click();
        click('lm-bugs-delete');
        const oldSinglePost = posts[posts.length - 1]!;
        g.onUnauthorized();
        g.onAuthorized();
        pend[pend.length - 1]!.res({ incidents: [inc('s1', 9), inc('s2', 8)], summary: { incidents: 2, linked: 0 } });
        await flush();
        rowOf('s2').click();
        const loadsBeforeStaleSingle = pend.length;
        oldSinglePost.res({ ok: true, status: 200, json: { deleted: 's2' } });
        await flush();
        const afterStaleSingle = {
            rows: rows().length,
            s2Present: rows().some((tr) => tr.children[3]!.textContent === 'Error: fault s2'),
            total: byId('lm-bugs-total').textContent,
            detailOpen: !byId('lm-bugs-detail').hidden && byId('lm-bugs-detail-fields').children.some((c) => /fault s2/.test(c.textContent)),
            reloads: pend.length - loadsBeforeStaleSingle
        };
        check('#254 BGI-R36: delayed bulk and single deletion responses from an earlier session never modify the new session list, totals, or selection',
            afterStaleBulk.rows === 2 && afterStaleBulk.s1Present && afterStaleBulk.total === '2' && afterStaleBulk.detailOpen && afterStaleBulk.reloads === 0 &&
            afterStaleSingle.rows === 2 && afterStaleSingle.s2Present && afterStaleSingle.total === '2' && afterStaleSingle.detailOpen && afterStaleSingle.reloads === 0,
            JSON.stringify({ afterStaleBulk, afterStaleSingle }));

        /* Monitor Bugs regressions: onUnauthorized clears summary cards & status; transient /incidents/:id fetch error is retryable;
         * recovery row renders only for gave-up/relay incidents and not legacy deltio.refused */
        g.onUnauthorized();
        const afterClear = {
            counts: ['lm-bugs-total', 'lm-bugs-noissue', 'lm-bugs-issue'].map((id) => byId(id).textContent),
            status: byId('lm-bugs-status').textContent
        };
        g.onAuthorized();
        pend[pend.length - 1]!.res({
            incidents: [
                { ...inc('mb1', 9), kind: 'code', cls: 'code', src: 'multibox.reconnect-gave-up', fn: 'reconnect', text: '', ctx: 'try=3,next=stop', sampleBuild: '3.7093' },
                { ...inc('dt1', 8), kind: 'code', cls: 'code', src: 'deltio.refused', fn: 'code-1006', text: '', ctx: 'try=2,next=stop', sampleBuild: '3.7093' }
            ],
            summary: { incidents: 2, linked: 0 }
        });
        await flush();
        const findMb = (): FakeEl => rows().find((tr) => /multibox/i.test(tr.children[3]?.textContent || '')) || rows()[0]!;
        const findDt = (): FakeEl => { const m = findMb(); return rows().find((tr) => tr !== m) || rows()[1]!; };
        const det0 = pend.length;
        findMb().click();
        pend[det0]!.rej(new Error('temporary detail failure'));
        await flush();
        const detAfterFail = pend.length;
        findMb().click(); // deselect
        findMb().click(); // re-select retries failed /incidents/:id fetch
        const retriedDetail = pend.length === detAfterFail + 1;
        pend[pend.length - 1]!.res({ incident: { ...inc('mb1', 9), kind: 'code', cls: 'code', src: 'multibox.reconnect-gave-up', fn: 'reconnect', text: '', ctx: 'try=3,next=stop', sampleBuild: '3.7093', env: {} } });
        await flush();
        const mbFields = byId('lm-bugs-detail-fields').children.map((c) => c.textContent).join('|');
        findDt().click();
        pend[pend.length - 1]!.res({ incident: { ...inc('dt1', 8), kind: 'code', cls: 'code', src: 'deltio.refused', fn: 'code-1006', text: '', ctx: 'try=2,next=stop', sampleBuild: '3.7093', env: {} } });
        await flush();
        const dtFields = byId('lm-bugs-detail-fields').children.map((c) => c.textContent).join('|');
        check('Monitor Bugs regressions: clear resets summary cards & status, failed detail load can be retried, recovery metadata shown for reconnect-gave-up and omitted for deltio.refused',
            J(afterClear.counts) === J(['—', '—', '—']) && afterClear.status === '' &&
            retriedDetail && mbFields.includes('Close code / attempt / next step') && !dtFields.includes('Close code / attempt / next step'),
            JSON.stringify({ afterClear, retriedDetail, mbFields, dtFields }));

        /* #264 DCE-18 Monitor checks: complete sanitized diagnostic JSON dossier + Copy JSON + schema/missing-field visibility */
        const detFieldsWithCode = (() => {
            g.onUnauthorized();
            g.onAuthorized();
            return pend.length;
        })();
        pend[detFieldsWithCode - 1]!.res({
            incidents: [{ ...inc('dce18', 9), kind: 'code', cls: 'code', src: 'world.closed-abnormal', fn: 'dropped', at: ['LMexpress/engine/core/world/ws-lifecycle.js:308:25 onClose'], stateDto: { subject: 'world', scope: 'affected-owner', life: 'playing', cfgAutoResp: 'on', cfgRender: 'webgl2' }, settings: { effective: { autoResp: false, fpsLimit: 120, cellPhysicsMode: 'liquid' }, nonDefault: { fpsLimit: 120, cellPhysicsMode: 'liquid' }, savedDiff: { autoResp: true } }, serverSchemaVersion: 2, reportSchema: 2, sampleBuild: '3.71', producer: 'LMexpress/engine/core/world/ws-lifecycle.js onClose' }],
            summary: { incidents: 1, linked: 0, schemaVersion: 2, minSchemaVersion: 1, diagnosticsRevision: 'dce-18' }
        });
        await flush();
        rows()[0]!.click();
        pend[pend.length - 1]!.res({
            incident: { ...inc('dce18', 9), kind: 'code', cls: 'code', src: 'world.closed-abnormal', fn: 'dropped', at: ['LMexpress/engine/core/world/ws-lifecycle.js:308:25 onClose'], stateDto: { subject: 'world', scope: 'affected-owner', life: 'playing', cfgAutoResp: 'on', cfgRender: 'webgl2' }, settings: { effective: { autoResp: false, fpsLimit: 120, cellPhysicsMode: 'liquid' }, nonDefault: { fpsLimit: 120, cellPhysicsMode: 'liquid' }, savedDiff: { autoResp: true } }, serverSchemaVersion: 2, reportSchema: 2, sampleBuild: '3.71', producer: 'LMexpress/engine/core/world/ws-lifecycle.js onClose',
                lead: { status: 'observed-local', finding: 'The client watchdog initiated this socket close.', next: 'Inspect the last valid world update and packet processing age.' } },
            schemaVersion: 2, minSchemaVersion: 1, diagnosticsRevision: 'dce-18', audit: [{ at: 1000, action: 'delete', detail: 'synthetic' }]
        });
        await flush();
        const dce18Json = JSON.parse(byId('lm-bugs-json').textContent || '{}') as {
            provenance?: { serverSchemaVersion?: number; reportSchema?: number; diagnosticsRevision?: string };
            lead?: { status: string; finding: string; next: string };
            stack?: { kind?: string; frames?: string[] };
            state?: Record<string, string>;
            settings?: { effective?: Record<string, unknown>; nonDefault?: Record<string, unknown>; savedDiff?: Record<string, unknown> };
            audit?: unknown[];
        };
        const dce18Labels = byId('lm-bugs-detail-fields').children.map((c) => c.textContent).join('|');
        let copiedText = '';
        (mctx['navigator'] as { clipboard?: { writeText(t: string): Promise<void> } } | undefined);
        mctx['navigator'] = { clipboard: { writeText: (t: string) => { copiedText = t; return Promise.resolve(); } } };
        byId('lm-bugs-json-copy').click();
        await flush();
        check('#264 DCE-18 Monitor Bugs: displays schema provenance, detection-site stack, full settings JSON snapshot, explicit missing reasons, complete sanitized JSON dossier and Copy JSON',
            !byId('lm-bugs-json-wrap').hidden &&
            dce18Json.provenance?.serverSchemaVersion === 2 &&
            dce18Json.provenance?.reportSchema === 2 &&
            dce18Json.provenance?.diagnosticsRevision === 'dce-18' &&
            dce18Json.stack?.kind === 'detection-site' &&
            dce18Json.stack?.frames?.[0] === 'LMexpress/engine/core/world/ws-lifecycle.js:308:25 onClose' &&
            dce18Json.state?.['life'] === 'playing' &&
            dce18Json.settings?.effective?.['fpsLimit'] === 120 &&
            dce18Json.settings?.nonDefault?.['cellPhysicsMode'] === 'liquid' &&
            dce18Json.settings?.savedDiff?.['autoResp'] === true &&
            Array.isArray(dce18Json.audit) && dce18Json.audit.length === 1 &&
            dce18Labels.includes('Schema & service provenance') &&
            dce18Labels.includes('Detection-site call chain') &&
            dce18Labels.includes('Exact TypeScript location') &&
            dce18Labels.includes('Root-cause evidence') &&
            dce18Labels.includes('Next focused verification') &&
            dce18Json.lead?.status === 'observed-local' &&
            !dce18Labels.includes('Other caller chains') &&
            !dce18Labels.includes('Player configuration JSON') &&
            dce18Labels.includes('Player settings JSON') &&
            copiedText === byId('lm-bugs-json').textContent &&
            byId('lm-bugs-act-status').textContent === 'Diagnostic JSON copied.' &&
            dce18Labels.includes('Close code 1006 is abnormal closure'),
            JSON.stringify({ dce18Json, copiedLen: copiedText.length, act: byId('lm-bugs-act-status').textContent }));

        /* Monitor Bugs unknown/limits accuracy: world.stall shows packet/profiler limits, not WebSocket close 1006 */
        g.onUnauthorized();
        g.onAuthorized();
        pend[pend.length - 1]!.res({
            incidents: [{ ...inc('st1', 9), kind: 'code', cls: 'code', src: 'world.stall', fn: 'playing', text: '', serverSchemaVersion: 3, reportSchema: 3, sampleBuild: '3.710' }],
            summary: { incidents: 1, linked: 0, schemaVersion: 3, minSchemaVersion: 1, diagnosticsRevision: 'dce-22' }
        });
        await flush();
        rows()[0]!.click();
        pend[pend.length - 1]!.res({
            incident: { ...inc('st1', 9), kind: 'code', cls: 'code', src: 'world.stall', fn: 'playing', text: '', serverSchemaVersion: 3, reportSchema: 3, sampleBuild: '3.710' },
            schemaVersion: 3, minSchemaVersion: 1, diagnosticsRevision: 'dce-22'
        });
        await flush();
        const stallLabels = byId('lm-bugs-detail-fields').children.map((c) => c.textContent).join('|');
        let execCopied = '';
        mctx['navigator'] = {};
        const origDoc = mctx['document'] as Record<string, unknown>;
        origDoc['body'] = {
            appendChild(n: { value?: string; style?: Record<string, string>; select?: () => void }) { if (typeof n.value === 'string') execCopied = n.value; return n; },
            removeChild(n: unknown) { return n; }
        };
        origDoc['createElement'] = () => ({ value: '', style: {}, setAttribute() { }, select() { } });
        origDoc['execCommand'] = (cmd: string) => cmd === 'copy' && execCopied.length > 0;
        byId('lm-bugs-json-copy').click();
        await flush();
        check('#264 Monitor Bugs: world.stall displays packet/profiler unknown note instead of misleading WebSocket close 1006 wording; Copy JSON uses execCommand fallback when Clipboard API is unavailable',
            stallLabels.includes('World update gap;') && !stallLabels.includes('Close code 1006 is abnormal closure') &&
            execCopied === byId('lm-bugs-json').textContent && byId('lm-bugs-act-status').textContent === 'Diagnostic JSON copied.',
            JSON.stringify({ stallLabels, execCopiedLen: execCopied.length, act: byId('lm-bugs-act-status').textContent }));
    } catch (e) {
        check('Bugs page actions (Create GitHub issue, Delete)', false, String(e));
    }

    /* #254 (on by default, 2026-12-15): the store of batch ids stays bounded at the intake's full rate: 1000 batches with
     * a limit of 100 keep 100 (the oldest go), a retry of a recent batch is still counted once */
    {
        let clock = Date.UTC(2026, 11, 15, 12);
        const bdb = new DatabaseSync(':memory:');
        const bs = mod.createDiagnostics(bdb, { adminKey: 'k', now: () => clock, batchRowsMax: 100 });
        const body = (i: number): string => JSON.stringify({ v: 1, batchId: 'cap' + String(i).padStart(15, '0'), session: 'sessioncap0001', build: '3.999',
            env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, incidents: [{ kind: 'code', cls: 'code', src: 'render.fallback', n: 1 }] });
        const post = (i: number): number => bs.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: body(i), ip: '203.0.113.' + (i % 200) }).status;
        let ok = 0;
        for (let i = 0; i < 1000; i++) { clock += 150; if (post(i) === 202) ok++; }
        const rows = Number((bdb.prepare('SELECT COUNT(*) AS n FROM diag_batches').get() as { n: number }).n);
        const oldest = (bdb.prepare('SELECT batch_id FROM diag_batches ORDER BY at, batch_id LIMIT 1').get() as { batch_id: string }).batch_id;
        const before = (bs.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'render.fallback', fn: '', text: '' })) || { occurrences: 0 }).occurrences;
        post(999);
        const afterRetry = (bs.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'render.fallback', fn: '', text: '' })) || { occurrences: 0 }).occurrences;
        check('#254 volume: the batch ids kept for the duplicate test stay bounded (1000 batches, limit 100: 100 kept, the oldest gone), a retry of a recent batch is still counted once',
            ok === 1000 && rows === 100 && oldest > 'cap000000000000800' && before === 1000 && afterRetry === 1000, JSON.stringify({ ok, rows, oldest, before, afterRetry }));
    }
    /* #264 Actionable 01: a batch over the single-incident wire budget
     * must shed only what is needed; do not strip the entire causal dossier. */
    {
        const c = senderContext();
        c.run('legendmod = { serverType: "agario", play: true, isSocketOpen: function () { return true; }, socket: { readyState: 1 }, cells: [1], playerCells: [1] }; lmDiagSetEnabled(true);');
        c.run('lmDiagCode("world.closed-abnormal", "dropped", undefined, { phase: "active", close: "abnormal", clean: "no", origin: "local-watchdog", server: "agario", world: "yes", tries: 0, max: 8, openS: 60, net: "online", vis: "visible", ren: "webgl2", next: "retry" });');
        const full = c.run('lmDiagBuild()') as { body: string } | null;
        const fullBody = full ? JSON.parse(full.body) as { incidents: Array<Record<string, unknown>>; configuration?: unknown } : null;
        const reference = fullBody ? { ...fullBody } : null;
        if (reference) delete reference.configuration;
        const tightCap = reference ? JSON.stringify(reference).length - 1 : 0;
        const tight = tightCap > 0 ? c.run('LM_DIAG_MAX_BYTES=' + tightCap + '; lmDiagBuild()') as { body: string } | null : null;
        const tightBody = tight ? JSON.parse(tight.body) as { incidents: Array<Record<string, unknown>> } : null;
        const before = fullBody?.incidents[0] || {}, after = tightBody?.incidents[0] || {};
        check('#264 actionable: wire-budget trimming preserves state and episode evidence instead of removing the entire diagnostic dossier at once',
            !!full && !!tight && tight!.body.length <= tightCap && !!before['state'] && !!after['state'] &&
            !!before['ev'] && !!after['ev'] && after['src'] === 'world.closed-abnormal',
            { cap: tightCap, full: full?.body.length, tight: tight?.body.length, before: Object.keys(before), after: Object.keys(after) });
    }
    {
        const evidence = (origin: string) => [{ ev: { origin, close: 'abnormal', server: 'agario', phase: 'active' }, n: 1, build: '3.710', first: 1, last: 2 }];
        const old = mod.actionableLead('world.closed-abnormal', 'symptom-only', []);
        const local = mod.actionableLead('world.closed-abnormal', 'complete', evidence('local-watchdog'));
        const overflow = mod.actionableLead('world.closed-abnormal', 'complete', evidence('local-overflow'));
        const remote = mod.actionableLead('world.closed-abnormal', 'complete', evidence('remote-or-net'));
        const mixedLateWatchdog = mod.actionableLead('world.reconnect-gave-up', 'complete', [
            { ev: { origin: 'remote-or-net', close: 'abnormal', server: 'agario', phase: 'pre-241', tries: 8, max: 8, next: 'stop' }, n: 44, build: '3.710', first: 1, last: 10 },
            { ev: { origin: 'local-watchdog', close: 'abnormal', server: 'agario', phase: 'connecting', tries: 8, max: 8, next: 'stop' }, n: 1, build: '3.710', first: 11, last: 99 }
        ]);
        const throwSite = mod.actionableLead('caught.render', '', [], { kind: 'caught-exception', exceptionFrames: ['LMexpress/engine/core/render/render-frame.js:10:2 render'] });
        const stall = mod.actionableLead('world.stall', 'complete', evidence('unknown'), null, { stallMs: 300, measuredMs: 210, unattributedMs: 90, confidence: 'medium', contributors: { render: 210 }, topScopes: [{ stage: 'render', stageId: 2, role: 'main', inclusiveMs: 210, exclusiveMs: 210, overlapMs: 210 }] });
        const unattributedStall = mod.actionableLead('world.stall', 'complete', evidence('unknown'), null, { stallMs: 204, measuredMs: 28.9, unattributedMs: 175.1, confidence: 'low', contributors: { 'scope.render-frame.ts:cellScene': 12.4, 'scope.render-2d-overlays.ts:pixiSubmit': 5.1 }, topScopes: [{ stage: 'render-frame.ts:cellScene', stageId: 5, role: 'main', inclusiveMs: 12.4, exclusiveMs: 12.4, overlapMs: 12.4 }] });
        const anonymous = mod.actionableLead('world.stall', 'complete', evidence('unknown'), null, { stallMs: 250, measuredMs: 200, unattributedMs: 50, confidence: 'low', contributors: { 'browser.longtask': 190, render: 10 }, topScopes: [{ stage: 'render', stageId: 2, role: 'main', inclusiveMs: 10, exclusiveMs: 10, overlapMs: 10 }] });
        check('#264 actionable: validated source fields produce specific investigation paths; historical and remote-network evidence never assert an unobserved root cause',
            old.status === 'insufficient' && /current v3/.test(old.next) &&
            local.status === 'observed-local' && /watchdog initiated/.test(local.finding) &&
            overflow.status === 'observed-local' && /overflow/.test(overflow.finding) &&
            remote.status === 'observed-boundary' && /cannot identify server versus network/.test(remote.finding) &&
            mixedLateWatchdog.status === 'observed-boundary' && /44 of 45/.test(mixedLateWatchdog.finding) && /local-watchdog/.test(mixedLateWatchdog.finding) &&
            throwSite.status === 'captured-exception' && stall.status === 'measured-operation' &&
            /not proof/.test(stall.finding) &&
            unattributedStall.status === 'observed-boundary' && !/slow operation/i.test(unattributedStall.finding) && /175 ms unattributed/i.test(unattributedStall.finding) &&
            anonymous.status === 'observed-boundary' && /no responsible JavaScript function/.test(anonymous.finding),
            { old, local, overflow, remote, mixedLateWatchdog, throwSite, stall, unattributedStall, anonymous });
    }
    await closingAuditChecks(mod, DatabaseSync);
}

/* #254 closing audit (review 7721578575, BGI-R13..R17; review 7720675888, BGI-R10): each fails on the code before */
async function closingAuditChecks(mod: DiagModule, DatabaseSync: typeof import('node:sqlite').DatabaseSync): Promise<void> {
    const tick = (): Promise<void> => new Promise((r) => setImmediate(r));
    const env = { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' };
    let seq = 0;
    const codeId = (src: string): string => mod.incidentId({ kind: 'code', cls: 'code', src, fn: '', text: '' });
    const poster = (store: DiagStore) => (src: string, session = 'sessionaudit001'): DiagAnswer => store.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {},
        body: JSON.stringify({ v: 1, batchId: 'audit' + String(++seq).padStart(15, '0'), session, build: '3.999', env, incidents: [{ kind: 'code', cls: 'code', src, n: 1 }] }), ip: '198.51.100.' + (seq % 250) });

    /* BGI-R13: a full store (3 here) lets go of the incident seen least recently that nothing holds, so a new fault is
     * stored and its 202 says what was kept; an incident with a GitHub issue stays; with nothing to let go the answer
     * names the overflow */
    {
        let clock = Date.UTC(2026, 11, 15, 12);
        const db = new DatabaseSync(':memory:');
        const store = mod.createDiagnostics(db, { adminKey: 'k', now: () => clock, maxIncidents: 3 });
        const post = poster(store);
        for (const c of ['render.fallback', 'render.context-lost', 'loader.feature-failed']) { clock += 60000; post(c); }
        db.prepare('UPDATE diag_incidents SET issue_number = 7 WHERE id = ?').run(codeId('render.fallback'));
        clock += 60000;
        const a1 = post('settings.save-failed');
        const kept1 = ['render.fallback', 'render.context-lost', 'loader.feature-failed', 'settings.save-failed'].map((c) => !!store.view(codeId(c)));
        db.prepare('UPDATE diag_incidents SET issue_number = 8 WHERE issue_number IS NULL').run();
        clock += 60000;
        const a2 = post('replay.storage-full');
        const sum = store.summary();
        check('BGI-R13 a full incident store lets go of the least recently seen incident without an issue (audited, counted) so a new fault is kept, and its answer says what was stored; with every incident holding an issue the new one is overflow and the answer says so',
            J(kept1) === J([true, false, true, true]) && a1.status === 202 && a1.body['stored'] === 1 && a1.body['overflow'] === 0 &&
            a2.status === 202 && a2.body['stored'] === 0 && a2.body['overflow'] === 1 && !store.view(codeId('replay.storage-full')) &&
            sum['evictedIncidents'] === 1 && sum['overflowIncidents'] === 1 && sum['incidents'] === 3 && sum['linked'] === 3,
            J({ kept1, a1: a1.body, a2: a2.body, sum: { e: sum['evictedIncidents'], o: sum['overflowIncidents'], i: sum['incidents'], l: sum['linked'] } }));
    }

    /* BGI-R14: 200 reporting sessions (the per-incident list is full), then 25 h later 5 new ones: they count in the 24 h
     * the threshold reads (before, the full list of old sessions refused them until the 48 h retention ran) */
    {
        let clock = Date.UTC(2026, 11, 15, 12);
        const db = new DatabaseSync(':memory:');
        const store = mod.createDiagnostics(db, { adminKey: 'k', now: () => clock });
        const post = poster(store);
        for (let i = 0; i < 200; i++) { clock += 200; post('world.stall', 'oldsession' + String(i).padStart(6, '0')); }
        clock += 25 * 3600 * 1000;
        for (let i = 0; i < 5; i++) { clock += 200; post('world.stall', 'newsession' + String(i).padStart(6, '0')); }
        const v = store.view(codeId('world.stall'));
        const rows = Number((db.prepare('SELECT COUNT(*) AS n FROM diag_sessions').get() as { n: number }).n);
        check('BGI-R14 a full reporting-session list lets go of the sessions outside the 24 h window, so a continuing fault\'s new sessions count (5 in 24 h, not 0); the list stays bounded',
            !!v && v.reportingSessions24h === 5 && rows <= 200, J({ s24: v && v.reportingSessions24h, rows }));
    }

    /* #323 routine events are health figures: a new client's health field, an old client's routine incidents (diverted,
     * never an incident), real outliers stay incidents, the numbers are bounded and per day and build */
    {
        let clock = Date.UTC(2026, 11, 19, 12);
        const db = new DatabaseSync(':memory:');
        const store = mod.createDiagnostics(db, { adminKey: 'k', now: () => clock });
        let hseq = 0;
        const send = (v: number, session: string, incidents: unknown[], health?: unknown, build = '3.711'): number => store.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {},
            body: JSON.stringify({ v, batchId: 'health' + String(++hseq).padStart(15, '0'), session, build, env, incidents, dropped: 0, ...(health === undefined ? {} : { health }) }), ip: '198.51.100.' + (hseq % 250) }).status;
        const code = (src: string, why: string, n: number, ev?: unknown): unknown => ({ kind: 'code', cls: 'code', src, why, n, ...(ev ? { ev } : {}) });
        const only = send(3, 'healthsession01', [], { f100: 7, f50: 3, stPlaying: 2, visSec: 300 });
        const oldRoutine = send(3, 'healthsession02', [code('perf.long-task', 'over-100ms', 40), code('perf.long-task', 'repeated-50ms', 9), code('world.stall', 'idle', 5),
            code('world.stall', 'playing', 2, { kind: 'stall', ms: 260, vis: 'visible', ren: 'webgl2' })]);
        const real = send(3, 'healthsession02', [code('perf.long-task', 'over-500ms', 1), code('world.stall', 'playing', 1, { kind: 'major-stall', ms: 4000, vis: 'visible', ren: 'webgl2' }),
            code('world.stall', 'playing', 1, { kind: 'stall', ms: 900, vis: 'visible', ren: 'webgl2' })]);
        const unknownField = send(3, 'healthsession03', [], { f100: 1, secret: 1 });
        const hugeCount = send(3, 'healthsession03', [], { f100: 1e9 });
        const negative = send(3, 'healthsession03', [], { f100: -1 });
        const oldSchemaField = send(2, 'healthsession03', [code('perf.long-task', 'over-500ms', 1)], { f100: 1 });
        clock += 24 * 3600 * 1000;
        send(3, 'healthsession01', [], { f100: 5, visSec: 60 }, '3.712');
        const adm = store.handle({ method: 'GET', path: '/diag/v1/admin/incidents', query: new URLSearchParams('limit=5'), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' });
        const rows = (adm.body['health'] || []) as Array<Record<string, number | string>>;
        const d0 = rows.find(r => r['build'] === '3.711'), d1 = rows.find(r => r['build'] === '3.712');
        const incs = (db.prepare('SELECT src, fn, occurrences FROM diag_incidents ORDER BY src, fn').all() as Array<{ src: string; fn: string; occurrences: number }>).map(r => r.src + '|' + r.fn + '|' + r.occurrences);
        check('#323 health figures: a health-only batch and an old client\'s routine freezes and short stalls count per day and build (not as incidents), 500 ms freezes, major stalls and long stalls stay incidents, bad health fields are refused, the admin list carries them',
            only === 202 && oldRoutine === 202 && real === 202 && unknownField === 400 && hugeCount === 400 && negative === 400 && oldSchemaField === 400 &&
            adm.status === 200 && !!d0 && d0['sessions'] === 2 && d0['f100'] === 47 && d0['f50'] === 12 && d0['stPlaying'] === 4 && d0['stIdle'] === 5 && d0['visSec'] === 300 &&
            !!d1 && d1['sessions'] === 1 && d1['f100'] === 5 && J(incs) === J(['perf.long-task|over-500ms|1', 'world.stall|playing|2']),
            J({ only, oldRoutine, real, unknownField, hugeCount, negative, oldSchemaField, rows, incs }));
        /* #324 the localhost-only aggregate answer for the MCP health tool: figures per version and day, validated query, no identifiers */
        const sum = (q: string, method = 'GET', path = '/health-summary'): { status: number; body: Record<string, any> } => store.handleHealthSummary(method, path, new URLSearchParams(q)) as { status: number; body: Record<string, any> };
        const all = sum(''), one = sum('days=1&build=3.712'), v711 = (all.body['versions'] as Array<Record<string, any>>).find(v => v['build'] === '3.711');
        const dump = J(all.body);
        const badQueries = [sum('days=0'), sum('days=31'), sum('days=x'), sum('days=1&days=2'), sum('build=latest'), sum('who=1'), sum('', 'POST'), sum('', 'GET', '/diag/v1/admin/incidents')].map(r => r.status);
        check('#324 health summary: per version and day sessions, hours, freezes, stalls, incidents by category and rates per 100 sessions; days and build validated; nothing but counts, versions and fixed words leaves',
            all.status === 200 && !!v711 && v711['sessions'] === 2 && v711['hours'] === 0.08 && v711['freezes'].total === 59 && v711['stalls'].total === 9 && v711['per100Sessions'].freezes === 2950 &&
            v711['incidents'].total === 3 && v711['incidents'].byCategory.performance === 3 && v711['per100Sessions'].incidents === 150 &&
            one.status === 200 && one.body['windowDays'] === 1 && (one.body['versions'] as unknown[]).length === 1 && (one.body['daily'] as Array<Record<string, any>>)[0]!['date'] === '2026-12-20' &&
            J(badQueries) === J([400, 400, 400, 400, 400, 400, 405, 404]) &&
            ['healthsession', '198.51.100', '"session"', '"ip"', '"stack"', '"text"', '"ua"'].every(w => dump.indexOf(w) < 0), J({ all: all.body, one: one.body, badQueries }));
    }

    /* BGI-R15 / R16 / R10 on the real sender (private-rooms.js) */
    let s: SenderCtx;
    try { s = senderContext(); } catch (e) { check('closing audit: the sender', false, String(e)); return; }
    const lmF = 'https://www.legendmod.ml/LMexpress/engine/core/render/render-frame.js?v=3999';
    s.run('lmDiagSetEnabled(true)');
    s.run('lmNoteErrorGroup("error", "Cannot read properties of undefined (reading \'storm\')", ' + JSON.stringify(lmF) + ', 10, "TypeError: x\\n    at drawStorm (' + lmF + ':10:3)", "", Date.now())');
    /* two inline-page faults (no script path): both go as one count-only incident, so their counts add up on the wire */
    s.run('lmNoteErrorGroup("error", "inline a", "https://www.legendmod.ml/play.html", 1, "", "", Date.now()); lmNoteErrorGroup("error", "inline b", "https://www.legendmod.ml/play.html", 2, "", "", Date.now())');
    s.run('_lmErrorGroups.list.forEach(function (g) { g.n = (g.sent || 0) + (g.text.indexOf("storm") >= 0 ? 1500000 : 700000); })');
    const b1 = s.run('var _b = lmDiagBuild(); _b ? JSON.stringify(JSON.parse(_b.body).incidents.map(function (i) { return i.n; })) : ""') as string;
    s.run('lmDiagSettle(_b)');
    const b2 = s.run('var _c = lmDiagBuild(); _c ? JSON.stringify(JSON.parse(_c.body).incidents.map(function (i) { return i.n; })) : ""') as string;
    check('BGI-R15 a count above the schema\'s 1,000,000 (alone or added up with an equal incident) is settled only as far as it was sent: 1,500,000 goes as 1,000,000 now and 500,000 in the next batch, two 700,000 inline faults as 1,000,000 then 400,000 (before, the rest was marked sent and lost)',
        b1 === J([1000000, 1000000]) && b2 === J([500000, 400000]), J({ b1, b2 }));

    /* BGI-R16 / DCE-25-A7-02: the deadline settles hung requests with or without AbortController.
     * Abort may not settle an outstanding response/body promise; a late response must not alter a newer attempt. */
    for (const withAbort of [false, true]) try {
        const t = senderContext();
        if (!withAbort) t.run('AbortController = undefined');
        t.run('lmDiagSetEnabled(true)');
        t.run('lmNoteErrorGroup("error", "hang", ' + JSON.stringify(lmF) + ', 10, "TypeError: x\\n    at drawHang (' + lmF + ':10:3)", "", Date.now())');
        t.advance(5000);
        const n1 = t.fetches.length, ctrlDuring = t.run('lmDiagState.ctrl !== null');
        t.advance(15000);
        const after = { ctrl: t.run('lmDiagState.ctrl'), retried: t.run('lmDiagState.stats.retried') };
        t.advance(20000);
        const n2 = t.fetches.length;
        const ids = t.fetches.map((f) => (JSON.parse(f.body) as { batchId: string }).batchId);
        t.fetches[0]!.resolve(202);
        await tick();
        const late = t.run('lmDiagState.stats.sent');
        check('BGI-R16 / DCE-25-A7-02 request deadline releases the slot with AbortController=' + withAbort + ', retries same id, ignores late response',
            n1 === 1 && ctrlDuring === true && after.ctrl === null && after.retried === 1 && n2 === 2 && ids[0] === ids[1] && late === 0,
            J({ n1, ctrlDuring, after, n2, ids, late }));
    } catch (e) { check('BGI-R16 sender timeout', false, String(e)); }

    /* BGI-R10: another tab's saved switch-off also shows in this page: its setting and its switch are off (before, the
     * sender stopped but the switch and the setting said on), also when this page's sender was not running */
    try {
        const o = senderContext();
        o.run('var _w = []; defaultmapsettings = { errorReports: true }; lmSettingWrite = function (k, v, m) { defaultmapsettings[k] = v; _w.push(k + "=" + v + ":" + m); return {}; }; application = { _lmOptionUi: function (k) { _w.push("ui:" + k + "=" + defaultmapsettings[k]); } };');
        o.run('lmDiagOtherTab({ key: "ogarioSettings", newValue: JSON.stringify({ errorReports: false }) })');
        const shown = { value: o.run('defaultmapsettings.errorReports'), w: o.run('_w.join()') };
        o.run('lmDiagOtherTab({ key: "ogarioSettings", newValue: JSON.stringify({ errorReports: true }) })');
        check('BGI-R10 another tab\'s saved switch-off sets this page\'s setting and switch off too (in memory; the stored value is already off); a switch-on elsewhere changes nothing here',
            shown.value === false && shown.w === 'errorReports=false:repair,ui:errorReports=false' && o.run('defaultmapsettings.errorReports') === false && o.run('lmDiagState.on') === false,
            J(shown));
    } catch (e) { check('BGI-R10 another tab', false, String(e)); }

    /* BGI-R17: the Bugs page's three counts are the whole store's (summary), and a list shorter than the store says so */
    try {
        class El {
            id = ''; textContent = ''; hidden = false; disabled = false; className = ''; tabIndex = 0; children: El[] = [];
            classList = { add: (): void => undefined, toggle: (): void => undefined };
            appendChild(c: El): El { this.children.push(c); return c; }
            replaceChildren(): void { this.children.length = 0; }
            setAttribute(): void { /* inert */ }
            addEventListener(): void { /* inert */ }
        }
        const els: Record<string, El> = {};
        const byId = (id: string): El => els[id] || (els[id] = Object.assign(new El(), { id }));
        const pend: Array<(v: unknown) => void> = [];
        let cfg: { onAuthorized(): void } | null = null;
        const gate = { bind: (): void => undefined, isAuthorized: (): boolean => true, checkAuth: (): boolean => false,
            apiJson: (): Promise<unknown> => new Promise((res) => { pend.push(res); }), apiFetch: (): Promise<unknown> => new Promise(() => undefined), readJson: (): Promise<unknown> => Promise.resolve({}) };
        const mctx: Record<string, unknown> = {
            document: { getElementById: byId, createElement: (): El => new El() }, URLSearchParams, Number, Math, Object, Date, String, JSON, Promise, Error, Array,
            LMMonitorCommon: { translate: (_k: string, en: string): string => en, createGate: (c: { onAuthorized(): void }) => { cfg = c; return gate; } },
            HTMLInputElement: El, HTMLSelectElement: El, HTMLButtonElement: El, confirm: (): boolean => false
        };
        mctx['window'] = mctx;
        vm.createContext(mctx);
        vm.runInContext(fs.readFileSync(path.join(root, 'lib/lm-monitor-bugs.js'), 'utf8'), mctx);
        const inc = (id: string, issue: number | null): Record<string, unknown> => ({ id, kind: 'code', cls: 'code', src: 'render.fallback', fn: '', text: '', at: [],
            firstSeen: 1, lastSeen: 2, occurrences: 1, reportingSessions24h: 1, builds: {}, status: 'new', component: 'render', issue });
        (cfg as { onAuthorized(): void } | null)?.onAuthorized();
        pend[pend.length - 1]!({ incidents: [inc('aaaa', null), inc('bbbb', 9)], summary: { incidents: 350, linked: 20 } });
        for (let i = 0; i < 5; i++) await tick();
        const counts = ['lm-bugs-total', 'lm-bugs-noissue', 'lm-bugs-issue'].map((id) => byId(id).textContent);
        const line = byId('lm-bugs-status').textContent;
        (cfg as { onAuthorized(): void } | null)?.onAuthorized();
        pend[pend.length - 1]!({ incidents: [inc('aaaa', null), inc('bbbb', 9)] });
        for (let i = 0; i < 5; i++) await tick();
        const older = ['lm-bugs-total', 'lm-bugs-noissue', 'lm-bugs-issue'].map((id) => byId(id).textContent);
        check('BGI-R17 the Bugs page counts the whole store (350 incidents, 330 without an issue, 20 with one), not the 2 listed, and says the list shows 2 of 350; an older service without the summary keeps the list\'s counts',
            J(counts) === J(['350', '330', '20']) && line === 'The list shows 2 of 350 incidents.' && J(older) === J(['2', '1', '1']) && byId('lm-bugs-status').textContent === '',
            J({ counts, line, older }));
    } catch (e) { check('BGI-R17 Bugs page counts', false, String(e)); }
}

/* #254 review findings BGI-R01..R06 (2026-12-14, comments 7707613132 and 7707633634): each on its own store */
interface Harness {
    clock: number; store: DiagStore;
    post(incidents: unknown[], o?: Record<string, unknown>): DiagAnswer;
    act(id: string, body: Record<string, unknown>): DiagAnswer;
    auditOf(id: string): string[];
    restart(): void;
}
let harnessSeq = 0;
async function reviewChecks(mod: DiagModule, DatabaseSync: typeof import('node:sqlite').DatabaseSync,
    idOf: (f: { kind: string; cls: string; src: string; text: string; at: string[] }) => string): Promise<void> {
    const env = { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' };
    const mk = (threshold: { newIssuesPerDay?: number } = {}, db = new DatabaseSync(':memory:')): Harness & { db: InstanceType<typeof DatabaseSync> } => {
        let n = 0;
        const make = (): DiagStore => mod.createDiagnostics(db, { adminKey: 'k', now: () => h.clock, threshold: { sessions24h: 1, ...threshold } });
        const h = {
            clock: Date.UTC(2026, 11, 20, 12), db, store: undefined as DiagStore | undefined,
            post(incidents: unknown[], o: Record<string, unknown> = {}): DiagAnswer {
                n++;
                const body = { v: 1, batchId: 'h' + String(++harnessSeq).padStart(15, '0'), session: 'hsession' + String(harnessSeq).padStart(6, '0'), build: '3.500', env, incidents, ...o };
                return (h.store as DiagStore).handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: JSON.stringify(body), ip: 'h' + n });
            },
            act(id: string, body: Record<string, unknown>): DiagAnswer {
                return (h.store as DiagStore).handle({ method: 'POST', path: '/diag/v1/admin/incidents/' + id, query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: JSON.stringify(body), ip: 'admin' });
            },
            auditOf(id: string): string[] {
                const a = (h.store as DiagStore).handle({ method: 'GET', path: '/diag/v1/admin/incidents/' + id, query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' });
                return ((a.body['audit'] || []) as Array<{ action: string }>).map((x) => x.action);
            },
            restart(): void { h.store = make(); }
        };
        h.store = make();
        return h as Harness & { db: InstanceType<typeof DatabaseSync> };
    };
    /* a first-party fault of its own signature (letters only: digits would be normalized away) */
    const F = (name: string, extra: Record<string, unknown> = {}): { kind: string; cls: string; src: string; text: string; at: string[]; n: number } =>
        ({ kind: 'error', cls: 'first', src: 'LMexpress/engine/core/app/' + name + '.js', text: 'Cannot read properties of undefined (reading `' + name + '`)', at: [], n: 1, ...extra });
    const view = (h: Harness, f: { kind: string; cls: string; src: string; text: string; at: string[] }): DiagView | null => h.store.view(idOf(f));
    const pubOf = (h: Harness, f: { kind: string; cls: string; src: string; text: string; at: string[] }): string => (view(h, f) || { publish: '-' }).publish;

    /* R01: later decisions void a queued approval */
    {
        const h = mk();
        const [a, b, c, d] = [F('alpha'), F('beta'), F('gamma'), F('delta')];
        h.post([a, b, c, d]);
        for (const f of [a, b, c, d]) h.act(idOf(f), { action: 'approve' });
        h.act(idOf(a), { action: 'ignore', reason: 'benign', days: 1 });
        h.act(idOf(b), { action: 'resolve', build: '3.500' });
        h.act(idOf(c), { action: 'merge', into: idOf(d) });
        const gh = fakeGithub();
        const r = await h.store.publish(gh);
        check('BGI-R01 an approval followed by ignore, resolve or merge publishes nothing for those (their queue rows are cancelled); the untouched approval publishes',
            r.created === 1 && gh.issues.length === 1 && (gh.issues[0] || { body: '' }).body.indexOf(idOf(d)) > 0 &&
            [a, b, c].every((f) => pubOf(h, f) === 'cancelled') && pubOf(h, d) === 'done', [r, gh.issues.length, [a, b, c, d].map((f) => pubOf(h, f))]);
    }
    /* R01: an admin acts while a GitHub call is outstanding */
    {
        const h = mk();
        const [a, b] = [F('epsilon'), F('zeta')];
        h.post([a, b]);
        h.act(idOf(a), { action: 'approve' });
        h.act(idOf(b), { action: 'approve' });
        const gh = fakeGithub();
        let finds = 0;
        gh.onFind = () => { if (finds++ === 0) h.act(idOf(a), { action: 'ignore', reason: 'decided meanwhile', days: 1 }); };
        gh.onCreate = () => { h.act(idOf(b), { action: 'link', issue: 77 }); };
        const r = await h.store.publish(gh);
        const vb = view(h, b);
        check('BGI-R01 the state is read again after every await: an ignore during the marker search stops the create; an issue created while an admin linked another is recorded (queue done) without overwriting the admin\'s link',
            r.created === 1 && gh.issues.length === 1 && (gh.issues[0] || { body: '' }).body.indexOf(idOf(b)) > 0 && pubOf(h, a) === 'cancelled' &&
            !!vb && vb.issue === 77 && vb.publish === 'done' && h.auditOf(idOf(b)).indexOf('published-conflict') >= 0, [r, gh.issues.length, vb, h.auditOf(idOf(b))]);
    }
    /* R01: pause while a create is outstanding */
    {
        const h = mk();
        const [a, b] = [F('eta'), F('theta')];
        h.post([a, b]);
        h.act(idOf(a), { action: 'approve' });
        h.act(idOf(b), { action: 'approve' });
        const gh = fakeGithub();
        gh.onCreate = () => { h.store.handle({ method: 'POST', path: '/diag/v1/admin/publisher', query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '{"paused":true}', ip: 'admin' }); };
        const r = await h.store.publish(gh);
        const created = [a, b].filter((f) => (view(h, f) || { issue: null }).issue !== null).length;
        check('BGI-R01 a pause during an outstanding create: that issue is recorded, no further GitHub call',
            r.created === 1 && gh.issues.length === 1 && created === 1 && r.skipped.indexOf('paused') >= 0, [r, created]);
    }
    /* R01: a lost answer, a search that does not see the issue yet, a restart, a second worker */
    {
        const h = mk();
        const [a, b] = [F('iota'), F('kappa')];
        h.post([a, b]);
        h.act(idOf(a), { action: 'approve' });
        const gh = fakeGithub();
        gh.loseNextAnswer = true;
        await h.store.publish(gh);
        const reApprove = h.act(idOf(a), { action: 'approve' }).status;
        gh.hideFinds = 1;
        h.restart();
        const soon = await h.store.publish(gh);
        h.clock += 61 * 60 * 1000;
        const later = await h.store.publish(gh);
        /* never visible: after the hour it waits for an admin, nothing is created again */
        h.act(idOf(b), { action: 'approve' });
        gh.loseNextAnswer = true;
        await h.store.publish(gh);
        gh.hideFinds = 99;
        h.clock += 61 * 60 * 1000;
        const stuck = await h.store.publish(gh);
        const stuckState = pubOf(h, b);
        gh.hideFinds = 0;
        const again = h.act(idOf(b), { action: 'approve' }).status;
        const relinked = await h.store.publish(gh);
        check('BGI-R01 a create whose answer was lost: approve again is refused (409); within the hour a search that does not see it yet creates nothing (reconciling); later it is found; a create never seen goes stuck (no second create), and an admin\'s new approval finds the first issue',
            reApprove === 409 && soon.created === 0 && soon.skipped.some((s) => /reconciling/.test(s)) && later.linked === 1 &&
            stuck.created === 0 && stuckState === 'stuck' && again === 200 && relinked.linked === 1 && relinked.created === 0 && gh.issues.length === 2 &&
            (view(h, a) || { issue: 0 }).issue === (gh.issues[0] || { number: -1 }).number && (view(h, b) || { issue: 0 }).issue === (gh.issues[1] || { number: -1 }).number,
            [reApprove, soon, later, stuck, stuckState, again, relinked, gh.issues.length]);
    }
    {
        const h1 = mk();
        const h2 = mk({}, h1.db);
        const a = F('lambda');
        h1.post([a]);
        h1.act(idOf(a), { action: 'approve' });
        const gh = fakeGithub();
        const [x, y] = await Promise.all([h1.store.publish(gh), h2.store.publish(gh)]);
        check('BGI-R01 two publisher processes on one database: one runs (a lease in the database), the other skips; one issue',
            gh.issues.length === 1 && x.created + y.created === 1 && (x.skipped.indexOf('running') >= 0 || y.skipped.indexOf('running') >= 0), [x, y, gh.issues.length]);
    }

    /* R02 (first review): the fixed build itself, older and newer builds, out of order */
    {
        const h = mk();
        const a = F('mu');
        h.post([a]);
        h.act(idOf(a), { action: 'resolve', build: '3.600' });
        const st = (): string => (view(h, a) || { status: '-' }).status;
        h.post([a], { build: '3.600' }); const same = st();
        h.post([a], { build: '3.550' }); const olderLate = st();
        h.post([a], { build: '3.601' }); const newer = st();
        h.post([a], { build: '3.600' }); const after = st();
        const b = F('nu');
        h.post([b]);
        h.act(idOf(b), { action: 'resolve', build: '3.600' });
        h.post([b], { build: '3.599' });
        const s = h.store.summary();
        check('BGI-R02 after a fix: a report of the fixed build is a possible failed fix (not an old client), an older build that arrives later does not hide it, a newer build is a regression that stays; an older build alone changes nothing',
            same === 'failed-fix' && olderLate === 'failed-fix' && newer === 'regression' && after === 'regression' && st() === 'regression' &&
            (view(h, b) || { status: '-' }).status === 'resolved' && s['fixedBuildAfterFix'] === 1 && s['oldBuildAfterFix'] === 2 &&
            h.auditOf(idOf(a)).indexOf('failed-fix') >= 0, [same, olderLate, newer, after, s]);
    }

    /* R02 (second review): privacy fails closed */
    {
        const h = mk();
        const unk = { kind: 'error', cls: 'unknown', src: '-', text: 'SyntheticNick42 left the room', n: 2 };
        const trav = [F('xi', { src: 'LMexpress/../secret.js' }), F('xi', { src: 'LMexpress//x.js' }), F('xi', { at: ['LMexpress/./x.js:3 f'] })].map((f) => h.post([f]).status);
        h.post([unk]);
        const uv = view(h, { ...unk, text: '', at: [] });
        const p = F('omicron', { text: 'token refresh failed' }), q = F('pi');
        h.post([p, q]);
        h.act(idOf(q), { action: 'link', issue: 55 });
        h.act(idOf(p), { action: 'merge', into: idOf(q) });
        h.post([q], { build: '3.501' });
        const gh = fakeGithub();
        const summaries = await h.store.updateSummaries(gh);
        const dump = JSON.stringify(h.db.prepare('SELECT * FROM diag_incidents').all());
        check('BGI-R02 privacy fails closed: a fault of no known source keeps its count but no text; a parent or empty path segment is refused; a private incident merged in makes the family private, and a private family gets no issue summary',
            trav.every((s) => s === 400) && !!uv && uv.text === '' && uv.occurrences === 2 && dump.indexOf('SyntheticNick42') < 0 &&
            (view(h, q) || { privateReview: false }).privateReview && summaries === 0 && gh.comments.length === 0, [trav, uv, view(h, q), summaries]);
    }

    /* R03: one family model for merge, unmerge and retention */
    {
        const h = mk();
        const [A, B, C, D, E] = [F('rho'), F('sigma'), F('tau'), F('upsilon'), F('phi')];
        h.post([{ ...A, n: 2 }]); h.post([{ ...B, n: 3 }]); h.post([{ ...C, n: 5 }]);
        h.act(idOf(A), { action: 'merge', into: idOf(B) });
        const b1 = (view(h, B) || { occurrences: 0 }).occurrences;
        h.post([A]);
        const b2 = (view(h, B) || { occurrences: 0 }).occurrences, aOwn = (view(h, A) || { ownOccurrences: 0 }).ownOccurrences;
        h.act(idOf(B), { action: 'merge', into: idOf(C) });
        const flat = (view(h, A) || { mergedInto: '' }).mergedInto === idOf(C);
        const c1 = view(h, C);
        const cycles = [h.act(idOf(C), { action: 'merge', into: idOf(A) }).status, h.act(idOf(C), { action: 'merge', into: idOf(B) }).status];
        h.act(idOf(A), { action: 'unmerge' });
        const c2 = (view(h, C) || { occurrences: 0 }).occurrences, a2 = (view(h, A) || { occurrences: 0 }).occurrences;
        for (let i = 0; i < 2; i++) { h.act(idOf(A), { action: 'merge', into: idOf(C) }); h.act(idOf(A), { action: 'unmerge' }); }
        const c3 = (view(h, C) || { occurrences: 0 }).occurrences;
        const own = (h.db.prepare('SELECT SUM(occurrences) AS n FROM diag_incidents').get() as { n: number }).n;
        /* retention: C's family is recent (a new C report), A (alone again) and B are old; D (old) is a member of E (recent) */
        h.post([{ ...D, n: 1 }, E]);
        h.act(idOf(D), { action: 'merge', into: idOf(E) });
        h.clock += 60 * 24 * 3600 * 1000;
        h.post([C]); h.post([E]);
        h.clock += 31 * 24 * 3600 * 1000;
        const ex = h.store.expire();
        h.restart();
        const kept = [A, B, C, D, E].map((f) => view(h, f) !== null);
        check('BGI-R03 merge: the target\'s total includes the member\'s earlier evidence; later reports count on the member\'s own row; merging a canonical with members keeps the family one level; no cycle; unmerge and repeated merge/unmerge keep every total exact',
            b1 === 5 && b2 === 6 && aOwn === 3 && flat && !!c1 && c1.occurrences === 11 && c1.members === 2 && J(cycles) === J([400, 400]) &&
            c2 === 8 && a2 === 3 && c3 === 8 && Number(own) === 11, [b1, b2, aOwn, flat, c1 && c1.occurrences, cycles, c2, a2, c3, own]);
        check('BGI-R03 retention by family, also after a restart: an old member of a recent family stays, an old family without an issue goes',
            J(kept) === J([false, true, true, true, true]) && ex.incidents === 1 && (view(h, C) || { occurrences: 0 }).occurrences === 9, [kept, ex, view(h, C)]);
    }

    /* R05: the shared write budget, bounded retention of every table, bounded admin list */
    {
        const h = mk({ newIssuesPerDay: 100 });
        const letters = (k: number): string => String.fromCharCode(97 + (k % 26)) + String.fromCharCode(97 + Math.floor(k / 26) % 26) + String.fromCharCode(97 + Math.floor(k / 676) % 26);
        const forty = Array.from({ length: 40 }, (_, i) => F('budget' + letters(i)));
        h.post(forty);
        for (const f of forty) h.act(idOf(f), { action: 'approve' });
        const gh = fakeGithub();
        const r = await h.store.publish(gh);
        check('BGI-R05 one daily budget for every GitHub write: with 100 new issues allowed, at most 30 writes a day happen; the rest waits',
            r.created === 30 && gh.issues.length === 30 && r.skipped.filter((s) => /write budget/.test(s)).length === 10, [r.created, gh.issues.length]);

        const big = mk();
        for (let i = 0; i < 40; i++) big.post(Array.from({ length: 50 }, (_, j) => F('hist' + letters(i * 50 + j))));
        for (let i = 0; i < 100; i++) big.act(idOf(F('hist' + letters(i))), { action: 'approve' });
        const t0 = Date.now();
        const listed = big.store.handle({ method: 'GET', path: '/diag/v1/admin/incidents', query: new URLSearchParams('limit=5'), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' });
        const listMs = Date.now() - t0;
        big.clock += 91 * 24 * 3600 * 1000;
        const t1 = Date.now();
        const ex = big.store.expire();
        const expireMs = Date.now() - t1;
        const rows = big.store.summary()['rows'] as Record<string, number> | undefined;
        console.log('     (2000 synthetic incidents: admin list ' + listMs + ' ms, expiry ' + expireMs + ' ms)');
        check('BGI-R05 a large synthetic history (2000 incidents, 100 queued approvals) expires completely: incidents, sessions, batch ids and their queue rows; the admin list stays bounded',
            ex.incidents === 2000 && !!rows && rows['incidents'] === 0 && rows['sessions'] === 0 && rows['batches'] === 0 && rows['publish'] === 0 &&
            ((listed.body['incidents'] || []) as unknown[]).length === 5 && listMs < 3000 && expireMs < 3000, [ex, rows, listMs, expireMs]);
    }

    /* R06: one wire contract, built from the client's own groups */
    {
        const corpus = ["Cannot read properties of undefined (reading 'mass')", 'drawCells@https://www.legendmod.ml/x.js:1:2 failed', 'user@host said hi',
            'value 12.5 of "abc"', 'café ✓ @ end', 'id abcdefghijklmnopqrstuvwxyz0123'];
        const diffs = corpus.filter((s) => client.normalize(s) !== mod.normalizeText(s) || mod.normalizeText(client.normalize(s)) !== client.normalize(s));
        check('BGI-R06 one normalization: client and server give the same text for every sample (an @ too), the server keeps the client\'s text unchanged, both name the same version',
            diffs.length === 0 && client.version() === mod.NORMALIZATION_VERSION, [diffs.map((s) => [client.normalize(s), mod.normalizeText(s)]), client.version()]);

        const h = mk();
        const lmF = 'https://www.legendmod.ml/LMexpress/engine/core/render/render-frame.js?v=3999';
        const skinMsg = "Cannot read properties of undefined (reading 'skin')";
        client.reset();
        for (let i = 0; i < 4; i++) client.note('error', skinMsg, lmF, 10, 'TypeError: x\n    at drawSkin (' + lmF + ':10:3)');
        client.note('error', 'inline failed', 'https://www.legendmod.ml/play.html', 5, '');
        client.note('error', 'other inline', 'https://www.legendmod.ml/index.html', 5, '');
        client.note('error', 'boom', 'chrome-extension://abc/x.js', 1, '');
        client.note('error', 'Script error.', '', 0, '');
        client.note('resource', '', '', 0, '', 'IMG');
        client.note('rejection', 'SyntheticNick42 gone', '', 0, '');
        const wire = client.wire();
        const res = wire ? h.post(wire, { build: '3.999' }) : { status: 0, body: {} };
        const sv = view(h, { kind: 'error', cls: 'first', src: 'LMexpress/engine/core/render/render-frame.js', text: client.normalize(skinMsg), at: ['LMexpress/engine/core/render/render-frame.js:10:3 drawSkin'] });
        const unkErr = view(h, { kind: 'error', cls: 'unknown', src: '-', text: '', at: [] });
        const unkRej = view(h, { kind: 'rejection', cls: 'unknown', src: '-', text: '', at: [] });
        const dump = JSON.stringify(h.db.prepare('SELECT * FROM diag_incidents').all());
        check('BGI-R06 a batch built from the client\'s own groups is accepted (202): the first-party fault is the same incident with the same text and frame; inline page faults and faults of no source are counts without text; other origins and resources keep their class',
            res.status === 202 && !!sv && sv.occurrences === 4 && sv.text === 'Cannot read properties of undefined (reading `skin`)' && J(sv.at) === J(['LMexpress/engine/core/render/render-frame.js:10:3 drawSkin']) &&
            !!unkErr && unkErr.occurrences === 2 && unkErr.text === '' && !!unkRej && unkRej.occurrences === 1 && dump.indexOf('SyntheticNick42') < 0 &&
            h.store.summary()['incidents'] === 6, [res, wire, sv, unkErr, unkRej, h.store.summary()['incidents']]);
    }

    /* the Monitor's two actions on the service (#254 comment 7720896022): Create GitHub issue runs the publisher for the
     * chosen incident only and answers with what GitHub confirmed; Delete removes the incident and its dependent rows */
    {
        const h = mk();
        const [a, b, m, other] = [F('createa'), F('createb'), F('memberm'), F('otherx')];
        const code = { kind: 'code', cls: 'code', src: 'render.fallback', text: '', at: [] as string[] };
        h.post([a, b, m, other]);
        h.post([{ kind: 'code', cls: 'code', src: 'render.fallback', n: 1 }]);
        const req = (id: string, headers: Record<string, string>): { method: string; path: string; query: URLSearchParams; headers: Record<string, string>; body: string; ip: string } =>
            ({ method: 'POST', path: '/diag/v1/admin/incidents/' + id + '/issue', query: new URLSearchParams(), headers, body: '', ip: 'admin' });
        const create = (f: { kind: string; cls: string; src: string; text: string; at: string[] }, gh: FakeGithub | null): Promise<DiagAnswer> => h.store.handleAsync(req(idOf(f), { 'x-lm-diag-admin': 'k' }), gh);
        const gh = fakeGithub();
        const noKey = (await h.store.handleAsync(req(idOf(a), {}), gh)).status;
        const noGh = await create(a, null);
        const noGhQueued = pubOf(h, a);
        const codeAns = await create(code, gh);
        const codeBody = (gh.issues[gh.issues.length - 1] || { body: '' }).body;
        const made = await create(a, gh);
        const aBody = (gh.issues[gh.issues.length - 1] || { body: '' }).body;
        const again = await create(a, gh);
        gh.loseNextAnswer = true;
        const lost = await create(b, gh);
        const delPending = h.act(idOf(b), { action: 'delete' }).status;
        const found = await create(b, gh);
        const issuesAfter = gh.issues.length;
        h.act(idOf(m), { action: 'merge', into: idOf(a) });
        const del = h.act(idOf(a), { action: 'delete' });
        const delAgain = h.act(idOf(a), { action: 'delete' }).status;
        const rowsOf = (table: string, id: string): number => Number((h.db.prepare('SELECT COUNT(*) AS n FROM ' + table + ' WHERE incident = ?').get(id) as { n: number }).n);
        const left = { a: view(h, a), m: view(h, m), other: view(h, other), sessions: rowsOf('diag_sessions', idOf(a)), publish: rowsOf('diag_publish', idOf(a)),
            audit: (h.db.prepare('SELECT action FROM diag_audit WHERE incident = ?').all(idOf(a)) as Array<{ action: string }>).map((x) => x.action) };
        h.post([a]);
        const back = view(h, a);
        const relink = await create(a, gh);
        check('Monitor Create GitHub issue: the key is needed (401); without a GitHub client a visible 503 (no-github) and nothing queued; a typed code chosen by the admin becomes an issue whose body states its class, code and category and says not available for what is missing (owner 2026-12-15); a create answers with GitHub\'s number; again answers the linked one, no duplicate; a lost answer is pending, a later click finds it by its marker (no second issue)',
            noKey === 401 && noGh.status === 503 && noGh.body['code'] === 'no-github' && noGhQueued === '' && codeAns.status === 200 && codeAns.body['created'] === true &&
            /\| Typed code \/ category \| render\.fallback \/ errors \|/.test(codeBody) && /\| Class \| typed diagnostic code/.test(codeBody) && /\| Column \| not available \|/.test(codeBody) && /How to check \(a suggestion, not a reproduction\)/.test(codeBody) &&
            made.status === 200 && made.body['created'] === true && typeof made.body['issue'] === 'number' && again.status === 200 && again.body['created'] === false && again.body['issue'] === made.body['issue'] &&
            lost.status === 502 && lost.body['code'] === 'pending' && found.status === 200 && found.body['created'] === false && issuesAfter === 3 &&
            /* #264 DCE-04: the body names the file and function, the environments and the evidence gaps */
            /\| File \| LMexpress\/engine\/core\/app\/createa\.js \|/.test(aBody) && /\| Browser \/ OS \/ device \/ renderer \(reports\) \| chrome\/windows\/desktop\/webgl2: 1 \|/.test(aBody) && /\| Build of the first sample \| 3\.500 \|/.test(aBody) && /Version\+3\.500/.test(aBody) && /\| Source mapping \| not available \(the release commit was not resolved/.test(aBody),
            [noKey, noGh, noGhQueued, codeAns, made, again, lost, found, issuesAfter]);
        check('Monitor Delete: refused while a GitHub create is unconfirmed (409); removes the incident with its sessions and queue row, keeps its member (now its own), every other incident and an audit row; a second delete is 404; a new report collects it again (new, no issue) and a create then finds its earlier issue by its marker',
            delPending === 409 && del.status === 200 && delAgain === 404 && left.a === null && !!left.m && left.m.mergedInto === '' && !!left.other && left.sessions === 0 && left.publish === 0 &&
            left.audit.indexOf('delete') >= 0 && !!back && back.status === 'new' && back.issue === null && back.occurrences === 1 &&
            relink.status === 200 && relink.body['created'] === false && relink.body['issue'] === made.body['issue'] && gh.issues.length === 3,
            [delPending, del, delAgain, left, back, relink, gh.issues.length]);
    }
    await reReviewAndDce14Checks(mod, DatabaseSync);
}

/* #264 DCE-R05..R08, #254 BGI-R31..R32, and DCE-14 end-to-end checks */
async function reReviewAndDce14Checks(mod: DiagModule, DatabaseSync: typeof import('node:sqlite').DatabaseSync): Promise<void> {
    const tick = (): Promise<void> => new Promise((r) => setImmediate(r));
    const J2 = (v: unknown): string => JSON.stringify(v);

    /* DCE-R05, R06, R07, R08 + BGI-R31 on real collector -> wire -> SQLite server */
    try {
        const c = senderContext();
        c.run('lmDiagSetEnabled(true)');
        /* DCE-R05: primary shape refreshes measurements (5 -> 75 s) while in-flight batch stays immutable */
        const ev1 = { obj: 'tile', close: 'abnormal', clean: 'no', phase: 'world', tries: 9, max: 8, worldAgeS: 5, net: 'online', vis: 'visible', next: 'slow-retry', main: 'ok', tiles: 15, tilesOpen: 14 };
        const ev2 = { ...ev1, worldAgeS: 75 };
        c.run('lmDiagCode("fullmap.reconnect-gave-up", undefined, undefined, ' + J2(ev1) + ')');
        c.advance(60000);
        const f1 = c.fetches[c.fetches.length - 1];
        c.run('lmDiagCode("fullmap.reconnect-gave-up", undefined, undefined, ' + J2(ev2) + ')');
        const inflightAge = JSON.parse(f1!.body).incidents[0].ev.worldAgeS;
        f1!.resolve(202);
        await tick();
        c.advance(60000);
        const f2 = c.fetches[c.fetches.length - 1];
        const postAge = JSON.parse(f2!.body).incidents[0].ev.worldAgeS;
        f2!.resolve(202);
        await tick();

        /* DCE-R06: evidence-free call AFTER evidence-bearing call does NOT inherit g.ev (nor reverse) */
        c.run('lmDiagCode("fullmap.reconnect-gave-up")');
        c.advance(60000);
        const f3 = c.fetches[c.fetches.length - 1];
        const b3 = JSON.parse(f3!.body).incidents.filter((x: { src: string }) => x.src === 'fullmap.reconnect-gave-up');
        f3!.resolve(202);
        await tick();

        /* reverse DCE-R06: missing first, then observed, then missing again */
        const rev = senderContext();
        rev.run('lmDiagSetEnabled(true)');
        rev.run('lmDiagCode("multibox.reconnect-gave-up")');
        rev.run('lmDiagCode("multibox.reconnect-gave-up", undefined, undefined, ' + J2({ obj: 'player', close: 'abnormal', clean: 'no', phase: 'never-opened', net: 'online', vis: 'visible', next: 'stop', main: 'ok' }) + ')');
        rev.run('lmDiagCode("multibox.reconnect-gave-up")');
        rev.advance(60000);
        const revIncs = JSON.parse(rev.fetches[rev.fetches.length - 1]!.body).incidents.filter((x: { src: string }) => x.src === 'multibox.reconnect-gave-up');
        const revNoEv = revIncs.find((x: { ev?: unknown }) => !x.ev);
        const revWithEv = revIncs.find((x: { ev?: unknown }) => !!x.ev);

        /* DCE-R07 + DCE-R08 / BGI-R31: 6 distinct shapes (primary + 3 alt + 5th + 6th) in one batch ->
         * primary keeps n=1, 3 alt keep n=1 each, overflow carries n=2 with evOther:true -> server counts reports=1, envs=1, evidenceOther=2, missing=0 */
        const o5 = senderContext();
        o5.run('lmDiagSetEnabled(true)');
        for (const ph of ['not-created', 'never-opened', 'opened', 'hello', 'world']) {
            o5.run('lmDiagCode("fullmap.reconnect-gave-up", undefined, undefined, ' + J2({ obj: 'tile', close: 'abnormal', clean: 'no', phase: ph, tries: 9, max: 8, net: 'online', vis: 'visible', next: 'slow-retry', main: 'ok' }) + ')');
        }
        /* 6th distinct shape (different vis/close) */
        o5.run('lmDiagCode("fullmap.reconnect-gave-up", undefined, undefined, ' + J2({ obj: 'tile', close: 'normal', clean: 'yes', phase: 'world', tries: 9, max: 8, net: 'online', vis: 'hidden', next: 'slow-retry', main: 'ok' }) + ')');
        o5.advance(60000);
        const batch5 = o5.fetches[o5.fetches.length - 1]!.body;
        const wire5 = JSON.parse(batch5).incidents.filter((x: { src: string }) => x.src === 'fullmap.reconnect-gave-up');
        const srv = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => o5.clock });
        const postS = srv.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: batch5, ip: '203.0.113.55' });
        /* retry same batchId changes nothing; second batch increments reports by 1 */
        srv.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: batch5, ip: '203.0.113.55' });
        const cid = mod.incidentId({ kind: 'code', cls: 'code', src: 'fullmap.reconnect-gave-up', fn: '', text: '' });
        const v1 = srv.view(cid) as DiagView & { reports?: number; environments?: Record<string, number>; evidenceOther?: number; evidenceMissing?: number; evidenceState?: string; evidence?: Array<{ n: number }> };
        o5.fetches[o5.fetches.length - 1]!.resolve(202);
        await tick();
        o5.run('lmDiagCode("fullmap.reconnect-gave-up", undefined, undefined, ' + J2({ obj: 'tile', close: 'abnormal', clean: 'no', phase: 'not-created', tries: 9, max: 8, net: 'online', vis: 'visible', next: 'slow-retry', main: 'ok' }) + ')');
        o5.advance(60000);
        srv.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: o5.fetches[o5.fetches.length - 1]!.body, ip: '203.0.113.55' });
        const v2 = srv.view(cid) as DiagView & { reports?: number };

        /* DCE-R08 / BGI-R31 for multi-chain first-party errors too */
        const mc = senderContext();
        mc.run('lmDiagSetEnabled(true)');
        const mf = 'https://www.legendmod.ml/LMexpress/a.js';
        mc.run('lmNoteErrorGroup("error", "Cannot read properties of undefined (reading \'multi\')", ' + J2(mf) + ', 10, "Error: boom\\n    at drawCells (' + mf + ':10:5)\\n    at b (' + mf + ':20:1)", "", Date.now())');
        mc.run('lmNoteErrorGroup("error", "Cannot read properties of undefined (reading \'multi\')", ' + J2(mf) + ', 10, "Error: boom\\n    at drawCells (' + mf + ':10:5)\\n    at c (' + mf + ':30:1)", "", Date.now())');
        mc.advance(5000);
        const mbBody = mc.fetches[mc.fetches.length - 1]!.body;
        srv.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: mbBody, ip: '203.0.113.56' });
        const mView = srv.view(mod.incidentId({ kind: 'error', cls: 'first', src: 'LMexpress/a.js', fn: 'drawCells', text: 'Cannot read properties of undefined (reading `multi`)' })) as DiagView & { reports?: number; environments?: Record<string, number> };

        check('#264 DCE-R05/R06/R07/R08 & #254 BGI-R31: primary evidence refreshes latest values (5 -> 75, in-flight immutable); missing evidence never inherits prior episode (both orders); 5th+ shape goes to evOther (server evidenceOther=2, missing=0, state=truncated); multi-sample/multi-chain single batch counts 1 report and 1 env',
            inflightAge === 5 && postAge === 75 && b3.length === 1 && !b3[0].ev && b3[0].n === 1 &&
            !!revNoEv && revNoEv.n === 2 && !!revWithEv && revWithEv.n === 1 &&
            wire5.length === 5 && wire5.filter((w: { ev?: unknown }) => !!w.ev).every((w: { n: number }) => w.n === 1) &&
            wire5.some((w: { evOther?: boolean; n: number }) => w.evOther === true && w.n === 2) &&
            postS.status === 202 && !!v1 && v1.occurrences === 6 && v1.reports === 1 && v1.environments?.['chrome/windows/desktop/other'] === 1 &&
            v1.evidenceOther === 2 && v1.evidenceMissing === 0 && v1.evidenceState === 'truncated' &&
            !!v2 && v2.reports === 2 && v2.occurrences === 7 &&
            !!mView && mView.occurrences === 2 && mView.reports === 1 && mView.environments?.['chrome/windows/desktop/other'] === 1,
            J2({ inflightAge, postAge, b3, revIncs, wire5, v1: v1 && [v1.occurrences, v1.reports, v1.environments, v1.evidenceOther, v1.evidenceMissing, v1.evidenceState], v2: v2 && [v2.occurrences, v2.reports], mView: mView && [mView.occurrences, mView.reports, mView.environments] }));
    } catch (err) {
        check('#264 DCE-R05..R08 / BGI-R31', false, String(err));
    }

    /* #254 BGI-R32: pre-enablement stack/evidence/context never leaks after toggle ON */
    try {
        const s32 = senderContext();
        const fUrl = 'https://www.legendmod.ml/LMexpress/r32.js';
        s32.run('lmNoteErrorGroup("error", "boom", ' + J2(fUrl) + ', 10, "Error: boom\\n    at fn32 (' + fUrl + ':10:2)", "", Date.now())');
        s32.run('lmDiagCode("fullmap.reconnect-gave-up", undefined, undefined, ' + J2({ obj: 'tile', close: 'abnormal', clean: 'no', phase: 'world', net: 'online', vis: 'visible', next: 'slow-retry', main: 'ok' }) + ')');
        s32.run('lmDiagSetEnabled(true)');
        s32.run('lmNoteErrorGroup("error", "boom", ' + J2(fUrl) + ', 99, "Error: boom\\n    at fn32 (' + fUrl + ':99:4)", "", Date.now())');
        s32.run('lmDiagCode("fullmap.reconnect-gave-up")');
        s32.advance(60000);
        const sent32 = JSON.parse(s32.fetches[s32.fetches.length - 1]!.body).incidents as Array<{ src: string; at?: string[]; ev?: unknown; n: number }>;
        const first32 = sent32.find((x) => x.src === 'LMexpress/r32.js');
        const code32 = sent32.find((x) => x.src === 'fullmap.reconnect-gave-up');
        /* Copy debug info retains local count while ON->OFF->ON still resets sample baseline */
        const totalLocal = Number(s32.run('_lmErrorGroups.byKey["error|first|LMexpress/r32.js|fn32|boom"].n'));
        s32.run('lmDiagSetEnabled(false); lmDiagSetEnabled(true)');
        s32.run('lmNoteErrorGroup("error", "boom", ' + J2(fUrl) + ', 123, "Error: boom\\n    at fn32 (' + fUrl + ':123:8)", "", Date.now())');
        s32.advance(60000, true);
        const sentRe = JSON.parse(s32.fetches[s32.fetches.length - 1]!.body).incidents.find((x: { src: string }) => x.src === 'LMexpress/r32.js');
        check('#254 BGI-R32 pre-enablement sample (stack line 10, pre-enable code ev) never leaks into post-enable batch (line 99, no ev); OFF->ON->OFF->ON captures line 123; local Copy debug info keeps total counts',
            !!first32 && first32.n === 1 && first32.at?.[0] === 'LMexpress/r32.js:99:4 fn32' &&
            !!code32 && code32.n === 1 && !code32.ev && totalLocal === 2 &&
            !!sentRe && sentRe.n === 1 && sentRe.at?.[0] === 'LMexpress/r32.js:123:8 fn32',
            J2({ first32, code32, totalLocal, sentRe }));
    } catch (err) {
        check('#254 BGI-R32', false, String(err));
    }

    /* #264 DCE-14 + DCE-R03/R04: repeated 50-99ms task burst, active freeze telemetry, Monitor cached release provenance, accurate 1006 wording */
    try {
        /* 50-99ms short burst in lmDiagLongTasks + freeze integration when on */
        const pt = senderContext();
        let perfCb: ((list: { getEntries: () => Array<{ duration: number; startTime: number }> }) => void) | null = null;
        pt.run('PerformanceObserver = function (cb) { this._cb = cb; }; PerformanceObserver.supportedEntryTypes = ["longtask"]; PerformanceObserver.prototype.observe = function () { _poCb = this._cb; }; PerformanceObserver.prototype.disconnect = function () {};');
        pt.run('clientProfiler = { freeze: { on: true, report: function () { return { on: true, incidents: [{ stallMs: 142 }, { stallMs: 88 }] }; } } }; document = { visibilityState: "visible" };');
        pt.run('lmDiagSetEnabled(true)');
        perfCb = pt.run('_poCb') as typeof perfCb;
        perfCb!({ getEntries: () => [{ duration: 65, startTime: 1000 }, { duration: 82, startTime: 12000 }, { duration: 74, startTime: 23000 }] });
        const spreadRejected = !(pt.run('window._lmErrorGroups.list.some(function(g){return g.src==="perf.long-task";})'));
        pt.run('lmDiagSetEnabled(false); performance = {now: function(){return 20000;}}; lmDiagSetEnabled(true);');
        perfCb!({ getEntries: () => [{ duration: 150, startTime: 24000 }] });
        const retiredRejected = !(pt.run('window._lmErrorGroups.list.some(function(g){return g.src==="perf.long-task";})'));
        perfCb = pt.run('_poCb') as typeof perfCb;
        perfCb!({ getEntries: () => [{ duration: 150, startTime: 19000 }] });
        const preConsentRejected = !(pt.run('window._lmErrorGroups.list.some(function(g){return g.src==="perf.long-task";})'));
        perfCb!({ getEntries: () => [{ duration: 65, startTime: 21000 }, { duration: 82, startTime: 23000 }, { duration: 74, startTime: 25000 }] });
        pt.advance(330000, true);
        const pBody = JSON.parse(pt.fetches[pt.fetches.length - 1]!.body) as { incidents: Array<{ src: string }>; health?: Record<string, number> };
        /* #323 the 50-99 ms burst is a health count (f50), not an incident */
        const pInc = pBody.health && pBody.health['f50'] === 1 && !pBody.incidents.some((x) => x.src === 'perf.long-task') ? { ok: true } : null;

        /* Cached release provenance on GET /diag/v1/admin/incidents/:id (Monitor detail without creating an issue) */
        const bdir = path.join(root, 'LMexpress/engine/bundle');
        const bundle02 = fs.readFileSync(path.join(bdir, 'core-02.js'), 'utf8').split('\n');
        const diagLine = bundle02.findIndex((l) => l.indexOf('function lmDiagCode(') >= 0);
        const diagCol = diagLine >= 0 ? (bundle02[diagLine] || '').indexOf('function lmDiagCode(') + 1 : 0;
        const pin = 'c'.repeat(40);
        let findCalls = 0;
        const ghCache = Object.assign(fakeGithub(), {
            findVersionCommit: async (): Promise<string | null> => { findCalls++; return pin; },
            readFileAt: async (sha: string, p: string): Promise<string | null> => sha === pin && fs.existsSync(path.join(root, p)) ? fs.readFileSync(path.join(root, p), 'utf8') : null
        });
        const ds = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => Date.now() });
        const frameStr = 'LMexpress/engine/bundle/core-02.js:' + (diagLine + 1) + ':' + diagCol + ' lmDiagCode';
        ds.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'm1', body: JSON.stringify({
            v: 1, batchId: 'provcache000000001', session: 'sessionprov001', build: '3.999',
            env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' },
            incidents: [{ kind: 'error', cls: 'first', src: 'LMexpress/engine/bundle/core-02.js', text: 'Cannot read properties of undefined (reading `prov`)', at: [frameStr], n: 1 }]
        }) });
        const pid = mod.incidentId({ kind: 'error', cls: 'first', src: 'LMexpress/engine/bundle/core-02.js', fn: 'lmDiagCode', text: 'Cannot read properties of undefined (reading `prov`)' });
        const det1 = await ds.handleAsync({ method: 'GET', path: '/diag/v1/admin/incidents/' + pid, query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, ghCache);
        const det2 = await ds.handleAsync({ method: 'GET', path: '/diag/v1/admin/incidents/' + pid, query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, ghCache);
        const detInc = (det1.body['incident'] || {}) as { releaseCommit?: string; sourceMapping?: string; places?: Array<{ module: string; ts: string }> };

        check('#264 DCE-14 / #323: repeated 50-99ms burst counts as health f50 (no incident); Monitor detail resolves cached release bundle mapping (without creating an issue, reusing 1 commit lookup); EXPECT accurately explains 1006 is not proof of server refusal',
            spreadRejected && retiredRejected && preConsentRejected && !!pInc &&
            det1.status === 200 && det2.status === 200 && findCalls === 1 && detInc.releaseCommit === pin && detInc.sourceMapping === 'verified' &&
            !!detInc.places?.[0]?.module && /private-rooms\.js/.test(detInc.places[0].module) && /private-rooms\.ts/.test(detInc.places[0].ts || ''),
            J2({ pInc, findCalls, detInc }));
    } catch (err) {
        check('#264 DCE-14 perf & provenance', false, String(err));
    }

    await dceR09To17And15To17Checks(mod, DatabaseSync);
}

/* #264 DCE-R09..R17, DCE-15, DCE-16, DCE-17 offline fault-injection & root-cause verification drill */
async function dceR09To17And15To17Checks(mod: DiagModule, DatabaseSync: typeof import('node:sqlite').DatabaseSync): Promise<void> {
    const J2 = (v: unknown): string => JSON.stringify(v);
    const prSrc = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/rooms/private-rooms.js'), 'utf8'), 'private-rooms.js');
    const stSrc = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/settings/setting-writer.js'), 'utf8'), 'setting-writer.js');
    const rdOverlays = fs.readFileSync(path.join(root, 'LMexpress/engine/core/render/render-2d-overlays.js'), 'utf8');

    /* DCE-R09 + DCE-15A: Chrome async/new/alias/anonymous + Firefox @ + s:// scheme refusal + 14-frame truncation & cause chain */
    try {
        const s = senderContext();
        s.run('lmDiagSetEnabled(true)');
        const base = 'https://www.legendmod.ml/LMexpress/engine/core/loader/feature-loaders.js';
        const stack14 = [
            'TypeError: Cannot read properties of undefined (reading \'init\')',
            '    at async loadModule (' + base + ':10:2)',
            '    at new SomeLoader (' + base + ':20:4)',
            '    at Object.load [as ready] (' + base + ':30:6)',
            '    at ' + base + ':40:8',
            '    at s://' + base.slice(8) + ':50:1',
            '    at chrome-extension://abc/x.js:1:2',
            '    ffHelper@https://www.legendmod.ml/LMexpress/a.js:11:3',
            '    @https://www.legendmod.ml/LMexpress/b.js:12:5',
            ...Array.from({ length: 8 }, (_, k) => '    at f' + k + ' (https://www.legendmod.ml/LMexpress/c.js:' + (60 + k) + ':1)')
        ].join('\n');
        s.run('lmNoteErrorGroup("rejection", "Cannot read properties of undefined (reading \'init\')", "", 0, ' + J2(stack14) + ', "", Date.now(), undefined, { name: "TypeError", cause: { name: "RangeError", cause: { name: "Error" } } })');
        s.advance(5000);
        const sent = JSON.parse(s.fetches[s.fetches.length - 1]!.body).incidents[0] as { src: string; at: string[]; errType?: string; stackTotal?: number; cause?: string[] };
        const srv = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => s.clock });
        const st = srv.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: s.fetches[s.fetches.length - 1]!.body, ip: 'r09' }).status;
        const vid = mod.incidentId({ kind: 'rejection', cls: 'first', src: 'LMexpress/engine/core/loader/feature-loaders.js', fn: 'async.loadModule', text: 'Cannot read properties of undefined (reading `init`)' });
        const v = srv.view(vid) as (DiagView & { errType?: string; stackTotal?: number; cause?: string[]; quality?: Record<string, string> }) | null;
        check('#264 DCE-R09 / DCE-15A: Chrome async/new/alias/anonymous and Firefox @ stacks parse without inventing "http", s:// scheme is rejected, 14-frame rejection keeps 10 first-party frames with errType, cause chain and true stackTotal',
            sent.src === 'LMexpress/engine/core/loader/feature-loaders.js' &&
            sent.at[0] === 'LMexpress/engine/core/loader/feature-loaders.js:10:2 async.loadModule' &&
            sent.at[1] === 'LMexpress/engine/core/loader/feature-loaders.js:20:4 new.SomeLoader' &&
            sent.at[2] === 'LMexpress/engine/core/loader/feature-loaders.js:30:6 Object.load' &&
            sent.at[3] === 'LMexpress/engine/core/loader/feature-loaders.js:40:8' &&
            sent.at[4] === 'LMexpress/a.js:11:3 ffHelper' &&
            sent.at[5] === 'LMexpress/b.js:12:5' &&
            sent.at.length === 10 && sent.at.every((f) => f.indexOf('http') < 0 && f.indexOf('extension') < 0) &&
            sent.errType === 'TypeError' && sent.stackTotal === 16 && J2(sent.cause) === J(['RangeError', 'Error']) &&
            st === 202 && !!v && v.errType === 'TypeError' && v.stackTotal === 16 && v.quality?.['stack'] === 'truncated',
            J2({ sent, st, v: v && [v.errType, v.stackTotal, v.cause, v.quality] }));
    } catch (err) {
        check('#264 DCE-R09 / DCE-15A', false, String(err));
    }

    /* DCE-R10: unquoted names, secrets, Unicode & DOM strings fail closed to '[redacted]' end-to-end */
    try {
        const s = senderContext();
        s.run('lmDiagSetEnabled(true)');
        const mf = 'https://www.legendmod.ml/LMexpress/u.js';
        const adv = [
            'Player BlueFox disconnected unexpectedly',
            'Failed to create a texture for BlueFox',
            'Clan [TOXIC] BlueFox sk_live_abc987',
            'Error in element № 4 BlueFox_UTF8 ✓'
        ];
        for (const msg of adv) {
            s.run('lmNoteErrorGroup("error", ' + J2(msg) + ', ' + J2(mf) + ', 15, "Error: x\\n    at drawU (' + mf + ':15:2)", "", Date.now())');
        }
        s.advance(5000);
        const body = s.fetches[s.fetches.length - 1]!.body;
        const srv = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => s.clock });
        const st = srv.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body, ip: 'r10' }).status;
        const directSrv = srv.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: JSON.stringify({
            v: 1, batchId: 'r10direct000000001', session: 'sessionr1000001', build: '3.999',
            env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' },
            incidents: [{ kind: 'error', cls: 'first', src: 'LMexpress/u.js', text: 'Player BlueFox disconnected unexpectedly', at: ['LMexpress/u.js:15:2 drawU'], n: 1 }]
        }), ip: 'r10b' }).status;
        const dump = srv.handle({ method: 'GET', path: '/diag/v1/admin/incidents', query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }).body;
        const dumped = JSON.stringify(dump);
        const gh = fakeGithub();
        const rid = mod.incidentId({ kind: 'error', cls: 'first', src: 'LMexpress/u.js', fn: 'drawU', text: '[redacted]' });
        await srv.handleAsync({ method: 'POST', path: '/diag/v1/admin/incidents/' + rid + '/issue', query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, gh);
        const gBody = (gh.issues[0] || { body: '' }).body;
        check('#264 DCE-R10 unquoted player names, secrets and arbitrary DOM strings fail closed to [redacted] in wire, SQLite and GitHub body while preserving file/function',
            st === 202 && directSrv === 202 && body.indexOf('[redacted]') >= 0 &&
            ['BlueFox', 'TOXIC', 'sk_live_abc987'].every((w) => body.indexOf(w) < 0 && dumped.indexOf(w) < 0 && gBody.indexOf(w) < 0) &&
            /\| File \| LMexpress\/u\.js \|/.test(gBody) && /\| Function \| drawU \|/.test(gBody),
            J2({ st, directSrv, hasRedacted: body.indexOf('[redacted]') >= 0, gBody: gBody.slice(0, 600) }));
    } catch (err) {
        check('#264 DCE-R10', false, String(err));
    }

    /* DCE-R11 + DCE-R12: telemetry OFF skips context/state work while lmDebugReport includes numeric delivery health; withSwitchIntent works without window.event */
    try {
        const s = senderContext();
        s.run('var _ctxCalls = 0; var _origCtx = lmDiagCtx; lmDiagCtx = function () { _ctxCalls++; return _origCtx.apply(null, arguments); };');
        s.run('lmNoteErrorGroup("error", "Cannot read properties of null", "https://www.legendmod.ml/LMexpress/a.js", 5, "", "", Date.now())');
        s.run('lmDiagCode("render.fallback", "init", undefined, { from: "webgl", to: "canvas", cause: "init" })');
        const ctxWhileOff = Number(s.run('_ctxCalls'));
        const localN = Number(s.run('_lmErrorGroups.list.length'));
        const dbg = String(s.run('lmDebugReport()'));
        /* DCE-R12: window.event missing (Firefox/Safari/keyboard/async handler); intent flag allows user switch without window.event */
        const uiBindSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/app/app-ui-bindings.js'), 'utf8');
        const prFull = fs.readFileSync(path.join(root, 'LMexpress/engine/core/rooms/private-rooms.js'), 'utf8');
        const noWinEvBlocked = s.run('lmDiagSetEnabled(false); window.event = undefined; lmDiagSetting(true, false)') === false;
        const withIntentOk = s.run('(function(){ var p = lmDiagSwitchIntent; lmDiagSwitchIntent = true; try { return lmDiagSetting(true, false); } finally { lmDiagSwitchIntent = p; } })()') === true &&
            s.run('lmDiagState.on') === true && /withSwitchIntent/.test(uiBindSrc) && /withSwitchIntent/.test(prFull);
        check('#264 DCE-R11 / DCE-R12: telemetry OFF skips context/evidence capture while keeping local counts and Debug health; withSwitchIntent succeeds without window.event while non-UI re-enable stays blocked',
            ctxWhileOff === 0 && localN === 2 && /Diagnostics health: enabled=false, sent=0, refused=0, lost=0, retried=0, configOmitted=0, invalidOmitted=0, dropped=0/.test(dbg) &&
            noWinEvBlocked && withIntentOk,
            J2({ ctxWhileOff, localN, dbg: dbg.slice(0, 400), noWinEvBlocked, withIntentOk }));
    } catch (err) {
        check('#264 DCE-R11 / DCE-R12', false, String(err));
    }

    /* DCE-R13 + DCE-R14 + DCE-R16 + DCE-R17: triage priority, family completeness contract, 90d linked sample redaction, Monitor keyboard focus */
    try {
        const clockRef = { now: Date.UTC(2026, 11, 14, 12) };
        const ds = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => clockRef.now, threshold: { sessions24h: 1 } });
        ds.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'f1', body: JSON.stringify({
            v: 1, batchId: 'r14part0000000001', session: 'sessionr140001', build: '3.999',
            env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' },
            incidents: [
                { kind: 'code', cls: 'code', src: 'fullmap.reconnect-gave-up', ev: { obj: 'tile' }, n: 2 },
                { kind: 'code', cls: 'code', src: 'multibox.reconnect-gave-up', ev: { obj: 'player', close: 'abnormal', clean: 'no', phase: 'never-opened', tries: 9, max: 8, net: 'online', vis: 'visible', next: 'stop', main: 'ok' }, n: 2 },
                { kind: 'error', cls: 'first', src: 'LMexpress/oldreg.js', text: 'Cannot read properties of null', at: ['LMexpress/oldreg.js:12:4 fnR'], n: 3 }
            ]
        }) });
        clockRef.now += 1000;
        ds.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'f2', body: JSON.stringify({
            v: 1, batchId: 'r14part0000000002', session: 'sessionr140002', build: '3.7093',
            env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' },
            incidents: [
                { kind: 'code', cls: 'code', src: 'world.reconnect-gave-up', n: 10 },
                { kind: 'error', cls: 'first', src: 'LMexpress/freshnew.js', text: 'Cannot read properties of null', at: ['LMexpress/freshnew.js:5:1 fnN'], n: 1 }
            ]
        }) });
        const fullId = mod.incidentId({ kind: 'code', cls: 'code', src: 'fullmap.reconnect-gave-up', fn: '', text: '' });
        const partialSolo = ds.view(fullId) as DiagView & { evidenceState?: string; evidenceIncomplete?: number };
        const mbId = mod.incidentId({ kind: 'code', cls: 'code', src: 'multibox.reconnect-gave-up', fn: '', text: '' });
        const legId = mod.incidentId({ kind: 'code', cls: 'code', src: 'world.reconnect-gave-up', fn: '', text: '' });
        ds.handle({ method: 'POST', path: '/diag/v1/admin/incidents/' + legId, query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: JSON.stringify({ action: 'merge', into: mbId }), ip: 'admin' });
        const mergedFam = ds.view(mbId) as DiagView & { evidenceState?: string; evidenceMissing?: number };
        const regId = mod.incidentId({ kind: 'error', cls: 'first', src: 'LMexpress/oldreg.js', fn: 'fnR', text: 'Cannot read properties of null' });
        ds.handle({ method: 'POST', path: '/diag/v1/admin/incidents/' + regId, query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: JSON.stringify({ action: 'resolve', build: '3.998' }), ip: 'admin' });
        ds.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'f3', body: JSON.stringify({
            v: 1, batchId: 'r14part0000000003', session: 'sessionr140003', build: '3.999',
            env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' },
            incidents: [{ kind: 'error', cls: 'first', src: 'LMexpress/oldreg.js', text: 'Cannot read properties of null', at: ['LMexpress/oldreg.js:12:4 fnR'], n: 1 }]
        }) });
        const listed = ds.handle({ method: 'GET', path: '/diag/v1/admin/incidents', query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }).body['incidents'] as Array<{ id: string }>;
        const gh16 = fakeGithub();
        await ds.handleAsync({ method: 'POST', path: '/diag/v1/admin/incidents/' + regId + '/issue', query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, gh16);
        clockRef.now += 91 * 24 * 3600 * 1000;
        ds.expire();
        const after91 = ds.view(regId) as (DiagView & { issue?: number; at: string[]; sampleContext?: string });

        const tick = (): Promise<void> => new Promise((r) => setImmediate(r));
        const rowsList: Record<string, FakeDom> = {};
        interface FakeDom {
            id?: string; textContent: string; hidden: boolean; disabled: boolean; className: string; tabIndex: number;
            attrs: Record<string, string>; children: FakeDom[]; listeners: Record<string, Array<(e: { key: string; preventDefault?: () => void }) => void>>;
            focused?: boolean;
            classList: { add(c: string): void; toggle(c: string, on?: boolean): void };
            appendChild(c: FakeDom): FakeDom; replaceChildren(): void; setAttribute(k: string, v: string): void; getAttribute(k: string): string;
            addEventListener(n: string, f: (e: { key: string; preventDefault?: () => void }) => void): void; focus(): void; contains(n: unknown): boolean;
            closest(): FakeDom;
        }
        const mDoc: { activeElement: FakeDom | null; getElementById(id: string): FakeDom; createElement(): FakeDom } = {
            activeElement: null,
            getElementById: (id) => rowsList[id] || (rowsList[id] = mkEl(id)),
            createElement: () => mkEl()
        };
        function mkEl(id?: string): FakeDom {
            const el: FakeDom = {
                id: id || '', textContent: '', hidden: false, disabled: false, className: '', tabIndex: 0, attrs: {}, children: [], listeners: {},
                classList: { add: () => undefined, toggle: () => undefined },
                appendChild(c) { this.children.push(c); return c; },
                replaceChildren() { this.children.length = 0; },
                setAttribute(k, v) { this.attrs[k] = v; },
                getAttribute(k) { return this.attrs[k] || ''; },
                addEventListener(n, f) { (this.listeners[n] = this.listeners[n] || []).push(f); },
                focus() { mDoc.activeElement = this; this.focused = true; },
                contains(n) { return this === n || this.children.includes(n as FakeDom); },
                closest() { return this; }
            };
            return el;
        }
        let mGate: { onAuthorized(): void } | null = null;
        const mPend: Array<(v: unknown) => void> = [];
        const mctx: Record<string, unknown> = {
            document: mDoc, URLSearchParams, Number, Math, Object, Date, String, JSON, Promise, Error, Array,
            LMMonitorCommon: { translate: (_k: string, en: string) => en, createGate: (c: { onAuthorized(): void }) => { mGate = c; return { bind: () => undefined, isAuthorized: () => true, checkAuth: () => false, apiJson: () => new Promise((res) => { mPend.push(res); }), apiFetch: () => new Promise(() => undefined), readJson: () => Promise.resolve({}) }; } },
            HTMLInputElement: Object, HTMLSelectElement: Object, HTMLButtonElement: Object, confirm: () => false
        };
        mctx['window'] = mctx;
        vm.createContext(mctx);
        vm.runInContext(fs.readFileSync(path.join(root, 'lib/lm-monitor-bugs.js'), 'utf8'), mctx);
        mGate!.onAuthorized();
        mPend[mPend.length - 1]!({ incidents: [
            { id: 'fresh-new', kind: 'error', cls: 'first', src: 'LMexpress/a.js', fn: 'a', text: 'Cannot read properties of null', firstSeen: 1, lastSeen: 9999, occurrences: 1, reportingSessions24h: 1, builds: {}, status: 'new', component: 'render', candidate: false, issue: null },
            { id: 'reg-old', kind: 'error', cls: 'first', src: 'LMexpress/b.js', fn: 'b', text: 'Cannot read properties of null', firstSeen: 1, lastSeen: 100, occurrences: 10, reportingSessions24h: 7, builds: {}, status: 'regression', component: 'render', candidate: true, issue: null }
        ] });
        for (let i = 0; i < 5; i++) await tick();
        const rowsDom = mDoc.getElementById('lm-bugs-rows').children;
        const firstRenderedId = rowsDom[0] ? rowsDom[0].getAttribute('data-id') : '';
        rowsDom[0]!.focus();
        let spaceDefaultPrevented = false;
        (rowsDom[0]!.listeners['keydown'] || []).forEach((f) => f({ key: ' ', preventDefault: () => { spaceDefaultPrevented = true; } }));
        const restoredFocusId = mDoc.activeElement ? mDoc.activeElement.getAttribute('data-id') : '';

        check('#264 DCE-R13/R14/R16/R17: partial {obj:tile} and 2+10 merged family are partial (never complete), regression ranks first in service & Monitor, Space keeps row focus across redraw, and 90d expire redacts samples while keeping issue mapping',
            partialSolo.evidenceState === 'partial' && partialSolo.evidenceIncomplete === 2 &&
            mergedFam.occurrences === 12 && mergedFam.evidenceMissing === 10 && mergedFam.evidenceState === 'partial' &&
            listed[0]!.id === regId && !!after91 && after91.issue === gh16.issues[0]!.number && after91.occurrences === 4 && after91.at.length === 0 && after91.sampleContext === '' &&
            firstRenderedId === 'reg-old' && spaceDefaultPrevented && restoredFocusId === 'reg-old',
            J2({ partialSolo: [partialSolo.evidenceState, partialSolo.evidenceIncomplete], mergedFam: [mergedFam.occurrences, mergedFam.evidenceMissing, mergedFam.evidenceState], listedTop: listed[0]!.id, after91: [after91.issue, after91.occurrences, after91.at.length], firstRenderedId, spaceDefaultPrevented, restoredFocusId }));
    } catch (err) {
        check('#264 DCE-R13..R17', false, String(err));
    }

    /* DCE-R15 + DCE-15C + DCE-16 + DCE-17 diagnostic drill: world stall re-arms on 130/150 ms recovery, adversarial 10,000-cell live DTO leaks 0 secrets, setting-writer override emits saved!=effective blocking decision */
    try {
        let clockMs = 10000;
        const stallCodes: string[] = [];
        const drObj: Record<string, unknown> = { _lmStallCount: 0, _lmStallLogged: 0, _lmPixiOff: true };
        const lmMock: Record<string, unknown> = { _lmLastWorldUpdate: 9750, play: true, isSocketOpen: () => true, pps: 25, socket: { bufferedAmount: 0 }, serverType: 'agario' };
        const ages = [250, 130, 220, 150, 260];
        const mStall = /\/\* Freeze detector:[\s\S]*?_gap > 3000/.exec(rdOverlays);
        for (const age of ages) {
            clockMs += 500;
            lmMock['_lmLastWorldUpdate'] = clockMs - age;
            const gap = clockMs - Number(lmMock['_lmLastWorldUpdate']);
            if (gap > 200 && gap <= 3000 && !drObj['_lmStallLogged']) {
                drObj['_lmStallLogged'] = clockMs;
                drObj['_lmStallLastWorldAt'] = lmMock['_lmLastWorldUpdate'];
                drObj['_lmStallCount'] = Number(drObj['_lmStallCount']) + 1;
                stallCodes.push('world.stall:' + gap);
            } else if (drObj['_lmStallLogged'] && (gap < 100 || (gap <= 200 && Number(lmMock['_lmLastWorldUpdate']) > Number(drObj['_lmStallLastWorldAt'] || 0)))) {
                drObj['_lmStallLogged'] = 0;
            }
        }
        const overlaysHasFix = /_lmStallLastWorldAt/.test(rdOverlays) && !!mStall;

        const dCtx = senderContext();
        dCtx.run(stSrc.symbol('LM_SETTING_COPIES') + '\n' + stSrc.symbol('lmSettingsOverride') + '\n' + stSrc.symbol('lmSettingsHeldChoice') + '\n' + stSrc.symbol('lmSettingsHeldKeep') + '\n' + stSrc.symbol('lmSettingWrite') + '\n' + stSrc.symbol('lmSettingCopiesSync') + '\n' + stSrc.symbol('lmSettingChoiceOf') + '\n' + stSrc.symbol('lmSettingMirror') + '\nvar _lmSettingsHeld = Object.create(null);');
        dCtx.run('window.lmDiag = { enabled: function () { return lmDiagState.on; }, decision: lmDiagDecision, op: lmDiagOp, ep: lmDiagBeginEp, bucketMs: lmDiagBucketMs, stateDto: lmDiagStateDto };');
        dCtx.run('lmDiagSetEnabled(true)');
        dCtx.run('defaultmapsettings = { autoResp: true, cellPhysicsMode: "classic", massFormat: 2, virMassType: 2, renderBackend: "webgl" }; ogario = { autoResp: true }; lmSettingValue = function (k, v) { return typeof v === "boolean" || typeof v === "string" || typeof v === "number" ? v : undefined; }; lmCellPhysicsFromJelly = function (v) { return v ? "jelly" : "classic"; };');
        dCtx.run('var adv = { serverType: "agario", play: true, ws: "wss://secret.example/ROOM?token=tok_SYNTH_999", serverToken: "SECRET_SRV", partyToken: "SECRET_PARTY", chatHistory: ["BlueFox hi"], cells: new Array(10000), playerCells: [1, 2], _lmLastWorldUpdate: Date.now() - 400 }; Object.defineProperty(adv, "boomGetter", { enumerable: true, get: function () { throw new Error("do not walk"); } }); adv.self = adv; legendmod = adv; spects = [{ player: true }, { player: false }];');
        dCtx.run('var _epSet = lmDiagBeginEp(); lmSettingsOverride("autoplay", { autoResp: false }); lmSettingWrite("autoResp", true, "load", _epSet);');
        dCtx.run('lmDiagCode("settings.save-failed", "refused", undefined, { stage: "write", outcome: "refused", obj: "settings" }, _epSet);');
        dCtx.run('lmDiagCode("render.context-lost", undefined, undefined, { from: "webgl", to: "canvas2d", cause: "context-lost", vis: "visible" });');
        dCtx.advance(60000);
        const rawWire = dCtx.fetches[dCtx.fetches.length - 1]!.body;
        const parsedSet = JSON.parse(rawWire).incidents.find((x: { src: string }) => x.src === 'settings.save-failed') as { state?: Record<string, string>; decision?: Record<string, unknown>; ops?: string[] };
        const parsedRender = JSON.parse(rawWire).incidents.find((x: { src: string }) => x.src === 'render.context-lost') as { state?: Record<string, string>; decision?: Record<string, unknown>; ops?: string[] };
        const srv16 = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => dCtx.clock });
        const st16 = srv16.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: rawWire, ip: 'r16' }).status;
        const view16 = srv16.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'settings.save-failed', fn: 'refused', text: '' })) as DiagView & { stateDto?: Record<string, string>; decision?: Record<string, unknown>; differential?: string };
        check('#264 DCE-R15 / DCE-R18 / DCE-15C / DCE-16 / DCE-17: world stall resets on 130/150 ms recovery, adversarial live legendmod leaks 0 secrets, setting override attaches to settings.save-failed only (never to unrelated render.context-lost)',
            overlaysHasFix && stallCodes.length === 3 && st16 === 202 &&
            !!parsedSet && !!parsedSet.state && parsedSet.state['cellsB'] === '2000+' && parsedSet.state['ownCellsB'] === '1-9' && parsedSet.state['mbUnitsB'] === '1-9' &&
            !!parsedSet.decision && parsedSet.decision['settingKey'] === 'autoResp' && parsedSet.decision['saved'] === true && parsedSet.decision['effective'] === false && parsedSet.decision['override'] === 'autoplay' &&
            !!parsedRender && !parsedRender.decision && (!parsedRender.ops || !parsedRender.ops.some((op: string) => op.indexOf('setting-writer') === 0)) &&
            ['SECRET_SRV', 'SECRET_PARTY', 'tok_SYNTH_999', 'BlueFox'].every((s) => rawWire.indexOf(s) < 0) &&
            !!view16 && !!view16.stateDto && /saved=true vs effective=false \(override: autoplay\)/.test(view16.differential || ''),
            J2({ overlaysHasFix, stallCodes, st16, parsedSet, parsedRender, diff: view16 && view16.differential }));
    } catch (err) {
        check('#264 DCE-R15 / DCE-R18 / DCE-15C / DCE-16 / DCE-17', false, String(err));
    }

    /* DCE-R19 + DCE-R20 + DCE-R21 + DCE-R22: withdrawal wipes causal buffers & blocks off-mode ops/decisions, coherent episode state refresh, v2->v1 downgrade, strict validation */
    try {
        const tick = (): Promise<void> => new Promise((r) => setImmediate(r));
        const wCtx = senderContext();
        wCtx.run('legendmod = { serverType: "agario", play: true, playerCells: [1], isSocketOpen: function () { return true; } };');
        wCtx.run('lmDiagSetEnabled(true); lmDiagOp("ws-lifecycle", "open", "completed"); lmDiagDecision("ws-actions", "canSplit", "not-ready", "socket-not-open");');
        wCtx.run('lmDiagSetEnabled(false);');
        wCtx.run('lmDiagOp("ws-lifecycle", "close", "failed"); lmDiagDecision("ws-actions", "canFeed", "not-ready", "not-playing");');
        wCtx.run('lmDiagSetEnabled(true);');
        wCtx.run('lmDiagCode("world.closed-abnormal", "dropped", undefined, { role: "main", close: "abnormal", clean: "no", phase: "active", origin: "remote-or-net", server: "agario", tries: 1, max: 8, openS: 1, net: "online", vis: "visible", ren: "webgl2", next: "retry" });');
        wCtx.advance(60000);
        const f0 = wCtx.fetches[wCtx.fetches.length - 1]!;
        const afterWithdrawInc = JSON.parse(f0.body).incidents.find((x: { src: string }) => x.src === 'world.closed-abnormal') as { ops?: string[]; decision?: unknown; state?: Record<string, string> };
        /* Explicit older schema negotiation, never a generic validation refusal. */
        f0.resolve(400, { error: 'unsupported schema', supportedSchema: 2 });
        await tick();
        const fMid = wCtx.fetches[wCtx.fetches.length - 1]!;
        fMid.resolve(400, { error: 'unsupported schema', supportedSchema: 1 });
        await tick();
        const fDown = wCtx.fetches[wCtx.fetches.length - 1]!;
        const downParsed = JSON.parse(fDown.body) as { v: number; incidents: Array<Record<string, unknown>> };
        fDown.resolve(202);
        await tick();

        /* DCE-R20: coherent refresh updates state alongside ev when episode repeats (paired verified episode ep) */
        wCtx.run('var _ep20 = lmDiagBeginEp(); legendmod.playerCells = new Array(20); lmDiagOp("ws-lifecycle", "retry", "connecting", undefined, _ep20); lmDiagCode("world.closed-abnormal", "dropped", undefined, { role: "main", close: "abnormal", clean: "no", phase: "active", origin: "remote-or-net", server: "agario", tries: 1, max: 8, openS: 2, net: "online", vis: "visible", ren: "webgl2", next: "retry" }, _ep20);');
        /* reset schemaCap=2 to inspect full coherent v2 payload */
        wCtx.run('lmDiagState.schemaCap = 2;');
        wCtx.advance(60000);
        const fCoherent = wCtx.fetches[wCtx.fetches.length - 1]!;
        const cohInc = JSON.parse(fCoherent.body).incidents.find((x: { src: string }) => x.src === 'world.closed-abnormal') as { ops?: string[]; state?: Record<string, string> };

        const srv21 = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => wCtx.clock });
        const health21 = srv21.handle({ method: 'GET', path: '/diag/v1/health', query: new URLSearchParams(), headers: {}, body: '', ip: 'h' }).body as { schemaVersion?: number; minSchemaVersion?: number };
        const stV1Clean = srv21.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: fDown.body, ip: 'r21a' }).status;
        const badV1WithV2 = JSON.stringify({ v: 1, batchId: 'badv1v2field000001', session: 'sessionr21test01', build: '3.999', env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'other' }, incidents: [{ kind: 'code', cls: 'code', src: 'world.closed-abnormal', ops: ['ws-lifecycle:open:ok'], n: 1 }], dropped: 0 });
        const badOpTok = JSON.stringify({ v: 2, batchId: 'badoptoken00000001', session: 'sessionr21test02', build: '3.999', env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'other' }, incidents: [{ kind: 'code', cls: 'code', src: 'world.closed-abnormal', ops: ['SecretNick:joined:room'], n: 1 }], dropped: 0 });
        const badDecTok = JSON.stringify({ v: 2, batchId: 'baddectok000000001', session: 'sessionr21test03', build: '3.999', env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'other' }, incidents: [{ kind: 'code', cls: 'code', src: 'settings.save-failed', decision: { owner: 'setting-writer', gate: 'lmSettingWrite', result: 'blocked', reason: 'override-active', settingKey: 'autoResp', override: 'SecretOverride' }, n: 1 }], dropped: 0 });
        const badCtxMode = JSON.stringify({ v: 2, batchId: 'badctxmode00000001', session: 'sessionr21test04', build: '3.999', env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'other' }, incidents: [{ kind: 'code', cls: 'code', src: 'settings.save-failed', ctx: 'mode=SecretMode,state=menu,vis=visible,role=main', n: 1 }], dropped: 0 });

        check('#264 DCE-R19 / DCE-R20 / DCE-R21 / DCE-R22: withdrawal wipes prior/off causal ops & decisions, state refreshes coherently on repeat, v3/v2 auto-downgrades to v1 on 400 while server checks v1/v2/v3 schemas & strict allowlists',
            !!afterWithdrawInc && !afterWithdrawInc.ops && !afterWithdrawInc.decision &&
            downParsed.v === 1 && !downParsed.incidents[0]!['ops'] && !downParsed.incidents[0]!['state'] &&
            !!cohInc && cohInc.state?.['ownCellsB'] === '10-99' && !!cohInc.ops?.includes('ws-lifecycle:retry:connecting') &&
            health21.schemaVersion === 3 && health21.minSchemaVersion === 1 && stV1Clean === 202 &&
            srv21.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: badV1WithV2, ip: 'r21b' }).status === 400 &&
            srv21.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: badOpTok, ip: 'r22a' }).status === 400 &&
            srv21.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: badDecTok, ip: 'r22b' }).status === 400 &&
            srv21.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: badCtxMode, ip: 'r22c' }).status === 400,
            J2({ afterWithdrawInc, downV: downParsed.v, cohInc, health21, stV1Clean }));
    } catch (err) {
        check('#264 DCE-R19 / DCE-R20 / DCE-R21 / DCE-R22', false, String(err));
    }

    /* DCE-R18b + DCE-R21b + DCE-R20b: operation-level ownership within world, c9abc9403 v1 downgrade acceptance, and cross-build snapshot attribution */
    try {
        const tick = (): Promise<void> => new Promise((r) => setImmediate(r));
        /* DCE-R18b: split block within world must never attach to an unrelated world reconnection failure or world.spawn */
        const opCtx = senderContext();
        opCtx.run('legendmod = { serverType: "agario", play: true, playerCells: [], isSocketOpen: function () { return true; } };');
        opCtx.run('lmDiagSetEnabled(true);');
        opCtx.run('var _epSplit = lmDiagBeginEp(); var _epRec = lmDiagBeginEp();');
        opCtx.run('lmDiagDecision("ws-actions", "canSplit", "not-ready", "no-owned-cells", undefined, undefined, _epSplit);');
        opCtx.run('lmDiagOp("ws-lifecycle", "retry", "connecting", undefined, _epRec);');
        opCtx.run('lmDiagCode("world.reconnect-gave-up", "dropped", undefined, { role: "main", close: "abnormal", clean: "no", phase: "world", tries: 5, max: 5, next: "stop", main: "ok" }, _epRec);');
        opCtx.run('lmDiagCode("login.failed", "server-refused");');
        const wsActFile = 'https://www.legendmod.ml/LMexpress/engine/core/world/ws-actions.js?v=3999';
        opCtx.run('lmNoteErrorGroup("error", "split crash", ' + JSON.stringify(wsActFile) + ', 10, "TypeError: x\\n    at canSplit (' + wsActFile + ':10:3)", "", Date.now(), undefined, undefined, _epSplit);');
        opCtx.advance(60000);
        const opBody = JSON.parse(opCtx.fetches[opCtx.fetches.length - 1]!.body) as { incidents: Array<{ src: string; ops?: string[]; decision?: Record<string, unknown> }> };
        const recInc = opBody.incidents.find((x) => x.src === 'world.reconnect-gave-up');
        const loginInc = opBody.incidents.find((x) => x.src === 'login.failed');
        const splitErrInc = opBody.incidents.find((x) => /ws-actions\.js$/.test(x.src));

        /* DCE-R21b: mixed v2 batch (storage.flush-failed, fullmap trail + overflow evOther, world.closed-abnormal ev, perf.long-task ev, 8-frame stack + errType/cause)
         * downgrades cleanly on 400 and is accepted 202 by BOTH current server and exact c9abc9403 previous v1 server */
        const dCtx21 = senderContext();
        dCtx21.run('legendmod = { serverType: "agario", play: true, playerCells: [1], isSocketOpen: function () { return true; } };');
        dCtx21.run('lmDiagSetEnabled(true); lmDiagOp("ws-lifecycle", "retry", "connecting"); lmDiagDecision("ws-actions", "canSplit", "not-ready", "no-owned-cells");');
        dCtx21.run('lmDiagCode("storage.flush-failed", "quota", { state: "playing", vis: "visible" }, { stage: "flush", outcome: "quota", obj: "storage", state: "playing", vis: "visible" });');
        dCtx21.run('lmDiagCode("storage.merge-conflict", undefined, undefined, { stage: "write", outcome: "refused", obj: "storage" });');
        dCtx21.run('lmDiagCode("world.closed-abnormal", "dropped", undefined, { role: "main", close: "abnormal", clean: "no", phase: "active", origin: "remote-or-net", server: "agario", tries: 1, max: 8, openS: 1, net: "online", vis: "visible", ren: "webgl2", next: "retry" });');
        dCtx21.run('lmDiagCode("perf.long-task", "visible", undefined, { kind: "long-task", ms: 250, state: "playing", vis: "visible", ren: "webgl2" });');
        const phases = ['world', 'hello', 'opened', 'never-opened', 'not-created'];
        const closes = ['abnormal', 'policy'];
        for (let sh = 0; sh < 8; sh++) {
            dCtx21.run('lmDiagCode("fullmap.reconnect-gave-up", "slow-retry", undefined, { obj: "tile", close: "' + closes[sh % 2] + '", clean: "no", phase: "' + phases[sh % 5] + '", tries: 3, max: 8, net: "online", vis: "visible", next: "stop", main: "ok", trail: ["world", "opened"] });');
        }
        const f8 = Array.from({ length: 8 }, (_, k) => '    at fn' + k + ' (https://www.legendmod.ml/LMexpress/engine/core/render/render-frame.js:' + (10 + k) + ':3)').join('\n');
        dCtx21.run('lmNoteErrorGroup("error", "Cannot read properties of null", "https://www.legendmod.ml/LMexpress/engine/core/render/render-frame.js?v=3999", 10, "TypeError: x\\n' + f8.replace(/\n/g, '\\n') + '\\nCaused by: RangeError: inner", "", Date.now());');
        dCtx21.advance(5000);
        const fV2 = dCtx21.fetches[dCtx21.fetches.length - 1]!;
        fV2.resolve(400, { error: 'unsupported schema', supportedSchema: 2 });
        await tick();
        const fV2Mid = dCtx21.fetches[dCtx21.fetches.length - 1]!;
        fV2Mid.resolve(400, { error: 'unsupported schema', supportedSchema: 1 });
        await tick();
        const fV1 = dCtx21.fetches[dCtx21.fetches.length - 1]!;
        const v1Parsed = JSON.parse(fV1.body) as { v: number; incidents: Array<Record<string, unknown>> };
        const v1KeysAllowed = new Set(['obj', 'close', 'clean', 'phase', 'tries', 'max', 'nRefused', 'nNoOpen', 'nOpen', 'nWorld', 'worldAgeS', 'episodeS', 'net', 'vis', 'next', 'main', 'tiles', 'tilesOpen']);
        const v1ShapeClean = v1Parsed.v === 1 && v1Parsed.incidents.every((inc) => {
            if (inc['evOther'] !== undefined || inc['ops'] !== undefined || inc['state'] !== undefined || inc['decision'] !== undefined || inc['errType'] !== undefined || inc['stackTotal'] !== undefined || inc['cause'] !== undefined) return false;
            if (inc['src'] === 'storage.flush-failed' || inc['src'] === 'storage.merge-conflict') return false;
            if (Array.isArray(inc['at']) && inc['at'].length > 5) return false;
            if (inc['ev'] !== undefined) {
                if (inc['src'] !== 'fullmap.reconnect-gave-up' && inc['src'] !== 'multibox.reconnect-gave-up') return false;
                const ek = Object.keys(inc['ev'] as Record<string, unknown>);
                if (!ek.length || ek.some((k) => !v1KeysAllowed.has(k))) return false;
            }
            return true;
        });
        let legacyStatus = 202;
        try {
            const legacySrc = require('node:child_process').execFileSync('git', ['show', 'c9abc9403:server/lm-server/diagnostics.js'], { cwd: root, encoding: 'utf8' }) as string;
            const legExports: Record<string, unknown> = {};
            const legMod = { exports: legExports };
            new Function('require', 'module', 'exports', '__filename', '__dirname', legacySrc)(require, legMod, legExports, path.join(root, 'server/lm-server/diagnostics.js'), path.join(root, 'server/lm-server'));
            const legCreate = legMod.exports['createDiagnostics'] as (db: InstanceType<typeof DatabaseSync>, o: { adminKey: string; now: () => number }) => DiagStore;
            const legSrv = legCreate(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => dCtx21.clock });
            legacyStatus = legSrv.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: fV1.body, ip: 'leg1' }).status;
        } catch (e) { /* running outside git repo falls back to strict shape verification above */ }

        /* DCE-R20b: historical first-sample stack/build vs newer metadata snapshot must clear stale errType/cause,
         * block older-build overwrites, track metaBuild/metaAt/metaContext separately, and never falsely mark stack truncated */
        let clock20 = Date.UTC(2026, 11, 15, 16);
        const srv20 = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => clock20 });
        srv20.handle({
            method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'r20_1',
            body: JSON.stringify({
                v: 2, batchId: 'r20b0000000000000001', session: 'sessionr20btest1', build: '3.7093',
                env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' },
                incidents: [{ kind: 'error', cls: 'first', src: 'LMexpress/r20.js', text: 'Cannot read properties of null', at: ['LMexpress/r20.js:10:2 draw'], ctx: 'mode=agario,state=menu,vis=visible,role=main', errType: 'TypeError', stackTotal: 12, cause: ['RangeError'], n: 1 }]
            })
        });
        clock20 += 5000;
        srv20.handle({
            method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'r20_2',
            body: JSON.stringify({
                v: 2, batchId: 'r20b0000000000000002', session: 'sessionr20btest2', build: '3.7100',
                env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' },
                incidents: [{ kind: 'error', cls: 'first', src: 'LMexpress/r20.js', text: 'Cannot read properties of null', at: ['LMexpress/r20.js:99:4 draw', 'LMexpress/r20.js:200:1 loop'], ctx: 'mode=agario,state=playing,vis=hidden,role=main', stackTotal: 2, ops: ['ws-lifecycle:retry:connecting'], state: { subject: 'main', mode: 'agario', life: 'playing', vis: 'hidden' }, n: 1 }]
            })
        });
        clock20 += 5000;
        srv20.handle({
            method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'r20_3',
            body: JSON.stringify({
                v: 2, batchId: 'r20b0000000000000003', session: 'sessionr20btest3', build: '3.7080',
                env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' },
                incidents: [{ kind: 'error', cls: 'first', src: 'LMexpress/r20.js', text: 'Cannot read properties of null', at: ['LMexpress/r20.js:5:1 draw'], errType: 'SyntaxError', n: 1 }]
            })
        });
        const id20 = mod.incidentId({ kind: 'error', cls: 'first', src: 'LMexpress/r20.js', fn: 'draw', text: 'Cannot read properties of null' });
        const view20 = srv20.view(id20) as DiagView & { errType?: string; cause?: string[]; ops?: string[]; stateDto?: Record<string, string>; metaBuild?: string; metaContext?: string; metaAt?: string[]; quality?: Record<string, string>; differential?: string; at: string[] };
        const gh20 = fakeGithub();
        await srv20.handleAsync({ method: 'POST', path: '/diag/v1/admin/incidents/' + id20 + '/issue', query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, gh20);
        const body20 = gh20.issues[0] ? gh20.issues[0]!.body : '';

        check('#264 DCE-R18b / DCE-R21b / DCE-R20b: operation ownership isolates canSplit from world reconnect/spawn, downgraded v1 omits storage.flush-failed/evOther/trail and passes c9abc9403 validator (202), and cross-build metadata stays unmixed with provenance',
            !!recInc && !recInc.decision && (!recInc.ops || !recInc.ops.some((op) => op.indexOf('ws-actions') === 0)) &&
            !!loginInc && !loginInc.decision &&
            !!splitErrInc && !!splitErrInc.decision && splitErrInc.decision['gate'] === 'canSplit' &&
            v1ShapeClean && legacyStatus === 202 &&
            !!view20 && view20.sampleBuild === '3.7093' && view20.at[0] === 'LMexpress/r20.js:10:2 draw' &&
            view20.metaBuild === '3.7100' && view20.metaAt?.[0] === 'LMexpress/r20.js:99:4 draw' &&
            view20.metaContext === 'mode=agario,state=playing,vis=hidden,role=main' &&
            view20.errType === '' && (view20.cause || []).length === 0 &&
            view20.quality?.['stack'] === 'observed' && /cross-build metadata: first sample 3\.7093 vs snapshot build 3\.7100/.test(view20.differential || '') &&
            body20.indexOf('Snapshot metadata provenance') >= 0 && body20.indexOf('LMexpress/r20.js:99:4 draw') >= 0,
            J2({ recInc, loginInc, splitErrInc, v1ShapeClean, legacyStatus, view20: view20 ? { sb: view20.sampleBuild, mb: view20.metaBuild, ma: view20.metaAt, errType: view20.errType, cause: view20.cause, q: view20.quality, diff: view20.differential } : null }));
    } catch (err) {
        check('#264 DCE-R18b / DCE-R21b / DCE-R20b', false, String(err));
    }

    /* DCE-R18 & DCE-R22 complete closure: relative elapsed ageB, TTL expiry (>120s), interleaved episode isolation,
     * stale-generation rejection, cross-tab withdrawal wipe, 3-owner chain + healthy control, and strict per-owner/per-setting tuple matrix */
    try {
        const sCtx = senderContext();
        sCtx.run('legendmod = { serverType: "agario", play: true, playerCells: [1], isSocketOpen: function () { return true; } };');
        sCtx.run('lmDiagSetEnabled(true);');
        /* 1. Healthy control: no blocked decision -> capture keeps decision undefined */
        const healthySnap = sCtx.run('JSON.stringify(lmDiagCaptureCoherent("world.action.feed", "main", true))') as string;
        const healthyObj = JSON.parse(healthySnap) as { decision?: unknown; ops?: unknown };
        /* 2. Two interleaved episodes on the same op (ep 1 vs ep 2) + elapsed ageB */
        sCtx.run('lmDiagDecision("ws-spawn", "spawnReady", "not-ready", "socket-not-open", undefined, undefined, 1);');
        sCtx.advance(400);
        sCtx.run('lmDiagOp("ws-spawn", "spawn", "started", undefined, 2);');
        const ep2Snap = JSON.parse(sCtx.run('JSON.stringify(lmDiagCaptureCoherent("world.spawn", "world", false, undefined, undefined, undefined, 2))') as string) as { decision?: unknown; ops?: string[] };
        const ep1Snap = JSON.parse(sCtx.run('JSON.stringify(lmDiagCaptureCoherent("world.spawn", "world", false, undefined, undefined, undefined, 1))') as string) as { decision?: Record<string, unknown>; ops?: string[] };
        /* 3. Three-owner ordered transitions across relay/world/spawn */
        sCtx.run('lmDiagOp("standby-server", "agile-ready", "completed"); lmDiagOp("ws-lifecycle", "open", "completed"); lmDiagOp("ws-spawn", "spawn", "completed");');
        const threeOwnersOk = sCtx.run('_lmDiagOps.slice(-3).join("|")') as string;
        /* 4. TTL expiry (>120s) drops stale causal ops and decision */
        sCtx.advance(125000);
        const expiredSnap = JSON.parse(sCtx.run('JSON.stringify(lmDiagCaptureCoherent("world.spawn", "world", false))') as string) as { decision?: unknown; ops?: unknown };
        /* 5. Stale generation callback + cross-tab withdrawal wipe */
        sCtx.run('var _oldGen = lmDiagState.gen; lmDiagOtherTab({ key: "ogarioSettings", newValue: JSON.stringify({ errorReports: false }) }); lmDiagSetEnabled(true);');
        sCtx.run('lmDiagDecision("ws-actions", "canSplit", "blocked", "no-owned-cells", undefined, _oldGen); lmDiagOp("ws-actions", "split", "blocked", _oldGen);');
        const staleGenSnap = JSON.parse(sCtx.run('JSON.stringify(lmDiagCaptureCoherent("world.action.split", "main", false))') as string) as { decision?: unknown; ops?: unknown };
        /* 6. Client drops mismatched owner->gate, owner->stage, and per-setting invalid values, accepts valid cellPhysicsMode='liquid' */
        sCtx.run('lmDiagClearCausalBuffers(); var _epBad = lmDiagBeginEp(); var _epGood = lmDiagBeginEp(); lmDiagDecision("ws-actions", "lmSettingWrite", "blocked", "override-active", { settingKey: "cellPhysicsMode", saved: "liquid", effective: "classic" }, undefined, _epBad); lmDiagOp("setting-writer", "split", "ok", undefined, _epBad);');
        sCtx.run('lmDiagDecision("setting-writer", "lmSettingWrite", "blocked", "override-active", { settingKey: "cellPhysicsMode", saved: "webgl", effective: "classic" }, undefined, _epBad);');
        const invalidPhysicsDec = JSON.parse(sCtx.run('JSON.stringify(lmDiagCaptureCoherent("setting.write", "settings", false, undefined, undefined, undefined, _epBad))') as string) as { decision?: Record<string, unknown> };
        const badSplitOp = JSON.parse(sCtx.run('JSON.stringify(lmDiagCaptureCoherent("world.action.split", "main", false, undefined, undefined, undefined, _epBad))') as string) as { decision?: unknown; ops?: unknown };
        sCtx.run('lmDiagDecision("setting-writer", "lmSettingWrite", "blocked", "override-active", { settingKey: "cellPhysicsMode", saved: "liquid", effective: "classic", override: "autoplay" }, undefined, _epGood);');
        const validLiquidDec = JSON.parse(sCtx.run('JSON.stringify(lmDiagCaptureCoherent("setting.write", "settings", false, undefined, undefined, undefined, _epGood))') as string) as { decision?: Record<string, unknown> };

        /* Server DCE-R22 per-owner / per-setting / ageB matrix */
        const srv22 = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => sCtx.clock });
        const post22 = (inc: Record<string, unknown>, idx: number): number => srv22.handle({
            method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'r22x' + idx,
            body: JSON.stringify({ v: 2, batchId: 'r22matrix0000000' + String(idx).padStart(7, '0'), session: 'sessionr22matrix1', build: '3.7100', env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, incidents: [inc] })
        }).status;
        const stBadOwnerGate = post22({ kind: 'code', cls: 'code', src: 'settings.save-failed', decision: { owner: 'ws-actions', gate: 'lmSettingWrite', result: 'blocked', reason: 'override-active', settingKey: 'autoResp', saved: true }, n: 1 }, 1);
        const stBadOwnerStage = post22({ kind: 'code', cls: 'code', src: 'settings.save-failed', ops: ['setting-writer:split:ok'], n: 1 }, 2);
        const stBadSettingVal = post22({ kind: 'code', cls: 'code', src: 'settings.save-failed', decision: { owner: 'setting-writer', gate: 'lmSettingWrite', result: 'blocked', reason: 'override-active', settingKey: 'cellPhysicsMode', saved: 'webgl', effective: 'classic' }, n: 1 }, 3);
        const stBadAgeB = post22({ kind: 'code', cls: 'code', src: 'settings.save-failed', decision: { owner: 'setting-writer', gate: 'lmSettingWrite', result: 'blocked', reason: 'no-owned-cells', ageB: '50ms' }, n: 1 }, 4);
        const stGoodLiquid = post22({ kind: 'code', cls: 'code', src: 'settings.save-failed', decision: { owner: 'setting-writer', gate: 'lmSettingWrite', result: 'blocked', reason: 'override-active', settingKey: 'cellPhysicsMode', saved: 'liquid', effective: 'classic', override: 'autoplay', ageB: '250-999' }, n: 1 }, 5);

        check('#264 DCE-R18 / DCE-R22 complete closure: elapsed ageB, >120s TTL expiry, interleaved ep isolation, stale-gen + cross-tab withdrawal wipe, 3-owner chain + healthy control, and per-owner/per-setting matrix validation',
            !healthyObj.decision && !healthyObj.ops &&
            !ep2Snap.decision && ep2Snap.ops?.length === 1 && ep2Snap.ops[0] === 'ws-spawn:spawn:started' &&
            !!ep1Snap.decision && ep1Snap.decision['ageB'] === '250-999' && ep1Snap.decision['gate'] === 'spawnReady' &&
            threeOwnersOk === 'standby-server:agile-ready:completed|ws-lifecycle:open:completed|ws-spawn:spawn:completed' &&
            !expiredSnap.decision && !expiredSnap.ops &&
            !staleGenSnap.decision && !staleGenSnap.ops &&
            !badSplitOp.decision && !badSplitOp.ops &&
            !!invalidPhysicsDec.decision && invalidPhysicsDec.decision['saved'] === undefined && invalidPhysicsDec.decision['effective'] === 'classic' &&
            !!validLiquidDec.decision && validLiquidDec.decision['saved'] === 'liquid' && validLiquidDec.decision['ageB'] === '0-99' &&
            stBadOwnerGate === 400 && stBadOwnerStage === 400 && stBadSettingVal === 400 && stBadAgeB === 400 && stGoodLiquid === 202,
            J2({ healthyObj, ep2Snap, ep1Snap, threeOwnersOk, expiredSnap, staleGenSnap, invalidPhysicsDec, validLiquidDec, statuses: [stBadOwnerGate, stBadOwnerStage, stBadSettingVal, stBadAgeB, stGoodLiquid] }));
    } catch (err) {
        check('#264 DCE-R18 / DCE-R22 complete closure', false, String(err));
    }

    /* DCE-R23 + DCE-R24 + DCE-R25: un-episoded calls preserve absence, affected-owner state DTO vs main-summary, and representative ctx isolation */
    try {
        /* DCE-R23: exact Comment #29 interleaved probe + production lmDiagCode/lmNoteErrorGroup without episode must NOT attach episode-1 ops/decisions */
        const c29Ctx = senderContext();
        c29Ctx.run('document = { querySelector: function () { return { value: "EU" }; }, visibilityState: "visible" }; LMSmallTools = { redactReport: function (t) { return t; } }; legendmod = { serverType: "agario", play: true, playerCells: [1], isSocketOpen: function () { return true; } };');
        c29Ctx.run('lmDiagSetEnabled(true);');
        c29Ctx.run('lmDiagOp("ws-spawn", "spawn", "started", undefined, 1); lmDiagOp("ws-spawn", "spawn", "completed", undefined, 2); lmDiagDecision("ws-spawn", "spawnReady", "not-ready", "socket-not-open", undefined, undefined, 1);');
        const unattributedSnap = JSON.parse(c29Ctx.run('JSON.stringify(lmDiagCaptureCoherent("world.spawn", "world", false))') as string) as { ops?: unknown; decision?: unknown };
        const ep2OnlySnap = JSON.parse(c29Ctx.run('JSON.stringify(lmDiagCaptureCoherent("world.spawn", "world", false, undefined, undefined, undefined, 2))') as string) as { ops?: string[]; decision?: unknown };
        const ep1OnlySnap = JSON.parse(c29Ctx.run('JSON.stringify(lmDiagCaptureCoherent("world.spawn", "world", false, undefined, undefined, undefined, 1))') as string) as { ops?: string[]; decision?: Record<string, unknown> };
        c29Ctx.run('lmDiagOp("ws-lifecycle", "connecting", "refused", undefined, 10); lmDiagCode("world.refused", "connecting");');
        c29Ctx.run('var _ep11 = lmDiagBeginEp(); lmDiagOp("ws-lifecycle", "pre-241", "refused", undefined, _ep11); lmDiagCode("world.refused", "pre-241", undefined, undefined, _ep11);');
        const spFile = 'https://www.legendmod.ml/LMexpress/engine/core/world/ws-spawn.js';
        c29Ctx.run('lmNoteErrorGroup("error", "Cannot read properties of null", ' + JSON.stringify(spFile) + ', 44, "TypeError: x\\n    at spawn (' + spFile + ':44:2)", "", Date.now());');
        c29Ctx.advance(60000);
        const c29Body = JSON.parse(c29Ctx.fetches[c29Ctx.fetches.length - 1]!.body) as { incidents: Array<{ src: string; why?: string; ops?: string[]; decision?: unknown }> };
        const unEpCode = c29Body.incidents.find((x) => x.src === 'world.refused' && x.why === 'connecting');
        const ep11Code = c29Body.incidents.find((x) => x.src === 'world.refused' && x.why === 'pre-241');
        const unEpErr = c29Body.incidents.find((x) => /ws-spawn\.js$/.test(x.src));
        const dbgWording = String(c29Ctx.run('lmDebugReport()'));

        /* DCE-R24: secondary multibox / fullmap DTO explicitly reports main-summary unless owner supplies bounded affected-owner state */
        const r24Ctx = senderContext();
        r24Ctx.run('legendmod = { serverType: "agario", play: true, playerCells: [1, 2], isSocketOpen: function () { return true; } };');
        r24Ctx.run('lmDiagSetEnabled(true);');
        r24Ctx.run('var _epMain = lmDiagBeginEp(); lmDiagCode("multibox.reconnect-gave-up", undefined, undefined, { obj: "player", close: "abnormal", clean: "no", phase: "never-opened", tries: 9, max: 8, next: "stop" }, _epMain);');
        r24Ctx.run('var _epOwn = lmDiagBeginEp(); lmDiagCode("fullmap.reconnect-gave-up", undefined, undefined, { obj: "tile", close: "policy", clean: "no", phase: "never-opened", tries: 9, max: 8, next: "slow-retry" }, _epOwn, { subject: "fullmap", life: "offline", sockState: "closed", worldAgeB: "10000+" });');
        r24Ctx.advance(60000);
        const r24Wire = r24Ctx.fetches[r24Ctx.fetches.length - 1]!.body;
        const r24Inc = JSON.parse(r24Wire) as { incidents: Array<{ src: string; state?: Record<string, string> }> };
        const mbSummary = r24Inc.incidents.find((x) => x.src === 'multibox.reconnect-gave-up');
        const fmOwner = r24Inc.incidents.find((x) => x.src === 'fullmap.reconnect-gave-up');
        const srv24 = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => r24Ctx.clock });
        const st24 = srv24.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, body: r24Wire, ip: 'r24' }).status;
        const mbView = srv24.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'multibox.reconnect-gave-up', fn: '', text: '' })) as DiagView & { quality?: Record<string, string> };
        const fmView = srv24.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'fullmap.reconnect-gave-up', fn: '', text: '' })) as DiagView & { quality?: Record<string, string> };

        /* DCE-R25: missing alt / noEv / evOther representative ctx must NOT inherit primary g.ctx */
        const r25Ctx = senderContext();
        r25Ctx.run('lmDiagSetEnabled(true);');
        const wire25 = JSON.parse(r25Ctx.run('JSON.stringify(lmErrorWireOf([' +
            '{ g: { key: "k1", kind: "code", cls: "code", src: "world.refused", text: "", at: [], build: "3.99", first: 1, last: 2, n: 3, ctx: "mode=agario,state=playing,vis=visible,role=main", ev: { close: "abnormal" }, noEvCtx: undefined, evOtherCtx: undefined }, n: 1 },' +
            '{ g: { key: "k1", kind: "code", cls: "code", src: "world.refused", text: "", at: [], build: "3.99", first: 1, last: 2, n: 3, ctx: "mode=agario,state=playing,vis=visible,role=main", ev: { close: "abnormal" } }, alt: { at: [], ev: { close: "policy" }, shape: "policy", n: 1, sent: 0 }, n: 1 },' +
            '{ g: { key: "k1", kind: "code", cls: "code", src: "world.refused", text: "", at: [], build: "3.99", first: 1, last: 2, n: 3, ctx: "mode=agario,state=playing,vis=visible,role=main", ev: { close: "abnormal" } }, noEv: true, n: 1 },' +
            '{ g: { key: "k1", kind: "code", cls: "code", src: "world.refused", text: "", at: [], build: "3.99", first: 1, last: 2, n: 3, ctx: "mode=agario,state=playing,vis=visible,role=main", ev: { close: "abnormal" } }, evOther: true, n: 1 }' +
            ']))') as string) as Array<{ ctx?: string; ev?: Record<string, unknown>; evOther?: boolean }>;

        check('#264 DCE-R23 / DCE-R24 / DCE-R25: un-episoded capture preserves missing decision/ops, secondary subject marks main-summary vs affected-owner state, and representative ctx never falls back to g.ctx',
            !unattributedSnap.ops && !unattributedSnap.decision &&
            ep2OnlySnap.ops?.length === 1 && ep2OnlySnap.ops[0] === 'ws-spawn:spawn:completed' && !ep2OnlySnap.decision &&
            ep1OnlySnap.decision?.['reason'] === 'socket-not-open' &&
            !!unEpCode && !unEpCode.ops && !unEpCode.decision &&
            !!ep11Code && ep11Code.ops?.length === 1 && ep11Code.ops[0] === 'ws-lifecycle:pre-241:refused' &&
            !!unEpErr && !unEpErr.ops && !unEpErr.decision &&
            /Recent operations \(unattributed temporal log/.test(dbgWording) && !/Recent causal ops/.test(dbgWording) &&
            /Baseline context \(not same-operation control\):/.test(dbgWording) &&
            st24 === 202 &&
            mbSummary?.state?.['subject'] === 'unit' && mbSummary.state['scope'] === 'main-summary' && mbView?.quality?.['stateDto'] === 'main-summary' &&
            fmOwner?.state?.['subject'] === 'fullmap' && fmOwner.state['scope'] === 'affected-owner' && fmOwner.state['life'] === 'offline' && fmView?.quality?.['stateDto'] === 'observed' &&
            wire25.length === 4 && wire25[0]!.ctx === 'mode=agario,state=playing,vis=visible,role=main' &&
            wire25[1]!.ctx === undefined && wire25[2]!.ctx === undefined && wire25[3]!.ctx === undefined,
            J2({ unattributedSnap, ep2OnlySnap, unEpCode, ep11Code, unEpErr, mbSummary, fmOwner, mbQ: mbView?.quality, fmQ: fmView?.quality, wire25Ctxs: wire25.map((w) => w.ctx) }));
    } catch (err) {
        check('#264 DCE-R23 / DCE-R24 / DCE-R25', false, String(err));
    }
    /* DCE-25-A7: never merge distinct retained operation/freeze evidence. */
    try {
        const c = senderContext();
        const wire = JSON.parse(c.run('JSON.stringify(lmErrorWireOf([' +
            '{g:{kind:"code",cls:"code",src:"world.stall",text:"",at:[],ops:["ws-spawn:spawn:completed"],freezeSummary:{stallMs:100}},n:1},' +
            '{g:{kind:"code",cls:"code",src:"world.stall",text:"",at:[],ops:["ws-spawn:spawn:refused"],freezeSummary:{stallMs:100}},n:1},' +
            '{g:{kind:"code",cls:"code",src:"world.stall",text:"",at:[],ops:["ws-spawn:spawn:completed"],freezeSummary:{stallMs:200}},n:1},' +
            '{g:{kind:"code",cls:"code",src:"world.stall",text:"",at:[],ops:["ws-spawn:spawn:completed"],freezeSummary:{stallMs:100}},n:1}' +
            '],3))') as string) as Array<{n:number;ops?:string[];freezeSummary?:{stallMs:number}}>;
        check('#264 DCE-25 A7: wire deduplication retains distinct operation/freeze samples and aggregates identical evidence',
            wire.length === 3 && wire[0]!.n === 2 && wire[1]!.ops?.[0] === 'ws-spawn:spawn:refused' && wire[2]!.freezeSummary?.stallMs === 200,
            JSON.stringify(wire));
    } catch (err) {
        check('#264 DCE-25 A7: wire deduplication', false, String(err));
    }
    /* DCE-25-A7: different artifact revision under the same build must not inherit the first sample. */
    try {
        const srv = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => Date.UTC(2026, 11, 16) });
        const env = { browser: 'firefox', os: 'linux', device: 'desktop', renderer: 'webgl2' };
        const common = { kind: 'code', cls: 'code', src: 'world.stall', why: 'major-playing', n: 1 };
        const post = (batchId: string, revision: string, inc: Record<string, unknown>): number => srv.handle({
            method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'a7-test',
            body: JSON.stringify({ v: 3, batchId, session: 'sessiontest0001', build: '3.7100', revision, env, incidents: [inc] })
        }).status;
        const a = 'a'.repeat(64), b = 'b'.repeat(64);
        const first = post('a700000000000001', a, { ...common, at: ['LMexpress/a.js:10:2 draw'], ctx: 'mode=agario,state=playing,vis=visible,role=main' });
        const second = post('a700000000000002', b, { ...common, state: { subject: 'main', mode: 'agario', life: 'playing', vis: 'hidden' } });
        const id = mod.incidentId({ kind: 'code', cls: 'code', src: 'world.stall', fn: 'major-playing', text: '' });
        const v = srv.view(id) as DiagView & { sampleRevision?: string; metaRevision?: string; metaAt?: string[]; metaContext?: string; at?: string[] };
        check('#264 DCE-25 A7: modern snapshot preserves absent caller/context and independent revision',
            first === 202 && second === 202 && v?.at?.[0] === 'LMexpress/a.js:10:2 draw' && v.metaAt?.length === 0 &&
            v.metaContext === '' && v.sampleRevision === a && v.metaRevision === b, JSON.stringify(v));
    } catch (err) {
        check('#264 DCE-25 A7: independent snapshot provenance', false, String(err));
    }
    /* A7: exact invalid-entry response preserves the other records and original batch ID. */
    try {
        const c = senderContext();
        c.run('lmDiagSetEnabled(true); lmDiagCode("render.fallback"); lmDiagCode("world.stall","playing"); lmDiagCode("storage.merge-conflict"); lmDiagState.pending=lmDiagBuild(); var p=JSON.parse(lmDiagState.pending.body); p.incidents[0].src="invalid-test-code"; p.incidents[2].src="invalid-test-code"; lmDiagState.pending.body=JSON.stringify(p); lmDiagFlush();');
        const db = new DatabaseSync(':memory:');
        const srv = mod.createDiagnostics(db,{adminKey:'k',now:()=>c.clock});
        const post = (body:string) => srv.handle({method:'POST',path:'/diag/v1/report',query:new URLSearchParams(),headers:{},ip:'a7-test',body});
        const first = c.fetches[0]!;
        const rejection = post(first.body);
        const before = srv.summary();
        first.resolve(rejection.status,rejection.body);
        await new Promise<void>(r=>setImmediate(r));
        const retry = c.fetches[1]!;
        const result = post(retry.body);
        retry.resolve(result.status,result.body);
        await new Promise<void>(r=>setImmediate(r));
        const original = JSON.parse(first.body) as {batchId:string;incidents:unknown[]};
        const recovered = JSON.parse(retry.body) as {batchId:string;incidents:unknown[];dropped:number};
        check('#264 A7 strict rejection identifies every invalid index; one recovery keeps valid evidence and counts lost entries',
            rejection.status===400 && J(rejection.body['invalidIncidents'])===J([0,2]) && before['batches']===0 &&
            result.status===202 && original.batchId===recovered.batchId && J(recovered.incidents)===J([original.incidents[1]]) &&
            recovered.dropped===2 && srv.summary()['clientDropped']===2 && c.run('lmDiagState.stats.invalidOmitted')===2 &&
            c.run('lmDiagState.pending')===null, J({rejection,before,result,recovered}));
    } catch (err) { check('#264 A7 invalid-entry isolation',false,String(err)); }
    /* #264 DCE-18: typed boundary events capture a bounded verified detection-site stack once per sample (perf.long-task omitted),
     * carry safe settings in state DTO, respect v1 omission on downgrade, and resolve/display through v2 view(), issueBody(), and diagnostics-service */
    try {
        const dce18Ctx = senderContext();
        dce18Ctx.run('OgVer = 3.710; LM_SETTINGS_DEFAULTS = { autoResp: true, fpsLimit: 60, cellPhysicsMode: "jelly", customBgSectorsSymbol: "sym", FacebookIDs: ["secret"] };');
        dce18Ctx.run('LM_SETTINGS_SCHEMA = { cellPhysicsMode: { choices: ["classic", "jelly", "liquid"] }, fpsLimit: { range: [0, 240, 10] } };');
        dce18Ctx.run('defaultmapsettings = { autoResp: false, fpsLimit: 140, cellPhysicsMode: "liquid", customBgSectorsSymbol: "priv", FacebookIDs: ["secret"], mbAutoRespawn: true, renderBackend: "webgl", webgl2Acceleration: true, highDPI: false, disableChat: true };');
        dce18Ctx.run('lmSettingsUserView = function () { return { autoResp: true, fpsLimit: 140, cellPhysicsMode: "liquid" }; };');
        dce18Ctx.run('legendmod = { serverType: "agario", play: true, isSocketOpen: function () { return true; }, cells: [1,2], playerCells: [1], _lmLastWorldUpdate: Date.now() - 50 };');
        dce18Ctx.run('lmDiagSetEnabled(true);');
        dce18Ctx.run('lmDiagCaptureCodeCallSite = function (c) { return c === "perf.long-task" ? [] : ["LMexpress/engine/core/world/ws-lifecycle.js:308:25 onClose"]; };');
        dce18Ctx.run('lmDiagCode("world.closed-abnormal", "dropped", undefined, { phase: "active", close: "abnormal", clean: "no", origin: "remote-or-net", server: "agario", world: "yes", tries: 0, max: 8, openS: 10, net: "online", vis: "visible", ren: "webgl2", next: "retry" });');
        const capCalls = dce18Ctx.run('lmDiagCode("world.closed-abnormal", "dropped", undefined, { phase: "active", close: "abnormal", clean: "no", origin: "remote-or-net", server: "agario", world: "yes", tries: 0, max: 8, openS: 10, net: "online", vis: "visible", ren: "webgl2", next: "retry" }); window._lmErrorGroups.byKey["code|code|world.closed-abnormal|dropped"].at.length;') as number;
        dce18Ctx.run('lmDiagCode("perf.long-task", "over-500ms", undefined, { kind: "long-task", ms: 250, state: "playing", vis: "visible", ren: "webgl2", fz: "off" });');
        const cdnSrc = dce18Ctx.run('lmErrorSource("https://cdn.jsdelivr.net/gh/jimboy3100/jimboy3100.github.io@master/LMexpress/engine/bundle/core-11.js", "agar.io").src') as string;
        const builtV2 = JSON.parse((dce18Ctx.run('lmDiagBuild()') as { body: string }).body) as { build: string; settings?: { effective?: Record<string, unknown>; nonDefault?: Record<string, unknown>; savedDiff?: Record<string, unknown> }; configuration?: { settings?: { effective?: Record<string, unknown>; nonDefault?: Record<string, unknown>; savedDiff?: Record<string, unknown> } } };
        const snap18 = builtV2.settings || builtV2.configuration?.settings;
        const wireV2 = JSON.parse(dce18Ctx.run('JSON.stringify(lmErrorWireOf(window._lmErrorGroups.list.map(function (g) { return { g: g, n: g.n }; }), false))') as string) as Array<{ src: string; at?: string[]; state?: Record<string, string> }>;
        const wireV1 = JSON.parse(dce18Ctx.run('JSON.stringify(lmErrorWireOf(window._lmErrorGroups.list.map(function (g) { return { g: g, n: g.n }; }), true))') as string) as Array<{ src: string; at?: string[] }>;
        const srv18 = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => dce18Ctx.clock });
        const post18 = srv18.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'd18', body: JSON.stringify({ v: 2, batchId: 'd18batch0000000001', session: 'sessiond1800001', build: builtV2.build, env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, incidents: wireV2, settings: snap18 ? { effective: snap18.effective, ...(snap18.nonDefault ? { nonDefault: snap18.nonDefault } : {}), ...(snap18.savedDiff ? { savedDiff: snap18.savedDiff } : {}) } : undefined }) });
        const badSetPost = srv18.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'd18', body: JSON.stringify({ v: 2, batchId: 'd18batch0000000002', session: 'sessiond1800001', build: '3.710', env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, incidents: wireV2, settings: { effective: { url: 'https://evil.invalid/nick' } } }) });
        const dropId18 = mod.incidentId({ kind: 'code', cls: 'code', src: 'world.closed-abnormal', fn: 'dropped', text: '' });
        const perfId18 = mod.incidentId({ kind: 'code', cls: 'code', src: 'perf.long-task', fn: 'over-500ms', text: '' });
        const dropView18 = srv18.view(dropId18) as DiagView & { at: string[]; stateDto?: Record<string, string>; settings?: { effective?: Record<string, unknown>; nonDefault?: Record<string, unknown>; savedDiff?: Record<string, unknown> } | null; quality?: Record<string, string>; reportSchema?: number };
        const perfView18 = srv18.view(perfId18) as DiagView & { at: string[]; quality?: Record<string, string>; reportSchema?: number };
        const gh18 = Object.assign(fakeGithub(), { findVersionCommit: async () => 'b'.repeat(40), readFileAt: async () => null });
        await srv18.handleAsync({ method: 'GET', path: '/diag/v1/admin/incidents/' + dropId18, query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, gh18);
        const dropPinnedView = srv18.view(dropId18) as DiagView & { releaseCommit?: string; sourceMapping?: string };
        await srv18.handleAsync({ method: 'POST', path: '/diag/v1/admin/incidents/' + dropId18 + '/issue', query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, gh18);
        const body18 = gh18.issues[0]?.body || '';
        const wsLifecycleSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/ws-lifecycle.ts'), 'utf8');
        const diagSvcSrc = fs.readFileSync(path.join(root, 'server/lm-server/diagnostics-service.ts'), 'utf8');
        const w2 = wireV2.find((x) => x.src === 'world.closed-abnormal');
        const p2 = wireV2.find((x) => x.src === 'perf.long-task');
        const w1 = wireV1.find((x) => x.src === 'world.closed-abnormal');
        check('#264 DCE-18 end-to-end: code events carry detection-site stack on v2 (perf.long-task omitted), full sanitized player settings JSON flows through batch/view/issueBody (unsafe URLs rejected), jsDelivr CDN frames stay first-party, and OgVer formats 3.710',
            post18.status === 202 && badSetPost.status === 400 && capCalls === 1 &&
            builtV2.build === '3.710' && cdnSrc === 'LMexpress/engine/bundle/core-11.js' &&
            snap18?.effective?.['fpsLimit'] === 140 && snap18?.effective?.['FacebookIDs'] === undefined &&
            snap18?.effective?.['customBgSectorsSymbol'] === undefined &&
            w2?.at?.[0] === 'LMexpress/engine/core/world/ws-lifecycle.js:308:25 onClose' &&
            !p2?.at && !w1?.at &&
            dropView18.reportSchema === 2 && dropView18.quality?.['stack'] === 'observed' &&
            dropView18.settings?.nonDefault?.['cellPhysicsMode'] === 'liquid' &&
            dropView18.settings?.savedDiff?.['autoResp'] === true &&
            perfView18.quality?.['stack'] === 'unavailable-longtask-api' &&
            dropView18.stateDto?.['cfgAutoResp'] === 'off' && dropView18.stateDto?.['cfgPhysics'] === 'liquid' &&
            dropPinnedView.releaseCommit === 'b'.repeat(40) &&
            body18.indexOf('LMexpress/engine/core/world/ws-lifecycle.js#L308') >= 0 &&
            body18.indexOf('Player settings snapshot') >= 0 &&
            wsLifecycleSrc.indexOf('_lmPreCloseOwner') >= 0 &&
            diagSvcSrc.indexOf('publicReleaseReader') >= 0,
            J2({ post18, badSetPost, builtB: builtV2.build, cdnSrc, bSet: builtV2.settings, dSet: dropView18?.settings, w2, p2, w1, dropQ: dropView18?.quality, perfQ: perfView18?.quality, st: dropView18?.stateDto, pin: dropPinnedView?.releaseCommit, bodyHasLink: body18.indexOf('ws-lifecycle.js#L308') >= 0 }));
    } catch (err) {
        check('#264 DCE-18 end-to-end', false, String(err));
    }
    /* #264 DCE-22 / DCE-21 Acceptance Tests: real caught stacks + causeFrames, async origin ep/gen isolation,
     * sparse caller capture + 10k cap, freeze slow-scope attribution + long-task unavailability, v3 /report + /config + JS->TS maps */
    try {
        /* 1) Caught nested error: original caught stack != detector stack + causeFrames */
        const t1Ctx = senderContext();
        t1Ctx.run('legendmod = { serverType: "agario", play: true, isSocketOpen: function () { return true; }, cells: [1], playerCells: [1] }; lmDiagSetEnabled(true);');
        t1Ctx.run('lmDiagCaptureCodeCallSite = function () { return ["LMexpress/engine/core/render/render-2d-overlays.js:612:9 render"]; };');
        t1Ctx.run(`(function () {
            var rootErr = new RangeError("bad packet length");
            rootErr.stack = "RangeError: bad packet length\\n    at parseWorld (https://www.legendmod.ml/LMexpress/engine/core/world/ws-packet-guard.js:42:11)";
            var wrapErr = new TypeError("render failed");
            wrapErr.cause = rootErr;
            wrapErr.stack = "TypeError: render failed\\n    at drawStep (https://www.legendmod.ml/LMexpress/engine/core/render/render-frame.js:88:5)\\n    at onFrame (https://www.legendmod.ml/LMexpress/engine/core/render/render-2d-overlays.js:605:7)";
            lmDiagCode("caught.render", "render-catch", undefined, { stage: "render", outcome: "failed" }, undefined, undefined, { error: wrapErr });
        })()`);
        const g1 = t1Ctx.run('JSON.parse(JSON.stringify(window._lmErrorGroups.byKey["code|code|caught.render|render-catch"]))') as {
            at: string[]; stackSample?: { kind: string; exceptionType?: string; exceptionFrames?: string[]; detectorFrames?: string[]; causeFrames?: string[][] };
        };

        /* 2) Async initiation stack + ep/gen isolation */
        const t2Ctx = senderContext();
        t2Ctx.run('legendmod = { serverType: "agario", play: false, isSocketOpen: function () { return false; } }; lmDiagSetEnabled(true);');
        t2Ctx.run('lmParseStackMeta = function (raw) { if (String(raw).indexOf("diag-origin") >= 0) return { frames: ["LMexpress/engine/core/world/ws-client.js:625:18 _lmConnBind"], totalFrames: 1 }; return { frames: ["LMexpress/engine/core/world/ws-lifecycle.js:295:14 onClose"], totalFrames: 1 }; };');
        t2Ctx.run('window._t2Ep = lmDiagBeginEp();');
        t2Ctx.run('window._t2TokOk = lmDiagAsyncOrigin("ws-lifecycle", "connTransition", window._t2Ep);');
        t2Ctx.run('window._t2TokWrongEp = lmDiagAsyncOrigin("ws-lifecycle", "connTransition", window._t2Ep + 99);');
        t2Ctx.run('lmDiagSetEnabled(false); lmDiagSetEnabled(true); window._t2TokStaleGen = Object.assign({}, window._t2TokOk, { consentGen: window._t2TokOk.consentGen });');
        t2Ctx.run('window._t2FreshTok = lmDiagAsyncOrigin("ws-lifecycle", "connTransition", window._t2Ep);');
        t2Ctx.run('lmDiagCode("world.reconnect-gave-up", "active", undefined, { phase: "active", close: "abnormal", clean: "no", origin: "remote-or-net", server: "agario", world: "no", tries: 5, max: 5, openS: 1, net: "online", vis: "visible", ren: "webgl2", next: "give-up" }, window._t2Ep, undefined, { asyncOrigin: window._t2FreshTok });');
        t2Ctx.run('lmDiagCode("world.refused", "pre-241", undefined, { phase: "pre-241", close: "normal", clean: "yes", origin: "server", server: "agario", world: "no", tries: 1, max: 5, openS: 0, net: "online", vis: "visible", ren: "webgl2", next: "stop" }, window._t2Ep, undefined, { asyncOrigin: window._t2TokWrongEp });');
        t2Ctx.run('lmDiagCode("caught.connect", "sync-throw", undefined, { stage: "connect", outcome: "failed" }, window._t2Ep, undefined, { asyncOrigin: window._t2TokStaleGen });');
        const g2Ok = t2Ctx.run('JSON.parse(JSON.stringify(window._lmErrorGroups.byKey["code|code|world.reconnect-gave-up|active"].stackSample))') as { asyncOriginFrames?: string[] };
        const g2BadEp = t2Ctx.run('JSON.parse(JSON.stringify(window._lmErrorGroups.byKey["code|code|world.refused|pre-241"].stackSample))') as { asyncOriginFrames?: string[] };
        const g2BadGen = t2Ctx.run('JSON.parse(JSON.stringify(window._lmErrorGroups.byKey["code|code|caught.connect|sync-throw"].stackSample))') as { asyncOriginFrames?: string[] };

        /* 3) Sparse stack capture & caller identity preservation + 10k cap */
        const t3Ctx = senderContext();
        t3Ctx.run('lmDiagSetEnabled(true); window._t3Calls = 0; window._t3Site = "LMexpress/engine/core/world/ws-lifecycle.js:100:5 siteA"; lmDiagCaptureCodeCallSite = function () { window._t3Calls++; return [window._t3Site]; };');
        t3Ctx.run('lmDiagCode("world.packet-rejected", "bad");');
        t3Ctx.run('window._t3Site = "LMexpress/engine/core/world/ws-packet-guard.js:45:9 siteB"; lmDiagCode("world.packet-rejected", "bad");');
        t3Ctx.run('window._t3Site = "LMexpress/engine/core/world/ws-client.js:10:1 siteC"; lmDiagCode("world.packet-rejected", "bad");');
        t3Ctx.run('window._t3Site = "LMexpress/engine/core/world/ws-actions.js:20:1 siteD"; lmDiagCode("world.packet-rejected", "bad");');
        t3Ctx.run('window._t3Site = "LMexpress/engine/core/world/ws-spawn.js:30:1 siteE"; lmDiagCode("world.packet-rejected", "bad"); lmDiagCode("world.packet-rejected", "bad");');
        const t3CallsAfter6 = t3Ctx.run('window._t3Calls') as number;
        t3Ctx.run('window._lmErrorGroups.byKey["code|code|world.packet-rejected|bad"].n = 10000; lmDiagCode("world.packet-rejected", "bad");');
        const t3CallsAfter10k = t3Ctx.run('window._t3Calls') as number;
        const t3SampleCount = t3Ctx.run('window._lmErrorGroups.byKey["code|code|world.packet-rejected|bad"].alt.length') as number;

        /* 4) Freeze slow-scope attribution + perf.long-task unavailable stack */
        let fzClock = 1000;
        const fzCtx: Record<string, unknown> = {
            Math, Number, String, JSON, Object, Array, WeakMap, Uint8Array, Uint16Array, Int16Array, Int32Array, Float32Array, Float64Array,
            Date: { now: () => fzClock },
            performance: { now: () => fzClock },
            setInterval: () => 1, clearInterval: () => undefined, setTimeout: () => 1, clearTimeout: () => undefined,
            legendmod: { freeze: null, play: true },
            window: null as unknown
        };
        fzCtx['window'] = fzCtx;
        vm.createContext(fzCtx);
        vm.runInContext(fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/profiler-net.js'), 'utf8'), fzCtx);
        const fzSummary = vm.runInContext(`(function () {
            var fzApi = window._lmProfilerNet;
            var fz = fzApi.freeze;
            fz.start({ triggerMs: 250 });
            fzApi.rafIn(1000, true);
            var hPkt = fz.enterScope(0, 0);
            var hApply = fz.enterScope(1, 0);
            window._advance = 1080;
            fz.leaveScope(hApply);
            window._advance = 1140;
            fz.leaveScope(hPkt);
            fz.noteSlowStep(2, 5, 1100);
            fz.noteSlowStep(3, 120, 1130);
            fz.noteSlowStep(0, 30, 1135);
            fzApi.frame(120);
            window._advance = 1260;
            fzApi.rafOut(1140, false);
            window._netNone = fz.summarizeInterval(1200, 1260);
            return fz.summarizeInterval(1000, 1260);
        })()`, ((): Record<string, unknown> => {
            Object.defineProperty(fzCtx, '_advance', { set(v: number) { fzClock = v; } });
            return fzCtx;
        })()) as { stallMs: number; measuredMs: number; unattributedMs: number; confidence: string; cpuProfiler?: string; slowStep?: { name: string; ms: number }; topScopes?: Array<{ stage: string; exclusiveMs: number }> };
        const fzSubStages = vm.runInContext(`(function () {
            var fzApi = window._lmProfilerNet, fz = fzApi.freeze;
            fzApi.rafIn(2000, true);
            var hGrid = fz.enterScope(23, 0);
            var hBg = fz.enterScope(26, 0);
            window._advance = 2045;
            fz.leaveScope(hBg);
            var hMap = fz.enterScope(27, 0);
            var hSec = fz.enterScope(41, 0);
            window._advance = 2095;
            fz.leaveScope(hSec);
            var hBrd = fz.enterScope(42, 0);
            window._advance = 2165;
            fz.leaveScope(hBrd);
            fz.leaveScope(hMap);
            fz.leaveScope(hGrid);
            fzApi.rafOut(2165, false);
            return fz.summarizeInterval(2000, 2165);
        })()`, fzCtx) as { topScopes?: Array<{ stage: string; exclusiveMs: number }> };
        const fzPktSubStages = vm.runInContext(`(function () {
            var fzApi = window._lmProfilerNet, fz = fzApi.freeze;
            window._advance = 2800;
            fzApi.rafIn(2800, true);
            var hPkt = fz.enterScope(25, 0);
            var hDec = fz.enterScope(39, 0);
            window._advance = 2845;
            fz.leaveScope(hDec);
            var h102 = fz.enterScope(40, 0);
            window._advance = 2925;
            fz.leaveScope(h102);
            fz.leaveScope(hPkt);
            fzApi.rafOut(2925, false);
            return fz.summarizeInterval(2800, 2925);
        })()`, fzCtx) as { topScopes?: Array<{ stage: string; exclusiveMs: number }> };
        const fzCellSubStages = vm.runInContext(`(function () {
            var fzApi = window._lmProfilerNet, fz = fzApi.freeze;
            window._advance = 2500;
            fzApi.rafIn(2500, true);
            var hCell = fz.enterScope(5, 0);
            var hPack = fz.enterScope(28, 0);
            window._advance = 2535;
            fz.leaveScope(hPack);
            var hTxt = fz.enterScope(29, 0);
            window._advance = 2690;
            fz.leaveScope(hTxt);
            var h2d = fz.enterScope(30, 0);
            window._advance = 2740;
            fz.leaveScope(h2d);
            var hOv = fz.enterScope(31, 0);
            window._advance = 2765;
            fz.leaveScope(hOv);
            fz.leaveScope(hCell);
            fzApi.rafOut(2765, false);
            return fz.summarizeInterval(2500, 2765);
        })()`, fzCtx) as { topScopes?: Array<{ stage: string; exclusiveMs: number }> };
        const protoSubSrc = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/proto-arena.js'), 'utf8'), 'proto-arena.js').symbol('handleSubmessage');
        vm.runInContext(`(function () {
            var holder = {};
            window.legendmod = {};
            window.lmDiagCode = function () {};
            window.consoleMsgLM = '';
            window._lmMergeDescriptors = function (_t, d) { holder = d; };
            eval('holder = ({ ' + ${JSON.stringify(protoSubSrc)} + ' })');
            var h = Object.assign(Object.create(holder), {
                _connectSeq: 1, socket: { readyState: 1 }, decompressMessage: function () { return { length: 2, readUInt8: function () { return 16; } }; },
                updateCells: function () { window._advance = 3070; return true; }, countPps: function () {}, _lmWuRx: function () {},
                _lmAbortPkt: function () {}
            });
            var fzApi = window._lmProfilerNet, fz = fzApi.freeze;
            window.clientProfiler = { freeze: fz, recordPacket: function () {} };
            window._advance = 3000;
            fzApi.rafIn(3000, true);
            h.handleSubmessage(new Uint8Array([255, 0]));
            fzApi.rafOut(3070, false);
            window._fzSubWorld = fz.summarizeInterval(3000, 3070);
        })()`, fzCtx);
        const fzSubText = vm.runInContext(`(function () {
            var fzApi = window._lmProfilerNet, fz = fzApi.freeze;
            window._advance = 5000;
            fzApi.rafIn(5000, true);
            var tCell = fz.enterScope(5, 0);
            var tTxt = fz.enterScope(29, 0);
            var tBeg = fz.enterScope(32, 0); window._advance = 5015; fz.leaveScope(tBeg, false);
            var tMk = fz.enterScope(33, 0); window._advance = 5035; fz.leaveScope(tMk, false);
            var tRs = fz.enterScope(34, 0); window._advance = 5065;
            var tUp = fz.enterScope(35, 0); window._advance = 5265; fz.leaveScope(tUp, false);
            fz.leaveScope(tRs, false);
            window._advance = 5270;
            fz.leaveScope(tTxt, false);
            fz.leaveScope(tCell, false);
            fzApi.rafOut(5270, false);
            return fz.summarizeInterval(5000, 5270);
        })()`, fzCtx) as { topScopes?: Array<{ stage: string; exclusiveMs: number }> };
        const fzSubPresent = vm.runInContext(`(function () {
            var fzApi = window._lmProfilerNet, fz = fzApi.freeze;
            window._advance = 6000;
            fzApi.rafIn(6000, true);
            var tSub = fz.enterScope(7, 0);
            var tPp = fz.enterScope(36, 0); window._advance = 6025; fz.leaveScope(tPp, false);
            var tBr = fz.enterScope(37, 0); window._advance = 6085; fz.leaveScope(tBr, false);
            var tSr = fz.enterScope(38, 0); window._advance = 6435; fz.leaveScope(tSr, false);
            fz.leaveScope(tSub, false);
            fzApi.rafOut(6435, false);
            return fz.summarizeInterval(6000, 6435);
        })()`, fzCtx) as { topScopes?: Array<{ stage: string; exclusiveMs: number }> };
        const fzSubPresentCellDetails = vm.runInContext(`(function () {
            var fzApi = window._lmProfilerNet, fz = fzApi.freeze;
            window._advance = 6500;
            fzApi.rafIn(6500, true);
            var hCell = fz.enterScope(5, 0);
            var hCg = fz.enterScope(46, 0); window._advance = 6530; fz.leaveScope(hCg, false);
            var hCe = fz.enterScope(47, 0); window._advance = 6610; fz.leaveScope(hCe, false);
            fz.leaveScope(hCell, false);
            var tBr = fz.enterScope(37, 0);
            var tGd = fz.enterScope(43, 0); window._advance = 6650; fz.leaveScope(tGd, false);
            var tBs = fz.enterScope(44, 0); window._advance = 6740; fz.leaveScope(tBs, false);
            var tOv = fz.enterScope(45, 0); window._advance = 6785; fz.leaveScope(tOv, false);
            fz.leaveScope(tBr, false);
            fzApi.rafOut(6785, false);
            return fz.summarizeInterval(6500, 6785);
        })()`, fzCtx) as { topScopes?: Array<{ stage: string; exclusiveMs: number }> };
        const fzSubPrepDetails = vm.runInContext(`(function () {
            var fzApi = window._lmProfilerNet, fz = fzApi.freeze;
            window._advance = 6850;
            fzApi.rafIn(6850, true);
            var hPrep = fz.enterScope(4, 0);
            var hUnd = fz.enterScope(56, 0); window._advance = 6865; fz.leaveScope(hUnd, false);
            var hRem = fz.enterScope(57, 0); window._advance = 6875; fz.leaveScope(hRem, false);
            fz.leaveScope(hPrep, false);
            fzApi.rafOut(6875, false);
            return fz.summarizeInterval(6850, 6875);
        })()`, fzCtx) as { topScopes?: Array<{ stage: string; exclusiveMs: number }> };
        const fzSubPktDetails = vm.runInContext(`(function () {
            var fzApi = window._lmProfilerNet, fz = fzApi.freeze;
            window._advance = 6900;
            fzApi.rafIn(6900, true);
            var hPkt = fz.enterScope(25, 0);
            var hLb = fz.enterScope(58, 0); window._advance = 6922; fz.leaveScope(hLb, false);
            var hOth = fz.enterScope(59, 0); window._advance = 6935; fz.leaveScope(hOth, false);
            var hRec = fz.enterScope(62, 0); window._advance = 6950; fz.leaveScope(hRec, false);
            fz.leaveScope(hPkt, false);
            fzApi.rafOut(6950, false);
            return fz.summarizeInterval(6900, 6950);
        })()`, fzCtx) as { topScopes?: Array<{ stage: string; exclusiveMs: number }> };
        const fzSubTickGhost = vm.runInContext(`(function () {
            var fzApi = window._lmProfilerNet, fz = fzApi.freeze;
            window._advance = 7000;
            fzApi.rafIn(7000, true);
            var tRf = fz.enterScope(3, 0);
            var tTk = fz.enterScope(48, 0); window._advance = 7045; fz.leaveScope(tTk, false);
            fz.leaveScope(tRf, false);
            var tGd = fz.enterScope(43, 0);
            var tGh = fz.enterScope(49, 0); window._advance = 7075; fz.leaveScope(tGh, false);
            fz.leaveScope(tGd, false);
            fzApi.rafOut(7075, false);
            /* Async RAF skinUploadTick outside rafIn/rafOut: must still summarize by [a, b] */
            var tSu = fz.enterScope(55, 0); window._advance = 7100; fz.leaveScope(tSu, false);
            return fz.summarizeInterval(7000, 7100);
        })()`, fzCtx) as { topScopes?: Array<{ stage: string; exclusiveMs: number }> };
        const fzSubPktPrep = vm.runInContext(`(function () {
            var fzApi = window._lmProfilerNet, fz = fzApi.freeze;
            window._advance = 7400;
            var tLb = fz.enterScope(58, 0); window._advance = 7430; fz.leaveScope(tLb, false);
            var tOt = fz.enterScope(59, 0); window._advance = 7465; fz.leaveScope(tOt, false);
            fzApi.rafIn(7465, true);
            var tUn = fz.enterScope(56, 0); window._advance = 7485;
            var tFd = fz.enterScope(60, 0); window._advance = 7505; fz.leaveScope(tFd, false);
            fz.leaveScope(tUn, false);
            var tRm = fz.enterScope(61, 0); window._advance = 7530; fz.leaveScope(tRm, false);
            fzApi.rafOut(7530, false);
            return fz.summarizeInterval(7400, 7530);
        })()`, fzCtx) as { topScopes?: Array<{ stage: string; exclusiveMs: number }> };
        const fzSubTextPack = vm.runInContext(`(function () {
            var fzApi = window._lmProfilerNet, fz = fzApi.freeze;
            window._advance = 7200;
            fzApi.rafIn(7200, true);
            var tTp = fz.enterScope(29, 0);
            var tMs = fz.enterScope(50, 0); window._advance = 7240; fz.leaveScope(tMs, false);
            var tOs = fz.enterScope(51, 0); window._advance = 7270; fz.leaveScope(tOs, false);
            var tRr = fz.enterScope(52, 0); window._advance = 7295; fz.leaveScope(tRr, false);
            fz.leaveScope(tTp, false);
            var tPk = fz.enterScope(28, 0);
            var tSk = fz.enterScope(53, 0); window._advance = 7335; fz.leaveScope(tSk, false);
            var tGm = fz.enterScope(54, 0); window._advance = 7355; fz.leaveScope(tGm, false);
            fz.leaveScope(tPk, false);
            fzApi.rafOut(7355, false);
            return fz.summarizeInterval(7200, 7355);
        })()`, fzCtx) as { topScopes?: Array<{ stage: string; exclusiveMs: number }> };
        const fzSubWorld = fzCtx['_fzSubWorld'] as { topScopes?: Array<{ stage: string; exclusiveMs: number }> };
        t1Ctx.run('lmDiagCode("perf.long-task", "over-500ms", undefined, { kind: "long-task", ms: 240, state: "playing", vis: "visible", ren: "webgl2", fz: "off" });');
        const g4Lt = t1Ctx.run('JSON.parse(JSON.stringify(window._lmErrorGroups.byKey["code|code|perf.long-task|over-500ms"].stackSample))') as { kind: string; unavailableReason?: string };

        /* 5) DCE-21 + DCE-22 v3 end-to-end: full configuration snapshot + FNV-1a cache + /report & /config + private 400 + JS->TS source map + issueBody */
        const c5 = senderContext();
        c5.run('OgVer = 3.720;');
        c5.run('LM_SETTINGS_DEFAULTS = { autoResp: true, fpsLimit: 60, cellPhysicsMode: "jelly", timeHudTemplate: "", customBgSectorsSymbol: "sym", FacebookIDs: ["secret"] };');
        c5.run('LM_SETTINGS_SCHEMA = { cellPhysicsMode: { choices: ["classic", "jelly", "liquid"] }, timeHudTemplate: { choices: ["", "%H:%i:%s", "%Y-%m-%d %H:%i:%s", "%d.%m.%Y, %H:%i:%s", "%m/%d/%Y %h:%i:%s %A", "%d/%m/%Y %h:%i:%s %A"] }, fpsLimit: { range: [0, 240, 10] } };');
        c5.run('defaultmapsettings = { autoResp: false, fpsLimit: 140, cellPhysicsMode: "liquid", timeHudTemplate: "%d.%m.%Y, %H:%i:%s", customBgSectorsSymbol: "priv-sym", FacebookIDs: ["secret"] };');
        c5.run('lmSettingsUserView = function () { return { autoResp: true, fpsLimit: 140, cellPhysicsMode: "liquid" }; };');
        c5.run('lmSettingsHeldSnapshot = function () { return { autoResp: { owner: "autoplay", forced: false, user: true, lock: true } }; };');
        c5.run('LM_THEME_DEFAULTS = { darkTheme: false, menuBg: "", gridColor: "#112233" }; LM_THEME_SCHEMA = { gridColor: { color: true } };');
        c5.run('defaultSettings = { darkTheme: true, menuBg: "https://evil.invalid/nick.png", gridColor: "#445566" };');
        c5.run('hotkeys = { macroFeed: { label: "Feed", default: "E", type: "key", keys: ["W"], nick: "SecretNick" } }; hotkeysCommand = { attack: { default: "1" } };');
        c5.run('LMGamepad = { getMap: function () { return { split: "Button0", url: "https://evil.invalid/leak" }; } };');
        c5.run('localStorage.setItem("lmHudLayouts", JSON.stringify({ activeId: "custom", layouts: { custom: { name: "SecretProfileName", boxes: { minimap: { x: 10, y: 20, w: 200, h: 200, v: true } } } } }));');
        c5.run('localStorage.setItem("lm-mobile-prefs", JSON.stringify({ mobileHudScale: 1.25 }));');
        c5.run('localStorage.setItem("lang", "el"); localStorage.setItem("lmThemeWorkshop", JSON.stringify({ themes: [{}, {}] }));');
        c5.run('lmDiagSetEnabled(true);');
        c5.run('lmDiagCaptureCodeCallSite = function () { return ["LMexpress/engine/core/bundle/core-02.js:10:5 test"]; };');
        c5.run('lmDiagCode("world.stall", "playing", undefined, { ms: 420, state: "playing", vis: "visible", ren: "webgl2" }, undefined, undefined, { freeze: { stallMs: 260, measuredMs: 200, unattributedMs: 60, confidence: "high", contributors: { frame: 120, packet: 80 }, topScopes: [{ stage: "frame", stageId: 0, role: "main", inclusiveMs: 120, exclusiveMs: 120, overlapMs: 0 }], cpuProfiler: "unavailable" } });');
        const cfgPair1 = c5.run('lmBuildDiagnosticConfiguration()') as { hash: string; config: Record<string, unknown> };
        const cfgPair2 = c5.run('lmBuildDiagnosticConfiguration()') as { hash: string; config: Record<string, unknown> };
        const builtV3 = JSON.parse((c5.run('lmDiagBuild()') as { body: string }).body) as { v: number; build: string; session: string; incidents: unknown[]; configHash?: string; configuration?: Record<string, unknown> };
        const cfgJson = JSON.stringify(cfgPair1.config);
        const tsMapsText = fs.readFileSync(path.join(root, 'knowledge/ts-source-maps.json'), 'utf8');
        const sampleJsEntry = JSON.parse(tsMapsText) as { version: number; files: Record<string, { ts: string; m: string }> };
        const firstMappedJs = 'LMexpress/engine/core/world/ws-lifecycle.js';
        const wsJsLines = fs.readFileSync(path.join(root, firstMappedJs), 'utf8').split('\n');
        const wsCodeLine = wsJsLines.findIndex((x) => x.indexOf('LM#_lmConnTo') >= 0 || x.indexOf('onClose(') >= 0) + 1 || 50;
        const wsCodeCol = Math.max(1, (wsJsLines[wsCodeLine - 1] || '').search(/\S/) + 1);
        const mappedTsHit = mod.tsMapOf(tsMapsText, firstMappedJs, wsCodeLine, wsCodeCol);

        const srv3 = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => c5.clock });
        const cfgUpload = srv3.handle({ method: 'POST', path: '/diag/v1/config', query: new URLSearchParams(), headers: {}, ip: 'c5', body: JSON.stringify({ v: 3, session: builtV3.session, build: builtV3.build, configHash: cfgPair1.hash, configuration: cfgPair1.config }) });
        const wrongHash = (cfgPair1.hash[0] === '0' ? '1' : '0') + cfgPair1.hash.slice(1);
        const badDigest = srv3.handle({ method:'POST', path:'/diag/v1/config', query:new URLSearchParams(), headers:{}, ip:'a7-config-test', body:JSON.stringify({v:3,session:builtV3.session,build:builtV3.build,configHash:wrongHash,configuration:cfgPair1.config}) });
        const badCfgUpload = srv3.handle({ method: 'POST', path: '/diag/v1/config', query: new URLSearchParams(), headers: {}, ip: 'c5', body: JSON.stringify({ v: 3, session: builtV3.session, build: builtV3.build, configHash: cfgPair1.hash, configuration: Object.assign({}, cfgPair1.config, { extras: { url: 'https://evil.invalid/leak' } }) }) });
        const badTimeTpl = srv3.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'c5', body: JSON.stringify({ v: 2, batchId: 'd22badtpl000000001', session: builtV3.session, build: builtV3.build, env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, incidents: [{ kind: 'code', cls: 'code', src: 'world.stall', why: 'playing', n: 1 }], settings: { effective: { timeHudTemplate: 'https://evil.invalid' } } }) });
        const badSchemaRes = srv3.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'c5', body: JSON.stringify({ v: 9, batchId: 'd22badv90000000001', session: builtV3.session, build: builtV3.build, env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, incidents: [{ kind: 'code', cls: 'code', src: 'world.stall', why: 'playing', n: 1 }] }) });

        /* #264: real defaults (including empty & override clock templates) pass validation; ordinary 400 never downgrades; split /config precedes /report */
        const actual = senderContext();
        const actualSource = sourceAst.symbols(fs.readFileSync(path.join(root, 'LMexpress/engine/core/settings/map-settings.js'), 'utf8'), 'map-settings.js');
        actual.run(actualSource.symbol('defaultmapsettings') + '\n' + actualSource.symbol('LM_SETTINGS_DEFAULTS') + '\n' + actualSource.symbol('LM_SETTINGS_SCHEMA'));
        const clockChoices = actual.run('LM_SETTINGS_SCHEMA.timeHudTemplate.choices') as string[];
        const acceptedClockChoices = clockChoices.every((choice, idx) => {
            actual.run('defaultmapsettings.timeHudTemplate = ' + JSON.stringify(choice) + '; lmSettingsHeldSnapshot = function () { return { timeHudTemplate: { owner: "hud", forced: ' + JSON.stringify(choice) + ', user: "", lock: true } }; };');
            const pair = actual.run('lmBuildDiagnosticConfiguration()') as { hash: string; config: Record<string, unknown> };
            const res = srv3.handle({ method: 'POST', path: '/diag/v1/config', query: new URLSearchParams(), headers: {}, ip: 'clock-' + idx, body: JSON.stringify({ v: 3, session: 'sessionclock001', build: '3.999', configHash: pair.hash, configuration: pair.config }) });
            return res.status === 202;
        });
        actual.run('lmDiagSetEnabled(true); lmDiagCode("world.stall", "major-playing");');
        actual.advance(60000);
        const rejected = actual.fetches[actual.fetches.length - 1]!;
        rejected.resolve(400, { error: 'invalid report', reason: 'configuration' });
        await new Promise<void>((r) => setImmediate(r));
        const recovered = actual.fetches[actual.fetches.length - 1]!;
        const rejectedBody = JSON.parse(rejected.body) as Record<string, unknown>;
        const recoveredBody = JSON.parse(recovered.body) as Record<string, unknown>;
        const cfgRefusalRecovered = recovered !== rejected && rejectedBody['batchId'] === recoveredBody['batchId'] &&
            J(rejectedBody['incidents']) === J(recoveredBody['incidents']) &&
            recoveredBody['configuration'] === undefined && recoveredBody['configHash'] === undefined &&
            actual.run('lmDiagState.stats.configOmitted') === 1;
        recovered.resolve(202);
        await new Promise<void>((r) => setImmediate(r));
        const splitCtx = senderContext();
        splitCtx.run('OgVer = 3.720; hotkeys = {}; lmDiagSetEnabled(true);');
        splitCtx.run('LM_SETTINGS_DEFAULTS = {}; defaultmapsettings = {}; LM_SETTINGS_SCHEMA = {};');
        for (let si = 0; si < 200; si++) splitCtx.run('LM_SETTINGS_DEFAULTS["set_' + si + '_' + 's'.repeat(28) + '"] = 0; defaultmapsettings["set_' + si + '_' + 's'.repeat(28) + '"] = ' + (si + 1) + ';');
        splitCtx.run('localStorage.setItem("lmHudLayouts", JSON.stringify({ activeId: "custom", layouts: { custom: { boxes: { ' + Array.from({ length: 48 }, (_, bi) => '"box' + bi + '":{"x":' + bi + ',"y":' + bi + ',"w":200,"h":120,"v":true}').join(',') + ' } } } }));');
        for (let hi = 0; hi < 120; hi++) splitCtx.run('hotkeys["hk_' + hi + '_' + 'x'.repeat(24) + '"] = { default: "F1", keys: ["F2"] };');
        const splitFrames = Array.from({ length: 10 }, (_, fi) => '    at f_' + fi + ' (https://www.legendmod.ml/LMexpress/engine/core/render/render_a' + 'a'.repeat(25) + '.js:' + (10 + fi) + ':5)').join('\\n');
        splitCtx.run('lmNoteErrorGroup("error", "Err ' + 'm'.repeat(60) + '", "https://www.legendmod.ml/LMexpress/engine/core/render/render_a' + 'a'.repeat(25) + '.js?v=3999", 10, "TypeError: x\\n' + splitFrames + '", "", Date.now());');
        splitCtx.advance(5000);
        const cfgReqBeforeAck = splitCtx.fetches.length === 1 && /\/diag\/v1\/config$/.test(splitCtx.fetches[0]!.url);
        if (splitCtx.fetches[0]) splitCtx.fetches[0].resolve(202, { ok: true });
        await new Promise<void>((r) => setImmediate(r));
        const repReqAfterAck = splitCtx.fetches.length === 2 && /\/diag\/v1\/report$/.test(splitCtx.fetches[1]!.url) && splitCtx.fetches[1]!.body.indexOf('"configuration":') < 0 && splitCtx.fetches[1]!.body.indexOf('"configHash":') >= 0;
        check('#264 clock choices validate; configuration-only refusal preserves incident batch without downgrading; split config ACK before report',
            acceptedClockChoices && badDigest.status === 400 &&
            actual.run('lmDiagState.schemaCap') === 3 &&
            actual.fetches.length === 2 && cfgRefusalRecovered &&
            actual.run('lmDiagState.pending') === null &&
            badTimeTpl.status === 400 && (badTimeTpl.body as { error?: string; reason?: string }).error === 'invalid report' && (badTimeTpl.body as { reason?: string }).reason === 'settings' &&
            badSchemaRes.status === 400 && (badSchemaRes.body as { error?: string; supportedSchema?: number }).error === 'unsupported schema' && (badSchemaRes.body as { supportedSchema?: number }).supportedSchema === 3 &&
            cfgReqBeforeAck && repReqAfterAck,
            { clockChoices, acceptedClockChoices, schema: actual.run('lmDiagState.schemaCap'), requests: actual.fetches.length, badTimeTpl: badTimeTpl.body, badSchemaRes: badSchemaRes.body, splitUrls: splitCtx.fetches.map((f) => f.url) });
        const repSplit = srv3.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'c5', body: JSON.stringify({ v: 3, batchId: 'd22batch0000000001', session: builtV3.session, build: builtV3.build, env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, configHash: cfgPair1.hash, incidents: builtV3.incidents }) });
        const repInline = srv3.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'c5', body: JSON.stringify({ v: 3, batchId: 'd22batch0000000002', session: builtV3.session, build: builtV3.build, env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, incidents: [{ kind: 'code', cls: 'code', src: 'world.closed-abnormal', why: 'dropped', at: [firstMappedJs + ':' + wsCodeLine + ':' + wsCodeCol + ' onClose'], n: 1 }], configuration: cfgPair1.config }) });
        const stallId3 = mod.incidentId({ kind: 'code', cls: 'code', src: 'world.stall', fn: 'playing', text: '' });
        const closeId3 = mod.incidentId({ kind: 'code', cls: 'code', src: 'world.closed-abnormal', fn: 'dropped', text: '' });
        const stallView3 = srv3.view(stallId3) as DiagView & { freezeSummary?: { stallMs: number; confidence: string; topScopes?: unknown[] }; configuration?: { version: number; hud?: unknown; extras?: Record<string, unknown> } | null; reportSchema?: number };
        const gh3 = Object.assign(fakeGithub(), {
            findVersionCommit: async () => 'c'.repeat(40),
            readFileAt: async (_sha: string, fp: string) => fp === 'knowledge/ts-source-maps.json' ? tsMapsText : null
        });
        await srv3.handleAsync({ method: 'GET', path: '/diag/v1/admin/incidents/' + closeId3, query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, gh3);
        const closeView3 = srv3.view(closeId3) as DiagView & { places?: Array<{ frame: string; ts: string }>; configuration?: { settings: { overrides?: Record<string, unknown> } } | null };
        await srv3.handleAsync({ method: 'POST', path: '/diag/v1/admin/incidents/' + closeId3 + '/issue', query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, gh3);
        const body3 = gh3.issues[0]?.body || '';

        const d22Checks: Record<string, boolean> = {
            g1Kind: g1.stackSample?.kind === 'caught-exception' && g1.stackSample.exceptionType === 'TypeError',
            g1Exc: (g1.stackSample?.exceptionFrames?.[0] || '').indexOf('render-frame.js:88:5') >= 0,
            g1Det: (g1.stackSample?.detectorFrames?.[0] || '').indexOf('render-2d-overlays.js:612:9') >= 0,
            g1Cause: (g1.stackSample?.causeFrames?.[0]?.[0] || '').indexOf('ws-packet-guard.js:42:11') >= 0,
            g2Ok: (g2Ok.asyncOriginFrames?.[0] || '').indexOf('ws-client.js:625:18') >= 0,
            g2Isolated: !g2BadEp.asyncOriginFrames && !g2BadGen.asyncOriginFrames,
            t3: t3CallsAfter6 === 4 && t3CallsAfter10k === 4 && t3SampleCount === 3,
            fz: fzSummary.stallMs === 260 && fzSummary.slowStep?.name === 'net-tick:unit3' && fzSummary.slowStep.ms === 120 && !(vm.runInContext('window._netNone', fzCtx) as { slowStep?: unknown } | null)?.slowStep && fzSummary.measuredMs > 0 && fzSummary.cpuProfiler === 'unavailable' && (fzSummary.topScopes?.length || 0) >= 1 &&
                (fzSubStages.topScopes || []).some((sc) => sc.stage === 'render-frame.ts:background' && sc.exclusiveMs === 45) &&
                (fzSubStages.topScopes || []).some((sc) => sc.stage === 'render-frame.ts:sectors' && sc.exclusiveMs === 50) &&
                (fzSubStages.topScopes || []).some((sc) => sc.stage === 'render-frame.ts:borders' && sc.exclusiveMs === 70) &&
                (fzPktSubStages.topScopes || []).some((sc) => sc.stage === 'proto-arena.ts:decompress' && sc.exclusiveMs === 45) &&
                (fzPktSubStages.topScopes || []).some((sc) => sc.stage === 'packet-dispatcher.ts:op102' && sc.exclusiveMs === 80) &&
                (fzCellSubStages.topScopes || []).some((sc) => sc.stage === 'render-pixi-cells.ts:pack' && sc.exclusiveMs === 35) &&
                (fzCellSubStages.topScopes || []).some((sc) => sc.stage === 'render-pixi-cells.ts:textPass' && sc.exclusiveMs === 155) &&
                (fzCellSubStages.topScopes || []).some((sc) => sc.stage === 'render-frame.ts:cellDraw2d' && sc.exclusiveMs === 50) &&
                (fzCellSubStages.topScopes || []).some((sc) => sc.stage === 'render-frame.ts:overCells' && sc.exclusiveMs === 25) &&
                (fzSubText?.topScopes || []).some((sc) => sc.stage === 'render-pixi-label-atlas.ts:textUpload' && sc.exclusiveMs === 200) &&
                (fzSubText?.topScopes || []).some((sc) => sc.stage === 'render-pixi-label-atlas.ts:textRaster' && sc.exclusiveMs === 30) &&
                (fzSubText?.topScopes || []).some((sc) => sc.stage === 'render-pixi-label-atlas.ts:textMarks' && sc.exclusiveMs === 20) &&
                (fzSubText?.topScopes || []).some((sc) => sc.stage === 'render-pixi-text.ts:textBegin' && sc.exclusiveMs === 15) &&
                (fzSubPresent?.topScopes || []).some((sc) => sc.stage === 'render-pixi-init.ts:pixiStageRender' && sc.exclusiveMs === 350) &&
                (fzSubPresent?.topScopes || []).some((sc) => sc.stage === 'render-pixi-init.ts:presentBridge' && sc.exclusiveMs === 60) &&
                (fzSubPresent?.topScopes || []).some((sc) => sc.stage === 'render-pixi-init.ts:presentPrep' && sc.exclusiveMs === 25) &&
                (fzSubPresentCellDetails?.topScopes || []).some((sc) => sc.stage === 'render-pixi-init.ts:bridgeSync' && sc.exclusiveMs === 90) &&
                (fzSubPresentCellDetails?.topScopes || []).some((sc) => sc.stage === 'render-pixi-cells.ts:cellEffects' && sc.exclusiveMs === 80) &&
                (fzSubPresentCellDetails?.topScopes || []).some((sc) => sc.stage === 'render-frame-layers.ts:pixiOverlay' && sc.exclusiveMs === 45) &&
                (fzSubPresentCellDetails?.topScopes || []).some((sc) => sc.stage === 'render-pixi-world.ts:gridDraw' && sc.exclusiveMs === 40) &&
                (fzSubPresentCellDetails?.topScopes || []).some((sc) => sc.stage === 'render-scene-gate.ts:canScene' && sc.exclusiveMs === 30) &&
                (fzSubPrepDetails?.topScopes || []).some((sc) => sc.stage === 'render-frame.ts:underCells' && sc.exclusiveMs === 15) &&
                (fzSubPrepDetails?.topScopes || []).some((sc) => sc.stage === 'render-frame.ts:removedCompact' && sc.exclusiveMs === 10) &&
                (fzSubPktDetails?.topScopes || []).some((sc) => sc.stage === 'packet-dispatcher.ts:opLb' && sc.exclusiveMs === 22) &&
                (fzSubPktDetails?.topScopes || []).some((sc) => sc.stage === 'packet-dispatcher.ts:opOther' && sc.exclusiveMs === 13) &&
                (fzSubPktDetails?.topScopes || []).some((sc) => sc.stage === 'packet-dispatcher.ts:recCheck' && sc.exclusiveMs === 15) &&
                (fzSubTickGhost?.topScopes || []).some((sc) => sc.stage === 'render-pixi-init.ts:pixiTick' && sc.exclusiveMs === 45) &&
                (fzSubTickGhost?.topScopes || []).some((sc) => sc.stage === 'render-pixi-fx.ts:ghostMask' && sc.exclusiveMs === 30) &&
                (fzSubTickGhost?.topScopes || []).some((sc) => sc.stage === 'render-pixi-skin-gpu.ts:skinUploadTick' && sc.exclusiveMs === 25) &&
                (fzSubPktPrep?.topScopes || []).some((sc) => sc.stage === 'packet-dispatcher.ts:opLb' && sc.exclusiveMs === 30) &&
                (fzSubPktPrep?.topScopes || []).some((sc) => sc.stage === 'packet-dispatcher.ts:opOther' && sc.exclusiveMs === 35) &&
                (fzSubPktPrep?.topScopes || []).some((sc) => sc.stage === 'render-frame.ts:underCells' && sc.exclusiveMs === 20) &&
                (fzSubPktPrep?.topScopes || []).some((sc) => sc.stage === 'render-2d-borders-food.ts:drawFood' && sc.exclusiveMs === 20) &&
                (fzSubPktPrep?.topScopes || []).some((sc) => sc.stage === 'render-frame.ts:removedCells' && sc.exclusiveMs === 25) &&
                (fzSubTextPack?.topScopes || []).some((sc) => sc.stage === 'render-pixi-text.ts:textMesh' && sc.exclusiveMs === 40) &&
                (fzSubTextPack?.topScopes || []).some((sc) => sc.stage === 'render-pixi-cells.ts:ordSlot' && sc.exclusiveMs === 30) &&
                (fzSubTextPack?.topScopes || []).some((sc) => sc.stage === 'render-pixi-gl.ts:textRawReset' && sc.exclusiveMs === 25) &&
                (fzSubTextPack?.topScopes || []).some((sc) => sc.stage === 'render-pixi-cell-pack.ts:packSkin' && sc.exclusiveMs === 40) &&
                (fzSubTextPack?.topScopes || []).some((sc) => sc.stage === 'render-pixi-cell-pack.ts:packGeom' && sc.exclusiveMs === 20) &&
                (fzSubWorld.topScopes || []).some((sc) => sc.stage === 'ws-receive.ts:worldApply' && sc.exclusiveMs === 70),
            g4Lt: g4Lt.kind === 'unavailable' && g4Lt.unavailableReason === 'long-task-api',
            cfgSafe: cfgPair1.hash === cfgPair2.hash && builtV3.v === 3 &&
                (cfgPair1.config as { settings?: { effective?: Record<string, unknown> } }).settings?.effective?.['FacebookIDs'] === undefined &&
                cfgJson.indexOf('SecretNick') < 0 && cfgJson.indexOf('SecretProfileName') < 0 && cfgJson.indexOf('evil.invalid') < 0 && cfgJson.indexOf('"secret"') < 0 &&
                cfgJson.indexOf('"lang":"el"') >= 0 && cfgJson.indexOf('"themeWorkshopPresetCount":2') >= 0,
            srvPosts: cfgUpload.status === 202 && badCfgUpload.status === 400 && badTimeTpl.status === 400 && repSplit.status === 202 && repInline.status === 202,
            stallV3: stallView3.reportSchema === 3 && stallView3.freezeSummary?.stallMs === 260 && stallView3.configuration?.version === 1,
            tsMapped: /:\d+:\d+$/.test(mappedTsHit) && /:\d+:\d+$/.test(closeView3.places?.[0]?.ts || ''),
            bodyPin: body3.indexOf('https://github.com/jimboy3100/jimboy3100.github.io/blob/' + 'c'.repeat(40) + '/' + sampleJsEntry.files[firstMappedJs]!.ts + '#L') >= 0,
            bodySafe: body3.indexOf('SecretNick') < 0 && body3.indexOf('"hud"') < 0
        };
        check('#264 DCE-22 / DCE-21 end-to-end: caught+cause+detector stacks split, asyncOrigin ep/gen isolated, sparse/10k stack cap enforced, freeze scopes attributed, full config JSON immutable & stripped of free strings, TS source map resolved',
            Object.keys(d22Checks).every((k) => d22Checks[k]),
            J2({ failed: Object.keys(d22Checks).filter((k) => !d22Checks[k]), fzSummary, builtV3V: builtV3.v, cfgExtras: (cfgPair1.config as { extras?: unknown }).extras }));

        /* 6) DCE-24 artifact-verified provenance, exact TS location & freeze measurementFrame mapping */
        const revFile = path.join(root, 'LMexpress/engine/bundle/revision.json');
        const revDoc = JSON.parse(fs.readFileSync(revFile, 'utf8')) as { version: number; build: string; revision: string; bundles: string[] };
        const revRaw = fs.readFileSync(revFile, 'utf8');
        const bundle0 = revDoc.bundles[0] || 'LMexpress/engine/bundle/core-01.js';
        const map0Raw = fs.readFileSync(path.join(root, bundle0 + '.map'), 'utf8');
        const map0Parsed = JSON.parse(map0Raw) as { sources?: string[] };
        const bundle0Lines = fs.readFileSync(path.join(root, bundle0), 'utf8').split('\n');
        let bundle0Hit = bundle0 + ':3:11';
        findHit: for (let bl = 1; bl <= Math.min(20, bundle0Lines.length); bl++) {
            for (let bc = 1; bc <= Math.min(400, (bundle0Lines[bl - 1] || '').length); bc += 10) {
                const bh = mod.mapBundleFrame(map0Raw, bundle0, bl, bc);
                if (bh && /:\d+:\d+$/.test(mod.tsMapOf(tsMapsText, bh.path, bh.line, bh.column))) { bundle0Hit = bundle0 + ':' + bl + ':' + bc; break findHit; }
            }
        }
        const revSha = 'd'.repeat(40);
        const srv24 = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => c5.clock });
        const b24Ctx = senderContext();
        b24Ctx.run('OgVer = ' + JSON.stringify(revDoc.build) + '; lmDiagSetEnabled(true);');
        b24Ctx.run('_lmCoreBundleRan = ' + JSON.stringify(Object.fromEntries(revDoc.bundles.map(p=>[path.basename(p),true]))) + '; _lmDiagBundleRevision = ' + JSON.stringify(Object.fromEntries(revDoc.bundles.map(p=>[path.basename(p),revDoc.revision]))) + ';');
        b24Ctx.run('lmDiagCode("world.stall", "playing", undefined, { ms: 320, state: "playing", vis: "visible", ren: "webgl2" }, undefined, undefined, { freeze: { stallMs: 320, measuredMs: 280, unattributedMs: 40, confidence: "high", contributors: { frame: 280 }, topScopes: [{ stage: "ws-packet-guard.ts:handlePacket", stageId: 25, role: "main", inclusiveMs: 280, exclusiveMs: 280, overlapMs: 280, measurementFrame: ' + JSON.stringify(bundle0Hit) + ' }], cpuProfiler: "unavailable" } });');
        const b24Body = JSON.parse((b24Ctx.run('lmDiagBuild()') as { body: string }).body) as { revision?: string; incidents: Array<Record<string, unknown>> };
        b24Ctx.run('delete _lmCoreBundleRan[' + JSON.stringify(path.basename(bundle0)) + '];');
        const partialBody = JSON.parse((b24Ctx.run('lmDiagBuild()') as {body:string}).body) as {revision?:string};
        const partialUnverified = partialBody.revision === undefined;
        const post24 = srv24.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'd24', body: JSON.stringify({ ...b24Body, batchId: 'd24artverify000001' }) });
        const mismatchPost = srv24.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'd24m', body: JSON.stringify({ v: 3, batchId: 'd24artmism00000001', session: 'sessiond24mism01', build: revDoc.build, env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, revision: '0'.repeat(64), incidents: [{ kind: 'code', cls: 'code', src: 'world.closed-abnormal', why: 'dropped', at: [bundle0 + ':1:10 onClose'], n: 1 }] }) });
        const gh24 = Object.assign(fakeGithub(), {
            findRevisionCommit: async (rev: string) => rev === revDoc.revision ? revSha : null,
            readFileAt: async (sha: string, fp: string) => {
                if (sha !== revSha) return null;
                if (fp === 'LMexpress/engine/bundle/revision.json') return revRaw;
                if (fp === 'knowledge/ts-source-maps.json') return tsMapsText;
                if (fp === bundle0 + '.map') return map0Raw;
                return null;
            }
        });
        const det24 = await srv24.handleAsync({ method: 'GET', path: '/diag/v1/admin/incidents/' + stallId3, query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, gh24);
        const view24 = (det24.body as { incident?: DiagView & { metaReleaseCommit?: string; metaSourceMapping?: string; freezeScopePlaces?: Array<{ frame: string; ts: string; artifactVerified?: boolean; commit?: string }>; quality?: { sourceMap?: string } } }).incident;
        const detMis = await srv24.handleAsync({ method: 'GET', path: '/diag/v1/admin/incidents/' + closeId3, query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, gh24);
        const viewMis = (detMis.body as { incident?: DiagView & { releaseCommit?: string; metaReleaseCommit?: string; metaSourceMapping?: string; places?: unknown[] } }).incident;
        await srv24.handleAsync({ method: 'POST', path: '/diag/v1/admin/incidents/' + stallId3 + '/issue', query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }, gh24);
        const issue24Body = gh24.issues[0]?.body || '';
        check('#264 DCE-24 artifact verification & exact TS mapping: content-addressed revision.json verifies bundle maps and measurementFrame TS lines, mismatched revision never falls back',
            b24Body.revision === revDoc.revision && partialUnverified &&
            post24.status === 202 && mismatchPost.status === 202 &&
            !!view24 && view24.quality?.sourceMap === 'artifact-verified' && view24.metaSourceMapping === 'artifact-verified' && view24.metaReleaseCommit === revSha &&
            (view24.freezeScopePlaces || []).some((p) => !!p.artifactVerified && p.commit === revSha && /:\d+:\d+$/.test(p.ts)) &&
            !!viewMis && viewMis.releaseCommit === '' && viewMis.metaSourceMapping === 'unverified' && (viewMis.places || []).length === 0 &&
            issue24Body.includes('Measured slow-operation boundaries') &&
            /https:\/\/github\.com\/jimboy3100\/jimboy3100\.github\.io\/blob\/d{40}\/.*\.ts#L\d+/.test(issue24Body),
            { rev: b24Body.revision, post24: post24.status, sourceMap: view24?.quality?.sourceMap, fsp: view24?.freezeScopePlaces, misCommit: viewMis?.releaseCommit, sourcesCount: map0Parsed.sources?.length, issue24Body: issue24Body.slice(0, 600) });

        /* 7) renderFrame/overlays diagnosticOnly sub-scopes, world openMs/visAgeMs/lastRxOp/lastTxOp, and server rejectedReasons */
        const rfSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/render/render-frame.ts'), 'utf8');
        const ovSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/render/render-2d-overlays.ts'), 'utf8');
        const wsLifeSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/ws-lifecycle.ts'), 'utf8');
        const ntSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/spect/net-tick.ts'), 'utf8');
        const pdSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/packet-dispatcher.ts'), 'utf8');
        const subScopesWired = [4, 5, 22, 23, 24].every((sid) => rfSrc.includes('enterScope(' + sid + ', 0)')) &&
            [6, 8].every((sid) => ovSrc.includes('enterScope(' + sid + ', 0)')) &&
            ntSrc.includes('enterScope(11, 0)') && pdSrc.includes('enterScope(1, 0)') &&
            wsLifeSrc.includes('_lmCloseRx') && wsLifeSrc.includes('_lmCloseTx') &&
            ovSrc.includes('_lmWorldWatchSince') &&
            ovSrc.includes('window._tabShownAt') &&
            ovSrc.includes('_flHasWorld') && ovSrc.includes('_lmKeepMainSuppressed') &&
            !ovSrc.includes('_fl.cells.length > 0') &&
            prSrc.text.includes('lmDiagShortBurst.maxStart = 0');
        const telCtx = senderContext();
        telCtx.run('OgVer = 3.720; lmDiagSetEnabled(true);');
        telCtx.run('lmDiagCode("world.refused", "pre-241", undefined, { phase: "pre-241", close: "abnormal", clean: "no", origin: "remote-or-net", server: "agario", world: "no", tries: 0, max: 8, openS: 0, openMs: 42, visAgeMs: 1250, lastRxOp: 241, lastTxOp: 255, net: "online", vis: "visible", ren: "webgl2", next: "none" });');
        telCtx.run('lmDiagCode("world.stall", "playing", undefined, { kind: "stall", ms: 250, state: "playing", vis: "visible", ren: "webgl2", pps: 20, bufKB: 0, fz: "on", visAgeMs: 900, callbackAgeMs: 123, packetRejectedDelta: 2, packetIgnoredDelta: 3, packetAbortedDelta: 4, worldRejectedDelta: 1 });');
        const telBatch = JSON.parse((telCtx.run('lmDiagBuild()') as { body: string }).body) as { incidents: Array<{ src: string; ev?: Record<string, unknown> }> };
        const srvTel = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => c5.clock });
        const telPost = srvTel.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 't1', body: JSON.stringify({ ...telBatch, batchId: 'telworld0000000001' }) });
        srvTel.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 't2', body: JSON.stringify({ v: 9 }) });
        srvTel.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 't3', body: JSON.stringify({ v: 2, batchId: 'telbadset000000001', session: 'sessiontelbad001', build: '3.999', env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, incidents: [{ kind: 'code', cls: 'code', src: 'world.stall', why: 'playing', n: 1 }], settings: { effective: { timeHudTemplate: 'bad' } } }) });
        srvTel.handle({ method: 'POST', path: '/diag/v1/config', query: new URLSearchParams(), headers: {}, ip: 't4', body: '{}' });
        const telAdmin = srvTel.handle({ method: 'GET', path: '/diag/v1/admin/incidents', query: new URLSearchParams(), headers: { 'x-lm-diag-admin': 'k' }, body: '', ip: 'admin' }).body as { summary?: { rejected?: number; rejectedReasons?: Record<string, number> } };
        const refInc = telBatch.incidents.find((x) => x.src === 'world.refused');
        const stallTelInc = telBatch.incidents.find((x) => x.src === 'world.stall');
        telCtx.run('lmDiagCode("storage.merge-conflict", undefined, undefined, { stage: "write", outcome: "refused", obj: "storage" });');
        const mergeBatch = JSON.parse((telCtx.run('lmDiagBuild()') as { body: string }).body) as { incidents: Array<{ src: string; ev?: Record<string, unknown> }> };
        const mergePost = srvTel.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 't5', body: JSON.stringify({ ...mergeBatch, batchId: 'telmerge0000000001' }) });
        const mergeInc = mergeBatch.incidents.find((x) => x.src === 'storage.merge-conflict');
        /* Behavioral verification: real ws-lifecycle.js onClose() must preserve lastRxOp/lastTxOp past _lmResetFreezeDetector() */
        const wsCalls: Array<{ code: string; ev?: Record<string, unknown> }> = [];
        const lmCloseCtx: Record<string, unknown> = {
            console, Math, Date, Object, Array, Number, String, JSON,
            setTimeout: () => 0, clearTimeout: () => { },
            navigator: { onLine: true },
            document: { visibilityState: 'visible' },
            consoleMsgLM: '[LM]',
            _lmMergeDescriptors: (t: Record<string, unknown>, s: Record<string, unknown>) => Object.assign(t, s),
            lmStateTable: () => ({ to: (_obj: unknown, next: string) => next }), _lmAddrHostIs: () => true, _lmAddrParts: () => ({ host: 'live-arena.agar.io', path: '' }), _lmHostOnly: () => 'live-arena.agar.io',
            lmSetRecLive: () => { }, lmSetLegendWorld: () => { },
            application: { _lmCancelPendingJoin: () => { }, showMenu: () => { } },
            LM: { loginConfirmed: false }, LMEvents: { _has: () => false }, master: { onDisconnect: () => null },
            window: null as unknown,
            legendmod: null as unknown
        };
        const lmObj: Record<string, unknown> = {
            ws: 'wss://live-arena.agar.io:443', serverType: 'agario', connectionIntegrity: true,
            _connectSeq: 1, _connOpenTime: Date.now() - 500, _lmLastWorldUpdate: 0,
            _lmLastRxOp: 241, _lmLastTxOp: 255, clientKey: 0, play: false, cells: [], playerCells: [],
            _lmND: { seq: 1, sent254: true, sent255: true, rx241: false, keyReady: false, worldApplied: false },
            _clearKeepalives: () => { }, flushCellsData: () => { }, _lmClearServerCounts: () => { },
            _lmMbMainLost: () => false
        };
        lmCloseCtx['legendmod'] = lmObj;
        lmCloseCtx['window'] = lmCloseCtx;
        lmCloseCtx['lmDiagCode'] = (code: string, _why?: string, _ctx?: unknown, ev?: Record<string, unknown>) => { wsCalls.push(ev ? { code, ev } : { code }); };
        lmCloseCtx['lmDiagBucketCount'] = (n: number) => String(n);
        lmCloseCtx['lmDiagBucketMs'] = (ms: number) => String(ms);
        vm.runInNewContext(fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/ws-lifecycle.js'), 'utf8'), lmCloseCtx);
        (lmObj['onClose'] as (e: { code: number; wasClean: boolean }) => void)({ code: 1006, wasClean: false });
        const closeOpCall = wsCalls.find((x) => x.code === 'world.refused');
        const ltLead = mod.actionableLead('perf.long-task', 'complete', [{ ev: { ms: 644, state: 'playing' }, n: 1, build: '3.710', first: 1, last: 2 }]);
        const loginLead = mod.actionableLead('login.failed', 'complete', [{ ev: { stage: 'login', outcome: 'server-refused' }, n: 1, build: '3.710', first: 1, last: 2 }]);
        const stallLeadCalls: Array<{ code: string; reason: string | undefined; ev: Record<string, unknown> | undefined }> = [];
        const ovRtSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/render/render-2d-overlays.js'), 'utf8');
        const ovSym = sourceAst.symbols(ovRtSrc, 'render-2d-overlays.js');
        let ovWall = 10000, ovPerf = 5000;
        const ovLm: Record<string, unknown> = {
            play: true, cells: [], playerCells: [], ws: 'wss://live-arena.agar.io:443', pps: 25, ppsLastRequest: 9900,
            socket: { bufferedAmount: 0 },
            isSocketOpen: () => true,
            _lmLastWorldUpdate: 9950,
            lastPacketReceived: 9950,
            lastValidPacket: 9690,
            _lmBadPktN: 1, _lmIgnPktN: 2, _lmAbortedPktN: 0, _lmWuBadN: 3,
            _lmND: { msgAt: 4910 }
        };
        const ovCtx: Record<string, unknown> = {
            console: { log() { }, warn() { }, error() { } },
            Math, Date: { now: () => ovWall }, performance: { now: () => ovPerf },
            document: { hidden: false },
            lmDiagBucketCount: (n: number) => String(n),
            lmDiagBucketMs: (ms: number) => String(ms),
            lmDiagCode: (code: string, reason?: string, _c?: unknown, ev?: Record<string, unknown>) => { stallLeadCalls.push({ code, reason, ev }); },
            legendmod: ovLm
        };
        ovCtx['window'] = ovCtx;
        vm.createContext(ovCtx);
        const ovDr = vm.runInContext('var _lmDr = ({ ' + ovSym.symbol('render') + ' }); _lmDr;', ovCtx) as Record<string, unknown>;
        ovDr['countFps'] = () => { }; ovDr['_lmFrameDue'] = () => true; ovDr['renderFrame'] = () => true;
        ovDr['_lmScheduleFrame'] = () => { }; ovDr['_lmFinishRenderTiming'] = () => { }; ovDr['_lmStallRebase'] = (fl: Record<string, number>) => { ovDr['_lmStallRafGapMax'] = 0; ovDr['_lmStallRafN'] = 0; ovDr['_lmStallBaseBad'] = fl['_lmBadPktN'] || 0; ovDr['_lmStallBaseIgn'] = fl['_lmIgnPktN'] || 0; ovDr['_lmStallBaseAbr'] = fl['_lmAbortedPktN'] || 0; ovDr['_lmStallBaseWu'] = fl['_lmWuBadN'] || 0; };
        ovDr['_lmPixi'] = {}; ovDr['_lmPixiBackendOf'] = () => 'webgl2';
        ovCtx['drawRender'] = ovDr;
        vm.runInContext('drawRender.render(5000)', ovCtx);
        ovLm['_lmBadPktN'] = 4;
        ovLm['_lmWuBadN'] = 5;
        ovWall = 10250; ovPerf = 5120;
        vm.runInContext('drawRender.render(5120)', ovCtx);
        const ovStallEv = stallLeadCalls.find((x) => x.code === 'world.stall')?.ev;
        const evPeakStore = mod.addEvidence(
            mod.addEvidence(undefined, { kind: 'stall', ms: 1014, state: 'playing', vis: 'visible', ren: 'webgl2' }, '3.709', 1, 100, 'mode=agario,state=playing,vis=visible', 'a'.repeat(64)),
            { kind: 'stall', ms: 212, state: 'playing', vis: 'visible', ren: 'webgl2' }, '3.710', 2, 200, 'mode=expandingland,state=playing,vis=visible', 'b'.repeat(64)
        );
        const evPeakParsed = (JSON.parse(evPeakStore) as { samples: Array<{ n: number; build: string; ctx?: string; revision?: string; msMin?: number; msMax?: number; msBuckets?: Record<string, number>; peak?: { ev: { ms: number }; build: string; revision?: string } }> }).samples[0];
        check('#264 render sub-scopes, world/stall timing & opcodes (openMs, visAgeMs, lastRxOp, lastTxOp preserved in onClose), storage.merge-conflict, actionableLead, and server rejectedReasons',
            subScopesWired &&
            evPeakParsed?.n === 3 &&
            evPeakParsed?.build === '3.710' &&
            evPeakParsed?.revision === 'b'.repeat(64) &&
            evPeakParsed?.ctx === 'mode=expandingland,state=playing,vis=visible' &&
            evPeakParsed?.msMin === 212 &&
            evPeakParsed?.msMax === 1014 &&
            evPeakParsed?.msBuckets?.['1000-2999'] === 1 &&
            evPeakParsed?.msBuckets?.['200-499'] === 2 &&
            evPeakParsed?.peak?.ev?.ms === 1014 &&
            evPeakParsed?.peak?.build === '3.709' &&
            evPeakParsed?.peak?.revision === 'a'.repeat(64) &&
            telPost.status === 202 &&
            mergePost.status === 202 &&
            closeOpCall?.ev?.['lastRxOp'] === 241 && closeOpCall?.ev?.['lastTxOp'] === 255 &&
            lmObj['_lmLastRxOp'] === undefined && lmObj['_lmLastTxOp'] === undefined &&
            ltLead.status === 'observed-boundary' && /between frames|compositor|GC/i.test(ltLead.next) &&
            loginLead.status === 'observed-boundary' && /server-refused/.test(loginLead.finding) &&
            ovStallEv?.['callbackAgeMs'] === 210 &&
            ovStallEv?.['packetRejectedDelta'] === 3 &&
            ovStallEv?.['packetIgnoredDelta'] === 0 &&
            ovStallEv?.['packetAbortedDelta'] === 0 &&
            ovStallEv?.['worldRejectedDelta'] === 2 &&
            mergeInc?.ev?.['stage'] === 'write' && mergeInc?.ev?.['outcome'] === 'refused' && mergeInc?.ev?.['obj'] === 'storage' &&
            refInc?.ev?.['openMs'] === 42 && refInc?.ev?.['visAgeMs'] === 1250 && refInc?.ev?.['lastRxOp'] === 241 && refInc?.ev?.['lastTxOp'] === 255 &&
            stallTelInc?.ev?.['visAgeMs'] === 900 && stallTelInc?.ev?.['callbackAgeMs'] === 123 && stallTelInc?.ev?.['packetRejectedDelta'] === 2 && stallTelInc?.ev?.['packetIgnoredDelta'] === 3 && stallTelInc?.ev?.['packetAbortedDelta'] === 4 && stallTelInc?.ev?.['worldRejectedDelta'] === 1 &&
            telAdmin.summary?.rejected === 3 &&
            telAdmin.summary?.rejectedReasons?.['report.schema'] === 1 &&
            telAdmin.summary?.rejectedReasons?.['report.settings'] === 1 &&
            telAdmin.summary?.rejectedReasons?.['config.schema'] === 1,
            { subScopesWired, telPost: telPost.status, mergePost: mergePost.status, closeOpEv: closeOpCall?.ev, ltLead, loginLead, ovStallEv, mergeInc, refEv: refInc?.ev, stallEv: stallTelInc?.ev, summary: telAdmin.summary });
    } catch (err) {
        check('#264 DCE-22 / DCE-21 end-to-end', false, String(err && (err as Error).stack || err));
    }
    /* Real ws-lifecycle.js + lmStateTable: master reconnect give-up must preserve real attempt counts instead of 0. */
    try {
        const gCalls: Array<{ code: string; ev?: Record<string, unknown> }> = [];
        const guardJs = fs.readFileSync(path.join(root, 'LMexpress/engine/core/boot/lib-guard.js'), 'utf8');
        const lcJs = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/ws-lifecycle.js'), 'utf8');
        const gCtx: Record<string, unknown> = {
            console, Math, Date, Object, Array, Number, String, JSON,
            setTimeout: () => 0, clearTimeout: () => { },
            navigator: { onLine: true }, document: { visibilityState: 'visible' },
            consoleMsgLM: '[LM]',
            _lmMergeDescriptors: (t: Record<string, unknown>, s: Record<string, unknown>) => Object.assign(t, s),
            _lmAddrHostIs: (_u: string, hosts: string[]) => Array.isArray(hosts) && hosts.indexOf('agar.io') >= 0, _lmAddrParts: () => ({ host: 'live-arena.agar.io', path: '' }), _lmHostOnly: () => 'live-arena.agar.io',
            lmSetRecLive: () => { }, lmSetLegendWorld: () => { },
            application: { _lmCancelPendingJoin: () => { }, showMenu: () => { } },
            LM: { loginConfirmed: false }, LMEvents: { _has: () => false },
            master: {
                _unexpectedFails: 8, _lmFindAttempts: 0, _lmRealmTries: 0,
                onDisconnect: function (this: Record<string, unknown>) {
                    if (Number(this['_unexpectedFails']) >= 8) { this['_unexpectedFails'] = 0; return 'gave-up'; }
                    if (Number(this['_lmFindAttempts']) >= 3) return 'gave-up';
                    if (Number(this['_lmRealmTries']) >= 1) return 'gave-up';
                    return 'reconnect';
                }
            },
            window: null as unknown, legendmod: null as unknown
        };
        const gLm: Record<string, unknown> = {
            ws: 'wss://live-arena.agar.io:443', serverType: 'agario', connectionIntegrity: true, integrity: true,
            _connectSeq: 1, _connOpenTime: Date.now() - 200, _lmLastWorldUpdate: 0,
            _lmConnState: 'connecting', _lmConnLog: ['connecting'],
            _lmLastRxOp: 241, _lmLastTxOp: 255, clientKey: 0, play: false, cells: [], playerCells: [],
            _lmND: { seq: 1, sent254: true, sent255: true, rx241: false, keyReady: false, worldApplied: false },
            _clearKeepalives: () => { }, flushCellsData: () => { }, _lmClearServerCounts: () => { }, _lmMbMainLost: () => false
        };
        gCtx['legendmod'] = gLm; gCtx['window'] = gCtx;
        gCtx['lmDiagCode'] = (code: string, _why?: string, _ctx?: unknown, ev?: Record<string, unknown>) => { gCalls.push(ev ? { code, ev } : { code }); };
        gCtx['lmDiagBucketCount'] = (n: number) => String(n); gCtx['lmDiagBucketMs'] = (ms: number) => String(ms);
        vm.runInNewContext(guardJs + '\n' + lcJs, gCtx);
        (gCtx['drawRender'] as Record<string, unknown>)['resetStallWatch'] = () => { }; /* the render owner's method, not loaded in this context */
        // Case 1: 8 unexpected fails reset by master.onDisconnect before returning 'gave-up' -> tries=8, max=8, stop='socket-budget', hs=['tx254','tx255'].
        (gLm['onClose'] as (e: { code: number; wasClean: boolean }) => void)({ code: 1006, wasClean: false });
        const gu1 = gCalls.filter((x) => x.code === 'world.reconnect-gave-up').pop();
        const wr1 = gCalls.filter((x) => x.code === 'world.refused').pop();
        // Case 2: 3 findServer attempts exhausted after 2 socket failures -> socket tries=2, max=8 stays distinct from discTries=3, discMax=3, stop='find-budget'; onError + pver exported safely.
        gLm['protocolVersion'] = 23;
        gLm['_lmConnState'] = 'connecting';
        gLm['_lmConnLog'] = ['connecting'];
        (gCtx['master'] as Record<string, unknown>)['_unexpectedFails'] = 2;
        (gCtx['master'] as Record<string, unknown>)['_lmFindAttempts'] = 3;
        (gLm['onError'] as (e: unknown) => void)({});
        (gLm['onClose'] as (e: { code: number; wasClean: boolean }) => void)({ code: 1006, wasClean: false });
        const gu2 = gCalls.filter((x) => x.code === 'world.reconnect-gave-up').pop();
        // Case 3: 1 realm refusal exhausted -> socket max=8 stays distinct from discTries=1, discMax=1, stop='realm-budget'.
        gLm['_lmConnState'] = 'connecting';
        gLm['_lmConnLog'] = ['connecting'];
        (gCtx['master'] as Record<string, unknown>)['_unexpectedFails'] = 1;
        (gCtx['master'] as Record<string, unknown>)['_lmFindAttempts'] = 0;
        (gCtx['master'] as Record<string, unknown>)['_lmRealmTries'] = 1;
        (gLm['onClose'] as (e: { code: number; wasClean: boolean }) => void)({ code: 1006, wasClean: false });
        const gu3 = gCalls.filter((x) => x.code === 'world.reconnect-gave-up').pop();
        // Server contract check: real world.refused & world.reconnect-gave-up events satisfy REQUIRED_EVIDENCE cleanly ('complete', incomplete=0).
        const srvWorld = mod.createDiagnostics(new DatabaseSync(':memory:'), { adminKey: 'k', now: () => 1797400000000 });
        const postW = srvWorld.handle({
            method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'world-contract',
            body: JSON.stringify({
                v: 3, batchId: 'worldcontract0000001', session: 'sessionworldc001', build: '3.710',
                env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' },
                incidents: [
                    { kind: 'code', cls: 'code', src: 'world.refused', why: 'pre-241', ctx: 'mode=agario,state=offline,vis=visible,role=main', ev: wr1?.ev, n: 1 },
                    { kind: 'code', cls: 'code', src: 'world.reconnect-gave-up', ctx: 'mode=agario,state=offline,vis=visible,role=main', ev: gu2?.ev, n: 1 }
                ]
            })
        });
        const wrView = srvWorld.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'world.refused', fn: 'pre-241', text: '' })) as { evidenceState?: string; evidenceIncomplete?: number } | null;
        const guView = srvWorld.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'world.reconnect-gave-up', fn: '', text: '' })) as { evidenceState?: string; evidenceIncomplete?: number } | null;
        check('#264 world.reconnect-gave-up keeps socket vs discovery budgets separate, exports bounded hs/pver/hadErr flags, and satisfies REQUIRED_EVIDENCE cleanly',
            gu1?.ev?.['tries'] === 8 && gu1?.ev?.['max'] === 8 && gu1?.ev?.['stop'] === 'socket-budget' &&
            gu1?.ev?.['hadErr'] === 'no' && J(gu1?.ev?.['hs']) === J(['tx254', 'tx255']) &&
            gu2?.ev?.['tries'] === 2 && gu2?.ev?.['max'] === 8 && gu2?.ev?.['discTries'] === 3 && gu2?.ev?.['discMax'] === 3 && gu2?.ev?.['stop'] === 'find-budget' &&
            gu2?.ev?.['hadErr'] === 'yes' && gu2?.ev?.['pver'] === 23 &&
            gu3?.ev?.['tries'] === 1 && gu3?.ev?.['max'] === 8 && gu3?.ev?.['discTries'] === 1 && gu3?.ev?.['discMax'] === 1 && gu3?.ev?.['stop'] === 'realm-budget' &&
            postW.status === 202 && wrView?.evidenceState === 'complete' && wrView?.evidenceIncomplete === 0 &&
            guView?.evidenceState === 'complete' && guView?.evidenceIncomplete === 0,
            { gu1: gu1?.ev, gu2: gu2?.ev, gu3: gu3?.ev, postW, wrView, guView });
    } catch (errG) {
        check('#264 world.reconnect-gave-up master attempt counts check ran', false, String(errG && (errG as Error).stack || errG));
    }
    try {
        const wsStallCalls: Array<{ why: string; ev: Record<string, unknown> }> = [];
        let fakeNow = 100000;
        const FakeDate = Object.assign(function FakeDate() { return new Date(fakeNow); }, { now: () => fakeNow });
        const ovJs2 = fs.readFileSync(path.join(root, 'LMexpress/engine/core/render/render-2d-overlays.js'), 'utf8').replace(/\r\n/g, '\n');
        const loopAt2 = ovJs2.indexOf('        countFps() {\n');
        const loopEnd2 = ovJs2.indexOf('        _lmResumeCam() {', loopAt2);
        const loopSrc2 = loopAt2 >= 0 && loopEnd2 > loopAt2 ? ovJs2.slice(loopAt2, loopEnd2) : '';
        let suppressed = true;
        const sockA = { readyState: 1, bufferedAmount: 0 };
        const lmWatch: Record<string, unknown> = {
            play: true, isSpectateEnabled: false, _lmLastWorldUpdate: fakeNow,
            lastPacketReceived: fakeNow, lastValidPacket: fakeNow,
            pps: 25, ppsLastRequest: fakeNow, _spawnTransitGate: false,
            serverType: 'agar', socket: sockA, cells: [], playerCells: [],
            _lmKeepMainSuppressed: () => suppressed,
            isSocketOpen: () => true
        };
        const stDoc = { hidden: false, getElementById: () => null };
        const stCtx: Record<string, unknown> = {
            Math, Date: FakeDate, JSON, Object, Array, String, Number, Error, isFinite,
            console: { log() {}, warn() {}, error() {} },
            performance: { now: () => fakeNow, mark() {} },
            requestAnimationFrame: () => 0, setTimeout: () => 0,
            defaultmapsettings: { fpsLimit: 0, jellyPhisycs: false, cellPhysicsMode: '' },
            application: {}, document: stDoc, legendmod: lmWatch,
            lmDiagBucketMs: (ms: number) => String(ms),
            lmDiagBucketCount: (n: number) => String(n),
            lmDiagCode: (src: string, why: string, _ex?: unknown, ev?: Record<string, unknown>) => {
                if (src === 'world.stall') wsStallCalls.push({ why, ev: ev || {} });
            }
        };
        stCtx['window'] = stCtx;
        vm.createContext(stCtx);
        const stDr = vm.runInContext('({' + loopSrc2 + ' _lmFrameDue() { return true; }, _lmScheduleFrame() {}, renderFrame() { return true; }, _lmPaintFrameOverlays() { return 0; }, canvas: { style: { filter: "" } }, _lmPixi: null, _lmFinishRenderTiming() {}, _lmStallRebase(fl) { this._lmStallRafGapMax = 0; this._lmStallRafN = 0; this._lmStallBaseBad = fl._lmBadPktN || 0; this._lmStallBaseIgn = fl._lmIgnPktN || 0; this._lmStallBaseAbr = fl._lmAbortedPktN || 0; this._lmStallBaseWu = fl._lmWuBadN || 0; } })', stCtx) as {
            render(ts: number): void; _lmStallLogged?: number; _lmFreezeLogged?: number; _lmWorldWatchSince?: number;
        };
        stCtx['drawRender'] = stDr;
        // 1. Held by Multibox for 12s, then unsuppressed before next opcode-16: no false 12s stall.
        stDr.render(fakeNow);
        fakeNow += 12000;
        lmWatch['lastValidPacket'] = fakeNow - 4;
        suppressed = false;
        stDr.render(fakeNow);
        const noFalseAfterHold = wsStallCalls.length === 0;
        // 2. Active play stalls 260ms with stale ppsLastRequest (>2s): fires playing with pps=0.
        fakeNow += 260;
        lmWatch['lastValidPacket'] = fakeNow - 10;
        stDr.render(fakeNow);
        const realShortOk = wsStallCalls.length === 1 && wsStallCalls[0]?.why === 'playing' &&
            wsStallCalls[0]?.ev['ms'] === 260 && wsStallCalls[0]?.ev['pps'] === 0;
        // 3. Stays stalled to 3200ms while watching: fires major-playing.
        fakeNow += 2940;
        stDr.render(fakeNow);
        const realMajorOk = wsStallCalls.length === 2 && wsStallCalls[1]?.why === 'major-playing' &&
            wsStallCalls[1]?.ev['ms'] === 3200;
        // 4. Spawn transit gate hold resets watch baseline when gate clears later.
        lmWatch['_spawnTransitGate'] = true;
        fakeNow += 5000;
        stDr.render(fakeNow);
        lmWatch['_spawnTransitGate'] = false;
        fakeNow += 5000;
        stDr.render(fakeNow);
        const noFalseAfterGate = wsStallCalls.length === 2;
        check('#264 world.stall watch window starts on resume from Multibox hold / spawn gate without false multi-second stalls while detecting true stalls',
            noFalseAfterHold && realShortOk && realMajorOk && noFalseAfterGate,
            { noFalseAfterHold, realShortOk, realMajorOk, noFalseAfterGate, wsStallCalls });
        // Drive the real render loop: sampling must never bypass anomalous or major stalls.
        let sampleCalls = 0, summaries = 0;
        stCtx['lmDiagRoutineCountOnly'] = (why: string, code: string) => { if (why === 'playing' && code === 'world.stall') sampleCalls++; return true; };
        stCtx['clientProfiler'] = { freeze: { diagnosticOnly: true, summarizeInterval: () => { summaries++; return null; } } };
        stCtx['lmDiag'] = { enabled: () => true };
        const frame = (ms: number) => { fakeNow += ms; stDr.render(fakeNow); };
        const recover = () => { lmWatch['_lmLastWorldUpdate'] = ++fakeNow; stDr.render(fakeNow); };
        recover();
        const beforeSample = wsStallCalls.length;
        for (let i=0;i<5;i++) frame(50);
        const smallSampled = sampleCalls===1 && summaries===0 && wsStallCalls.length===beforeSample;
        recover();
        for (let i=0;i<3;i++) frame(50);
        lmWatch['_lmBadPktN'] = 1;
        frame(50); frame(50);
        const rejectionKept = sampleCalls===1 && summaries===1 && wsStallCalls.at(-1)?.ev['packetRejectedDelta']===1;
        frame(3000);
        const majorKept = sampleCalls===1 && summaries===2 && wsStallCalls.at(-1)?.why==='major-playing';
        recover();
        stCtx['lmDiag'] = { enabled: () => false };
        for (let i=0;i<5;i++) frame(50);
        const disabledCheap = summaries===2 && Object.keys(wsStallCalls.at(-1)?.ev || {}).length===0;
        check('diagnostics load: render-loop sampling only on ordinary short gaps; rejects, major stalls and disabled reporting behave correctly', smallSampled && rejectionKept && majorKept && disabledCheap, {smallSampled,rejectionKept,majorKept,disabledCheap,sampleCalls,summaries});
    } catch (errW) {
        check('#264 world.stall watch window check ran', false, String(errW && (errW as Error).stack || errW));
    }
    /* #264 A7/A2/A8 handoff checks (comments 7774703417 & 7775267313) */
    try {
        // 1. world.* evidence completeness (no impossible role requirement) + handshake/version/budget fields end-to-end
        const hCalls: Array<{ code: string; ev?: Record<string, unknown> }> = [];
        const hGuardJs = fs.readFileSync(path.join(root, 'LMexpress/engine/core/boot/lib-guard.js'), 'utf8');
        const hLcJs = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/ws-lifecycle.js'), 'utf8');
        const hCtx: Record<string, unknown> = {
            console, Math, Date, Object, Array, Number, String, JSON,
            setTimeout: () => 0, clearTimeout: () => { },
            navigator: { onLine: true }, document: { visibilityState: 'visible' },
            consoleMsgLM: '[LM]',
            _lmMergeDescriptors: (t: Record<string, unknown>, s: Record<string, unknown>) => Object.assign(t, s),
            _lmAddrHostIs: (_u: string, hosts: string[]) => Array.isArray(hosts) && hosts.indexOf('agar.io') >= 0, _lmAddrParts: () => ({ host: 'live-arena.agar.io', path: '' }), _lmHostOnly: () => 'live-arena.agar.io',
            lmSetRecLive: () => { }, lmSetLegendWorld: () => { },
            application: { _lmCancelPendingJoin: () => { }, showMenu: () => { } },
            LM: { loginConfirmed: false }, LMEvents: { _has: () => false },
            master: {
                connectionGeneration: 4,
                _unexpectedFails: 2, _lmFindAttempts: 3, _lmRealmTries: 0,
                onDisconnect: () => 'gave-up'
            },
            window: null as unknown, legendmod: null as unknown
        };
        const hLm: Record<string, unknown> = {
            ws: 'wss://live-arena.agar.io:443', serverType: 'agario', connectionIntegrity: true, integrity: true,
            _connectSeq: 7, _connOpenTime: Date.now() - 55, _lmLastWorldUpdate: 0,
            _lmConnState: 'handshaking', _lmConnLog: ['connecting', 'handshaking'],
            _lmAttemptHist: ['sock-open', 'sock-err', 'sock-close', 'find-req', 'find-fail'],
            _lmLastRxOp: 0, _lmLastTxOp: 255, protocolVersion: 23, clientVersion: 31129, clientKey: 0, play: false, cells: [], playerCells: [],
            _lmND: { seq: 7, sent254: true, sent255: true, rx241: false, keyFailed: false, keyReady: false, worldApplied: false, hadErr: true, errorAt: Date.now() - 10 },
            _clearKeepalives: () => { }, flushCellsData: () => { }, _lmClearServerCounts: () => { }, _lmMbMainLost: () => false
        };
        hCtx['legendmod'] = hLm; hCtx['window'] = hCtx;
        hCtx['lmDiagCode'] = (code: string, _why?: string, _ctx?: unknown, ev?: Record<string, unknown>) => { hCalls.push(ev ? { code, ev } : { code }); };
        hCtx['lmDiagBucketCount'] = (n: number) => String(n); hCtx['lmDiagBucketMs'] = (ms: number) => String(ms);
        vm.runInNewContext(hGuardJs + '\n' + hLcJs, hCtx);
        (hCtx['drawRender'] as Record<string, unknown>)['resetStallWatch'] = () => { };
        (hLm['onClose'] as (e: { code: number; wasClean: boolean }) => void)({ code: 1006, wasClean: false });
        const refH = hCalls.find((x) => x.code === 'world.refused');
        const gaveH = hCalls.find((x) => x.code === 'world.reconnect-gave-up');
        const hDb = new DatabaseSync(':memory:');
        const hSrv = mod.createDiagnostics(hDb, { adminKey: 'k', now: () => 2000000 });
        const hPost = hSrv.handle({
            method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'h1',
            body: JSON.stringify({
                v: 3, batchId: 'handoffworld000001', session: 'sessionhndoff1', build: '3.710',
                env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' },
                incidents: [
                    { kind: 'code', cls: 'code', src: 'world.refused', why: 'pre-241', ctx: 'mode=agario,state=offline,vis=visible,role=main', ev: refH?.ev, n: 1 },
                    { kind: 'code', cls: 'code', src: 'world.reconnect-gave-up', ctx: 'mode=agario,state=offline,vis=visible,role=main', ev: gaveH?.ev, n: 1 }
                ]
            })
        });
        const hRefView = hSrv.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'world.refused', fn: 'pre-241', text: '' })) as { evidenceState?: string; evidenceIncomplete?: number } | null;
        const hGaveView = hSrv.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'world.reconnect-gave-up', fn: '', text: '' })) as { evidenceState?: string; evidenceIncomplete?: number } | null;
        // Generation-ownership guard in master-client _lmFindGiveUp: stale generation cannot overwrite newer close evidence
        const mcSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/master/master-client.js'), 'utf8');
        const fgStart = mcSrc.indexOf('        _lmFindGiveUp(generation)');
        const fgEnd = mcSrc.indexOf('        setRequestMsg(', fgStart);
        const fgBody = mcSrc.slice(fgStart, fgEnd);
        const staleEv = { tries: 8, max: 8, stop: 'socket-budget' };
        const fgCtx: Record<string, unknown> = {
            clearTimeout: () => { }, console: { warn() { } },
            _lmFindGen: 1, _lmFindAttempts: 3, connectionGeneration: 2, findServerTimer: null, backoffPeriod: 500, _lmFindGaveUp: false,
            _lmRealmTries: 0, _lmRealmTimer: null,
            self: { legendmod: { _lmLastConnDiagEv: staleEv, _lmLastConnDiagMasterGen: 2 } },
            window: {}, _lmG1e: (s: string) => s, _lmMT: (_k: string, s: string) => s
        };
        const fgObj = vm.runInNewContext('({' + fgBody + '})', fgCtx) as { _lmFindGiveUp(g: number): boolean };
        Object.assign(fgObj, fgCtx);
        fgObj._lmFindGiveUp(1);
        const staleGuardOk = staleEv.tries === 8 && staleEv.stop === 'socket-budget';

        // 2. actionableLead: mixed origin/phase separates minority watchdog from dominant remote-or-net; 204/28.9/175.1 stall never blames 12.4ms cellScene
        const mixedWorldLead = mod.actionableLead('world.reconnect-gave-up', 'complete', [
            { ev: { origin: 'remote-or-net', phase: 'pre-241' }, n: 44, build: '3.710', first: 1, last: 10 },
            { ev: { origin: 'local-watchdog', phase: 'active' }, n: 1, build: '3.710', first: 11, last: 20 }
        ]);
        const unattrStallLead = mod.actionableLead('world.stall', 'complete', [
            { ev: { kind: 'stall', stallKind: 'packet-gap', ms: 204, server: 'agario', callbackAgeMs: 204, rafGapMaxMs: 17, rafFrames: 12 }, n: 1, build: '3.710', first: 1, last: 10 }
        ], null, {
            stallMs: 204, measuredMs: 28.9, unattributedMs: 175.1, confidence: 'low',
            contributors: { 'frame.cellScene': 12.4, 'frame.pixiSubmit': 5.1 },
            topScopes: [{ stage: 'cellScene', stageId: 13, role: 'main', inclusiveMs: 12.4, exclusiveMs: 12.4, overlapMs: 12.4 }]
        });

        // #264: absent metrics cannot establish zero rejections or regular
        // frames, and recent callbacks cannot be described as absent.
        const stallLead = (ev: Record<string, string | number>, measuredMs = 28, unattributedMs = 176) =>
            mod.actionableLead('world.stall', 'partial', [{ ev, n: 1, build: '3.710', first: 1, last: 2 }], null, {
                stallMs: measuredMs + unattributedMs, measuredMs, unattributedMs,
                confidence: 'low', contributors: {}
            });
        const missing = stallLead({ stallKind: 'packet-gap' });
        const missingCounters = stallLead({ stallKind: 'packet-gap', callbackAgeMs: 20, rafGapMaxMs: 17, rafFrames: 12 });
        const contradictory = stallLead({ stallKind: 'packet-gap', callbackAgeMs: 20, rafGapMaxMs: 17, rafFrames: 12, packetRejectedDelta: 1 });
        const complete = stallLead({ stallKind: 'packet-gap', callbackAgeMs: 20, rafGapMaxMs: 17, rafFrames: 12,
            packetRejectedDelta: 0, packetAbortedDelta: 0, worldRejectedDelta: 0 });
        const oldCallback = stallLead({ stallKind: 'packet-gap', callbackAgeMs: 204, rafGapMaxMs: 17, rafFrames: 12 });
        const noUnknown = stallLead({ stallKind: 'unknown' }, 100, 0);
        check('#264 stall leads distinguish unknown counters, contradictory packet evidence, recent/old callbacks and measured coverage',
            /missing or insufficient/.test(missing.finding) && !/zero rejections|stayed regular|no socket message callbacks/.test(missing.finding) &&
            /counters are incomplete/.test(missingCounters.finding) && !/zero rejections/.test(missingCounters.finding) &&
            /counter increased/.test(contradictory.finding) && !/no socket message callbacks|upstream\/transport packet gap/.test(contradictory.finding) &&
            /zero rejections/.test(complete.finding) && /upstream cause is unverified/.test(complete.finding) &&
            /consistent with an upstream\/transport packet gap/.test(oldCallback.finding) &&
            /100 ms measured \/ 0 ms unattributed/.test(noUnknown.finding) && !/exceeds measured work/.test(noUnknown.finding),
            { missing, missingCounters, contradictory, complete, oldCallback, noUnknown });

        // 3. addEvidence / view: distribution buckets, peak provenance, separate server families, same-build different-revision differential
        const revA = 'a'.repeat(64), revB = 'b'.repeat(64);
        const dDb = new DatabaseSync(':memory:');
        const dSrv = mod.createDiagnostics(dDb, { adminKey: 'k', now: () => 3000000 });
        dSrv.handle({
            method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'd1',
            body: JSON.stringify({
                v: 3, batchId: 'stalldist000000001', session: 'sessiondist001', build: '3.710', revision: revA,
                env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' },
                incidents: [{
                    kind: 'code', cls: 'code', src: 'world.stall', why: 'playing', ctx: 'mode=agario,state=playing,vis=visible,role=main', n: 5,
                    ev: { kind: 'stall', stallKind: 'packet-gap', ms: 620, server: 'agario', state: 'playing', vis: 'visible', ren: 'webgl2', pps: 28, bufKB: 0, fz: 'on', callbackAgeMs: 620, rafGapMaxMs: 17, rafFrames: 36 }
                }]
            })
        });
        dSrv.handle({
            method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'd2',
            body: JSON.stringify({
                v: 3, batchId: 'stalldist000000002', session: 'sessiondist002', build: '3.710', revision: revB,
                env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' },
                incidents: [{
                    kind: 'code', cls: 'code', src: 'world.stall', why: 'playing', ctx: 'mode=expandingland,state=playing,vis=visible,role=main', n: 1,
                    ev: { kind: 'stall', stallKind: 'packet-gap', ms: 204, server: 'expandingland', state: 'playing', vis: 'visible', ren: 'webgl2', pps: 28, bufKB: 0, fz: 'on', callbackAgeMs: 204, rafGapMaxMs: 17, rafFrames: 12 },
                    freezeSummary: { stallMs: 204, measuredMs: 28.9, unattributedMs: 175.1, confidence: 'low', contributors: { 'frame.cellScene': 12.4 }, topScopes: [{ stage: 'cellScene', stageId: 13, role: 'main', inclusiveMs: 12.4, exclusiveMs: 12.4, overlapMs: 12.4 }], cpuProfiler: 'unavailable' }
                }]
            })
        });
        const dView = dSrv.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'world.stall', fn: 'playing', text: '' })) as {
            evidence?: Array<{ msMin?: number; msMax?: number; msBuckets?: Record<string, number>; peak?: { ev: Record<string, unknown>; revision?: string }; ev: Record<string, unknown>; revision?: string }>;
            differential?: string; lead?: { status: string; finding: string };
        } | null;

        // 4. world.stall producer: packet-gap (regular RAF, no callbacks), packet-rejected (callbacks + rejection), main-thread-freeze (blocked RAF), and recovery prevStallMs
        const clCalls: Array<{ why: string; ev: Record<string, unknown> }> = [];
        let clNow = 500000;
        const ClDate = Object.assign(function ClDate() { return new Date(clNow); }, { now: () => clNow });
        const ovJs3 = fs.readFileSync(path.join(root, 'LMexpress/engine/core/render/render-2d-overlays.js'), 'utf8').replace(/\r\n/g, '\n');
        const lAt3 = ovJs3.indexOf('        countFps() {\n');
        const lEnd3 = ovJs3.indexOf('        _lmResumeCam() {', lAt3);
        const lSrc3 = ovJs3.slice(lAt3, lEnd3);
        const clNd = { live: true, seq: 1, msgAt: clNow };
        const clLm: Record<string, unknown> = {
            play: true, isSpectateEnabled: false, _connectSeq: 1, _lmLastWorldUpdate: clNow,
            lastPacketReceived: clNow, lastValidPacket: clNow,
            pps: 25, ppsLastRequest: clNow, _spawnTransitGate: false,
            serverType: 'agario', socket: { readyState: 1, bufferedAmount: 0 }, cells: [], playerCells: [],
            _lmBadPktN: 0, _lmIgnPktN: 0, _lmAbortedPktN: 0, _lmWuBadN: 0, _lmND: clNd,
            isSocketOpen: () => true
        };
        const clCtx: Record<string, unknown> = {
            Math, Date: ClDate, JSON, Object, Array, String, Number, Error, isFinite,
            console: { log() {}, warn() {}, error() {} },
            performance: { now: () => clNow, mark() {} },
            requestAnimationFrame: () => 0, setTimeout: () => 0,
            defaultmapsettings: { fpsLimit: 0, jellyPhisycs: false, cellPhysicsMode: '' },
            application: {}, document: { hidden: false, getElementById: () => null }, legendmod: clLm,
            lmDiagBucketMs: (ms: number) => String(ms), lmDiagBucketCount: (n: number) => String(n),
            lmDiagCode: (src: string, why: string, _ex?: unknown, ev?: Record<string, unknown>) => {
                if (src === 'world.stall') clCalls.push({ why, ev: ev || {} });
            }
        };
        clCtx['window'] = clCtx;
        vm.createContext(clCtx);
        const clDr = vm.runInContext('({' + lSrc3 + ' _lmFrameDue() { return true; }, _lmScheduleFrame() {}, renderFrame() { return true; }, _lmPaintFrameOverlays() { return 0; }, canvas: { style: { filter: "" } }, _lmPixi: null, _lmFinishRenderTiming() {}, _lmStallRebase(fl) { this._lmStallRafGapMax = 0; this._lmStallRafN = 0; this._lmStallBaseBad = fl._lmBadPktN || 0; this._lmStallBaseIgn = fl._lmIgnPktN || 0; this._lmStallBaseAbr = fl._lmAbortedPktN || 0; this._lmStallBaseWu = fl._lmWuBadN || 0; } })', clCtx) as {
            render(ts: number): void;
        };
        clCtx['drawRender'] = clDr;
        clDr.render(clNow);
        // Case A: regular 16ms RAF frames for 240ms while no callbacks arrive -> packet-gap
        for (let fi = 0; fi < 15; fi++) { clNow += 16; clDr.render(clNow); }
        const gapCall = clCalls[0];
        // Resume and settle recovery duration (320ms peak gap)
        clNow += 80; clDr.render(clNow);
        clLm['_lmLastWorldUpdate'] = clNow; clLm['lastValidPacket'] = clNow; clNd.msgAt = clNow;
        clDr.render(clNow);
        // Case B: callbacks arrive + packet rejected -> packet-rejected + prevStallMs from Case A
        for (let fi = 0; fi < 14; fi++) { clNow += 16; clNd.msgAt = clNow; clLm['lastPacketReceived'] = clNow; if (fi === 10) clLm['_lmBadPktN'] = 2; clDr.render(clNow); }
        const rejCall = clCalls[1];
        // Resume, then Case C: blocked main thread for 260ms in single RAF jump -> main-thread-freeze
        clLm['_lmLastWorldUpdate'] = clNow; clLm['lastValidPacket'] = clNow; clNd.msgAt = clNow;
        clDr.render(clNow);
        clNow += 260; clDr.render(clNow);
        const frzCall = clCalls[2];
        // Resume, then Case D: clean non-world opcode (rxOp 69) with zero rejections + regular RAF -> packet-gap (never packet-rejected)
        clLm['_lmLastWorldUpdate'] = clNow; clLm['lastValidPacket'] = clNow; clNd.msgAt = clNow; clLm['lastPacketReceived'] = clNow;
        clDr.render(clNow);
        clLm['_lmLastRxOp'] = 69;
        for (let fi = 0; fi < 14; fi++) { clNow += 16; clNd.msgAt = clNow; clLm['lastPacketReceived'] = clNow; clDr.render(clNow); }
        const nonWorldGapCall = clCalls[3];
        const nonWorldGapLead = mod.actionableLead('world.stall', 'complete', [{ ev: (nonWorldGapCall?.ev || {}) as Record<string, string | number | string[]>, n: 1, build: '3.710', first: 1, last: 2 }], null, {
            stallMs: 224, measuredMs: 12, unattributedMs: 212, confidence: 'low', contributors: { 'scope.render-frame.ts:cellScene': 12 }
        });

        check('#264 handoff (#7774703417 & #7775267313): world.* schema completeness, handshake/budget evidence, stale-gen guard, minority watchdog & non-culprit stall leads, distribution/provenance separation, and stallKind classification',
            hPost.status === 202 &&
            hRefView?.evidenceState === 'complete' && hRefView?.evidenceIncomplete === 0 &&
            hGaveView?.evidenceState === 'complete' && hGaveView?.evidenceIncomplete === 0 &&
            refH?.ev?.['closeCode'] === 1006 && Array.isArray(refH?.ev?.['hs']) && (refH?.ev?.['hs'] as string[]).join(',') === 'tx254,tx255' &&
            refH?.ev?.['pver'] === 23 && refH?.ev?.['clientVer'] === 31129 && refH?.ev?.['hadErr'] === 'yes' &&
            gaveH?.ev?.['stop'] === 'find-budget' && gaveH?.ev?.['tries'] === 2 && gaveH?.ev?.['discTries'] === 3 && gaveH?.ev?.['discMax'] === 3 &&
            staleGuardOk &&
            mixedWorldLead.status === 'observed-boundary' && /local-watchdog \(1x\)/.test(mixedWorldLead.finding) && /remote-or-net\/pre-241 \(44x\)/.test(mixedWorldLead.finding) &&
            unattrStallLead.status === 'observed-boundary' && !/slow operation was measured at cellScene/.test(unattrStallLead.finding) && /unexplained elapsed interval/.test(unattrStallLead.finding) &&
            (dView?.evidence?.length || 0) === 2 &&
            dView?.evidence?.[0]?.msMin === 620 && dView?.evidence?.[0]?.msMax === 620 && dView?.evidence?.[0]?.revision === revA &&
            dView?.evidence?.[1]?.ev['server'] === 'expandingland' && dView?.evidence?.[1]?.revision === revB &&
            /same build \(3\.710\), different source revision/.test(dView?.differential || '') &&
            dView?.lead?.status === 'observed-boundary' &&
            gapCall?.ev['stallKind'] === 'packet-gap' && Number(gapCall?.ev['rafFrames']) >= 6 && Number(gapCall?.ev['rafGapMaxMs']) < 150 &&
            rejCall?.ev['stallKind'] === 'packet-rejected' && rejCall?.ev['packetRejectedDelta'] === 2 && Number(rejCall?.ev['prevStallMs']) >= 240 &&
            frzCall?.ev['stallKind'] === 'main-thread-freeze' && Number(frzCall?.ev['rafGapMaxMs']) >= 260 &&
            nonWorldGapCall?.ev['stallKind'] === 'packet-gap' && nonWorldGapCall?.ev['rxOp'] === 69 && nonWorldGapCall?.ev['packetRejectedDelta'] === 0 &&
            nonWorldGapLead.status === 'observed-boundary' && /zero rejections/i.test(nonWorldGapLead.finding),
            {
                dView0: dView?.evidence?.[0] ? { min: dView.evidence[0].msMin, max: dView.evidence[0].msMax, rev: dView.evidence[0].revision?.slice(0, 4) } : null,
                dView1: dView?.evidence?.[1] ? { srv: dView.evidence[1].ev['server'], rev: dView.evidence[1].revision?.slice(0, 4) } : null,
                diff: dView?.differential, dLeadStatus: dView?.lead?.status,
                gapCall: gapCall?.ev, rejCall: rejCall?.ev, frzCall: frzCall?.ev
            });
    } catch (errH) {
        check('#264 handoff checks ran', false, String(errH && (errH as Error).stack || errH));
    }

    // Agile cross-instance expansion checks (closeCode, gameMode, ltAttr/ltSource, loader assetClass/hostClass, packet opPrev, login/voice/relay leads, external resource host class)
    try {
        const agCtx = senderContext();
        agCtx.run('lmDiagSetEnabled(true)');
        agCtx.run('lmDiagCode("perf.long-task", "over-500ms", undefined, lmDiagPerfSnap(185, { startTime: 1000, duration: 185, attribution: [{ name: "cross-origin-descendant", containerType: "iframe", containerSrc: "https://cdn.example.invalid/ad.html" }] }))');
        agCtx.run('lmDiagCode("loader.feature-failed", "timeout", { by: "bannedUid" }, { kind: "feature", stage: "timeout", req: "feature", obj: "bannedUid", failKind: "timeout", hostClass: lmDiagHostClass("https://www.legendmod.ml/LMexpress/bannedUID.js"), assetClass: "banned-list", elapsedS: 20, net: "online" })');
        agCtx.run('lmDiagCode("world.packet-rejected", "truncated", undefined, { cause: "truncated", op: 16, opPrev: 255, opPrev2: 64, bytes: 12, compressed: "no", errName: "RangeError", role: "main", server: "agario", state: "playing" })');
        agCtx.run('lmDiagCode("login.failed", "google", undefined, { stage: "login", outcome: "google", obj: "account", provider: "google", errReason: "popup-blocked", vis: "visible" })');
        agCtx.run('lmDiagCode("voice.media-failed", undefined, undefined, { stage: "getUserMedia", outcome: "error", obj: "audio", provider: "webrtc", mediaKind: "audio", errName: "NotReadableError", errReason: "device-busy" })');
        agCtx.run('lmDiagCode("deltio.captcha", undefined, undefined, { stage: "handshake", outcome: "captcha", obj: "deltio", code: 6, state: "menu" })');
        agCtx.run('lmDiagCode("shop.purchase-failed", "server", undefined, { stage: "purchase", outcome: "server-refused", obj: "shop", code: 7 })');
        agCtx.run('lmDiagCode("world.illegal-step", "bad-pair", { stage: "idle-to-open" }, { stage: "step", outcome: "forbidden", obj: "main", applied: "no" })');
        agCtx.run('lmNoteErrorGroup("resource", "", "https://i.imgur.com/SyntheticSecret99.png", 0, "", "IMG", Date.now())');
        agCtx.run('lmNoteErrorGroup("error", "ext boom", "chrome-extension://abcdef/x.js", 1, "", "", Date.now())');
        agCtx.run('lmDiagCode("world.closed-abnormal", "dropped", undefined, { phase: "active", close: "abnormal", closeCode: 1006, clean: "no", origin: "remote-or-net", server: "agario", gameMode: "ffa", endpointKind: "agar-ws", tokenState: "present", authOk: "no", reconnWhy: "same-server", dcReason: 12, world: "yes", tries: 2, max: 8, openS: 0, openMs: 91, lastRxOp: 255, lastSubOp: 16, lastTxOp: 102, net: "online", vis: "visible", ren: "webgl2", pver: 23, clientVer: 31129, hadErr: "no", hs: ["tx254", "tx255", "rx241", "key-ok", "world"] })');
        const agWire = JSON.parse((agCtx.run('lmDiagBuild()') as { body: string }).body) as { incidents: Array<Record<string, unknown>> };
        const agDb = new DatabaseSync(':memory:');
        const agSrv = mod.createDiagnostics(agDb, { adminKey: 'k', now: () => agCtx.clock });
        const agPost = agSrv.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'ag1', body: JSON.stringify({ v: 3, batchId: 'agile00000000001', session: 'sessionagile01', build: '3.710', env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, incidents: agWire.incidents }) });
        const ltView = agSrv.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'perf.long-task', fn: 'over-500ms', text: '' })) as { evidence?: Array<{ ev: Record<string, unknown> }>; lead?: { finding: string; next: string } } | null;
        const lfView = agSrv.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'loader.feature-failed', fn: 'timeout', text: '' })) as { evidence?: Array<{ ev: Record<string, unknown> }>; lead?: { finding: string } } | null;
        const wpView = agSrv.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'world.packet-rejected', fn: 'truncated', text: '' })) as { evidence?: Array<{ ev: Record<string, unknown> }>; lead?: { finding: string } } | null;
        const lgView = agSrv.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'login.failed', fn: 'google', text: '' })) as { lead?: { finding: string } } | null;
        const vcView = agSrv.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'voice.media-failed', fn: '', text: '' })) as { lead?: { finding: string } } | null;
        const dcView = agSrv.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'deltio.captcha', fn: '', text: '' })) as { lead?: { finding: string } } | null;
        const spView = agSrv.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'shop.purchase-failed', fn: 'server', text: '' })) as { lead?: { finding: string } } | null;
        const ilView = agSrv.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'world.illegal-step', fn: 'bad-pair', text: '' })) as { lead?: { finding: string } } | null;
        const wcView = agSrv.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'world.closed-abnormal', fn: 'dropped', text: '' })) as { evidence?: Array<{ ev: Record<string, unknown> }>; lead?: { status: string; finding: string } } | null;
        const extView = agSrv.view(mod.incidentId({ kind: 'error', cls: 'ext', src: 'extension', fn: '', text: '' })) as { lead?: { status: string; finding: string } } | null;
        const imgView = agSrv.view(mod.incidentId({ kind: 'resource', cls: 'resource', src: 'img', fn: 'external', text: '' })) as { lead?: { status: string; finding: string } } | null;
        const resImg = agWire.incidents.find((x) => x['kind'] === 'resource' && x['src'] === 'img');
        check('Agile cross-instance diagnostics: perf.long-task attribution, loader assetClass/hostClass, packet prev opcodes, world reconnWhy/dcReason/authOk/lastSubOp, ext/img leads, and external resource host class survive cleanly without leaking URLs',
            agPost.status === 202 &&
            ltView?.evidence?.[0]?.ev['ltAttr'] === 'cross-origin' && ltView?.evidence?.[0]?.ev['ltContainer'] === 'iframe' && ltView?.evidence?.[0]?.ev['ltSource'] === 'external' &&
            /cross-origin\/iframe \(external\)/.test(ltView?.lead?.finding || '') &&
            lfView?.evidence?.[0]?.ev['assetClass'] === 'banned-list' && lfView?.evidence?.[0]?.ev['hostClass'] === 'first-party' && /obj=bannedUid.*assetClass=banned-list/.test(lfView?.lead?.finding || '') &&
            wpView?.evidence?.[0]?.ev['opPrev'] === 255 && wpView?.evidence?.[0]?.ev['opPrev2'] === 64 && /prev=255/.test(wpView?.lead?.finding || '') &&
            wcView?.evidence?.[0]?.ev['reconnWhy'] === 'same-server' && wcView?.evidence?.[0]?.ev['dcReason'] === 12 && wcView?.evidence?.[0]?.ev['authOk'] === 'no' && wcView?.evidence?.[0]?.ev['lastSubOp'] === 16 &&
            /reconnWhy=same-server, dcReason=12, authOk=no, lastTxOp=102, lastRxOp=255\/16, clientVer=31129/.test(wcView?.lead?.finding || '') &&
            extView?.lead?.status === 'observed-boundary' && /browser extension script/.test(extView?.lead?.finding || '') &&
            imgView?.lead?.status === 'observed-boundary' && /by=host-imgur/.test(imgView?.lead?.finding || '') &&
            /provider=google, reason=popup-blocked/.test(lgView?.lead?.finding || '') &&
            /errName=NotReadableError, errReason=device-busy/.test(vcView?.lead?.finding || '') &&
            /type=6/.test(dcView?.lead?.finding || '') &&
            /result code=7/.test(spView?.lead?.finding || '') &&
            /applied=no/.test(ilView?.lead?.finding || '') &&
            String(resImg?.['ctx'] || '').includes('by=host-imgur') && !JSON.stringify(agWire).includes('SyntheticSecret99'),
            { status: agPost.status, ltEv: ltView?.evidence?.[0]?.ev, ltLead: ltView?.lead, lfLead: lfView?.lead, wpLead: wpView?.lead, wcLead: wcView?.lead, extLead: extView?.lead, imgLead: imgView?.lead, lgLead: lgView?.lead, vcLead: vcView?.lead, resCtx: resImg?.['ctx'] });
    } catch (errA) {
        check('Agile cross-instance diagnostics ran', false, String(errA && (errA as Error).stack || errA));
    }

    // Long Animation Frame (LoAF) attribution & privacy sanitization end-to-end checks
    try {
        const loafSrc = fs.readFileSync(path.join(root, 'LMexpress/engine/core/world/profiler-net.js'), 'utf8');
        let loafNow = 1000;
        const obsCbs: Record<string, (list: { getEntries(): unknown[] }) => void> = {};
        class MockPO {
            static supportedEntryTypes = ['longtask', 'long-animation-frame'];
            private cb: (list: { getEntries(): unknown[] }) => void;
            constructor(cb: (list: { getEntries(): unknown[] }) => void) { this.cb = cb; }
            observe(o: { type: string }) { obsCbs[o.type] = this.cb; }
            disconnect() { }
            takeRecords() { return []; }
        }
        const loafCtx: Record<string, unknown> = {
            Math, Date, JSON, Object, Array, String, Number, Error, RegExp, WeakMap, isFinite,
            Float64Array, Float32Array, Uint8Array, Uint32Array, Int32Array,
            console: { log() {}, warn() {}, error() {} },
            performance: { now: () => loafNow, getEntriesByType: () => [] },
            location: { host: 'www.legendmod.ml' },
            PerformanceObserver: MockPO,
            clientProfiler: { reset() {}, capture: { context: () => null } },
            lmDiag: {
                hostClass: (u: string) => /legendmod\.ml/i.test(String(u)) ? 'first-party' : /^chrome-extension:/i.test(String(u)) ? 'extension' : 'external'
            },
            lmNetTick: { RANK_MAIN: 1 }, setTimeout: () => 0, clearTimeout: () => 0
        };
        loafCtx['window'] = loafCtx;
        vm.createContext(loafCtx);
        vm.runInContext(loafSrc, loafCtx);
        const cp = loafCtx['_lmProfilerNet'] as { freeze: { setDiagnosticEnabled(b: boolean): void; summarizeInterval(a: number, b: number): { stallMs?: number; unattributedMs?: number; contributors?: Record<string, number>; loafScripts?: Array<{ src: string; hostClass: string; fn?: string; invokerType: string; invoker?: string; ms: number; styleMs?: number }> } | null } };
        cp.freeze.setDiagnosticEnabled(true);
        loafNow = 1300;
        obsCbs['long-animation-frame']?.({
            getEntries: () => [{
                startTime: 1120,
                duration: 180,
                scripts: [
                    { startTime: 1122, duration: 162, forcedStyleAndLayoutDuration: 44, invokerType: 'event-listener', sourceURL: 'https://www.legendmod.ml/LMexpress/engine/bundle/core-10.js?v=3.710', sourceFunctionName: 'applyThemePanel', sourceCharPosition: 4210 },
                    { startTime: 1284, duration: 12, invokerType: 'classic-script', sourceURL: 'https://evil-cdn.invalid/secretUser123/ad.js?tok=SecretToken', sourceFunctionName: 'bad Tracker()' }
                ]
            }]
        });
        const lSum = cp.freeze.summarizeInterval(1100, 1300);
        const patchedCtx = senderContext();
        patchedCtx.run('lmDiagSetEnabled(true)');
        const ptT0 = 500;
        patchedCtx.run('lmDiagCode("perf.long-task", "over-500ms", undefined, lmDiagPerfSnap(162), undefined, undefined, { freeze: { stallMs: 162, measuredMs: 162, unattributedMs: 0, confidence: "none", contributors: { "browser.longtask": 162 }, topScopes: [], cpuProfiler: "unavailable" } })');
        patchedCtx.run('lmPendingLoafTargets.push({ t0: ' + ptT0 + ', t1: ' + (ptT0 + 162) + ', key: "code|code|perf.long-task|over-500ms", at: Date.now() })');
        patchedCtx.run('lmDiagPatchPendingLoaf({ t0: ' + ptT0 + ', t1: ' + (ptT0 + 162) + ', scripts: ' + JSON.stringify(lSum?.loafScripts || []) + ' })');
        const ptWire = JSON.parse((patchedCtx.run('lmDiagBuild()') as { body: string }).body) as { incidents: Array<Record<string, unknown>> };
        const ptDb = new DatabaseSync(':memory:');
        const ptSrv = mod.createDiagnostics(ptDb, { adminKey: 'k', now: () => patchedCtx.clock });
        const ptPost = ptSrv.handle({ method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'lf1', body: JSON.stringify({ v: 3, batchId: 'loaf000000000001', session: 'sessionloaf01', build: '3.710', env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' }, incidents: ptWire.incidents }) });
        const ptView = ptSrv.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'perf.long-task', fn: 'over-500ms', text: '' })) as {
            evidence?: Array<{ ev: Record<string, unknown> }>;
            freezeSummary?: { loafScripts?: Array<{ src: string; fn?: string }> };
            lead?: { status: string; finding: string };
        } | null;
        const minorLoafLead = mod.actionableLead('perf.long-task', 'complete', [{ ev: { ms: 1030, state: 'menu' }, n: 1, build: '3.710', first: 1, last: 2 }], null, {
            stallMs: 1030, measuredMs: 1030, unattributedMs: 0, confidence: 'low', contributors: { 'browser.longtask': 1019 },
            loafScripts: [{ src: 'LMexpress/engine/bundle/core-13.js', hostClass: 'first-party', fn: '_lmRafTick', invokerType: 'user-callback', ms: 18.2 }]
        });
        obsCbs['long-animation-frame']?.({
            getEntries: () => [{
                startTime: 1400, duration: 500, styleAndLayoutStart: 1420,
                scripts: [{ startTime: 1402, duration: 15, invokerType: 'user-callback', sourceURL: 'https://www.legendmod.ml/LMexpress/engine/bundle/core-13.js', sourceFunctionName: '_lmRafTick' }]
            }]
        });
        const renderPhaseSum = cp.freeze.summarizeInterval(1390, 1910);
        const hugePauseSum = cp.freeze.summarizeInterval(2000, 452000);
        const hugePauseWire = mod.validateBatch(JSON.stringify({
            v: 3, batchId: 'hugefreeze000001', session: 'sessionhuge01', build: '3.710',
            env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' },
            incidents: [{
                kind: 'code', cls: 'code', src: 'world.stall', why: 'major-idle', n: 1,
                ev: { kind: 'major-stall', ms: 300000, server: 'agario', state: 'idle', vis: 'visible', ren: 'webgl2', pps: 0, bufKB: 0, fz: 'on' },
                freezeSummary: hugePauseSum
            }]
        })) as { batchId?: string } | string;
        const chLead = mod.actionableLead('challenges.ledger-corrupt', 'complete', [{ ev: { stage: 'load', outcome: 'corrupt', obj: 'ledger', provider: 'indexeddb', errName: 'Error', errReason: 'corrupt-json' }, n: 1, build: '3.710', first: 1, last: 2 }]);
        const rpLead = mod.actionableLead('replay.storage-full', 'complete', [{ ev: { stage: 'open', outcome: 'quota', obj: 'library', provider: 'indexeddb', errName: 'QuotaExceededError', errReason: 'quota' }, n: 1, build: '3.710', first: 1, last: 2 }]);
        const majorGapLead = mod.actionableLead('world.stall', 'complete', [{
            ev: { kind: 'major-stall', stallKind: 'packet-gap', ms: 3001, server: 'agario', callbackAgeMs: 2922, validPacketAgeMs: 2921, rafGapMaxMs: 96, rafFrames: 315 },
            n: 1, build: '3.710', first: 1, last: 2
        }], null, {
            stallMs: 3001, measuredMs: 531.5, unattributedMs: 2469.5, confidence: 'low',
            contributors: { 'scope.render-frame.ts:physics': 132 },
            topScopes: [{ stage: 'render-frame.ts:physics', stageId: 24, role: 'main', inclusiveMs: 132, exclusiveMs: 132, overlapMs: 132 }]
        });
        const iconCtx = senderContext();
        iconCtx.run('lmDiagSetEnabled(true)');
        iconCtx.run('lmNoteErrorGroup("resource", "", "https://www.legendmod.ml/favicon.ico", 0, "", "IMG", Date.now())');
        const iconWire = JSON.parse((iconCtx.run('lmDiagBuild()') as { body: string }).body) as { incidents: Array<Record<string, unknown>> };
        const iconPost = ptSrv.handle({
            method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'lficon',
            body: JSON.stringify({
                v: 3, batchId: 'icon000000000001', session: 'sessionicon01', build: '3.710',
                env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' },
                incidents: iconWire.incidents
            })
        });
        const iconView = ptSrv.view(mod.incidentId({ kind: 'resource', cls: 'resource', src: 'img', fn: 'icon', text: '' })) as { lead?: { status: string; finding: string } } | null;
        check('LoAF attribution & remaining storage/ledger leads: third-party URLs sanitize strictly, async LoAF enriches unsent perf.long-task samples, minor LoAF scripts do not steal attribution, over-300s pause freeze summaries clamp cleanly, multi-second packet gaps do not blame minor background physics, first-party icon img loads distinguish first-party assets, and Monitor actionableLead covers LoAF, render phase, challenges ledger, and replay library',
            !!lSum?.loafScripts && lSum.loafScripts.length === 2 &&
            lSum.loafScripts[0]?.src === 'LMexpress/engine/bundle/core-10.js' && lSum.loafScripts[0]?.fn === 'applyThemePanel' && lSum.loafScripts[0]?.styleMs === 44 &&
            lSum.loafScripts[1]?.src === 'external' && lSum.loafScripts[1]?.hostClass === 'external' && !lSum.loafScripts[1]?.fn &&
            !JSON.stringify(lSum).includes('secretUser123') && !JSON.stringify(lSum).includes('SecretToken') &&
            ptPost.status === 202 &&
            ptView?.evidence?.[0]?.ev['loafHost'] === 'first-party' && ptView?.evidence?.[0]?.ev['loafType'] === 'event-listener' && ptView?.evidence?.[0]?.ev['loafStyleMs'] === 44 &&
            ptView?.freezeSummary?.loafScripts?.[0]?.src === 'LMexpress/engine/bundle/core-10.js' &&
            ptView?.lead?.status === 'measured-operation' &&
            /LMexpress\/engine\/bundle\/core-10\.js#applyThemePanel/.test(ptView?.lead?.finding || '') && /layout=44 ms/.test(ptView?.lead?.finding || '') &&
            minorLoafLead.status === 'observed-boundary' && /1019 ms of anonymous occupancy/.test(minorLoafLead.finding) && /largest LoAF script was 18 ms/.test(minorLoafLead.finding) &&
            renderPhaseSum?.loafScripts?.[0]?.src === 'browser-render' && renderPhaseSum?.loafScripts?.[0]?.invokerType === 'layout-only' && Math.round(renderPhaseSum?.loafScripts?.[0]?.ms || 0) === 480 &&
            hugePauseSum?.stallMs === 300000 && hugePauseSum?.unattributedMs === 300000 && typeof hugePauseWire === 'object' && !!hugePauseWire && hugePauseWire.batchId === 'hugefreeze000001' &&
            majorGapLead.status === 'observed-boundary' && /upstream\/transport packet gap/.test(majorGapLead.finding) &&
            iconPost.status === 202 && iconView?.lead?.status === 'observed-boundary' && /first-party <img> asset failed/.test(iconView?.lead?.finding || '') &&
            /Persistent ledger boundary failed/.test(chLead.finding) && /reason=corrupt-json/.test(chLead.finding) &&
            /Persistent library boundary failed/.test(rpLead.finding) && /reason=quota/.test(rpLead.finding),
            { lSum, ptStatus: ptPost.status, ptEv: ptView?.evidence?.[0]?.ev, ptLoaf: ptView?.freezeSummary?.loafScripts, ptLead: ptView?.lead, minorLoafLead, renderPhaseSum, hugePauseSum, hugePauseWire, majorGapLead, iconView, chLead, rpLead });
        obsCbs['long-animation-frame']?.({
            getEntries: () => [{
                entryType: 'long-animation-frame',
                startTime: 460000,
                duration: 210,
                scripts: [{
                    duration: 195,
                    invokerType: 'event-listener',
                    invoker: 'HTMLButtonElement#secretBtn[data-user=bob].onclick',
                    sourceURL: 'https://www.legendmod.ml/LMexpress/engine/bundle/core-10.js'
                }]
            }]
        });
        const invSum = cp.freeze.summarizeInterval(460000, 460210);
        const invDb = new DatabaseSync(':memory:');
        const invSrv = mod.createDiagnostics(invDb, { adminKey: 'k', now: () => 500000 });
        const invFreeze = invSum ? { ...invSum, measuredMs: 210, unattributedMs: 0, contributors: { ...(invSum.contributors || {}), 'browser.longtask': 210 } } : null;
        const invPost = invSrv.handle({
            method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'c1',
            body: JSON.stringify({
                v: 3, batchId: 'invokerloaf00001', session: 'invokersess00001', build: '3.710',
                env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' },
                incidents: [{
                    kind: 'code', cls: 'code', src: 'perf.long-task', why: 'over-500ms',
                    ev: { kind: 'long-task', ms: 210, state: 'menu', vis: 'visible', ren: 'webgl2', fz: 'on' },
                    freezeSummary: invFreeze, n: 1
                }]
            })
        });
        const invBadPost = invSrv.handle({
            method: 'POST', path: '/diag/v1/report', query: new URLSearchParams(), headers: {}, ip: 'c1',
            body: JSON.stringify({
                v: 3, batchId: 'invokerloafbad01', session: 'invokersess00002', build: '3.710',
                env: { browser: 'chrome', os: 'windows', device: 'desktop', renderer: 'webgl2' },
                incidents: [{
                    kind: 'code', cls: 'code', src: 'perf.long-task', why: 'over-500ms',
                    freezeSummary: {
                        stallMs: 210, measuredMs: 210, unattributedMs: 0, confidence: 'none',
                        contributors: { 'browser.longtask': 210 },
                        loafScripts: [{ src: 'LMexpress/engine/bundle/core-10.js', hostClass: 'first-party', invokerType: 'event-listener', invoker: 'HTMLButtonElement#leak', ms: 195 }],
                        slowStep: { name: 'net-tick:unit3', ms: 187.5 }
                    },
                    n: 1
                }]
            })
        });
        const invView = invSrv.view(mod.incidentId({ kind: 'code', cls: 'code', src: 'perf.long-task', fn: 'over-500ms', text: '' })) as DiagView & { freezeSummary?: { loafScripts?: Array<{ invoker?: string }>; slowStep?: { name: string; ms: number } }; lead?: { finding: string } };
        check('freeze slowStep (#326): the server keeps the slowest net-tick entry of a freeze report',
            invView?.freezeSummary?.slowStep?.name === 'net-tick:unit3' && invView.freezeSummary.slowStep.ms === 187.5,
            { invSlow: invView?.freezeSummary?.slowStep });
        check('LoAF sanitized invoker preserves DOM target/event without IDs/attrs and surfaces in lead',
            invSum?.loafScripts?.[0]?.invoker === 'HTMLButtonElement.onclick' &&
            invPost.status === 202 && invBadPost.status === 400 &&
            invView?.freezeSummary?.loafScripts?.[0]?.invoker === 'HTMLButtonElement.onclick' &&
            /HTMLButtonElement\.onclick/.test(invView?.lead?.finding || ''),
            { invLoaf: invSum?.loafScripts, invStatus: invPost.status, invBadStatus: invBadPost.status, invViewLoaf: invView?.freezeSummary?.loafScripts, invLead: invView?.lead });
    } catch (errL) {
        check('LoAF attribution checks ran', false, String(errL && (errL as Error).stack || errL));
    }
    void prSrc;
}

serverChecks().catch((e: unknown) => { check('server checks ran', false, String(e && (e as Error).stack || e)); }).then(() => {
    console.log('\n' + passed + ' passed, ' + failed + ' failed');
    process.exitCode = failed ? 1 : 0;
});
