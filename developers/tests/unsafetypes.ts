/* Unsafe types guard (owner architecture plan, typed contracts). In the files the type check reads
 * (the "files" of developers/tsconfig.check.json) and in every developers/types/*.d.ts it counts:
 *   - checker directives (ts-ignore, ts-expect-error, ts-nocheck with '@'): there are none and there
 *     must be none (AGENTS.md); any one fails;
 *   - `any` in a type: in a .js file each `any` inside the {...} type of a JSDoc tag (@type {any},
 *     @param {Record<string, any>} x, @typedef {{ slot: any }} ...) and its JSDoc spellings {*} and
 *     {?}, also as a part (Object<string, *>, Array<?>, {*=}); in a .d.ts each `any` of the code
 *     (comments and quoted strings left out). The type `Function` counts as an `any` too in both (it
 *     takes any arguments and returns any; write the signature: function(string): void, () => void).
 * The `any` counts per file are compared with developers/tests/fixtures/unsafetypes-baseline.json:
 * a file with more than its baseline fails (a file not in it has 0). Fewer is printed as an
 * improvement; then lower the baseline: node developers/tests/unsafetypes.js --update (it never
 * raises a count; an `any` that has to stay goes in by hand, with a comment at the code saying why
 * and the reason in the commit).
 * node developers/tests/unsafetypes.js [--update] [--list] */
'use strict';
import fs = require('fs');
import path = require('path');
import tsApi = require('typescript');

interface BuildTsLoader {
    loadCompiler(): typeof tsApi;
}
interface TsConfigJson {
    files: string[];
}

const DEV = path.join(__dirname, '..');
const ROOT = path.join(DEV, '..');
const CONFIG = path.join(DEV, 'tsconfig.check.json');
const BASE = path.join(__dirname, 'fixtures', 'unsafetypes-baseline.json');
const args = new Set(process.argv.slice(2));
const t0 = Date.now();
const rel = (p: string): string => path.relative(ROOT, p).split(path.sep).join('/');

/* the files: tsconfig "files" and developers/types/*.d.ts */
const files = new Set((JSON.parse(fs.readFileSync(CONFIG, 'utf8')) as TsConfigJson).files.map((f) => rel(path.join(DEV, f))));
for (const name of ['tsconfig.node.json', 'tsconfig.bots.json', 'tsconfig.tests.json', 'tsconfig.probes.json']) {
    const cfg = path.join(DEV, name);
    if (fs.existsSync(cfg)) for (const f of (JSON.parse(fs.readFileSync(cfg, 'utf8')) as TsConfigJson).files) files.add(rel(path.join(DEV, f)));
}
for (const f of fs.readdirSync(path.join(DEV, 'loader'))) if (/\.d\.ts$|\.ts$/.test(f)) files.add(rel(path.join(DEV, 'loader', f)));
for (const f of fs.readdirSync(path.join(DEV, 'types'))) if (/\.d\.ts$/.test(f)) files.add(rel(path.join(DEV, 'types', f)));

const DIRECTIVE = new RegExp('@' + 'ts-(?:ignore|expect-error|nocheck)\\b', 'g');
const ANY = /\bany\b/g;
const noStrings = (s: string): string => s.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, '""');
const count = (s: string, re: RegExp): number => (s.match(re) || []).length;
/* the JSDoc spellings of any: {*} and {?} (the unknown type), also as a part ({Object<string, *>},
 * {Array<?>}, {*=}, {function(*): *}); ?string (nullable) and string? are not */
const JSDOC_ANY = /(?:^|[<,|(:\[{])\s*[*?]\s*(?=$|[>,|)\]}=])/g;
/* the type Function: callable with anything, returns any (a property such as x.Function is not it) */
const FUNCTION = /(?<![\w$.])Function\b(?![\w$])/g;
/* a JSDoc type: its \n * continuation marks out, strings blanked; the number of any in it */
const jsdocAny = (t: string): number => { const s = noStrings(t.replace(/\n\s*\*(?!\/)/g, '\n')); return count(s, ANY) + count(s, JSDOC_ANY) + count(s, FUNCTION); };

