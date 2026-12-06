/* The node test identity of run.js --node and developers/tools/verify.js (lib/test-entrypoints.ts):
 * the registered .cjs outputs of the native test generator are discovered next to the classic .js
 * tests, a missing registered output, an unregistered .cjs and two runtime files of one test fail,
 * retired aliases and explicit extensions resolve, and a failing .cjs suite fails its process. The
 * synthetic part runs in a temporary folder; the next part checks the real developers/tests. The last
 * part runs developers/tools/verify.js --changed in a temporary git repository (TEST-T2): a README-only
 * change selects no runtime test (a document a feature lists by a path ending in .md selects that feature),
 * a change to app-skin-jobs.ts ranks skincache (the test naming it) first, and --run --jobs 4 --budget 60 fails on an injected failing test within the budget and writes
 * developers/tests/out/verify-last.json; a short budget prints the tests it skipped.
 * REG-3: every page probe of probes/ but expanding-land-local is in exactly one feature's "probes", every
 * canonical test is in a feature or in releaseOnly, verify.js hotkeys --chrome --dry lists the hotkeys probes,
 * --changed --chrome adds the probes of the planned features (and a changed probe) and --run passes them to
 * run.js --probes; with the real features.json in a temporary repository a change to LMmobile/LMmobile.ts
 * plans only the mobile-* probes plus boot-screen, and a README-only change plans the docs feature alone. */
'use strict';
import assert = require('node:assert/strict');
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');
import cp = require('node:child_process');
import h = require('./lib/test-entrypoints');

const suites = ['bot-update-check.test', 'public-media.test', 'public-server-status.test', 'public-theme.test'];

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-test-discovery-'));
try {
    const outputs = ['run.js', 'old.js', 'retired.js', ...suites.map(n => n + '.cjs')];
    const aliases = { retired: ['old', 'public-media.test'] };
    fs.mkdirSync(path.join(dir, 'fixtures'));
    fs.writeFileSync(path.join(dir, 'fixtures', 'generated.json'), JSON.stringify({
        generators: [{ id: 'native-typescript-tests',
            outputs: [...outputs, 'lib/helper.js'].map(p => 'developers/tests/' + p) }]
    }));
    for (const file of outputs) fs.writeFileSync(path.join(dir, file), 'process.exit(0);\n');
    /* the former discovery (.js only) left the four suites out */
    const old = fs.readdirSync(dir).filter(p => p.endsWith('.js'));
    assert.equal(old.filter(p => suites.some(n => p.startsWith(n))).length, 0);
    const entries = h.discoverTestEntries(dir, aliases);
    assert.equal(entries.size, 5);
    assert.equal(entries.has('run'), false);
    assert.equal(entries.has('retired'), false);
    for (const id of suites) {
        assert.equal(entries.get(id), id + '.cjs');
        for (const ext of ['.cts', '.cjs']) {
            assert.equal(h.changedTestId('developers/tests/' + id + ext), id);
            assert.deepEqual(h.selectTestEntries(entries, aliases, [id + ext], new Set(), false), [id + '.cjs']);
        }
    }
    assert.equal(h.changedTestId('developers/tests/lib/test-entrypoints.ts'), null);
    assert.equal(h.changedTestId('developers/tests/probes/probes.d.ts'), null);
    assert.equal(h.changedTestId('developers/tests/README.md'), null);
    assert.equal(h.changedTestId('developers/tests/loadorder.ts'), 'loadorder');
    assert.deepEqual(h.selectTestEntries(entries, aliases, ['retired', 'public-media.test'], new Set(), false),
        ['old.js', 'public-media.test.cjs']);
    assert.equal(h.selectTestEntries(entries, aliases, [], new Set(['old']), true).length, 4);
    assert.throws(() => h.selectTestEntries(entries, aliases, ['nosuch'], new Set(), false), /No such node test: nosuch/);
    assert.throws(() => h.testId('../escape.js'), /Invalid test name/);
    /* a failing .cjs suite fails its process (the status run.js and verify.js read) */
    const failing = path.join(dir, 'public-theme.test.cjs');
    fs.writeFileSync(failing, "require('node:test').test('synthetic failure', () => { throw Error('failure'); });\n");
    assert.equal(cp.spawnSync(process.execPath, [failing], { encoding: 'utf8' }).status, 1);
    fs.unlinkSync(failing);
    assert.throws(() => h.discoverTestEntries(dir, aliases), /Missing generated test: public-theme\.test\.cjs/);
    fs.writeFileSync(failing, 'process.exit(0);\n');
    fs.writeFileSync(path.join(dir, 'stray.test.cjs'), 'process.exit(0);\n');
    assert.throws(() => h.discoverTestEntries(dir, aliases), /Unregistered CommonJS test: stray\.test\.cjs/);
    fs.unlinkSync(path.join(dir, 'stray.test.cjs'));
    fs.writeFileSync(path.join(dir, 'public-theme.test.js'), '');
    assert.throws(() => h.discoverTestEntries(dir, aliases), /Ambiguous test entry: public-theme\.test/);
    assert.throws(() => h.registeredTestOutputs({ generators: [] }), /Expected one native-typescript-tests owner/);
    assert.throws(() => h.registeredTestOutputs({ generators: [{ id: 'native-typescript-tests', outputs: ['a', 'a'] }] }),
        /Duplicate native test output/);
} finally {
    fs.rmSync(dir, { recursive: true, force: true });
}

