#!/usr/bin/env node
/* Local git hooks of Legend Mod (opt-in; nothing installs them by itself). developers/hooks/commit-msg and
 * developers/hooks/pre-commit are thin sh wrappers that run this file next to them; it checks the repository
 * git runs the hook in (the working directory's top level).
 *   node developers/tools/hooks.js install     sets the local core.hooksPath to developers/hooks
 *   node developers/tools/hooks.js uninstall   unsets it (only when it points at developers/hooks)
 *   node developers/tools/hooks.js status      prints installed / not installed / another hooks path
 * install, uninstall and status read or write only this repository's own config (git config --local);
 * the global and system config are never touched.
 *   commit-msg <file>: rejects Co-Authored-By and similar attribution trailers and assistant or tool
 *     attribution lines (AGENTS.md, Authorship), and a change to the window.OgVer literal unless the title
 *     is exactly 'Version <OgVer>' (the changelog releases a build from that title: changelog-releases.js).
 * install also defines the local merge driver "ours" (merge.ours.driver = true) that .gitattributes gives the
 * generated outputs (merge=ours): a merge, rebase or cherry-pick keeps our side of them instead of writing
 * conflict markers; uninstall removes it again.
 *   post-merge, post-rewrite (rebase; an amend is left alone): run the incremental build of the merged sources,
 *     build-node-typescript.js then build-typescript.js --write --changed ORIG_HEAD and build-core-bundle.js, then the
 *     affected knowledge indexes (KNOWLEDGE_REBUILDS), skipping unchanged generator inputs/outputs, and generated.js --base
 *     ORIG_HEAD; they only warn (git has already merged): a failed build or a stale output is printed with what
 *     to run, and the rewritten outputs are left to commit.
 *   pre-commit: `node --check` on the staged .js/.cjs/.mjs (their staged bytes), the classic TypeScript
 *     outputs of developers/typescript.sources.json whose source or output is staged against what
 *     build-typescript.js emits from the staged source, and
 *     generated.js --base HEAD (staged and unstaged changes since HEAD; it also runs the eol=lf attribute
 *     check).
 *   pre-push [--dry] [--full]: the local gate before a push, against the remote sha git gives on stdin (a new remote
 *     ref: its merge base with origin/master). Every pushed sha must be HEAD (the tools read the working tree).
 *     By default it runs only the fast essential gate so pushes stay quick: classic TypeScript output parity of
 *     the pushed range, deletion-guard.js <remote> HEAD, secrets.js, and repo-integrity.js when the push deletes
 *     files. Set LM_PREPUSH_FULL=1 (or pass --full) to also run generated.js --base <remote>, settings.js,
 *     typecheck.js, public-url-contract, loader-contract, release-identity and verify.js --changed --run --budget 30.
 *     --dry lists the steps and runs none. LM_PREPUSH_SKIP=<reason> skips it and appends the reason to
 *     lm-prepush-skips.log in the common git dir; git push --no-verify skips it with no log.
 * git commit --no-verify skips the commit hooks. */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import cp = require('node:child_process');
import crypto = require('node:crypto');
import os = require('node:os');
/* build-typescript.js is loaded only when a classic TypeScript pair is staged */
type ClassicBuilder = typeof import('./build-typescript');

const HOOKS_DIR = 'developers/hooks';
const HOOK_NAMES = ['commit-msg', 'pre-commit', 'pre-push', 'post-merge', 'post-rewrite'];
/* the merge driver of the generated outputs in .gitattributes (merge=ours): keeps our side, never conflict markers */
const MERGE_DRIVER = { key: 'merge.ours.driver', value: 'true', nameKey: 'merge.ours.name', name: 'keep our side of a generated output (developers/tools/hooks.js; the build writes it again)' };
/* the whole-file knowledge indexes that also resolve merge=ours (generated.js checks the set) and that the
   post-merge / post-rewrite build writes again after the TypeScript outputs, in this order: the source index
   with build-typescript.js --write (run: null), the project pages with build-public-versions.cjs, and the
   repository index last, because it hashes every tracked file */
const KNOWLEDGE_REBUILDS: ReadonlyArray<{ output: string; run: readonly string[] | null }> = [
    { output: 'knowledge/source-index.json', run: null },
    { output: 'knowledge/ts-source-maps.json', run: null },
    { output: 'knowledge/project-pages.json', run: ['developers/website/build-public-versions.cjs'] },
    { output: 'knowledge/repository-index.json', run: ['developers/tools/build-typescript.js', '--write-repository-knowledge'] },
];
const MANIFEST = 'developers/typescript.sources.json';

