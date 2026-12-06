/* The release gate (developers/tools/release.js --gate / --changelog, build-release G6), in temporary git
 * checkouts whose step commands are stubs (seconds; no real step runs):
 *   - --gate --dry lists the nine steps with their commands in order, exits 0, runs and writes nothing;
 *   - the gate runs the steps in order and stops at the first failing stub; developers/tests/out/release-<sha>.json
 *     records the HEAD sha and each step's exit code (the steps after the failure: not-run);
 *   - run.js --full runs with LM_TEST_ONLINE unset (offline);
 *   - the extension zip step is not run while the packager has no --check (it would rebuild the zips);
 *   - in a shallow clone the changelog step is blocked and --changelog is refused; in a full clone --changelog
 *     runs changelog-releases.js and then --check. */
'use strict';
import nodeTest = require('node:test');
import assert = require('node:assert/strict');
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');
import url = require('node:url');
import cp = require('node:child_process');

interface Step { id: string; argv: readonly string[]; unset: readonly string[] }
interface StepRecord { step: number; id: string; command: string; status: string; exitCode: number | null; seconds: number | null; note: string | null }
interface Evidence { tool: string; sha: string; dirty: boolean; ok: boolean | null; failedStep: string | null; steps: StepRecord[] }
interface Call { cmd: string; online: string | null }
interface ReleaseApi { STEPS: readonly Step[]; commandText(step: Step): string }

const DEV = path.join(__dirname, '..');
const release: ReleaseApi = require('../tools/release.js');
const IDS = ['doctor', 'generated', 'verify-integration', 'release-identity', 'node-suite', 'browser-full',
    'changelog-check', 'extension-zip-check', 'indexnow-dry-run'];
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

nodeTest.test('the nine steps, in order', () => {
    assert.deepEqual(release.STEPS.map(s => s.id), IDS);
    assert.deepEqual(CMDS, ['developers/tools/doctor.js', 'developers/tests/generated.js --all',
        'developers/tools/verify.js --changed --integration', 'developers/tests/release-identity.js',
        'developers/tests/run.js --node', 'developers/tests/run.js --full', 'developers/tools/changelog-releases.js --check',
        'developers/tools/packaging/extension-zip.js --check', 'developers/indexnow.py --all --dry-run']);
});

nodeTest.test('--gate --dry lists the nine steps with their commands and exits 0', () => {
    const r = cp.spawnSync(process.execPath, [path.join(DEV, 'tools', 'release.js'), '--gate', '--dry'], { encoding: 'utf8', timeout: 60000 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const lines = r.stdout.split(/\r?\n/).filter(l => /^ ?\d\. /.test(l));
    assert.equal(lines.length, 9, r.stdout);
    lines.forEach((l, i) => {
        const s = release.STEPS[i];
        assert.ok(s);
        assert.ok(l.startsWith(String(i + 1).padStart(2) + '. ' + s.id + ' '), l);
        assert.ok(l.endsWith(release.commandText(s)), l);
    });
    assert.match(r.stdout, /run\.js --full \[LM_TEST_ONLINE unset\]/);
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
        assert.match(r.out, /release gate FAILED at 4\/9 release-identity: exit 3/);
        assert.deepEqual(calls(root).map(c => c.cmd), CMDS.slice(0, 4));
        const ev = evidence(root);
        assert.equal(ev.sha, git(root, ['rev-parse', 'HEAD']));
        assert.equal(ev.dirty, false);
        assert.equal(ev.ok, false);
        assert.equal(ev.failedStep, 'release-identity');
        assert.deepEqual(ev.steps.map(s => s.id), IDS);
        assert.deepEqual(ev.steps.map(s => s.exitCode), [0, 0, 0, 3, null, null, null, null, null]);
        assert.deepEqual(ev.steps.map(s => s.status), ['passed', 'passed', 'passed', 'failed', 'not-run', 'not-run', 'not-run', 'not-run', 'not-run']);
        assert.ok(ev.steps.slice(0, 4).every(s => typeof s.seconds === 'number'));
    } finally { remove(root); }
});

nodeTest.test('all nine stubs pass: each runs once, in order, and run.js --full is offline', () => {
    const root = layout();
    try {
        const r = run(root, ['--gate']);
        assert.equal(r.status, 0, r.out);
        const c = calls(root);
        assert.deepEqual(c.map(x => x.cmd), CMDS);
        assert.equal(c[4]?.online, '1', 'run.js --node keeps the environment');
        assert.equal(c[5]?.online, null, 'run.js --full runs with LM_TEST_ONLINE unset');
        const ev = evidence(root);
        assert.equal(ev.ok, true);
        assert.equal(ev.failedStep, null);
        assert.deepEqual(ev.steps.map(s => s.exitCode), [0, 0, 0, 0, 0, 0, 0, 0, 0]);
    } finally { remove(root); }
});

nodeTest.test('without extension-zip --check the zip step is not run (it would rebuild the zips)', () => {
    const root = layout();
    try {
        put(path.join(root, 'developers', 'tools', 'packaging', 'extension-zip.js'), '/* a packager that only builds */\n');
        git(root, ['commit', '-q', '-am', 'packager without check']);
        const r = run(root, ['--gate']);
        assert.equal(r.status, 1, r.out);
        assert.deepEqual(calls(root).map(c => c.cmd), CMDS.slice(0, 7));
        const ev = evidence(root);
        assert.equal(ev.failedStep, 'extension-zip-check');
        assert.equal(ev.steps[7]?.status, 'blocked');
        assert.equal(ev.steps[7]?.exitCode, null);
        assert.match(ev.steps[7]?.note || '', /has no --check/);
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
        assert.deepEqual(calls(root).map(c => c.cmd), CMDS.slice(0, 6));
        const ev = evidence(root);
        assert.equal(ev.failedStep, 'changelog-check');
        assert.equal(ev.steps[6]?.status, 'blocked');
        assert.match(ev.steps[6]?.note || '', /shallow clone/);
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
