/* Vendor manifest check (developers/audit/vendor.json): every third-party file Legend Mod serves is listed
 * with its version, upstream, sha256, SPDX licence, licence notice and consumers; the sha256 matches the
 * committed bytes; each listed consumer really references the file; every <script> of play.html and
 * LMexpress/LMexpress.html that is not first-party is listed (an external one with its SRI); and the
 * lib/README.md table names the same files and versions. A built-in self-test first proves that a changed
 * vendor byte and an unlisted vendor file fail.
 * node developers/tests/vendor.js [--root DIR]   (DIR: another checkout or a fixture tree) */
'use strict';
import crypto = require('node:crypto');
import fs = require('node:fs');
import os = require('node:os');
import path = require('node:path');

interface VendorFile {
    path: string; name: string; version: string; upstream: string; match: string; changes?: string;
    sha256: string; license: string; notice: string; consumers: string[]; embeddedIn?: string[];
    externalConsumers?: string;
}
interface ExternalScript {
    url: string; name: string; version: string; upstream: string; integrity: string | null;
    license: string; notice: string; consumers: string[];
}
interface FirstParty { path: string; reason: string }
interface Manifest { version: number; about: string; files: VendorFile[]; external: ExternalScript[]; firstParty: FirstParty[] }

const MANIFEST = 'developers/audit/vendor.json';
const VENDOR_DIRS = ['LMexpress/vendor'];
const LIB_DIR = 'lib';
const PAGES = ['play.html', 'LMexpress/LMexpress.html'];
const README = 'lib/README.md';
const MATCHES = new Set(['exact', 'final-newline', 'whitespace', 'modified', 'custom-build', 'unverified']);
const SAME_ORIGIN = /^https?:\/\/(?:www\.)?(?:legendmod\.ml|jimboy3100\.github\.io)\//i;
const SPDX_ID = '(?:LicenseRef-[A-Za-z0-9.-]+|[A-Za-z0-9][A-Za-z0-9.+-]*)';
const SPDX = new RegExp('^' + SPDX_ID + '(?: (?:AND|OR) ' + SPDX_ID + ')*$');

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isStrList = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function readBytes(root: string, rel: string): Buffer | null {
    const file = path.join(root, rel);
    return fs.existsSync(file) && fs.statSync(file).isFile() ? fs.readFileSync(file) : null;
}
/* the committed bytes: a CRLF checkout (core.autocrlf) is read with LF line ends, as GitHub Pages serves it */
function committed(bytes: Buffer): Buffer {
    return Buffer.from(bytes.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
}
function readText(root: string, rel: string): string | null {
    const b = readBytes(root, rel);
    return b ? committed(b).toString('utf8') : null;
}
const sha256 = (b: Buffer): string => crypto.createHash('sha256').update(b).digest('hex');
/* hex escapes (the _0x tables of the old bridges) read as the text they spell */
const unescapeHex = (s: string): string => s.replace(/\\x([0-9a-fA-F]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));

/* consumer text names the file: its repository path, or its file name with its folder named elsewhere
 * in the text (a base URL plus a file list) or from the same folder (a sourceMappingURL) */
function refers(text: string, consumer: string, target: string): boolean {
    const t = unescapeHex(text);
    if (t.includes(target)) return true;
    const base = path.posix.basename(target);
    const dir = path.posix.dirname(target);
    if (!new RegExp('(?:^|[^A-Za-z0-9_.-])' + escapeRe(base) + '(?![A-Za-z0-9_.-])').test(t)) return false;
    return path.posix.dirname(consumer) === dir || t.includes(dir + '/');
}

function listFiles(root: string, rel: string): string[] {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) return [];
    const out: string[] = [];
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
        const child = rel + '/' + ent.name;
        if (ent.isDirectory()) out.push(...listFiles(root, child));
        else out.push(child);
    }
    return out.sort();
}

