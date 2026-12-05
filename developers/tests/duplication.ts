/* Duplication detector (owner audit "new 6", QA-02, rule 18, DUP-12). It finds
 *   - names: the same top-level function name defined in several files of the game scripts (LMexpress/
 *     and LMmobile/, the phone script play.html loads; they share one page): function declarations
 *     outside any named function, window.X / LM.X = function, and methods given to
 *     window._lmMergeDescriptors(obj, ...): a second file with the same method on the same obj
 *     silently replaces the first. The other pages below have their own global scope, so a name
 *     there is not compared;
 *   - clones: functions whose body has the same shape over 8+ lines: comments, blank lines and
 *     indentation removed, every identifier (also property names) and every literal (string,
 *     template, number, regex) replaced by a placeholder, keywords and punctuation kept. A copy
 *     with renamed variables or other constants is found as well as an exact copy; copies nested
 *     in a reported copy are not reported again. Scanned: the game scripts, the site scripts of
 *     lib/ (lib/home/ too), skins/, nicks/, and the loader sources developers/loader/shared.js,
 *     userscript.ts and extension-content.ts (their types stripped); the test scripts of
 *     developers/tests are a separate section (clones among the tests only).
 * Both are compared with developers/tests/fixtures/duplication-baseline.json: a NEW duplicate
 * (a name in one more file, a new clone group or a new member of one) fails; fewer duplicates than
 * the baseline are printed as an improvement (then lower the baseline: node developers/tests/duplication.js
 * --update, which never raises it: with a new duplicate it fails and writes nothing).
 * A self-test first proves that a renamed copy (other names, strings and numbers) in a temp folder
 * is a clone and fails against a baseline without it.
 * The shop / i18n / escaping helpers have their own owner test (helperowners.js).
 * Not scanned: vendor/ and *.min.js (third-party), generated mirrors (a .js that is an output in
 * developers/tests/fixtures/generated.json and has no .ts source next to it: engine/skinregistry.js,
 * LMexpress.user.js, lib/lm-i18n.js, ...), monitor/ and lib/lm-monitor-* (the monitor's own code),
 * addons/ (standalone userscripts and copies kept for old installs), bots/agario-bots2/ (the Node bot
 * server), extension/ (the browser extension's own runtime). Languages are not JavaScript here.
 * node developers/tests/duplication.js [--update] [--list] */
'use strict';
import fs = require('fs');
import os = require('os');
import path = require('path');
import crypto = require('crypto');
import nodeModule = require('module');
import jsscan = require('./lib/jsscan');

const inventoryApi: { globMatcher(patterns: readonly string[]): (rel: string) => unknown } = require('../audit/inventory');

interface FileFunc {
    name: string;
    kind: string;
    obj: string | undefined;
    top: boolean | undefined;
    line: number;
    start: number;
    end: number;
    iife: boolean;
    file: string;
    /* the number of lines of its shape and their hash */
    lines: number;
    hash: string;
    /* the body without comments, blank lines and indentation (exact copies) */
    text: () => string;
}
interface CloneGroup {
    members: string[];
    lines: number;
    exact: boolean;
}
interface DupBaseline {
    names: Record<string, string[]>;
    clones: CloneGroup[];
    tests: { clones: CloneGroup[] };
}

