#!/usr/bin/env node
// Repository inventory: every tracked file with its git blob id, size and kind, plus the set of
// paths that exist on the published site (tracked files, without the ones deleted in this working
// tree, plus new files not yet committed and not ignored), with the exact case GitHub Pages uses.
// Usage: node developers/audit/inventory.js [repoDir]   (prints a short summary)
'use strict';
import fs = require('fs');
import path = require('path');
import cp = require('child_process');

interface InventoryFile {
    path: string;
    blob: string;
    size: number;
    ext: string;
    text: boolean;
}
interface InventoryOpts {
    sizes?: boolean | undefined;
    worktree?: boolean | undefined;
}
interface InventoryResult {
    repo: string;
    files: InventoryFile[];
    byPath: Map<string, InventoryFile>;
    exist: Set<string>;
    dirs: Set<string>;
    lower: Map<string, string[]>;
    sorted: string[];
    changed: Set<string> | null;
}
type GlobSpec<T extends string | { glob?: string; path?: string } = string | { glob?: string; path?: string }> = T;

/* files read as text for references (anything else is treated as binary) */
const TEXT_EXT = new Set(['html', 'htm', 'js', 'mjs', 'cjs', 'css', 'json', 'jsonld', 'webmanifest', 'map',
    'txt', 'md', 'xml', 'svg', 'rss', 'ttl', 'rdf', 'yml', 'yaml', 'ps1', 'psm1', 'py', 'sh', 'bat', 'cmd',
    'php', 'ts', 'tsx', 'cts', 'mts', 'jsx', 'vue', 'ini', 'cfg', 'csv', 'tsv', 'nojekyll', 'gitignore', 'gitattributes',
    'swift', 'plist', 'c', 'h', 'kt', 'java', 'gradle']);
const MAX_TEXT = 12 * 1024 * 1024;

function git(repo: string, args: string[]): string {
    /* --no-optional-locks: git status must not rewrite the index of a repository others are working in */
    return cp.execFileSync('git', ['--no-optional-locks', '-c', 'core.quotepath=off'].concat(args),
        { cwd: repo, maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }).toString('utf8');
}

/* the stage-zero index entries, read with their ls-files -v tags. A working-tree audit fails on paths
 * Git hides from status and diff (assume-unchanged: a lowercase tag; skip-worktree: S or s, also a
 * sparse path missing from disk); unmerged stages fail in both modes; an index-only read (worktree
 * false) accepts the hidden flags. Malformed, truncated or duplicate records fail; submodules are left
 * out; regular, executable and symlink modes are accepted. The records are NUL-delimited, so names keep
 * tabs and newlines. Nothing in the checkout is changed: verify in a clean, fully materialized checkout.
 * Not an atomic snapshot: the index or working tree can still change between Git calls. */
interface IndexEntry {
    path: string;
    blob: string;
    mode: string;
}
function parseIndexEvidence(raw: string, worktree: boolean): IndexEntry[] {
    if (raw && !raw.endsWith('\0')) throw new Error('Incomplete Git index response');
    const entries: IndexEntry[] = [];
    const seen = new Set<string>();
    const problems: string[] = [];
    for (const row of raw.split('\0')) {
        if (!row) continue;
        const tab = row.indexOf('\t');
        const m = /^([A-Za-z]) ([0-7]{6}) ([0-9a-f]{40}|[0-9a-f]{64}) ([0-3])$/.exec(row.slice(0, tab));
        if (tab < 0 || !m || !row.slice(tab + 1)) throw new Error('Malformed Git index entry');
        const [, tag, mode, blob, stage] = m as RegExpExecArray & [string, string, string, string, string];
        const file = row.slice(tab + 1);
        if (stage !== '0') {
            problems.push('Unmerged Git index path: ' + JSON.stringify(file));
            continue;
        }
        if (seen.has(file)) throw new Error('Duplicate stage-zero Git index path: ' + JSON.stringify(file));
        seen.add(file);
        if (mode === '160000') continue; /* submodule */
        if (!['100644', '100755', '120000'].includes(mode)) throw new Error('Unsupported Git index mode: ' + mode);
        if (worktree && (tag === 'S' || tag === 's' || tag !== tag.toUpperCase())) {
            problems.push('Hidden working-tree path (' + tag + '): ' + JSON.stringify(file));
            continue;
        }
        if (!['H', 'h', 'S', 's'].includes(tag)) throw new Error('Unexpected Git index tag: ' + tag);
        entries.push({ path: file, blob, mode });
    }
    if (problems.length) {
        const unique = [...new Set(problems)];
        throw new Error('Incomplete Git index evidence (' + unique.length + ' paths):\n' + unique.slice(0, 20).join('\n') +
            (unique.length > 20 ? '\nAdditional affected paths: ' + (unique.length - 20) : '') +
            '\nResolve conflicts or use a clean, fully materialized checkout before verification.');
    }
    return entries;
}
function readIndexEvidence(repo: string, worktree = true): IndexEntry[] {
    return parseIndexEvidence(git(repo, ['ls-files', '-v', '-s', '-z']), worktree);
}

