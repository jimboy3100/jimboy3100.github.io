/* Documentation check (developer-docs D1): the Markdown files outside quarantine/, temp/, monitor/ and any
 * handoffs/ folder stay true to the tree. "Tracked" below: in the git index, or new and not ignored.
 * 1. links: every relative link and image ([text](target), [id]: target) names a tracked file or folder
 *    (relative to the document, or to the repository root with a leading /), and its #anchor is a heading
 *    of the target document (GitHub slug, a repeated heading -1, -2, ...) or an <a id> / <a name> / id= there;
 * 2. paths: every inline code span that is a repository path (a folder and a known extension, or a
 *    trailing /) names a tracked file or folder from the document's folder or one above it, from ROOTS or
 *    from a folder the same line names (the folder tables); a git-ignored output (out/) counts. A script
 *    named without a folder is some tracked file's name. A .js / .cjs accepts its .ts / .cts source, and an
 *    old one-file path lib/source-paths.ts maps to a tracked file (ogario/ogario.v4.js) is that file. Spans
 *    with a wildcard or placeholder are patterns, a sentence that says a file is gone (HISTORY) names it on
 *    purpose, and the protocol notes (OTHER_TREES) name other repositories' files;
 * 3. commands: every `node developers/...` command, also in code blocks, names a tracked file (a .js /
 *    .cjs accepts its .ts / .cts source, which the build writes);
 * 4. tests: every canonical node test (lib/test-entrypoints.ts; features.json holds each one too) is named
 *    in a document as <name>.js / <name>.cjs (or its source, as the Test index of tests/README.md links it), or listed in fixtures/docs-baseline.json "unnamedTests"; the
 *    list only goes down (--update drops the tests a document now names, never adds one);
 * 5. contradictions: while every developers/tsconfig*.json has checkJs false, AGENTS.md, ARCHITECTURE.md,
 *    developers/tools/README.md and developers/tests/README.md claim no checkJs, @ts-check or JSDoc type
 *    checking, and a count of compiler (TypeScript) configs there equals CONFIGS of lib/unsafe-inventory.ts;
 * 6. page scripts: lib/README.md names every first-party page script `lib/*.ts` / `lib/home/*.ts` (the
 *    monitor pages' lib/lm-monitor-*.ts left out) as a code span;
 * 7. developer hub (lib/docs-hub.ts): developers/README.md links the core documents and every developers/*.md,
 *    its commands and npm scripts exist, the stated Node major is engines.node, README.md For Developers links it;
 * 8. tools README (lib/docs-tools.ts): developers/tools/README.md links every tool source, and no generated output;
 * 9. folder map (lib/folder-map.ts): developers/LIFECYCLE.md has a row for every tracked top-level folder, every
 *    path it lists exists, and no removal claim there or in REPOSITORY.md names a tracked path;
 * 10. AGENTS.md checks: every test of the 'architecture' and 'security' features of fixtures/features.json is
 *    named in AGENTS.md as <name>.js / <name>.cjs (a test of developers/tools as tools/<name>.js), so the
 *    Architecture checks table lists every check that verify.js --changed plans for each change.
 * The baseline's "stale" entries (doc, text, reason) are references another package corrects: KNOWN, not
 * failures; --update drops an entry nothing matches any more.
 * A self-test first proves that a broken link, a bad anchor, a missing path, a missing command, an
 * unknown test, a checkJs or JSDoc claim, a wrong config count, an unlisted page script and an architecture or
 * security check AGENTS.md does not name are reported, and
 * the self-tests of rules 7 to 9 (altered copies, temporary folders and a temporary repository). A few seconds.
 * node developers/tests/docs.js [--update] */
'use strict';
import fs = require('node:fs');
import path = require('node:path');
import cp = require('node:child_process');
import entrypoints = require('./lib/test-entrypoints');
import docsHub = require('./lib/docs-hub');
import docsTools = require('./lib/docs-tools');
import folderMap = require('./lib/folder-map');
import sourcePaths = require('./lib/source-paths');