/* the real developers/tests: the four suites and this test, once each, as their registered .cjs */
interface FeatureLists { paths: string[]; tsconfig?: string; tests: string[]; chrome?: string[]; probes?: string[] }
interface FeaturesFile { legacyTestAliases?: Record<string, string[]>; releaseOnly?: string[]; features: Record<string, FeatureLists> }
const features = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'features.json'), 'utf8')) as FeaturesFile;
const real = h.discoverTestEntries(__dirname, features.legacyTestAliases || {});
for (const id of [...suites, 'test-entrypoints.test']) assert.equal(real.get(id), id + '.cjs');
assert.equal([...real.values()].filter(f => f.endsWith('.cjs')).length >= suites.length + 1, true);
assert.equal(real.has('run') || real.has('smoke') || real.has('crlf'), false);

/* REG-3: every page probe of probes/ (its .ts source), but the opt-in expanding-land-local, is in exactly one
 * feature's "probes", and a feature lists no probe that is not there */
const LOCAL_PROBE = 'expanding-land-local';
const probeNames = fs.readdirSync(path.join(__dirname, 'probes'))
    .filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts')).map(f => f.slice(0, -3)).sort();
assert.ok(probeNames.includes(LOCAL_PROBE) && probeNames.length > 40, 'probes/ read: ' + probeNames.length);
const probeOwners = new Map<string, string[]>();
for (const [n, f] of Object.entries(features.features))
    for (const p of f.probes || []) probeOwners.set(p, (probeOwners.get(p) || []).concat(n));
for (const p of probeNames) {
    if (p === LOCAL_PROBE) continue;
    const owners = probeOwners.get(p) || [];
    assert.equal(owners.length, 1, 'probe ' + p + ' is in ' + (owners.length ? 'the features ' + owners.join(', ') : 'no feature') +
        ': list it in the "probes" of exactly one feature of fixtures/features.json');
}
for (const p of probeOwners.keys()) assert.ok(probeNames.includes(p) && p !== LOCAL_PROBE, 'features.json lists probe ' + p + ', which is no probe of probes/ run.js runs');
/* every canonical node test is in a feature (its tests or chrome) or in the explicit releaseOnly list, not both */
const inFeature = new Set<string>();
for (const f of Object.values(features.features)) for (const t of f.tests.concat(f.chrome || [])) if (!t.includes('/')) inFeature.add(t);
const releaseOnly = features.releaseOnly || [];
for (const t of inFeature) assert.ok(real.has(t), 'features.json lists ' + t + ', which is no canonical test');
for (const t of releaseOnly) {
    assert.ok(real.has(t), 'releaseOnly lists ' + t + ', which is no canonical test');
    assert.equal(inFeature.has(t), false, 'releaseOnly lists ' + t + ', which a feature lists');
}
const orphans = [...real.keys()].filter(t => !inFeature.has(t) && !releaseOnly.includes(t));
assert.deepEqual(orphans, [], 'canonical tests in no feature and not releaseOnly (add them to a feature of fixtures/features.json)');
/* the real verify.js: hotkeys --chrome --dry lists the hotkeys probes (and without --chrome none) */
const devRoot = path.join(__dirname, '..');
const realVerify = (...a: string[]): string => {
    const r = cp.spawnSync(process.execPath, [path.join(devRoot, 'tools', 'verify.js'), ...a], { cwd: path.join(devRoot, '..'), encoding: 'utf8', timeout: 120000 });
    assert.equal(r.status, 0, (r.stdout || '') + (r.stderr || ''));
    return r.stdout || '';
};
const probesLine = (out: string): string[] | null => {
    const m = /^Chrome probes \(run\.js --probes\): (.*)$/m.exec(out);
    return m && m[1] ? m[1].trim().split(', ') : null;
};
const hotkeyProbes = (features.features['hotkeys'] || { probes: [] }).probes || [];
assert.ok(hotkeyProbes.includes('hotkeys') && hotkeyProbes.includes('keys-held'), 'hotkeys feature probes: ' + hotkeyProbes.join(', '));
assert.deepEqual(probesLine(realVerify('hotkeys', '--chrome', '--dry')), [...hotkeyProbes].sort());
assert.equal(probesLine(realVerify('hotkeys', '--dry')), null);

