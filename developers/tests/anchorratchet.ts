/* Text-anchor ratchet (T6): tests that cut code out of a source between two text anchors (calls of
 * a local cut or between helper, src.slice of src.indexOf) break when the source is reformatted or split.
 * They move to lib/source-ast.ts symbols(), which finds code by the name of what it declares.
 * This test counts those calls in each TypeScript source under developers/tests (out/ and
 * node_modules/ left out) against fixtures/anchor-baseline.json: no file may have more than its
 * baseline, a file without an entry none. --update lowers the baseline to the current counts
 * (never raises it). The baseline's astTests must each take code through lib/source-ast symbols().
 * --reformat also runs every test of astTests with LM_AST_REFORMAT=1, so source-ast parses a
 * temporary copy of each source with other whitespace (lib/source-ast.ts reformat), and expects
 * each to pass the same way.
 * node developers/tests/anchorratchet.js [--update] [--reformat] */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import cp = require('node:child_process');
import vm = require('node:vm');
import sourceAst = require('./lib/source-ast');

const TESTS = __dirname;
const ROOT = path.resolve(TESTS, '..', '..');
const BASELINE = path.join(TESTS, 'fixtures', 'anchor-baseline.json');
const ANCHOR = /\bcut\(|\bbetween\(|slice\(src\.indexOf/g;
const args = process.argv.slice(2);

interface Baseline {
    about: string;
    pattern: string;
    total: number;
    astTests: string[];
    files: Record<string, number>;
}

let fail = 0;
const check = (name: string, ok: boolean, info?: unknown): void => {
    console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || info === undefined ? '' : '  [' + String(info).slice(0, 600) + ']'));
    if (!ok) fail++;
};

const rel = (f: string): string => path.relative(ROOT, f).split(path.sep).join('/');
const count = (text: string): number => (text.match(ANCHOR) || []).length;

function sources(dir: string, out: string[] = []): string[] {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const f = path.join(dir, e.name);
        if (e.isDirectory()) { if (e.name !== 'out' && e.name !== 'node_modules') sources(f, out); }
        else if (/\.[cm]?ts$/.test(e.name) && !e.name.endsWith('.d.ts')) out.push(f);
    }
    return out;
}

/* 1. the counter itself */
check('counter: cut, between and slice of src.indexOf calls count; shortcut, a cut variable and src.slice(a) do not',
    count(['cu' + "t(src, 'a', 'b')", 'betwee' + "n(t, 'x', 'y')", 'src.slice(src' + ".indexOf('k'))", 'shortcut(1)', 'const cut = 2', 'src.slice(a)'].join('; ')) === 3);

/* 2. the counts against the baseline */
/* the baseline file, its form checked */
function readBaseline(): Baseline {
    const raw: unknown = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
    if (!raw || typeof raw !== 'object' || !('files' in raw) || !('astTests' in raw) || !('total' in raw) ||
        !('pattern' in raw) || !('about' in raw)) throw new Error(BASELINE + ': not an anchor baseline');
    const { about, pattern, total, astTests, files } = raw;
    const counts: Record<string, number> = {};
    if (files && typeof files === 'object') for (const [f, n] of Object.entries(files)) if (typeof n === 'number') counts[f] = n;
    if (typeof about !== 'string' || typeof pattern !== 'string' || typeof total !== 'number' || !Array.isArray(astTests) ||
        !astTests.every((t): t is string => typeof t === 'string') || !files || Object.keys(files).length !== Object.keys(counts).length) {
        throw new Error(BASELINE + ': a field has the wrong type');
    }
    return { about, pattern, total, astTests, files: counts };
}
const base = readBaseline();
const now: Record<string, number> = {};
for (const f of sources(TESTS).sort()) {
    const n = count(fs.readFileSync(f, 'utf8'));
    if (n) now[rel(f)] = n;
}
const total = Object.values(now).reduce((a, b) => a + b, 0);
check('baseline pattern is the one this test counts', base.pattern === ANCHOR.source, base.pattern);
const grown = Object.keys(now).filter(f => now[f] > (base.files[f] || 0))
    .map(f => f + ' ' + now[f] + ' > ' + (base.files[f] || 0));
check('no test source has more text anchors than fixtures/anchor-baseline.json', grown.length === 0,
    grown.join('; ') + ' (take the code through lib/source-ast.ts symbols() instead)');
