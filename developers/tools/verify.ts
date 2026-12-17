#!/usr/bin/env node
/* Feature verification (owner plan "new 7", 12: feature-level verification commands): runs the
 * focused quick node tests of one or more features, from developers/tests/fixtures/features.json.
 *
 *   node developers/tools/verify.js <feature> [<feature> ...]   e.g. multibox, world, render
 *   node developers/tools/verify.js --changed [--base <ref>]     plan only: the features whose files changed since
 *                                                                the branch left origin/master (committed,
 *                                                                in the working tree or new), plus every relevant quick test
 *                                                                whose source names a changed file (its
 *                                                                basename), a changed quick test itself and,
 *                                                                when a file was deleted or renamed,
 *                                                                repo-integrity; changed files no test covers are listed
 *                                                                ("no feature tests selected")
 *   node developers/tools/verify.js --changed --run [--jobs N] [--budget S]
 *                                                                run that plan, ranked: the changed tests,
 *                                                                then the tests naming a changed file, then
 *                                                                the feature tests and deletion-related checks;
 *                                                                --integration adds the broad architecture checks
 *   node developers/tools/verify.js --list                       the features and their tests
 *   node developers/tools/verify.js --write-docs                 rewrite the generated 'Test index' region of
 *                                                                developers/tests/README.md (--check-docs: exit 1
 *                                                                while it differs; the test-index generator of
 *                                                                developers/tests/generated.js)
 *   --chrome   also the feature's headless Chrome tests (never without it) and its page probes ("probes":
 *              developers/tests/probes, run after the node tests in one developers/tests/run.js --probes a,b;
 *              --changed --chrome: the probes of the planned features, architecture's boot-screen
 *              included, and a changed probe itself)
 *   --dry      only print what would run (default for --changed)
 *   --run      execute the ranked --changed plan (refused without a merge base with the base, like --integration)
 *   --integration  explicitly execute the broad --changed plan at the integration gate (refused
 *              without a merge base with the base: the committed changes would be missing)
 *   --jobs N   run N tests at once (default 1; developers/tests/lib/node-run.ts, as run.js --node)
 *   --budget S start no test after S seconds: the ones left are printed as SKIPPED (a skip is no failure)
 *
 * --known-failures FILE  read another known-failure list than developers/tests/fixtures/known-failures.json
 * --test-budgets FILE|off  read other per-test time limits than developers/tests/fixtures/test-budgets.json
 *              (developers/tests/lib/test-budgets.ts), or none: a test (not the probes unit) that passes or
 *              is KNOWN but takes longer than its limit is printed as OVER BUDGET and fails the run (exit 1).
 *              Not the same as --budget S, which only stops starting tests and is no failure.
 *
 * Changed *.md files select no runtime tests of the code they describe: a deleted or renamed one still
 * selects repo-integrity, a feature path ending in .md selects its feature, and *.md under developers/tests/fixtures/
 * count as fixtures.
 * Each executed run writes developers/tests/out/verify-last.json (untracked): HEAD sha, base and merge
 * base, the ranked tests, each result with its time and time limit, the skipped tests, the tests over
 * their time limit (overBudget) and the total time.
 *
 * Each test runs once (each at most 300 s, as in run.js --node: generated.js alone takes about 100 s) and prints its time. A failing test listed
 * in fixtures/known-failures.json (developers/tests/lib/known-failures.ts) is reported as KNOWN and does
 * not fail the run; any other failure is a FAIL, and so is a listed test that passes (a stale known
 * failure), one run after its expiry or one failing outside its listed FAIL lines. No benchmark is
 * started here, and the test runner (developers/tests/run.js, for full runs) only with --chrome for the
 * page probes of the plan (run.js --probes a,b: its desktop and mobile smoke with those probes only).
 * A test name is a test of developers/tests (`settings`, `public-theme.test`: its .js or registered .cjs
 * runtime file, developers/tests/lib/test-entrypoints.ts) or, with a slash, a .js file of developers/
 * (`tools/typecheck`). A feature's "tsconfig" also selects it for the files that tsconfig checks,
 * but that does not count as covering them (the type check says nothing about what the file does).
 * The quick tests are the "tests" of every feature (the "chrome" ones never run without --chrome). */
'use strict';
import fs = require('fs');
import path = require('path');