/* verify.js --changed --run in a temporary repository: the real verify.js and its runtime modules,
 * synthetic features and tests (each test sleeps about 0.3 s, so a run takes seconds) */
interface VerifyLast {
    sha: string; base: string; docsOnly: boolean; jobs: number; budget: number | null;
    tests: { test: string; tier: string }[];
    results: { test: string; tier: string; verdict: string; seconds: number }[];
    skipped: string[];
    probes: string[];
    times: { started: string; finished: string; seconds: number };
}
const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-verify-plan-'));
try {
    const dev = path.join(__dirname, '..');
    const put = (rel: string, text: string): void => {
        fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
        fs.writeFileSync(path.join(repo, rel), text);
    };
    for (const rel of ['tools/verify.js', 'audit/inventory.js', 'tests/lib/test-entrypoints.js', 'tests/lib/known-failures.js', 'tests/lib/node-run.js', 'tests/lib/test-budgets.js'])
        put('developers/' + rel, fs.readFileSync(path.join(dev, rel), 'utf8'));
    put('.gitignore', 'developers/tests/out/\n');
    put('developers/tests/fixtures/generated.json', JSON.stringify({ generators: [{ id: 'native-typescript-tests', outputs: [] }] }));
    put('developers/tests/fixtures/known-failures.json', JSON.stringify({ failures: [] }));
    put('developers/tests/fixtures/test-budgets.json', JSON.stringify({ quickSeconds: 10, jobsFactor: 2, slow: {} }));
    put('developers/typescript.sources.json', JSON.stringify({ sources: [
        { source: 'LMexpress/engine/core/app/app-skin-jobs.ts', output: 'LMexpress/engine/core/app/app-skin-jobs.js' }] }));
    put('developers/tests/fixtures/features.json', JSON.stringify({ features: {
        architecture: { paths: ['developers/tests/fixtures/*.json'], tests: ['archcheck', 'archtypes'], probes: ['boot-screen'] },
        skins: { paths: ['LMexpress/engine/core/app/app-skin-jobs.js'], tests: ['skinresolver', 'teamskins', 'skincache'], probes: ['skin-key'] },
        app: { paths: ['LMexpress/engine/core/app/**'], tests: ['appcore'] },
        plugins: { paths: ['LMexpress/modules/plugins.js', 'developers/LMEvents.md'], tests: ['publicapi'], probes: ['plugins'] }
    } }));
    /* page probes (their .ts source and .js output) and a stand-in run.js that records its arguments */
    for (const p of ['boot-screen', 'skin-key', 'plugins']) for (const ext of ['.ts', '.js']) put('developers/tests/probes/' + p + ext, '(async () => ({ fail: [] }))()\n');
    put('developers/tests/run.js', "require('fs').mkdirSync(__dirname + '/out', { recursive: true });\n" +
        "require('fs').writeFileSync(__dirname + '/out/run-args.json', JSON.stringify(process.argv.slice(2)));\n");
    /* every test names README.md: without the *.md rule a README change would select them all */
    const sleeper = (note: string, code = 0): string => '/* ' + note + ' README.md */\nsetTimeout(() => process.exit(' + code + '), 300);\n';
    for (const t of ['archcheck', 'archtypes', 'skinresolver', 'teamskins', 'appcore', 'publicapi']) put('developers/tests/' + t + '.js', sleeper(t));
    put('developers/tests/skincache.js', sleeper('skincache reads LMexpress/engine/core/app/app-skin-jobs.js'));
    put('README.md', '# readme\n');
    put('developers/LMEvents.md', '# events\n');
    put('LMexpress/engine/core/app/README.md', '# app\n');
    put('LMexpress/engine/core/app/app-skin-jobs.ts', 'export const jobs = 1;\n');
    put('LMexpress/engine/core/app/app-skin-jobs.js', 'var jobs = 1;\n');
    const git = (...a: string[]): string => cp.execFileSync('git', ['-c', 'core.autocrlf=false', ...a], { cwd: repo, encoding: 'utf8' }).trim();
    git('init', '-q');
    git('add', '.');
    git('-c', 'user.name=verify-plan', '-c', 'user.email=verify-plan@example.invalid', 'commit', '-q', '-m', 'base');
    const sha = git('rev-parse', 'HEAD');
    const verify = (...a: string[]) => {
        const t0 = Date.now();
        const r = cp.spawnSync(process.execPath, [path.join(repo, 'developers', 'tools', 'verify.js'), '--changed', '--base', sha, ...a],
            { cwd: repo, encoding: 'utf8', timeout: 120000 });
        return { status: r.status, out: (r.stdout || '') + (r.stderr || ''), ms: Date.now() - t0 };
    };
    const ranked = (out: string): string[] => {
        const m = /candidate tests \(ranked\): (.*)/.exec(out);
        return m && m[1] ? m[1].split(', ') : [];
    };
    const last = path.join(repo, 'developers', 'tests', 'out', 'verify-last.json');
    const readLast = (): VerifyLast => JSON.parse(fs.readFileSync(last, 'utf8')) as VerifyLast;
    const runArgs = path.join(repo, 'developers', 'tests', 'out', 'run-args.json');

    /* 1. a README-only change (the root README and a feature folder's README) selects 0 runtime tests */
    put('README.md', '# readme, changed\n');
    put('LMexpress/engine/core/app/README.md', '# app, changed\n');
    let r = verify('--run', '--dry');
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /0 runtime tests selected: only \*\.md changed/);
    r = verify('--run');
    assert.equal(r.status, 0, r.out);
    assert.equal(readLast().tests.length, 0);
    assert.equal(readLast().docsOnly, true);
    /* ... and no probe: the architecture probe comes with the architecture checks only */
    r = verify('--run', '--dry', '--chrome');
    assert.match(r.out, /0 runtime tests selected/);
    assert.equal(probesLine(r.out), null, r.out);
    git('checkout', '-q', '--', '.');
    /* a document a feature lists by its exact path (LMEvents.md, which publicapi checks) still selects that feature */
    put('developers/LMEvents.md', '# events, changed\n');
    r = verify('--run', '--dry');
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(ranked(r.out), ['publicapi'], r.out);
    git('checkout', '-q', '--', '.');
    /* a changed probe runs itself with --chrome (with architecture's boot-screen); without --chrome no probe */
    put('developers/tests/probes/plugins.ts', '(async () => ({ fail: [], info: { changed: true } }))()\n');
    r = verify('--run', '--dry', '--chrome');
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(probesLine(r.out), ['boot-screen', 'plugins'], r.out);
    r = verify('--run', '--dry');
    assert.equal(probesLine(r.out), null, r.out);
    assert.doesNotMatch(r.out, /no feature tests selected/);
    git('checkout', '-q', '--', '.');

    /* 2. a change to app-skin-jobs.ts: skincache (it names the file) first, then the feature tests, the architecture checks last */
    put('LMexpress/engine/core/app/app-skin-jobs.ts', 'export const jobs = 2;\n');
    r = verify('--run', '--dry');
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(ranked(r.out), ['skincache', 'skinresolver', 'teamskins', 'appcore', 'archcheck', 'archtypes'], r.out);
    assert.equal(probesLine(r.out), null, r.out);
    /* --chrome adds the probes of the planned features (skins: skin-key; app none) and architecture's boot-screen */
    r = verify('--run', '--dry', '--chrome');
    assert.deepEqual(ranked(r.out), ['skincache', 'skinresolver', 'teamskins', 'appcore', 'archcheck', 'archtypes'], r.out);
    assert.deepEqual(probesLine(r.out), ['boot-screen', 'skin-key'], r.out);
    /* --run --chrome passes them to run.js --probes after the node tests and records them */
    r = verify('--run', '--chrome');
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(JSON.parse(fs.readFileSync(runArgs, 'utf8')), ['--probes', 'boot-screen,skin-key']);
    assert.deepEqual(readLast().probes, ['boot-screen', 'skin-key']);
    assert.deepEqual(readLast().results.map(x => x.test + ' ' + x.tier + ' ' + x.verdict).slice(-1), ['probes probes ok']);
    assert.match(r.out, /7 of 7 ok/);
    /* a changed test ranks before the tests naming a changed file */
    put('developers/tests/teamskins.js', sleeper('teamskins, changed'));
    assert.deepEqual(ranked(verify('--run', '--dry').out), ['teamskins', 'skincache', 'skinresolver', 'appcore', 'archcheck', 'archtypes']);
    git('checkout', '-q', '--', 'developers/tests/teamskins.js');

    /* 3. --run --jobs 4 --budget 60 with an injected failing test: non-zero, within the budget plus one test, verify-last.json */
    put('developers/tests/injected-failure.js', sleeper('injected failure', 1));
    if (fs.existsSync(last)) fs.unlinkSync(last);
    r = verify('--run', '--jobs', '4', '--budget', '60');
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /FAIL injected-failure/);
    assert.ok(r.ms < (60 + 30) * 1000, 'took ' + r.ms + ' ms');
    const rec = readLast();
    assert.equal(rec.sha, sha);
    assert.equal(rec.base, sha);
    assert.equal(rec.jobs, 4);
    assert.equal(rec.budget, 60);
    assert.deepEqual(rec.tests.map(t => t.test), ['injected-failure', 'skincache', 'skinresolver', 'teamskins', 'appcore', 'archcheck', 'archtypes']);
    assert.deepEqual(rec.tests.slice(0, 3).map(t => t.tier), ['changed', 'names', 'feature']);
    assert.deepEqual(rec.results.map(x => x.test + ' ' + x.verdict),
        ['injected-failure FAIL', 'skincache ok', 'skinresolver ok', 'teamskins ok', 'appcore ok', 'archcheck ok', 'archtypes ok']);
    assert.deepEqual(rec.skipped, []);
    assert.ok(rec.times.seconds > 0 && rec.times.seconds < 60 + 30 && rec.results.every(x => x.seconds >= 0));
    /* the record stays out of the change list (developers/tests/out/ is ignored) */
    assert.equal(git('status', '--porcelain', '--', 'developers/tests/out'), '');

    /* 4. a short budget starts no test after it ran out and prints the skipped ones */
    r = verify('--run', '--jobs', '1', '--budget', '0.2');
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /SKIPPED \(budget 0\.2 s\): \d+ test\(s\) not run: /);
    const short = readLast();
    assert.ok(short.skipped.length >= 1 && short.results.length + short.skipped.length === short.tests.length, JSON.stringify(short));
    assert.equal(short.results[0] && short.results[0].test, 'injected-failure');
    r = verify('--run', '--budget', '0');
    assert.equal(r.status, 1, r.out);
    assert.match(r.out, /--budget needs a number of seconds/);
} finally {
    fs.rmSync(repo, { recursive: true, force: true });
}
/* the real features.json in a temporary repository (stand-in tests and probes, nothing runs): a change to
 * LMmobile/LMmobile.ts plans only the mobile-* probes plus architecture's boot-screen, and a change to
 * README.md and a folder README only the docs feature (its glob of every *.md; developers/tests/docs.js) */
const mobileRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-verify-probes-'));
try {
    const put = (rel: string, text: string): void => {
        fs.mkdirSync(path.dirname(path.join(mobileRepo, rel)), { recursive: true });
        fs.writeFileSync(path.join(mobileRepo, rel), text);
    };
    for (const rel of ['tools/verify.js', 'audit/inventory.js', 'tests/lib/test-entrypoints.js', 'tests/lib/known-failures.js', 'tests/lib/node-run.js', 'tests/lib/test-budgets.js'])
        put('developers/' + rel, fs.readFileSync(path.join(devRoot, rel), 'utf8'));
    put('developers/tests/fixtures/features.json', JSON.stringify(features));
    put('developers/tests/fixtures/generated.json', JSON.stringify({ generators: [{ id: 'native-typescript-tests', outputs: [] }] }));
    put('developers/tests/fixtures/known-failures.json', JSON.stringify({ failures: [] }));
    put('developers/tests/fixtures/test-budgets.json', JSON.stringify({ quickSeconds: 10, jobsFactor: 2, slow: {} }));
    put('developers/typescript.sources.json', JSON.stringify({ sources: [{ source: 'LMmobile/LMmobile.ts', output: 'LMmobile/LMmobile.js' }] }));
    for (const f of Object.values(features.features)) {
        /* a feature's tsconfig (its file list selects the feature) */
        if (f.tsconfig) put(f.tsconfig, fs.readFileSync(path.join(devRoot, '..', f.tsconfig), 'utf8'));
        for (const t of f.tests.concat(f.chrome || [])) {
            if (!t.includes('/')) put('developers/tests/' + t + '.js', 'process.exit(0);\n');
            else if (t !== 'tools/verify') put('developers/' + t + '.js', 'process.exit(0);\n');
        }
        for (const p of f.probes || []) put('developers/tests/probes/' + p + '.js', '(async () => ({ fail: [] }))()\n');
    }
    put('LMmobile/LMmobile.ts', 'export const mobile = 1;\n');
    put('LMmobile/LMmobile.js', 'var mobile = 1;\n');
    put('README.md', '# readme\n');
    put('LMmobile/README.md', '# mobile\n');
    const git = (...a: string[]): string => cp.execFileSync('git', ['-c', 'core.autocrlf=false', ...a], { cwd: mobileRepo, encoding: 'utf8' }).trim();
    git('init', '-q');
    git('add', '.');
    git('-c', 'user.name=verify-probes', '-c', 'user.email=verify-probes@example.invalid', 'commit', '-q', '-m', 'base');
    const sha = git('rev-parse', 'HEAD');
    put('LMmobile/LMmobile.ts', 'export const mobile = 2;\n');
    const r = cp.spawnSync(process.execPath, [path.join(mobileRepo, 'developers', 'tools', 'verify.js'), '--changed', '--base', sha, '--chrome', '--dry'],
        { cwd: mobileRepo, encoding: 'utf8', timeout: 120000 });
    const out = (r.stdout || '') + (r.stderr || '');
    assert.equal(r.status, 0, out);
    const mobileProbes = probeNames.filter(p => p.startsWith('mobile-'));
    assert.ok(mobileProbes.length >= 8, mobileProbes.join(', '));
    assert.deepEqual(probesLine(out), ['boot-screen', ...mobileProbes].sort(), out);
    git('checkout', '-q', '--', '.');
    /* a .md-only change: the docs feature (developers/tests/docs.js) and nothing else, no architecture checks */
    put('README.md', '# readme, changed\n');
    put('LMmobile/README.md', '# mobile, changed\n');
    const d = cp.spawnSync(process.execPath, [path.join(mobileRepo, 'developers', 'tools', 'verify.js'), '--changed', '--base', sha, '--dry'],
        { cwd: mobileRepo, encoding: 'utf8', timeout: 120000 });
    const docsOut = (d.stdout || '') + (d.stderr || '');
    assert.equal(d.status, 0, docsOut);
    assert.match(docsOut, /2 changed file\(s\) since .* -> docs(?:;|$)/m, docsOut);
    assert.match(docsOut, /^Area candidates \(inspect relevance\): docs$/m, docsOut);
    assert.match(docsOut, /NOT RUN \(plan only\): 1 total candidates/, docsOut);
} finally {
    fs.rmSync(mobileRepo, { recursive: true, force: true });
}
console.log('test-entrypoint regression ok (' + real.size + ' node tests, ' +
    [...real.values()].filter(f => f.endsWith('.cjs')).length + ' CommonJS; verify --changed --run ranking, budget and record; ' +
    probeOwners.size + ' probes in features, ' + releaseOnly.length + ' releaseOnly tests, --chrome probe plans)');
