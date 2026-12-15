#!/usr/bin/env node
// Repository integrity: no reference to a file that is not on the site.
// - every text file of the repository (HTML attributes, CSS url() / @import, extension and web app
//   manifests, userscript metadata, and absolute www.legendmod.ml / legendmod.ml / jimboy3100.github.io
//   addresses anywhere) is read by developers/audit/references.js; a complete reference (not a dynamic
//   'dir/' + name pattern, not inside a comment) must resolve on GitHub Pages: exact letter case,
//   folder index.html, extensionless .html;
// - the same for the Legend Mod addresses used by the other repositories next to this one (Expanding
//   Land, its help site, LegendWorld, Delta), when they are there: deleting a file they load fails here;
// - known old broken references are listed, with the reason, in developers/audit/exceptions.json
//   "missingAllowed" (a listed path that is found again is reported, so the entry can go);
// - developers/audit/manifest.json (deleted / moved files) is well formed;
// - developers/audit/ownership.json (the Phase 0 ownership ledger) has one record for every file under its
//   scope, each record matches a file and the evidence of every gate marked pass holds (audit.js --ownership);
// - the two historical Socket.IO compatibility families keep their pinned bytes, Git index objects,
//   public URL and deletion manifest entries (old installed userscripts load the legacy addresses);
// - no tracked file is ignored by a committed .gitignore (except tests/lib/tracked-ignored.ts ALLOWED).
// Usage: node developers/tests/repo-integrity.js [--no-cross] [--list] [--comments]
//   --list      print every reference to a missing file as JSON (for exceptions.json)
//   --comments  also print references to missing files found inside comments (not failures)
'use strict';
import assert = require('node:assert/strict');
import crypto = require('crypto');
import fs = require('fs');
import path = require('path');
import sourcePaths = require('./lib/source-paths');
import trackedIgnored = require('./lib/tracked-ignored');

interface MissingRef {
    from: string;
    line: number;
    raw: string;
    path?: string;
    actual?: string;
    comment?: boolean;
    ignored?: boolean;
}
interface AuditContext {
    cfg: { pu: { crossRepos?: Array<{ name: string }> } };
    cross: Array<{ name: string; present: boolean; dirty?: boolean }>;
    ex: { missingAllowed: unknown; dynamicBases?: unknown };
    inv: { byPath: Map<string, { blob: string }>; exist: Set<string> };
    scan: Map<string, unknown>;
    basesUnused?: string[];
}
interface AuditMod {
    load(repo: string, opts: { cross: boolean }): AuditContext;
    missingRefs(ctx: AuditContext): MissingRef[];
    allowedMatcher(cfg: unknown): {
        find(m: MissingRef): { defect?: boolean } | undefined;
        stale(): string[];
    };
    loadOwnership(repo: string, files?: readonly string[]): { ledger: unknown; ev: unknown; files: string[] };
    checkOwnership(files: readonly string[], ledger: unknown, ev: unknown): { files: unknown[]; problems: string[]; outside: number };
}
interface ReferencesMod {
    resolvePath(p: string, inv: unknown): { status: string };
    extract(rel: string, t: string, ctx: { cfg: unknown; inv?: unknown }): {
        refs: Array<{ kind: string; raw: string; comment: boolean; strict: boolean; status?: string; target?: string }>;
    };
}
interface InventoryMod {
    readJson(file: string): unknown;
    textFiles(inv: unknown): string[];
    TEXT_EXT: ReadonlySet<string>;
    readBatchTexts(buf: Buffer, part: readonly { path: string; blob: string }[], out: Map<string, string>): void;
    requireCompleteTextScan<T>(rels: readonly string[], entries: ReadonlyMap<string, T>, label: string): void;
}
interface ManifestFile {
    records?: Array<Record<string, unknown>>;
}
interface DeletionGuardMod {
    expandManifest(doc: unknown): { records: Array<Record<string, unknown>>; problems: string[] };
}

interface CompatibilityContract {
    legacy: string;
    canonical: string;
    blob: string;
    bytes: number;
}
/* Pinned historical distributions (#114 W): an intentional upgrade revises this evidence, both paths and
 * the protocol parity explicitly; equal new bytes in both places are not accepted silently. */
