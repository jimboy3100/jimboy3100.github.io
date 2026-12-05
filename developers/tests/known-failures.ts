/* Known failures of the node tests (fixtures/known-failures.json, lib/known-failures.ts), as run.js --node
 * and developers/tools/verify.js read them: a listed failure is KNOWN, an unlisted one a FAIL; a listed
 * test that passes fails the run as a stale known failure; an expired entry, a FAIL line outside the
 * listed ones and a malformed list fail too. The real list must parse, name real tests and leave out
 * public-url-contract. The last part runs run.js --node and verify.js with a temporary list that names
 * a passing test (waves, deathrecap): both fail the run as a stale known failure.
 * node developers/tests/known-failures.js */
'use strict';
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');
import cp = require('node:child_process');
import kf = require('./lib/known-failures');
import testEntries = require('./lib/test-entrypoints');

let fail = 0;
const check = (name: string, ok: boolean, info?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + String(info).slice(0, 400) + ']'));
    if (!ok) fail++;
};
const throws = (f: () => unknown, re: RegExp): boolean => { try { f(); return false; } catch (e: unknown) { return re.test(e instanceof Error ? e.message : String(e)); } };
const row = (o: Record<string, unknown> = {}): Record<string, unknown> => ({ test: 'waves', reason: 'r', owner: 'o', expiry: '2099-12-31', ...o });
const tests = new Set(['waves', 'i18n']);

/* 1. the list's form */
check('a well-formed list parses', kf.parseKnownFailures({ failures: [row()] }, tests).get('waves')?.owner === 'o');
check('a missing field fails', throws(() => kf.parseKnownFailures({ failures: [row({ owner: undefined })] }), /"owner" must be a non-empty string/));
check('an empty reason fails', throws(() => kf.parseKnownFailures({ failures: [row({ reason: ' ' })] }), /"reason"/));
check('a date that is no date fails', throws(() => kf.parseKnownFailures({ failures: [row({ expiry: '2027-02-30' })] }), /"expiry" must be a date/));
check('an unknown field fails', throws(() => kf.parseKnownFailures({ failures: [row({ until: 'x' })] }), /unknown field until/));
check('a test listed twice fails', throws(() => kf.parseKnownFailures({ failures: [row(), row()] }), /listed twice/));
check('an entry naming no test fails', throws(() => kf.parseKnownFailures({ failures: [row({ test: 'nosuch' })] }, tests), /no such node test/));
check('a bad pattern fails', throws(() => kf.parseKnownFailures({ failures: [row({ lines: ['('] })] }), /bad pattern/));
check('no failures array fails', throws(() => kf.parseKnownFailures({}), /"failures" must be an array/));

/* 2. the verdicts */
const day = '2027-01-01';
const entry = kf.parseKnownFailures({ failures: [row({ expiry: day, lines: ['^FAIL strict file monitor/'] })] }).get('waves')!;
const plain = kf.parseKnownFailures({ failures: [row({ expiry: day })] }).get('waves')!;
check('unlisted and passing: ok', kf.judge(undefined, true, '', day).verdict === 'ok');
check('unlisted and failing: FAIL', kf.judge(undefined, false, 'FAIL x', day).verdict === 'FAIL');
check('listed and failing as listed: KNOWN', kf.judge(entry, false, 'ok   a\nFAIL strict file monitor/index.html has hard-coded text: x\n', day).verdict === 'KNOWN');
check('listed without lines and failing: KNOWN', kf.judge(plain, false, 'anything', day).verdict === 'KNOWN');
const stale = kf.judge(entry, true, 'ok   all', day);
check('listed and passing: FAIL as a stale known failure', stale.verdict === 'FAIL' && /stale known failure/.test(stale.note), stale.note);
const expired = kf.judge(plain, false, 'FAIL x', '2027-01-02');
check('listed and failing after its expiry: FAIL', expired.verdict === 'FAIL' && /expired known failure/.test(expired.note), expired.note);
check('listed and passing after its expiry: FAIL', kf.judge(plain, true, '', '2027-01-02').verdict === 'FAIL');
const outside = kf.judge(entry, false, 'FAIL strict file monitor/index.html has hard-coded text\nFAIL something new\n', day);
check('a FAIL line outside the listed ones: FAIL', outside.verdict === 'FAIL' && /something new/.test(outside.note), outside.note);
check('no listed FAIL line at all (a crash): FAIL', kf.judge(entry, false, 'TypeError: x', day).verdict === 'FAIL');
check('--known-failures FILE and =FILE', kf.fileArg(['--known-failures', 'a.json']) === path.resolve('a.json') &&
    kf.fileArg(['--known-failures=b.json']) === path.resolve('b.json') && kf.fileArg([]) === kf.DEFAULT_FILE);

