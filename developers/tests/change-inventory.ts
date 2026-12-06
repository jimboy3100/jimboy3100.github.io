/* Change inventory (developers/audit/inventory.ts changedFiles, used by developers/tools/verify.js
 * --changed and developers/tests/generated.js): the committed, staged and unstaged boundaries are
 * compared one by one, so a change that a later stage reverses is still listed where one net diff
 * against the merge base lists nothing (staged then restored in the working tree, committed then
 * restored, committed then reversed in the index). Also: untracked but not ignored files, staged and
 * unstaged deletions, both names of a rename, unusual file names, one entry per path, the fallback
 * without a merge base (a missing or option-like base), a merge base of diverged branches,
 * intent-to-add, and a folder that is no repository. Every case runs in its own temporary repository;
 * the checkout is never touched. */
'use strict';
import assert = require('node:assert/strict');
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');
import cp = require('node:child_process');

interface InventoryApi {
    changedFiles(repo: string, base?: string): string[] & { from: string; fallback: boolean };
}
/* the generated inventory.js of another TypeScript project: required by its shape */
const { changedFiles } = require('../audit/inventory.js') as InventoryApi;

interface Fixture {
    dir: string;
    git(...args: string[]): string;
    put(name: string, value: string): void;
    actual(base?: string): string[];
    old(): string[];
}
let cases = 0;
function gitIn(dir: string): (...args: string[]) => string {
    return (...args: string[]): string => cp.execFileSync('git', args, {
        cwd: dir, stdio: ['ignore', 'pipe', 'pipe']
    }).toString().trim();
}
function putIn(dir: string): (p: string, s: string) => void {
    return (p: string, s: string): void => {
        fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true });
        fs.writeFileSync(path.join(dir, p), s);
    };
}
/* the base repository is built once (each git start costs a lot on a busy Windows machine) and copied
 * into a fresh folder per case, so every case still starts from the same untouched repository */
let template = '';
function baseRepository(): string {
    if (template) return template;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-change-base-'));
    template = dir;
    const git = gitIn(dir), put = putIn(dir);
    git('init', '-q', '-b', 'master');
    git('config', 'user.name', 'Regression');
    git('config', 'user.email', 'fixture@example.invalid');
    git('config', 'core.autocrlf', 'false');
    git('config', 'commit.gpgsign', 'false');
    put('a.ts', 'base\n'); put('b.js', 'base\n');
    put('.gitignore', 'ignored.tmp\n');
    git('add', '.'); git('commit', '-qm', 'base'); git('branch', 'baseline');
    return dir;
}
function fixture(fn: (f: Fixture) => void): void {
    cases++;
    const base = baseRepository();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-change-'));
    const git = gitIn(dir), put = putIn(dir);
    try {
        fs.cpSync(base, dir, { recursive: true });
        fn({ dir, git, put,
            actual: (base = 'baseline') => Array.from(changedFiles(dir, base)),
            /* the former single net diff against the merge base */
            old: () => git('diff', '--name-only', '--no-renames', 'baseline', '--').split('\n').filter(Boolean)
        });
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
function assertChangeInventory(): void {
    fixture(({ actual }) => assert.deepEqual(actual(), []));
    fixture(({ actual, put }) => { put('a.ts', 'changed'); assert.deepEqual(actual(), ['a.ts']); });
    fixture(({ actual, put, git }) => {
        put('a.ts', 'changed'); git('add', 'a.ts');
        assert.deepEqual(actual(), ['a.ts']);
    });
    /* staged, then the working tree restored without updating the index */
    fixture(({ actual, old, put, git }) => {
        put('a.ts', 'changed'); git('add', 'a.ts'); put('a.ts', 'base\n');
        assert.deepEqual(old(), []); assert.deepEqual(actual(), ['a.ts']);
    });
    /* committed after the merge base, then restored in the working tree (and staged: a staged reversal) */
    for (const stageReversal of [false, true]) fixture(({ actual, old, put, git }) => {
        put('a.ts', 'changed'); git('add', 'a.ts'); git('commit', '-qm', 'change');
        put('a.ts', 'base\n'); if (stageReversal) git('add', 'a.ts');
        assert.deepEqual(old(), []); assert.deepEqual(actual(), ['a.ts']);
    });
    fixture(({ actual, put }) => {
        put('new.cts', 'x'); put('ignored.tmp', 'x');
        assert.deepEqual(actual(), ['new.cts']);
    });
    fixture(({ actual, git }) => { git('rm', '-q', 'a.ts'); assert.deepEqual(actual(), ['a.ts']); });
    fixture(({ actual, dir }) => {
        fs.unlinkSync(path.join(dir, 'a.ts')); assert.deepEqual(actual(), ['a.ts']);
    });
    fixture(({ actual, git }) => {
        git('mv', 'a.ts', 'renamed.ts'); assert.deepEqual(actual(), ['a.ts', 'renamed.ts']);
    });
    fixture(({ actual, put, git, dir }) => {
        put('new.cts', 'x'); git('add', 'new.cts'); fs.unlinkSync(path.join(dir, 'new.cts'));
        assert.deepEqual(actual(), ['new.cts']);
    });
    fixture(({ actual, put }) => {
        /* Windows does not permit a newline in a file name */
        const names = ['-x.ts', 'space name.cts', 'é.ts'];
        if (process.platform !== 'win32') names.push('line\nbreak.ts');
        for (const n of names) put(n, 'x');
        assert.deepEqual(actual(), names.sort());
    });
    /* one path changed at all three boundaries is listed once */
    fixture(({ actual, put, git }) => {
        put('a.ts', 'commit'); git('add', 'a.ts'); git('commit', '-qm', 'commit');
        put('a.ts', 'stage'); git('add', 'a.ts'); put('a.ts', 'worktree');
        assert.deepEqual(actual(), ['a.ts']);
    });
    /* no merge base: the staged and working tree boundaries still count */
    fixture(({ dir, put, git }) => {
        put('a.ts', 'stage'); git('add', 'a.ts'); put('a.ts', 'base\n');
        const r = changedFiles(dir, 'nonexistent');
        assert.equal(r.fallback, true); assert.equal(r.from, 'HEAD');
        assert.deepEqual([...r], ['a.ts']);
    });
    fixture(({ dir }) => assert.equal(changedFiles(dir, '--help').fallback, true));
    fixture(({ actual, git, put }) => {
        git('checkout', '-qb', 'other'); put('b.js', 'other');
        git('add', 'b.js'); git('commit', '-qm', 'other');
        git('checkout', '-q', 'master'); put('a.ts', 'ours');
        git('add', 'a.ts'); git('commit', '-qm', 'ours');
        assert.deepEqual(actual('other'), ['a.ts']);
    });
    fixture(({ actual, git, put }) => {
        put('new.ts', 'content'); git('add', '-N', 'new.ts');
        assert.deepEqual(actual(), ['new.ts']);
    });
    cases++;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-no-git-'));
    try { assert.throws(() => changedFiles(dir, 'baseline')); }
    finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
try { assertChangeInventory(); }
finally { if (template) fs.rmSync(template, { recursive: true, force: true }); }
console.log('change inventory: ' + cases + ' cases ok');