const SOCKET_COMPATIBILITY: readonly CompatibilityContract[] = [
    { legacy: 'ExampleScripts/socket-io.min.js',
        canonical: 'LMexpress/addons/compatibility/socket-io.min.js',
        blob: 'dcd947638ea60697b93dc66302b732dd4b7f1219', bytes: 130692 },
    { legacy: 'ExampleScripts/AgarPacketSniffer/socket.io_agar.js',
        canonical: 'LMexpress/addons/packet-sniffer/AgarPacketSniffer/socket.io_agar.js',
        blob: '2d4b617935f67454be914fc836152a6df1bb6dbf', bytes: 97689 }
];
type JsonRecord = Record<string, unknown>;
function record(value: unknown): JsonRecord | null {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
        ? value as JsonRecord : null;
}
function recordsOf(value: unknown, key: string): readonly unknown[] | null {
    const a = record(value)?.[key];
    return Array.isArray(a) ? a : null;
}
function validPath(value: string): boolean {
    return value.length > 0 && value.split('/').every(part =>
        part !== '' && part !== '.' && part !== '..' && !/[\\:\0]/.test(part));
}
function gitBlobHash(bytes: Buffer): string {
    return crypto.createHash('sha1').update('blob ' + bytes.length + '\0').update(bytes).digest('hex');
}
function validateCompatibilityContracts(contracts: readonly CompatibilityContract[],
    manifest: unknown, publicUrls: unknown, trackedPaths: ReadonlySet<string>,
    read: (p: string) => Buffer): string[] {
    const errors: string[] = [];
    const manifestRows = recordsOf(manifest, 'records');
    const urlRows = recordsOf(publicUrls, 'compatibility');
    if (!manifestRows) errors.push('manifest.records must be an array');
    if (!urlRows) errors.push('public-urls.compatibility must be an array');
    if (!contracts.length) errors.push('No protected compatibility contracts');
    const paths = new Set<string>();
    for (const c of contracts) {
        const prefix = c.legacy + ': ';
        if (!validPath(c.legacy) || !validPath(c.canonical) || c.legacy === c.canonical ||
            !/^[0-9a-f]{40}$/.test(c.blob) || !Number.isSafeInteger(c.bytes) || c.bytes <= 0) {
            errors.push(prefix + 'invalid compatibility contract'); continue;
        }
        if (paths.has(c.legacy) || paths.has(c.canonical)) {
            errors.push(prefix + 'overlapping protected path'); continue;
        }
        paths.add(c.legacy); paths.add(c.canonical);
        const m = (manifestRows ?? []).map(record).filter(r => r?.['oldPath'] === c.legacy);
        const row = m[0];
        if (m.length !== 1 || !row || row['canonicalPath'] !== c.canonical ||
            row['externalUrlNeeded'] !== true || row['externalUrlSupported'] !== true ||
            row['internalReferencesMigrated'] !== true || row['approvedForDeletion'] !== false) {
            errors.push(prefix + 'missing, ambiguous or changed preservation manifest record');
        }
        const u = (urlRows ?? []).map(record).filter(r => r?.['path'] === c.legacy);
        const why = u[0]?.['why'];
        if (u.length !== 1 || typeof why !== 'string' || !why.trim()) {
            errors.push(prefix + 'missing, ambiguous or undocumented public compatibility URL');
        }
        let local: Buffer | undefined;
        let canonical: Buffer | undefined;
        for (const p of [c.legacy, c.canonical]) {
            if (!trackedPaths.has(p)) { errors.push(prefix + 'path absent from exact inventory: ' + p); continue; }
            try {
                const bytes = read(p);
                if (bytes.length !== c.bytes || gitBlobHash(bytes) !== c.blob)
                    errors.push(prefix + 'pinned distribution changed: ' + p);
                if (p === c.legacy) local = bytes; else canonical = bytes;
            } catch (e: unknown) {
                errors.push(prefix + 'cannot read ' + p + ': ' + (e instanceof Error ? e.message : String(e)));
            }
        }
        if (local && canonical && !local.equals(canonical)) errors.push(prefix + 'public and canonical bytes differ');
    }
    return errors;
}
/* Trusted checkout root: checks every path component without following symlinks.
 * A local audit check, not a TOCTOU-proof sandbox. */