function parseManifest(raw: unknown, errors: string[]): Manifest | null {
    if (!isObj(raw) || raw.version !== 1 || !Array.isArray(raw.files) || !Array.isArray(raw.external) || !Array.isArray(raw.firstParty)) {
        errors.push(MANIFEST + ': expected { version: 1, files: [], external: [], firstParty: [] }');
        return null;
    }
    const files: VendorFile[] = [];
    raw.files.forEach((e: unknown, i: number) => {
        const id = MANIFEST + ' files[' + i + ']';
        if (!isObj(e) || !isStr(e.path) || !isStr(e.name) || !isStr(e.version) || !isStr(e.upstream) || !isStr(e.match) ||
            !isStr(e.sha256) || !isStr(e.license) || !isStr(e.notice) || !isStrList(e.consumers)) {
            errors.push(id + ': needs path, name, version, upstream, match, sha256, license, notice and consumers');
            return;
        }
        const f: VendorFile = { path: e.path, name: e.name, version: e.version, upstream: e.upstream, match: e.match,
            sha256: e.sha256, license: e.license, notice: e.notice, consumers: e.consumers };
        if (e.changes !== undefined) { if (isStr(e.changes)) f.changes = e.changes; else errors.push(id + ': changes is not text'); }
        if (e.embeddedIn !== undefined) { if (isStrList(e.embeddedIn)) f.embeddedIn = e.embeddedIn; else errors.push(id + ': embeddedIn is not a path list'); }
        if (e.externalConsumers !== undefined) { if (isStr(e.externalConsumers)) f.externalConsumers = e.externalConsumers; else errors.push(id + ': externalConsumers is not text'); }
        files.push(f);
    });
    const external: ExternalScript[] = [];
    raw.external.forEach((e: unknown, i: number) => {
        if (!isObj(e) || !isStr(e.url) || !isStr(e.name) || !isStr(e.version) || !isStr(e.upstream) || !isStr(e.license) ||
            !isStr(e.notice) || !isStrList(e.consumers) || !(e.integrity === null || isStr(e.integrity))) {
            errors.push(MANIFEST + ' external[' + i + ']: needs url, name, version, upstream, integrity (or null), license, notice and consumers');
            return;
        }
        external.push({ url: e.url, name: e.name, version: e.version, upstream: e.upstream, integrity: e.integrity,
            license: e.license, notice: e.notice, consumers: e.consumers });
    });
    const firstParty: FirstParty[] = [];
    raw.firstParty.forEach((e: unknown, i: number) => {
        if (!isObj(e) || !isStr(e.path) || !isStr(e.reason)) { errors.push(MANIFEST + ' firstParty[' + i + ']: needs path and reason'); return; }
        firstParty.push({ path: e.path, reason: e.reason });
    });
    return { version: 1, about: isStr(raw.about) ? raw.about : '', files, external, firstParty };
}

function tsOutputs(root: string): Set<string> {
    const text = readText(root, 'developers/typescript.sources.json');
    const out = new Set<string>();
    if (!text) return out;
    const j: unknown = JSON.parse(text);
    if (isObj(j) && Array.isArray(j.sources)) {
        for (const s of j.sources) if (isObj(s) && isStr(s.source) && isStr(s.output)) { out.add(s.output); out.add(s.source); }
    }
    return out;
}
/* a script some developers/ generator writes (language packs, skin registry) */
function generatedHere(root: string, rel: string): boolean {
    const text = readText(root, rel);
    return !!text && /generated by developers\//i.test(text.slice(0, 400));
}

