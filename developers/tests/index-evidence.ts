/* Git index evidence (developers/audit/inventory.ts parseIndexEvidence / readIndexEvidence, used by
 * inventory() and changedFiles()): a path Git hides from status and diff (assume-unchanged,
 * skip-worktree, both flags, a skip-worktree path missing from disk) and an unmerged index make a
 * working-tree audit fail instead of reporting a clean tree; an index-only read accepts the hidden flags
 * but never unmerged stages. Also the parser on its own: malformed, truncated and duplicate records,
 * unknown tags and modes, submodules, executable and symlink modes, SHA-256 object ids. Every Git case
 * runs in its own temporary repository; the checkout is never touched. */
'use strict';
import assert = require('node:assert/strict');
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');
import cp = require('node:child_process');

interface IndexEntry { path: string; blob: string; mode: string }
interface IndexApi {
    parseIndexEvidence(raw: string, worktree: boolean): IndexEntry[];
    readIndexEvidence(repo: string, worktree?: boolean): IndexEntry[];
    inventory(repo: string, opts?: { sizes?: boolean; worktree?: boolean }): { exist: Set<string> };
    changedFiles(repo: string, base?: string): string[];
}
/* the generated inventory.js of another TypeScript project: required by its shape */
const api = require('../audit/inventory.js') as IndexApi;