function readCompatibilityFile(root: string, rel: string): Buffer {
    if (!validPath(rel)) throw new Error('Invalid repository-relative path: ' + rel);
    const parts = rel.split('/');
    let target = root;
    parts.forEach((part, i) => {
        target = path.join(target, part);
        const st = fs.lstatSync(target);
        if (st.isSymbolicLink() || (i === parts.length - 1 ? !st.isFile() : !st.isDirectory()))
            throw new Error('Not a regular checkout path: ' + rel);
    });
    return fs.readFileSync(target);
}
/* The existing Git index snapshot (no git run per file), checked independently of the worktree bytes. */
function validateCompatibilityIndex(contracts: readonly CompatibilityContract[],
    byPath: ReadonlyMap<string, { blob: string }>, exist: ReadonlySet<string>): string[] {
    const errors: string[] = [];
    for (const c of contracts) for (const p of [c.legacy, c.canonical]) {
        if (!exist.has(p) || byPath.get(p)?.blob !== c.blob)
            errors.push('Protected compatibility index object missing or changed: ' + p);
    }
    return errors;
}
function assertCompatibilityGuard(): void {
    const bytes = Buffer.from('pinned original bytes\n');
    const c: CompatibilityContract = { legacy: 'old/x.js', canonical: 'new/x.js',
        blob: gitBlobHash(bytes), bytes: bytes.length };
    const row = { oldPath: c.legacy, canonicalPath: c.canonical, externalUrlNeeded: true,
        externalUrlSupported: true, internalReferencesMigrated: true, approvedForDeletion: false };
    const urls = { compatibility: [{ path: c.legacy, why: 'installed clients' }] };
    const paths = new Set([c.legacy, c.canonical]);
    const goodIndex = new Map([...paths].map(p => [p, { blob: c.blob }]));
    assert.deepEqual(validateCompatibilityIndex([c], goodIndex, paths), []);
    assert.deepEqual(validateCompatibilityContracts([c], { records: [row] }, urls, paths, () => bytes), []);
    assert(validateCompatibilityContracts([c], { records: [{ ...row, approvedForDeletion: true }] }, urls, paths, () => bytes).length);
    assert(validateCompatibilityContracts([c], { records: [row, row] }, urls, paths, () => bytes).length);
    assert(validateCompatibilityContracts([c], { records: [row] }, { compatibility: [] }, paths, () => bytes).length);
    assert(validateCompatibilityContracts([c], { records: [row] }, urls, new Set([c.canonical]), () => bytes).length);
    assert(validateCompatibilityContracts([c], { records: [row] }, urls, paths, () => Buffer.alloc(bytes.length)).length);
    assert(validateCompatibilityContracts([c, c], { records: [row] }, urls, paths, () => bytes).length);
    assert.throws(() => readCompatibilityFile(repo, '../outside.js'));
    const staged = new Map(goodIndex);
    staged.set(c.legacy, { blob: '0'.repeat(40) });
    assert.equal(validateCompatibilityIndex([c], staged, paths).length, 1);
    assert.equal(validateCompatibilityIndex([c], goodIndex, new Set([c.canonical])).length, 1);
}

const A = require('../audit/audit') as AuditMod;
const R = require('../audit/references') as ReferencesMod;
const G = require('../audit/deletion-guard') as DeletionGuardMod;
const { readJson, textFiles, TEXT_EXT, readBatchTexts, requireCompleteTextScan } =
    require('../audit/inventory') as InventoryMod;

const repo = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const t0 = Date.now();
let fails = 0;
const fail = (m: string): void => { fails++; console.log('FAIL ' + m); };

