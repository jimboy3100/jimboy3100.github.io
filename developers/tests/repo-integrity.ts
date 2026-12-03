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
// - developers/audit/manifest.json (deleted / moved files) is well formed.
// Usage: node developers/tests/repo-integrity.js [--no-cross] [--list] [--comments]
//   --list      print every reference to a missing file as JSON (for exceptions.json)
//   --comments  also print references to missing files found inside comments (not failures)
'use strict';
import fs = require('fs');
import path = require('path');
import sourcePaths = require('./lib/source-paths');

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
    inv: unknown;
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
}
interface ReferencesMod {
    resolvePath(p: string, inv: unknown): { status: string };
}
interface InventoryMod {
    readJson(file: string): unknown;
}
interface ManifestFile {
    records?: Array<Record<string, unknown>>;
}

const A = require('../audit/audit') as AuditMod;
const R = require('../audit/references') as ReferencesMod;
const { readJson } = require('../audit/inventory') as InventoryMod;

const repo = path.resolve(__dirname, '..', '..');
const argv = process.argv.slice(2);
const t0 = Date.now();
let fails = 0;
const fail = (m: string): void => { fails++; console.log('FAIL ' + m); };

const ctx = A.load(repo, { cross: argv.indexOf('--no-cross') < 0 });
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
const records = man && Array.isArray(man.records) ? man.records : [];
if (man && !Array.isArray(man.records)) fail('developers/audit/manifest.json: "records" must be an array');
const olds = new Set<string>();
records.forEach((r, i) => {
    const id = 'manifest.json record ' + i + (r && typeof r.oldPath === 'string' ? ' (' + r.oldPath + ')' : '');
    if (!r || typeof r !== 'object') { fail(id + ': not an object'); return; }
    for (const [k, spec] of Object.entries(FIELDS)) {
        const type = r[k] === null ? 'null' : typeof r[k];
        if (spec.split('|').indexOf(type) < 0) fail(id + ': ' + k + ' must be ' + spec + ' (is ' + type + ')');
    }
    if (typeof r.oldPath !== 'string') return;
    if (olds.has(r.oldPath)) fail(id + ': oldPath listed twice');
    olds.add(r.oldPath);
    if (typeof r.canonicalPath === 'string') {
        const res = R.resolvePath(r.canonicalPath, ctx.inv);
        if (res.status !== 'ok' && res.status !== 'dir') fail(id + ': canonicalPath ' + r.canonicalPath + ' is not in the repository');
    }
});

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
    records.length + ' manifest records' + (crossInfo ? '; other repositories: ' + crossInfo : '') + ' - ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
if (fails) { console.log(fails + ' failure(s)'); process.exit(1); }
console.log('repo-integrity: OK');
