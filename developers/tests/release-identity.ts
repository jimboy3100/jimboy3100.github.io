/* Release identity check: the version strings of one release agree with each other, and no first-party URL
 * carries a ?v= version query (owner rule 2026-12-16: GitHub Pages serves every file with max-age=600, so a
 * plain URL refreshes within about 10 minutes; no other cache-busting scheme).
 * - window.OgVer of LMexpress/engine/core/stats/history-badges.ts is one number, not lower than the latest
 *   "Version 3.xxx" commit (that comparison is skipped in a shallow clone or without git);
 * - VERSION.txt equals pageVersion of developers/loader/userscript.ts and extension-content.ts;
 * - the version of LMexpress/extension/manifest.json equals knowledge/extension.json .version;
 * - no tracked page (*.html) or stylesheet (*.css) has a www.legendmod.ml / jimboy3100.github.io URL, or a
 *   relative src / href / srcset / url(), with ?v=; third-party URLs (a YouTube watch?v=, a CDN) keep theirs;
 * - no tracked TypeScript source (developers/tests aside) has a string with a first-party URL and ?v=, or a
 *   string that starts with '?v=' (a version query appended at runtime: '?v=' + window.OgVer), unless
 *   fixtures/release-identity-allowlist.json lists the file with a reason (a source that reports such a query,
 *   never adds one); a listed file that no longer holds one fails too, so the list only shrinks.
 * A built-in self-test on in-memory pages and sources first proves that a first-party ?v= (absolute, relative,
 * appended at runtime), a stale or unexplained allowlist entry, a lower OgVer and disagreeing loader or
 * extension versions fail, and that a third-party ?v= and a listed source pass.
 * node developers/tests/release-identity.js */
'use strict';
import cp = require('node:child_process');
import fs = require('node:fs');
import path = require('node:path');
import type tsApi = require('typescript');
import sourceAst = require('./lib/source-ast');

interface SourceText { file: string; text: string }
interface AllowEntry { file: string; reason: string }
interface Inputs {
    historyBadges: string;
    versionTxt: string;
    userscript: string;
    extensionContent: string;
    manifest: string;
    knowledgeExtension: string;
    /* the pages and stylesheets, and the TypeScript sources */
    pages: SourceText[];
    sources: SourceText[];
    allowlist: unknown;
    /* the number of the latest "Version 3.xxx" commit, or null when the history is not there */
    latestRelease: string | null;
}
interface Report {
    errors: string[];
    ogVer: string;
    pages: number;
    sources: number;
    allowed: number;
}

const HISTORY_BADGES = 'LMexpress/engine/core/stats/history-badges.ts';
const VERSION_TXT = 'VERSION.txt';
const USERSCRIPT = 'developers/loader/userscript.ts';
const EXTENSION_CONTENT = 'developers/loader/extension-content.ts';
const MANIFEST = 'LMexpress/extension/manifest.json';
const KNOWLEDGE_EXTENSION = 'knowledge/extension.json';
const ALLOWLIST = 'developers/tests/fixtures/release-identity-allowlist.json';

