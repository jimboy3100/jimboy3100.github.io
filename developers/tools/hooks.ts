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
 *   pre-commit: `node --check` on the staged .js/.cjs/.mjs (their staged bytes), the classic TypeScript
 *     outputs of developers/typescript.sources.json whose source or output is staged against what
 *     build-typescript.js emits from the staged source, unsafetypes.js when a .ts/.cts/.mts is staged, and
 *     generated.js --base HEAD (staged and unstaged changes since HEAD; it also runs the eol=lf attribute
 *     check). The two repository checks run side by side.
 * git commit --no-verify skips both hooks. */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import cp = require('node:child_process');
/* build-typescript.js is loaded only when a classic TypeScript pair is staged */
type ClassicBuilder = typeof import('./build-typescript');

const HOOKS_DIR = 'developers/hooks';
const HOOK_NAMES = ['commit-msg', 'pre-commit'];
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

function localHooksPath(root: string): string | null {
    const r = git(root, ['config', '--local', '--get', 'core.hooksPath']);
    return r.status === 0 ? r.out.trim() : null;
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
    const r = git(root, ['config', '--local', 'core.hooksPath', HOOKS_DIR]);
    if (r.status !== 0) { console.error('FAIL git config --local core.hooksPath: ' + r.err.trim()); return 1; }
    console.log('hooks installed: core.hooksPath = ' + HOOKS_DIR + ' (local config only; git commit --no-verify skips them)');
    return 0;
}
function uninstall(root: string): number {
    const s = status(root);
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
        const valueOf = (text: string | null): string | null => { const m = text === null ? null : OGVER_LITERAL.exec(text); return m ? m[2] : null; };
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
        const child = cp.spawn(process.execPath, args, { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] });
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
        while (next < items.length) { const i = next++; results[i] = await fn(items[i]); }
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

/* the classic TypeScript pairs with a staged source or output: the staged output equals what
   build-typescript.js emits from the staged source. An output whose HEAD bytes are not the plain emission of
   its HEAD source (a composed output: loader regions, vendor bytes) is left to generated.js. */
function classicPairStep(root: string, files: string[]): StepResult {
    const t = Date.now();
    const name = 'staged classic TypeScript outputs equal build-typescript.js emission';
    const manifestText = staged(root, MANIFEST);
    if (manifestText === null) return { name, ok: true, ms: 0, out: '', skipped: MANIFEST + ' is not in this repository' };
    let rows: Array<{ source: string; output: string }>;
    try {
        rows = (JSON.parse(manifestText) as { sources: Array<{ source: string; output: string }> }).sources || [];
    } catch (e: unknown) {
        return { name, ok: false, ms: Date.now() - t, out: MANIFEST + ': ' + (e instanceof Error ? e.message : String(e)) };
    }
    const set = new Set(files);
    const touched = rows.filter((r) => r && typeof r.source === 'string' && typeof r.output === 'string' && (set.has(r.source) || set.has(r.output)));
    if (!touched.length) return { name, ok: true, ms: Date.now() - t, out: '', skipped: 'no staged pair' };
    const failures: string[] = [];
    let composed = 0;
    try {
        const bt = require('./build-typescript') as ClassicBuilder;
        const ts = bt.loadCompiler();
        const emit = (row: { source: string; output: string }, src: string): string => bt.emitArtifact(row, src, bt.compileClassic(ts, src, row.source));
        for (const row of touched) {
            const src = staged(root, row.source), out = staged(root, row.output);
            if (src === null || out === null) continue; /* a missing half: generated.js reports it */
            let expected: string;
            try { expected = emit(row, src); } catch (e: unknown) {
                failures.push(row.source + ': ' + (e instanceof Error ? e.message.split('\n')[0] : String(e)));
                continue;
            }
            if (expected === out) continue;
            const headSrc = atHead(root, row.source), headOut = atHead(root, row.output);
            let plain = false;
            if (headSrc !== null && headOut !== null) { try { plain = emit(row, headSrc) === headOut; } catch (_) { plain = false; } }
            if (headSrc !== null && headOut !== null && !plain) { composed++; continue; }
            failures.push(row.output + ' is not what build-typescript.js writes from the staged ' + row.source +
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
async function preCommit(root: string): Promise<number> {
    const t0 = Date.now();
    const files = stagedPaths(root);
    if (!files.length) { console.log('pre-commit: nothing staged'); return 0; }
    const unstaged = new Set(git(root, ['diff', '--name-only', '-z']).out.split('\0').filter(Boolean));
    const partial = files.filter((f) => unstaged.has(f));
    const repoSteps: Array<Promise<StepResult>> = [
        toolStep(root, 'generated.js --base HEAD (generated outputs and eol=lf attributes)', 'developers/tests/generated.js', ['--base', 'HEAD'])
    ];
    if (files.some((f) => /\.[cm]?ts$/i.test(f))) {
        repoSteps.push(toolStep(root, 'unsafetypes.js (a .ts is staged)', 'developers/tests/unsafetypes.js', []));
    }
    const results = [await syntaxStep(root, files), classicPairStep(root, files), ...(await Promise.all(repoSteps))];
    for (const r of results) report(r);
    if (partial.length) {
        console.log('-    ' + partial.length + ' staged file(s) also have unstaged changes; generated.js and unsafetypes.js read the working tree: ' +
            partial.slice(0, 3).join(', ') + (partial.length > 3 ? ', ...' : ''));
    }
    const failed = results.filter((r) => !r.ok).length;
    console.log('pre-commit ' + (failed ? 'FAILED (' + failed + ' step(s); git commit --no-verify skips the hooks)' : 'ok') + ' (' + (Date.now() - t0) + ' ms)');
    return failed ? 1 : 0;
}

const USAGE = 'Usage: node developers/tools/hooks.js install | uninstall | status | commit-msg <message-file> | pre-commit';
async function main(argv: string[]): Promise<number> {
    const cmd = argv[0];
    const root = topLevel(process.cwd());
    if (cmd === 'install') return install(root);
    if (cmd === 'uninstall') return uninstall(root);
    if (cmd === 'status') return printStatus(root);
    if (cmd === 'commit-msg' && argv[1]) return commitMsg(root, argv[1]);
    if (cmd === 'pre-commit') return preCommit(root);
    console.error(USAGE);
    return 2;
}

const api = { messageLines, ogVerChange, status, ATTRIBUTION_TRAILER, ATTRIBUTION_LINE, ASSISTANT_PHRASE, OGVER_LITERAL, HOOKS_DIR };
Object.assign(module.exports, api);
if (require.main === module) {
    main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e: unknown) => {
        console.error(e instanceof Error ? e.message : String(e));
        process.exitCode = 1;
    });
}
export = api;