interface InventoryModule {
    git(repo: string, args: string[]): string;
    globMatcher(list: string[]): (p: string) => unknown;
    changedFiles(repo: string, base?: string): string[] & { from: string; fallback: boolean };
}
interface FeatureSpec {
    paths: string[];
    tsconfig?: string;
    tests: string[];
    chrome?: string[];
    probes?: string[];
}
/* developers/tests/lib/test-entrypoints.js (owned by the native test project) */
interface TestEntrypoints {
    testId(name: string): string;
    discoverTestEntries(here: string, aliases: Readonly<Record<string, readonly string[]>>): ReadonlyMap<string, string>;
    changedTestId(repoPath: string): string | null;
}
/* developers/tests/lib/known-failures.js (owned by the native test project) */
interface KnownFailureEntry { test: string; reason: string; owner: string; expiry: string; lines?: readonly string[] }
interface KnownFailures {
    today(): string;
    fileArg(argv: readonly string[]): string;
    loadKnownFailures(file: string, known?: ReadonlySet<string>): ReadonlyMap<string, KnownFailureEntry>;
    judge(entry: KnownFailureEntry | undefined, passed: boolean, output: string, day?: string): { verdict: 'ok' | 'KNOWN' | 'FAIL'; note: string };
}
/* developers/tests/lib/test-budgets.js (owned by the native test project) */
interface TestBudgetsTable { quickSeconds: number; jobsFactor: number; slow: ReadonlyMap<string, { seconds: number; why: string }> }
interface TestBudgetsModule {
    fileArg(argv: readonly string[]): string | null;
    loadTestBudgets(file: string | null, known?: ReadonlySet<string>): TestBudgetsTable | null;
    limitOf(budgets: TestBudgetsTable, id: string, jobs: number): number;
    overBudget(budgets: TestBudgetsTable | null, id: string, jobs: number, seconds: number): string;
}
interface FeaturesFixture {
    features: Record<string, FeatureSpec>;
    releaseOnly?: string[];
    legacyTestAliases?: Record<string, string[]>;
}

/* developers/tests/lib/node-run.js (owned by the native test project) */
interface NodeRunModule {
    runNode(argv: readonly string[], opts?: { cwd?: string; timeout?: number }): Promise<{ status: number | null; stdout: string; stderr: string; error: Error | null }>;
    pool<T, R>(items: readonly T[], n: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]>;
    jobCount(raw: string | undefined, def: number): number;
}
/* one test of the plan and why it is there, in run order */
type Tier = 'changed' | 'names' | 'feature' | 'architecture' | 'probes';
interface VerifyResult { test: string; tier: Tier; verdict: 'ok' | 'KNOWN' | 'FAIL'; status: number | null; seconds: number; limit?: number; note?: string }

const { git, globMatcher, changedFiles } = require('../audit/inventory') as InventoryModule;
const testEntries = require('../tests/lib/test-entrypoints.js') as TestEntrypoints;
const knownFailures = require('../tests/lib/known-failures.js') as KnownFailures;
const nodeRun = require('../tests/lib/node-run.js') as NodeRunModule;
const testBudgets: TestBudgetsModule = require('../tests/lib/test-budgets.js');
const ROOT = path.join(__dirname, '..', '..');
const TESTS = path.join(ROOT, 'developers', 'tests');
const { features, releaseOnly = [], legacyTestAliases = {} } = JSON.parse(fs.readFileSync(path.join(TESTS, 'fixtures', 'features.json'), 'utf8')) as FeaturesFixture;
const ALWAYS = 'architecture'; /* broad integration plan includes its checks */
const HUB = 15; /* a file of a feature that more quick tests name is a hub: --changed runs its feature's tests, not every one naming it */
/* the repository paths a tsconfig checks (its "files", relative to the tsconfig) */
function tsconfigFiles(rel: string): Set<string> {
    const dir = path.dirname(path.join(ROOT, rel));
    const parsed = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')) as { files?: string[] };
    const list = parsed.files || [];
    return new Set(list.map((f) => path.relative(ROOT, path.join(dir, f)).split(path.sep).join('/')));
}
const argv = process.argv.slice(2);
const flag = (f: string): boolean => argv.indexOf(f) !== -1;
/* the options that take a value: that value is no feature name */
const VALUED = ['--base', '--known-failures', '--jobs', '--budget', '--test-budgets'];
const SWITCHES = ['--list', '--changed', '--dry', '--run', '--integration', '--chrome', '--write-docs', '--check-docs'];
/* Reject malformed input before any action, including a mistyped dry run. */
const seenValues = new Set<string>();
for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (VALUED.includes(a)) {
        if (seenValues.has(a)) {
            console.error('Repeated option: ' + a);
            process.exit(1);
        }
        seenValues.add(a);
        const value = argv[++i];
        if (!value || value.startsWith('-')) {
            console.error(a + ' needs a value');
            process.exit(1);
        }
    } else if (a.startsWith('-') && !SWITCHES.includes(a)) {
        console.error('Unknown option: ' + a);
        process.exit(1);
    }
}
const valueOf = (f: string): string | undefined => { const i = argv.indexOf(f); return i !== -1 ? argv[i + 1] : undefined; };
const base = valueOf('--base') || 'origin/master';
const names = argv.filter((a, i) => a[0] !== '-' && !(i > 0 && VALUED.indexOf(argv[i - 1] || '') !== -1));
const jobsRaw = valueOf('--jobs');
if (jobsRaw !== undefined && (!Number.isSafeInteger(Number(jobsRaw)) || Number(jobsRaw) < 1)) {
    console.error('--jobs needs a positive whole number');
    process.exit(1);
}
const jobs = nodeRun.jobCount(jobsRaw, 1);
const budgetRaw = valueOf('--budget');
const budget = budgetRaw === undefined ? null : Number(budgetRaw);
if (budget !== null && (!Number.isFinite(budget) || budget <= 0)) { console.error('--budget needs a finite number of seconds above 0'); process.exit(1); }
const execute = flag('--run') || flag('--integration');
const strictIntegration = flag('--integration');