/* a first-party URL (the site under either of its names) with a ?v= query */
const FIRST_PARTY_QUERY = /(?:https?:)?\/\/(?:www\.)?(?:legendmod\.ml|jimboy3100\.github\.io)\/[^"'\s?#<>()]*\?v=/gi;
/* a relative src / href / srcset value, or a CSS url(), with a ?v= query */
const RELATIVE_QUERY = /\b(?:src|href|srcset)\s*=\s*["'](?![a-z][a-z0-9+.-]*:|\/\/)[^"'?#\s]*\?v=|\burl\(\s*["']?(?![a-z][a-z0-9+.-]*:|\/\/)[^"')?#\s]*\?v=/gi;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const lineAt = (text: string, index: number): number => text.slice(0, index).split('\n').length;

/* window.OgVer, the number of the release */
function readOgVer(text: string, errors: string[]): string {
    const all = [...text.matchAll(/window\.OgVer\s*=\s*(\d+(?:\.\d+)?)\s*;/g)];
    if (all.length !== 1) {
        errors.push(HISTORY_BADGES + ': expected one `window.OgVer = <number>;`, found ' + all.length);
        return '';
    }
    return String(Number(all[0]![1]));
}

function readPageVersion(file: string, text: string, errors: string[]): string {
    const all = [...text.matchAll(/\b(?:var|let|const)\s+pageVersion\s*=\s*(\d+)\s*;/g)];
    if (all.length !== 1) {
        errors.push(file + ': expected one `pageVersion = <number>;`, found ' + all.length);
        return '';
    }
    return all[0]![1]!;
}

function readJsonVersion(file: string, text: string, errors: string[]): string {
    try {
        const v: unknown = JSON.parse(text);
        if (isObj(v) && isStr(v['version'])) return v['version'];
        errors.push(file + ': no "version" string');
    } catch (e) {
        errors.push(file + ': not JSON (' + (e as Error).message + ')');
    }
    return '';
}

/* every first-party ?v= of a page or stylesheet */
function pageQueries(page: SourceText, errors: string[]): void {
    for (const re of [FIRST_PARTY_QUERY, RELATIVE_QUERY]) {
        for (const m of page.text.matchAll(re)) {
            errors.push(page.file + ':' + lineAt(page.text, m.index || 0) + ': ' + m[0] + ' (no first-party URL carries a ?v= version query)');
        }
    }
}

/* every string of a source with a first-party URL and ?v=, or that starts with '?v=' (appended at runtime) */
function sourceQueries(ts: typeof tsApi, src: SourceText, errors: string[]): void {
    const sf = sourceAst.scanAst(ts, src.text, src.file);
    const visit = (n: tsApi.Node): void => {
        const texts: string[] = [];
        if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) texts.push(n.text);
        else if (ts.isTemplateExpression(n)) {
            texts.push(n.head.text);
            for (const s of n.templateSpans) texts.push(s.literal.text);
        }
        for (const t of texts) {
            FIRST_PARTY_QUERY.lastIndex = 0;
            RELATIVE_QUERY.lastIndex = 0;
            if (t.startsWith('?v=') || FIRST_PARTY_QUERY.test(t) || RELATIVE_QUERY.test(t)) {
                const line = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
                errors.push(src.file + ':' + line + ': ' + JSON.stringify(t.slice(0, 120)) + ' (no first-party URL carries a ?v= version query)');
            }
        }
        ts.forEachChild(n, visit);
    };
    visit(sf);
}

function readAllowlist(raw: unknown, errors: string[]): AllowEntry[] {
    if (!isObj(raw) || !Array.isArray(raw['entries'])) {
        errors.push(ALLOWLIST + ': expected { "about": ..., "entries": [ { "file", "reason" } ] }');
        return [];
    }
    const out: AllowEntry[] = [];
    raw['entries'].forEach((e: unknown, i: number) => {
        if (!isObj(e) || !isStr(e['file']) || !isStr(e['reason'])) { errors.push(ALLOWLIST + ': entry ' + i + ' needs a file and a reason'); return; }
        if (out.some(o => o.file === e['file'])) errors.push(ALLOWLIST + ': duplicate entry ' + e['file']);
        out.push({ file: e['file'], reason: e['reason'] });
    });
    return out;
}

function checkIdentity(ts: typeof tsApi, inputs: Inputs): Report {
    const errors: string[] = [];
    const ogVer = readOgVer(inputs.historyBadges, errors);

    /* OgVer never goes below the released build number (LMEvents @minVersion compares numbers) */
    if (ogVer && inputs.latestRelease !== null && Number(ogVer) < Number(inputs.latestRelease)) {
        errors.push(HISTORY_BADGES + ': window.OgVer ' + ogVer + ' is lower than the latest "Version ' + inputs.latestRelease + '" commit');
    }

    /* the loaders' page version */
    const fileVersion = inputs.versionTxt.trim();
    if (!/^\d+$/.test(fileVersion)) errors.push(VERSION_TXT + ': expected a whole number, found "' + fileVersion + '"');
    for (const [file, text] of [[USERSCRIPT, inputs.userscript], [EXTENSION_CONTENT, inputs.extensionContent]] as const) {
        const pv = readPageVersion(file, text, errors);
        if (pv && pv !== fileVersion) errors.push(file + ': pageVersion ' + pv + ' is not ' + VERSION_TXT + ' (' + fileVersion + ')');
    }

    /* the extension's version */
    const mv = readJsonVersion(MANIFEST, inputs.manifest, errors);
    const kv = readJsonVersion(KNOWLEDGE_EXTENSION, inputs.knowledgeExtension, errors);
    if (mv && kv && mv !== kv) errors.push(KNOWLEDGE_EXTENSION + ': version ' + kv + ' is not the extension manifest version ' + mv + ' (' + MANIFEST + ')');

    /* no first-party ?v= */
    for (const page of inputs.pages) pageQueries(page, errors);
    const allow = readAllowlist(inputs.allowlist, errors);
    for (const src of inputs.sources) {
        const listed = allow.some(a => a.file === src.file);
        const found: string[] = [];
        sourceQueries(ts, src, listed ? found : errors);
        if (listed && !found.length) errors.push(ALLOWLIST + ': ' + src.file + ' no longer holds a ?v= string: remove the entry');
    }
    for (const a of allow) {
        if (!inputs.sources.some(s => s.file === a.file)) errors.push(ALLOWLIST + ': ' + a.file + ' no longer holds a ?v= string: remove the entry');
    }
    return { errors, ogVer, pages: inputs.pages.length, sources: inputs.sources.length, allowed: allow.length };
}

/* ---- self-test on in-memory pages and sources ---- */

function selfTest(ts: typeof tsApi): string[] {
    const problems: string[] = [];
    const base = (): Inputs => ({
        historyBadges: 'window.OgVer = 3.71;\n',
        versionTxt: '2\n',
        userscript: 'var pageVersion = 2;\n',
        extensionContent: 'const pageVersion = 2;\n',
        manifest: '{ "version": "1.9.1" }',
        knowledgeExtension: '{ "version": "1.9.1" }',
        pages: [{
            file: 'play.html',
            text: '<script src="https://www.legendmod.ml/LMexpress/a.js"></script>\n<link rel="stylesheet" href="/css/a.css">\n' +
                '<a href="https://www.youtube.com/watch?v=abc">video</a>\n<script src="https://cdn.example.test/lib.js?v=40035"></script>\n'
        }, { file: 'css/a.css', text: '.x { background: url(/img/a.png); }\n' }],
        sources: [{
            file: 'LMexpress/x.ts',
            text: "var L = window._lmLoader;\nL.load('a', 'https://www.legendmod.ml/LMexpress/a.js');\n" +
                "link.href = 'https://www.youtube.com/watch?v=' + id;\n"
        }, { file: 'developers/tools/r.ts', text: "msg = 'found ?v=' + v;\nerr('?v=' + v);\n" }],
        allowlist: { about: 'fixture', entries: [{ file: 'developers/tools/r.ts', reason: 'fixture: it reports a ?v= it finds' }] },
        latestRelease: '3.709'
    });
    const clean = checkIdentity(ts, base());
    if (clean.errors.length) problems.push('self-test: the clean fixture fails: ' + clean.errors.join('; '));
    const cases: Array<[string, (i: Inputs) => void, string]> = [
        ['a play.html URL with ?v=', i => { i.pages[0]!.text = i.pages[0]!.text.replace('a.js"', 'a.js?v=3.71"'); }, 'play.html:1: https://www.legendmod.ml/LMexpress/a.js?v='],
        ['a relative href with ?v=', i => { i.pages[0]!.text = i.pages[0]!.text.replace('a.css"', 'a.css?v=0123456789ab"'); }, 'play.html:2: href="/css/a.css?v='],
        ['a jimboy3100.github.io URL with ?v=', i => { i.pages[0]!.text += '<script src="//jimboy3100.github.io/b.js?v=1"></script>\n'; }, '//jimboy3100.github.io/b.js?v='],
        ['a CSS url() with ?v=', i => { i.pages[1]!.text = '.x { background: url(/img/a.png?v=2); }\n'; }, 'css/a.css:1: url(/img/a.png?v='],
        ['a version query appended at runtime', i => { i.sources[0]!.text += "L.load('b', 'https://www.legendmod.ml/LMexpress/b.js?v=' + window.OgVer);\n"; }, 'LMexpress/x.ts:4:'],
        ['a bare ?v= appended at runtime', i => { i.sources[0]!.text += "s.src = base + file + '?v=' + ver;\n"; }, 'LMexpress/x.ts:4: "?v="'],
        ['a first-party ?v= in a template', i => { i.sources[0]!.text += 'u = `https://legendmod.ml/c.js?v=${v}`;\n'; }, 'LMexpress/x.ts:4:'],
        ['an allowlist entry whose file no longer holds a ?v= string', i => { i.sources[1]!.text = 'msg = 1;\n'; }, 'developers/tools/r.ts no longer holds a ?v= string'],
        ['an allowlist entry without a reason', i => { i.allowlist = { entries: [{ file: 'developers/tools/r.ts' }] }; }, 'needs a file and a reason'],
        ['a lower OgVer', i => { i.historyBadges = 'window.OgVer = 3.708;\n'; }, 'lower than the latest "Version 3.709"'],
        ['VERSION.txt ahead of a loader pageVersion', i => { i.versionTxt = '3\n'; }, 'is not VERSION.txt (3)'],
        ['a stale knowledge/extension.json version', i => { i.knowledgeExtension = '{ "version": "1.9.0" }'; }, 'is not the extension manifest version 1.9.1']
    ];
    for (const [label, mutate, needle] of cases) {
        const inputs = base();
        mutate(inputs);
        const r = checkIdentity(ts, inputs);
        if (!r.errors.some(e => e.includes(needle))) problems.push('self-test: ' + label + ' was not reported (expected "' + needle + '", got: ' + (r.errors.join('; ') || 'no error') + ')');
    }
    const noHistory = base();
    noHistory.latestRelease = null;
    if (checkIdentity(ts, noHistory).errors.length) problems.push('self-test: without the Git history the release comparison is not skipped');
    return problems;
}

/* ---- the repository ---- */

/* the tracked files (git ls-files), or a walk of the checkout without git */
function trackedFiles(root: string): string[] {
    try {
        return cp.execFileSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 })
            .split('\0').filter(Boolean);
    } catch (e) {
        const out: string[] = [];
        const walk = (rel: string): void => {
            for (const ent of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
                const child = rel ? rel + '/' + ent.name : ent.name;
                if (ent.isDirectory()) { if (ent.name !== 'node_modules' && !ent.name.startsWith('.')) walk(child); }
                else if (ent.isFile()) out.push(child);
            }
        };
        walk('');
        return out;
    }
}

