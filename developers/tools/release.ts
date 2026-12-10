#!/usr/bin/env node
/* Release gate, release-notes and version step (build-release G6, G5). Local only: no CI, nothing is published,
 * committed or pushed.
 *   node developers/tools/release.js --gate [--dry]
 *       runs the thirteen release steps of STEPS in order and stops at the first failure. The HEAD sha, whether
 *       the working tree had changes, and per step its command, exit code and seconds are written to
 *       developers/tests/out/release-<sha>.json (git-ignored), rewritten after every step, so a stopped or
 *       killed gate still leaves its evidence. --dry lists the steps with their exact commands and runs and
 *       writes nothing.
 *   node developers/tools/release.js --changelog [--dry]
 *       after the "Version X" commit: changelog-releases.js (writes) then changelog-releases.js --check.
 *       Refused in a shallow clone: the generator needs the full Git history.
 *   node developers/tools/release.js --bump <version> [--dry]
 *       the version step before the "Version X" commit. Refuses a version below window.OgVer of
 *       LMexpress/engine/core/stats/history-badges.ts; otherwise writes the new OgVer literal there and every
 *       www.legendmod.ml ?v=<old OgVer> of play.html (the content-hash ?v= stay) through publish-snapshot, runs
 *       build-typescript.js --write and build-public-versions.cjs, and prints the counts and the commit title
 *       "Version <version>". It never commits. The ?v= is the version as the runtime writes it
 *       ('?v=' + window.OgVer: 3.710 gives ?v=3.71). The current version again finishes a bump whose build did
 *       not run (history-badges.js still old) and is otherwise a no-op. --dry prints the plan, writes nothing.
 * Exit 0 when every step passed, 1 otherwise. The ordered release checklist is developers/RELEASE.md. */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import cp = require('node:child_process');
import crypto = require('node:crypto');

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
    exactRevisionAccepted: boolean;
    integrityError: string | null;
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