/* the type expressions of the JSDoc tags of a .js file: the balanced {...} after @tag */
function jsdocTypes(src: string): string[] {
    const out: string[] = [];
    for (const m of src.matchAll(/\/\*\*[\s\S]*?\*\//g)) {
        const c = m[0];
        const tag = /@[A-Za-z]+\s*\{/g;
        let t: RegExpExecArray | null;
        while ((t = tag.exec(c))) {
            let i = t.index + t[0].length, depth = 1;
            const start = i;
            for (; i < c.length && depth; i++) { if (c[i] === '{') depth++; else if (c[i] === '}') depth--; }
            out.push(c.slice(start, i - 1));
            tag.lastIndex = i;
        }
    }
    return out;
}

/* Count native TS types with the pinned compiler; retain the JS/JSDoc baseline. */
function nativeAny(src: string, file: string): number {
    const ts = (require('../tools/build-typescript.js') as BuildTsLoader).loadCompiler();
    const tree = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const parseDiagnostics = (tree as unknown as { parseDiagnostics?: readonly unknown[] }).parseDiagnostics;
    if (parseDiagnostics && parseDiagnostics.length) throw new Error('Cannot parse native TS for unsafe-type guard: ' + file);
    let n = 0;
    function walk(node: tsApi.Node): void {
        if (node.kind === ts.SyntaxKind.AnyKeyword) n++;
        if (ts.isTypeReferenceNode(node)) {
            const name = node.typeName;
            if ((ts.isIdentifier(name) && name.text === 'Function') ||
                (ts.isQualifiedName(name) && name.right.text === 'Function')) n++;
        }
        ts.forEachChild(node, walk);
    }
    walk(tree);
    return n;
}
const anyCounts: Record<string, number> = {};
const directives: string[] = [];
let checked = 0;
for (const f of [...files].sort()) {
    const abs = path.join(ROOT, f);
    if (!fs.existsSync(abs)) continue;
    checked++;
    const src = fs.readFileSync(abs, 'utf8');
    const d = count(src, DIRECTIVE);
    if (d) directives.push(f + ': ' + d);
    const n = /\.d\.ts$/.test(f)
        ? ((c: string) => count(c, ANY) + count(c, FUNCTION))(noStrings(src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')))
        : jsdocTypes(src).reduce((a, t) => a + jsdocAny(t), 0) + (/\.[cm]?ts$/.test(f) ? nativeAny(src, f) : 0);
    if (n) anyCounts[f] = n;
}
const total = Object.values(anyCounts).reduce((a, n) => a + n, 0);
if (args.has('--list')) for (const [f, n] of Object.entries(anyCounts)) console.log(n + '\t' + f);

const base = fs.existsSync(BASE) ? (JSON.parse(fs.readFileSync(BASE, 'utf8')) as { any: Record<string, number> }).any : null;
const was = (f: string): number => (base && base[f]) || 0;
const rose = Object.keys(anyCounts).filter((f) => anyCounts[f] > was(f)).map((f) => f + ': ' + anyCounts[f] + ' (baseline ' + was(f) + ')');
const fell = base ? Object.keys(base).filter((f) => (anyCounts[f] || 0) < base[f]) : [];

let fail = 0;
const check = (n: string, c: boolean, more?: string): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !more ? '' : '\n       ' + more)); if (!c) fail++; };
console.log('scanned ' + checked + ' files (tsconfig.check.json and developers/types) in ' + (Date.now() - t0) + ' ms');
if (args.has('--update')) {
    if (base && rose.length) {
        console.log('FAIL --update only lowers the baseline; these files have more `any` than it (type them, or raise the count in ' + rel(BASE) + ' by hand with the reason in the commit):\n       ' + rose.join('\n       '));
        process.exit(1);
    }
    fs.writeFileSync(BASE, JSON.stringify({
        about: '`any` in the types of each file the type check reads (developers/tests/unsafetypes.js). A file with more fails. Lower it when an `any` is typed: node developers/tests/unsafetypes.js --update (it never raises a count).',
        any: anyCounts
    }, null, 1) + '\n');
    console.log('baseline written: ' + total + ' `any` in ' + Object.keys(anyCounts).length + ' files');
    process.exit(0);
}
check('no @' + 'ts-ignore / @' + 'ts-expect-error / @' + 'ts-nocheck (' + directives.length + ' files)', directives.length === 0,
    directives.join('\n       ') + '\n       fix the type with JSDoc (a cast with a comment where the code has checked the value) instead');
check('no file has more `any` in its types than its baseline (' + total + ' now, baseline ' + Object.values(base || {}).reduce((a, n) => a + n, 0) + ')', !!base && rose.length === 0,
    (base ? rose.join('\n       ') : 'no baseline: node developers/tests/unsafetypes.js --update') + '\n       give the value its type; an `any` that has to stay gets a comment saying why and goes into ' + rel(BASE) + ' by hand');
if (fell.length) console.log('improvement: ' + fell.length + ' file(s) with fewer `any` than the baseline (' + fell.slice(0, 6).join(', ') + '); lower it: node developers/tests/unsafetypes.js --update');
if (fail) process.exit(1);
console.log('unsafetypes ok');