const ROOT = path.join(__dirname, '..', '..');
const BASE = path.join(__dirname, 'fixtures', 'duplication-baseline.json');
const GENERATED = path.join(__dirname, 'fixtures', 'generated.json');
const GAME_SKIP = /^LMexpress\/(vendor|addons|bots\/agario-bots2|extension)\/|\.min\.js$/;
const SITE_SKIP = /(?:^|\/)(?:vendor|node_modules)\/|\.min\.js$|^lib\/lm-monitor-/;
const LOADER = ['developers/loader/shared.js', 'developers/loader/userscript.ts', 'developers/loader/extension-content.ts'];
/* developers/tests/out: the git-ignored run artifacts of the browser tests (copies of the probes) */
const TESTS_SKIP = /(?:^|\/)node_modules\/|^developers\/tests\/out\//;
const MIN_LINES = 8;
const KEYWORDS = new Set(['async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do',
    'else', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof', 'let', 'new', 'null', 'of',
    'return', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield']);
const args = new Set(process.argv.slice(2));
const t0 = Date.now();

/* a generated mirror: an output of a generator in generated.json that is not the compiled .js of a
 * TypeScript source next to it (a copy, a bundle or generated data, checked by generated.js) */
function mirrorTest(root: string): (rel: string) => boolean {
    const gen: { generators: { outputs?: string[] }[] } = JSON.parse(fs.readFileSync(GENERATED, 'utf8'));
    const output = inventoryApi.globMatcher(gen.generators.flatMap((g) => g.outputs || []));
    return (rel) => !!output(rel) && !['ts', 'cts', 'mts'].some((x) => fs.existsSync(path.join(root, rel.replace(/[cm]?js$/, x))));
}

/* TypeScript to JavaScript with the same lines (Node's type stripping; the compiler where it is missing) */
function stripTypes(src: string): string {
    /* Node 22.13+ (not in the @types/node the tests use); its one experimental warning is not printed */
    const strip: unknown = Reflect.get(nodeModule, 'stripTypeScriptTypes');
    if (typeof strip === 'function') {
        const warn = process.emitWarning, quiet = (): void => undefined;
        process.emitWarning = quiet;
        try { return String(strip(src)); } finally { process.emitWarning = warn; }
    }
    const ts: typeof import('typescript') = require('typescript');
    return ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
}

/* the lines of a body as written, comments, blank lines and indentation removed (an exact copy) */
function textLines(body: string): string[] {
    return body.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|[^:'"\\])\/\/.*$/, '$1').trim()).filter(Boolean);
}
/* the shape of code (comments and string contents already blanked), with native replaces only:
 * every string / template -> '', regex -> /./, identifier (also a property name) -> i, number -> 0,
 * var / let / const -> var, other keywords and punctuation kept; spaces and tabs dropped, a name or
 * number led by \x01 (so spacing and indentation do not count); line breaks stay */
const KEYWORD_ALT = [...KEYWORDS].join('|');
const SHAPE_STRING = /(['"`])[ \t]*\1/g, SHAPE_REGEX = /\/[ \t]+\/[a-z]*/g;
const SHAPE_NAME = new RegExp('(?<![\\w$])(?!(?:' + KEYWORD_ALT + ')(?![\\w$]))[A-Za-z_$][\\w$]*', 'g');
const SHAPE_DECL = /(?<![\w$])(?:let|const)(?![\w$])/g, SHAPE_NUMBER = /(?<![\w$])\.?\d[\w.]*/g, SHAPE_SPACE = /[ \t\r]+/g;
function shape(code: string): string {
    return code.replace(SHAPE_STRING, "''").replace(SHAPE_REGEX, '/./').replace(SHAPE_NAME, '\x01i')
        .replace(SHAPE_DECL, 'var').replace(SHAPE_NUMBER, '\x010').replace(SHAPE_SPACE, '');
}

/* the functions of one file (developers/tests/lib/jsscan.js), those of MIN_LINES+ lines with the
 * hash of their shape: every line of the file is shaped once (nested bodies share it), a body takes
 * its whole lines and the part of its first and last line inside its braces */
function scanFile(root: string, rel: string): FileFunc[] {
    const raw = fs.readFileSync(path.join(root, rel), 'utf8');
    const r = jsscan.scan(/\.[cm]?ts$/.test(rel) ? stripTypes(raw) : raw);
    const code = r.code, starts: number[] = [0];
    for (let k = code.indexOf('\n'); k !== -1; k = code.indexOf('\n', k + 1)) starts.push(k + 1);
    const shapes = shape(code).split('\n');
    return r.fns.map((f) => {
        const a = f.line - 1, b = jsscan.lineAt(code, f.end) - 1;
        const lines: string[] = [];
        if (b - a + 1 >= MIN_LINES) {
            lines.push(shape(code.slice(f.start + 1, starts[a + 1] - 1)));
            for (let k = a + 1; k < b; k++) lines.push(shapes[k]);
            lines.push(shape(code.slice(starts[b], f.end)));
        }
        const kept = lines.filter(Boolean);
        return Object.assign({}, f, {
            file: rel,
            lines: kept.length,
            hash: kept.length >= MIN_LINES ? crypto.createHash('sha1').update(kept.join('\n')).digest('hex') : '',
            text: (): string => textLines(r.src.slice(f.start + 1, f.end)).join('\n')
        });
    });
}

/* functions of the same shape over MIN_LINES+ lines, without groups nested in another group */
function cloneGroups(fns: FileFunc[]): CloneGroup[] {
    const byHash = new Map<string, FileFunc[]>();
    for (const f of fns) {
        if (!f.hash) continue;
        let arr = byHash.get(f.hash);
        if (!arr) { arr = []; byHash.set(f.hash, arr); }
        arr.push(f);
    }
    let groups = [...byHash.values()].filter((g) => g.length > 1);
    const inside = (a: FileFunc, b: FileFunc): boolean => a.file === b.file && a.start > b.start && a.end < b.end;
    groups = groups.filter((g) => !g.every((f) => groups.some((o) => o !== g && o.some((p) => inside(f, p)))));
    const label = (f: FileFunc): string => f.file + '#' + (f.name || '(anonymous)');
    return groups.map((g) => ({
        members: g.map(label).sort(),
        lines: g[0].lines,
        exact: g.every((f) => f.text() === g[0].text())
    })).sort((a, b) => b.lines - a.lines || (a.members[0] < b.members[0] ? -1 : a.members[0] > b.members[0] ? 1 : 0));
}

/* the groups not covered by one group of the baseline (each member in it), and the baseline groups
 * that are gone or smaller */
function compareClones(now: CloneGroup[], base: CloneGroup[]): { added: CloneGroup[]; gone: CloneGroup[] } {
    const within = (g: CloneGroup, b: CloneGroup): boolean => g.members.every((m) => b.members.indexOf(m) !== -1);
    return {
        added: now.filter((g) => !base.some((b) => within(g, b))),
        gone: base.filter((b) => !now.some((g) => within(b, g)))
    };
}
const show = (g: CloneGroup): string => g.lines + ' lines' + (g.exact ? ' (exact)' : '') + ': ' + g.members.join(', ');

/* ---- self-test: a renamed copy in a temp folder is a clone and fails against a baseline without it ---- */
function selfTest(): string | null {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-duplication-'));
    try {
        fs.writeFileSync(path.join(dir, 'a.js'), [
            'function sumScores(list, limit) {',
            '    var total = 0; // the sum',
            '    for (var i = 0; i < list.length; i++) {',
            '        if (list[i].score > limit) total += list[i].score;',
            '        else total -= 1;',
            '    }',
            "    if (total > 100) console.log('big', total);",
            '    window.lastTotal = total;',
            '    return total;',
            '}', ''].join('\n'));
        fs.writeFileSync(path.join(dir, 'b.js'), [
            '(function () {',
            '    function addPoints(rows, floor) {',
            '        let acc = 5;',
            '        for (let k = 1; k < rows.length; k++) {',
            '            if (rows[k].points > floor) acc += rows[k].points;',
            '            else acc -= 2;',
            '        }',
            '        if (acc > 250) console.warn("large", acc);',
            '        window.lastPoints = acc;',
            '        return acc;',
            '    }',
            '    function other(rows) {',
            '        while (rows.length) {',
            '            rows.pop();',
            '        }',
            '        return rows;',
            '    }',
            '    window.addPoints = addPoints; window.other = other;',
            '})();', ''].join('\n'));
        const groups = cloneGroups(scanFile(dir, 'a.js').concat(scanFile(dir, 'b.js')));
        if (groups.length !== 1 || groups[0].members.join() !== 'a.js#sumScores,b.js#addPoints' || groups[0].exact) {
            return 'expected one renamed clone group a.js#sumScores, b.js#addPoints, got ' + JSON.stringify(groups);
        }
        if (compareClones(groups, []).added.length !== 1) return 'the renamed copy does not fail against an empty baseline';
        if (compareClones(groups, groups).added.length !== 0) return 'the renamed copy fails against a baseline that has it';
        return null;
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

const isMirror = mirrorTest(ROOT);
const listJs = (dir: string, skip: RegExp): string[] => jsscan.listJs(ROOT, dir, skip).filter((f) => !isMirror(f));
const game = listJs('LMexpress', GAME_SKIP).concat(listJs('LMmobile', GAME_SKIP));
const site = listJs('lib', SITE_SKIP).concat(listJs('skins', SITE_SKIP), listJs('nicks', SITE_SKIP), LOADER.filter((f) => !isMirror(f)));
const tests = listJs('developers/tests', TESTS_SKIP);
const gameFns: FileFunc[] = [], siteFns: FileFunc[] = [], testFns: FileFunc[] = [];
for (const f of game) gameFns.push(...scanFile(ROOT, f));
for (const f of site) siteFns.push(...scanFile(ROOT, f));
for (const f of tests) testFns.push(...scanFile(ROOT, f));

/* names (the game scripts: one page) */
const byName = new Map<string, Set<string>>();
for (const f of gameFns) {
    if (!f.top || !f.name) continue;
    /* a merged method is keyed by the object it is merged into: application.connect (team relay,
     * app-ppv7.js) and LM.connect (game socket, ws-client.js) are different methods */
    const n = f.kind === 'lm' ? (f.obj || 'LM') + '.' + f.name : f.name;
    let set = byName.get(n);
    if (!set) { set = new Set(); byName.set(n, set); }
    set.add(f.file);
}
const names: Record<string, string[]> = {};
[...byName.keys()].sort().forEach((n) => { const s = byName.get(n); if (s && s.size > 1) names[n] = [...s].sort(); });

/* clones: the game and site scripts together (a site page copying a game helper is found), the tests apart */
const clones = cloneGroups(gameFns.concat(siteFns));
const testClones = cloneGroups(testFns);

const result = { names, clones, tests: { clones: testClones } };
const base = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) as DupBaseline : null;
const baseClones = base && base.clones || [], baseTests = base && base.tests && base.tests.clones || [];
const newNames: string[] = [];
if (base) for (const [n, fl] of Object.entries(names)) {
    const was = new Set(base.names[n] || []);
    const extra = fl.filter((f) => !was.has(f));
    if (!base.names[n] || extra.length) newNames.push(n + ': ' + fl.join(', '));
}
const cmp = compareClones(clones, baseClones), cmpTests = compareClones(testClones, baseTests);
const newClones = base ? cmp.added.map(show) : [], newTestClones = base ? cmpTests.added.map(show) : [];
if (args.has('--update')) {
    /* it only lowers the baseline (as loadorder.js --update): a new duplicate is never written by it */
    if (base && (newNames.length || newClones.length || newTestClones.length)) {
        console.log('FAIL --update only lowers the baseline; new duplicates (reuse the existing implementation, or add an intended one to ' +
            path.relative(ROOT, BASE).split(path.sep).join('/') + ' by hand with the reason in the commit):\n       ' + newNames.concat(newClones, newTestClones).join('\n       '));
        process.exit(1);
    }
    fs.mkdirSync(path.dirname(BASE), { recursive: true });
    fs.writeFileSync(BASE, JSON.stringify({
        about: 'Duplicates that exist (developers/tests/duplication.js). names: top-level function names defined in several game files. clones: functions of the same shape (identifiers and literals normalised) over ' + MIN_LINES + '+ lines in the game, site, nick, skin and loader scripts; tests.clones: the same among developers/tests. Lower it when duplicates are removed: node developers/tests/duplication.js --update. Never add to it to make a new duplicate pass: reuse the existing implementation (agent rule 18).',
        names, clones, tests: { clones: testClones }
    }, null, 1) + '\n');
    console.log('baseline written: ' + Object.keys(names).length + ' names, ' + clones.length + ' clone groups, ' + testClones.length + ' test clone groups');
    process.exit(0);
}
if (args.has('--list')) console.log(JSON.stringify(result, null, 1));

if (!base) { console.log('FAIL no baseline ' + BASE + ' (write it once: node developers/tests/duplication.js --update)'); process.exit(1); }
let fail = 0;
const check = (n: string, c: boolean, info?: string): void => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || !info ? '' : '\n       ' + info)); if (!c) fail++; };
const selfError = selfTest();
check('self-test: a renamed copy (other names, strings and numbers) in a temp folder is a clone and fails against a baseline without it', !selfError, selfError || '');
console.log('scanned ' + game.length + ' game, ' + site.length + ' site / loader and ' + tests.length + ' test files, ' +
    (gameFns.length + siteFns.length + testFns.length) + ' functions in ' + (Date.now() - t0) + ' ms');
check('no new function name defined in several game files (' + Object.keys(names).length + ' now, baseline ' + Object.keys(base.names).length + ')', newNames.length === 0, newNames.join('\n       '));
check('no new clone of a ' + MIN_LINES + '+ line function body (' + clones.length + ' groups now, baseline ' + baseClones.length + ')', newClones.length === 0, newClones.join('\n       '));
check('no new clone among the tests (' + testClones.length + ' groups now, baseline ' + baseTests.length + ')', newTestClones.length === 0, newTestClones.join('\n       '));
const goneNames = Object.keys(base.names).filter((n) => !names[n] || names[n].length < base.names[n].length);
const gone = cmp.gone.concat(cmpTests.gone);
if (goneNames.length || gone.length) {
    console.log('improvement: ' + goneNames.length + ' name(s) and ' + gone.length + ' clone group(s) of the baseline are gone or smaller (' + goneNames.concat(gone.map((b) => b.members[0])).slice(0, 8).join(', ') + '); lower the baseline: node developers/tests/duplication.js --update');
}
if (fail) { console.log('Reuse the existing implementation (developers agent rule 18); if the duplicate is intended (separate state, compatibility), add it to the baseline by hand and say why in the commit (--update never raises it).'); process.exit(1); }
console.log('duplication ok');
