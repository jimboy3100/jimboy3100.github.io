#!/usr/bin/env node
/* Release gate and release-notes step (build-release G6). Local only: no CI, nothing is published or pushed.
 *   node developers/tools/release.js --gate [--dry]
 *       runs the nine release steps of STEPS in order and stops at the first failure. The HEAD sha, whether
 *       the working tree had changes, and per step its command, exit code and seconds are written to
 *       developers/tests/out/release-<sha>.json (git-ignored), rewritten after every step, so a stopped or
 *       killed gate still leaves its evidence. --dry lists the steps with their exact commands and runs and
 *       writes nothing.
 *   node developers/tools/release.js --changelog [--dry]
 *       after the "Version X" commit: changelog-releases.js (writes) then changelog-releases.js --check.
 *       Refused in a shallow clone: the generator needs the full Git history.
 * Exit 0 when every step passed, 1 otherwise. The ordered release checklist is developers/RELEASE.md. */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import cp = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');

interface Step {
    id: string;
    /* argv[0] 'node' is this Node (process.execPath), 'python' is $PYTHON, else python (Windows) / python3 */
    argv: readonly string[];
    /* environment variables removed for this step */
    unset: readonly string[];
    /* why this checkout cannot run the step (it then fails without running), or null */
    blocked: ((root: string) => string | null) | null;
    what: string;
}
type Status = 'passed' | 'failed' | 'blocked' | 'not-run';
interface StepRecord {
    step: number;
    id: string;
    command: string;
    status: Status;
    exitCode: number | null;
    seconds: number | null;
    note: string | null;
}
interface Evidence {
    tool: string;
    sha: string;
    dirty: boolean;
    started: string;
    finished: string | null;
    ok: boolean | null;
    failedStep: string | null;
    steps: StepRecord[];
}
interface RunOptions { root?: string; dry?: boolean; env?: NodeJS.ProcessEnv }

function git(root: string, args: readonly string[]): string | null {
    try {
        return cp.execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 30000 }).trim();
    } catch (e) { return null; }
}
function shallowNote(root: string): string | null {
    return git(root, ['rev-parse', '--is-shallow-repository']) === 'true'
        ? 'shallow clone: changelog-releases needs the full Git history (git fetch --unshallow)'
        : null;
}
/* the packager without --check would rebuild both zips instead of checking them */
function zipCheckNote(root: string): string | null {
    const file = path.join(root, 'developers', 'tools', 'packaging', 'extension-zip.js');
    let text = '';
    try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return 'developers/tools/packaging/extension-zip.js not found'; }
    return text.includes("'--check'")
        ? null
        : 'developers/tools/packaging/extension-zip.js has no --check (it would rebuild the zips, so it is not run; build-release G7)';
}

