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
    vm.runInContext(['LM_ERROR_GROUPS_MAX', 'LM_FIRST_PARTY_HOSTS', 'lmNormalizeErrorText', 'lmErrorSource', 'lmErrorFrames',
        'lmNoteErrorGroup', 'lmDebugReport', 'lmDebugReportMinimal'].map((s) => pr.symbol(s)).join('\n'), ctx);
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
        first.text === 'Cannot read properties of undefined (reading `mass`)' && first.at[0] === 'LMexpress/engine/core/render/render-frame.js:120 drawCells' &&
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
}

/* 2. the VPS intake and incident store (server/lm-server/diagnostics.js) on an in-memory SQLite with a fake
 * GitHub (no network): schema, privacy, dedupe, thresholds, publisher idempotency and budgets, regression,
 * suppression, merge, admin auth, retention */
interface DiagView {
    id: string; kind: string; cls: string; src: string; text: string; at: string[]; occurrences: number; reports: number;
    reportingSessions24h: number; builds: Record<string, number>; status: string; privateReview: boolean; issue: number | null;
    candidate: boolean; reasons: string[]; regressionBuild: string; mergedInto: string
}
interface DiagAnswer { status: number; body: Record<string, unknown> }
interface DiagStore {
    handle(r: { method: string; path: string; query: URLSearchParams; headers: Record<string, string>; body: string; ip: string }): DiagAnswer;
    view(id: string): DiagView | null;
    summary(): Record<string, unknown>;
    publish(g: FakeGithub): Promise<{ created: number; linked: number; skipped: string[] }>;
    updateSummaries(g: FakeGithub): Promise<number>;
    expire(): { batches: number; sessions: number; incidents: number };
}
interface DiagModule {
    createDiagnostics(db: unknown, o: { adminKey: string; now?: () => number; threshold?: { sessions24h?: number; newIssuesPerDay?: number }; autoPublish?: boolean }): DiagStore;
    incidentId(i: { kind: string; cls: string; src: string; fn: string; text: string }): string;
    validateBatch(body: string): unknown;
}
interface FakeGithub {
    issues: Array<{ number: number; title: string; body: string; labels: readonly string[] }>;
    comments: Array<{ issue: number; marker: string; body: string }>;
    loseNextAnswer: boolean;
    findIssueByMarker(marker: string): Promise<{ number: number; state: string } | null>;
    createIssue(title: string, body: string, labels: readonly string[]): Promise<{ number: number }>;
    upsertComment(issue: number, marker: string, body: string): Promise<void>;
}
function fakeGithub(): FakeGithub {
    const g: FakeGithub = {
        issues: [], comments: [], loseNextAnswer: false,
        async findIssueByMarker(marker) {
            await Promise.resolve();
            const i = g.issues.find((x) => x.body.indexOf('<!-- ' + marker + ' -->') === 0);
            return i ? { number: i.number, state: 'open' } : null;
        },
        async createIssue(title, body, labels) {
            await Promise.resolve();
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
    check('BGI-05 suppression needs a reason and is lifted by a newer build; a merged incident\'s later reports count in the target, its own evidence stays; every action is audited',
        noReason === 400 && !!still && still.status === 'ignored' && !!lifted && lifted.status === 'triage' &&
        (store.view(idOf(other)) || { occurrences: 0 }).occurrences === 10 && (store.view(idOf(third)) || { occurrences: 0 }).occurrences === 1 &&
        J(audit.map((x) => x.action)) === J(['suppression-lifted', 'ignore']), [still && still.status, lifted && lifted.status, store.view(idOf(other)), audit]);

    /* retention */
    clock += 91 * 24 * 3600 * 1000;
    const ex = store.expire();
    check('BGI-04 retention: after 90 days the unlinked incidents, batch ids and sessions expire; an incident linked to an issue keeps its mapping',
        ex.batches > 0 && ex.sessions > 0 && ex.incidents > 0 && !!store.view(faultId) && store.view(idOf(other)) === null, ex);
}

serverChecks().catch((e: unknown) => { check('server checks ran', false, String(e && (e as Error).stack || e)); }).then(() => {
    console.log('\n' + passed + ' passed, ' + failed + ' failed');
    process.exitCode = failed ? 1 : 0;
});