/* #114 S: TypeScript CommonJS/ESM sources are text, and Git batch framing and scan completeness fail closed */
try {
    assert(TEXT_EXT.has('cts') && TEXT_EXT.has('mts'));
    const blob = 'a'.repeat(40);
    const text = '\u0395\u03bb\u03bb\u03ac\u03b4\u03b1\n\ud83d\ude00';
    const content = Buffer.from(text, 'utf8');
    const valid = Buffer.concat([Buffer.from(blob + ' blob ' + content.length + '\n'), content, Buffer.from('\n')]);
    const out = new Map<string, string>();
    readBatchTexts(valid, [{ path: 'a.cts', blob }], out);
    assert.equal(out.get('a.cts'), text);
    const missingBlob = { path: 'b.mts', blob: 'b'.repeat(40) };
    const incomplete = Buffer.concat([valid, Buffer.from(missingBlob.blob + ' missing\n')]);
    const transaction = new Map<string, string>();
    assert.throws(() => readBatchTexts(incomplete, [{ path: 'a.cts', blob }, missingBlob], transaction));
    assert.equal(transaction.size, 0);
    assert.throws(() => readBatchTexts(valid.subarray(0, valid.length - 1), [{ path: 'a.cts', blob }], new Map()));
    assert.throws(() => readBatchTexts(valid, [{ path: 'a.cts', blob: missingBlob.blob }], new Map()));
    assert.throws(() => readBatchTexts(Buffer.concat([valid, Buffer.from('\n')]), [{ path: 'a.cts', blob }], new Map()));
    requireCompleteTextScan(['empty.cts'], new Map([['empty.cts', '']]), 'empty');
    assert.throws(() => requireCompleteTextScan(['a.cts'], new Map([['b.cts', '']]), 'wrong keys'));
    assert.throws(() => requireCompleteTextScan(['a.cts', 'a.cts'], out, 'duplicate'));
} catch (e: unknown) {
    fail('inventory text/batch contracts: ' + (e instanceof Error ? e.message : String(e)));
}

const ctx = A.load(repo, { cross: argv.indexOf('--no-cross') < 0 });
{
    const ctsTexts = textFiles(ctx.inv).filter(p => /\.[cm]ts$/.test(p));
    if (!ctsTexts.length) fail('no .cts/.mts source in the text inventory');
    for (const p of ctsTexts) if (!ctx.scan.has(p)) fail(p + ' is missing from the reference scan');
    const url = 'https://jimboy3100.github.io/play.html';
    for (const rel of ['developers/tools/probe.cts', 'developers/tools/probe.mts']) {
        const refs = R.extract(rel, "const u = '" + url + "';\n// const v = '" + url + "';\n", { cfg: ctx.cfg, inv: ctx.inv }).refs
            .filter(r => r.raw === url);
        if (refs.length !== 2 || refs[0].comment || !refs[1].comment)
            fail(rel + ': absolute URL outside/inside a line comment not classified as script code/comment');
    }
    const rel = R.extract('developers/tests/probe.cts', "const p = './release-gate.test.cjs';\n", { cfg: ctx.cfg, inv: ctx.inv }).refs;
    if (rel.length !== 1 || rel[0].kind !== 'rel' || rel[0].status !== 'ok' || rel[0].target !== 'developers/tests/release-gate.test.cjs')
        fail('a relative .cjs string in a .cts script is not resolved as a weak reference');
}
if (argv.includes('--require-cross')) {
    if (argv.includes('--no-cross')) fail('--require-cross cannot be combined with --no-cross');
    for (const r of ctx.cfg.pu.crossRepos || []) {
        const c = ctx.cross.find(x => x.name === r.name && x.present);
        if (!c) fail('external repository not successfully scanned: ' + r.name);
        else if (c.dirty) fail('external repository has uncommitted changes; cannot pin evidence to a commit: ' + r.name);
    }
}
const missing = A.missingRefs(ctx);
const allowed = A.allowedMatcher(ctx.ex.missingAllowed);
const live = missing.filter((m) => !m.comment && !m.ignored);
if (argv.indexOf('--list') >= 0) { console.log(JSON.stringify(live, null, 1)); process.exit(0); }

const seen = new Set<string>();
let known = 0, defects = 0;
for (const m of live) {
    const key = m.from + '|' + (m.path || '');
    const a = allowed.find(m);
    if (a) { if (!seen.has(key)) { known++; if (a.defect) defects++; } seen.add(key); continue; }
    if (seen.has(key)) continue;
    seen.add(key);
    fail(m.from + ':' + m.line + ' refers to ' + m.raw + (m.actual
        ? ' - the file is ' + m.actual + ' (GitHub Pages is case-sensitive)'
        : ' - ' + (m.path || '(site root)') + ' is not in the repository') +
        ' (fix the reference, or list it with the reason in developers/audit/exceptions.json "missingAllowed")');
}
for (const s of allowed.stale()) console.log('note: exceptions.json missingAllowed ' + s + ' is not missing any more; the entry can go');
for (const s of ctx.basesUnused || []) console.log('note: exceptions.json dynamicBases ' + s + ' matches no dynamic path any more; the entry can go');
if (argv.indexOf('--comments') >= 0) {
    for (const m of missing.filter((x) => x.comment)) console.log('comment: ' + m.from + ':' + m.line + ' ' + m.raw);
}