const TESTS = __dirname;
const ROOT = path.resolve(TESTS, '..', '..');
const BASELINE = path.join(TESTS, 'fixtures', 'docs-baseline.json');
const FEATURES = path.join(TESTS, 'fixtures', 'features.json');
const args = process.argv.slice(2);
/* documents left out: archived, temporary, the owner's monitor and handed-off work */
const EXCLUDED = /^(?:quarantine|temp|monitor)\/|(?:^|\/)handoffs\//;
/* the documents of rule 5 */
const GUARDED = ['AGENTS.md', 'ARCHITECTURE.md', 'developers/tools/README.md', 'developers/tests/README.md'];
/* the extensions that make an inline code span a path */
const EXT = /\.(?:[cm]?[jt]s|d\.ts|json|md|html?|css|txt|xml|png|jpe?g|gif|webp|svg|ico|wasm|py|sh|ps1|cmd|bat|zip|lm|yml|yaml|c|h)$/i;
/* the folders a short path in a code span may be written from (after the document's own folder and those above it) */
const ROOTS = ['LMexpress', 'LMexpress/engine', 'LMexpress/engine/core', 'LMexpress/modules', 'developers/tests'];
/* documents whose code spans name files of other repositories (the protocol notes describe server sources) */
const OTHER_TREES = /^LMexpress\/protocols\//;
/* a sentence that says a file is gone or moved names it on purpose (the record of a removal, a table row of a
 * gone file) or names a file of another package */
const HISTORY = /\b(?:remov|delet|retir|renam)\w*|\bgit history\b|\buntil\b|\bsat in\b|\bgone\b|\bmoved (?:under|out|from|to|in)\b|\bnpm package\b|\bupstream\b/i;
/* rule 6: the page scripts lib/README.md lists (the monitor pages' own scripts are not listed) */
const LIB_README = 'lib/README.md';
const PAGE_SCRIPT = /^lib\/(?:home\/)?(?!lm-monitor-)[^/]+(?<!\.d)\.ts$/;
const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
/* rule 10: the document that names every check of these features of fixtures/features.json */
const AGENTS = 'AGENTS.md';
const AGENTS_FEATURES = ['architecture', 'security'];

export interface Doc { path: string; text: string }
export interface Tree {
    /* tracked files and the folders that hold them (repository paths, / separated), and the file names */
    files: ReadonlySet<string>;
    dirs: ReadonlySet<string>;
    names: ReadonlySet<string>;
}
export interface Finding { rule: 'link' | 'anchor' | 'path' | 'command' | 'test' | 'contradiction' | 'page-script' | 'hub' | 'tools' | 'folder-map' | 'agents'; doc: string; line: number; text: string; candidates?: string[] }
export interface Input {
    docs: readonly Doc[];
    tree: Tree;
    tests: readonly string[];
    unnamedTests: readonly string[];
    configs: readonly string[];
    checkJs: boolean;
    /* the repository file an old one-file path stands for (lib/source-paths.ts resolvePath: ogario/ogario.v4.js and
     * the other virtual monolith and legacy paths the tests read), or null */
    virtual?: (code: string) => string | null;
    /* rule 10: the tests of the AGENTS_FEATURES of fixtures/features.json (left out: no rule 10) */
    agentsChecks?: readonly string[];
}

export function makeTree(files: Iterable<string>): Tree {
    const set = new Set<string>(), dirs = new Set<string>(['']), names = new Set<string>();
    for (const f of files) {
        set.add(f);
        names.add(f.slice(f.lastIndexOf('/') + 1));
        for (let i = f.indexOf('/'); i !== -1; i = f.indexOf('/', i + 1)) dirs.add(f.slice(0, i));
    }
    return { files: set, dirs, names };
}

/* the text without fenced code blocks (each line kept, so line numbers stay) */
function unfenced(text: string): string[] {
    let fence: string | null = null;
    return text.split(/\r?\n/).map((l) => {
        const m = /^\s{0,3}(`{3,}|~{3,})/.exec(l);
        if (m && m[1]) {
            if (fence === null) { fence = m[1][0] || '`'; return ''; }
            if (m[1][0] === fence) { fence = null; return ''; }
        }
        return fence === null ? l : '';
    });
}
const withoutSpans = (line: string): string => line.replace(/(`+)(?:(?!\1)[\s\S])*?\1/g, (s) => ' '.repeat(s.length));

/* GitHub's heading slug: lower case, punctuation and symbols removed, each space a hyphen */
export function slug(heading: string): string {
    const plain = heading
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/<[^>]+>/g, '')
        .replace(/`/g, '')
        .replace(/(\*\*|__)(.+?)\1/g, '$2')
        .trim();
    return plain.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '').replace(/ /g, '-');
}
/* the anchors a document defines: its heading slugs (a repeat gets -1, -2, ...) and its HTML ids and names */
export function anchors(text: string): Set<string> {
    const out = new Set<string>(), seen = new Map<string, number>();
    for (const line of unfenced(text)) {
        const h = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
        if (h && h[1] !== undefined) {
            const base = slug(h[1]);
            const n = seen.get(base);
            out.add(n === undefined ? base : base + '-' + n);
            seen.set(base, (n || 0) + 1);
        }
        const re = /<a\s[^>]*\b(?:id|name)\s*=\s*["']([^"']+)["']|\bid\s*=\s*["']([^"']+)["']/gi;
        for (let m = re.exec(line); m; m = re.exec(line)) out.add((m[1] || m[2] || '').toLowerCase());
    }
    return out;
}

