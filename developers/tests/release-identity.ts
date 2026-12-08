/* Release identity check: the version strings of one release agree with each other.
 * - every non-hash www.legendmod.ml ?v= of play.html equals window.OgVer of
 *   LMexpress/engine/core/stats/history-badges.ts (as the runtime writes it: String(OgVer));
 * - every content-hash vendor ref (?v= and 12 hex digits) of play.html, LMexpress/LMexpress.html and
 *   LMexpress/engine/core/boot/lib-guard.ts equals sha256[0:12] of the file's LF bytes (as GitHub Pages
 *   serves it);
 * - OgVer is not lower than the latest "Version 3.xxx" commit (skipped in a shallow clone or without git);
 * - VERSION.txt equals pageVersion of developers/loader/userscript.ts and extension-content.ts;
 * - the version of LMexpress/extension/manifest.json equals knowledge/extension.json .version;
 * - every legendmod.ml (or jimboy3100.github.io) script URL that LMexpress/**.ts loads through _lmLoader.load / .script (L.load, L.script) or assigns to
 *   a .src carries ?v=, unless it is a pinned vendor name (LMexpress/vendor/<name>-<version>...js) or
 *   fixtures/release-identity-allowlist.json lists its file and URL with a reason; a listed load that is
 *   gone (or now versioned) fails too, so the list only shrinks.
 * A built-in self-test on in-memory pages and sources first proves that a stale play.html ?v=, a lower
 * OgVer, a stale vendor hash and an extra unversioned load fail.
 * node developers/tests/release-identity.js */
'use strict';
import cp = require('node:child_process');
import crypto = require('node:crypto');
import fs = require('node:fs');
import path = require('node:path');
import type tsApi = require('typescript');
import sourceAst = require('./lib/source-ast');

interface SourceText { file: string; text: string }
interface AllowEntry { file: string; url: string; reason: string }
interface Inputs {
    play: string;
    lmexpressHtml: string;
    libGuard: string;
    historyBadges: string;
    versionTxt: string;
    userscript: string;
    extensionContent: string;
    manifest: string;
    knowledgeExtension: string;
    sources: SourceText[];
    allowlist: unknown;
    /* the number of the latest "Version 3.xxx" commit, or null when the history is not there */
    latestRelease: string | null;
    /* sha256[0:12] of the LF bytes of a repository file, or null when it is missing */
    fileHash(rel: string): string | null;
}
interface ScriptSite { file: string; line: number; url: string; versioned: boolean }
interface Report {
    errors: string[];
    ogVer: string;
    pageRefs: number;
    hashRefs: number;
    versionedLoads: number;
    allowed: number;
}

const PLAY = 'play.html';
const LMX_HTML = 'LMexpress/LMexpress.html';
const LIB_GUARD = 'LMexpress/engine/core/boot/lib-guard.ts';
const HISTORY_BADGES = 'LMexpress/engine/core/stats/history-badges.ts';
const VERSION_TXT = 'VERSION.txt';
const USERSCRIPT = 'developers/loader/userscript.ts';
const EXTENSION_CONTENT = 'developers/loader/extension-content.ts';
const MANIFEST = 'LMexpress/extension/manifest.json';
const KNOWLEDGE_EXTENSION = 'knowledge/extension.json';
const ALLOWLIST = 'developers/tests/fixtures/release-identity-allowlist.json';
const SOURCE_DIR = 'LMexpress';