/* fast checks first, then the Node suite and the Node benches, the headless Chrome steps last */
const STEPS: readonly Step[] = [
    { id: 'doctor', argv: ['node', 'developers/tools/doctor.js'], unset: [], blocked: null,
        what: 'toolchain: Node, the pinned TypeScript and @types/node, dev dependency contract' },
    { id: 'generated', argv: ['node', 'developers/tests/generated.js', '--all'], unset: [], blocked: null,
        what: 'every generated file equals its generator, the full-history generators included' },
    { id: 'release-identity', argv: ['node', 'developers/tests/release-identity.js'], unset: [], blocked: null,
        what: 'the version strings of the release agree (OgVer, play.html ?v=, vendor hashes)' },
    { id: 'changelog-check', argv: ['node', 'developers/tools/changelog-releases.js', '--check'], unset: [], blocked: shallowNote,
        what: 'changelog, RSS, release pages and sitemap are up to date (full Git history only)' },
    { id: 'extension-zip-check', argv: ['node', 'developers/tools/packaging/extension-zip.js', '--check'], unset: [], blocked: zipCheckNote,
        what: 'the committed extension zips equal a rebuild' },
    /* --all reads the local sitemap.xml under --dry-run; nothing is sent */
    { id: 'indexnow-dry-run', argv: ['python', 'developers/indexnow.py', '--all', '--dry-run'], unset: [], blocked: null,
        what: 'the IndexNow URL list of the sitemap, offline (no submission)' },
    { id: 'verify-integration', argv: ['node', 'developers/tools/verify.js', '--changed', '--integration'], unset: [], blocked: null,
        what: 'the broad plan of the changes since origin/master' },
    { id: 'node-suite', argv: ['node', 'developers/tests/run.js', '--node'], unset: [], blocked: null,
        what: 'every node test' },
    /* the render milestone gates (#115 P23); bench-dense.js without arguments is its quick self-check */
    { id: 'bench-dense', argv: ['node', 'developers/tests/bench-dense.js'], unset: [], blocked: null,
        what: 'the dense-scene jelly benchmark loads the real code and runs a small dense frame' },
    { id: 'mbframe-budget', argv: ['node', 'developers/bench/mbframe.js', '--check', '--strict-budget'], unset: [], blocked: null,
        what: 'the multibox / Full Map frame start within perf-budgets.json, every run valid (release admission)' },
    { id: 'netbench-budget', argv: ['node', 'developers/bench/netbench.js', '--check', '--strict-budget'], unset: [], blocked: null,
        what: 'each connection role\'s world update cost within perf-budgets.json, every run valid (release admission)' },
    { id: 'browser-full', argv: ['node', 'developers/tests/run.js', '--full'], unset: ['LM_TEST_ONLINE'], blocked: null,
        what: 'every headless Chrome probe, desktop and mobile, behind the offline guard (LM_TEST_ONLINE unset)' },
    { id: 'glbatch-pixi', argv: ['node', 'developers/tests/glbatch.js', '--pixi', '--require-browser'], unset: ['LM_TEST_ONLINE'], blocked: null,
        what: 'the PixiJS scene against its references in headless Chrome; a missing Chrome or reference fails (offline guard)' }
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
    const initialStatus = git(root, ['status', '--porcelain']);
    if (initialStatus === null) {
        console.error('release gate: cannot inspect git working tree status at ' + root);
        return 1;
    }
    const dirty = initialStatus !== '';
    if (dirty) console.log('release gate: the working tree has changes; the evidence records dirty: true (it is not the exact commit ' + sha + ')');
    const ev: Evidence = {
        tool: 'release.js --gate', sha, dirty, exactRevisionAccepted: !dirty, integrityError: null,
        started: new Date().toISOString(), finished: null, ok: null, failedStep: null,
        steps: STEPS.map((s, i): StepRecord => ({ step: i + 1, id: s.id, command: commandText(s), status: 'not-run', exitCode: null, seconds: null, note: null }))
    };
    const file = path.join(root, out);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const save = (): void => fs.writeFileSync(file, JSON.stringify(ev, null, 2) + '\n');
    const checkIdentity = (): string | null => {
        const curSha = git(root, ['rev-parse', 'HEAD']);
        if (!curSha) return 'cannot read HEAD revision during gate';
        if (curSha !== sha) return 'HEAD moved from ' + sha + ' to ' + curSha + ' during gate';
        const curStatus = git(root, ['status', '--porcelain']);
        if (curStatus === null) return 'cannot inspect git working tree status during gate';
        if (curStatus !== initialStatus) return 'working tree status changed during gate';
        return null;
    };
    const rejectIdentity = (reason: string, stepId: string | null, stepNum: number): number => {
        ev.ok = false;
        ev.exactRevisionAccepted = false;
        ev.integrityError = reason;
        ev.failedStep = stepId;
        ev.finished = new Date().toISOString();
        save();
        console.log('\nrelease gate FAILED integrity check at ' + stepNum + '/' + STEPS.length + (stepId ? ' ' + stepId : '') + ': ' + reason);
        console.log('evidence: ' + out);
        return 1;
    };
    save();
    for (let i = 0; i < STEPS.length; i++) {
        const step = STEPS[i];
        if (!step) continue;
        const preReason = checkIdentity();
        if (preReason) {
            const cur = ev.steps[i];
            if (cur) { cur.status = 'blocked'; cur.note = preReason; }
            return rejectIdentity(preReason, step.id, i + 1);
        }
        console.log('\n== release gate ' + (i + 1) + '/' + STEPS.length + ': ' + step.id + ': ' + commandText(step));
        const rec = runStep(root, step, i + 1, env);
        ev.steps[i] = rec;
        if (rec.status !== 'passed') {
            ev.ok = false;
            ev.exactRevisionAccepted = false;
            ev.failedStep = step.id;
            ev.finished = new Date().toISOString();
            save();
            console.log('\nrelease gate FAILED at ' + (i + 1) + '/' + STEPS.length + ' ' + step.id + ': ' +
                (rec.status === 'blocked' ? 'not run: ' + rec.note : 'exit ' + rec.exitCode + (rec.note ? ' (' + rec.note + ')' : '')));
            console.log('evidence: ' + out);
            return 1;
        }
        const postReason = checkIdentity();
        if (postReason) {
            rec.note = (rec.note ? rec.note + '; ' : '') + postReason;
            return rejectIdentity(postReason, step.id, i + 1);
        }
        save();
    }
    ev.ok = true;
    ev.exactRevisionAccepted = !dirty && !ev.integrityError;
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

/* ---- --bump: the version step ---- */

type PublishMod = typeof import('./publish-snapshot');
const HISTORY_BADGES = 'LMexpress/engine/core/stats/history-badges.ts';
const HISTORY_BADGES_JS = 'LMexpress/engine/core/stats/history-badges.js';
const PLAY = 'play.html';
const BUMP_STEPS: readonly Step[] = [
    { id: 'build-typescript', argv: ['node', 'developers/tools/build-typescript.js', '--write'], unset: [], blocked: null,
        what: 'regenerates history-badges.js (and the generated-file hash ledger) from the new literal' },
    { id: 'build-public-versions', argv: ['node', 'developers/website/build-public-versions.cjs'], unset: [], blocked: null,
        what: 'the content versions of the public pages' }
];
/* `window.OgVer = <number>;`, as release-identity reads it */
const OGVER = /(window\.OgVer\s*=\s*)(\d+(?:\.\d+)?)(\s*;)/g;
/* a www.legendmod.ml URL and its ?v= (release-identity's SITE_URL); the version is the end of the match */
const SITE_URL = /(?:https?:)?\/\/(?:www\.)?legendmod\.ml\/([^"'\s?#<>()]+)\?v=([^"'&#\s<>()]+)/gi;
const HASH = /^[0-9a-f]{12}$/;

interface BumpTexts { badgesTs: string; badgesJs: string; play: string }
interface BumpPlan {
    errors: string[];
    /* the literal of history-badges.ts before the bump, and the version asked for */
    current: string;
    version: string;
    /* the ?v= of the old and the new version as the runtime writes them (String(OgVer)) */
    oldQuery: string;
    newQuery: string;
    /* the 1-based line of the literal, and whether it changes */
    literalLine: number;
    literalChanged: boolean;
    /* play.html: the refs rewritten, and the refs at the new ?v= already */
    refs: number;
    already: number;
    /* history-badges.js does not carry the new version yet: build-typescript.js --write runs */
    buildNeeded: boolean;
    noop: boolean;
    /* the new texts */
    badgesTs: string;
    play: string;
}
interface BumpOptions { root?: string; dry?: boolean; env?: NodeJS.ProcessEnv }

const lineAt = (text: string, index: number): number => text.slice(0, index).split('\n').length;
const runtimeQuery = (v: string): string => String(Number(v));
const sha256 = (bytes: Buffer): string => crypto.createHash('sha256').update(bytes).digest('hex');

/* what --bump <version> changes, from the texts of history-badges.ts/.js and play.html; reads and writes nothing */
function planBump(texts: BumpTexts, version: string): BumpPlan {
    const plan: BumpPlan = {
        errors: [], current: '', version, oldQuery: '', newQuery: '', literalLine: 0, literalChanged: false,
        refs: 0, already: 0, buildNeeded: false, noop: false, badgesTs: texts.badgesTs, play: texts.play
    };
    if (!/^\d+(?:\.\d+)?$/.test(version)) {
        plan.errors.push('--bump needs a version number such as 3.710, not "' + version + '"');
        return plan;
    }
    const literals = [...texts.badgesTs.matchAll(OGVER)], jsLiterals = [...texts.badgesJs.matchAll(OGVER)];
    const lit = literals[0], jsLit = jsLiterals[0];
    if (literals.length !== 1 || !lit) plan.errors.push(HISTORY_BADGES + ': expected one `window.OgVer = <number>;`, found ' + literals.length);
    if (jsLiterals.length !== 1 || !jsLit) plan.errors.push(HISTORY_BADGES_JS + ': expected one `window.OgVer = <number>;`, found ' + jsLiterals.length);
    if (!lit || !jsLit || plan.errors.length) return plan;
    const current = lit[2] || '', litAt = lit.index || 0;
    plan.current = current;
    plan.literalLine = lineAt(texts.badgesTs, litAt);
    if (Number(version) < Number(current)) {
        plan.errors.push('refused: ' + version + ' is below the current OgVer ' + current + ' (' + HISTORY_BADGES + ':' + plan.literalLine +
            '); a version never decreases (LMEvents @minVersion compares numbers)');
        return plan;
    }
    /* the current version again rewrites nothing: it only finishes a build that did not run */
    plan.literalChanged = Number(version) !== Number(current);
    plan.oldQuery = runtimeQuery(current);
    plan.newQuery = runtimeQuery(version);
    if (plan.literalChanged) {
        const at = litAt + (lit[1] || '').length;
        plan.badgesTs = texts.badgesTs.slice(0, at) + version + texts.badgesTs.slice(at + current.length);
    }
    let out = '', last = 0;
    for (const m of texts.play.matchAll(SITE_URL)) {
        const v = m[2] || '', end = (m.index || 0) + m[0].length;
        if (HASH.test(v)) continue;
        if (v === plan.newQuery) { plan.already++; continue; }
        if (plan.literalChanged && v === plan.oldQuery) {
            out += texts.play.slice(last, end - v.length) + plan.newQuery;
            last = end;
            plan.refs++;
            continue;
        }
        plan.errors.push(PLAY + ':' + lineAt(texts.play, m.index || 0) + ': ' + (m[1] || '') + '?v=' + v + ' is neither the current ?v=' +
            plan.oldQuery + ' nor the new ?v=' + plan.newQuery + ' (node developers/tests/release-identity.js lists them; fix them first)');
    }
    plan.play = out + texts.play.slice(last);
    if (plan.refs + plan.already === 0) plan.errors.push(PLAY + ': no www.legendmod.ml URL with a release ?v= found');
    plan.buildNeeded = plan.literalChanged || Number(jsLit[2]) !== Number(version);
    plan.noop = !plan.literalChanged && plan.refs === 0 && !plan.buildNeeded;
    return plan;
}

function bump(version: string, opts: BumpOptions = {}): number {
    const root = opts.root || ROOT, env = opts.env || process.env;
    const file = (rel: string): string => path.join(root, rel);
    let raw: { badgesTs: Buffer; badgesJs: Buffer; play: Buffer };
    try {
        raw = { badgesTs: fs.readFileSync(file(HISTORY_BADGES)), badgesJs: fs.readFileSync(file(HISTORY_BADGES_JS)), play: fs.readFileSync(file(PLAY)) };
    } catch (e) {
        console.error('release.js --bump: ' + (e instanceof Error ? e.message : String(e)));
        return 1;
    }
    const plan = planBump({ badgesTs: raw.badgesTs.toString('utf8'), badgesJs: raw.badgesJs.toString('utf8'), play: raw.play.toString('utf8') }, version);
    if (plan.errors.length) {
        for (const e of plan.errors) console.error(e);
        console.error('release.js --bump ' + version + ': nothing written');
        return 1;
    }
    const title = 'Version ' + version;
    if (plan.noop) {
        console.log('release bump: OgVer is ' + plan.current + ' already; history-badges.js and the ' + plan.already +
            ' play.html refs carry ?v=' + plan.newQuery + ': nothing to do (no-op, nothing written)');
        console.log('commit title: ' + title);
        return 0;
    }
    const steps = BUMP_STEPS.filter(s => plan.buildNeeded || s.id !== 'build-typescript');
    console.log('release bump' + (opts.dry ? ' (dry run: nothing is written or run)' : '') + ': OgVer ' + plan.current + ' -> ' + version +
        ' (?v=' + plan.oldQuery + ' -> ?v=' + plan.newQuery + ')');
    console.log('  ' + HISTORY_BADGES + ': ' + (plan.literalChanged ? '1 literal (line ' + plan.literalLine + ')' : '0 literals (' + plan.current + ' already)'));
    console.log('  ' + PLAY + ': ' + plan.refs + ' refs ?v=' + plan.oldQuery + ' -> ?v=' + plan.newQuery + ' (' + plan.already + ' at ?v=' + plan.newQuery + ' already)');
    for (const s of steps) console.log('  then ' + commandText(s) + ': ' + s.what);
    if (opts.dry) {
        console.log('commit title: ' + title);
        return 0;
    }
    if (plan.literalChanged || plan.refs) {
        /* staged next to the targets, checked against the bytes read above, then renamed */
        const publication: PublishMod = require('./publish-snapshot');
        const before = new Map<string, string | null>([[file(HISTORY_BADGES), sha256(raw.badgesTs)], [file(PLAY), sha256(raw.play)]]);
        try {
            publication.publishSnapshot(root, [{ output: HISTORY_BADGES, bytes: plan.badgesTs }, { output: PLAY, bytes: plan.play }], before);
        } catch (e) {
            console.error('release.js --bump: ' + (e instanceof Error ? e.message : String(e)));
            return 1;
        }
    }
    for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        if (!step) continue;
        console.log('\n== release bump ' + (i + 1) + '/' + steps.length + ': ' + commandText(step));
        const rec = runStep(root, step, i + 1, env);
        if (rec.status !== 'passed') {
            /* a rerun of --bump repeats only a build-typescript that did not finish (it sees history-badges.js);
             * after that it is a no-op, so a later step is named for a rerun by hand */
            const rest = step.id === 'build-typescript' ? 'node developers/tools/release.js --bump ' + version
                : steps.slice(i).map(commandText).join(', then ');
            console.error('\nrelease bump FAILED at ' + step.id + ': ' + (rec.note || 'exit ' + rec.exitCode) +
                '. The literal and play.html are written: fix the failure, then run ' + rest + ' to finish');
            return 1;
        }
    }
    console.log('\nrelease bump done: OgVer ' + version + ', ' + (plan.literalChanged ? 1 : 0) + ' literal, ' + plan.refs +
        ' play.html refs; nothing is committed');
    console.log('commit title: ' + title);
    console.log('next: node developers/tests/release-identity.js, review the diff, commit it with that title, then ' +
        'node developers/tools/release.js --changelog (developers/RELEASE.md)');
    return 0;
}

const USAGE = 'usage: node developers/tools/release.js --gate [--dry] | --changelog [--dry] | --bump <version> [--dry]';
function main(argv: readonly string[]): number {
    const modes: string[] = [], bad: string[] = [];
    let dry = false, version = '';
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i] || '';
        if (a === '--dry') dry = true;
        else if (a === '--gate' || a === '--changelog') modes.push(a);
        else if (a === '--bump') {
            modes.push(a);
            const v = argv[i + 1];
            if (v === undefined || v.startsWith('--')) bad.push('--bump (without a version)');
            else { version = v; i++; }
        } else bad.push(a);
    }
    if (bad.length || modes.length !== 1) {
        console.error((bad.length ? 'unknown argument ' + bad.join(' ') + '\n' : '') + USAGE);
        return 1;
    }
    if (modes[0] === '--bump') return bump(version, { dry });
    return modes[0] === '--gate' ? gate({ dry }) : changelog({ dry });
}

const api = { STEPS, CHANGELOG, BUMP_STEPS, commandText, gate, changelog, planBump, bump, main };
Object.assign(module.exports, api);
if (require.main === module) process.exitCode = main(process.argv.slice(2));
export = api;