/* the deletion manifest */
const FIELDS: Record<string, string> = {
    oldPath: 'string', canonicalPath: 'string|null', reason: 'string', internalReferencesMigrated: 'boolean',
    legacyResolverSupported: 'boolean', externalUrlSupported: 'boolean', approvedForDeletion: 'boolean'
};
let man: ManifestFile | null = null;
try { man = readJson(path.join(repo, 'developers', 'audit', 'manifest.json')) as ManifestFile; } catch (e: unknown) { fail('developers/audit/manifest.json: ' + (e instanceof Error ? e.message : String(e))); }
if (man && !Array.isArray(man.records)) fail('developers/audit/manifest.json: "records" must be an array');
/* grouped records are checked as the per-file records they expand to (deletion-guard.js expandManifest) */
const expanded = man && Array.isArray(man.records) ? G.expandManifest(man) : { records: [], problems: [] };
for (const p of expanded.problems) fail('developers/audit/manifest.json: ' + p);
const records = expanded.records;
const olds = new Set<string>();
records.forEach((r, i) => {
    const id = 'manifest.json record ' + i + (r && typeof r['oldPath'] === 'string' ? ' (' + r['oldPath'] + ')' : '');
    if (!r || typeof r !== 'object') { fail(id + ': not an object'); return; }
    for (const [k, spec] of Object.entries(FIELDS)) {
        const type = r[k] === null ? 'null' : typeof r[k];
        if (spec.split('|').indexOf(type) < 0) fail(id + ': ' + k + ' must be ' + spec + ' (is ' + type + ')');
    }
    if (typeof r['oldPath'] !== 'string') return;
    if (olds.has(r['oldPath'])) fail(id + ': oldPath listed twice');
    olds.add(r['oldPath']);
    if (typeof r['canonicalPath'] === 'string') {
        const res = R.resolvePath(r['canonicalPath'], ctx.inv);
        if (res.status !== 'ok' && res.status !== 'dir') fail(id + ': canonicalPath ' + r['canonicalPath'] + ' is not in the repository');
    }
});

/* Pinned Socket.IO compatibility families: worktree bytes and Git index objects separately. */
{
    try { assertCompatibilityGuard(); } catch (e: unknown) { fail('compatibility guard contracts: ' + (e instanceof Error ? e.message : String(e))); }
    let publicUrls: unknown = null;
    try {
        publicUrls = readJson(path.join(repo, 'developers', 'audit', 'public-urls.json'));
    } catch (e: unknown) {
        fail('public-urls.json: ' + (e instanceof Error ? e.message : String(e)));
    }
    const tracked = new Set([...ctx.inv.byPath.keys()].filter(p => ctx.inv.exist.has(p)));
    for (const e of validateCompatibilityIndex(SOCKET_COMPATIBILITY, ctx.inv.byPath, ctx.inv.exist)) fail(e);
    for (const e of validateCompatibilityContracts(SOCKET_COMPATIBILITY, man ? { records } : null, publicUrls, tracked,
        p => readCompatibilityFile(repo, p))) fail(e);
}

/* Phase 0 ownership ledger (developers/audit/ownership.json): every file under its scope has one reviewed
 * record whose gate evidence holds, and every record still matches a file. The self-test adds and removes
 * paths in memory, so a new, deleted or moved file is shown to fail the check. */