function ext(p: string): string {
    const b = p.slice(p.lastIndexOf('/') + 1);
    const i = b.lastIndexOf('.');
    return i < 0 ? '' : b.slice(i + 1).toLowerCase();
}

/* paths from the repository root: '**' any depth ('**' + '/' also none), '*' inside one folder, '?' one character */
function globToRegex(g: string): RegExp {
    let s = '';
    for (let i = 0; i < g.length; i++) {
        const c = g[i]!;
        if (c === '*' && g[i + 1] === '*') {
            i++;
            if (g[i + 1] === '/') { s += '(?:.*/)?'; i++; } else s += '.*';
        } else if (c === '*') s += '[^/]*';
        else if (c === '?') s += '[^/]';
        else s += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
    return new RegExp('^' + s + '$');
}
function globMatcher<T extends GlobSpec>(list?: readonly T[]): (p: string) => T | null {
    const res = (list || []).map((e) => ({ re: globToRegex(typeof e === 'string' ? e : (e.glob || e.path || '')), entry: e }));
    return (p: string) => { for (const r of res) if (r.re.test(p)) return r.entry; return null; };
}

function inventory(repo: string, opts?: InventoryOpts): InventoryResult {
    const o = opts || {};
    const resolvedRepo = path.resolve(repo);
    const byPath = new Map<string, InventoryFile>();
    for (const entry of readIndexEvidence(resolvedRepo, o.worktree !== false)) {
        const p = entry.path;
        byPath.set(p, { path: p, blob: entry.blob, size: 0, ext: ext(p), text: false });
    }
    const exist = new Set(byPath.keys());
    /* one git status for the working tree (each git start costs a lot on a busy Windows machine):
       deleted files are gone, new files that are not ignored are there, changed files are read from disk */
    let changed: Set<string> | null = null;
    if (o.worktree !== false) {
        changed = new Set<string>();
        const st = git(resolvedRepo, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames']).split('\0');
        for (const e of st) {
            if (e.length < 4) continue;
            const x = e[0], y = e[1], p = e.slice(3);
            if (x === '?' && y === '?') exist.add(p);
            else if (y === 'D' || (x === 'D' && !byPath.has(p))) exist.delete(p);
            else if (y !== ' ') changed.add(p);
        }
    }
    const files: InventoryFile[] = [];
    for (const f of byPath.values()) {
        if (!exist.has(f.path)) continue;
        if (o.sizes !== false) {
            try { f.size = fs.statSync(path.join(resolvedRepo, f.path)).size; } catch (e) { f.size = 0; }
        }
        f.text = TEXT_EXT.has(f.ext) && f.size <= MAX_TEXT;
        files.push(f);
    }
    const dirs = new Set<string>();
    const lower = new Map<string, string[]>();
    for (const p of exist) {
        let i = p.indexOf('/');
        while (i >= 0) { dirs.add(p.slice(0, i)); i = p.indexOf('/', i + 1); }
        const k = p.toLowerCase();
        if (!lower.has(k)) lower.set(k, []);
        (lower.get(k) as string[]).push(p);
    }
    for (const d of dirs) { const k = d.toLowerCase(); if (!lower.has(k)) lower.set(k, [d]); }
    const sorted = Array.from(exist).sort();
    return { repo: resolvedRepo, files, byPath, exist, dirs, lower, sorted, changed };
}

/* untracked files are read too (for the integrity test) when they are text */
function textFiles(inv: InventoryResult): string[] {
    const out = inv.files.filter((f) => f.text).map((f) => f.path);
    for (const p of inv.exist) {
        if (inv.byPath.has(p)) continue;
        if (!TEXT_EXT.has(ext(p))) continue;
        try { if (fs.statSync(path.join(inv.repo, p)).size <= MAX_TEXT) out.push(p); } catch (e) { /* gone */ }
    }
    return out;
}

/* the text of many files at once: unchanged tracked files come from git's object store in one process
   (opening thousands of files one by one is slow on Windows while a virus scanner checks each one);
   changed and new files from the disk. Line numbers are the same (only line endings may differ). */
/* one git cat-file --batch response: exact header, object id, size and terminator per requested blob;
   the whole batch is validated before any entry is committed to out */
interface BatchBlob { path: string; blob: string }
function readBatchTexts(buf: Buffer, part: readonly BatchBlob[], out: Map<string, string>): void {
    let pos = 0;
    const decoded = new Map<string, string>();
    for (const f of part) {
        const nl = buf.indexOf(10, pos);
        if (nl < 0) throw Error('Missing Git batch header: ' + f.path);
        const header = buf.toString('latin1', pos, nl);
        const match = /^([0-9a-f]{40}|[0-9a-f]{64}) blob (0|[1-9][0-9]*)$/.exec(header);
        if (!match || match[1] !== f.blob)
            throw Error('Unexpected Git batch object: ' + f.path + ' / ' + header);
        const size = Number(match[2]);
        const start = nl + 1;
        if (!Number.isSafeInteger(size) || size > buf.length - start - 1 || buf[start + size] !== 10)
            throw Error('Truncated or malformed Git batch body: ' + f.path);
        if (decoded.has(f.path) || out.has(f.path)) throw Error('Duplicate Git batch path: ' + f.path);
        decoded.set(f.path, buf.toString('utf8', start, start + size));
        pos = start + size + 1;
    }
    if (pos !== buf.length) throw Error('Unexpected trailing Git batch bytes');
    for (const [file, text] of decoded) out.set(file, text);
}
/* a scan that claims to be exhaustive has exactly the requested paths (an empty text is an entry) */
function requireCompleteTextScan<T>(rels: readonly string[], entries: ReadonlyMap<string, T>, label: string): void {
    const wanted = new Set(rels);
    if (wanted.size !== rels.length) throw Error(label + ': duplicate requested paths');
    const missing = rels.filter(p => !entries.has(p));
    const unexpected = [...entries.keys()].filter(p => !wanted.has(p));
    if (missing.length || unexpected.length)
        throw Error(label + ': incomplete inventory; missing=' + missing.length + ' unexpected=' + unexpected.length +
            '\n' + [...missing.map(p => 'missing: ' + p), ...unexpected.map(p => 'unexpected: ' + p)].slice(0, 20).join('\n'));
}

function readTexts(inv: InventoryResult, rels: readonly string[]): Map<string, string> {
    const out = new Map<string, string>();
    const changed = inv.changed;
    const fromGit: InventoryFile[] = [];
    for (const rel of rels) {
        const f = inv.byPath.get(rel);
        if (changed && f && !changed.has(rel)) fromGit.push(f);
        else { try { out.set(rel, fs.readFileSync(path.join(inv.repo, rel), 'utf8')); } catch (e) { /* gone */ } }
    }
    for (let i = 0; i < fromGit.length; i += 2000) {
        const part = fromGit.slice(i, i + 2000);
        const buf = cp.execFileSync('git', ['cat-file', '--batch'], { cwd: inv.repo, input: part.map((f) => f.blob).join('\n') + '\n',
            maxBuffer: 1024 * 1024 * 1024, stdio: ['pipe', 'pipe', 'ignore'] });
        readBatchTexts(buf, part, out);
    }
    return out;
}

/* text files of another repository (read only), for cross-repository references: Map(rel -> text) */
function otherRepoTexts(dir: string): Map<string, string> | null {
    let inv: InventoryResult;
    try { inv = inventory(dir); } catch (e) { return null; }
    const rels = textFiles(inv);
    const texts = readTexts(inv, rels);
    requireCompleteTextScan(rels, texts, 'external text inventory: ' + inv.repo);
    return texts;
}

function readJson<T = unknown>(file: string, fallback?: T): T {
    /* \s also matches a byte order mark */
    try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\s+/, '')) as T; } catch (e: unknown) {
        if (fallback !== undefined) return fallback;
        throw new Error(file + ': ' + (e instanceof Error ? e.message : String(e)));
    }
}