/* The 'Test index' region of developers/tests/README.md (--write-docs writes it, --check-docs compares, the
 * test-index generator of generated.js): one row per canonical test (test-entrypoints) with its features,
 * Node or Chrome (a "chrome" list of features.json, or a test requiring lib/testchrome or lib/bench-client)
 * and the first line of its header comment, then the retired aliases. The rest of the README is written by
 * hand. */
const INDEX_START = '<!-- test-index:start -->', INDEX_END = '<!-- test-index:end -->';
/* the first line of the comment a test source opens with ('use strict' and imports before it allowed) */
function headerLine(text: string): string {
    const lines = text.replace(/^﻿/, '').replace(/\r\n/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) {
        const l = (lines[i] || '').trim();
        if (!l || /^#!/.test(l) || /^['"]use strict['"];?$/.test(l) || /^import\s/.test(l)) continue;
        const block = /^\/\*+(.*)$/.exec(l);
        if (block) {
            for (let j = i; j < lines.length; j++) {
                const raw = j === i ? block[1] || '' : (lines[j] || '').trim().replace(/^\*+(?!\/)/, '');
                const t = raw.replace(/\*+\/.*$/, '').trim();
                if (t) return t;
                if (/\*\//.test(raw)) break;
            }
            return '';
        }
        const line = /^\/\/+(.*)$/.exec(l);
        return line ? (line[1] || '').trim() : '';
    }
    return '';
}
/* table cell text: the Markdown specials as literals, so a header line never opens a link, code or emphasis */
const cell = (s: string): string => s.replace(/[\\`*_[\]<>|]/g, '\\$&');
function testIndex(): string {
    const entries = testEntries.discoverTestEntries(TESTS, legacyTestAliases);
    const owners = new Map<string, string[]>(), chrome = new Set<string>();
    for (const [n, f] of Object.entries(features)) {
        for (const t of f.tests.concat(f.chrome || [])) if (!t.includes('/')) owners.set(t, (owners.get(t) || []).concat(n));
        for (const t of f.chrome || []) chrome.add(t);
    }
    const rows: string[] = [];
    for (const [id, file] of entries) {
        const src = [id + '.ts', id + '.cts', file].find((n) => fs.existsSync(path.join(TESTS, n))) || file;
        const where = owners.get(id) || [];
        const text = fs.readFileSync(path.join(TESTS, src), 'utf8');
        /* a test in no "chrome" list that starts its own Chrome (a release-only benchmark) */
        if (/require\(\s*['"]\.\/lib\/(?:testchrome|bench-client)(?:\.js)?['"]\s*\)/.test(text)) chrome.add(id);
        /* a node:test file without a header comment: its first case's title */
        const first = /\btest\(\s*(['"`])(.*?)\1/.exec(text);
        const feats = where.length ? where.join(', ') : releaseOnly.indexOf(id) !== -1 ? 'release only (no feature)' : 'none';
        rows.push('| [' + id + '](' + src + ') | ' + feats + ' | ' + (chrome.has(id) ? 'Chrome' : 'Node') + ' | ' +
            cell(headerLine(text) || (first ? 'node:test, first case: ' + first[2] : '(no header comment)')) + ' |');
    }
    for (const [alias, targets] of Object.entries(legacyTestAliases)) rows.push('| ' + alias + ' | retired alias of ' + targets.join(', ') + ' | | |');
    const nChrome = [...entries.keys()].filter((id) => chrome.has(id)).length;
    return [INDEX_START,
        '<!-- Generated by node developers/tools/verify.js --write-docs; do not edit by hand. -->',
        '',
        entries.size + ' canonical tests (' + (entries.size - nChrome) + ' Node, ' + nChrome + ' headless Chrome), from',
        '`lib/test-entrypoints.ts` and `fixtures/features.json`. A test is named by its file name without the extension;',
        'the link opens its source. "Chrome" tests run only with `verify.js --chrome` and in the release runs.',
        '',
        '| Test | Features | Runs in | Header |',
        '| --- | --- | --- | --- |']
        .concat(rows, [INDEX_END]).join('\n');
}
/* --write-docs / --check-docs: 0 when the region is (now) current */
function writeTestIndex(write: boolean): number {
    const file = path.join(TESTS, 'README.md');
    const text = fs.readFileSync(file, 'utf8');
    const eol = text.includes('\r\n') ? '\r\n' : '\n';
    const norm = text.replace(/\r\n/g, '\n');
    const a = norm.indexOf(INDEX_START), b = norm.indexOf(INDEX_END);
    if (a === -1 || b < a) { console.log('developers/tests/README.md has no ' + INDEX_START + ' ... ' + INDEX_END + ' region'); return 1; }
    const next = norm.slice(0, a) + testIndex() + norm.slice(b + INDEX_END.length);
    if (next === norm) { console.log('ok   test index of developers/tests/README.md is current'); return 0; }
    if (write) { fs.writeFileSync(file, next.replace(/\n/g, eol)); console.log('wrote the test index of developers/tests/README.md'); return 0; }
    console.log('FAIL test index of developers/tests/README.md differs from the tests: run node developers/tools/verify.js --write-docs');
    return 1;
}
if (flag('--write-docs') || flag('--check-docs')) {
    try { process.exit(writeTestIndex(flag('--write-docs'))); }
    catch (e: unknown) { console.log(e instanceof Error ? e.message : String(e)); process.exit(1); }
}