/* 3. the real list */
const features = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'features.json'), 'utf8')) as { legacyTestAliases?: Record<string, string[]> };
const entries = testEntries.discoverTestEntries(__dirname, features.legacyTestAliases || {});
let real: kf.KnownTable | null = null;
try { real = kf.loadKnownFailures(kf.DEFAULT_FILE, new Set(entries.keys())); } catch (e: unknown) { check('fixtures/known-failures.json parses', false, e); }
if (real) {
    check('fixtures/known-failures.json parses and names real tests', true);
    check('public-url-contract is not a known failure (its line-ending fix is on master)', !real.has('public-url-contract'));
    check('no entry of the list has expired', [...real.values()].every(e => e.expiry >= kf.today()), [...real.values()].map(e => e.test + ' ' + e.expiry).join(', '));
}

/* 4. run.js --node and verify.js with a list naming a passing test */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-known-failures-'));
try {
    const write = (name: string, failures: unknown[]): string => { const f = path.join(dir, name); fs.writeFileSync(f, JSON.stringify({ failures })); return f; };
    const staleList = write('stale.json', [row({ test: 'waves' }), row({ test: 'deathrecap' })]);
    const run = (argv: string[]) => cp.spawnSync(process.execPath, argv, { encoding: 'utf8', timeout: 240000 });
    let r = run([path.join(__dirname, 'run.js'), '--node', '--node-only', '--tests', 'waves', '--known-failures', staleList]);
    let out = (r.stdout || '') + (r.stderr || '');
    check('run.js --node: a listed test that passes fails the run as a stale known failure',
        r.status === 1 && /node waves\.js: FAIL .*stale known failure/.test(out) && /RESULT: FAIL/.test(out), out.trim().split('\n').slice(-4).join(' / '));
    r = run([path.join(__dirname, 'run.js'), '--node', '--node-only', '--tests', 'waves', '--known-failures', write('bad.json', [row({ test: 'nosuch' })])]);
    out = (r.stdout || '') + (r.stderr || '');
    check('run.js --node: a list naming no test stops the run', r.status === 1 && /no such node test/.test(out), out.trim());
    r = run([path.join(__dirname, 'run.js'), '--node', '--node-only', '--tests', 'waves', '--known-failures', write('empty.json', [])]);
    check('run.js --node: the same test without an entry passes', r.status === 0 && /RESULT: PASS/.test(r.stdout || ''), (r.stdout || '').trim().split('\n').slice(-3).join(' / '));
    r = run([path.join(__dirname, '..', 'tools', 'verify.js'), 'deathrecap', '--known-failures', staleList]);
    out = (r.stdout || '') + (r.stderr || '');
    check('verify.js: a listed test that passes fails the run as a stale known failure',
        r.status === 1 && /FAIL deathrecap .*stale known failure/.test(out), out.trim().split('\n').slice(-3).join(' / '));
} finally {
    fs.rmSync(dir, { recursive: true, force: true });
}

console.log(fail ? fail + ' failed' : 'known failures ok');
process.exit(fail ? 1 : 0);