/* the latest "Version 3.xxx" commit; null (with the reason) without the full Git history */
function latestRelease(root: string): { version: string | null; note: string } {
    const git = (args: string[]): string => cp.execFileSync('git', ['-C', root].concat(args), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 });
    try {
        if (git(['rev-parse', '--is-shallow-repository']).trim() === 'true') return { version: null, note: 'skipped: shallow clone' };
        /* --grep matches any line of the message: the first commit whose subject is the release */
        const subjects = git(['log', '-n', '50', '--format=%s', '--grep=^Version [0-9]\\.[0-9][0-9][0-9]']).split('\n');
        const m = subjects.map(s => /^Version (\d+\.\d+)\b/.exec(s.trim())).find(x => x !== null);
        return m ? { version: m[1]!, note: 'latest "Version ' + m[1] + '" commit' } : { version: null, note: 'skipped: no "Version 3.xxx" commit' };
    } catch (e) {
        return { version: null, note: 'skipped: no Git history' };
    }
}

function repoInputs(root: string, release: string | null): Inputs {
    const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const exists = (rel: string): boolean => { try { return fs.statSync(path.join(root, rel)).isFile(); } catch (e) { return false; } };
    const files = trackedFiles(root).filter(exists);
    const pages = files.filter(f => /\.(?:html?|css)$/i.test(f)).map(file => ({ file, text: read(file) }));
    const sources = files.filter(f => /\.[cm]?ts$/.test(f) && !/\.d\.[cm]?ts$/.test(f) && !f.startsWith('developers/tests/'))
        .map(file => ({ file, text: read(file) }))
        .filter(s => s.text.includes('?v='));
    return {
        historyBadges: read(HISTORY_BADGES),
        versionTxt: read(VERSION_TXT),
        userscript: read(USERSCRIPT),
        extensionContent: read(EXTENSION_CONTENT),
        manifest: read(MANIFEST),
        knowledgeExtension: read(KNOWLEDGE_EXTENSION),
        pages,
        sources,
        allowlist: JSON.parse(read(ALLOWLIST)) as unknown,
        latestRelease: release
    };
}

const root = path.resolve(__dirname, '..', '..');
const ts = sourceAst.loadCompiler();
const problems = selfTest(ts);
for (const p of problems) console.log('FAIL ' + p);
const release = latestRelease(root);
const report = checkIdentity(ts, repoInputs(root, release.version));
for (const e of report.errors) console.log('FAIL ' + e);
if (problems.length || report.errors.length) {
    console.log('release-identity: ' + (problems.length + report.errors.length) + ' problem(s)');
    process.exit(1);
}
console.log('release-identity: OK (OgVer ' + report.ogVer + '; no first-party ?v= in ' + report.pages + ' pages and stylesheets and ' +
    report.sources + ' sources that name ?v= (' + report.allowed + ' allowlisted); OgVer vs release ' + release.note + '; pageVersion and extension version agree; self-test passed)');