let ownershipFiles = 0;
{
    try {
        const o = A.loadOwnership(repo, [...ctx.inv.exist]);
        const rep = A.checkOwnership(o.files, o.ledger, o.ev);
        ownershipFiles = rep.files.length;
        for (const p of rep.problems) fail('ownership.json: ' + p);
        if (!rep.problems.length) {
            const has = (files: readonly string[], re: RegExp): boolean => A.checkOwnership(files, o.ledger, o.ev).problems.some(p => re.test(p));
            const without = (p: string): string[] => o.files.filter(f => f !== p);
            assert(has([...o.files, 'LMexpress/engine/zz-ownership-probe.js'], /^unclassified file under scope: LMexpress\/engine\/zz-ownership-probe\.js/),
                'a new file without a record is not reported');
            assert(has([...o.files, 'LMexpress/engine/core/world/zz-ownership-probe.ts'], /core\/world\/\*\* gate sourceLanguage evidence ts-source does not hold for 1 file\(s\): LMexpress\/engine\/core\/world\/zz-ownership-probe\.ts/),
                'a new .ts outside typescript.sources.json is not reported');
            assert(has(without('LMexpress/engine/senpa_module.js'), /^record LMexpress\/engine\/senpa_module\.js matches no file/),
                'a removed file of a path record is not reported');
            assert(has(without('LMexpress/engine/anti.js'), /anti\.\?s gate sourceLanguage evidence ts-source does not hold/),
                'a removed generated output is not reported');
            /* #253 A7-02: a file counts as verified by its feature's tests only while every test the
             * feature names exists; a path that merely matches the feature's glob is not verified */
            const verif = (files: readonly string[], p: string): string | undefined => {
                const f = (A.checkOwnership(files, o.ledger, o.ev).files as { path: string; gates: Record<string, string> }[]).find(x => x.path === p);
                return f ? f.gates['verification'] : undefined;
            };
            const vp = 'LMexpress/modules/replaystudio.ts';
            assert(verif(o.files, vp) === 'pass' && verif(without('developers/tests/replaystudio.js'), vp) === 'outstanding',
                'the verification gate of ' + vp + ' holds without the replaystudio test (' + verif(without('developers/tests/replaystudio.js'), vp) + ')');
        }
    } catch (e: unknown) {
        fail('ownership ledger: ' + (e instanceof Error ? e.message : String(e)));
    }
}

/* No tracked file is ignored by a committed .gitignore (allowlist with reasons in lib/tracked-ignored.ts). */
{
    try { trackedIgnored.trackedIgnoredSelfTest(); } catch (e: unknown) { fail('tracked-ignored self-test: ' + (e instanceof Error ? e.message : String(e))); }
    const ti = trackedIgnored.checkTrackedIgnored(repo);
    for (const f of ti.fails) fail(f);
    for (const s of ti.stale) console.log('note: tracked-ignored allowlist ' + s + ' is not tracked-and-ignored any more; the entry can go');
}

/* Deleted for good by the owner's order (never bring it back): the Command Centre. Its module, its
 * loader, its button under User Scripts in the Tools tab and its hotkey must not exist again. */
{
    const rd = (p: string): string => { try { return sourcePaths.readSource(p, repo); } catch (_e) { return ''; } };
    if (fs.existsSync(path.join(repo, 'LMexpress', 'modules', 'commandcentre.js'))) fail('LMexpress/modules/commandcentre.js is back (the Command Centre is deleted for good)');
    if (/commandcentre\.js/.test(rd('LMexpress/engine/ogario.v4.js'))) fail('LMexpress/engine/ogario.v4.js loads the deleted Command Centre');
    if (/LMCommandCentre|lm-cc-open/.test(sourcePaths.readEveryModule(repo))) fail('a module (LMexpress.js or one it or feature-loaders.js loads) has the deleted Command Centre button');
    if (/'hk-commandCentre'\s*:/.test(rd('LMexpress/engine/hotkeysCommand.js'))) fail('LMexpress/engine/hotkeysCommand.js has the deleted Command Centre hotkey');
}

const crossInfo = ctx.cross.map((c) => c.name + (c.present ? '' : ' (not found)')).join(', ');
console.log('repo-integrity: ' + ctx.scan.size + ' files read, ' + live.length + ' references to missing files (' + known +
    ' known, ' + defects + ' of them broken links still to fix), ' + missing.filter((m) => m.comment).length + ' more in comments, ' +
    records.length + ' manifest records, ' + ownershipFiles + ' files in the ownership ledger' + (crossInfo ? '; other repositories: ' + crossInfo : '') + ' - ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
if (fails) { console.log(fails + ' failure(s)'); process.exit(1); }
console.log('repo-integrity: OK');