const posixJoin = (from: string, rel: string): string | null => {
    const parts: string[] = [];
    for (const s of (from ? from + '/' + rel : rel).split('/')) {
        if (!s || s === '.') continue;
        if (s === '..') { if (!parts.length) return null; parts.pop(); continue; }
        parts.push(s);
    }
    return parts.join('/');
};
const dirOf = (p: string): string => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
/* the document's folder and every folder above it, the root last */
const ancestors = (p: string): string[] => {
    const out: string[] = [];
    for (let d = dirOf(p); d; d = dirOf(d)) out.push(d);
    return out.concat('');
};
/* a tracked file, or a .js / .cjs whose .ts / .cts source is tracked */
function isFile(tree: Tree, p: string): boolean {
    if (tree.files.has(p)) return true;
    const src = p.replace(/\.js$/, '.ts').replace(/\.cjs$/, '.cts');
    return src !== p && tree.files.has(src);
}
const exists = (tree: Tree, p: string): boolean => isFile(tree, p) || tree.dirs.has(p.replace(/\/$/, ''));

/* a code span that names a repository file or folder: a folder and a known extension, or a trailing /;
 * a wildcard or placeholder (* < > { } $ | NNNN) makes it a pattern */
const isPath = (code: string): boolean => /^[\w.@~/-]+$/.test(code) && code.includes('/') && !/^https?:|^www\.|\.\.\.|^-|NNN|XXX/.test(code) &&
    (EXT.test(code) || code.endsWith('/'));