interface GitResult { status: number | null; out: string; err: string }
function git(root: string, args: string[], input?: string): GitResult {
    const r = cp.spawnSync('git', args, { cwd: root, encoding: 'utf8', input: input ?? '', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'] });
    return { status: r.error ? null : r.status, out: r.stdout || '', err: (r.stderr || '') + (r.error ? r.error.message : '') };
}
function topLevel(cwd: string): string {
    const r = git(cwd, ['rev-parse', '--show-toplevel']);
    if (r.status !== 0) throw new Error('not inside a git working tree: ' + cwd);
    return path.resolve(r.out.trim());
}
/* the staged bytes of a path (null when it is not in the index) and its HEAD bytes */
function staged(root: string, rel: string): string | null {
    const r = git(root, ['show', ':' + rel]);
    return r.status === 0 ? r.out : null;
}
function atHead(root: string, rel: string): string | null {
    const r = git(root, ['show', 'HEAD:' + rel]);
    return r.status === 0 ? r.out : null;
}
function hasHead(root: string): boolean {
    return git(root, ['rev-parse', '-q', '--verify', 'HEAD^{commit}']).status === 0;
}
/* added, copied, modified or renamed paths of the index against HEAD (against the empty tree before the
   first commit); with pickaxe: only those whose added or removed lines contain that text */
function stagedPaths(root: string, pickaxe?: string): string[] {
    const args = ['diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR', '--no-renames'];
    if (pickaxe) args.push('-G' + pickaxe);
    const r = git(root, args);
    if (r.status !== 0) throw new Error('git diff --cached failed: ' + r.err.trim());
    return r.out.split('\0').filter(Boolean);
}

/* ---------- install, uninstall, status ---------- */

function localConfig(root: string, key: string): string | null {
    const r = git(root, ['config', '--local', '--get', key]);
    return r.status === 0 ? r.out.trim() : null;
}
function localHooksPath(root: string): string | null {
    return localConfig(root, 'core.hooksPath');
}
function isOurs(root: string, value: string | null): boolean {
    if (!value) return false;
    const norm = (p: string): string => path.resolve(root, p).replace(/[\\/]+$/, '').toLowerCase();
    return norm(value) === norm(HOOKS_DIR);
}
type HookState = 'installed' | 'not installed' | 'other';
function status(root: string): { state: HookState; value: string | null } {
    const value = localHooksPath(root);
    return { state: isOurs(root, value) ? 'installed' : value ? 'other' : 'not installed', value };
}
function install(root: string): number {
    const missing = HOOK_NAMES.filter((h) => !fs.existsSync(path.join(root, HOOKS_DIR, h)));
    if (missing.length) {
        console.error('FAIL ' + HOOKS_DIR + '/' + missing.join(', ') + ' missing in ' + root + ': not a Legend Mod checkout');
        return 1;
    }
    const s = status(root);
    if (s.state === 'other') {
        console.error('FAIL core.hooksPath is already ' + s.value + ' in this repository; unset it first (git config --local --unset core.hooksPath)');
        return 1;
    }
    const driver = localConfig(root, MERGE_DRIVER.key);
    if (driver !== null && driver !== MERGE_DRIVER.value) {
        console.error('FAIL ' + MERGE_DRIVER.key + ' is already "' + driver + '" in this repository; unset it first (git config --local --unset ' + MERGE_DRIVER.key + ')');
        return 1;
    }
    const r = git(root, ['config', '--local', 'core.hooksPath', HOOKS_DIR]);
    if (r.status !== 0) { console.error('FAIL git config --local core.hooksPath: ' + r.err.trim()); return 1; }
    const settings: Array<[string, string]> = [[MERGE_DRIVER.nameKey, MERGE_DRIVER.name], [MERGE_DRIVER.key, MERGE_DRIVER.value]];
    for (const [key, value] of settings) {
        const d = git(root, ['config', '--local', key, value]);
        if (d.status !== 0) { console.error('FAIL git config --local ' + key + ': ' + d.err.trim()); return 1; }
    }
    console.log('hooks installed: core.hooksPath = ' + HOOKS_DIR + ' (local config only; git commit --no-verify skips them)');
    console.log('merge driver installed: ' + MERGE_DRIVER.key + ' = ' + MERGE_DRIVER.value + ' (generated outputs keep our side in a merge; the post-merge build writes them again)');
    return 0;
}
/* removes the merge driver when it is the one install sets */
function uninstallDriver(root: string): number {
    if (localConfig(root, MERGE_DRIVER.key) !== MERGE_DRIVER.value || localConfig(root, MERGE_DRIVER.nameKey) !== MERGE_DRIVER.name) return 0;
    const r = git(root, ['config', '--local', '--remove-section', 'merge.ours']);
    if (r.status !== 0) { console.error('FAIL git config --local --remove-section merge.ours: ' + r.err.trim()); return 1; }
    console.log('merge driver uninstalled: generated outputs merge as text again');
    return 0;
}
function uninstall(root: string): number {
    const s = status(root);
    if (uninstallDriver(root) !== 0) return 1;
    if (s.state === 'not installed') { console.log('hooks not installed: nothing to do'); return 0; }
    if (s.state === 'other') { console.log('core.hooksPath is ' + s.value + ', not ' + HOOKS_DIR + ': left as it is'); return 0; }
    const r = git(root, ['config', '--local', '--unset', 'core.hooksPath']);
    if (r.status !== 0) { console.error('FAIL git config --local --unset core.hooksPath: ' + r.err.trim()); return 1; }
    console.log('hooks uninstalled: local core.hooksPath unset');
    return 0;
}
function printStatus(root: string): number {
    const s = status(root);
    if (s.state === 'installed') console.log('hooks: installed (core.hooksPath = ' + s.value + ')');
    else if (s.state === 'other') console.log('hooks: not installed (core.hooksPath = ' + s.value + ', another hooks folder)');
    else console.log('hooks: not installed (node developers/tools/hooks.js install)');
    const driver = localConfig(root, MERGE_DRIVER.key);
    console.log(driver === MERGE_DRIVER.value ? 'merge driver: installed (' + MERGE_DRIVER.key + ' = ' + driver + ')'
        : 'merge driver: not installed (' + (driver === null ? 'generated outputs merge as text' : MERGE_DRIVER.key + ' = ' + driver) + ')');
    return 0;
}

/* ---------- commit-msg ---------- */

/* attribution trailers (Signed-off-by stays allowed) */
const ATTRIBUTION_TRAILER = /^\s*(co-authored-by|co-developed-by|assisted-by|generated-by|ai-assisted-by)\s*:/i;
/* a line that is only an attribution: "Generated with [Some Tool](https://...)", "Created by Some Tool" */
const ATTRIBUTION_LINE = /^[^A-Za-z0-9]*(generated|created|written|authored|co-authored|assisted|produced)\s+(with|by|using)\s+(\[[^\]]*\]\([^)]*\)|\S+)(\s+\S+){0,3}\s*$/i;
const ASSISTANT_PHRASE = /\b(AI|LLM)[- ](assistant|agent|generated|assisted|written|authored|tool)\b/i;
const OGVER_LITERAL = /^\s*window\.OgVer\s*=\s*(['"]?)([0-9][0-9.]*)\1\s*;?/m;

/* the message as git keeps it: comment lines and everything below the scissors line dropped */
function messageLines(text: string, commentChar: string): string[] {
    const out: string[] = [];
    for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
        if (raw === commentChar + ' ------------------------ >8 ------------------------') break;
        if (raw.startsWith(commentChar)) continue;
        out.push(raw);
    }
    return out;
}
function commentCharOf(root: string): string {
    const r = git(root, ['config', '--get', 'core.commentChar']);
    const c = r.status === 0 ? r.out.trim() : '';
    return c && c !== 'auto' ? c : '#';
}
interface OgVerChange { files: string[]; from: string[]; to: string[] }
/* the window.OgVer literal of the staged files against HEAD: null when its value does not change (also when
   it only moves to another file) */
function ogVerChange(root: string): OgVerChange | null {
    const head = hasHead(root);
    const files: string[] = [], from = new Set<string>(), to = new Set<string>();
    for (const rel of stagedPaths(root, 'OgVer')) {
        if (!/\.(?:[cm]?[jt]s|html?)$/i.test(rel)) continue;
        const valueOf = (text: string | null): string | null => { const m = text === null ? null : OGVER_LITERAL.exec(text); return m ? m[2]! : null; };
        const before = head ? valueOf(atHead(root, rel)) : null;
        const after = valueOf(staged(root, rel));
        if (before === after) continue;
        files.push(rel);
        if (before !== null) from.add(before);
        if (after !== null) to.add(after);
    }
    if (!files.length) return null;
    if (from.size === to.size && [...to].every((v) => from.has(v))) return null;
    return { files, from: [...from], to: [...to] };
}
function commitMsg(root: string, file: string): number {
    const text = fs.readFileSync(path.resolve(file), 'utf8');
    const lines = messageLines(text, commentCharOf(root));
    const problems: string[] = [];
    lines.forEach((l, i) => {
        if (ATTRIBUTION_TRAILER.test(l)) problems.push('line ' + (i + 1) + ': attribution trailer "' + l.trim() + '"');
        else if (ATTRIBUTION_LINE.test(l) || ASSISTANT_PHRASE.test(l)) problems.push('line ' + (i + 1) + ': attribution line "' + l.trim() + '"');
    });
    if (problems.length) problems.push('Commits carry no co-author lines and name no coding assistant or tool (AGENTS.md, Authorship).');
    const title = (lines.find((l) => l.trim() !== '') || '').trim();
    /* a merge brings OgVer changes of the other branch: their own commits carried the title */
    const merging = git(root, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']).status === 0;
    const og = merging ? null : ogVerChange(root);
    if (og) {
        const want = og.to.length === 1 ? 'Version ' + og.to[0] : null;
        if (!want) {
            problems.push('window.OgVer changes (' + og.files.join(', ') + ') to ' + (og.to.length ? og.to.join(' and ') : 'nothing') +
                ': keep one literal value in every file');
        } else if (title !== want) {
            problems.push('window.OgVer changes from ' + (og.from.join(', ') || 'none') + ' to ' + og.to[0] + ' (' + og.files.join(', ') + ')' +
                ': the title must be exactly "' + want + '" (changelog-releases.js releases a build from it); title: "' + title + '"');
        }
    }
    if (!problems.length) return 0;
    console.error('commit-msg: commit refused');
    for (const p of problems) console.error('FAIL ' + p);
    return 1;
}

/* ---------- pre-commit ---------- */

interface StepResult { name: string; ok: boolean; ms: number; out: string; skipped?: string }
function runNode(root: string, args: string[], input?: string): Promise<{ status: number | null; out: string; ms: number }> {
    const t = Date.now();
    return new Promise((resolve) => {
        /* git exports GIT_DIR (and GIT_WORK_TREE) to a hook; in a worktree it names this repository's
         * worktree git dir, so a step that runs git in another checkout (public-url-contract's sibling
         * repositories) read this one instead. The steps run in root, where git finds it unaided. */
        const env = Object.assign({}, process.env);
        delete env['GIT_DIR'];
        delete env['GIT_WORK_TREE'];
        const child = cp.spawn(process.execPath, args, { cwd: root, env, stdio: ['pipe', 'pipe', 'pipe'] });
        let out = '';
        child.stdout.on('data', (d: Buffer) => { out += d.toString('utf8'); });
        child.stderr.on('data', (d: Buffer) => { out += d.toString('utf8'); });
        child.on('error', (e: Error) => resolve({ status: null, out: out + e.message, ms: Date.now() - t }));
        child.on('close', (code: number | null) => resolve({ status: code, out, ms: Date.now() - t }));
        child.stdin.on('error', () => { /* a process that exits before reading its input */ });
        child.stdin.end(input ?? '');
    });
}
async function pool<T, R>(items: readonly T[], width: number, fn: (item: T) => Promise<R>): Promise<R[]> {
    const results: R[] = new Array<R>(items.length);
    let next = 0;
    const worker = async (): Promise<void> => {
        while (next < items.length) { const i = next++; results[i] = await fn(items[i]!); }
    };
    await Promise.all(Array.from({ length: Math.min(width, items.length) }, worker));
    return results;
}

/* node --check on the staged bytes: the file itself when the working tree holds the same bytes (its package
   type applies), else the staged text through stdin */
async function syntaxStep(root: string, files: string[]): Promise<StepResult> {
    const t = Date.now();
    const scripts = files.filter((f) => /\.(?:c|m)?js$/i.test(f));
    const failures: string[] = [];
    await pool(scripts, 8, async (rel) => {
        const text = staged(root, rel);
        if (text === null) return;
        const full = path.join(root, rel);
        const same = fs.existsSync(full) && fs.readFileSync(full, 'utf8') === text;
        const args = same ? ['--check', full] : ['--check', ...(/\.mjs$/i.test(rel) ? ['--input-type=module'] : []), '-'];
        const r = await runNode(root, args, same ? '' : text);
        if (r.status !== 0) failures.push(rel + '\n' + r.out.trim().split('\n').slice(0, 6).map((l) => '       ' + l).join('\n'));
    });
    return { name: 'node --check of ' + scripts.length + ' staged script(s)', ok: failures.length === 0, ms: Date.now() - t, out: failures.join('\n') };
}

/* the classic TypeScript pairs with a changed source or output: the output equals what build-typescript.js
   emits from the source, both read by `read` (pre-commit: the staged bytes; pre-push: the pushed commit). An
   output whose bytes before the change (`before`: HEAD, or the remote sha) are not the plain emission of its
   source then (a composed output: loader regions, vendor bytes) is left to generated.js. */
type Reader = (rel: string) => string | null;
interface PairScope { what: string; read: Reader; before: Reader }
function classicPairStep(root: string, files: string[], scope?: PairScope): StepResult {
    const t = Date.now();
    const sc: PairScope = scope || { what: 'staged', read: (rel) => staged(root, rel), before: (rel) => atHead(root, rel) };
    const name = sc.what + ' classic TypeScript outputs equal build-typescript.js emission';
    const manifestText = sc.read(MANIFEST);
    if (manifestText === null) return { name, ok: true, ms: 0, out: '', skipped: MANIFEST + ' is not in this repository' };
    let rows: Array<{ source: string; output: string }>;
    try {
        rows = (JSON.parse(manifestText) as { sources: Array<{ source: string; output: string }> }).sources || [];
    } catch (e: unknown) {
        return { name, ok: false, ms: Date.now() - t, out: MANIFEST + ': ' + (e instanceof Error ? e.message : String(e)) };
    }
    const set = new Set(files);
    const touched = rows.filter((r) => r && typeof r.source === 'string' && typeof r.output === 'string' && (set.has(r.source) || set.has(r.output)));
    if (!touched.length) return { name, ok: true, ms: Date.now() - t, out: '', skipped: 'no ' + sc.what + ' pair' };
    const failures: string[] = [];
    let composed = 0;
    try {
        const bt = require('./build-typescript') as ClassicBuilder;
        const ts = bt.loadCompiler();
        const emit = (row: { source: string; output: string }, src: string): string => bt.emitArtifact(row, src, bt.compileClassic(ts, src, row.source));
        for (const row of touched) {
            const src = sc.read(row.source), out = sc.read(row.output);
            if (src === null || out === null) continue; /* a missing half: generated.js reports it */
            let expected: string;
            try { expected = emit(row, src); } catch (e: unknown) {
                failures.push(row.source + ': ' + (e instanceof Error ? e.message.split('\n')[0] : String(e)));
                continue;
            }
            if (expected === out) continue;
            const headSrc = sc.before(row.source), headOut = sc.before(row.output);
            let plain = false;
            if (headSrc !== null && headOut !== null) { try { plain = emit(row, headSrc) === headOut; } catch (_) { plain = false; } }
            if (headSrc !== null && headOut !== null && !plain) { composed++; continue; }
            failures.push(row.output + ' is not what build-typescript.js writes from the ' + sc.what + ' ' + row.source +
                (set.has(row.source) ? '' : ' (hand edit of a generated file?)') +
                ': edit the .ts, run node developers/tools/build-typescript.js --write and stage both');
        }
    } catch (e: unknown) {
        failures.push((e instanceof Error ? e.message.split('\n')[0] : String(e)) + ' (cd developers && npm ci)');
    }
    return { name: name + ' (' + touched.length + ' pair(s)' + (composed ? ', ' + composed + ' composed left to generated.js' : '') + ')',
        ok: failures.length === 0, ms: Date.now() - t, out: failures.join('\n') };
}

async function toolStep(root: string, name: string, script: string, args: string[]): Promise<StepResult> {
    if (!fs.existsSync(path.join(root, script))) return { name, ok: true, ms: 0, out: '', skipped: script + ' is not in this repository' };
    const r = await runNode(root, [path.join(root, script), ...args]);
    return { name, ok: r.status === 0, ms: r.ms, out: r.out.split('\n').filter((l) => /^(?:FAIL|STALE)\b/.test(l)).join('\n') || r.out.trim().split('\n').slice(-8).join('\n') };
}

function report(r: StepResult): void {
    if (r.skipped) { console.log('-    ' + r.name + ': skipped, ' + r.skipped); return; }
    console.log((r.ok ? 'ok   ' : 'FAIL ') + r.name + ' (' + r.ms + ' ms)');
    if (!r.ok && r.out) console.log(r.out.split('\n').map((l) => '       ' + l.trim()).join('\n'));
}
/* LM-BUILD-R03: review shared verification infrastructure, not routine feature/tests.
 * Local owner-approval tripwire, not an authorization boundary against the same account. */
const WORKFLOW_POLICY = 'developers/performance-budget.json';
const WORKFLOW_APPROVAL = 'LM_WORKFLOW_APPROVAL';
interface WorkflowChange { path: string; raw: string; status: string }
function workflowChanges(root: string, args: string[]): WorkflowChange[] {
    const r = git(root, ['diff', '--raw', '--no-abbrev', '--no-renames', '--no-ext-diff', '-z', ...args, '--']);
    if (r.status !== 0) throw Error('cannot determine verification workflow changes: ' + r.err.trim());
    const parts = r.out.split('\0');
    const changes: WorkflowChange[] = [];
    for (let i = 0; i + 1 < parts.length; i += 2) {
        const raw = parts[i]!, rel = parts[i + 1]!;
        const m = /^:[0-7]{6} [0-7]{6} [0-9a-f]+ [0-9a-f]+ ([A-Z])$/.exec(raw);
        if (!m || !rel) throw Error('invalid Git raw change record');
        changes.push({ path: rel, raw, status: m[1]! });
    }
    if (parts[parts.length - 1] !== '' || parts.length !== changes.length * 2 + 1)
        throw Error('incomplete Git raw change records');
    return changes;
}
function protectedWorkflowPath(rel: string): boolean {
    return /^(?:AGENTS\.md|CLAUDE\.md|\.gitattributes|\.gitignore|\.claude\/(?:CLAUDE\.md|settings\.json)|\.github\/workflows\/.+|developers\/(?:performance-budget\.json|DEVELOPMENT_WORKFLOW\.md|hooks\/.+|package(?:-lock)?\.json|tools\/(?:hooks|build-typescript|build-node-typescript|typecheck|verify|build-core-bundle|release|gen-settings-types)\.[jt]s|audit\/(?:inventory|deletion-guard)\.[jt]s|tests\/(?:generated|run)\.[jt]s|tests\/lib\/(?:generated-plan|known-failures|test-entrypoints|run-report)\.[jt]s|tests\/fixtures\/known-failures\.json))$/.test(rel);
}
/* A registry may grow with the feature, but not silently change existing verification
 * semantics. Permit inventory-only additions/deletions that match actual Git changes. */
function registryChangeRequiresReview(change: WorkflowChange, changes: readonly WorkflowChange[], before: Reader, after: Reader): boolean {
    const rel = change.path;
    const config = /^developers\/tsconfig\.[^/]+\.json$/.test(rel);
    const generators = rel === 'developers/tests/fixtures/generated.json';
    const features = rel === 'developers/tests/fixtures/features.json';
    const manifest = rel === 'developers/typescript.sources.json';
    if (!config && !generators && !features && !manifest) return false;
    const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
    const object = (v: unknown): Record<string, unknown> => {
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('expected object');
        return v as Record<string, unknown>;
    };
    const list = (v: unknown): string[] => {
        if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) throw Error('expected string list');
        return v as string[];
    };
    const without = (v: Record<string, unknown>, keys: string[]): Record<string, unknown> =>
        Object.fromEntries(Object.entries(v).filter(([k]) => !keys.includes(k)));
    const added = new Set(changes.filter(c => c.status === 'A').map(c => c.path));
    const deleted = new Set(changes.filter(c => c.status === 'D').map(c => c.path));
    const inventory = (a: unknown, b: unknown, prefix: string): boolean => {
        const left = list(a), right = list(b);
        const tracked = (v: string, set: Set<string>): boolean =>
            !/[*?[\]{}]/.test(v) && set.has(path.posix.normalize(prefix + v));
        const keptLeft = left.filter(x => right.includes(x)), keptRight = right.filter(x => left.includes(x));
        return same(keptLeft, keptRight) && left.filter(x => !right.includes(x)).every(x => tracked(x, deleted)) &&
            right.filter(x => !left.includes(x)).every(x => tracked(x, added));
    };
    const append = (a: unknown, b: unknown): boolean => {
        const left = list(a ?? []), right = list(b ?? []);
        return same(left, right.filter(x => left.includes(x))) &&
            right.filter(x => !left.includes(x)).every(x => !/^(?:\*|developers\/\*|LMexpress\/\*)/.test(x));
    };
    try {
        const old = before(rel), next = after(rel);
        if (old === null || next === null) return true;
        const a = object(JSON.parse(old)), b = object(JSON.parse(next));
        if (config) return !same(without(a, ['files']), without(b, ['files'])) || !inventory(a['files'], b['files'], 'developers/');
        if (manifest) {
            if (!same(without(a, ['sources']), without(b, ['sources']))) return true;
            const rows = (v: unknown): Map<string, Record<string, unknown>> => {
                if (!Array.isArray(v)) throw Error('expected sources array');
                const result = new Map<string, Record<string, unknown>>();
                for (const raw of v) {
                    const row = object(raw), source = row['source'];
                    if (typeof source !== 'string' || typeof row['output'] !== 'string' || result.has(source)) throw Error('invalid source row');
                    result.set(source, row);
                }
                return result;
            };
            const left = rows(a['sources']), right = rows(b['sources']);
            for (const [source, row] of left) {
                if (right.has(source) ? !same(row, right.get(source)) : !deleted.has(source)) return true;
            }
            for (const source of right.keys()) if (!left.has(source) && !added.has(source)) return true;
            return !same([...left.keys()].filter(k => right.has(k)), [...right.keys()].filter(k => left.has(k)));
        }
        if (generators) {
            if (!same(without(a, ['generators']), without(b, ['generators']))) return true;
            const left = a['generators'], right = b['generators'];
            if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return true;
            return left.some((raw, i) => {
                const x = object(raw), y = object(right[i]);
                return !same(without(x, ['inputs', 'outputs']), without(y, ['inputs', 'outputs'])) ||
                    !inventory(x['inputs'], y['inputs'], '') || !inventory(x['outputs'], y['outputs'], '');
            });
        }
        // New focused test/path associations are allowed; moving/removing coverage or
        // altering architecture-wide selection, release-only classification or runner options is not.
        if (!same(without(a, ['features']), without(b, ['features']))) return true;
        const left = object(a['features']), right = object(b['features']);
        if (Object.keys(left).some(k => !(k in right))) return true;
        const fields = ['paths', 'tests', 'chrome', 'probes'];
        for (const [k, raw] of Object.entries(right)) {
            const y = object(raw);
            if (!(k in left)) {
                if (Object.keys(without(y, fields)).length || fields.some(f => !append([], y[f]))) return true;
                continue;
            }
            const x = object(left[k]);
            if (k === 'architecture' || k === 'types') { if (!same(x, y)) return true; continue; }
            if (!same(without(x, fields), without(y, fields)) || fields.some(f => !append(x[f], y[f]))) return true;
        }
        return false;
    } catch (_) { return true; }
}
function workflowReview(root: string, changes: readonly WorkflowChange[], base: string,
    before: Reader, after: Reader): { fingerprint: string; paths: string[] } | null {
    const relevant = changes.filter(c => protectedWorkflowPath(c.path) || registryChangeRequiresReview(c, changes, before, after));
    if (!relevant.length) return null;
    // Legacy fixtures have no policy. Introduction and removal are themselves protected.
    if (!relevant.some(c => c.path === WORKFLOW_POLICY) &&
        git(root, ['cat-file', '-e', base + ':' + WORKFLOW_POLICY]).status !== 0) return null;
    const ordered = [...relevant].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
    const fingerprint = crypto.createHash('sha256').update(JSON.stringify(ordered.map(c => [c.raw, c.path]))).digest('hex');
    return { fingerprint, paths: ordered.map(c => c.path) };
}
function workflowGate(review: ReturnType<typeof workflowReview>): boolean {
    if (!review) return true;
    if (process.env[WORKFLOW_APPROVAL] === review.fingerprint) {
        console.log('ok   LM-BUILD-R03 owner-reviewed workflow change ' + review.fingerprint.slice(0, 12));
        return true;
    }
    console.error('FAIL LM-BUILD-R03: protected development workflow changes require explicit owner review: ' +
        review.paths.join(', ') + '\nReview fingerprint: ' + review.fingerprint +
        '\nStop and request owner approval for this exact change. See developers/DEVELOPMENT_WORKFLOW.md. Do not retry or bypass the gate.');
    return false;
}
function committedReader(root: string, rev: string): Reader {
    return rel => {
        const r = git(root, ['show', rev + ':' + rel]);
        return r.status === 0 ? r.out : null;
    };
}
function printWorkflowReview(root: string, args: string[]): number {
    let review: ReturnType<typeof workflowReview>;
    if (args.length === 0 || (args.length === 1 && args[0] === '--staged')) {
        review = workflowReview(root, workflowChanges(root, ['--cached']), 'HEAD', rel => atHead(root, rel), rel => staged(root, rel));
    } else if (args.length === 2 && args[0] === '--base') {
        const r = git(root, ['rev-parse', '--verify', '--end-of-options', args[1]! + '^{commit}']);
        if (r.status !== 0) throw Error('workflow-review: invalid base');
        const base = r.out.trim();
        review = workflowReview(root, workflowChanges(root, [base, 'HEAD']), base, committedReader(root, base), committedReader(root, 'HEAD'));
    } else throw Error('workflow-review: use --staged or --base <ref>');
    if (!review) console.log('workflow-review: no protected changes');
    else console.log('workflow-review: ' + review.paths.join(', ') + '\nReview fingerprint: ' + review.fingerprint);
    return 0;
}

/* Explicit benchmark comparison only; never run it during a routine commit. */
function reviewPerformance(root: string, file: string): number {
    interface SampleSet { context: Record<string, unknown>; samples: Record<string, number[]> }
    interface ApprovedReference extends SampleSet { commit: string }
    interface Report { benchmark?: string; reference?: SampleSet; candidate: SampleSet }
    const policy = JSON.parse(fs.readFileSync(path.join(root, WORKFLOW_POLICY), 'utf8')) as {
        warningIncreasePercent: number; regressionIncreasePercent: number; minimumSamples: number;
        approvedBenchmarks?: Record<string, ApprovedReference>;
    };
    if (!Number.isInteger(policy.minimumSamples) || policy.minimumSamples < 3 ||
        !Number.isFinite(policy.warningIncreasePercent) || policy.warningIncreasePercent < 0 ||
        !Number.isFinite(policy.regressionIncreasePercent) || policy.regressionIncreasePercent < policy.warningIncreasePercent)
        throw Error('performance-review: invalid policy');
    const report = JSON.parse(fs.readFileSync(path.resolve(root, file), 'utf8')) as Report;
    if (!report.candidate) throw Error('performance-review: candidate required');
    const next = report.candidate;
    let ref = report.reference;
    const contextKeys = ['machine', 'node', 'typescript', 'fixture', 'cache', 'concurrency', 'command'];
    const context = (s: SampleSet): string => JSON.stringify(contextKeys.map(k => {
        const v = s.context?.[k];
        if (typeof v !== 'string' || !v.trim()) throw Error('performance-review: missing context ' + k);
        return v;
    }));
    const approved = policy.approvedBenchmarks || {};
    const entries = Object.entries(approved);
    if (report.benchmark !== undefined) {
        const fixed = typeof report.benchmark === 'string' && Object.hasOwn(approved, report.benchmark) ? approved[report.benchmark] : undefined;
        if (!fixed || typeof fixed.commit !== 'string' || !/^[0-9a-f]{40,64}$/.test(fixed.commit))
            throw Error('performance-review: unknown or invalid approved benchmark');
        if (ref && (context(ref) !== context(fixed) || JSON.stringify(ref.samples) !== JSON.stringify(fixed.samples)))
            throw Error('performance-review: reference differs from the fixed approved baseline');
        ref = fixed;
        console.log('Approved benchmark ' + report.benchmark + ' at ' + fixed.commit.slice(0, 12));
    } else {
        if (entries.some(([, fixed]) => context(fixed) === context(next)))
            throw Error('performance-review: this workload has an approved baseline; name it with the benchmark field');
        console.log('Ad hoc comparison: not an approved baseline');
    }
    if (!ref) throw Error('performance-review: reference required for ad hoc comparison');
    if (context(ref) !== context(next)) throw Error('performance-review: incomparable workloads or environment');
    const names = Object.keys(ref.samples || {}).sort();
    if (!names.length || JSON.stringify(names) !== JSON.stringify(Object.keys(next.samples || {}).sort()))
        throw Error('performance-review: matching nonempty component sets required');
    const median = (a: number[]): number => {
        if (!Array.isArray(a) || a.length < policy.minimumSamples || a.some(v => typeof v !== 'number' || !Number.isFinite(v) || v <= 0))
            throw Error('performance-review: each component requires at least ' + policy.minimumSamples + ' positive samples');
        const s = [...a].sort((a, b) => a - b);
        return s[Math.floor((s.length - 1) / 2)]! / 2 + s[Math.floor(s.length / 2)]! / 2;
    };
    let failed = false;
    for (const name of names) {
        const a = median(ref.samples[name]!), b = median(next.samples[name]!);
        const comparison = timingComparison([a], [b], policy.warningIncreasePercent, policy.regressionIncreasePercent);
        const delta = comparison.change, level = comparison.level;
        if (level === 'REGRESSION') failed = true;
        console.log(level + ' ' + name + ': median ' + a.toFixed(1) + ' -> ' + b.toFixed(1) +
            ' ms (' + delta.toFixed(1) + '%); max ' + Math.max(...ref.samples[name]!) + ' -> ' + Math.max(...next.samples[name]!) + ' ms');
    }
    return failed ? 1 : 0;
}

/* Observational timing only: never a correctness receipt, never skips a check.
 * Separate samples by declared workload, machine, Node, package lock and step plan.
 * Ordinary unclassified runs are diagnostic hints, not controlled benchmarks.
 * Files live under the shared Git directory, not in generated repository knowledge. */
interface WorkflowTiming { name: string; ms: number; skipped?: string }
interface TimingSample { at: string; total: number; steps: WorkflowTiming[]; input: string | null }
interface TimingAnchor { samples: number[] }
const timingHash = (s: string): string => crypto.createHash('sha256').update(s).digest('hex');
function medianTiming(values: readonly number[]): number {
    const s = [...values].sort((a, b) => a - b);
    return s[Math.floor((s.length - 1) / 2)]! / 2 + s[Math.floor(s.length / 2)]! / 2;
}
function timingProfile(root: string, operation: string, paths: readonly string[], steps: readonly WorkflowTiming[]): { key: string; label: string } {
    const label = (process.env['LM_PERFORMANCE_PROFILE'] || 'ordinary-unclassified').slice(0, 100);
    const sizes = new Map<string, number>();
    for (const p of paths) {
        const ext = path.extname(p).toLowerCase() || '(none)';
        sizes.set(ext, (sizes.get(ext) || 0) + 1);
    }
    const plan = steps.map(s => [s.name.replace(/\b[0-9a-f]{12,64}\b/g, '<ref>'), !!s.skipped]);
    const cpus = os.cpus(); const machine = [os.hostname(), os.platform(), os.arch(), cpus[0]?.model, cpus.length, os.totalmem()];
    const lock = path.join(root, 'developers/package-lock.json');
    const lockId = fs.existsSync(lock) ? timingHash(fs.readFileSync(lock, 'utf8')) : '';
    return { label, key: timingHash(JSON.stringify([1, operation, label, machine, process.version, lockId, [...sizes].sort(), plan])) };
}
const timingDirectories = new Map<string, string>();
function timingDirectory(root: string): string {
    const cached = timingDirectories.get(root);
    if (cached) return cached;
    const r = git(root, ['rev-parse', '--git-common-dir']);
    if (r.status !== 0 || !r.out.trim()) throw Error('cannot find common Git directory');
    const dir = path.join(path.resolve(root, r.out.trim()), 'lm-workflow-timings');
    timingDirectories.set(root, dir);
    return dir;
}
function pruneTimingHistory(dir: string, day: string): void {
    // At most once per UTC day; only this tool's old diagnostic logs, never anchors.
    const marker = path.join(dir, '.pruned-' + day);
    try { fs.writeFileSync(marker, '', { flag: 'wx' }); }
    catch (e: unknown) { if ((e as NodeJS.ErrnoException).code === 'EEXIST') return; throw e; }
    const cutoff = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    for (const name of fs.readdirSync(dir)) {
        const m = /^(?:[0-9a-f]{64}\.(\d{4}-\d{2}-\d{2})\.jsonl|test-(\d{4}-\d{2}-\d{2})-[0-9a-f-]+\.log|\.pruned-(\d{4}-\d{2}-\d{2}))$/.exec(name);
        const date = m && (m[1] || m[2] || m[3]);
        if (date && date < cutoff) {
            try { fs.unlinkSync(path.join(dir, name)); } catch (_) { /* another process or locked log */ }
        }
    }
}
function timingRows(file: string): TimingSample[] {
    try {
        const fd = fs.openSync(file, 'r');
        try {
            const size = fs.fstatSync(fd).size, start = Math.max(0, size - 65536);
            const bytes = Buffer.alloc(Math.min(size, 65536));
            const n = fs.readSync(fd, bytes, 0, bytes.length, start);
            return bytes.subarray(0, n).toString('utf8').split('\n').slice(start ? 1 : 0).flatMap(line => {
                try {
                    const v = JSON.parse(line) as TimingSample;
                    return typeof v.at === 'string' && Number.isFinite(v.total) && v.total > 0 &&
                        Array.isArray(v.steps) && v.steps.every(s => typeof s.name === 'string' && Number.isFinite(s.ms)) &&
                        (v.input === null || typeof v.input === 'string') ? [v] : [];
                } catch (_) { return []; }
            });
        } finally { fs.closeSync(fd); }
    } catch (e: unknown) {
        if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw e;
    }
}
function timingComparison(anchor: readonly number[], recent: readonly number[], warning = 10, regression = 20): { change: number; level: string } {
    const change = 100 * (medianTiming(recent) / medianTiming(anchor) - 1);
    return { change, level: change > regression + 1e-9 ? 'REGRESSION' : change > warning + 1e-9 ? 'WARN' : 'OK' };
}
function timingLimits(root: string): { warning: number; regression: number } {
    const policy = JSON.parse(fs.readFileSync(path.join(root, WORKFLOW_POLICY), 'utf8')) as Record<string, unknown>;
    const warning = policy['warningIncreasePercent'] ?? 10, regression = policy['regressionIncreasePercent'] ?? 20;
    if (typeof warning !== 'number' || typeof regression !== 'number' || !Number.isFinite(warning) ||
        !Number.isFinite(regression) || warning < 0 || regression < warning) throw Error('invalid timing thresholds');
    return { warning, regression };
}
function recordWorkflowTiming(root: string, operation: string, paths: readonly string[], steps: readonly WorkflowTiming[],
    total: number, input: string | null = null): void {
    // Older/fixture repositories are unaffected. Diagnostic I/O is best-effort.
    if (!fs.existsSync(path.join(root, WORKFLOW_POLICY)) || !steps.length || total <= 0) return;
    try {
        const profile = timingProfile(root, operation, paths, steps), limits = timingLimits(root);
        const dir = timingDirectory(root);
        fs.mkdirSync(dir, { recursive: true });
        const day = new Date().toISOString().slice(0, 10);
        pruneTimingHistory(dir, day);
        const file = path.join(dir, profile.key + '.' + day + '.jsonl');
        const anchorFile = path.join(dir, profile.key + '.anchor.json');
        const sample: TimingSample = { at: new Date().toISOString(), total, steps: steps.map(s => ({ name: s.name, ms: s.ms, ...(s.skipped ? { skipped: s.skipped } : {}) })), input };
        const previous = timingRows(file);
        // Keep per-profile daily output bounded. Never truncate another worktree's samples.
        if (!fs.existsSync(file) || fs.statSync(file).size < 1024 * 1024) fs.appendFileSync(file, JSON.stringify(sample) + '\n');
        const recent = [...previous, sample].slice(-3);
        // Accumulate sparse profiles over up to seven days, newest first. The anchor
        // itself persists across days and is not reset when a daily log expires.
        for (let ago = 1; recent.length < 3 && ago < 7; ago++) {
            const olderDay = new Date(Date.now() - ago * 86400000).toISOString().slice(0, 10);
            const older = timingRows(path.join(dir, profile.key + '.' + olderDay + '.jsonl'));
            recent.unshift(...older.slice(-(3 - recent.length)));
        }
        if (input && previous.some(s => s.input === input))
            console.log('NOTE LM-BUILD-R03: same ' + (operation === 'prepare' ? 'observed repository index and preparation plan' : 'staged/pushed diff') +
                ' observed again today; check whether the retry was necessary (not proof of identical dependencies).');
        if (recent.length < 3) return;
        const values = recent.map(s => s.total);
        let anchor: TimingAnchor;
        try {
            anchor = JSON.parse(fs.readFileSync(anchorFile, 'utf8')) as TimingAnchor;
        } catch (e: unknown) {
            if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
            anchor = { samples: values };
            // First observed anchor never silently rolls forward. A competing writer
            // may win creation; use its anchor instead. No correctness decision depends on it.
            try { fs.writeFileSync(anchorFile, JSON.stringify(anchor), { flag: 'wx' }); }
            catch (race: unknown) {
                if ((race as NodeJS.ErrnoException).code !== 'EEXIST') throw race;
                anchor = JSON.parse(fs.readFileSync(anchorFile, 'utf8')) as TimingAnchor;
            }
        }
        if (!Array.isArray(anchor.samples) || anchor.samples.length !== 3 ||
            anchor.samples.some(v => !Number.isFinite(v) || v <= 0)) throw Error('invalid timing anchor');
        const comparison = timingComparison(anchor.samples, values, limits.warning, limits.regression);
        if (comparison.level !== 'OK')
            console.log('WARN LM-BUILD-R03 observed ' + operation + ' ' + comparison.level + ': ' +
                comparison.change.toFixed(1) + '% vs fixed local anchor; profile ' + profile.key.slice(0, 12) +
                ' (' + profile.label + '). Confirm under controlled comparable conditions; do not retry automatically.');
    } catch (e: unknown) {
        console.log('NOTE LM-BUILD-R03 timing unavailable: ' + (e instanceof Error ? e.message : String(e)));
    }
}
/* The repository index is already built by preparation. A bounded hash of that
 * existing artifact plus the base and test plan is only a repeated-work hint:
 * excluded files, environment, tool dependencies or normalized bytes may differ. */
function preparationInputHint(root: string, base: string, steps: readonly WorkflowTiming[]): string | null {
    if (!steps.some(s => s.name.endsWith(' --write-repository-knowledge'))) return null;
    try {
        const file = path.join(root, 'knowledge/repository-index.json');
        if (fs.statSync(file).size > 8 * 1024 * 1024) return null;
        return crypto.createHash('sha256').update(base).update('\0')
            .update(JSON.stringify(steps.map(s => s.name))).update('\0').update(fs.readFileSync(file)).digest('hex');
    } catch (_) { return null; }
}
function printTimingHistory(root: string): number {
    const dir = timingDirectory(root);
    console.log('Performance history (local observations, not verified benchmarks): ' + dir);
    if (!fs.existsSync(dir)) return 0;
    const day = new Date().toISOString().slice(0, 10), limits = timingLimits(root);
    for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.' + day + '.jsonl')).sort()) {
        const rows = timingRows(path.join(dir, file));
        if (!rows.length) continue;
        const recent = rows.slice(-3).map(s => s.total);
        const anchorPath = path.join(dir, file.split('.')[0]! + '.anchor.json');
        let against = 'collecting anchor';
        if (recent.length === 3 && fs.existsSync(anchorPath)) {
            const anchor = JSON.parse(fs.readFileSync(anchorPath, 'utf8')) as TimingAnchor;
            if (Array.isArray(anchor.samples) && anchor.samples.length === 3 && anchor.samples.every(v => Number.isFinite(v) && v > 0)) {
                const c = timingComparison(anchor.samples, recent, limits.warning, limits.regression);
                against = c.level + ' ' + c.change.toFixed(1) + '% vs fixed anchor';
            }
        }
        console.log(file.slice(0, 12) + ': ' + rows.length + ' recent samples, median ' + medianTiming(recent).toFixed(0) +
            ' ms; ' + against + '; steps: ' + rows[rows.length - 1]!.steps.map(s => s.name + ' (' + s.ms + ' ms)').join(', '));
    }
    return 0;
}

