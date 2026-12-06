/* The tracked-ignored rule (REPO-O2), for repo-integrity and as a command:
 *   node developers/tests/lib/tracked-ignored.js       (check the repository, then the self-test)
 *  - no file that git tracks is ignored by a committed .gitignore, except the ALLOWED paths (each with
 *    its reason); an ALLOWED path that is no longer tracked-and-ignored is reported as stale.
 * Only the committed .gitignore files count (--exclude-per-directory=.gitignore, not --exclude-standard,
 * which also reads .git/info/exclude and the user's global excludes file and so depends on the machine).
 * The top-level folder rule is not here: it lives in lib/folder-map.js (developers/LIFECYCLE.md), run by
 * docs.js. The self-test builds a temporary git repository: a force-added ignored file must fail, an
 * allowed one must not, and an allowed path that is not tracked must be stale. */
'use strict';
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');
import cp = require('node:child_process');

export interface AllowedEntry { path: string; reason: string }

export const ALLOWED: readonly AllowedEntry[] = [
    { path: 'LMexpress/bots/agario-bots2/package-lock.json', reason: 'lockfile of the downloadable bots package, kept for reproducible npm installs; the package .gitignore ignores it for user installs' },
];

/* the tracked files of root that a committed .gitignore ignores (forward slashes, as git prints them) */
export function trackedIgnored(root: string): string[] {
    const out = cp.execFileSync('git', ['-C', root, '-c', 'core.quotepath=false', 'ls-files', '-z', '--cached', '--ignored',
        '--exclude-per-directory=.gitignore'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    return [...new Set(out.split('\0').filter(Boolean))].sort();
}

/* fails: tracked files ignored and not allowed; stale: allowed paths that are not tracked-and-ignored */
export function checkTrackedIgnored(root: string, files: readonly string[] = trackedIgnored(root),
    allowed: readonly AllowedEntry[] = ALLOWED): { fails: string[]; stale: string[] } {
    const allowedPaths = new Set(allowed.map(a => a.path));
    const fails = files.filter(f => !allowedPaths.has(f)).map(f => f + ' is tracked but .gitignore ignores it ' +
        '(git rm --cached it, un-ignore it, or list it with a reason in tests/lib/tracked-ignored.ts ALLOWED)');
    const stale = [...allowedPaths].filter(p => !files.includes(p));
    return { fails, stale };
}

/* the rule on a temporary repository: passes when nothing ignored is tracked, fails on a force-added file */
export function trackedIgnoredSelfTest(): void {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-tracked-ignored-'));
    const git = (...args: string[]): void => { cp.execFileSync('git', ['-C', dir, ...args], { stdio: 'ignore' }); };
    const write = (rel: string, text: string): void => {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), text);
    };
    const fail = (what: string, got: { fails: string[]; stale: string[] }): never => {
        throw new Error('tracked-ignored self-test (' + what + '): fails [' + got.fails.join('; ') + '], stale [' + got.stale.join('; ') + ']');
    };
    try {
        git('init', '-q');
        write('.gitignore', 'temp/\n*.lock\n');
        write('a.txt', '');
        write('temp/x.txt', '');
        write('keep.lock', '');
        git('add', '-A');
        let got = checkTrackedIgnored(dir, undefined, []);
        if (got.fails.length || got.stale.length) fail('nothing ignored is tracked', got);
        git('add', '-f', 'temp/x.txt');
        got = checkTrackedIgnored(dir, undefined, []);
        if (got.fails.length !== 1 || !/^temp\/x\.txt is tracked but \.gitignore ignores it/.test(got.fails[0] || '')) fail('a force-added file under temp/', got);
        git('add', '-f', 'keep.lock');
        got = checkTrackedIgnored(dir, undefined, [{ path: 'keep.lock', reason: 'test' }, { path: 'gone.lock', reason: 'test' }]);
        if (got.fails.some(f => f.startsWith('keep.lock '))) fail('an allowed force-added file', got);
        if (!got.fails.some(f => f.startsWith('temp/x.txt '))) fail('the not-allowed file next to an allowed one', got);
        if (got.stale.join() !== 'gone.lock') fail('an allowed path that is not tracked', got);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

if (require.main === module) {
    const root = path.resolve(__dirname, '..', '..', '..');
    const { fails, stale } = checkTrackedIgnored(root);
    for (const f of fails) console.log('FAIL ' + f);
    for (const s of stale) console.log('note: tracked-ignored allowlist ' + s + ' is not tracked-and-ignored any more; the entry can go');
    let selfOk = true;
    try { trackedIgnoredSelfTest(); } catch (e) { selfOk = false; console.log('FAIL ' + (e instanceof Error ? e.message : String(e))); }
    if (!fails.length && selfOk) console.log('tracked-ignored: OK (' + ALLOWED.length + ' allowed; self-test passed)');
    process.exitCode = fails.length || !selfOk ? 1 : 0;
}