/* the code spans of a document's prose (fenced blocks left out), each with its line and the sentence around it (code masked) */
function codeSpans(text: string): { code: string; line: number; sentence: string }[] {
    const prose = unfenced(text).join('\n');
    const masked = withoutSpans(prose);
    const ends: number[] = [];
    const boundary = /[.;!?](?=\s)|\n[ \t]*\n|\n(?=[ \t]{0,3}(?:[-*+]\s|\d+\.\s|#|\|))/g;
    for (let m = boundary.exec(masked); m; m = boundary.exec(masked)) ends.push(m.index + 1);
    const out: { code: string; line: number; sentence: string }[] = [];
    const re = /(`+)((?:(?!\1)[\s\S])*?)\1/g;
    let line = 1, seen = 0;
    for (let m = re.exec(prose); m; m = re.exec(prose)) {
        for (; seen < m.index; seen++) if (prose.charCodeAt(seen) === 10) line++;
        let from = 0, to = masked.length;
        for (const e of ends) { if (e <= m.index) from = e; else { to = e; break; } }
        out.push({ code: (m[2] || '').trim(), line, sentence: masked.slice(from, to) });
    }
    return out;
}

/* the link targets of a line of prose: inline links and images, and reference definitions */
function linkTargets(line: string): string[] {
    const out: string[] = [];
    const prose = withoutSpans(line);
    const re = /\]\(\s*(<[^>]*>|[^\s)]+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g;
    for (let m = re.exec(prose); m; m = re.exec(prose)) out.push((m[1] || '').replace(/^<|>$/g, ''));
    const def = /^\s{0,3}\[[^\]]+\]:\s*(\S+)/.exec(prose);
    if (def && def[1]) out.push(def[1].replace(/^<|>$/g, ''));
    return out;
}

export function check(input: Input): Finding[] {
    const { tree } = input;
    const findings: Finding[] = [];
    const byPath = new Map(input.docs.map((d) => [d.path, d.text]));
    const anchorCache = new Map<string, Set<string>>();
    const anchorsOf = (p: string): Set<string> | null => {
        let a = anchorCache.get(p);
        if (!a) {
            let text = byPath.get(p);
            if (text === undefined) {
                if (!tree.files.has(p)) return null;
                text = fs.readFileSync(path.join(ROOT, p), 'utf8');
            }
            a = anchors(text);
            anchorCache.set(p, a);
        }
        return a;
    };
    for (const doc of input.docs) {
        const lines = unfenced(doc.text);
        const all = doc.text.split(/\r?\n/);
        const add = (rule: Finding['rule'], i: number, text: string): void => { findings.push({ rule, doc: doc.path, line: i + 1, text }); };
        lines.forEach((line, i) => {
            /* 1. links and anchors */
            for (const raw of linkTargets(line)) {
                if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(raw)) continue;
                let target: string;
                try { target = decodeURI(raw); } catch (_e) { target = raw; }
                const hash = target.indexOf('#');
                const file = (hash === -1 ? target : target.slice(0, hash)).replace(/\?.*$/, '');
                const anchor = hash === -1 ? null : target.slice(hash + 1);
                const resolved = file === '' ? doc.path : file.startsWith('/') ? posixJoin('', file) : posixJoin(dirOf(doc.path), file);
                if (resolved === null || !(byPath.has(resolved) || tree.files.has(resolved) || tree.dirs.has(resolved.replace(/\/$/, '')))) { add('link', i, raw); continue; }
                if (anchor && /\.md$/i.test(resolved)) {
                    const a = anchorsOf(resolved);
                    if (a && !a.has(anchor.toLowerCase())) add('anchor', i, raw);
                }
            }
        });
        /* 2. repository paths in code spans */
        if (!OTHER_TREES.test(doc.path)) {
            const spansOf = codeSpans(doc.text);
            /* a script named without a folder (a test of a Verification table, an engine file) is some tracked file's name
             * (a one-letter name such as x.js is a placeholder) */
            for (const c of spansOf) {
                if (!/^[\w@-][\w.@-]+\.[cm]?[jt]s$/.test(c.code) || HISTORY.test(c.sentence)) continue;
                const src = c.code.replace(/\.js$/, '.ts').replace(/\.cjs$/, '.cts');
                if (!tree.names.has(c.code) && !tree.names.has(src)) findings.push({ rule: 'path', doc: doc.path, line: c.line, text: c.code });
            }
            const found = spansOf.filter((c) => isPath(c.code));
            const resolve = (code: string, roots: readonly string[]): string[] =>
                roots.map((r) => posixJoin(r, code.replace(/^\.\//, ''))).filter((p): p is string => p !== null).map((p) => code.endsWith('/') ? p + '/' : p);
            const base = ancestors(doc.path).concat(ROOTS);
            /* a folder a line names is where the other short paths of that line are (the folder tables) */
            const lineRoots = new Map<number, string[]>();
            for (const c of found) {
                if (!c.code.endsWith('/') || c.code.startsWith('/')) continue;
                const dir = resolve(c.code, base).find((p) => tree.dirs.has(p.slice(0, -1)));
                if (dir !== undefined) lineRoots.set(c.line, (lineRoots.get(c.line) || []).concat(dir));
            }
            for (const c of found) {
                if (HISTORY.test(c.sentence)) continue;
                const stands = input.virtual ? input.virtual(c.code) : null;
                if (stands !== null && exists(tree, stands)) continue;
                const candidates = c.code.startsWith('/') ? resolve(c.code, ['']) : resolve(c.code, base.concat(lineRoots.get(c.line) || []));
                if (!candidates.some((p) => exists(tree, p))) findings.push({ rule: 'path', doc: doc.path, line: c.line, text: c.code, candidates });
            }
        }
        all.forEach((line, i) => {
            /* 3. node developers/... commands (in prose, code spans and code blocks) */
            const re = /\bnode\s+(developers\/[^\s`'"()[\]|,;]+)/g;
            for (let m = re.exec(line); m; m = re.exec(line)) {
                const p = (m[1] || '').replace(/[.:]+$/, '');
                if (/[<>*{}$]/.test(p)) continue;
                if (!exists(tree, p)) add('command', i, 'node ' + p);
            }
            /* 5. contradictions */
            if (input.checkJs || GUARDED.indexOf(doc.path) === -1) return;
            const claim = /\bcheckJs\b(?!\s*:\s*false)|@ts-check|JSDoc[^.;]{0,40}\btype[- ]check|type[- ]check[^.;]{0,40}\bJSDoc/i.exec(line);
            if (claim && !/checkJs:?\s*false|no config type checks|no `?\.js`? file is type checked/i.test(line)) add('contradiction', i, 'claims ' + claim[0] + ' while every tsconfig has checkJs false');
            const count = /\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+(?:(?:TypeScript|compiler) configs?|(?:TypeScript\s+)?tsconfigs?|tsconfig files?)\b/gi;
            for (let m = count.exec(line); m; m = count.exec(line)) {
                const word = (m[1] || '').toLowerCase();
                const n = NUMBERS[word] ?? Number(word);
                if (n !== input.configs.length) add('contradiction', i, '"' + m[0] + '" but lib/unsafe-inventory.ts CONFIGS has ' + input.configs.length);
            }
        });
    }
    /* 4. canonical tests no document names: only the baseline's may stay unnamed */
    const named = namedTests(input.docs, input.tests), testNames = new Set(input.tests);
    const allowed = new Set(input.unnamedTests);
    for (const t of input.tests) if (!named.has(t) && !allowed.has(t))
        findings.push({ rule: 'test', doc: '(no document)', line: 0, text: 'canonical test ' + t + ' is named in no document (name it as ' + t + '.js in its area README or developers/tests/README.md)' });
    for (const t of input.unnamedTests) if (!testNames.has(t))
        findings.push({ rule: 'test', doc: 'developers/tests/fixtures/docs-baseline.json', line: 0, text: 'unknown test ' + t + ' in unnamedTests (remove it)' });
    /* 6. every first-party page script of lib/ has its row in lib/README.md */
    const libReadme = byPath.get(LIB_README);
    if (libReadme !== undefined) for (const f of [...tree.files].sort()) if (PAGE_SCRIPT.test(f) && !libReadme.includes('`' + f + '`'))
        findings.push({ rule: 'page-script', doc: LIB_README, line: 0, text: f + ' has no row in First-party page scripts (name it as `' + f + '`)' });
    /* 10. AGENTS.md names every check of the architecture and security features */
    if (input.agentsChecks) {
        const agents = byPath.get(AGENTS);
        if (agents === undefined) findings.push({ rule: 'agents', doc: AGENTS, line: 0, text: AGENTS + ' is missing' });
        else for (const t of input.agentsChecks) if (!namesCheck(agents, t))
            findings.push({ rule: 'agents', doc: AGENTS, line: 0, text: 'check ' + t + ' (feature ' + AGENTS_FEATURES.join(' / ') + ' of fixtures/features.json) is not named: add it to Architecture checks as ' + checkFile(t) });
    }
    return findings;
}