if (flag('--list') || (!names.length && !flag('--changed'))) {
    for (const [n, f] of Object.entries(features)) {
        const chromeAll = (f.chrome || []).concat((f.probes || []).map((p) => 'probe ' + p));
        console.log(n + ': ' + f.tests.join(', ') + (chromeAll.length ? '  [--chrome: ' + chromeAll.join(', ') + ']' : ''));
    }
    if (!flag('--list')) { console.log('\nusage: node developers/tools/verify.js <feature> ... | --changed [--base <ref>] [--chrome] [--dry] [--run | --integration] [--jobs N] [--budget S] [--test-budgets FILE|off] | --write-docs | --check-docs'); process.exit(1); }
    process.exit(0);
}
let entries: ReadonlyMap<string, string>;
let known: ReadonlyMap<string, KnownFailureEntry>;
let budgets: TestBudgetsTable | null;
try {
    entries = testEntries.discoverTestEntries(TESTS, legacyTestAliases);
    known = knownFailures.loadKnownFailures(knownFailures.fileArg(argv), new Set(entries.keys()));
    budgets = testBudgets.loadTestBudgets(testBudgets.fileArg(argv), new Set(entries.keys()));
}
catch (e: unknown) { console.log(e instanceof Error ? e.message : String(e)); process.exit(1); }
/* the runtime file of a test, null for an unknown or missing test */
const testPath = (name: string): string | null => {
    if (name.includes('/')) {
        if (!/^tools\/[A-Za-z0-9_-]+$/.test(name)) throw new Error('Unexpected tool test path: ' + name);
        const tool = path.join(ROOT, 'developers', name + '.js');
        return fs.existsSync(tool) ? tool : null;
    }
    const file = entries.get(testEntries.testId(name));
    return file ? path.join(TESTS, file) : null;
};
const testFile = (name: string): string => {
    const file = testPath(name);
    if (!file) throw new Error('Unknown or missing test entry: ' + name);
    return file;
};
let pick = names;
const unknown = pick.filter((n) => !Object.hasOwn(features, n));
if (unknown.length) { console.log('unknown feature: ' + unknown.join(', ') + ' (node developers/tools/verify.js --list)'); process.exit(1); }
const loose: string[] = [];
/* the page probes of developers/tests/probes a changed file is (only with --chrome): its .ts source or .js output */
const changedProbes = new Set<string>();
const probeOwners = new Set<string>();
for (const f of Object.values(features)) for (const p of f.probes || []) probeOwners.add(p);
/* quick tests picked by --changed outside the features: the ones naming a changed file, a changed test, repo-integrity */
const extra: string[] = [];
const direct = new Set<string>();
/* the ranked plan of --changed: test -> tier */
const tierOf = new Map<string, Tier>();
let changedInfo: { from: string; fallback: boolean; count: number } | null = null;
/* a documentation file selects no runtime test; fixtures (developers/tests/fixtures/) are test input */
const isDoc = (p: string): boolean => /\.md$/i.test(p) && !p.startsWith('developers/tests/fixtures/');
let docsOnly = false;
if (flag('--changed')) {
    const changed = changedFiles(ROOT, base);
    changedInfo = { from: changed.from, fallback: changed.fallback, count: changed.length };
    /* without a merge base the committed changes are missing: an integration run would certify a partial
     * plan, so only planning (--dry, or --changed alone) reports it, labelled below */
    if (changed.fallback && execute && !flag('--dry')) {
        console.error('Integration plan rejected: no merge base with ' + base +
            '; fetch the base or provide --base with a valid commit.');
        process.exit(1);
    }
    const hit = new Set(pick);
    const match = Object.entries(features).map(([n, f]) => {
        const glob = globMatcher(f.paths), checked = f.tsconfig ? tsconfigFiles(f.tsconfig) : null;
        return { n, owns: (p: string) => !!glob(p), checks: (p: string) => !!(checked && checked.has(p)) };
    });
    /* the quick tests of developers/tests and their sources (read once, only for --changed) */
    const chrome = new Set<string>();
    for (const f of Object.values(features)) for (const t of f.chrome || []) chrome.add(t);
    const quick: string[] = [];
    for (const f of Object.values(features)) for (const t of f.tests) if (t.indexOf('/') === -1 && !chrome.has(t) && quick.indexOf(t) === -1 && testPath(t)) quick.push(t);
    const sources = new Map(quick.map((t) => [t, fs.readFileSync(testFile(t), 'utf8')]));
    const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    /* a test names a file by its basename (a path, a cut, a list entry) or, for a script, by a require path without .js */
    const naming = (p: string): string[] => {
        const b = p.slice(p.lastIndexOf('/') + 1);
        const forms = ['(?:^|[^\\w.$-])' + esc(b) + '(?![\\w$-])'];
        if (/\.(?:cjs|js)$/.test(b)) forms.push('/' + esc(b.replace(/\.(?:cjs|js)$/, '')) + '[\'"]');
        const re = new RegExp(forms.join('|'));
        return quick.filter((t) => re.test(sources.get(t) || ''));
    };
    const manifestPath = path.join(ROOT, 'developers/typescript.sources.json');
    const emittedOf = new Map<string, string>(fs.existsSync(manifestPath)
        ? (JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { sources: { source: string; output: string }[] }).sources.map(r => [r.source, r.output])
        : []);
    const addExtra = (t: string): void => { if (extra.indexOf(t) === -1) extra.push(t); };
    let gone = 0;
    let docs = 0, listedDocs = 0;
    /* Documentation contracts are explicit integration work. Ordinary plans follow code owners. */
    const docOwners = strictIntegration ? Object.entries(features).map(([n, f]) => ({ n, glob: globMatcher(f.paths.filter((g) => /\.md$/i.test(g))) })) : [];
    const coreSourceChanged = changed.some(p => /^LMexpress\/engine\/core\/.*\.ts$/.test(p));
    for (const p of changed) {
        if (isDoc(p)) {
            docs++;
            const owners = docOwners.filter((o) => !!o.glob(p)).map((o) => o.n);
            for (const n of owners) hit.add(n);
            if (owners.length) { listedDocs++; console.log(p + ' is listed by feature ' + owners.join(', ') + ': its tests check it'); }
            /* a deleted or renamed document may still be linked: repo-integrity checks that nothing refers to it */
            if (!fs.existsSync(path.join(ROOT, p))) gone++;
            continue;
        }
        /* Generated build bookkeeping does not independently select gameplay or tooling suites.
         * Core bundle artifacts accompanying a core source edit have that source's test owners.
         * Bundle-only edits and explicit integration still select the normal artifact checks. */
        if (!strictIntegration && (p === 'developers/tests/fixtures/generated-hashes.json' || p === 'knowledge/ts-source-maps.json' ||
            (coreSourceChanged && p.startsWith('LMexpress/engine/bundle/') && fs.existsSync(path.join(ROOT, p))))) continue;
        const mapped = emittedOf.get(p);
        const aliases = mapped ? [p, mapped] : [p];
        let any = false;
        for (const m of match) {
            if (aliases.some(m.owns)) { hit.add(m.n); any = true; }
            else if (strictIntegration && aliases.some(m.checks)) hit.add(m.n); /* broad integration only; not functional coverage */
        }
        /* a changed test (its .ts/.cts source or its .js/.cjs runtime file) or a retired alias of tests */
        const self = testEntries.changedTestId(p);
        if (self !== null) {
            const targets = Object.hasOwn(legacyTestAliases, self) ? legacyTestAliases[self] || [] : entries.has(self) ? [self] : [];
            for (const t of targets) {
                if (!entries.has(t)) throw new Error('Broken legacy test alias: ' + t);
                if (chrome.has(t) && !flag('--chrome')) continue;
                addExtra(t); direct.add(t); any = true;
            }
        }
        /* a changed probe a feature lists runs itself (with --chrome) */
        const probe = /^developers\/tests\/probes\/([A-Za-z0-9_-]+)\.(?:ts|js)$/.exec(p);
        if (probe && probe[1] && probeOwners.has(probe[1])) { any = true; if (flag('--chrome')) changedProbes.add(probe[1]); }
        const named = [...new Set(aliases.flatMap(naming))];
        /* a hub most tests name (source-paths, ogario.v4.js: a name, not a read of that file) keeps to its feature's set */
        if (any && named.length > HUB) console.log(named.length + ' quick tests name ' + p + ': its feature tests stand for them (node developers/tools/verify.js <feature>)');
        else for (const t of named) { addExtra(t); any = true; }
        if (!fs.existsSync(path.join(ROOT, p))) { gone++; any = true; }
        if (!any) loose.push(p);
    }
    /* a deleted (or renamed: deleted + new) file may still be loaded by a page or another repository */
    if (gone) { addExtra('repo-integrity'); console.log(gone + ' changed file(s) deleted or renamed: repo-integrity checks that nothing refers to them'); }
    if (docs > listedDocs) console.log((docs - listedDocs) + ' changed *.md file(s) select no runtime tests');
    docsOnly = changed.length > 0 && docs === changed.length;
    const found = [...hit];
    if (strictIntegration && !docsOnly) hit.add(ALWAYS);
    const since = changed.fallback ? 'HEAD (no merge base with ' + base + ': commits of this branch not counted)' : base + ' (merge base ' + String(changed.from).slice(0, 9) + ')';
    console.log(changed.length + ' changed file(s) since ' + since + ' -> ' + (found.length ? found.join(', ') : 'no feature') +
        (found.indexOf(ALWAYS) === -1 && strictIntegration && !docsOnly ? ' (+ ' + ALWAYS + ' checks for integration)' : '') +
        (extra.length ? '; ' + extra.length + ' tests naming a changed file or changed tests' + (flag('--integration') ? ': ' + extra.join(', ') : '') : ''));
    if (loose.length) {
        console.log('no feature tests selected for ' + loose.length + ' changed file(s)' +
            ' (no quick test names them; add their paths to developers/tests/fixtures/features.json if they have tests):');
        for (const p of loose.slice(0, 20)) console.log('  ' + p);
        if (loose.length > 20) console.log('  ... and ' + (loose.length - 20) + ' more');
    }
    pick = [...hit];
}
const looseNote = loose.length ? '; no feature tests selected for ' + loose.length + ' changed file(s) (listed above)' : '';
const testsOf = (n: string): string[] => features[n]!.tests.concat(flag('--chrome') ? features[n]!.chrome || [] : []);
const list: string[] = [];
const rank = (t: string, tier: Tier): void => { if (list.indexOf(t) === -1) { list.push(t); tierOf.set(t, tier); } };
if (flag('--changed')) {
    /* the ranked plan: changed tests, tests naming a changed file, feature tests, then the architecture checks */
    for (const t of direct) rank(t, 'changed');
    for (const t of extra) if (t !== 'repo-integrity') rank(t, 'names');
    for (const n of pick) if (n !== ALWAYS) for (const t of testsOf(n)) rank(t, 'feature');
    if (extra.indexOf('repo-integrity') !== -1) rank('repo-integrity', 'architecture');
    if (pick.indexOf(ALWAYS) !== -1) for (const t of testsOf(ALWAYS)) rank(t, 'architecture');
} else {
    for (const n of pick) for (const t of testsOf(n)) rank(t, n === ALWAYS ? 'architecture' : 'feature');
}
/* the page probes (--chrome only): those of the planned features and a changed probe, sorted as run.js runs them */
const probeList = flag('--chrome')
    ? [...new Set(pick.flatMap((n) => features[n]!.probes || []).concat([...changedProbes]))].sort()
    : [];