/* Compact successful TAP output only with a complete passing summary and
 * no non-TAP diagnostic text. Preserve every warning, failure and unknown format. */
function displayPrepareOutput(root: string, output: string): string {
    if (process.env['LM_VERBOSE_VERIFICATION'] === '1') return output;
    const compact = compactPassingTap(output);
    if (compact === output) return output;
    try {
        const dir = timingDirectory(root);
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, 'test-' + new Date().toISOString().slice(0, 10) + '-' + crypto.randomUUID() + '.log');
        fs.writeFileSync(file, output, { flag: 'wx' });
        return compact + '; full log: ' + file;
    } catch (_) { return output; }
}
function compactPassingTap(output: string): string {
    const lines = output.trim().split(/\r?\n/);
    if (lines[0] !== 'TAP version 13') return output;
    const summary = lines.filter(l => /^# (?:tests|suites|pass|fail|cancelled|skipped|todo|duration_ms) \d+(?:\.\d+)?$/.test(l));
    const number = (name: string): number => {
        const found = summary.filter(l => l.startsWith('# ' + name + ' '));
        return found.length === 1 ? Number(found[0]!.split(' ')[2]) : NaN;
    };
    if (number('tests') !== number('pass') || !(number('tests') > 0) || !Number.isFinite(number('duration_ms')) ||
        ['fail', 'cancelled', 'skipped', 'todo'].some(n => number(n) !== 0)) return output;
    if (lines.some(l => !/^(?:TAP version 13|# Subtest: .+|ok \d+ - .+|  ---|  \.\.\.|  duration_ms: \d+(?:\.\d+)?|  type: 'test'|1\.\.\d+|# (?:tests|suites|pass|fail|cancelled|skipped|todo|duration_ms) \d+(?:\.\d+)?|)$/.test(l))) return output;
    return 'TAP: ' + number('pass') + '/' + number('tests') + ' passed; duration ' + number('duration_ms').toFixed(0) + ' ms';
}

async function preCommit(root: string): Promise<number> {
    const t0 = Date.now();
    const changes = workflowChanges(root, ['--cached']);
    if (!workflowGate(workflowReview(root, changes, 'HEAD', rel => atHead(root, rel), rel => staged(root, rel)))) return 1;
    const files = changes.filter(c => /^[ACMR]$/.test(c.status)).map(c => c.path);
    if (!files.length) { console.log('pre-commit: nothing staged'); return 0; }
    const unstaged = new Set(git(root, ['diff', '--name-only', '-z']).out.split('\0').filter(Boolean));
    const partial = files.filter((f) => unstaged.has(f));
    const repoSteps: Array<Promise<StepResult>> = [
        toolStep(root, 'generated.js --base HEAD (generated outputs and eol=lf attributes)', 'developers/tests/generated.js', ['--base', 'HEAD'])
    ];
    const results = [await syntaxStep(root, files), classicPairStep(root, files), ...(await Promise.all(repoSteps))];
    for (const r of results) report(r);
    if (partial.length) {
        console.log('-    ' + partial.length + ' staged file(s) also have unstaged changes; generated.js reads the working tree: ' +
            partial.slice(0, 3).join(', ') + (partial.length > 3 ? ', ...' : ''));
    }
    const failed = results.filter((r) => !r.ok).length;
    const elapsed = Date.now() - t0;
    console.log('pre-commit ' + (failed ? 'FAILED (' + failed + ' step(s); git commit --no-verify skips the hooks)' : 'ok') + ' (' + elapsed + ' ms)');
    if (!failed) recordWorkflowTiming(root, 'pre-commit', files, results, elapsed, timingHash(JSON.stringify(changes)));
    return failed ? 1 : 0;
}

/* ---------- pre-push ---------- */

const ZERO_SHA = /^0+$/;
const ARCHITECTURE_SET = ['settings', 'secrets'];
const VERIFY = 'developers/tools/verify.js';
const SKIP_ENV = 'LM_PREPUSH_SKIP';
const FULL_ENV = 'LM_PREPUSH_FULL';
const SKIP_LOG = 'lm-prepush-skips.log';
interface PushTarget { base: string; sha: string; refs: string[] }

/* the lines git gives the hook on stdin: `<local ref> <local sha> <remote ref> <remote sha>`; deletions are
   dropped. The tools read the working tree, so every pushed sha must be HEAD. The base is the remote sha, or for
   a new remote ref the merge base with origin/master. A string is the reason to refuse. */
function prePushRefs(root: string, stdin: string): PushTarget | string | null {
    const head = git(root, ['rev-parse', 'HEAD']).out.trim();
    const bases: string[] = [], refs: string[] = [];
    for (const line of stdin.split(/\r?\n/)) {
        const [, localSha, remoteRef, remoteSha] = line.trim().split(/\s+/);
        if (!localSha || !remoteRef || !remoteSha || ZERO_SHA.test(localSha)) continue;
        if (localSha !== head) return 'pre-push checks the working tree: check out ' + localSha.slice(0, 12) + ' or push HEAD (' + remoteRef + ')';
        let b = remoteSha;
        if (ZERO_SHA.test(remoteSha)) {
            const mb = git(root, ['merge-base', localSha, 'origin/master']);
            if (mb.status !== 0) return 'no merge base of ' + localSha.slice(0, 12) + ' with origin/master for the new ref ' + remoteRef + ': fetch origin first';
            b = mb.out.trim();
        } else if (git(root, ['cat-file', '-e', remoteSha + '^{commit}']).status !== 0) {
            return 'remote advanced (' + remoteRef + ' is at ' + remoteSha.slice(0, 12) + ', unknown here): git fetch and rebase first';
        }
        bases.push(b);
        refs.push(remoteRef);
    }
    if (!refs.length) return null;
    const distinct = [...new Set(bases)];
    const base = distinct.length === 1 ? distinct[0]! : git(root, ['merge-base', '--octopus', ...distinct]).out.trim() || distinct[0]!;
    return { base, sha: head, refs };
}

interface PrePushStep { name: string; script: string; args: string[] }
/* the gate after the in-process classic pair step, shared by --dry and the real run; verify.js (only in --full) is last */
function prePushSteps(root: string, base: string, full: boolean): PrePushStep[] {
    const t = (name: string, script: string, args: string[] = []): PrePushStep => ({ name, script, args });
    const deleted = git(root, ['diff', '--name-only', '--diff-filter=D', '--no-renames', base, 'HEAD']).out.trim();
    if (!full) {
        const fast = [
            t('secrets.js (architecture)', 'developers/tests/secrets.js'),
            t('deletion-guard.js ' + base.slice(0, 12) + ' HEAD', 'developers/audit/deletion-guard.js', [base, 'HEAD'])
        ];
        if (deleted) fast.push(t('repo-integrity.js (the push deletes files)', 'developers/tests/repo-integrity.js'));
        return fast;
    }
    const steps = [t('generated.js --base ' + base.slice(0, 12) + ' (generated outputs and eol=lf attributes)', 'developers/tests/generated.js', ['--base', base])];
    for (const a of ARCHITECTURE_SET) steps.push(t(a + '.js (architecture)', 'developers/tests/' + a + '.js'));
    steps.push(t('typecheck.js (architecture)', 'developers/tools/typecheck.js'),
        t('deletion-guard.js ' + base.slice(0, 12) + ' HEAD', 'developers/audit/deletion-guard.js', [base, 'HEAD']),
        t('public-url-contract.js', 'developers/tests/public-url-contract.js'),
        t('loader-contract.js', 'developers/tests/loader-contract.js'));
    if (deleted) steps.push(t('repo-integrity.js (the push deletes files)', 'developers/tests/repo-integrity.js'));
    steps.push(t('release-identity.js', 'developers/tests/release-identity.js'),
        t('verify.js --changed --run --budget 30 (known failures pass)', VERIFY, ['--changed', '--run', '--base', base, '--budget', '30']));
    return steps;
}

function prePushDry(root: string, full: boolean): number {
    const mb = git(root, ['merge-base', 'HEAD', 'origin/master']);
    const base = mb.status === 0 ? mb.out.trim() : 'origin/master';
    const steps = prePushSteps(root, base, full);
    console.log('pre-push --dry' + (full ? ' --full' : '') + ': base ' + base + ' (git merge-base HEAD origin/master); step 1 in process, remaining steps 4 at a time' + (full ? ', verify.js last' : ''));
    console.log('  1. classic TypeScript outputs of ' + base.slice(0, 12) + '..HEAD equal build-typescript.js emission (in process)');
    steps.forEach((s, i) => console.log('  ' + (i + 2) + '. node ' + [s.script, ...s.args].join(' ') +
        (fs.existsSync(path.join(root, s.script)) ? '' : '   (not in this repository: skipped)')));
    console.log('pre-push --dry: ' + (steps.length + 1) + ' step(s), nothing run');
    return 0;
}

/* LM_PREPUSH_SKIP=<reason>: the skip is logged in the common git dir (shared by the worktrees, never committed) */
function logSkip(root: string, reason: string, refs: string[]): number {
    if (!/[A-Za-z]{2,}/.test(reason) || /^\s*(?:true|false|yes|no|on|off)\s*$/i.test(reason)) {
        console.error('pre-push: ' + SKIP_ENV + ' needs a reason in words (' + SKIP_ENV + '="docs only"), not "' + reason + '"');
        return 1;
    }
    const common = path.resolve(root, git(root, ['rev-parse', '--git-common-dir']).out.trim());
    const head = git(root, ['rev-parse', 'HEAD']).out.trim();
    const line = [new Date().toISOString(), head, refs.join(',') || '-', reason.replace(/[\t\r\n]+/g, ' ').trim()].join('\t') + '\n';
    fs.appendFileSync(path.join(common, SKIP_LOG), line);
    console.log('pre-push SKIPPED: ' + reason.trim() + ' (logged to ' + path.join(common, SKIP_LOG) + ')');
    return 0;
}

async function runPrePush(root: string, target: PushTarget, full: boolean): Promise<number> {
    const t0 = Date.now();
    const show = (rev: string): Reader => (rel) => { const r = git(root, ['show', rev + ':' + rel]); return r.status === 0 ? r.out : null; };
    const changes = workflowChanges(root, [target.base, target.sha]);
    if (!workflowGate(workflowReview(root, changes, target.base, show(target.base), show(target.sha)))) return 1;
    const changed = changes.map(c => c.path);
    const dirty = git(root, ['diff', '--name-only', 'HEAD']).out.split('\n').filter(Boolean);
    console.log('pre-push' + (full ? ' (full)' : '') + ': ' + target.refs.join(', ') + ', ' + changed.length + ' file(s) changed in ' + target.base.slice(0, 12) + '..' + target.sha.slice(0, 12));
    const steps = prePushSteps(root, target.base, full);
    const poolSteps = full ? steps.slice(0, -1) : steps;
    const results = [classicPairStep(root, changed, { what: 'pushed', read: show(target.sha), before: show(target.base) }),
        ...(await pool(poolSteps, 4, (s) => toolStep(root, s.name, s.script, s.args)))];
    if (full) {
        const verify = steps[steps.length - 1]!;
        if (results.every((r) => r.ok)) {
            const v = await toolStep(root, verify.name, verify.script, verify.args);
            if (!v.ok) v.out += '\n(developers/tests/out/verify-last.json has the whole run)';
            results.push(v);
        } else {
            results.push({ name: 'verify.js', ok: true, ms: 0, out: '', skipped: 'not run, earlier steps failed' });
        }
    }
    for (const r of results) report(r);
    if (dirty.length) {
        console.log('-    ' + dirty.length + ' tracked file(s) have uncommitted changes; the tools read the working tree: ' +
            dirty.slice(0, 3).join(', ') + (dirty.length > 3 ? ', ...' : ''));
    }
    const failed = results.filter((r) => !r.ok).length;
    const elapsed = Date.now() - t0;
    console.log('pre-push ' + (failed ? 'FAILED (' + failed + ' step(s); push refused. ' + SKIP_ENV + '=<reason> skips with a log entry)' : 'ok') +
        ' (' + elapsed + ' ms)');
    if (!failed) recordWorkflowTiming(root, full ? 'pre-push-full' : 'pre-push-fast', changed, results, elapsed, timingHash(JSON.stringify(changes)));
    return failed ? 1 : 0;
}

async function prePush(root: string, args: string[]): Promise<number> {
    const full = args.includes('--full') || /^(?:1|true|yes)$/i.test(String(process.env[FULL_ENV] || '').trim());
    if (args.includes('--dry')) return prePushDry(root, full);
    let stdin = '';
    try { stdin = fs.readFileSync(0, 'utf8'); } catch (_) { stdin = ''; }
    const skip = process.env[SKIP_ENV];
    if (skip !== undefined && skip !== '') {
        const refs = stdin.split(/\r?\n/).map((l) => l.trim().split(/\s+/)[2]).filter((r): r is string => !!r);
        return logSkip(root, skip, refs);
    }
    const target = prePushRefs(root, stdin);
    if (target === null) { console.log('pre-push: nothing to check'); return 0; }
    if (typeof target === 'string') { console.error('pre-push: push refused\nFAIL ' + target); return 1; }
    return runPrePush(root, target, full);
}

/* ---------- change-aware development preparation ---------- */
interface PrepareGenerator {
    id: string;
    inputs: string[];
    outputs: string[];
    edits?: string[];
    check: string[];
}
interface PrepareInventory {
    changedFiles(root: string, base: string): string[] & { fallback?: boolean };
    globMatcher(list: string[]): (rel: string) => unknown;
}
function prepareAffected(generators: readonly PrepareGenerator[], changed: readonly string[],
    matcher: PrepareInventory['globMatcher']): Set<string> {
    return new Set(generators.filter(g => {
        const match = matcher([...g.inputs, ...g.outputs, ...(g.edits || [])]);
        return changed.some(rel => !!match(rel));
    }).map(g => g.id));
}
/* Keep full-suite selection available. Group selectors are an explicit
 * development choice, never substituted for full integration/release suites. */
const GROUPED_TESTS = new Set(['settings', 'mbswap', 'reconnect']);
interface PrepareTest { name: string; groups: string[] }
function parsePrepareTests(raw: readonly string[]): PrepareTest[] {
    if (raw.length > 3) throw Error('prepare: choose at most three distinct Node test suites');
    const seen = new Set<string>();
    return raw.map(value => {
        const parts = value.split(':');
        const name = parts[0] || '';
        if (parts.length > 2 || !/^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*$/.test(name) || seen.has(name))
            throw Error('prepare: invalid or repeated test selector ' + value);
        seen.add(name);
        const groups = parts.length === 2 ? parts[1]!.split(',') : [];
        if (parts.length === 2 && (!GROUPED_TESTS.has(name) ||
            groups.some(g => !/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(g)) || new Set(groups).size !== groups.length))
            throw Error('prepare: invalid scenario groups for ' + value);
        return { name, groups };
    });
}
/* The generators write in dependency order. Re-read Git changes after a writer,
 * not after every decision; actual output changes, rather than the whole
 * possible output inventory of a compiler, drive the downstream steps.
 * The existing generated-artifact gate remains mandatory at commit time. */
async function prepare(root: string, args: string[]): Promise<number> {
    let base = 'HEAD', dry = false;
    const tests: string[] = [];
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === '--dry') dry = true;
        else if (arg === '--base' && args[i + 1]) base = args[++i]!;
        else if (arg === '--test' && args[i + 1]) tests.push(args[++i]!);
        else throw Error('prepare: expected --base <ref>, --dry or --test <name>[:group[,group]]');
    }
    const selectedTests = parsePrepareTests(tests);
    const entries = require('../tests/lib/test-entrypoints.js') as { discoverTestEntries(here: string, aliases: Readonly<Record<string, readonly string[]>>): ReadonlyMap<string, string> };
    const featureFile = JSON.parse(fs.readFileSync(path.join(root, 'developers/tests/fixtures/features.json'), 'utf8')) as { legacyTestAliases?: Record<string, string[]>; features?: Record<string, { chrome?: string[] }>; releaseOnly?: string[] };
    const discovered = selectedTests.length ? entries.discoverTestEntries(path.join(root, 'developers/tests'), featureFile.legacyTestAliases || {}) : new Map<string, string>();
    const plannedTests: Array<{ file: string; params: string[] }> = [];
    // Reject invalid test choices before compiling or publishing any files.
    for (const { name: test, groups } of selectedTests) {
        const file = discovered.get(test);
        if (!file) throw Error('prepare: unknown test ' + test);
        if (test === 'generated' || test === 'run' || test === 'smoke' || test === 'glbatch' ||
            (featureFile.releaseOnly || []).includes(test) || Object.values(featureFile.features || {}).some(f => (f.chrome || []).includes(test)))
            throw Error('prepare: use the integration or release gate for ' + test);
        const script = 'developers/tests/' + file;
        if (groups.length) {
            const listed = await runNode(root, [path.join(root, script), '--groups']);
            const names = new Set(listed.out.trim().split(/\r?\n/));
            if (listed.status !== 0 || groups.some(g => !names.has(g)))
                throw Error('prepare: unknown scenario group for ' + test + ' (available: ' + [...names].join(', ') + ')');
        }
        plannedTests.push({ file: script, params: groups.length ? ['--group=' + groups.join(',')] : [] });
    }
    const baseResult = git(root, ['rev-parse', '--verify', '--end-of-options', base + '^{commit}']);
    if (baseResult.status !== 0) throw Error('prepare: invalid base ' + base);
    const headBase = git(root, ['merge-base', baseResult.out.trim(), 'HEAD']);
    if (headBase.status !== 0 || !headBase.out.trim()) throw Error('prepare: no merge base with ' + base);
    const ref = headBase.out.trim();
    const registry = JSON.parse(fs.readFileSync(path.join(root, 'developers/tests/fixtures/generated.json'), 'utf8')) as { generators: PrepareGenerator[] };
    const inventory = require('../audit/inventory.js') as PrepareInventory;
    let changed: string[] = [], affected = new Set<string>();
    const refresh = (): void => {
        const paths = inventory.changedFiles(root, ref);
        if (paths.fallback) throw Error('prepare: cannot determine complete changes');
        changed = paths;
        affected = prepareAffected(registry.generators, changed, inventory.globMatcher);
    };
    refresh();
    const has = (id: string): boolean => affected.has(id);
    const uses = (script: string): boolean => registry.generators.some(g => g.check[0] === script && g.check[1] === '--check' && has(g.id));
    const anyPath = (re: RegExp): boolean => changed.some(p => re.test(p));
    const t0 = Date.now();
    let count = 0;
    const timings: WorkflowTiming[] = [];
    const initialPaths = [...changed];
    async function run(script: string, params: string[] = [], refreshOutputs = true): Promise<void> {
        count++;
        console.log((dry ? 'PLAN ' : 'RUN  ') + 'node ' + [script, ...params].join(' '));
        if (dry) return;
        const r = await runNode(root, [path.join(root, script), ...params]);
        if (r.out.trim()) console.log((r.status === 0 && !refreshOutputs ? displayPrepareOutput(root, r.out) : r.out).trim());
        if (r.status !== 0) throw Error(script + ' failed (' + r.ms + ' ms); prepare stopped');
        timings.push({ name: [script, ...params].join(' '), ms: r.ms });
        console.log('ok   ' + script + ' (' + r.ms + ' ms)');
        if (refreshOutputs) refresh();
    }
    console.log('prepare: ' + changed.length + ' changed path(s) since ' + ref.slice(0, 12) + (dry ? ' (dry run, no writes)' : ''));
    if (!changed.length && !tests.length) { console.log('prepare: nothing changed'); return 0; }
    /* New paths must be staged before computing the tracked repository index. */
    const added = git(root, ['ls-files', '--others', '--exclude-standard', '-z']);
    if (added.status !== 0) throw Error('prepare: cannot list new files');
    if (!dry && added.out) throw Error('prepare: stage new source files first (git add <new-file>), then rerun; no files are staged automatically');
    const nodeNeeded = uses('developers/tools/build-node-typescript.js') ||
        anyPath(/^developers\/(?:tools|tests|audit|website|i18n|loader|skins)\/.*\.[cm]?ts$/);
    if (nodeNeeded) await run('developers/tools/build-node-typescript.js', ['--write', '--changed', ref]);
    if (has('i18n')) await run('developers/i18n/build.js');
    if (has('skin-registry')) await run('developers/skins/build-registry.js');
    if (anyPath(/^(?:LMexpress\/engine\/core\/loader\/feature-loaders|LMexpress\/modules\/boot\/inline\/boot-screen|lib\/lm-theme-bridge)\.ts$/))
        await run('developers/loader/build.js', ['--core']);
    const schema = anyPath(/^LMexpress\/engine\/core\/settings\/(?:map-settings|theme-presets)\.ts$/);
    if (schema || has('settings-types')) await run('developers/tools/gen-settings-types.js', ['--from-source']);
    const classicNeeded = uses('developers/tools/build-typescript.js') || has('developer-source-knowledge') ||
        anyPath(/^developers\/(?:types\/|tsconfig\.(?:check|probes)\.json)/) || schema;
    if (classicNeeded) await run('developers/tools/build-typescript.js', ['--write', '--changed', ref, '--verify']);
    else if (anyPath(/^developers\/(?:tsconfig\..*\.json|loader\/.*\.ts|types\/|tools\/typecheck\.[jt]s|package(?:-lock)?\.json)/))
        await run('developers/tools/typecheck.js');
    if (has('core-bundle') || anyPath(/^knowledge\/ts-source-maps\.json$/) ||
        (dry && classicNeeded && anyPath(/^LMexpress\/engine\/core\/.*\.ts$/)))
        await run('developers/tools/build-core-bundle.js');
    if (has('i18n-extension')) await run('developers/i18n/extension.js');
    if (has('loader-shared')) await run('developers/loader/build.js');
    if (has('app-extension')) await run('developers/tools/app-extension.js');
    if (has('extension-zip')) await run('developers/tools/packaging/extension-zip.js');
    if (has('bots-zip')) await run('developers/tools/packaging/bots-zip.js');
    if (has('public-icons')) await run('developers/website/build-public-icons.cjs');
    if (has('project-page-knowledge') || has('public-versions')) await run('developers/website/build-public-versions.cjs');
    if (has('hotkey-knowledge')) await run('developers/website/build-hotkey-knowledge.cjs');
    if (has('setting-knowledge')) await run('developers/website/build-setting-knowledge.cjs');
    if (has('test-index')) await run('developers/tools/verify.js', ['--write-docs']);
    if (has('changelog-releases')) console.log('NOTE release history changed: follow developers/RELEASE.md for changelog regeneration.');
    if (changed.length) await run('developers/tools/build-typescript.js', ['--write-repository-knowledge']);
    for (const test of plannedTests) await run(test.file, test.params, false);
    if (!tests.length) console.log('Focused tests: choose 1?3 using node developers/tools/verify.js --changed --base ' + ref + ' --dry, or supply --test <name>.');
    console.log('prepare: ' + count + ' step(s) ' + (dry ? 'planned; generated changes may activate downstream steps' : 'completed (' + (Date.now() - t0) + ' ms)') +
        '. Stage the complete patch and commit; the generated and Git integrity checks still run in the hooks.');
    if (!dry) recordWorkflowTiming(root, 'prepare', initialPaths, timings, Date.now() - t0, preparationInputHint(root, ref, timings));
    return 0;
}

/* ---------- post-merge, post-rewrite ---------- */

/* After git merged (the generated outputs kept our side): the incremental build writes them from the merged
   sources, then generated.js reports any other stale output. Only warnings: the exit code is always 0. */
async function rebuildAfter(root: string, what: string): Promise<number> {
    const t0 = Date.now();
    const base = git(root, ['rev-parse', '-q', '--verify', 'ORIG_HEAD^{commit}']).status === 0 ? 'ORIG_HEAD' : null;
    const scope = base ? ['--changed', base] : [];
    console.log(what + ': building the generated outputs from the merged TypeScript sources' + (base ? ' (sources changed since ' + base + ')' : ''));
    const warnings: string[] = [];
    const rewritten = new Set<string>();
    /* In an ordinary merge the affected generators are determined from the
     * registry, including outputs retained by merge=ours. For rebases include
     * both the merge-base changes and the direct old/new tree difference.
     * Missing or uncertain inventory falls back to the original full rebuild. */
    let affected: Set<string> | null = null;
    let registry: PrepareGenerator[] = [];
    let inventory: PrepareInventory | null = null;
    function refresh(): void {
        if (!base) return;
        try {
            if (!inventory) {
                inventory = require('../audit/inventory.js') as PrepareInventory;
                registry = (JSON.parse(fs.readFileSync(path.join(root, 'developers/tests/fixtures/generated.json'), 'utf8')) as { generators: PrepareGenerator[] }).generators;
            }
            const paths = inventory.changedFiles(root, base);
            if (paths.fallback) throw Error('no complete merge-base inventory');
            const direct = git(root, ['diff', '--name-only', '--no-renames', '-z', base, 'HEAD', '--']);
            if (direct.status !== 0) throw Error('cannot compare pre-merge and merged trees');
            affected = prepareAffected(registry, [...new Set([...paths, ...direct.out.split('\0').filter(Boolean)])], inventory.globMatcher);
        } catch (_) { affected = null; }
    }
    const needs = (script: string, args?: readonly string[]): boolean =>
        affected === null || registry.some(g => g.check[0] === script &&
            (!args || g.check.slice(1).join(' ') === args.join(' ')) && affected!.has(g.id));
    refresh();
    for (const [name, script] of [['Node', 'developers/tools/build-node-typescript.js'], ['classic', 'developers/tools/build-typescript.js'], ['core bundle', 'developers/tools/build-core-bundle.js']]) {
        if (!fs.existsSync(path.join(root, script!))) continue;
        if (!needs(script!, ['--check']) && !(name === 'classic' && needs(script!, ['--check-source-knowledge']))) {
            console.log('-    ' + name + ' build: inputs and outputs unchanged');
            continue;
        }
        const r = await runNode(root, [path.join(root, script!), '--write', ...scope]);
        refresh();
        for (const m of r.out.matchAll(/^generated: (.+)$/gm)) rewritten.add((m[1] || '').trim());
        const last = r.out.trim().split('\n').slice(-1)[0] || '';
        if (r.status === 0) console.log('ok   ' + name + ' build (' + r.ms + ' ms): ' + last);
        else warnings.push(name + ' build failed, its outputs are stale (' + r.out.trim().split('\n').slice(-6).join(' | ') + '); fix the sources, then run node ' + script + ' --write');
    }
    for (const k of KNOWLEDGE_REBUILDS) {
        if (!k.run || !fs.existsSync(path.join(root, k.run[0] || ''))) continue;
        if (!needs(k.run[0] || '', k.output === 'knowledge/repository-index.json' ? ['--check-repository-knowledge'] : undefined)) {
            console.log('-    ' + k.output + ': inputs and outputs unchanged');
            continue;
        }
        const r = await runNode(root, [path.join(root, k.run[0] || ''), ...k.run.slice(1)]);
        refresh();
        const last = r.out.trim().split('\n').slice(-1)[0] || '';
        if (r.status === 0) console.log('ok   ' + k.output + ' (' + r.ms + ' ms): ' + last);
        else warnings.push(k.output + ' not rebuilt (' + r.out.trim().split('\n').slice(-6).join(' | ') + '); run node ' + k.run.join(' '));
    }
    if (fs.existsSync(path.join(root, 'developers/tests/generated.js'))) {
        const g = await runNode(root, [path.join(root, 'developers/tests/generated.js'), '--base', base || 'HEAD']);
        if (g.status !== 0) {
            const fails = g.out.split('\n').filter((l) => /^(?:FAIL|STALE)\b/.test(l) || /^\s+(?:Do not|run|fix)\b/i.test(l));
            warnings.push('stale generated outputs (generated.js --base ' + (base || 'HEAD') + '):\n       ' + (fails.join('\n       ') || g.out.trim().split('\n').slice(-6).join('\n       ')));
        } else console.log('ok   generated.js --base ' + (base || 'HEAD') + ' (' + g.ms + ' ms)');
    }
    for (const w of warnings) console.log('WARN ' + w);
    if (rewritten.size) console.log(what + ': ' + rewritten.size + ' generated file(s) rewritten from the merged sources; review and commit them');
    console.log(what + ' build ' + (warnings.length ? 'left ' + warnings.length + ' warning(s); generated.js fails until they are fixed' : 'ok') + ' (' + (Date.now() - t0) + ' ms)');
    return 0;
}

const USAGE = 'Usage: node developers/tools/hooks.js install | uninstall | status | commit-msg <message-file> | pre-commit | pre-push [--dry] [--full] | prepare [--base <ref>] [--dry] [--test <name>[:group[,group]]] | workflow-review [--staged|--base <ref>] | performance-review <report.json> | performance-history | post-merge | post-rewrite <amend|rebase>';
async function main(argv: string[]): Promise<number> {
    const cmd = argv[0];
    const root = topLevel(process.cwd());
    if (cmd === 'install') return install(root);
    if (cmd === 'uninstall') return uninstall(root);
    if (cmd === 'status') return printStatus(root);
    if (cmd === 'commit-msg' && argv[1]) return commitMsg(root, argv[1]);
    if (cmd === 'pre-commit') return preCommit(root);
    if (cmd === 'pre-push') return prePush(root, argv.slice(1));
    if (cmd === 'prepare') return prepare(root, argv.slice(1));
    if (cmd === 'workflow-review') return printWorkflowReview(root, argv.slice(1));
    if (cmd === 'performance-review' && argv.length === 2) return reviewPerformance(root, argv[1]!);
    if (cmd === 'performance-history' && argv.length === 1) return printTimingHistory(root);
    if (cmd === 'post-merge') return rebuildAfter(root, 'post-merge');
    if (cmd === 'post-rewrite') return argv[1] === 'rebase' ? rebuildAfter(root, 'post-rewrite (rebase)') : 0;
    console.error(USAGE);
    return 2;
}

const api = { messageLines, ogVerChange, status, ATTRIBUTION_TRAILER, ATTRIBUTION_LINE, ASSISTANT_PHRASE, OGVER_LITERAL, HOOKS_DIR, HOOK_NAMES, MERGE_DRIVER, KNOWLEDGE_REBUILDS, prepareAffected, parsePrepareTests, compactPassingTap, timingComparison, recordWorkflowTiming };
Object.assign(module.exports, api);
if (require.main === module) {
    main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e: unknown) => {
        console.error(e instanceof Error ? e.message : String(e));
        process.exitCode = 1;
    });
}
export = api;