/* rule 10: the runtime file a check of features.json is named by (tools/typecheck: developers/tools/typecheck.js) */
const checkFile = (test: string): string => (test.includes('/') ? 'developers/' : '') + test + (/\.test$/.test(test) ? '.cjs' : '.js');
/* a document names a check as <name>.js / .cjs (or its .ts / .cts source), not as part of a longer name */
export function namesCheck(text: string, test: string): boolean {
    const name = test.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('(?:^|[^\\w.-])' + name + '\\.c?[jt]s(?![\\w-])').test(text);
}

/* the canonical tests the documents name (<name>.js / <name>.cjs, or its source <name>.ts / <name>.cts as the
 * generated Test index of developers/tests/README.md links it) */
export function namedTests(docs: readonly Doc[], tests: readonly string[]): Set<string> {
    const names = new Set(tests), out = new Set<string>();
    const t = /(?:^|[^\w.-])([\w.-]+?)\.c?[jt]s(?![\w-])/g;
    for (const d of docs) for (let m = t.exec(d.text); m; m = t.exec(d.text)) if (m[1] && names.has(m[1])) out.add(m[1]);
    return out;
}

/* a stale reference another package fixes: reported as KNOWN until it is gone (then --update drops it) */
export interface Stale { doc: string; text: string; reason: string }
interface Baseline { about: string; unnamedTests: string[]; stale: Stale[] }
function readBaseline(): Baseline {
    const raw: unknown = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
    if (!raw || typeof raw !== 'object' || !('unnamedTests' in raw) || !('about' in raw) || !('stale' in raw)) throw new Error(BASELINE + ': not a docs baseline');
    const list: unknown = raw.unnamedTests, about: unknown = raw.about, stale: unknown = raw.stale;
    const isStale = (x: unknown): x is Stale => !!x && typeof x === 'object' && 'doc' in x && 'text' in x && 'reason' in x &&
        typeof x.doc === 'string' && typeof x.text === 'string' && typeof x.reason === 'string' && !!x.reason;
    if (!Array.isArray(list) || !list.every((x): x is string => typeof x === 'string') || typeof about !== 'string' ||
        !Array.isArray(stale) || !stale.every(isStale)) throw new Error(BASELINE + ': malformed');
    return { about, unnamedTests: list, stale };
}
/* the findings a stale entry covers are KNOWN; the entries no finding matches any more are returned as unused */
export function applyStale(findings: readonly Finding[], stale: readonly Stale[]): { failing: Finding[]; known: Finding[]; unused: Stale[] } {
    const hit = (f: Finding, e: Stale): boolean => f.rule !== 'test' && f.doc === e.doc && f.text === e.text;
    return {
        failing: findings.filter((f) => !stale.some((e) => hit(f, e))),
        known: findings.filter((f) => stale.some((e) => hit(f, e))),
        unused: stale.filter((e) => !findings.some((f) => hit(f, e)))
    };
}

