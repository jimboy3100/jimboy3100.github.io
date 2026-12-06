/* The per-test time limits (fixtures/test-budgets.json, lib/test-budgets.ts) of run.js --node and
 * developers/tools/verify.js: the file parses and names real tests; a malformed entry or one naming no
 * test is refused; the limit of a test (quickSeconds, a slow entry, jobsFactor with jobs above 1); the slow
 * tests are ordered first; and, spawning both runners with a temporary file, a passing test over its limit
 * fails the run as OVER BUDGET, the same test within a generous limit passes, a file naming no test stops
 * the run and --test-budgets off switches the limits off.
 * node developers/tests/test-budgets.js */
'use strict';
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');
import cp = require('node:child_process');
import tb = require('./lib/test-budgets');
import testEntries = require('./lib/test-entrypoints');

let fail = 0;
const check = (name: string, ok: unknown, extra?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (!ok && extra !== undefined ? '  (' + String(extra) + ')' : ''));
    if (!ok) fail++;
};
const throwsWith = (fn: () => unknown, re: RegExp): boolean => {
    try { fn(); return false; } catch (e: unknown) { return re.test(e instanceof Error ? e.message : String(e)); }
};

/* 1. the fixture */
const features: unknown = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'features.json'), 'utf8'));
const aliases: Record<string, string[]> = {};
if (features && typeof features === 'object' && 'legacyTestAliases' in features && features.legacyTestAliases && typeof features.legacyTestAliases === 'object')
    for (const [k, v] of Object.entries(features.legacyTestAliases)) if (Array.isArray(v)) aliases[k] = v.filter((s: unknown): s is string => typeof s === 'string');
const entries = testEntries.discoverTestEntries(__dirname, aliases);
const ids = new Set(entries.keys());
let real: tb.TestBudgets | null = null;
try { real = tb.loadTestBudgets(tb.DEFAULT_FILE, ids); } catch (e: unknown) { check('fixtures/test-budgets.json parses', false, e); }
if (real) {
    check('fixtures/test-budgets.json parses and names real tests; quick tests get 10 s', real.quickSeconds === 10 && real.jobsFactor >= 1);
    check('every slow entry says why (its measurement)', [...real.slow.values()].every(e => /\d/.test(e.why)));
    check('pixiscene is a quick test (its slow soak is pixiscene-deep)', !real.slow.has('pixiscene'));
}

/* 2. the parser and the limits */
const base = { quickSeconds: 10, jobsFactor: 2, slow: { generated: { seconds: 120, why: 'measured 80 s' } } };
const parsed = tb.parseTestBudgets(base, ids);
check('limitOf: a quick test 10 s alone, 20 s with jobs 4', tb.limitOf(parsed, 'waves', 1) === 10 && tb.limitOf(parsed, 'waves', 4) === 20);
check('limitOf: a slow entry its own seconds (times jobsFactor with jobs above 1)', tb.limitOf(parsed, 'generated', 1) === 120 && tb.limitOf(parsed, 'generated', 2) === 240);
check('overBudget: a note naming the test and both times, nothing within the limit or without limits',
    tb.overBudget(parsed, 'waves', 1, 10.5) === 'OVER BUDGET waves (10.5 s > 10 s)' && tb.overBudget(parsed, 'waves', 1, 10) === '' && tb.overBudget(null, 'waves', 1, 999) === '');
check('slowFirst: the slow tests first, the rest in their order',
    JSON.stringify(tb.slowFirst(parsed, ['a.js', 'generated.js', 'b.js'], testEntries.testId)) === '["generated.js","a.js","b.js"]');
check('an entry naming no test is refused', throwsWith(() => tb.parseTestBudgets({ ...base, slow: { nosuch: { seconds: 20, why: '1' } } }, ids), /no such node test/));
check('a tools/ entry needs its file', throwsWith(() => tb.parseTestBudgets({ ...base, slow: { 'tools/nosuch': { seconds: 20, why: '1' } } }, ids), /no such node test/) &&
    !throwsWith(() => tb.parseTestBudgets({ ...base, slow: { 'tools/typecheck': { seconds: 20, why: '1' } } }, ids), /./));