const STEPS: readonly Step[] = [
    { id: 'doctor', argv: ['node', 'developers/tools/doctor.js'], unset: [], blocked: null,
        what: 'toolchain: Node, the pinned TypeScript and @types/node, dev dependency contract' },
    { id: 'generated', argv: ['node', 'developers/tests/generated.js', '--all'], unset: [], blocked: null,
        what: 'every generated file equals its generator, the full-history generators included' },
    { id: 'verify-integration', argv: ['node', 'developers/tools/verify.js', '--changed', '--integration'], unset: [], blocked: null,
        what: 'the broad plan of the changes since origin/master' },
    { id: 'release-identity', argv: ['node', 'developers/tests/release-identity.js'], unset: [], blocked: null,
        what: 'the version strings of the release agree (OgVer, play.html ?v=, vendor hashes)' },
    { id: 'node-suite', argv: ['node', 'developers/tests/run.js', '--node'], unset: [], blocked: null,
        what: 'every node test' },
    { id: 'browser-full', argv: ['node', 'developers/tests/run.js', '--full'], unset: ['LM_TEST_ONLINE'], blocked: null,
        what: 'every headless Chrome probe, desktop and mobile, behind the offline guard (LM_TEST_ONLINE unset)' },
    { id: 'changelog-check', argv: ['node', 'developers/tools/changelog-releases.js', '--check'], unset: [], blocked: shallowNote,
        what: 'changelog, RSS, release pages and sitemap are up to date (full Git history only)' },
    { id: 'extension-zip-check', argv: ['node', 'developers/tools/packaging/extension-zip.js', '--check'], unset: [], blocked: zipCheckNote,
        what: 'the committed extension zips equal a rebuild' },
    /* --all reads the local sitemap.xml under --dry-run; nothing is sent */
    { id: 'indexnow-dry-run', argv: ['python', 'developers/indexnow.py', '--all', '--dry-run'], unset: [], blocked: null,
        what: 'the IndexNow URL list of the sitemap, offline (no submission)' }
];
const CHANGELOG: readonly Step[] = [
    { id: 'changelog-write', argv: ['node', 'developers/tools/changelog-releases.js'], unset: [], blocked: shallowNote,
        what: 'writes the release notes, release pages, RSS and sitemap of the Version commits' },
    { id: 'changelog-check', argv: ['node', 'developers/tools/changelog-releases.js', '--check'], unset: [], blocked: shallowNote,
        what: 'checks they are up to date' }
];

function commandText(step: Step): string {
    return step.argv.join(' ') + (step.unset.length ? ' [' + step.unset.join(', ') + ' unset]' : '');
}
function program(name: string, env: NodeJS.ProcessEnv): string {
    if (name === 'node') return process.execPath;
    if (name === 'python') return env['PYTHON'] || (process.platform === 'win32' ? 'python' : 'python3');
    return name;
}
function listSteps(title: string, steps: readonly Step[]): void {
    const width = Math.max(...steps.map(s => s.id.length));
    console.log(title);
    steps.forEach((s, i) => console.log(String(i + 1).padStart(2) + '. ' + s.id.padEnd(width) + '  ' + commandText(s)));
    steps.forEach((s, i) => console.log('    ' + (i + 1) + ': ' + s.what));
}
/* runs one step from the checkout root; its output goes straight to this console */
function runStep(root: string, step: Step, n: number, env: NodeJS.ProcessEnv): StepRecord {
    const rec: StepRecord = { step: n, id: step.id, command: commandText(step), status: 'failed', exitCode: null, seconds: null, note: null };
    const reason = step.blocked ? step.blocked(root) : null;
    if (reason) {
        rec.status = 'blocked';
        rec.note = reason;
        return rec;
    }
    const stepEnv: NodeJS.ProcessEnv = {};
    for (const [k, v] of Object.entries(env)) if (step.unset.indexOf(k) < 0) stepEnv[k] = v;
    const t0 = Date.now();
    const r = cp.spawnSync(program(step.argv[0] || '', env), step.argv.slice(1), { cwd: root, env: stepEnv, stdio: 'inherit' });
    rec.seconds = Math.round((Date.now() - t0) / 100) / 10;
    rec.exitCode = r.status;
    if (r.error) rec.note = r.error.message;
    else if (r.signal) rec.note = 'killed by ' + r.signal;
    rec.status = r.status === 0 ? 'passed' : 'failed';
    return rec;
}