function selfTest(): string[] {
    const errors: string[] = [];
    const tree = makeTree(['README.md', 'developers/tests/README.md', 'developers/tests/run.ts', 'developers/tests/run.js',
        'developers/tests/known.ts', 'developers/tests/known.js', 'developers/tools/verify.ts', 'LMexpress/engine/core/world/net.ts',
        'developers/tests/docs.ts', 'lib/README.md', 'lib/lm-page.ts', 'lib/home/lm-home-a.ts', 'lib/lm-monitor-x.ts', 'lib/lm-page.d.ts']);
    const base: Input = { tree, tests: ['known', 'docs'], unnamedTests: [], configs: ['a', 'b', 'c', 'd', 'e', 'f'], checkJs: false,
        docs: [{ path: 'README.md', text: '# Legend Mod\n\n## Tests (#74 R)\n\n<a id="kept"></a>\nSee [tests](developers/tests/README.md#run-locally), [here](#tests-74-r), [kept](#kept), `known.js`, `docs.js`.\n' },
            { path: LIB_README, text: '# lib\n\n| Source | Page |\n| --- | --- |\n| `lib/lm-page.ts` | a |\n| `lib/home/lm-home-a.ts` | b |\n' },
            { path: 'developers/tests/README.md', text: '# Tests\n\n## Run locally\n\n`node developers/tests/run.js`, `core/world/net.js`, `../tools/verify.js`, the six compiler configs.\n\n```\nnode developers/tools/verify.js --changed\n```\n' }] };
    const run = (name: string, mutate: (i: Input) => Input, rule: Finding['rule'] | null): void => {
        const found = check(mutate(base));
        if (rule === null ? found.length : !found.some((f) => f.rule === rule)) errors.push(name + ': ' + JSON.stringify(found));
    };
    const extra = (text: string) => (i: Input): Input => ({ ...i, docs: i.docs.concat({ path: 'developers/extra.md', text }) });
    run('clean sample passes', (i) => i, null);
    run('broken link', extra('[gone](tests/gone.md)\n'), 'link');
    run('bad anchor', extra('[run](tests/README.md#no-such-heading)\n'), 'anchor');
    run('bad anchor in the same document', extra('# Top\n[top](#bottom)\n'), 'anchor');
    run('missing path', extra('edit `LMexpress/engine/core/world/gone.ts`\n'), 'path');
    run('missing command', extra('run `node developers/tests/nosuch.js`\n'), 'command');
    run('unknown test named in a document', extra('| Area | `known.js`, `nosuch.js` |\n'), 'path');
    run('unknown test', (i) => ({ ...i, tests: i.tests.concat('nosuch') }), 'test');
    run('unknown baseline test', (i) => ({ ...i, unnamedTests: ['gone'] }), 'test');
    run('checkJs claim', (i) => ({ ...i, docs: i.docs.concat({ path: 'AGENTS.md', text: 'Run the type check (checkJs) on edited files.\n' }) }), 'contradiction');
    run('JSDoc claim', (i) => ({ ...i, docs: i.docs.concat({ path: 'AGENTS.md', text: 'Plain files keep a JSDoc type check.\n' }) }), 'contradiction');
    run('config count', (i) => ({ ...i, configs: ['a', 'b', 'c', 'd', 'e'] }), 'contradiction');
    run('config count in ARCHITECTURE.md', (i) => ({ ...i, docs: i.docs.concat({ path: 'ARCHITECTURE.md', text: 'All five TypeScript configs enforce `checkJs: false`.\n' }) }), 'contradiction');
    const stale = applyStale(check(extra('[gone](tests/gone.md)\n')(base)), [{ doc: 'developers/extra.md', text: 'tests/gone.md', reason: 'r' }, { doc: 'x.md', text: 'y', reason: 'r' }]);
    if (stale.failing.length || stale.known.length !== 1 || stale.unused.length !== 1) errors.push('stale entries: ' + JSON.stringify(stale));
    run('link in a code block is no link', extra('```\n[gone](nowhere.md)\n```\n'), null);
    run('virtual monolith path', (i) => ({ ...extra('read `ogario/net.js`\n')(i), virtual: (p) => p === 'ogario/net.js' ? 'LMexpress/engine/core/world/net.ts' : null }), null);
    run('unlisted page script',(i) => ({ ...i, tree: makeTree([...i.tree.files, 'lib/home/lm-home-new.ts']) }), 'page-script');
    const agents = (text: string) => (i: Input): Input => ({ ...i, agentsChecks: ['known', 'tools/typecheck', 'entry.test'], docs: i.docs.concat({ path: AGENTS, text }) });
    run('every architecture check named in AGENTS.md', agents('Run known.js, developers/tools/typecheck.js and entry.test.cjs.\n'), null);
    run('architecture check missing from AGENTS.md', agents('Run known.js and entry.test.cjs; unknown.js is another.\n'), 'agents');
    run('a longer name is not the check', agents('Run known-failures.js, developers/tools/typecheck.js and entry.test.cjs.\n'), 'agents');
    run('AGENTS.md missing', (i) => ({ ...i, agentsChecks: ['known'] }), 'agents');
    errors.push(...docsTools.toolsReadmeSelfTest(ROOT));
    try { folderMap.folderMapSelfTest(); } catch (e) { errors.push(e instanceof Error ? e.message : String(e)); }
    if (slug('PixiJS canvas backend against direct Canvas2D (#74 B6a)') !== 'pixijs-canvas-backend-against-direct-canvas2d-74-b6a') errors.push('slug');
    return errors;
}

