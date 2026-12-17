/* The release gate (developers/tools/release.js --gate / --changelog, build-release G6), in temporary git
 * checkouts whose step commands are stubs (seconds; no real step runs):
 *   - --gate --dry lists the eight steps with their commands in order (fast checks first, the Node suite
 *     and the headless Chrome steps last), exits 0, runs and writes nothing;
 *   - the gate runs the steps in order and stops at the first failing stub; developers/tests/out/release-<sha>.json
 *     records the HEAD sha and each step's exit code (the steps after the failure: not-run);
 *   - run.js --full and glbatch.js --pixi --require-browser run with LM_TEST_ONLINE unset (offline);
 *   - the extension zip step is not run while the packager has no --check (it would rebuild the zips);
 *   - in a shallow clone the changelog step is blocked and --changelog is refused; in a full clone --changelog
 *     runs changelog-releases.js and then --check.
 * The browser acceptance selection of run.js (no Chrome): a mode other than desktop / mobile and
 * --require-probes without --only and --probes exit 1 before the syntax checks; the page report
 * (lib/run-report.ts reportTask) over stub smoke.js results keeps its verdict, and with --require-probes
 * admits only a page whose smoke.js exited 0 and whose every listed probe passed. */
'use strict';
import nodeTest = require('node:test');
import assert = require('node:assert/strict');
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');
import url = require('node:url');
import cp = require('node:child_process');
import runReport = require('./lib/run-report');

interface Step { id: string; argv: readonly string[]; unset: readonly string[] }
interface StepRecord { step: number; id: string; command: string; status: string; exitCode: number | null; seconds: number | null; note: string | null }
interface Evidence { tool: string; sha: string; dirty: boolean; exactRevisionAccepted?: boolean; integrityError?: string | null; ok: boolean | null; failedStep: string | null; steps: StepRecord[] }
interface Call { cmd: string; online: string | null }
interface ReleaseApi { STEPS: readonly Step[]; commandText(step: Step): string }

const DEV = path.join(__dirname, '..');
const release: ReleaseApi = require('../tools/release.js');
const IDS = ['doctor', 'generated', 'release-identity', 'indexnow-dry-run',
    'typecheck', 'node-suite', 'browser-full', 'glbatch-pixi'];
/* what each step's stub logs: its script and arguments */
const CMDS = release.STEPS.map(s => s.argv.slice(1).join(' '));

/* a stub logs its path and arguments to calls.log and exits with LM_STUB_CODE when they equal LM_STUB_FAIL */
const STUB = "'use strict';\nconst fs = require('fs'), path = require('path');\n" +
    "const cmd = [path.relative(process.cwd(), __filename).split(path.sep).join('/')].concat(process.argv.slice(2)).join(' ');\n" +
    "fs.appendFileSync(path.join(process.cwd(), 'calls.log'), JSON.stringify({ cmd: cmd, online: process.env.LM_TEST_ONLINE === undefined ? null : process.env.LM_TEST_ONLINE }) + '\\n');\n" +
    "if (process.env.LM_STUB_FAIL === cmd) process.exit(Number(process.env.LM_STUB_CODE));\n";
/* the zip step runs the packager itself: its stub also logs the call */
const ZIP_WITH_CHECK = STUB + "/* stub packager that knows '--check' */\n";