/* the files changed since the branch left base (default origin/master): the union of the paths that
 * differ between the merge base and HEAD (committed), HEAD and the index (staged), the index and the
 * working tree (unstaged), plus new files that are not ignored. Each boundary is compared on its own,
 * so a change that a later stage reverses (staged then restored in the working tree, committed then
 * restored or reversed in the index) still counts: a conservative union of endpoint diffs, not every
 * commit in between, and the index and working tree are not frozen between the git calls. Without a
 * merge base (no such ref, a shallow clone) the committed part is left out and it says so on stderr.
 * The returned list carries from (the merge base, or 'HEAD') and fallback (true without a merge base);
 * it throws when HEAD moves while the paths are listed, and on hidden working-tree paths or unmerged
 * stages in the index (readIndexEvidence). */
type ChangedPaths = string[] & { from: string; fallback: boolean };
function changedFiles(repo: string, base?: string): ChangedPaths {
    const baseRef = base || 'origin/master';
    const head = git(repo, ['rev-parse', '--verify', 'HEAD^{commit}']).trim();
    /* paths hidden from status and diff, or unmerged stages, would make the diffs below incomplete */
    readIndexEvidence(repo);
    let from = '', why = '';
    try {
        const baseCommit = git(repo, ['rev-parse', '--verify', '--end-of-options', baseRef + '^{commit}']).trim();
        from = git(repo, ['merge-base', baseCommit, head]).trim();
    } catch (e: unknown) {
        why = (e instanceof Error ? e.message : String(e)).split('\n')[0]!;
    }
    const fallback = !from;
    if (fallback) {
        from = head;
        console.error('warning: no merge base of ' + baseRef + ' and HEAD' + (why ? ' (' + why + ')' : '') +
            ': committed branch changes are unavailable; reporting staged, unstaged and untracked paths only (git fetch origin, or --base <ref>)');
    }
    const out = new Set<string>();
    const add = (args: string[]): void => {
        for (const p of git(repo, args).split('\0')) if (p) out.add(p);
    };
    const diff = ['diff', '--name-only', '--no-renames', '--no-ext-diff', '-z'];
    if (!fallback) add([...diff, from, head, '--']);
    add([...diff, '--cached', head, '--']);
    add([...diff, '--']);
    add(['ls-files', '--others', '--exclude-standard', '-z']);
    if (git(repo, ['rev-parse', '--verify', 'HEAD^{commit}']).trim() !== head)
        throw new Error('HEAD changed during change inventory; rerun verification');
    return Object.assign([...out].sort(), { from: fallback ? 'HEAD' : from, fallback });
}

const api = { inventory, textFiles, readTexts, readBatchTexts, requireCompleteTextScan, otherRepoTexts, globToRegex, globMatcher, readJson, git, ext, TEXT_EXT, changedFiles, parseIndexEvidence, readIndexEvidence };
Object.assign(module.exports, api);

if (require.main === module) {
    const inv = inventory(process.argv[2] || path.resolve(__dirname, '..', '..'));
    const total = inv.files.reduce((a, f) => a + f.size, 0);
    console.log(inv.files.length + ' tracked files, ' + (total / 1048576).toFixed(1) + ' MiB, ' +
        inv.files.filter((f) => f.text).length + ' text files, ' + inv.dirs.size + ' folders');
}
export = api;