const missing = list.filter((t) => !testPath(t));
if (missing.length) { console.log('missing test file(s) in developers/tests: ' + missing.join(', ') + ' (fix developers/tests/fixtures/features.json)'); process.exit(1); }
const missingProbes = probeList.filter((p) => !fs.existsSync(path.join(TESTS, 'probes', p + '.js')));
if (missingProbes.length) { console.log('missing probe(s) in developers/tests/probes: ' + missingProbes.join(', ') + ' (fix developers/tests/fixtures/features.json)'); process.exit(1); }
const probesNote = probeList.length ? 'Chrome probes (run.js --probes): ' + probeList.join(', ') : '';
const OUT = path.join(TESTS, 'out', 'verify-last.json');
interface IntegrationAssessment {
    complete: boolean;
    integrationAccepted: boolean;
    ok: boolean;
    missingResults: string[];
    duplicateResults: string[];
}
function assessPlan(
    planned: readonly string[],
    results: readonly VerifyResult[],
    skipped: readonly string[],
    overBudget: readonly string[],
    integrationMode: boolean
): IntegrationAssessment {
    const counts = new Map<string, number>();
    for (const r of results) counts.set(r.test, (counts.get(r.test) || 0) + 1);
    const duplicateResults = [...counts.entries()].filter(([, n]) => n > 1).map(([t]) => t);
    const missingResults = planned.filter((t) => !counts.has(t));
    const noFails = results.every((r) => r.verdict !== 'FAIL') && !overBudget.length;
    const complete = skipped.length === 0 && missingResults.length === 0 && duplicateResults.length === 0;
    const integrationAccepted = complete && noFails;
    const ok = integrationMode ? integrationAccepted : noFails;
    return { complete, integrationAccepted, ok, missingResults, duplicateResults };
}
/* the record of an executed run (developers/tests/out/ is ignored by git) */
function writeLast(results: readonly VerifyResult[], skipped: readonly string[], started: number, overBudget: readonly string[] = []): boolean {
    let sha: string | null = null;
    try { sha = git(ROOT, ['rev-parse', 'HEAD']).trim(); } catch (_e) { sha = null; }
    const planned = list.concat(probeList.length ? ['probes'] : []);
    const assessment = assessPlan(planned, results, skipped, overBudget, strictIntegration);
    const record = {
        sha, base: changedInfo ? base : null, mergeBase: changedInfo ? changedInfo.from : null,
        changedFiles: changedInfo ? changedInfo.count : null, docsOnly, features: pick, jobs, budget,
        chrome: flag('--chrome'), integration: strictIntegration, loose,
        tests: list.map((t) => ({ test: t, tier: tierOf.get(t) || 'feature' })), probes: probeList, results, skipped, overBudget,
        complete: assessment.complete, integrationAccepted: assessment.integrationAccepted,
        ...(assessment.missingResults.length ? { missingResults: assessment.missingResults } : {}),
        ...(assessment.duplicateResults.length ? { duplicateResults: assessment.duplicateResults } : {}),
        times: { started: new Date(started).toISOString(), finished: new Date().toISOString(), seconds: Math.round((Date.now() - started) / 100) / 10 },
        ok: assessment.ok
    };
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(record, null, 2) + '\n');
    if (strictIntegration && !assessment.complete) {
        console.log('FAIL integration gate incomplete: skipped=' + skipped.length +
            ' missing=' + assessment.missingResults.length +
            ' duplicate=' + assessment.duplicateResults.length);
    }
    return assessment.ok;
}
if (!list.length && !probeList.length) {
    console.log(docsOnly ? '0 runtime tests selected: only *.md changed' : 'nothing to run');
    if (execute && !flag('--dry')) {
        const emptyOk = writeLast([], [], Date.now());
        process.exit(emptyOk ? 0 : 1);
    }
    process.exit(0);
}
if (flag('--dry') || (flag('--changed') && !execute)) {
    if (flag('--changed') && !execute) {
        const changedTests = [...direct];
        const named = extra.filter(t => t !== 'repo-integrity');
        const area = pick.filter(n => n !== ALWAYS).flatMap(n => features[n]!.tests);
        const preferred = [...new Set(changedTests.length ? changedTests : named.length ? named : area)];
        if (preferred.length) console.log((changedTests.length ? 'Direct changed test owners: ' : named.length ? 'Filename-reference candidates (inspect relevance): ' : 'Area candidates (inspect relevance): ') + preferred.slice(0, 3).join(', ') + (preferred.length > 3 ? ' (+' + (preferred.length - 3) + ' more)' : ''));
        if (extra.includes('repo-integrity')) console.log('If removing/moving a file, run the required public-URL and deletion safety gate (developers/REPOSITORY.md).');
        console.log('NOT RUN (plan only): ' + list.length + ' total candidates' + looseNote + '; use --changed --run --dry for the focused list.');
    } else console.log('NOT RUN (plan only): ' + list.length + ' candidate tests' + (flag('--changed') ? ' (ranked)' : '') + ': ' + list.join(', ') + looseNote);
    if (probesNote) console.log(probesNote);
    if (flag('--changed')) console.log('Choose 1–3 relevant existing tests directly; --changed --run [--budget S] runs the ranked plan, --changed --integration the complete plan at the integration gate.');
    process.exit(0);
}