function put(file: string, text: string): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
}
function git(cwd: string, args: string[]): string {
    return cp.execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
function baseEnv(root: string): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(process.env)) if (!/^(git_dir|git_work_tree|git_index_file|lm_stub_fail|lm_stub_code)$/i.test(k)) env[k] = v;
    env['GIT_CEILING_DIRECTORIES'] = path.dirname(root);
    env['PYTHON'] = process.execPath; /* the indexnow.py stub is JavaScript */
    env['LM_TEST_ONLINE'] = '1'; /* the browser step must drop it */
    return env;
}
/* a committed checkout: release.js, one stub per step script, two commits (so a depth 1 clone is shallow) */
function layout(): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-release-gate-'));
    put(path.join(root, 'developers', 'tools', 'release.js'), fs.readFileSync(path.join(DEV, 'tools', 'release.js'), 'utf8'));
    for (const s of release.STEPS) put(path.join(root, s.argv[1] || ''), STUB);
    put(path.join(root, 'developers', 'tools', 'packaging', 'extension-zip.js'), ZIP_WITH_CHECK);
    put(path.join(root, 'developers', 'tools', 'changelog-releases.js'), STUB);
    put(path.join(root, '.gitignore'), 'calls.log\ndevelopers/tests/out/\n');
    git(root, ['init', '-q']);
    git(root, ['config', 'user.name', 'gate test']);
    git(root, ['config', 'user.email', 'gate@test.invalid']);
    git(root, ['config', 'core.autocrlf', 'false']);
    git(root, ['add', '.']);
    git(root, ['commit', '-q', '-m', 'stubs']);
    put(path.join(root, 'README.md'), 'second commit\n');
    git(root, ['add', 'README.md']);
    git(root, ['commit', '-q', '-m', 'Version 3.999']);
    return root;
}
function run(root: string, args: string[], extra: NodeJS.ProcessEnv = {}): { status: number | null; out: string } {
    const r = cp.spawnSync(process.execPath, [path.join(root, 'developers', 'tools', 'release.js'), ...args],
        { cwd: root, env: { ...baseEnv(root), ...extra }, encoding: 'utf8', timeout: 120000 });
    return { status: r.status, out: (r.stdout || '') + (r.stderr || '') };
}
function calls(root: string): Call[] {
    const file = path.join(root, 'calls.log');
    if (!fs.existsSync(file)) return [];
    return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line): Call => JSON.parse(line));
}
function evidence(root: string): Evidence {
    const sha = git(root, ['rev-parse', 'HEAD']);
    const file = path.join(root, 'developers', 'tests', 'out', 'release-' + sha + '.json');
    assert.ok(fs.existsSync(file), 'evidence ' + file);
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function remove(root: string): void { fs.rmSync(root, { recursive: true, force: true }); }

nodeTest.test('the eight steps, in order', () => {
    assert.deepEqual(release.STEPS.map(s => s.id), IDS);
    assert.deepEqual(CMDS, ['developers/tools/doctor.js', 'developers/tests/generated.js --all',
        'developers/tests/release-identity.js', 'developers/indexnow.py --all --dry-run',
        'developers/tools/typecheck.js', 'developers/tests/run.js --node', 'developers/tests/run.js --full',
        'developers/tests/glbatch.js --pixi --require-browser']);
});

nodeTest.test('--gate --dry lists the eight steps with their commands and exits 0', () => {
    const r = cp.spawnSync(process.execPath, [path.join(DEV, 'tools', 'release.js'), '--gate', '--dry'], { encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const lines = r.stdout.split(/\r?\n/).filter(l => /^ ?\d+\. /.test(l));
    assert.equal(lines.length, IDS.length, r.stdout);
    lines.forEach((l, i) => {
        const s = release.STEPS[i];
        assert.ok(s);
        assert.ok(l.startsWith(String(i + 1).padStart(2) + '. ' + s.id + ' '), l);
        assert.ok(l.endsWith(release.commandText(s)), l);
    });
    assert.match(r.stdout, /run\.js --full \[LM_TEST_ONLINE unset\]/);
    assert.match(r.stdout, /glbatch\.js --pixi --require-browser \[LM_TEST_ONLINE unset\]/);
    assert.match(r.stdout, /^evidence: developers\/tests\/out\/release-[0-9a-f]{40}\.json$/m);
});

nodeTest.test('--gate --dry in a checkout runs no step and writes no evidence', () => {
    const root = layout();
    try {
        const r = run(root, ['--gate', '--dry']);
        assert.equal(r.status, 0, r.out);
        assert.deepEqual(calls(root), []);
        assert.equal(fs.existsSync(path.join(root, 'developers', 'tests', 'out')), false);
    } finally { remove(root); }
});

nodeTest.test('the gate stops at the first failing stub and records the exit codes and the sha', () => {
    const root = layout();
    try {
        const r = run(root, ['--gate'], { LM_STUB_FAIL: 'developers/tests/release-identity.js', LM_STUB_CODE: '3' });
        assert.equal(r.status, 1, r.out);
        assert.match(r.out, /release gate FAILED at 3\/8 release-identity: exit 3/);
        assert.deepEqual(calls(root).map(c => c.cmd), CMDS.slice(0, 3));
        const ev = evidence(root);
        assert.equal(ev.sha, git(root, ['rev-parse', 'HEAD']));
        assert.equal(ev.dirty, false);
        assert.equal(ev.ok, false);
        assert.equal(ev.failedStep, 'release-identity');
        assert.deepEqual(ev.steps.map(s => s.id), IDS);
        assert.deepEqual(ev.steps.map(s => s.exitCode), [0, 0, 3, ...Array<null>(IDS.length - 3).fill(null)]);
        assert.deepEqual(ev.steps.map(s => s.status), ['passed', 'passed', 'failed', ...Array<string>(IDS.length - 3).fill('not-run')]);
        assert.ok(ev.steps.slice(0, 3).every(s => typeof s.seconds === 'number'));
    } finally { remove(root); }
});

nodeTest.test('all eight stubs pass: each runs once, in order, and the Chrome steps are offline', () => {
    const root = layout();
    try {
        const r = run(root, ['--gate']);
        assert.equal(r.status, 0, r.out);
        const c = calls(root);
        assert.deepEqual(c.map(x => x.cmd), CMDS);
        assert.equal(c[5]?.online, '1', 'run.js --node keeps the environment');
        assert.equal(c[6]?.online, null, 'run.js --full runs with LM_TEST_ONLINE unset');
        assert.equal(c[7]?.online, null, 'glbatch.js --pixi --require-browser runs with LM_TEST_ONLINE unset');
        const ev = evidence(root);
        assert.equal(ev.ok, true);
        assert.equal(ev.failedStep, null);
        assert.deepEqual(ev.steps.map(s => s.exitCode), Array<number>(IDS.length).fill(0));
    } finally { remove(root); }
});

nodeTest.test('without extension-zip --check the zip step is not run (it would rebuild the zips)', () => {
    const root = layout();
    try {
        put(path.join(root, 'developers', 'tools', 'packaging', 'extension-zip.js'), '/* a packager that only builds */\n');
        git(root, ['commit', '-q', '-am', 'packager without check']);
        const r = run(root, ['--gate']);
        assert.equal(r.status, 1, r.out);
        assert.deepEqual(calls(root).map(c => c.cmd), CMDS.slice(0, 1));
        const ev = evidence(root);
        assert.equal(ev.failedStep, 'generated');
        assert.equal(ev.steps[1]?.status, 'blocked');
        assert.equal(ev.steps[1]?.exitCode, null);
        assert.match(ev.steps[1]?.note || '', /has no --check/);
    } finally { remove(root); }
});

nodeTest.test('a shallow clone: the changelog step is blocked and --changelog is refused', () => {
    const src = layout();
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-release-shallow-'));
    try {
        fs.rmSync(root, { recursive: true });
        git(os.tmpdir(), ['clone', '-q', '--depth', '1', url.pathToFileURL(src).href, root]);
        assert.equal(git(root, ['rev-parse', '--is-shallow-repository']), 'true');
        const refused = run(root, ['--changelog']);
        assert.equal(refused.status, 1, refused.out);
        assert.match(refused.out, /--changelog refused: shallow clone/);
        assert.deepEqual(calls(root), [], 'changelog-releases.js is not run');
        const r = run(root, ['--gate']);
        assert.equal(r.status, 1, r.out);
        assert.deepEqual(calls(root).map(c => c.cmd), CMDS.slice(0, 1));
        const ev = evidence(root);
        assert.equal(ev.failedStep, 'generated');
        assert.equal(ev.steps[1]?.status, 'blocked');
        assert.match(ev.steps[1]?.note || '', /shallow clone/);
    } finally { remove(src); remove(root); }
});

nodeTest.test('--changelog in a full clone writes, then checks', () => {
    const root = layout();
    try {
        const r = run(root, ['--changelog']);
        assert.equal(r.status, 0, r.out);
        assert.deepEqual(calls(root).map(c => c.cmd), ['developers/tools/changelog-releases.js', 'developers/tools/changelog-releases.js --check']);
        fs.rmSync(path.join(root, 'calls.log'));
        const failed = run(root, ['--changelog'], { LM_STUB_FAIL: 'developers/tools/changelog-releases.js', LM_STUB_CODE: '2' });
        assert.equal(failed.status, 1, failed.out);
        assert.deepEqual(calls(root).map(c => c.cmd), ['developers/tools/changelog-releases.js'], 'no check after a failed write');
    } finally { remove(root); }
});

/* run.js browser acceptance selection (115 P03 RUN-PROBES): a browser mode that does not exist, or
 * --require-probes without --only desktop|mobile and an explicit --probes list (SMOKE_PROBES is not read),
 * exits 1 before the syntax checks and Chrome */
nodeTest.test('run.js: an invalid browser acceptance selection exits 1 before the syntax checks and Chrome', () => {
    const rows: Array<[string[], NodeJS.ProcessEnv]> = [
        [['--only', 'deskotp'], {}],
        [['--only'], {}],
        [['--only=phone'], {}],
        [['--require-probes'], {}],
        [['--require-probes', '--only', 'mobile'], {}],
        [['--require-probes', '--only', 'desktop'], { SMOKE_PROBES: 'hotkeys' }],
        [['--require-probes', '--node', '--only', 'desktop', '--probes', 'hotkeys'], {}]
    ];
    for (const [a, env] of rows) {
        const r = cp.spawnSync(process.execPath, [path.join(DEV, 'tests', 'run.js'), ...a],
            { env: { ...process.env, ...env, CHROME_PATH: path.join(os.tmpdir(), 'lm-run-no-chrome', 'chrome.exe') }, encoding: 'utf8', timeout: 60000 });
        const out = (r.stdout || '') + (r.stderr || '');
        assert.equal(r.status, 1, a.join(' ') + ': ' + out);
        assert.match(out, /^Invalid browser acceptance selection$/m, a.join(' '));
        assert.doesNotMatch(out, /syntax:|SYNTAX|MISSING|== (desktop|mobile)|started (desktop|mobile)/, a.join(' '));
    }
});

/* lib/run-report.ts reportTask over smoke.js results (result.json, progress.json): run.js's verdict as before,
 * and with --require-probes only a page whose smoke.js exited 0 and whose every listed probe passed */
interface ReportRow {
    name: string; mode: string; list: string[]; status: number | null; result: boolean;
    probes: Record<string, unknown> | null; timedOut?: boolean; pageErrors?: number;
    normalFailed: boolean; admissible: boolean; summary?: RegExp;
}
nodeTest.test('run.js page report: the normal verdict and the --require-probes admission matrix', () => {
    const ok = { info: { n: 1 } }, skip = { skip: 'no live game connection offline' }, phone = { skip: 'not the phone run' };
    const rows: ReportRow[] = [
        { name: 'all ok', mode: 'desktop', list: ['a.js', 'b.js'], status: 0, result: true, probes: { a: ok, b: {} }, normalFailed: false, admissible: true,
            summary: /^desktop: ok \(probes ok 2, skipped 0, page errors 0, probe problems 0, log errors 1\)$/ },
        { name: 'a skip', mode: 'desktop', list: ['a.js', 'b.js'], status: 0, result: true, probes: { a: ok, b: skip }, normalFailed: false, admissible: false,
            summary: /^desktop: ok \(probes ok 1, skipped 1, / },
        { name: 'a fail entry', mode: 'desktop', list: ['a.js'], status: 0, result: true, probes: { a: { fail: ['wrong'] } }, normalFailed: true, admissible: false,
            summary: /^desktop: FAILED \(probes ok 0, skipped 0, page errors 0, probe problems 1, / },
        { name: 'an error', mode: 'desktop', list: ['a.js'], status: 0, result: true, probes: { a: { err: 'threw' } }, normalFailed: true, admissible: false },
        { name: 'a probe without a result', mode: 'desktop', list: ['a.js', 'b.js'], status: 0, result: true, probes: { a: ok }, normalFailed: true, admissible: false },
        { name: 'no probe result at all', mode: 'desktop', list: ['a.js'], status: 0, result: true, probes: null, normalFailed: true, admissible: false },
        { name: 'exit 1 with a result', mode: 'desktop', list: ['a.js'], status: 1, result: true, probes: { a: ok }, normalFailed: true, admissible: false, summary: /^desktop: smoke run FAILED$/ },
        { name: 'exit 0 without a result', mode: 'mobile', list: ['a.js'], status: 0, result: false, probes: null, normalFailed: true, admissible: false, summary: /^mobile: smoke run FAILED$/ },
        { name: 'exit 4, out of time', mode: 'desktop', list: ['a.js', 'b.js'], status: 4, result: true, probes: { a: ok }, timedOut: true, normalFailed: true, admissible: false },
        { name: 'exit 4, every probe ok', mode: 'desktop', list: ['a.js'], status: 4, result: true, probes: { a: ok }, normalFailed: false, admissible: false },
        { name: 'exit 4 without a result', mode: 'desktop', list: ['a.js'], status: 4, result: false, probes: null, normalFailed: true, admissible: false },
        { name: 'a phone skip in the mobile run', mode: 'mobile', list: ['a.js'], status: 0, result: true, probes: { a: phone }, normalFailed: true, admissible: false },
        { name: 'a phone skip in the desktop run', mode: 'desktop', list: ['a.js'], status: 0, result: true, probes: { a: phone }, normalFailed: false, admissible: false },
        { name: 'a page error', mode: 'mobile', list: ['a.js'], status: 0, result: true, probes: { a: ok }, pageErrors: 1, normalFailed: true, admissible: false,
            summary: /^mobile: FAILED \(probes ok 1, skipped 0, page errors 1, / },
        { name: 'no probes listed', mode: 'desktop', list: [], status: 0, result: true, probes: {}, normalFailed: false, admissible: false }
    ];
    for (const row of rows) {
        const out = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-run-report-'));
        try {
            if (row.result) put(path.join(out, 'result.json'), JSON.stringify({ served: 3, missing: [], errors: row.pageErrors ? ['TypeError: x'] : [], errorCount: row.pageErrors || 0,
                logErrors: ['net::ERR_BLOCKED'], logErrorCount: 1, probe: row.probes ? JSON.stringify(row.probes) : null,
                timedOut: row.timedOut ? { probe: 'b', probeSecs: 30 } : null }));
            put(path.join(out, 'progress.json'), JSON.stringify({ probe: 'a', at: Date.now(), start: Date.now() }));
            const task = { t: { mode: row.mode, list: row.list, label: row.mode }, r: { status: row.status, stdout: 'smoke out', stderr: '', error: null }, out, limit: 240, head: '== ' + row.mode };
            const normal = runReport.reportTask(task, { jobs: 2, requireProbes: false });
            const strict = runReport.reportTask(task, { jobs: 2, requireProbes: true });
            assert.equal(normal.failed, row.normalFailed, row.name + ' (normal): ' + normal.lines.join('\n'));
            assert.equal(strict.failed, !row.admissible, row.name + ' (--require-probes): ' + strict.lines.join('\n'));
            if (row.summary) assert.match(normal.summary, row.summary, row.name);
            assert.equal(normal.lines[0], '== ' + row.mode, row.name + ': the head line with --jobs above 1');
            const reached = row.result && (row.status === 0 || row.status === 4);
            assert.deepEqual(normal.warnings, reached ? [row.mode + ': 1 log errors'] : [], row.name);
            /* the strict reason is printed with the probe problems */
            if (!row.admissible && !strict.summary.endsWith('smoke run FAILED') && !row.normalFailed) assert.ok(strict.lines.some(l => /PROBE required probes incomplete: /.test(l)), row.name);
        } finally { remove(out); }
    }
});

nodeTest.test('release.js --gate: exactRevisionAccepted and mid-gate working tree / HEAD mutation refusal (A08-C6)', () => {
    const cleanRoot = layout();
    try {
        const okRes = run(cleanRoot, ['--gate']);
        assert.equal(okRes.status, 0, okRes.out);
        const evClean = evidence(cleanRoot);
        assert.equal(evClean.ok, true);
        assert.equal(evClean.dirty, false);
        assert.equal(evClean.exactRevisionAccepted, true);
        assert.equal(evClean.integrityError, null);
    } finally { remove(cleanRoot); }

    const dirtyRoot = layout();
    try {
        put(path.join(dirtyRoot, 'README.md'), 'dirty working tree\n');
        const dirtyRes = run(dirtyRoot, ['--gate']);
        assert.equal(dirtyRes.status, 0, dirtyRes.out);
        const evDirty = evidence(dirtyRoot);
        assert.equal(evDirty.ok, true);
        assert.equal(evDirty.dirty, true);
        assert.equal(evDirty.exactRevisionAccepted, false);
        assert.equal(evDirty.integrityError, null);
    } finally { remove(dirtyRoot); }

    const treeDriftRoot = layout();
    try {
        const mutStep = path.join(treeDriftRoot, 'developers', 'tests', 'generated.js');
        put(mutStep, STUB + "require('fs').writeFileSync('drift.tmp', 'dirty during gate\\n');\n");
        git(treeDriftRoot, ['add', 'developers/tests/generated.js']);
        git(treeDriftRoot, ['commit', '-q', '-m', 'step mutates working tree']);
        const driftRes = run(treeDriftRoot, ['--gate']);
        assert.equal(driftRes.status, 1, driftRes.out);
        const evDrift = evidence(treeDriftRoot);
        assert.equal(evDrift.ok, false);
        assert.equal(evDrift.exactRevisionAccepted, false);
        assert.equal(evDrift.failedStep, 'generated');
        assert.match(evDrift.integrityError || '', /working tree status changed/);
        assert.deepEqual(calls(treeDriftRoot).map(c => c.cmd), CMDS.slice(0, 2));
    } finally { remove(treeDriftRoot); }

    const headDriftRoot = layout();
    try {
        const commitStep = path.join(headDriftRoot, 'developers', 'tests', 'generated.js');
        put(commitStep, STUB + "const cp = require('child_process'); cp.execFileSync('git', ['commit', '--allow-empty', '-q', '-m', 'head drift']);\n");
        git(headDriftRoot, ['add', 'developers/tests/generated.js']);
        git(headDriftRoot, ['commit', '-q', '-m', 'step moves HEAD']);
        const headShaBefore = git(headDriftRoot, ['rev-parse', 'HEAD']);
        const headRes = run(headDriftRoot, ['--gate']);
        assert.equal(headRes.status, 1, headRes.out);
        const evFile = path.join(headDriftRoot, 'developers', 'tests', 'out', 'release-' + headShaBefore + '.json');
        const evHead: Evidence = JSON.parse(fs.readFileSync(evFile, 'utf8'));
        assert.equal(evHead.ok, false);
        assert.equal(evHead.exactRevisionAccepted, false);
        assert.equal(evHead.failedStep, 'generated');
        assert.match(evHead.integrityError || '', /HEAD moved/);
        assert.deepEqual(calls(headDriftRoot).map(c => c.cmd), CMDS.slice(0, 2));
    } finally { remove(headDriftRoot); }
});

nodeTest.test('verify.js --integration rejects incomplete budget-skipped runs and accepts complete KNOWN/ok plans (A08-C1)', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-verify-gate-'));
    try {
        const dev = path.join(root, 'developers');
        for (const rel of [
            'tools/verify.js', 'audit/inventory.js', 'tests/lib/test-entrypoints.js',
            'tests/lib/known-failures.js', 'tests/lib/node-run.js', 'tests/lib/test-budgets.js'
        ]) {
            put(path.join(dev, rel), fs.readFileSync(path.join(DEV, rel), 'utf8'));
        }
        const fixture = (name: string, val: unknown): void => {
            put(path.join(dev, 'tests', 'fixtures', name), JSON.stringify(val, null, 2) + '\n');
        };
        const nextYear = (new Date().getUTCFullYear() + 1) + '-12-31';
        fixture('features.json', { features: { tiny: { paths: [], tests: ['a', 'b'] } } });
        fixture('generated.json', { generators: [{ id: 'native-typescript-tests', outputs: [] }] });
        fixture('known-failures.json', {
            failures: [{ test: 'b', reason: 'known regression fixture', owner: 'gate', expiry: nextYear, lines: ['FAIL deliberate'] }]
        });
        fixture('test-budgets.json', { quickSeconds: 10, jobsFactor: 2, slow: {} });
        for (const id of ['a', 'b']) put(path.join(dev, 'tests', id + '.js'), 'process.exit(0);\n');
        put(path.join(root, '.gitignore'), 'developers/tests/out/\n');
        const clock = path.join(root, 'clock.cjs');
        put(clock, 'let tick = Date.now(); Date.now = () => ++tick;\n');
        git(root, ['init', '-q']);
        git(root, ['config', 'user.name', 'gate test']);
        git(root, ['config', 'user.email', 'gate@test.invalid']);
        git(root, ['config', 'core.autocrlf', 'false']);
        git(root, ['add', '.']);
        git(root, ['commit', '-q', '-m', 'fixture']);

        interface VerifyEvidence {
            complete: boolean; integrationAccepted: boolean; ok: boolean; integration: boolean; chrome: boolean;
            skipped: string[]; results: Array<{ test: string; verdict: string }>;
        }
        const report = path.join(dev, 'tests', 'out', 'verify-last.json');
        const invoke = (args: string[], fixedClock = false): { status: number | null; out: string; ev: VerifyEvidence | null } => {
            fs.rmSync(report, { force: true });
            const r = cp.spawnSync(process.execPath, [
                ...(fixedClock ? ['--require', clock] : []),
                path.join(dev, 'tools', 'verify.js'), 'tiny', ...args
            ], { cwd: root, env: baseEnv(root), encoding: 'utf8', timeout: 30000 });
            const ev = fs.existsSync(report) ? JSON.parse(fs.readFileSync(report, 'utf8')) as VerifyEvidence : null;
            return { status: r.status, out: (r.stdout || '') + (r.stderr || ''), ev };
        };

        /* #309 E-CLI-01: malformed options must not execute a feature or produce evidence. */
        const invalid: Array<{ args: string[]; message: RegExp }> = [
            { args: ['--dryy'], message: /Unknown option: --dryy/ },
            { args: ['--list', '--unknown'], message: /Unknown option: --unknown/ },
            { args: ['--base'], message: /--base needs a value/ },
            { args: ['--base', '--dry'], message: /--base needs a value/ },
            { args: ['--budget'], message: /--budget needs a value/ },
            { args: ['--budget', 'Infinity'], message: /--budget needs a finite number/ },
            { args: ['--budget', 'NaN'], message: /--budget needs a finite number/ },
            { args: ['--jobs'], message: /--jobs needs a value/ },
            { args: ['--jobs', 'Infinity'], message: /--jobs needs a positive whole number/ },
            { args: ['--jobs', '0'], message: /--jobs needs a positive whole number/ },
            { args: ['--jobs', '1.5'], message: /--jobs needs a positive whole number/ },
            { args: ['--known-failures'], message: /--known-failures needs a value/ },
            { args: ['--test-budgets', '--list'], message: /--test-budgets needs a value/ },
            { args: ['--jobs', '1', '--jobs', 'Infinity'], message: /Repeated option: --jobs/ },
            { args: ['--budget', '30', '--budget', 'Infinity'], message: /Repeated option: --budget/ },
            { args: ['--jobs', '2', '--jobs', '3'], message: /Repeated option: --jobs/ },
            { args: ['--budget', '3', '--budget', '0'], message: /Repeated option: --budget/ },
            { args: ['--base', 'HEAD', '--base', 'missing'], message: /Repeated option: --base/ },
            { args: ['--known-failures', 'a', '--known-failures', 'b'], message: /Repeated option: --known-failures/ },
            { args: ['--test-budgets', 'a', '--test-budgets', 'b'], message: /Repeated option: --test-budgets/ }
        ];
        for (const { args, message } of invalid) {
            const result = invoke(args);
            assert.equal(result.status, 1, args.join(' ') + ': ' + result.out);
            assert.match(result.out, message);
            assert.equal(result.ev, null);
        }
        const validDry = invoke(['--changed', '--base', 'HEAD', '--dry', '--jobs', '2', '--budget', '0.5']);
        assert.equal(validDry.status, 0, validDry.out);
        assert.equal(validDry.ev, null);

        const intSkip = invoke(['--integration', '--budget', '0.000001'], true);
        assert.equal(intSkip.status, 1, intSkip.out);
        assert.ok(intSkip.ev);
        assert.equal(intSkip.ev.complete, false);
        assert.equal(intSkip.ev.integrationAccepted, false);
        assert.equal(intSkip.ev.ok, false);
        assert.equal(intSkip.ev.integration, true);
        assert.deepEqual(intSkip.ev.skipped, ['a', 'b']);

        const runSkip = invoke(['--run', '--budget', '0.000001'], true);
        assert.equal(runSkip.status, 0, runSkip.out);
        assert.ok(runSkip.ev);
        assert.equal(runSkip.ev.complete, false);
        assert.equal(runSkip.ev.integrationAccepted, false);
        assert.equal(runSkip.ev.ok, true);

        /* b passes while listed in known-failures -> stale known failure rejects --integration */
        const intStale = invoke(['--integration']);
        assert.equal(intStale.status, 1, intStale.out);
        assert.ok(intStale.ev);
        assert.equal(intStale.ev.complete, true);
        assert.equal(intStale.ev.integrationAccepted, false);
        assert.equal(intStale.ev.ok, false);

        /* b fails with expected KNOWN line -> KNOWN accepted cleanly */
        put(path.join(dev, 'tests', 'b.js'), 'console.log("FAIL deliberate"); process.exit(1);\n');
        const intKnown = invoke(['--integration']);
        assert.equal(intKnown.status, 0, intKnown.out);
        assert.ok(intKnown.ev);
        assert.equal(intKnown.ev.complete, true);
        assert.equal(intKnown.ev.integrationAccepted, true);
        assert.equal(intKnown.ev.ok, true);
        assert.equal(intKnown.ev.chrome, false);
        assert.deepEqual(intKnown.ev.results.map(x => x.test + ':' + x.verdict), ['a:ok', 'b:KNOWN']);

        /* --dry writes nothing */
        const intDry = invoke(['--integration', '--dry']);
        assert.equal(intDry.status, 0, intDry.out);
        assert.equal(intDry.ev, null);
    } finally { remove(root); }
});

nodeTest.test('verify.js --integration --chrome enforces strict desktop + mobile probe dispatch (A08-C2)', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-verify-probes-'));
    try {
        const dev = path.join(root, 'developers');
        for (const rel of [
            'tools/verify.js', 'audit/inventory.js', 'tests/lib/test-entrypoints.js',
            'tests/lib/known-failures.js', 'tests/lib/node-run.js', 'tests/lib/test-budgets.js'
        ]) {
            put(path.join(dev, rel), fs.readFileSync(path.join(DEV, rel), 'utf8'));
        }
        const fixture = (name: string, val: unknown): void => {
            put(path.join(dev, 'tests', 'fixtures', name), JSON.stringify(val, null, 2) + '\n');
        };
        fixture('features.json', { features: { tiny: { paths: [], tests: ['a'], probes: ['boot-screen'] } } });
        fixture('generated.json', { generators: [{ id: 'native-typescript-tests', outputs: [] }] });
        fixture('known-failures.json', { failures: [] });
        fixture('test-budgets.json', { quickSeconds: 10, jobsFactor: 2, slow: {} });
        put(path.join(dev, 'tests', 'a.js'), 'process.exit(0);\n');
        put(path.join(dev, 'tests', 'probes', 'boot-screen.js'), 'module.exports = {};\n');
        const logPath = path.join(root, 'probe-calls.log');
        put(path.join(dev, 'tests', 'run.js'),
            "'use strict';\nconst fs = require('fs'), path = require('path');\n" +
            "fs.appendFileSync(path.join(process.cwd(), 'probe-calls.log'), JSON.stringify(process.argv.slice(2)) + '\\n');\n" +
            "if (process.env.LM_FAIL_MODE && process.argv.includes(process.env.LM_FAIL_MODE)) process.exit(1);\n"
        );
        put(path.join(root, '.gitignore'), 'probe-calls.log\ndevelopers/tests/out/\n');
        git(root, ['init', '-q']);
        git(root, ['config', 'user.name', 'gate test']);
        git(root, ['config', 'user.email', 'gate@test.invalid']);
        git(root, ['config', 'core.autocrlf', 'false']);
        git(root, ['add', '.']);
        git(root, ['commit', '-q', '-m', 'fixture']);

        interface ProbeEvidence {
            ok: boolean; complete: boolean; integrationAccepted: boolean; chrome: boolean;
            results: Array<{ test: string; verdict: string; note?: string }>;
        }
        const report = path.join(dev, 'tests', 'out', 'verify-last.json');
        const invoke = (args: string[], extra: NodeJS.ProcessEnv = {}) => {
            fs.rmSync(report, { force: true });
            fs.rmSync(logPath, { force: true });
            const r = cp.spawnSync(process.execPath, [path.join(dev, 'tools', 'verify.js'), 'tiny', ...args],
                { cwd: root, env: { ...baseEnv(root), ...extra }, encoding: 'utf8', timeout: 30000 });
            const callsList = fs.existsSync(logPath)
                ? fs.readFileSync(logPath, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l) as string[])
                : [];
            const ev = fs.existsSync(report) ? JSON.parse(fs.readFileSync(report, 'utf8')) as ProbeEvidence : null;
            return { status: r.status, out: (r.stdout || '') + (r.stderr || ''), callsList, ev };
        };

        const quick = invoke(['--run', '--chrome']);
        assert.equal(quick.status, 0, quick.out);
        assert.deepEqual(quick.callsList, [['--probes', 'boot-screen']]);

        const strictPass = invoke(['--integration', '--chrome']);
        assert.equal(strictPass.status, 0, strictPass.out);
        assert.deepEqual(strictPass.callsList, [
            ['--only', 'desktop', '--probes', 'boot-screen', '--require-probes'],
            ['--only', 'mobile', '--probes', 'boot-screen', '--require-probes']
        ]);
        assert.equal(strictPass.ev?.ok, true);
        assert.equal(strictPass.ev?.integrationAccepted, true);
        assert.equal(strictPass.ev?.chrome, true);

        const strictMobileFail = invoke(['--integration', '--chrome'], { LM_FAIL_MODE: 'mobile' });
        assert.equal(strictMobileFail.status, 1, strictMobileFail.out);
        assert.equal(strictMobileFail.ev?.ok, false);
        assert.equal(strictMobileFail.ev?.integrationAccepted, false);
        const probeRes = strictMobileFail.ev?.results.find(r => r.test === 'probes');
        assert.equal(probeRes?.verdict, 'FAIL');
        assert.equal(probeRes?.note, 'failed modes: mobile');
    } finally { remove(root); }
});