interface ScriptTag { page: string; line: number; src: string; integrity: string | null; crossorigin: boolean }
function pageScripts(root: string, page: string): ScriptTag[] {
    const text = readText(root, page);
    if (text === null) return [];
    const out: ScriptTag[] = [];
    const re = /<script\b[^>]*>/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
        const tag = m[0];
        const src = /\ssrc\s*=\s*["']([^"']+)["']/i.exec(tag);
        if (!src || !src[1]) continue;
        const integrity = /\sintegrity\s*=\s*["']([^"']+)["']/i.exec(tag);
        out.push({ page, line: text.slice(0, m.index).split('\n').length, src: src[1].replace(/&amp;/g, '&'),
            integrity: integrity && integrity[1] ? integrity[1] : null, crossorigin: /\scrossorigin\b/i.test(tag) });
    }
    return out;
}
const withoutQuery = (u: string): string => u.split(/[?#]/)[0] || '';

function checkTree(root: string): string[] {
    const errors: string[] = [];
    const manifestText = readText(root, MANIFEST);
    if (manifestText === null) return [MANIFEST + ': missing'];
    let raw: unknown;
    try { raw = JSON.parse(manifestText); } catch (e) { return [MANIFEST + ': ' + (e as Error).message]; }
    const manifest = parseManifest(raw, errors);
    if (!manifest) return errors;
    const byPath = new Map<string, VendorFile>();
    const notices = new Set<string>();
    const ts = tsOutputs(root);

    /* 1. each entry: fields, bytes, notice, consumers */
    for (const f of manifest.files) {
        const id = f.path;
        if (byPath.has(f.path)) errors.push(id + ': listed twice');
        byPath.set(f.path, f);
        if (!MATCHES.has(f.match)) errors.push(id + ': match "' + f.match + '" is not one of ' + [...MATCHES].join(', '));
        if (!/^(?:exact|final-newline)$/.test(f.match) && !f.changes) errors.push(id + ': match "' + f.match + '" needs a changes note');
        if (f.license !== 'NOASSERTION' && !SPDX.test(f.license)) errors.push(id + ': licence "' + f.license + '" is not an SPDX expression');
        if (!/^[0-9a-f]{64}$/.test(f.sha256)) errors.push(id + ': sha256 is not 64 hex digits');
        if (/\.txt$/.test(f.notice)) {
            notices.add(f.notice);
            if (!readBytes(root, f.notice)) errors.push(id + ': notice file ' + f.notice + ' is missing');
        }
        const bytes = readBytes(root, f.path);
        if (!bytes) { errors.push(id + ': file is missing'); continue; }
        const actual = sha256(committed(bytes));
        if (actual !== f.sha256) errors.push(id + ': sha256 ' + actual + ' does not match the manifest ' + f.sha256 + ' (vendor bytes changed: restore them, or record the new upstream file and its sha256)');
        if (!f.consumers.length && !f.externalConsumers) errors.push(id + ': no consumers and no externalConsumers note');
        for (const c of f.consumers) {
            const text = readText(root, c);
            if (text === null) errors.push(id + ': consumer ' + c + ' is missing');
            else if (!refers(text, c, f.path)) errors.push(id + ': consumer ' + c + ' does not reference it');
        }
        const body = committed(bytes).toString('utf8').trimEnd();
        for (const c of f.embeddedIn || []) {
            const text = readText(root, c);
            if (text === null || !text.includes(body)) errors.push(id + ': ' + c + ' does not embed its bytes');
        }
    }
    for (const fp of manifest.firstParty) {
        if (!readBytes(root, fp.path)) errors.push(fp.path + ': first-party file is missing');
        else if (!ts.has(fp.path) && !generatedHere(root, fp.path)) errors.push(fp.path + ': listed as first-party but no TypeScript source or developers/ generator owns it');
    }
    const firstParty = new Set(manifest.firstParty.map(f => f.path));

    /* 2. every file of the vendor folders is listed (a notice, a first-party file or an entry) */
    for (const dir of VENDOR_DIRS) {
        for (const rel of listFiles(root, dir)) {
            if (!byPath.has(rel) && !notices.has(rel) && !firstParty.has(rel)) errors.push(rel + ': vendor file not listed in ' + MANIFEST);
        }
    }
    /* lib/ (the shared library folder): a script, style sheet or map that no TypeScript source or developers/ generator owns is listed */
    for (const rel of listFiles(root, LIB_DIR)) {
        if (!/\.(?:js|css|map)$/.test(rel) || byPath.has(rel) || firstParty.has(rel) || ts.has(rel) || generatedHere(root, rel)) continue;
        errors.push(rel + ': third-party file not listed in ' + MANIFEST);
    }
    /* 3. every vendor review of the engineering inventory is listed (the agar.io reference copies are not served) */
    const reviewsText = readText(root, 'developers/audit/engineering-reviews.json');
    if (reviewsText) {
        const reviews: unknown = JSON.parse(reviewsText);
        if (isObj(reviews) && Array.isArray(reviews.reviews)) {
            for (const r of reviews.reviews) {
                if (isObj(r) && r.kind === 'vendor' && r.owner !== 'agario-reference' && isStr(r.path) && !byPath.has(r.path)) {
                    errors.push(r.path + ': vendor review in engineering-reviews.json but not listed in ' + MANIFEST);
                }
            }
        }
    }

    /* 4. every script of the game pages is first-party or listed */
    for (const ext of manifest.external) {
        if (ext.license !== 'NOASSERTION' && !SPDX.test(ext.license)) errors.push(ext.url + ': licence "' + ext.license + '" is not an SPDX expression');
        if (ext.integrity !== null && !/^sha(?:256|384|512)-[A-Za-z0-9+/=]+$/.test(ext.integrity)) errors.push(ext.url + ': integrity is not an SRI hash');
        for (const c of ext.consumers) {
            const text = readText(root, c);
            if (text === null) errors.push(ext.url + ': consumer ' + c + ' is missing');
            else if (!text.includes(withoutQuery(ext.url))) errors.push(ext.url + ': consumer ' + c + ' does not load it');
            else if (ext.integrity && !text.includes(ext.integrity)) errors.push(ext.url + ': consumer ' + c + ' loads it without the integrity ' + ext.integrity);
        }
    }
    for (const page of PAGES) {
        for (const s of pageScripts(root, page)) {
            const where = page + ':' + s.line + ' ' + s.src;
            if (SAME_ORIGIN.test(s.src)) {
                const rel = decodeURIComponent(withoutQuery(s.src.replace(SAME_ORIGIN, '')));
                if (ts.has(rel) || generatedHere(root, rel) || firstParty.has(rel)) continue;
                const f = byPath.get(rel);
                if (!f) errors.push(where + ': not first-party (no TypeScript source or generator) and not listed in ' + MANIFEST);
                else if (!f.consumers.includes(page)) errors.push(where + ': ' + rel + ' does not list ' + page + ' as a consumer');
                continue;
            }
            const ext = manifest.external.find(e => withoutQuery(e.url) === withoutQuery(s.src));
            if (!ext) { errors.push(where + ': external script not listed in ' + MANIFEST + ' external'); continue; }
            if (!ext.consumers.includes(page)) errors.push(where + ': external entry does not list ' + page + ' as a consumer');
            if (ext.integrity && (s.integrity !== ext.integrity || !s.crossorigin)) errors.push(where + ': needs integrity="' + ext.integrity + '" and crossorigin');
        }
    }

    /* 5. the lib/README.md table names the listed files with their versions */
    const readme = readText(root, README);
    if (readme === null) errors.push(README + ': missing');
    else {
        const lines = readme.split('\n');
        const head = lines.findIndex(l => /^\|\s*Library\s*\|\s*File\s*\|\s*Version\s*\|/.test(l));
        if (head < 0) errors.push(README + ': no "| Library | File | Version | ... |" table');
        const covered = new Set<string>();
        for (let i = head + 2; head >= 0 && i < lines.length && /^\|/.test(lines[i] || ''); i++) {
            const cells = (lines[i] || '').split('|').slice(1, -1).map(c => c.trim());
            const fileCell = cells[1] || '';
            const versionCell = cells[2] || '';
            for (const m of fileCell.matchAll(/`([^`]+)`/g)) {
                const tok = m[1] || '';
                if (!/\.(?:js|css)$/.test(tok)) continue;
                if (!tok.includes('/')) { errors.push(README + ':' + (i + 1) + ': write the repository path of `' + tok + '`'); continue; }
                const f = byPath.get(tok);
                if (f) {
                    covered.add(tok);
                    if (!versionCell.startsWith(f.version)) errors.push(README + ':' + (i + 1) + ': `' + tok + '` version "' + versionCell + '" does not start with the manifest version ' + f.version);
                } else if (!readBytes(root, tok)) errors.push(README + ':' + (i + 1) + ': `' + tok + '` does not exist');
                else if (!ts.has(tok) && !generatedHere(root, tok) && !firstParty.has(tok)) errors.push(README + ':' + (i + 1) + ': `' + tok + '` is neither first-party nor listed in ' + MANIFEST);
            }
        }
        for (const f of manifest.files) {
            if (/^(?:LMexpress\/vendor|lib)\//.test(f.path) && /\.(?:js|css)$/.test(f.path) && !covered.has(f.path)) {
                errors.push(README + ': the library table does not name ' + f.path);
            }
        }
    }
    return errors;
}

/* self-test: a small tree passes; a changed vendor byte, an unlisted vendor or lib/ file, an unlisted page script,
 * a consumer that does not reference its file and a stale README version each fail */
function selfTest(): string[] {
    const problems: string[] = [];
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-vendor-'));
    const put = (rel: string, text: string): void => {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), text);
    };
    try {
        const lib = 'var a=1;\n';
        put('LMexpress/vendor/a.min.js', lib);
        put('LMexpress/vendor/a.LICENSE.txt', 'MIT\n');
        put('developers/typescript.sources.json', JSON.stringify({ sources: [{ source: 'LMexpress/own.ts', output: 'LMexpress/own.js' }] }));
        put('LMexpress/own.js', '// own\n');
        const page = '<script src="https://www.legendmod.ml/LMexpress/vendor/a.min.js?v=1"></script>\n' +
            '<script src="https://www.legendmod.ml/LMexpress/own.js"></script>\n' +
            '<script src="https://cdn.example/x.js" integrity="sha384-abc" crossorigin="anonymous"></script>\n';
        put('play.html', page);
        put('LMexpress/LMexpress.html', page);
        const readme = '| Library | File | Version | Loaded by |\n| --- | --- | --- | --- |\n| A | `LMexpress/vendor/a.min.js` | 1.0 | pages |\n';
        put(README, readme);
        const manifest = {
            version: 1, about: 'fixture',
            files: [{ path: 'LMexpress/vendor/a.min.js', name: 'A', version: '1.0', upstream: 'npm:a@1.0/a.min.js', match: 'exact',
                sha256: sha256(Buffer.from(lib)), license: 'MIT', notice: 'LMexpress/vendor/a.LICENSE.txt', consumers: PAGES }],
            external: [{ url: 'https://cdn.example/x.js', name: 'X', version: '2', upstream: 'npm:x@2', integrity: 'sha384-abc',
                license: 'MIT', notice: 'header', consumers: PAGES }],
            firstParty: []
        };
        put(MANIFEST, JSON.stringify(manifest));
        const expect = (label: string, pattern: RegExp | null): void => {
            const errs = checkTree(dir);
            if (pattern === null ? errs.length !== 0 : !errs.some(e => pattern.test(e))) {
                problems.push('self-test ' + label + ': ' + (errs.length ? errs.join('; ') : 'no error reported'));
            }
        };
        expect('clean fixture passes', null);
        put('LMexpress/vendor/a.min.js', 'var a=2;\n');
        expect('a changed vendor byte fails', /sha256 .* does not match/);
        put('LMexpress/vendor/a.min.js', lib.replace(/\n/g, '\r\n'));
        expect('a CRLF checkout of the same bytes passes', null);
        put('LMexpress/vendor/a.min.js', lib);
        put('LMexpress/vendor/b.min.js', 'var b;\n');
        expect('an unlisted vendor file fails', /b\.min\.js: vendor file not listed/);
        fs.unlinkSync(path.join(dir, 'LMexpress/vendor/b.min.js'));
        put('lib/c.min.js', 'var c;\n');
        expect('an unlisted third-party file in lib/ fails', /lib\/c\.min\.js: third-party file not listed/);
        fs.unlinkSync(path.join(dir, 'lib/c.min.js'));
        put('play.html', page + '<script src="https://cdn.other/y.js"></script>\n<script src="https://www.legendmod.ml/LMexpress/utils/z.js"></script>\n');
        put('LMexpress/utils/z.js', 'var z;\n');
        expect('an unlisted external page script fails', /cdn\.other\/y\.js: external script not listed/);
        expect('an unlisted same-origin third-party page script fails', /utils\/z\.js: not first-party/);
        put('play.html', page.replace('integrity="sha384-abc" ', ''));
        expect('an external script without its SRI fails', /needs integrity/);
        put('play.html', page.replace(/<script src="https:\/\/www\.legendmod\.ml\/LMexpress\/vendor\/a\.min\.js\?v=1"><\/script>\n/, ''));
        expect('a listed consumer that does not reference the file fails', /consumer play\.html does not reference it/);
        put('play.html', page);
        put(README, readme.replace('| 1.0 |', '| 0.9 |'));
        expect('a README version that differs fails', /does not start with the manifest version 1\.0/);
        put(README, readme.replace('`LMexpress/vendor/a.min.js`', '`a.min.js`'));
        expect('a README file name without its path fails', /write the repository path/);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
    return problems;
}

const rootArg = process.argv.indexOf('--root');
const root = rootArg > 0 && process.argv[rootArg + 1] ? path.resolve(process.argv[rootArg + 1] || '.') : path.resolve(__dirname, '..', '..');
const problems = selfTest();
for (const p of problems) console.log('FAIL ' + p);
const errors = checkTree(root);
for (const e of errors) console.log('FAIL ' + e);
if (problems.length || errors.length) {
    console.log('vendor: ' + (problems.length + errors.length) + ' problem(s)');
    process.exit(1);
}
let count = 0;
const m: unknown = JSON.parse(readText(root, MANIFEST) || '{}');
if (isObj(m) && Array.isArray(m.files)) count = m.files.length;
console.log('vendor: OK (' + count + ' files listed, sha256, consumers, page scripts and the ' + README + ' table match; self-test passed)');