const sum = Object.values(base.files).reduce((a, b) => a + b, 0);
check('baseline total is the sum of its files', base.total === sum, base.total + ' != ' + sum);
console.log('     text anchors: ' + total + ' (baseline ' + base.total + ')');

if (args.includes('--update')) {
    const files: Record<string, number> = {};
    for (const f of Object.keys(base.files).sort()) {
        const n = Math.min(base.files[f], now[f] || 0);
        if (n) files[f] = n;
    }
    const next: Baseline = { ...base, files, total: Object.values(files).reduce((a, b) => a + b, 0) };
    if (JSON.stringify(next) !== JSON.stringify(base)) {
        fs.writeFileSync(BASELINE, JSON.stringify(next, null, 1) + '\n');
        console.log('     baseline lowered to ' + next.total);
    }
}

/* 3. the migrated tests take code by symbol name */
for (const t of base.astTests) {
    const f = path.join(TESTS, t + '.ts');
    const text = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    check(t + '.ts takes code through lib/source-ast symbols()', /require\('\.\/lib\/source-ast'\)/.test(text) && /\.symbols\(/.test(text));
}

/* 4. symbols() on a small source, as written and reformatted */
/* the object has a method one, and one(1) is 2 */
const callsOne = (o: unknown): boolean => !!o && typeof o === 'object' && 'one' in o && typeof o.one === 'function' && o.one(1) === 2;
{
    const sample = [
        'var A = { one(t) {\n        return t + 1;\n    },\n    two() { return 2; }, three: 3 };',
        "window._lmMergeDescriptors(LM, {\n    connect(t) {\n        return 'c' + t;\n    },\n    onOpen() { return /x(y)/.test(`a(${1})`); }\n});",
        "window.addEventListener('online', function () {\n    LM.connect(1);\n});",
        'function solo(a) {\n    return a * 2;\n}'
    ].join('\n');
    const plain = sourceAst.symbols(sample, 'sample.js');
    const throws = (f: () => unknown): boolean => { try { f(); return false; } catch (_) { return true; } };
    check('symbols: span is the declaration and the siblings up to the named one', plain.span('one', 'three').startsWith('one(t)') && plain.span('one', 'three').includes('two()'));
    check('symbols: owner selector and body', plain.symbol('LM/connect').startsWith('connect(t)') && plain.body("window.addEventListener('online')").trim() === 'LM.connect(1);');
    check('symbols: a selector matching nothing throws', throws(() => plain.symbol('nosuch')) && throws(() => plain.span('one', 'nosuch')));
    const prev = process.env.LM_AST_REFORMAT;
    process.env.LM_AST_REFORMAT = '1';
    try {
        const re = sourceAst.symbols(sample, 'sample-reformat.js');
        check('reformat: the copy differs in whitespace only', re.text !== sample && re.text.replace(/\s+/g, '') === sample.replace(/\s+/g, ''));
        check('reformat: strings, templates and regular expressions keep their text', re.text.includes('/x(y)/') && re.text.includes('`a(${1})`') && re.text.includes("'c' + t"));
        check('reformat: an indentation anchor no longer matches, the symbol still does', !re.text.includes('\n        return t + 1') &&
            callsOne(vm.runInNewContext('({' + re.span('one', 'three') + '})')));
    } finally {
        if (prev === undefined) delete process.env.LM_AST_REFORMAT; else process.env.LM_AST_REFORMAT = prev;
    }
}

/* 5. --reformat: the migrated tests pass on reformatted sources */
if (args.includes('--reformat')) {
    for (const t of base.astTests) {
        const r = cp.spawnSync(process.execPath, [path.join(TESTS, t + '.js')], {
            cwd: ROOT, encoding: 'utf8', env: { ...process.env, LM_AST_REFORMAT: '1' }, maxBuffer: 64 * 1024 * 1024, timeout: 300000
        });
        const out = (r.stdout || '') + (r.stderr || '');
        const fails = out.split('\n').filter(l => /^FAIL\b|Error/.test(l)).slice(0, 4).join(' | ');
        check(t + '.js passes with reformatted sources (LM_AST_REFORMAT=1)', r.status === 0, 'exit ' + r.status + ': ' + fails);
    }
}

console.log(fail ? 'anchorratchet: ' + fail + ' FAIL' : 'anchorratchet: all ok');
process.exit(fail ? 1 : 0);