check('a slow entry within quickSeconds, without why, or an unknown field is refused',
    throwsWith(() => tb.parseTestBudgets({ ...base, slow: { waves: { seconds: 5, why: '1' } } }, ids), /within quickSeconds/) &&
    throwsWith(() => tb.parseTestBudgets({ ...base, slow: { waves: { seconds: 20 } } }, ids), /"why"/) &&
    throwsWith(() => tb.parseTestBudgets({ ...base, skip: [] }, ids), /unknown field/) &&
    throwsWith(() => tb.parseTestBudgets({ ...base, jobsFactor: 0.5 }, ids), /at least 1/));
check('fileArg: the fixture, a file, off', tb.fileArg([]) === tb.DEFAULT_FILE && tb.fileArg(['--test-budgets', 'x.json']) === path.resolve('x.json') &&
    tb.fileArg(['--test-budgets=off']) === null && throwsWith(() => tb.fileArg(['--test-budgets']), /needs a file/));

/* 3. run.js --node and verify.js with a temporary file */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-test-budgets-'));
try {
    const write = (name: string, data: unknown): string => { const f = path.join(dir, name); fs.writeFileSync(f, JSON.stringify(data)); return f; };
    const tight = write('tight.json', { quickSeconds: 0.001, jobsFactor: 1, slow: {} });
    const generous = write('generous.json', { quickSeconds: 10, jobsFactor: 1, slow: { waves: { seconds: 240, why: 'self-test' } } });
    const run = (argv: string[]) => cp.spawnSync(process.execPath, argv, { encoding: 'utf8', timeout: 240000 });
    const runJs = path.join(__dirname, 'run.js'), verifyJs = path.join(__dirname, '..', 'tools', 'verify.js');
    let r = run([runJs, '--node', '--node-only', '--tests', 'waves', '--test-budgets', tight]);
    let out = (r.stdout || '') + (r.stderr || '');
    check('run.js --node: a passing test over its limit fails the run as OVER BUDGET',
        r.status === 1 && /node waves\.js: ok .*OVER BUDGET waves \(/.test(out) && /1 OVER BUDGET \(waves\)/.test(out) && /RESULT: FAIL/.test(out), out.trim().split('\n').slice(-3).join(' / '));
    r = run([runJs, '--node', '--node-only', '--tests', 'waves', '--test-budgets', generous]);
    out = (r.stdout || '') + (r.stderr || '');
    check('run.js --node: the same test within a generous limit passes', r.status === 0 && /RESULT: PASS/.test(out), out.trim().split('\n').slice(-3).join(' / '));
    r = run([runJs, '--node', '--node-only', '--tests', 'waves', '--test-budgets', 'off']);
    out = (r.stdout || '') + (r.stderr || '');
    check('run.js --node: --test-budgets off passes', r.status === 0 && /RESULT: PASS/.test(out), out.trim().split('\n').slice(-3).join(' / '));
    r = run([runJs, '--node', '--node-only', '--tests', 'waves', '--test-budgets', write('bad.json', { quickSeconds: 10, jobsFactor: 1, slow: { nosuch: { seconds: 20, why: 'x' } } })]);
    out = (r.stdout || '') + (r.stderr || '');
    check('run.js --node: a file naming no test stops the run', r.status === 1 && /no such node test/.test(out), out.trim());
    r = run([verifyJs, 'deathrecap', '--test-budgets', tight]);
    out = (r.stdout || '') + (r.stderr || '');
    check('verify.js: a passing test over its limit exits 1 with OVER BUDGET',
        r.status === 1 && /^ok {3}deathrecap /m.test(out) && /^OVER BUDGET deathrecap \(/m.test(out), out.trim().split('\n').slice(-3).join(' / '));
    r = run([verifyJs, 'deathrecap', '--test-budgets', 'off']);
    out = (r.stdout || '') + (r.stderr || '');
    check('verify.js: --test-budgets off passes', r.status === 0 && !/OVER BUDGET/.test(out), out.trim().split('\n').slice(-3).join(' / '));
} finally {
    fs.rmSync(dir, { recursive: true, force: true });
}

console.log(fail ? fail + ' failed' : 'test budgets ok');
process.exit(fail ? 1 : 0);