function gate(opts: RunOptions = {}): number {
    const root = opts.root || ROOT, env = opts.env || process.env;
    const sha = git(root, ['rev-parse', 'HEAD']);
    const out = 'developers/tests/out/release-' + (sha || '<sha>') + '.json';
    if (opts.dry) {
        listSteps('release gate: ' + STEPS.length + ' steps in this order, the first failure stops it (dry run: nothing runs, nothing is written)', STEPS);
        console.log('evidence: ' + out);
        return 0;
    }
    if (!sha) {
        console.error('release gate: ' + root + ' is not a git checkout with a commit (the evidence is named after the HEAD sha)');
        return 1;
    }
    const dirty = (git(root, ['status', '--porcelain']) || '') !== '';
    if (dirty) console.log('release gate: the working tree has changes; the evidence records dirty: true (it is not the exact commit ' + sha + ')');
    const ev: Evidence = {
        tool: 'release.js --gate', sha, dirty, started: new Date().toISOString(), finished: null, ok: null, failedStep: null,
        steps: STEPS.map((s, i): StepRecord => ({ step: i + 1, id: s.id, command: commandText(s), status: 'not-run', exitCode: null, seconds: null, note: null }))
    };
    const file = path.join(root, out);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const save = (): void => fs.writeFileSync(file, JSON.stringify(ev, null, 2) + '\n');
    save();
    for (let i = 0; i < STEPS.length; i++) {
        const step = STEPS[i];
        if (!step) continue;
        console.log('\n== release gate ' + (i + 1) + '/' + STEPS.length + ': ' + step.id + ': ' + commandText(step));
        const rec = runStep(root, step, i + 1, env);
        ev.steps[i] = rec;
        if (rec.status !== 'passed') {
            ev.ok = false;
            ev.failedStep = step.id;
            ev.finished = new Date().toISOString();
            save();
            console.log('\nrelease gate FAILED at ' + (i + 1) + '/' + STEPS.length + ' ' + step.id + ': ' +
                (rec.status === 'blocked' ? 'not run: ' + rec.note : 'exit ' + rec.exitCode + (rec.note ? ' (' + rec.note + ')' : '')));
            console.log('evidence: ' + out);
            return 1;
        }
        save();
    }
    ev.ok = true;
    ev.finished = new Date().toISOString();
    save();
    console.log('\nrelease gate passed: ' + STEPS.length + ' steps at ' + sha + (dirty ? ' (working tree had changes)' : ''));
    console.log('evidence: ' + out);
    return 0;
}

function changelog(opts: RunOptions = {}): number {
    const root = opts.root || ROOT, env = opts.env || process.env;
    if (opts.dry) {
        listSteps('release notes: ' + CHANGELOG.length + ' steps after the "Version X" commit (dry run: nothing runs)', CHANGELOG);
        return 0;
    }
    const shallow = shallowNote(root);
    if (shallow) {
        console.error('release.js --changelog refused: ' + shallow);
        return 1;
    }
    const subject = git(root, ['log', '-1', '--format=%s']) || '';
    if (!/^Version \S+$/.test(subject)) console.log('note: HEAD is not a "Version X" commit ("' + subject + '"); the notes cover the Version commits so far');
    for (let i = 0; i < CHANGELOG.length; i++) {
        const step = CHANGELOG[i];
        if (!step) continue;
        console.log('\n== release notes ' + (i + 1) + '/' + CHANGELOG.length + ': ' + commandText(step));
        const rec = runStep(root, step, i + 1, env);
        if (rec.status !== 'passed') {
            console.log('release notes FAILED at ' + step.id + ': ' + (rec.note || 'exit ' + rec.exitCode));
            return 1;
        }
    }
    console.log('\nrelease notes written and checked; review and commit them');
    return 0;
}

const USAGE = 'usage: node developers/tools/release.js --gate [--dry] | --changelog [--dry]';
function main(argv: readonly string[]): number {
    const bad = argv.filter(a => ['--gate', '--changelog', '--dry'].indexOf(a) < 0);
    const isGate = argv.indexOf('--gate') >= 0, isChangelog = argv.indexOf('--changelog') >= 0;
    if (bad.length || isGate === isChangelog) {
        console.error((bad.length ? 'unknown argument ' + bad.join(' ') + '\n' : '') + USAGE);
        return 1;
    }
    const dry = argv.indexOf('--dry') >= 0;
    return isGate ? gate({ dry }) : changelog({ dry });
}

const api = { STEPS, CHANGELOG, commandText, gate, changelog, main };
Object.assign(module.exports, api);
if (require.main === module) process.exitCode = main(process.argv.slice(2));
export = api;
