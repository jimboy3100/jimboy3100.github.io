#!/usr/bin/env node
/* Feature verification (owner plan "new 7", 12: feature-level verification commands): runs the
 * focused quick node tests of one or more features, from developers/tests/fixtures/features.json.
 *
 *   node developers/tools/verify.js <feature> [<feature> ...]   e.g. multibox, world, render
 *   node developers/tools/verify.js --changed [--base <ref>]     plan only: the features whose files changed since
 *                                                                the branch left origin/master (committed,
 *                                                                in the working tree or new), always with the
 *                                                                architecture checks, plus every quick test
 *                                                                whose source names a changed file (its
 *                                                                basename), a changed quick test itself and,
 *                                                                when a file was deleted or renamed,
 *                                                                repo-integrity; changed files no test covers are listed
 *                                                                ("no feature tests selected")
 *   node developers/tools/verify.js --list                       the features and their tests
 *   --chrome   also the feature's headless Chrome tests (never without it)
 *   --dry      only print what would run (default for --changed)
 *   --integration  explicitly execute the broad --changed plan at the integration gate (refused
 *              without a merge base with the base: the committed changes would be missing)
 *
 * --known-failures FILE  read another known-failure list than developers/tests/fixtures/known-failures.json
 *
 * Each test runs once (one after another, each at most 120 s) and prints its time. A failing test listed
 * in fixtures/known-failures.json (developers/tests/lib/known-failures.ts) is reported as KNOWN and does
 * not fail the run; any other failure is a FAIL, and so is a listed test that passes (a stale known
 * failure), one run after its expiry or one failing outside its listed FAIL lines. No test runner,
 * smoke run or benchmark is started here (developers/tests/run.js is for full runs).
 * A test name is a test of developers/tests (`loadorder`, `public-theme.test`: its .js or registered .cjs
 * runtime file, developers/tests/lib/test-entrypoints.ts) or, with a slash, a .js file of developers/
 * (`tools/typecheck`). A feature's "tsconfig" also selects it for the files that tsconfig checks,
 * but that does not count as covering them (the type check says nothing about what the file does).
 * The quick tests are the "tests" of every feature (the "chrome" ones never run without --chrome). */
'use strict';
import fs = require('fs');
import path = require('path');
import cp = require('child_process');