const SITE_URL = /(?:https?:)?\/\/(?:www\.)?legendmod\.ml\/([^"'\s?#<>()]+)\?v=([^"'&#\s<>()]+)/gi;
const HASH = /^[0-9a-f]{12}$/;
const HASH_QUERY = /\?v=[0-9a-f]{12}(?![0-9a-z])/gi;
/* the site under either of its names (jimboy3100.github.io serves the same files) */
const LEGEND_SCRIPT = /^(?:https?:)?\/\/(?:(?:www\.)?legendmod\.ml|jimboy3100\.github\.io)\/[^?#]*\.js(?:[?#]|$)/i;
/* a vendor file whose name carries its version (pixi-8.23.0.min.js): its URL changes with its version */
const PINNED_VENDOR = /\/LMexpress\/vendor\/[^/?#]*\d+\.\d+[^/?#]*\.js(?:[?#]|$)/i;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const lineAt = (text: string, index: number): number => text.slice(0, index).split('\n').length;
const stripQuery = (url: string): string => url.replace(/[?#].*$/, '');

/* sha256[0:12] of the bytes GitHub Pages serves: a CRLF checkout (core.autocrlf) is read with LF line ends */
function contentHash12(bytes: Buffer): string {
    const lf = Buffer.from(bytes.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
    return crypto.createHash('sha256').update(lf).digest('hex').slice(0, 12);
}

/* window.OgVer as the runtime writes it into a ?v= ('?v=' + window.OgVer) */
function readOgVer(text: string, errors: string[]): string {
    const all = [...text.matchAll(/window\.OgVer\s*=\s*(\d+(?:\.\d+)?)\s*;/g)];
    if (all.length !== 1) {
        errors.push(HISTORY_BADGES + ': expected one `window.OgVer = <number>;`, found ' + all.length);
        return '';
    }
    return String(Number(all[0][1]));
}

function readPageVersion(file: string, text: string, errors: string[]): string {
    const all = [...text.matchAll(/\b(?:var|let|const)\s+pageVersion\s*=\s*(\d+)\s*;/g)];
    if (all.length !== 1) {
        errors.push(file + ': expected one `pageVersion = <number>;`, found ' + all.length);
        return '';
    }
    return all[0][1];
}

function readJsonVersion(file: string, text: string, errors: string[]): string {
    try {
        const v: unknown = JSON.parse(text);
        if (isObj(v) && isStr(v.version)) return v.version;
        errors.push(file + ': no "version" string');
    } catch (e) {
        errors.push(file + ': not JSON (' + (e as Error).message + ')');
    }
    return '';
}

/* the content-hash refs of a file: every ?v=<12 hex> must be one this check resolves to a file */
function checkHashRefs(file: string, refs: Array<{ rel: string; hash: string; line: number }>, text: string, inputs: Inputs, errors: string[]): void {
    const seen = (text.match(HASH_QUERY) || []).length;
    if (seen !== refs.length) {
        errors.push(file + ': ' + seen + ' content-hash ?v= found but ' + refs.length + ' resolved to a file (a new form of vendor URL? extend release-identity.ts)');
    }
    for (const r of refs) {
        const want = inputs.fileHash(r.rel);
        if (want === null) errors.push(file + ':' + r.line + ': ?v=' + r.hash + ' names ' + r.rel + ', which does not exist');
        else if (want !== r.hash) errors.push(file + ':' + r.line + ': stale content hash ?v=' + r.hash + ' for ' + r.rel + ' (its LF sha256[0:12] is ' + want + ')');
    }
}

function pageRefs(text: string): Array<{ rel: string; v: string; line: number }> {
    const out: Array<{ rel: string; v: string; line: number }> = [];
    for (const m of text.matchAll(SITE_URL)) out.push({ rel: m[1], v: m[2], line: lineAt(text, m.index || 0) });
    return out;
}

function stringParts(ts: typeof tsApi, node: tsApi.Node): string[] {
    const out: string[] = [];
    const visit = (n: tsApi.Node): void => {
        if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) out.push(n.text);
        else if (ts.isTemplateExpression(n)) {
            out.push(n.head.text);
            for (const s of n.templateSpans) out.push(s.literal.text);
        }
        ts.forEachChild(n, visit);
    };
    visit(node);
    return out;
}

/* _lmLoader.load(...) / L.load(...) / L.script(...) calls and x.src = ... assignments that name a legendmod.ml script */
function scriptSites(ts: typeof tsApi, src: SourceText): ScriptSite[] {
    const sf = sourceAst.scanAst(ts, src.text, src.file);
    const sites: ScriptSite[] = [];
    const isLoader = (o: tsApi.Expression): boolean =>
        (ts.isIdentifier(o) && (o.text === 'L' || o.text === '_lmLoader')) ||
        (ts.isPropertyAccessExpression(o) && o.name.text === '_lmLoader');
    const visit = (n: tsApi.Node): void => {
        let parts: tsApi.Node[] = [];
        if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && (n.expression.name.text === 'load' || n.expression.name.text === 'script') && isLoader(n.expression.expression)) {
            parts = n.arguments.slice();
        } else if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
            ts.isPropertyAccessExpression(n.left) && n.left.name.text === 'src') {
            parts = [n.right];
        }
        for (const p of parts) {
            const strings = stringParts(ts, p);
            const url = strings.find(s => LEGEND_SCRIPT.test(s));
            if (url === undefined) continue;
            sites.push({
                file: src.file,
                line: sf.getLineAndCharacterOfPosition(p.getStart(sf)).line + 1,
                url: stripQuery(url),
                versioned: strings.some(s => s.includes('?v='))
            });
        }
        ts.forEachChild(n, visit);
    };
    visit(sf);
    return sites;
}

function readAllowlist(raw: unknown, errors: string[]): AllowEntry[] {
    if (!isObj(raw) || !Array.isArray(raw.entries)) {
        errors.push(ALLOWLIST + ': expected { "about": ..., "entries": [ { "file", "url", "reason" } ] }');
        return [];
    }
    const out: AllowEntry[] = [];
    const keys = new Set<string>();
    raw.entries.forEach((e: unknown, i: number) => {
        if (!isObj(e) || !isStr(e.file) || !isStr(e.url) || !isStr(e.reason)) {
            errors.push(ALLOWLIST + ': entry ' + i + ' needs a file, a url and a reason');
            return;
        }
        const key = e.file + ' ' + stripQuery(e.url);
        if (keys.has(key)) errors.push(ALLOWLIST + ': duplicate entry ' + key);
        keys.add(key);
        out.push({ file: e.file, url: stripQuery(e.url), reason: e.reason });
    });
    return out;
}

function checkIdentity(ts: typeof tsApi, inputs: Inputs): Report {
    const errors: string[] = [];
    const ogVer = readOgVer(inputs.historyBadges, errors);

    /* play.html: the release ?v= and the content-hash vendor refs */
    let pageCount = 0;
    const playHashes: Array<{ rel: string; hash: string; line: number }> = [];
    for (const r of pageRefs(inputs.play)) {
        if (HASH.test(r.v)) { playHashes.push({ rel: r.rel, hash: r.v, line: r.line }); continue; }
        pageCount++;
        if (ogVer && r.v !== ogVer) errors.push(PLAY + ':' + r.line + ': ' + r.rel + '?v=' + r.v + ' is not the release ?v=' + ogVer + ' (window.OgVer of ' + HISTORY_BADGES + ')');
    }
    if (pageCount === 0) errors.push(PLAY + ': no www.legendmod.ml URL with a release ?v= found');
    checkHashRefs(PLAY, playHashes, inputs.play, inputs, errors);
    const htmlHashes = pageRefs(inputs.lmexpressHtml).filter(r => HASH.test(r.v)).map(r => ({ rel: r.rel, hash: r.v, line: r.line }));
    checkHashRefs(LMX_HTML, htmlHashes, inputs.lmexpressHtml, inputs, errors);
    /* lib-guard: var base = '<url>'; ... file === '<name>' ? '?v=<hash>' : ver */
    const guardHashes: Array<{ rel: string; hash: string; line: number }> = [];
    const base = /\bvar\s+base\s*=\s*'(?:https?:)?\/\/(?:www\.)?legendmod\.ml\/([^']*)'/.exec(inputs.libGuard);
    for (const m of inputs.libGuard.matchAll(/'([^'?#/]+)'\s*\?\s*'\?v=([0-9a-f]{12})'/g)) {
        if (base) guardHashes.push({ rel: base[1] + m[1], hash: m[2], line: lineAt(inputs.libGuard, m.index || 0) });
    }
    checkHashRefs(LIB_GUARD, guardHashes, inputs.libGuard, inputs, errors);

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

    /* runtime script loads carry ?v= */
    const allow = readAllowlist(inputs.allowlist, errors);
    const used = new Set<string>();
    let versionedLoads = 0;
    for (const src of inputs.sources) {
        for (const s of scriptSites(ts, src)) {
            if (s.versioned) { versionedLoads++; continue; }
            if (PINNED_VENDOR.test(s.url)) continue;
            const key = s.file + ' ' + s.url;
            if (allow.some(a => a.file + ' ' + a.url === key)) { used.add(key); continue; }
            errors.push(s.file + ':' + s.line + ': ' + s.url + ' is loaded without ?v= (add \'?v=\' + window.OgVer, or list it with a reason in ' + ALLOWLIST + ')');
        }
    }
    for (const a of allow) {
        if (!used.has(a.file + ' ' + a.url)) errors.push(ALLOWLIST + ': ' + a.file + ' no longer loads ' + a.url + ' without ?v=: remove the entry');
    }
    return { errors, ogVer, pageRefs: pageCount, hashRefs: playHashes.length + htmlHashes.length + guardHashes.length, versionedLoads, allowed: allow.length };
}

/* ---- self-test on in-memory pages and sources ---- */

function selfTest(ts: typeof tsApi): string[] {
    const problems: string[] = [];
    const vendorRel = 'LMexpress/vendor/b.min.js';
    const vendorBytes = Buffer.from('b();\r\nc();\r\n', 'latin1');
    const hash = contentHash12(vendorBytes);
    if (hash !== contentHash12(Buffer.from('b();\nc();\n', 'latin1'))) problems.push('self-test: the content hash of a CRLF copy differs from its LF bytes');
    const vendorTag = '<script src="https://www.legendmod.ml/' + vendorRel + '?v=' + hash + '"></script>\n';
    const loads = "var L = window._lmLoader;\n" +
        "L.load('a', 'https://www.legendmod.ml/LMexpress/a.js?v=' + v());\n" +
        "L.load('old', 'https://www.legendmod.ml/LMexpress/old.js');\n" +
        "s.src = 'https://www.legendmod.ml/LMexpress/vendor/pixi-8.23.0.min.js';\n" +
        "img.src = 'https://www.legendmod.ml/LMexpress/assets/icons/x.png';\n";
    const base = (): Inputs => ({
        play: '<script src="https://www.legendmod.ml/LMexpress/a.js?v=3.71"></script>\n' + vendorTag +
            '<link rel="stylesheet" href="https://www.legendmod.ml/css/a.css?v=3.71">\n',
        lmexpressHtml: vendorTag,
        libGuard: "var base = 'https://www.legendmod.ml/LMexpress/vendor/';\n" +
            "s.src = base + file + (file === 'b.min.js' ? '?v=" + hash + "' : ver);\n",
        historyBadges: 'window.OgVer = 3.71;\n',
        versionTxt: '2\n',
        userscript: 'var pageVersion = 2;\n',
        extensionContent: 'const pageVersion = 2;\n',
        manifest: '{ "version": "1.9.1" }',
        knowledgeExtension: '{ "version": "1.9.1" }',
        sources: [{ file: 'LMexpress/x.ts', text: loads }],
        allowlist: { about: 'fixture', entries: [{ file: 'LMexpress/x.ts', url: 'https://www.legendmod.ml/LMexpress/old.js', reason: 'fixture' }] },
        latestRelease: '3.709',
        fileHash: (rel: string) => (rel === vendorRel ? hash : null)
    });
    const clean = checkIdentity(ts, base());
    if (clean.errors.length) problems.push('self-test: the clean fixture fails: ' + clean.errors.join('; '));
    const cases: Array<[string, (i: Inputs) => void, string]> = [
        ['a play.html URL left at an older ?v=', i => { i.play = i.play.replace('a.js?v=3.71', 'a.js?v=3.709'); }, 'is not the release ?v=3.71'],
        ['a lower OgVer', i => { i.historyBadges = 'window.OgVer = 3.708;\n'; i.play = i.play.split('?v=3.71').join('?v=3.708'); }, 'lower than the latest "Version 3.709"'],
        ['a stale vendor hash', i => { i.fileHash = rel => (rel === vendorRel ? contentHash12(Buffer.from('b(2);\n')) : null); }, 'stale content hash ?v=' + hash],
        ['an unresolved content-hash ref', i => { i.libGuard += "x = 'https://cdn.test/q.js?v=" + hash + "';\n"; }, 'resolved to a file'],
        ['an extra unversioned load', i => { i.sources[0].text += "L.load('new', 'https://www.legendmod.ml/LMexpress/new.js');\n"; }, 'LMexpress/new.js is loaded without ?v='],
        ['an extra unversioned L.script', i => { i.sources[0].text += "L.script('https://www.legendmod.ml/LMexpress/z.js', false);\n"; }, 'LMexpress/z.js is loaded without ?v='],
        ['an extra unversioned script.src', i => { i.sources.push({ file: 'LMexpress/y.ts', text: "script.src = 'https://legendmod.ml/LMexpress/y.js';\n" }); }, 'LMexpress/y.js is loaded without ?v='],
        ['an unversioned load from jimboy3100.github.io', i => { i.sources[0].text += "L.load('gh', 'https://jimboy3100.github.io/LMexpress/gh.js');\n"; }, 'LMexpress/gh.js is loaded without ?v='],
        ['an allowlist entry whose load is versioned now', i => { i.sources[0].text = i.sources[0].text.replace("old.js'", "old.js?v=' + v()"); }, 'remove the entry'],
        ['an allowlist entry without a reason', i => { i.allowlist = { entries: [{ file: 'LMexpress/x.ts', url: 'https://www.legendmod.ml/LMexpress/old.js' }] }; }, 'needs a file, a url and a reason'],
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
    noHistory.historyBadges = 'window.OgVer = 3.71;\n';
    if (checkIdentity(ts, noHistory).errors.length) problems.push('self-test: without the Git history the release comparison is not skipped');
    return problems;
}

/* ---- the repository ---- */

function listSources(root: string, rel: string, out: SourceText[]): void {
    for (const ent of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
        const child = rel + '/' + ent.name;
        if (ent.isDirectory()) {
            if (ent.name !== 'node_modules' && !ent.name.startsWith('.')) listSources(root, child, out);
        } else if (/\.ts$/.test(ent.name) && !/\.d\.ts$/.test(ent.name)) {
            const text = fs.readFileSync(path.join(root, child), 'utf8');
            if ((text.includes('legendmod.ml') || text.includes('jimboy3100.github.io')) && /\.load\s*\(|\.script\s*\(|\.src\s*=/.test(text)) out.push({ file: child, text: text.replace(/\r\n/g, '\n') });
        }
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
        return m ? { version: m[1], note: 'latest "Version ' + m[1] + '" commit' } : { version: null, note: 'skipped: no "Version 3.xxx" commit' };
    } catch (e) {
        return { version: null, note: 'skipped: no Git history' };
    }
}

function repoInputs(root: string, release: string | null): Inputs {
    const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
    const sources: SourceText[] = [];
    listSources(root, SOURCE_DIR, sources);
    return {
        play: read(PLAY),
        lmexpressHtml: read(LMX_HTML),
        libGuard: read(LIB_GUARD),
        historyBadges: read(HISTORY_BADGES),
        versionTxt: read(VERSION_TXT),
        userscript: read(USERSCRIPT),
        extensionContent: read(EXTENSION_CONTENT),
        manifest: read(MANIFEST),
        knowledgeExtension: read(KNOWLEDGE_EXTENSION),
        sources,
        allowlist: JSON.parse(read(ALLOWLIST)) as unknown,
        latestRelease: release,
        fileHash: (rel: string) => {
            const file = path.join(root, rel);
            return fs.existsSync(file) && fs.statSync(file).isFile() ? contentHash12(fs.readFileSync(file)) : null;
        }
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
console.log('release-identity: OK (OgVer ' + report.ogVer + ': ' + report.pageRefs + ' play.html refs; ' + report.hashRefs +
    ' content-hash vendor refs; OgVer vs release ' + release.note + '; pageVersion and extension version agree; ' +
    report.versionedLoads + ' versioned script loads, ' + report.allowed + ' allowlisted; self-test passed)');