async function main(): Promise<number> {
    const t0 = Date.now();
    const bad: string[] = [], knownHit: string[] = [], skipped: string[] = [], over: string[] = [];
    const results: VerifyResult[] = [];
    const day = knownFailures.today();
    await nodeRun.pool(list, jobs, async (t) => {
        /* the budget stops starting tests; the running ones finish */
        if (budget !== null && (Date.now() - t0) / 1000 >= budget) { skipped.push(t); return; }
        const s = Date.now();
        const r = await nodeRun.runNode([testFile(t)], { cwd: ROOT, timeout: 300000 });
        const output = (r.stdout || '') + (r.stderr || '');
        /* a tool (tools/typecheck) has no test id and no known-failure entry */
        const j = knownFailures.judge(t.includes('/') ? undefined : known.get(testEntries.testId(t)), r.status === 0, output, day);
        const seconds = Math.round((Date.now() - s) / 100) / 10;
        /* the time limit (fixtures/test-budgets.json): a FAIL stays a FAIL, a slower pass or KNOWN fails the run */
        const tid = t.includes('/') ? t : testEntries.testId(t);
        const limit = budgets ? testBudgets.limitOf(budgets, tid, jobs) : undefined;
        const overNote = j.verdict === 'FAIL' ? '' : testBudgets.overBudget(budgets, tid, jobs, seconds);
        if (overNote) over.push(t);
        results.push({ test: t, tier: tierOf.get(t) || 'feature', verdict: j.verdict, status: r.status, seconds, ...(limit !== undefined ? { limit } : {}), ...(j.note ? { note: j.note } : {}) });
        console.log((j.verdict === 'ok' ? 'ok   ' : j.verdict === 'KNOWN' ? 'KNOWN ' : 'FAIL ') + t + ' (' + seconds + ' s)' + (j.note ? ' ' + j.note : ''));
        if (overNote) console.log(overNote);
        if (j.verdict === 'KNOWN') knownHit.push(t);
        else if (j.verdict === 'FAIL') { bad.push(t); console.log((output + (r.error ? r.error.message : '')).trim().split('\n').slice(-12).map((l) => '       ' + l).join('\n')); }
    });
    /* in plan order, whatever order the jobs finished in */
    results.sort((a, b) => list.indexOf(a.test) - list.indexOf(b.test));
    skipped.sort((a, b) => list.indexOf(a) - list.indexOf(b));
    over.sort((a, b) => list.indexOf(a) - list.indexOf(b));
    /* the page probes last, in one run.js (desktop and mobile headless Chrome; no known-failure entry) */
    if (probeList.length) {
        if (budget !== null && (Date.now() - t0) / 1000 >= budget) skipped.push('probes');
        else {
            const s = Date.now();
            const runner = path.join(TESTS, 'run.js');
            const probeArg = probeList.join(',');
            const tasks = strictIntegration
                ? (['desktop', 'mobile'] as const).map((mode) => ({
                    label: mode,
                    argv: [runner, '--only', mode, '--probes', probeArg, '--require-probes']
                }))
                : [{ label: 'smoke', argv: [runner, '--probes', probeArg] }];
            let status: number | null = 0;
            const failedModes: string[] = [];
            for (const task of tasks) {
                const r = await nodeRun.runNode(task.argv, { cwd: ROOT, timeout: 1800000 });
                const output = (r.stdout || '') + (r.stderr || '');
                console.log((r.status === 0 ? 'ok   ' : 'FAIL ') + 'probes ' + task.label + ': ' + probeArg);
                if (r.status !== 0) {
                    if (failedModes.length === 0) status = r.status;
                    failedModes.push(task.label);
                    console.log((output + (r.error ? r.error.message : '')).trim().split('\n').slice(-20).map((l) => '       ' + l).join('\n'));
                }
            }
            const seconds = Math.round((Date.now() - s) / 100) / 10;
            const verdict = failedModes.length ? 'FAIL' : 'ok';
            results.push({
                test: 'probes', tier: 'probes', verdict, status, seconds,
                ...(failedModes.length ? { note: 'failed modes: ' + failedModes.join(', ') } : {})
            });
            if (failedModes.length) bad.push('probes');
        }
    }
    const units = list.length + (probeList.length ? 1 : 0);
    const ran = units - skipped.length;
    if (skipped.length) console.log('SKIPPED (budget ' + budget + ' s): ' + skipped.length + ' test(s) not run: ' + skipped.join(', '));
    console.log((ran - bad.length - knownHit.length) + ' of ' + ran + ' ok in ' + Math.round((Date.now() - t0) / 100) / 10 + ' s' +
        (skipped.length ? ' (' + skipped.length + ' of ' + units + ' skipped by the budget)' : '') +
        (knownHit.length ? '; KNOWN ' + knownHit.join(', ') : '') + (bad.length ? ': FAIL ' + bad.join(', ') : '') +
        (over.length ? '; OVER BUDGET ' + over.join(', ') + ' (fixtures/test-budgets.json)' : '') + looseNote);
    const ok = writeLast(results, skipped, t0, over);
    return ok && !bad.length && !over.length ? 0 : 1;
}
main().then((code) => process.exit(code), (e: unknown) => { console.log(e instanceof Error ? e.stack || e.message : String(e)); process.exit(1); });
export {};