interface InventoryModule {
    globMatcher(list: string[]): (p: string) => unknown;
    changedFiles(repo: string, base?: string): string[] & { from: string; fallback: boolean };
}
interface FeatureSpec {
    paths: string[];
    tsconfig?: string;
    tests: string[];
    chrome?: string[];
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
interface FeaturesFixture {
    features: Record<string, FeatureSpec>;
    legacyTestAliases?: Record<string, string[]>;
}

const { globMatcher, changedFiles } = require('../audit/inventory') as InventoryModule;
const testEntries = require('../tests/lib/test-entrypoints.js') as TestEntrypoints;
const knownFailures = require('../tests/lib/known-failures.js') as KnownFailures;
const ROOT = path.join(__dirname, '..', '..');
const TESTS = path.join(ROOT, 'developers', 'tests');
const { features, legacyTestAliases = {} } = JSON.parse(fs.readFileSync(path.join(TESTS, 'fixtures', 'features.json'), 'utf8')) as FeaturesFixture;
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
const baseAt = argv.indexOf('--base');
const base = baseAt !== -1 ? argv[baseAt + 1] : 'origin/master';
const knownAt = argv.indexOf('--known-failures');
const names = argv.filter((a, i) => a[0] !== '-' && !(baseAt !== -1 && i === baseAt + 1) && !(knownAt !== -1 && i === knownAt + 1));

if (flag('--list') || (!names.length && !flag('--changed'))) {
    for (const [n, f] of Object.entries(features)) console.log(n + ': ' + f.tests.join(', ') + (f.chrome ? '  [--chrome: ' + f.chrome.join(', ') + ']' : ''));
    if (!flag('--list')) { console.log('\nusage: node developers/tools/verify.js <feature> ... | --changed [--base <ref>] [--chrome] [--dry] [--integration]'); process.exit(1); }
    process.exit(0);
}
let entries: ReadonlyMap<string, string>;
let known: ReadonlyMap<string, KnownFailureEntry>;
try {
    entries = testEntries.discoverTestEntries(TESTS, legacyTestAliases);
    known = knownFailures.loadKnownFailures(knownFailures.fileArg(argv), new Set(entries.keys()));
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
/* quick tests picked by --changed outside the features: the ones naming a changed file, a changed test, repo-integrity */
const extra: string[] = [];
const direct = new Set<string>();
if (flag('--changed')) {
    const changed = changedFiles(ROOT, base);
    /* without a merge base the committed changes are missing: an integration run would certify a partial
     * plan, so only planning (--dry, or --changed alone) reports it, labelled below */
    if (changed.fallback && flag('--integration') && !flag('--dry')) {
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
    for (const p of changed) {
        const mapped = emittedOf.get(p);
        const aliases = mapped ? [p, mapped] : [p];
        let any = false;
        for (const m of match) {
            if (aliases.some(m.owns)) { hit.add(m.n); any = true; }
            else if (aliases.some(m.checks)) hit.add(m.n); /* selected, but a type check alone is no coverage */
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
        const named = [...new Set(aliases.flatMap(naming))];
        /* a hub most tests name (source-paths, ogario.v4.js: a name, not a read of that file) keeps to its feature's set */
        if (any && named.length > HUB) console.log(named.length + ' quick tests name ' + p + ': its feature tests stand for them (node developers/tools/verify.js <feature>)');
        else for (const t of named) { addExtra(t); any = true; }
        if (!fs.existsSync(path.join(ROOT, p))) { gone++; any = true; }
        if (!any) loose.push(p);
    }
    /* a deleted (or renamed: deleted + new) file may still be loaded by a page or another repository */
    if (gone) { addExtra('repo-integrity'); console.log(gone + ' changed file(s) deleted or renamed: repo-integrity checks that nothing refers to them'); }
    const found = [...hit];
    hit.add(ALWAYS);
    const since = changed.fallback ? 'HEAD (no merge base with ' + base + ': commits of this branch not counted)' : base + ' (merge base ' + String(changed.from).slice(0, 9) + ')';
    console.log(changed.length + ' changed file(s) since ' + since + ' -> ' + (found.length ? found.join(', ') : 'no feature') +
        (found.indexOf(ALWAYS) === -1 ? ' (+ ' + ALWAYS + ' checks, always)' : '') +
        (extra.length ? '; ' + extra.length + ' tests naming a changed file or changed tests' + (flag('--integration') ? ': ' + extra.join(', ') : '') : ''));
    if (loose.length) {
        console.log('no feature tests selected for ' + loose.length + ' changed file(s), only the ' + ALWAYS + ' checks cover them' +
            ' (no quick test names them; add their paths to developers/tests/fixtures/features.json if they have tests):');
        for (const p of loose.slice(0, 20)) console.log('  ' + p);
        if (loose.length > 20) console.log('  ... and ' + (loose.length - 20) + ' more');
    }
    pick = [...hit];
}
const looseNote = loose.length ? '; no feature tests selected for ' + loose.length + ' changed file(s) (listed above)' : '';
const list: string[] = [];
for (const n of pick) for (const t of features[n].tests.concat(flag('--chrome') ? features[n].chrome || [] : [])) if (list.indexOf(t) === -1) list.push(t);
for (const t of extra) if (list.indexOf(t) === -1) list.push(t);
const missing = list.filter((t) => !testPath(t));
if (missing.length) { console.log('missing test file(s) in developers/tests: ' + missing.join(', ') + ' (fix developers/tests/fixtures/features.json)'); process.exit(1); }
if (!list.length) { console.log('nothing to run'); process.exit(0); }
if (flag('--dry') || (flag('--changed') && !flag('--integration'))) {
    if (flag('--changed') && !flag('--integration')) {
        const changedTests = [...direct];
        const named = extra.filter(t => t !== 'repo-integrity');
        const area = pick.filter(n => n !== ALWAYS).flatMap(n => features[n].tests);
        const preferred = [...new Set(changedTests.length ? changedTests : named.length ? named : area)];
        if (preferred.length) console.log((changedTests.length ? 'Direct changed test owners: ' : named.length ? 'Filename-reference candidates (inspect relevance): ' : 'Area candidates (inspect relevance): ') + preferred.slice(0, 3).join(', ') + (preferred.length > 3 ? ' (+' + (preferred.length - 3) + ' more)' : ''));
        if (extra.includes('repo-integrity')) console.log('If removing/moving a file, run the required public-URL and deletion safety gate (developers/REPOSITORY.md).');
        console.log('NOT RUN (plan only): ' + list.length + ' total candidates' + looseNote + '; use --changed --integration --dry for the complete list.');
    } else console.log('NOT RUN (plan only): ' + list.length + ' candidate tests: ' + list.join(', ') + looseNote);
    if (flag('--changed')) console.log('Choose 1–3 relevant existing tests directly; --changed --integration executes the complete plan at the integration gate.');
    process.exit(0);
}

const t0 = Date.now();
const bad: string[] = [], knownHit: string[] = [];
const day = knownFailures.today();
for (const t of list) {
    const s = Date.now();
    const r = cp.spawnSync(process.execPath, [testFile(t)], { cwd: ROOT, encoding: 'utf8', timeout: 120000 });
    const output = (r.stdout || '') + (r.stderr || '');
    /* a tool (tools/typecheck) has no test id and no known-failure entry */
    const j = knownFailures.judge(t.includes('/') ? undefined : known.get(testEntries.testId(t)), r.status === 0, output, day);
    console.log((j.verdict === 'ok' ? 'ok   ' : j.verdict === 'KNOWN' ? 'KNOWN ' : 'FAIL ') + t + ' (' + (Math.round((Date.now() - s) / 100) / 10) + ' s)' + (j.note ? ' ' + j.note : ''));
    if (j.verdict === 'KNOWN') knownHit.push(t);
    else if (j.verdict === 'FAIL') { bad.push(t); if (r.status !== 0) console.log((output + (r.error ? r.error.message : '')).trim().split('\n').slice(-12).map((l) => '       ' + l).join('\n')); }
}
console.log((list.length - bad.length - knownHit.length) + ' of ' + list.length + ' ok in ' + Math.round((Date.now() - t0) / 100) / 10 + ' s' +
    (knownHit.length ? '; KNOWN ' + knownHit.join(', ') : '') + (bad.length ? ': FAIL ' + bad.join(', ') : '') + looseNote);
process.exit(bad.length ? 1 : 0);
export {};