type Git = (...args: string[]) => string;
let cases = 0;
function fixture(fn: (dir: string, git: Git, put: (s: string) => void) => void): void {
    cases++;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-index-'));
    const git: Git = (...args) => cp.execFileSync('git', args, {
        cwd: dir, stdio: ['ignore', 'pipe', 'pipe']
    }).toString();
    const put = (s: string): void => fs.writeFileSync(path.join(dir, 'a.ts'), s);
    try {
        git('init', '-q', '-b', 'master');
        git('config', 'user.name', 'Regression');
        git('config', 'user.email', 'fixture@example.invalid');
        git('config', 'core.autocrlf', 'false');
        git('config', 'commit.gpgsign', 'false');
        put('base\n');
        git('add', 'a.ts');
        git('commit', '-qm', 'base');
        git('branch', 'baseline');
        fn(dir, git, put);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const oid = 'a'.repeat(40);
const row = (tag = 'H', mode = '100644', blob = oid, stage = '0', name = 'a.ts'): string =>
    tag + ' ' + mode + ' ' + blob + ' ' + stage + '\t' + name + '\0';
const one = (raw: string, worktree: boolean): IndexEntry => {
    const entries = api.parseIndexEvidence(raw, worktree);
    assert.equal(entries.length, 1);
    return entries[0] as IndexEntry;
};

function assertParser(): void {
    assert.deepEqual(api.parseIndexEvidence('', true), []);
    assert.deepEqual(api.parseIndexEvidence(row(), true), [{ path: 'a.ts', blob: oid, mode: '100644' }]);
    assert.deepEqual(api.parseIndexEvidence(row('H', '160000'), true), []);
    assert.equal(one(row('H', '100644', 'b'.repeat(64)), true).blob, 'b'.repeat(64));
    assert.equal(one(row('H', '100755'), true).mode, '100755');
    assert.equal(one(row('H', '120000'), true).mode, '120000');
    /* names keep tabs, newlines and spaces: only NUL ends a record */
    assert.equal(one(row('H', '100644', oid, '0', 'tab\tand\nline .ts'), true).path, 'tab\tand\nline .ts');
    for (const raw of [row().slice(0, -1), 'garbage\0', row('H', '100644', 'bad'),
        row('H', '100644', oid, '0', ''), row() + row(), row('X'), row('H', '100000'), row('HH')]) {
        assert.throws(() => api.parseIndexEvidence(raw, true));
    }
    for (const tag of ['h', 'S', 's']) {
        assert.throws(() => api.parseIndexEvidence(row(tag), true), /Hidden working-tree/);
        assert.equal(one(row(tag), false).path, 'a.ts');
    }
    for (const stage of ['1', '2', '3']) {
        for (const worktree of [true, false]) {
            assert.throws(() => api.parseIndexEvidence(row('M', '100644', oid, stage), worktree), /Unmerged/);
            /* an unmerged submodule is unmerged too */
            assert.throws(() => api.parseIndexEvidence(row('M', '160000', oid, stage), worktree), /Unmerged/);
        }
    }
    /* every affected path is reported once, at most 20 by name */
    let many = '';
    for (let i = 0; i < 25; i++) many += row('S', '100644', oid, '0', 'f' + i + '.ts');
    assert.throws(() => api.parseIndexEvidence(many, true), /\(25 paths\)[\s\S]*Additional affected paths: 5/);
}

function assertGit(): void {
    fixture((dir, git) => {
        assert.equal(one(git('ls-files', '-v', '-s', '-z'), true).blob, git('rev-parse', ':a.ts').trim());
        assert.equal(api.readIndexEvidence(dir)[0]?.blob, git('rev-parse', ':a.ts').trim());
        assert.deepEqual(Array.from(api.changedFiles(dir, 'baseline')), []);
    });
    /* hidden edits: status and the diff both see nothing */
    for (const flags of [['--assume-unchanged'], ['--skip-worktree'], ['--assume-unchanged', '--skip-worktree']]) {
        fixture((dir, git, put) => {
            for (const flag of flags) git('update-index', flag, 'a.ts');
            put('changed\n');
            assert.equal(git('status', '--porcelain=v1'), '');
            assert.equal(git('diff', '--name-only', 'HEAD', '--'), '');
            assert.throws(() => api.readIndexEvidence(dir), /Hidden working-tree/);
            assert.throws(() => api.inventory(dir, { sizes: false }), /Hidden working-tree/);
            assert.throws(() => api.changedFiles(dir, 'baseline'), /Hidden working-tree/);
            assert.equal(api.readIndexEvidence(dir, false).length, 1);
            assert.ok(api.inventory(dir, { sizes: false, worktree: false }).exist.has('a.ts'));
        });
    }
    /* a skip-worktree path that is not on disk (as in a sparse checkout) */
    fixture((dir, git) => {
        git('update-index', '--skip-worktree', 'a.ts');
        fs.unlinkSync(path.join(dir, 'a.ts'));
        assert.equal(git('status', '--porcelain=v1'), '');
        assert.throws(() => api.inventory(dir), /Hidden working-tree/);
        assert.throws(() => api.changedFiles(dir, 'baseline'), /Hidden working-tree/);
    });
    /* a real conflicting merge: stages 1, 2 and 3, in both modes */
    fixture((dir, git, put) => {
        git('checkout', '-qb', 'other');
        put('other\n'); git('commit', '-qam', 'other');
        git('checkout', '-q', 'master');
        put('ours\n'); git('commit', '-qam', 'ours');
        assert.throws(() => git('merge', 'other'));
        assert.equal(git('ls-files', '-s', '-z').split('\0').filter(Boolean).length, 3);
        assert.throws(() => api.readIndexEvidence(dir), /Unmerged/);
        assert.throws(() => api.readIndexEvidence(dir, false), /Unmerged/);
        assert.throws(() => api.inventory(dir), /Unmerged/);
        assert.throws(() => api.inventory(dir, { worktree: false }), /Unmerged/);
        assert.throws(() => api.changedFiles(dir, 'baseline'), /Unmerged/);
    });
    /* intent-to-add is a normal stage-zero entry */
    fixture((dir, git) => {
        fs.writeFileSync(path.join(dir, 'new.ts'), 'new');
        git('add', '-N', 'new.ts');
        assert.deepEqual(api.readIndexEvidence(dir).map((e) => e.path), ['a.ts', 'new.ts']);
        assert.deepEqual(Array.from(api.changedFiles(dir, 'baseline')), ['new.ts']);
    });
    /* the flag cleared again: the edit is visible and listed */
    fixture((dir, git, put) => {
        git('update-index', '--assume-unchanged', 'a.ts');
        put('changed');
        git('update-index', '--no-assume-unchanged', 'a.ts');
        assert.equal(api.readIndexEvidence(dir).length, 1);
        assert.deepEqual(Array.from(api.changedFiles(dir, 'baseline')), ['a.ts']);
    });
}
assertParser();
assertGit();
console.log('index evidence: parser and ' + cases + ' Git cases ok');