/* the retired test aliases of features.json (legacyTestAliases: name -> the tests it stands for) */
function aliasesOf(features: unknown): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    const raw: unknown = features && typeof features === 'object' && 'legacyTestAliases' in features ? features.legacyTestAliases : null;
    if (!raw || typeof raw !== 'object') return out;
    for (const [k, v] of Object.entries(raw)) if (Array.isArray(v)) out[k] = v.filter((x): x is string => typeof x === 'string');
    return out;
}
/* rule 10: the tests of the AGENTS_FEATURES of features.json; a missing feature or tests list is an error */
function agentsChecksOf(features: unknown): string[] {
    const all: unknown = features && typeof features === 'object' && 'features' in features ? features.features : null;
    const out: string[] = [];
    for (const name of AGENTS_FEATURES) {
        const entry = all && typeof all === 'object' ? Object.entries(all).find(([k]) => k === name) : undefined;
        const f: unknown = entry ? entry[1] : null;
        const tests: unknown = f && typeof f === 'object' && 'tests' in f ? f.tests : null;
        if (!Array.isArray(tests) || !tests.every((x): x is string => typeof x === 'string')) throw new Error(FEATURES + ': feature ' + name + ' has no tests list');
        for (const t of tests) if (out.indexOf(t) === -1) out.push(t);
    }
    return out;
}

function main(): void {
    const t0 = Date.now();
    const hubRepo = docsHub.diskRepo(ROOT);
    const failed = selfTest().concat(docsHub.hubSelfTest(hubRepo));
    if (failed.length) { for (const f of failed) console.log('FAIL self-test ' + f); process.exit(1); }
    console.log('ok   self-test: a broken link, a bad anchor, a missing path or command, an unknown test, the contradictions, an unlisted page script, an architecture check AGENTS.md does not name, ' +
        'and the hub, tools README and folder map drifts are reported');
    const files = cp.execFileSync('git', ['-c', 'core.quotepath=false', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 })
        .split('\0').filter((f) => f && fs.existsSync(path.join(ROOT, f)));
    const tree = makeTree(files);
    const docs = files.filter((f) => /\.md$/i.test(f) && !EXCLUDED.test(f)).map((f) => ({ path: f, text: fs.readFileSync(path.join(ROOT, f), 'utf8') }));
    const features: unknown = JSON.parse(fs.readFileSync(FEATURES, 'utf8'));
    const tests = [...entrypoints.discoverTestEntries(TESTS, aliasesOf(features)).keys()].sort();
    const agentsChecks = agentsChecksOf(features);
    const inventory = fs.readFileSync(path.join(TESTS, 'lib', 'unsafe-inventory.ts'), 'utf8');
    const list = /const CONFIGS = \[([^\]]*)\]/.exec(inventory);
    if (!list || list[1] === undefined) { console.log('FAIL CONFIGS not found in developers/tests/lib/unsafe-inventory.ts'); process.exit(1); }
    const configs = list[1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
    const tsconfigs = fs.readdirSync(path.join(ROOT, 'developers')).filter((f) => /^tsconfig.*\.json$/.test(f));
    const checkJs = tsconfigs.some((f) => {
        const c: unknown = JSON.parse(fs.readFileSync(path.join(ROOT, 'developers', f), 'utf8'));
        const options: unknown = c && typeof c === 'object' && 'compilerOptions' in c ? c.compilerOptions : null;
        return !!options && typeof options === 'object' && 'checkJs' in options && options.checkJs === true;
    });
    const baseline = readBaseline();
    if (args.indexOf('--update') !== -1) {
        const named = namedTests(docs, tests);
        const next = baseline.unnamedTests.filter((t) => tests.indexOf(t) !== -1 && !named.has(t));
        console.log('docs-baseline.json: unnamedTests ' + baseline.unnamedTests.length + ' -> ' + next.length + ' (never raised)');
        baseline.unnamedTests = next;
    }
    const virtual = (code: string): string | null => {
        const rel = path.relative(ROOT, sourcePaths.resolvePath(code)).split(path.sep).join('/');
        return rel !== code && !rel.startsWith('..') ? rel : null;
    };
    let findings = check({ docs, tree, tests, unnamedTests: baseline.unnamedTests, configs, checkJs, virtual, agentsChecks });
    /* 7 to 9: the hub, the tools README and the folder map, on the checkout */
    const ruleOf = (rule: Finding['rule'], doc: string) => (text: string): Finding => ({ rule, doc, line: 0, text });
    findings = findings.concat(docsHub.hubFindings(hubRepo).map(ruleOf('hub', 'developers/README.md')),
        docsTools.toolsReadmeProblems(ROOT).map(ruleOf('tools', 'developers/tools/README.md')),
        folderMap.checkFolderMap(ROOT).map(ruleOf('folder-map', folderMap.FOLDER_MAP)));
    /* a path git ignores is a local output (developers/tests/out/, the node_modules cache): not a missing file */
    const asked = [...new Set(findings.flatMap((f) => f.candidates || []))];
    if (asked.length) {
        const r = cp.spawnSync('git', ['check-ignore', '--no-index', '--stdin'], { cwd: ROOT, input: asked.map((p) => p.endsWith('/') ? p + '.keep' : p).join('\n') + '\n', encoding: 'utf8' });
        if (r.status !== 0 && r.status !== 1) { console.log('FAIL git check-ignore: ' + (r.stderr || r.error)); process.exit(1); }
        const ignored = new Set((r.stdout || '').split(/\r?\n/).filter(Boolean));
        findings = findings.filter((f) => !(f.candidates || []).some((p) => ignored.has(p.endsWith('/') ? p + '.keep' : p)));
    }
    const judged = applyStale(findings, baseline.stale);
    if (args.indexOf('--update') !== -1) {
        baseline.stale = baseline.stale.filter((e) => judged.unused.indexOf(e) === -1);
        fs.writeFileSync(BASELINE, JSON.stringify(baseline, null, 1) + '\n');
    } else for (const e of judged.unused) console.log('note stale entry ' + e.doc + ': ' + e.text + ' is fixed: drop it (docs.js --update)');
    for (const f of judged.known) console.log('KNOWN ' + f.rule + ' ' + f.doc + ':' + f.line + ': ' + f.text);
    findings = judged.failing;
    for (const f of findings) console.log('FAIL ' + f.rule + ' ' + f.doc + (f.line ? ':' + f.line : '') + ': ' + f.text);
    console.log((findings.length ? 'FAIL ' : 'ok   ') + docs.length + ' documents, ' + tests.length + ' canonical tests (' +
        baseline.unnamedTests.length + ' named in no document, fixtures/docs-baseline.json), ' + configs.length + ' compiler configs, ' +
        findings.length + ' finding(s), ' + judged.known.length + ' known stale, ' + (Date.now() - t0) + ' ms');
    process.exit(findings.length ? 1 : 0);
}

if (require.main === module) main();
